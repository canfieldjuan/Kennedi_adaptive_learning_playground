/**
 * Voice pack contract: the committed manifest stays in lockstep with the
 * live game content, every manifest line ships a real local clip, and the
 * pack can never point outside the app.
 *
 * When these fail after a content change, the fix is mechanical:
 *   npx vite-node scripts/voice/build-voice-manifest.ts
 *   python scripts/voice/generate_voice_pack.py --only-missing
 */

import { describe, expect, test } from 'vitest';
// @ts-expect-error Vitest runs in Node; the app intentionally does not ship Node typings.
import { readdirSync, readFileSync } from 'node:fs';
import { clipBounds, mp3Seconds } from '../../scripts/voice/clip-bounds';
import { collectVoiceLines } from '../../scripts/voice/collect-voice-lines';
import {
  normalizeVoiceLine,
  voiceLineId,
  type VoiceManifest,
} from '../../src/core/voice-lines';
import emmaJson from '../../src/content/voice/emma-voice-manifest.json';
import taraJson from '../../src/content/voice/tara-voice-manifest.json';
import miaJson from '../../src/content/voice/mia-voice-manifest.json';
import { RUNNER_LINES } from '../../src/modules/learning-runner/runner-lines';
import { VOICE_PACKS } from '../../src/content/voice/voice-packs';

const PACKS: Array<[string, VoiceManifest]> = [
  ['emma', emmaJson as unknown as VoiceManifest],
  ['tara', taraJson as unknown as VoiceManifest],
  ['mia', miaJson as unknown as VoiceManifest],
];

test('the app ships every pack, with Mia first as the default voice', () => {
  expect(VOICE_PACKS.map((manifest) => manifest.pack)).toEqual(['mia', 'tara', 'emma']);
  for (const [packName, manifest] of PACKS) {
    expect(VOICE_PACKS.find((shipped) => shipped.pack === packName)).toBe(manifest);
  }
});

describe.each(PACKS)('%s voice pack contract', (packName, manifest) => {
  test('the committed manifest matches the live content enumeration', () => {
    // Exact lockstep: a new prompt, feedback line, story scene, or character
    // must re-run the manifest builder (and render its clips) to ship.
    expect(manifest.pack).toBe(packName);
    expect(manifest.lines).toEqual(collectVoiceLines());
  });

  test('every manifest line has a committed local clip', () => {
    const shipped = new Set(
      readdirSync(
        new URL(`../../public/assets/audio/voice/${packName}/`, import.meta.url)
      ) as string[]
    );
    const missing = manifest.lines
      .filter((line) => !shipped.has(`${line.id}.mp3`))
      .map((line) => `${line.id} "${line.text}"`);
    expect(missing).toEqual([]);
  });

  test('Mia and Learning Runner clips have a sane length for their line', () => {
    // A dropped model server once saved empty clips; a runaway render is
    // very long. Older Tara clips of other lines are repaired separately.
    const runnerIds = new Set(Object.values(RUNNER_LINES).map((text) => voiceLineId(text)));
    const lines = manifest.lines.filter((line) => packName === 'mia' || runnerIds.has(line.id));
    const bad = lines.flatMap((line) => {
      const bytes = readFileSync(
        new URL(`../../public/assets/audio/voice/${packName}/${line.id}.mp3`, import.meta.url)
      );
      const seconds = mp3Seconds(new Uint8Array(bytes));
      const { low, high } = clipBounds(line.text);
      return seconds < low || seconds > high ? [`${line.id} "${line.text}" ${seconds.toFixed(2)}s`] : [];
    });
    expect(bad).toEqual([]);
  });

  test('line ids are the hash of their normalized text', () => {
    for (const line of manifest.lines) {
      expect(line.id).toBe(voiceLineId(line.text));
      expect(line.text).toBe(normalizeVoiceLine(line.text));
    }
  });

  test('the pack references nothing outside the app', () => {
    const raw = JSON.stringify(manifest);
    expect(raw).not.toContain('http://');
    expect(raw).not.toContain('https://');
  });

  test('Learning Runner is fully covered — every line it can say is packed', () => {
    const packed = new Set(manifest.lines.map((line) => line.id));
    const missing = Object.values(RUNNER_LINES).filter((text) => !packed.has(voiceLineId(text)));
    expect(missing).toEqual([]);
  });

  test('the story stage is fully covered — every resolvable narration is packed', () => {
    const packed = new Set(manifest.lines.map((line) => line.id));
    const storyLines = collectVoiceLines().filter(
      (line) => line.style === 'story'
    );
    expect(storyLines.length).toBeGreaterThan(100);
    for (const line of storyLines) {
      expect(packed.has(line.id)).toBe(true);
    }
  });
});
