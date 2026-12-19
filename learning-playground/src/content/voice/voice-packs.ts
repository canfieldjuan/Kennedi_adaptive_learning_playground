/**
 * Every recorded voice pack the app ships, in one list. The first pack is the
 * default voice (Mia since the Learning Runner port, 2026-12-09); a parent
 * picks another with 'voice-pack:<pack>' in the voice settings. The app and
 * the parent panel's voice preview both read this list.
 */
import type { VoiceManifest } from '../../core/voice-lines';
import miaVoiceManifest from './mia-voice-manifest.json';
import taraVoiceManifest from './tara-voice-manifest.json';
import emmaVoiceManifest from './emma-voice-manifest.json';

export const VOICE_PACKS: VoiceManifest[] = [
  miaVoiceManifest as unknown as VoiceManifest,
  taraVoiceManifest as unknown as VoiceManifest,
  emmaVoiceManifest as unknown as VoiceManifest,
];
