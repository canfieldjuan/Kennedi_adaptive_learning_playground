# Change Contract: repair Tara's 16 bad clips with VoxCPM2

## Before Code

### Root Cause
Sixteen clips in the Tara pack are bad: fifteen can't be read at all (left
by an earlier Orpheus render whose model server dropped mid-run) and one,
"One full car is ten passengers. Count on: 10, 11, 12, 13, 14", runs past
its length bound (44.33 s > 42.70 s). The player falls back to the device
voice for an unreadable clip, which on some devices is silent. `--check`
lists them. The owner asked for the repair with a different model: "fix
tara's broken clips but use this instead of orpheus: ggml-org : VoxCPM2 GGUF
Q8_0".

### Correct Fix Must Touch
- `scripts/voice/generate_voice_pack.py`: a VoxCPM2 engine (`--engine
  voxcpm2`) run through llama.cpp's `llama-tts`, which clones the pack's own
  voice from a reference recording of the pack's good clips (`--speaker-ref`)
  so a repaired line sounds like the rest of the pack. It goes through the
  same check-then-replace and retry path as the other engines, with a new
  seed per try.
- The 16 Tara clips, re-rendered.
- This contract.

### Must Not Change
- The other 597 Tara clips, every Mia and Emma clip, the manifests, the line
  ids, the app code and the clip check's bounds.
- The other engines' behaviour (Orpheus for Mia and Tara, kokoro for Emma).

Settling evidence: `--check` passes 613/613 for Tara; the repo's voice tests
pass; the owner listens to the 16 repaired clips beside original Tara clips
before this merges (the length/loudness check cannot tell whether the words
are right or the voice matches).

Model and runtime: VoxCPM2 Q8_0 (ggml-org/VoxCPM2-GGUF, Apache-2.0, base
openbmb/VoxCPM2), already on the owner's Dev-Drive. llama.cpp v1.2.0 built
from source with CUDA on the Dev-Drive (owner approved the download: "yes,
download it and build it on the dev drive"). None of it ships; only the
rendered MP3s do.

## Contract Amendments
None.

## Cold Diff Audit

### Gaps
- change without contract trace: none.
- contract requirement not delivered: the owner's listen. The check measures
  length and loudness only, so whether each clip says the right words and
  sounds like Tara is not yet confirmed. No speech-to-text model is on this
  machine to check the words (getting one is a download nobody approved).
  This PR does not merge until the owner has listened.
- protected surface touched: none (no app code, manifest or other clip).

### Change By Change Reconstruction
- `scripts/voice/generate_voice_pack.py:28-35` documents the VoxCPM2 repair
  recipe.
- `:201-206` the model, mmproj and `llama-tts` paths on the Dev-Drive.
- `:207-233` `render_voxcpm`: refuses to start without the speaker reference
  or any model file; each render uses a new seed (`:221`) and clones the voice
  from `--tts-speaker-file` (`:227`); the clips go through `render_lines`
  (`:233`), so a bad take is retried and never replaces the old clip.
- `:252-255` the `--engine` and `--speaker-ref` flags; `:283` dispatch.
- `public/assets/audio/voice/tara/` 16 clips re-rendered (the ids in Root
  Cause); no other clip changed.

### Contract Traceability
| File | Contract item |
| --- | --- |
| `generate_voice_pack.py` | VoxCPM2 engine, cloning the pack's voice, same check and retry |
| 16 Tara clips | the bad clips, re-rendered |
| this file | contract and audit |

### Verification
- `--check` for Tara: 613/613 pass (597/613 before).
- `npm test`: 76 files / 1097 tests passed.
- `git status`: 16 changed clips, all in `voice/tara/`.
- Guard probe: `--engine voxcpm2` without `--speaker-ref` stops with
  "speaker reference missing" and changes nothing.
- Reference recording: 12 good Tara prompt clips joined at 16 kHz (25.9 s).
- Not run: a word check by speech-to-text (no model on this machine).
