#!/usr/bin/env python3
"""The bedtime book's illustration recipe: character sheets and story pages from a licence-allowlisted Qwen-Image
stack.

  python3 storybook/tools/story-recipe.py character pippa
      Render four seeds of Pippa's character sheet, a contact sheet and a draft recipe into
      design-source/characters/drafts/.
  python3 storybook/tools/story-recipe.py lock pippa --seed 72 [--force]
      Lock the pick as design-source/characters/locked/pippa.png, with a recipe recording each file's SHA-256.
  python3 storybook/tools/story-recipe.py page pippa-and-the-whispering-moss 4
      Render four seeds of page 4 of that story's page plan, with the cast's locked sheets as reference images,
      plus a contact sheet and a draft recipe, into design-source/pages/<story>/drafts/.
  python3 storybook/tools/story-recipe.py lock-page pippa-and-the-whispering-moss 4 --seed 83 [--force]
      Lock the pick as design-source/pages/<story>/locked/page-04.png, with its recipe.
  python3 storybook/tools/story-recipe.py child kennedi
      Render four seeds of the child's character sheet, from storybook/children/kennedi.json, into
      design-source/children/drafts/. Each seed is a text render (kennedi-render-<seed>.png) and its cleanup on the
      edit model, which takes the pink blush off; the cleanup is the candidate.
  python3 storybook/tools/story-recipe.py lock-child kennedi --seed 72 [--force]
      Lock the pick as design-source/children/locked/kennedi.png, with its text render (kennedi-render.png) and
      its recipe.
  python3 storybook/tools/story-recipe.py friend maya
      Render four seeds of a friend's character sheet, from storybook/friends/maya.json, into
      design-source/friends/drafts/, the same way.
  python3 storybook/tools/story-recipe.py lock-friend maya --seed 72 [--force]
      Lock the pick as design-source/friends/locked/maya.png, with its text render and its recipe.
  python3 storybook/tools/story-recipe.py grownup <id>      (then lock-grownup <id> --seed 72 [--force])
      The same for a child's grown-up, from storybook/grownups/<id>.json. With --touched <picture.png> --note "<what
      changed, who approved it>", lock-grownup locks that finished picture instead, one touched up from the pick, with
      the pick beside it (<id>-source.png).
  python3 storybook/tools/story-recipe.py room home1 bedroom      (then lock-room home1 bedroom --seed 72 [--force])
      The same for an empty room of a made-up house, from storybook/houses/home1.json (or home2.json). lock-room takes
      --touched and --note too.
  python3 storybook/tools/story-recipe.py lock-shared <name> <picture.png> --note "<where from, who approved it>" [--force]
      Keep a finished picture with nobody in it in design-source/shared/, for a family story's shared pages.
  python3 storybook/tools/story-recipe.py reshape-child kennedi     (or reshape-friend maya)
      Draw a person's reshaped sheet, <id>-reshaped-<seed>.png, from their candidate and the numbers in
      children/reshapes/<id>.json (or friends/reshapes/). No ComfyUI needed. While that file exists,
      lock-child and lock-friend lock the reshaped sheet, with the candidate it came from (<id>-source.png). They take
      --touched and --note too, for a picture touched up from the pick, or from the reshaped sheet if there is one.
  python3 storybook/tools/story-recipe.py book-page meeting-pippa kennedi 2
      Render four seeds of page 2 of a personal story, drawn for that child: the child's name and pronouns filled
      in, and the child's, the friends' and the animals' locked sheets as references, into
      design-source/books/<story>/<child>/drafts/.
  python3 storybook/tools/story-recipe.py lock-book-page meeting-pippa kennedi 2 --seed 83 [--force]
      Lock the pick as design-source/books/<story>/<child>/locked/page-02.png, with its recipe. With --touched
      <picture.png> --note "<what changed, who approved it>", lock that finished picture instead, one touched up from
      the pick, with the pick beside it (page-02-source.png), as lock-grownup does.
  python3 storybook/tools/story-recipe.py lock-book-page <story> <child> 4 --drawing <first>.png --drawing <second>.png
      --touched <picture.png> --note "<what changed, who approved it>" [--force]
      Lock a page the story gives in parts: that finished picture, joined by hand from one drawing for each part, in the
      parts' order, with the drawings beside it (page-04-source-1.png, page-04-source-2.png). The seed is read from each
      drawing. What drew it is kept too if <drawing>-recipe.json is beside it and names that picture.
  python3 storybook/tools/story-recipe.py book-page <story> <child> cover     (then lock-book-page ... cover ...)
      The same for the cover of a story that has one of its own, as cover.png.
  python3 storybook/tools/story-recipe.py side-by-side meeting-pippa kennedi --output <new file>.png
      Show each person's approved picture beside the locked pages they are on, as one picture for checking the book by
      eye while it is being made, and print which pages aren't locked yet. No ComfyUI needed.
  python3 storybook/tools/story-recipe.py make-book meeting-pippa kennedi --cover 2 --output <new file>.pdf
      Put the story's locked pages together as one PDF: the title over page 2's picture, then each page's picture
      with its paragraph under it. Without --cover, the title goes over the story's own cover. Needs ReportLab. No
      ComfyUI needed.
  python3 storybook/tools/story-recipe.py selftest
      Check every story's page plan, every child and friend profile and personal story, that no two characters
      share a name, and that every lock rebuilds from its recipe, the current canon, story, profiles, houses and
      locked sheets, that its files match their digests, that every file in a locked folder has one owner, and that every
      model it names is on the licence allowlist. No ComfyUI needed.

`character`, `child`, `friend`, `grownup`, `room`, `page` and `book-page` write their four seeds one at a time: a
ComfyUI lost mid-set keeps the seeds that finished, and running the same command again renders only the missing ones
(for the same recipe and ComfyUI version).

When a child's, friend's or grown-up's sheet is locked again, the finished book pages drawn from the old one stand: its
whole lock is kept in earlier/<its picture's SHA-256>/, beside locked/, until no page uses it. `selftest` checks those
as it does the current ones, and it and `make-book` name each page that is drawn from one. New pages use the current
sheet.

The canon is storybook/canon/moon-berry-forest.json, a snapshot of bedtime_broadcast's WORLD_BIBLE; the stories
in storybook/stories/ are snapshots of its published stories, each with a page plan. A child (storybook/children/)
is the answers a parent gives -- a boy or a girl, an age and a look -- and is never a canon character; a friend
(storybook/friends/) is an invented child in the hero's world, drawn the same way; a personal story
(storybook/personal-stories/) has slots for the child's name and pronouns, and casts at least one friend and one
canon character. A family story is a personal story with "kind": "family": it casts the child and their grown-ups
(storybook/grownups/, and storybook/families/<child>.json for whose home is whose, for a relative if there is one, for
page_skin, the words its pages use for the child's skin when the profile's draw it wrong there, and for page_looks, what
one page says of anyone on it) and nobody else, and a page of it can be a finished picture with nobody in it
(design-source/shared/) instead of one drawn for the child. A personal story's page that can't be drawn in one go may also
have "parts", what each of two or more drawings shows, and the story may have a "cover", written as a page is. This
repository is public, so a family's files live only in a private copy of the storybook (--storybook). Renders need a
running ComfyUI (--server, default http://127.0.0.1:8188) that can see the allowlisted models. Needs Pillow. One operator
on one machine: the tool takes one lock on the storybook folder while it commits, and hardening against
concurrent or adversarial use beyond that is out of scope.
"""
import argparse
import bisect
import contextlib
import ctypes
import errno
import fcntl
import hashlib
import http.client
import io
import json
import os
import re
import shutil
import string
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from itertools import combinations
from math import isqrt
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

STORYBOOK = Path(__file__).resolve().parents[1]
CANON = "canon/moon-berry-forest.json"
DRAFTS, LOCKED = "design-source/characters/drafts", "design-source/characters/locked"
STORIES, PAGES = "stories", "design-source/pages"
STORY_NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
SEEDS = (61, 72, 83, 94)

# Every model the book renders with, by role: its file, where it comes from, its licence and the SHA-256 the Hub
# publishes for it, all verified 2026-10-04 (the local copies matched). A recipe can name only these files. The
# tool can't see which bytes ComfyUI loads under these names; that is the machine's model configuration, and the
# digests are here to check it against.
MODELS = {
    "unet": {"file": "qwen-image-Q8_0.gguf", "source": "city96/Qwen-Image-gguf", "license": "apache-2.0",
             "sha256": "43142b32778dc0568c27395abc6f8291ac53f1de0b98eed919712cf161f248de"},
    "clip": {"file": "qwen_2.5_vl_7b_fp8_scaled.safetensors",
             "source": "Comfy-Org/Qwen-Image_ComfyUI (from Qwen/Qwen2.5-VL-7B-Instruct)", "license": "apache-2.0",
             "sha256": "cb5636d852a0ea6a9075ab1bef496c0db7aef13c02350571e388aea959c5c0b4"},
    "vae": {"file": "qwen_image_vae.safetensors", "source": "Comfy-Org/Qwen-Image_ComfyUI", "license": "apache-2.0",
            "sha256": "a70580f0213e67967ee9c95f05bb400e8fb08307e017a924bf3441223e023d1f"},
    # Pages only: the edit model takes up to three reference images (verified 2026-10-04, local copy matched).
    "edit_unet": {"file": "qwen-image-edit-2511-Q4_K_S.gguf",
                  "source": "unsloth/Qwen-Image-Edit-2511-GGUF (from Qwen/Qwen-Image-Edit-2511)", "license": "apache-2.0",
                  "sha256": "df952ef0d2b46463bd95d9afbb78e045ec5412316f453a7ad5a3d7bcbb111b72"},
    # Page render v2 only: the 4-step distilled LoRA for the edit model (storybook-lightning-pages contract; its
    # licence row is Amendment 2 of storybook-art-terms; Hub digest matched the Dev-Drive copy 2026-10-14).
    "edit_lightning": {"file": "Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors",
                       "source": "lightx2v/Qwen-Image-Edit-2511-Lightning", "license": "apache-2.0",
                       "sha256": "22226e8d05d354bb356627d428809f5afd7819399b077238a2b70a82883a904f"},
}
LOADERS = {"unet": ("UnetLoaderGGUF", "unet_name"), "clip": ("CLIPLoader", "clip_name"), "vae": ("VAELoader", "vae_name"),
           "edit_unet": ("UnetLoaderGGUF", "unet_name"), "edit_lightning": ("LoraLoaderModelOnly", "lora_name")}
SHEET_ROLES, PAGE_ROLES = ("unet", "clip", "vae"), ("edit_unet", "clip", "vae")

# Versions are never edited: a lock must keep rebuilding from its recipe, so a change is a new version.
# v2 (2026-10-04, after the first real renders): "moonlit" drew a moon in 9 of 12 v1 sheets, and Bramble came out
# with four legs and two arms; sheets now stand upright on two hind legs. No prompt names the moon: "no moon" drew
# one in all 8 first v2 renders, and a "moon, night sky" negative prompt swung every colour orange.
SHEET_TEMPLATES = {
    "v1": {
        "style": ("soft storybook watercolor illustration, gentle warm moonlit palette, clean confident outlines, "
                  "cozy picture-book style"),
        "text": ("{style}. A single {build} {species} standing in a relaxed three-quarter view, {base_colors}{garment}"
                 "{props}, {accent}, plain soft cream background, full body, centered, no text"),
    },
    "v2": {
        "style": ("soft storybook watercolor illustration, gentle warm palette, clean confident outlines, "
                  "cozy picture-book style"),
        "text": ("{style}. A single {build} {species} standing upright on two hind legs in a relaxed three-quarter "
                 "view, {base_colors}{garment}{props}, {accent}, plain soft cream background, full body, centered, "
                 "no text"),
    },
}
# ComfyUI's own Qwen-Image defaults (its "Text to Image (Qwen-Image)" blueprint).
RENDERS = {"v1": {"size": 1328, "shift": 3.1, "steps": 20, "cfg": 4.0, "sampler": "euler", "scheduler": "simple"}}
TEMPLATE, RENDER = "v2", "v1"
# A page names its cast by picture number: ComfyUI's encoder puts "Picture 1:", "Picture 2:" before the reference
# images. The times are a closed set, wide enough for the later stories, so they don't force a new version.
PAGE_TEMPLATES = {"v1": {
    "style": SHEET_TEMPLATES["v1"]["style"],
    "text": ("{style}. {cast}, each drawn exactly as in their picture. {scene}. The setting is {place}, in {season}, "
             "{light}. A full-page storybook illustration with no text."),
    "lights": {"morning": "soft early-morning light", "day": "gentle bright daylight",
               "late-afternoon": "warm golden late-afternoon light through the trees", "dusk": "deep amber dusk light",
               "evening": "soft blue evening light", "night": "quiet silver moonlight"},
}}
# v2: the same text and times with the v2 style, so a page's moonlight comes only from its time of day (night).
PAGE_TEMPLATES["v2"] = {**PAGE_TEMPLATES["v1"], "style": SHEET_TEMPLATES["v2"]["style"]}
# v3 (storybook-family-books, 2026-12-26): a family story's pages, in rooms, yards and cars. v2's style, no season, and
# lights that suit a room. Only a family story uses it, and a family story uses nothing else.
PAGE_TEMPLATES["v3"] = {
    "style": PAGE_TEMPLATES["v2"]["style"],
    "text": ("{style}. {cast}, each drawn exactly as in their picture. {scene}. The setting is {place}, {light}. "
             "A full-page storybook illustration with no text."),
    "lights": {"morning": "soft early-morning light", "day": "gentle bright daylight",
               "late-afternoon": "warm golden late-afternoon light", "evening": "soft blue evening light",
               "lamplight": "warm lamplight"}}
# v4 (the same contract's Amendment 2, 2026-12-26): v3, and a page with the child on it says how they look, right after
# its scene. Told only to follow the sheet, the model drew one child's skin too light on most pages.
PAGE_TEMPLATES["v4"] = {
    **PAGE_TEMPLATES["v3"],
    "text": ("{style}. {cast}, each drawn exactly as in their picture. {scene}.{look} The setting is {place}, {light}. "
             "A full-page storybook illustration with no text."),
    "look": " The {drawn_as} from picture {picture} has {skin}, {eyes}, and {hair}, exactly as in picture {picture}."}
# v5 (the same contract's Amendment 5, 2026-12-27): v4, and a page may have its family's own words for anyone on it, a
# grown-up included. Without them it says what v4 says.
PAGE_TEMPLATES["v5"] = {
    **PAGE_TEMPLATES["v4"],
    "own_look": " The {drawn_as} from picture {picture} has {words}, exactly as in picture {picture}."}
FAMILY_TEMPLATES = ("v3", "v4", "v5")
# ComfyUI's "Image Edit (Qwen 2511)" blueprint, except that the page size is the recipe's (an empty latent) rather
# than image1's, and the model is the GGUF; the reference method is the one its note says repackaged files need.
PAGE_RENDERS = {"v1": {"size": 1328, "shift": 3.1, "cfg_norm": 1.0, "reference_method": "index_timestep_zero",
                       "steps": 40, "cfg": 4.0, "sampler": "euler", "scheduler": "simple"}}
# v2 (storybook-lightning-pages, 2026-10-14): v1 with the 4-step Lightning LoRA on the edit model. A v1 page took
# 566-770 s a seed, 40 steps at cfg 4 (two model passes a step); v2 is 4 steps at cfg 1 (one pass). The LoRA is named
# by its role, so the render version alone says which models a page names.
PAGE_RENDERS["v2"] = {**PAGE_RENDERS["v1"], "steps": 4, "cfg": 1.0, "lora": "edit_lightning", "lora_strength": 1.0}
# v3: isolated step-count experiment derived from v1; no LoRA or CFG change, not the default.
PAGE_RENDERS["v3"] = {**PAGE_RENDERS["v1"], "steps": 20}
# Owner-selected visual baseline; faster render versions remain explicit, isolated comparisons.
PAGE_TEMPLATE, PAGE_RENDER = "v2", "v1"
FAMILY_TEMPLATE = "v5"
PAGE_FORMAT_KEYS = ("template_version", "render_version", "template", "settings", "models")


def page_roles(render_version):
    """The models a page render at this version names: the edit model, encoder and VAE, and its LoRA if it has one."""
    lora = PAGE_RENDERS[render_version].get("lora")
    return PAGE_ROLES + ((lora,) if lora else ())
PAGE_KEYS = {"cast", "place", "time", "scene"}
COVER = "cover"     # a personal story's picture for the front of its book, and its name where a page has a number
# A personal story's page may also be in parts, two or more, when it is joined by hand from a drawing of each: who is in
# it, where and doing what. The page itself still says what the finished picture shows, and a part has the page's time.
PARTS, PART_KEYS = "parts", PAGE_KEYS - {"time"}

# A child is the answers a parent gives on the form; the form slice turns the phrases into closed choices. Boy or
# girl, and nothing else: it sets the drawing ("a young girl") and the pronouns in the text. A profile never changes
# the plot.
CHILDREN, PERSONAL = "children", "personal-stories"
CHILD_DRAFTS, CHILD_LOCKED = "design-source/children/drafts", "design-source/children/locked"
BOOKS = "design-source/books"
CHILD_KEYS, LOOK_KEYS = {"name", "child", "age", "appearance", "source"}, {"skin", "hair", "eyes", "outfit", "glasses"}
CHILD_NAME = re.compile(r"[^\W\d_]+(?:[ '-][^\W\d_]+)*")    # letters, joined by single spaces, hyphens or apostrophes
AGES = range(2, 9)
PRONOUNS = {"boy": {"subject": "he", "object": "him", "possessive": "his", "reflexive": "himself"},
            "girl": {"subject": "she", "object": "her", "possessive": "her", "reflexive": "herself"}}
# What a personal story's text, title, places and scenes may fill in; a page's cast names the child as CHILD.
SLOTS = {"name", *PRONOUNS["boy"], *(slot.capitalize() for slot in PRONOUNS["boy"])}
CHILD = "{child}"
# A family story (storybook-family-books contract) also casts the child's two grown-ups, one for each home, and a relative
# if their family has one. Its text may fill in their names, and any of the names in capitals, for shouting.
FAMILY, HOMES, RELATIVE = "family", ("home1", "home2"), "relative"
MEMBERS = (*HOMES, RELATIVE)
PAGE_SKIN = "page_skin"     # a family's own words for the child's skin on its pages, when the sheet's words draw it wrong
PAGE_LOOKS = "page_looks"   # a family's own words for the people on one page: {story: {page number: {who: words}}}
LOOKS_CHILD = "child"       # who the child is there; a grown-up is who they are in the family (MEMBERS)
LOOKS_PAGE = re.compile(rf"[1-9][0-9]?|{COVER}")    # a page as page_looks writes it, so that one page has one name
MEMBER_SLOTS = {f"{{{role}}}": {role, role.upper()} for role in MEMBERS}     # a cast's name for them -> the slots they fill
CHILD_SLOTS = SLOTS | {"NAME"}
FAMILY_SLOTS = CHILD_SLOTS.union(*MEMBER_SLOTS.values())
# Its page is painted for the child, as any page is, or is one of the pictures with nobody in them, by name. Those come
# finished, from anywhere, so no recipe can redraw them: a record keeps their SHA-256 and where they came from.
SHARED, SHARED_KEYS = "design-source/shared", {"shared"}
SHARED_RECORD = {"name", "sha256", "note"}
FAMILY_KEYS, FAMILY_PAGES = {"kind", "source", "title", "text", "pages"}, range(4, 25)
# What a personal story's scene may use instead of names: the page's cast, in order. The picture model mixes two girls
# up when a scene calls them by name, and does so less when it points at their pictures (storybook-picture-scenes
# contract). A scene uses these for its whole cast or not at all.
PICTURES = ("picture1", "picture2", "picture3")
PICTURE_PHRASE = "{drawn_as} from picture {picture}"
PICTURE_OPENING = re.compile(r"\{\s*picture", re.I)    # a picture slot, however it goes on
# Every free-text field of a personal story, and whether it may fill in the child. The plan check reads every one of
# them through slots(), and a book page fills its page fields from this table, so no field reaches a prompt or a page
# without being read: a field that may not fill in the child (the season is the story's) must have no slot at all.
STORY_TEXT = {"title": True, "text": True, "season": False}
PAGE_TEXT = {"place": True, "scene": True}
# A personal story is the input of a render line that costs about 28 minutes a page for each child (story-editions
# contract): its pages are bounded, and what a page says is read against who is cast in it.
PERSONAL_PAGES = range(4, 13)
EDITION_KEYS = {"story", "content_sha256"}
# A made book's page, in points: the square picture as wide as the page, and a band for the words under it (over it on
# the cover). The words are one size for the whole book, the largest that fits.
BOOK_WIDTH, BOOK_HEIGHT = 432, 612                      # 6 by 8.5 inches
BOOK_SIDE, BOOK_EDGE = 34, 18                           # the least space beside the words, and above and below them
BOOK_PAPER, BOOK_INK = (0.992, 0.965, 0.906), (0.24, 0.17, 0.13)
TITLE_TYPE = {"font": "Baloo2-Bold", "sizes": range(44, 12, -1), "leading": 1.1}
WORDS_TYPE = {"font": "Nunito-SemiBold", "sizes": range(18, 12, -1), "leading": 1.4}
FONTS = Path(__file__).resolve().parents[1] / "fonts"    # the tool's own, whichever storybook it works on
# The side-by-side sheet, in pixels: how wide a picture is shown, how many pages go beside an approved picture before the
# row goes on to another line, and the heights of the words over a picture and of a row's name.
SIDE_TILE, SIDE_ACROSS, SIDE_LABEL, SIDE_NAME = 400, 6, 34, 64
# One book, one style: the v2 sheet style. Like every template, a version is never edited.
CHILD_TEMPLATES = {"v1": {
    "style": SHEET_TEMPLATES["v2"]["style"],
    # The look in sentences of its own: listed in one clause, a long hair phrase ran into the eyes ("a small round
    # red hair tie and big round dark eyes").
    "text": ("{style}. A single young {child}, about {age} years old, standing in a relaxed three-quarter view. "
             "{Subject} has {skin}, {eyes}, and {hair}. {Subject} is wearing {outfit}{glasses}. Plain soft cream "
             "background, full body, centered, no text"),
}}
# v2 (Amendment 5, 2026-10-07): the style draws a pink blush that no wording or negative prompt took off, and a page
# copies the cheeks of the sheet it is drawn from. So a v2 sheet is two renders at its seed: v1's text render, then a
# cleanup on the edit model (PAGE_RENDERS[cleanup_render]) with the text render as picture 1. Measured on Kennedi, her
# tone held and the pink went; instructions that named a colour darkened her or turned her face red.
CHILD_TEMPLATES["v2"] = {**CHILD_TEMPLATES["v1"], "cleanup_render": "v1", "cleanup": (
    "Take away the pink blush on the {child}'s cheeks and the pink on {possessive} nose. Keep {possessive} skin "
    "exactly the colour it is, and keep everything else in picture 1 exactly the same.")}
CHILD_TEMPLATE = "v2"
# A friend is an invented child in the hero's world, drawn exactly as a child is (the same profile rules, template and
# render), with a personality and a role -- in many books, or met along the way -- for whoever writes the stories.
# Neither reaches a prompt. A friend is never a hero, and a hero never a friend.
FRIENDS = "friends"
FRIEND_DRAFTS, FRIEND_LOCKED = "design-source/friends/drafts", "design-source/friends/locked"
FRIEND_KEYS, ROLES = CHILD_KEYS | {"personality", "role"}, ("friend", "met")

# A child's grown-ups, for family stories only. Drawn as a friend is, from their own template: one render, with none of
# a child sheet's blush cleanup.
GROWNUPS, FAMILIES = "grownups", "families"
GROWNUP_DRAFTS, GROWNUP_LOCKED = "design-source/grownups/drafts", "design-source/grownups/locked"
GROWNUP_KEYS, DRAWN_AS = {"name", "drawn_as", "appearance", "source"}, {"man": "He", "woman": "She"}
GROWNUP_TEMPLATES = {"v1": {
    "style": SHEET_TEMPLATES["v2"]["style"],
    "text": ("{style}. A single grown-up {drawn_as}, tall with adult proportions, standing in a relaxed three-quarter "
             "view. {Subject} has {skin}, {eyes}, and {hair}. {Subject} is wearing {outfit}{glasses}. Plain soft cream "
             "background, full body, centered, no text"),
}}
GROWNUP_TEMPLATE = "v1"

# The two made-up houses every family's book can use (storybook-houses contract), one for each home a family story has.
# A house is a look that its rooms share, and its rooms, all in words; a yard or a front step is a room too. A room's
# picture is drawn from both, as a grown-up's is from their profile, with nobody in it.
HOUSES = "houses"
ROOM_DRAFTS, ROOM_LOCKED = "design-source/houses/drafts", "design-source/houses/locked"
HOUSE_KEYS = {"look", "rooms"}
ROOM_TEMPLATES = {"v1": {
    "style": SHEET_TEMPLATES["v2"]["style"],
    "text": ("{style}. The setting is {words}, in gentle bright daylight. It belongs to a house with {look}. A wide view "
             "of the whole place, with everything in it clearly painted and with nobody in it. A full-page storybook "
             "illustration with no text."),
}}
ROOM_TEMPLATE = "v1"

# A reshape file changes a person's proportions, which no wording of the prompt did: <folder>/reshapes/<id>.json holds
# the numbers that stretch their picked candidate, in its pixels. The file's existence is what makes their sheet a
# reshaped one.
RESHAPES = "reshapes"
NEVER_RESHAPED = {"grownup": "a grown-up's sheet is never reshaped", "room": "a room's picture is never reshaped"}
# What a recipe records of a touched-up picture, under "touched"; the picture's and drawing's SHA-256 are in files. A
# person's, a room's or a book page's lock may be one; an animal's or a public story page's may not.
TOUCHED_KEYS = {"note", "note_sha256"}
# When a person's picture is replaced and a finished book page was drawn from it, its whole lock is kept beside locked/,
# in a folder named by the picture's SHA-256. Animals and rooms have none.
EARLIER, EARLIER_KINDS = "earlier", ("child", "friend", "grownup")
DIGEST = re.compile(r"[0-9a-f]{64}")
RESHAPE_KEYS, BAND_KEYS = {"seed", "centre", "blend", "bands", "round", "clear"}, {"to", "tall", "wide"}
RESHAPE_SCALES, RESHAPE_BLENDS = range(500, 5001), range(1, 101)      # thousandths; rows either side of a band's edge


class BadReply(Exception):
    """ComfyUI answered with something that isn't the JSON object its API sends (a body cut off mid-reply)."""


# What a ComfyUI that can't be reached, or goes away mid-run, raises: refused or dropped connections, timeouts,
# broken HTTP replies and replies that aren't JSON. Not OSError at large, so a local disk error is never reported
# as a lost server.
LOST_COMFY = (urllib.error.URLError, ConnectionError, TimeoutError, http.client.HTTPException, BadReply)
# The set writer, recorded in every draft recipe it writes. Only a set recorded seed by seed -- each seed's bytes and
# observed runtime checked before and after the seed -- can be resumed. Older writers record less identity and
# start a fresh set. A change to how sets are recorded is a new number.
SET_WRITER = 2
# Keys a recipe gains outside draft_manifest(): the writer, runtime, ComfyUI version and candidates' SHA-256,
# noted at render time, and what `lock` adds.
ADDED_KEYS = {"set_writer", "comfyui_version", "runtime", "candidates", "chosen_seed", "source", "files"}


def added_keys(expected):
    """The keys a recipe of this kind (expected, as the tool builds it) gains at render and lock time: ADDED_KEYS,
    and for a two-stage sheet the SHA-256 of each text render too."""
    return ADDED_KEYS | ({"renders"} if "cleanup" in expected else set())


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def real_folder(rel):
    """STORYBOOK/rel, refused if the way there goes through a symlink: the tool writes only inside the storybook."""
    path = STORYBOOK / rel
    if path.resolve() != path:
        sys.exit(f"{rel} goes through a symlink to {path.resolve()}; the tool writes only into the storybook's "
                 f"real folders")
    return path


def load_canon():
    return json.loads((STORYBOOK / CANON).read_text())


def character(canon, name):
    """The canon character called name (any case), or exit: only canon characters have sheets."""
    found = [c for c in canon["characters"] if c["name"].lower() == str(name).lower()]
    if not found:
        sys.exit(f"{name!r} is not a character in {CANON}: {', '.join(c['name'] for c in canon['characters'])}")
    return found[0]


def sheet_prompt(template, appearance):
    props = appearance["signature_props"]
    listed = props[0] if len(props) == 1 else ", ".join(props[:-1]) + " and " + props[-1] if props else ""
    garment = appearance["signature_garment"]
    return template["text"].format(
        style=template["style"], build=appearance["build"], species=appearance["species"],
        base_colors=appearance["base_colors"], garment=f", wearing a {garment}" if garment else "",
        props=f", with {listed}" if listed else "", accent=appearance["accent_notes"])


def recipe_graph(recipe, seed, prefix):
    """The graph a recipe renders at a seed, built from what the recipe records and nothing else."""
    settings, files = recipe["settings"], {m["role"]: m["file"] for m in recipe["models"]}
    return {
        "1": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": files["unet"]}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": files["clip"], "type": "qwen_image",
                                                     "device": "default"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": files["vae"]}},
        "4": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["1", 0], "shift": settings["shift"]}},
        "5": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": recipe["prompt"]}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": ""}},
        "7": {"class_type": "EmptySD3LatentImage", "inputs": {"width": settings["size"], "height": settings["size"],
                                                               "batch_size": 1}},
        "8": {"class_type": "KSampler", "inputs": {
            "model": ["4", 0], "positive": ["5", 0], "negative": ["6", 0], "latent_image": ["7", 0], "seed": seed,
            "steps": settings["steps"], "cfg": settings["cfg"], "sampler_name": settings["sampler"],
            "scheduler": settings["scheduler"], "denoise": 1.0}},
        "9": {"class_type": "VAEDecode", "inputs": {"samples": ["8", 0], "vae": ["3", 0]}},
        "10": {"class_type": "SaveImage", "inputs": {"images": ["9", 0], "filename_prefix": prefix}},
    }


def draft_manifest(name, template_version, render_version, canon):
    """Everything a character-sheet recipe records about how it renders, built from its inputs alone.

    `character` writes what this returns; `lock` and `selftest` rebuild it from a recipe's inputs and compare
    every key, so a recorded value can't say something its render doesn't, and a canon change fails the locks
    it described.
    """
    appearance = character(canon, name)["appearance"]
    template = SHEET_TEMPLATES[template_version]
    manifest = {"kind": "character-sheet", "name": name, "template_version": template_version,
                "render_version": render_version, "canon": appearance, "template": template,
                "prompt": sheet_prompt(template, appearance), "settings": RENDERS[render_version],
                "models": [{"role": role, **MODELS[role]} for role in ("unet", "clip", "vae")],
                "seeds": list(SEEDS)}
    manifest["graph"] = recipe_graph(manifest, 0, f"storybook/{name}")
    return manifest


def allowlist_problems(manifest):
    """Why a recipe names a model off the licence allowlist, its own or (a two-stage sheet's) its cleanup's."""
    allowed = {m["file"] for m in MODELS.values()}
    cleanup = manifest.get("cleanup") if isinstance(manifest.get("cleanup"), dict) else {}
    models = [*(manifest.get("models") if isinstance(manifest.get("models"), list) else []),
              *(cleanup.get("models") if isinstance(cleanup.get("models"), list) else [])]
    return [f"model {model!r} is not on the licence allowlist" for model in models
            if not isinstance(model, dict) or model.get("file") not in allowed]


def comfy_graph(text):
    """An embedded graph as ComfyUI writes it -- {node id: {"class_type": str, "inputs": {...}}} -- or None when the
    text isn't one. The one place the tool decides that, so nothing reads a node it hasn't checked."""
    try:
        graph = json.loads(text)
    except (ValueError, TypeError):
        return None
    if not isinstance(graph, dict) or not all(
            isinstance(node, dict) and isinstance(node.get("class_type"), str) and isinstance(node.get("inputs"), dict)
            for node in graph.values()):
        return None
    return graph


def comfy_embed(graph, recipe):
    """The graph ComfyUI embeds in the PNG of a job the tool sent as graph. Before it runs a job, ComfyUI writes
    is_changed into each node that has a change check; for LoadImage that is a one-item list holding the SHA-256 of
    the file it loaded, which is a locked sheet uploaded under its own digest. The tool never sends is_changed
    (ComfyUI would use a sent one instead of hashing the file), so this is the one place it is added."""
    digests = {reference_name(reference["sha256"]): reference["sha256"] for reference in recipe.get("references", [])}
    return {node_id: {**node, "is_changed": [digests[node["inputs"]["image"]]]} if node["class_type"] == "LoadImage"
            else node for node_id, node in graph.items()}


def rebuild_problems(png, manifest, expected, seed, build_graph, what):
    """Why png and its recipe are not what the tool rebuilds from the recipe's inputs (expected) at this seed; an
    empty list when they are. build_graph is the graph builder for this kind of recipe; the PNG must embed the graph
    it builds as ComfyUI embeds it (comfy_embed)."""
    return record_problems(manifest, expected, what) + render_problems(png, expected, seed, build_graph)


def record_problems(manifest, expected, what, added=None):
    """Why a recipe doesn't record exactly what the tool records from its inputs (expected), apart from the keys it
    gains at render and lock time (added; added_keys' unless given); an empty list when it does."""
    problems, added = [], added_keys(expected) if added is None else added
    for key in sorted(set(manifest) | set(expected)):
        if key in expected and key not in manifest:
            problems.append(f"it does not record {key}")
        elif key in expected and manifest[key] != expected[key]:
            problems.append(f"its recorded {key} is not what the tool records for {what}")
        elif key not in expected and key not in added:
            problems.append(f"it records {key}, which the tool does not")
    return problems


def render_problems(png, expected, seed, build_graph):
    """Why png is not the render of the recipe expected at this seed: it must embed the graph build_graph builds from
    the recipe, as ComfyUI embeds it (comfy_embed), at the recipe's size. An empty list when it is."""
    problems = []
    try:
        image = Image.open(png)
    except OSError as error:
        return [f"{png.name} is not a readable image ({error})"]
    if "prompt" not in image.info:
        return problems + [f"{png.name} has no embedded graph"]
    if image.size != (expected["settings"]["size"],) * 2:
        problems.append(f"{png.name} is {image.size[0]}x{image.size[1]}, not the recipe's size")
    graph = comfy_graph(image.info["prompt"])
    if graph is None:
        return problems + [f"{png.name}'s embedded graph isn't a ComfyUI graph"]
    nodes = {node["class_type"]: node["inputs"] for node in graph.values()}
    if nodes.get("KSampler", {}).get("seed") != seed:
        problems.append(f"it was rendered at seed {nodes.get('KSampler', {}).get('seed')}, not {seed}")
    if graph != comfy_embed(build_graph(expected, seed, nodes.get("SaveImage", {}).get("filename_prefix")), expected):
        problems.append(f"its embedded graph is not the one its recipe renders at seed {seed}")
    return problems


def embedded_problems(png, manifest, seed, canon):
    """Why png is not the character sheet its recipe describes at this seed; an empty list when it is."""
    problems = allowlist_problems(manifest)
    if (manifest.get("template_version") not in SHEET_TEMPLATES or manifest.get("render_version") not in RENDERS
            or not any(c["name"].lower() == str(manifest.get("name")).lower() for c in canon["characters"])):
        return problems + ["its name, template_version or render_version is not one the tool knows"]
    expected = draft_manifest(manifest["name"], manifest["template_version"], manifest["render_version"], canon)
    return problems + rebuild_problems(png, manifest, expected, seed, recipe_graph, "this character and canon")


def load_story(name):
    """The story called name, from storybook/stories/, or exit."""
    path = STORYBOOK / STORIES / f"{name}.json"
    if not STORY_NAME.fullmatch(str(name)) or not path.is_file():
        known = sorted(p.stem for p in (STORYBOOK / STORIES).glob("*.json")) if (STORYBOOK / STORIES).is_dir() else []
        sys.exit(f"{name!r} is not a story in {STORIES}/: {', '.join(known) or 'none yet'}")
    return json.loads(path.read_text())


def paragraphs(text):
    return [p for p in re.split(r"\n[ \t]*\n", text.strip()) if p.strip()]


def names_in(text, names):
    """The names, of names, that text says as whole words in any case ("Pippa's" says Pippa; "Mayan" doesn't say
    Maya)."""
    return {name for name in names if re.search(rf"(?<!\w){re.escape(name)}(?!\w)", text, re.I)}


def edition_problems(story):
    """Why a personal story's source.edition_of can't stand, or [] when it is absent or sound: it is exactly a
    story and a content_sha256, the story is in STORIES/, that hash is the story's own recorded one, and the
    edition's text holds the story's refrain as many times as the story's text does."""
    source = story["source"] if isinstance(story.get("source"), dict) else {}
    if "edition_of" not in source:
        return []
    edition = source["edition_of"]
    if not (isinstance(edition, dict) and set(edition) == EDITION_KEYS
            and all(isinstance(value, str) for value in edition.values())):
        return [f"its source.edition_of is not exactly {sorted(EDITION_KEYS)}, both text"]
    path = STORYBOOK / STORIES / f"{edition['story']}.json"
    try:
        daily = json.loads(path.read_text()) if STORY_NAME.fullmatch(edition["story"]) else None
    except (OSError, ValueError):
        daily = None
    if not isinstance(daily, dict):
        return [f"it is an edition of {edition['story']!r}, which is not a story in {STORIES}/"]
    daily_source = daily["source"] if isinstance(daily.get("source"), dict) else {}
    if edition["content_sha256"] != daily_source.get("content_sha256"):
        return [f"it is an edition of {edition['story']!r} as it was once: the hash it records is not that story's "
                f"content_sha256 now"]
    refrain, daily_text = daily.get("refrain"), daily.get("text")
    if not (isinstance(refrain, str) and refrain.strip() and isinstance(daily_text, str)):
        return [f"{edition['story']!r}, which it is an edition of, records no refrain to keep"]
    kept, wanted = story["text"].count(refrain), daily_text.count(refrain)
    return [] if kept == wanted else [f"its text holds the refrain {refrain!r} {kept} times, and "
                                      f"{edition['story']!r} holds it {wanted}"]


def is_family(story):
    return story.get("kind") == FAMILY


def book_pages(story):
    """[(number, page)] for every picture in a personal story's book: its cover if it has one of its own, then its pages.
    Whatever goes through a book's pictures goes through these."""
    return ([(COVER, story[COVER])] if COVER in story else []) + list(enumerate(story["pages"], 1))


def has_page(story, number):
    """Whether number, from a recipe or a family's words, is a page of this personal story, or COVER and it has one."""
    return COVER in story if number == COVER else type(number) is int and 1 <= number <= len(story["pages"])


def story_page(story, number):
    return story[COVER] if number == COVER else story["pages"][number - 1]


def page_name(number):
    return "the cover" if number == COVER else f"page {number}"


def page_names(numbers, pages="pages"):
    """These of a book's pages in one phrase: "the cover and pages 2, 4"."""
    inside = [str(number) for number in numbers if number != COVER]
    return " and ".join((["the cover"] if COVER in numbers else []) + ([f"{pages} {', '.join(inside)}"] if inside else []))


def is_shared(page):
    """Whether a page of a story that passed its check is a people-free picture, not one drawn for the child."""
    return "shared" in page


def page_template(story):
    """The template this story's pages are drawn with."""
    return FAMILY_TEMPLATE if is_family(story) else PAGE_TEMPLATE


def template_fits(version, family=False):
    """Whether a recipe's template_version is one a family story's pages can be drawn with, or any other story's."""
    return version in PAGE_TEMPLATES and (version in FAMILY_TEMPLATES) == family


def page_entries(number, page):
    """[(what to call it, its cast, place, time and scene)] for a page that isn't a people-free picture, then for each of
    its parts. The one place a page's parts become something to draw."""
    whole, name = {key: value for key, value in page.items() if key != PARTS}, page_name(number)
    return [(name, whole)] + [(f"{name}'s part {n}", {**part, "time": page["time"]})
                              for n, part in enumerate(page.get(PARTS, []), 1)]


def part_cast_problems(number, page):
    """Why a page's parts don't show everybody on it between them, and nobody else. A cast that isn't a list is the page
    check's to refuse."""
    casts = [page["cast"], *(part["cast"] for part in page[PARTS])]
    if not all(isinstance(cast, list) for cast in casts):
        return []
    whole, *parts = [set(map(str, cast)) for cast in casts]
    left_out, name = whole - set().union(*parts), page_name(number)
    return [f"{name}'s part {n} has {', '.join(sorted(part - whole))}, who is not on the page"
            for n, part in enumerate(parts, 1) if part - whole] + (
                [f"{name} has {', '.join(sorted(left_out))}, who is in none of its parts"] if left_out else [])


def story_problems(story, canon, personal=False, friends=None):
    """Why a story's snapshot and page plan can't be drawn from; an empty list when they can. A personal story
    (personal=True) is checked the same way, and also: every free-text field in STORY_TEXT and PAGE_TEXT is read
    through slots(), and only those the table allows may fill in the child; its cast may name the child as {child}
    and a friend (friends: id -> profile, the roster) by their name; a page whose place or scene fills in the child
    must cast {child}, so the child is never drawn without their sheet; at least one page must; and a book mixes
    children and animals: at least one page casts a friend, and at least one a canon character. A personal story also
    has PERSONAL_PAGES pages; a page's place or scene names nobody the page doesn't cast, its scene names everybody it
    does (the child by a slot, or the whole cast by their PICTURES slots, which no other field and no daily story may
    use), and neither says "moon" (the picture model draws one); a page in parts passes all of this as a whole and part by
    part, and its parts show everybody on it and nobody else; its text has no [cue]; and an edition_of record is true
    (edition_problems). Its cover, if it has one, is checked as a page is, and is not one of its pages. A family story is
    a personal story that casts {child}, {home1}, {home2} and {relative} and nobody else, may fill in all their names,
    has FAMILY_PAGES pages and no season, and mixes in no friend or animal."""
    source = story.get("source") if isinstance(story.get("source"), dict) else {}
    text = story.get("text")
    if not isinstance(text, str) or hashlib.sha256(text.encode()).hexdigest() != source.get("content_sha256"):
        return ["its text does not hash to its recorded content_sha256 (the snapshot was edited)"]
    if personal and "kind" in story and not is_family(story):
        return [f"its kind {story['kind']!r} is not {FAMILY!r}, the only kind a personal story may give"]
    family = personal and is_family(story)
    if family and set(story) - {COVER} != FAMILY_KEYS:
        return [f"it is not exactly {sorted(FAMILY_KEYS)}, as a family story is, with or without a {COVER}"]
    canon_names = [c["name"] for c in canon["characters"]]
    friend_names = [profile["name"] for profile in (friends or {}).values()] if personal else []
    problems, names = [], canon_names + ([CHILD, *friend_names] if personal else [])
    known = f"a character in {CANON}" + (f", {CHILD} or a friend in {FRIENDS}/" if personal else "")
    allowed, lengths = (FAMILY_SLOTS, FAMILY_PAGES) if family else (SLOTS, PERSONAL_PAGES)
    if family:
        names = [CHILD, *MEMBER_SLOTS]
        known = f"one of a family story's {', '.join(names)}"
    elif not isinstance(story.get("season"), str) or not story["season"].strip():
        problems.append("it has no season")
    pages = story.get("pages") if isinstance(story.get("pages"), list) else []
    lights = PAGE_TEMPLATES[page_template(story) if personal else PAGE_TEMPLATE]["lights"]
    if len(pages) != len(paragraphs(text)):
        problems.append(f"it plans {len(pages)} pages for {len(paragraphs(text))} paragraphs; a page plan has one "
                        f"page per paragraph")
    entries = []
    for number, page in book_pages({**story, "pages": pages}) if personal else enumerate(pages, 1):
        if family and isinstance(page, dict) and set(page) == SHARED_KEYS:
            if not (isinstance(page["shared"], str) and STORY_NAME.fullmatch(page["shared"])):
                problems.append(f"{page_name(number)}'s shared {page['shared']!r} is not a picture's name (lowercase words "
                                f"joined by hyphens)")
            continue
        parted = personal and isinstance(page, dict) and PARTS in page
        if not isinstance(page, dict) or set(page) != PAGE_KEYS | ({PARTS} if parted else set()):
            problems.append(f"{page_name(number)} is not exactly {sorted(PAGE_KEYS)}"
                            + (f", or {sorted(SHARED_KEYS)} alone" if family else ""))
            continue
        if parted and not (isinstance(page[PARTS], list) and len(page[PARTS]) > 1 and all(
                isinstance(part, dict) and set(part) == PART_KEYS for part in page[PARTS])):
            problems.append(f"{page_name(number)}'s parts are not two or more, each exactly {sorted(PART_KEYS)}")
            page = {key: page[key] for key in PAGE_KEYS}
        elif parted:
            problems += part_cast_problems(number, page)
        entries += page_entries(number, page)
    for where, page in entries:
        cast = page["cast"]
        if not (isinstance(cast, list) and 1 <= len(cast) <= 3 and len(set(map(str, cast))) == len(cast)):
            problems.append(f"{where}'s cast {cast!r} is not one to three different characters (the edit "
                            f"model takes three references)")
        elif any(name not in names for name in cast):
            problems.append(f"{where}'s cast {cast!r} names someone who is not {known}")
        if not isinstance(page["time"], str) or page["time"] not in lights:
            problems.append(f"{where}'s time {page['time']!r} is not one of {', '.join(lights)}")
        for key, slotted in PAGE_TEXT.items():
            if not isinstance(page[key], str) or not page[key].strip():
                problems.append(f"{where} has no {key}")
            elif personal:
                used, whys = read_field(page[key], f"{where}'s {key}", slotted, key == "scene", allowed)
                problems += whys
                used &= CHILD_SLOTS
                if used and not (isinstance(cast, list) and CHILD in cast):
                    problems.append(f"{where}'s {key} fills in {', '.join(sorted(used))} but its cast has no "
                                    f"{CHILD}, so the child would be drawn without their sheet")
    if not personal:
        fields = [(f"its {key}", story.get(key)) for key in STORY_TEXT]
        fields += [(f"page {number}'s {key}", page.get(key)) for number, page in enumerate(pages, 1)
                   if isinstance(page, dict) for key in PAGE_TEXT]
        problems += [f"{where} points at a picture, and only a personal story's scene may" for where, value in fields
                     if isinstance(value, str) and PICTURE_OPENING.search(value)]
    if personal:
        if not isinstance(story.get("title"), str) or not story["title"].strip():
            problems.append("it has no title")
        for key, slotted in STORY_TEXT.items():
            if isinstance(story.get(key), str):
                problems += read_field(story[key], f"its {key}", slotted, allowed=allowed)[1]
        casts = [set(map(str, page["cast"])) for page in pages
                 if isinstance(page, dict) and isinstance(page.get("cast"), list)]
        if len(pages) not in lengths:
            problems.append(f"it has {len(pages)} pages; a {'family' if family else 'personal'} story has "
                            f"{lengths.start} to {lengths.stop - 1}")
        if isinstance(text, str) and ("[" in text or "]" in text):
            problems.append("its text has a [cue] in square brackets, which would print in the book")
        problems += edition_problems(story)
        for where, page in entries:
            problems += page_cast_problems(where, page, canon_names + friend_names)
        if not any(CHILD in cast for cast in casts):
            problems.append(f"no page's cast has {CHILD}, and the child is the hero")
        # The operator, 2026-10-06: "I do t want there to just a kid and a bunch of animals, we mix it up."
        if not family and not any(cast & set(friend_names) for cast in casts):
            problems.append(f"no page's cast has a friend from {FRIENDS}/, and a book mixes children and animals")
        if not family and not any(cast & set(canon_names) for cast in casts):
            problems.append(f"no page's cast has a character from {CANON}, and a book mixes children and animals")
    return problems


def page_cast_problems(where, page, characters):
    """Why a personal story's page, or a part of one, says more or less than it casts (characters: every friend's and
    animal's name; a grown-up goes by their slots): its place or scene names someone the cast lacks, who would be drawn
    without their sheet; its scene leaves out someone the cast has, who is drawn anyway; or it says "moon". A scene that
    points at the pictures names its cast by their slots, every one of them, and in no other way. Nothing for a page the
    plan check has already refused as malformed."""
    if not (isinstance(page, dict) and set(page) == PAGE_KEYS and isinstance(page["cast"], list)
            and all(isinstance(member, str) for member in page["cast"])
            and all(isinstance(page[key], str) for key in PAGE_TEXT)):
        return []
    problems, cast = [], page["cast"]
    uninvited = names_in(f"{page['place']} {page['scene']}", characters) - set(cast)
    said = set().union(*(slots(page[key], "", FAMILY_SLOTS | set(PICTURES))[0] for key in PAGE_TEXT))
    uninvited |= {member for member, theirs in MEMBER_SLOTS.items() if said & theirs and member not in cast}
    if uninvited:
        problems.append(f"{where}'s place or scene names {', '.join(sorted(uninvited))}, who is not in its "
                        f"cast, so they would be drawn without their sheet")
    used = slots(page["scene"], "", FAMILY_SLOTS | set(PICTURES))[0]
    pictured, named_slots = used & set(PICTURES), used - set(PICTURES)
    if pictured:
        wanted = dict(zip(PICTURES, cast))
        problems += [f"{where}'s scene uses {{{slot}}} but its cast has {len(cast)}"
                     for slot in sorted(pictured - set(wanted))]
        problems += [f"{where}'s cast has {member} but its scene never uses {{{slot}}}, and the picture would "
                     f"draw them anyway" for slot, member in wanted.items() if slot not in pictured]
        if named_slots:
            problems.append(f"{where}'s scene points at the pictures and also fills in "
                            f"{', '.join(sorted(named_slots))}; it uses pictures or names, never both")
        named = names_in(page["scene"], characters) & set(cast)
        if named:
            problems.append(f"{where}'s scene points at the pictures and also names {', '.join(sorted(named))}; "
                            f"it uses pictures or names, never both")
    for member in cast if not pictured else []:
        if member == CHILD and not named_slots & CHILD_SLOTS:
            problems.append(f"{where}'s cast has {CHILD} but its scene fills in no slot for the child")
        elif member != CHILD and not (named_slots & MEMBER_SLOTS[member] if member in MEMBER_SLOTS
                                      else names_in(page["scene"], [member])):
            problems.append(f"{where}'s cast has {member} but its scene never names them, and the picture "
                            f"would draw them anyway")
    problems += [f"{where}'s {key} says 'moon', which makes the picture model draw a moon; a page's light "
                 f"comes from its time" for key in PAGE_TEXT if "moon" in page[key].lower()]
    return problems


def slots(text, where, allowed=SLOTS):
    """({the slots text fills in}, [why its braces aren't all plain slots]). The one place the tool reads a personal
    story's braces: every brace must open or close a slot that is allowed -- no other name, no attribute or index, no
    conversion or format spec, no stray brace, and no escaped brace ({{ or }}), which fill() would turn into a "{name}"
    that reaches the page unfilled."""
    try:
        parts = list(string.Formatter().parse(text))
    except ValueError as error:
        return set(), [f"{where} has a stray brace ({error})"]
    problems = [f"{where} uses {{{field}{'!' + conversion if conversion else ''}{':' + spec if spec else ''}}}, "
                f"which is not one of the slots {', '.join(sorted(allowed))}"
                for _, field, spec, conversion in parts
                if field is not None and (field not in allowed or spec or conversion)]
    if any("{" in literal or "}" in literal for literal, *_ in parts):
        problems.append(f"{where} has an escaped brace ({{{{ or }}}}), which would reach the page unfilled")
    return {field for _, field, *_ in parts if field in allowed}, problems


def read_field(text, where, slotted, pictured=False, allowed=SLOTS):
    """({the slots a personal story's free-text field fills in}, [why it can't be used]): its braces aren't all plain
    slots of the ones allowed, or it fills in the child where it may not (slotted False). Only a pictured field may
    point at the pictures."""
    used, problems = slots(text, where, allowed | set(PICTURES) if pictured else allowed)
    if used and not slotted:
        problems.append(f"{where} fills in {', '.join(sorted(used))}, but it is the story's and never the child's")
    return used, problems


def home_names(friends):
    """{"home1": their name, ...} for the grown-ups among friends (load_family), and {} for a story with none."""
    return {profile["home"]: profile["name"] for profile in friends.values() if "home" in profile}


def fill(text, profile, cast=(), homes=()):
    """text with the child's name and pronouns in its slots, each of cast ([(name, drawn as)], in picture order) in its
    picture slot, and the grown-ups' names (homes, from home_names) in theirs. Only for a text that passed slots(), and
    a profile that passed child_problems."""
    words = PRONOUNS[profile["child"]]
    pictures = {slot: PICTURE_PHRASE.format(drawn_as=drawn_as, picture=picture)
                for picture, (slot, (_, drawn_as)) in enumerate(zip(PICTURES, cast), 1)}
    names = {"name": profile["name"], **dict(homes)}
    shouted = {slot.upper(): name.upper() for slot, name in names.items()}
    return text.format_map({**names, **shouted, **words, **pictures,
                            **{slot.capitalize(): word.capitalize() for slot, word in words.items()}})


def page_or_cover(text):
    """A book page as a command takes it: its number, or COVER."""
    return text if text == COVER else int(text)


def page_number(name, story, number):
    if number == COVER:
        if COVER not in story:
            sys.exit(f"{name} has no {COVER} of its own in its file, so there is none to draw or lock")
    elif not 1 <= number <= len(story["pages"]):
        sys.exit(f"{name} has pages 1 to {len(story['pages'])}; there is no page {number}")
    return number


def page_stem(number):
    return COVER if number == COVER else f"page-{number:02d}"


def page_folder(name, kind):
    return f"{PAGES}/{name}/{kind}"


def page_render_target(args, drafts):
    """Explicit versions are comparison proofs beside drafts; normal generation keeps its existing target."""
    version = args.render_version or PAGE_RENDER
    folder = str(Path(drafts).parent / "comparisons" / version) if args.render_version else drafts
    return version, folder


def report_page_set(args, number, drafts, lock_command):
    print(f"wrote {page_name(number)}'s candidates, contact sheet and recipe to {drafts}")
    if args.render_version:
        print("comparison candidates only; normal drafts and locks were not replaced")
    else:
        print(f"pick a seed, then `{lock_command}`")


def reference_name(digest):
    """The name a locked sheet is uploaded under: its content, so the recipe alone determines the graph."""
    return f"storybook-{digest}.png"


def child_look(template, page, profile, skin):
    """What a page says about how the child in it looks, right after its scene: their skin (skin, the words this page
    uses), and their profile's eyes and hair. Nothing for a page without them, or a template that doesn't say."""
    if "look" not in template or CHILD not in page["cast"]:
        return ""
    look = profile["appearance"]
    return template["look"].format(drawn_as=profile["child"], picture=page["cast"].index(CHILD) + 1, skin=skin,
                                   eyes=look["eyes"], hair=look["hair"])


def looks_name(member):
    """Who a page's cast member is in the family's own words for that page."""
    return LOOKS_CHILD if member == CHILD else member.strip("{}")


def page_look(template, page, cast, profile, skin, looks):
    """What a page says about how the people on it look, right after its scene, in picture order (cast: [(name, drawn
    as)]): for each one its family gives words for on this page (looks: who -> words), those; for the child otherwise,
    child_look's. Nobody else is described. The one place these sentences are put together."""
    said = []
    for picture, (member, (_, drawn_as)) in enumerate(zip(page["cast"], cast), 1):
        who = looks_name(member)
        if who in looks:
            said.append(template["own_look"].format(drawn_as=drawn_as, picture=picture, words=looks[who]))
        elif member == CHILD:
            said.append(child_look(template, page, profile, skin))
    return "".join(said)


def page_prompt(template, story, page, cast, look=""):
    clauses = [f"{name} is the {species} in picture {i}" for i, (name, species) in enumerate(cast, 1)]
    listed = clauses[0] if len(clauses) == 1 else ", ".join(clauses[:-1]) + " and " + clauses[-1]
    return template["text"].format(style=template["style"], cast=listed, scene=page["scene"], place=page["place"],
                                   season=story.get("season"), light=template["lights"][page["time"]], look=look)


def page_graph(recipe, seed, prefix):
    """The edit graph a page recipe renders at a seed, built from what the recipe records and nothing else. The
    cast's sheets are image1 to image3, in cast order, on both the prompt and the empty negative."""
    settings, files = recipe["settings"], {m["role"]: m["file"] for m in recipe["models"]}
    images = {f"image{i}": [str(20 + i), 0] for i in range(1, len(recipe["references"]) + 1)}
    graph = {
        "1": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": files["edit_unet"]}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": files["clip"], "type": "qwen_image",
                                                     "device": "default"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": files["vae"]}},
        "4": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["14", 0] if "lora" in settings else ["1", 0],
                                                                  "shift": settings["shift"]}},
        "5": {"class_type": "CFGNorm", "inputs": {"model": ["4", 0], "strength": settings["cfg_norm"]}},
        "6": {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {
            "clip": ["2", 0], "prompt": recipe["prompt"], "vae": ["3", 0], **images}},
        "7": {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {
            "clip": ["2", 0], "prompt": "", "vae": ["3", 0], **images}},
        "8": {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {
            "conditioning": ["6", 0], "reference_latents_method": settings["reference_method"]}},
        "9": {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {
            "conditioning": ["7", 0], "reference_latents_method": settings["reference_method"]}},
        "10": {"class_type": "EmptySD3LatentImage", "inputs": {"width": settings["size"], "height": settings["size"],
                                                               "batch_size": 1}},
        "11": {"class_type": "KSampler", "inputs": {
            "model": ["5", 0], "positive": ["8", 0], "negative": ["9", 0], "latent_image": ["10", 0], "seed": seed,
            "steps": settings["steps"], "cfg": settings["cfg"], "sampler_name": settings["sampler"],
            "scheduler": settings["scheduler"], "denoise": 1.0}},
        "12": {"class_type": "VAEDecode", "inputs": {"samples": ["11", 0], "vae": ["3", 0]}},
        "13": {"class_type": "SaveImage", "inputs": {"images": ["12", 0], "filename_prefix": prefix}},
    }
    if "lora" in settings:
        # A render version with a LoRA (v2) loads it onto the edit model; every other node is the same as without.
        graph["14"] = {"class_type": "LoraLoaderModelOnly", "inputs": {
            "model": ["1", 0], "lora_name": files[settings["lora"]], "strength_model": settings["lora_strength"]}}
    for i, reference in enumerate(recipe["references"], 1):
        graph[str(20 + i)] = {"class_type": "LoadImage", "inputs": {"image": reference_name(reference["sha256"])}}
    return graph


def page_manifest(name, number, template_version, render_version, story, canon, sheets):
    """Everything a page recipe records about how it renders, built from its inputs alone: the story snapshot and
    its page entry, the canon, and the SHA-256 of each cast member's locked sheet (sheets, by lowercase name).

    `page` writes what this returns; `lock-page` and `selftest` rebuild it and compare every key, so re-locking a
    character, or editing the story or the page entry, fails the page locks drawn from what was there before.
    """
    page = story["pages"][number - 1]
    cast = [(member, character(canon, member)["appearance"]["species"]) for member in page["cast"]]
    template = PAGE_TEMPLATES[template_version]
    manifest = {"kind": "story-page", "story": name, "page": number,
                "story_sha256": story["source"]["content_sha256"], "season": story["season"], "entry": page,
                "cast": [{"name": member, "species": species} for member, species in cast],
                "template_version": template_version, "render_version": render_version, "template": template,
                "prompt": page_prompt(template, story, page, cast), "settings": PAGE_RENDERS[render_version],
                "models": [{"role": role, **MODELS[role]} for role in page_roles(render_version)],
                "references": [{"name": member.lower(), "sha256": sheets.get(member.lower())} for member, _ in cast],
                "seeds": list(SEEDS)}
    manifest["graph"] = page_graph(manifest, 0, f"storybook/{name}/{page_stem(number)}")
    return manifest


def sheet_digests(names):
    """{name: the SHA-256 of their locked sheet now, or None}: the references a page draws on."""
    locked = STORYBOOK / LOCKED
    return {name: sha256(locked / f"{name}.png") if (locked / f"{name}.png").is_file() else None for name in names}


def page_embedded_problems(png, manifest, seed, canon, stories):
    """Why png is not the page its recipe describes at this seed, from the story (stories: name -> a story that
    passes its check) and the cast's current locked sheets; an empty list when it is."""
    problems = allowlist_problems(manifest)
    name, number = manifest.get("story"), manifest.get("page")
    story = stories.get(name) if isinstance(name, str) else None
    if (story is None or type(number) is not int or not 1 <= number <= len(story["pages"])
            or not template_fits(manifest.get("template_version"))
            or manifest.get("render_version") not in PAGE_RENDERS):
        return problems + ["its story, page, template_version or render_version is not one the tool knows"]
    cast = [member.lower() for member in story["pages"][number - 1]["cast"]]
    sheets = sheet_digests(cast)
    problems += [f"{member} has no locked sheet, and this page is drawn from it" for member in cast
                 if sheets[member] is None]
    expected = page_manifest(name, number, manifest["template_version"], manifest["render_version"], story, canon,
                             sheets)
    return problems + rebuild_problems(png, manifest, expected, seed, page_graph,
                                       "this page, its story and the cast's locked sheets")


def page_identity(manifest, name, stem):
    number = manifest.get("page")
    if manifest.get("story") == name and type(number) is int and page_stem(number) == stem:
        return []
    return [f"it is {manifest.get('story')!r} page {number!r}'s recipe under {name}/{stem}"]


# The longest phrase a profile takes: a guard against a pasted paragraph, not against detail. Look phrases rose from
# 200 with amendment 5, since Kennedi's hair, word for word the prompt picked, is 218 characters.
LOOK_PHRASE, PERSONALITY_PHRASE = 240, 200
OWN_LOOK_PHRASE = 600    # everything one page says of one person; the first two real ones are 476 and 534


def phrase_problem(value, what, longest):
    """Why value isn't a phrase -- a non-empty single line of at most longest characters -- or None."""
    if not isinstance(value, str) or not value.strip() or len(value) > longest or value.splitlines() != [value]:
        return f"its {what} is not a non-empty single line of at most {longest} characters"
    return None


def name_problems(name):
    if isinstance(name, str) and len(name) <= 24 and CHILD_NAME.fullmatch(name):
        return []
    return [f"its name {name!r} is not 1-24 letters joined by single spaces, hyphens or apostrophes"]


def look_problems(look):
    """Why a person's appearance can't be drawn from; an empty list when it can."""
    if not isinstance(look, dict) or set(look) != LOOK_KEYS:
        return [f"its appearance is not exactly {sorted(LOOK_KEYS)}"]
    problems = [why for why in (phrase_problem(look[key], key, LOOK_PHRASE) for key in ("skin", "hair", "eyes", "outfit"))
                if why]
    if type(look["glasses"]) is not bool:
        problems.append(f"its glasses {look['glasses']!r} is not true or false")
    return problems


def child_problems(profile):
    """Why a child profile can't be drawn from; an empty list when it can."""
    if not isinstance(profile, dict) or set(profile) != CHILD_KEYS:
        return [f"it is not exactly {sorted(CHILD_KEYS)}"]
    problems = name_problems(profile["name"])
    if not (isinstance(profile["child"], str) and profile["child"] in PRONOUNS):
        problems.append(f"its child {profile['child']!r} is not \"boy\" or \"girl\"")
    if type(profile["age"]) is not int or profile["age"] not in AGES:
        problems.append(f"its age {profile['age']!r} is not a whole number from {AGES[0]} to {AGES[-1]}")
    problems += look_problems(profile["appearance"])
    if not isinstance(profile["source"], str) or not profile["source"].strip():
        problems.append("it has no source")
    return problems


def friend_problems(profile):
    """Why a friend profile can't be drawn from: a child profile's rules, plus a personality phrase and a role; an
    empty list when it can."""
    if not isinstance(profile, dict) or set(profile) != FRIEND_KEYS:
        return [f"it is not exactly {sorted(FRIEND_KEYS)}"]
    problems = child_problems({key: profile[key] for key in CHILD_KEYS})
    problems += [why for why in [phrase_problem(profile["personality"], "personality", PERSONALITY_PHRASE)] if why]
    if not (isinstance(profile["role"], str) and profile["role"] in ROLES):
        problems.append(f"its role {profile['role']!r} is not \"friend\" or \"met\"")
    return problems


def grownup_problems(profile):
    """Why a grown-up's profile can't be drawn from; an empty list when it can."""
    if not isinstance(profile, dict) or set(profile) != GROWNUP_KEYS:
        return [f"it is not exactly {sorted(GROWNUP_KEYS)}"]
    problems = name_problems(profile["name"])
    if not (isinstance(profile["drawn_as"], str) and profile["drawn_as"] in DRAWN_AS):
        problems.append(f"its drawn_as {profile['drawn_as']!r} is not \"man\" or \"woman\"")
    problems += look_problems(profile["appearance"])
    if not isinstance(profile["source"], str) or not profile["source"].strip():
        problems.append("it has no source")
    return problems


# The people the tool draws: the hero and the friends, both from the child template, and a family's grown-ups. Each kind
# has its own profiles, folders and commands, and a command of one kind never takes another's id. A house's rooms are
# drawn and locked on the same path: a room's id is its home and its name (room_id), and its profile its house's look and
# its own words, which house_roster reads and checks.
PEOPLE = {"child": {"folder": CHILDREN, "drafts": CHILD_DRAFTS, "locked": CHILD_LOCKED, "check": child_problems,
                    "templates": CHILD_TEMPLATES, "template": CHILD_TEMPLATE},
          "friend": {"folder": FRIENDS, "drafts": FRIEND_DRAFTS, "locked": FRIEND_LOCKED, "check": friend_problems,
                     "templates": CHILD_TEMPLATES, "template": CHILD_TEMPLATE},
          "grownup": {"folder": GROWNUPS, "drafts": GROWNUP_DRAFTS, "locked": GROWNUP_LOCKED, "check": grownup_problems,
                      "templates": GROWNUP_TEMPLATES, "template": GROWNUP_TEMPLATE},
          "room": {"folder": HOUSES, "drafts": ROOM_DRAFTS, "locked": ROOM_LOCKED,
                   "templates": ROOM_TEMPLATES, "template": ROOM_TEMPLATE}}


def load_person(kind, person_id):
    """The child or friend (kind) whose profile is storybook/<its folder>/<person_id>.json, or exit; a profile that
    fails its check exits too, so nothing is drawn from it."""
    folder = PEOPLE[kind]["folder"]
    path = STORYBOOK / folder / f"{person_id}.json"
    if not STORY_NAME.fullmatch(str(person_id)) or not path.is_file():
        known = sorted(p.stem for p in (STORYBOOK / folder).glob("*.json")) if (STORYBOOK / folder).is_dir() else []
        sys.exit(f"{person_id!r} is not a {kind} in {folder}/: {', '.join(known) or 'none yet'}")
    profile = json.loads(path.read_text())
    problems = PEOPLE[kind]["check"](profile)
    if problems:
        sys.exit(f"{folder}/{person_id}.json can't be drawn from: " + "; ".join(problems))
    return profile


def load_child(child_id):
    return load_person("child", child_id)


def friend_roster(canon):
    """([(path, why)], {id: profile}) for the friends: each must pass its check, and no two characters may share a
    name, without regard to case -- a cast names characters by name, so a name means one character. A friend that
    fails either is left out of the roster."""
    problems, friends = sound_files(STORYBOOK / FRIENDS, friend_problems)
    taken = {c["name"].lower(): f"the canon character {c['name']}" for c in canon["characters"]}
    for friend_id in sorted(friends):
        name = friends[friend_id]["name"]
        if name.lower() in taken:
            problems.append((STORYBOOK / FRIENDS / f"{friend_id}.json",
                             f"its name {name!r} is also the name of {taken[name.lower()]}"))
            del friends[friend_id]
        else:
            taken[name.lower()] = f"the friend {friend_id}"
    return problems, friends


def load_friends(canon):
    """{id: profile} for every friend, or exit: a book draws on the roster only when all of it is sound."""
    problems, friends = friend_roster(canon)
    if problems:
        sys.exit("the friends can't be drawn from (run `selftest`): "
                 + "; ".join(f"{path.relative_to(STORYBOOK)}: {why}" for path, why in problems))
    return friends


def family_problems(family, profile, grownups):
    """Why a families/ file can't say who this child's (profile) grown-ups are, from the grown-ups who pass their check
    (id -> profile); an empty list when it can. One name in a book means one person."""
    if not isinstance(family, dict) or set(family) - {PAGE_SKIN, PAGE_LOOKS} not in (set(HOMES), set(MEMBERS)):
        return [f"it is not exactly {sorted(HOMES)}, with {RELATIVE!r} if there is one, {PAGE_SKIN!r} if its pages have "
                f"their own words for the child's skin, and {PAGE_LOOKS!r} if a page has its own for the people on it"]
    roles = [role for role in MEMBERS if role in family]
    problems = [f"its {role} {family[role]!r} is not a grown-up in {GROWNUPS}/ who passes their check"
                for role in roles if not (isinstance(family[role], str) and family[role] in grownups)]
    if problems:
        return problems
    twice = [f"it gives {family[one]!r} for both {one} and {other}" for one, other in combinations(roles, 2)
             if family[one] == family[other]]
    if twice:
        return twice
    names = [grownups[family[role]]["name"] for role in roles]
    if len({name.casefold() for name in names}) < len(names):
        problems.append("Please choose a different name for each grown-up so your child can easily follow the story.")
    problems += [f"a grown-up is called {name}, as the child is" for name in names
                 if name.casefold() == profile["name"].casefold()]
    skin_problem = phrase_problem(family[PAGE_SKIN], PAGE_SKIN, LOOK_PHRASE) if PAGE_SKIN in family else None
    return (problems + ([skin_problem] if skin_problem else [])
            + (page_looks_problems(family[PAGE_LOOKS], {LOOKS_CHILD, *roles}) if PAGE_LOOKS in family else []))


def looks_page(number):
    """What a message about a family's words calls a page of theirs."""
    return COVER if number == COVER else f"page {number}"


def page_looks_problems(looks, people):
    """Why a family's page_looks isn't words for people it has (people) on numbered pages of named stories; an empty list
    when it is. Whether a page is there, and who is on it, is the story's to say (page_looks_clash)."""
    if not isinstance(looks, dict) or not looks:
        return [f"its {PAGE_LOOKS} is not {{story: {{page number: {{who: words}}}}}}"]
    problems = []
    for name, pages in looks.items():
        if not STORY_NAME.fullmatch(name) or not isinstance(pages, dict) or not pages:
            problems.append(f"its {PAGE_LOOKS} for {name!r} are not {{page number: {{who: words}}}} under a story's name")
            continue
        for number, page in pages.items():
            where = f"{PAGE_LOOKS} for {name} {looks_page(number)}"
            if not LOOKS_PAGE.fullmatch(number) or not isinstance(page, dict) or not page:
                problems.append(f"its {where} are not {{who: words}} under a plain page number, like \"7\", or \"{COVER}\"")
                continue
            for who, words in page.items():
                if who not in people:
                    problems.append(f"its {where} describe {who!r}, who is not one of {', '.join(sorted(people))}")
                elif why := phrase_problem(words, f"{where}, {who}", OWN_LOOK_PHRASE):
                    problems.append(why)
                elif "{" in words or "}" in words:
                    problems.append(f"its {where}, {who} have a brace, which would reach the page as it is")
    return problems


def page_looks_clash(name, story, words):
    """Why a family's words (family_roster's) for this story's pages would do nothing: the story has no such page, it is
    a people-free picture, or that person isn't on it. An empty list when every one of them is used."""
    problems = []
    for number, looks in words.get(PAGE_LOOKS, {}).get(name, {}).items():
        where, number = f"its {PAGE_LOOKS} for {name} {looks_page(number)}", page_or_cover(number)
        if not has_page(story, number):
            problems.append(f"{where} are for no {COVER}; {name} has none of its own" if number == COVER
                            else f"{where} are for no page; {name} has {len(story['pages'])}")
        elif is_shared(story_page(story, number)):
            problems.append(f"{where} are for a people-free picture")
        else:
            cast = set(map(looks_name, story_page(story, number)["cast"]))
            problems += [f"{where} describe {who!r}, who is not on it" for who in looks if who not in cast]
    return problems


def family_roster(profiles):
    """([(path, why)], {child id: their family}, {id: profile} of the grown-ups who pass their check) for every
    families/ file. A family is two things: what a family story draws on in place of the friends, {id: profile} of its
    two grown-ups and its relative if it has one, each profile with who they are (home1, home2, relative) as its home;
    and its own words for its pages, {PAGE_SKIN: ..., PAGE_LOOKS: ...} with the ones it gives."""
    grownup_whys, grownups = sound_files(STORYBOOK / GROWNUPS, grownup_problems)
    problems, files = sound_files(STORYBOOK / FAMILIES, lambda family: [])
    families = {}
    for child_id, family in files.items():
        whys = (family_problems(family, profiles[child_id], grownups) if child_id in profiles
                else [f"there is no child {child_id!r} in {CHILDREN}/ who passes their check"])
        problems += [(STORYBOOK / FAMILIES / f"{child_id}.json", why) for why in whys]
        if not whys:
            families[child_id] = ({family[role]: {**grownups[family[role]], "home": role}
                                   for role in MEMBERS if role in family},
                                  {key: family[key] for key in (PAGE_SKIN, PAGE_LOOKS) if key in family})
    return grownup_whys + problems, families, grownups


def load_family(child_id, profile):
    """This child's family (family_roster: its grown-ups, and its own words for its pages), or exit."""
    path = STORYBOOK / FAMILIES / f"{child_id}.json"
    problems, families, _ = family_roster({child_id: profile})
    if child_id not in families:
        # A grown-up's own problems are the reason a family file can't use them.
        whys = [f"{found.relative_to(STORYBOOK)}: {why}" for found, why in problems
                if found == path or found.parent.name == GROWNUPS]
        if not path.is_file():
            whys = [f"there is no such file; it gives a grown-up's id for each of {' and '.join(HOMES)}"]
        sys.exit(f"{FAMILIES}/{child_id}.json can't say who {child_id}'s grown-ups are: {'; '.join(whys)}")
    return families[child_id]


def house_problems(house):
    """Why a houses/ file can't be drawn from; an empty list when it can. The same house is for every family, so its
    words fill in nothing."""
    if not isinstance(house, dict) or set(house) != HOUSE_KEYS:
        return [f"it is not exactly {sorted(HOUSE_KEYS)}"]
    if not isinstance(house["rooms"], dict):
        return ["its rooms are not names, each with its words"]
    problems = [f"its room {room!r} is not a name the tool takes (lowercase words joined by hyphens)"
                for room in house["rooms"] if not STORY_NAME.fullmatch(room)]
    for what, words in [("look", house["look"]), *((f"room {room}", words) for room, words in house["rooms"].items())]:
        if not isinstance(words, str) or not words.strip():
            problems.append(f"its {what} has no words")
        elif slots(words, what, set())[1]:
            problems.append(f"its {what} has a brace, and a house is for every family, so its words fill in nothing")
        elif "moon" in words.lower():
            problems.append(f"its {what} says 'moon', which makes the picture model draw a moon")
    return problems


def room_id(home, room):
    return f"{home}-{room}"


def house_roster():
    """([(path, why)], {room id: its profile}) for the houses: each home's file must pass its check, and houses/ holds
    nothing else. A house that fails has no rooms in the roster."""
    folder, files = STORYBOOK / HOUSES, [f"{home}.json" for home in HOMES]
    others = [(entry, f"is not a house; {HOUSES}/ holds only {' and '.join(files)}")
              for entry in (sorted(folder.iterdir()) if folder.is_dir() else []) if entry.name not in files]
    problems, houses = sound_files(folder, house_problems)
    return (others + problems,
            {room_id(home, room): {"look": houses[home]["look"], "words": words}
             for home in HOMES if home in houses for room, words in houses[home]["rooms"].items()})


def load_room(home, room):
    """(this room's id, its profile), or exit: nothing is drawn from a house that fails its check."""
    file, (problems, rooms) = f"{HOUSES}/{home}.json", house_roster()
    if not (STORYBOOK / file).is_file():
        sys.exit(f"there is no {file}; it says what {home} looks like and which rooms it has")
    whys = [why for path, why in problems if path == STORYBOOK / file]
    if whys:
        sys.exit(f"{file} can't be drawn from: " + "; ".join(whys))
    if room_id(home, room) not in rooms:
        known = sorted(name.removeprefix(room_id(home, "")) for name in rooms if name.startswith(room_id(home, "")))
        sys.exit(f"{room!r} is not a room in {file}: {', '.join(known) or 'none yet'}")
    return room_id(home, room), rooms[room_id(home, room)]


def room_prompt(template, profile):
    return template["text"].format(style=template["style"], words=profile["words"], look=profile["look"])


def grownup_prompt(template, profile):
    look = profile["appearance"]
    return template["text"].format(style=template["style"], drawn_as=profile["drawn_as"],
                                   Subject=DRAWN_AS[profile["drawn_as"]], skin=look["skin"], hair=look["hair"],
                                   eyes=look["eyes"], outfit=look["outfit"],
                                   glasses=", and round glasses" if look["glasses"] else "")


def child_prompt(template, profile):
    look = profile["appearance"]
    return template["text"].format(style=template["style"], child=profile["child"], age=profile["age"],
                                   Subject=PRONOUNS[profile["child"]]["subject"].capitalize(), skin=look["skin"],
                                   hair=look["hair"], eyes=look["eyes"], outfit=look["outfit"],
                                   glasses=", and round glasses" if look["glasses"] else "")


def person_manifest(kind, person_id, template_version, render_version, profile):
    """Everything a person's or a room's (kind) sheet recipe records about how it renders, built from its inputs
    alone (draft_manifest's pattern): editing the profile fails the sheet's lock. A template with a cleanup (v2 on)
    makes a two-stage sheet, and its recipe records the cleanup too: the prompt, settings and models of the edit job
    that takes each text render to its candidate."""
    template = PEOPLE[kind]["templates"][template_version]
    prompt = {"grownup": grownup_prompt, "room": room_prompt}.get(kind, child_prompt)
    manifest = {"kind": f"{kind}-sheet", kind: person_id, "template_version": template_version,
                "render_version": render_version, "profile": profile, "template": template,
                "prompt": prompt(template, profile), "settings": RENDERS[render_version],
                "models": [{"role": role, **MODELS[role]} for role in SHEET_ROLES], "seeds": list(SEEDS)}
    if "cleanup" in template:
        manifest["cleanup"] = {
            "prompt": template["cleanup"].format(child=profile["child"],
                                                 possessive=PRONOUNS[profile["child"]]["possessive"]),
            "render_version": template["cleanup_render"], "settings": PAGE_RENDERS[template["cleanup_render"]],
            "models": [{"role": role, **MODELS[role]} for role in page_roles(template["cleanup_render"])]}
    manifest["graph"] = recipe_graph(manifest, 0, f"storybook/{PEOPLE[kind]['folder']}/{person_id}")
    return manifest


def reshape_problems(reshape):
    """Why a reshape file can't be drawn from; an empty list when it can. Whole numbers only: true and 1.0 are not."""
    if not isinstance(reshape, dict) or set(reshape) != RESHAPE_KEYS:
        return [f"it is not exactly {sorted(RESHAPE_KEYS)}"]
    size, whole, problems = RENDERS[RENDER]["size"], lambda value: type(value) is int, []
    if not whole(reshape["seed"]) or reshape["seed"] not in SEEDS:
        problems.append(f"its seed {reshape['seed']!r} is not one of the rendered seeds {list(SEEDS)}")
    if not whole(reshape["centre"]) or not 0 <= reshape["centre"] < size:
        problems.append(f"its centre {reshape['centre']!r} is not a column of the picture, 0 to {size - 1}")
    if not whole(reshape["blend"]) or reshape["blend"] not in RESHAPE_BLENDS:
        problems.append(f"its blend {reshape['blend']!r} is not a whole number from {RESHAPE_BLENDS[0]} to "
                        f"{RESHAPE_BLENDS[-1]}")
    bands = reshape["bands"]
    if not isinstance(bands, list) or not all(
            isinstance(band, dict) and set(band) == BAND_KEYS and all(map(whole, band.values())) for band in bands):
        problems.append(f"its bands are not a list of {sorted(BAND_KEYS)}, all whole numbers")
    else:
        ends = [0] + [band["to"] for band in bands]
        if any(end <= start for start, end in zip(ends, ends[1:])) or ends[-1] != size:
            problems.append(f"its bands do not run down the picture in order and end at row {size}")
        if any(band[key] not in RESHAPE_SCALES for band in bands for key in ("tall", "wide")):
            problems.append(f"its bands' scales are not all from {RESHAPE_SCALES[0]} to {RESHAPE_SCALES[-1]} thousandths")

    def fours(key):
        return isinstance(reshape[key], list) and all(
            isinstance(four, list) and len(four) == 4 and all(map(whole, four)) for four in reshape[key])
    if not fours("round") or not all(
            radius >= 1 and all(radius + ease <= at < size - radius - ease for at in (x, y))
            for x, y, radius, ease in reshape["round"]):
        problems.append("its round is not a list of [x, y, radius, ease] circles that stay, with their ease, inside "
                        "the picture")
    if not fours("clear") or not all(1 <= x0 < x1 < size and 0 <= y0 < y1 <= size
                                     for x0, y0, x1, y1 in reshape["clear"]):
        problems.append("its clear is not a list of [x0, y0, x1, y1] boxes with a pixel to spare on each side")
    if not problems and not all(circle_held(reshape, circle, size) for circle in reshape["round"]):
        problems.append("its round has a circle whose ease is too narrow to hold it once the bands stretch it, so it "
                        "would come out oval")
    return problems


def reshape_files(kind):
    """([(path, why)], {id: reshape}) for every child's or friend's (kind) reshape file: each must pass its check and
    belong to someone with a profile."""
    folder = STORYBOOK / PEOPLE[kind]["folder"]
    problems, reshapes = sound_files(folder / RESHAPES, reshape_problems)
    for person_id in sorted(reshapes):
        if kind in NEVER_RESHAPED or not (folder / f"{person_id}.json").is_file():
            problems.append((folder / RESHAPES / f"{person_id}.json",
                             NEVER_RESHAPED.get(kind, f"there is no {kind} {person_id!r} to reshape")))
            del reshapes[person_id]
    return problems, reshapes


def load_reshape(kind, person_id):
    """This person's reshape, None when they have no reshape file, or exit when it can't be drawn from."""
    problems, reshapes = reshape_files(kind)
    whys = [why for path, why in problems if path.stem == person_id]
    if whys:
        sys.exit(f"{PEOPLE[kind]['folder']}/{RESHAPES}/{person_id}.json can't be drawn from: " + "; ".join(whys))
    return reshapes.get(person_id)


def eased_scales(bands, key, blend):
    """The bands' scale (key) for each row of the picture, averaged over blend rows either side, so one band eases into
    the next."""
    rows, top = [], 0
    for band in bands:
        rows += [band[key]] * (band["to"] - top)
        top = band["to"]
    padded, window = [rows[0]] * blend + rows + [rows[-1]] * blend, 2 * blend + 1
    total, eased = sum(padded[:window]), []
    for row in range(len(rows)):
        eased.append(total // window)
        if row + window < len(padded):
            total += padded[row + window] - padded[row]
    return eased


def row_tops(tall):
    """Where each source row starts, and where the last one ends, in thousandths of a stretched row."""
    tops = [0]
    for scale in tall:
        tops.append(tops[-1] + scale)
    return tops


def circle_held(reshape, circle, size):
    """Whether every pixel of circle, where the bands would put it, lies within the reach reshape_sheet corrects around
    it (outer there). One outside keeps the bands' stretch, and the circle comes out oval."""
    cx, cy, radius, ease = circle
    tall, wide = (eased_scales(reshape["bands"], key, reshape["blend"]) for key in ("tall", "wide"))
    tops = row_tops(tall)
    outer = (radius + ease) * 1000 * size // tops[-1]
    across = lambda x, row: (2 * x + 1 - 2 * reshape["centre"]) * wide[row]        # from the centre, in half-thousandths
    middle = lambda row: 2 * tops[row] + tall[row]
    for row in range(cy - radius, cy + radius + 1):
        half = isqrt(radius ** 2 - (row - cy) ** 2)
        for x in (cx - half, cx + half):
            away = (across(x, row) - across(cx, cy)) ** 2 + (middle(row) - middle(cy)) ** 2
            if away * size ** 2 > (2 * outer * tops[-1]) ** 2:
                return False
    return True


def clear_marks(image, boxes):
    """image with each box filled, row by row, from the pixel on its left to the pixel on its right."""
    image = image.copy()
    pixels = image.load()
    for x0, y0, x1, y1 in boxes:
        steps = x1 - x0 + 1
        for y in range(y0, y1):
            left, right = pixels[x0 - 1, y], pixels[x1, y]
            for step in range(1, steps):
                pixels[x0 + step - 1, y] = tuple((a * (steps - step) + b * step + steps // 2) // steps
                                                 for a, b in zip(left, right))
    return image


def reshape_sheet(image, reshape):
    """image, a square sheet, with its proportions changed by reshape: its marks cleared, each band of rows scaled, its
    round circles kept in shape, and the whole fitted back to the same square. Every step is whole-number arithmetic on
    decoded pixels -- positions are in 1/unit of a pixel, scales in thousandths -- so the same picture and numbers give
    the same pixels on any machine, and a lock is checked by drawing it again."""
    size, unit, centre = image.width, 1 << 12, reshape["centre"]
    source = clear_marks(image.convert("RGB"), reshape["clear"])
    tall, wide = (eased_scales(reshape["bands"], key, reshape["blend"]) for key in ("tall", "wide"))
    tops = row_tops(tall)
    total = tops[-1]
    inside = lambda at: max(0, min(at, (size - 1) * unit - 1))      # a pixel and its next one are both in the picture

    def source_row(y):
        """The source row under output row y's middle, and that middle's height in the source."""
        at = (2 * y + 1) * total // (2 * size)
        row = bisect.bisect_right(tops, at) - 1
        return row, row * unit + (at - tops[row]) * unit // tall[row]

    def source_across(x, scale):
        return centre * unit + (2 * x + 1 - size) * total * unit // (2 * size * scale)

    data, stride, out = source.tobytes(), size * 3, bytearray()
    for y in range(size):
        row, down = source_row(y)
        above, part = divmod(inside(down - unit // 2), unit)
        line = [a * (unit - part) + b * part for a, b in zip(data[above * stride:(above + 1) * stride],
                                                             data[(above + 1) * stride:(above + 2) * stride])]
        for x in range(size):
            left, part = divmod(inside(source_across(x, wide[row]) - unit // 2), unit)
            left, rest = left * 3, unit - part
            out += bytes(((line[left] * rest + line[left + 3] * part + (1 << 23)) >> 24,
                          (line[left + 1] * rest + line[left + 4] * part + (1 << 23)) >> 24,
                          (line[left + 2] * rest + line[left + 5] * part + (1 << 23)) >> 24))
    drawn = Image.frombytes("RGB", (size, size), bytes(out))
    pixels, to = source.load(), drawn.load()
    for cx, cy, radius, ease in reshape["round"]:
        # Inside the circle, a pixel is read at the sheet's own even scale around the circle's middle; across the ease
        # it goes back, step by step, to where the bands read it.
        mid_x = size * unit // 2 + (2 * cx + 1 - 2 * centre) * (wide[cy] * unit * size // total) // 2
        mid_y = (tops[cy] * 2 + tall[cy]) * size * unit // (2 * total)
        inner, outer = (reach * 1000 * size // total for reach in (radius, radius + ease))
        for y in range(max(0, mid_y // unit - outer - 1), min(size, mid_y // unit + outer + 2)):
            row, down = source_row(y)
            for x in range(max(0, mid_x // unit - outer - 1), min(size, mid_x // unit + outer + 2)):
                dx, dy = (2 * x + 1) * unit // 2 - mid_x, (2 * y + 1) * unit // 2 - mid_y
                away = isqrt(dx * dx + dy * dy)
                if away >= outer * unit:
                    continue
                even = unit if away <= inner * unit else (outer * unit - away) // (outer - inner)
                even_x = (2 * cx + 1) * unit // 2 + dx * total // (1000 * size)
                even_y = (2 * cy + 1) * unit // 2 + dy * total // (1000 * size)
                left, px = divmod(inside((even_x * even + source_across(x, wide[row]) * (unit - even)) // unit
                                         - unit // 2), unit)
                above, py = divmod(inside((even_y * even + down * (unit - even)) // unit - unit // 2), unit)
                corners = zip(pixels[left, above], pixels[left + 1, above], pixels[left, above + 1],
                              pixels[left + 1, above + 1])
                to[x, y] = tuple(((a * (unit - px) + b * px) * (unit - py) + (c * (unit - px) + d * px) * py
                                  + (1 << 23)) >> 24 for a, b, c, d in corners)
    return drawn


def redraw_problems(png, source, reshape):
    """Why png is not, pixel for pixel, what reshape draws from source; an empty list when it is."""
    images = []
    for path in (source, png):
        try:
            with Image.open(path) as image:
                image.load()
                images.append(image.copy())
        except (OSError, SyntaxError, ValueError) as error:
            return [f"{path.name} is not a readable image ({type(error).__name__})"]
    size = RENDERS[RENDER]["size"]
    if images[0].size != (size, size):
        return [f"{source.name} is not {size}x{size}, so it can't be reshaped"]
    if (images[1].mode, images[1].size) != ("RGB", (size, size)) or (
            images[1].tobytes() != reshape_sheet(images[0], reshape).tobytes()):
        return [f"{png.name} is not what the reshape file draws from {source.name}"]
    return []


def touched_record(note):
    """What a recipe records of a touched-up picture: the note, and its SHA-256 so a later change to it shows."""
    return {"note": note, "note_sha256": hashlib.sha256(note.encode("utf-8", "surrogatepass")).hexdigest()}


def pixels_changed(drawing, picture, reshape=None):
    """(how many pixels differ, how many there are) between two pictures of one size, given as their bytes. With a
    reshape, picture is compared with what the reshape draws from drawing."""
    with Image.open(io.BytesIO(drawing)) as one, Image.open(io.BytesIO(picture)) as two:
        before = reshape_sheet(one, reshape) if reshape else one
        red, green, blue = ImageChops.difference(before.convert("RGB"), two.convert("RGB")).split()
    most = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    return sum(most.histogram()[1:]), most.width * most.height


def touched_problems(png, source, touched, reshape=None):
    """Why png is not a picture touched up from the drawing source, or from what reshape draws from it, with this record
    (touched); an empty list when it is. How it was touched up can't be redrawn: the record and the lock's digests say
    it is the one that was approved."""
    if not isinstance(touched, dict) or set(touched) != TOUCHED_KEYS or (
            not isinstance(touched["note"], str) or not touched["note"].strip()):
        return [f"its record of the touch-up is not exactly {', '.join(sorted(TOUCHED_KEYS))}"]
    problems = [] if touched == touched_record(touched["note"]) else ["its note has changed since it was locked"]
    drawing, picture = source.read_bytes(), png.read_bytes()
    unusable = [f"{path.name}: {why}" for path, data in ((source, drawing), (png, picture))
                for why in picture_problems(data)]
    if not unusable and not pixels_changed(drawing, picture, reshape)[0]:
        problems.append(f"{png.name} is {'what the reshape file draws' if reshape else 'the drawing'}, pixel for pixel; "
                        f"nothing in it is touched up")
    return problems + unusable


def draft_reshaped(stem, seed):
    """A person's reshaped sheet, drawn from the candidate at seed, among the drafts."""
    return f"{stem}-reshaped-{seed}.png"


def locked_source(stem, part=None):
    """The candidate a reshaped or touched-up picture was made from, in its lock beside <stem>.png; or the drawing of this
    part of a joined page."""
    return f"{stem}-source.png" if part is None else f"{stem}-source-{part}.png"


def drawing_records(manifest):
    """What a book page's recipe records of each drawing the page was made from: itself, or for a joined page a record for
    each part. Nothing when its parts aren't that."""
    if PARTS not in manifest:
        return [manifest]
    parts = manifest[PARTS]
    return parts if isinstance(parts, list) and all(isinstance(part, dict) for part in parts) else []


def page_sources(manifest, stem):
    """The drawings a book page's lock keeps beside <stem>.png: each part's for a joined page, the pick for a touched-up
    one, and none for a plain one."""
    if PARTS in manifest:
        return [locked_source(stem, part) for part in range(1, len(drawing_records(manifest)) + 1)]
    return [locked_source(stem)] if "touched" in manifest else []


def drawing_job(data):
    """(the seed, the names of the pictures it was given) from the job saved inside a drawing that opens (its bytes), or
    (None, none) when there is no such job."""
    with Image.open(io.BytesIO(data)) as image:
        nodes = [(node["class_type"], node["inputs"]) for node in (comfy_graph(image.info.get("prompt")) or {}).values()]
    seeds = [inputs.get("seed") for kind, inputs in nodes if kind == "KSampler"]
    if len(seeds) != 1 or type(seeds[0]) is not int:
        return None, set()
    return seeds[0], {str(inputs.get("image")) for kind, inputs in nodes if kind == "LoadImage"}


def drawn_by(path, data):
    """The record of the program that drew the drawing at path (data: its bytes), from the recipe file beside it when that
    names this exact picture, or None. It is information: nothing can check it, on any page."""
    try:
        beside = json.loads(path.with_name(f"{path.stem}-recipe.json").read_text())
    except (OSError, ValueError):
        return None
    named = isinstance(beside, dict) and beside.get("picture_sha256") == hashlib.sha256(data).hexdigest()
    return beside.get("runtime") or None if named else None


def locked_drawing(png, manifest, candidate, seed):
    """(the drawing locked beside a reshaped or touched-up picture (png), or None when it isn't on disk, why it isn't the
    candidate of that name that png's recipe records for this seed)."""
    drawing = png.with_name(locked_source(png.stem))
    if not drawing.is_file():
        return None, [f"{drawing.name} is not on disk, and {png.name} is drawn from it"]
    candidates = manifest.get("candidates") if isinstance(manifest.get("candidates"), dict) else {}
    return drawing, ([] if candidates.get(candidate) == sha256(drawing)
                     else [f"{drawing.name} is not the candidate its recipe records for seed {seed}"])


def draft_render(stem, seed):
    """A two-stage sheet's text render at seed, among the drafts."""
    return f"{stem}-render-{seed}.png"


def locked_render(stem):
    """A two-stage sheet's text render, in its lock beside <stem>.png."""
    return f"{stem}-render.png"


def cleanup_recipe(manifest, digest):
    """The cleanup job of a two-stage sheet whose text render has this SHA-256 (digest), as page_graph builds it:
    the recorded cleanup's prompt, settings and models, and the text render as picture 1, its one reference."""
    cleanup = manifest["cleanup"]
    return {"prompt": cleanup["prompt"], "settings": cleanup["settings"], "models": cleanup["models"],
            "references": [{"sha256": digest}]}


def child_manifest(child_id, template_version, render_version, profile):
    return person_manifest("child", child_id, template_version, render_version, profile)


def person_embedded_problems(kind, png, manifest, seed, profiles, reshape=None):
    """Why png is not the child's or friend's (kind) sheet its recipe describes at this seed, from their profile
    (profiles: id -> a profile that passes its check) and their reshape, if they have one; an empty list when it is.
    A reshaped sheet's source is checked just as a plain sheet is, and the sheet must be what the reshape draws from
    it. So is a touched-up sheet's, and the sheet must be a finished picture that differs from it, or from what the
    reshape draws from it."""
    problems = allowlist_problems(manifest)
    person_id = manifest.get(kind)
    profile = profiles.get(person_id) if isinstance(person_id, str) else None
    if (profile is None or manifest.get("template_version") not in PEOPLE[kind]["templates"]
            or manifest.get("render_version") not in RENDERS):
        return problems + [f"its {kind}, template_version or render_version is not one the tool knows"]
    expected = person_manifest(kind, person_id, manifest["template_version"], manifest["render_version"], profile)
    what = f"this {kind}'s profile"
    stem = png.stem
    touched = "touched" in manifest
    if reshape is not None or touched:
        if touched:
            expected["touched"] = manifest["touched"]       # touched_problems says whether it is a sound record
        if reshape is not None:
            expected["reshape"] = reshape
            what += " and reshape file"
            if reshape["seed"] != seed:
                problems.append(f"its reshape file is for seed {reshape['seed']}, not {seed}")
        sheet, (png, whys) = png, locked_drawing(png, manifest, f"{person_id}-candidate-{seed}.png", seed)
        problems += whys
        if png is None:
            return problems
        problems += (touched_problems(sheet, png, manifest["touched"], reshape) if touched
                     else redraw_problems(sheet, png, reshape))
    if "cleanup" not in expected:
        return problems + rebuild_problems(png, manifest, expected, seed, recipe_graph, what)
    # A two-stage sheet: the text render locked beside it must rebuild from the profile at this seed, as a one-stage
    # sheet does, and be the render its recipe records; the sheet must be the cleanup of exactly that render.
    problems += record_problems(manifest, expected, what)
    render = png.with_name(locked_render(stem))
    if not render.is_file():
        return problems + [f"{render.name} is not on disk, and {png.name} is drawn from it"]
    digest = sha256(render)
    renders = manifest.get("renders") if isinstance(manifest.get("renders"), dict) else {}
    if renders.get(draft_render(person_id, seed)) != digest:
        problems.append(f"{render.name} is not the text render its recipe records for seed {seed}")
    problems += [f"{render.name}: {why}" for why in render_problems(render, expected, seed, recipe_graph)]
    return problems + render_problems(png, cleanup_recipe(expected, digest), seed, page_graph)


def load_personal(name):
    """The personal story called name, from storybook/personal-stories/, or exit."""
    path = STORYBOOK / PERSONAL / f"{name}.json"
    if not STORY_NAME.fullmatch(str(name)) or not path.is_file():
        known = sorted(p.stem for p in (STORYBOOK / PERSONAL).glob("*.json")) if (STORYBOOK / PERSONAL).is_dir() else []
        sys.exit(f"{name!r} is not a personal story in {PERSONAL}/: {', '.join(known) or 'none yet'}")
    return json.loads(path.read_text())


def has_relative(story):
    """Whether a family story that passed its check has a relative in it, on a page or in its words."""
    member = f"{{{RELATIVE}}}"
    words = slots(story["title"], "", FAMILY_SLOTS)[0] | slots(story["text"], "", FAMILY_SLOTS)[0]
    return bool(words & MEMBER_SLOTS[member]) or any(member in page.get("cast", ()) for _, page in book_pages(story))


def name_clash(story, profile, friends):
    """Why this child can't be the hero of this story -- their name is a cast member's in it, a canon character's or
    a friend's -- or []. The prompt would otherwise call two different characters by one name. In a family story, also
    it can't be made for this family: it has a relative and they have none, or a page says somebody's name where only
    their slot shows who they are. That is read with its capitals, so a grown-up called Joy doesn't stop a child who
    jumps for joy. A relative who isn't in the story has no say in it."""
    if is_family(story):
        homes = home_names(friends)
        if not has_relative(story):
            homes.pop(RELATIVE, None)
        elif RELATIVE not in homes:
            return [f"it has a relative in it, and this child's file in {FAMILIES}/ gives none"]
        names = [profile["name"], *homes.values()]
        return [f"{where}'s {key} says {name} by name; it uses their slot, which is how the page knows whose "
                f"picture to draw from" for number, whole in book_pages(story) if not is_shared(whole)
                for where, page in page_entries(number, whole) for key in PAGE_TEXT
                for name in names if re.search(rf"(?<!\w){re.escape(name)}(?!\w)", page[key])]
    cast = {member.lower() for _, page in book_pages(story) for member in page["cast"] if member != CHILD}
    if profile["name"].lower() in cast:
        return [f"the child is called {profile['name']}, as a character in the story is"]
    return []


def book_folder(story, child_id, kind):
    return f"{BOOKS}/{story}/{child_id}/{kind}"


def book_references(page, child_id, friends):
    """[(kind, id)] for a book page's cast, in picture order, and none for a shared page: the child's sheet, a friend's
    (friends: id -> profile, named in the cast by their name), a grown-up's (friends is then the child's family, named
    by their home) or a canon character's."""
    others = {(f"{{{profile['home']}}}" if "home" in profile else profile["name"]):
              ("grownup" if "home" in profile else "friend", person_id) for person_id, profile in friends.items()}
    return [("child", child_id) if member == CHILD else others.get(member, ("character", member.lower()))
            for member in page.get("cast", ())]


def book_sheet_digests(references):
    """{(kind, id): the SHA-256 of that locked sheet now, or None}."""
    folders = {kind: STORYBOOK / data[0] for kind, data in SHEET_KINDS.items()}
    return {(kind, ref): sha256(folders[kind] / f"{ref}.png") if (folders[kind] / f"{ref}.png").is_file() else None
            for kind, ref in references}


def book_page_manifest(name, child_id, number, template_version, render_version, story, profile, canon, sheets,
                       friends, own_words, part=0):
    """Everything a book page's recipe records about how it renders, built from its inputs alone: the personal story
    and its page entry as written (unfilled), the child's whole profile, the whole profile of each friend or grown-up in
    the page's cast (friends: id -> profile, a family's for a family story), the canon, the SHA-256 of each cast
    member's locked sheet (sheets, by (kind, id)), and the family's own words for its pages (own_words, from
    family_roster), or None. A page records the words of them it used: the child's skin, the profile's if the family
    gives none, and what this page says of anyone in particular. With part, 1 or more, it is what a page of that part
    alone would record, on the page's number and with the page's words for the people in it.

    `book-page` writes what this returns; `lock-book-page` and `selftest` rebuild it and compare every key, so editing
    a profile or the story, or re-locking an animal, fails the page locks drawn from what was there. A page keeps the
    picture of a person it was drawn from: re-locking them keeps that lock in earlier/ (keep_earlier).
    """
    page = page_entries(number, story_page(story, number))[part][1]
    references = book_references(page, child_id, friends)
    # A friend, like the child, is "the girl" or "the boy" in their picture.
    cast = [(profile["name"], profile["child"]) if kind == "child"
            else (friends[ref]["name"], friends[ref]["child"]) if kind == "friend"
            else (friends[ref]["name"], friends[ref]["drawn_as"]) if kind == "grownup"
            else (member, character(canon, member)["appearance"]["species"])
            for (kind, ref), member in zip(references, page["cast"])]
    homes, family = home_names(friends), is_family(story)
    filled = {**page, **{key: fill(page[key], profile, cast, homes) for key, slotted in PAGE_TEXT.items() if slotted}}
    template = PAGE_TEMPLATES[template_version]
    own_words = own_words or {}
    skin = own_words.get(PAGE_SKIN, profile["appearance"]["skin"])
    looks = own_words.get(PAGE_LOOKS, {}).get(name, {}).get(str(number), {}) if "own_look" in template else {}
    looks = {who: words for who, words in looks.items() if who in map(looks_name, page["cast"])}
    says_skin = LOOKS_CHILD not in looks and child_look(template, page, profile, skin)
    manifest = {"kind": "book-page", "story": name, "child": child_id, "page": number,
                "story_sha256": story["source"]["content_sha256"],
                **({} if family else {"season": story["season"]}), "entry": page, "profile": profile,
                "grownups" if family else "friends": {ref: friends[ref] for kind, ref in references
                                                      if kind in ("friend", "grownup")},
                "cast": [{"name": member, "drawn_as": drawn_as} for member, drawn_as in cast],
                **({PAGE_SKIN: skin} if says_skin else {}), **({PAGE_LOOKS: looks} if looks else {}),
                "template_version": template_version, "render_version": render_version, "template": template,
                "prompt": page_prompt(template, story, filled, cast, page_look(template, page, cast, profile, skin, looks)),
                "settings": PAGE_RENDERS[render_version],
                "models": [{"role": role, **MODELS[role]} for role in page_roles(render_version)],
                "references": [{"kind": kind, "name": ref, "sha256": sheets.get((kind, ref))}
                               for kind, ref in references],
                "seeds": list(SEEDS)}
    manifest["graph"] = page_graph(manifest, 0, f"storybook/books/{name}/{child_id}/{page_stem(number)}")
    return manifest


def part_record(manifest, seed):
    """What a joined page's recipe records of one part: that part's recipe (book_page_manifest's), at the one seed it was
    drawn with, whichever that is, where a page has its set of seeds."""
    return {**{key: value for key, value in manifest.items() if key != "seeds"}, "seed": seed}


def joined_page_manifest(name, child_id, number, story, sheets, friends, parts):
    """Everything a joined page's recipe records before it is locked: the page as the story gives it, everybody's picture
    (sheets, by (kind, id)), and each part's record."""
    page = story_page(story, number)
    return {"kind": "book-page", "story": name, "child": child_id, "page": number,
            "story_sha256": story["source"]["content_sha256"], "entry": page,
            "references": [{"kind": kind, "name": ref, "sha256": sheets.get((kind, ref))}
                           for kind, ref in book_references(page, child_id, friends)], PARTS: parts}


def joined_problems(png, manifest, expected, what):
    """Why png is not a finished picture joined from the drawings locked beside it, or one of those is not the drawing of
    its part (expected: joined_page_manifest's, from the recipe's inputs); an empty list when they are."""
    # The parts are compared one by one, and touched_problems says whether the touch-up is a sound record.
    problems = record_problems(manifest, {**expected, PARTS: manifest[PARTS], "touched": manifest.get("touched")}, what,
                               {"files"})
    for part, (record, wanted) in enumerate(zip(manifest[PARTS], expected[PARTS]), 1):
        drawing = png.with_name(locked_source(png.stem, part))
        problems += [f"part {part}: {why}" for why in record_problems(record, wanted, what, {"runtime"})]
        if not drawing.is_file():
            problems.append(f"{drawing.name} is not on disk, and {png.name} is joined from it")
            continue
        problems += [f"part {part}: {why}" for why in render_problems(drawing, wanted, wanted["seed"], page_graph)]
        problems += touched_problems(png, drawing, manifest.get("touched"))
    return list(dict.fromkeys(problems))



# Immutable experimental scene form; normal templates/locks never select it implicitly.
SCENE_BINDINGS = {"v1": "the {prefix}" + PICTURE_PHRASE}


def actor_scene_manifest(base, parts):
    """Bind explicitly authored actor fragments, without guessing names or pronoun antecedents."""
    if slots(base["entry"]["scene"], "", PICTURES)[0]:
        raise ValueError("this page's scene already points at the pictures, so book-page draws it")
    homes = home_names(base.get("grownups", {}))
    scene = fill(base["entry"]["scene"], base["profile"], homes=homes)
    cast = base["cast"]
    if not isinstance(parts, list) or not 1 <= len(parts) <= 2 * len(scene) + 1:
        raise ValueError("actors must be a bounded non-empty list of literals and picture/source objects")
    source, rendered, named = [], [], set()
    for part in parts:
        if isinstance(part, str):
            if names_in(part, [c["name"] for c in cast]):
                raise ValueError("cast names must be explicit actor fragments, not literal text")
            source.append(part)
            rendered.append(part)
            continue
        if not isinstance(part, dict) or set(part) not in ({"picture", "source"}, {"picture", "source", "prefix"}):
            raise ValueError("each actor needs only picture, source and an optional prefix")
        picture, text, prefix = part["picture"], part["source"], part.get("prefix", "")
        if type(picture) is not int or not 1 <= picture <= len(cast):
            raise ValueError("actor picture is outside this page's reference order")
        if not isinstance(prefix, str) or (prefix and not prefix.endswith(" ")):
            raise ValueError("actor prefix must be text ending in a space, or empty")
        member = cast[picture - 1]
        pronouns = PRONOUNS.get(member["drawn_as"], {})
        if text == prefix + member["name"]:
            named.add(picture)
        elif prefix or not isinstance(text, str) or text not in (pronouns.get("subject"), pronouns.get("object")):
            raise ValueError("actor source must name that reference or declare its subject/object pronoun")
        if not isinstance(text, str) or not text:
            raise ValueError("actor source must be non-empty text")
        source.append(text)
        rendered.append(SCENE_BINDINGS["v1"].format(prefix=prefix, drawn_as=member["drawn_as"], picture=picture))
    if "".join(source) != scene or named != set(range(1, len(cast) + 1)):
        raise ValueError("actor fragments must reconstruct the exact scene and bind every named cast member")
    page = {**base["entry"], "place": fill(base["entry"]["place"], base["profile"], homes=homes), "scene": "".join(rendered)}
    people = [(c["name"], c["drawn_as"]) for c in cast]
    manifest = {**base, "kind": "book-page-scene-proof", "scene_binding": {"version": "v1", "parts": parts},
                "prompt": page_prompt(base["template"], {"season": base.get("season")}, page, people,
                                      page_look(base["template"], page, people, base["profile"], base.get(PAGE_SKIN),
                                                base.get(PAGE_LOOKS, {})))}
    manifest["graph"] = page_graph(manifest, 0, base["graph"]["13"]["inputs"]["filename_prefix"])
    return manifest


def earlier_folder(kind):
    return (STORYBOOK / PEOPLE[kind]["locked"]).with_name(EARLIER)


def earlier_sheets():
    """{(kind, id, their picture's SHA-256)} for the earlier locks whose picture has the bytes its folder is named
    by."""
    found = set()
    for kind in EARLIER_KINDS:
        folder = earlier_folder(kind)
        for entry in folder.iterdir() if folder.is_dir() and folder.resolve() == folder else []:
            if not entry.is_symlink():
                found |= {(kind, png.stem, entry.name) for png in entry.glob("*.png")
                          if png.is_file() and sha256(png) == entry.name}
    return found


def pages_drawn_from():
    """({(kind, id, their picture's SHA-256): [the recipe of each locked book page drawn from it]}, the page recipes
    that don't say)."""
    used, unread = {}, []
    for recipe in sorted((STORYBOOK / BOOKS).glob("*/*/locked/*.recipe.json")):
        try:
            for reference in json.loads(recipe.read_text())["references"]:
                used.setdefault((reference["kind"], reference["name"], reference["sha256"]), []).append(recipe)
        except (OSError, ValueError, KeyError, TypeError):
            unread.append(recipe)
    return used, unread


def page_sheet_digests(references, manifest, earlier):
    """book_sheet_digests, but for each picture that this page's recipe says is one of these earlier ones, that
    one's."""
    digests = book_sheet_digests(references)
    recorded = manifest.get("references") if isinstance(manifest.get("references"), list) else []
    for kind, ref, digest in earlier:
        if (kind, ref) in digests and {"kind": kind, "name": ref, "sha256": digest} in recorded:
            digests[(kind, ref)] = digest
    return digests


def book_page_embedded_problems(png, manifest, seed, canon, stories, profiles, friends, own_words, earlier):
    """Why png is not the book page its recipe describes at this seed, from the personal story (stories: name -> a
    story that passes its check), the child's profile (profiles: id -> a profile that passes its check), the friends
    (id -> profile, the roster, or the child's family, with its own_words) and the cast's current locked sheets, or
    whichever of these earlier sheets (as earlier_sheets gives them) its recipe names; an empty list when it is. A
    touched-up page's drawing is checked just as a plain page is, and the page must be a finished picture that differs
    from it; so is every drawing of a joined page."""
    records = drawing_records(manifest)
    problems = [why for record in records for why in allowlist_problems(record)]
    name, child_id, number = manifest.get("story"), manifest.get("child"), manifest.get("page")
    story = stories.get(name) if isinstance(name, str) else None
    profile = profiles.get(child_id) if isinstance(child_id, str) else None
    if (story is None or profile is None or not has_page(story, number)
            or not records or not all(template_fits(record.get("template_version"), is_family(story))
                                      and record.get("render_version") in PAGE_RENDERS for record in records)):
        return problems + ["its story, child, page, template_version or render_version is not one the tool knows"]
    problems += name_clash(story, profile, friends)
    if is_family(story) and has_relative(story) and RELATIVE not in home_names(friends):
        return problems
    page = story_page(story, number)
    if is_shared(page):
        return problems + ["its page is a people-free picture in the story now, so nothing is drawn for it"]
    if PARTS in manifest and len(records) != len(page.get(PARTS, [])):
        return problems + [f"it is joined from {len(records)} drawings, and its page has {len(page.get(PARTS, []))} parts "
                           f"in the story now"]
    references = book_references(page, child_id, friends)
    sheets = page_sheet_digests(references, manifest, earlier)
    problems += [f"{ref} has no locked sheet, and this page is drawn from it" for kind, ref in references
                 if sheets[(kind, ref)] is None]
    what = "this page, its story, the child, the friends or grown-ups and the cast's locked sheets"
    build = lambda record, part=0: book_page_manifest(name, child_id, number, record["template_version"],
                                                      record["render_version"], story, profile, canon, sheets, friends,
                                                      own_words, part)
    if PARTS in manifest:
        return problems + joined_problems(png, manifest, joined_page_manifest(
            name, child_id, number, story, sheets, friends,
            [part_record(build(record, part), record.get("seed")) for part, record in enumerate(records, 1)]), what)
    expected = build(manifest)
    if "touched" in manifest:
        expected["touched"] = manifest["touched"]           # touched_problems says whether it is a sound record
        page, (png, whys) = png, locked_drawing(png, manifest, f"{page_stem(number)}-candidate-{seed}.png", seed)
        problems += whys
        if png is None:
            return problems
        problems += touched_problems(page, png, manifest["touched"])
    return problems + rebuild_problems(png, manifest, expected, seed, page_graph, what)


def book_identity(manifest, name, child_id, stem):
    number = manifest.get("page")
    if (manifest.get("story") == name and manifest.get("child") == child_id
            and (number == COVER or type(number) is int) and page_stem(number) == stem):
        return []
    return [f"it is {manifest.get('story')!r} page {number!r} for {manifest.get('child')!r}'s recipe under "
            f"{name}/{child_id}/{stem}"]


@contextlib.contextmanager
def art_lock():
    """Commits into design-source happen one at a time. The lock is on the storybook folder itself, which
    always exists; design-source is made on first use, since git doesn't keep empty folders."""
    folder = os.open(STORYBOOK, os.O_RDONLY)
    try:
        fcntl.flock(folder, fcntl.LOCK_EX)
        yield
    finally:
        os.close(folder)


def reply_json(body, path):
    """ComfyUI's reply as the JSON object its API sends; anything else is a BadReply, a server failure, kept apart
    from decoding the tool's own files."""
    try:
        reply = json.loads(body) if body else {}
    except ValueError as error:
        raise BadReply(f"{path} sent a reply that isn't JSON ({error})") from None
    if not isinstance(reply, dict):
        raise BadReply(f"{path} sent {type(reply).__name__}, not a JSON object")
    return reply


def api(server, path, payload=None, timeout=30):
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(server + path, data=data,
                                     headers={"Content-Type": "application/json"} if data else {})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return reply_json(response.read(), path)


class RenderFailed(Exception):
    """ComfyUI answered, but didn't produce the render."""


def render(server, graph, out, timeout=1800):
    pid = api(server, "/prompt", {"prompt": graph, "client_id": "story-recipe"}).get("prompt_id")
    if not isinstance(pid, str) or not pid:
        raise RenderFailed("ComfyUI rejected the graph")
    start = time.time()
    while time.time() - start < timeout:
        entry = api(server, f"/history/{pid}", timeout=10).get(pid)
        if entry:
            # The history entry is ComfyUI's reply too: a shape the tool doesn't know is a BadReply, not a crash.
            try:
                failed = entry.get("status", {}).get("status_str") == "error"
                if not failed:
                    item = next(i for o in entry["outputs"].values() for i in o.get("images", []))
                    query = urllib.parse.urlencode({"filename": item["filename"], "subfolder": item.get("subfolder", ""),
                                                    "type": "output"})
            except (AttributeError, KeyError, TypeError, StopIteration):
                raise BadReply(f"/history/{pid} isn't a finished job with an image") from None
            if failed:
                raise RenderFailed(f"render failed: {json.dumps(entry['status'])[:600]}")
            with urllib.request.urlopen(f"{server}/view?{query}", timeout=60) as response:
                out.write_bytes(response.read())
            return
        time.sleep(2)
    raise RenderFailed(f"timed out after {timeout}s")


def manifest_roles(manifest):
    """The model roles a manifest names, so a render checks exactly the models its own recipe will load."""
    return [model["role"] for model in manifest["models"]]


def require_models(server, roles):
    """Every model must be one ComfyUI actually loads under the allowlisted name, or the render isn't the recipe."""
    for role in roles:
        node, field = LOADERS[role]
        try:
            options = api(server, f"/object_info/{node}")[node]["input"]["required"][field][0]
            listed = MODELS[role]["file"] in options
        except (KeyError, IndexError, TypeError):
            raise BadReply(f"/object_info/{node} doesn't list {field}'s options") from None
        if not listed:
            sys.exit(f"ComfyUI can't see {MODELS[role]['file']} ({node}) -- check extra_model_paths.yaml")


def require_nodes(server, graph):
    """ComfyUI answers /object_info/<node> with {} for a node it doesn't have."""
    for node in sorted({n["class_type"] for n in graph.values()}):
        if node not in api(server, f"/object_info/{node}"):
            sys.exit(f"ComfyUI has no {node} node, which the page graph needs -- update ComfyUI (UnetLoaderGGUF "
                     f"comes from the ComfyUI-GGUF custom node)")


def upload(server, data, name):
    """Put data in ComfyUI's input folder as name, replacing what's there, and confirm ComfyUI kept the name."""
    boundary = os.urandom(16).hex()
    body = b"".join(f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"\r\n\r\n{value}\r\n'.encode()
                    for field, value in (("overwrite", "true"), ("type", "input")))
    body += (f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\n'
             f"Content-Type: image/png\r\n\r\n").encode() + data + f"\r\n--{boundary}--\r\n".encode()
    request = urllib.request.Request(server + "/upload/image", data=body,
                                     headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(request, timeout=60) as response:
        stored = reply_json(response.read(), "/upload/image")
    if stored.get("name") != name or stored.get("subfolder", "") != "":
        sys.exit(f"ComfyUI stored the reference {name} as {stored.get('subfolder')!r}/{stored.get('name')!r}, so "
                 f"the graph would load something else; nothing was rendered")


def contact_sheet(tiles, out, tile=480, references=(), reference_tile=240):
    """The candidates side by side; for a page, the cast's locked sheets in a strip above them, so picking a seed
    is also a consistency read."""
    top = reference_tile + 30 if references else 0
    sheet = Image.new("RGB", (max(tile * len(tiles), reference_tile * len(references)), top + tile + 30), "white")
    draw = ImageDraw.Draw(sheet)
    for i, (label, data) in enumerate(references):
        sheet.paste(Image.open(io.BytesIO(data)).convert("RGB").resize((reference_tile, reference_tile)),
                    (i * reference_tile, 30))
        draw.text((i * reference_tile + 8, 8), f"{label} (locked sheet)", fill="black")
    for i, (label, path) in enumerate(tiles):
        sheet.paste(Image.open(path).convert("RGB").resize((tile, tile)), (i * tile, top + 30))
        draw.text((i * tile + 8, top + 8), label, fill="black")
    sheet.save(out)


def server_runtime(server):
    """API-observed identity, not loaded-weight attestation. Volatile allocation counters are excluded."""
    stats = api(server, "/system_stats", timeout=10)
    system = stats.get("system")
    if not isinstance(system, dict) or not isinstance(system.get("comfyui_version"), str) or not system["comfyui_version"]:
        return None
    fields = ("comfyui_version", "os", "python_version", "pytorch_version")
    observed = {key: system.get(key) for key in fields}
    if any(value is not None and not isinstance(value, str) for value in observed.values()):
        raise BadReply("/system_stats has a malformed runtime version field")
    observed["embedded_python"] = system.get("embedded_python")
    if observed["embedded_python"] is not None and type(observed["embedded_python"]) is not bool:
        raise BadReply("/system_stats has malformed embedded_python")
    argv = system.get("argv")
    if argv is not None and (not isinstance(argv, list) or not all(isinstance(arg, str) for arg in argv)):
        raise BadReply("/system_stats has malformed argv")
    observed["argv"] = argv
    devices = stats.get("devices")
    if devices is not None:
        if not isinstance(devices, list) or not all(isinstance(device, dict) for device in devices):
            raise BadReply("/system_stats has malformed devices")
        devices = [{key: device.get(key) for key in ("name", "type", "index")} for device in devices]
        if any((device["index"] is not None and type(device["index"]) is not int)
               or any(device[key] is not None and not isinstance(device[key], str) for key in ("name", "type"))
               for device in devices):
            raise BadReply("/system_stats has malformed device identity")
    return {"schema": 1, "source": "server-reported", "system": observed, "devices": devices,
            "unverified": ["model_file_bytes", "custom_node_revisions", "driver_version", "environment_overrides"]}


def candidate_problem(path, manifest, seed, build_graph):
    """Why the bytes ComfyUI returned for this seed can't be recorded as a candidate, or None.

    A recorded candidate is kept by its digest on every re-run, so it must be one `lock` can accept on its render:
    the bytes decode fully (lock's open is lazy, so a cut-off body would pass it), and they pass lock's own render
    checks -- the embedded graph is there, rendered at this seed, and is the recipe's graph, at the recipe's size.
    An error page, an empty or cut-off body, another format, or another job's image is refused here rather than
    kept and then refused by `lock`.
    """
    try:
        with Image.open(path) as image:
            image.load()
    except (OSError, SyntaxError, ValueError) as error:
        return f"ComfyUI returned {path.stat().st_size} bytes that aren't an image ({type(error).__name__})"
    problems = render_problems(path, manifest, seed, build_graph)
    return f"ComfyUI's image for seed {seed} isn't this recipe's render: " + "; ".join(problems) if problems else None


def kept_candidates(drafts, stem, manifest, runtime):
    """({candidate: SHA-256}, {text render: SHA-256}) of the draft set already in drafts that this run can keep: none
    unless its recipe rebuilds to this one (every key but the render-time ones), it was written by this set writer and
    rendered with the same observed runtime (render_set only calls this with a known build), a two-stage set records the
    text render of exactly the seeds it has candidates for, and every file it records is still on disk with its
    recorded SHA-256."""
    path = drafts / f"{stem}-recipe.json"
    page, recorded = manifest["kind"] in ("story-page", "book-page"), path.is_file()
    try:
        earlier = json.loads(path.read_text()) if recorded else None
    except ValueError:
        if page:
            sys.exit("existing page format is unreadable; use --render-version for an isolated comparison")
        return {}, {}
    if page and recorded:
        # A different format is not a stale scene: never turn it into permission to overwrite the old set.
        if not isinstance(earlier, dict) or any(earlier.get(key) != manifest[key] for key in PAGE_FORMAT_KEYS):
            sys.exit("existing page format differs or is incomplete; use --render-version for an isolated comparison")
        references = earlier.get("references")
        if (not isinstance(references, list) or not 1 <= len(references) <= 3 or any(
                not isinstance(ref, dict) or not isinstance(ref.get("name"), str) or not ref["name"]
                or ref.get("kind") not in (tuple(SHEET_KINDS) if manifest["kind"] == "book-page" else (None,))
                for ref in references)):
            sys.exit("existing page format has incomplete reference identities; use an isolated comparison")
        previous_order = [(ref.get("kind"), ref["name"]) for ref in references]
        current_order = [(ref.get("kind"), ref["name"]) for ref in manifest["references"]]
        if len(set(previous_order)) != len(previous_order):
            sys.exit("existing page format has duplicate reference identities; use an isolated comparison")
        if previous_order != current_order and set(previous_order) == set(current_order):
            sys.exit("existing page reference order differs; use --render-version for an isolated comparison")
    candidates = earlier.get("candidates") if isinstance(earlier, dict) else None
    renders = earlier.get("renders", {}) if isinstance(earlier, dict) and "cleanup" in manifest else {}
    if (not isinstance(candidates, dict) or not isinstance(renders, dict) or earlier.get("set_writer") != SET_WRITER
            or earlier.get("runtime") != runtime
            or earlier.get("comfyui_version") != runtime["system"]["comfyui_version"]
            or {key: value for key, value in earlier.items() if key not in added_keys(manifest)} != manifest
            or not set(candidates) <= {f"{stem}-candidate-{seed}.png" for seed in SEEDS}
            or ("cleanup" in manifest and set(renders) != {draft_render(stem, seed) for seed in SEEDS
                                                           if f"{stem}-candidate-{seed}.png" in candidates})):
        return {}, {}
    for name, digest in {**candidates, **renders}.items():
        kept = drafts / name
        if kept.is_symlink() or not kept.is_file() or sha256(kept) != digest:
            return {}, {}
    return dict(candidates), dict(renders)


def render_set(server, drafts_rel, stem, manifest, build_graph, prefix, references=()):
    """Render the recipe's seeds into drafts_rel as <stem>-candidate-<seed>.png, one seed at a time. A two-stage sheet's
    seed is its text render, kept as <stem>-render-<seed>.png, and the candidate is that render's cleanup; the two land
    together, so a seed is recorded only once both pass their checks.

    After each seed, its candidate and the draft recipe, which records every seed rendered so far, land in the
    drafts folder together under the art lock, once the bytes are a valid candidate and the ComfyUI build is still the
    set's. So a ComfyUI lost mid-set keeps what finished, and a run that fails before its first seed leaves the
    previous set as it was. A set already there for the same recipe and observed runtime is resumed:
    its seeds are kept, not re-rendered. The contact sheet is written once every seed is in.
    """
    drafts = real_folder(drafts_rel)
    runtime = server_runtime(server)
    if runtime is None:
        # Every seed of a set must come from one known build; with no version there is nothing to compare.
        sys.exit(f"ComfyUI at {server} doesn't report its version (/system_stats system.comfyui_version), so a set "
                 f"can't be tied to one build; nothing was written")
    version = runtime["system"]["comfyui_version"]
    two_stage = "cleanup" in manifest
    with art_lock():
        kept, kept_renders = kept_candidates(drafts, stem, manifest, runtime)
    recipe = {**manifest, "set_writer": SET_WRITER, "comfyui_version": version, "runtime": runtime, "candidates": dict(kept),
              **({"renders": kept_renders} if two_stage else {})}
    for name in sorted(kept):
        print(f"kept {name} from an earlier run")
    drafts.mkdir(parents=True, exist_ok=True)
    for seed in SEEDS:
        name = f"{stem}-candidate-{seed}.png"
        if name in kept:
            continue
        with tempfile.TemporaryDirectory(dir=drafts, prefix=".staging-") as tmp:
            out, started = Path(tmp) / name, time.time()
            # A two-stage sheet renders its text render first, and the candidate is that render's cleanup.
            text = Path(tmp) / draft_render(stem, seed)
            try:
                if server_runtime(server) != runtime:
                    raise RenderFailed("ComfyUI runtime changed before this seed; nothing new was recorded")
                render(server, build_graph(manifest, seed, f"{prefix}-{seed}"), text if two_stage else out)
                problem = candidate_problem(text if two_stage else out, manifest, seed, build_graph)
                if two_stage and not problem:
                    # The cleanup's one reference is the text render, uploaded under its own SHA-256.
                    cleanup = cleanup_recipe(manifest, sha256(text))
                    upload(server, text.read_bytes(), reference_name(sha256(text)))
                    render(server, page_graph(cleanup, seed, f"{prefix}-cleanup-{seed}"), out)
                    problem = candidate_problem(out, cleanup, seed, page_graph)
                if problem:
                    raise RenderFailed(problem)
                # Every recorded seed comes from the set's build: a ComfyUI restarted or upgraded between seeds
                # would otherwise add the new build's renders under the old version.
                now = server_runtime(server)
                if now != runtime:
                    now_version = now["system"]["comfyui_version"] if now else None
                    detail = (f"changed from {version!r} to {now_version!r}" if now_version != version
                              else "runtime changed")
                    raise RenderFailed(f"ComfyUI {detail} during the set, so this seed isn't recorded; "
                                       "the next run starts a fresh set")
            except (*LOST_COMFY, RenderFailed) as error:
                done = sorted(recipe["candidates"])
                sys.exit(f"lost the render of seed {seed} ({error}); " + (
                    f"kept {', '.join(done)} in {drafts_rel} -- run the same command again to render the rest"
                    if done else "nothing was written"))
            # The bytes ComfyUI returned, so `lock` can refuse a candidate edited afterwards.
            recipe["candidates"][name] = sha256(out)
            if two_stage:
                recipe["renders"][text.name] = sha256(text)
            (Path(tmp) / f"{stem}-recipe.json").write_text(json.dumps(recipe, indent=1))
            with art_lock():
                if not kept and len(recipe["candidates"]) == 1:
                    # A fresh set: the old contact sheet shows a set this recipe no longer describes.
                    (drafts / f"{stem}-contact-sheet.png").unlink(missing_ok=True)
                if two_stage:
                    os.replace(text, drafts / text.name)
                os.replace(out, drafts / name)
                os.replace(Path(tmp) / f"{stem}-recipe.json", drafts / f"{stem}-recipe.json")
        print(f"rendered seed {seed} in {time.time() - started:.0f}s")
    if kept and len(kept) == len(SEEDS):
        print("every seed of this recipe was already rendered; nothing to render")
    with tempfile.TemporaryDirectory(dir=drafts, prefix=".staging-") as tmp:
        sheet = Path(tmp) / f"{stem}-contact-sheet.png"
        contact_sheet([(f"seed {seed}", drafts / f"{stem}-candidate-{seed}.png") for seed in SEEDS], sheet,
                      references=references)
        with art_lock():
            os.replace(sheet, drafts / sheet.name)


def cmd_character(args):
    canon = load_canon()
    name = character(canon, args.name)["name"].lower()
    manifest = draft_manifest(name, TEMPLATE, RENDER, canon)
    require_models(args.server, SHEET_ROLES)
    real_folder(DRAFTS)
    render_set(args.server, DRAFTS, name, manifest, recipe_graph, f"storybook/{name}")
    print(f"wrote {name}'s candidates, contact sheet and recipe to {DRAFTS} -- pick a seed, then `lock {name}`")


def cmd_page(args):
    canon = load_canon()
    story = load_story(args.story)
    problems = story_problems(story, canon)
    if problems:
        sys.exit(f"{STORIES}/{args.story}.json can't be drawn from: " + "; ".join(problems))
    number = page_number(args.story, story, args.number)
    stem, cast = page_stem(number), [member.lower() for member in story["pages"][number - 1]["cast"]]
    render_version, drafts = page_render_target(args, page_folder(args.story, "drafts"))
    real_folder(drafts)
    with art_lock():
        # Each sheet is read once, under the lock, after its lock checks out: the bytes checked are the bytes
        # uploaded and recorded.
        broken = [(path, why) for path, why in locked_problems(canon)
                  if path == STORYBOOK / LOCKED or path.name.split(".")[0] in cast]
        if broken:
            sys.exit("the cast's locked sheets fail their checks (run `selftest`): "
                     + "; ".join(f"{path.name}: {why}" for path, why in broken))
        sheets = {}
        for member in cast:
            path = STORYBOOK / LOCKED / f"{member}.png"
            if not path.is_file():
                sys.exit(f"{member} has no locked sheet -- run `character {member}`, then `lock {member}`, first")
            sheets[member] = path.read_bytes()
    manifest = page_manifest(args.story, number, PAGE_TEMPLATE, render_version, story, canon,
                             {member: hashlib.sha256(data).hexdigest() for member, data in sheets.items()})
    require_nodes(args.server, manifest["graph"])
    require_models(args.server, manifest_roles(manifest))
    for reference in manifest["references"]:
        upload(args.server, sheets[reference["name"]], reference_name(reference["sha256"]))
    render_set(args.server, drafts, stem, manifest, page_graph,
               f"storybook/{args.story}/{stem}", references=[(member, sheets[member]) for member in cast])
    report_page_set(args, number, drafts, f"lock-page {args.story} {number}")


def swap_folders(one, two):
    """Make two folders trade places in one step (Linux's renameat2, RENAME_EXCHANGE), or raise OSError."""
    here, exchange = -100, 2
    try:
        renameat2 = ctypes.CDLL(None, use_errno=True).renameat2
    except AttributeError:
        raise OSError(errno.ENOSYS, "this system can't swap two folders") from None
    if renameat2(here, os.fsencode(one), here, os.fsencode(two), exchange):
        raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()))


@contextlib.contextmanager
def staging(folder):
    """A new folder beside folder, to make ready what goes there; whatever a stopped run left of its own is cleared
    first. Caller holds art_lock."""
    folder.parent.mkdir(parents=True, exist_ok=True)
    for left in folder.parent.glob(".staging-*"):
        if left.is_dir() and not left.is_symlink():
            shutil.rmtree(left)
    with tempfile.TemporaryDirectory(dir=folder.parent, prefix=".staging-") as space:
        yield Path(space)


def replace_lock(locked, new, mine, beside):
    """Put the files in new into the locked folder in place of the ones it has by these names (mine), in one step:
    everything else in it goes, as it is, into a folder made ready at beside, and the two trade places."""
    beside.mkdir()
    for path in new.iterdir():
        os.replace(path, beside / path.name)
    if not os.path.lexists(locked):
        os.rename(beside, locked)
        return
    shutil.copymode(locked, beside)
    for entry in locked.iterdir():
        if entry.name in mine or entry.name.startswith(".staging-"):
            continue
        if entry.is_dir() and not entry.is_symlink():
            shutil.copytree(entry, beside / entry.name, symlinks=True)
        else:
            os.link(entry, beside / entry.name, follow_symlinks=False)
    swap_folders(beside, locked)


def keep_earlier(kind, person_id, profile, space, digest):
    """Before a person's picture is replaced by the one with this digest, keep the lock it has now, whole, in earlier/
    if a finished page was drawn from it. space is the staging folder. Caller holds art_lock."""
    locked = STORYBOOK / PEOPLE[kind]["locked"]
    png, recipe = locked / f"{person_id}.png", locked / f"{person_id}.recipe.json"
    if not png.is_file() or not recipe.is_file() or sha256(png) == digest:
        return
    used, unread = pages_drawn_from()
    if (kind, person_id, sha256(png)) not in used and not unread:
        return
    copy, kept = space / EARLIER, real_folder(earlier_folder(kind).relative_to(STORYBOOK)) / sha256(png)
    copy.mkdir()
    for path in (png, recipe, *owned_extras(locked, person_id)):
        shutil.copy2(path, copy / path.name)
    problems = person_folder_problems(kind, {person_id: profile}, copy, recorded_reshape)
    if problems:
        print(f"{person_id}'s earlier lock is not kept, and neither are the pages drawn from it: "
              + "; ".join(why for _, why in problems))
        return
    kept.parent.mkdir(exist_ok=True)
    if os.path.lexists(kept):
        swap_folders(copy, kept)
    else:
        os.rename(copy, kept)


def drop_earlier(space):
    """Take out each earlier lock that no finished page is drawn from any more, or that is the current one again. If
    a page's recipe doesn't say what it is drawn from, they all stay. space is the staging folder. Caller holds
    art_lock."""
    used, unread = pages_drawn_from()
    for kind, person_id, digest in sorted(earlier_sheets()) if not unread else []:
        if (kind, person_id, digest) not in used or is_current(kind, person_id, digest):
            os.rename(earlier_folder(kind) / digest, space / f"{kind}-{digest}")
            print(f"{person_id}'s earlier picture {digest[:12]} is not kept any more: "
                  + ("no finished page is drawn from it" if (kind, person_id, digest) not in used
                     else "it is the current one again"))


def is_current(kind, person_id, digest):
    png = STORYBOOK / PEOPLE[kind]["locked"] / f"{person_id}.png"
    return png.is_file() and sha256(png) == digest


def refuse_taken(locked, stem, names, force):
    """Exit when a lock of these files (names) can't go into the folder locked: one is there already, without --force, or
    is a symlink."""
    targets = [locked / name for name in names] + [locked / f"{stem}.recipe.json"]
    if any(os.path.lexists(t) for t in targets) and not force:
        sys.exit(f"{stem} is already locked (use --force to replace it)")
    if any(t.is_symlink() for t in targets):
        sys.exit(f"{stem}'s lock is a symlink; a lock writes only real files")


def put_lock(space, locked_rel, stem, names, manifest, keep=None):
    """Finish the checked lock that is ready in the staging folder (space / "lock": these files, names), with its recipe,
    and put it in place of the one there. keep is commit_lock's. Caller holds art_lock."""
    locked, tmp = STORYBOOK / locked_rel, space / "lock"
    manifest["files"] = {name: sha256(tmp / name) for name in names}
    (tmp / f"{stem}.recipe.json").write_text(json.dumps(manifest, indent=1))
    if keep:
        keep(space, manifest["files"][f"{stem}.png"])
    mine = {*names, f"{stem}.recipe.json", *(path.name for path in owned_extras(locked, stem))}
    try:
        replace_lock(locked, tmp, mine, space / "locked")
    except OSError as error:
        sys.exit(f"{locked_rel} can't be replaced in one step here, so nothing was changed ({error})")
    finally:
        drop_earlier(space)


def report_lock(locked_rel, stem, names):
    print(f"locked {locked_rel}/{stem}.png" + "".join(f" + {name}" for name in names if name != f"{stem}.png")
          + " + .recipe.json")


def report_changed(changed, source):
    """Say how many pixels of a touched-up picture differ from its source (changed: pixels_changed's)."""
    print(f"{changed[0]:,} of {changed[1]:,} pixels ({changed[0] / changed[1]:.2%}) differ from {source}")


def commit_joined_page(locked_rel, stem, paths, touched, force, recipe, check):
    """Lock a finished picture (touched: its bytes and its note) that was joined by hand from the drawings at paths, as
    locked_rel/<stem>.png with the drawings beside it, once check(staged png, recipe) finds nothing wrong with the
    staged copy. recipe(the staged drawings) builds the joined page's recipe."""
    locked = real_folder(locked_rel)
    names = [*(locked_source(stem, part) for part in range(1, len(paths) + 1)), f"{stem}.png"]
    with art_lock():
        refuse_taken(locked, stem, names, force)
        try:
            drawings = [path.read_bytes() for path in paths]
        except OSError as error:
            sys.exit(f"a drawing can't be read ({error})")
        unusable = [f"{path.name}: {why}" for path, data in zip(paths, drawings) for why in picture_problems(data) or (
            ["it has no drawing job saved inside it, so nothing says what it was drawn from"]
            if drawing_job(data)[0] is None else [])]
        if unusable:
            sys.exit("a drawing can't be used: " + "; ".join(unusable))
        programs = [drawn_by(path, data) for path, data in zip(paths, drawings)]
        with staging(locked) as space:
            tmp = space / "lock"
            tmp.mkdir()
            for name, data in zip(names, [*drawings, touched[0]]):
                (tmp / name).write_bytes(data)
            manifest = recipe([tmp / name for name in names[:-1]])
            manifest["touched"] = touched_record(touched[1])
            for record, program in zip(manifest[PARTS], programs):
                record.update({"runtime": program} if program else {})
            problems = check(tmp / f"{stem}.png", manifest)
            if problems:
                sys.exit("the joined page can't be locked from these drawings, one for each part in the parts' order: "
                         + "; ".join(problems))
            changed = [pixels_changed(data, touched[0]) for data in drawings]
            put_lock(space, locked_rel, stem, names, manifest)
    report_lock(locked_rel, stem, names)
    for path, count, program in zip(paths, changed, programs):
        report_changed(count, path.name)
        if not program:
            print(f"no recipe beside {path.name} names that picture, so what drew it is not recorded")


def commit_lock(drafts_rel, locked_rel, stem, seed, force, command, check, reshape=None, touched=None, keep=None):
    """Lock the draft candidate at seed as locked_rel/<stem>.png with its recipe, once check(staged png, recipe)
    finds nothing wrong with the staged copy; a two-stage sheet locks its text render beside it, as
    <stem>-render.png. With a reshape, the reshaped draft is the sheet, the candidate is locked beside it as
    <stem>-source.png, and the recipe records the reshape. With touched, a finished picture's bytes and its note, that
    picture is the sheet, and the candidate it was made from is locked beside it the same way; with both, it was made
    from the reshaped draft, which check draws again. command is what renders the drafts, for the messages. keep(the
    staging folder, the new picture's SHA-256) runs before anything is replaced."""
    drafts, locked = real_folder(drafts_rel), real_folder(locked_rel)
    with art_lock():
        # The draft set is read under the lock, so the recipe and the candidate come from one committed set.
        draft_recipe = drafts / f"{stem}-recipe.json"
        if not draft_recipe.is_file():
            sys.exit(f"{drafts_rel}/{draft_recipe.name} is missing -- run `{command}` first")
        manifest = json.loads(draft_recipe.read_text())
        if seed not in manifest.get("seeds", []):
            sys.exit(f"seed {seed} is not one of the rendered candidates {manifest.get('seeds')}")
        candidate = drafts / f"{stem}-candidate-{seed}.png"
        # (draft, its name in the lock, the recipe key recording the bytes the set wrote). Whether the recipe really
        # is a two-stage sheet's is check's to say: it rebuilds the recipe from its inputs.
        # A reshaped draft has no recorded digest: check draws it again and compares every pixel.
        files = [(candidate, locked_source(stem) if reshape or touched else f"{stem}.png", "candidates")] + (
            [(drafts / draft_reshaped(stem, seed), f"{stem}.png", None)] if reshape and not touched else []) + (
            [(drafts / draft_render(stem, seed), locked_render(stem), "renders")] if "cleanup" in manifest else [])
        for draft, _, record in files:
            if not draft.is_file():
                sys.exit(f"{drafts_rel}/{draft.name} is missing -- run `{'' if record else 'reshape-'}{command}` again")
        names = [name for _, name, _ in files] + ([f"{stem}.png"] if touched else [])
        refuse_taken(locked, stem, names, force)
        manifest.update(chosen_seed=seed, source=f"{drafts_rel}/{candidate.name}",
                        **({"reshape": reshape} if reshape else {}),
                        **({"touched": touched_record(touched[1])} if touched else {}))
        with staging(locked) as space:
            tmp = space / "lock"
            tmp.mkdir()
            # Each draft is read once, into staging, and the staged copy is what gets validated and committed.
            for draft, name, record in files:
                (tmp / name).write_bytes(draft.read_bytes())
                if record is None:
                    continue
                recorded = manifest.get(record) if isinstance(manifest.get(record), dict) else {}
                if recorded.get(draft.name) is None or sha256(tmp / name) != recorded[draft.name]:
                    sys.exit(f"{draft.name} is not the bytes `{command.split()[0]}` rendered (edited since, or a "
                             f"draft from before candidates were recorded) -- re-run `{command}`")
            if touched:
                (tmp / f"{stem}.png").write_bytes(touched[0])
            problems = check(tmp / f"{stem}.png", manifest)
            if problems:
                sys.exit((f"the touched-up picture can't be locked over {candidate.name}: " if touched else
                          f"{candidate.name} is not the render its recipe describes: ") + "; ".join(problems))
            changed = (pixels_changed((tmp / locked_source(stem)).read_bytes(), touched[0], reshape) if touched
                       else None)
            put_lock(space, locked_rel, stem, names, manifest, keep)
    report_lock(locked_rel, stem, names)
    if changed:
        report_changed(changed, draft_reshaped(stem, seed) if reshape else candidate.name)


def owned_extras(locked, stem):
    """The text render and the sources beside locked/<stem>.png that the lock there now records among its files."""
    try:
        recipe = json.loads((locked / f"{stem}.recipe.json").read_text())
    except (OSError, ValueError):
        return []
    files = recipe.get("files") if isinstance(recipe, dict) else None
    if not isinstance(files, dict):
        return []
    return [locked / name for name in sorted({locked_render(stem), locked_source(stem), *page_sources(recipe, stem)})
            if name in files and (locked / name).is_file()]


def cmd_lock(args):
    canon = load_canon()
    name = character(canon, args.name)["name"].lower()
    commit_lock(DRAFTS, LOCKED, name, args.seed, args.force, f"character {name}",
                lambda staged, manifest: embedded_problems(staged, manifest, args.seed, canon))


def cmd_lock_page(args):
    canon = load_canon()
    story = load_story(args.story)
    problems = story_problems(story, canon)
    if problems:
        sys.exit(f"{STORIES}/{args.story}.json can't be drawn from: " + "; ".join(problems))
    number = page_number(args.story, story, args.number)
    stem = page_stem(number)
    commit_lock(page_folder(args.story, "drafts"), page_folder(args.story, "locked"), stem, args.seed, args.force,
                f"page {args.story} {number}",
                lambda staged, manifest: page_identity(manifest, args.story, stem) + page_embedded_problems(
                    staged, manifest, args.seed, canon, {args.story: story}))


def typed(kind, person_id):
    """What the commands of this kind take for this id: a room's home and name are two words there."""
    return person_id.replace("-", " ", 1) if kind == "room" else person_id


def draw_person(server, kind, person_id, profile):
    """Render a child's or a friend's (kind) sheet: four seeds, into their drafts folder. A two-stage sheet's seed is
    a text render and its cleanup on the edit model, so ComfyUI must have the edit graph's models and nodes too."""
    drafts = PEOPLE[kind]["drafts"]
    manifest = person_manifest(kind, person_id, PEOPLE[kind]["template"], RENDER, profile)
    require_models(server, SHEET_ROLES)
    if "cleanup" in manifest:
        require_models(server, manifest_roles(manifest["cleanup"]))
        require_nodes(server, page_graph(cleanup_recipe(manifest, "0" * 64), 0, "check"))
    real_folder(drafts)
    render_set(server, drafts, person_id, manifest, recipe_graph, f"storybook/{PEOPLE[kind]['folder']}/{person_id}")
    print(f"wrote {person_id}'s candidates, contact sheet and recipe to {drafts} -- pick a seed, then "
          f"`lock-{kind} {typed(kind, person_id)}`")


def lock_person(args, kind, person_id, profile, touched=None):
    reshape = load_reshape(kind, person_id)
    if reshape and args.seed != reshape["seed"]:
        sys.exit(f"{person_id}'s reshape file is for seed {reshape['seed']}, not {args.seed}")
    commit_lock(PEOPLE[kind]["drafts"], PEOPLE[kind]["locked"], person_id, args.seed, args.force,
                f"{kind} {typed(kind, person_id)}",
                lambda staged, manifest: person_embedded_problems(kind, staged, manifest, args.seed,
                                                                  {person_id: profile}, reshape), reshape, touched,
                (lambda space, digest: keep_earlier(kind, person_id, profile, space, digest)) if kind in EARLIER_KINDS
                else None)


def reshape_person(kind, person_id):
    """Draw a child's or a friend's (kind) reshaped sheet into their drafts, from the candidate at their reshape
    file's seed. ComfyUI is not involved."""
    reshape = load_reshape(kind, person_id)
    folder, drafts_rel = PEOPLE[kind]["folder"], PEOPLE[kind]["drafts"]
    if reshape is None:
        sys.exit(f"{person_id} has no reshape file, {folder}/{RESHAPES}/{person_id}.json")
    drafts, seed = real_folder(drafts_rel), reshape["seed"]
    candidate, recipe = drafts / f"{person_id}-candidate-{seed}.png", drafts / f"{person_id}-recipe.json"
    with art_lock():
        for path in (recipe, candidate):
            if not path.is_file():
                sys.exit(f"{drafts_rel}/{path.name} is missing -- run `{kind} {person_id}` first")
        recorded, data = json.loads(recipe.read_text()).get("candidates"), candidate.read_bytes()
        if not isinstance(recorded, dict) or recorded.get(candidate.name) != hashlib.sha256(data).hexdigest():
            sys.exit(f"{candidate.name} is not the bytes `{kind}` rendered -- re-run `{kind} {person_id}`")
        drawn = reshape_sheet(Image.open(io.BytesIO(data)), reshape)
        out = drafts / draft_reshaped(person_id, seed)
        with tempfile.TemporaryDirectory(dir=drafts, prefix=".staging-") as tmp:
            drawn.save(Path(tmp) / out.name)
            os.replace(Path(tmp) / out.name, out)
    print(f"wrote {drafts_rel}/{out.name} -- look at it, then `lock-{kind} {person_id} --seed {seed}`")


def cmd_reshape_child(args):
    load_child(args.child)
    reshape_person("child", args.child)


def cmd_reshape_friend(args):
    load_person("friend", args.friend)
    load_friends(load_canon())
    reshape_person("friend", args.friend)


def cmd_child(args):
    draw_person(args.server, "child", args.child, load_child(args.child))


def cmd_lock_child(args):
    lock_person(args, "child", args.child, load_child(args.child), touched_input(args))


def cmd_friend(args):
    profile = load_person("friend", args.friend)
    load_friends(load_canon())          # one name, one character: a friend is drawn only from a sound roster
    draw_person(args.server, "friend", args.friend, profile)


def cmd_lock_friend(args):
    profile = load_person("friend", args.friend)
    load_friends(load_canon())
    lock_person(args, "friend", args.friend, profile, touched_input(args))


def cmd_grownup(args):
    draw_person(args.server, "grownup", args.grownup, load_person("grownup", args.grownup))


def touched_input(args):
    """(the finished picture's bytes, its note) from a lock command's --touched and --note, None without them, or exit."""
    if (args.touched is None) != (args.note is None):
        sys.exit("--touched and --note go together: the finished picture, and what was changed and who approved it")
    if args.touched is None:
        return None
    if not args.note.strip():
        sys.exit("the note is blank; it says what was changed, who approved it, and their words")
    try:
        return args.touched.read_bytes(), args.note
    except OSError as error:
        sys.exit(f"{args.touched} can't be read ({error})")


def cmd_lock_grownup(args):
    profile = load_person("grownup", args.grownup)
    lock_person(args, "grownup", args.grownup, profile, touched_input(args))


def cmd_room(args):
    draw_person(args.server, "room", *load_room(args.home, args.room))


def cmd_lock_room(args):
    lock_person(args, "room", *load_room(args.home, args.room), touched_input(args))


def book_inputs(args, whole=False):
    """The canon, the personal story, the child's profile, the friends (a family story's are the child's family), the
    family's own words for its pages (or None) and the page number a book command draws on, or exit when any of
    them can't be drawn from."""
    canon = load_canon()
    friends = load_friends(canon)
    story = load_personal(args.story)
    problems = story_problems(story, canon, personal=True, friends=friends)
    if problems:
        sys.exit(f"{PERSONAL}/{args.story}.json can't be drawn from: " + "; ".join(problems))
    profile = load_child(args.child)
    own_words = None
    if is_family(story):
        friends, own_words = load_family(args.child, profile)
        unused = page_looks_clash(args.story, story, own_words)
        if unused:
            sys.exit(f"{FAMILIES}/{args.child}.json has words {args.story} can't use: " + "; ".join(unused))
    clash = name_clash(story, profile, friends)
    if clash:
        sys.exit(f"{args.child} can't be the hero of {args.story}: " + "; ".join(clash))
    number = None if whole else page_number(args.story, story, args.number)
    if number and is_shared(story_page(story, number)):
        sys.exit(f"{page_name(number)} of {args.story} is the people-free picture {story_page(story, number)['shared']!r}; "
                 f"nothing is drawn or locked for it")
    return canon, story, profile, friends, own_words, number


# Where each kind of book-page reference is locked, and the commands that draw and lock it.
SHEET_KINDS = {"child": (CHILD_LOCKED, "child", "lock-child"), "friend": (FRIEND_LOCKED, "friend", "lock-friend"),
               "grownup": (GROWNUP_LOCKED, "grownup", "lock-grownup"),
               "character": (LOCKED, "character", "lock")}


def book_sheets(canon, child_id, profile, friends, references):
    """Validated sheet bytes and every problem keyed by (kind, id). Caller holds art_lock through the read."""
    references = list(dict.fromkeys(references))
    folders = {kind: STORYBOOK / data[0] for kind, data in SHEET_KINDS.items()}
    problems = {"character": locked_problems(canon),
                "child": person_locked_problems("child", {child_id: profile})}
    for kind in {kind for kind, _ in references} & {"friend", "grownup"}:
        problems[kind] = person_locked_problems(kind, {ref: {key: value for key, value in friends[ref].items()
                                                             if key != "home"} for ref in friends})
    sheets, issues = {}, {}
    for kind, ref in references:
        folder = folders[kind]
        whys = [f"{path.name}: {why}" for path, why in problems[kind]
                if path == folder or path.name.split(".")[0] == ref]
        path = folder / f"{ref}.png"
        if not path.is_file():
            _, draw, lock = SHEET_KINDS[kind]
            reshaped = kind in PEOPLE and (STORYBOOK / PEOPLE[kind]["folder"] / RESHAPES / f"{ref}.json").is_file()
            whys.append(f"{ref} has no locked sheet -- run `{draw} {ref}`, then "
                        + (f"`reshape-{draw} {ref}`, then " if reshaped else "") + f"`{lock} {ref}`, first")
        if not (folder / f"{ref}.recipe.json").is_file():
            whys.append(f"{ref} has no lock recipe")
        if whys:
            issues[(kind, ref)] = whys
        else:
            sheets[(kind, ref)] = path.read_bytes()
    return sheets, issues


def picture_problems(data):
    """Why these bytes can't be a shared page's picture: they are not a whole PNG the size of a drawn page, or some of it
    is see-through, which a book can't print."""
    size = PAGE_RENDERS[PAGE_RENDER]["size"]
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format != "PNG" or image.size != (size, size):
                return [f"it is a {image.size[0]} by {image.size[1]} {image.format}, not a {size} by {size} PNG"]
            if image.convert("RGBA").getextrema()[3][0] < 255:
                return ["part of it is see-through, so it would print in other colours than it shows"]
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError) as error:
        return [f"it is not a picture that opens ({error})"]
    return []


def shared_picture(name):
    """(the bytes of the people-free picture called name, [why they can't be used]). Caller holds art_lock through the
    read, and uses these bytes: they are the ones checked."""
    picture, record = (STORYBOOK / SHARED / f"{name}{end}" for end in (".png", ".json"))
    if picture.resolve() != picture or record.resolve() != record:
        return b"", [f"{name} goes through a symlink; pictures live only in the storybook"]
    if not picture.is_file() or not record.is_file():
        return b"", [f"{name} has no locked picture and record -- run `lock-shared {name}`, first"]
    try:
        kept = json.loads(record.read_text())
    except ValueError as error:
        return b"", [f"{name}'s record is not JSON ({error})"]
    if (not isinstance(kept, dict) or set(kept) != SHARED_RECORD or kept["name"] != name
            or not isinstance(kept["note"], str) or not kept["note"].strip()):
        return b"", [f"{name}'s record is not exactly its {', '.join(sorted(SHARED_RECORD))}"]
    data = picture.read_bytes()
    if hashlib.sha256(data).hexdigest() != kept["sha256"]:
        return b"", [f"{name}.png is not the picture its record has (sha256 differs)"]
    return data, [f"{name}.png: {why}" for why in picture_problems(data)]


def shared_problems():
    """[(path, why)] for everything wrong in the folder of people-free pictures."""
    folder = STORYBOOK / SHARED
    if folder.resolve() != folder:
        return [(folder, f"goes through a symlink to {folder.resolve()}; pictures live only in the storybook")]
    problems, names = [], set()
    for entry in sorted(folder.iterdir()) if folder.is_dir() else []:
        if entry.suffix in (".png", ".json") and STORY_NAME.fullmatch(entry.stem):
            names.add(entry.stem)
        else:
            problems.append((entry, "is not a picture or a record"))
    return problems + [(folder / f"{name}.png", why) for name in sorted(names) for why in shared_picture(name)[1]]


def cmd_lock_shared(args):
    if not STORY_NAME.fullmatch(args.name):
        sys.exit(f"{args.name!r} is not a name the tool takes (lowercase words joined by hyphens)")
    if not args.note.strip():
        sys.exit("the note is blank; it says where the picture came from, who approved it, and their words")
    try:
        data = args.picture.read_bytes()
    except OSError as error:
        sys.exit(f"{args.picture} can't be read ({error})")
    problems = picture_problems(data)
    if problems:
        sys.exit(f"{args.picture} can't be a people-free picture: " + "; ".join(problems))
    folder, digest = real_folder(SHARED), hashlib.sha256(data).hexdigest()
    picture, record = folder / f"{args.name}.png", folder / f"{args.name}.json"
    with art_lock():
        if any(path.is_symlink() for path in (picture, record)):
            sys.exit(f"{args.name} is a symlink; a lock writes only real files")
        if not args.force and any(path.exists() for path in (picture, record)) and not (
                picture.is_file() and sha256(picture) == digest):
            sys.exit(f"{args.name} is already locked with a different picture (use --force to replace it)")
        folder.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=folder, prefix=".staging-") as tmp:
            (Path(tmp) / picture.name).write_bytes(data)
            (Path(tmp) / record.name).write_text(json.dumps({"name": args.name, "sha256": digest, "note": args.note},
                                                            indent=1))
            # A stop between the two leaves a picture its record doesn't have, which every reader refuses.
            for path in (picture, record):
                os.replace(Path(tmp) / path.name, path)
    print(f"locked {SHARED}/{args.name}.png + .json")


def cmd_book_ready(args):
    canon, story, profile, friends, *_ = book_inputs(args, whole=True)
    pages, shared = {}, {}
    for number, page in book_pages(story):
        for reference in book_references(page, args.child, friends):
            pages.setdefault(reference, []).append(number)
        if is_shared(page):
            shared.setdefault(page["shared"], []).append(number)
    with art_lock():
        _, issues = book_sheets(canon, args.child, profile, friends, pages)
        pictures = [{"name": name, "pages": numbers, "problems": shared_picture(name)[1]}
                    for name, numbers in shared.items()]
    ready = not issues and not any(picture["problems"] for picture in pictures)
    print(json.dumps({"story": args.story, "child": args.child,
                      "scope": "reference-sheets-and-shared-pictures" if is_family(story) else "reference-sheets-only",
                      "runtime_checked": False, "references_ready": ready,
                      "references": [{"kind": kind, "name": ref, "pages": numbers,
                                      "problems": issues.get((kind, ref), [])}
                                     for (kind, ref), numbers in pages.items()],
                      **({"shared": pictures} if is_family(story) else {})}, indent=2))
    sys.exit(0 if ready else 1)


def cmd_book_page(args):
    canon, story, profile, friends, own_words, number = book_inputs(args)
    stem = page_stem(number)
    render_version, drafts = page_render_target(args, book_folder(args.story, args.child, "drafts"))
    references = book_references(story_page(story, number), args.child, friends)
    real_folder(drafts)
    with art_lock():
        # Each sheet is read once, under the lock, after its lock checks out: the bytes checked are the bytes
        # uploaded and recorded.
        sheets, issues = book_sheets(canon, args.child, profile, friends, references)
        if issues:
            sys.exit("the cast's locked sheets fail their checks (run `selftest`): " + "; ".join(
                f"{ref}: {why}" for (kind, ref), problems in issues.items() for why in problems))
    manifest = book_page_manifest(args.story, args.child, number, page_template(story), render_version, story, profile,
                                  canon, {key: hashlib.sha256(data).hexdigest() for key, data in sheets.items()}, friends,
                                  own_words)
    require_nodes(args.server, manifest["graph"])
    require_models(args.server, manifest_roles(manifest))
    for reference in manifest["references"]:
        upload(args.server, sheets[(reference["kind"], reference["name"])], reference_name(reference["sha256"]))
    labels = {("child", args.child): profile["name"]}
    render_set(args.server, drafts, stem, manifest, page_graph, f"storybook/books/{args.story}/{args.child}/{stem}",
               references=[(labels.get(key, key[1]), sheets[key]) for key in references])
    report_page_set(args, number, drafts, f"lock-book-page {args.story} {args.child} {number}")


def proof_output(path):
    output = path.resolve()
    if output == STORYBOOK or STORYBOOK in output.parents or output.exists():
        sys.exit("comparison output must be a new directory outside the storybook")
    return output


def book_proof_inputs(args):
    canon, story, profile, friends, own_words, number = book_inputs(args)
    references = book_references(story["pages"][number - 1], args.child, friends)
    with art_lock():
        sheets, issues = book_sheets(canon, args.child, profile, friends, references)
        if issues:
            sys.exit("the cast's locked sheets fail their checks: " + "; ".join(
                f"{ref}: {why}" for (_, ref), problems in issues.items() for why in problems))
    digests = {key: hashlib.sha256(data).hexdigest() for key, data in sheets.items()}
    return canon, story, profile, friends, own_words, number, references, sheets, digests


def cmd_compare_book_page(args):
    """V1 against a selected alternative; never a lockable candidate set."""
    output = proof_output(args.output)
    canon, story, profile, friends, own_words, number, references, sheets, digests = book_proof_inputs(args)
    recipes = {version: book_page_manifest(args.story, args.child, number, page_template(story), version,
                                          story, profile, canon, digests, friends, own_words)
               for version in ("v1", args.against_render_version)}
    write_book_proof(args, output, recipes, references, sheets, profile, number)


def cmd_probe_book_scene(args):
    """One explicitly bound V1 scene; isolated evidence, not normal page art."""
    output = proof_output(args.output)
    canon, story, profile, friends, own_words, number, references, sheets, digests = book_proof_inputs(args)
    base = book_page_manifest(args.story, args.child, number, page_template(story), "v1", story, profile, canon, digests,
                              friends, own_words)
    try:
        recipe = actor_scene_manifest(base, json.loads(args.actors.read_text()))
    except (OSError, ValueError) as error:
        sys.exit(f"invalid actor scene: {error}")
    write_book_proof(args, output, {"actor-v1": recipe}, references, sheets, profile, number,
                     kind="book-page-scene-proof")


def write_book_proof(args, output, recipes, references, sheets, profile, number, kind="book-page-comparison"):
    """The single proof writer: runtime boundaries, validation and retained partial receipts."""
    for recipe in recipes.values():
        require_nodes(args.server, recipe["graph"])
        require_models(args.server, manifest_roles(recipe))
    runtime = server_runtime(args.server)
    if runtime is None:
        sys.exit("comparison needs a reported ComfyUI version")
    # Exclusive creation prevents replacing an earlier proof. No resume: a pair belongs to one invocation.
    output.mkdir(mode=0o700)
    receipt = {"kind": kind, "status": "incomplete", "art_approved": False,
               "seed": args.seed, "runtime": runtime, "renders": {},
               "timing_scope": "sequential end-to-end including queue, model loading and download; not a benchmark"}

    def record():
        path = output / "comparison.json"
        path.write_text(json.dumps(receipt, indent=2) + "\n")
        path.chmod(0o600)

    record()
    try:
        for reference in next(iter(recipes.values()))["references"]:
            upload(args.server, sheets[(reference["kind"], reference["name"])], reference_name(reference["sha256"]))
        for version, recipe in recipes.items():
            if server_runtime(args.server) != runtime:
                raise RenderFailed("runtime changed before comparison render")
            path = output / f"{version}.png"
            prefix = f"storybook/comparison/{args.story}/{args.child}/{page_stem(number)}-{args.seed}-{version}"
            print(f"rendering {version}, seed {args.seed}", flush=True)
            started = time.perf_counter()
            render(args.server, page_graph(recipe, args.seed, prefix), path)
            path.chmod(0o600)
            elapsed = time.perf_counter() - started
            problem = candidate_problem(path, recipe, args.seed, page_graph)
            if problem:
                raise RenderFailed(problem)
            if server_runtime(args.server) != runtime:
                raise RenderFailed("runtime changed during comparison render")
            receipt["renders"][version] = {"recipe": recipe, "file": path.name, "sha256": sha256(path),
                                           "elapsed_seconds": elapsed}
            record()
            print(f"validated {version} in {elapsed:.1f}s", flush=True)
        sheet = output / "comparison.png"
        contact_sheet([(f"{v} / seed {args.seed} / draft", output / f"{v}.png") for v in recipes], sheet,
                      references=[(profile["name"] if key == ("child", args.child) else key[1], sheets[key])
                                  for key in references])
        sheet.chmod(0o600)
        receipt.update(status="complete", contact_sheet={"file": sheet.name, "sha256": sha256(sheet)})
        record()
    except (*LOST_COMFY, RenderFailed) as error:
        sys.exit(f"comparison incomplete ({error}); evidence retained in {output}")
    print(f"draft comparison: {output}; no art approved")


def cmd_lock_book_page(args):
    canon, story, profile, friends, own_words, number = book_inputs(args)
    stem, locked, page = page_stem(number), book_folder(args.story, args.child, "locked"), story_page(story, number)
    replaced, touched = STORYBOOK / locked / f"{stem}.recipe.json", touched_input(args)

    def earlier():
        # Only what the page this replaces was drawn from: a new page is drawn from the current pictures.
        used, _ = pages_drawn_from()
        return {sheet for sheet in earlier_sheets() if replaced in used.get(sheet, ())}

    def check(staged, manifest):
        return book_identity(manifest, args.story, args.child, stem) + book_page_embedded_problems(
            staged, manifest, args.seed, canon, {args.story: story}, {args.child: profile}, friends, own_words, earlier())

    def joined(drawings):
        # A part has no draft recipe: which of today's templates or an earlier one it was drawn on, and whose earlier
        # picture it was given, are read from the jobs. check then rebuilds everything from what is recorded here.
        jobs, kept = [drawing_job(drawing.read_bytes()) for drawing in drawings], earlier()
        given = set().union(*(names for _, names in jobs))
        sheets = page_sheet_digests(book_references(page, args.child, friends), {"references": [
            {"kind": kind, "name": ref, "sha256": digest} for kind, ref, digest in kept
            if reference_name(digest) in given]}, kept)
        versions = [version for version in reversed(PAGE_TEMPLATES) if template_fits(version, is_family(story))]
        parts = []
        for part, (drawing, (seed, _)) in enumerate(zip(drawings, jobs), 1):
            tries = [part_record(book_page_manifest(args.story, args.child, number, version, PAGE_RENDER, story, profile,
                                                    canon, sheets, friends, own_words, part), seed)
                     for version in versions]
            parts.append(next((made for made in tries if not render_problems(drawing, made, seed, page_graph)), tries[0]))
        return joined_page_manifest(args.story, args.child, number, story, sheets, friends, parts)

    if args.drawing is None:
        commit_lock(book_folder(args.story, args.child, "drafts"), locked, stem, args.seed, args.force,
                    f"book-page {args.story} {args.child} {number}", check, touched=touched)
        return
    parts = len(page.get(PARTS, []))
    if len(args.drawing) != parts:
        sys.exit(f"{page_name(number)} of {args.story} is in {parts} parts, so it takes {parts} drawings, in the parts' order"
                 if parts else f"{page_name(number)} of {args.story} is not in parts, so it takes --seed and not --drawing")
    if touched is None:
        sys.exit("--drawing needs --touched and --note too: no one drawing is the finished page")
    commit_joined_page(locked, stem, args.drawing, touched, args.force, joined, check)


def reportlab():
    """What make-book uses of ReportLab, with the book's fonts registered, or exit. No other command needs it."""
    try:
        from reportlab.lib.utils import ImageReader
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        from reportlab.pdfgen.canvas import Canvas
    except ImportError:
        sys.exit("make-book needs ReportLab to write the PDF: sudo apt install python3-reportlab")
    for style in (TITLE_TYPE, WORDS_TYPE):
        pdfmetrics.registerFont(TTFont(style["font"], str(FONTS / f"{style['font']}.ttf")))
    return Canvas, ImageReader, pdfmetrics


def missing_letters(text, font):
    """The letters of text that a registered font can't draw, each once; they would print as empty boxes."""
    return sorted({letter for letter in text if not letter.isspace() and ord(letter) not in font.face.charToGlyph})


def broken_lines(text, width, measure):
    """text as lines no wider than width by measure(line), or None when one of its words is wider than that."""
    lines = []
    for word in text.split():
        if measure(word) > width:
            return None
        if lines and measure(f"{lines[-1]} {word}") <= width:
            lines[-1] += f" {word}"
        else:
            lines.append(word)
    return lines


def set_words(texts, style, string_width):
    """(size, [each text's lines]) at the largest of the style's sizes at which every text fits a page's band, or
    (None, [the texts that don't fit at the smallest])."""
    for size in style["sizes"]:
        lines = [broken_lines(text, BOOK_WIDTH - 2 * BOOK_SIDE, lambda line: string_width(line, style["font"], size))
                 for text in texts]
        long = [text for text, text_lines in zip(texts, lines) if text_lines is None
                or len(text_lines) * size * style["leading"] > BOOK_HEIGHT - BOOK_WIDTH - 2 * BOOK_EDGE]
        if not long:
            return size, lines
    return None, long


def set_title(title, style, string_width):
    """(size, the title's lines) as set_words sets them, except that a title with one comma that needs more than one line
    at the largest size breaks after the comma, at the largest size at which both lines fit whole. When no size does
    that, it is set as set_words sets it. (None, the title) when that can't set it either."""
    width, words = BOOK_WIDTH - 2 * BOOK_SIDE, title.split()
    first = next((n for n, word in enumerate(words, 1) if word.endswith(",")), len(words))
    lines = [" ".join(words[:first]), " ".join(words[first:])]
    if (title.count(",") == 1 and lines[0] != "," and lines[1]
            and string_width(" ".join(words), style["font"], style["sizes"][0]) > width):
        for size in style["sizes"]:
            if (all(string_width(line, style["font"], size) <= width for line in lines)
                    and len(lines) * size * style["leading"] <= BOOK_HEIGHT - BOOK_WIDTH - 2 * BOOK_EDGE):
                return size, lines
    size, (lines,) = set_words([title], style, string_width)
    return size, lines


def book_pdf(title, words, pictures, cover):
    """The book's bytes: the title over the cover's picture, then each of pictures with its words under it. pictures are
    locked pages' PNG bytes, and cover is the number of one of them, or the PNG bytes of a cover's own. Exits when the
    words can't be set."""
    canvas, image_reader, metrics = reportlab()
    unknown = [f"{where} has {', '.join(map(repr, letters))}" for where, text, style in
               [("the title", title, TITLE_TYPE), *((f"page {n}", text, WORDS_TYPE) for n, text in enumerate(words, 1))]
               for letters in [missing_letters(text, metrics.getFont(style["font"]))] if letters]
    if unknown:
        sys.exit("the book's fonts can't draw every letter: " + "; ".join(unknown))
    title_size, title_lines = set_title(title, TITLE_TYPE, metrics.stringWidth)
    size, lines = set_words(words, WORDS_TYPE, metrics.stringWidth)
    if title_size is None or size is None:
        long = (["the title"] if title_size is None else []) + (
            [f"page {n}" for n, text in enumerate(words, 1) if text in lines] if size is None else [])
        sys.exit(f"the words don't fit beside the picture at {WORDS_TYPE['sizes'][-1]} points: {', '.join(long)}")

    def printed(data):
        jpeg, image = io.BytesIO(), Image.open(io.BytesIO(data)).convert("RGB")
        image.info = {}    # a locked PNG carries its whole recipe, and a JPEG would keep some of what it carries
        image.save(jpeg, "JPEG", quality=92, subsampling=0)
        return image_reader(jpeg)

    jpegs = [printed(data) for data in pictures]
    front = printed(cover) if isinstance(cover, bytes) else jpegs[cover - 1]
    out, band = io.BytesIO(), BOOK_HEIGHT - BOOK_WIDTH
    # invariant: no clock and no random id in the file, so the same book is the same bytes.
    pdf = canvas(out, pagesize=(BOOK_WIDTH, BOOK_HEIGHT), invariant=1, initialFontName=WORDS_TYPE["font"])
    pdf.setTitle(title)
    # Requests: the app that opens the book decides.
    pdf.showFullScreen0()
    pdf._doc.Catalog.setPageLayout("OneColumn")
    pdf.setViewerPreference("FitWindow", "true")
    pdf.setViewerPreference("NonFullScreenPageMode", "UseNone")

    def page(picture, picture_y, band_y, style, points, text_lines, centred):
        pdf.setFillColorRGB(*BOOK_PAPER)
        pdf.rect(0, 0, BOOK_WIDTH, BOOK_HEIGHT, stroke=0, fill=1)
        pdf.drawImage(picture, 0, picture_y, BOOK_WIDTH, BOOK_WIDTH)
        pdf.setFillColorRGB(*BOOK_INK)
        pdf.setFont(style["font"], points)
        leading = points * style["leading"]
        y = band_y + (band + len(text_lines) * leading) / 2 - points
        for line in text_lines:
            (pdf.drawCentredString if centred else pdf.drawString)(BOOK_WIDTH / 2 if centred else BOOK_SIDE, y, line)
            y -= leading
        pdf.showPage()

    page(front, 0, BOOK_WIDTH, TITLE_TYPE, title_size, title_lines, True)
    for picture, text_lines in zip(jpegs, lines):
        page(picture, band, 0, WORDS_TYPE, size, text_lines, False)
    pdf.save()
    return out.getvalue()


def book_output(path):
    """Where a book or its side-by-side sheet may be written, or exit: in a folder that exists, in no copy of this
    repository. The repository is public, and a book is one child's name and pictures."""
    output = path.parent.resolve() / path.name
    if not output.parent.is_dir():
        sys.exit(f"there is no folder {output.parent}")
    if any((folder / "storybook/tools/story-recipe.py").is_file() for folder in output.parents):
        sys.exit(f"{output} is inside this repository, which is public; keep a child's book outside it")
    return output


def write_new(output, data):
    """data as a new file at output, whole or not at all, and never over a file that is there."""
    try:
        output.open("xb").close()    # takes the name; a file that got there first stays as it is
    except FileExistsError:
        sys.exit(f"{output} exists already; only a new file is written")
    try:
        with tempfile.TemporaryDirectory(dir=output.parent, prefix=".story-recipe-") as tmp:
            staged = Path(tmp) / output.name
            staged.write_bytes(data)
            os.replace(staged, output)
    except BaseException:
        output.unlink(missing_ok=True)
        raise


def book_pictures(args, canon, story, profile, friends, own_words, pages, unfinished=False):
    """{page number: its picture} for these pages (as book_pages gives them) of a child's book: every locked page and
    people-free picture, each passing its checks, or exit. An unfinished book's are the ones there are so far. Caller
    holds art_lock."""
    problems = book_lock_problems(args.story, args.child, canon, {args.story: story}, {args.child: profile}, friends,
                                  own_words)
    if problems:
        sys.exit("the locked pages fail their checks (run `selftest`): "
                 + "; ".join(f"{path.name}: {why}" for path, why in problems))
    locked, pictures = STORYBOOK / book_folder(args.story, args.child, "locked"), {}
    for number, page in pages:
        stem = page_stem(number)
        folder, kept_as = (STORYBOOK / SHARED, page["shared"]) if is_shared(page) else (locked, stem)
        if unfinished and not any(folder.glob(f"{kept_as}.*")):
            continue
        if is_shared(page):
            data, whys = shared_picture(page["shared"])
            if whys:
                sys.exit(f"{page_name(number)}'s people-free picture can't be used: " + "; ".join(whys))
        else:
            data = (locked / f"{stem}.png").read_bytes()
            recorded = json.loads((locked / f"{stem}.recipe.json").read_text())["files"][f"{stem}.png"]
            if hashlib.sha256(data).hexdigest() != recorded:
                sys.exit(f"{stem}.png changed while it was being read")
        pictures[number] = data
    return pictures


def cmd_make_book(args):
    canon, story, profile, friends, own_words, _ = book_inputs(args, whole=True)
    if args.cover is not None:
        page_number(args.story, story, args.cover)
    elif COVER not in story:
        sys.exit(f"{args.story} has no {COVER} of its own: give it one in its file, or say whose picture goes on the front "
                 f"with --cover <page number>")
    output = book_output(args.output)
    locked = STORYBOOK / book_folder(args.story, args.child, "locked")
    pages = [(number, page) for number, page in book_pages(story) if number != COVER or args.cover is None]
    with art_lock():
        missing = [n for n, page in pages if not is_shared(page) and not (locked / f"{page_stem(n)}.png").is_file()]
        if missing:
            sys.exit(f"{args.story} for {args.child} is missing {page_names(missing, 'locked pages')}; draw each "
                     f"with `book-page` and lock your pick with `lock-book-page`")
        pictures = book_pictures(args, canon, story, profile, friends, own_words, pages)
        notes = earlier_notes(f"{args.story}/{args.child}")
    if COVER in story and args.cover is not None:
        notes.append(f"the front has page {args.cover}'s picture, not the story's own {COVER}")
    cover = pictures.pop(COVER, args.cover)
    homes = home_names(friends)
    data = book_pdf(fill(story["title"], profile, homes=homes), paragraphs(fill(story["text"], profile, homes=homes)),
                    list(pictures.values()), cover)
    write_new(output, data)
    print(f"made {output}: a cover and {len(pictures)} pages")
    for note in notes:
        print(f"note: {note}")


def side_by_side(rows):
    """A PNG's bytes with these rows, [(name, approved, pages)]: the name, then the approved picture with the pages beside
    it, each picture under its words. approved and each of pages are (words, PNG bytes, or None for an empty space);
    approved is None for a row that has no such picture."""
    lines = [max(1, -(-len(pages) // SIDE_ACROSS)) for _, _, pages in rows]
    sheet = Image.new("RGB", ((1 + SIDE_ACROSS) * SIDE_TILE,
                              sum(SIDE_NAME + count * (SIDE_LABEL + SIDE_TILE) for count in lines)), "white")
    draw, top = ImageDraw.Draw(sheet), 0
    heading, small = (ImageFont.truetype(FONTS / f"{style['font']}.ttf", size)
                      for style, size in ((TITLE_TYPE, 40), (WORDS_TYPE, 22)))
    for (name, approved, pages), count in zip(rows, lines):
        draw.text((8, top + SIDE_NAME // 2), name, "black", heading, "lm")
        top += SIDE_NAME
        places = [(0, 0, approved)] if approved else []
        places += [(1 + n % SIDE_ACROSS, n // SIDE_ACROSS, page) for n, page in enumerate(pages)]
        for column, line, (words, data) in places:
            left, up = column * SIDE_TILE, top + line * (SIDE_LABEL + SIDE_TILE)
            draw.text((left + 8, up + SIDE_LABEL // 2), words, "black", small, "lm")
            if data is not None:
                with Image.open(io.BytesIO(data)) as picture:
                    sheet.paste(picture.convert("RGB").resize((SIDE_TILE, SIDE_TILE)), (left, up + SIDE_LABEL))
        top += count * (SIDE_LABEL + SIDE_TILE)
    out = io.BytesIO()
    sheet.save(out, "PNG")
    return out.getvalue()


def cmd_side_by_side(args):
    canon, story, profile, friends, own_words, _ = book_inputs(args, whole=True)
    output = book_output(args.output)
    people = {}    # (kind, id) -> (their name, the numbers of the pages they are on), in story order
    for number, page in book_pages(story):
        for member, (kind, ref) in zip(page.get("cast", ()), book_references(page, args.child, friends)):
            name = {"child": profile, "character": {"name": member}}.get(kind) or friends[ref]
            people.setdefault((kind, ref), (name["name"], []))[1].append(number)
    with art_lock():
        pictures = book_pictures(args, canon, story, profile, friends, own_words, book_pages(story), unfinished=True)
        approved = [(kind, ref) for kind, ref in people if any((STORYBOOK / SHEET_KINDS[kind][0]).glob(f"{ref}.*"))]
        sheets, issues = book_sheets(canon, args.child, profile, friends, approved)
    if issues:
        sys.exit("; ".join(f"{people[reference][0]}'s approved picture fails its check: {'; '.join(whys)}"
                           for reference, whys in issues.items()))
    shown = lambda numbers: [(page_name(number), pictures[number]) for number in numbers if number in pictures]
    rows = [(name, ("approved picture", sheets[reference]) if reference in sheets else ("no approved picture yet", None),
             shown(numbers)) for reference, (name, numbers) in people.items()]
    nobody = shown(number for number, page in book_pages(story) if is_shared(page))
    write_new(output, side_by_side(rows + ([("Nobody in the picture", None, nobody)] if nobody else [])))
    print(f"wrote {output}")
    waiting = [name for reference, (name, _) in people.items() if reference not in sheets]
    if waiting:
        print(f"no approved picture yet: {', '.join(waiting)}")
    missing = [number for number, _ in book_pages(story) if number not in pictures]
    print(f"not locked yet: {page_names(missing)}" if missing else "every page is locked")


def lock_folder_problems(folder, kind, recipe_problems, owns=lambda manifest, png: {png.name}):
    """[(path, why)] for everything wrong in a locked folder: entries that aren't regular files, files that aren't
    exactly one recipe's or no longer have their locked bytes, a recipe that doesn't record exactly the files
    owns(manifest, png) says a lock of this kind owns, and whatever recipe_problems(recipe, manifest, png) finds wrong
    with it."""
    problems, owners = [], {}
    if folder.resolve() != folder:
        return [(folder, f"goes through a symlink to {folder.resolve()}; locks live only in the storybook")]
    if not folder.is_dir():
        return problems
    entries = sorted(folder.iterdir())
    for entry in entries:
        if entry.is_symlink() or not entry.is_file():
            problems.append((entry, "is not a regular file; the locked folder holds only files with a record"))
    for recipe in (e for e in entries if e.name.endswith(".recipe.json") and e.is_file() and not e.is_symlink()):
        owners.setdefault(recipe, []).append(recipe)
        try:
            manifest = json.loads(recipe.read_text())
        except (OSError, ValueError) as error:
            problems.append((recipe, f"cannot read lock recipe ({error})"))
            continue
        if not isinstance(manifest, dict):
            problems.append((recipe, "lock recipe is not a JSON object"))
            continue
        files = manifest.get("files") if isinstance(manifest.get("files"), dict) else {}
        png = folder / f"{recipe.name.removesuffix('.recipe.json')}.png"
        owned = owns(manifest, png)
        if set(files) != owned:
            problems.append((recipe, f"it records files {sorted(files)}; a {kind} lock owns {', '.join(sorted(owned))}"))
        for file_name, digest in files.items():
            owners.setdefault(folder / file_name, []).append(recipe)
            if (folder / file_name).is_file() and sha256(folder / file_name) != digest:
                problems.append((recipe, f"{file_name} has changed since it was locked (sha256 differs)"))
        if PARTS not in manifest and manifest.get("chosen_seed") not in SEEDS:
            problems.append((recipe, f"its chosen_seed {manifest.get('chosen_seed')!r} is not one of the rendered seeds"))
        if not png.is_file():
            problems.append((recipe, f"{png.name} is not on disk"))
        problems += [(recipe, why) for why in recipe_problems(recipe, manifest, png)]
    for entry in entries:
        claims = owners.get(entry, [])
        if entry.is_file() and not entry.is_symlink() and len(claims) != 1:
            problems.append((entry, "no recipe owns it" if not claims else "more than one recipe claims it"))
    return problems


def locked_problems(canon):
    """[(path, why)] for everything wrong with the character locks."""
    def character_lock(recipe, manifest, png):
        whys = []
        if manifest.get("name") != recipe.name.removesuffix(".recipe.json"):
            whys.append(f"it is {manifest.get('name')!r}'s recipe under another character's name")
        if png.is_file():
            whys += embedded_problems(png, manifest, manifest.get("chosen_seed"), canon)
            if manifest.get("source") != f"{DRAFTS}/{manifest.get('name')}-candidate-{manifest.get('chosen_seed')}.png":
                whys.append("its recorded source is not the draft lock copies for it")
        return whys
    return lock_folder_problems(STORYBOOK / LOCKED, "character", character_lock)


def story_and_page_problems(canon):
    """([(path, why)], stories checked) for every story's snapshot and plan, and every page lock."""
    problems, sound, folder = [], {}, STORYBOOK / STORIES
    story_files = sorted(folder.glob("*.json")) if folder.is_dir() else []
    for path in story_files:
        try:
            story = json.loads(path.read_text())
        except ValueError as error:
            problems.append((path, f"is not JSON ({error})"))
            continue
        whys = (story_problems(story, canon) if STORY_NAME.fullmatch(path.stem)
                else [f"{path.stem!r} is not a story name (lowercase words joined by hyphens)"])
        problems += [(path, why) for why in whys]
        if not whys:
            sound[path.stem] = story
    pages = STORYBOOK / PAGES
    for story_folder in sorted(pages.iterdir()) if pages.is_dir() else []:
        name, locked = story_folder.name, story_folder / "locked"
        if name not in sound:
            if os.path.lexists(locked):
                problems.append((locked, f"holds page locks for {name!r}, which has no story in {STORIES}/ that "
                                         f"passes its check"))
            continue

        def page_lock(recipe, manifest, png, name=name):
            stem = recipe.name.removesuffix(".recipe.json")
            whys = page_identity(manifest, name, stem)
            if png.is_file():
                whys += page_embedded_problems(png, manifest, manifest.get("chosen_seed"), canon, sound)
                drafted = f"{page_folder(name, 'drafts')}/{stem}-candidate-{manifest.get('chosen_seed')}.png"
                if manifest.get("source") != drafted:
                    whys.append("its recorded source is not the draft lock copies for it")
            return whys
        problems += lock_folder_problems(locked, "page", page_lock)
    return problems, len(story_files)


def sound_files(folder, check):
    """([(path, why)], {stem: content} for those that pass) for every .json in folder: each must be JSON, be named
    as a story is (lowercase words joined by hyphens), and pass check(content)."""
    problems, sound = [], {}
    for path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        try:
            content = json.loads(path.read_text())
        except ValueError as error:
            problems.append((path, f"is not JSON ({error})"))
            continue
        whys = (check(content) if STORY_NAME.fullmatch(path.stem)
                else [f"{path.stem!r} is not a name the tool takes (lowercase words joined by hyphens)"])
        problems += [(path, why) for why in whys]
        if not whys:
            sound[path.stem] = content
    return problems, sound


def recorded_reshape(kind, manifest, stem):
    """(the reshape an earlier lock's own recipe records, or None, why it can't be drawn from)."""
    if kind in NEVER_RESHAPED or "reshape" not in manifest:
        return None, []
    whys = [f"its recorded reshape: {why}" for why in reshape_problems(manifest["reshape"])]
    return (None if whys else manifest["reshape"]), whys


def person_folder_problems(kind, profiles, folder, reshape_of):
    """[(path, why)] for everything wrong with the children's, friends', grown-ups' or rooms' (kind) locks in this
    folder. reshape_of(kind, recipe, id) is (the reshape that sheet was made with, or None, what is wrong with it)."""
    drafts = PEOPLE[kind]["drafts"]

    def person_lock(recipe, manifest, png):
        whys = []
        if manifest.get(kind) != recipe.name.removesuffix(".recipe.json"):
            whys.append(f"it is {manifest.get(kind)!r}'s recipe under another {kind}'s name")
        reshape, wrong = reshape_of(kind, manifest, png.stem)
        whys += wrong
        if png.is_file():
            whys += person_embedded_problems(kind, png, manifest, manifest.get("chosen_seed"), profiles, reshape)
            if manifest.get("source") != f"{drafts}/{manifest.get(kind)}-candidate-{manifest.get('chosen_seed')}.png":
                whys.append("its recorded source is not the draft lock copies for it")
        return whys

    def person_files(manifest, png):
        # Its sheet, a two-stage sheet's text render, by the template its recipe names, and a reshaped or touched-up
        # sheet's source.
        version = manifest.get("template_version")
        two_stage = isinstance(version, str) and "cleanup" in PEOPLE[kind]["templates"].get(version, {})
        reshaped = reshape_of(kind, manifest, png.stem) != (None, [])
        return ({png.name} | ({locked_render(png.stem)} if two_stage else set())
                | ({locked_source(png.stem)} if reshaped or "touched" in manifest else set()))
    return lock_folder_problems(folder, kind, person_lock, person_files)


def person_locked_problems(kind, profiles):
    """[(path, why)] for everything wrong with the children's or the friends' (kind) reshape files and locks, from
    their profiles (profiles: id -> a profile that passes its check)."""
    problems, reshapes = reshape_files(kind)
    return problems + person_folder_problems(kind, profiles, STORYBOOK / PEOPLE[kind]["locked"],
                                             lambda kind, manifest, stem: (reshapes.get(stem), []))


def earlier_problems(kind, profiles):
    """[(path, why)] for everything wrong in this kind's earlier/ folder: each lock in it must pass every check that a
    current one does, with the reshape its own recipe records, and a finished page must be drawn from it."""
    folder, problems = earlier_folder(kind), []
    if folder.resolve() != folder:
        return [(folder, f"goes through a symlink to {folder.resolve()}; locks live only in the storybook")]
    sheets, (used, unread) = earlier_sheets(), pages_drawn_from()
    for entry in sorted(folder.iterdir()) if folder.is_dir() else []:
        if entry.is_symlink() or not entry.is_dir() or not DIGEST.fullmatch(entry.name):
            problems.append((entry, "is not a folder named by a picture's SHA-256; earlier locks live in those"))
            continue
        problems += person_folder_problems(kind, profiles, entry, recorded_reshape)
        held = [sheet for sheet in sheets if sheet[0] == kind and sheet[2] == entry.name]
        if len(held) != 1:
            problems.append((entry, "does not hold one person's lock whose picture has the SHA-256 it is named by"))
        elif is_current(*held[0]):
            problems.append((entry, "is the current picture too; the next lock clears it"))
        elif held[0] not in used and not unread:
            problems.append((entry, "no finished page is drawn from it; the next lock clears it"))
    return problems


def earlier_notes(books="*/*"):
    """What to tell the operator about the finished pages (of these books) that were drawn from an earlier picture."""
    folders = {path / "locked" for path in (STORYBOOK / BOOKS).glob(books)}
    sheets = {sheet for sheet in earlier_sheets() if not is_current(*sheet)}
    page = lambda recipe: (f"{recipe.parent.parent.relative_to(STORYBOOK / BOOKS).as_posix()} "
                           f"{recipe.name.removesuffix('.recipe.json')}")
    return [f"{page(recipe)} is drawn from {person_id}'s earlier picture {digest[:12]}, not the current one"
            for (kind, person_id, digest), recipes in sorted(pages_drawn_from()[0].items(), key=lambda item: item[1])
            if (kind, person_id, digest) in sheets for recipe in recipes if recipe.parent in folders]


def book_lock_problems(name, child_id, canon, stories, profiles, friends, own_words):
    """[(path, why)] for everything wrong with one child's locked pages of one personal story."""
    earlier = earlier_sheets()

    def book_lock(recipe, manifest, png):
        stem = recipe.name.removesuffix(".recipe.json")
        whys = book_identity(manifest, name, child_id, stem)
        if png.is_file():
            whys += book_page_embedded_problems(png, manifest, manifest.get("chosen_seed"), canon, stories, profiles,
                                                friends, own_words, earlier)
            drafted = f"{book_folder(name, child_id, 'drafts')}/{stem}-candidate-{manifest.get('chosen_seed')}.png"
            if PARTS not in manifest and manifest.get("source") != drafted:
                whys.append("its recorded source is not the draft lock copies for it")
        return whys
    return lock_folder_problems(STORYBOOK / book_folder(name, child_id, "locked"), "book page", book_lock,
                                lambda manifest, png: {png.name, *page_sources(manifest, png.stem)})


def child_and_book_problems(canon):
    """([(path, why)], counts) for every child, friend and grown-up profile, family, house, personal story, person's and
    room's lock, and book page lock."""
    problems, profiles = sound_files(STORYBOOK / CHILDREN, child_problems)
    friend_whys, friends = friend_roster(canon)
    story_whys, stories = sound_files(STORYBOOK / PERSONAL,
                                      lambda story: story_problems(story, canon, personal=True, friends=friends))
    family_whys, families, grownups = family_roster(profiles)
    house_whys, rooms = house_roster()
    for child_id, (_, own_words) in families.items():
        path = STORYBOOK / FAMILIES / f"{child_id}.json"
        for name in own_words.get(PAGE_LOOKS, {}):
            whys = (page_looks_clash(name, stories[name], own_words) if name in stories and is_family(stories[name])
                    else [f"its {PAGE_LOOKS} are for {name!r}, and {PERSONAL}/ has no such family story that passes its "
                          f"check"])
            problems += [(path, why) for why in whys]
    problems += (friend_whys + story_whys + family_whys + shared_problems() + person_locked_problems("child", profiles)
                 + person_locked_problems("friend", friends) + person_locked_problems("grownup", grownups)
                 + house_whys + person_locked_problems("room", rooms) + earlier_problems("child", profiles)
                 + earlier_problems("friend", friends) + earlier_problems("grownup", grownups))
    books = STORYBOOK / BOOKS
    for story_folder in sorted(books.iterdir()) if books.is_dir() else []:
        for child_folder in sorted(story_folder.iterdir()) if story_folder.is_dir() else []:
            name, child_id, locked = story_folder.name, child_folder.name, child_folder / "locked"
            if name not in stories or child_id not in profiles:
                if os.path.lexists(locked):
                    problems.append((locked, f"holds page locks for {name!r} drawn for {child_id!r}, and there is no "
                                             f"such personal story and child that pass their checks"))
                continue
            family = is_family(stories[name])
            if family and child_id not in families:
                if os.path.lexists(locked):
                    problems.append((locked, f"holds page locks of a family story, and {FAMILIES}/{child_id}.json "
                                             f"doesn't say who {child_id}'s grown-ups are"))
                continue
            people, own_words = families[child_id] if family else (friends, None)
            problems += book_lock_problems(name, child_id, canon, stories, profiles, people, own_words)
    count = lambda folder, pattern: len(list(folder.glob(pattern))) if folder.is_dir() else 0
    return problems, {"children": count(STORYBOOK / CHILDREN, "*.json"),
                      "child locks": count(STORYBOOK / CHILD_LOCKED, "*.recipe.json"),
                      "friends": count(STORYBOOK / FRIENDS, "*.json"),
                      "friend locks": count(STORYBOOK / FRIEND_LOCKED, "*.recipe.json"),
                      "personal stories": count(STORYBOOK / PERSONAL, "*.json"),
                      "book page locks": count(books, "*/*/locked/*.recipe.json"),
                      "houses": count(STORYBOOK / HOUSES, "*.json"),
                      "room locks": count(STORYBOOK / ROOM_LOCKED, "*.recipe.json"),
                      "grown-ups": count(STORYBOOK / GROWNUPS, "*.json"),
                      "grown-up locks": count(STORYBOOK / GROWNUP_LOCKED, "*.recipe.json"),
                      "families": count(STORYBOOK / FAMILIES, "*.json"),
                      "people-free pictures": count(STORYBOOK / SHARED, "*.png")}


def cmd_selftest(args):
    canon = load_canon()
    with art_lock():
        problems = locked_problems(canon)
        story_problems_found, stories = story_and_page_problems(canon)
        child_problems_found, counts = child_and_book_problems(canon)
        notes = earlier_notes()
    problems += story_problems_found + child_problems_found
    for path, why in problems:
        print(f"FAIL {path.relative_to(STORYBOOK)}: {why}")
    for note in notes:
        print(f"note: {note}")
    locks = sorted((STORYBOOK / LOCKED).glob("*.recipe.json")) if (STORYBOOK / LOCKED).is_dir() else []
    page_locks = sorted((STORYBOOK / PAGES).glob("*/locked/*.recipe.json")) if (STORYBOOK / PAGES).is_dir() else []
    print(f"{len(locks)} character locks, {stories} stories and {len(page_locks)} page locks checked against "
          f"{CANON}; " + ", ".join(f"{n} {what}" for what, n in counts.items()) + f"; {len(problems)} problems")
    sys.exit(1 if problems else 0)


def touchable(command):
    """Let a lock command take a touched-up picture (touched_input reads it)."""
    command.add_argument("--touched", type=Path, help="lock this finished picture, touched up from the seed's drawing")
    command.add_argument("--note", help="with --touched: what was changed, who approved it, and their words")


def main():
    global STORYBOOK
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--server", default="http://127.0.0.1:8188")
    ap.add_argument("--storybook", type=Path, default=STORYBOOK, help="storybook root (the tests use a copy)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("character").add_argument("name")
    lk = sub.add_parser("lock")
    lk.add_argument("name")
    lk.add_argument("--seed", type=int, required=True)
    lk.add_argument("--force", action="store_true")
    pg = sub.add_parser("page")
    pg.add_argument("story")
    pg.add_argument("number", type=int)
    pg.add_argument("--render-version", choices=tuple(PAGE_RENDERS),
                    help="render an isolated comparison set at this version, leaving normal drafts unchanged")
    lp = sub.add_parser("lock-page")
    lp.add_argument("story")
    lp.add_argument("number", type=int)
    lp.add_argument("--seed", type=int, required=True)
    lp.add_argument("--force", action="store_true")
    sub.add_parser("child").add_argument("child")
    lc = sub.add_parser("lock-child")
    lc.add_argument("child")
    lc.add_argument("--seed", type=int, required=True)
    lc.add_argument("--force", action="store_true")
    touchable(lc)
    sub.add_parser("friend").add_argument("friend")
    lf = sub.add_parser("lock-friend")
    lf.add_argument("friend")
    lf.add_argument("--seed", type=int, required=True)
    lf.add_argument("--force", action="store_true")
    touchable(lf)
    sub.add_parser("grownup", help="render four seeds of a grown-up's sheet").add_argument("grownup")
    lg = sub.add_parser("lock-grownup")
    lg.add_argument("grownup")
    lg.add_argument("--seed", type=int, required=True)
    lg.add_argument("--force", action="store_true")
    touchable(lg)
    for command in ("room", "lock-room"):
        rm = sub.add_parser(command, help="render four seeds of a house's empty room" if command == "room" else None)
        rm.add_argument("home", choices=HOMES)
        rm.add_argument("room")
        if command == "lock-room":
            rm.add_argument("--seed", type=int, required=True)
            rm.add_argument("--force", action="store_true")
            touchable(rm)
    ls = sub.add_parser("lock-shared", help="keep a finished picture with nobody in it, for family stories")
    ls.add_argument("name")
    ls.add_argument("picture", type=Path)
    ls.add_argument("--note", required=True, help="where it came from, who approved it, and their words")
    ls.add_argument("--force", action="store_true")
    sub.add_parser("reshape-child", help="draw a child's reshaped sheet from their candidate").add_argument("child")
    sub.add_parser("reshape-friend", help="draw a friend's reshaped sheet from their candidate").add_argument("friend")
    for command in ("book-page", "lock-book-page"):
        bp = sub.add_parser(command)
        bp.add_argument("story")
        bp.add_argument("child")
        bp.add_argument("number", type=page_or_cover, help=f"the page's number, or {COVER} for the story's own")
        if command == "book-page":
            bp.add_argument("--render-version", choices=tuple(PAGE_RENDERS),
                            help="render an isolated comparison set at this version, leaving normal drafts unchanged")
        if command == "lock-book-page":
            drawn = bp.add_mutually_exclusive_group(required=True)
            drawn.add_argument("--seed", type=int)
            drawn.add_argument("--drawing", type=Path, action="append",
                               help="the drawing of one part of a page in parts; once for each part, in their order")
            bp.add_argument("--force", action="store_true")
            touchable(bp)
    compare = sub.add_parser("compare-book-page", help="write V1 and an alternative as a matched draft pair outside the storybook")
    compare.add_argument("story")
    compare.add_argument("child")
    compare.add_argument("number", type=int)
    compare.add_argument("--seed", type=int, choices=SEEDS, required=True)
    compare.add_argument("--output", type=Path, required=True)
    compare.add_argument("--against-render-version", choices=("v2", "v3"), default="v2",
                         help="alternative to V1; v3 changes only its step count to 20")
    probe = sub.add_parser("probe-book-scene", help="render one explicit actor-bound V1 draft outside the storybook")
    probe.add_argument("story")
    probe.add_argument("child")
    probe.add_argument("number", type=int)
    probe.add_argument("--seed", type=int, choices=SEEDS, required=True)
    probe.add_argument("--actors", type=Path, required=True, help="JSON array of literals and picture/source/prefix objects")
    probe.add_argument("--output", type=Path, required=True)
    ready = sub.add_parser("book-ready", help="report every required reference sheet without rendering")
    ready.add_argument("story")
    ready.add_argument("child")
    book = sub.add_parser("make-book", help="put a story's locked pages together as one PDF, outside the repository")
    book.add_argument("story")
    book.add_argument("child")
    book.add_argument("--cover", type=int, help="the page whose picture goes on the front; without it, the story's own cover")
    book.add_argument("--output", type=Path, required=True, help="the PDF to write; it must not exist yet")
    beside = sub.add_parser("side-by-side", help="show each person's approved picture beside the locked pages they are on, "
                                                 "as one picture outside the repository")
    beside.add_argument("story")
    beside.add_argument("child")
    beside.add_argument("--output", type=Path, required=True, help="the PNG to write; it must not exist yet")
    sub.add_parser("selftest")
    args = ap.parse_args()
    STORYBOOK = args.storybook.resolve()
    args.server = args.server.rstrip("/")
    try:
        {"character": cmd_character, "lock": cmd_lock, "page": cmd_page, "lock-page": cmd_lock_page,
         "child": cmd_child, "lock-child": cmd_lock_child, "friend": cmd_friend, "lock-friend": cmd_lock_friend,
         "grownup": cmd_grownup, "lock-grownup": cmd_lock_grownup, "room": cmd_room, "lock-room": cmd_lock_room,
         "lock-shared": cmd_lock_shared,
         "reshape-child": cmd_reshape_child, "reshape-friend": cmd_reshape_friend,
         "probe-book-scene": cmd_probe_book_scene, "book-page": cmd_book_page, "book-ready": cmd_book_ready, "compare-book-page": cmd_compare_book_page,
         "lock-book-page": cmd_lock_book_page, "make-book": cmd_make_book,
         "side-by-side": cmd_side_by_side, "selftest": cmd_selftest}[args.cmd](args)
    except LOST_COMFY as error:
        sys.exit(f"ComfyUI at {args.server} is unreachable or answered badly "
                 f"({getattr(error, 'reason', error)}); nothing was written")


if __name__ == "__main__":
    main()
