#!/usr/bin/env python3
"""Run story-recipe.py's commands against a copy of the storybook and a fake ComfyUI.

Each case runs the real command line (--storybook points it at the copy), so nothing here touches the real
art. ComfyUI is the external boundary and the only thing faked: no GPU, no models.

  python3 storybook/tools/test-story-recipe.py
"""
import concurrent.futures
import contextlib
import errno
import hashlib
import http.server
import importlib.util
import io
import json
import multiprocessing
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import traceback
from itertools import combinations
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs

from PIL import Image
from PIL.PngImagePlugin import PngInfo

STORYBOOK = Path(__file__).resolve().parents[1]
TOOL = STORYBOOK / "tools/story-recipe.py"
DRAFTS, LOCKED = "design-source/characters/drafts", "design-source/characters/locked"
STORY = "pippa-and-the-whispering-moss"
PAGE_DRAFTS, PAGE_LOCKED = f"design-source/pages/{STORY}/drafts", f"design-source/pages/{STORY}/locked"
CHILD_DRAFTS, CHILD_LOCKED = "design-source/children/drafts", "design-source/children/locked"
FRIEND_DRAFTS, FRIEND_LOCKED = "design-source/friends/drafts", "design-source/friends/locked"
BOOK = "meeting-pippa"
CHILD = "{child}"
EDIT_MODEL = "qwen-image-edit-2511-Q4_K_S.gguf"
LIGHTNING = "Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors"
MODEL_FILES = {"UnetLoaderGGUF": ("unet_name", ["qwen-image-Q8_0.gguf", EDIT_MODEL]),
               "CLIPLoader": ("clip_name", ["qwen_2.5_vl_7b_fp8_scaled.safetensors"]),
               "VAELoader": ("vae_name", ["qwen_image_vae.safetensors"]),
               "LoraLoaderModelOnly": ("lora_name", [LIGHTNING])}
# Every node the sheet and page graphs use, as a ComfyUI with ComfyUI-GGUF has them.
NODES = {"UnetLoaderGGUF", "CLIPLoader", "VAELoader", "ModelSamplingAuraFlow", "CLIPTextEncode", "EmptySD3LatentImage",
         "KSampler", "VAEDecode", "SaveImage", "CFGNorm", "TextEncodeQwenImageEditPlus",
         "FluxKontextMultiReferenceLatentMethod", "LoadImage", "LoraLoaderModelOnly"}
results = []


def check(label, ok, detail=""):
    results.append(bool(ok))
    detail = " | ".join(str(detail).splitlines())    # one line, so a tool's FAIL output can't pass for ours
    print(f"{'PASS' if ok else 'FAIL'}  {label}" + (f": {detail[:180]}" if detail else ""))


def form_fields(content_type, body):
    """{field: (filename, bytes)} from a multipart/form-data body."""
    boundary = content_type.split("boundary=", 1)[1].encode()
    fields = {}
    for part in body.split(b"--" + boundary)[1:-1]:
        head, _, data = part[2:].partition(b"\r\n\r\n")
        name = re.search(rb'; name="([^"]*)"', head).group(1).decode()
        filename = re.search(rb'; filename="([^"]*)"', head)
        fields[name] = (filename.group(1).decode() if filename else None, data[:-2])
    return fields


class FakeComfy:
    """ComfyUI's HTTP API, as much of it as the tool uses: it lists the allowlisted models and its nodes, keeps
    uploaded images, queues a graph (sent keeps each one as it arrived), "renders" an image of the requested size
    from the graph and the images it loads, and embeds the graph as ComfyUI does, with each LoadImage's is_changed
    fingerprint. rename_uploads stores uploads under another name, as ComfyUI
    does without overwrite; die_after=N drops the connection while the (N+1)th render is polled, as a ComfyUI that
    stops mid-set does; version is what /system_stats reports (None: no version); bad_history and bad_view map a
    render's index to the broken reply its /history poll or /view download gets instead (a job id string serves
    that job's image; a function gets the real image and returns what is served); upgrade_after=N reports
    another version once more than N renders have been queued, as a ComfyUI restarted on a new build does; stats
    replaces the whole /system_stats reply."""

    def __init__(self, models=MODEL_FILES, nodes=NODES, rename_uploads=False, die_after=None, version="fake",
                 bad_history=None, bad_view=None, upgrade_after=None, stats=None):
        self.images, self.uploads, self.sent, fake = {}, {}, [], self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, body, kind="application/json"):
                body = json.dumps(body).encode() if kind == "application/json" else body
                self.send_response(200)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                body = self.rfile.read(int(self.headers["Content-Length"]))
                if self.path == "/upload/image":
                    fields = form_fields(self.headers["Content-Type"], body)
                    name, data = fields["image"]
                    if fields["overwrite"][1] != b"true" or fields["type"][1] != b"input":
                        self.send_error(400)
                        return
                    name = f"{name[:-4]} (1).png" if rename_uploads else name
                    fake.uploads[name] = data
                    return self.reply({"name": name, "subfolder": "", "type": "input"})
                graph = json.loads(body)["prompt"]
                fake.sent.append(graph)
                prompt_id = f"job{len(fake.images)}"
                fake.images[prompt_id] = fake.render(graph, fake.uploads)
                self.reply({"prompt_id": prompt_id})

            def do_GET(self):
                path, _, query = self.path.partition("?")
                if path.startswith("/history/"):
                    pid = path.rsplit("/", 1)[1]
                    if die_after is not None and int(pid[3:]) >= die_after:
                        self.close_connection = True        # no reply at all: the client sees the server go away
                        return
                    if int(pid[3:]) in (bad_history or {}):
                        return self.reply(bad_history[int(pid[3:])], "application/json; charset=utf-8")  # raw bytes
                    return self.reply({pid: {"status": {"status_str": "success"}, "outputs": {
                        "10": {"images": [{"filename": f"{pid}.png", "subfolder": "", "type": "output"}]}}}})
                if path == "/view":
                    pid = parse_qs(query)["filename"][0][:-4]
                    served = (bad_view or {}).get(int(pid[3:]), fake.images[pid])
                    served = fake.images[served] if isinstance(served, str) else served
                    return self.reply(served(fake.images[pid]) if callable(served) else served, "image/png")
                if path == "/system_stats":
                    if stats is not None:
                        return self.reply(stats(fake) if callable(stats) else stats)
                    upgraded = upgrade_after is not None and len(fake.images) > upgrade_after
                    return self.reply({"system": {"comfyui_version": f"{version}-new" if upgraded else version}})
                if path.startswith("/object_info/"):
                    node = path.rsplit("/", 1)[1]
                    if node not in nodes:
                        return self.reply({})       # what ComfyUI answers for a node it doesn't have
                    field, names = models.get(node, (None, []))
                    required = {field: [[*names, "other.safetensors"]]} if field else {}
                    return self.reply({node: {"input": {"required": required}}})
                self.send_error(404)

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    @staticmethod
    def render(graph, uploads=None):
        nodes = {n["class_type"]: n["inputs"] for n in graph.values()}
        latent = nodes["EmptySD3LatentImage"]
        loaded = b"".join((uploads or {}).get(n["inputs"]["image"], b"missing") for n in graph.values()
                          if n["class_type"] == "LoadImage")
        digest = hashlib.sha256(json.dumps(graph, sort_keys=True).encode() + loaded).digest()
        image = Image.new("RGB", (latent["width"], latent["height"]), (250, 244, 230))
        image.paste((digest[0], digest[1], digest[2]), (200, 200, 600, 600))
        # As ComfyUI does before it runs a job: each LoadImage gets is_changed, the SHA-256 of the file it loads,
        # unless the job sent one; the job is embedded with it.
        embedded = json.loads(json.dumps(graph))
        for node in embedded.values():
            if node["class_type"] == "LoadImage" and "is_changed" not in node:
                node["is_changed"] = [sha((uploads or {}).get(node["inputs"]["image"], b"missing"))]
        meta = PngInfo()
        meta.add_text("prompt", json.dumps(embedded))
        out = io.BytesIO()
        image.save(out, "PNG", pnginfo=meta)
        return out.getvalue()

    def close(self):
        self.server.shutdown()


def storybook_copy(root):
    (root / "tools").mkdir(parents=True)
    shutil.copy(TOOL, root / "tools")
    shutil.copytree(STORYBOOK / "canon", root / "canon")
    shutil.copytree(STORYBOOK / "stories", root / "stories")
    # The real reshape files stay out, so a case starts from plain sheets; the reshape cases bring them in (reshaping).
    shutil.copytree(STORYBOOK / "children", root / "children", ignore=shutil.ignore_patterns("reshapes"))
    shutil.copytree(STORYBOOK / "friends", root / "friends", ignore=shutil.ignore_patterns("reshapes"))
    shutil.copytree(STORYBOOK / "personal-stories", root / "personal-stories")
    shutil.copytree(STORYBOOK / "fonts", root / "fonts")
    return root        # no design-source/: like the real tree, the tool makes it on first use


def run(root, *args, env=None):
    done = subprocess.run([sys.executable, "-B", str(root / "tools/story-recipe.py"), "--storybook", str(root),
                           *map(str, args)], capture_output=True, text=True, env={**os.environ, **(env or {})})
    return done.returncode, done.stdout + done.stderr


def locked_state(root):
    folder = root / LOCKED
    return {p.name: p.read_bytes() for p in folder.iterdir()} if folder.is_dir() else {}


def drawn(root, name="pippa", seed=72):
    """Render name's candidates and lock one; the state most cases start from."""
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "character", name)
        assert not code, out
        code, out = run(root, "lock", name, "--seed", seed)
        assert not code, out
    finally:
        comfy.close()


def case_fresh_storybook(root):
    """A storybook with no art yet, as it is in git, passes selftest without writing anything."""
    code, out = run(root, "selftest")
    check("selftest passes on a storybook with no design-source yet", not code and "0 character locks" in out,
          out.strip()[-160:])
    check("and leaves it without one", not (root / "design-source").exists())


def case_character_lock_selftest(root):
    """A character sheet renders, locks and checks out, end to end."""
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "character", "Pippa")
        drafts = sorted(p.name for p in (root / DRAFTS).iterdir())
        check("character renders four candidates, a contact sheet and a recipe", not code and drafts == [
            "pippa-candidate-61.png", "pippa-candidate-72.png", "pippa-candidate-83.png", "pippa-candidate-94.png",
            "pippa-contact-sheet.png", "pippa-recipe.json"], f"{out.strip()[-120:]} {drafts}")
        recipe = json.loads((root / DRAFTS / "pippa-recipe.json").read_text())
        check("the recipe records Pippa's canon and only apache-2.0 models",
              recipe["canon"]["species"] == "dormouse" and {m["license"] for m in recipe["models"]} == {"apache-2.0"})
        check("a new sheet is template v2: upright on two hind legs, never naming the moon",
              recipe["template_version"] == "v2" and "standing upright on two hind legs" in recipe["prompt"]
              and "moon" not in recipe["prompt"], recipe["prompt"])
        for name in ("bramble", "barnaby"):
            run(root, "--server", comfy.url, "character", name)
        prompts = [json.loads((root / DRAFTS / f"{n}-recipe.json").read_text())["prompt"]
                   for n in ("pippa", "bramble", "barnaby")]
        check("every character's sheet prompt stands it upright and never names the moon",
              all("standing upright on two hind legs" in p and "moon" not in p for p in prompts), prompts)
        check("a character recipe names exactly the three base-model files, never the edit model",
              [(m["role"], m["file"]) for m in recipe["models"]] == [
                  ("unet", "qwen-image-Q8_0.gguf"), ("clip", "qwen_2.5_vl_7b_fp8_scaled.safetensors"),
                  ("vae", "qwen_image_vae.safetensors")])
        code, out = run(root, "lock", "pippa", "--seed", 72)
        check("lock writes pippa.png and its recipe", not code and sorted(locked_state(root)) == [
            "pippa.png", "pippa.recipe.json"], out.strip()[-160:])
        code, out = run(root, "selftest")
        check("and selftest passes", not code, out.strip()[-160:])
    finally:
        comfy.close()


def case_refusals(root):
    """Each refusal exits before writing anything."""
    code, out = run(root, "--server", "http://127.0.0.1:9", "character", "gruffalo")
    check("an unknown character is refused", code and "is not a character" in out, out.strip())
    code, out = run(root, "--server", "http://127.0.0.1:9", "character", "pippa")
    check("ComfyUI unreachable is refused, nothing written",
          code and "unreachable" in out and not (root / DRAFTS).exists(), out.strip()[-160:])
    comfy = FakeComfy(models={**MODEL_FILES, "CLIPLoader": ("clip_name", ["clip_l.safetensors"])})
    try:
        code, out = run(root, "--server", comfy.url, "character", "pippa")
        check("a model ComfyUI can't see under its allowlisted name is refused before rendering",
              code and "can't see qwen_2.5_vl_7b_fp8_scaled" in out and not comfy.images, out.strip()[-160:])
    finally:
        comfy.close()
    drawn(root)
    before = locked_state(root)
    code, out = run(root, "lock", "pippa", "--seed", 50)
    check("a seed that wasn't rendered is refused", code and "not one of the rendered" in out, out.strip())
    code, out = run(root, "lock", "pippa", "--seed", 83)
    check("replacing a lock without --force is refused", code and "already locked" in out, out.strip())
    check("and those refusals changed nothing", locked_state(root) == before)
    code, out = run(root, "lock", "pippa", "--seed", 83, "--force")
    code2, out2 = run(root, "selftest")
    check("with --force the lock is replaced and checks out", not code and not code2, (out + out2).strip()[-160:])


def case_candidate_is_not_its_recipe(root):
    """lock validates the staged copy, so another seed's render under this seed's name is refused."""
    comfy = FakeComfy()
    try:
        run(root, "--server", comfy.url, "character", "bramble")
    finally:
        comfy.close()
    shutil.copy(root / DRAFTS / "bramble-candidate-83.png", root / DRAFTS / "bramble-candidate-61.png")
    code, out = run(root, "lock", "bramble", "--seed", 61)
    check("locking another seed's render under this seed's name is refused",
          code and "is not the bytes `character` rendered" in out and not locked_state(root), out.strip()[-160:])
    # Pixels retouched after rendering, with the original prompt chunk kept, look like a render but aren't one.
    candidate = root / DRAFTS / "bramble-candidate-72.png"
    image = Image.open(candidate)
    meta = PngInfo()
    meta.add_text("prompt", image.info["prompt"])
    retouched = image.convert("RGB")
    retouched.putpixel((10, 10), (0, 0, 0))
    retouched.save(candidate, pnginfo=meta)
    code, out = run(root, "lock", "bramble", "--seed", 72)
    check("locking a candidate retouched after rendering (metadata kept) is refused",
          code and "is not the bytes `character` rendered" in out and not locked_state(root), out.strip()[-160:])


def case_licence_allowlist(root):
    """A lock is sell-safe by construction: a model off the allowlist fails selftest."""
    drawn(root)
    recipe_path = root / LOCKED / "pippa.recipe.json"
    recipe = json.loads(recipe_path.read_text())
    recipe["models"][0] = {"role": "unet", "file": "flux1-dev-Q8_0.gguf", "source": "city96/FLUX.1-dev-gguf",
                           "license": "flux-1-dev-non-commercial-license"}
    recipe_path.write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("a recipe naming a non-commercial model fails selftest",
          code and "flux1-dev-Q8_0.gguf" in out and "not on the licence allowlist" in out, out.strip()[-200:])


def case_canon_change(root):
    """A recipe records the canon it was drawn from, so changing that canon fails the lock until it's redone."""
    drawn(root, "barnaby")
    canon_path = root / "canon/moon-berry-forest.json"
    canon = json.loads(canon_path.read_text())
    next(c for c in canon["characters"] if c["name"] == "Barnaby")["appearance"]["base_colors"] = "grey fur"
    canon_path.write_text(json.dumps(canon))
    code, out = run(root, "selftest")
    check("changing a character's canon fails the lock drawn from it", code and "recorded canon" in out,
          out.strip()[-200:])


def case_lock_is_its_character(root):
    """A lock's files are named for its character, and its seed is one that was rendered."""
    drawn(root, "bramble")
    locked = root / LOCKED
    recipe = json.loads((locked / "bramble.recipe.json").read_text())
    recipe["files"] = {"pippa.png": recipe["files"]["bramble.png"]}
    (locked / "bramble.png").rename(locked / "pippa.png")
    (locked / "bramble.recipe.json").unlink()
    (locked / "pippa.recipe.json").write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("Bramble's sheet saved as pippa.png fails selftest", code and "under another character's name" in out,
          out.strip()[-200:])
    drawn(root, "barnaby")
    # A consistent seed-50 lock: a real render at seed 50 (graph, size and digest all agree), never offered as a
    # candidate. Only the rendered-seed rule can tell it apart.
    recipe_path, png = locked / "barnaby.recipe.json", locked / "barnaby.png"
    graph = json.loads(Image.open(png).info["prompt"])
    next(n for n in graph.values() if n["class_type"] == "KSampler")["inputs"]["seed"] = 50
    png.write_bytes(FakeComfy.render(graph))
    recipe = json.loads(recipe_path.read_text())
    recipe.update(chosen_seed=50, source=f"{DRAFTS}/barnaby-candidate-50.png",
                  files={"barnaby.png": hashlib.sha256(png.read_bytes()).hexdigest()})
    recipe_path.write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("a lock claiming seed 50, never rendered, fails selftest", code and "not one of the rendered seeds" in out,
          out.strip()[-200:])


def case_real_folders_only(root):
    """Drafts and locks are written only into the storybook's own folders, never through a symlink."""
    outside = root.parent / "elsewhere"
    outside.mkdir()
    (root / "design-source/characters").mkdir(parents=True)
    (root / LOCKED).symlink_to(outside, target_is_directory=True)
    (root / DRAFTS).symlink_to(outside, target_is_directory=True)
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "character", "pippa")
        check("character into a symlinked drafts folder is refused before rendering",
              code and "goes through a symlink" in out and not comfy.images, out.strip()[-160:])
    finally:
        comfy.close()
    code, out = run(root, "lock", "pippa", "--seed", 72)
    check("lock into a symlinked locked folder is refused", code and "goes through a symlink" in out, out.strip()[-160:])
    code, out = run(root, "selftest")
    check("and a symlinked locked folder fails selftest", code and "goes through a symlink" in out, out.strip()[-160:])
    check("nothing was written outside the storybook", not any(outside.iterdir()))


def case_locked_folder_holds_only_records(root):
    """Every file in the locked folder is a lock's, and its bytes are the ones it locked."""
    drawn(root)
    locked = root / LOCKED
    original = (locked / "pippa.png").read_bytes(), (locked / "pippa.recipe.json").read_text()
    meta = PngInfo()
    meta.add_text("prompt", "{")
    Image.open(locked / "pippa.png").save(locked / "pippa.png", pnginfo=meta)
    recipe = json.loads(original[1])
    recipe["files"] = {"pippa.png": hashlib.sha256((locked / "pippa.png").read_bytes()).hexdigest()}
    (locked / "pippa.recipe.json").write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("a lock whose embedded graph isn't JSON fails selftest with a problem, not a traceback",
          code and "embedded graph isn't a ComfyUI graph" in out and "Traceback" not in out, out.strip()[-200:])
    meta = PngInfo()
    meta.add_text("prompt", json.dumps({"8": {"class_type": "KSampler", "inputs": "seed 72"}}))
    Image.open(locked / "pippa.png").save(locked / "pippa.png", pnginfo=meta)
    recipe["files"] = {"pippa.png": hashlib.sha256((locked / "pippa.png").read_bytes()).hexdigest()}
    (locked / "pippa.recipe.json").write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("a lock whose embedded KSampler inputs aren't an object fails selftest with a problem, not a traceback",
          code and "embedded graph isn't a ComfyUI graph" in out and "Traceback" not in out, out.strip()[-200:])
    (locked / "pippa.png").write_bytes(original[0])
    (locked / "pippa.recipe.json").write_text(original[1])
    Image.open(locked / "pippa.png").convert("RGB").save(locked / "pippa.png")    # same pixels, graph dropped
    code, out = run(root, "selftest")
    check("a lock whose PNG was re-saved fails selftest", code and "changed since it was locked" in out,
          out.strip()[-200:])
    code, out = run(root, "lock", "pippa", "--seed", 72, "--force")
    code2, out2 = run(root, "selftest")
    check("re-locked, it checks out again", not code and not code2, (out + out2).strip()[-160:])
    (locked / "stray.png").write_bytes(b"stray")
    (locked / "alias.png").symlink_to("pippa.png")
    (locked / "nested").mkdir()
    code, out = run(root, "selftest")
    check("a stray file, a symlink and a folder each fail selftest",
          code and "stray.png: no recipe owns it" in out and "alias.png: is not a regular file" in out
          and "nested: is not a regular file" in out, out.strip()[-300:])


def sha(data):
    return hashlib.sha256(data).hexdigest()


def page_locked_state(root):
    folder = root / PAGE_LOCKED
    return {p.name: p.read_bytes() for p in folder.iterdir()} if folder.is_dir() else {}


def paged(root, number, seed=83, force=False):
    """Render a page of the story and lock one candidate."""
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, number)
        assert not code, out
        code, out = run(root, "lock-page", STORY, number, "--seed", seed, *(["--force"] if force else []))
        assert not code, out
    finally:
        comfy.close()


def case_page_lock_selftest(root):
    """A page renders from the cast's locked sheets, locks and checks out, end to end."""
    drawn(root, "pippa")
    drawn(root, "bramble", seed=61)
    sheets = {name: (root / LOCKED / f"{name}.png").read_bytes() for name in ("pippa", "bramble")}
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 4)
        drafts = sorted(p.name for p in (root / PAGE_DRAFTS).iterdir()) if (root / PAGE_DRAFTS).is_dir() else []
        check("page renders four candidates, a contact sheet and a recipe", not code and drafts == [
            "page-04-candidate-61.png", "page-04-candidate-72.png", "page-04-candidate-83.png",
            "page-04-candidate-94.png", "page-04-contact-sheet.png", "page-04-recipe.json"],
            f"{out.strip()[-160:]} {drafts}")
        check("and reports each seed's render time", re.search(r"rendered seed 61 in \d+s", out), out.strip()[-160:])
        check("ComfyUI received exactly the locked sheets' bytes, each named by its SHA-256",
              comfy.uploads == {f"storybook-{sha(data)}.png": data for data in sheets.values()}, sorted(comfy.uploads))
        graph = json.loads(Image.open(root / PAGE_DRAFTS / "page-04-candidate-61.png").info["prompt"])
        loads = {node_id: node["inputs"]["image"] for node_id, node in graph.items() if node["class_type"] == "LoadImage"}
        encoders = [node["inputs"] for node in graph.values() if node["class_type"] == "TextEncodeQwenImageEditPlus"]
        in_order = [f"storybook-{sha(sheets['pippa'])}.png", f"storybook-{sha(sheets['bramble'])}.png"]
        check("both encoders get Pippa's sheet as image1 and Bramble's as image2, and no image3",
              len(encoders) == 2 and all([loads[e["image1"][0]], loads[e["image2"][0]]] == in_order
                                         and "image3" not in e for e in encoders), encoders)
        unets = [node["inputs"]["unet_name"] for node in graph.values() if node["class_type"] == "UnetLoaderGGUF"]
        check("the page loads the apache-2.0 edit model, and only it", unets == [EDIT_MODEL], unets)
        recipe = json.loads((root / PAGE_DRAFTS / "page-04-recipe.json").read_text())
        check("the prompt names each cast member's picture and the page's light",
              "Pippa is the dormouse in picture 1 and Bramble is the badger in picture 2, each drawn exactly as in "
              "their picture. Bramble steps out from behind a willow" in recipe["prompt"]
              and "in gentle autumn, warm golden late-afternoon light through the trees" in recipe["prompt"],
              recipe["prompt"])
        check("a new page is template v2, with no 'moonlit' in its style",
              recipe["template_version"] == "v2" and "moonlit" not in recipe["prompt"], recipe["prompt"])
        check("the recipe records the references it drew on",
              recipe["references"] == [{"name": "pippa", "sha256": sha(sheets["pippa"])},
                                       {"name": "bramble", "sha256": sha(sheets["bramble"])}])
        code, out = run(root, "lock-page", STORY, 4, "--seed", 83)
        check("lock-page writes page-04.png and its recipe",
              not code and sorted(page_locked_state(root)) == ["page-04.png", "page-04.recipe.json"],
              out.strip()[-160:])
        code, out = run(root, "selftest")
        check("and selftest passes", not code and "1 page locks" in out, out.strip()[-200:])
    finally:
        comfy.close()


def case_page_refusals(root):
    """Each refusal exits before writing anything into the storybook, and before rendering."""
    unwritten = lambda: not (root / "design-source/pages").exists()
    for story, number, why in [("the-gruffalo", 1, "is not a story"), ("../canon/moon-berry-forest", 1, "is not a story"),
                               (STORY, 0, "there is no page 0"), (STORY, 8, "there is no page 8")]:
        code, out = run(root, "--server", "http://127.0.0.1:9", "page", story, number)
        check(f"page {story} {number} is refused", code and why in out and unwritten(), out.strip()[-160:])
    drawn(root, "pippa")
    code, out = run(root, "--server", "http://127.0.0.1:9", "page", STORY, 4)
    check("a page whose cast has no locked sheet (Bramble) is refused",
          code and "bramble has no locked sheet" in out and unwritten(), out.strip()[-160:])
    code, out = run(root, "--server", "http://127.0.0.1:9", "page", STORY, 1)
    check("ComfyUI unreachable is refused, nothing written", code and "unreachable" in out and unwritten(),
          out.strip()[-160:])
    for label, comfy, why in [
            ("a ComfyUI without CFGNorm", FakeComfy(nodes=NODES - {"CFGNorm"}), "has no CFGNorm node"),
            ("a ComfyUI that can't see the edit model",
             FakeComfy(models={**MODEL_FILES, "UnetLoaderGGUF": ("unet_name", ["qwen-image-Q8_0.gguf"])}),
             f"can't see {EDIT_MODEL}"),
            ("an upload ComfyUI stores under another name", FakeComfy(rename_uploads=True), "stored the reference")]:
        try:
            code, out = run(root, "--server", comfy.url, "page", STORY, 1)
            check(f"{label} is refused before rendering", code and why in out and not comfy.images and unwritten(),
                  out.strip()[-160:])
        finally:
            comfy.close()
    symlinked = root / PAGE_DRAFTS
    symlinked.parent.mkdir(parents=True)
    (root.parent / "elsewhere").mkdir()
    symlinked.symlink_to(root.parent / "elsewhere", target_is_directory=True)
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        check("page into a symlinked drafts folder is refused before uploading or rendering",
              code and "goes through a symlink" in out and not comfy.images and not comfy.uploads, out.strip()[-160:])
    finally:
        comfy.close()
    symlinked.unlink()
    paged(root, 1, seed=72)
    before = page_locked_state(root)
    code, out = run(root, "lock-page", STORY, 1, "--seed", 50)
    check("a seed that wasn't rendered is refused", code and "not one of the rendered" in out, out.strip())
    code, out = run(root, "lock-page", STORY, 1, "--seed", 83)
    check("replacing a page lock without --force is refused", code and "page-01 is already locked" in out, out.strip())
    candidate = root / PAGE_DRAFTS / "page-01-candidate-94.png"
    image = Image.open(candidate)
    meta = PngInfo()
    meta.add_text("prompt", image.info["prompt"])
    retouched = image.convert("RGB")
    retouched.putpixel((10, 10), (0, 0, 0))
    retouched.save(candidate, pnginfo=meta)
    code, out = run(root, "lock-page", STORY, 1, "--seed", 94, "--force")
    check("a candidate retouched after rendering is refused", code and "is not the bytes `page` rendered" in out,
          out.strip()[-160:])
    check("and those refusals changed nothing", page_locked_state(root) == before)
    code, out = run(root, "lock-page", STORY, 1, "--seed", 83, "--force")
    code2, out2 = run(root, "selftest")
    check("with --force the page lock is replaced and checks out", not code and not code2, (out + out2).strip()[-160:])


def case_reference_fingerprints(root):
    """A page PNG embeds the sent graph plus ComfyUI's fingerprint of each reference it loaded: the locked sheet's
    SHA-256 on its LoadImage. A missing, wrong or misplaced fingerprint is not this recipe's render."""
    drawn(root, "pippa")
    pippa = sha((root / LOCKED / "pippa.png").read_bytes())
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        sent = [node for graph in comfy.sent for node in graph.values()]
    finally:
        comfy.close()
    candidate = root / PAGE_DRAFTS / "page-01-candidate-61.png"
    graph = json.loads(Image.open(candidate).info["prompt"]) if candidate.is_file() else {}
    fingerprints = [node.get("is_changed") for node in graph.values() if node["class_type"] == "LoadImage"]
    check("a page whose PNG carries Pippa's sheet's SHA-256 on its LoadImage is recorded",
          not code and fingerprints == [[pippa]], f"{out.strip()[-160:]} {fingerprints}")
    check("and the graphs the tool sent carry no fingerprint of their own",
          len(comfy.sent) == 4 and sent and not any("is_changed" in node for node in sent))
    shutil.rmtree(root / PAGE_DRAFTS, ignore_errors=True)

    def refingerprinted(change):                    # the real pixels, with the embedded graph's fingerprints changed
        def serve(real):
            image = Image.open(io.BytesIO(real))
            graph = json.loads(image.info["prompt"])
            for node in graph.values():
                change(node)
            meta, out = PngInfo(), io.BytesIO()
            meta.add_text("prompt", json.dumps(graph))
            image.save(out, "PNG", pnginfo=meta)
            return out.getvalue()
        return serve
    loads = lambda node: node["class_type"] == "LoadImage"
    for label, change in [
            ("no fingerprint", lambda node: node.pop("is_changed", None)),
            ("another file's fingerprint", lambda node: loads(node) and node.update(is_changed=[sha(b"another")])),
            ("the fingerprint ComfyUI writes when its check fails (NaN)",
             lambda node: loads(node) and node.update(is_changed=float("nan"))),
            ("the fingerprint twice", lambda node: loads(node) and node.update(is_changed=[pippa, pippa])),
            ("a fingerprint on the KSampler too", lambda node: node["class_type"] == "KSampler"
             and node.update(is_changed=[pippa]))]:
        comfy = FakeComfy(bad_view={0: refingerprinted(change)})
        try:
            code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        finally:
            comfy.close()
        check(f"a page PNG with {label} is refused, nothing recorded",
              code and "isn't this recipe's render" in out and "its embedded graph is not the one" in out
              and "nothing was written" in out and not list((root / PAGE_DRAFTS).glob("page-01-*")),
              out.strip()[-200:])
    friend_drawn(root, "maya")
    child_drawn(root, "kennedi")
    references = [sha((root / CHILD_LOCKED / "kennedi.png").read_bytes()), pippa,
                  sha((root / FRIEND_LOCKED / "maya.png").read_bytes())]
    comfy = FakeComfy(bad_view={0: refingerprinted(lambda node: node.pop("is_changed", None))})
    try:
        code, out = run(root, "--server", comfy.url, "book-page", BOOK, "kennedi", 3)
    finally:
        comfy.close()
    check("a book page PNG with no fingerprint is refused too",
          code and "its embedded graph is not the one" in out and "nothing was written" in out, out.strip()[-200:])
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "book-page", BOOK, "kennedi", 3)
    finally:
        comfy.close()
    candidate = root / book_folder("kennedi", "drafts") / "page-03-candidate-61.png"
    graph = json.loads(Image.open(candidate).info["prompt"]) if candidate.is_file() else {}
    loaded = {node_id: node.get("is_changed") for node_id, node in graph.items() if node["class_type"] == "LoadImage"}
    check("a book page carries Kennedi's, Pippa's and Maya's fingerprints, in picture order, and is recorded",
          not code and [loaded[node_id] for node_id in sorted(loaded)] == [[digest] for digest in references],
          f"{out.strip()[-160:]} {loaded}")


def case_relocked_sheet(root):
    """A page is drawn from its cast's sheets as they were: re-locking a character fails it until it's redrawn."""
    drawn(root, "pippa")
    paged(root, 1)
    code, out = run(root, "lock", "pippa", "--seed", 94, "--force")
    code2, out2 = run(root, "selftest")
    check("re-locking Pippa fails the page lock drawn from her old sheet",
          not code and code2 and "page-01.recipe.json: its recorded references" in out2, out2.strip()[-240:])
    paged(root, 1, force=True)
    code, out = run(root, "selftest")
    check("redrawn and re-locked from the new sheet, it checks out", not code, out.strip()[-160:])
    sheet = root / LOCKED / "pippa.png"
    Image.open(sheet).convert("RGB").save(sheet)          # same pixels, graph dropped: the lock no longer holds
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 2)
        check("a page whose cast's sheet fails its lock checks is refused before uploading",
              code and "fail their checks" in out and "pippa.recipe.json" in out and not comfy.uploads,
              out.strip()[-200:])
    finally:
        comfy.close()


def case_story_edits(root):
    """A story snapshot is the published text, and a page lock is its page entry as planned."""
    drawn(root, "pippa")
    paged(root, 1)
    story_path = root / "stories" / f"{STORY}.json"
    original = story_path.read_text()
    story = json.loads(original)
    story["text"] = story["text"].replace("golden light", "silver light", 1)
    story_path.write_text(json.dumps(story))
    code, out = run(root, "selftest")
    check("editing the story text fails selftest", code and "does not hash to its recorded content_sha256" in out
          and "which has no story" in out, out.strip()[-240:])
    code, out = run(root, "--server", "http://127.0.0.1:9", "page", STORY, 2)
    check("and page refuses to draw from it", code and "can't be drawn from" in out, out.strip()[-160:])
    story = json.loads(original)
    story["pages"][0]["scene"] = "Pippa naps on a fallen log"
    story_path.write_text(json.dumps(story))
    code, out = run(root, "selftest")
    check("editing a locked page's entry fails that page lock", code and "page-01.recipe.json: its recorded entry" in out,
          out.strip()[-240:])


def case_page_lock_is_its_page(root):
    """A page lock's files are named for its page: page 1's picture can't pass as page 2's."""
    drawn(root, "pippa")
    paged(root, 1)
    locked = root / PAGE_LOCKED
    recipe = json.loads((locked / "page-01.recipe.json").read_text())
    recipe["files"] = {"page-02.png": recipe["files"]["page-01.png"]}
    recipe["source"] = f"{PAGE_DRAFTS}/page-02-candidate-83.png"
    (locked / "page-01.png").rename(locked / "page-02.png")
    (locked / "page-01.recipe.json").unlink()
    (locked / "page-02.recipe.json").write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("page 1's lock saved as page-02 fails selftest", code and "page 1's recipe under" in out, out.strip()[-200:])


def case_plan_check(root):
    """A page plan has one page per paragraph, casts of one to three canon characters, and times from the set."""
    story_path = root / "stories" / f"{STORY}.json"
    original = json.loads(story_path.read_text())

    def longer(story):
        story["text"] += "\n\nOne more paragraph."
        story["source"]["content_sha256"] = sha(story["text"].encode())

    def page_one(key, value):
        return lambda story: story["pages"][0].__setitem__(key, value)

    for label, mutate, why in [
            ("a paragraph more than there are pages", longer, "plans 7 pages for 8 paragraphs"),
            ("a cast member who isn't in the canon", page_one("cast", ["Gruffalo"]), "names someone who is not"),
            ("a cast of four", page_one("cast", ["Pippa", "Bramble", "Barnaby", "Bramble"]), "one to three different"),
            ("a time outside the set", page_one("time", "midnight"), "'midnight' is not one of"),
            ("a page with no scene", page_one("scene", " "), "page 1 has no scene")]:
        story = json.loads(json.dumps(original))
        mutate(story)
        story_path.write_text(json.dumps(story))
        code, out = run(root, "selftest")
        code2, out2 = run(root, "--server", "http://127.0.0.1:9", "page", STORY, 1)
        check(f"{label} fails selftest, and page refuses it", code and why in out and code2 and why in out2,
              (out + out2).strip()[-200:])
    story_path.write_text(json.dumps(original))
    code, out = run(root, "selftest")
    check("the plan as committed passes", not code and "1 stories" in out, out.strip()[-160:])


def renders(comfy):
    return len(comfy.images)


def page_drafts(root):
    folder = root / PAGE_DRAFTS
    return sorted(p.name for p in folder.iterdir()) if folder.is_dir() else []


def case_lost_comfy_keeps_finished_seeds(root):
    """A ComfyUI lost mid-set keeps the seeds that finished, and a re-run renders only the rest."""
    drawn(root, "pippa")
    comfy = FakeComfy(die_after=2)
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
    finally:
        comfy.close()
    check("losing ComfyUI after two seeds exits non-zero with a plain message, not a traceback",
          code and "Traceback" not in out and "lost the render of seed 83" in out
          and "kept page-01-candidate-61.png, page-01-candidate-72.png" in out, out.strip()[-240:])
    recipe = json.loads((root / PAGE_DRAFTS / "page-01-recipe.json").read_text())
    check("the two finished candidates and a recipe recording exactly them are in drafts",
          page_drafts(root) == ["page-01-candidate-61.png", "page-01-candidate-72.png", "page-01-recipe.json"]
          and sorted(recipe["candidates"]) == ["page-01-candidate-61.png", "page-01-candidate-72.png"]
          and all(recipe["candidates"][n] == sha((root / PAGE_DRAFTS / n).read_bytes()) for n in recipe["candidates"]),
          page_drafts(root))
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        check("a re-run renders only seeds 83 and 94, and writes the contact sheet",
              not code and renders(comfy) == 2 and "kept page-01-candidate-61.png from an earlier run" in out
              and "nothing to render" not in out and "page-01-contact-sheet.png" in page_drafts(root),
              f"{renders(comfy)} renders: {out.strip()[-200:]}")
    finally:
        comfy.close()
    code, out = run(root, "lock-page", STORY, 1, "--seed", 61)
    code2, out2 = run(root, "selftest")
    check("a seed kept from the first run locks, and selftest passes", not code and not code2,
          (out + out2).strip()[-200:])


def case_resume_needs_the_same_recipe(root):
    """A set is resumed only for the same recipe and ComfyUI version; otherwise every seed renders fresh."""
    drawn(root, "pippa")
    comfy = FakeComfy()
    try:
        run(root, "--server", comfy.url, "page", STORY, 1)
    finally:
        comfy.close()
    recipe_path = root / PAGE_DRAFTS / "page-01-recipe.json"
    current = recipe_path.read_text()
    legacy = json.loads(current)
    del legacy["set_writer"]                        # as the writer before #151 recorded a set: after all four renders
    recipe_path.write_text(json.dumps(legacy))
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        check("a set recorded by the earlier writer is never resumed: all four render fresh",
              not code and renders(comfy) == 4 and "kept" not in out, f"{renders(comfy)} renders")
    finally:
        comfy.close()
    before = {name: (root / PAGE_DRAFTS / name).read_bytes() for name in page_drafts(root)}
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        check("with all four seeds in for this recipe, a re-run renders nothing and says so",
              not code and renders(comfy) == 0 and "nothing to render" in out, out.strip()[-160:])
    finally:
        comfy.close()
    comfy = FakeComfy(die_after=0, version="other")     # another version means a fresh set, which dies at once
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
    finally:
        comfy.close()
    after = {name: (root / PAGE_DRAFTS / name).read_bytes() for name in page_drafts(root)}
    comfy = FakeComfy(version="other")
    try:
        code2, out2 = run(root, "--server", comfy.url, "page", STORY, 1)
        check("a run that fails before its first seed leaves the earlier set as it was; another ComfyUI version "
              "renders all four fresh", code and after == before and not code2 and renders(comfy) == 4
              and "nothing to render" not in out2,
              f"{out.strip()[-120:]} | {renders(comfy)} renders")
    finally:
        comfy.close()
    story_path = root / "stories" / f"{STORY}.json"
    story = json.loads(story_path.read_text())
    story["pages"][0]["scene"] = "Pippa hops along a fallen log, her paws empty"
    story_path.write_text(json.dumps(story))
    comfy = FakeComfy(die_after=1, version="other")     # the same version as the set on disk: only the plan changed
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        check("after a plan change the set starts fresh: one new seed, and the old contact sheet is gone",
              code and renders(comfy) >= 1 and "kept page-01-candidate-61.png in" in out
              and "page-01-contact-sheet.png" not in page_drafts(root), out.strip()[-200:])
    finally:
        comfy.close()
    code, out = run(root, "lock-page", STORY, 1, "--seed", 72)
    check("a stale candidate from the old set is refused by lock-page",
          code and "is not the bytes `page` rendered" in out, out.strip()[-160:])


def case_character_sets_resume_too(root):
    """character writes and resumes its sets through the same writer as page."""
    comfy = FakeComfy(die_after=1)
    try:
        code, out = run(root, "--server", comfy.url, "character", "barnaby")
    finally:
        comfy.close()
    comfy = FakeComfy()
    try:
        code2, out2 = run(root, "--server", comfy.url, "character", "barnaby")
        drafts = sorted(p.name for p in (root / DRAFTS).iterdir())
        check("a character set lost after one seed keeps it, and a re-run renders the other three",
              code and "kept barnaby-candidate-61.png" in out and not code2 and renders(comfy) == 3
              and "barnaby-contact-sheet.png" in drafts, f"{out.strip()[-120:]} | {out2.strip()[-120:]}")
    finally:
        comfy.close()
    comfy = FakeComfy(die_after=1)
    try:
        run(root, "--server", comfy.url, "character", "bramble")
    finally:
        comfy.close()
    kept = root / DRAFTS / "bramble-candidate-61.png"
    Image.open(kept).convert("RGB").save(kept)              # edited after rendering: no longer the recorded bytes
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "character", "bramble")
        check("a kept candidate edited since it rendered isn't kept: the re-run renders all four fresh",
              not code and renders(comfy) == 4 and "kept" not in out, out.strip()[-160:])
    finally:
        comfy.close()


def case_bad_replies_are_not_kept(root):
    """Resume needs a known ComfyUI version; a reply that isn't JSON is a lost server; a render must be a PNG of the
    recipe's size before it is recorded."""
    drawn(root, "pippa")
    comfy = FakeComfy(version=None)
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 1)
        check("a ComfyUI that doesn't report its version renders nothing: a set needs one known build",
              code and "doesn't report its version" in out and renders(comfy) == 0 and not page_drafts(root),
              f"{renders(comfy)} renders: {out.strip()[-160:]}")
    finally:
        comfy.close()
    for label, comfy in [("an empty version", FakeComfy(version="")),
                         ("a system field that isn't an object", FakeComfy(stats={"system": "broken"}))]:
        try:
            code, out = run(root, "--server", comfy.url, "page", STORY, 1)
            check(f"{label} in /system_stats is no known build: nothing renders, no traceback",
                  code and "doesn't report its version" in out and "Traceback" not in out and renders(comfy) == 0,
                  out.strip()[-160:])
        finally:
            comfy.close()
    comfy = FakeComfy(models={**MODEL_FILES, "CLIPLoader": (None, [])})
    try:
        code, out = run(root, "--server", comfy.url, "character", "bramble")
        check("an /object_info reply of an unknown shape exits plainly before rendering",
              code and "Traceback" not in out and "doesn't list clip_name" in out and renders(comfy) == 0,
              out.strip()[-160:])
    finally:
        comfy.close()
    comfy = FakeComfy(bad_history={1: b'{"job1": {"status": {}, "outputs": {"10": {"images": [{}]}}}}'})
    try:
        code, out = run(root, "--server", comfy.url, "character", "bramble")
        check("a /history entry without an image file exits plainly, keeping the seed that finished",
              code and "Traceback" not in out and "isn't a finished job with an image" in out
              and "kept bramble-candidate-61.png" in out, out.strip()[-200:])
    finally:
        comfy.close()
    for leftover in (root / DRAFTS).glob("bramble-*"):
        leftover.unlink()
    comfy = FakeComfy(upgrade_after=1)
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 2)
        recipe = json.loads((root / PAGE_DRAFTS / "page-02-recipe.json").read_text())
        check("a ComfyUI upgraded between seeds: the new build's seed isn't recorded, the run exits plainly",
              code and "changed from 'fake' to 'fake-new'" in out and "Traceback" not in out
              and sorted(recipe["candidates"]) == ["page-02-candidate-61.png"] and recipe["comfyui_version"] == "fake",
              out.strip()[-200:])
    finally:
        comfy.close()
    comfy = FakeComfy(bad_history={1: b"{"})
    try:
        code, out = run(root, "--server", comfy.url, "character", "bramble")
        check("a /history reply cut off mid-set exits plainly, keeping the seed that finished",
              code and "Traceback" not in out and "isn't JSON" in out and "kept bramble-candidate-61.png" in out,
              out.strip()[-200:])
    finally:
        comfy.close()
    small, jpeg = io.BytesIO(), io.BytesIO()
    Image.new("RGB", (64, 64), "white").save(small, "PNG")
    Image.new("RGB", (1328, 1328), "white").save(jpeg, "JPEG")
    cut = lambda real: real[:len(real) - 200]       # the real render, its embedded graph intact, the pixels cut off

    def regraphed(text):                            # the real pixels, with another embedded graph
        def serve(real):
            meta, out = PngInfo(), io.BytesIO()
            meta.add_text("prompt", text)
            Image.open(io.BytesIO(real)).save(out, "PNG", pnginfo=meta)
            return out.getvalue()
        return serve
    for label, broken in [("an HTTP 200 error page", b"<html>500 Internal Server Error</html>"), ("an empty body", b""),
                          ("a PNG of the wrong size", small.getvalue()), ("the real render cut off mid-file", cut),
                          ("a JPEG instead of SaveImage's PNG", jpeg.getvalue()),
                          ("seed 61's image served again for seed 72", "job0"),
                          ("the real render with a garbled embedded graph", regraphed("{")),
                          ("the real render with a KSampler whose inputs are a list",
                           regraphed(json.dumps({"11": {"class_type": "KSampler", "inputs": [72]}})))]:
        drafts = root / DRAFTS
        for leftover in drafts.glob("barnaby-*"):
            leftover.unlink()
        comfy = FakeComfy(bad_view={1: broken})
        try:
            code, out = run(root, "--server", comfy.url, "character", "barnaby")
        finally:
            comfy.close()
        recipe = json.loads((drafts / "barnaby-recipe.json").read_text())
        comfy = FakeComfy()
        try:
            code2, out2 = run(root, "--server", comfy.url, "character", "barnaby")
            check(f"{label} from /view is never recorded, and a re-run renders that seed",
                  code and "Traceback" not in out and sorted(recipe["candidates"]) == ["barnaby-candidate-61.png"]
                  and not code2 and renders(comfy) == 3, f"{out.strip()[-140:]} | {renders(comfy)} renders")
        finally:
            comfy.close()


def child_drawn(root, child="kennedi", seed=72):
    """Render a child's sheet candidates and lock one."""
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "child", child)
        assert not code, out
        code, out = run(root, "lock-child", child, "--seed", seed)
        assert not code, out
    finally:
        comfy.close()


def friend_drawn(root, friend="maya", seed=72):
    """Render a friend's sheet candidates and lock one."""
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "friend", friend)
        assert not code, out
        code, out = run(root, "lock-friend", friend, "--seed", seed)
        assert not code, out
    finally:
        comfy.close()


def book_folder(child, kind):
    return f"design-source/books/{BOOK}/{child}/{kind}"


def book_paged(root, child, number, seed=83, force=False):
    """Render a page of the proof story for a child, and lock one candidate."""
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "book-page", BOOK, child, number)
        assert not code, out
        code, out = run(root, "lock-book-page", BOOK, child, number, "--seed", seed, *(["--force"] if force else []))
        assert not code, out
    finally:
        comfy.close()


def named_scene(root):
    """Page 3 of the proof story told by name, as it was until 2026-12-23: a scene of three that uses no pictures."""
    path = root / "personal-stories" / f"{BOOK}.json"
    story = json.loads(path.read_text())
    story["pages"][2]["scene"] = ("{name} kneels at a mossy rock, gently touching moss pale and fine as silver silk, with "
                                  "tiny Pippa sitting on the rock beside {object} and Maya standing nearby holding her "
                                  "small lantern")
    path.write_text(json.dumps(story))


def tool(root):
    """The tool as a module, for its pure functions; every command is still run through its command line."""
    spec = importlib.util.spec_from_file_location("story_recipe", root / "tools/story-recipe.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def case_child_sheets(root):
    """A child's sheet renders from their profile -- a young girl or a young boy -- locks and checks out."""
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
        drafts = sorted(p.name for p in (root / CHILD_DRAFTS).iterdir()) if (root / CHILD_DRAFTS).is_dir() else []
        check("child renders four text renders, their four cleanups as candidates, a contact sheet and a recipe",
              not code and drafts == sorted([
            *(f"kennedi-candidate-{seed}.png" for seed in (61, 72, 83, 94)), "kennedi-contact-sheet.png", "kennedi-recipe.json",
            *(f"kennedi-render-{seed}.png" for seed in (61, 72, 83, 94))]), f"{out.strip()[-120:]} {drafts}")
        girl = json.loads((root / CHILD_DRAFTS / "kennedi-recipe.json").read_text())
        check("Kennedi's sheet is a young girl of 4 with brown skin and short pigtails, her look in its own sentences "
              "and no glasses",
              girl["kind"] == "child-sheet" and "A single young girl, about 4 years old" in girl["prompt"]
              and "She has brown skin, big round dark eyes" in girl["prompt"]
              and "two short, wavy pigtails at the sides of her head that end above her shoulders" in girl["prompt"]
              and "her forehead bare and smooth. She is wearing a cream collared polo" in girl["prompt"]
              and "glasses" not in girl["prompt"], girl["prompt"])
        check("a child's text render names exactly the three base-model files, and its cleanup the edit model's",
              [m["file"] for m in girl["models"]] == ["qwen-image-Q8_0.gguf", "qwen_2.5_vl_7b_fp8_scaled.safetensors",
                                                      "qwen_image_vae.safetensors"]
              and [m["file"] for m in girl["cleanup"]["models"]] == [EDIT_MODEL, "qwen_2.5_vl_7b_fp8_scaled.safetensors",
                                                                     "qwen_image_vae.safetensors"])
        run(root, "--server", comfy.url, "child", "leo")
        boy = json.loads((root / CHILD_DRAFTS / "leo-recipe.json").read_text())
        check("Leo's sheet is a young boy of 5, with round glasses",
              "A single young boy, about 5 years old" in boy["prompt"] and "He has deep brown skin" in boy["prompt"]
              and "green sneakers, and round glasses." in boy["prompt"], boy["prompt"])
        code, out = run(root, "lock-child", "kennedi", "--seed", 72)
        code2, out2 = run(root, "lock-child", "leo", "--seed", 61)
        locked = sorted(p.name for p in (root / CHILD_LOCKED).iterdir())
        check("lock-child writes each child's sheet, its text render and its recipe", not code and not code2 and locked == [
            "kennedi-render.png", "kennedi.png", "kennedi.recipe.json", "leo-render.png", "leo.png", "leo.recipe.json"],
              (out + out2).strip()[-160:])
        code, out = run(root, "selftest")
        check("and selftest passes", not code and "2 children, 2 child locks" in out, out.strip()[-200:])
    finally:
        comfy.close()
    locked = root / CHILD_LOCKED
    recipe = json.loads((locked / "leo.recipe.json").read_text())
    recipe["files"] = {"kennedi.png": recipe["files"]["leo.png"]}
    for name in ("kennedi.png", "kennedi.recipe.json", "leo.recipe.json"):
        (locked / name).unlink()
    (locked / "leo.png").rename(locked / "kennedi.png")
    (locked / "kennedi.recipe.json").write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("Leo's sheet saved as Kennedi's lock fails selftest", code and "under another child's name" in out,
          out.strip()[-200:])
    for args, why in [(("character", "kennedi"), "is not a character"), (("child", "pippa"), "is not a child"),
                      (("child", "Kennedi"), "is not a child"), (("book-page", BOOK, "pippa", 1), "is not a child"),
                      (("lock", "kennedi", "--seed", 72), "is not a character")]:
        code, out = run(root, "--server", "http://127.0.0.1:9", *args)
        check(f"{' '.join(map(str, args))} is refused: a child is never a canon character, nor the reverse",
              code and why in out, out.strip()[-160:])


def case_two_stage_sheets(root):
    """A v2 child or friend sheet is two renders at its seed: the v1 text render, then a cleanup on the edit model with
    the text render as picture 1. Both are recorded, locked and checked."""
    module = tool(root)
    sha = lambda data: hashlib.sha256(data).hexdigest()
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
        recipe = json.loads((root / CHILD_DRAFTS / "kennedi-recipe.json").read_text())
        drafts = root / CHILD_DRAFTS
        kennedi = json.loads((root / "children/kennedi.json").read_text())
        check("the text render is v1's text and render, so v2 keeps v1's prompt word for word",
              not code and recipe["template_version"] == "v2" and recipe["render_version"] == "v1"
              and recipe["prompt"] == module.child_prompt(module.CHILD_TEMPLATES["v1"], kennedi)
              and recipe["settings"] == module.RENDERS["v1"], out.strip()[-160:])
        check("the cleanup takes the pink off her cheeks and nose and keeps her skin, on PAGE_RENDERS v1",
              recipe["cleanup"]["prompt"] == "Take away the pink blush on the girl's cheeks and the pink on her nose. "
              "Keep her skin exactly the colour it is, and keep everything else in picture 1 exactly the same."
              and recipe["cleanup"]["render_version"] == "v1" and recipe["cleanup"]["settings"] == module.PAGE_RENDERS["v1"],
              recipe["cleanup"])
        check("the recipe records each text render's SHA-256, and each candidate's",
              recipe["renders"] == {f"kennedi-render-{s}.png": sha((drafts / f"kennedi-render-{s}.png").read_bytes())
                                    for s in (61, 72, 83, 94)}
              and recipe["candidates"] == {f"kennedi-candidate-{s}.png":
                                           sha((drafts / f"kennedi-candidate-{s}.png").read_bytes())
                                           for s in (61, 72, 83, 94)}, sorted(recipe["renders"]))
        inputs = lambda graph, node, key: [n["inputs"][key] for n in graph.values() if n["class_type"] == node]
        seeds = [seed for graph in comfy.sent for seed in inputs(graph, "KSampler", "seed")]
        check("each seed is its text render, then that render's cleanup at the same seed",
              seeds == [61, 61, 72, 72, 83, 83, 94, 94]
              and all(inputs(g, "UnetLoaderGGUF", "unet_name") == ["qwen-image-Q8_0.gguf"]
                      and inputs(g, "CLIPTextEncode", "text") == [recipe["prompt"], ""] for g in comfy.sent[0::2])
              and all(inputs(g, "UnetLoaderGGUF", "unet_name") == [EDIT_MODEL]
                      and inputs(g, "TextEncodeQwenImageEditPlus", "prompt") == [recipe["cleanup"]["prompt"], ""]
                      and inputs(g, "KSampler", "steps") == [40] for g in comfy.sent[1::2]), seeds)
        loads = [[n["inputs"]["image"] for n in graph.values() if n["class_type"] == "LoadImage"]
                 for graph in comfy.sent[1::2]]
        uploaded = {name: sha(data) for name, data in comfy.uploads.items()}
        check("a cleanup's one reference is its own seed's text render, uploaded under its SHA-256",
              loads == [[f"storybook-{recipe['renders'][f'kennedi-render-{s}.png']}.png"] for s in (61, 72, 83, 94)]
              and all(uploaded[name] == name[len("storybook-"):-len(".png")] for [name] in loads), loads)
        candidate = json.loads(Image.open(drafts / "kennedi-candidate-72.png").info["prompt"])
        check("the candidate is the cleanup, carrying its text render's fingerprint",
              [n["is_changed"] for n in candidate.values() if n["class_type"] == "LoadImage"]
              == [[recipe["renders"]["kennedi-render-72.png"]]])
        run(root, "--server", comfy.url, "child", "leo")
        leo = json.loads((root / CHILD_DRAFTS / "leo-recipe.json").read_text())
        check("a boy's cleanup says his cheeks, his nose and his skin",
              leo["cleanup"]["prompt"].startswith("Take away the pink blush on the boy's cheeks and the pink on his "
                                                  "nose. Keep his skin exactly the colour it is"), leo["cleanup"]["prompt"])
        run(root, "--server", comfy.url, "friend", "theo")
        theo = json.loads((root / FRIEND_DRAFTS / "theo-recipe.json").read_text())
        check("a friend's sheet has the same cleanup", theo["cleanup"]["prompt"] == leo["cleanup"]["prompt"]
              and sorted(theo["renders"]) == [f"theo-render-{s}.png" for s in (61, 72, 83, 94)])
    finally:
        comfy.close()
    render72 = drafts / "kennedi-render-72.png"
    kept = render72.read_bytes()
    Image.open(io.BytesIO(kept)).save(render72, pnginfo=PngInfo())     # same pixels, re-saved: other bytes
    code, out = run(root, "lock-child", "kennedi", "--seed", 72)
    check("lock-child refuses a text render edited after rendering",
          code and "kennedi-render-72.png is not the bytes `child` rendered" in out
          and not any((root / CHILD_LOCKED).glob("*")), out.strip()[-160:])
    render72.unlink()
    code, out = run(root, "lock-child", "kennedi", "--seed", 72)
    check("lock-child refuses a missing text render", code and "kennedi-render-72.png is missing" in out
          and not any((root / CHILD_LOCKED).glob("*")), out.strip()[-160:])
    render72.write_bytes(kept)
    code, out = run(root, "lock-child", "kennedi", "--seed", 72)
    locked = root / CHILD_LOCKED
    lock = json.loads((locked / "kennedi.recipe.json").read_text()) if (locked / "kennedi.recipe.json").is_file() else {}
    check("lock-child locks the cleaned sheet and its text render, and records both",
          not code and "locked design-source/children/locked/kennedi.png + kennedi-render.png + .recipe.json" in out
          and (locked / "kennedi-render.png").read_bytes() == kept
          and lock.get("files") == {"kennedi.png": sha((locked / "kennedi.png").read_bytes()),
                                    "kennedi-render.png": sha(kept)}, out.strip()[-160:])
    code, out = run(root, "selftest")
    check("and selftest passes", not code and "1 child locks" in out, out.strip()[-200:])
    other = (drafts / "kennedi-render-61.png").read_bytes()
    texts = {"kennedi.png": (locked / "kennedi.png").read_bytes(), "kennedi-render.png": kept,
             "kennedi.recipe.json": (locked / "kennedi.recipe.json").read_bytes()}

    def relock(swapped=None, **changes):
        """Write the lock with some files (swapped: name -> bytes, None to leave it out) and recipe keys changed; the
        recorded file digests follow the bytes unless files is one of the changes."""
        for name, data in {**texts, **(swapped or {})}.items():
            (locked / name).write_bytes(data) if data is not None else (locked / name).unlink()
        recipe = {**json.loads(texts["kennedi.recipe.json"]), **changes}
        recipe["files"] = {name: sha((locked / name).read_bytes()) for name in recipe["files"]
                           if (locked / name).is_file()} if "files" not in changes else changes["files"]
        (locked / "kennedi.recipe.json").write_text(json.dumps(recipe))

    bad_cleanup = {**lock.get("cleanup", {}), "prompt": "Take away the pink blush."}
    for label, swapped, changes, whys in [
            ("another seed's text render, its digest recorded", {"kennedi-render.png": other}, {},
             ["is not the text render its recipe records for seed 72", "kennedi-render.png: it was rendered at seed 61",
              "its embedded graph is not the one its recipe renders at seed 72"]),
            ("no text render", {"kennedi-render.png": None}, {},
             ["kennedi-render.png is not on disk, and kennedi.png is drawn from it"]),
            ("the text render locked as the sheet", {"kennedi.png": kept}, {},
             ["its embedded graph is not the one its recipe renders at seed 72"]),
            ("its recorded render digest changed", None, {"renders": {**lock.get("renders", {}),
                                                                      "kennedi-render-72.png": sha(other)}},
             ["is not the text render its recipe records for seed 72"]),
            ("its text render left out of its files", None, {"files": {"kennedi.png": sha(texts["kennedi.png"])}},
             ["a child lock owns kennedi-render.png, kennedi.png", "kennedi-render.png: no recipe owns it"]),
            ("no renders recorded", None, {"renders": None}, ["is not the text render its recipe records"]),
            ("its cleanup reworded", None, {"cleanup": bad_cleanup}, ["its recorded cleanup is not what the tool records"]),
            ("its cleanup on a model off the allowlist", None,
             {"cleanup": {**lock.get("cleanup", {}), "models": [{"role": "edit_unet", "file": "flux1-dev.gguf"}]}},
             ["is not on the licence allowlist"])]:
        relock(swapped, **changes)
        code, out = run(root, "selftest")
        check(f"a v2 lock with {label} fails selftest", code and all(why in out for why in whys), out.strip()[-300:])
        relock()
        code, out = run(root, "selftest")
        check("and putting it back makes it check out again", not code, out.strip()[-160:])


def case_two_stage_resume(root):
    """A seed of a two-stage sheet is recorded only once both renders pass: a ComfyUI lost between them, or a cleanup
    that isn't the recipe's, keeps the finished seeds and records nothing of that seed."""
    drafts = root / CHILD_DRAFTS
    no_edit_model = {**MODEL_FILES, "UnetLoaderGGUF": ("unet_name", ["qwen-image-Q8_0.gguf"])}
    for label, comfy_args, why in [
            ("that can't see the edit model", {"models": no_edit_model}, f"ComfyUI can't see {EDIT_MODEL}"),
            ("without the edit graph's nodes", {"nodes": NODES - {"TextEncodeQwenImageEditPlus"}},
             "ComfyUI has no TextEncodeQwenImageEditPlus node")]:
        comfy = FakeComfy(**comfy_args)
        try:
            code, out = run(root, "--server", comfy.url, "child", "kennedi")
        finally:
            comfy.close()
        check(f"a ComfyUI {label} is refused before anything renders",
              code and why in out and renders(comfy) == 0 and not drafts.exists(), out.strip()[-160:])
    comfy = FakeComfy(die_after=3)          # seed 61's two renders and seed 72's text render, then it goes away
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
    finally:
        comfy.close()
    names = sorted(p.name for p in drafts.iterdir())
    check("a ComfyUI lost during seed 72's cleanup keeps seed 61, and nothing of seed 72",
          code and "lost the render of seed 72" in out and "kept kennedi-candidate-61.png" in out
          and names == ["kennedi-candidate-61.png", "kennedi-recipe.json", "kennedi-render-61.png"],
          f"{out.strip()[-160:]} {names}")
    recipe_path = drafts / "kennedi-recipe.json"
    written = recipe_path.read_text()
    recipe_path.write_text(json.dumps({**json.loads(written), "renders": {}}))
    comfy = FakeComfy(die_after=0)
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
    finally:
        comfy.close()
    check("a set whose recipe doesn't record a kept seed's text render is not resumed",
          code and "lost the render of seed 61" in out and "nothing was written" in out, out.strip()[-160:])
    recipe_path.write_text(written)
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
        check("the same command renders only the missing seeds, two renders each",
              not code and "kept kennedi-candidate-61.png from an earlier run" in out and renders(comfy) == 6,
              f"{out.strip()[-160:]} | {renders(comfy)} renders")
    finally:
        comfy.close()
    (drafts / "kennedi-render-83.png").unlink()
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
        check("a set missing a recorded text render is rendered afresh", not code and renders(comfy) == 8,
              f"{out.strip()[-160:]} | {renders(comfy)} renders")
    finally:
        comfy.close()
    for path in drafts.iterdir():
        path.unlink()
    comfy = FakeComfy(bad_view={0: b"<html>502 Bad Gateway</html>"})     # seed 61's text render is an error page
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
    finally:
        comfy.close()
    check("a text render that isn't the recipe's is never cleaned up or recorded",
          code and "lost the render of seed 61" in out and "aren't an image" in out and "nothing was written" in out
          and renders(comfy) == 1 and not any(drafts.glob("kennedi-*.png")), f"{out.strip()[-200:]} | {renders(comfy)}")
    comfy = FakeComfy(bad_view={1: "job0"})     # seed 61's cleanup answered with its text render
    try:
        code, out = run(root, "--server", comfy.url, "child", "kennedi")
    finally:
        comfy.close()
    check("a cleanup that is not the recipe's cleanup is never recorded",
          code and "isn't this recipe's render" in out and "nothing was written" in out
          and not any(drafts.glob("kennedi-*.png")), out.strip()[-200:])


def case_v1_locks_still_hold(root):
    """Templates are versioned: a sheet locked under v1, before the cleanup, still checks out and still draws a book
    page, and re-locking moves its text render in or out with the template."""
    source = root / "tools/story-recipe.py"
    current = source.read_text()
    assert current.count('CHILD_TEMPLATE = "v2"') == 1
    source.write_text(current.replace('CHILD_TEMPLATE = "v2"', 'CHILD_TEMPLATE = "v1"'))     # the tool before v2
    child_drawn(root, "leo")
    source.write_text(current)
    locked = root / CHILD_LOCKED
    code, out = run(root, "selftest")
    check("Leo's v1 lock still checks out under the v2 tool", not code and "1 child locks" in out
          and sorted(p.name for p in locked.iterdir()) == ["leo.png", "leo.recipe.json"], out.strip()[-200:])
    v1_recipe = (locked / "leo.recipe.json").read_text()
    (locked / "leo.recipe.json").write_text(json.dumps({**json.loads(v1_recipe), "renders": {}}))
    code, out = run(root, "selftest")
    check("a v1 lock that records text renders fails selftest: only a two-stage sheet has them",
          code and "it records renders, which the tool does not" in out, out.strip()[-200:])
    (locked / "leo.recipe.json").write_text(v1_recipe)
    drawn(root, "pippa")
    friend_drawn(root, "maya")
    book_paged(root, "leo", 3)
    code, out = run(root, "selftest")
    check("and a book page drawn from it (and Maya's v2 sheet) locks and checks out",
          not code and "1 book page locks" in out, out.strip()[-200:])
    v1_lock = folder_state(locked)
    comfy = FakeComfy()
    try:
        run(root, "--server", comfy.url, "child", "leo")
    finally:
        comfy.close()
    code, out = run(root, "lock-child", "leo", "--seed", 61, "--force")
    code2, out2 = run(root, "selftest")
    check("re-locking Leo under v2 locks his text render too, and keeps the v1 lock his page was drawn from",
          not code and sorted(p.name for p in locked.iterdir()) == ["leo-render.png", "leo.png", "leo.recipe.json"]
          and not code2 and list(earlier(root, "child").values()) == [v1_lock], (out + out2).strip()[-200:])
    source.write_text(current.replace('CHILD_TEMPLATE = "v2"', 'CHILD_TEMPLATE = "v1"'))
    comfy = FakeComfy()
    try:
        run(root, "--server", comfy.url, "child", "leo")
        code, out = run(root, "lock-child", "leo", "--seed", 72, "--force")
    finally:
        comfy.close()
        source.write_text(current)
    code2, out2 = run(root, "selftest")
    check("re-locking him from a v1 set takes the v2 text render out of the lock, so nothing is left without an owner",
          not code and sorted(p.name for p in locked.iterdir()) == ["leo.png", "leo.recipe.json"]
          and "no recipe owns it" not in out2 and "leo.recipe.json" not in out2, (out + out2).strip()[-300:])


def case_profile_check(root):
    """A profile is a boy or a girl and nothing else, aged 2 to 8, named in letters, with a look in short phrases."""
    base = json.loads((root / "children" / "leo.json").read_text())
    path = root / "children" / "testkid.json"
    unwritten = lambda: not (root / "design-source").exists()

    def profile(**changes):
        made = json.loads(json.dumps(base))
        for key, value in changes.items():
            if key in made["appearance"] or key == "extra_look":
                made["appearance"][key] = value
            elif value is KeyError:
                del made[key]
            else:
                made[key] = value
        return made

    for label, made, why in [
            ('child "Boy"', profile(child="Boy"), "its child"), ('child "girl " (trailing space)', profile(child="girl "),
                                                                  "its child"),
            ('child "other"', profile(child="other"), "its child"), ('child ""', profile(child=""), "its child"),
            ("child 1", profile(child=1), "its child"), ('child ["boy"]', profile(child=["boy"]), "its child"),
            ("no child", profile(child=KeyError), "is not exactly"),
            ("age 1", profile(age=1), "its age"), ("age 9", profile(age=9), "its age"),
            ('age "4"', profile(age="4"), "its age"), ("age true", profile(age=True), "its age"),
            ("age 4.0", profile(age=4.0), "its age"),
            ("a 25-letter name", profile(name="A" + "b" * 24), "its name"), ("an empty name", profile(name=""), "its name"),
            ("a name with a digit", profile(name="Leo2"), "its name"),
            ("two spaces in a name", profile(name="Mary  Jane"), "its name"),
            ("a 241-character phrase", profile(skin="s" * 241), "its skin is not"),
            ("a phrase with a newline", profile(skin="deep brown\nskin"), "its skin is not"),
            ("an empty phrase", profile(hair="   "), "its hair is not"),
            ('glasses "yes"', profile(glasses="yes"), "its glasses"),
            ("an extra key", {**base, "favourite": "dinosaurs"}, "is not exactly"),
            ("an extra look", profile(extra_look="freckles"), "its appearance is not exactly"),
            ("no source", profile(source=" "), "no source")]:
        path.write_text(json.dumps(made))
        code, out = run(root, "--server", "http://127.0.0.1:9", "child", "testkid")
        code2, out2 = run(root, "selftest")
        check(f"{label} is refused by child and fails selftest",
              code and "can't be drawn from" in out and why in out and code2 and why in out2 and unwritten(),
              (out + out2).strip()[-200:])
    for label, made in [("age 2", profile(age=2)), ("age 8", profile(age=8)), ('"Mary-Jane"', profile(name="Mary-Jane")),
                        ('"D\'Andre"', profile(name="D'Andre")), ("a 24-letter name", profile(name="A" + "b" * 23)),
                        ("a 240-character phrase", profile(outfit="o" * 240)), ("a girl", profile(child="girl"))]:
        path.write_text(json.dumps(made))
        code, out = run(root, "--server", "http://127.0.0.1:9", "child", "testkid")
        code2, out2 = run(root, "selftest")
        check(f"{label} passes the profile check (child goes on to ComfyUI) and selftest",
              code and "unreachable" in out and not code2, (out + out2).strip()[-200:])


def case_personal_story_check(root):
    """A personal story fills in only the child's name and pronouns, and the child is in its cast."""
    story_path = root / "personal-stories" / f"{BOOK}.json"
    original = json.loads(story_path.read_text())

    def text(old, new):
        def mutate(story):
            story["text"] = story["text"].replace(old, new, 1)
            story["source"]["content_sha256"] = sha(story["text"].encode())
        return mutate

    def page_one(key, value):
        return lambda story: story["pages"][0].__setitem__(key, value)

    def page_cast_scene(number, cast, scene):
        def mutate(story):
            story["pages"][number - 1].update(cast=cast, scene=scene)
        return mutate

    def no_child(story):
        for page in story["pages"]:
            page["cast"] = ["Pippa"]

    for label, mutate, why in [
            ("an unknown slot", text("{subject} crouched", "{they} crouched"), "its text uses {they}"),
            ("an empty slot", text("{subject} crouched", "{} crouched"), "its text uses {}"),
            ("a format spec", text("{name} followed", "{name:>5} followed"), "its text uses {name:>5}"),
            ("a conversion", text("{name} followed", "{name!r} followed"), "its text uses {name!r}"),
            ("an attribute", text("{name} followed", "{name.upper} followed"), "its text uses {name.upper}"),
            ("a stray brace", text("{name} followed", "{name followed"), "its text has a stray brace"),
            ("an escaped brace in the text", text("{name} followed", "{{name}} followed"), "its text has an escaped brace"),
            ("an escaped brace in a scene", page_one("scene", "{{name}} crouches on the path"),
             "page 1's scene has an escaped brace"),
            ("a page that names the child but has no {child}", page_cast_scene(2, ["Pippa"], "{name} hugs tiny Pippa"),
             "page 2's scene fills in name but its cast has no {child}"),
            ("a page that calls the child by a pronoun but has no {child}",
             page_cast_scene(2, ["Pippa"], "tiny Pippa waves at {object}"), "page 2's scene fills in object but"),
            ("a page whose place is the child's but has no {child}",
             lambda s: (page_cast_scene(4, ["Pippa"], "tiny Pippa sleeps on soft moss")(s),
                        s["pages"][3].__setitem__("place", "{possessive} bed of moss")),
             "page 4's place fills in possessive but"),
            ("the child in the season", lambda s: s.__setitem__("season", "{name}'s autumn"),
             "its season fills in name, but it is the story's"),
            ("an escaped brace in the season", lambda s: s.__setitem__("season", "gentle {{name}} autumn"),
             "its season has an escaped brace"),
            ("a stray brace in the season", lambda s: s.__setitem__("season", "gentle autumn {"),
             "its season has a stray brace"),
            ("an unknown slot in the season", lambda s: s.__setitem__("season", "{weather} autumn"),
             "its season uses {weather}"),
            ("an unknown slot in the title", lambda s: s.__setitem__("title", "{kid} Meets Pippa"),
             "its title uses {kid}"),
            ("an unknown slot in a scene", page_one("scene", "{Name} crouches on the path"), "page 1's scene uses {Name}"),
            ("a cast member who is neither the child nor canon", page_one("cast", ["{kid}"]), "names someone who is not"),
            ("a cast of four", lambda s: s["pages"][2].__setitem__("cast", ["{child}", "Pippa", "Bramble", "Barnaby"]),
             "one to three different"),
            ("no child in any cast", no_child, "no page's cast has {child}"),
            ("text that doesn't hash to its record", lambda s: s.__setitem__("text", s["text"] + " Extra."),
             "does not hash")]:
        story = json.loads(json.dumps(original))
        mutate(story)
        story_path.write_text(json.dumps(story))
        code, out = run(root, "selftest")
        code2, out2 = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 1)
        check(f"{label} fails selftest, and book-page refuses it",
              code and why in out and code2 and "can't be drawn from" in out2 and why in out2, (out + out2).strip()[-200:])
    story = json.loads(json.dumps(original))
    page_cast_scene(2, ["Pippa"], "tiny Pippa waves hello from a big fern")(story)
    story_path.write_text(json.dumps(story))
    code, out = run(root, "selftest")
    check("a page without the child passes when nothing in it is the child", not code, out.strip()[-200:])
    story_path.write_text(json.dumps(original))
    clash = {**json.loads((root / "children" / "kennedi.json").read_text()), "name": "Pippa"}
    (root / "children" / "pippa-kid.json").write_text(json.dumps(clash))
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "pippa-kid", 1)
    check("a child named Pippa can't be the hero of a book with Pippa in it",
          code and "can't be the hero" in out and not (root / "design-source").exists(), out.strip()[-160:])
    (root / "children" / "pippa-kid.json").unlink()
    code, out = run(root, "selftest")
    check("the proof story as committed passes", not code and "3 personal stories" in out, out.strip()[-200:])


EDITION = "whispering-moss"
REFRAIN = "The lanterns dim, and the forest grows hushed."


def case_story_editions(root):
    """A personal story has 4 to 12 pages; a page's place and scene name everyone it casts and no one else, and
    never say "moon"; its text has no [cue]; and an edition of a daily story records a true edition_of and keeps the
    refrain."""
    path = root / "personal-stories" / f"{EDITION}.json"
    original = json.loads(path.read_text())
    real = json.loads((root / "stories" / f"{STORY}.json").read_text())

    def rehash(story):
        story["source"]["content_sha256"] = sha(story["text"].encode())

    def text(old, new):
        def mutate(story):
            assert old in story["text"], old
            story["text"] = story["text"].replace(old, new, 1)
            rehash(story)
        return mutate

    def page(number, **fields):
        return lambda story: story["pages"][number - 1].update(fields)

    def pages_of(count):
        """An original story (no edition_of) of count pages, cycling the edition's pages and paragraphs."""
        def mutate(story):
            paras = story["text"].split("\n\n")
            story["pages"] = [json.loads(json.dumps(story["pages"][i % 8])) for i in range(count)]
            story["text"] = "\n\n".join(paras[i % 8] for i in range(count))
            story["source"].pop("edition_of")
            rehash(story)
        return mutate

    def edition_of(value):
        return lambda story: story["source"].__setitem__("edition_of", value)

    def attempt(label, mutate, why=None):
        """why None: the story must pass selftest and book-page must take it; else both must refuse it with why."""
        story = json.loads(json.dumps(original))
        mutate(story)
        path.write_text(json.dumps(story))
        code, out = run(root, "selftest")
        code2, out2 = run(root, "--server", "http://127.0.0.1:9", "book-page", EDITION, "kennedi", 1)
        if why is None:
            check(f"{label} passes selftest", not code and "Traceback" not in out, out.strip()[-200:])
            check(f"{label}: book-page takes it (it fails only on reaching ComfyUI)",
                  "can't be drawn from" not in out2 and "Traceback" not in out2, out2.strip()[-200:])
        else:
            check(f"{label} fails selftest, and book-page refuses it",
                  code and why in out and "Traceback" not in out and code2 and "can't be drawn from" in out2
                  and why in out2, (out + out2).strip()[-240:])

    attempt("the first edition as committed", lambda story: None)
    check("it has eight pages, nobody casts more than three, and its friends are Maya and Theo",
          len(original["pages"]) == 8 and max(len(p["cast"]) for p in original["pages"]) == 3
          and {m for p in original["pages"] for m in p["cast"]} == {"{child}", "Pippa", "Bramble", "Barnaby", "Maya", "Theo"},
          "")
    check("it keeps the daily story's refrain exactly as often, and records the daily story's hash",
          original["text"].count(REFRAIN) == real["text"].count(REFRAIN) == 3
          and original["source"]["edition_of"] == {"story": STORY, "content_sha256": real["source"]["content_sha256"]},
          "")

    for count, why in [(3, "it has 3 pages; a personal story has 4 to 12"), (4, None), (12, None),
                       (13, "it has 13 pages; a personal story has 4 to 12")]:
        attempt(f"an original story of {count} pages", pages_of(count), why)

    for label, mutate, why in [
            ("a scene that names a canon character who isn't cast", page(1, scene="{name} follows tiny Pippa while "
             "Bramble watches"), "page 1's place or scene names Bramble, who is not in its cast"),
            ("a place that names a friend who isn't cast", page(2, place="a winding path where Theo waits"),
             "page 2's place or scene names Theo, who is not in its cast"),
            ("a name in another case", page(1, scene="{name} follows tiny Pippa while BRAMBLE watches"),
             "names Bramble"),
            ("a possessive name", page(3, cast=["{child}"], scene="{name} kneels at Pippa's moss"),
             "page 3's place or scene names Pippa"),
            ("a cast member the scene never names", page(2, scene="{name} and tiny Pippa hurry down the path"),
             "page 2's cast has Maya but its scene never names them"),
            ("a friend the scene never names", page(6, scene="tiny Pippa sits on the rock beside {name}, watching "
             "fireflies"), "page 6's cast has Theo but its scene never names them"),
            ("a canon character the scene never names", page(5, scene="{name} watches a small smooth stone"),
             "page 5's cast has Pippa but its scene never names them"),
            ("a child the scene never fills in", page(1, scene="tiny Pippa scurries over a fallen log"),
             "page 1's cast has {child} but its scene fills in no slot for the child"),
            ("a child known only by a place slot", lambda s: (page(1, scene="tiny Pippa scurries over a fallen log")(s),
                                                            page(1, place="{possessive} fallen log")(s)),
             "page 1's cast has {child} but its scene fills in no slot"),
            ("moon in a place", page(1, place="the Moon Berry Forest path"), "page 1's place says 'moon'"),
            ("moonlight in a scene", page(3, scene="{name} kneels in the moonlight by tiny Pippa"),
             "page 3's scene says 'moon'"),
            ("Moonlit in a scene", page(3, scene="{name} kneels by tiny Pippa in a Moonlit glade"),
             "page 3's scene says 'moon'"),
            ("MOON in a place", page(8, place="UNDER THE MOON"), "page 8's place says 'moon'"),
            ("a cue in the text", text("fallen log", "fallen log [pause]"), "a [cue] in square brackets"),
            ("an opening bracket alone", text("fallen log", "fallen log ["), "a [cue] in square brackets"),
            ("a closing bracket alone", text("fallen log", "fallen log ]"), "a [cue] in square brackets"),
            ("an edition of a story that isn't there", edition_of({"story": "no-such-story",
             "content_sha256": real["source"]["content_sha256"]}), "is not a story in stories/"),
            ("an edition of a path outside stories/", edition_of({"story": "../children/kennedi",
             "content_sha256": real["source"]["content_sha256"]}), "is not a story in stories/"),
            ("an edition recording a stale hash", edition_of({"story": STORY, "content_sha256": "0" * 64}),
             "as it was once"),
            ("an edition with no hash", edition_of({"story": STORY}), "is not exactly"),
            ("an edition with an extra key", edition_of({"story": STORY, "content_sha256":
             real["source"]["content_sha256"], "note": "x"}), "is not exactly"),
            ("an edition that isn't a record", edition_of(STORY), "is not exactly"),
            ("an edition with a hash that isn't text", edition_of({"story": STORY, "content_sha256": 5}),
             "is not exactly"),
            ("an edition one refrain short", text(" " + REFRAIN, ""), "holds the refrain"),
            ("an edition one refrain over", text("hushed.", "hushed. " + REFRAIN), "holds the refrain"),
            ("a page that isn't a record", lambda s: s["pages"].__setitem__(2, "a page"), "page 3 is not exactly"),
            ("a cast that isn't a list", page(2, cast="Maya"), "page 2's cast 'Maya' is not one to three"),
            ("a cast of something other than names", page(2, cast=[1, 2]), "page 2's cast [1, 2] names someone"),
            ("a scene that isn't text", page(2, scene=5), "page 2 has no scene")]:
        attempt(label, mutate, why)

    for label, mutate in [
            ("an original story, with no edition_of", lambda s: s["source"].pop("edition_of")),
            ("a place with a word that starts with a name", page(1, place="a fallen log near the Mayan ruins")),
            ("a place with a word that ends in a name", page(1, place="a fallen log near the Kamaya hollow")),
            ("a child known by each slot form", lambda s: (page(1, scene="{Subject} follows tiny Pippa over a "
                                                         "fallen log")(s),
                                                         page(2, scene="Maya waves tiny Pippa and {reflexive} on")(s))),
            ("moon in the text, where the pictures never read it", text("Moon Berry Forest", "Moon Berry Forest, by "
                                                                           "moonlight,"))]:
        attempt(label, mutate)

    path.write_text(json.dumps(original))
    daily_path = root / "stories" / f"{STORY}.json"
    daily_original = daily_path.read_text()
    for label, refrain in [("no refrain", None), ("a blank refrain", "  "), ("a refrain that isn't text", 5)]:
        daily = json.loads(daily_original)
        daily.pop("refrain") if refrain is None else daily.__setitem__("refrain", refrain)
        daily_path.write_text(json.dumps(daily))
        code, out = run(root, "selftest")
        check(f"an edition of a story with {label} is refused, not crashed on",
              code and "records no refrain to keep" in out and "Traceback" not in out, out.strip()[-200:])
    daily_path.write_text(daily_original)
    code, out = run(root, "selftest")
    check("and passes again once the daily story's refrain is back", not code, out.strip()[-200:])
    daily = json.loads(daily_original)
    daily["pages"][0]["scene"] += " under the moon, near Bramble"
    daily["text"] += " [pause]"
    daily["source"]["content_sha256"] = sha(daily["text"].encode())
    daily_path.write_text(json.dumps(daily))
    code, out = run(root, "selftest")
    check("the daily story, with a moon, a [cue] and an uncast name in it, is not held to the personal rules: the "
          "only failure is the edition's now-stale record of it",
          code and out.count("FAIL ") == 1 and f"personal-stories/{EDITION}.json" in out and "as it was once" in out,
          out.strip()[-300:])


def case_second_edition(root):
    """The second edition, "{name} and the Humming Bridge", is sound input: eight pages, Sora and Ravi, never more than
    three in a picture, the refrain three times, and no edition_of (Amendment 1 to story-editions)."""
    name = "humming-bridge"
    story = json.loads((root / "personal-stories" / f"{name}.json").read_text())
    daily = json.loads((root / "stories" / f"{STORY}.json").read_text())
    lights = {"morning", "day", "late-afternoon", "dusk", "evening", "night"}
    code, out = run(root, "selftest")
    check("it passes selftest, with three personal stories counted", not code and "3 personal stories" in out,
          out.strip()[-200:])
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", name, "kennedi", 1)
    check("book-page takes it as input (it stops at kennedi's missing sheet, not at the story)",
          code and "can't be drawn from" not in out and "has no locked sheet" in out, out.strip()[-200:])
    pages = story["pages"]
    check("it has eight pages, one per paragraph, and no cast over three",
          len(pages) == 8 == len(story["text"].split("\n\n")) and max(len(p["cast"]) for p in pages) == 3, "")
    check("its cast is the child, Sora, Ravi, Pippa and Bramble, and nobody else",
          {m for p in pages for m in p["cast"]} == {"{child}", "Sora", "Ravi", "Pippa", "Bramble"}, "")
    check("Sora is on five pages and Ravi on five",
          [sum(m in p["cast"] for p in pages) for m in ("Sora", "Ravi")] == [5, 5], "")
    check("every page's time is one of the six", all(p["time"] in lights for p in pages), "")
    check("it keeps the refrain three times, as the nightly stories do, and is not an edition of one",
          story["text"].count(daily["refrain"]) == 3 and "edition_of" not in story["source"], "")


def case_filling(root):
    """Boy fills in he, him, his, himself; girl fills in she, her, her, herself."""
    module = tool(root)
    story = json.loads((root / "personal-stories" / f"{BOOK}.json").read_text())
    kennedi, leo = (json.loads((root / "children" / f"{c}.json").read_text()) for c in ("kennedi", "leo"))
    slots = "{subject} {object} {possessive} {reflexive} / {Subject} {Object} {Possessive} {Reflexive}"
    check("a girl's slots", module.fill(slots, kennedi) == "she her her herself / She Her Her Herself",
          module.fill(slots, kennedi))
    check("a boy's slots", module.fill(slots, leo) == "he him his himself / He Him His Himself", module.fill(slots, leo))
    for profile, expected in [
            (kennedi, ["Kennedi Meets Pippa", "so she crouched down", "hopped onto Kennedi's open hand. She held very "
                       "still and smiled to herself. Her new friend", "Pippa giggled beside her.", "And she drifted"]),
            (leo, ["Leo Meets Pippa", "so he crouched down", "hopped onto Leo's open hand. He held very still and "
                   "smiled to himself. His new friend", "Pippa giggled beside him.", "And he drifted"])]:
        filled = module.fill(story["title"], profile) + " | " + module.fill(story["text"], profile)
        check(f"the proof story filled for {profile['name']}", all(part in filled for part in expected)
              and "{" not in filled, filled[:200])


PROMPT = ("soft storybook watercolor illustration, gentle warm palette, clean confident outlines, cozy picture-book style. "
          "{cast} drawn exactly as in their picture. {scene} A full-page storybook illustration with no text.")
# The two prompts the operator's accepted test pages were drawn from, written out: a change to either is a new test.
PAGE_3_PROMPT = PROMPT.format(
    cast="Kennedi is the girl in picture 1, Pippa is the dormouse in picture 2 and Maya is the girl in picture 3, each",
    scene="the girl from picture 1 kneels at a mossy rock, gently touching a patch of soft, pale silvery-green moss, "
          "with the tiny dormouse from picture 2 sitting on the rock beside the girl from picture 1 and the girl from "
          "picture 3 standing nearby holding her small lantern. The setting is a mossy rock near the Berry Brook, in "
          "gentle autumn, deep amber dusk light.")
PAGE_4_PROMPT = PROMPT.format(
    cast="Kennedi is the girl in picture 1 and Pippa is the dormouse in picture 2, each",
    scene="Kennedi sleeps curled up on soft moss, with tiny Pippa curled up fast asleep close beside her, both with "
          "their eyes gently closed. The setting is a soft bed of moss under the trees, in gentle autumn, quiet silver "
          "moonlight.")


def case_picture_scenes(root):
    """A personal story's scene may point at its cast's pictures instead of naming them: all of them, and only so."""
    module = tool(root)
    canon = module.load_canon()
    friends = module.load_friends(canon)
    kennedi, leo = (json.loads((root / "children" / f"{c}.json").read_text()) for c in ("kennedi", "leo"))
    story_path = root / "personal-stories" / f"{BOOK}.json"
    original = json.loads(story_path.read_text())

    def prompt(story, number, profile):
        return module.book_page_manifest(BOOK, "someone", number, "v2", "v1", story, profile, canon, {}, friends,
                                         None)["prompt"]

    check("page 3 of the proof story draws from the tested prompt", prompt(original, 3, kennedi) == PAGE_3_PROMPT,
          prompt(original, 3, kennedi)[150:])
    check("page 4 of the proof story draws from the tested prompt", prompt(original, 4, kennedi) == PAGE_4_PROMPT,
          prompt(original, 4, kennedi)[150:])

    def changed(number, **fields):
        story = json.loads(json.dumps(original))
        story["pages"][number - 1].update(fields)
        return story

    def whys(story):
        return module.story_problems(story, canon, personal=True, friends=friends)

    child, two, three = "{child}", ["{child}", "Pippa"], ["Maya", "Pippa", "{child}"]
    for label, number, cast, scene, filled in [
            ("the child alone", 1, [child], "the {picture1} crouches, and the {picture1} looks",
             "the {kid} from picture 1 crouches, and the {kid} from picture 1 looks"),
            ("a friend who is a boy", 1, ["Theo"], "the {picture1} crouches", "the boy from picture 1 crouches"),
            ("a friend alone", 1, ["Maya"], "the {picture1} crouches", "the girl from picture 1 crouches"),
            ("an animal alone", 1, ["Pippa"], "the {picture1} crouches", "the dormouse from picture 1 crouches"),
            ("the child and an animal", 2, two, "a {picture2} waves at the {picture1}",
             "a dormouse from picture 2 waves at the {kid} from picture 1"),
            ("three, the child last", 3, three, "the {picture3}, the {picture1} and the {picture2} walk",
             "the {kid} from picture 3, the girl from picture 1 and the dormouse from picture 2 walk")]:
        story = changed(number, cast=cast, scene=scene)
        check(f"a scene of pictures passes with {label}", not whys(story), whys(story))
        for profile in (kennedi, leo):
            wanted = filled.replace("{kid}", profile["child"])
            check(f"{label}: each slot is that member of the cast, for a {profile['child']}",
                  f"their picture. {wanted}. The setting" in prompt(story, number, profile)
                  or f"its picture. {wanted}. The setting" in prompt(story, number, profile),
                  prompt(story, number, profile)[150:])

    good = "the {picture1} kneels by the {picture2}"
    for label, story, why in [
            ("a slot past the end of a cast of two", changed(2, scene=good + " and the {picture3}"),
             "page 2's scene uses {picture3} but its cast has 2"),
            ("a slot past the end of a cast of one", changed(1, scene="the {picture1} and the {picture2} crouch"),
             "page 1's scene uses {picture2} but its cast has 1"),
            ("an unused slot for an animal", changed(2, scene="the {picture1} kneels"),
             "page 2's cast has Pippa but its scene never uses {picture2}"),
            ("an unused slot for the child", changed(2, scene="the {picture2} waves"),
             "page 2's cast has {child} but its scene never uses {picture1}"),
            ("an unused slot for a friend", changed(3, scene=good), "page 3's cast has Maya but its scene never uses {picture3}"),
            ("pictures mixed with the child's name", changed(2, scene=good + ", and {name} smiles"),
             "page 2's scene points at the pictures and also fills in name"),
            ("pictures mixed with the child's pronoun", changed(2, scene=good + " beside {object}"),
             "page 2's scene points at the pictures and also fills in object"),
            ("pictures mixed with a cast animal's name", changed(2, scene=good + ", and pippa waves"),
             "page 2's scene points at the pictures and also names Pippa"),
            ("pictures mixed with a cast friend's name",
             changed(3, scene="the {picture1}, the {picture2} and the {picture3}: Maya waves"),
             "page 3's scene points at the pictures and also names Maya"),
            ("pictures mixed with someone outside the cast", changed(2, scene=good + " near Bramble"),
             "names Bramble, who is not in its cast"),
            ("picture 0", changed(2, scene=good + " {picture0}"), "page 2's scene uses {picture0}"),
            ("picture 4", changed(3, scene="{picture1} {picture2} {picture3} {picture4}"), "page 3's scene uses {picture4}"),
            ("a picture with no number", changed(2, scene=good + " {picture}"), "page 2's scene uses {picture}"),
            ("a capital", changed(2, scene="{Picture1} by the {picture2}"), "page 2's scene uses {Picture1}"),
            ("an index", changed(2, scene=good + " {picture1[0]}"), "page 2's scene uses {picture1[0]}"),
            ("a conversion", changed(2, scene=good + " {picture1!r}"), "page 2's scene uses {picture1!r}"),
            ("a format", changed(2, scene=good + " {picture1:>9}"), "page 2's scene uses {picture1:>9}"),
            ("a picture in the place", changed(2, scene=good, place="beside the {picture1}"),
             "page 2's place uses {picture1}"),
            ("a picture in the title", {**original, "title": "{picture1} Meets Pippa"}, "its title uses {picture1}"),
            ("a picture in the season", {**original, "season": "{picture1} autumn"}, "its season uses {picture1}"),
            ("a picture in the text", {**original, "text": original["text"] + " {picture1}", "source": {
                **original["source"], "content_sha256": sha((original["text"] + " {picture1}").encode())}},
             "its text uses {picture1}"),
            ("a moon in a scene of pictures", changed(2, scene=good + " under the moon"), "page 2's scene says 'moon'")]:
        check(f"{label} is refused", any(why in found for found in whys(story)), whys(story))

    daily_path = root / "stories" / f"{STORY}.json"
    daily = json.loads(daily_path.read_text())
    check("the daily story passes as it is", not module.story_problems(daily, canon))
    text = daily["text"] + " {picture1}"
    for label, story in [
            ("scene", {**daily, "pages": [{**daily["pages"][0], "scene": "{picture1} waves"}, *daily["pages"][1:]]}),
            ("place", {**daily, "pages": [{**daily["pages"][0], "place": "by {picture1!r}"}, *daily["pages"][1:]]}),
            ("season", {**daily, "season": "{picture2} autumn"}), ("title", {**daily, "title": "{picture1}"}),
            ("text", {**daily, "text": text, "source": {**daily["source"], "content_sha256": sha(text.encode())}})]:
        found = module.story_problems(story, canon)
        check(f"a picture slot in a daily story's {label} is refused",
              any(f"{label} points at a picture" in why for why in found), found)

    story_path.write_text(json.dumps(changed(2, scene="the {picture1} kneels")))
    code, out = run(root, "selftest")
    code2, out2 = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 1)
    check("selftest and book-page both refuse the story, naming the page and why",
          code and code2 and all("page 2's cast has Pippa but its scene never uses {picture2}" in o for o in (out, out2)),
          (out + out2)[-200:])
    story_path.write_text(json.dumps(original))
    drawn(root, "pippa")
    child_drawn(root)
    friend_drawn(root)
    actors = root.parent / "actors.json"
    actors.write_text("[]")
    code, out = run(root, "--server", "http://127.0.0.1:9", "probe-book-scene", BOOK, "kennedi", 3, "--seed", 72,
                    "--actors", actors, "--output", root.parent / "proof")
    check("probe-book-scene refuses a scene that already points at the pictures",
          code and "already points at the pictures" in out and "Traceback" not in out, out[-200:])
    book_paged(root, "kennedi", 3)
    code, out = run(root, "selftest")
    recipe = json.loads((root / book_folder("kennedi", "locked") / "page-03.recipe.json").read_text())
    check("a page of pictures draws, locks and passes selftest, its scene recorded as written",
          not code and recipe["entry"] == original["pages"][2] and recipe["prompt"] == PAGE_3_PROMPT, out[-200:])
    story_path.write_text(json.dumps(changed(3, scene=original["pages"][2]["scene"] + " high")))
    code, out = run(root, "selftest")
    check("editing a scene of pictures fails the lock drawn from it", code and "page-03" in out, out[-200:])


def case_book_page_lock_selftest(root):
    """A book page renders for one child, from the child's, a friend's and an animal's locked sheets, locks and
    checks out."""
    named_scene(root)
    drawn(root, "pippa")
    friend_drawn(root, "maya")
    child_drawn(root, "kennedi")
    sheets = {"kennedi": (root / CHILD_LOCKED / "kennedi.png").read_bytes(),
              "pippa": (root / LOCKED / "pippa.png").read_bytes(), "maya": (root / FRIEND_LOCKED / "maya.png").read_bytes()}
    drafts_rel = book_folder("kennedi", "drafts")
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "book-page", BOOK, "kennedi", 3)
        drafts = sorted(p.name for p in (root / drafts_rel).iterdir()) if (root / drafts_rel).is_dir() else []
        check("book-page renders four candidates, a contact sheet and a recipe", not code and drafts == [
            "page-03-candidate-61.png", "page-03-candidate-72.png", "page-03-candidate-83.png",
            "page-03-candidate-94.png", "page-03-contact-sheet.png", "page-03-recipe.json"], f"{out.strip()[-160:]} {drafts}")
        check("ComfyUI received exactly the three locked sheets' bytes",
              comfy.uploads == {f"storybook-{sha(data)}.png": data for data in sheets.values()}, sorted(comfy.uploads))
        graph = json.loads(Image.open(root / drafts_rel / "page-03-candidate-61.png").info["prompt"])
        loads = {node_id: node["inputs"]["image"] for node_id, node in graph.items() if node["class_type"] == "LoadImage"}
        encoders = [node["inputs"] for node in graph.values() if node["class_type"] == "TextEncodeQwenImageEditPlus"]
        in_order = [f"storybook-{sha(sheets[name])}.png" for name in ("kennedi", "pippa", "maya")]
        check("both encoders get Kennedi's sheet as image1, then Pippa's and Maya's",
              len(encoders) == 2 and all([loads[e[f"image{i}"][0]] for i in (1, 2, 3)] == in_order for e in encoders),
              encoders)
        recipe = json.loads((root / drafts_rel / "page-03-recipe.json").read_text())
        check("the prompt calls her and Maya each the girl in their picture, and fills her name and pronouns in",
              "Kennedi is the girl in picture 1, Pippa is the dormouse in picture 2 and Maya is the girl in "
              "picture 3, each drawn exactly as in their picture. Kennedi kneels at a mossy rock" in recipe["prompt"]
              and "sitting on the rock beside her and Maya standing" in recipe["prompt"] and "{" not in recipe["prompt"],
              recipe["prompt"])
        maya = json.loads((root / "friends/maya.json").read_text())
        check("the recipe records the page entry as written, the profiles and the references by kind",
              "{name}" in recipe["entry"]["scene"] and recipe["profile"]["child"] == "girl"
              and recipe["friends"] == {"maya": maya} and recipe["references"] == [
                  {"kind": "child", "name": "kennedi", "sha256": sha(sheets["kennedi"])},
                  {"kind": "character", "name": "pippa", "sha256": sha(sheets["pippa"])},
                  {"kind": "friend", "name": "maya", "sha256": sha(sheets["maya"])}], recipe["references"])
        code, out = run(root, "lock-book-page", BOOK, "kennedi", 3, "--seed", 83)
        locked = sorted(p.name for p in (root / book_folder("kennedi", "locked")).iterdir())
        check("lock-book-page writes page-03.png and its recipe", not code and locked == ["page-03.png",
                                                                                          "page-03.recipe.json"],
              out.strip()[-160:])
        code, out = run(root, "selftest")
        check("and selftest passes", not code and "1 book page locks" in out, out.strip()[-200:])
    finally:
        comfy.close()
    child_drawn(root, "leo", seed=61)
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "book-page", BOOK, "leo", 1)
        recipe = json.loads((root / book_folder("leo", "drafts") / "page-01-recipe.json").read_text())
        check("for Leo, page 1 is the boy alone, with him in its scene",
              not code and "Leo is the boy in picture 1, each drawn" in recipe["prompt"]
              and "the leaves around him glowing" in recipe["prompt"] and len(comfy.uploads) == 1, recipe["prompt"])
    finally:
        comfy.close()


def case_book_lock_follows_its_inputs(root):
    """A book page lock is drawn from the profile, the story and the sheets as they were: changing any fails it."""
    drawn(root, "pippa")
    child_drawn(root, "kennedi")
    book_paged(root, "kennedi", 2)
    code, out = run(root, "selftest")
    check("the book page lock checks out to begin with", not code, out.strip()[-160:])
    profile_path, story_path = root / "children/kennedi.json", root / f"personal-stories/{BOOK}.json"
    profile, story = profile_path.read_text(), story_path.read_text()

    def edited(path, change):
        data = json.loads(path.read_text())
        change(data)
        path.write_text(json.dumps(data))

    def new_text(s):
        s["text"] = s["text"].replace("golden autumn", "crisp autumn", 1)
        s["source"]["content_sha256"] = sha(s["text"].encode())

    for label, change, whys, restore in [
            ("editing her profile", lambda: edited(profile_path, lambda p: p.__setitem__("age", 5)),
             ["page-02.recipe.json: its recorded profile", "kennedi.recipe.json: its recorded profile"],
             lambda: profile_path.write_text(profile)),
            ("editing the story text", lambda: edited(story_path, new_text),
             ["page-02.recipe.json: its recorded story_sha256"], lambda: story_path.write_text(story)),
            ("editing the page's entry",
             lambda: edited(story_path, lambda s: s["pages"][1].__setitem__("scene", "{name} waves at tiny Pippa")),
             ["page-02.recipe.json: its recorded entry"], lambda: story_path.write_text(story)),
            ("re-locking Pippa", lambda: run(root, "lock", "pippa", "--seed", 94, "--force"),
             ["page-02.recipe.json: its recorded references"],
             lambda: run(root, "lock", "pippa", "--seed", 72, "--force"))]:
        change()
        code, out = run(root, "selftest")
        check(f"{label} fails the book page lock", code and all(why in out for why in whys), out.strip()[-300:])
        restore()
        code, out = run(root, "selftest")
        check("and putting it back makes it check out again", not code, out.strip()[-160:])


def case_book_refusals(root):
    """Each refusal exits before writing a book page, and before rendering."""
    unwritten = lambda: not (root / "design-source/books").exists()
    for args, why in [(("the-gruffalo", "kennedi", 1), "is not a personal story"),
                      ((STORY, "kennedi", 1), "is not a personal story"),
                      ((BOOK, "nobody", 1), "is not a child"), ((BOOK, "kennedi", 0), "there is no page 0"),
                      ((BOOK, "kennedi", 5), "there is no page 5")]:
        code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", *args)
        check(f"book-page {' '.join(map(str, args))} is refused", code and why in out and unwritten(), out.strip()[-160:])
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 1)
    check("a child with no locked sheet is refused", code and "kennedi has no locked sheet" in out and unwritten(),
          out.strip()[-160:])
    child_drawn(root, "kennedi")
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 2)
    check("an animal in the cast with no locked sheet is refused", code and "pippa has no locked sheet" in out
          and unwritten(), out.strip()[-160:])
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 1)
    check("ComfyUI unreachable is refused, nothing written", code and "unreachable" in out and unwritten(),
          out.strip()[-160:])
    book_paged(root, "kennedi", 1, seed=72)
    locked = root / book_folder("kennedi", "locked")
    before = {p.name: p.read_bytes() for p in locked.iterdir()}
    code, out = run(root, "lock-book-page", BOOK, "kennedi", 1, "--seed", 50)
    check("a seed that wasn't rendered is refused", code and "not one of the rendered" in out, out.strip())
    code, out = run(root, "lock-book-page", BOOK, "kennedi", 1, "--seed", 83)
    check("replacing a book page lock without --force is refused", code and "page-01 is already locked" in out,
          out.strip())
    check("and those refusals changed nothing", {p.name: p.read_bytes() for p in locked.iterdir()} == before)
    elsewhere = root / book_folder("leo", "locked")
    shutil.copytree(locked, elsewhere)
    code, out = run(root, "selftest")
    check("Kennedi's page lock copied under Leo's book fails selftest",
          code and "'kennedi''s recipe under meeting-pippa/leo/page-01" in out, out.strip()[-200:])
    shutil.rmtree(elsewhere)
    sheet = root / CHILD_LOCKED / "kennedi.png"
    Image.open(sheet).convert("RGB").save(sheet)          # same pixels, graph dropped: the lock no longer holds
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "book-page", BOOK, "kennedi", 3)
        check("a child whose sheet fails its lock checks is refused before uploading",
              code and "fail their checks" in out and "kennedi.recipe.json" in out and not comfy.uploads,
              out.strip()[-200:])
    finally:
        comfy.close()


def case_friend_sheets(root):
    """A friend's sheet renders from their profile with the child template, locks and checks out; a friend is never a
    hero, and a hero is never a friend."""
    module = tool(root)
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "friend", "maya")
        drafts = sorted(p.name for p in (root / FRIEND_DRAFTS).iterdir()) if (root / FRIEND_DRAFTS).is_dir() else []
        check("friend renders four text renders, their four cleanups as candidates, a contact sheet and a recipe",
              not code and drafts == sorted([
            *(f"maya-candidate-{seed}.png" for seed in (61, 72, 83, 94)), "maya-contact-sheet.png", "maya-recipe.json",
            *(f"maya-render-{seed}.png" for seed in (61, 72, 83, 94))]), f"{out.strip()[-120:]} {drafts}")
        maya = json.loads((root / "friends/maya.json").read_text())
        girl = json.loads((root / FRIEND_DRAFTS / "maya-recipe.json").read_text())
        prefixes = sorted(node["inputs"]["filename_prefix"] for graph in comfy.sent for node in graph.values()
                          if node["class_type"] == "SaveImage")
        check("Maya's renders land in ComfyUI's output under storybook/friends/, apart from the children's",
              prefixes == sorted(f"storybook/friends/maya-{stage}{seed}" for seed in (61, 72, 83, 94)
                                 for stage in ("", "cleanup-"))
              and girl["graph"]["10"]["inputs"]["filename_prefix"] == "storybook/friends/maya", prefixes)
        check("Maya's sheet is the child template's prompt for her look: a young girl of 5",
              girl["kind"] == "friend-sheet" and girl["friend"] == "maya" and girl["template_version"] == "v2"
              and girl["prompt"] == module.child_prompt(module.CHILD_TEMPLATES["v2"], maya)
              and "A single young girl, about 5 years old" in girl["prompt"]
              and "She has deep brown skin, dark brown eyes, and black hair in two round puffs" in girl["prompt"],
              girl["prompt"])
        check("her recipe records her whole profile, and her personality and role never reach the prompt",
              girl["profile"] == maya and maya["personality"] not in girl["prompt"]
              and "friend" not in girl["prompt"].lower(), girl["prompt"])
        run(root, "--server", comfy.url, "friend", "theo")
        boy = json.loads((root / FRIEND_DRAFTS / "theo-recipe.json").read_text())
        check("Theo's sheet is a young boy of 4, with no glasses",
              "A single young boy, about 4 years old" in boy["prompt"] and "He has fair skin with light freckles"
              in boy["prompt"] and "glasses" not in boy["prompt"], boy["prompt"])
        run(root, "--server", comfy.url, "friend", "sora")
        sora = json.loads((root / FRIEND_DRAFTS / "sora-recipe.json").read_text())
        check("Sora's sheet has the template's round glasses", "white sneakers, and round glasses." in sora["prompt"],
              sora["prompt"])
        code, out = run(root, "lock-friend", "maya", "--seed", 72)
        code2, out2 = run(root, "lock-friend", "theo", "--seed", 61)
        locked = sorted(p.name for p in (root / FRIEND_LOCKED).iterdir())
        check("lock-friend writes each friend's sheet, its text render and its recipe", not code and not code2
              and locked == ["maya-render.png", "maya.png", "maya.recipe.json", "theo-render.png", "theo.png",
                             "theo.recipe.json"], (out + out2).strip()[-160:])
        code, out = run(root, "selftest")
        check("and selftest passes", not code and "4 friends, 2 friend locks" in out, out.strip()[-200:])
    finally:
        comfy.close()
    locked = root / FRIEND_LOCKED
    recipe = json.loads((locked / "theo.recipe.json").read_text())
    recipe["files"] = {"maya.png": recipe["files"]["theo.png"]}
    for name in ("maya.png", "maya.recipe.json", "theo.recipe.json"):
        (locked / name).unlink()
    (locked / "theo.png").rename(locked / "maya.png")
    (locked / "maya.recipe.json").write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("Theo's sheet saved as Maya's lock fails selftest", code and "under another friend's name" in out,
          out.strip()[-200:])
    for args, why in [(("friend", "kennedi"), "is not a friend"), (("lock-friend", "leo", "--seed", 72), "is not a friend"),
                      (("child", "maya"), "is not a child"), (("lock-child", "maya", "--seed", 72), "is not a child"),
                      (("book-page", BOOK, "maya", 1), "is not a child"), (("character", "maya"), "is not a character")]:
        code, out = run(root, "--server", "http://127.0.0.1:9", *args)
        check(f"{' '.join(map(str, args))} is refused: a friend is never a hero or a canon character, nor the reverse",
              code and why in out, out.strip()[-160:])


def case_friend_profile_check(root):
    """A friend profile is a child profile plus a personality phrase and a role, "friend" or "met"."""
    base = {**json.loads((root / "friends" / "maya.json").read_text()), "name": "Zuri"}
    path = root / "friends" / "testpal.json"
    unwritten = lambda: not (root / "design-source").exists()

    def profile(**changes):
        made = json.loads(json.dumps(base))
        for key, value in changes.items():
            if value is KeyError:
                del made[key]
            else:
                made[key] = value
        return made

    for label, made, why in [
            ('role "Friend"', profile(role="Friend"), "its role"), ('role "hero"', profile(role="hero"), "its role"),
            ('role ""', profile(role=""), "its role"), ("role 1", profile(role=1), "its role"),
            ("no role", profile(role=KeyError), "is not exactly"),
            ("no personality", profile(personality=KeyError), "is not exactly"),
            ("an empty personality", profile(personality="  "), "its personality is not"),
            ("a personality with a newline", profile(personality="bold\nand brave"), "its personality is not"),
            ("a 201-character personality", profile(personality="p" * 201), "its personality is not"),
            ("an extra key", {**base, "favourite": "kites"}, "is not exactly"),
            ('child "Boy" (the child rules apply)', profile(child="Boy"), "its child"),
            ("age 9 (the child rules apply)", profile(age=9), "its age"),
            ("no source (the child rules apply)", profile(source=""), "no source")]:
        path.write_text(json.dumps(made))
        code, out = run(root, "--server", "http://127.0.0.1:9", "friend", "testpal")
        code2, out2 = run(root, "selftest")
        check(f"{label} is refused by friend and fails selftest",
              code and "can't be drawn from" in out and why in out and code2 and why in out2 and unwritten(),
              (out + out2).strip()[-200:])
    for label, made in [('role "met"', profile(role="met")), ('role "friend"', profile(role="friend")),
                        ("a 200-character personality", profile(personality="p" * 200)), ("a boy", profile(child="boy"))]:
        path.write_text(json.dumps(made))
        code, out = run(root, "--server", "http://127.0.0.1:9", "friend", "testpal")
        code2, out2 = run(root, "selftest")
        check(f"{label} passes the friend check (friend goes on to ComfyUI) and selftest",
              code and "unreachable" in out and not code2, (out + out2).strip()[-200:])


def case_friend_names(root):
    """One name, one character: no friend shares a name with a canon character or another friend, in any case."""
    maya = json.loads((root / "friends" / "maya.json").read_text())
    for file_name, name, why in [("pippa-pal", "Pippa", "is also the name of the canon character Pippa"),
                                 ("maya-two", "maya", "is also the name of the friend maya"),
                                 ("bramble-pal", "BRAMBLE", "is also the name of the canon character Bramble")]:
        path = root / "friends" / f"{file_name}.json"
        path.write_text(json.dumps({**maya, "name": name}))
        code, out = run(root, "selftest")
        code2, out2 = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 1)
        code3, out3 = run(root, "--server", "http://127.0.0.1:9", "friend", "theo")
        code4, out4 = run(root, "lock-friend", "theo", "--seed", 72)
        check(f"a friend named {name!r} fails selftest, and book-page, friend and lock-friend refuse the roster",
              code and why in out and code2 and "the friends can't be drawn from" in out2 and why in out2
              and code3 and "the friends can't be drawn from" in out3
              and code4 and "the friends can't be drawn from" in out4, (out + out2 + out3 + out4).strip()[-240:])
        path.unlink()
    code, out = run(root, "selftest")
    check("the roster as committed passes", not code and "4 friends" in out, out.strip()[-200:])


def case_mixing_rule(root):
    """A personal story casts at least one friend and at least one canon character, so a book mixes children and
    animals; the hero can't share a friend's name."""
    story_path = root / "personal-stories" / f"{BOOK}.json"
    original = json.loads(story_path.read_text())

    def bramble_not_maya(story):
        story["pages"][2]["cast"] = ["{child}", "Pippa", "Bramble"]
        story["pages"][2]["scene"] = story["pages"][2]["scene"].replace("Maya standing nearby holding her",
                                                                        "Bramble standing nearby holding his")

    def theo_not_pippa(story):
        for page in story["pages"]:
            page["cast"] = ["Theo" if member == "Pippa" else member for member in page["cast"]]

    for label, mutate, why in [
            ("no friend in any cast (a kid and animals)", bramble_not_maya, "no page's cast has a friend"),
            ("no canon character in any cast", theo_not_pippa, "no page's cast has a character from"),
            ("a cast naming someone who is no character, child or friend",
             lambda s: s["pages"][2].__setitem__("cast", ["{child}", "Pippa", "Zara"]), "names someone who is not")]:
        story = json.loads(json.dumps(original))
        mutate(story)
        story_path.write_text(json.dumps(story))
        code, out = run(root, "selftest")
        code2, out2 = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 1)
        check(f"{label} fails selftest, and book-page refuses it",
              code and why in out and code2 and "can't be drawn from" in out2 and why in out2, (out + out2).strip()[-200:])
    story = json.loads(json.dumps(original))
    story["pages"][1]["cast"] = ["{child}", "Pippa", "Theo"]
    story["pages"][1]["scene"] += ", with Theo standing beside them"    # a cast member the scene names (story-editions)
    story_path.write_text(json.dumps(story))
    code, out = run(root, "selftest")
    check("a story with two friends and an animal passes", not code, out.strip()[-200:])
    module = tool(root)
    friends = {friend: json.loads((root / "friends" / f"{friend}.json").read_text()) for friend in ("maya", "theo")}
    page = module.book_page_manifest(BOOK, "kennedi", 2, module.PAGE_TEMPLATE, module.PAGE_RENDER, story,
                                     json.loads((root / "children/kennedi.json").read_text()), module.load_canon(), {},
                                     friends, None)
    check("a boy friend is drawn as the boy in his picture", {"name": "Theo", "drawn_as": "boy"} in page["cast"]
          and "Theo is the boy in picture 3" in page["prompt"], page["prompt"])
    story_path.write_text(json.dumps(original))
    clash = {**json.loads((root / "children" / "kennedi.json").read_text()), "name": "Maya"}
    (root / "children" / "maya-kid.json").write_text(json.dumps(clash))
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "maya-kid", 1)
    check("a child named Maya can't be the hero of a book with Maya in it",
          code and "can't be the hero" in out and "called Maya" in out and not (root / "design-source").exists(),
          out.strip()[-160:])
    (root / "children" / "maya-kid.json").unlink()
    code, out = run(root, "selftest")
    check("the revised proof story as committed passes", not code and "3 personal stories" in out, out.strip()[-200:])


def case_book_lock_follows_friends(root):
    """A book page draws on a friend's locked sheet: editing their profile fails the page lock, and a friend with no
    sound sheet is refused before rendering. (Re-locking them is case_earlier_pictures'.)"""
    drawn(root, "pippa")
    child_drawn(root, "kennedi")
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", BOOK, "kennedi", 3)
    check("a friend in the cast with no locked sheet is refused",
          code and "maya has no locked sheet -- run `friend maya`, then `lock-friend maya`, first" in out
          and not (root / "design-source/books").exists(), out.strip()[-160:])
    friend_drawn(root, "maya")
    book_paged(root, "kennedi", 3)
    code, out = run(root, "selftest")
    check("the book page lock with Maya checks out", not code and "1 book page locks" in out, out.strip()[-160:])
    clash = root / "friends/pippa-pal.json"
    clash.write_text(json.dumps({**json.loads((root / "friends/maya.json").read_text()), "name": "Pippa"}))
    code, out = run(root, "selftest")
    check("a friend named Pippa is the one problem: left out of the roster, it doesn't stand in for the canon Pippa "
          "in the page lock drawn with her", code and "is also the name of the canon character Pippa" in out
          and out.strip().endswith("; 1 problems"), out.strip()[-240:])
    clash.unlink()
    profile_path = root / "friends/maya.json"
    profile = profile_path.read_text()

    def edit_maya():
        data = json.loads(profile)
        data["appearance"]["outfit"] = "a red raincoat over a teal dress, and red rain boots"
        profile_path.write_text(json.dumps(data))

    edit_maya()
    code, out = run(root, "selftest")
    check("editing Maya's profile fails the book page lock", code and "page-03.recipe.json: its recorded friends" in out
          and "maya.recipe.json: its recorded profile" in out, out.strip()[-300:])
    profile_path.write_text(profile)
    code, out = run(root, "selftest")
    check("and putting it back makes it check out again", not code, out.strip()[-160:])
    sheet = root / FRIEND_LOCKED / "maya.png"
    Image.open(sheet).convert("RGB").save(sheet)          # same pixels, graph dropped: the lock no longer holds
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "book-page", BOOK, "kennedi", 3)
        check("a friend whose sheet fails its lock checks is refused before uploading",
              code and "fail their checks" in out and "maya.recipe.json" in out and not comfy.uploads,
              out.strip()[-200:])
    finally:
        comfy.close()


def case_lightning_pages(root):
    """Page render v2 loads the Lightning LoRA onto the edit model at 4 steps and cfg 1. A v1 page still checks out,
    a recipe can neither add the LoRA to v1 nor drop it from v2, and ComfyUI must list it before anything renders."""
    drawn(root, "pippa")
    drawn(root, "bramble", seed=61)
    source = root / "tools/story-recipe.py"
    current = source.read_text()
    paged(root, 4)                                       # the selected V1 baseline
    lock_path = root / PAGE_LOCKED / "page-04.recipe.json"
    v1 = json.loads(lock_path.read_text())
    check("a v1 page names no LoRA and samples 40 steps at cfg 4",
          v1["render_version"] == "v1" and [m["role"] for m in v1["models"]] == ["edit_unet", "clip", "vae"]
          and v1["settings"]["steps"] == 40 and v1["settings"]["cfg"] == 4.0, v1["models"])
    code, out = run(root, "selftest")
    check("and its lock checks out", not code and "1 page locks" in out, out.strip()[-200:])
    lightning = {"role": "edit_lightning", "file": LIGHTNING, "source": "lightx2v/Qwen-Image-Edit-2511-Lightning",
                 "license": "apache-2.0", "sha256": "22226e8d05d354bb356627d428809f5afd7819399b077238a2b70a82883a904f"}
    lock_path.write_text(json.dumps({**v1, "models": [*v1["models"], lightning]}))
    code, out = run(root, "selftest")
    check("a v1 recipe that adds the LoRA fails selftest",
          code and "page-04.recipe.json: its recorded models is not what the tool records" in out, out.strip()[-200:])
    lock_path.write_text(json.dumps(v1))

    # Historical V2 lock fixture: emulate its old default in a fresh draft folder, preserving the V1 set.
    (root / PAGE_DRAFTS).rename(root.parent / "v1-page-drafts")
    assert current.count('PAGE_TEMPLATE, PAGE_RENDER = "v2", "v1"') == 1
    source.write_text(current.replace('PAGE_TEMPLATE, PAGE_RENDER = "v2", "v1"', 'PAGE_TEMPLATE, PAGE_RENDER = "v2", "v2"'))
    try:
        paged(root, 4, force=True)
    finally:
        source.write_text(current)
    v2 = json.loads(lock_path.read_text())
    graph = json.loads(Image.open(root / PAGE_LOCKED / "page-04.png").info["prompt"])
    ids = {node["class_type"]: node_id for node_id, node in graph.items()}
    loras = [node["inputs"] for node in graph.values() if node["class_type"] == "LoraLoaderModelOnly"]
    sampler = graph[ids["KSampler"]]["inputs"]
    check("a v2 page names the edit model, encoder, VAE and the Lightning LoRA",
          v2["render_version"] == "v2" and v2["models"] == [*v1["models"], lightning], v2["models"])
    check("its graph loads the LoRA at strength 1.0 onto the edit model, which then feeds the sampler's chain",
          loras == [{"model": [ids["UnetLoaderGGUF"], 0], "lora_name": LIGHTNING, "strength_model": 1.0}]
          and graph[ids["ModelSamplingAuraFlow"]]["inputs"]["model"] == [ids["LoraLoaderModelOnly"], 0], loras)
    check("and samples 4 steps at cfg 1", sampler["steps"] == 4 and sampler["cfg"] == 1.0, sampler)
    code, out = run(root, "selftest")
    check("the v2 lock checks out", not code and "1 page locks" in out, out.strip()[-200:])
    saved = {p.name: p.read_bytes() for p in (root / PAGE_DRAFTS).iterdir()}
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 4)
        check("the restored V1 default cannot overwrite historical V2 drafts",
              code != 0 and "page format" in out and not comfy.sent
              and saved == {p.name: p.read_bytes() for p in (root / PAGE_DRAFTS).iterdir()}, out)
    finally:
        comfy.close()
    for label, models, why in [
            ("a v2 recipe without the LoRA", v2["models"][:-1],
             "page-04.recipe.json: its recorded models is not what the tool records"),
            ("a v2 recipe naming the 8-step LoRA, which has no licence row",
             [*v2["models"][:-1], {**lightning, "file": "Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors"}],
             "not on the licence allowlist")]:
        lock_path.write_text(json.dumps({**v2, "models": models}))
        code, out = run(root, "selftest")
        check(f"{label} fails selftest", code and why in out, out.strip()[-200:])
    lock_path.write_text(json.dumps(v2))

    no_lora = {**MODEL_FILES, "LoraLoaderModelOnly": ("lora_name", [])}
    comfy = FakeComfy(models=no_lora)
    try:
        code, out = run(root, "--server", comfy.url, "page", STORY, 4, "--render-version", "v2")
        check("a ComfyUI that doesn't list the LoRA gets no render, and the tool says where to look",
              code and f"can't see {LIGHTNING}" in out and "extra_model_paths.yaml" in out and not comfy.sent,
              out.strip()[-200:])
        code, out = run(root, "--server", comfy.url, "child", "leo")
        check("a child sheet's cleanup is still render v1, so it needs no LoRA", not code, out.strip()[-200:])
    finally:
        comfy.close()


def case_render_comparisons(root):
    """Explicit page render versions have isolated, resumable comparison sets; normal drafts stay unchanged."""
    drawn(root, "pippa")
    drawn(root, "bramble")
    child_drawn(root)
    comfy = FakeComfy()
    try:
        for command, folder in [(("page", STORY, 4), PAGE_DRAFTS),
                                (("book-page", BOOK, "kennedi", 2), book_folder("kennedi", "drafts"))]:
            code, out = run(root, "--server", comfy.url, *command)
            assert code == 0, out
            drafts = root / folder
            before = {p.name: p.read_bytes() for p in drafts.iterdir()}
            recipes = []
            for version in ("v1", "v2"):
                code, out = run(root, "--server", comfy.url, *command, "--render-version", version)
                assert code == 0, out
                comparison = drafts.parent / "comparisons" / version
                recipe = json.loads(next(comparison.glob("*-recipe.json")).read_text())
                recipes.append(recipe)
                check(f"{command[0]} comparison uses {version}", recipe["render_version"] == version)
                sampler = next(n["inputs"] for n in comfy.sent[-1].values() if n["class_type"] == "KSampler")
                check("actual sampler receives the selected settings",
                      (sampler["steps"], sampler["cfg"]) == ((40, 4.0) if version == "v1" else (4, 1.0)))
                if version == "v1":
                    old_comparison = {p.name: p.read_bytes() for p in comparison.iterdir()}
                else:
                    first = comparison.parent / "v1"
                    check("v2 leaves v1 comparison bytes intact",
                          old_comparison == {p.name: p.read_bytes() for p in first.iterdir()})
                check("comparison output does not suggest locking it", "lock-page" not in out and "lock-book-page" not in out)
                count = len(comfy.sent)
                code, out = run(root, "--server", comfy.url, *command, "--render-version", version)
                check("same-version comparison resumes without new jobs", code == 0 and len(comfy.sent) == count, out)
            check("versions retain identical prompts, references and seeds",
                  all(recipes[0][key] == recipes[1][key] for key in ("prompt", "references", "seeds")))
            check("comparison preserves every normal draft byte", before == {p.name: p.read_bytes() for p in drafts.iterdir()})
            for invalid in ("", "v0", "unknown-render-version", "../drafts", "0"):
                count = len(comfy.sent)
                code, out = run(root, "--server", comfy.url, *command, "--render-version", invalid)
                check("invalid version refused before rendering", code != 0 and "invalid choice" in out and len(comfy.sent) == count, out)
    finally:
        comfy.close()


def readiness(root, story=BOOK, child="kennedi"):
    code, out = run(root, "--server", "http://127.0.0.1:9", "book-ready", story, child)
    assert out.lstrip().startswith("{"), out
    return code, json.loads(out)


def case_book_ready_missing(root):
    """All absent references and their pages are reported without writing art or contacting ComfyUI."""
    before = {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}
    code, report = readiness(root)
    refs = {(r["kind"], r["name"]): r for r in report["references"]}
    check("a missing book is not reference-ready", code == 1 and report["references_ready"] is False)
    check("every unique cast reference is reported once", set(refs) == {("child", "kennedi"), ("character", "pippa"), ("friend", "maya")})
    check("shared and later-page dependencies have exact page mappings",
          refs[("child", "kennedi")]["pages"] == [1, 2, 3, 4] and refs[("character", "pippa")]["pages"] == [2, 3, 4]
          and refs[("friend", "maya")]["pages"] == [3])
    check("missing records all carry problems", all(r["problems"] for r in refs.values()))
    check("report states runtime is unchecked", report["scope"] == "reference-sheets-only" and report["runtime_checked"] is False)
    check("readiness writes no file", before == {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()})
    for args in (("no-such-story", "kennedi"), (BOOK, "../kennedi"), (BOOK, "")):
        code, out = run(root, "book-ready", *args)
        check("unknown story or invalid child is refused", code != 0 and "Traceback" not in out, out)


def case_book_ready_valid_and_invalid(root):
    """Valid and partial books, stale bytes, malformed recipes and PNGs agree with actual page generation."""
    drawn(root, "pippa")
    child_drawn(root)
    code, report = readiness(root)
    check("partial book reports only Maya blocked", code == 1 and [r["name"] for r in report["references"] if r["problems"]] == ["maya"])
    friend_drawn(root)
    code, report = readiness(root)
    check("complete references pass even with no book-page locks", code == 0 and report["references_ready"] is True)
    book_paged(root, "kennedi", 3)
    png = root / FRIEND_LOCKED / "maya.png"
    recipe = root / FRIEND_LOCKED / "maya.recipe.json"
    good_png, good_recipe = png.read_bytes(), recipe.read_bytes()
    for label, bad_recipe, bad_png in (("malformed JSON", b"{", good_png),
                                        ("wrong JSON type", b"[]", good_png),
                                        ("unreadable PNG", good_recipe, b"not an image")):
        recipe.write_bytes(bad_recipe)
        png.write_bytes(bad_png)
        code, report = readiness(root)
        maya = next(r for r in report["references"] if r["name"] == "maya")
        check(f"{label} is an invalid reference, not a crash", code == 1 and bool(maya["problems"]))
        comfy = FakeComfy()
        try:
            code, out = run(root, "--server", comfy.url, "book-page", BOOK, "kennedi", 3)
            check(f"{label} also stops generation before model calls", code != 0 and "Traceback" not in out and not comfy.sent, out)
        finally:
            comfy.close()
    recipe.write_bytes(good_recipe)
    png.write_bytes(good_png)
    code, report = readiness(root)
    check("restored reference is ready again", code == 0 and report["references_ready"] is True)
    recipe.unlink()
    code, report = readiness(root)
    check("PNG without recipe cannot pass readiness", code == 1 and any(r["name"] == "maya" and r["problems"] for r in report["references"]))


def runtime_stats(**system):
    return {"system": {"comfyui_version": "fake", "os": "linux", "python_version": "3.13",
                       "pytorch_version": "2.8", "embedded_python": False, "argv": ["main.py", "--cache-none"], **system},
            "devices": [{"name": "fake-gpu", "type": "cuda", "index": 0, "vram_free": 10}]}


def case_runtime_record_and_resume(root):
    """Server-reported runtime records participate in resume; allocation counters do not."""
    def draw(stats):
        comfy = FakeComfy(stats=stats)
        try:
            code, out = run(root, "--server", comfy.url, "character", "pippa")
            assert code == 0, out
            return len(comfy.sent)
        finally:
            comfy.close()
    draw(runtime_stats())
    recipe_path = root / DRAFTS / "pippa-recipe.json"
    recipe = json.loads(recipe_path.read_text())
    assert "runtime" in recipe, "render recipe has no runtime provenance"
    check("recipe records observed system/device fields", recipe["runtime"]["system"] == runtime_stats()["system"]
          and recipe["runtime"]["devices"] == [{"name": "fake-gpu", "type": "cuda", "index": 0}])
    check("unattested facts are explicitly unknown", "model_file_bytes" in recipe["runtime"]["unverified"]
          and "custom_node_revisions" in recipe["runtime"]["unverified"])
    changed = runtime_stats();changed["devices"][0]["vram_free"] = 999
    check("memory fluctuations do not rerender", draw(changed) == 0)
    for label, stats in (("Python", runtime_stats(python_version="3.14")),
                         ("PyTorch", runtime_stats(python_version="3.14", pytorch_version="2.9")),
                         ("launch arguments", runtime_stats(argv=["main.py", "--fast"]))):
        check(f"changed {label} starts a fresh set", draw(stats) == 4)
    changed = runtime_stats(argv=["main.py", "--fast"]);changed["devices"][0]["name"] = "other-gpu"
    check("changed device starts a fresh set", draw(changed) == 4)
    legacy = json.loads(recipe_path.read_text());legacy.pop("runtime");legacy["set_writer"] = 1
    recipe_path.write_text(json.dumps(legacy))
    check("older sets without runtime are not resumed", draw(changed) == 4)
    code, out = run(root, "lock", "pippa", "--seed", 72)
    code2, out2 = run(root, "selftest")
    check("runtime metadata does not break locking", code == code2 == 0, out + out2)
    lock = root / LOCKED / "pippa.recipe.json";d=json.loads(lock.read_text());d.pop("runtime");d["set_writer"] = 1;lock.write_text(json.dumps(d))
    code, out = run(root, "selftest")
    check("legacy locks remain valid", code == 0, out)


def case_runtime_drift_and_validation(root):
    """Invalid snapshots fail before jobs; drift rejects a new seed and retains previously completed candidates."""
    def changing(fake):
        return runtime_stats(pytorch_version="2.8" if len(fake.images) < 2 else "2.9")
    comfy = FakeComfy(stats=changing)
    try:
        code, out = run(root, "--server", comfy.url, "character", "pippa")
        recipe = json.loads((root / DRAFTS / "pippa-recipe.json").read_text())
        check("runtime drift discards the changed seed", code != 0 and "runtime changed" in out
              and list(recipe["candidates"]) == ["pippa-candidate-61.png"], out)
    finally:
        comfy.close()
    for field, bad in (("argv", "--fast"), ("argv", [False]), ("pytorch_version", 0), ("embedded_python", "false")):
        comfy = FakeComfy(stats=runtime_stats(**{field: bad}))
        try:
            code, out = run(root, "--server", comfy.url, "character", "bramble")
            check("malformed runtime fails before jobs", code != 0 and not comfy.sent and "Traceback" not in out, out)
        finally:
            comfy.close()
    invalid_devices = ("gpu", ["gpu"], [{"name": "good", "type": "cuda", "index": 0}, False], [{"name": "gpu", "index": False}])
    for devices in invalid_devices:
        stats = runtime_stats();stats["devices"] = devices
        comfy = FakeComfy(stats=stats)
        try:
            code, out = run(root, "--server", comfy.url, "character", "bramble")
            check("malformed or mixed devices fail before jobs", code != 0 and not comfy.sent and "Traceback" not in out, out)
        finally:
            comfy.close()
    def changed_before_job(fake):
        fake.stats_reads = getattr(fake, "stats_reads", 0) + 1
        return runtime_stats(pytorch_version="2.8" if fake.stats_reads == 1 else "2.9")
    comfy = FakeComfy(stats=changed_before_job)
    try:
        code, out = run(root, "--server", comfy.url, "character", "barnaby")
        check("runtime drift before a seed queues no job", code != 0 and not comfy.sent and "runtime changed before" in out, out)
    finally:
        comfy.close()
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "character", "bramble")
        d = json.loads((root / DRAFTS / "bramble-recipe.json").read_text())
        check("older server responses retain explicit missing values", code == 0 and d["runtime"]["system"]["pytorch_version"] is None
              and d["runtime"]["devices"] is None)
    finally:
        comfy.close()


def case_paired_proof(root):
    """One matched real-CLI pair, isolated from art; incomplete or changed-runtime pairs fail closed."""
    drawn(root, "pippa")
    drawn(root, "bramble")
    child_drawn(root)
    before = {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}
    args = ("compare-book-page", BOOK, "kennedi", 2, "--seed", 72)
    output = root.parent / "pair"
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, *args, "--output", output)
        check("paired CLI completes with exactly two renders", code == 0 and len(comfy.sent) == 2, out)
        if code:
            return
        receipt = json.loads((output / "comparison.json").read_text())
        recipes = [receipt["renders"][v]["recipe"] for v in ("v1", "v2")]
        samplers = [g["11"]["inputs"] for g in comfy.sent]
        check("pair uses actual slow/Lightning graphs at the same seed",
              [(x["seed"], x["steps"], x["cfg"]) for x in samplers] == [(72, 40, 4.0), (72, 4, 1.0)]
              and "14" not in comfy.sent[0] and comfy.sent[1]["14"]["inputs"]["lora_name"] == LIGHTNING)
        check("pair preserves the same prompt, ordered reference bytes, profile and template",
              all(recipes[0][key] == recipes[1][key] for key in ("prompt", "references", "profile", "template"))
              and set(comfy.uploads) == {f"storybook-{r['sha256']}.png" for r in recipes[0]["references"]})
        check("complete draft receipt binds outputs, runtime, timings and labeled contact sheet",
              receipt["status"] == "complete" and receipt["art_approved"] is False
              and receipt["runtime"]["system"]["comfyui_version"] == "fake"
              and all(r["elapsed_seconds"] >= 0 and hashlib.sha256((output / r["file"]).read_bytes()).hexdigest()
                      == r["sha256"] for r in receipt["renders"].values())
              and hashlib.sha256((output / "comparison.png").read_bytes()).hexdigest()
              == receipt["contact_sheet"]["sha256"])
        for seed in (61, 83, 94):
            dest = root.parent / f"valid-seed-{seed}"
            code, out = run(root, "--server", comfy.url, "compare-book-page", BOOK, "kennedi", 2,
                            "--seed", seed, "--output", dest)
            check(f"allowed seed {seed} reaches both samplers", code == 0 and all(
                g["11"]["inputs"]["seed"] == seed for g in comfy.sent[-2:]), out)
        sent = len(comfy.sent)
        alias = root.parent / "storybook-alias"
        alias.symlink_to(root, target_is_directory=True)
        code, out = run(root, "--server", comfy.url, *args, "--output", alias / "new-proof")
        check("resolved symlink into storybook is refused", code != 0 and len(comfy.sent) == sent, out)
        saved = {p.name: p.read_bytes() for p in output.iterdir()}
        code, out = run(root, "--server", comfy.url, *args, "--output", output)
        check("existing proof is refused without re-render or overwrite", code != 0 and len(comfy.sent) == sent
              and saved == {p.name: p.read_bytes() for p in output.iterdir()}, out)
        for dest in (root, root / "design-source/books/new-proof"):
            code, out = run(root, "--server", comfy.url, *args, "--output", dest)
            check("output inside the storybook is refused before rendering", code != 0 and len(comfy.sent) == sent, out)
        for seed in (0, "", False, 60, 95):
            code, out = run(root, "--server", comfy.url, "compare-book-page", BOOK, "kennedi", 2,
                            "--seed", seed, "--output", root.parent / "invalid-seed")
            check(f"unsupported seed {seed!r} is refused", code != 0 and len(comfy.sent) == sent, out)
    finally:
        comfy.close()
    check("comparison leaves every source, draft and lock byte unchanged",
          before == {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()})
    for label, options in (("runtime-drift", {"upgrade_after": 1}),
                           ("bad-first-image", {"bad_view": {0: b"not an image"}}),
                           ("bad-second-image", {"bad_view": {1: b"not an image"}}),
                           ("missing-model", {"models": {**MODEL_FILES, "LoraLoaderModelOnly": ("lora_name", [])}}),
                           ("missing-version", {"version": None})):
        dest = root.parent / label
        comfy = FakeComfy(**options)
        try:
            code, out = run(root, "--server", comfy.url, *args, "--output", dest)
            receipt = json.loads((dest / "comparison.json").read_text()) if (dest / "comparison.json").exists() else {}
            check(f"{label} cannot produce a complete proof", code != 0 and receipt.get("status") != "complete"
                  and not (dest / "comparison.png").exists(), out)
            if label in ("missing-model", "missing-version"):
                check(f"{label} refuses before uploads and output creation", not comfy.sent and not comfy.uploads
                      and not dest.exists(), out)
        finally:
            comfy.close()
    (root / CHILD_LOCKED / "kennedi.png").unlink()
    comfy = FakeComfy()
    try:
        dest = root.parent / "missing-sheet"
        code, out = run(root, "--server", comfy.url, *args, "--output", dest)
        check("missing locked sheet refuses before upload or output creation",
              code != 0 and not comfy.uploads and not comfy.sent and not dest.exists(), out)
    finally:
        comfy.close()


def case_v1_step_comparison(root):
    """V3 changes only V1's steps; real CLI selection and versioned generation keep it isolated."""
    drawn(root, "pippa")
    drawn(root, "bramble")
    child_drawn(root)
    before = {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}
    no_lora = {**MODEL_FILES, "LoraLoaderModelOnly": ("lora_name", [])}
    comfy = FakeComfy(models=no_lora)
    args = ("compare-book-page", BOOK, "kennedi", 2, "--seed", 72)
    output = root.parent / "step-pair"
    try:
        code, out = run(root, "--server", comfy.url, *args, "--against-render-version", "v3", "--output", output)
        check("V1/V3 comparison works without a Lightning model", code == 0 and len(comfy.sent) == 2, out)
        if code:
            return
        receipt = json.loads((output / "comparison.json").read_text())
        recipes = [receipt["renders"][v]["recipe"] for v in ("v1", "v3")]
        a, b = recipes
        check("V3 changes exactly V1 step count in recorded settings",
              a["settings"]["steps"] == 40 and b["settings"]["steps"] == 20
              and {k: v for k, v in a["settings"].items() if k != "steps"}
              == {k: v for k, v in b["settings"].items() if k != "steps"})
        check("pair inputs and model files are identical except declared version/settings/graph",
              {k: v for k, v in a.items() if k not in ("render_version", "settings", "graph")}
              == {k: v for k, v in b.items() if k not in ("render_version", "settings", "graph")})
        samplers = [g["11"]["inputs"] for g in comfy.sent]
        check("actual sampler steps change from 40 to 20 at fixed CFG4/seed72 and no LoRA",
              [(x["steps"], x["cfg"], x["seed"]) for x in samplers] == [(40, 4.0, 72), (20, 4.0, 72)]
              and all("14" not in g for g in comfy.sent))
        check("complete receipt is still an unapproved draft",
              receipt["status"] == "complete" and receipt["art_approved"] is False
              and set(receipt["renders"]) == {"v1", "v3"} and (output / "comparison.png").is_file())
        check("pair preserves original source, drafts and locks",
              before == {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()})
        sent = len(comfy.sent)
        for invalid in ("v1", "", "v0", "v4"):
            dest = root.parent / "invalid-version"
            code, out = run(root, "--server", comfy.url, *args, "--against-render-version", invalid, "--output", dest)
            check(f"comparator {invalid!r} is refused before rendering or output",
                  code != 0 and len(comfy.sent) == sent and not dest.exists(), out)
        for command, folder in ((("page", STORY, 4), PAGE_DRAFTS),
                                (("book-page", BOOK, "kennedi", 2), book_folder("kennedi", "drafts"))):
            start = len(comfy.sent)
            code, out = run(root, "--server", comfy.url, *command, "--render-version", "v3")
            comparison = (root / folder).parent / "comparisons/v3"
            check(f"{command[0]} explicit V3 uses isolated 20-step recipe without LoRA",
                  code == 0 and len(comfy.sent) == start + 4 and comparison.is_dir()
                  and all(g["11"]["inputs"]["steps"] == 20 and "14" not in g for g in comfy.sent[start:])
                  and not (root / folder).exists(), out)
    finally:
        comfy.close()


def case_actor_scene_proof(root):
    """Explicit actor fragments preserve source prose and render only as an unapproved external proof."""
    drawn(root, "pippa")
    child_drawn(root)
    friend_drawn(root)
    named_scene(root)
    module = tool(root)
    check("versioned actor-scene builder exists", hasattr(module, "actor_scene_manifest"))
    if not hasattr(module, "actor_scene_manifest"):
        return
    args = module.argparse.Namespace(story=BOOK, child="kennedi", number=3)
    canon, story, profile, friends, page_skin, number = module.book_inputs(args)
    refs = module.book_references(story["pages"][2], "kennedi", friends)
    base = module.book_page_manifest(BOOK, "kennedi", 3, "v2", "v1", story, profile, canon,
                                     module.book_sheet_digests(refs), friends, page_skin)
    parts = [{"picture": 1, "source": "Kennedi"}, " kneels at a mossy rock, gently touching moss pale and fine as silver silk, with ",
             {"picture": 2, "source": "tiny Pippa", "prefix": "tiny "}, " sitting on the rock beside ",
             {"picture": 1, "source": "her"}, " and ", {"picture": 3, "source": "Maya"},
             " standing nearby holding her small lantern"]
    before = json.dumps(base, sort_keys=True)
    bound = module.actor_scene_manifest(base, parts)
    check("binding preserves base and all non-prompt generation inputs", before == json.dumps(base, sort_keys=True)
          and all(bound[k] == base[k] for k in ("settings", "references", "models", "template", "entry", "profile")))
    check("bound actions match proven direct-picture wording", "the girl from picture 1 kneels" in bound["prompt"]
          and "the tiny dormouse from picture 2 sitting" in bound["prompt"]
          and "beside the girl from picture 1 and the girl from picture 3 standing" in bound["prompt"])
    for count, scene in ((1, "{name} waits"), (2, "{name} meets Pippa")):
        entry = {**base["entry"], "scene": scene}
        smaller = {**base, "entry": entry, "cast": base["cast"][:count], "references": base["references"][:count]}
        segments = [{"picture": 1, "source": "Kennedi"}, " waits"] if count == 1 else [
            {"picture": 1, "source": "Kennedi"}, " meets ", {"picture": 2, "source": "Pippa"}]
        check(f"valid minimum/partial cast of {count} binds without requiring unused pictures",
              "the girl from picture 1" in module.actor_scene_manifest(smaller, segments)["prompt"])
    maximum = parts + [""] * (2 * len(module.fill(base["entry"]["scene"], profile)) + 1 - len(parts))
    check("largest admitted fragment list preserves prompt", module.actor_scene_manifest(base, maximum)["prompt"] == bound["prompt"])
    invalid = [None, False, "", [], maximum + [""], [module.fill(base["entry"]["scene"], profile)], parts[:-1],
               [*parts[:-2], "Maya", parts[-1]]]
    for picture in (0, False, "", 4, -1, 1.5):
        invalid.append([{**parts[0], "picture": picture}, *parts[1:]])
    for extra in ({"source": "Maya"}, {"source": ""}, {"prefix": False}, {"prefix": 0}, {"oops": 1}):
        invalid.append([{**parts[0], **extra}, *parts[1:]])
    for i, bad in enumerate(invalid):
        try:
            module.actor_scene_manifest(base, bad)
        except ValueError:
            check(f"actor fragments refuse malformed/source-drifting/unbound input {i}", True)
        else:
            check(f"actor fragments refuse malformed/source-drifting/unbound input {i}", False)
    config = root.parent / "actors.json"
    config.write_text(json.dumps(parts))
    snapshot = {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}
    comfy = FakeComfy()
    dest = root.parent / "scene-proof"
    command = ("probe-book-scene", BOOK, "kennedi", 3, "--seed", 72, "--actors", config)
    try:
        code, out = run(root, "--server", comfy.url, *command, "--output", dest)
        check("actual actor-scene CLI renders exactly one V1 proof", not code and len(comfy.sent) == 1, out)
        if code:
            return
        receipt = json.loads((dest / "comparison.json").read_text())
        proof = receipt["renders"]["actor-v1"]
        graph = comfy.sent[0]
        check("proof is complete, unapproved and uses recorded validated actor data",
              receipt["status"] == "complete" and receipt["art_approved"] is False
              and proof["recipe"] == bound and bound["scene_binding"] == {"version": "v1", "parts": parts})
        check("real sampler/conditioning preserve seed,40steps,CFG4 and reference order",
              (graph["11"]["inputs"]["seed"], graph["11"]["inputs"]["steps"], graph["11"]["inputs"]["cfg"])
              == (72, 40, 4.0) and graph["7"] == base["graph"]["7"] and "14" not in graph
              and graph["6"]["inputs"]["prompt"] == bound["prompt"])
        check("experimental recipe cannot rebuild as a normal book-page lock",
              bool(module.book_page_embedded_problems(dest / proof["file"], bound, 72, canon,
                   {BOOK: story}, {"kennedi": profile}, friends, page_skin, set())))
        sent = len(comfy.sent)
        comfy.uploads.clear()
        for contents in ("{", "null", "false", '""', json.dumps([parts[0], {"picture": 2}])):
            config.write_text(contents)
            bad = root.parent / "bad-json"
            code, out = run(root, "--server", comfy.url, *command, "--output", bad)
            check(f"invalid or mixed actor JSON {contents!r} refuses without output/render",
                  code != 0 and len(comfy.sent) == sent and not comfy.uploads and not bad.exists(), out)
        config.write_text(json.dumps([{**parts[0], "picture": 0}, *parts[1:]]))
        code, out = run(root, "--server", comfy.url, *command, "--output", root.parent / "bad-actors")
        check("invalid binding refuses before uploads/output/render",
              code != 0 and len(comfy.sent) == sent and not comfy.uploads and not (root.parent / "bad-actors").exists(), out)
        check("proof leaves original stories, drafts, references and locks intact",
              snapshot == {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()})
    finally:
        comfy.close()


def case_contact_sheet_reference_width(root):
    """A one-image proof still shows every reference; larger candidate rows retain their geometry."""
    module = tool(root)
    page = root.parent / "page.png"
    Image.new("RGB", (8, 8), "white").save(page)
    refs = []
    for color in ("red", "green", "blue"):
        stream = io.BytesIO()
        Image.new("RGB", (8, 8), color).save(stream, "PNG")
        refs.append((color, stream.getvalue()))
    for count in (1, 2, 4):
        out = root.parent / f"sheet-{count}.png"
        module.contact_sheet([(str(i), page) for i in range(count)], out, tile=32, references=refs, reference_tile=16)
        with Image.open(out) as image:
            check(f"{count}-candidate sheet fits both rows and retains blue reference",
                  image.width == max(32 * count, 48) and image.getpixel((40, 35)) == (0, 0, 255), image.size)


def case_page_format_stability(root):
    """Normal pages use the selected V1 format and cannot silently replace it or permute the same cast."""
    drawn(root, "pippa")
    drawn(root, "bramble")
    child_drawn(root)
    friend_drawn(root)
    style = ("soft storybook watercolor illustration, gentle warm palette, clean confident outlines, "
             "cozy picture-book style")
    for command, folder, story_path, index in [
            (("page", STORY, 4), PAGE_DRAFTS, root / "stories" / f"{STORY}.json", 3),
            (("book-page", BOOK, "kennedi", 3), book_folder("kennedi", "drafts"),
             root / "personal-stories" / f"{BOOK}.json", 2)]:
        comfy = FakeComfy()
        try:
            code, out = run(root, "--server", comfy.url, *command)
            assert not code, out
            drafts = root / folder
            saved = {p.name: p.read_bytes() for p in drafts.iterdir()}
            recipe_path = next(drafts.glob("*-recipe.json"))
            recipe = json.loads(recipe_path.read_text())
            check(f"{command[0]} normal route uses V1,40steps,CFG4 and no Lightning model",
                  recipe["render_version"] == "v1" and all(g["11"]["inputs"]["steps"] == 40
                  and g["11"]["inputs"]["cfg"] == 4.0 and "14" not in g for g in comfy.sent),
                  [(g["11"]["inputs"]["steps"], g["11"]["inputs"]["cfg"]) for g in comfy.sent])
            check(f"{command[0]} sends selected watercolor style and one ordered content-addressed image per actor",
                  all(g["6"]["inputs"]["prompt"].startswith(style + ". ")
                      and [g[str(21 + i)]["inputs"]["image"] for i in range(len(recipe["references"]))]
                      == [f"storybook-{ref['sha256']}.png" for ref in recipe["references"]]
                      and all(g["6"]["inputs"][f"image{i + 1}"] == [str(21 + i), 0]
                              == g["7"]["inputs"][f"image{i + 1}"] for i in range(len(recipe["references"])))
                      for g in comfy.sent))
            image_path = next(drafts.glob("*-candidate-61.png"))
            with Image.open(image_path) as image:
                check(f"{command[0]} decoded output remains a1328-square PNG", image.format == "PNG" and image.size == (1328, 1328))
                embedded = json.loads(image.info["prompt"])
                pixels = image.copy()
            changes = [("template version", {**recipe, "template_version": "v1"}),
                       ("render version", {**recipe, "render_version": "v3"}),
                       ("style", {**recipe, "template": {**recipe["template"], "style": "photorealistic"}}),
                       ("settings", {**recipe, "settings": {**recipe["settings"], "size": 960}}),
                       ("models", {**recipe, "models": recipe["models"][:-1]})]
            for label, refs in [("mixed references", [recipe["references"][0], None]),
                                ("missing reference name", [{}]), ("bad reference name", [{"name": False}]),
                                ("bad reference kind", [{"name": "pippa", "kind": []}]),
                                ("duplicate references", [recipe["references"][0]] * 2),
                                ("too many references", [recipe["references"][0]] * 4)]:
                changes.append((label, {**recipe, "references": refs}))
            for key in ("template_version", "render_version", "template", "settings", "models", "references"):
                changes.append((f"missing {key}", {k: v for k, v in recipe.items() if k != key}))
                for value in (None, False, 0, "", []):
                    changes.append((f"{key}={value!r}", {**recipe, key: value}))
            for label, changed in changes + [("null recipe", None), ("list recipe", [])]:
                recipe_path.write_text(json.dumps(changed))
                before = {p.name: p.read_bytes() for p in drafts.iterdir()}
                sent = len(comfy.sent)
                code, out = run(root, "--server", comfy.url, *command)
                check(f"{command[0]} refuses {label} before rendering/replacing any draft",
                      code != 0 and "page format" in out and "Traceback" not in out
                      and len(comfy.sent) == sent and before == {p.name: p.read_bytes() for p in drafts.iterdir()}, out)
                for name, data in saved.items():
                    (drafts / name).write_bytes(data)
            recipe_path.write_text("{")
            sent = len(comfy.sent)
            code, out = run(root, "--server", comfy.url, *command)
            check(f"{command[0]} refuses unreadable existing page format without replacing it",
                  code != 0 and "page format" in out and len(comfy.sent) == sent and recipe_path.read_text() == "{", out)
            for name, data in saved.items():
                (drafts / name).write_bytes(data)
            original = story_path.read_text()
            story = json.loads(original)
            story["pages"][index]["cast"].reverse()
            story_path.write_text(json.dumps(story))
            sent = len(comfy.sent)
            code, out = run(root, "--server", comfy.url, *command)
            check(f"{command[0]} same-cast permutation cannot silently redraw reference associations",
                  code != 0 and "reference order" in out and len(comfy.sent) == sent
                  and saved == {p.name: p.read_bytes() for p in drafts.iterdir()}, out)
            story_path.write_text(original)
            for name, data in saved.items():
                (drafts / name).write_bytes(data)
            sent = len(comfy.sent)
            code, out = run(root, "--server", comfy.url, *command)
            check(f"{command[0]} valid same-format resume still succeeds without rendering",
                  code == 0 and len(comfy.sent) == sent, out)
            module = tool(root)
            for label, node, field, value in [("style", "6", "prompt", "photorealistic portrait"),
                                             ("sampler", "11", "steps", 4),
                                             ("model", "1", "unet_name", "qwen-image-Q8_0.gguf"),
                                             ("reference", "21", "image", "different.png"),
                                             ("canvas", "10", "width", 960)]:
                graph = json.loads(json.dumps(embedded))
                graph[node]["inputs"][field] = value
                meta = PngInfo()
                meta.add_text("prompt", json.dumps(graph))
                bad = root.parent / f"changed-{label}.png"
                pixels.save(bad, "PNG", pnginfo=meta)
                check(f"{command[0]} returned {label} graph drift fails real candidate validation",
                      module.candidate_problem(bad, recipe, 61, module.page_graph) is not None)
            story = json.loads(original)
            story["pages"][index]["scene"] += " beside a fallen leaf"
            story_path.write_text(json.dumps(story))
            sent = len(comfy.sent)
            code, out = run(root, "--server", comfy.url, *command)
            check(f"{command[0]} same-format content edit still redraws all seeds",
                  code == 0 and len(comfy.sent) == sent + 4, out)
            story_path.write_text(original)
        finally:
            comfy.close()


def case_page_format_boundaries(root):
    """The cache owner rejects format/order changes but allows new content, reference bytes and cast membership."""
    module = tool(root)
    canon, story = module.load_canon(), module.load_story(STORY)
    manifest = module.page_manifest(STORY, 4, "v2", "v1", story, canon,
                                    {name.lower(): "a" * 64 for name in story["pages"][3]["cast"]})
    runtime = {"system": {"comfyui_version": "fake"}}
    earlier = {**manifest, "set_writer": module.SET_WRITER, "runtime": runtime, "comfyui_version": "fake", "candidates": {}}
    drafts = root.parent / "format-boundaries"
    drafts.mkdir()
    path = drafts / "page-recipe.json"

    def probe(label, old, current, reason=None):
        path.write_text(json.dumps(old))
        error = ""
        try:
            module.kept_candidates(drafts, "page", current, runtime)
        except SystemExit as exc:
            error = str(exc)
        check(label, reason in error if reason else not error, error)

    probe("matching page format is admitted", earlier, manifest)
    for key, value in (("template_version", "v1"), ("render_version", "v3"), ("template", {}), ("settings", {}), ("models", [])):
        probe(f"cache owner refuses changed {key}", {**earlier, key: value}, manifest, "page format")
    probe("cache owner refuses same-cast permutation", earlier,
          {**manifest, "references": list(reversed(manifest["references"]))}, "reference order")
    probe("new bytes for the same ordered references remain admitted", earlier,
          {**manifest, "references": [{**ref, "sha256": "b" * 64} for ref in manifest["references"]]})
    for count in (1, 3):
        refs = manifest["references"][:1] if count == 1 else [*manifest["references"], {"name": "barnaby", "sha256": "c" * 64}]
        probe(f"authored cast membership change to {count} references remains admitted", earlier, {**manifest, "references": refs})


def reshaping(root, kind="child", person="kennedi", **changes):
    """Give a person their real reshape file in the copy, with some keys changed; returns its path."""
    path = root / {"child": "children", "friend": "friends"}[kind] / "reshapes" / f"{person}.json"
    path.parent.mkdir(exist_ok=True)
    real = json.loads((STORYBOOK / path.relative_to(root)).read_text())
    path.write_text(json.dumps({**real, **changes}))
    return path


def sheets_drawn(root, *people):
    """Render the candidates of each (kind, id), and lock nothing."""
    comfy = FakeComfy()
    try:
        for kind, person in people:
            code, out = run(root, "--server", comfy.url, kind, person)
            assert not code, out
    finally:
        comfy.close()


def repixelled(data, at=(300, 300)):
    """The PNG with one pixel changed, still carrying the graph it embeds."""
    image = Image.open(io.BytesIO(data))
    meta, pixel = PngInfo(), image.getpixel(at)
    if "prompt" in image.info:
        meta.add_text("prompt", image.info["prompt"])
    image.putpixel(at, tuple((value + 90) % 256 for value in pixel))
    out = io.BytesIO()
    image.save(out, "PNG", pnginfo=meta)
    return out.getvalue()


def earlier(root, kind="grownup"):
    """{the picture's SHA-256 its folder is named by: {file: bytes}} for the earlier locks kept of this kind."""
    folder = root / {"child": CHILD_LOCKED, "friend": FRIEND_LOCKED, "grownup": GROWNUP_LOCKED}[kind] / "../earlier"
    return {entry.name: folder_state(entry) for entry in folder.resolve().iterdir()} if folder.resolve().is_dir() else {}


def folder_state(folder):
    return {p.name: p.read_bytes() for p in folder.iterdir()} if folder.is_dir() else {}


def case_reshaped_sheets(root):
    """A child's and a friend's candidates are reshaped, locked and checked end to end, and a book page is drawn from
    the reshaped sheet."""
    sheets_drawn(root, ("child", "kennedi"), ("friend", "maya"))
    drawn(root)
    for kind, person, seed, drafts, locks in (("child", "kennedi", 83, CHILD_DRAFTS, CHILD_LOCKED),
                                              ("friend", "maya", 61, FRIEND_DRAFTS, FRIEND_LOCKED)):
        reshape = json.loads(reshaping(root, kind, person).read_text())
        if kind == "child":
            code, out = run(root, "book-ready", BOOK, "kennedi")
            check("book-ready names the reshape step for a person with a reshape file and no lock",
                  code and "`child kennedi`, then `reshape-child kennedi`, then `lock-child kennedi`" in out, out[-200:])
        before = folder_state(root / drafts)
        code, out = run(root, "--server", "http://127.0.0.1:9", f"reshape-{kind}", person)
        after = folder_state(root / drafts)
        check(f"reshape-{kind} adds one draft, with no ComfyUI, and changes no other",
              not code and set(after) - set(before) == {f"{person}-reshaped-{seed}.png"}
              and all(after[name] == data for name, data in before.items()), out.strip()[-160:])
        code, out = run(root, f"lock-{kind}", person, "--seed", seed)
        lock = folder_state(root / locks)
        recipe = json.loads(lock.get(f"{person}.recipe.json", b"{}"))
        check(f"lock-{kind} locks the reshaped sheet, its source, its text render and the reshape",
              not code and {name: lock.get(name) for name in (f"{person}.png", f"{person}-source.png", f"{person}-render.png")}
              == {f"{person}.png": after[f"{person}-reshaped-{seed}.png"],
                  f"{person}-source.png": after[f"{person}-candidate-{seed}.png"],
                  f"{person}-render.png": after[f"{person}-render-{seed}.png"]}
              and recipe["reshape"] == reshape and recipe["chosen_seed"] == seed
              and recipe["files"] == {name: sha(data) for name, data in lock.items() if name.endswith(".png")}
              and len(lock) == 4, out.strip()[-200:])
        check("and the sheet is not its source", lock[f"{person}.png"] != lock[f"{person}-source.png"]
              and Image.open(io.BytesIO(lock[f"{person}.png"])).size == (1328, 1328))
    code, out = run(root, "selftest")
    check("selftest passes with both reshaped locks", not code and "1 child locks" in out and "1 friend locks" in out,
          out.strip()[-200:])
    code, out = run(root, "book-ready", BOOK, "kennedi")
    check("book-ready finds nothing missing", not code and json.loads(out)["references_ready"], out[-200:])
    book_paged(root, "kennedi", 2)
    page = json.loads((root / book_folder("kennedi", "locked") / "page-02.recipe.json").read_text())
    check("a book page records the reshaped sheet, not its source",
          page["references"][0]["sha256"] == sha((root / CHILD_LOCKED / "kennedi.png").read_bytes()), page["references"])
    code, out = run(root, "selftest")
    check("and selftest passes with the page", not code and "1 book page locks" in out, out.strip()[-200:])


def case_reshape_refusals(root):
    """Reshaping and locking refuse what they can't stand behind, and leave the lock that is there alone."""
    sheets_drawn(root, ("child", "kennedi"))
    drafts, locked = root / CHILD_DRAFTS, root / CHILD_LOCKED
    run(root, "lock-child", "kennedi", "--seed", 72)
    plain = folder_state(locked)
    check("a plain lock's recipe says nothing of a reshape", len(plain) == 3
          and "reshape" not in json.loads(plain["kennedi.recipe.json"]))

    def refused(label, why, *args):
        code, out = run(root, *args)
        check(f"{label} is refused, and the lock keeps its bytes", code and why in out and "Traceback" not in out
              and folder_state(locked) == plain, out.strip()[-200:])
    lock = ("lock-child", "kennedi", "--seed", 83, "--force")
    refused("reshape-child without a reshape file", "has no reshape file", "reshape-child", "kennedi")
    refused("reshape-child for no such child", "is not a child", "reshape-child", "maya")
    refused("reshape-friend for no such friend", "is not a friend", "reshape-friend", "kennedi")
    path = reshaping(root)
    refused("locking before the reshaped draft is drawn", "kennedi-reshaped-83.png is missing -- run `reshape-child kennedi`", *lock)
    refused("locking another seed than the reshape file's", "reshape file is for seed 83, not 72",
            "lock-child", "kennedi", "--seed", 72, "--force")
    candidate = drafts / "kennedi-candidate-83.png"
    kept = candidate.read_bytes()
    candidate.write_bytes(repixelled(kept))
    refused("reshaping a candidate edited since it was rendered", "is not the bytes `child` rendered", "reshape-child", "kennedi")
    candidate.unlink()
    refused("reshaping a missing candidate", "kennedi-candidate-83.png is missing", "reshape-child", "kennedi")
    candidate.write_bytes(kept)
    recipe = drafts / "kennedi-recipe.json"
    recorded = recipe.read_bytes()
    recipe.unlink()
    refused("reshaping with no draft recipe", "kennedi-recipe.json is missing", "reshape-child", "kennedi")
    recipe.write_bytes(recorded)
    code, out = run(root, "reshape-child", "kennedi")
    assert not code, out
    draft = drafts / "kennedi-reshaped-83.png"
    good = draft.read_bytes()
    draft.write_bytes(repixelled(good))
    refused("locking a reshaped draft with one pixel changed", "is not what the reshape file draws", *lock)
    draft.write_bytes(good[:len(good) // 2])
    refused("locking a cut-off reshaped draft", "kennedi.png is not a readable image", *lock)
    draft.write_bytes(good)
    reshaping(root, blend=23)
    refused("locking after the reshape file changed", "is not what the reshape file draws", *lock)
    reshaping(root, blend=0)
    for args in (lock, ("reshape-child", "kennedi")):
        refused(f"{args[0]} from a reshape file that breaks a rule", "children/reshapes/kennedi.json can't be drawn from: its blend 0", *args)
    path.write_text("{")
    refused("a reshape file that isn't JSON", "is not JSON", *lock)
    reshaping(root)
    code, out = run(root, "lock-child", "kennedi", "--seed", 83)
    check("replacing a plain lock with a reshaped one needs --force", code and "already locked" in out
          and folder_state(locked) == plain, out.strip()[-160:])
    code, out = run(root, *lock)
    check("with everything put back, it locks", not code and len(folder_state(locked)) == 4, out.strip()[-160:])


def case_reshape_lock_checks(root):
    """selftest draws a reshaped lock again: any file, number or record that isn't the reshape's fails it."""
    sheets_drawn(root, ("child", "kennedi"))
    path = reshaping(root)
    run(root, "reshape-child", "kennedi")
    code, out = run(root, "lock-child", "kennedi", "--seed", 83)
    assert not code, out
    locked, real = root / CHILD_LOCKED, path.read_bytes()
    kept = folder_state(locked)
    recipe = json.loads(kept["kennedi.recipe.json"])

    def fails(label, why, files=None, **changes):
        """The lock with some files (name -> bytes, None to leave one out) and recipe keys changed, and its recorded
        file digests brought up to date, fails selftest for this reason."""
        for name, data in {**kept, **(files or {})}.items():
            (locked / name).write_bytes(data) if data is not None else (locked / name).unlink()
        written = {**recipe, **changes}
        written["files"] = {name: sha((locked / name).read_bytes()) for name in recipe["files"] if (locked / name).is_file()}
        (locked / "kennedi.recipe.json").write_text(json.dumps(written))
        code, out = run(root, "selftest")
        check(f"a reshaped lock with {label} fails selftest", code and why in out and "Traceback" not in out, out.strip()[-300:])
        for name in folder_state(locked):
            (locked / name).unlink()
        for name, data in kept.items():
            (locked / name).write_bytes(data)
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(real)
    drawn_from = "kennedi.png is not what the reshape file draws from kennedi-source.png"
    fails("one pixel of the sheet changed", drawn_from, {"kennedi.png": repixelled(kept["kennedi.png"])})
    source = repixelled(kept["kennedi-source.png"])
    digests = {**recipe["candidates"], "kennedi-candidate-83.png": sha(source)}
    fails("one pixel of the source changed, its candidate digest too", drawn_from, {"kennedi-source.png": source}, candidates=digests)
    # (1010, 580) is under a cleared mark, so the sheet draws the same without it.
    fails("a source pixel changed where the reshape clears it", "kennedi-source.png is not the candidate its recipe records",
          {"kennedi-source.png": repixelled(kept["kennedi-source.png"], (1010, 580))})
    fails("one pixel of the text render changed", "kennedi-render.png is not the text render its recipe records",
          {"kennedi-render.png": repixelled(kept["kennedi-render.png"])})
    fails("its source locked as the sheet", drawn_from, {"kennedi.png": kept["kennedi-source.png"]})
    see_through = io.BytesIO()
    Image.open(io.BytesIO(kept["kennedi.png"])).convert("RGBA").save(see_through, "PNG")
    fails("the same picture in another mode", drawn_from, {"kennedi.png": see_through.getvalue()})
    folded = io.BytesIO()
    Image.frombytes("RGB", (664, 2656), Image.open(io.BytesIO(kept["kennedi.png"])).tobytes()).save(folded, "PNG")
    fails("the same pixels at another shape", drawn_from, {"kennedi.png": folded.getvalue()})
    fails("a source that isn't an image", "kennedi-source.png is not a readable image", {"kennedi-source.png": b"no"})
    small = io.BytesIO()
    Image.new("RGB", (64, 64)).save(small, "PNG")
    fails("a source of another size", "so it can't be reshaped", {"kennedi-source.png": small.getvalue()})
    # The sheet redrawn from a picture the recipe's cleanup didn't make: the source still has to be the model's.
    module = tool(root)
    other = Image.new("RGB", (1328, 1328), "white")
    bare, redrawn = io.BytesIO(), io.BytesIO()
    other.save(bare, "PNG")
    module.reshape_sheet(other, json.loads(real)).save(redrawn, "PNG")
    fails("a source nobody rendered, everything else agreeing with it", "kennedi-source.png has no embedded graph",
          {"kennedi-source.png": bare.getvalue(), "kennedi.png": redrawn.getvalue()},
          candidates={**recipe["candidates"], "kennedi-candidate-83.png": sha(bare.getvalue())})
    fails("no source", "kennedi-source.png is not on disk", {"kennedi-source.png": None})
    fails("a file of nobody's", "extra.png: no recipe owns it", {"extra.png": kept["kennedi.png"]})
    fails("another reshape recorded", "its recorded reshape is not what the tool records", reshape={**recipe["reshape"], "centre": 1})
    fails("another chosen seed", "its reshape file is for seed 83, not 72", chosen_seed=72)
    reshaping(root, blend=23)
    fails("its reshape file edited since", drawn_from)
    path.unlink()
    fails("its reshape file gone", "it records reshape, which the tool does not")
    reshaping(root, blend=101)
    fails("a reshape file that breaks a rule", "its blend 101 is not a whole number from 1 to 100")
    code, out = run(root, "selftest")
    check("put back, it checks out again", not code, out.strip()[-160:])
    stray = root / "children/reshapes/nobody.json"
    stray.write_bytes(real)
    code, out = run(root, "selftest")
    check("a reshape file for someone with no profile fails selftest", code and "there is no child 'nobody' to reshape" in out,
          out.strip()[-200:])
    code, out = run(root, "lock-child", "kennedi", "--seed", 83, "--force")
    check("but doesn't stop anyone else's lock", not code, out.strip()[-160:])
    stray.unlink()
    path.unlink()
    code, out = run(root, "lock-child", "kennedi", "--seed", 72, "--force")
    code2, out2 = run(root, "selftest")
    check("a plain lock replaces a reshaped one with --force and leaves no source behind", not code and not code2
          and sorted(folder_state(locked)) == ["kennedi-render.png", "kennedi.png", "kennedi.recipe.json"], (out + out2)[-200:])
    path.write_bytes(real)
    code, out = run(root, "selftest")
    check("a reshape file added under a plain lock fails selftest", code and "kennedi-source.png is not on disk" in out,
          out.strip()[-200:])


def case_reshape_file_check(root):
    """A reshape file has exactly its keys, whole numbers only, each inside its limits: both sides of every one."""
    module = tool(root)
    good = json.loads(reshaping(root).read_text())
    wide = lambda **last: [{"to": 1328, "tall": 1000, "wide": 1000, **last}]
    passes = [("Kennedi's own", good), ("Maya's own", json.loads(reshaping(root, "friend", "maya").read_text())),
              ("no circles or marks", {**good, "round": [], "clear": []})] + [
        (f"{key} {value}", {**good, "round": [], key: value}) for key, values in {
            "seed": (61, 94), "centre": (0, 1327), "blend": (1, 100),
            "bands": (wide(), wide(tall=500), wide(tall=5000), wide(wide=500), wide(wide=5000),
                      [{"to": 1, "tall": 1000, "wide": 1000}, *wide()]),
            "round": ([[70, 70, 40, 30]], [[1257, 1257, 40, 30]], [[2, 2, 1, 1]]),
            "clear": ([[1, 0, 2, 1]], [[1, 0, 1327, 1328]])}.items() for value in values]
    for label, reshape in passes:
        check(f"a reshape file with {label} passes", module.reshape_problems(reshape) == [], module.reshape_problems(reshape))
    band = good["bands"][0]
    refused = [("a missing key", {k: v for k, v in good.items() if k != "clear"}, "it is not exactly"),
               ("an extra key", {**good, "note": "x"}, "it is not exactly"), ("a list", [good], "it is not exactly")] + [
        (f"{key} {json.dumps(value)[:60]}", {**good, key: value}, f"its {key}") for key, values in {
            "seed": (60, 95, True, 83.0, "83", None), "centre": (-1, 1328, True, 664.0, None),
            "blend": (0, 101, True, 1.0, "22"),
            "bands": ([], {}, None, [None], wide(tall=499), wide(tall=5001), wide(wide=499), wide(wide=5001),
                      wide(tall=True), wide(wide=1000.0), wide(to=1328.0), wide(to=1327), wide(to=1329), wide(note=1),
                      [{"to": 1328, "tall": 1000}], [{**band, "to": 0}, *wide()], [{**band, "to": 1328}, *wide()],
                      [{**band, "to": 700}, {**band, "to": 600}, *wide()]),
            "round": (None, {}, [None], [[737, 606, 40]], [[737, 606, 40, 30, 1]], [[737, 606, 0, 30]], [[737, 606, 40, 0]],
                      [[69, 606, 40, 30]], [[737, 69, 40, 30]], [[1258, 606, 40, 30]], [[737, 1258, 40, 30]],
                      [[737, 606, 40, 30.0]], [[737, 606, True, 30]], [[737, 606, 40, 30], [0, 0, 1, 1]]),
            "clear": (None, {}, [None], [[1, 0, 2]], [[0, 0, 2, 1]], [[1, -1, 2, 1]], [[2, 0, 2, 1]], [[1, 1, 2, 1]],
                      [[1, 0, 1328, 1]], [[1, 0, 2, 1329]], [[1, 0, 2.0, 1]], [[1, False, 2, 1]])}.items()
        for value in values]
    for label, reshape, why in refused:
        problems = module.reshape_problems(reshape)
        check(f"a reshape file with {label} is refused", len(problems) == 1 and problems[0].startswith(why), problems)


def case_reshape_circles(root):
    """Every circle the file check accepts comes out round, and one whose ease is too narrow for the stretch is refused."""
    module, size = tool(root), 1328
    even = {"to": size, "tall": 1000, "wide": 1000}

    def plan(radius, ease, at=(664, 664), **band):
        return {"seed": 83, "centre": 664, "blend": 1, "bands": [{**even, **band}], "round": [[*at, radius, ease]], "clear": []}
    held = lambda *args, **band: module.reshape_problems(plan(*args, **band)) == []
    # The bands put a circle's edge at radius x scale from its middle, so the ease has to cover radius x (scale - 1).
    for label, narrow, enough in (("1.6 times as tall", {"ease": 5}, {"ease": 9}), ("1.6 times as wide", {"ease": 5}, {"ease": 9})):
        band = {"tall": 1600} if label.endswith("tall") else {"wide": 1600}
        check(f"a circle {label} is refused with too little ease and taken with enough",
              not held(12, narrow["ease"], **band) and held(12, enough["ease"], **band))
    problems = module.reshape_problems(plan(12, 1, tall=1600))
    check("the review's oval is refused, by name", len(problems) == 1 and problems[0].startswith("its round has a circle whose ease"),
          problems)
    check("a band that only shrinks a circle needs no more ease", held(12, 1, tall=500) and held(12, 1, wide=500))
    # Off the centre column, a wide band just below a circle pushes its lower rows sideways.
    sideways = {**plan(12, 20, at=(1100, 664)), "bands": [{**even, "to": 668}, {**even, "wide": 1200}]}
    check("a circle a band's edge would push sideways, out of its ease, is refused",
          len(module.reshape_problems(sideways)) == 1
          and module.reshape_problems({**sideways, "round": [[664, 664, 12, 20]]}) == [])
    disc = Image.new("RGB", (size, size), "white")
    for y in range(-10, 11):
        for x in range(-10, 11):
            if x * x + y * y <= 110:
                disc.putpixel((664 + x, 664 + y), (255, 0, 0))

    def shape(image):
        x0, y0, x1, y1 = image.convert("L").point(lambda value: 255 if value < 160 else 0).getbbox()
        return x1 - x0, y1 - y0
    least = next(ease for ease in range(1, 60) if held(12, ease, tall=1600))
    drawn_disc = shape(module.reshape_sheet(disc, plan(12, least, tall=1600)))
    check("a disc drawn with the least ease the check takes is round", abs(drawn_disc[0] - drawn_disc[1]) <= 1, (least, drawn_disc))


def case_reshape_step(root):
    """The step itself, on small pictures: even scales change nothing, and a stretch gives a known result."""
    module, size = tool(root), 96
    picture = Image.frombytes("RGB", (size, size), bytes((x * 7 + y * 13 + channel * 50 + x * y) % 256
                                                         for y in range(size) for x in range(size) for channel in range(3)))
    plan = lambda **changes: {"seed": 83, "centre": 48, "blend": 4, "bands": [{"to": size, "tall": 1000, "wide": 1000}],
                              "round": [], "clear": [], **changes}
    check("scales of 1000 return the picture pixel for pixel",
          module.reshape_sheet(picture, plan()).tobytes() == picture.tobytes())
    check("a circle changes nothing where the scales are even",
          module.reshape_sheet(picture, plan(round=[[48, 48, 10, 8]])).tobytes() == picture.tobytes())
    stretch = [{"to": 40, "tall": 800, "wide": 700}, {"to": size, "tall": 2000, "wide": 1000}]
    result = sha(module.reshape_sheet(picture, plan(bands=stretch, centre=40, round=[[50, 70, 8, 8]], clear=[[5, 5, 9, 9]])).tobytes())
    check("a small stretch gives the recorded pixels", result == "7f2ca0e363f3ab982ec396a5d85d95ea3a7c015f53c8d4fd52f781cccd27bcce", result)
    blocks = Image.new("RGB", (size, size), "white")
    blocks.paste("red", (24, 0, 72, 48))
    blocks.paste("blue", (24, 48, 72, size))
    out = module.reshape_sheet(blocks, plan(blend=1, bands=[{"to": 48, "tall": 1000, "wide": 1000}, {"to": size, "tall": 3000, "wide": 1000}]))
    column = [out.getpixel((48, y)) for y in range(size)]
    row = [out.getpixel((x, 90)) for x in range(size)]
    check("a band three times as tall takes three times the rows, and the whole is narrowed evenly to fit",
          abs(column.count((255, 0, 0)) - 24) <= 1 and abs(column.count((0, 0, 255)) - 72) <= 1
          and abs(row.count((0, 0, 255)) - 24) <= 1, (column.count((255, 0, 0)), row.count((0, 0, 255))))
    out = module.reshape_sheet(blocks, plan(blend=1, bands=[{"to": size, "tall": 1000, "wide": 500}]))
    row = [out.getpixel((x, 90)) for x in range(size)]
    check("a band half as wide is half as wide", abs(row.count((0, 0, 255)) - 24) <= 1, row.count((0, 0, 255)))
    disc = Image.new("RGB", (size, size), "white")
    for y in range(size):
        for x in range(size):
            if (x - 48) ** 2 + (y - 48) ** 2 <= 100:
                disc.putpixel((x, y), (255, 0, 0))
    tall = plan(bands=[{"to": size, "tall": 1600, "wide": 1000}])

    def shape(image):
        x0, y0, x1, y1 = image.convert("L").point(lambda value: 255 if value < 160 else 0).getbbox()
        return x1 - x0, y1 - y0
    without, kept = (shape(module.reshape_sheet(disc, {**tall, "round": circles})) for circles in ([], [[48, 48, 12, 16]]))
    check("a circle is pulled into an oval by the bands, and stays round when it is kept",
          without[1] - without[0] >= 5 and abs(kept[0] - kept[1]) <= 1, (without, kept))
    marked = Image.new("RGB", (size, size), (200, 200, 200))
    marked.paste("black", (30, 30, 34, 34))
    check("a cleared mark is filled from the background beside it",
          module.reshape_sheet(marked, plan(clear=[[30, 30, 34, 34]])).getcolors() == [(size * size, (200, 200, 200))])


def book_locked(root, *children):
    """Every page of the proof story locked, for each child."""
    drawn(root, "pippa")
    friend_drawn(root, "maya")
    for child in children:
        child_drawn(root, child)
        for number in range(1, 5):
            book_paged(root, child, number)


def make_book(root, output, child="kennedi", cover=2, env=None, story=BOOK):
    return run(root, "make-book", story, child, *([] if cover is None else ["--cover", cover]), "--output", output, env=env)


def poppler(command, *args):
    return subprocess.run([command, *map(str, args)], capture_output=True, check=True).stdout


def same_words(texts, expected):
    """Whether a book's pages, as pdftotext gave them, hold these words. The cover's title is compared by its letters: its
    centred lines have no space between them in the file, and Poppler 26 joins them where 24 breaks the line."""
    letters = lambda text: "".join(text.split())
    return bool(texts) and letters(texts[0]) == letters(expected[0]) and texts[1:] == expected[1:]


def near(one, other):
    return all(abs(a - b) <= 6 for a, b in zip(one, other))


def stopped(call, *args):
    """What a tool function said when it exited, or None when it didn't."""
    try:
        call(*args)
    except SystemExit as stop:
        return str(stop)
    return None


def case_make_book(root):
    """make-book puts a girl's and a boy's locked pages together: a cover, then each picture with its own words."""
    book_locked(root, "kennedi", "leo")
    module, story = tool(root), json.loads((root / "personal-stories" / f"{BOOK}.json").read_text())
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        for child, cover in (("kennedi", 2), ("leo", 4)):
            profile, output = json.loads((root / f"children/{child}.json").read_text()), Path(tmp) / f"{child}.pdf"
            code, out = make_book(root, output, child, cover)
            check(f"{child}'s book is made", not code and output.is_file() and "a cover and 4 pages" in out, out)
            info = poppler("pdfinfo", output).decode()
            check("it has five 6 by 8.5 inch pages and the title is its name",
                  re.search(r"Pages:\s+5\n", info) and "432 x 612 pts" in info
                  and re.search(rf"Title:\s+{profile['name']} Meets Pippa\n", info), info)
            raw = output.read_bytes()
            catalog = re.search(rb"<<[^<>]*/Type /Catalog[^<>]*>>", raw).group()
            wishes = re.search(rb"/ViewerPreferences (\d+) 0 R", catalog)
            wishes = wishes and re.search(rb"\n%s 0 obj\s*<<([^<>]*)>>" % wishes.group(1), raw).group(1)
            check("it asks to open full screen, and outside it for one scrolling column, a fitted window and no side panel",
                  b"/PageMode /FullScreen" in catalog and b"/PageLayout /OneColumn" in catalog
                  and wishes and b"/FitWindow true" in wishes and b"/NonFullScreenPageMode /UseNone" in wishes, (catalog, wishes))
            texts = [" ".join(page.split()) for page in poppler("pdftotext", "-raw", output, "-").decode().split("\f")[:-1]]
            check("the cover holds the title and each page its own paragraph, word for word",
                  texts == [f"{profile['name']} Meets Pippa"] + [" ".join(p.split()) for p in module.paragraphs(
                      module.fill(story["text"], profile))], texts)
            fonts = [line.split() for line in poppler("pdffonts", output).decode().splitlines()[2:]]
            check("both fonts are inside the file, and it names no other", len(fonts) == 2 and all(f[-5] == "yes" for f in fonts)
                  and {f[0].split("+")[1] for f in fonts} == {"Baloo2-Bold", "Nunito-SemiBold"}, fonts)
            images = [line.split() for line in poppler("pdfimages", "-list", output).decode().splitlines()[2:]]
            check("each page has one picture, a full-size JPEG",
                  [(i[0], *i[3:5], i[8]) for i in images] == [(str(n), "1328", "1328", "jpeg") for n in range(1, 6)], images)
            poppler("pdftoppm", "-r", 72, "-png", output, Path(tmp) / child)
            shown = [Image.open(path).convert("RGB") for path in sorted(Path(tmp).glob(f"{child}-*.png"))]
            locked = [Image.open(root / book_folder(child, "locked") / f"page-0{n}.png").convert("RGB") for n in range(1, 5)]
            check("the cover shows its page's picture under the title, and each page its own above the words",
                  near(shown[0].getpixel((130, 310)), locked[cover - 1].getpixel((400, 400)))
                  and all(near(page.getpixel((130, 130)), art.getpixel((400, 400))) for page, art in zip(shown[1:], locked))
                  and len({art.getpixel((400, 400)) for art in locked}) == 4)
            check("a picture reaches every edge of its place",
                  all(near(page.getpixel(at), (250, 244, 230)) for page in shown[1:]
                      for at in ((1, 1), (430, 1), (1, 430), (430, 430))) and near(shown[1].getpixel((1, 436)), (253, 246, 231)))
            poppler("pdfimages", "-all", output, Path(tmp) / f"{child}-art")
            held = output.read_bytes() + b"".join(path.read_bytes() for path in Path(tmp).glob(f"{child}-art*"))
            check("it holds no prompt, recipe or folder name",
                  not [word for word in (b"KSampler", b"prompt", b"qwen", b"watercolor", str(root).encode()) if word in held])
            again = Path(tmp) / f"{child}-again.pdf"
            make_book(root, again, child, cover)
            check("made again, it is the same bytes", again.read_bytes() == output.read_bytes())
        code, out = run(root, "selftest")
        check("selftest still passes, and the storybook holds no book", not code and not list(root.rglob("*.pdf")), out)


def case_make_book_refusals(root):
    """make-book refuses what it can't make a sound book from, and leaves nothing behind."""
    book_locked(root, "kennedi")
    locked, story_path = root / book_folder("kennedi", "locked"), root / "personal-stories" / f"{BOOK}.json"
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp, tempfile.TemporaryDirectory(prefix="story-keep-") as keep:
        out_dir = Path(tmp)

        def held():
            return {path.name: os.readlink(path) if path.is_symlink() else path.read_bytes() for path in out_dir.iterdir()}

        def refused(label, *words, output=out_dir / "book.pdf", **options):
            before = held()
            code, out = make_book(root, output, **options)
            check(f"refused: {label}", code and all(word in out for word in words) and "Traceback" not in out
                  and held() == before, out)

        def changed(path, data, label, *words):
            kept = path.read_bytes()
            path.write_bytes(data)
            refused(label, *words)
            path.write_bytes(kept)

        def retold(label, *words, **fields):
            changed(story_path, json.dumps({**json.loads(story_path.read_text()), **fields}).encode(), label, *words)

        for some in (some for size in (1, 2, 3) for some in combinations((1, 2, 4), size)):
            files = [path for n in some for path in locked.glob(f"page-0{n}.*")]
            for path in files:
                shutil.move(path, Path(keep) / path.name)
            refused(f"pages {some} aren't locked", f"missing locked pages {', '.join(map(str, some))};")
            for path in files:
                shutil.move(Path(keep) / path.name, path)
        page = Image.open(locked / "page-02.png")
        meta, repainted = PngInfo(), io.BytesIO()
        meta.add_text("prompt", page.info["prompt"])
        Image.new("RGB", page.size, "red").save(repainted, "PNG", pnginfo=meta)
        changed(locked / "page-02.png", repainted.getvalue(), "a locked picture changed", "page-02.png has changed since it was locked")
        story = json.loads(story_path.read_text())
        story["pages"][0]["place"] = "a straight road"
        retold("the story changed after the lock", "page-01.recipe.json", pages=story["pages"])
        sheet = root / CHILD_LOCKED / "kennedi.png"
        changed(sheet, sheet.read_bytes() + b"\0", "the child's sheet changed after the lock", "page-01.recipe.json")
        for cover in (-1, 0, 5):
            refused(f"cover {cover}", "has pages 1 to 4", cover=cover)
        retold("a letter the title's font lacks", "the title has '\u017e'", title="{name} Meets Bo\u017eka")
        retold("a title that can't fit", "don't fit", "13 points: the title", title="{name} Meets Pippa " * 30)
        existing = out_dir / "mine.pdf"
        existing.write_bytes(b"mine")
        refused("a file is there already", "exists already", output=existing)
        (out_dir / "dangling.pdf").symlink_to(out_dir / "nowhere.pdf")
        refused("a dangling link is there already", "exists already", output=out_dir / "dangling.pdf")
        (out_dir / "dangling.pdf").unlink()
        refused("the folder doesn't exist", "there is no folder", output=out_dir / "none" / "book.pdf")
        refused("inside the storybook", "which is public", output=root / "book.pdf")
        refused("inside the repository, beside the storybook", "which is public", output=root.parent / "book.pdf")
        (Path(keep) / "link").symlink_to(root / "canon")
        refused("inside the repository, through a link", "which is public", output=Path(keep) / "link" / "book.pdf")
        check("and nothing was written in the repository", not list(root.parent.rglob("*.pdf")))
        (Path(keep) / "reportlab").mkdir()
        (Path(keep) / "reportlab/__init__.py").write_text("raise ImportError('not installed')")
        without = {"PYTHONPATH": keep}
        refused("ReportLab isn't installed", "sudo apt install python3-reportlab", env=without)
        for command in (("selftest",), ("book-ready", BOOK, "kennedi"), ("--help",)):
            code, out = run(root, *command, env=without)
            check(f"{command[0]} runs without ReportLab", not code, out)
        for cover in (1, 4):
            code, out = make_book(root, out_dir / f"cover-{cover}.pdf", cover=cover)
            check(f"cover {cover} is allowed", not code, out)


def case_make_book_words(root):
    """The words' size, line breaks and letters, on both sides of each limit; and the file is written whole or not
    at all."""
    module = tool(root)
    _, _, metrics = module.reportlab()
    check("lines break only between words, at exactly the width",
          module.broken_lines("aa bb  cc", 5, len) == ["aa bb", "cc"] and module.broken_lines("aa bb cc", 4, len) == ["aa", "bb", "cc"])
    check("a word as wide as the page fits, and a wider one doesn't",
          module.broken_lines("a bbbbb", 5, len) == ["a", "bbbbb"] and module.broken_lines("a bbbbbb", 5, len) is None)
    style = {"font": "none", "sizes": range(18, 12, -1), "leading": 1.5}
    narrow = lambda text, font, size: 300 * len(text.split())     # one word a line: 144 points hold 7 lines at 13 and 5 at 18
    lines = lambda count: " ".join(["word"] * count)
    sizes = [module.set_words([lines(1), lines(count)], style, narrow)[0] for count in (5, 6, 7, 8)]
    check("one size for all, the largest at which the longest fits", sizes == [18, 16, 13, None], sizes)
    check("and the ones too long at the smallest size are named",
          module.set_words([lines(8), lines(7), lines(9)], style, narrow) == (None, [lines(8), lines(9)]))
    check("the words may be 18 to 13 points", list(module.WORDS_TYPE["sizes"]) == [18, 17, 16, 15, 14, 13])
    roots = [json.loads(path.read_text()) for path in sorted((root / "personal-stories").glob("*.json"))]
    heroes = [json.loads(path.read_text()) for path in sorted((root / "children").glob("*.json"))]
    fitted = [module.set_words(module.paragraphs(module.fill(story["text"], hero)), module.WORDS_TYPE, metrics.stringWidth)[0]
              for story in roots for hero in heroes]
    check("every story here fits for every child here", len(fitted) >= 6 and all(fitted), fitted)
    art = io.BytesIO()
    noted = PngInfo()
    noted.add_text("comment", "a private note")
    Image.new("RGB", (64, 64), "red").save(art, "PNG", pnginfo=noted)
    art = art.getvalue()
    long = "word " * 300
    check("a page's missing letters are named, each once, by page",
          stopped(module.book_pdf, "Ren\u00e9e", ["Ren\u00e9e\u2019s day", "\u0141ukasz \u0141 \u674e"], [art, art], 1)
          == "the book's fonts can't draw every letter: page 2 has '\u0141', '\u674e'")
    check("a page whose words don't fit is named", (stopped(module.book_pdf, "T", ["a", long, "b"], [art] * 3, 1) or "")
          .endswith("13 points: page 2"))
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        made = Path(tmp) / "book.pdf"
        module.write_new(made, module.book_pdf("Ren\u00e9e", ["Ren\u00e9e\u2019s \u201cday\u201d"], [art], 1))
        text = poppler("pdftotext", "-raw", made, "-").decode()
        check("accents and curly quotes print", "Ren\u00e9e\u2019s \u201cday\u201d" in text, text)
        poppler("pdfimages", "-all", made, Path(tmp) / "art")
        check("a note inside a picture isn't copied into the book",
              not any(b"private" in path.read_bytes() for path in Path(tmp).iterdir()))
        whole = made.read_bytes()
        check("a file that got there first is left alone",
              "exists already" in (stopped(module.write_new, made, b"other") or "") and made.read_bytes() == whole)
        before = folder_state(Path(tmp))
        real, module.os.replace = module.os.replace, lambda *_: (_ for _ in ()).throw(OSError("disk full"))
        try:
            module.write_new(Path(tmp) / "new.pdf", b"new")
            failed = False
        except OSError:
            failed = True
        finally:
            module.os.replace = real
        check("a write that fails leaves nothing behind", failed and folder_state(Path(tmp)) == before)


def case_make_book_title(root):
    """A title with one comma breaks after it when it needs a second line, and every other title is set as it was."""
    module = tool(root)
    _, _, metrics = module.reportlab()
    art = io.BytesIO()
    Image.new("RGB", (64, 64), "red").save(art, "PNG")
    printed = "Two pillows are here, and one more thing is over there"
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        made = Path(tmp) / "book.pdf"
        module.write_new(made, module.book_pdf("Two Homes, One Lily", ["Two Homes, One Lily", printed], [art.getvalue()] * 2, 1))
        pages = [page.splitlines() for page in poppler("pdftotext", "-raw", made, "-").decode().split("\f")]
        check("the cover's first line ends at the comma", pages[0] == ["Two Homes,", "One Lily"], pages[0])
        check("the same words under a picture stay on their one line", pages[1] == ["Two Homes, One Lily"], pages[1])
        size = module.set_words(["Two Homes, One Lily", printed], module.WORDS_TYPE, metrics.stringWidth)[0]
        as_before = module.broken_lines(printed, module.BOOK_WIDTH - 2 * module.BOOK_SIDE,
                                        lambda line: metrics.stringWidth(line, module.WORDS_TYPE["font"], size))
        check("a paragraph's one comma doesn't break its lines", pages[2] == as_before and len(as_before) == 2
              and not as_before[0].endswith(","), pages[2])
        check("the file's own title is one line", "Title:           Two Homes, One Lily\n" in poppler("pdfinfo", made).decode())
    # 364 points wide and 144 high, and a letter as wide as its size: 36 letters fit on a line at 10, and 45 at 8.
    style = {"font": "none", "sizes": range(10, 5, -1), "leading": 1.1}
    wide = lambda text, font, size: len(text) * size
    def title(text, **changed):
        return module.set_title(text, {**style, **changed}, wide)
    def before(text, **changed):
        size, lines = module.set_words([text], {**style, **changed}, wide)
        return size, lines[0]
    a, b = "a" * 17, "b" * 17
    check("36 letters fit on one line, and stay on it", title(f"{a}, {b}") == (10, [f"{a}, {b}"]), title(f"{a}, {b}"))
    check("37 letters don't, and break after the comma", title(f"{a}, b{b}") == (10, [f"{a},", f"b{b}"]), title(f"{a}, b{b}"))
    check("words the first line has room for go to the second", title(f"{a}, b {b}") == (10, [f"{a},", f"b {b}"])
          and before(f"{a}, b {b}") == (10, [f"{a}, b", b]), title(f"{a}, b {b}"))
    check("a second line of 36 letters keeps the size", title(f"a, {b} {b}b") == (10, ["a,", f"{b} {b}b"]))
    check("one of 37 is set smaller, not broken", title(f"a, {b} {b}bb") == (9, ["a,", f"{b} {b}bb"]), title(f"a, {b} {b}bb"))
    check("and so is a first line of 37", title(f"{a} {a}a, b") == (9, [f"{a} {a}a,", "b"]), title(f"{a} {a}a, b"))
    exact = {"sizes": range(7, 5, -1)}    # 52 letters at 7 are exactly 364 points
    check("a title exactly as wide as the page stays on one line", title("a, " + "b" * 49, **exact) == (7, ["a, " + "b" * 49]))
    check("a line exactly as wide as the page keeps the size", title("a, " + "b" * 52, **exact) == (7, ["a,", "b" * 52])
          and title("a, b " + "b" * 50, **exact) == (7, ["a,", "b " + "b" * 50])
          and title("a, b " + "b" * 51, **exact) == (6, ["a,", "b " + "b" * 51]))
    check("the smallest size may be used", title("a, " + " ".join(["b" * 19] * 3)) == (6, ["a,", " ".join(["b" * 19] * 3)]))
    far = "a, " + " ".join(["b" * 19] * 3) + " b"
    check("a line too long for every size leaves the title as it was", title(far) == before(far) and len(title(far)[1]) == 3, title(far))
    check("two lines too high for the page are set smaller", title(f"{a}, b{b}", leading=7.5) == (9, [f"{a},", f"b{b}"])
          and title(f"{a}, b{b}", leading=7.2)[0] == 10, title(f"{a}, b{b}", leading=7.5))
    for what, text in (("no comma", f"{a} b {b}"), ("two commas", f"{a}, b, {b}"), ("a comma at the end", f"{a} b {b},"),
                       ("a comma at the start", f", {a} b {b}"), ("a comma inside a number", f"{a} 1,000 b {b}"),
                       ("a comma with no space after it", f"{a} b,b b {b}")):
        check(f"{what}: the title is set as it was", title(text) == before(text) and len(title(text)[1]) > 1, title(text))
    check("a title that can't be set still can't", title("a, " + "b" * 61) == (None, "a, " + "b" * 61), title("a, " + "b" * 61))
    heroes = [json.loads(path.read_text()) for path in sorted((root / "children").glob("*.json"))]
    stories = [json.loads(path.read_text())["title"] for path in sorted((root / "personal-stories").glob("*.json"))]
    titles = [module.fill(text, hero) for text in stories for hero in heroes]
    check("the titles here are set as they were", len(titles) >= 6 and not any("," in text for text in titles) and all(
        module.set_title(text, module.TITLE_TYPE, metrics.stringWidth)
        == (lambda set_: (set_[0], set_[1][0]))(module.set_words([text], module.TITLE_TYPE, metrics.stringWidth)) for text in titles), titles)


def case_make_book_reads_under_the_lock(root):
    """The pages are checked and read under the art lock, and only the bytes that were checked are printed."""
    book_locked(root, "kennedi")
    module, events = tool(root), []
    module.STORYBOOK = root.resolve()
    real_lock, real_check = module.art_lock, module.book_lock_problems

    @module.contextlib.contextmanager
    def art_lock():
        with real_lock():
            events.append("locked")
            yield
            events.append("released")

    def book_lock_problems(*args):
        problems = real_check(*args)
        events.append("checked")
        if swap:
            page = root / book_folder("kennedi", "locked") / "page-03.png"
            page.write_bytes(page.read_bytes() + b"\0")
        return problems
    module.art_lock, module.book_lock_problems = art_lock, book_lock_problems
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        args = lambda name: SimpleNamespace(story=BOOK, child="kennedi", cover=1, output=Path(tmp) / name)
        swap = False
        module.cmd_make_book(args("one.pdf"))
        check("the check happens under the lock", events == ["locked", "checked", "released"], events)
        swap = True
        why = stopped(module.cmd_make_book, args("two.pdf"))
        check("a picture swapped after its check stops the book",
              "page-03.png changed while" in (why or "") and sorted(p.name for p in Path(tmp).iterdir()) == ["one.pdf"], why)


GROWNUP_DRAFTS, GROWNUP_LOCKED = "design-source/grownups/drafts", "design-source/grownups/locked"
FAMILY_STORY, WOMAN, MAN = "two-front-doors", "ana", "ben"      # an invented family, only ever in a temporary folder
HOME1, HOME2, KIN = "{home1}", "{home2}", "{relative}"


def grownup(name, drawn_as, **look):
    return {"name": name, "drawn_as": drawn_as, "source": "invented for the test",
            "appearance": {"skin": "tan skin", "hair": "short grey hair", "eyes": "green eyes",
                           "outfit": "a plain green shirt and brown trousers", "glasses": False, **look}}


def story_file(root, story, name=FAMILY_STORY):
    """story in the storybook, with its text's hash as its record."""
    story = {**story, "source": {"content_sha256": sha(story["text"].encode())}}
    (root / "personal-stories" / f"{name}.json").write_text(json.dumps(story))
    return story


def family_story(pages=4):
    """A family story of so many pages: the child alone, with each grown-up, and with both, over and over."""
    kinds = [([CHILD], "a front step", "morning", "{name} waves from {possessive} front door", "{name} had two front doors."),
             ([CHILD, HOME1], "a small kitchen", "day", "{name} stirs a bowl while {home1} holds it still",
              "{home1} said, \"Stir, {name}, stir!\""),
             ([CHILD, HOME2], "a green yard", "late-afternoon", "{picture1} calls across the yard to {picture2}",
              "\"{HOME2}!\" {subject} called. \"{NAME}!\" called {home2}. It was {home2}'s-house loud."),
             ([CHILD, HOME1, HOME2], "a hallway", "lamplight", "{picture1} stands between {picture2} and {picture3}",
              "{Subject} had {home1}. {Subject} had {home2}.")]
    plan = [kinds[n % 4] for n in range(pages)]
    return {"kind": "family", "source": {}, "title": "{name} at {home1}'s and {home2}'s",
            "text": "\n\n".join(words for *_, words in plan),
            "pages": [{"cast": cast, "place": place, "time": time, "scene": scene}
                      for cast, place, time, scene, _ in plan]}


def family_in(root, child="kennedi", names=("Mama Ana", "Papa Ben")):
    """An invented family for child, their grown-ups' profiles, and the four-page story."""
    for folder in ("grownups", "families"):
        (root / folder).mkdir(exist_ok=True)
    for person, name, drawn_as in ((WOMAN, names[0], "woman"), (MAN, names[1], "man")):
        (root / "grownups" / f"{person}.json").write_text(json.dumps(grownup(name, drawn_as)))
    (root / "families" / f"{child}.json").write_text(json.dumps({"home1": WOMAN, "home2": MAN}))
    return story_file(root, family_story())


def commanded(root, *steps):
    """Run each command against a ComfyUI of its own; every one must work. What it sent and was given."""
    comfy = FakeComfy()
    try:
        for step in steps:
            code, out = run(root, "--server", comfy.url, *step)
            assert not code, out
    finally:
        comfy.close()
    return comfy


def grownups_drawn(root):
    commanded(root, *(step for person in (WOMAN, MAN)
                      for step in (("grownup", person), ("lock-grownup", person, "--seed", 72))))


def on_template(script, version):
    """The tool's code, drawing new family pages on this template."""
    now = 'FAMILY_TEMPLATE = "v5"'
    assert script.count(now) == 1
    return script.replace(now, f'FAMILY_TEMPLATE = "{version}"')


def family_pages(root, child, *numbers):
    commanded(root, *(step for n in numbers for step in (
        ("book-page", FAMILY_STORY, child, n), ("lock-book-page", FAMILY_STORY, child, n, "--seed", 83))))


def family_folder(child, kind):
    return f"design-source/books/{FAMILY_STORY}/{child}/{kind}"


def looks(root, child, picture=1, skin=None):
    """What a family page says about how this child looks, from their profile, with a family's own words for the skin."""
    profile = json.loads((root / "children" / f"{child}.json").read_text())
    look = profile["appearance"]
    return (f" The {profile['child']} from picture {picture} has {skin or look['skin']}, {look['eyes']}, and {look['hair']}, "
            f"exactly as in picture {picture}.")


def refused_before_drawing(root, *args):
    """What the tool said when it stopped args without asking ComfyUI (there is none at that address), or None."""
    code, out = run(root, "--server", "http://127.0.0.1:9", *args)
    return out if code and "unreachable" not in out else None


def case_grownup_sheets(root):
    """A grown-up's sheet renders from their profile with their own template, locks and checks out; a grown-up is never
    a child, a friend or a canon character."""
    family_in(root)
    (root / "grownups/ben.json").write_text(json.dumps(grownup(
        "Papa Ben", "man", hair="short black hair and a full black beard", glasses=True)))
    comfy = commanded(root, ("grownup", "ben"), ("grownup", "ana"))
    drafts = sorted(p.name for p in (root / GROWNUP_DRAFTS).glob("ben-*"))
    check("grownup renders four candidates, a contact sheet and a recipe, with no cleanup pass",
          drafts == sorted([*(f"ben-candidate-{seed}.png" for seed in (61, 72, 83, 94)), "ben-contact-sheet.png",
                            "ben-recipe.json"]) and len(comfy.sent) == 8 and not comfy.uploads, drafts)
    man, woman = (json.loads((root / GROWNUP_DRAFTS / f"{person}-recipe.json").read_text()) for person in ("ben", "ana"))
    check("a man's sheet says so: grown-up proportions, his beard and his glasses",
          "A single grown-up man, tall with adult proportions" in man["prompt"] and "He has tan skin, green eyes, and "
          "short black hair and a full black beard. He is wearing a plain green shirt and brown trousers, and round "
          "glasses." in man["prompt"], man["prompt"])
    check("a woman's sheet says so, without glasses", "A single grown-up woman" in woman["prompt"]
          and "She is wearing a plain green shirt and brown trousers. Plain" in woman["prompt"], woman["prompt"])
    check("neither prompt says their name, an age or a child", not [word for recipe in (man, woman) for word in
          ("Ana", "Ben", "years old", "child", "young") if word in recipe["prompt"]] and man["kind"] == "grownup-sheet")
    code, out = run(root, "lock-grownup", "ben", "--seed", 72)
    code2, out2 = run(root, "selftest")
    locked = sorted(p.name for p in (root / GROWNUP_LOCKED).iterdir())
    check("lock-grownup writes the sheet and its recipe, and selftest passes", not code and not code2
          and locked == ["ben.png", "ben.recipe.json"]
          and "2 grown-ups, 1 grown-up locks, 1 families, 0 people-free pictures; 0 problems" in out2,
          (out + out2).strip()[-200:])
    for args, why in [(("grownup", "kennedi"), "is not a grownup"), (("grownup", "maya"), "is not a grownup"),
                      (("child", "ben"), "is not a child"), (("friend", "ben"), "is not a friend"),
                      (("character", "ben"), "is not a character"), (("grownup", "../children/leo"), "is not a grownup")]:
        out = refused_before_drawing(root, *args)
        check(f"{' '.join(args)} is refused: a grown-up is nobody else", out and why in out, out)
    (root / "grownups/reshapes").mkdir()
    shutil.copy(STORYBOOK / "children/reshapes/kennedi.json", root / "grownups/reshapes/ben.json")
    code, out = run(root, "selftest")
    code2, out2 = run(root, "lock-grownup", "ben", "--seed", 72, "--force")
    check("a reshape file for a grown-up is refused, not ignored", code and code2
          and all("a grown-up's sheet is never reshaped" in said for said in (out, out2)), (out + out2)[-200:])
    shutil.rmtree(root / "grownups/reshapes")
    (root / "grownups/ben.json").write_text(json.dumps(grownup("Papa Ben", "man", hair="no hair")))
    code, out = run(root, "selftest")
    check("editing a grown-up's profile fails their sheet's lock", code and "ben.recipe.json: its recorded profile" in out,
          out.strip()[-200:])


def case_family_files(root):
    """Who can be a grown-up, and who can be whose: both sides of every rule."""
    family_in(root)
    module, good = tool(root), grownup("Papa Ben", "man")
    kennedi = json.loads((root / "children/kennedi.json").read_text())
    for name in ("Mommy", "Mamá", "Mama Jo", "O'Neil", "x" * 24):
        check(f"a grown-up can be called {name}", not module.grownup_problems({**good, "name": name}))
    bad = [(f"a grown-up called {name!r}", {**good, "name": name}, "its name") for name in
           ("", " ", " Ben", "Ben ", "Papa  Ben", "Ben2", "{name}", "x" * 25, None, 3)]
    bad += [("a grown-up drawn as a boy", {**good, "drawn_as": "boy"}, "drawn_as"),
            ("a drawn_as that is a list", {**good, "drawn_as": ["man"]}, "drawn_as"),
            ("glasses that are a word", {**good, "appearance": {**good["appearance"], "glasses": "yes"}}, "glasses"),
            ("hair over two lines", {**good, "appearance": {**good["appearance"], "hair": "short\nhair"}}, "hair"),
            ("no eyes", {**good, "appearance": {k: v for k, v in good["appearance"].items() if k != "eyes"}}, "appearance"),
            ("an appearance that is a list", {**good, "appearance": []}, "appearance"),
            ("a blank source", {**good, "source": " "}, "no source"), ("an age", {**good, "age": 40}, "not exactly"),
            ("no source", {k: v for k, v in good.items() if k != "source"}, "not exactly"), ("a list", [], "not exactly")]
    for label, profile, why in bad:
        found = module.grownup_problems(profile)
        check(f"{label} is refused, for one reason", len(found) == 1 and why in found[0], found)
    same = "Please choose a different name for each grown-up so your child can easily follow the story."
    people = {"ana": grownup("Mama", "woman"), "ben": good, "cat": grownup("MAMA", "woman"),
              "dot": grownup("kennedi", "woman"), "eve": grownup("Papa Benny", "woman")}
    ok = {"home1": "ana", "home2": "ben"}
    of_page = lambda **words: {"a-story": {"2": words or {"child": "a red hat", "home1": "a blue one"}}}
    for label, family, why in [
            ("two different names", ok, None), ("the same two the other way round", {"home1": "ben", "home2": "ana"}, None),
            ("two mothers with two names", {"home1": "ana", "home2": "eve"}, None),
            ("a name inside a longer name", {"home1": "ben", "home2": "eve"}, None),
            ("two names that differ only in capitals", {"home1": "ana", "home2": "cat"}, same),
            ("one person for both homes", {"home1": "ana", "home2": "ana"}, "for both home1 and home2"),
            ("a grown-up with the child's name", {"home1": "dot", "home2": "ben"}, "as the child is"),
            ("a grown-up nobody has a profile for", {**ok, "home2": "zed"}, "'zed' is not a grown-up"),
            ("an id that is a list", {**ok, "home2": ["ben"]}, "is not a grown-up"),
            ("two homes and a relative", {**ok, "relative": "eve"}, None),
            ("a relative who is home1 too", {**ok, "relative": "ana"}, "for both home1 and relative"),
            ("a relative who is home2 too", {**ok, "relative": "ben"}, "for both home2 and relative"),
            ("a relative with a grown-up's name in capitals", {**ok, "relative": "cat"}, same),
            ("a relative with the child's name", {**ok, "relative": "dot"}, "as the child is"),
            ("a relative nobody has a profile for", {**ok, "relative": "zed"}, "its relative 'zed' is not a grown-up"),
            ("a relative who is null", {**ok, "relative": None}, "is not a grown-up"),
            ("a relative and one home", {"home1": "ana", "relative": "eve"}, "not exactly"),
            ("words for the child's skin on a page", {**ok, "page_skin": "warm tan skin"}, None),
            ("a relative and such words", {**ok, "relative": "eve", "page_skin": "warm tan skin"}, None),
            ("240 letters of them", {**ok, "page_skin": "x" * 240}, None),
            ("241 letters of them", {**ok, "page_skin": "x" * 241}, "page_skin is not a non-empty single line"),
            ("empty ones", {**ok, "page_skin": ""}, "page_skin is not"), ("blank ones", {**ok, "page_skin": " "}, "page_skin is not"),
            ("two lines of them", {**ok, "page_skin": "tan\nskin"}, "page_skin is not"),
            ("null ones", {**ok, "page_skin": None}, "page_skin is not"), ("a list of them", {**ok, "page_skin": ["tan"]}, "page_skin is not"),
            ("such words and one home", {"home1": "ana", "page_skin": "warm tan skin"}, "not exactly"),
            ("words for the child's hair on a page", {**ok, "page_hair": "red hair"}, "not exactly"),
            ("words for one page", {**ok, "page_looks": of_page()}, None),
            ("words for one page, words for the skin and a relative", {**ok, "relative": "eve", "page_skin": "tan skin",
                                                                       "page_looks": of_page(relative="a red hat")}, None),
            ("600 letters of them", {**ok, "page_looks": of_page(home1="x" * 600)}, None),
            ("601 letters of them", {**ok, "page_looks": of_page(home1="x" * 601)}, "page 2, home1 is not a non-empty"),
            *((f"{label} for a person on a page", {**ok, "page_looks": of_page(home1=words)}, "page 2, home1 is not a non-empty")
              for label, words in (("empty words", ""), ("blank words", " "), ("two lines", "a red\nhat"), ("null", None),
                                   ("false", False), ("a list", ["a red hat"]))),
            *((f"a {side} brace in such words", {**ok, "page_looks": of_page(home1=f"a {brace} hat")}, "have a brace")
              for side, brace in (("left", "{"), ("right", "}"))),
            ("words for a relative it hasn't got", {**ok, "page_looks": of_page(relative="a red hat")}, "describe 'relative', who is not one"),
            ("words for a grown-up by their id", {**ok, "page_looks": of_page(ana="a red hat")}, "describe 'ana', who is not one"),
            *((f"a page called {number!r}", {**ok, "page_looks": {"a-story": {number: {"home1": "a red hat"}}}}, "plain page number")
              for number in ("0", "02", "2a", " 2", "2 ", "-2", "2\n", "\u0662", "100", "", "two")),
            ("page 99", {**ok, "page_looks": {"a-story": {"99": {"home1": "a red hat"}}}}, None),
            *((f"page_looks that is {label}", {**ok, "page_looks": looks}, "is not {story:")
              for label, looks in (("empty", {}), ("null", None), ("words", "a red hat"), ("a list", [of_page()]))),
            *((f"a story in it that is {label}", {**ok, "page_looks": {"a-story": pages}}, "are not {page number:")
              for label, pages in (("empty", {}), ("null", None), ("words", "a red hat"))),
            ("a story's name nothing can have", {**ok, "page_looks": {"A Story": of_page()["a-story"]}}, "under a story's name"),
            *((f"a page in it that is {label}", {**ok, "page_looks": {"a-story": {"2": page}}}, "are not {who: words}")
              for label, page in (("empty", {}), ("null", None), ("words", "a red hat"))),
            ("one home", {"home1": "ana"}, "not exactly"), ("three homes", {**ok, "home3": "eve"}, "not exactly"),
            ("a list", ["home1", "home2"], "not exactly")]:
        found = module.family_problems(family, kennedi, people)
        check(f"a family of {label} is {'refused, for one reason' if why else 'fine'}",
              len(found) == 1 and why in found[0] if why else not found, found)
    path = root / "families/kennedi.json"
    sound = path.read_text()
    (root / "grownups/ana.json").write_text(json.dumps(grownup("papa ben", "woman")))
    out, (code, said) = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", 1), run(root, "selftest")
    check("the message about one name reaches whoever makes the book, and selftest", out and same in out and code
          and same in said and not (root / "design-source").exists(), out)
    (root / "grownups/ana.json").write_text(json.dumps(grownup("", "woman")))
    out = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", 1)
    check("a blank name stops the book and says which file", out and "grownups/ana.json: its name ''" in out, out)
    (root / "grownups/ana.json").write_text(json.dumps(grownup("Mama Ana", "woman")))
    path.unlink()
    out = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", 1)
    check("a child with no family file has no family book", out and "families/kennedi.json" in out and "no such file" in out,
          out)
    (root / "families/zoe.json").write_text(sound)
    code, out = run(root, "selftest")
    check("a family for a child who isn't there fails selftest", code and "there is no child 'zoe'" in out, out[-200:])


def case_family_story_check(root):
    """What a family story may hold, and that every other story keeps its own rules."""
    module, friends = tool(root), {p.stem: json.loads(p.read_text()) for p in sorted((root / "friends").glob("*.json"))}
    canon, story = module.load_canon(), family_in(root)

    def problems(story):
        story = {**story, "source": {"content_sha256": sha(story["text"].encode())}}
        return module.story_problems(story, canon, personal=True, friends=friends)

    def paged_as(number, **changes):
        return {**story, "pages": [{**page, **(changes if n == number else {})} for n, page in enumerate(story["pages"], 1)]}

    for pages, fine in ((3, False), (4, True), (24, True), (25, False)):
        found = problems(family_story(pages))
        check(f"a family story of {pages} pages is {'fine' if fine else 'refused'}",
              not found if fine else found == [f"it has {pages} pages; a family story has 4 to 24"], found)
    without = {key: value for key, value in story.items() if key != "title"}
    for label, bad, why in [
            ("another kind", {**story, "kind": "adventure"}, "its kind 'adventure'"),
            ("a kind that is a list", {**story, "kind": ["family"]}, "its kind"),
            ("a season", {**story, "season": "autumn"}, "it is not exactly"), ("no title", without, "it is not exactly"),
            ("an extra field", {**story, "refrain": "Home!"}, "it is not exactly"),
            ("nobody on a page", paged_as(1, cast=[]), "one to three different characters"),
            ("somebody twice", paged_as(2, cast=[CHILD, CHILD, HOME1]), "one to three different characters"),
            ("four in a cast", paged_as(4, cast=[CHILD, HOME1, HOME2, "Pippa"]), "one to three different characters"),
            ("a friend in a cast", paged_as(1, cast=[CHILD, "Maya"], scene="{name} waves to Maya"), "who is not one of"),
            ("an animal in a cast", paged_as(1, cast=[CHILD, "Pippa"], scene="{name} waves to Pippa"), "who is not one of"),
            ("a friend named in a scene", paged_as(1, scene="{name} waves to Maya"), "names Maya, who is not in its cast"),
            ("a grown-up in a scene but not the cast", paged_as(1, scene="{name} waves to {home2}"), "names {home2}, who"),
            ("a grown-up shouted for but not cast", paged_as(1, scene="{name} yells {HOME1}"), "names {home1}, who"),
            ("a grown-up in the place but not the cast", paged_as(1, place="{home1}'s step"), "names {home1}, who"),
            ("a grown-up cast and left out", paged_as(2, scene="{name} stirs"), "cast has {home1} but its scene never"),
            ("the other grown-up named", paged_as(2, scene="{name} stirs with {home2}"), "cast has {home1} but its scene"),
            ("the child shouted for but not cast", paged_as(2, cast=[HOME1], scene="{home1} calls {NAME}"), "no {child}"),
            ("the child cast and left out", paged_as(2, scene="{home1} stirs"), "fills in no slot for the child"),
            ("pictures and names together", paged_as(3, scene="{picture1} calls {picture2}, {home2}"), "never both"),
            ("a picture nobody is in", paged_as(3, scene="{picture1}, {picture2} and {picture3}"), "its cast has 2"),
            ("the whole family on one page", paged_as(4, cast=[CHILD, HOME1, HOME2, KIN],
                                                      scene="{name}, {home1}, {home2} and {relative} wave"),
             "one to three different characters"),
            ("a relative in a scene but not the cast", paged_as(1, scene="{name} waves to {relative}"),
             "names {relative}, who"),
            ("a relative shouted for but not cast", paged_as(1, scene="{name} yells {RELATIVE}"), "names {relative}, who"),
            ("a relative cast and left out", paged_as(1, cast=[CHILD, KIN]), "cast has {relative} but its scene never"),
            ("the moon", paged_as(1, scene="{name} looks at the moon"), "says 'moon'"),
            ("another story's light", paged_as(1, time="night"), "time 'night' is not one of"),
            ("a season in the text", {**story, "title": "{season}"}, "which is not one of the slots"),
            ("a slot that is nearly right", {**story, "title": "{Home1}"}, "which is not one of the slots"),
            ("a [cue]", {**story, "text": story["text"] + " [softly]"}, "[cue]"),
            ("no page with the child", {**story, "pages": [{**page, "cast": [HOME1], "scene": "{home1} hums"}
                                                           for page in story["pages"]]}, "the child is the hero")]:
        found = problems(bad)
        check(f"a family story with {label} is refused", any(why in found_why for found_why in found), found)
    check("only a family story's pages take the family template, and it takes no other", [
        module.template_fits(version, family) for version in ("v1", "v2", "v3", "v4", "v5", "v6")
        for family in (False, True)] == [True, False, True, False, False, True, False, True, False, True, False, False])
    check("one grown-up without the child is fine", not problems(paged_as(2, cast=[HOME1], scene="{home1} hums")))
    check("the child alone, by a shouted name, is fine", not problems(paged_as(1, scene="{NAME} hops")))
    # Every other story keeps its rules: no grown-ups, no shouting slots, no room lights, 12 pages, a friend and an animal.
    book = json.loads((root / "personal-stories" / f"{BOOK}.json").read_text())
    check("the proof story still passes", not problems(book), problems(book))
    for label, bad, why in [
            ("{home1} in its text", {**book, "text": book["text"] + " {home1}"}, "{home1}, which is not one of"),
            ("{HOME2} in its title", {**book, "title": "{HOME2}"}, "{HOME2}, which is not one of"),
            ("{NAME} in its title", {**book, "title": "{NAME}"}, "{NAME}, which is not one of"),
            ("{relative} in its text", {**book, "text": book["text"] + " {relative}"}, "{relative}, which is not one of"),
            ("a relative in a cast", {**book, "pages": [{**book["pages"][0], "cast": [CHILD, KIN]}, *book["pages"][1:]]},
             "who is not a character in"),
            ("a grown-up in a cast", {**book, "pages": [{**book["pages"][0], "cast": [CHILD, HOME1]}, *book["pages"][1:]]},
             "who is not a character in"),
            ("lamplight", {**book, "pages": [{**book["pages"][0], "time": "lamplight"}, *book["pages"][1:]]}, "is not one of"),
            ("13 pages", {**book, "text": "\n\n".join(["x"] * 13), "pages": (book["pages"] * 4)[:13]},
             "a personal story has 4 to 12")]:
        found = problems(bad)
        check(f"a story that isn't a family story, with {label}, is refused", any(why in w for w in found), found)
    slots = "{name} {NAME} {home1} {HOME1} {home2} {HOME2} {subject} {Possessive}"
    homes = {"home1": "Mamá Jo", "home2": "O'Neil"}
    filled = module.fill(slots, json.loads((root / "children/leo.json").read_text()), homes=homes)
    check("the names go in as they are, and shouted", filled == "Leo LEO Mamá Jo MAMÁ JO O'Neil O'NEIL he His", filled)


def case_family_pages(root):
    """A family page draws from the child's and the grown-ups' sheets, and its lock follows exactly those."""
    family_in(root)
    code, out = run(root, "book-ready", FAMILY_STORY, "kennedi")
    report = json.loads(out)
    check("book-ready lists each person once, with the pages they are on, and who has no sheet", code == 1 and [
        (ref["kind"], ref["name"], ref["pages"]) for ref in report["references"]] == [
            ("child", "kennedi", [1, 2, 3, 4]), ("grownup", "ana", [2, 4]), ("grownup", "ben", [3, 4])]
          and "run `grownup ben`, then `lock-grownup ben`, first" in str(report["references"][2]["problems"]), out[:300])
    child_drawn(root, "kennedi")
    out = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", 2)
    check("a page with a grown-up who has no locked picture is refused, and nothing is written",
          out and "ana has no locked sheet" in out and not list(root.glob("design-source/books/**/*.png")), out)
    grownups_drawn(root)
    code, out = run(root, "book-ready", FAMILY_STORY, "kennedi")
    check("with all three locked, the book is ready", not code and json.loads(out)["references_ready"], out[:200])
    comfy = commanded(root, ("book-page", FAMILY_STORY, "kennedi", 4))
    recipe = json.loads((root / family_folder("kennedi", "drafts") / "page-04-recipe.json").read_text())
    check("the page's prompt gives each person their picture, the place and a light for a room, and no season", recipe[
        "prompt"].endswith("Kennedi is the girl in picture 1, Mama Ana is the woman in picture 2 and Papa Ben is the man in "
                           "picture 3, each drawn exactly as in their picture. girl from picture 1 stands between woman from "
                           "picture 2 and man from picture 3." + looks(root, "kennedi") + " The setting is a hallway, warm "
                           "lamplight. A full-page storybook illustration with no text.")
          and recipe["template_version"] == "v5" and "page_looks" not in recipe, recipe["prompt"])
    uploaded = {name: sha(data) for name, data in comfy.uploads.items()}
    sheets = [sha((root / path).read_bytes()) for path in (f"{CHILD_LOCKED}/kennedi.png", f"{GROWNUP_LOCKED}/ana.png",
                                                           f"{GROWNUP_LOCKED}/ben.png")]
    check("it draws on the three locked sheets, in cast order", [ref["sha256"] for ref in recipe["references"]] == sheets
          and set(uploaded.values()) == set(sheets), recipe["references"])
    check("its recipe records both grown-ups and their homes, no season and no friends",
          {ref: p["home"] for ref, p in recipe["grownups"].items()} == {"ana": "home1", "ben": "home2"}
          and not {"season", "friends"} & set(recipe), sorted(recipe))
    with tempfile.TemporaryDirectory(prefix="story-proof-") as tmp:
        actors = Path(tmp) / "actors.json"
        actors.write_text(json.dumps([{"picture": 1, "source": "Kennedi"}, " stirs a bowl while ",
                                      {"picture": 2, "source": "Mama Ana"}, " holds it still"]))
        shared = (FAMILY_STORY, "kennedi", 2, "--seed", 72, "--output")
        commanded(root, ("compare-book-page", *shared, Path(tmp) / "pair"),
                  ("probe-book-scene", *shared, Path(tmp) / "bound", "--actors", actors))
        pair, bound = (json.loads((Path(tmp) / name / "comparison.json").read_text())["renders"] for name in ("pair", "bound"))
        check("a comparison and an actor scene draw a family page on its own template too", {
            render["recipe"]["template_version"] for render in (*pair.values(), *bound.values())} == {"v5"}
            and "the girl from picture 1 stirs a bowl while the woman from picture 2 holds it still." + looks(root, "kennedi")
            + " The setting is a small kitchen, gentle bright daylight." in bound["actor-v1"]["recipe"]["prompt"], bound["actor-v1"]["recipe"]["prompt"])
    family_pages(root, "kennedi", 1, 2, 3, 4)
    names = json.loads((root / family_folder("kennedi", "drafts") / "page-02-recipe.json").read_text())
    check("a scene told by name says the grown-up's name", "Kennedi stirs a bowl while Mama Ana holds it still"
          in names["prompt"] and list(names["grownups"]) == ["ana"], names["prompt"])
    code, out = run(root, "selftest")
    check("four locked family pages check out", not code and "4 book page locks" in out, out.strip()[-200:])

    def undone():
        code, out = run(root, "selftest")
        return sorted(set(re.findall(r"locked/(page-\d+)\.recipe\.json", out))) if code else []

    ben, families = root / "grownups/ben.json", root / "families/kennedi.json"
    story_path = root / "personal-stories" / f"{FAMILY_STORY}.json"
    saved = {path: path.read_text() for path in (ben, families, story_path)}
    code, out = run(root, "lock-grownup", "ben", "--seed", 94, "--force")
    code2, out2 = run(root, "selftest")
    check("re-locking one grown-up undoes no page, and names the ones they are on", not undone() and re.findall(
        r"kennedi (page-\d+) is drawn from ben's earlier picture", out2) == ["page-03", "page-04"], out2[-300:])
    run(root, "lock-grownup", "ben", "--seed", 72, "--force")
    check("going back to that picture leaves nothing in earlier/", not undone() and not earlier(root), earlier(root).keys())
    ben.write_text(json.dumps(grownup("Papa Ben", "man", outfit="a red coat")))
    check("so does changing their profile", undone() == ["page-03", "page-04"], undone())
    ben.write_text(saved[ben])
    families.write_text(json.dumps({"home1": MAN, "home2": WOMAN}))
    check("swapping whose home is whose undoes every page with a grown-up", undone() == ["page-02", "page-03", "page-04"],
          undone())
    families.unlink()
    code, out = run(root, "selftest")
    check("with no family file, selftest says the pages have nobody to be checked against",
          code and "families/kennedi.json doesn't say who kennedi's grown-ups are" in out, out.strip()[-240:])
    families.write_text(saved[families])
    check("putting it all back makes every page check out again", not undone())
    # The template is the story's: a family page's recipe can't claim another story's, nor the reverse.
    lock = root / family_folder("kennedi", "locked") / "page-04.recipe.json"
    kept = lock.read_text()
    lock.write_text(json.dumps({**json.loads(kept), "template_version": "v2"}))
    code, out = run(root, "selftest")
    check("a family page's recipe on another story's template fails selftest", code and "is not one the tool knows" in out,
          out.strip()[-200:])
    lock.write_text(kept)
    drawn(root, "pippa")
    paged(root, 1)
    daily = root / PAGE_LOCKED / "page-01.recipe.json"
    kept = daily.read_text()
    daily.write_text(json.dumps({**json.loads(kept), "template_version": "v3"}))
    code, out = run(root, "selftest")
    check("and a daily page's recipe can't claim the family template", code and "is not one the tool knows" in out
          and "Traceback" not in out, out.strip()[-200:])
    daily.write_text(kept)
    for name, scene, fine in [("Papa Ben", "{name} waves to Papa Ben", False), ("Papa Ben", "Kennedi waves", False),
                              ("Joy", "{name} jumps for joy", True), ("Joy", "{name} waves to Joy", False)]:
        ben.write_text(json.dumps(grownup(name, "man")))
        story_file(root, {**json.loads(saved[story_path]), "pages": [
            {"cast": [CHILD], "place": "a hall", "time": "day", "scene": scene + ("" if "{name}" in scene else " as {name}")},
            *json.loads(saved[story_path])["pages"][1:]]})
        code, out = run(root, "--server", "http://127.0.0.1:9", "book-page", FAMILY_STORY, "kennedi", 1)
        check(f"with a grown-up called {name}, a scene that says {scene!r} is {'fine' if fine else 'refused'}",
              ("unreachable" in out) if fine else "by name; it uses their slot" in out, out.strip()[-200:])


def case_family_book(root):
    """A family story's locked pages make a book: a girl's and a boy's, each with their own grown-ups' names."""
    story, module = family_in(root), tool(root)
    (root / "families/leo.json").write_text(json.dumps({"home1": MAN, "home2": WOMAN}))
    grownups_drawn(root)
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        for child, homes in (("kennedi", ("Mama Ana", "Papa Ben")), ("leo", ("Papa Ben", "Mama Ana"))):
            child_drawn(root, child)
            family_pages(root, child, 1, 2, 3)
            profile, output = json.loads((root / f"children/{child}.json").read_text()), Path(tmp) / f"{child}.pdf"
            command = ("make-book", FAMILY_STORY, child, "--cover", 4, "--output", output)
            code, out = run(root, *command)
            check(f"{child}'s book waits for its missing page", code and "missing locked pages 4" in out
                  and not output.exists(), out)
            family_pages(root, child, 4)
            code, out = run(root, *command)
            texts = [" ".join(page.split()) for page in poppler("pdftotext", "-raw", output, "-").decode().split("\f")[:-1]]
            said, name = profile["child"] == "girl" and "She" or "He", profile["name"]
            check(f"{child}'s book has a cover and four pages with the right names, shouted where they are shouted",
                  not code and same_words(texts, [
                      f"{name} at {homes[0]}'s and {homes[1]}'s", f"{name} had two front doors.",
                      f'{homes[0]} said, "Stir, {name}, stir!"',
                      f'"{homes[1].upper()}!" {said.lower()} called. "{name.upper()}!" called {homes[1]}. '
                      f"It was {homes[1]}'s-house loud.", f"{said} had {homes[0]}. {said} had {homes[1]}."]), (out, texts))
            images = [line.split() for line in poppler("pdfimages", "-list", output).decode().splitlines()[2:]]
            check("each page has its one full-size picture", [(i[0], *i[3:5]) for i in images]
                  == [(str(n), "1328", "1328") for n in range(1, 6)], images)
        words = module.paragraphs(module.fill(family_story(24)["text"], profile, homes={"home1": "Mama", "home2": "Papa"}))
        art = [(root / family_folder("leo", "locked") / f"page-0{n % 4 + 1}.png").read_bytes() for n in range(24)]
        long = Path(tmp) / "long.pdf"
        long.write_bytes(module.book_pdf("Leo", words, art, 24))
        texts = [" ".join(page.split()) for page in poppler("pdftotext", "-raw", long, "-").decode().split("\f")[:-1]]
        check("a 24-page book prints every page in story order, with its last page on the cover", texts == ["Leo", *(
            " ".join(text.split()) for text in words)] and len(texts) == 25, texts)
    code, out = run(root, "selftest")
    check("two children's pages of one family story check out side by side", not code and "8 book page locks" in out, out)


def painting(colour, size=(1328, 1328), mode="RGB", form="PNG"):
    """A finished picture's bytes, all one colour."""
    data = io.BytesIO()
    Image.new(mode, size, colour).save(data, form)
    return data.getvalue()


def lock_shared(root, name, data, *options, note="Painted by hand; the operator said yes"):
    with tempfile.TemporaryDirectory(prefix="story-art-") as tmp:
        (Path(tmp) / "art.png").write_bytes(data)
        return run(root, "lock-shared", name, Path(tmp) / "art.png", "--note", note, *options)


def shared_story(root, *shared, pages=4):
    """The family story with these pages ({number: picture's name}) as people-free pictures."""
    story, shared = family_story(pages), dict(shared)
    story["pages"] = [{"shared": shared[n]} if n in shared else page for n, page in enumerate(story["pages"], 1)]
    return story_file(root, story)


def case_shared_pictures(root):
    """lock-shared keeps a finished picture with its record, and refuses one a book couldn't print."""
    folder, art = root / "design-source/shared", painting((10, 90, 160))
    held = lambda: {path.name: path.read_bytes() for path in folder.iterdir()} if folder.is_dir() else {}
    note = "Drawn on this computer; approved by the operator: \u201cyes, that one\u201d"
    code, out = lock_shared(root, "small-shoes", art, note=note)
    check("a finished picture is kept, byte for byte, with where it came from", not code
          and held()["small-shoes.png"] == art and set(held()) == {"small-shoes.png", "small-shoes.json"}
          and json.loads(held()["small-shoes.json"]) == {"name": "small-shoes", "sha256": sha(art), "note": note}, out)
    code, out = run(root, "selftest")
    check("selftest counts it", not code and "1 people-free pictures; 0 problems" in out, out[-200:])
    clear, faint = Image.new("RGBA", (1328, 1328), (9, 9, 9, 255)), io.BytesIO()
    clear.putpixel((700, 3), (9, 9, 9, 254))
    clear.save(faint, "PNG")
    before = held()
    for label, name, data, why in [
            ("one pixel too small", "a", painting("red", (1327, 1327)), "1327 by 1327 PNG"),
            ("one pixel too big", "a", painting("red", (1329, 1329)), "1329 by 1329 PNG"),
            ("not square", "a", painting("red", (1328, 1327)), "1328 by 1327 PNG"),
            ("not square the other way", "a", painting("red", (1327, 1328)), "1327 by 1328 PNG"),
            ("a JPEG", "a", painting("red", form="JPEG"), "1328 by 1328 JPEG"),
            ("cut off", "a", art[:len(art) // 2], "not a picture that opens"),
            ("not a picture", "a", b"hello", "not a picture that opens"),
            ("see-through in one spot", "a", faint.getvalue(), "see-through"),
            ("a name with a folder in it", "../a", art, "not a name the tool takes"),
            ("a name in capitals", "Shoes", art, "not a name the tool takes"),
            ("a name already taken by another picture", "small-shoes", painting("red"), "already locked with a different")]:
        code, out = lock_shared(root, name, data)
        check(f"refused, with nothing written: {label}", code and why in out and "Traceback" not in out
              and held() == before and not (root / "design-source/a.png").exists(), out)
    code, out = lock_shared(root, "a", art, note="  ")
    check("refused, with nothing written: a blank note", code and "the note is blank" in out and held() == before, out)
    code, out = run(root, "lock-shared", "a", root / "nowhere.png", "--note", "x")
    check("refused, with nothing written: no such picture", code and "can't be read" in out and "Traceback" not in out
          and held() == before, out)
    for name, mode, colour in (("room-for-clear", "RGBA", (9, 9, 9, 255)), ("grey", "L", 90)):
        code, out = lock_shared(root, name, painting(colour, mode=mode))
        check(f"a solid {mode} picture is fine", not code, out)
        for end in (".png", ".json"):
            (folder / (name + end)).unlink()
    code, out = lock_shared(root, "small-shoes", art, note="better words")
    check("the same picture again only changes its note", not code and held()["small-shoes.png"] == art
          and json.loads(held()["small-shoes.json"])["note"] == "better words", out)
    red = painting("red")
    code, out = lock_shared(root, "small-shoes", red, "--force")
    check("--force replaces a picture and its record", not code and held()["small-shoes.png"] == red
          and json.loads(held()["small-shoes.json"])["sha256"] == sha(red), out)
    picture, record = folder / "small-shoes.png", folder / "small-shoes.json"
    kept, small = json.loads(record.read_text()), painting("red", (64, 64))
    for label, path, data, why in [
            ("a changed picture", picture, red + b"\0", "sha256 differs"),
            ("a small picture with a matching record", None, small, "64 by 64 PNG"),
            ("no record", record, None, "no locked picture and record"),
            ("no picture", picture, None, "no locked picture and record"),
            ("a record that isn't JSON", record, b"{", "record is not JSON"),
            ("a record of another picture", record, json.dumps({**kept, "name": "big-shoes"}).encode(), "record is not exactly"),
            ("a record with a blank note", record, json.dumps({**kept, "note": " "}).encode(), "record is not exactly"),
            ("a record with a note that isn't words", record, json.dumps({**kept, "note": 5}).encode(), "record is not exactly"),
            ("a record with something extra", record, json.dumps({**kept, "seed": 1}).encode(), "record is not exactly"),
            ("a record that is a list of the right words", record, b'["name", "sha256", "note"]', "record is not exactly"),
            ("a file that isn't a picture or a record", folder / "notes.txt", b"x", "is not a picture or a record"),
            ("a picture with a name lock-shared doesn't take", folder / "Big.png", red, "is not a picture or a record")]:
        before = held()
        if path is None:
            picture.write_bytes(data)
            record.write_text(json.dumps({**kept, "sha256": sha(data)}))
        elif data is None:
            path.unlink()
        else:
            path.write_bytes(data)
        code, out = run(root, "selftest")
        check(f"selftest finds {label}", code and why in out and "Traceback" not in out, out[-300:])
        for path in folder.iterdir():
            path.unlink()
        for name, data in before.items():
            (folder / name).write_bytes(data)
    with tempfile.TemporaryDirectory(prefix="story-else-") as tmp:
        for moved in (picture, record):
            shutil.move(moved, Path(tmp) / moved.name)
            moved.symlink_to(Path(tmp) / moved.name)
            (code, out), (locked, said) = run(root, "selftest"), lock_shared(root, "small-shoes", red, "--force")
            check(f"a {moved.suffix} that is a link elsewhere is refused, and never written through",
                  code and "goes through a symlink" in out and locked and "is a symlink" in said, (out[-200:], said))
            moved.unlink()
            shutil.move(Path(tmp) / moved.name, moved)
        shutil.move(folder, Path(tmp) / "shared")
        folder.symlink_to(Path(tmp) / "shared")
        (code, out), (locked, said) = run(root, "selftest"), lock_shared(root, "new", red)
        check("so is a folder that is a link", code and "FAIL design-source/shared: goes through a symlink" in out and locked
              and "goes through a symlink" in said and not (Path(tmp) / "shared/new.png").exists(), (out[-200:], said))
        folder.unlink()


def png_bytes(image):
    data = io.BytesIO()
    image.save(data, "PNG")
    return data.getvalue()


def dotted(path, *dots):
    """The picture at path with one pixel changed at each of dots, as a PNG's bytes."""
    with Image.open(path) as image:
        image = image.convert("RGB")
    for dot in dots:
        image.putpixel(dot, (1, 2, 3))
    return png_bytes(image)


def dotted_bytes(data, *dots):
    """dotted, for a picture that is its bytes."""
    return dotted(io.BytesIO(data), *dots)


TOUCH_NOTE = "Took the blush off; the operator said \u201cyes, that one\u201d"


def touched_up(root, command, data, *options, seed=72, note=TOUCH_NOTE):
    """Run a lock command with data as its touched-up picture."""
    with tempfile.TemporaryDirectory(prefix="story-touch-") as tmp:
        (Path(tmp) / "touched.png").write_bytes(data)
        return run(root, *command, "--seed", seed, "--touched", Path(tmp) / "touched.png", "--note", note, *options)


def lock_touched(root, person, data, *options, **how):
    return touched_up(root, ("lock-grownup", person), data, *options, **how)


def case_touched_grownups(root):
    """lock-grownup --touched keeps a touched-up picture as a grown-up's sheet, with the drawing it came from and what
    was changed, and refuses anything else."""
    family_in(root)
    commanded(root, ("grownup", "ben"))
    folder = root / GROWNUP_LOCKED
    drawing = root / GROWNUP_DRAFTS / "ben-candidate-72.png"
    art = dotted(drawing, (700, 3))
    clear = Image.open(io.BytesIO(art)).convert("RGBA")
    clear.putpixel((700, 3), (1, 2, 3, 254))
    dot = lambda size: png_bytes(Image.new("RGB", size, "red"))

    def refusals(when):
        before = folder_state(folder)
        for label, data, note, options, why in [
                ("a blank note", art, "  ", (), "the note is blank"), ("an empty note", art, "", (), "the note is blank"),
                ("one pixel too small", dot((1327, 1327)), TOUCH_NOTE, (), "1327 by 1327 PNG"),
                ("one pixel too big", dot((1329, 1329)), TOUCH_NOTE, (), "1329 by 1329 PNG"),
                ("a JPEG", painting("red", form="JPEG"), TOUCH_NOTE, (), "1328 by 1328 JPEG"),
                ("cut off", art[:len(art) // 2], TOUCH_NOTE, (), "not a picture that opens"),
                ("see-through in one spot", png_bytes(clear), TOUCH_NOTE, (), "see-through"),
                ("the drawing's own bytes", drawing.read_bytes(), TOUCH_NOTE, (), "nothing in it is touched up"),
                ("the drawing saved again", dotted(drawing), TOUCH_NOTE, (), "nothing in it is touched up")]:
            code, out = lock_touched(root, "ben", data, "--force", *options, note=note)
            check(f"refused {when}, with nothing written: {label}", code and why in out and "Traceback" not in out
                  and folder_state(folder) == before, out[-200:])
        touched, plain = root / "touched.png", ("lock-grownup", "ben", "--seed", 72, "--force")
        touched.write_bytes(art)
        for label, args, why in [("a picture without a note", ("--touched", touched), "go together"),
                                 ("a note without a picture", ("--note", "x"), "go together"),
                                 ("an empty note without a picture", ("--note", ""), "go together"),
                                 ("no such picture", ("--touched", root / "nowhere.png", "--note", "x"), "can't be read")]:
            code, out = run(root, *plain, *args)
            check(f"refused {when}, with nothing written: {label}", code and why in out and "Traceback" not in out
                  and folder_state(folder) == before, out[-200:])
        touched.unlink()

    refusals("when nobody is locked")
    code, out = lock_touched(root, "ben", art)
    held, recipe = folder_state(folder), json.loads((folder / "ben.recipe.json").read_text()) if not code else {}
    check("the touched-up picture, the drawing and the recipe are kept together, byte for byte", not code
          and set(held) == {"ben.png", "ben-source.png", "ben.recipe.json"} and held["ben.png"] == art
          and held["ben-source.png"] == drawing.read_bytes(), out)
    check("the recipe records the note and the SHA-256 of both", recipe.get("touched", {}).get("note") == TOUCH_NOTE
          and recipe["files"] == {"ben.png": sha(art), "ben-source.png": sha(drawing.read_bytes())}, recipe)
    check("it says how much of the picture is changed, even one pixel", "1 of 1,763,584 pixels" in out, out)
    code, out = run(root, "selftest")
    check("selftest passes", not code and "1 grown-up locks" in out and "; 0 problems" in out, out[-200:])
    refusals("over a touched-up lock")
    code, out = lock_touched(root, "ben", dotted(drawing, (9, 9)))
    check("a grown-up already locked is refused without --force", code and "already locked" in out
          and folder_state(folder) == held, out)

    def caught(label, why):
        code, out = run(root, "selftest")
        check(f"selftest catches {label}", code and why in out and "Traceback" not in out, out[-300:])
        for path in folder.iterdir():
            path.unlink()
        for name, data in held.items():
            (folder / name).write_bytes(data)

    for name in ("ben.png", "ben-source.png"):
        (folder / name).write_bytes(held[name][:-1] + bytes([held[name][-1] ^ 1]))
        caught(f"one byte changed in {name}", f"{name} has changed since it was locked")
        (folder / name).unlink()
        caught(f"{name} missing", f"{name} is not on disk")

    def recorded(label, why, **changes):
        changed = {key: value for key, value in {**recipe, **changes}.items() if value is not None}
        (folder / "ben.recipe.json").write_text(json.dumps(changed))
        caught(label, why)
    touch = recipe["touched"]
    recorded("one letter changed in the note", "its note has changed", touched={**touch, "note": TOUCH_NOTE[:-1] + "!"})
    recorded("the note missing", "not exactly", touched={key: touch[key] for key in touch if key != "note"})
    recorded("a blank note", "not exactly", touched={**touch, "note": " "})
    recorded("a note that isn't text", "not exactly", touched={**touch, "note": 7})
    recorded("something more in the record", "not exactly", touched={**touch, "limit": 1})
    for record in ("yes", 7, sorted(touch)):
        recorded(f"a record that is only {record!r}", "not exactly", touched=record)
    recorded("no record of the touch-up", "a grownup lock owns ben.png", touched=None)
    (folder / "ben-source.png").write_bytes(held["ben-source.png"][:900])
    caught("a drawing that is cut off", "ben-source.png: it is not a picture that opens")
    # With its digests rewritten to match, each file must still be what the recipe says it is.
    other = root / GROWNUP_DRAFTS / "ben-candidate-83.png"
    (folder / "ben-source.png").write_bytes(other.read_bytes())
    recorded("another seed's drawing as its source", "is not the candidate its recipe records for seed 72",
             files={**recipe["files"], "ben-source.png": sha(other.read_bytes())})
    (folder / "ben.png").write_bytes(drawing.read_bytes())
    recorded("the plain drawing as the touched-up picture", "nothing in it is touched up",
             files={**recipe["files"], "ben.png": recipe["files"]["ben-source.png"]})
    (folder / "ben.png").write_bytes(dot((1329, 1329)))
    recorded("a picture of another size", "1329 by 1329 PNG", files={**recipe["files"], "ben.png": sha(dot((1329, 1329)))})
    profile = root / "grownups/ben.json"
    kept = profile.read_text()
    profile.write_text(json.dumps(grownup("Papa Ben", "man", hair="no hair")))
    caught("a profile edited since", "its recorded profile")
    profile.write_text(kept)
    code, out = run(root, "selftest")
    check("with everything put back, selftest passes", not code, out[-200:])

    with Image.open(drawing) as image:
        plain = image.convert("RGB")
    for channel, colour in enumerate(("red", "green", "blue")):
        shade = plain.copy()
        shade.putpixel((9, 9), tuple(value + (n == channel) for n, value in enumerate(plain.getpixel((9, 9)))))
        code, out = lock_touched(root, "ben", png_bytes(shade), "--force", note=f"One shade of {colour} \udcff")
        check(f"one shade more {colour} in one pixel is a touch-up, whatever bytes the note has", not code
              and "1 of 1,763,584 pixels" in out and not run(root, "selftest")[0], out[-200:])
    code, out = lock_touched(root, "ben", art, "--force")
    check("the same picture, drawing and note make the same lock again", not code and folder_state(folder) == held, out)
    drawing.write_bytes(dotted(drawing))
    code, out = lock_touched(root, "ben", art, "--force")
    check("a drawing edited since it was drawn is refused", code and "is not the bytes" in out and folder_state(folder) == held, out)
    drawing.unlink()
    code, out = lock_touched(root, "ben", art, "--force")
    check("so is a missing one", code and "is missing" in out and folder_state(folder) == held, out)
    drawing.write_bytes(held["ben-source.png"])
    code, out = run(root, "lock-grownup", "ben", "--seed", 72, "--force")
    check("locking without --touched puts the plain drawing back and removes the source", not code
          and set(folder_state(folder)) == {"ben.png", "ben.recipe.json"}
          and (folder / "ben.png").read_bytes() == held["ben-source.png"]
          and "touched" not in json.loads((folder / "ben.recipe.json").read_text()) and not run(root, "selftest")[0], out)
    code, out = lock_touched(root, "ben", dotted(other, (5, 5)), "--force", seed=83)
    check("a touched-up picture replaces a plain lock", not code and not run(root, "selftest")[0], out)


def case_touched_people(root):
    """lock-child and lock-friend --touched keep a touched-up sheet, made from the pick or from what their reshape file
    draws from it, and selftest draws all of it but the touch-up again."""
    people = (("child", "kennedi", 83, CHILD_DRAFTS, CHILD_LOCKED), ("friend", "maya", 61, FRIEND_DRAFTS, FRIEND_LOCKED))
    sheets_drawn(root, *((kind, person) for kind, person, *_ in people))
    drawn(root)
    for kind, person, seed, drafts, locks in people:
        folder, command = root / locks, (f"lock-{kind}", person)
        candidate, render = (root / drafts / f"{person}-{what}-{seed}.png" for what in ("candidate", "render"))
        names = {f"{person}.png", f"{person}-source.png", f"{person}-render.png", f"{person}.recipe.json"}
        recorded = lambda: json.loads((folder / f"{person}.recipe.json").read_text())

        def lock(data, *options, **how):
            return touched_up(root, command, data, *options, **{"seed": seed, **how})

        def refused(label, why, data, *options, **how):
            before = folder_state(folder)
            code, out = lock(data, *options, **how)
            check(f"{person}: refused, with nothing written: {label}", code and why in out and "Traceback" not in out
                  and folder_state(folder) == before, out[-200:])

        refused("the pick itself", "is the drawing, pixel for pixel; nothing in it is touched up", dotted(candidate))
        refused("a blank note", "the note is blank", dotted(candidate, (700, 3)), note=" ")
        code, out = run(root, *command, "--seed", seed, "--note", "x")
        check(f"{person}: refused: a note without a picture", code and "go together" in out and not folder_state(folder), out)
        art = dotted(candidate, (700, 3))
        code, out = lock(art)
        held = folder_state(folder)
        check(f"{person}: with no reshape file, the touched-up sheet, the pick, its text render and the recipe are kept",
              not code and set(held) == names and held[f"{person}.png"] == art
              and held[f"{person}-source.png"] == candidate.read_bytes() and held[f"{person}-render.png"] == render.read_bytes()
              and recorded()["touched"]["note"] == TOUCH_NOTE and "reshape" not in recorded(), out)
        check(f"{person}: it says what the picture differs from", f"1 of 1,763,584 pixels (0.00%) differ from {candidate.name}" in out, out)
        code, out = run(root, "selftest")
        check(f"{person}: selftest passes", not code and "; 0 problems" in out, out[-200:])

        reshape = reshaping(root, kind, person)
        code, out = run(root, "selftest")
        check(f"{person}: a reshape file added under it fails selftest", code and "it does not record reshape" in out, out[-200:])
        code, out = run(root, f"reshape-{kind}", person)
        assert not code, out
        reshaped = root / drafts / f"{person}-reshaped-{seed}.png"
        same = "is what the reshape file draws, pixel for pixel; nothing in it is touched up"
        refused("the reshaped sheet's own bytes", same, reshaped.read_bytes(), "--force")
        refused("the reshaped sheet saved again", same, dotted(reshaped), "--force")
        refused("another seed than the reshape file's", f"reshape file is for seed {seed}, not 72", art, "--force", seed=72)
        art = dotted(reshaped, (700, 3))
        refused("no --force over a lock", "already locked", art)
        code, out = lock(art, "--force")
        held, recipe = folder_state(folder), recorded()
        check(f"{person}: with one, the sheet touched up from the reshaped one is kept, with the pick and the numbers",
              not code and set(held) == names and held[f"{person}.png"] == art
              and held[f"{person}-source.png"] == candidate.read_bytes() and held[f"{person}-render.png"] == render.read_bytes()
              and recipe["touched"]["note"] == TOUCH_NOTE and recipe["reshape"] == json.loads(reshape.read_text())
              and recipe["files"] == {name: sha(data) for name, data in held.items() if name.endswith(".png")}, out)
        check(f"{person}: and it is compared with the reshaped sheet", f"1 of 1,763,584 pixels (0.00%) differ from {reshaped.name}" in out, out)
        code, out = run(root, "selftest")
        check(f"{person}: selftest passes with it", not code and "; 0 problems" in out, out[-200:])
        reshaped.unlink()
        code, out = lock(art, "--force")
        check(f"{person}: the reshaped sheet is drawn again from the numbers, so its draft isn't needed", not code
              and folder_state(folder) == held, out)
        if kind == "friend":
            break

        def caught(label, why, files=None, **changes):
            """The lock with some files and recipe keys changed, its digests brought up to date, fails for this reason."""
            for name, data in (files or {}).items():
                (folder / name).write_bytes(data)
            changed = {**recipe, "files": {name: sha((folder / name).read_bytes()) for name in recipe["files"]}, **changes}
            (folder / "kennedi.recipe.json").write_text(json.dumps({k: v for k, v in changed.items() if v is not None}))
            code, out = run(root, "selftest")
            check(f"selftest catches {label}", code and why in out and "Traceback" not in out, out[-300:])
            for name, data in held.items():
                (folder / name).write_bytes(data)

        redrawn = io.BytesIO()
        with Image.open(candidate) as image:
            tool(root).reshape_sheet(image, recipe["reshape"]).save(redrawn, "PNG")
        caught("the reshaped sheet passed off as touched up", same, {"kennedi.png": redrawn.getvalue()})
        caught("no record of the touch-up", "kennedi.png is not what the reshape file draws", touched=None)
        caught("no record of the reshape", "it does not record reshape", reshape=None)
        caught("another number in the recorded reshape", "its recorded reshape", reshape={**recipe["reshape"], "centre": 1})
        caught("one letter changed in the note", "its note has changed",
               touched={**recipe["touched"], "note": TOUCH_NOTE[:-1] + "!"})
        caught("another chosen seed", "its reshape file is for seed 83, not 72", chosen_seed=72)
        caught("one pixel of the pick changed", "kennedi-source.png is not the candidate its recipe records",
               {"kennedi-source.png": repixelled(held["kennedi-source.png"])})
        caught("one pixel of the text render changed", "kennedi-render.png is not the text render its recipe records",
               {"kennedi-render.png": repixelled(held["kennedi-render.png"])})
        caught("a pick that is cut off", "kennedi-source.png: it is not a picture that opens",
               {"kennedi-source.png": held["kennedi-source.png"][:900]})
        numbers = reshape.read_text()
        reshaping(root, blend=23)
        caught("a reshape file edited since", "its recorded reshape")
        reshape.unlink()
        caught("a reshape file that is gone", "it records reshape, which the tool does not")
        reshape.write_text(numbers)
        code, out = run(root, "selftest")
        check("with everything put back, selftest passes", not code, out[-200:])
        book_paged(root, "kennedi", 2)
        page = json.loads((root / book_folder("kennedi", "locked") / "page-02.recipe.json").read_text())
        check("a book page is drawn from the touched-up sheet", page["references"][0]["sha256"] == sha(art), page["references"])
        shutil.rmtree(root / "design-source/books")
        run(root, "reshape-child", "kennedi")
        code, out = run(root, *command, "--seed", seed, "--force")
        check("locking without --touched puts the reshaped sheet back", not code and set(folder_state(folder)) == names
              and (folder / "kennedi.png").read_bytes() == redrawn.getvalue() and "touched" not in recorded()
              and not run(root, "selftest")[0], out)


def case_touched_nothing_else(root):
    """An animal's sheet and a public story's page can't be touched up."""
    drawn(root)
    paged(root, 1)
    for label, folder, name, command in (("an animal's sheet", LOCKED, "pippa", ("lock", "pippa")),
                                         ("a public story's page", PAGE_LOCKED, "page-01", ("lock-page", STORY, 1))):
        code, out = touched_up(root, command, dotted(root / folder / f"{name}.png", (700, 3)), "--force")
        check(f"{label}: its lock command has no --touched", code and "unrecognized arguments" in out, out[-200:])
        path = root / folder / f"{name}.recipe.json"
        plain = path.read_text()
        path.write_text(json.dumps({**json.loads(plain), "touched": tool(root).touched_record("x")}))
        code, out = run(root, "selftest")
        check(f"{label}: its recipe can't claim one", code and "it records touched, which the tool does not" in out, out[-200:])
        path.write_text(plain)


ROOM_DRAFTS, ROOM_LOCKED = "design-source/houses/drafts", "design-source/houses/locked"
WARM, COOL = "cream walls and honey-colored wood", "pale blue walls and dark brown wood"     # two invented looks


def houses_in(root, **changes):
    """Two invented houses with a bedroom each, and a yard and a front hall that only one of them has. changes replaces
    a house ({home: house})."""
    houses = {"home1": {"look": WARM, "rooms": {"bedroom": "a sunny bedroom with a brass bed",
                                                "front-hall": "a narrow front hall with a coat rack"}},
              "home2": {"look": COOL, "rooms": {"bedroom": "a small bedroom with a bunk bed", "yard": "a wide green yard"}}}
    (root / "houses").mkdir(exist_ok=True)
    for home, house in {**houses, **changes}.items():
        (root / "houses" / f"{home}.json").write_text(json.dumps(house))
    return {**houses, **changes}


def case_room_pictures(root):
    """A room's picture is drawn from its house's look and its own words, locks, and checks out."""
    houses_in(root)
    comfy = FakeComfy()
    try:
        code, out = run(root, "--server", comfy.url, "room", "home1", "front-hall")
        drafts = sorted(p.name for p in (root / ROOM_DRAFTS).iterdir())
        check("room draws four candidates, a contact sheet and a recipe, and sends no picture", not code and drafts == sorted(
            [*(f"home1-front-hall-candidate-{seed}.png" for seed in (61, 72, 83, 94)), "home1-front-hall-contact-sheet.png",
             "home1-front-hall-recipe.json"]) and len(comfy.sent) == 4 and not comfy.uploads, f"{out[-150:]} {drafts}")
        check("it says what to type next, word for word", "`lock-room home1 front-hall`" in out, out[-150:])
        code, out = run(root, "--server", comfy.url, "room", "home1", "front-hall")
        check("drawn again unchanged, it draws nothing new", not code and len(comfy.sent) == 4 and "nothing to render" in out, out)
        code, out = run(root, "--server", comfy.url, "room", "home2", "bedroom")
        assert not code, out
    finally:
        comfy.close()
    hall, bedroom = (json.loads((root / ROOM_DRAFTS / f"{room}-recipe.json").read_text())
                     for room in ("home1-front-hall", "home2-bedroom"))
    check("the prompt has the room's words and its house's look, once each", hall["prompt"].count(
        "a narrow front hall with a coat rack") == 1 and hall["prompt"].count(WARM) == 1 and "with nobody in it" in
          hall["prompt"], hall["prompt"])
    check("and nothing of the house's other rooms, or of the other house", not [words for words in (
        "bed", "bunk", "yard", COOL, "home1", "front-hall") if words in hall["prompt"].replace("bedtime", "")], hall["prompt"])
    check("the other house's bedroom has its own look", COOL in bedroom["prompt"] and "bunk bed" in bedroom["prompt"]
          and WARM not in bedroom["prompt"], bedroom["prompt"])
    check("the recipe records the look, the words, a full-size picture and the usual models",
          hall["kind"] == "room-sheet" and hall["room"] == "home1-front-hall" and hall["profile"] == {
              "look": WARM, "words": "a narrow front hall with a coat rack"} and hall["settings"]["size"] == 1328
          and [m["file"] for m in hall["models"]] == ["qwen-image-Q8_0.gguf", "qwen_2.5_vl_7b_fp8_scaled.safetensors",
                                                      "qwen_image_vae.safetensors"], hall)
    code, out = run(root, "lock-room", "home1", "front-hall", "--seed", 72)
    code2, out2 = run(root, "selftest")
    check("lock-room keeps the pick and its recipe, and selftest counts them", not code and not code2
          and set(folder_state(root / ROOM_LOCKED)) == {"home1-front-hall.png", "home1-front-hall.recipe.json"}
          and (root / ROOM_LOCKED / "home1-front-hall.png").read_bytes()
          == (root / ROOM_DRAFTS / "home1-front-hall-candidate-72.png").read_bytes()
          and "2 houses, 1 room locks" in out2 and "; 0 problems" in out2, (out + out2)[-300:])
    held = folder_state(root / ROOM_LOCKED)
    for label, args, why in [("another pick without --force", ("home1", "front-hall", "--seed", 83), "already locked"),
                             ("a seed that wasn't drawn", ("home1", "front-hall", "--seed", 50, "--force"), "not one of the rendered"),
                             ("a room that isn't drawn yet", ("home2", "yard", "--seed", 72), "run `room home2 yard` first")]:
        code, out = run(root, "lock-room", *args)
        check(f"{label} is refused, and nothing changes", code and why in out and folder_state(root / ROOM_LOCKED) == held, out)
    code, out = run(root, "lock-room", "home1", "front-hall", "--seed", 83, "--force")
    check("with --force the pick is replaced", not code and not run(root, "selftest")[0]
          and folder_state(root / ROOM_LOCKED) != held, out)
    # One room's picture under another room's name: the files agree with each other, and the recipe says whose it is.
    folder = root / ROOM_LOCKED
    for name in ("home1-front-hall.png", "home1-front-hall.recipe.json"):
        (folder / name).rename(folder / name.replace("front-hall", "bedroom"))
    recipe = json.loads((folder / "home1-bedroom.recipe.json").read_text())
    recipe["files"] = {"home1-bedroom.png": recipe["files"]["home1-front-hall.png"]}
    (folder / "home1-bedroom.recipe.json").write_text(json.dumps(recipe))
    code, out = run(root, "selftest")
    check("one room's picture under another's name fails selftest", code and "'home1-front-hall's recipe under another room's name"
          in out.replace("''", "'"), out[-300:])


def case_touched_rooms(root):
    """lock-room --touched keeps a room finished by hand, with the drawing it came from, as lock-grownup does."""
    houses_in(root)
    commanded(root, ("room", "home2", "yard"))
    folder, drawing, touched = root / ROOM_LOCKED, root / ROOM_DRAFTS / "home2-yard-candidate-72.png", root / "touched.png"
    lock = lambda *extra: run(root, "lock-room", "home2", "yard", "--seed", 72, *extra)
    touched.write_bytes(dotted(drawing, (700, 3)))
    for label, extra, why in [("a picture without a note", ("--touched", touched), "go together"),
                              ("a blank note", ("--touched", touched, "--note", " "), "the note is blank"),
                              ("the drawing itself", ("--touched", drawing, "--note", "x"), "nothing in it is touched up")]:
        code, out = lock(*extra)
        check(f"{label} is refused, with nothing written", code and why in out and not folder_state(folder), out)
    code, out = lock("--touched", touched, "--note", TOUCH_NOTE)
    held = folder_state(folder)
    check("the finished picture, the drawing and the note are kept together", not code
          and set(held) == {"home2-yard.png", "home2-yard-source.png", "home2-yard.recipe.json"}
          and held["home2-yard.png"] == touched.read_bytes() and held["home2-yard-source.png"] == drawing.read_bytes()
          and json.loads(held["home2-yard.recipe.json"])["touched"]["note"] == TOUCH_NOTE, out)
    code, out = run(root, "selftest")
    check("and selftest passes", not code and "1 room locks" in out, out[-200:])
    (folder / "home2-yard.png").write_bytes(held["home2-yard.png"] + b"x")
    code, out = run(root, "selftest")
    check("a finished picture changed since fails selftest", code and "home2-yard.png has changed since it was locked" in out, out[-200:])


def case_house_files(root):
    """What a house can be: both sides of every rule, and which file or room a refusal names."""
    houses, module = houses_in(root), tool(root)
    good = houses["home1"]
    rooms = lambda **named: {**good, "rooms": {name.replace("_", "-"): words for name, words in named.items()}}
    for label, house, why in [
            ("two rooms", good, None), ("no rooms yet", {**good, "rooms": {}}, None),
            ("a room with a number in its name", rooms(bedroom_2="a small bedroom"), None),
            ("a room of 400 letters", rooms(yard="x" * 400), None), ("a bracket in its words", rooms(yard="a yard (green)"), None),
            ("no look", {"rooms": good["rooms"]}, "not exactly"), ("no list of rooms", {"look": WARM}, "not exactly"),
            ("a name of its own", {**good, "name": "Maple House"}, "not exactly"), ("a list", [], "not exactly"),
            ("nothing", None, "not exactly"), ("a blank look", {**good, "look": " "}, "its look has no words"),
            ("a look that is a list", {**good, "look": [WARM]}, "its look has no words"),
            ("an empty room", rooms(yard=""), "its room yard has no words"), ("a blank room", rooms(yard=" "), "its room yard has no words"),
            ("a null room", rooms(yard=None), "its room yard has no words"),
            ("a room that is more than words", rooms(yard={"words": "a yard"}), "its room yard has no words"),
            ("a list of rooms", {**good, "rooms": ["yard"]}, "its rooms are not"), ("null rooms", {**good, "rooms": None}, "its rooms are not"),
            ("a room name in capitals", rooms(Yard="a yard"), "its room 'Yard' is not a name"),
            ("a room with no name", {**good, "rooms": {"": "a yard"}}, "its room '' is not a name"),
            ("a room name with a space", {**good, "rooms": {"front hall": "a hall"}}, "its room 'front hall' is not a name"),
            ("a room name that is a path", {**good, "rooms": {"../yard": "a yard"}}, "its room '../yard' is not a name"),
            ("the child's name in a room", rooms(yard="{name}'s yard"), "its room yard has a brace"),
            ("a grown-up's name in the look", {**good, "look": "{home1}'s walls"}, "its look has a brace"),
            ("a stray brace", rooms(yard="a yard }"), "its room yard has a brace"),
            ("an escaped brace", rooms(yard="a {{yard"), "its room yard has a brace"),
            ("a moon in a room", rooms(yard="a yard under the Moon"), "its room yard says 'moon'"),
            ("moonlight in the look", {**good, "look": "moonlit walls"}, "its look says 'moon'")]:
        found = module.house_problems(house)
        check(f"a house with {label} is {'refused, for one reason' if why else 'fine'}",
              len(found) == 1 and why in found[0] if why else not found, found)
    for label, args, why in [("a third home", ("home3", "bedroom"), "invalid choice: 'home3'"),
                             ("a relative's home", ("relative", "bedroom"), "invalid choice: 'relative'"),
                             ("a room the house doesn't have", ("home1", "yard"), "'yard' is not a room in houses/home1.json: bedroom, front-hall"),
                             ("a room that is a path", ("home1", "../home2"), "is not a room in houses/home1.json")]:
        for command, more in (("room", ()), ("lock-room", ("--seed", 72))):
            out = refused_before_drawing(root, command, *args, *more)
            check(f"{command} refuses {label}, naming it", out and why in out and not (root / "design-source").exists(), out)
    (root / "houses/home2.json").write_text(json.dumps({**houses["home2"], "look": ""}))
    out, (code, said) = refused_before_drawing(root, "room", "home2", "yard"), run(root, "selftest")
    check("a house that fails its check stops its rooms, and selftest", out and "houses/home2.json can't be drawn from: its look has no words"
          in out and code and "FAIL houses/home2.json: its look has no words" in said, out)
    comfy = commanded(root, ("room", "home1", "bedroom"))
    check("but not the other house's", len(comfy.sent) == 4)
    (root / "houses/home2.json").unlink()
    out, (code, said) = refused_before_drawing(root, "room", "home2", "yard"), run(root, "selftest")
    check("a home with no house yet has no rooms to draw, and selftest doesn't mind", out and "there is no houses/home2.json" in out
          and not code and "1 houses" in said, out)
    (root / "houses/home1.json").write_text("{")
    out = refused_before_drawing(root, "room", "home1", "bedroom")
    check("a house file that isn't JSON says so", out and "houses/home1.json can't be drawn from: is not JSON" in out, out)
    houses_in(root)
    for name in ("home3.json", "relative.json", "notes.txt", "home1.json.bak"):
        (root / "houses" / name).write_text(json.dumps(good))
        code, out = run(root, "selftest")
        check(f"{name} in houses/ fails selftest", code and f"FAIL houses/{name}: is not a house" in out and "1 problems" in out, out[-200:])
        (root / "houses" / name).unlink()
    (root / "houses/home1-attic.json").write_text(json.dumps(good))
    out = refused_before_drawing(root, "room", "home1", "attic-bedroom")
    check("such a file adds no room to a house", out and "'attic-bedroom' is not a room in houses/home1.json" in out, out)
    (root / "houses/home1-attic.json").unlink()
    (root / "houses/reshapes").mkdir()
    shutil.copy(STORYBOOK / "children/reshapes/kennedi.json", root / "houses/reshapes/home1-bedroom.json")
    code, out = run(root, "selftest")
    code2, out2 = run(root, "lock-room", "home1", "bedroom", "--seed", 72)
    check("a reshape file for a room is refused, not ignored", code and code2
          and all("a room's picture is never reshaped" in said for said in (out, out2)), (out + out2)[-300:])


def case_house_changes(root):
    """What a change to a house undoes, and what it doesn't."""
    houses = houses_in(root)
    every = [("home1", "bedroom"), ("home1", "front-hall"), ("home2", "bedroom"), ("home2", "yard")]
    commanded(root, *(step for home, room in every for step in (
        ("room", home, room), ("lock-room", home, room, "--seed", 72))))

    def undone():
        code, out = run(root, "selftest")
        fails = [line for line in out.splitlines() if line.startswith("FAIL")]
        found = {re.match(r"FAIL design-source/houses/locked/(.+?)\.recipe\.json: its recorded profile", line) for line in fails}
        named = sorted(match.group(1) for match in found if match)
        assert all(any(f"/{room}.recipe.json: " in line for room in named) for line in fails), out
        return named

    check("four rooms in two houses check out", undone() == [])
    one, two = houses["home1"], houses["home2"]
    for label, changed, wanted in [
            ("a room's words", {"home1": {**one, "rooms": {**one["rooms"], "bedroom": "a sunny bedroom with a wooden bed"}}}, ["home1-bedroom"]),
            ("a house's look", {"home1": {**one, "look": "green walls"}}, ["home1-bedroom", "home1-front-hall"]),
            ("the other house's look", {"home2": {**two, "look": "green walls"}}, ["home2-bedroom", "home2-yard"]),
            ("a new room", {"home1": {**one, "rooms": {"attic": "a dusty attic", **one["rooms"]}}}, []),
            ("the order of the rooms", {"home1": {**one, "rooms": dict(reversed(one["rooms"].items()))}}, [])]:
        houses_in(root, **changed)
        found = undone()
        check(f"changing {label} undoes {', '.join(wanted) or 'nothing'}", found == wanted, found)
    houses_in(root, home1={**one, "rooms": {"bedroom": one["rooms"]["bedroom"]}})
    code, out = run(root, "selftest")
    check("a locked room that is no longer in its house is reported, and no other", code and "home1-front-hall.recipe.json: its room" in out
          and "1 problems" in out, out[-300:])
    houses_in(root)
    check("with everything put back, all four check out again", undone() == [])


def case_touched_pages(root):
    """A page and a book are made with the touched-up grown-up, never the drawing it came from."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    drawing = root / GROWNUP_DRAFTS / "ben-candidate-72.png"
    art = dotted(drawing, *((x, 40) for x in range(200)))
    code, out = lock_touched(root, "ben", art, "--force")
    assert not code, out
    comfy = commanded(root, ("book-page", FAMILY_STORY, "kennedi", 3))
    recipe = json.loads((root / family_folder("kennedi", "drafts") / "page-03-recipe.json").read_text())
    sent = {sha(data) for data in comfy.uploads.values()}
    check("the page is given the touched-up picture, not the drawing", sha(art) in sent and sha(drawing.read_bytes())
          not in sent and [ref["sha256"] for ref in recipe["references"]][1] == sha(art), recipe["references"])
    family_pages(root, "kennedi", 1, 2, 3, 4)
    code, out = run(root, "selftest")
    check("its pages check out", not code and "4 book page locks" in out, out[-200:])
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        book = ("make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output")
        code, out = run(root, *book, Path(tmp) / "book.pdf")
        check("and make a book", not code and (Path(tmp) / "book.pdf").is_file(), out)
        code, out = run(root, "lock-grownup", "ben", "--seed", 72, "--force")
        code, out = run(root, "selftest")
        check("going back to the plain drawing leaves the pages he is on, and names them and no others", not code and re.findall(
            r"kennedi (page-\d+) is drawn from ben's earlier picture", out) == ["page-03", "page-04"], out[-300:])


def case_touched_book_pages(root):
    """lock-book-page --touched keeps a touched-up picture as a book's page, with the drawing it came from and what was
    changed; the book prints it, and anything else is refused."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 1, 2, 3, 4)
    drafts, folder = root / family_folder("kennedi", "drafts"), root / family_folder("kennedi", "locked")
    command = ("lock-book-page", FAMILY_STORY, "kennedi", 2)
    lock = lambda data, *options, **how: touched_up(root, command, data, *options, **how)
    drawing, plain = drafts / "page-02-candidate-72.png", folder_state(folder)
    with Image.open(drawing) as image:
        art = image.convert("RGB")
    art.paste((10, 200, 30), (300, 300, 500, 500))
    art, dot = png_bytes(art), lambda size: png_bytes(Image.new("RGB", size, "red"))
    clear = Image.open(io.BytesIO(art)).convert("RGBA")
    clear.putpixel((700, 3), (1, 2, 3, 254))

    def refusals(when):
        before = folder_state(folder)
        for label, data, note, why in [
                ("a blank note", art, "  ", "the note is blank"), ("an empty note", art, "", "the note is blank"),
                ("one pixel too small", dot((1327, 1327)), TOUCH_NOTE, "1327 by 1327 PNG"),
                ("one pixel too big", dot((1329, 1329)), TOUCH_NOTE, "1329 by 1329 PNG"),
                ("a JPEG", painting("red", form="JPEG"), TOUCH_NOTE, "1328 by 1328 JPEG"),
                ("cut off", art[:len(art) // 2], TOUCH_NOTE, "not a picture that opens"),
                ("see-through in one spot", png_bytes(clear), TOUCH_NOTE, "see-through"),
                ("the drawing's own bytes", drawing.read_bytes(), TOUCH_NOTE, "nothing in it is touched up"),
                ("the drawing saved again", dotted(drawing), TOUCH_NOTE, "nothing in it is touched up")]:
            code, out = lock(data, "--force", note=note)
            check(f"a page refused {when}, with nothing written: {label}", code and why in out and "Traceback" not in out
                  and folder_state(folder) == before, out[-200:])
        touched = root / "touched.png"
        touched.write_bytes(art)
        for label, args, why in [("a picture without a note", ("--touched", touched), "go together"),
                                 ("a note without a picture", ("--note", "x"), "go together"),
                                 ("an empty note without a picture", ("--note", ""), "go together"),
                                 ("no such picture", ("--touched", root / "nowhere.png", "--note", "x"), "can't be read")]:
            code, out = run(root, *command, "--seed", 72, "--force", *args)
            check(f"a page refused {when}, with nothing written: {label}", code and why in out and "Traceback" not in out
                  and folder_state(folder) == before, out[-200:])
        touched.unlink()

    refusals("over a plain lock")
    code, out = lock(art)
    check("a page already locked is refused without --force", code and "already locked" in out
          and folder_state(folder) == plain, out)
    code, out = lock(art, "--force")
    held = folder_state(folder)
    recipe = json.loads(held["page-02.recipe.json"])
    check("the touched-up page, the drawing and the recipe are kept together, byte for byte", not code
          and set(held) == {*plain, "page-02-source.png"} and held["page-02.png"] == art
          and held.get("page-02-source.png") == drawing.read_bytes(), out)
    check("the other pages are as they were", all(held[name] == data for name, data in plain.items() if "page-02" not in name))
    check("the page's recipe records the note and the SHA-256 of both", recipe.get("touched", {}).get("note") == TOUCH_NOTE
          and recipe["files"] == {"page-02.png": sha(art), "page-02-source.png": sha(drawing.read_bytes())}, recipe.get("files"))
    check("it says how much of the page is changed", "40,000 of 1,763,584 pixels" in out, out)
    code, out = run(root, "selftest")
    check("selftest passes with a touched-up page beside plain ones", not code and "4 book page locks" in out
          and "; 0 problems" in out, out[-200:])
    refusals("over a touched-up lock")

    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        def book(name, cover=1):
            return (*run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", cover, "--output", Path(tmp) / name),
                    Path(tmp) / name)

        code, out, output = book("book.pdf", cover=2)
        poppler("pdftoppm", "-r", 72, "-png", output, Path(tmp) / "shown")
        shown = [Image.open(path).convert("RGB") for path in sorted(Path(tmp).glob("shown-*.png"))]
        with Image.open(folder / "page-01.png") as one, Image.open(drawing) as source:
            other, before = one.convert("RGB").getpixel((400, 400)), source.convert("RGB").getpixel((400, 400))
        check("the book prints the touched-up picture on its page and on the cover, and the plain page beside it",
              not code and len(shown) == 5 and near(shown[0].getpixel((130, 310)), (10, 200, 30))
              and near(shown[2].getpixel((130, 130)), (10, 200, 30)) and near(shown[1].getpixel((130, 130)), other)
              and not near(before, (10, 200, 30)), out)

        def restored():
            for path in folder.iterdir():
                path.unlink()
            for name, data in held.items():
                (folder / name).write_bytes(data)

        def caught(label, why):
            code, out = run(root, "selftest")
            check(f"selftest catches a page with {label}", code and why in out and "Traceback" not in out, out[-300:])
            code, out, output = book("refused.pdf")
            check(f"make-book refuses a page with {label}", code and "Traceback" not in out and not output.exists()
                  and ("the locked pages fail their checks" in out or "is missing locked pages 2;" in out), out[-300:])
            restored()

        for name in ("page-02.png", "page-02-source.png"):
            (folder / name).write_bytes(held[name][:-1] + bytes([held[name][-1] ^ 1]))
            caught(f"one byte changed in {name}", f"{name} has changed since it was locked")
            (folder / name).unlink()
            caught(f"{name} missing", f"{name} is not on disk")

        def recorded(label, why, **changes):
            changed = {key: value for key, value in {**recipe, **changes}.items() if value is not None}
            (folder / "page-02.recipe.json").write_text(json.dumps(changed))
            caught(label, why)
        touch, files = recipe["touched"], recipe["files"]
        recorded("one letter changed in its note", "its note has changed", touched={**touch, "note": TOUCH_NOTE[:-1] + "!"})
        recorded("its note missing", "not exactly", touched={key: touch[key] for key in touch if key != "note"})
        recorded("a blank note in its recipe", "not exactly", touched={**touch, "note": " "})
        recorded("a record that is only 'yes'", "not exactly", touched="yes")
        recorded("no record of its touch-up", "a book page lock owns page-02.png", touched=None)
        # With its digests rewritten to match, each file must still be what the recipe says it is.
        other = (drafts / "page-02-candidate-83.png").read_bytes()
        (folder / "page-02-source.png").write_bytes(other)
        recorded("another seed's drawing as its source", "is not the candidate its recipe records for seed 72",
                 files={**files, "page-02-source.png": sha(other)})
        (folder / "page-02.png").write_bytes(drawing.read_bytes())
        recorded("the plain drawing as its touched-up picture", "nothing in it is touched up",
                 files={**files, "page-02.png": files["page-02-source.png"]})
        (folder / "page-02.png").write_bytes(dot((1329, 1329)))
        recorded("a picture of another size", "1329 by 1329 PNG", files={**files, "page-02.png": sha(dot((1329, 1329)))})
        recorded("another seed in its recipe", "is not the candidate its recipe records for seed 83", chosen_seed=83)

        code, out = lock_touched(root, "ana", dotted(root / GROWNUP_DRAFTS / "ana-candidate-72.png", (5, 5)), "--force")
        assert not code, out
        code, out = run(root, "selftest")
        check("a grown-up's sheet changed since undoes neither the touched-up page nor a plain one", not code and re.findall(
            r"kennedi (page-\d+) is drawn from ana's earlier picture", out) == ["page-02", "page-04"], out[-300:])
        code, out, output = book("later.pdf")
        check("a book is still made from it, and says so", not code and output.exists() and re.findall(
            r"kennedi (page-\d+) is drawn from ana's earlier picture", out) == ["page-02", "page-04"], out[-300:])
        code, out = lock(art, "--force")
        check("and it can be locked again as it was drawn", not code and folder_state(folder) == held
              and not run(root, "selftest")[0], out[-200:])
        code, out = run(root, "lock-grownup", "ana", "--seed", 72, "--force")
        assert not code, out

    code, out = lock(dotted(drawing, (9, 9)), "--force")
    check("one pixel is a touch-up of a page", not code and "1 of 1,763,584 pixels" in out
          and not run(root, "selftest")[0], out[-200:])
    code, out = lock(art, "--force")
    check("the same page, drawing and note make the same lock again", not code and folder_state(folder) == held, out)
    drawing.write_bytes(dotted(drawing))
    code, out = lock(art, "--force")
    check("a page's drawing edited since it was drawn is refused", code and "is not the bytes" in out
          and folder_state(folder) == held, out)
    drawing.unlink()
    code, out = lock(art, "--force")
    check("so is a page's missing drawing", code and "is missing" in out and folder_state(folder) == held, out)
    drawing.write_bytes(held["page-02-source.png"])
    code, out = run(root, *command, "--seed", 83, "--force")
    check("locking a page without --touched puts the plain drawing back and removes the source", not code
          and folder_state(folder) == plain and not run(root, "selftest")[0], out)

    drawn(root, "pippa")
    drawn(root, "bramble", seed=61)
    commanded(root, ("page", STORY, 4))
    code, out = run(root, "lock-page", STORY, 4, "--seed", 72, "--touched", drawing, "--note", "x")
    check("lock-page has no --touched", code and "unrecognized arguments" in out and not (root / PAGE_LOCKED).is_dir(), out)
    code, out = run(root, "lock-page", STORY, 4, "--seed", 72)
    path = root / PAGE_LOCKED / "page-04.recipe.json"
    path.write_text(json.dumps({**json.loads(path.read_text()), "touched": touch}))
    code, out = run(root, "selftest")
    check("a public story's page can't claim a touch-up", code and "it records touched, which the tool does not" in out, out[-200:])


PARTS = [{"cast": [CHILD, HOME1], "place": "a hallway with a red rug", "scene": "{picture1} leans on {picture2}"},
         {"cast": [HOME2], "place": "the same hallway", "scene": "{home2} stands up straight, laughing"}]


def parted(root, parts=PARTS, number=4):
    """The family story, with these parts for one of its pages, or none."""
    story = json.loads((root / "personal-stories" / f"{FAMILY_STORY}.json").read_text())
    page = {key: value for key, value in story["pages"][number - 1].items() if key != "parts"}
    story["pages"][number - 1] = {**page, **({"parts": parts} if parts else {})}
    return story_file(root, story)


def part_drawn(root, part, seed, *options, words=None, change=lambda script: script):
    """(a part's drawing, the recipe it was drawn from), made as they really are: on another copy of the storybook, with
    that part as its page 4, at any seed. words: what the family says there of the people in it."""
    with tempfile.TemporaryDirectory(prefix="story-part-") as tmp:
        copy = Path(tmp) / "storybook"
        shutil.copytree(root, copy)
        script, family = copy / "tools/story-recipe.py", copy / "families/kennedi.json"
        script.write_text(change(script.read_text()))
        roles = {key: value for key, value in json.loads(family.read_text()).items() if key != "page_looks"}
        family.write_text(json.dumps({**roles, **({"page_looks": {FAMILY_STORY: {"4": words}}} if words else {})}))
        story = parted(copy, None)
        story["pages"][3] = {**part, "time": story["pages"][3]["time"]}
        story_file(copy, story)
        comfy = commanded(copy, ("book-page", FAMILY_STORY, "kennedi", 4, *options))
        recipe = next((copy / family_folder("kennedi", "")).rglob("page-04-recipe.json")).read_text()
    graph = comfy.sent[0]
    next(node for node in graph.values() if node["class_type"] == "KSampler")["inputs"]["seed"] = seed
    return FakeComfy.render(graph, comfy.uploads), json.loads(recipe)


def join(root, drawings, finished, *options, note=TOUCH_NOTE, number=4, beside=()):
    """Lock a page as finished, joined from these drawings. beside: {file name: text} to put next to them."""
    with tempfile.TemporaryDirectory(prefix="story-join-") as tmp:
        given = []
        for name, data in zip(("one.png", "two.png", "three.png"), drawings):
            (Path(tmp) / name).write_bytes(data)
            given += ["--drawing", Path(tmp) / name]
        for name, text in dict(beside).items():
            (Path(tmp) / name).write_text(text)
        (Path(tmp) / "finished.png").write_bytes(finished)
        return run(root, "lock-book-page", FAMILY_STORY, "kennedi", number, *given, "--touched", Path(tmp) / "finished.png",
                   "--note", note, *options)


def case_page_parts_check(root):
    """What a page's parts may hold: each passes a page's own rules, and between them they show everybody on it."""
    module, friends = tool(root), {p.stem: json.loads(p.read_text()) for p in sorted((root / "friends").glob("*.json"))}
    canon, story = module.load_canon(), family_in(root)
    one, two = PARTS

    def problems(parts, story=story, number=4, personal=True, **changes):
        pages = [{**page, **({"parts": parts, **changes} if n == number else {})} for n, page in enumerate(story["pages"], 1)]
        return module.story_problems({**story, "pages": pages}, canon, personal=personal, friends=friends)

    for label, parts in [("two parts", PARTS), ("three", [one, two, {**two, "scene": "{home2} waves"}]),
                         ("somebody in two of them", [one, {**two, "cast": [HOME2, HOME1], "scene": "{home2} hugs {home1}"}]),
                         ("a part of everybody", [{**one, "cast": [CHILD, HOME1, HOME2], "scene": "{name}, {home1}, {home2}"}, two])]:
        check(f"a page with {label} is fine", not problems(parts), problems(parts))
    changed = lambda n, **how: [{**part, **(how if at == n else {})} for at, part in enumerate(PARTS, 1)]
    for label, parts, why in [
            ("one part", [one], "page 4's parts are not two or more"), ("no parts in its list", [], "are not two or more"),
            ("parts that aren't a list", {"1": one, "2": two}, "are not two or more"), ("a number for its parts", 2, "are not two or more"),
            ("a part that isn't an object", [one, ["cast", "place", "scene"]], "each exactly ['cast', 'place', 'scene']"),
            ("a time of a part's own", changed(2, time="day"), "each exactly ['cast', 'place', 'scene']"),
            ("no place in a part", [one, {"cast": [HOME2], "scene": "{home2} hums"}], "each exactly ['cast', 'place', 'scene']"),
            ("parts within a part", changed(1, parts=PARTS), "each exactly ['cast', 'place', 'scene']"),
            ("somebody left out", [one, {**one, "scene": "{name} hugs {home1}"}], "page 4 has {home2}, who is in none of its parts"),
            ("somebody extra", changed(2, cast=[HOME2, KIN], scene="{home2} hugs {relative}"),
             "page 4's part 2 has {relative}, who is not on the page"),
            ("nobody in a part", changed(2, cast=[]), "page 4's part 2's cast [] is not one to three"),
            ("a cast that isn't a list", changed(2, cast=HOME2), "page 4's part 2's cast '{home2}' is not one to three"),
            ("a number for a part's cast", changed(2, cast=2), "page 4's part 2's cast 2 is not one to three"),
            ("a stranger in a part", changed(2, cast=[HOME2, "Maya"], scene="{home2} waves to Maya"), "who is not one of"),
            ("a part whose scene leaves somebody out", changed(2, scene="a coat hangs there"),
             "page 4's part 2's cast has {home2} but its scene never names them"),
            ("a part whose scene has somebody it doesn't cast", changed(2, scene="{home2} waves to {home1}"),
             "page 4's part 2's place or scene names {home1}, who is not in its cast"),
            ("a part that fills in the child without casting them", changed(2, scene="{home2} sees {name}"),
             "page 4's part 2's scene fills in name"),
            ("a blank scene in a part", changed(1, scene=" "), "page 4's part 1 has no scene"),
            ("the moon in a part", changed(1, place="a moonlit hallway"), "page 4's part 1's place says 'moon'"),
            ("a picture nobody is in, in a part", changed(1, scene="{picture1}, {picture2}, {picture3}"),
             "page 4's part 1's scene uses {picture3} but its cast has 2")]:
        found = problems(parts)
        check(f"a page with {label} is refused", any(why in found_why for found_why in found), found)
    found = problems([one], scene="{name} hums")
    check("a page whose parts are refused is still checked as a whole", len(found) == 3 and sum(
        "page 4's cast has" in why for why in found) == 2, found)
    check("only one thing is said of one mistake", len(problems([one, {**one, "scene": "{name} hugs {home1}"}])) == 1)
    shared = {**story, "pages": [*story["pages"][:3], {"shared": "porch", "parts": PARTS}]}
    check("a people-free page can't have parts", module.story_problems(shared, canon, personal=True, friends=friends) == [
        "page 4 is not exactly ['cast', 'place', 'scene', 'time'], or ['shared'] alone"])
    named = {**story, "pages": [*story["pages"][:3], {**story["pages"][3], "parts": changed(2, scene="{home2}, Papa Ben, hums")}]}
    family = module.load_family("kennedi", module.load_child("kennedi"))[0]
    check("a part that says a grown-up's name outright is refused for that family", [why.split(";")[0] for why in module.name_clash(
        named, module.load_child("kennedi"), family)] == ["page 4's part 2's scene says Papa Ben by name"])

    book = json.loads((root / "personal-stories" / f"{BOOK}.json").read_text())
    number, page = next((n, page) for n, page in enumerate(book["pages"], 1) if len(page["cast"]) > 1 and CHILD in page["cast"])
    split = [{"cast": [who], "place": page["place"], "scene": f"{'{name}' if who == CHILD else who} waves"} for who in page["cast"]]
    split = [{**part, "place": "a field"} for part in split]
    check("a story that isn't a family story can have parts too", not problems(split, book, number), problems(split, book, number))
    check("and leaves nobody out either", any("in none of its parts" in why for why in problems([split[0]] * 2, book, number)))
    daily = json.loads(next((root / "stories").glob("*.json")).read_text())
    daily["pages"][0]["parts"] = PARTS
    check("a public story's page can't have parts", any("page 1 is not exactly" in why for why in module.story_problems(daily, canon)))


def case_joined_pages(root):
    """A page in parts is locked as the picture joined from a drawing of each, with every drawing and its own record; the
    book prints the finished picture, and anything else is refused."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    story = parted(root)
    folder, path = root / family_folder("kennedi", "locked"), root / "personal-stories" / f"{FAMILY_STORY}.json"
    (one, first), (two, second) = (part_drawn(root, part, seed) for part, seed in zip(PARTS, (17, 9001)))
    art = Image.open(io.BytesIO(one)).convert("RGB")
    art.paste((10, 200, 30), (300, 300, 500, 500))
    art, both = png_bytes(art), [one, two]
    bare = png_bytes(Image.open(io.BytesIO(two)).convert("RGB"))
    small = png_bytes(Image.new("RGB", (1327, 1328), "red"))
    other, _ = part_drawn(root, {**PARTS[1], "scene": "{home2} sits down, laughing"}, 9001)
    fast, _ = part_drawn(root, PARTS[1], 9001, "--render-version", "v3")

    def refusals(when):
        before = folder_state(folder)
        for label, drawings, finished, note, why in [
                ("the drawings in the wrong order", both[::-1], art, TOUCH_NOTE, "part 1: its embedded graph is not the one"),
                ("the same drawing twice", [one, one], art, TOUCH_NOTE, "part 2: its embedded graph is not the one"),
                ("a drawing of other words", [one, other], art, TOUCH_NOTE, "part 2: its embedded graph is not the one"),
                ("a faster comparison drawing", [one, fast], art, TOUCH_NOTE, "part 2: its embedded graph is not the one"),
                ("one drawing", [one], art, TOUCH_NOTE, "is in 2 parts, so it takes 2 drawings"),
                ("three drawings", [one, two, two], art, TOUCH_NOTE, "is in 2 parts, so it takes 2 drawings"),
                ("a drawing without its job", [one, bare], art, TOUCH_NOTE, "two.png: it has no drawing job saved inside it"),
                ("a drawing of another size", [one, small], art, TOUCH_NOTE, "two.png: it is a 1327 by 1328 PNG"),
                ("a JPEG as a drawing", [painting("red", form="JPEG"), two], art, TOUCH_NOTE, "one.png: it is a 1328 by 1328 JPEG"),
                ("a drawing cut off", [one, two[:len(two) // 2]], art, TOUCH_NOTE, "two.png: it is not a picture that opens"),
                ("the first drawing as the finished picture", both, dotted_bytes(one), TOUCH_NOTE, "nothing in it is touched up"),
                ("the second drawing as the finished picture", both, two, TOUCH_NOTE, "nothing in it is touched up"),
                ("a finished picture of another size", both, small, TOUCH_NOTE, "page-04.png: it is a 1327 by 1328 PNG"),
                ("a blank note", both, art, " ", "the note is blank")]:
            code, out = join(root, drawings, finished, "--force", note=note)
            check(f"a joined page refused {when}, with nothing written: {label}", code and why in out and "Traceback" not in out
                  and folder_state(folder) == before, out[-300:])
        files = {"one.png": one, "two.png": two, "touched.png": art}
        for name, data in files.items():
            (root / name).write_bytes(data)
        page, given = ("lock-book-page", FAMILY_STORY, "kennedi", 4), ("--drawing", root / "one.png", "--drawing", root / "two.png")
        touch = ("--touched", root / "touched.png", "--note", "x")
        for label, args, why in [
                ("--drawing without --touched and --note", (*page, *given), "--drawing needs --touched and --note too"),
                ("--drawing with a note alone", (*page, *given, "--note", "x"), "go together"),
                ("--drawing and --seed", (*page, "--seed", 72, *given, *touch), "not allowed with argument"),
                ("neither --drawing nor --seed", (*page, *touch), "one of the arguments --seed --drawing is required"),
                ("a drawing that isn't there", (*page, *given[:3], root / "nowhere.png", *touch), "a drawing can't be read"),
                ("a page that isn't in parts", (*page[:3], 3, *given, *touch), "page 3 of two-front-doors is not in parts")]:
            code, out = run(root, *args, "--force")
            check(f"a joined page refused {when}, with nothing written: {label}", code and why in out and "Traceback" not in out
                  and folder_state(folder) == before, out[-300:])
        for name in files:
            (root / name).unlink()

    refusals("with nothing locked")
    check("and no lock folder is made by any of them", not folder.exists())
    program = {"schema": 2, "system": {"comfyui_version": "an earlier one"}}
    beside = {"one-recipe.json": json.dumps({"picture_sha256": sha(one), "runtime": program}),
              "two-recipe.json": json.dumps({"picture_sha256": sha(one), "runtime": program})}
    code, out = join(root, both, art, beside=beside)
    held = folder_state(folder)
    recipe = json.loads(held.get("page-04.recipe.json", "{}"))
    check("a joined page is locked with every drawing, byte for byte", not code and set(held) == {
        "page-04.png", "page-04-source-1.png", "page-04-source-2.png", "page-04.recipe.json"} and held["page-04.png"] == art
        and [held["page-04-source-1.png"], held["page-04-source-2.png"]] == both, out)
    check("its recipe has the story's whole page, the note, everybody's picture and the SHA-256 of every file",
          recipe["entry"] == story["pages"][3] and recipe["touched"]["note"] == TOUCH_NOTE and recipe["files"] == {
              name: sha(data) for name, data in held.items() if name.endswith(".png")}
          and [(who["kind"], who["name"], who["sha256"]) for who in recipe["references"]] == [
              ("child", "kennedi", sha((root / CHILD_LOCKED / "kennedi.png").read_bytes())),
              *(("grownup", who, sha((root / GROWNUP_LOCKED / f"{who}.png").read_bytes())) for who in (WOMAN, MAN))])
    drawn = {"seeds", "set_writer", "comfyui_version", "runtime", "candidates"}
    check("each part's record is what its drawing's own recipe says, at the drawing's own seed", [
        {key: value for key, value in part.items() if key != "runtime"} for part in recipe["parts"]] == [
        {**{key: value for key, value in made.items() if key not in drawn}, "seed": seed}
        for made, seed in ((first, 17), (second, 9001))], [sorted(part) for part in recipe["parts"]])
    check("what drew a picture is kept when the recipe beside it names that picture, and it says when none does",
          [part.get("runtime") for part in recipe["parts"]] == [program, None]
          and "no recipe beside two.png names that picture" in out and "beside one.png" not in out, out)
    check("it says how much of the page each drawing is", "40,000 of 1,763,584 pixels (2.27%) differ from one.png" in out
          and "differ from two.png" in out, out)
    code, out = run(root, "selftest")
    check("selftest passes with it", not code and "1 book page locks" in out and "; 0 problems" in out, out[-300:])
    code, out = join(root, both, art, beside=beside)
    check("a joined page already locked is refused without --force", code and "already locked" in out
          and folder_state(folder) == held, out)
    code, out = join(root, both, art, "--force", beside=beside)
    check("the same drawings, picture and note make the same lock again", not code and folder_state(folder) == held, out)
    refusals("over a joined lock")

    family_pages(root, "kennedi", 1, 2, 3)
    rest = {name: data for name, data in folder_state(folder).items() if "page-04" not in name}
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        def book(name):
            return (*run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 4, "--output", Path(tmp) / name), Path(tmp) / name)

        code, out, output = book("book.pdf")
        poppler("pdftoppm", "-r", 72, "-png", output, Path(tmp) / "shown")
        shown = [Image.open(file).convert("RGB") for file in sorted(Path(tmp).glob("shown-*.png"))]
        check("the book prints the finished picture and no drawing", not code and len(shown) == 5
              and near(shown[4].getpixel((130, 130)), (10, 200, 30)) and near(shown[0].getpixel((130, 310)), (10, 200, 30)), out)

        def caught(label, why):
            code, out = run(root, "selftest")
            check(f"selftest catches a joined page with {label}", code and why in out and "Traceback" not in out, out[-400:])
            code, out, output = book("refused.pdf")
            check(f"make-book refuses a joined page with {label}", code and "Traceback" not in out and not output.exists()
                  and ("the locked pages fail their checks" in out or "is missing locked pages 4;" in out), out[-300:])
            for file in folder.iterdir():
                file.unlink()
            for name, data in {**rest, **held}.items():
                (folder / name).write_bytes(data)

        for name in ("page-04.png", "page-04-source-1.png", "page-04-source-2.png"):
            (folder / name).write_bytes(held[name][:-1] + bytes([held[name][-1] ^ 1]))
            caught(f"one byte changed in {name}", f"{name} has changed since it was locked")
            (folder / name).unlink()
            caught(f"{name} missing", f"{name} is not on disk")
        (folder / "page-04-source-3.png").write_bytes(two)
        caught("an extra drawing", "page-04-source-3.png: no recipe owns it")

        def recorded(label, why, **changes):
            changed = {key: value for key, value in {**recipe, **changes}.items() if value is not None}
            (folder / "page-04.recipe.json").write_text(json.dumps(changed))
            caught(label, why)
        parts, files = recipe["parts"], recipe["files"]
        recorded("one letter changed in its note", "its note has changed", touched={**recipe["touched"], "note": TOUCH_NOTE[:-1] + "!"})
        recorded("no record of the touch-up", "does not record touched", touched=None)
        recorded("another person's picture in its references", "its recorded references is not", references=recipe["references"][::-1])
        recorded("a seed of the whole page", "it records chosen_seed", chosen_seed=72)
        recorded("only one part", "a book page lock owns page-04-source-1.png, page-04.png", parts=parts[:1])
        recorded("no parts", "is not one the tool knows", parts=[])
        recorded("parts that are only 'yes'", "is not one the tool knows", parts="yes")
        recorded("a drawing its files don't name", "it records files", files={
            name: digest for name, digest in files.items() if "source-2" not in name})
        # Each drawing must still be its part's, whatever the digests say.
        for name, data in (("page-04-source-1.png", two), ("page-04-source-2.png", one)):
            (folder / name).write_bytes(data)
        recorded("its drawings swapped", "part 1: its embedded graph is not the one", files={
            **files, "page-04-source-1.png": sha(two), "page-04-source-2.png": sha(one)})
        (folder / "page-04.png").write_bytes(two)
        recorded("a drawing as its finished picture", "nothing in it is touched up", files={**files, "page-04.png": sha(two)})
        # One selftest for each: every key of a part's record, changed and gone.
        missed = []
        for key in second:
            for value in ([None, "changed"] if key not in drawn else []):
                part = {k: v for k, v in {**parts[1], key: value}.items() if v is not None}
                (folder / "page-04.recipe.json").write_text(json.dumps({**recipe, "parts": [parts[0], part]}))
                code, out = run(root, "selftest")
                missed += [(key, value)] if not code or "page-04.recipe.json" not in out or "Traceback" in out else []
        check("selftest catches every key of a part's record, changed or missing", not missed, missed)
        recorded("another seed in a part", "part 2: it was rendered at seed 9001, not 72", parts=[parts[0], {**parts[1], "seed": 72}])
        recorded("a model that isn't allowed in a part", "'flux1-dev.gguf'} is not on the licence allowlist", parts=[
            parts[0], {**parts[1], "models": [{"role": "unet", "file": "flux1-dev.gguf"}]}])
        recorded("something extra in a part", "part 2: it records candidates", parts=[parts[0], {**parts[1], "candidates": {}}])

        for label, parts, why in [("its page changed", [PARTS[0], {**PARTS[1], "place": "a kitchen"}], "its recorded entry is not"),
                                  ("its page in three parts now", [*PARTS, PARTS[1]], "and its page has 3 parts in the story now"),
                                  ("its page in no parts now", None, "and its page has 0 parts in the story now")]:
            parted(root, parts)
            caught(label, why)
        parted(root)

    commanded(root, ("book-page", FAMILY_STORY, "kennedi", 4))
    seeded = ("lock-book-page", FAMILY_STORY, "kennedi", 4, "--seed", 83)
    code, out = run(root, *seeded)
    check("one drawing of the page is refused over a joined lock without --force", code and "already locked" in out, out)
    code, out = run(root, *seeded, "--force")
    plain = folder_state(folder)
    check("a page in parts can still be locked as one drawing, which takes the joined lock's files away", not code
          and set(plain) == {*rest, "page-04.png", "page-04.recipe.json"} and not run(root, "selftest")[0], out)
    check("that recipe says nothing of the parts", "parts" not in plain["page-04.recipe.json"].decode())
    parted(root, None)
    check("so it holds without them", not run(root, "selftest")[0])
    parted(root)
    refusals("over a plain lock")
    touched = touched_up(root, seeded[:4], art, "--force", seed=83)
    check("nor is anything of a touched-up page left when a joined one replaces it", not touched[0] and "page-04-source.png"
          in folder_state(folder) and not join(root, both, art, "--force", beside=beside)[0]
          and folder_state(folder) == {**rest, **held}, touched[1])
    path.write_text(json.dumps({**json.loads(path.read_text()), "pages": story["pages"][:3] + [{"shared": "porch"}]}))
    code, out = run(root, "selftest")
    check("a joined page whose page is a people-free picture now is caught", code and "people-free picture in the story now" in out)


def case_joined_page_people(root):
    """A joined page is drawn from everybody's approved picture and the family's own words, part by part, and keeps the
    pictures it was drawn from when one is replaced."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    parted(root)
    folder, family = root / family_folder("kennedi", "locked"), root / "families/kennedi.json"
    words = {"child": "tan skin, and two short braids", "home2": "a flat grey hat"}
    family.write_text(json.dumps({**json.loads(family.read_text()), "page_looks": {FAMILY_STORY: {"4": words}}}))
    pairs = zip(PARTS, (17, 9001), ({"child": words["child"]}, {"home2": words["home2"]}))
    one, two = (part_drawn(root, part, seed, words=theirs)[0] for part, seed, theirs in pairs)
    recipe = lambda: json.loads((folder / "page-04.recipe.json").read_text())
    art = dotted_bytes(one, (700, 700))
    code, out = join(root, [one, two], art)
    check("each part has the family's words for the people in it, and no others", not code and [
        part["page_looks"] for part in recipe()["parts"]] == [{"child": words["child"]}, {"home2": words["home2"]}]
        and "a flat grey hat" not in recipe()["parts"][0]["prompt"] and "a flat grey hat" in recipe()["parts"][1]["prompt"]
        and not run(root, "selftest")[0], out[-300:])
    family.write_text(family.read_text().replace("grey hat", "green hat"))
    code, out = run(root, "selftest")
    check("changing the words for somebody in one part undoes the page, by that part", code
          and "part 2: its recorded page_looks" in out and "part 1: " not in out, out[-400:])
    code, out = join(root, [one, two], art, "--force")
    check("and a drawing of the old words can't be locked", code and "part 2: its embedded graph" in out, out[-300:])
    family.write_text(family.read_text().replace("green hat", "grey hat"))

    # A drawing made before the page template changed can still be joined; each part says which one it was drawn on.
    older = part_drawn(root, PARTS[0], 5, change=lambda script: on_template(script, "v4"))[0]
    say = json.loads(family.read_text())
    family.write_text(json.dumps({**say, "page_looks": {FAMILY_STORY: {"4": {"home2": words["home2"]}}}}))
    code, out = join(root, [older, two], art, "--force")
    check("a drawing on the template before this one is accepted", not code and [part["seed"] for part in recipe()["parts"]] == [
        5, 9001] and not run(root, "selftest")[0], out[-300:])
    oldest = part_drawn(root, PARTS[0], 5, change=lambda script: on_template(script, "v3"))[0]
    code, out = join(root, [oldest, two], art, "--force")
    check("and on the one before that, which the part's record says", not code and [
        part["template_version"] for part in recipe()["parts"]] == ["v3", "v5"] and not run(root, "selftest")[0], out[-300:])
    family.write_text(json.dumps(say))
    code, out = join(root, [one, two], art, "--force")
    assert not code, out

    # Somebody in the second part gets a new approved picture.
    held, was = folder_state(folder), sha((root / GROWNUP_LOCKED / f"{MAN}.png").read_bytes())
    code, out = run(root, "lock-grownup", MAN, "--seed", 94, "--force")
    kept = earlier(root)
    code2, out2 = run(root, "selftest")
    check("a new picture of somebody in one part leaves the page as it is, and its old picture is kept", not code and not code2
          and set(kept) == {was} and folder_state(folder) == held
          and f"kennedi page-04 is drawn from {MAN}'s earlier picture {was[:12]}" in out2, out + out2[-300:])
    code, out = join(root, [one, two], dotted_bytes(one, (9, 9)), "--force")
    check("the page can be touched up again from its own drawings", not code and set(earlier(root)) == {was}
          and not run(root, "selftest")[0], out[-300:])
    new = part_drawn(root, PARTS[1], 9001, words={"home2": words["home2"]})[0]
    both = part_drawn(root, {**PARTS[0], "cast": [CHILD, HOME1, HOME2], "scene": "{name}, {home1} and {home2} hug"}, 3, words=words)[0]
    parted(root, [{**PARTS[0], "cast": [CHILD, HOME1, HOME2], "scene": "{name}, {home1} and {home2} hug"}, PARTS[1]])
    code, out = join(root, [both, two], art, "--force")
    check("somebody drawn from two different pictures of them in two parts is refused", code and "embedded graph is not the one" in out
          and set(earlier(root)) == {was}, out[-300:])
    code, out = join(root, [both, new], art, "--force")
    check("and from the same one in both is fine; the earlier picture goes with the last page drawn from it", not code
          and not earlier(root) and f"{MAN}'s earlier picture {was[:12]} is not kept any more" in out
          and not run(root, "selftest")[0], out[-300:])
    parted(root)
    code, out = join(root, [one, two], art, "--force")
    check("a drawing from a picture that isn't kept can't be locked", code and "part 2: its embedded graph is not the one" in out, out[-300:])

    code, out = join(root, [one, new], art, "--force")
    assert not code, out
    commanded(root, ("book-page", FAMILY_STORY, "kennedi", 4))
    for name, data in {"one.png": one, "two.png": new, "done.png": dotted_bytes(one, (4, 4))}.items():
        (root / name).write_bytes(data)
    page, folders = ("lock-book-page", FAMILY_STORY, "kennedi", 4), {"pages": family_folder("kennedi", "locked")}
    stopped_everywhere(root, "one drawing over a joined page", (*page, "--seed", 72, "--force"), folders)
    code, out = run(root, *page, "--seed", 72, "--force")
    assert not code, out
    stopped_everywhere(root, "a joined page over one drawing", (
        *page, "--drawing", root / "one.png", "--drawing", root / "two.png", "--touched", root / "done.png", "--note", "x",
        "--force"), folders)


FRONT = {"cast": [CHILD, HOME1, HOME2], "place": "a sunny path between two houses", "time": "late-afternoon",
         "scene": "{picture1} stands in front, between {picture2} and {picture3}"}


def covered(root, cover=FRONT, name=FAMILY_STORY):
    """The story, with this cover of its own, or none."""
    story = json.loads((root / "personal-stories" / f"{name}.json").read_text())
    story.pop("cover", None)
    return story_file(root, {**story, **({"cover": cover} if cover else {})}, name)


def case_cover_check(root):
    """What a story's cover may be: anything a page may, by the same rules, and never one of the story's pages."""
    module, friends = tool(root), {p.stem: json.loads(p.read_text()) for p in sorted((root / "friends").glob("*.json"))}
    canon, family, book = module.load_canon(), family_in(root), json.loads((root / "personal-stories" / f"{BOOK}.json").read_text())

    def problems(cover, story=family, **changes):
        return module.story_problems({**story, "cover": cover, **changes}, canon, personal=True, friends=friends)

    with_friend = {**FRONT, "cast": [CHILD, "Maya"], "scene": "{name} and Maya wave"}
    parts = [{**PARTS[0], "scene": "{name} hugs {home1}"}, PARTS[1]]
    for label, found in [("everybody on it", problems(FRONT)), ("only a grown-up on it", problems({**FRONT, "cast": [HOME1], "scene": "{home1} waves"})),
                         ("parts", problems({**FRONT, "parts": parts})), ("a people-free picture", problems({"shared": "two-doors"})),
                         ("a friend on it, in any other story", problems(with_friend, book))]:
        check(f"a cover with {label} is fine", not found, found)
    for label, found, why in [
            ("that isn't an object", problems("page 1"), "the cover is not exactly ['cast', 'place', 'scene', 'time'], or ['shared'] alone"),
            ("that is empty", problems({}), "the cover is not exactly"), ("that is nothing", problems(None), "the cover is not exactly"),
            ("with no time", problems({key: FRONT[key] for key in ("cast", "place", "scene")}), "the cover is not exactly"),
            ("with words of its own", problems({**FRONT, "text": "By Kennedi"}), "the cover is not exactly"),
            ("with a cover of its own", problems({**FRONT, "cover": FRONT}), "the cover is not exactly"),
            ("at an unknown time", problems({**FRONT, "time": "noon"}), "the cover's time 'noon' is not one of"),
            ("with a stranger on it", problems({**FRONT, "cast": [CHILD, "Maya"], "scene": "{name} and Maya wave"}), "the cover's cast"),
            ("with somebody it never names", problems({**FRONT, "scene": "{name} waves"}), "the cover's cast has"),
            ("with the moon", problems({**FRONT, "place": "a moonlit path"}), "the cover's place says 'moon'"),
            ("that fills in a child who isn't on it", problems({**FRONT, "cast": [HOME1], "scene": "{home1} waves to {name}"}), "the cover's scene fills in name"),
            ("in one part", problems({**FRONT, "parts": parts[:1]}), "the cover's parts are not two or more"),
            ("with somebody in none of its parts", problems({**FRONT, "parts": [parts[0]] * 2}), "the cover has {home2}, who is in none of its parts"),
            ("with a stranger in a part", problems({**FRONT, "cast": [CHILD, HOME1], "scene": "{name} hugs {home1}", "parts": parts}),
             "the cover's part 2 has {home2}, who is not on the page"),
            ("with a picture's name that isn't one", problems({"shared": "Two Doors"}), "the cover's shared 'Two Doors' is not a picture's name"),
            ("that is a people-free picture, in any other story", problems({"shared": "two-doors"}, book), "the cover is not exactly")]:
        check(f"a cover {label} is refused", any(why in one for one in found), found)
    alone = [{**page, "cast": [HOME1], "scene": "{home1} hums"} for page in family["pages"]]
    check("a cover doesn't stand in for the child on a page", problems(FRONT, pages=alone) == [
        "no page's cast has {child}, and the child is the hero"], problems(FRONT, pages=alone))
    friendless = [{**page, "cast": [CHILD, "Pippa"], "scene": "{name} waves to Pippa"} for page in book["pages"]]
    check("nor for a friend on one", any("no page's cast has a friend" in why for why in problems(with_friend, book, pages=friendless)))
    check("and it isn't one of the story's pages", any("plans 3 pages for 4 paragraphs" in why for why in problems(FRONT, pages=family["pages"][1:])))
    check("a family story still takes nothing else", problems(FRONT, back=FRONT) == [
        "it is not exactly ['kind', 'pages', 'source', 'text', 'title'], as a family story is, with or without a cover"])

    kennedi = module.load_child("kennedi")
    people, _ = module.load_family("kennedi", kennedi)
    named = {**family, "cover": {**FRONT, "scene": "{name}, {home1} and Papa Ben, {home2}, wave"}}
    check("a cover that says a grown-up's name outright is refused for that family", [why.split(";")[0] for why in module.name_clash(
        named, kennedi, people)] == ["the cover's scene says Papa Ben by name"])
    kin = {**family, "cover": {**FRONT, "cast": [CHILD, KIN], "scene": "{name} hugs {relative}"}}
    check("a relative on the cover is in the story", module.has_relative(kin) and not module.has_relative(family)
          and module.name_clash(kin, kennedi, people) == [
              "it has a relative in it, and this child's file in families/ gives none"])
    starring = {**book, "cover": {**with_friend, "cast": [CHILD, "Bramble"], "scene": "{name} waves to Bramble"}}
    check("a child who has a cover character's name can't be the hero", module.name_clash(starring, {**kennedi, "name": "Bramble"}, friends)
          and not module.name_clash({**book}, {**kennedi, "name": "Bramble"}, friends))
    looks_at = lambda story, words, where="cover": module.page_looks_clash("a-story", story, {"page_looks": {"a-story": {where: words}}})
    check("a family can have words for somebody on the cover", not looks_at({**family, "cover": FRONT}, {"home2": "a cap"})
          and not module.page_looks_problems({"a-story": {"cover": {"home2": "a cap"}}}, {"home2"}))
    check("not for a cover the story doesn't have", looks_at(family, {"home2": "a cap"}) == [
        "its page_looks for a-story cover are for no cover; a-story has none of its own"], looks_at(family, {"home2": "a cap"}))
    check("nor for a people-free one, or for somebody who isn't on it", looks_at({**family, "cover": {"shared": "two-doors"}}, {"home2": "a cap"}) == [
        "its page_looks for a-story cover are for a people-free picture"] and looks_at(
            {**family, "cover": {**FRONT, "cast": [CHILD]}}, {"home2": "a cap"}) == ["its page_looks for a-story cover describe 'home2', who is not on it"])
    daily = json.loads(next((root / "stories").glob("*.json")).read_text())
    check("a public story is read as it always was", not module.story_problems({**daily, "cover": "anything"}, canon))


def case_cover_lock(root):
    """The cover is drawn, checked and locked as a page is, under its own name, and leaves the pages as they were."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 1, 2)
    locked, families = root / family_folder("kennedi", "locked"), root / "families/kennedi.json"
    drafts = root / family_folder("kennedi", "drafts")
    pages = folder_state(locked)
    for command in (("book-page", FAMILY_STORY, "kennedi", "cover"), ("lock-book-page", FAMILY_STORY, "kennedi", "cover", "--seed", 72)):
        out = refused_before_drawing(root, *command)
        check(f"{command[0]}: a story with no cover has none to draw or lock", out and "has no cover of its own" in out, out)
    covered(root, {"shared": "two-doors"})
    out = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", "cover")
    check("nothing is drawn for a people-free cover", out and "the cover of" in out and "the people-free picture 'two-doors'" in out, out)
    code, out = run(root, "book-page", FAMILY_STORY, "kennedi", "front")
    check("a page is a number or cover, and nothing else", code == 2 and "front" in out, out[-200:])
    story = covered(root)
    code, out = run(root, "selftest")
    check("a story given a cover keeps its locked pages", not code and "2 book page locks" in out and folder_state(locked) == pages, out[-300:])

    words = {"home2": "a flat grey cap"}
    families.write_text(json.dumps({**json.loads(families.read_text()), "page_looks": {FAMILY_STORY: {"cover": words}}}))
    comfy = commanded(root, ("book-page", FAMILY_STORY, "kennedi", "cover"))
    recipe = json.loads((drafts / "cover-recipe.json").read_text())
    check("the cover is drawn from everybody's approved picture, with its own words", [one["name"] for one in recipe["references"]] == [
        "kennedi", WOMAN, MAN] and recipe["page"] == "cover" and recipe["entry"] == FRONT and recipe["page_looks"] == words
        and "a sunny path between two houses" in recipe["prompt"] and "a flat grey cap" in recipe["prompt"] and len(comfy.sent) == 4)
    code, out = run(root, "lock-book-page", FAMILY_STORY, "kennedi", "cover", "--seed", 83)
    now = folder_state(locked)
    check("it is locked beside the pages, which don't change", not code and {name for name in now if name not in pages} == {
        "cover.png", "cover.recipe.json"} and all(now[name] == pages[name] for name in pages), out)
    code, out = run(root, "selftest")
    check("and it checks out, counted with the pages", not code and "3 book page locks" in out, out[-300:])
    code, out = run(root, "lock-book-page", FAMILY_STORY, "kennedi", "cover", "--seed", 94)
    check("another pick needs --force", code and "--force" in out and folder_state(locked) == now, out)

    def undone(label, change, *whys):
        kept = {path: path.read_bytes() for path in root.rglob("*") if path.is_file() and not path.is_relative_to(root / "tools")}
        change()
        code, out = run(root, "selftest")
        failed = {line.split(":")[0].rsplit("/", 1)[-1] for line in out.splitlines() if line.startswith("FAIL")}
        check(f"selftest catches {label}", code and failed and all(any(why in line for line in out.splitlines()) for why in whys), out[-400:])
        for path in [path for path in root.rglob("*") if path.is_file() and path not in kept and not path.is_relative_to(root / "tools")]:
            path.unlink()
        for path, data in kept.items():
            path.write_bytes(data)
        return failed

    def swapped(ends=(".png", ".recipe.json"), relabel=False):
        for end in ends:
            one, two = locked / f"cover{end}", locked / f"page-01{end}"
            data = one.read_bytes(), two.read_bytes()
            one.write_bytes(data[1])
            two.write_bytes(data[0])
        for name, page in (("cover", "cover"), ("page-01", 1)) if relabel else ():
            path = locked / f"{name}.recipe.json"
            path.write_text(json.dumps({**json.loads(path.read_text()), "page": page, "files": {f"{name}.png": sha((locked / f"{name}.png").read_bytes())}}))

    check("only the cover fails when the story's words for it change", undone("a cover the story changed", lambda: covered(
        root, {**FRONT, "place": "a snowy path"})) == {"cover.recipe.json"})
    check("or the family's words for it", undone("a cover the family's words changed for", lambda: families.write_text(json.dumps(
        {**json.loads(families.read_text()), "page_looks": {FAMILY_STORY: {"cover": {"home2": "a straw hat"}}}}))) == {"cover.recipe.json"})
    undone("a cover the story no longer has", lambda: (covered(root, None), families.write_text(json.dumps(
        {key: value for key, value in json.loads(families.read_text()).items() if key != "page_looks"}))), "cover.recipe.json")
    undone("the cover in page 1's place, and page 1 in the cover's", swapped,
           f"page 1 for 'kennedi''s recipe under {FAMILY_STORY}/kennedi/cover", f"page 'cover' for 'kennedi''s recipe under {FAMILY_STORY}/kennedi/page-01")
    undone("the same, with each recipe saying it is the other", lambda: swapped(relabel=True), "cover.recipe.json", "page-01.recipe.json")
    undone("only their pictures swapped", lambda: swapped((".png",)), "cover.png has changed", "page-01.png has changed")
    undone("a cover's picture painted over", lambda: (locked / "cover.png").write_bytes(painting("red")), "cover.png has changed")
    undone("a cover with no recipe", lambda: (locked / "cover.recipe.json").unlink(), "no recipe owns it")

    finished = dotted_bytes((drafts / "cover-candidate-72.png").read_bytes(), (40, 40))
    folders = {"pages": family_folder("kennedi", "locked")}
    with tempfile.TemporaryDirectory(prefix="story-touch-") as tmp:
        (Path(tmp) / "touched.png").write_bytes(finished)
        command = ("lock-book-page", FAMILY_STORY, "kennedi", "cover", "--seed", 72, "--touched", Path(tmp) / "touched.png",
                   "--note", TOUCH_NOTE, "--force")
        stopped_everywhere(root, "a touched-up cover over the first one", command, folders)
        code, out = run(root, *command)
    check("a touched-up cover is locked with the pick beside it", not code and (locked / "cover.png").read_bytes() == finished
          and (locked / "cover-source.png").read_bytes() == (drafts / "cover-candidate-72.png").read_bytes(), out)
    code, out = run(root, "selftest")
    check("and checks out", not code and "3 book page locks" in out, out[-300:])

    # In two parts, joined by hand.
    parts = [{"cast": [CHILD, HOME1], "place": "a sunny path", "scene": "{picture1} waves beside {picture2}"},
             {"cast": [HOME2], "place": "a sunny path", "scene": "{home2} waves"}]
    out = refused_before_drawing(root, "lock-book-page", FAMILY_STORY, "kennedi", "cover", "--drawing", locked / "cover.png",
                                 "--touched", locked / "cover.png", "--note", TOUCH_NOTE, "--force")
    check("a cover that isn't in parts takes no drawings of them", out and "the cover of" in out and "is not in parts" in out, out)
    halves = {**FRONT, "time": "lamplight", "parts": parts}    # page 4's time, which is what part_drawn draws at
    covered(root, halves)
    drawings = [part_drawn(root, part, seed, words=said)[0] for part, seed, said in zip(parts, (17, 41), (None, words))]
    joined = dotted_bytes(drawings[0], (60, 60))
    code, out = join(root, drawings, joined, "--force", number="cover")
    check("a cover in parts is locked with every drawing beside it", not code and (locked / "cover.png").read_bytes() == joined
          and [(locked / f"cover-source-{n}.png").read_bytes() for n in (1, 2)] == drawings
          and not (locked / "cover-source.png").exists() and story["pages"] == covered(root, halves)["pages"], out)
    code, out = run(root, "selftest")
    check("and it checks out too", not code and "3 book page locks" in out, out[-300:])
    code, out = join(root, drawings[::-1], joined, "--force", number="cover")
    check("but not with its drawings the other way round", code and "part 1:" in out, out[-300:])


def case_cover_book(root):
    """make-book puts the story's own cover on the front, once, and never another picture in its place unasked."""
    story = family_in(root)
    module = tool(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 1, 2, 3, 4)
    locked, title = root / family_folder("kennedi", "locked"), "Kennedi at Mama Ana's and Papa Ben's"
    profile = json.loads((root / "children/kennedi.json").read_text())
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        out_dir = Path(tmp)

        def made(name, cover=None):
            code, out = make_book(root, out_dir / f"{name}.pdf", cover=cover, story=FAMILY_STORY)
            return (out_dir / f"{name}.pdf").read_bytes() if not code else None, out

        def refused(label, *words, without=(), cover=None):
            before = {path.name for path in out_dir.iterdir()}
            data, out = made("refused", cover)
            check(f"refused: {label}", data is None and all(word in out for word in words) and not any(word in out for word in without)
                  and "Traceback" not in out and {path.name for path in out_dir.iterdir()} == before, out)

        refused("no cover of its own, and no page named", "has no cover of its own", "--cover <page number>")
        numbered, out = made("numbered", 2)
        check("a page's picture still goes on the front when it is named", numbered and "a cover and 4 pages" in out and "note:" not in out, out)
        covered(root)
        refused("its own cover isn't locked", "is missing the cover;", without=("locked pages",))
        kept = {path.name: path.read_bytes() for path in locked.glob("page-0[13].*")}
        for name in kept:
            (locked / name).unlink()
        refused("nor are two of its pages", "is missing the cover and locked pages 1, 3;")
        refused("those pages, when another is on the front", "is missing locked pages 1, 3;", without=("the cover",), cover=2)
        for name, data in kept.items():
            (locked / name).write_bytes(data)
        again, out = made("named", 2)
        check("a page named for the front is used instead of a cover that isn't locked, and the tool says so", again == numbered
              and "note: the front has page 2's picture, not the story's own cover" in out, out)

        code, report = readiness(root, FAMILY_STORY)
        check("book-ready counts the cover with the pages", not code and {one["name"]: one["pages"] for one in report["references"]} == {
            "kennedi": ["cover", 1, 2, 3, 4], WOMAN: ["cover", 2, 4], MAN: ["cover", 3, 4]}, report)
        code, out = beside(root, out_dir / "sheet-1.png")
        check("side-by-side says when only the cover is missing", not code and "not locked yet: the cover" in out.splitlines(), out)

        commanded(root, ("book-page", FAMILY_STORY, "kennedi", "cover"), ("lock-book-page", FAMILY_STORY, "kennedi", "cover", "--seed", 94))
        own, out = made("own")
        check("the story's own cover goes on the front", own and "a cover and 4 pages" in out and "note:" not in out, out)
        output = out_dir / "own.pdf"
        texts = [" ".join(page.split()) for page in poppler("pdftotext", "-raw", output, "-").decode().split("\f")[:-1]]
        homes = {"home1": "Mama Ana", "home2": "Papa Ben"}
        check("the title is on it alone, and every paragraph is on its own page", same_words(texts, [title] + [" ".join(p.split())
              for p in module.paragraphs(module.fill(story["text"], profile, homes=homes))]), texts)
        poppler("pdftoppm", "-r", 72, "-png", output, out_dir / "shown")
        shown = [Image.open(path).convert("RGB") for path in sorted(out_dir.glob("shown-*.png"))]
        art = [Image.open(locked / f"{name}.png").convert("RGB").getpixel((400, 400)) for name in ("cover", "page-01", "page-02", "page-03", "page-04")]
        check("each picture is on its own page, whole, and the cover's is used once", len(shown) == 5 and len(set(art)) == 5
              and near(shown[0].getpixel((130, 310)), art[0]) and all(near(page.getpixel((130, 130)), art[n]) for n, page in enumerate(shown[1:], 1)), art)
        poppler("pdfimages", "-all", output, out_dir / "art")
        held = [path.read_bytes() for path in sorted(out_dir.glob("art*"))]
        check("the book holds five pictures and nothing about how they were drawn", len(set(held)) == 5 and not [
            word for word in (b"KSampler", b"prompt", b"watercolor", str(root).encode()) if word in own + b"".join(held)])
        check("made again, it is the same bytes", made("own-again")[0] == own)
        still, out = made("still", 2)
        check("and page 2 can still go on the front, when it is named", still == numbered and "not the story's own cover" in out, out)

        page = lambda name, words: (words, (locked / f"{name}.png").read_bytes())
        code, out = beside(root, out_dir / "sheet-2.png")
        front, one, two, three, four = page("cover", "the cover"), *(page(f"page-0{n}", f"page {n}") for n in range(1, 5))
        sheet = lambda folder, name: ("approved picture", (root / folder / f"{name}.png").read_bytes())
        check("side-by-side shows the cover first, for everybody on it", not code and "every page is locked" in out and (
            out_dir / "sheet-2.png").read_bytes() == module.side_by_side([
                ("Kennedi", sheet(CHILD_LOCKED, "kennedi"), [front, one, two, three, four]),
                ("Mama Ana", sheet(GROWNUP_LOCKED, WOMAN), [front, two, four]), ("Papa Ben", sheet(GROWNUP_LOCKED, MAN), [front, three, four])]), out)

        picture = (locked / "cover.png").read_bytes()
        (locked / "cover.png").write_bytes(painting("red"))
        refused("a cover whose picture changed", "the locked pages fail their checks", "cover.png has changed since it was locked")
        (locked / "cover.png").write_bytes(picture)
        covered(root, {**FRONT, "time": "morning"})
        refused("a cover the story changed after the lock", "the locked pages fail their checks", "cover.recipe.json")

        for name in ("cover.png", "cover.recipe.json"):
            (locked / name).unlink()
        covered(root, {"shared": "two-doors"})
        refused("a people-free cover that isn't there", "the cover's people-free picture can't be used")
        lock_shared(root, "two-doors", painting("green"))
        data, out = made("doors")
        poppler("pdftoppm", "-r", 72, "-f", 1, "-l", 1, "-png", out_dir / "doors.pdf", out_dir / "doors") if data else None
        check("a people-free picture can be the cover", data and near(Image.open(next(out_dir.glob("doors-*.png"))).convert(
            "RGB").getpixel((130, 310)), (0, 128, 0)), out)
        code, report = readiness(root, FAMILY_STORY)
        check("and book-ready says where it is used", not code and [one["pages"] for one in report["shared"]] == [["cover"]], report)
        code, out = beside(root, out_dir / "sheet-3.png")
        check("and side-by-side shows it, with nobody on it", not code and "every page is locked" in out and (
            out_dir / "sheet-3.png").read_bytes() == module.side_by_side([
                ("Kennedi", sheet(CHILD_LOCKED, "kennedi"), [one, two, three, four]), ("Mama Ana", sheet(GROWNUP_LOCKED, WOMAN), [two, four]),
                ("Papa Ben", sheet(GROWNUP_LOCKED, MAN), [three, four]), ("Nobody in the picture", None, [("the cover", painting("green"))])]), out)


def case_earlier_pictures(root):
    """A friend's picture touched up after a page was drawn from it: the page and the old lock stay, whole and unchanged,
    and everything new is drawn from the new picture."""
    drawn(root, "pippa")
    child_drawn(root, "kennedi")
    sheets_drawn(root, ("friend", "maya"))
    lock, folder, pages = ("lock-friend", "maya"), root / FRIEND_LOCKED, root / book_folder("kennedi", "locked")
    code, out = run(root, *lock, "--seed", 72)
    assert not code, out
    reshape = reshaping(root, "friend", "maya")
    code, out = run(root, "reshape-friend", "maya")
    assert not code, out
    code, out = run(root, *lock, "--seed", 61, "--force")
    check("a picture no page was drawn from is replaced as before, and nothing is kept", not code
          and not (folder.parent / "earlier").exists(), out)
    book_paged(root, "kennedi", 3)
    old, page = folder_state(folder), folder_state(pages)
    code, out = run(root, *lock, "--seed", 61, "--force")
    check("locking the same picture again keeps nothing either", not code and folder_state(folder) == old
          and not earlier(root, "friend"), out)
    code, out = run(root, *lock, "--seed", 61, "--touched", root / FRIEND_DRAFTS / "maya-reshaped-61.png", "--note", " ", "--force")
    check("nor does a lock that is refused", code and folder_state(folder) == old and not earlier(root, "friend"), out)

    art = dotted(root / FRIEND_DRAFTS / "maya-reshaped-61.png", (700, 3))
    code, out = touched_up(root, lock, art, "--force", seed=61)
    was = sha(old["maya.png"])
    check("touched up, her old lock is kept whole under its picture's SHA-256", not code and earlier(root, "friend") == {was: old}
          and folder_state(folder)["maya.png"] == art, out)
    code, out = run(root, "selftest")
    check("the finished page is untouched and still checks out, and selftest names it", not code and "; 0 problems" in out
          and folder_state(pages) == page
          and out.count("note: ") == 1 and f"{BOOK}/kennedi page-03 is drawn from maya's earlier picture {was[:12]}" in out, out[-400:])
    numbers = reshape.read_text()
    reshaping(root, "friend", "maya", blend=23)
    code, out = run(root, "selftest")
    check("a reshape file edited since fails her lock and not the earlier one, which has its own numbers", code
          and "locked/maya.recipe.json: its recorded reshape" in out and "earlier/" not in out and "page-03.recipe" not in out, out[-300:])
    reshape.write_text(numbers)

    book_paged(root, "kennedi", 2)
    comfy = commanded(root, ("book-page", BOOK, "kennedi", 3))
    sent = {sha(data) for data in comfy.uploads.values()}
    check("a page drawn now is given the new picture and not the earlier one", sha(art) in sent and was not in sent, sent)
    code, out = run(root, "lock-book-page", BOOK, "kennedi", 3, "--seed", 72, "--force")
    check("when the last page drawn from it is replaced, the earlier lock goes, and it says so", not code
          and not earlier(root, "friend") and f"maya's earlier picture {was[:12]} is not kept any more: no finished page" in out, out)
    code, out = run(root, "selftest")
    check("and selftest has nothing left to name", not code and "note: " not in out and "; 0 problems" in out, out[-200:])

    # The same for the child, whose sheet has a text render.
    kept = folder_state(root / CHILD_LOCKED)
    code, out = run(root, "lock-child", "kennedi", "--seed", 94, "--force")
    check("a child's old lock is kept too, with its text render", not code and earlier(root, "child") == {
        sha(kept["kennedi.png"]): kept} and "kennedi-render.png" in kept and not run(root, "selftest")[0], out)
    code, out = run(root, "lock", "pippa", "--seed", 94, "--force")
    check("an animal's is not: its pages are undone, as they were before", not code
          and not (root / "design-source/characters/earlier").exists() and run(root, "selftest")[0], out)
    run(root, "lock", "pippa", "--seed", 72, "--force")
    profile = root / "children/kennedi.json"
    profile.write_text(json.dumps({**json.loads(profile.read_text()), "age": 5}))
    code, out = run(root, "selftest")
    check("editing a profile undoes the earlier lock with everything else drawn from it", code
          and f"earlier/{sha(kept['kennedi.png'])}/kennedi.recipe.json: its recorded profile" in out
          and "page-02.recipe.json: its recorded profile" in out, out[-300:])


def case_earlier_choice(root):
    """Which pages may use an earlier picture: only one that already does, and only the picture it already has."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    pages, folder = root / family_folder("kennedi", "locked"), root / GROWNUP_LOCKED
    lock_ben = lambda seed: run(root, "lock-grownup", MAN, "--seed", seed, "--force")
    lock_page = lambda number, *more: run(root, "lock-book-page", FAMILY_STORY, "kennedi", number, "--seed", 72, *more)
    first = sha((folder / "ben.png").read_bytes())
    commanded(root, ("book-page", FAMILY_STORY, "kennedi", 3), ("book-page", FAMILY_STORY, "kennedi", 4))
    code, out = lock_page(3)
    assert not code, out
    lock_ben(94)
    second = sha((folder / "ben.png").read_bytes())
    code, out = lock_page(4)
    check("a page drawn from the old picture and never locked can't be locked now", code
          and "its recorded references" in out and not (pages / "page-04.png").exists(), out[-200:])
    code, out = lock_page(3, "--force")
    check("one that is locked with it can be locked again", not code and list(earlier(root)) == [first], out[-200:])
    commanded(root, ("book-page", FAMILY_STORY, "kennedi", 4))
    code, out = lock_page(4)
    assert not code, out
    commanded(root, ("book-page", FAMILY_STORY, "kennedi", 3))
    lock_ben(83)
    code, out = run(root, "selftest")
    check("two pages can each keep a different earlier picture", not code and set(earlier(root)) == {first, second}
          and len(re.findall("note: ", out)) == 2, out[-300:])
    code, out = lock_page(3, "--force")
    check("a page can't move to an earlier picture that only another page has", code and "its recorded references" in out
          and set(earlier(root)) == {first, second}, out[-200:])
    recipe = pages / "page-03.recipe.json"
    whole = recipe.read_text()
    for label, text in [("isn't JSON", "{"), ("is a list", "[]"), ("has no references", "{}"),
                        ("has a reference that is only text", '{"references": ["ben"]}'),
                        ("has a list for a name", '{"references": [{"kind": "grownup", "name": [], "sha256": ""}]}')]:
        recipe.write_text(text)
        code, out = lock_ben(83)
        code2, out2 = run(root, "selftest")
        check(f"while a page's recipe {label}, no earlier lock is removed", not code and set(earlier(root)) == {first, second}
              and code2 and "Traceback" not in out + out2 and "no finished page is drawn" not in out2, (out + out2)[-300:])
    recipe.write_text(whole)
    code, out = lock_ben(94)
    check("going back to an earlier picture makes it the current one, and only its copy goes", not code
          and list(earlier(root)) == [first] and "it is the current one again" in out
          and sha((folder / "ben.png").read_bytes()) == second, out)
    code, out = run(root, "selftest")
    check("so only the other page is named", not code and re.findall(r"note: .*(page-\d+) is", out) == ["page-03"], out[-300:])
    changed = json.loads((root / "grownups/ben.json").read_text())
    (root / "grownups/ben.json").write_text(json.dumps({**changed, "appearance": {**changed["appearance"], "outfit": "a red coat"}}))
    commanded(root, ("grownup", MAN))
    code, out = lock_ben(72)
    check("a lock that fails its own check, here for an edited profile, is replaced and not kept", not code
          and "ben's earlier lock is not kept" in out and "its recorded profile" in out and list(earlier(root)) == [first]
          and not list(root.glob("design-source/grownups/.staging-*")), out[-300:])


def case_earlier_kept_whole(root):
    """The lock kept is the one that was there, whole, even when a page can't say it uses it or something is in the way;
    and a book names only its own pages."""
    family_in(root)
    drawn(root, "pippa")
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 1, 2, 3, 4)
    book_paged(root, "kennedi", 2)
    lock_ben = lambda seed: run(root, "lock-grownup", MAN, "--seed", seed, "--force")
    was = {name: data for name, data in folder_state(root / GROWNUP_LOCKED).items() if name.startswith("ben")}
    first, pages = sha(was["ben.png"]), root / family_folder("kennedi", "locked")
    recipes = {path: path.read_text() for path in (pages / "page-03.recipe.json", pages / "page-04.recipe.json")}
    for path in recipes:
        path.write_text("{")
    code, out = lock_ben(94)
    check("when the pages' recipes can't be read, the picture they may be drawn from is kept", not code
          and earlier(root) == {first: was}, out)
    for path, text in recipes.items():
        path.write_text(text)
    code, out = run(root, "selftest")
    check("so once they can be read again, they check out", not code and re.findall(
        r"kennedi (page-\d+) is drawn from ben's earlier picture", out) == ["page-03", "page-04"], out[-300:])
    lock_ben(72)
    damaged = (root / GROWNUP_LOCKED).parent / "earlier" / first
    damaged.mkdir()
    (damaged / "ben.png").write_bytes(was["ben.png"])
    (damaged / "ben.recipe.json").write_text("{")
    code, out = lock_ben(94)
    check("a damaged folder already there is replaced by the whole lock", not code and earlier(root) == {first: was}
          and not run(root, "selftest")[0], out)
    run(root, "lock-child", "kennedi", "--seed", 94, "--force")
    named = lambda out: re.findall(r"note: (\S+)/kennedi (page-\d+) is drawn from kennedi's earlier", out)
    code, out = run(root, "selftest")
    check("selftest names the pages of every book", not code and named(out) == [
        (BOOK, "page-02"), *((FAMILY_STORY, f"page-0{number}") for number in (1, 2, 3, 4))], out[-600:])
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        code, out = run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", Path(tmp) / "book.pdf")
    check("and make-book only the pages of the book it makes", not code and named(out) == [
        (FAMILY_STORY, f"page-0{number}") for number in (1, 2, 3, 4)], out[-600:])


def case_earlier_checks(root):
    """An earlier lock is checked as strictly as a current one: every file, its record, its folder's name and its use."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    drawing = root / GROWNUP_DRAFTS / "ben-candidate-72.png"
    code, out = lock_touched(root, MAN, dotted(drawing, (700, 3)), "--force")
    assert not code, out
    family_pages(root, "kennedi", 1, 2, 3, 4)
    pages, kept_in = root / family_folder("kennedi", "locked"), (root / GROWNUP_LOCKED).parent / "earlier"
    current, elsewhere = folder_state(root / GROWNUP_LOCKED), root / "elsewhere"
    elsewhere.mkdir()
    kept_in.symlink_to(elsewhere)
    code, out = run(root, "selftest")
    check("selftest catches earlier/ as a symlink even to an empty folder", code and "goes through a symlink" in out, out[-200:])
    code, out = lock_touched(root, MAN, dotted(drawing, (5, 5)), "--force")
    check("nothing is kept through a symlink: the lock is refused and nothing changes", code and "goes through a symlink" in out
          and folder_state(root / GROWNUP_LOCKED) == current and not list(elsewhere.iterdir()), out[-200:])
    kept_in.unlink()
    code, out = lock_touched(root, MAN, dotted(drawing, (5, 5)), "--force")
    assert not code, out
    [(was, held)] = earlier(root).items()
    folder, plain = kept_in / was, run(root, "selftest")
    assert not plain[0], plain[1]

    def put_back():
        for entry in list(kept_in.iterdir()) if not kept_in.is_symlink() else []:
            entry.unlink() if entry.is_symlink() or entry.is_file() else shutil.rmtree(entry)
        folder.mkdir()
        for name, data in held.items():
            (folder / name).write_bytes(data)

    def caught(label, *whys):
        code, out = run(root, "selftest")
        check(f"selftest catches {label}", code and all(why in out for why in whys) and "Traceback" not in out, out[-400:])
        put_back()
        code, out = run(root, "selftest")
        check(f"and passes with it put back ({label})", (code, out) == plain, out[-200:])

    for name in held:
        (folder / name).write_bytes(held[name][:-1] + bytes([held[name][-1] ^ 1]))
        caught(f"one byte changed in {name}", f"earlier/{was}")
        (folder / name).unlink()
        caught(f"{name} missing", f"earlier/{was}")
        (folder / name).unlink()
        elsewhere = root / f"elsewhere-{name}"
        elsewhere.write_bytes(held[name])
        (folder / name).symlink_to(elsewhere)
        caught(f"{name} as a symlink", "is not a regular file")
    (folder / "ben.png").write_bytes((root / GROWNUP_LOCKED / "ben.png").read_bytes())
    caught("another picture under its name", "page-03.recipe.json: its recorded references", "does not hold one person's lock")
    (folder / "extra.txt").write_text("x")
    caught("a file nobody recorded", "extra.txt: no recipe owns it")
    folder.rename(kept_in / ("0" * 64))
    caught("a folder with another picture's name", "does not hold one person's lock", "page-03.recipe.json: its recorded references")
    folder.rename(kept_in / was.upper())
    caught("a folder name in capitals", "is not a folder named by a picture's SHA-256")
    (kept_in / "notes.txt").write_text("x")
    caught("a stray file", "notes.txt: is not a folder named")
    folder.rename(root / "moved")
    folder.symlink_to(root / "moved")
    caught("a folder that is a symlink", "is not a folder named", "page-03.recipe.json: its recorded references")
    kept_in.rename(root / "all-moved")
    kept_in.symlink_to(root / "all-moved")
    code, out = run(root, "selftest")
    check("selftest catches earlier/ itself as a symlink", code and "goes through a symlink" in out
          and "page-03.recipe.json: its recorded references" in out, out[-300:])
    kept_in.unlink()
    (root / "all-moved").rename(kept_in)

    recipe = json.loads(held["ben.recipe.json"])
    sound = {**json.loads((STORYBOOK / "friends/reshapes/maya.json").read_text()), "seed": 72}
    for label, why, changes in [
            ("a changed note", "its note has changed", {"touched": {**recipe["touched"], "note": "x"}}),
            ("another person's name", "recipe under another grownup's name", {"grownup": WOMAN}),
            ("a reshape, which a grown-up never has", "it records reshape, which the tool does not", {"reshape": sound}),
            ("another draft as its source", "its recorded source is not the draft", {"source": "x"})]:
        (folder / "ben.recipe.json").write_text(json.dumps({**recipe, **changes}))
        caught(label, why)
    current = kept_in / sha((root / GROWNUP_LOCKED / "ben.png").read_bytes())
    shutil.copytree(root / GROWNUP_LOCKED, current)
    for path in current.glob("ana*"):
        path.unlink()
    caught("a copy of the current picture", f"{current.name}: is the current picture too")
    saved = folder_state(pages)
    for name in saved:
        if name.startswith(("page-03", "page-04")):
            (pages / name).unlink()
    code, out = run(root, "selftest")
    check("selftest catches an earlier lock no finished page uses", code and "no finished page is drawn from it" in out, out[-300:])
    for name, data in saved.items():
        (pages / name).write_bytes(data)
    page = json.loads(saved["page-03.recipe.json"])
    page["references"][1]["sha256"] = "f" * 64
    (pages / "page-03.recipe.json").write_text(json.dumps(page))
    code, out = run(root, "selftest")
    check("a page naming a picture that is neither current nor kept fails", code and "page-03.recipe.json: its recorded references" in out
          and "page-04.recipe" not in out, out[-300:])


def case_earlier_reshapes(root):
    """The numbers an earlier lock was reshaped with are its own recipe's: they must be sound, and draw its picture."""
    drawn(root, "pippa")
    child_drawn(root, "kennedi")
    sheets_drawn(root, ("friend", "maya"))
    reshaping(root, "friend", "maya")
    for step in (("reshape-friend", "maya"), ("lock-friend", "maya", "--seed", 61)):
        code, out = run(root, *step)
        assert not code, out
    book_paged(root, "kennedi", 3)
    (root / "friends/reshapes/maya.json").unlink()
    code, out = run(root, "lock-friend", "maya", "--seed", 72, "--force")
    [(was, held)] = earlier(root, "friend").items()
    folder = (root / FRIEND_LOCKED).parent / "earlier" / was
    check("a reshaped lock is kept when its reshape file is gone", not code and "maya-source.png" in held
          and not run(root, "selftest")[0], out)
    recipe = json.loads(held["maya.recipe.json"])
    for label, reshape, why in [
            ("another number", {**recipe["reshape"], "centre": recipe["reshape"]["centre"] + 1}, "maya.png is not what the reshape file draws"),
            ("another seed", {**recipe["reshape"], "seed": 72}, "its reshape file is for seed 72, not 61"),
            ("a number that isn't whole", {**recipe["reshape"], "centre": 1.5}, "its recorded reshape: its centre 1.5"),
            ("only text", "x", "its recorded reshape: it is not exactly"), ("nothing in it", None, "its recorded reshape: it is not exactly")]:
        (folder / "maya.recipe.json").write_text(json.dumps({**recipe, "reshape": reshape}))
        code, out = run(root, "selftest")
        check(f"selftest catches an earlier recipe with {label}", code and why in out and "Traceback" not in out, out[-300:])
    (folder / "maya.recipe.json").write_text(json.dumps({key: value for key, value in recipe.items() if key != "reshape"}))
    code, out = run(root, "selftest")
    check("and one with no record of its reshape", code and f"earlier/{was}/maya.recipe.json" in out, out[-300:])
    (folder / "maya.recipe.json").write_bytes(held["maya.recipe.json"])
    check("and passes with it put back", not run(root, "selftest")[0])


# Runs the tool's command line, and stops it dead (no cleanup) at the write after the first n.
STOPPED = """
import importlib.util, os, shutil, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location("story_recipe", sys.argv[2])
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)
left = int(sys.argv[1])
def counted(write):
    def step(*args, **how):
        global left
        if not left:
            os._exit(9)
        left -= 1
        return write(*args, **how)
    return step
for owner, name in ((os, "link"), (os, "rename"), (os, "replace"), (os, "mkdir"), (os, "unlink"), (os, "rmdir"),
                    (shutil, "copy2"), (shutil, "copymode"), (Path, "write_bytes"), (Path, "write_text"), (tool, "swap_folders")):
    setattr(owner, name, counted(getattr(owner, name)))
sys.argv = sys.argv[2:]
tool.main()
"""


def stopped_everywhere(root, label, command, finished):
    """Stop command after each of its writes in turn, each time on a fresh copy of root, and run it again."""
    before = {kind: folder_state(root / where) for kind, where in finished.items()}
    def one(n):
        with tempfile.TemporaryDirectory(prefix="story-stop-") as tmp:
            copy = Path(tmp) / "storybook"
            shutil.copytree(root, copy)
            steps = [str(part).replace(str(root), str(copy)) for part in command]
            done = subprocess.run([sys.executable, "-B", "-c", STOPPED, str(n), str(copy / "tools/story-recipe.py"),
                                   "--storybook", str(copy), *steps], capture_output=True, text=True)
            middle = {kind: folder_state(copy / where) for kind, where in finished.items()}
            if done.returncode != 9:
                return done.returncode, middle, None, None, done.stdout + done.stderr
            code, out = run(copy, *steps)
            again = {kind: folder_state(copy / where) for kind, where in finished.items()}
            left = [path.name for path in (copy / "design-source").rglob(".staging-*")]
            code2, out2 = run(copy, "selftest")
            return 9, middle, (code, code2, left), (again, kept_state(copy)), out + out2
    def kept_state(copy):
        return {kind: earlier(copy, kind) for kind in ("child", "friend", "grownup")}
    runs = []
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        while not runs or runs[-1][0] == 9:
            runs += pool.map(one, range(len(runs), len(runs) + 4))
    ends = next(n for n, (code, *_) in enumerate(runs) if code != 9)
    code, after, _, _, out = runs[ends]
    check(f"{label}: it finishes when nothing stops it", not code and after != before, out[-300:])
    check(f"{label}: stopped after any of its {ends} writes, each lock is the old one or the new one, never a mix", ends > 5 and all(
        middle[kind] in (before[kind], after[kind]) for _, middle, *_ in runs[:ends] for kind in finished))
    check(f"{label}: it is the new one after some, and the old one after others", {
        middle == before for _, middle, *_ in runs[:ends]} == {True, False})
    ended = [state for *_, state, _ in runs[:ends]]
    check(f"{label}: run again, it always finishes the job, with nothing left over", all(
        codes == (0, 0, []) for _, _, codes, *_ in runs[:ends]) and all(
        state[0] == after and state[1] == ended[0][1] for state in ended),
        next((out[-300:] for _, _, codes, _, out in runs[:ends] if codes != (0, 0, [])), ""))


def case_earlier_stops(root):
    """A lock stopped at any point leaves the old lock or the new one, never a mix, and running it again finishes it."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 3)
    folders = {"people": GROWNUP_LOCKED, "pages": family_folder("kennedi", "locked")}
    stopped_everywhere(root, "a new picture", ("lock-grownup", MAN, "--seed", 94, "--force"), folders)
    run(root, "lock-grownup", MAN, "--seed", 94, "--force")
    assert len(earlier(root)) == 1
    stopped_everywhere(root, "back to the earlier picture", ("lock-grownup", MAN, "--seed", 72, "--force"), folders)
    commanded(root, ("book-page", FAMILY_STORY, "kennedi", 3))
    stopped_everywhere(root, "the last page drawn from it", (
        "lock-book-page", FAMILY_STORY, "kennedi", 3, "--seed", 72, "--force"), folders)


def case_lock_in_one_step(root):
    """A lock changes its own files and nothing else in the folder; where the folders can't be swapped, nothing changes."""
    family_in(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 3)
    folder = root / GROWNUP_LOCKED
    (folder / "notes.txt").write_text("mine")
    (folder / "papers").mkdir()
    (folder / "papers/one.txt").write_text("one")
    (folder / "papers/link").symlink_to("one.txt")
    (folder / "away").symlink_to(root / "nowhere")
    (folder / ".staging-old").mkdir()
    (folder / ".staging-old/half.png").write_bytes(b"half")
    beside = folder.parent / ".staging-left"
    beside.mkdir()
    (beside / "half.png").write_bytes(b"half")
    folder.chmod(0o750)
    seen = lambda: {path.relative_to(folder).as_posix(): os.readlink(path) if path.is_symlink() else path.read_bytes()
                    for path in folder.rglob("*") if path.is_symlink() or path.is_file()}
    before = seen()
    module = tool(root)

    def locked_by(swap, seed):
        argv, module.swap_folders = sys.argv, swap
        sys.argv = ["story-recipe.py", "--storybook", str(root), "lock-grownup", MAN, "--seed", str(seed), "--force"]
        try:
            module.main()
        except SystemExit as stop:
            return str(stop.code)
        finally:
            sys.argv = argv

    def cannot(one, two):
        raise OSError(22, "Invalid argument")
    said = locked_by(cannot, 94)
    check("where the disk can't swap folders, it says so, and nothing is changed or left over", "so nothing was changed" in str(said)
          and seen() == before and not earlier(root) and not list(folder.parent.glob(".staging-*")), said)
    code, out = run(root, "lock-grownup", MAN, "--seed", 94, "--force")
    after = seen()
    others = lambda state: {name: data for name, data in state.items() if not name.startswith(("ben", ".staging"))}
    check("a lock leaves everything else in the folder as it is", not code and others(after) == others(before)
          and {name for name in after if name.startswith("ben")} == {"ben.png", "ben.recipe.json"}
          and after["ben.png"] != before["ben.png"], out)
    check("and the folder's permissions", folder.stat().st_mode & 0o777 == 0o750, oct(folder.stat().st_mode))
    check("what a stopped run left is cleared", not list(folder.parent.rglob(".staging-*")), list(folder.parent.rglob(".staging-*")))

    module = tool(root)

    def refused(one, two):
        try:
            module.swap_folders(one, two)
        except OSError as error:
            return error.errno
    check("a swap the system refuses is an error, and moves nothing", refused(folder, folder.parent / "nowhere") == errno.ENOENT
          and seen() == after)
    system, module.ctypes = module.ctypes, SimpleNamespace(CDLL=lambda *_, **__: object())
    try:
        check("so is a system that has no way to swap folders", refused(folder, folder.parent) == errno.ENOSYS and seen() == after)
    finally:
        module.ctypes = system


def case_shared_pages(root):
    """A family story's page can be a people-free picture: nothing is drawn for it, and the book needs it whole."""
    module = tool(root)
    family_in(root)
    story, canon = shared_story(root, (1, "small-shoes"), (3, "small-shoes")), module.load_canon()

    def problems(story, **changes):
        story = {**story, **changes, "source": {"content_sha256": sha(story["text"].encode())}}
        return module.story_problems(story, canon, personal=True, friends={})

    first, *rest = story["pages"]
    painted = family_story()["pages"]
    check("a family story with people-free pages is fine", not problems(story), problems(story))
    for label, pages, why in [
            ("both kinds at once", [{**painted[0], **first}, *rest], "page 1 is not exactly"),
            ("neither kind", [{}, *rest], "page 1 is not exactly"),
            ("a name that isn't one", [{"shared": "Small Shoes"}, *rest], "is not a picture's name"),
            ("a path", [{"shared": "../small-shoes"}, *rest], "is not a picture's name"),
            ("a number for a name", [{"shared": 7}, *rest], "is not a picture's name"),
            ("nobody painted", [first] * 4, "the child is the hero"),
            ("no child painted", [first] * 3 + [{**painted[1], "cast": [HOME1], "scene": "{home1} hums"}],
             "the child is the hero")]:
        found = problems(story, pages=pages)
        check(f"a family story with {label} is refused", any(why in w for w in found), found)
    book = json.loads((root / "personal-stories" / f"{BOOK}.json").read_text())
    friends = {p.stem: json.loads(p.read_text()) for p in sorted((root / "friends").glob("*.json"))}
    daily = json.loads((root / "stories" / f"{STORY}.json").read_text())
    book, daily = ({**other, "pages": [first, *other["pages"][1:]]} for other in (book, daily))
    for label, found in (("a personal story", module.story_problems(book, canon, personal=True, friends=friends)),
                         ("a daily story", module.story_problems(daily, canon))):
        check(f"{label} has no people-free pages", any("page 1 is not exactly" in w for w in found), found)

    child_drawn(root, "kennedi")
    grownups_drawn(root)
    with tempfile.TemporaryDirectory(prefix="story-proof-") as tmp:
        for command in (("book-page", FAMILY_STORY, "kennedi", 1),
                        ("lock-book-page", FAMILY_STORY, "kennedi", 1, "--seed", 72),
                        ("compare-book-page", FAMILY_STORY, "kennedi", 1, "--seed", 72, "--output", Path(tmp) / "pair")):
            out = refused_before_drawing(root, *command)
            check(f"{command[0]} on a people-free page draws nothing and says which picture it is",
                  out and "'small-shoes'" in out and "nothing is drawn" in out and "Traceback" not in out
                  and not list(Path(tmp).iterdir()) and not (root / family_folder("kennedi", "drafts")).exists(), out)

    def ready():
        code, out = run(root, "book-ready", FAMILY_STORY, "kennedi")
        return code, json.loads(out)

    code, report = ready()
    check("book-ready says which picture is missing, once, and on which pages", code == 1 and not report["references_ready"]
          and [(p["name"], p["pages"]) for p in report["shared"]] == [("small-shoes", [1, 3])]
          and "run `lock-shared small-shoes`, first" in str(report["shared"][0]["problems"])
          and [(ref["name"], ref["pages"]) for ref in report["references"]] == [
              ("kennedi", [2, 4]), ("ana", [2, 4]), ("ben", [4])],
          report)
    art = painting((10, 90, 160))
    lock_shared(root, "small-shoes", art)
    code, report = ready()
    check("with the picture locked, the book is ready", not code and report["references_ready"]
          and report["shared"][0]["problems"] == [], report)
    family_pages(root, "kennedi", 2, 4)
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        picture, output = root / "design-source/shared/small-shoes.png", Path(tmp) / "book.pdf"
        command = ("make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", output)
        for label, data, why in (("changed by one byte", art[:-1] + bytes([art[-1] ^ 1]), "sha256 differs"),
                                 ("missing", None, "no locked picture and record")):
            picture.unlink() if data is None else picture.write_bytes(data)
            (code, out), (unready, report) = run(root, *command), ready()
            check(f"a people-free picture {label} stops the book, and book-ready says so", code and why in out
                  and "page 1's people-free picture" in out and "Traceback" not in out and not output.exists()
                  and unready == 1 and why in str(report["shared"][0]["problems"]), out)
            picture.write_bytes(art)
        code, out = run(root, *command)
        check("with it whole again, the book is made, and the painted pages are all it waits for", not code
              and output.is_file(), out)
    shared_story(root, (2, "small-shoes"))
    code, out = run(root, "selftest")
    check("a page painted before it became a people-free picture is found", code and "page-02.recipe.json" in out
          and "nothing is drawn for it" in out and "Traceback" not in out, out[-400:])


def case_shared_book(root):
    """A whole 24-page family book, painted and people-free pages mixed, for a girl and a boy, read back page by page."""
    module, painted = tool(root), (2, 8, 15, 24)
    family_in(root)
    (root / "families/leo.json").write_text(json.dumps({"home1": MAN, "home2": WOMAN}))
    colours = {"shoes": (200, 40, 40), "tent": (40, 160, 60), "bites": (50, 70, 200)}
    for name, colour in colours.items():
        lock_shared(root, name, painting(colour))
    names = {n: list(colours)[n % 3] for n in range(1, 25) if n not in painted}
    story = shared_story(root, *names.items(), pages=24)
    grownups_drawn(root)
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        for child, homes, cover in (("kennedi", ("Mama Ana", "Papa Ben"), 1), ("leo", ("Papa Ben", "Mama Ana"), 24)):
            child_drawn(root, child)
            family_pages(root, child, *painted)
            profile, output = json.loads((root / f"children/{child}.json").read_text()), Path(tmp) / f"{child}.pdf"
            code, out = run(root, "make-book", FAMILY_STORY, child, "--cover", cover, "--output", output)
            texts = [" ".join(page.split()) for page in poppler("pdftotext", "-raw", output, "-").decode().split("\f")[:-1]]
            words = [module.fill(text, profile, homes=dict(zip(("home1", "home2"), homes)))
                     for text in (story["title"], *module.paragraphs(story["text"]))]
            check(f"{child}'s 24 pages and cover have their own words, in story order", not code
                  and "a cover and 24 pages" in out and same_words(texts, [" ".join(text.split()) for text in words]),
                  (out, texts))
            poppler("pdftoppm", "-r", 72, "-png", output, Path(tmp) / child)
            shown = [Image.open(path).convert("RGB") for path in sorted(Path(tmp).glob(f"{child}-*.png"))]
            locked = {n: Image.open(root / family_folder(child, "locked") / f"page-{n:02}.png").convert("RGB") for n in painted}
            art = [colours[names[n]] if n in names else locked[n].getpixel((400, 400)) for n in range(1, 25)]
            check("each page shows its own picture, painted or people-free, and the cover shows its page's", len(shown) == 25
                  and near(shown[0].getpixel((130, 310)), art[cover - 1])
                  and [n for n in range(1, 25) if not near(shown[n].getpixel((130, 130)), art[n - 1])] == [], art)
    code, out = run(root, "selftest")
    check("both children's books check out", not code and "8 book page locks" in out
          and "3 people-free pictures" in out, out)


def case_family_relative(root):
    """A family can have a relative too: a story with one needs a family with one, and every other book is untouched."""
    plain, module = family_in(root), tool(root)
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 1, 2, 3, 4)
    locked, path = root / family_folder("kennedi", "locked"), root / "families/kennedi.json"
    before, two = {file.name: file.read_bytes() for file in locked.iterdir()}, path.read_text()
    (root / "grownups/gran.json").write_text(json.dumps(grownup("Nana Bo", "woman")))
    path.write_text(json.dumps({**json.loads(two), "relative": "gran"}))
    code, out = run(root, "selftest")
    check("adding a relative to a family undoes none of its pages", not code and "4 book page locks" in out, out[-300:])
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        code, out = run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", Path(tmp) / "plain.pdf")
        check("and a story without a relative still makes its book", not code, out)
    story_file(root, {**plain, "pages": [{**plain["pages"][0], "scene": "{name} waves at a picture of Nana Bo"},
                                         *plain["pages"][1:]]}, "photo")
    code, out = run(root, "book-ready", "photo", "kennedi")
    check("a relative who isn't in the story has no say in what its pages say", "can't be the hero" not in out
          and json.loads(out)["references_ready"], out)
    (root / "personal-stories/photo.json").unlink()

    # The same story with the relative on page 2 instead of {home1}, who stays in the words.
    kin = {**plain, "text": plain["text"].replace("{Subject} had {home1}.", "\"{RELATIVE}!\" {Subject} had {relative}."),
           "pages": [plain["pages"][0], {**plain["pages"][1], "cast": [CHILD, KIN],
                                         "scene": "{name} sits on {relative}'s lap"}, *plain["pages"][2:]]}
    story_file(root, kin)
    path.write_text(two)
    why = "it has a relative in it, and this child's file in families/ gives none"
    for command in (("book-page", FAMILY_STORY, "kennedi", 1), ("book-page", FAMILY_STORY, "kennedi", 2),
                    ("book-ready", FAMILY_STORY, "kennedi"),
                    ("make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", root.parent / "no.pdf")):
        out = refused_before_drawing(root, *command)
        check(f"{command[0]} {command[-1]} refuses a story with a relative for a family without one", out and why in out
              and "Traceback" not in out and {f.name: f.read_bytes() for f in locked.iterdir()} == before, out)
    code, out = run(root, "selftest")
    check("and selftest says so of its locked pages", code and why in out and "Traceback" not in out, out[-300:])
    for label, story in (("only in the title", {**plain, "title": "{relative} and {name}"}),
                         ("only shouted in the text", {**plain, "text": plain["text"] + " {RELATIVE}!"}),
                         ("only on a page", {**kin, "text": plain["text"]})):
        story_file(root, story)
        out = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", 1)
        check(f"a relative {label} counts", out and why in out, out)
    story_file(root, kin)
    path.write_text(json.dumps({**json.loads(two), "relative": "gran"}))
    out = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", 2)
    check("a relative's page needs their sheet", out and "gran has no locked sheet" in out, out)
    commanded(root, ("grownup", "gran"), ("lock-grownup", "gran", "--seed", 72))
    for file in locked.iterdir():
        file.unlink()
    shutil.rmtree(root / family_folder("kennedi", "drafts"))
    family_pages(root, "kennedi", 1, 2, 3, 4)
    recipe = json.loads((locked / "page-02.recipe.json").read_text())
    check("the page draws the child and the relative, each from their own sheet", "Kennedi is the girl in picture 1 and Nana "
          "Bo is the woman in picture 2, each drawn exactly as in their picture. Kennedi sits on Nana Bo's lap." in
          recipe["prompt"] and list(recipe["grownups"]) == ["gran"], recipe["prompt"])
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        output = Path(tmp) / "kin.pdf"
        code, out = run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 2, "--output", output)
        last = " ".join(poppler("pdftotext", "-raw", output, "-").decode().split("\f")[4].split())
        check("the book has the relative's name, shouted where it is shouted", not code
              and last == '"NANA BO!" She had Nana Bo. She had Papa Ben.', (out, last))
    (root / "grownups/gran.json").write_text(json.dumps(grownup("Nana Jo", "woman")))
    code, out = run(root, "selftest")
    named = {n for n in range(1, 5) if f"page-0{n}.recipe.json" in out}
    check("changing the relative undoes the page they are on, and no other", code and named == {2}, out[-600:])


def case_page_looks(root):
    """A family page says how its child looks, with the family's own words for their skin if it has some, and those words
    undo that child's pages and nothing else."""
    story, module = family_in(root), tool(root)
    for child, word in (("kennedi", "girl"), ("leo", "boy")):
        profile = json.loads((root / "children" / f"{child}.json").read_text())
        for picture, cast in enumerate(([CHILD, HOME1], [HOME1, CHILD], [HOME1, HOME2, CHILD]), 1):
            said = module.child_look(module.PAGE_TEMPLATES["v4"], {"cast": cast}, profile, "warm tan skin")
            check(f"a {word} who is picture {picture} is described as that picture", said
                  == looks(root, child, picture, "warm tan skin") and said.startswith(f" The {word} from picture"), said)
        check(f"a page without the {word}, or on an older template, says nothing of them", not module.child_look(
            module.PAGE_TEMPLATES["v4"], {"cast": [HOME1]}, profile, "tan") and not any(module.child_look(
                module.PAGE_TEMPLATES[version], {"cast": [CHILD]}, profile, "tan") for version in ("v1", "v2", "v3")))

    # Page 2 has nobody but {home1}; the other three have the child. A page of another kind of book is locked beside them.
    story_file(root, {**story, "pages": [story["pages"][0], {**story["pages"][1], "cast": [HOME1],
                                                             "scene": "{home1} hums"}, *story["pages"][2:]]})
    for character in ("pippa", "bramble"):
        drawn(root, character)
    child_drawn(root, "kennedi")
    friend_drawn(root)
    grownups_drawn(root)
    commanded(root, ("book-page", BOOK, "kennedi", 3), ("lock-book-page", BOOK, "kennedi", 3, "--seed", 83))
    family_pages(root, "kennedi", 1, 2, 3, 4)
    path, drafts, locked = root / "families/kennedi.json", *(root / family_folder("kennedi", k) for k in ("drafts", "locked"))
    recipe = lambda n, folder=locked, end=".recipe.json": json.loads((folder / f"page-0{n}{end}").read_text())
    own = json.loads((root / "children/kennedi.json").read_text())["appearance"]["skin"]
    check("without words of its own, a family's pages use the profile's, and record them", all(
        looks(root, "kennedi") + " The setting is" in recipe(n)["prompt"] and recipe(n)["page_skin"] == own for n in (1, 3, 4)))
    check("a page without the child says and records nothing about them", "exactly as in picture" not in recipe(2)["prompt"]
          and "page_skin" not in recipe(2), recipe(2)["prompt"])

    def undone():
        code, out = run(root, "selftest")
        return sorted(line.split(": ")[0].removeprefix("FAIL design-source/") for line in set(
            re.findall(r"^FAIL [^:]+: ", out, re.M))) if code else []

    plain = json.loads(path.read_text())
    pages = [f"books/{FAMILY_STORY}/kennedi/locked/page-0{n}.recipe.json" for n in (1, 3, 4)]
    check("everything checks out to begin with", not undone(), undone())
    path.write_text(json.dumps({**plain, "page_skin": own}))
    check("writing out the words it uses already undoes nothing", not undone(), undone())
    path.write_text(json.dumps({**plain, "page_skin": "warm tan skin"}))
    check("other words undo that child's pages: not their sheet, a page without them, or another kind of book",
          undone() == pages, undone())
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        output = Path(tmp) / "book.pdf"
        out = refused_before_drawing(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", output)
        check("and stop the book", out and "page_skin" in out and not output.exists(), out)
        before = {file.name: file.read_bytes() for file in locked.iterdir()}
        out = refused_before_drawing(root, "lock-book-page", FAMILY_STORY, "kennedi", 1, "--seed", 94, "--force")
        check("a draft drawn before the words changed can't be locked", out and "page_skin" in out
              and before == {file.name: file.read_bytes() for file in locked.iterdir()}, out)
        actors = Path(tmp) / "actors.json"
        actors.write_text(json.dumps([{"picture": 1, "source": "Kennedi"}, " waves from her front door"]))
        shared = (FAMILY_STORY, "kennedi", 1, "--seed", 72, "--output")
        commanded(root, ("compare-book-page", *shared, Path(tmp) / "pair"),
                  ("probe-book-scene", *shared, Path(tmp) / "bound", "--actors", actors))
        renders = [render["recipe"] for name in ("pair", "bound")
                   for render in json.loads((Path(tmp) / name / "comparison.json").read_text())["renders"].values()]
        check("a comparison and an actor scene use the family's words too", len(renders) == 3 and all(
            looks(root, "kennedi", skin="warm tan skin") in made["prompt"] and made["page_skin"] == "warm tan skin"
            for made in renders), [made["prompt"] for made in renders])
        for page in (1, 3, 4):
            commanded(root, ("book-page", FAMILY_STORY, "kennedi", page),
                      ("lock-book-page", FAMILY_STORY, "kennedi", page, "--seed", 83, "--force"))
        check("redrawn, the pages say the family's words and keep the profile's eyes and hair", all(
            looks(root, "kennedi", skin="warm tan skin") + " The setting is" in recipe(n)["prompt"]
            and recipe(n)["page_skin"] == "warm tan skin" and own not in recipe(n)["prompt"] for n in (1, 3, 4)))
        code, out = run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", output)
        check("then everything checks out and makes the book", not undone() and not code and output.is_file(), out)
    sheet = json.loads((root / CHILD_LOCKED / "kennedi.recipe.json").read_text())
    check("the family's words never reach the child's sheet", "warm tan skin" not in json.dumps(sheet))

    path.write_text(json.dumps({**plain, "page_skin": " "}))
    out = refused_before_drawing(root, "book-page", FAMILY_STORY, "kennedi", 1)
    code, said = run(root, "selftest")
    check("blank words stop the page and say which file, and so does selftest", out and "Traceback" not in out
          and "families/kennedi.json" in out and code and all("its page_skin is not a non-empty" in told for told in (out, said)), out)

    # A page drawn on the template before this one still checks out, and the family's words have no say in it.
    path.write_text(json.dumps(plain))
    script = root / "tools/story-recipe.py"
    now = script.read_text()
    shutil.rmtree(drafts)
    shutil.rmtree(locked)
    script.write_text(on_template(now, "v3"))
    family_pages(root, "kennedi", 1)
    script.write_text(now)
    path.write_text(json.dumps({**plain, "page_skin": "warm tan skin"}))
    check("a page locked on the template before those words still checks out", recipe(1)["template_version"] == "v3"
          and "page_skin" not in recipe(1) and "exactly as in picture" not in recipe(1)["prompt"] and not undone(), undone())
    lock = locked / "page-01.recipe.json"
    lock.write_text(json.dumps({**recipe(1), "page_skin": "warm tan skin"}))
    check("and can't claim words it didn't use", undone() == pages[:1], undone())


def case_page_own_looks(root):
    """A page can carry its family's own words for anyone on it, a grown-up too. They are that page's and nobody else's:
    changing them undoes it, and no other page, sheet or book."""
    family_in(root)
    module, path, script = tool(root), root / "families/kennedi.json", root / "tools/story-recipe.py"
    drafts, locked = (root / family_folder("kennedi", k) for k in ("drafts", "locked"))
    recipe = lambda n: json.loads((locked / f"page-0{n}.recipe.json").read_text())
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    plain, now = json.loads(path.read_text()), script.read_text()
    words = {"child": "tan skin, and two short braids", "home1": "a wide green scarf, and round glasses"}
    say = lambda pages, **more: path.write_text(json.dumps({**plain, **more, **({"page_looks": {FAMILY_STORY: pages}} if pages else {})}))
    girl = f" The girl from picture 1 has {words['child']}, exactly as in picture 1."
    woman = f" The woman from picture 2 has {words['home1']}, exactly as in picture 2."
    man = " The man from picture 3 has a flat grey hat, exactly as in picture 3."

    def undone():
        code, out = run(root, "selftest")
        assert "Traceback" not in out, out
        return sorted({int(n) for n in re.findall(r"^FAIL \S*/page-0(\d)\.recipe\.json: ", out, re.M)}) if code else []

    # Without any such words a page says what the template before this one said, to the letter.
    family_pages(root, "kennedi", 1, 2, 3, 4)
    new = {n: recipe(n) for n in range(1, 5)}
    for folder in (drafts, locked):
        shutil.rmtree(folder)
    script.write_text(on_template(now, "v4"))
    family_pages(root, "kennedi", 1, 2, 3, 4)
    script.write_text(now)
    check("with no words of its own a page asks for exactly what it did on the template before", all(
        (new[n]["template_version"], recipe(n)["template_version"]) == ("v5", "v4")
        and [new[n][key] for key in ("prompt", "graph", "page_skin")] == [recipe(n)[key] for key in ("prompt", "graph", "page_skin")]
        and "page_looks" not in new[n] for n in new))

    # The four pages now locked are v4's: such words have no say in them, and can't be claimed by them.
    say({"2": words, "4": {"home2": "a flat grey hat"}})
    check("pages locked on the template before still check out, whatever words their page is given", undone() == [])
    before = (locked / "page-02.recipe.json").read_text()
    (locked / "page-02.recipe.json").write_text(json.dumps({**json.loads(before), "page_looks": words}))
    check("and can't claim words they didn't use", undone() == [2])
    (locked / "page-02.recipe.json").write_text(before)

    for folder in (drafts, locked):
        shutil.rmtree(folder)
    family_pages(root, "kennedi", 1, 2, 3, 4)
    check("a page says its words for the child and for a grown-up, right after its scene and in picture order",
          f"holds it still.{girl}{woman} The setting is" in recipe(2)["prompt"], recipe(2)["prompt"])
    check("and records them, and not the skin it didn't use", recipe(2)["page_looks"] == words and "page_skin" not in recipe(2))
    check("a child without words there keeps the usual sentence, and a grown-up without them isn't described",
          f"and man from picture 3.{looks(root, 'kennedi')}{man} The setting is" in recipe(4)["prompt"]
          and "The woman from picture 2 has" not in recipe(4)["prompt"] and "page_skin" in recipe(4)
          and recipe(4)["page_looks"] == {"home2": "a flat grey hat"}, recipe(4)["prompt"])
    check("a page nobody wrote words for is as it was", all(
        {**recipe(n), "files": 0, "locked_at": 0} == {**new[n], "files": 0, "locked_at": 0} for n in (1, 3)))
    check("everything checks out", undone() == [])
    boy = [("Leo", "boy"), ("Papa Ben", "man")]
    swapped = module.page_look(module.PAGE_TEMPLATES["v5"], {"cast": [HOME2, CHILD]}, boy[::-1], None, None,
                               {"child": "one", "home2": "two"})
    check("whoever is picture 1 is said first, as the man or the boy they are", swapped
          == " The man from picture 1 has two, exactly as in picture 1. The boy from picture 2 has one, exactly as in picture 2.", swapped)

    everyone = {"child": "one", "home1": "two", "home2": "three"}
    said = lambda cast, looks: module.page_look(module.PAGE_TEMPLATES["v5"], {"cast": cast}, [("Kennedi", "girl"), (
        "Mama Ana", "woman"), ("Papa Ben", "man")][:len(cast)], None, None, looks)
    check("a page of one, and a page of three who all have words, say each person's once", said([CHILD], {"child": "one"})
          == " The girl from picture 1 has one, exactly as in picture 1." and said([CHILD, HOME1, HOME2], everyone) == "".join(
              f" The {who} from picture {n} has {has}, exactly as in picture {n}."
              for n, who, has in ((1, "girl", "one"), (2, "woman", "two"), (3, "man", "three"))))
    longest = family_story(24)
    clash = lambda number: module.page_looks_clash("a-story", longest, {"page_looks": {"a-story": {number: {"child": "one"}}}})
    check("in a book of 24 pages, pages 1 and 24 can have words and page 25 can't", not clash("1") and not clash("24")
          and clash("25") == ["its page_looks for a-story page 25 are for no page; a-story has 24"], clash("25"))

    # Whose words they are.
    say({"2": words, "4": {"home2": "a flat grey hat"}}, page_skin="warm tan skin")
    check("words for the child's skin undo the pages that use them, not one with its own words for the child", undone() == [1, 3, 4])
    for label, pages, pages_undone in (
            ("one person's words", {"2": {**words, "home1": "a red scarf"}, "4": {"home2": "a flat grey hat"}}, [2]),
            ("the child's words", {"2": {**words, "child": "a red scarf"}, "4": {"home2": "a flat grey hat"}}, [2]),
            ("words taken away", {"4": {"home2": "a flat grey hat"}}, [2]), ("all of them taken away", None, [2, 4]),
            ("words added to another page", {"2": words, "3": {"home2": "a cap"}, "4": {"home2": "a flat grey hat"}}, [3]),
            ("one page's words moved to another", {"3": {"home2": "a flat grey hat"}, "2": words}, [3, 4])):
        say(pages)
        check(f"{label}: undoes page {' and '.join(map(str, pages_undone))} and nothing else", undone() == pages_undone, undone())
    story_file(root, family_story(), "another-family-story")
    both = {"another-family-story": {"1": {"child": "a cap"}, "2": {"home1": "a cap"}},
            FAMILY_STORY: {"2": words, "4": {"home2": "a flat grey hat"}}}
    path.write_text(json.dumps({**plain, "page_looks": both}))
    check("another story's words have no say in this one's pages, though the pages have the same numbers", undone() == [], undone())
    (root / "personal-stories/another-family-story.json").unlink()
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        say({"2": {**words, "home1": "a red scarf"}, "4": {"home2": "a flat grey hat"}})
        held = {file.name: file.read_bytes() for file in locked.iterdir()}
        out = refused_before_drawing(root, "lock-book-page", FAMILY_STORY, "kennedi", 2, "--seed", 94, "--force")
        check("a draft drawn before its page's words changed can't be locked", out and "page_looks" in out
              and held == {file.name: file.read_bytes() for file in locked.iterdir()}, out)
        output = Path(tmp) / "book.pdf"
        out = refused_before_drawing(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", output)
        check("and the book isn't made", out and "page_looks" in out and not output.exists(), out)
        say({"2": words, "4": {"home2": "a flat grey hat"}})
        code, out = run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", output)
        check("with the words it was drawn with, the book is made", not code and undone() == [], out)
        actors = Path(tmp) / "actors.json"
        actors.write_text(json.dumps([{"picture": 1, "source": "Kennedi"}, " stirs a bowl while ",
                                      {"picture": 2, "source": "Mama Ana"}, " holds it still"]))
        shared = (FAMILY_STORY, "kennedi", 2, "--seed", 72, "--output")
        commanded(root, ("compare-book-page", *shared, Path(tmp) / "pair"),
                  ("probe-book-scene", *shared, Path(tmp) / "bound", "--actors", actors))
        renders = [render["recipe"] for name in ("pair", "bound")
                   for render in json.loads((Path(tmp) / name / "comparison.json").read_text())["renders"].values()]
        check("a comparison and an actor scene say the page's words too", len(renders) == 3 and all(
            f"holds it still.{girl}{woman} The setting is" in made["prompt"] and made["page_looks"] == words for made in renders),
            [made["prompt"] for made in renders])
    lock = locked / "page-02.recipe.json"
    kept = lock.read_text()
    for label, changed in (("other words", {**json.loads(kept), "page_looks": {**words, "home1": "a red scarf"}}),
                           ("no words", {k: v for k, v in json.loads(kept).items() if k != "page_looks"})):
        lock.write_text(json.dumps(changed))
        check(f"a lock that claims {label} fails", undone() == [2], undone())
    lock.write_text(kept)
    check("the words never reach a sheet", not any(said in file.read_text() for said in (*words.values(), "flat grey hat")
                                                   for file in root.glob("design-source/*/locked/*.recipe.json")))


def case_page_own_looks_refusals(root):
    """Words no page would use are refused, by every book command before it draws and by selftest."""
    story, path = shared_story(root, (3, "shoes")) if family_in(root) else None, root / "families/kennedi.json"
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 1)
    plain, hat = json.loads(path.read_text()), {"home1": "a red hat"}
    ready = run(root, "book-ready", FAMILY_STORY, "kennedi")
    say = lambda looks: path.write_text(json.dumps({**plain, "page_looks": looks}))
    state = lambda: {file.relative_to(root): file.read_bytes() for file in root.rglob("*") if file.is_file()}
    commands = lambda tmp: (("book-page", FAMILY_STORY, "kennedi", 2), ("book-ready", FAMILY_STORY, "kennedi"),
                            ("lock-book-page", FAMILY_STORY, "kennedi", 1, "--seed", 94, "--force"),
                            ("side-by-side", FAMILY_STORY, "kennedi", "--output", Path(tmp) / "no.png"),
                            ("make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", Path(tmp) / "no.pdf"),
                            ("compare-book-page", FAMILY_STORY, "kennedi", 2, "--seed", 72, "--output", Path(tmp) / "no"))
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        for label, looks, why in (
                ("a page the story hasn't got", {FAMILY_STORY: {"5": hat}}, f"page 5 are for no page; {FAMILY_STORY} has 4"),
                ("a people-free page", {FAMILY_STORY: {"3": hat}}, "page 3 are for a people-free picture"),
                ("someone who isn't on the page", {FAMILY_STORY: {"1": hat}}, "page 1 describe 'home1', who is not on it"),
                ("one who is and one who isn't", {FAMILY_STORY: {"2": {**hat, "child": "a cap", "home2": "a cap"}}},
                 "page 2 describe 'home2', who is not on it"),
                ("blank words", {FAMILY_STORY: {"2": {"home1": " "}}}, "page 2, home1 is not a non-empty single line")):
            say(looks)
            before = state()
            for command in commands(tmp):
                out = refused_before_drawing(root, *command)
                check(f"{command[0]} refuses words for {label}, and writes nothing", out and why in out and "Traceback" not in out
                      and "families/kennedi.json" in out and state() == before and not list(Path(tmp).iterdir()), out)
            code, out = run(root, "selftest")
            check(f"and selftest says so of words for {label}", code and why in out and "families/kennedi.json" in out
                  and "Traceback" not in out, out[-300:])
        for label, name in (("a story nobody has", "no-such-story"), ("another kind of book", BOOK)):
            say({name: {"2": hat}})
            code, out = run(root, "selftest")
            check(f"selftest refuses words for {label}", code and f"are for {name!r}" in out and out.count("FAIL") == 1, out[-300:])
            found = run(root, "book-ready", FAMILY_STORY, "kennedi")
            check("  which don't stop a book they aren't for", found == ready and len(json.loads(found[1])["references"]) == 3, found[1][-300:])
        say({FAMILY_STORY: {"4": {"home2": "a cap"}}})
        code, out = run(root, "selftest")
        check("words for the last page are fine", not code, out[-300:])


def beside(root, output, story=FAMILY_STORY, child="kennedi"):
    return run(root, "side-by-side", story, child, "--output", output)


def case_side_by_side(root):
    """side-by-side shows each person's approved picture and then their locked pages, at any point while a book is made."""
    family_in(root)
    module, story = tool(root), shared_story(root, (5, "shoes"), (7, "tent"), pages=8)
    (root / "families/leo.json").write_text(json.dumps({"home1": MAN, "home2": WOMAN}))
    child_drawn(root, "kennedi")
    commanded(root, ("grownup", WOMAN), ("lock-grownup", WOMAN, "--seed", 72))
    sheet = lambda folder, name: (root / folder / f"{name}.png").read_bytes()
    approved = lambda folder, name: ("approved picture", sheet(folder, name))
    page = lambda n: (f"page {n}", sheet(family_folder("kennedi", "locked"), f"page-{n:02}"))
    state = lambda: {path.relative_to(root): path.read_bytes() for path in root.rglob("*") if path.is_file()}
    absent = ("no approved picture yet", None)
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        def shows(label, name, rows, *said, child="kennedi", tale=FAMILY_STORY):
            before, output = state(), Path(tmp) / f"{name}.png"
            code, out = beside(root, output, tale, child)
            made = Image.open(output) if output.is_file() else None
            check(label, not code and made and made.format == "PNG" and output.read_bytes() == module.side_by_side(rows)
                  and all(line in out.splitlines() for line in (f"wrote {output}", *said)), out)
            check("  and nothing in the storybook changed", state() == before)
            return output, out

        ana = approved(GROWNUP_LOCKED, WOMAN)
        shows("before any page is locked, it shows who is approved, and says who isn't", "none", [
            ("Kennedi", approved(CHILD_LOCKED, "kennedi"), []), ("Mama Ana", ana, []), ("Papa Ben", absent, [])],
            "no approved picture yet: Papa Ben", "not locked yet: pages 1, 2, 3, 4, 5, 6, 7, 8")
        commanded(root, ("grownup", MAN), ("lock-grownup", MAN, "--seed", 72))
        family_pages(root, "kennedi", 1, 2, 4, 6, 8)
        lock_shared(root, "shoes", painting("red"))
        ben, shoes = approved(GROWNUP_LOCKED, MAN), ("page 5", sheet("design-source/shared", "shoes"))
        people = lambda *extra: [
            ("Kennedi", approved(CHILD_LOCKED, "kennedi"), [page(n) for n in sorted((1, 2, 4, 6, 8, *extra))]),
            ("Mama Ana", ana, [page(n) for n in (2, 4, 6, 8)]), ("Papa Ben", ben, [page(n) for n in sorted((4, 8, *extra))])]
        _, out = shows("half made, each person has the locked pages they are on, in order, and nobody's page comes last",
                       "half", [*people(), ("Nobody in the picture", None, [shoes])], "not locked yet: pages 3, 7")
        check("  and nobody is said to be missing", "no approved picture" not in out, out)
        family_pages(root, "kennedi", 3)
        book = Path(tmp) / "book.pdf"
        code, out = run(root, "make-book", FAMILY_STORY, "kennedi", "--cover", 1, "--output", book)
        check("a book is not made without a people-free picture it needs", code and "page 7's people-free picture" in out
              and "lock-shared tent" in out and not book.exists(), out)
        lock_shared(root, "tent", painting("green"))
        whole = [*people(3), ("Nobody in the picture", None, [shoes, ("page 7", sheet("design-source/shared", "tent"))])]
        output, out = shows("finished, it has every page", "whole", whole, "every page is locked")
        again, _ = shows("made again, it is the same bytes", "again", whole)
        held = output.read_bytes()
        check("it holds no prompt, recipe or folder name", again.read_bytes() == held and not Image.open(output).info
              and not [word for word in (b"KSampler", b"prompt", b"watercolor", str(root).encode()) if word in held])
        shows("another child has their own picture's place and their own grown-ups, first home first", "leo", [
            ("Leo", absent, []), ("Papa Ben", ben, []), ("Mama Ana", ana, []),
            ("Nobody in the picture", None, whole[-1][2])], "no approved picture yet: Leo", "not locked yet: pages 1, 2, 3, 4, 6, 8",
            child="leo")
        story_file(root, {**story, "pages": [{**entry, "shared": "shoes"} if "shared" in entry else entry for entry in story["pages"]]})
        shows("a picture used on two pages is shown for both", "twice", [*people(3), ("Nobody in the picture", None, [
            shoes, ("page 7", shoes[1])])], "every page is locked")
    code, out = run(root, "selftest")
    check("selftest still passes", not code, out)


def case_side_by_side_friends(root):
    """In a story with a friend and an animal, they have rows of their own too."""
    book_locked(root, "kennedi")
    module, locked = tool(root), root / book_folder("kennedi", "locked")
    casts = [page["cast"] for page in json.loads((root / "personal-stories" / f"{BOOK}.json").read_text())["pages"]]
    who = {CHILD: ("Kennedi", CHILD_LOCKED, "kennedi"), "Pippa": ("Pippa", LOCKED, "pippa"), "Maya": ("Maya", FRIEND_LOCKED, "maya")}
    rows = [(name, ("approved picture", (root / folder / f"{ref}.png").read_bytes()),
             [(f"page {n}", (locked / f"page-0{n}.png").read_bytes()) for n, cast in enumerate(casts, 1) if member in cast])
            for member in dict.fromkeys(member for cast in casts for member in cast) for name, folder, ref in [who[member]]]
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp:
        output = Path(tmp) / "sheet.png"
        code, out = beside(root, output, BOOK)
        check("the child, the friend and the animal each have their picture and their pages", not code and len(rows) == 3
              and output.read_bytes() == module.side_by_side(rows) and "every page is locked" in out, out)
        (root / LOCKED / "pippa.png").write_bytes(b"x")
        code, out = beside(root, Path(tmp) / "no.png", BOOK)
        check("an animal's changed picture stops it", code and "Traceback" not in out and not (Path(tmp) / "no.png").exists(), out)


def case_side_by_side_layout(root):
    """The sheet has room for every picture: each is whole, in its own place, and long rows go on to a new line."""
    module, picture = tool(root), lambda n: png_bytes(Image.new("RGB", (1328, 1328), (n * 9, 255 - n * 9, 60)))
    tile, across, label, name = module.SIDE_TILE, module.SIDE_ACROSS, module.SIDE_LABEL, module.SIDE_NAME
    for count in (0, 1, across - 1, across, across + 1, 2 * across, 24):
        rows = [("One", ("approved picture", picture(25)), [(f"page {n}", picture(n)) for n in range(count)]),
                ("Two", None, [("page 9", picture(26))])]
        made = Image.open(io.BytesIO(module.side_by_side(rows))).convert("RGB")
        lines, colour = max(1, -(-count // across)), lambda n: (n * 9, 255 - n * 9, 60)
        places = {(0, name + label): 25, (tile, 2 * name + lines * (label + tile) + label): 26, **{
            ((1 + n % across) * tile, name + label + n // across * (label + tile)): n for n in range(count)}}
        check(f"{count} pages take {lines} lines", made.size == ((1 + across) * tile, 2 * name + (lines + 1) * (label + tile)), made.size)
        check("  every picture is whole and in its place", all(near(made.getpixel((x + dx, y + dy)), colour(n))
              for (x, y), n in places.items() for dx in (1, tile - 2) for dy in (1, tile - 2)))
        blank = [(0, name + label + line * (label + tile)) for line in range(1, lines)]
        check("  the approved picture's column stays empty under it, and a row with none leaves it empty",
              all(made.getpixel((x + tile // 2, y + tile // 2)) == (255, 255, 255) for x, y in
                  [*blank, (0, 2 * name + lines * (label + tile) + label)]))
    corner = Image.new("RGB", (1328, 1328), "red")
    corner.paste("blue", (664, 664, 1328, 1328))
    made = Image.open(io.BytesIO(module.side_by_side([("One", ("approved picture", png_bytes(corner)), [])])))
    check("a picture is made smaller, not cut", [made.getpixel((tile * at // 100, name + label + tile * at // 100))
                                                 for at in (2, 45, 55, 98)] == [(255, 0, 0)] * 2 + [(0, 0, 255)] * 2)
    words = [Image.open(io.BytesIO(module.side_by_side([(who, (what, None), [])]))) for who, what in
             (("One", "approved picture"), ("Two", "approved picture"), ("One", "no approved picture yet"))]
    check("a row's name and a picture's words are written on it", len({image.tobytes() for image in words}) == 3
          and all(image.convert("L").getextrema()[0] < 60 for image in words))


def case_side_by_side_refusals(root):
    """side-by-side shows nothing that fails its check, and writes only a new file outside the repository."""
    story = family_in(root)
    shared_story(root, (1, "shoes"))
    child_drawn(root, "kennedi")
    grownups_drawn(root)
    family_pages(root, "kennedi", 2)
    lock_shared(root, "shoes", painting("red"))
    locked, sheets, shared = (root / folder for folder in (family_folder("kennedi", "locked"), GROWNUP_LOCKED, "design-source/shared"))
    with tempfile.TemporaryDirectory(prefix="story-books-") as tmp, tempfile.TemporaryDirectory(prefix="story-keep-") as keep:
        out_dir = Path(tmp)

        def refused(label, *words, output=out_dir / "sheet.png", args=(FAMILY_STORY, "kennedi")):
            before = {path.name: os.readlink(path) if path.is_symlink() else path.read_bytes() for path in out_dir.iterdir()}
            code, out = beside(root, output, *args)
            check(f"refused: {label}", code and all(word in out for word in words) and "Traceback" not in out and before == {
                path.name: os.readlink(path) if path.is_symlink() else path.read_bytes() for path in out_dir.iterdir()}, out)

        def without(path, label, *words):
            shutil.move(path, Path(keep) / path.name)
            refused(label, *words)
            shutil.move(Path(keep) / path.name, path)

        def changed(path, data, label, *words):
            kept = path.read_bytes()
            path.write_bytes(data(kept) if callable(data) else data)
            refused(label, *words)
            path.write_bytes(kept)

        extra = lambda kept: kept + b"x"
        changed(locked / "page-02.png", extra, "a locked page changed", "page-02.png has changed since it was locked")
        without(locked / "page-02.png", "a page's record without its picture", "page-02.png is not on disk")
        without(locked / "page-02.recipe.json", "a page's picture without its record", "page-02.png: no recipe owns it")
        # Papa Ben is on no locked page, so only his own check can catch these.
        changed(sheets / "ben.png", extra, "an approved picture changed", "Papa Ben's approved picture", "ben.png has changed since it was locked")
        without(sheets / "ben.png", "an approved picture's record without it", "Papa Ben's approved picture", "ben.png is not on disk")
        without(sheets / "ben.recipe.json", "an approved picture without its record", "Papa Ben's approved picture", "ben has no lock recipe")
        changed(shared / "shoes.png", extra, "a people-free picture changed", "page 1's people-free picture", "sha256 differs")
        without(shared / "shoes.png", "a people-free picture's record without it", "page 1's people-free picture")
        without(shared / "shoes.json", "a people-free picture without its record", "page 1's people-free picture")
        path = root / "personal-stories" / f"{FAMILY_STORY}.json"
        told = json.loads(path.read_text())
        told["pages"][1]["place"] = "a large kitchen"
        changed(path, json.dumps(told).encode(), "the story changed since a page was locked", "page-02.recipe.json")
        without(root / "families/kennedi.json", "a child with no family", "families/kennedi.json")
        refused("no such story", "is not a", args=("nothing", "kennedi"))
        refused("no such child", "is not a child", args=(FAMILY_STORY, "zed"))
        (out_dir / "mine.png").write_bytes(b"mine")
        refused("a file is there already", "exists already", output=out_dir / "mine.png")
        (out_dir / "dangling.png").symlink_to(out_dir / "nowhere.png")
        refused("a dangling link is there already", "exists already", output=out_dir / "dangling.png")
        refused("the folder doesn't exist", "there is no folder", output=out_dir / "none" / "sheet.png")
        (Path(keep) / "link").symlink_to(root / "canon")
        for label, folder in (("inside the storybook", root), ("beside it, in the repository", root.parent),
                              ("inside it, through a link", Path(keep) / "link")):
            refused(label, "which is public", output=folder / "sheet.png")
        check("and nothing was written in the repository", not list(root.parent.rglob("sheet.png")))
        code, out = beside(root, out_dir / "sheet.png")
        check("with everything put back, it is made", not code and (out_dir / "sheet.png").is_file(), out)

        module, events = tool(root), []
        module.STORYBOOK = root.resolve()
        lock, pages, people = module.art_lock, module.book_lock_problems, module.book_sheets

        @module.contextlib.contextmanager
        def art_lock():
            with lock():
                events.append("locked")
                yield
                events.append("released")

        def noted(event, real):
            def call(*args):
                events.append(event)
                return real(*args)
            return call
        module.art_lock, module.book_lock_problems, module.book_sheets = art_lock, noted("pages", pages), noted("people", people)
        module.cmd_side_by_side(SimpleNamespace(story=FAMILY_STORY, child="kennedi", output=out_dir / "held.png"))
        check("the pages and the people are checked in one hold of the lock", events[0] == "locked" and events[-1] == "released"
              and sorted(events[1:-1]) == ["pages", "people"], events)


PRIVATE = ("grownups", "families", "houses", "design-source/shared", "design-source/children", "design-source/grownups",
           "design-source/houses", "design-source/books")


def tracked_family_files(storybook):
    """Every private file that git tracks in this storybook: anything in a private folder, and any family story."""
    listed = subprocess.run(["git", "-C", str(storybook), "ls-files", "-z", "--", *PRIVATE, "personal-stories"],
                            capture_output=True, check=True, text=True).stdout.split("\0")[:-1]
    return [name for name in listed if not name.startswith("personal-stories/")
            or json.loads((storybook / name).read_text()).get("kind") == "family"]


def case_family_files_stay_out(root):
    """This repository is public: git ignores a family's folders, and this fails if one of their files is tracked."""
    check("no family's file is tracked in this repository", not tracked_family_files(STORYBOOK), tracked_family_files(STORYBOOK))
    family_in(root)
    shutil.copy(STORYBOOK / ".gitignore", root)
    for folder in PRIVATE:
        (root / folder).mkdir(parents=True, exist_ok=True)
        (root / folder / "someone.png").write_bytes(b"art")
    git = lambda *args: subprocess.run(["git", "-C", str(root), *args], capture_output=True, check=True, text=True).stdout
    git("init", "-q")
    git("add", "-A")
    check("git add leaves out every private folder, and the check still finds a family story",
          tracked_family_files(root) == [f"personal-stories/{FAMILY_STORY}.json"], tracked_family_files(root))
    git("rm", "-q", "--cached", f"personal-stories/{FAMILY_STORY}.json")
    check("without it, a storybook with the usual stories, friends and children is clean", not tracked_family_files(root)
          and "children/kennedi.json" in git("ls-files") and "friends/maya.json" in git("ls-files"))
    for folder in PRIVATE:
        git("add", "-f", f"{folder}/someone.png")
        check(f"a file forced into {folder}/ is caught", tracked_family_files(root) == [f"{folder}/someone.png"])
        git("rm", "-q", "--cached", f"{folder}/someone.png")


def run_case(case):
    """One case on its own copy, in a worker: (what it printed, its results). A case that raises is one more failure."""
    results.clear()
    printed = io.StringIO()
    with contextlib.redirect_stdout(printed), tempfile.TemporaryDirectory(prefix="story-test-") as tmp:
        print(f"\n== {case.__name__}: {case.__doc__}")
        try:
            case(storybook_copy(Path(tmp) / "storybook"))
        except (Exception, SystemExit):
            check(f"{case.__name__} ran to its end", False, traceback.format_exc()[-180:])
            print(traceback.format_exc())
    return printed.getvalue(), list(results)


def main():
    cases = [case_fresh_storybook, case_character_lock_selftest, case_refusals, case_candidate_is_not_its_recipe, case_licence_allowlist,
             case_canon_change, case_lock_is_its_character, case_real_folders_only,
             case_locked_folder_holds_only_records, case_page_lock_selftest, case_page_refusals,
             case_reference_fingerprints, case_relocked_sheet, case_story_edits, case_page_lock_is_its_page, case_plan_check,
             case_lost_comfy_keeps_finished_seeds, case_resume_needs_the_same_recipe, case_character_sets_resume_too,
             case_bad_replies_are_not_kept, case_child_sheets, case_profile_check, case_personal_story_check,
             case_two_stage_sheets, case_two_stage_resume, case_v1_locks_still_hold, case_story_editions, case_second_edition,
             case_filling, case_picture_scenes, case_book_page_lock_selftest, case_book_lock_follows_its_inputs, case_book_refusals,
             case_friend_sheets, case_friend_profile_check, case_friend_names, case_mixing_rule,
             case_book_lock_follows_friends, case_lightning_pages, case_render_comparisons,
             case_book_ready_missing, case_book_ready_valid_and_invalid,
             case_runtime_record_and_resume, case_runtime_drift_and_validation, case_paired_proof, case_v1_step_comparison, case_actor_scene_proof, case_contact_sheet_reference_width, case_page_format_stability, case_page_format_boundaries,
             case_reshaped_sheets, case_reshape_refusals, case_reshape_lock_checks, case_reshape_file_check, case_reshape_circles,
             case_reshape_step, case_make_book, case_make_book_refusals, case_make_book_words, case_make_book_title,
             case_make_book_reads_under_the_lock, case_grownup_sheets, case_family_files, case_family_story_check,
             case_family_pages, case_family_book, case_shared_pictures, case_shared_pages, case_shared_book,
             case_touched_grownups, case_touched_people, case_touched_nothing_else, case_touched_pages, case_touched_book_pages,
             case_page_parts_check, case_joined_pages, case_joined_page_people, case_cover_check, case_cover_lock, case_cover_book,
             case_earlier_pictures, case_earlier_choice, case_earlier_kept_whole, case_earlier_checks,
             case_earlier_reshapes, case_earlier_stops, case_lock_in_one_step,
             case_family_relative, case_page_looks, case_page_own_looks,
             case_page_own_looks_refusals, case_room_pictures, case_touched_rooms, case_house_files, case_house_changes,
             case_side_by_side, case_side_by_side_friends, case_side_by_side_layout, case_side_by_side_refusals,
             case_family_files_stay_out]
    # Each case has its own copy and its own fake ComfyUI, so they run side by side; printed in this order.
    with concurrent.futures.ProcessPoolExecutor(min(8, os.cpu_count() or 1), multiprocessing.get_context("fork")) as pool:
        for printed, passed in pool.map(run_case, cases):
            print(printed, end="", flush=True)
            results.extend(passed)
    print(f"\n{sum(results)} of {len(results)} checks passed")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
