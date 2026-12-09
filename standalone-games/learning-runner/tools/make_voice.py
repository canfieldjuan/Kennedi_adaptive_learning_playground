#!/usr/bin/env python3
"""Render Learning Runner's spoken lines in the chosen voice and build them into index.html.

The line table is the <script type="application/json" id="lines"> block in index.html (key -> text).
This tool fills the <script type="application/json" id="voice"> block with one clip per line:
    key -> {"t": text the clip says, "d": duration in ms, "a": base64 mp3}
Only lines that are missing a clip, or whose text changed since their clip was made, are rendered.
Clips for lines that no longer exist are dropped.

Rendering uses the local Orpheus-FastAPI server (OpenAI-style /v1/audio/speech) backed by
orpheus-3b-ft in LM Studio. Each clip is trimmed of leading/trailing silence, loudness-normalized,
and encoded as 24 kHz mono mp3. A clip whose length is implausible for its words is re-rendered;
if it stays implausible the tool stops without writing anything.

Usage:
    python3 tools/make_voice.py                 # render what's missing or changed
    python3 tools/make_voice.py --redo KEY ...  # re-render specific lines
    python3 tools/make_voice.py --check         # report only; exit 1 if any line lacks a current clip
"""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(HERE, '..', 'index.html')
BLOCK = r'(<script type="application/json" id="{id}">)(.*?)(</script>)'
FILTER = ('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,'
          'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,'
          'loudnorm=I=-16:TP=-1.5:LRA=11')


def read_block(html, block_id):
    m = re.search(BLOCK.format(id=block_id), html, re.S)
    if not m:
        sys.exit(f'no <script id="{block_id}"> block in {HTML}')
    return json.loads(m.group(2) or '{}')


def write_block(html, block_id, body):
    pat = re.compile(BLOCK.format(id=block_id), re.S)
    out, n = pat.subn(lambda m: m.group(1) + body + m.group(3), html, count=1)
    if n != 1:
        sys.exit(f'could not replace <script id="{block_id}">')
    return out


def plausible(text, ms):
    words = len(re.findall(r"[A-Za-z']+", text))
    return 150 * words <= ms <= 600 * words + 900


def render(text, api, voice, tmp):
    req = urllib.request.Request(api, data=json.dumps({'input': text, 'voice': voice, 'response_format': 'wav'}).encode(),
                                 headers={'Content-Type': 'application/json'})
    wav = urllib.request.urlopen(req, timeout=180).read()
    src, dst = os.path.join(tmp, 'in.wav'), os.path.join(tmp, 'out.mp3')
    with open(src, 'wb') as f:
        f.write(wav)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', FILTER, '-ar', '24000', '-ac', '1', '-b:a', '48k', dst],
                   check=True)
    dur = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dst],
                         check=True, capture_output=True, text=True).stdout.strip()
    with open(dst, 'rb') as f:
        return round(float(dur) * 1000), f.read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--api', default='http://127.0.0.1:5005/v1/audio/speech')
    ap.add_argument('--voice', default='mia')
    ap.add_argument('--redo', nargs='*', default=[], help='line keys to re-render even if current')
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--tries', type=int, default=3)
    a = ap.parse_args()

    html = open(HTML, encoding='utf-8').read()
    lines, clips = read_block(html, 'lines'), read_block(html, 'voice')
    unknown = [k for k in a.redo if k not in lines]
    if unknown:
        sys.exit(f'unknown line keys: {unknown}')
    todo = [k for k in lines if k in a.redo or k not in clips or clips[k].get('t') != lines[k]]
    stale = [k for k in clips if k not in lines]
    print(f'{len(lines)} lines, {len(clips)} clips; to render: {len(todo)}; stale clips to drop: {len(stale)}')
    if a.check:
        for k in todo:
            print('  needs clip:', k, repr(lines[k]))
        sys.exit(1 if todo or stale else 0)

    bad = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, k in enumerate(todo, 1):
            text = lines[k]
            for attempt in range(1, a.tries + 1):
                ms, mp3 = render(text, a.api, a.voice, tmp)
                if plausible(text, ms):
                    break
                print(f'  {k}: {ms} ms looks wrong for {text!r} (try {attempt})')
            else:
                bad.append((k, text, ms))
                continue
            clips[k] = {'t': text, 'd': ms, 'a': base64.b64encode(mp3).decode('ascii')}
            print(f'[{i}/{len(todo)}] {k}: {ms} ms  {text}')
    if bad:
        sys.exit('not written; implausible clips: ' + '; '.join(f'{k} {ms} ms {t!r}' for k, t, ms in bad))

    for k in stale:
        del clips[k]
    body = '{\n' + ',\n'.join(f'{json.dumps(k)}: {json.dumps(clips[k], separators=(",", ":"))}' for k in lines) + '\n}'
    body = body.replace('</', '<\\/')  # never close the script tag early
    out = write_block(html, 'voice', body)
    tmp_path = HTML + '.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        f.write(out)
    os.replace(tmp_path, HTML)
    total = sum(len(c['a']) for c in clips.values())
    print(f'wrote {len(clips)} clips ({total / 1e6:.2f} MB base64) into {os.path.normpath(HTML)}')


if __name__ == '__main__':
    main()
