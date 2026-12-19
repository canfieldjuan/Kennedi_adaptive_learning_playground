/**
 * The clip-length rule shared with generate_voice_pack.py (both read
 * clip-bounds.json), and an MP3 duration reader for committed clips.
 */
import bounds from './clip-bounds.json';

export function clipBounds(text: string): { low: number; high: number } {
  return {
    low: Math.max(bounds.min_seconds, bounds.min_seconds_per_char * text.length),
    high: bounds.max_seconds + bounds.max_seconds_per_char * text.length,
  };
}

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Seconds of audio in an MPEG Layer III file, counted frame by frame (0 if none). */
export function mp3Seconds(bytes: Uint8Array): number {
  let i = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    i = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
  }
  let seconds = 0;
  while (i + 4 <= bytes.length) {
    const b1 = bytes[i + 1], b2 = bytes[i + 2];
    const version = (b1 >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
    const layer = (b1 >> 1) & 3; // 1 = Layer III
    const bitrateIndex = b2 >> 4;
    const rateIndex = (b2 >> 2) & 3;
    if (bytes[i] !== 0xff || (b1 & 0xe0) !== 0xe0 || version === 1 || layer !== 1
      || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) {
      i += 1;
      continue;
    }
    const rate = RATES[version][rateIndex];
    const kbps = (version === 3 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex];
    const samples = version === 3 ? 1152 : 576;
    const length = Math.floor((samples / 8) * kbps * 1000 / rate) + ((b2 >> 1) & 1);
    seconds += samples / rate;
    i += length;
  }
  return seconds;
}
