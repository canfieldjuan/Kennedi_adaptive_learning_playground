# Learning Runner (standalone, not part of the app)

A single-file HTML game for Kennedi at age 4. The runner stops in front of three
big walls, a voice asks "Find the cat!" (pictures, colors, shapes, dots, letters
of her name, numbers), and she taps a wall. Wrong picks bounce back and try
again; there is no game over and no timer. Behavior: `CONTRACT.md`.

It is **not wired into `learning-playground/`**. Its intake decision is
`learning-playground/docs/game-intake/learning-runner-readiness.md`.

- Play: open `index.html` in a browser. No network, no external files.
- Voice: 126 lines pre-rendered in the Orpheus "Mia" voice (Apache-2.0 model,
  rendered locally) and embedded as base64 mp3. `tools/make_voice.py` re-renders
  changed lines through a local Orpheus-FastAPI server on 127.0.0.1.
- Checks: `NODE_PATH=<dir with playwright> node probe.js <output dir>`. Pass an
  output dir; the default writes to a `playtest/` folder two levels up.
- Source: built in the local `kennedi-games` workspace, branch `learning-runner`,
  commit `ce29e09`; copied here byte for byte.
