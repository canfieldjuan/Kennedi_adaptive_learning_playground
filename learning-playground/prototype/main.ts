import './style.css';
import { SessionTimer } from '../src/app/session';
import { StorageService } from '../src/core/storage';
import { Game, colors, looks } from './game';
import { createView } from './scene';

const el = (id: string) => document.getElementById(id)!;
const canvas = el('pond') as HTMLCanvasElement;
const game = new Game();
let lastScore = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const params = new URLSearchParams(location.search);
function readSettings() {
  try {
    return new StorageService().getSettings();
  } catch {
    return new StorageService({
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    }).getSettings();
  }
}
const settings = readSettings();
let sound = settings.sound_enabled;
let skin = 0;
const skinKey = 'sparkle-3d-look';
try {
  skin = Math.max(
    0,
    looks.findIndex((l) => l === localStorage.getItem(skinKey)),
  );
} catch {
  /* private browsing */
}
let blocked = false;
// Context loss also covers screens such as the result that have no pause control.
let restoring = false;
const suspended = () => document.hidden || game.paused || restoring;
const timer = new SessionTimer(settings.session_limit_minutes, {
  isPlaying: () => !blocked && game.phase !== 'pick' && !suspended(),
});
function stop() {
  blocked = true;
  game.paused = true;
  el('game').hidden = true;
  el('playground').hidden = false;
  el('stats').hidden = true;
  el('notice').hidden = false;
  el('notice').textContent = 'Time for a break';
  timer.stop();
}
timer.onLimitReached(stop);
let audio: AudioContext | undefined;
function note(freq: number) {
  if (!sound || blocked || !audio) return;
  const o = audio.createOscillator(),
    g = audio.createGain();
  o.frequency.value = freq;
  o.frequency.exponentialRampToValueAtTime(freq * 1.48, audio.currentTime + 0.13);
  g.gain.value = 0.065;
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.21);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.22);
}
function unlock() {
  if (sound && window.AudioContext) {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  }
}
document.addEventListener('pointerdown', unlock);
const picks = looks.map((name, i) => {
  const b = document.createElement('button');
  b.style.setProperty('--skin', colors[i]);
  b.setAttribute('aria-label', name);
  b.append(document.createElement('i'));
  b.onclick = () => {
    skin = i;
    try {
      localStorage.setItem(skinKey, name);
    } catch {
      /* session-only selection */
    }
    note(390 + 50 * i);
    sync();
  };
  el('skins').append(b);
  return b;
});
const stick = el('stick');
const knob = stick.querySelector('i')!;
const keys = new Set<string>();
let pointer: number | null = null;
function release() {
  pointer = null;
  keys.clear();
  knob.style.transform = '';
}
function sync() {
  release();
  const hunt = game.phase === 'hunt',
    clash = game.phase === 'clash';
  el('menu').hidden = game.phase !== 'pick';
  el('arena').hidden = !hunt;
  if (!hunt) el('levels').hidden = true;
  el('battle').hidden = !clash;
  el('done').hidden = game.phase !== 'result';
  el('rest').hidden = !game.paused;
  const playing = !game.paused && (hunt || clash);
  el('pause').hidden = !playing;
  el('playground').hidden = playing;
  el('skip').hidden = !hunt || game.paused;
  el('total').textContent = game.player.score.toLocaleString('en-US');
  el('outcome').textContent = game.won ? 'You win!' : 'Dragon wins!';
  el('sound').setAttribute('aria-pressed', String(sound));
  picks.forEach((b, i) => b.setAttribute('aria-pressed', String(i === skin)));
}
function play() {
  unlock();
  game.start(skin);
  lastScore = game.player.score;
  hud();
  note(440);
  sync();
}
function home() {
  game.phase = 'pick';
  game.paused = false;
  sync();
}
el('play').onclick = el('again').onclick = play;
el('leave').onclick = el('home').onclick = home;
el('pause').onclick = el('resume').onclick = () => {
  game.paused = !game.paused;
  sync();
};
el('sound').onclick = () => {
  sound = !sound;
  unlock();
  note(530);
  sync();
};
el('skip').onclick = () => {
  game.clock = 0;
  game.step(0);
  sync();
};
el('stats').hidden = !params.has('perf');
function steer(e: PointerEvent) {
  if (pointer !== e.pointerId) return;
  const r = stick.getBoundingClientRect();
  let x = e.clientX - r.left - r.width / 2,
    y = e.clientY - r.top - r.height / 2;
  if (!joystick) {
    x = e.clientX - innerWidth / 2;
    y = e.clientY - innerHeight / 2;
  }
  const d = Math.hypot(x, y);
  if (d < 5) return;
  game.heading = Math.atan2(x, -y / 0.79);
  const range = Math.min(d, r.width * 0.25);
  knob.style.transform = 'translate(' + (x / d) * range + 'px,' + (y / d) * range + 'px)';
}
let joystick = false;
canvas.onpointerdown = (e) => {
  if (game.paused || game.phase !== 'hunt' || pointer !== null) return;
  pointer = e.pointerId;
  canvas.setPointerCapture(pointer);
  const r = stick.getBoundingClientRect();
  joystick =
    Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < r.width * 0.7;
  steer(e);
};
canvas.onpointermove = steer;
canvas.onlostpointercapture = (e) => {
  if (e.pointerId === pointer) release();
};
window.onkeydown = (e) => {
  if (e.key === 'Escape' && !e.repeat && !blocked) {
    if (game.paused) el('resume').click();
    else if (!el('pause').hidden) el('pause').click();
  }
  if (e.key.startsWith('Arrow')) keys.add(e.key);
};
window.onkeyup = (e) => {
  keys.delete(e.key);
};
window.addEventListener('blur', release);
document.onvisibilitychange = () => {
  if (document.hidden && (game.phase === 'hunt' || game.phase === 'clash')) {
    game.paused = true;
    sync();
  }
};
function hud() {
  const t = Math.ceil(game.clock);
  el('points').textContent = String(game.player.score);
  (el('progress') as HTMLMeterElement).value = game.player.score;
  el('timer').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
async function run() {
  if (timer.limitReached()) {
    stop();
    return;
  }
  const { engine, draw, metrics } = await createView(canvas);
  engine.onContextLostObservable.add(() => {
    if (blocked) return;
    restoring = true;
    if (game.phase === 'hunt' || game.phase === 'clash') game.paused = true;
    sync();
    el('notice').textContent = 'Restoring the lagoon…';
    el('notice').hidden = false;
  });
  engine.onContextRestoredObservable.add(() => {
    restoring = false;
    if (!blocked) el('notice').hidden = true;
  });
  if (timer.limitReached()) {
    stop();
    return;
  }
  timer.start();
  sync();
  let last = performance.now(),
    startup = 0;
  let frames: number[] = [];
  let sampleStart = last;
  engine.runRenderLoop(() => {
    if (blocked) {
      engine.stopRenderLoop();
      return;
    }
    const now = performance.now();
    const ms = now - last;
    last = now;
    if (suspended()) {
      sampleStart = now;
      frames = [];
      return;
    }
    const phase = game.phase;
    const before = Math.ceil(game.clock);
    const x = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const z = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'));
    if (x || z) game.heading = Math.atan2(x, z);
    let left = Math.min(0.25, ms / 1000);
    while (left > 0) {
      const step = Math.min(1 / 60, left);
      game.step(step, reduced.matches);
      left -= step;
    }
    if (phase !== game.phase) {
      sync();
      note(game.phase === 'clash' ? 180 : game.won ? 650 : 340);
    }
    if (
      game.phase === 'hunt' &&
      (lastScore !== game.player.score || Math.ceil(game.clock) !== before)
    ) {
      if (lastScore > 0 && game.player.score > lastScore) note(575);
      lastScore = game.player.score;
      hud();
    }
    draw(game, skin, Math.min(0.1, ms / 1000), reduced.matches);
    if (!startup && metrics.drawCallsCounter.current > 1) {
      startup = Math.round(performance.now());
      el('notice').hidden = true;
    }
    if (!el('stats').hidden) {
      if (!startup || now - startup < 500) {
        sampleStart = now;
        return;
      }
      frames.push(ms);
      if (now - sampleStart >= 1000) {
        frames.sort((a, b) => a - b);
        const p95 = frames[Math.ceil(frames.length * 0.95) - 1];
        el('stats').querySelector('output')!.textContent =
          Math.round((1000 * frames.length) / (now - sampleStart)) +
          ' fps · p95 ' +
          Math.round(p95) +
          ' ms · ' +
          metrics.drawCallsCounter.current +
          ' draws · load ' +
          startup +
          ' ms';
        frames = [];
        sampleStart = now;
      }
    }
  });
}
run().catch((e) => {
  el('notice').textContent = 'Could not open the lagoon. Check WebGL and reload.';
  console.error(e);
});
