#!/usr/bin/env python3
"""Render a voice pack from its manifest — an OFFLINE build tool.

Four packs (the first three owner listen-approved; mia is listened to before
its PR merges):

  mia   (Orpheus orpheus-3b-ft.gguf via LM Studio, voice "mia"; the default
         pack since the Learning Runner port, 2026-12-09)
      python scripts/voice/generate_voice_pack.py --pack mia [--only-missing]
      Same stack, performance map and phonics slow-down as tara below.

  emma  (kokoro bf_emma, local pipeline; approved 2026-07-13)
      python scripts/voice/generate_voice_pack.py --pack emma [--only-missing]
      Needs: kokoro + soundfile (the Atlas venv works). Speeds:
      prompt 0.92 / story 0.90 / phonics 0.75.

  tara  (Orpheus orpheus-3b-ft.gguf via LM Studio; approved 2026-07-13 —
         the owner picked the expressive tara samples)
      python scripts/voice/generate_voice_pack.py --pack tara [--only-missing]
      Needs: LM Studio serving the model on :1234 and the Orpheus-FastAPI
      decoder on :5005 (~/Desktop/tts). A curated PERFORMANCE map adds
      emotion tags (<giggle>, <gasp>) to celebration lines and story
      openings — the clip id stays the hash of the CLEAN text the game
      speaks; only the rendered performance differs. Phonics clips get a
      gentle ffmpeg atempo slow-down (Orpheus has no speed parameter);
      the factor is owner-tunable via --phonics-tempo.

Repairs with VoxCPM2 (any pack; used for Tara's 16 bad clips, 2026-12-19):
      python scripts/voice/generate_voice_pack.py --pack tara --engine voxcpm2 \
          --speaker-ref <wav of the pack's own good clips, 30 s or less> --ids <ids>
      Needs: llama.cpp v1.2.0+ `llama-tts` built with CUDA and the
      ggml-org/VoxCPM2-GGUF Q8_0 model + mmproj (paths in VOXCPM_*). VoxCPM2
      clones the pack's voice from the reference, so a repaired line matches
      the pack. Apache-2.0.

The game only ever loads the produced static MP3s; none of this stack
ships at runtime.
"""
import argparse
import json
import os
import subprocess
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SR = 24000

# Orpheus performance map: normalized clean text -> tagged render text.
# Curated and reviewable; keep tags rare so they stay delightful.
ORPHEUS_PERFORMANCES = {
    "You delivered it.": "You delivered it! <giggle>",
    "Yummy! Thank you.": "Yummy! <giggle> Thank you.",
    "Four cookies! Thank you.": "Four cookies! <giggle> Thank you.",
}
ORPHEUS_OPENING_TAG = (
    "Story time! This is the tale of",
    "Story time! <gasp> This is the tale of",
)


def performance_text(text):
    if text in ORPHEUS_PERFORMANCES:
        return ORPHEUS_PERFORMANCES[text]
    if text.startswith(ORPHEUS_OPENING_TAG[0]):
        return ORPHEUS_OPENING_TAG[1] + text[len(ORPHEUS_OPENING_TAG[0]):]
    return text


def encode_mp3(src_wav, out_mp3, atempo=None):
    filters = ["loudnorm=I=-18:TP=-2:LRA=9"]
    if atempo and abs(atempo - 1.0) > 0.01:
        filters.insert(0, f"atempo={atempo}")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", src_wav,
         "-af", ",".join(filters), "-ac", "1", "-b:a", "48k", out_mp3],
        check=True,
    )


# Clip check. The length bounds live in clip-bounds.json, which the repo's
# voice-pack test also reads; silence is checked here only.
with open(os.path.join(HERE, "clip-bounds.json")) as _fh:
    _BOUNDS = json.load(_fh)
MIN_SECONDS, MIN_PER_CHAR = _BOUNDS["min_seconds"], _BOUNDS["min_seconds_per_char"]
MAX_SECONDS, MAX_PER_CHAR = _BOUNDS["max_seconds"], _BOUNDS["max_seconds_per_char"]
SILENT_DB = -50.0
ATTEMPTS = 3


def clip_problem(path, text):
    """Why the clip at `path` is not a usable recording of `text`, or None."""
    if not os.path.exists(path):
        return "missing"
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path], capture_output=True, text=True)
    try:
        seconds = float(probe.stdout.strip())
    except ValueError:
        return "unreadable"
    low = max(MIN_SECONDS, MIN_PER_CHAR * len(text))
    high = MAX_SECONDS + MAX_PER_CHAR * len(text)
    if seconds < low:
        return f"too short ({seconds:.2f}s < {low:.2f}s)"
    if seconds > high:
        return f"too long ({seconds:.2f}s > {high:.2f}s)"
    volume = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", path, "-af", "volumedetect",
         "-f", "null", "-"], capture_output=True, text=True).stderr
    mean = [l for l in volume.splitlines() if "mean_volume:" in l]
    if not mean or float(mean[0].split("mean_volume:")[1].split()[0]) < SILENT_DB:
        return "silent"
    return None


def render_lines(lines, out_dir, only_missing, synth, label):
    """Render each line with synth(line) -> (wav_path, atempo), check the clip,
    retry a bad one, and only then put it in place. Exits non-zero, naming the
    lines, if any clip is still bad after ATTEMPTS tries."""
    todo = [l for l in lines if not (
        only_missing and os.path.exists(os.path.join(out_dir, f"{l['id']}.mp3")))]
    print(f"rendering {len(todo)}/{len(lines)} as {label}")
    failed = []
    for index, line in enumerate(todo, 1):
        out = os.path.join(out_dir, f"{line['id']}.mp3")
        problem = "not rendered"
        for attempt in range(1, ATTEMPTS + 1):
            candidate = out + ".new.mp3"
            try:
                wav_path, atempo = synth(line)
                encode_mp3(wav_path, candidate, atempo)
                os.unlink(wav_path)
                problem = clip_problem(candidate, line["text"])
            except Exception as error:  # a dropped server, a bad decode
                problem = f"{type(error).__name__}: {error}"
            if problem is None:
                os.replace(candidate, out)
                break
            print(f"  retry {attempt}/{ATTEMPTS} {line['id']} {line['text'][:40]!r}: {problem}")
            if os.path.exists(candidate):
                os.unlink(candidate)
        if problem is not None:
            failed.append((line, problem))
        if index % 25 == 0 or index == len(todo):
            print(f"  {index}/{len(todo)}")
    if failed:
        for line, problem in failed:
            print(f"FAILED {line['id']} {line['text'][:60]!r}: {problem}")
        raise SystemExit(f"{len(failed)} clip(s) failed the check; nothing bad was saved")


def write_wav(write):
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_path = tmp.name
    write(tmp_path)
    return tmp_path


def render_emma(lines, out_dir, only_missing):
    import numpy as np
    import soundfile as sf
    from kokoro import KPipeline

    speeds = {"prompt": 0.92, "story": 0.90, "phonics": 0.75}
    pipeline = KPipeline(lang_code="b", device="cpu")

    def synth(line):
        chunks = [np.asarray(a) for _g, _p, a in pipeline(
            line["text"], voice="bf_emma", speed=speeds[line["style"]])]
        wav = np.concatenate(chunks)
        return write_wav(lambda path: sf.write(path, wav, SR)), None

    render_lines(lines, out_dir, only_missing, synth, "emma")


def render_orpheus(lines, out_dir, only_missing, phonics_tempo, voice):
    api = "http://localhost:5005/v1/audio/speech"

    def synth(line):
        body = json.dumps({
            "input": performance_text(line["text"]),
            "voice": voice,
            "model": "orpheus",
        }).encode()
        request = urllib.request.Request(
            api, data=body, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=180) as response:
            wav_bytes = response.read()

        def save(path):
            with open(path, "wb") as fh:
                fh.write(wav_bytes)
        atempo = phonics_tempo if line["style"] == "phonics" else None
        return write_wav(save), atempo

    render_lines(lines, out_dir, only_missing, synth, f"{voice} via Orpheus-FastAPI")


VOXCPM_DIR = "/media/juan-canfield/Dev-Drive"
VOXCPM_BIN = VOXCPM_DIR + "/codex-build/llama.cpp-v1.2.0/build-cuda/bin/llama-tts"
VOXCPM_MODEL = VOXCPM_DIR + "/LM-Studio/models/ggml-org/VoxCPM2-GGUF/VoxCPM2-Q8_0.gguf"
VOXCPM_MMPROJ = VOXCPM_DIR + "/LM-Studio/models/ggml-org/VoxCPM2-GGUF/mmproj-VoxCPM2-BF16.gguf"


def render_voxcpm(lines, out_dir, only_missing, phonics_tempo, label, speaker_ref):
    """VoxCPM2 (ggml-org GGUF Q8_0) through llama.cpp's llama-tts, cloning the
    pack's own voice from `speaker_ref` (a reference recording made from the
    pack's good clips), so a re-rendered line matches the rest of the pack.
    Each call uses a new seed: VoxCPM2 short prompts sometimes run long, and
    the retry in render_lines then gets a fresh take."""
    if not os.path.exists(speaker_ref):
        raise SystemExit(f"speaker reference missing: {speaker_ref}")
    for path in (VOXCPM_BIN, VOXCPM_MODEL, VOXCPM_MMPROJ):
        if not os.path.exists(path):
            raise SystemExit(f"VoxCPM2 file missing: {path}")
    seed = [0]

    def synth(line):
        seed[0] += 1

        def run(path):
            subprocess.run(
                [VOXCPM_BIN, "-m", VOXCPM_MODEL, "--mmproj", VOXCPM_MMPROJ,
                 "-ngl", "99", "--seed", str(seed[0]),
                 "--tts-speaker-file", speaker_ref,
                 "-p", line["text"], "--output", path],
                check=True, capture_output=True, timeout=300)
        atempo = phonics_tempo if line["style"] == "phonics" else None
        return write_wav(run), atempo

    render_lines(lines, out_dir, only_missing, synth, f"{label} via VoxCPM2")


def check_pack(lines, out_dir):
    """--check: list every packed line whose clip is missing or bad."""
    bad = [(l, clip_problem(os.path.join(out_dir, f"{l['id']}.mp3"), l["text"]))
           for l in lines]
    bad = [(l, p) for l, p in bad if p]
    for line, problem in bad:
        print(f"BAD {line['id']} {line['text'][:60]!r}: {problem}")
    print(f"{len(lines) - len(bad)}/{len(lines)} clips pass")
    if bad:
        raise SystemExit(1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pack", choices=["mia", "emma", "tara"], required=True)
    parser.add_argument("--only-missing", action="store_true")
    parser.add_argument("--engine", choices=["default", "voxcpm2"], default="default",
                        help="voxcpm2: render with VoxCPM2, cloning the pack's voice from --speaker-ref")
    parser.add_argument("--speaker-ref", default="",
                        help="reference recording (wav, 30 s or less) of the pack's own voice, for --engine voxcpm2")
    parser.add_argument("--phonics-tempo", type=float, default=0.85,
                        help="tara/mia only: atempo factor for phonics clips")
    parser.add_argument("--check", action="store_true",
                        help="render nothing; list missing or bad clips and exit 1 if any")
    parser.add_argument("--ids", default="",
                        help="comma-separated line ids to render (others are skipped)")
    parser.add_argument("--styles", default="",
                        help="comma-separated style filter (e.g. phonics)")
    args = parser.parse_args()

    manifest_path = os.path.join(
        ROOT, "src", "content", "voice", f"{args.pack}-voice-manifest.json")
    with open(manifest_path) as fh:
        manifest = json.load(fh)
    lines = manifest["lines"]
    if args.styles:
        wanted = set(args.styles.split(","))
        lines = [l for l in lines if l["style"] in wanted]
    if args.ids:
        wanted_ids = set(args.ids.split(","))
        lines = [l for l in lines if l["id"] in wanted_ids]
    out_dir = os.path.join(ROOT, "public", "assets", "audio", "voice", args.pack)
    os.makedirs(out_dir, exist_ok=True)
    if args.check:
        check_pack(lines, out_dir)
        return

    if args.engine == "voxcpm2":
        render_voxcpm(lines, out_dir, args.only_missing, args.phonics_tempo, args.pack, args.speaker_ref)
    elif args.pack == "emma":
        render_emma(lines, out_dir, args.only_missing)
    else:
        render_orpheus(lines, out_dir, args.only_missing, args.phonics_tempo, args.pack)
    print("done")


if __name__ == "__main__":
    main()
