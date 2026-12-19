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
