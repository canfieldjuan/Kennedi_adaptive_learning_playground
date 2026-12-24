/**
 * Learning Runner drawing: a pseudo-3D track in one of seven stage sceneries,
 * the runner, gate rows, hurdles, stars, the "Find" card and the star count.
 * Visual state only; rules live in the model.
 */

import { RUNNER_NAME, type RunnerChoice, type RunnerQuestion } from './runner-questions';
import { GATE_AHEAD, JUMP_TOP, SPAWN_AHEAD, type RunnerEvent, type RunnerGateRow, type RunnerModel, type RunnerObject } from './runner-model';

const D = 7;
const FONT = '"Baloo 2","Fredoka","Trebuchet MS","Segoe UI",system-ui,sans-serif';
const EMOJI = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';
const LANE_COLORS = ['#ff5fa2', '#ffc93c', '#36e2c8'];
/** Seconds the new stage's scenery takes to fade in. */
export const SCENE_FADE_T = 2;

export const PICTURE_EMOJI: Record<string, string> = {
  cat: '🐱', dog: '🐶', fish: '🐟', duck: '🦆', cow: '🐮', pig: '🐷', frog: '🐸', bear: '🐻',
  bunny: '🐰', apple: '🍎', banana: '🍌', car: '🚗',
};
export const COLOR_HEX: Record<string, string> = {
  red: '#ff3b3b', orange: '#ff9a1f', yellow: '#ffe14a', green: '#38c94a', blue: '#2f7bff', purple: '#9b4dff', pink: '#ff6ec7',
};
/** Dice patterns so she can see 1-5 at a glance. */
const DICE: Record<number, Array<[number, number]>> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
};

export type SceneDeco = 'flowers' | 'sea' | 'trees' | 'snow' | 'dunes' | 'lollipops' | 'stars';

export interface RunnerScene {
  name: string;
  sky: [string, string, string, string];
  sun: [string, string];
  far: [string, string];
  near: [string, string];
  ground: [string, string];
  track: [string, string, string];
  /** Cross-lines on the track, as an "rgba(r,g,b," prefix. */
  line: string;
  deco: SceneDeco;
}

/** One scenery per ladder step, in ladder order. */
export const RUNNER_SCENES: readonly RunnerScene[] = [
  { name: 'meadow', sky: ['#5fbef5', '#8fd4fb', '#c6ecff', '#fff4cf'], sun: ['#fff7b0', '#ffd24a'], far: ['#8fd98a', '#62b864'], near: ['#6cc46c', '#4a9e50'], ground: ['#5cb85f', '#2f7a3a'], track: ['#d9ad7c', '#c99a6b', '#b5835a'], line: 'rgba(255,240,210,', deco: 'flowers' },
  { name: 'beach', sky: ['#47b8f5', '#7fd0fb', '#bfeaff', '#fff1c9'], sun: ['#fff7b0', '#ffd24a'], far: ['#3fb5e8', '#1f8fcf'], near: ['#7fd8f0', '#3fb5e8'], ground: ['#f6dca0', '#e2b86c'], track: ['#fbe7bd', '#f1d49a', '#e3be7c'], line: 'rgba(255,255,255,', deco: 'sea' },
  { name: 'forest', sky: ['#86c9b4', '#a9dcc6', '#d2efdc', '#f6f3cf'], sun: ['#fff6c0', '#ffe07a'], far: ['#3f8a5a', '#2c6a44'], near: ['#2f7a45', '#1e5530'], ground: ['#3f8a46', '#1f4d26'], track: ['#a27650', '#8d6442', '#775336'], line: 'rgba(255,230,190,', deco: 'trees' },
  { name: 'snow', sky: ['#93b8f5', '#b6cffb', '#dae7ff', '#ffffff'], sun: ['#ffffff', '#ffe9a8'], far: ['#ffffff', '#d6e4ff'], near: ['#eef4ff', '#c3d6f5'], ground: ['#f4f8ff', '#cddcf4'], track: ['#dbe8ff', '#c4d6f5', '#aec4ea'], line: 'rgba(120,150,210,', deco: 'snow' },
  { name: 'sunset desert', sky: ['#4a2a7a', '#a8468c', '#ff865c', '#ffc46b'], sun: ['#ffe98f', '#ff7a3d'], far: ['#d9874a', '#b5643a'], near: ['#eca35e', '#cf7d45'], ground: ['#e8a35c', '#a8622f'], track: ['#f5c98d', '#e8b170', '#d69852'], line: 'rgba(255,240,210,', deco: 'dunes' },
  { name: 'candy land', sky: ['#ff9fd6', '#ffc3e6', '#ffe2f3', '#fff6fb'], sun: ['#ffffff', '#ffd1ea'], far: ['#c3a6ff', '#a283f0'], near: ['#ff9bd2', '#ec74ba'], ground: ['#ffc2e6', '#ef8fc8'], track: ['#fff3fa', '#ffdff0', '#ffc8e6'], line: 'rgba(255,110,185,', deco: 'lollipops' },
  { name: 'space', sky: ['#0e0930', '#33196b', '#a24693', '#ff9a7a'], sun: ['#ffe98f', '#ff5f9e'], far: ['#5a2a86', '#2a1458'], near: ['#3a1c6e', '#1c0e44'], ground: ['#2a1458', '#0a0620'], track: ['#22144e', '#2f1e6e', '#3d2a8c'], line: 'rgba(150,130,255,', deco: 'stars' },
];

export function sceneFor(step: number): RunnerScene {
  return RUNNER_SCENES[Math.max(0, Math.min(RUNNER_SCENES.length - 1, Math.floor(step)))];
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Screen layout in CSS pixels, shared by the canvas and the HTML controls. */
export interface RunnerLayout {
  w: number;
  h: number;
  narrow: boolean;
  horizon: number;
  ground: number;
  laneW: number;
  zNear: number;
  buttonR: number;
  panelW: number;
  card: Rect;
  buttons: { left: Rect; right: Rect; go: Rect };
  home: Rect;
  /** The Pause button, just left of Home. */
  pause: Rect;
}

export function computeLayout(w: number, h: number): RunnerLayout {
  // Raise the track a little at a time until no control covers the play.
  const base = w < 900 ? 0.76 : 0.84;
  let layout = layoutWithGround(w, h, base);
  for (let lift = 0.01; lift <= 0.1 && coversPlay(layout, layout.buttons.go); lift += 0.01) layout = layoutWithGround(w, h, base - lift);
  return layout;
}

function layoutWithGround(w: number, h: number, groundAt: number): RunnerLayout {
  const narrow = w < 900;
  const horizon = h * (narrow ? 0.38 : 0.36);
  const ground = h * groundAt;
  const laneW = Math.min(w * 0.27, (ground - horizon) * 0.62);
  const buttonR = Math.max(42, Math.min(56, Math.min(w, h) * 0.065));
  const panelW = narrow ? 110 : 150;
  const zNear = D / ((h + 30 - horizon) / (ground - horizon)) - D;
  // The Find card sits in the top row in the space between the star count and
  // Pause/Home, and shrinks (down to 200px) before dropping below them.
  const besideLeft = 12 + panelW + 8;
  const besideRight = w - (12 + 80 + 12 + 80 + 8);
  const roomBeside = besideRight - besideLeft;
  const fullW = narrow ? Math.min(w - 24, 300) : Math.min(w * 0.3, 340);
  const cardW = fullW > roomBeside && roomBeside >= 200 ? roomBeside : fullW;
  const cardH = narrow ? 96 : 110;
  const fits = cardW <= roomBeside;
  const card = fits
    ? { x: besideLeft + (roomBeside - cardW) / 2, y: 12, w: cardW, h: cardH }
    : { x: (w - cardW) / 2, y: 106, w: cardW, h: cardH };
  // Controls sit in the bottom corners. Jump stacks above Right when that spot
  // stays clear of the runner and of every gate coming in; otherwise it joins
  // the bottom row, left of Right.
  const m = 14;
  const d = buttonR * 2;
  const left = { x: m, y: h - m - d, w: d, h: d };
  const right = { x: w - m - d, y: h - m - d, w: d, h: d };
  const stackedGo = { x: w - m - d, y: h - m - 2 * d - 12, w: d, h: d };
  const layout: RunnerLayout = {
    w, h, narrow, horizon, ground, laneW, zNear, buttonR, panelW, card,
    buttons: { left, right, go: stackedGo },
    home: { x: w - 12 - 80, y: 12, w: 80, h: 80 },
    pause: { x: w - 12 - 80 - 12 - 80, y: 12, w: 80, h: 80 },
  };
  if (stackedGo.y < card.y + card.h + 12 || coversPlay(layout, stackedGo)) layout.buttons.go = { x: right.x - d - 12, y: right.y, w: d, h: d };
  return layout;
}

function overlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Whether `r` would cover the runner (any lane, on the ground or mid-jump) or a gate on its way in. */
export function coversPlay(L: RunnerLayout, r: Rect): boolean {
  for (const x of [-1, 0, 1]) {
    if (overlap(r, runnerBox(L, x, 0)) || overlap(r, runnerBox(L, x, JUMP_TOP))) return true;
    for (let z = 0; z <= GATE_AHEAD; z += 2) {
      for (const lane of [-1, 0, 1]) if (overlap(r, gateRect(L, x, lane, z))) return true;
    }
  }
  return false;
}

/** Gate size at the nearest point, in lane widths. */
const GATE_W = 0.86;
const GATE_H = 1.05;

/** Screen point of a spot on the track: `lane` across, `z` ahead, `h` up (lane widths). */
export function project(L: RunnerLayout, playerX: number, lane: number, z: number, h = 0): { x: number; y: number; k: number } {
  const k = D / (D + Math.max(z, -D * 0.85));
  const camX = L.w / 2 - playerX * L.laneW * 0.22;
  return { x: camX + lane * L.laneW * k, y: L.horizon + (L.ground - L.horizon) * k - h * L.laneW * k, k };
}

/** Where gate `lane` (-1..1) of a row `z` ahead is drawn. */
export function gateRect(L: RunnerLayout, playerX: number, lane: number, z: number): Rect {
  const p = project(L, playerX, lane, z);
  const w = L.laneW * GATE_W * p.k, h = L.laneW * GATE_H * p.k;
  return { x: p.x - w / 2, y: p.y - h, w, h };
}

/** The runner's on-screen box with her feet `h` lane widths up. */
export function runnerBox(L: RunnerLayout, playerX: number, h: number): Rect {
  const feet = project(L, playerX, playerX, 0, h);
  const u = L.laneW * 0.3;
  return { x: feet.x - u * 1.1, y: feet.y - u * 3, w: u * 2.2, h: u * 3.3 };
}

/** Extra room around a gate that still counts as tapping it. */
const GATE_TAP_SLOP = 10;

/**
 * Which gate (0..2) a tap at (x, y) hits: a tap inside a gate is that gate; a
 * tap just outside counts for the nearest gate within GATE_TAP_SLOP (far gates
 * are small and their margins overlap).
 */
export function gateAt(rects: ReadonlyArray<Rect | null>, x: number, y: number): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (!r) continue;
    const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
    const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
    const d = Math.hypot(dx, dy);
    if (d > GATE_TAP_SLOP) continue;
    const centre = Math.hypot(x - (r.x + r.w / 2), y - (r.y + r.h / 2));
    const score = d * 1e6 + centre;
    if (score < bestD) { bestD = score; best = i; }
  }
  return best;
}

type Ctx = CanvasRenderingContext2D;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return [c, c.getContext('2d') as Ctx];
}
function rrPath(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function starPath(g: Ctx, cx: number, cy: number, r: number, ri: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? ri : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
}
function glowText(g: Ctx, txt: string, x: number, y: number, size: number, fill: string, glowCol: string, blur = 14): void {
  g.font = `bold ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = glowCol; g.shadowBlur = blur; g.fillStyle = fill; g.fillText(txt, x, y);
  g.shadowBlur = 0;
}
function shapePath(g: Ctx, name: string, cx: number, cy: number, r: number): void {
  if (name === 'square') { const s = r * 0.88; rrPath(g, cx - s, cy - s, 2 * s, 2 * s, s * 0.14); return; }
  if (name === 'star') { starPath(g, cx, cy + r * 0.08, r * 1.08, r * 0.46); return; }
  g.beginPath();
  if (name === 'circle') g.arc(cx, cy, r, 0, 7);
  else if (name === 'triangle') { g.moveTo(cx, cy - r); g.lineTo(cx + r * 1.02, cy + r * 0.78); g.lineTo(cx - r * 1.02, cy + r * 0.78); g.closePath(); }
  else {
    g.moveTo(cx, cy + r * 0.92);
    g.bezierCurveTo(cx - r * 1.45, cy + r * 0.05, cx - r * 0.85, cy - r * 1.15, cx, cy - r * 0.42);
    g.bezierCurveTo(cx + r * 0.85, cy - r * 1.15, cx + r * 1.45, cy + r * 0.05, cx, cy + r * 0.92);
    g.closePath();
  }
}
function drawDice(g: Ctx, n: number, cx: number, cy: number, size: number): void {
  g.fillStyle = 'rgba(255,255,255,0.14)'; rrPath(g, cx - size / 2, cy - size / 2, size, size, size * 0.16); g.fill();
  const d = size * 0.29;
  const r = size * 0.115;
  g.fillStyle = '#ffffff';
  for (const [a, b] of DICE[n] ?? []) { g.beginPath(); g.arc(cx + a * d, cy + b * d, r, 0, 7); g.fill(); }
}
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/** A short spoken-style name for a choice. */
export function choiceLabel(kind: RunnerQuestion['kind'], value: RunnerChoice): string {
  if (kind === 'dots3' || kind === 'dots5') return `${value} ${value === 1 ? 'dot' : 'dots'}`;
  if (kind === 'letter') return `letter ${value}`;
  if (kind === 'num') return `number ${value}`;
  return String(value);
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; col: string; g: number; ring: boolean; grow: number; r: number }

export class RunnerView {
  layout: RunnerLayout;
  /** Where each gate of the row ahead was last drawn (null when not on screen), for taps. */
  gateRects: Array<Rect | null> = [null, null, null];
  private readonly glowCache = new Map<string, HTMLCanvasElement>();
  private background: HTMLCanvasElement | null = null;
  private previousBackground: HTMLCanvasElement | null = null;
  private sceneStep = -1;
  private previousStep = -1;
  private sceneFade = 0;
  private starSprite: HTMLCanvasElement;
  private bigStarSprite: HTMLCanvasElement;
  private hurdleSprites: [HTMLCanvasElement, HTMLCanvasElement];
  private gateSprites = new WeakMap<RunnerGateRow, HTMLCanvasElement[]>();
  /** The row she just ran through, drawn while it passes behind her. */
  private passedRow: RunnerGateRow | null = null;
  private currentRow: RunnerGateRow | null = null;
  private particles: Particle[] = [];
  private wob = 0;
  private squash = 0;
  private runPhase = 0;
  private gateT = 0;
  private card: RunnerQuestion | null = null;
  private cardRight = false;
  private cardHoldT = 0;
  private cardT = 0;
  private t = 0;

  private readonly ctx: Ctx;
  private dpr: number;
  private readonly reducedMotion: boolean;

  constructor(ctx: Ctx, dpr: number, w: number, h: number, reducedMotion: boolean) {
    this.ctx = ctx;
    this.dpr = dpr;
    this.reducedMotion = reducedMotion;
    this.layout = computeLayout(w, h);
    this.starSprite = this.buildStar('#fff3a8', '#ffc93c', '#ff9b2f', '#ffcf4a');
    this.bigStarSprite = this.buildStar('#ffffff', '#ff8fd0', '#9b6bff', '#ff8fd0');
    this.hurdleSprites = [this.buildLog(), this.buildHay()];
  }

  resize(w: number, h: number, dpr: number): void {
    this.dpr = dpr;
    this.layout = computeLayout(w, h);
    if (this.sceneStep >= 0) this.background = this.buildBackground(sceneFor(this.sceneStep));
    this.previousBackground = null;
    this.sceneFade = 0;
    this.gateSprites = new WeakMap();
  }

  /** The session limit was reached: no card, no gates. */
  rest(): void {
    this.card = null;
    this.cardHoldT = 0;
  }

  /** Name of the scenery on screen (for tests and the page's data attributes). */
  get scene(): string {
    return this.sceneStep < 0 ? '' : sceneFor(this.sceneStep).name;
  }

  /** React to what just happened in the model. */
  onEvent(e: RunnerEvent, model: RunnerModel): void {
    if (e.type === 'gate') { this.card = e.question; this.cardRight = false; this.cardT = 0; this.cardHoldT = 0; this.gateT = 0; }
    else if (e.type === 'right' || e.type === 'wrong') {
      const p = this.proj(model, e.gate - 1, 0, 0.8);
      if (e.type === 'right') {
        this.cardRight = true;
        const q = this.card;
        this.burst(p.x, p.y, q?.kind === 'color' ? COLOR_HEX[String(q.answer)] : LANE_COLORS[e.gate], 60);
      } else {
        this.wob = 0.6; this.squash = 1;
        this.burst(p.x, p.y, '#c9a6ff', 16);
      }
      this.cardHoldT = 1.2;
    }
    else if (e.type === 'land') this.squash = 1;
    else if (e.type === 'bump') { this.wob = 0.6; const p = this.proj(model, model.player.x, 0, 0.3); this.burst(p.x, p.y, '#ffe0a8', 12); }
    else if (e.type === 'hop') { const p = this.proj(model, model.player.x, 0, 0.3); this.burst(p.x, p.y, '#ffffff', 8); }
    else if (e.type === 'star') { const p = this.proj(model, e.lane, 0, e.high ? 1 : 0.3); this.burst(p.x, p.y, e.value > 1 ? '#ff8fd0' : '#ffc93c', e.value > 1 ? 30 : e.high ? 14 : 6); }
  }

  tick(dt: number, model: RunnerModel): void {
    this.t += dt;
    this.gateT += dt;
    this.wob = Math.max(0, this.wob - dt);
    this.squash = Math.max(0, this.squash - dt * 5);
    this.cardT = Math.min(1, this.cardT + dt * 3);
    this.sceneFade = Math.max(0, this.sceneFade - dt);
    if (this.cardHoldT > 0) { this.cardHoldT -= dt; if (this.cardHoldT <= 0) this.card = null; }
    if (!model.player.jumping) this.runPhase += dt * Math.max(4, model.speed * 1.2);
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.grow * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  draw(model: RunnerModel): void {
    const g = this.ctx;
    const L = this.layout;
    this.followScene(model.step);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.previousBackground && this.sceneFade > 0) {
      g.drawImage(this.previousBackground, 0, 0, L.w, L.h);
      g.globalAlpha = 1 - this.sceneFade / SCENE_FADE_T;
    }
    if (this.background) g.drawImage(this.background, 0, 0, L.w, L.h);
    g.globalAlpha = 1;
    this.drawTrack(model);

    const row = model.gate;
    // The model moves on to the next row the moment she crosses one; keep the old one until it is behind her.
    if (this.currentRow && this.currentRow !== row && this.currentRow.crossed !== null) this.passedRow = this.currentRow;
    this.currentRow = row;
    if (this.passedRow && this.passedRow.at - model.dist < L.zNear) this.passedRow = null;
    this.gateRects = [null, null, null];
    type Item = { z: number; draw: () => void };
    const items: Item[] = [];
    for (const o of model.objects) {
      const z = o.at - model.dist;
      if (z > SPAWN_AHEAD + 1 || z < L.zNear) continue;
      items.push({ z, draw: () => this.drawObject(model, o, z) });
    }
    if (row.shown && !model.resting) {
      const z = row.at - model.dist;
      if (z <= SPAWN_AHEAD) items.push({ z, draw: () => this.drawRow(model, row, z, true) });
    }
    const passed = this.passedRow;
    if (passed) {
      const z = passed.at - model.dist;
      items.push({ z, draw: () => this.drawRow(model, passed, z, false) });
    }
    items.sort((a, b) => b.z - a.z);
    for (const it of items) if (it.z >= -0.2) it.draw();
    this.drawPlayer(model);
    for (const it of items) if (it.z < -0.2) it.draw();
    this.drawParticles();
    this.drawHud(model);
  }

  /** The lane a tap at (x, y) points at: a gate she taps, or the lane under the tap on the track. */
  laneAt(model: RunnerModel, x: number, y: number): -1 | 0 | 1 | null {
    const gate = gateAt(this.gateRects, x, y);
    if (gate !== null) return (gate - 1) as -1 | 0 | 1;
    const L = this.layout;
    if (y <= L.horizon + 4) return null;
    const k = Math.min(1.6, (y - L.horizon) / (L.ground - L.horizon));
    const lane = Math.round((x - this.camX(model)) / (L.laneW * k));
    return Math.max(-1, Math.min(1, lane)) as -1 | 0 | 1;
  }

  /** The runner's on-screen box, for "tap the runner to jump". */
  runnerRect(model: RunnerModel): Rect {
    return runnerBox(this.layout, model.player.x, model.player.h);
  }

  private followScene(step: number): void {
    if (step === this.sceneStep) return;
    const first = this.sceneStep < 0;
    this.previousBackground = first || this.reducedMotion ? null : this.background;
    this.sceneFade = first || this.reducedMotion ? 0 : SCENE_FADE_T;
    this.previousStep = this.sceneStep;
    this.sceneStep = step;
    this.background = this.buildBackground(sceneFor(step));
  }

  // ---------- geometry ----------
  private camX(model: RunnerModel): number { return this.layout.w / 2 - model.player.x * this.layout.laneW * 0.22; }
  private proj(model: RunnerModel, lane: number, z: number, h = 0): { x: number; y: number; k: number } {
    return project(this.layout, model.player.x, lane, z, h);
  }

  private burst(x: number, y: number, col: string, n: number): void {
    if (this.reducedMotion) return;
    const s = Math.max(0.6, Math.min(this.layout.w, this.layout.h) / 700);
    for (let i = 0; i < n && this.particles.length < 600; i += 1) {
      const a = Math.random() * 6.283;
      const sp = (120 + Math.random() * 420) * s;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120 * s, life: 0.5 + Math.random() * 0.4, max: 0.9, size: (10 + Math.random() * 14) * s, col: i % 3 ? col : '#ffffff', g: 700 * s, ring: false, grow: 0, r: 0 });
    }
    this.particles.push({ x, y, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 6 * s, col, g: 0, ring: true, grow: 520 * s, r: 0 });
  }

  private glow(col: string): HTMLCanvasElement {
    const cached = this.glowCache.get(col);
    if (cached) return cached;
    const [c, g] = makeCanvas(64, 64);
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.22, hexA(col, 0.9));
    r.addColorStop(0.55, hexA(col, 0.28)); r.addColorStop(1, hexA(col, 0));
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    this.glowCache.set(col, c);
    return c;
  }

  // ---------- sprites ----------
  private buildStar(top: string, mid: string, bottom: string, shadow: string): HTMLCanvasElement {
    const [c, g] = makeCanvas(72, 72);
    g.shadowColor = shadow; g.shadowBlur = 12;
    const gr = g.createLinearGradient(0, 10, 0, 62); gr.addColorStop(0, top); gr.addColorStop(0.5, mid); gr.addColorStop(1, bottom);
    g.fillStyle = gr; starPath(g, 36, 37, 26, 12); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2; g.stroke();
    return c;
  }

  /** A low, round log: something soft to hop over. */
  private buildLog(): HTMLCanvasElement {
    const [c, g] = makeCanvas(200, 84);
    const gr = g.createLinearGradient(0, 8, 0, 78); gr.addColorStop(0, '#c98a52'); gr.addColorStop(1, '#7a4a26');
    g.fillStyle = gr; rrPath(g, 14, 10, 172, 66, 33); g.fill();
    g.strokeStyle = 'rgba(80,45,20,0.5)'; g.lineWidth = 3;
    for (const x of [60, 100, 140]) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x + 6, 70); g.stroke(); }
    g.fillStyle = '#f1c98f'; g.beginPath(); g.ellipse(170, 43, 16, 31, 0, 0, 7); g.fill();
    g.strokeStyle = '#b77c45'; g.lineWidth = 3;
    for (const r of [8, 16]) { g.beginPath(); g.ellipse(170, 43, r * 0.5, r, 0, 0, 7); g.stroke(); }
    return c;
  }

  /** A little hay bale. */
  private buildHay(): HTMLCanvasElement {
    const [c, g] = makeCanvas(200, 84);
    const gr = g.createLinearGradient(0, 8, 0, 78); gr.addColorStop(0, '#ffe38a'); gr.addColorStop(1, '#d9a83a');
    g.fillStyle = gr; rrPath(g, 14, 10, 172, 66, 16); g.fill();
    g.strokeStyle = 'rgba(150,100,20,0.55)'; g.lineWidth = 2;
    for (let y = 22; y < 72; y += 10) { g.beginPath(); g.moveTo(22, y); g.lineTo(178, y + 2); g.stroke(); }
    g.strokeStyle = '#b5532d'; g.lineWidth = 5;
    for (const x of [64, 136]) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x, 74); g.stroke(); }
    return c;
  }

  private buildBackground(scene: RunnerScene): HTMLCanvasElement {
    const L = this.layout;
    const [c, b] = makeCanvas(Math.round(L.w * this.dpr), Math.round(L.h * this.dpr));
    b.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const hz = L.horizon;
    const sky = b.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, scene.sky[0]); sky.addColorStop(0.5, scene.sky[1]); sky.addColorStop(0.82, scene.sky[2]); sky.addColorStop(1, scene.sky[3]);
    b.fillStyle = sky; b.fillRect(0, 0, L.w, hz + 1);
    let seed = 11;
    const rs = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    if (scene.deco === 'stars' || scene.deco === 'snow') {
      b.fillStyle = '#fff';
      for (let i = 0; i < 140; i += 1) {
        b.globalAlpha = 0.25 + rs() * 0.6;
        const r = scene.deco === 'snow' ? rs() * 2.4 + 1 : rs() * 1.3 + 0.3;
        b.beginPath(); b.arc(rs() * L.w, rs() * hz * (scene.deco === 'snow' ? 1 : 0.7), r, 0, 7); b.fill();
      }
      b.globalAlpha = 1;
    }
    const sr = Math.min(L.w, L.h) * 0.15, sx = L.w / 2, sy = hz - sr * 0.3;
    const sun = b.createLinearGradient(0, sy - sr, 0, sy + sr); sun.addColorStop(0, scene.sun[0]); sun.addColorStop(1, scene.sun[1]);
    b.save(); b.beginPath(); b.rect(0, 0, L.w, hz); b.clip();
    b.fillStyle = sun; b.beginPath(); b.arc(sx, sy, sr, 0, 7); b.fill(); b.restore();
    const ridge = (base: number, amp: number, cols: [string, string], step: number) => {
      const tops: Array<[number, number]> = [];
      b.beginPath(); b.moveTo(0, hz);
      for (let x = 0; x <= L.w + step; x += step) { const y = hz - base - rs() * amp; tops.push([x, y]); b.lineTo(x, y); }
      b.lineTo(L.w, hz); b.closePath();
      const gg = b.createLinearGradient(0, hz - base - amp, 0, hz); gg.addColorStop(0, cols[0]); gg.addColorStop(1, cols[1]);
      b.fillStyle = gg; b.fill();
      return tops;
    };
    if (scene.deco === 'sea') {
      // A calm sea band with a few wave lines.
      const gg = b.createLinearGradient(0, hz - hz * 0.12, 0, hz); gg.addColorStop(0, scene.far[0]); gg.addColorStop(1, scene.far[1]);
      b.fillStyle = gg; b.fillRect(0, hz - hz * 0.12, L.w, hz * 0.12 + 1);
      b.strokeStyle = 'rgba(255,255,255,0.6)'; b.lineWidth = 2;
      for (let i = 0; i < 12; i += 1) { const x = rs() * L.w, y = hz - rs() * hz * 0.1; b.beginPath(); b.arc(x, y, 6, Math.PI * 1.1, Math.PI * 1.9); b.stroke(); }
    } else {
      const smooth = scene.deco === 'dunes' || scene.deco === 'snow' || scene.deco === 'flowers';
      ridge(hz * 0.1, hz * 0.22, scene.far, smooth ? 120 : 40);
      const tops = ridge(hz * 0.05, hz * 0.12, scene.near, smooth ? 90 : 40);
      if (scene.deco === 'trees') {
        for (const [x, y] of tops) {
          const th = hz * (0.12 + rs() * 0.08);
          b.fillStyle = '#1e5a30'; b.beginPath(); b.moveTo(x, y - th); b.lineTo(x + th * 0.35, y + 2); b.lineTo(x - th * 0.35, y + 2); b.closePath(); b.fill();
        }
      } else if (scene.deco === 'lollipops') {
        for (const [x, y] of tops) {
          if (rs() < 0.5) continue;
          const r = hz * (0.04 + rs() * 0.03);
          b.strokeStyle = '#ffffff'; b.lineWidth = 3; b.beginPath(); b.moveTo(x, y); b.lineTo(x, y - r * 3); b.stroke();
          b.fillStyle = LANE_COLORS[Math.floor(rs() * 3)]; b.beginPath(); b.arc(x, y - r * 3, r, 0, 7); b.fill();
        }
      }
    }
    const gnd = b.createLinearGradient(0, hz, 0, L.h);
    gnd.addColorStop(0, scene.ground[0]); gnd.addColorStop(1, scene.ground[1]);
    b.fillStyle = gnd; b.fillRect(0, hz, L.w, L.h - hz);
    if (scene.deco === 'flowers') {
      for (let i = 0; i < 60; i += 1) {
        const y = hz + 6 + rs() * (L.h - hz), x = rs() < 0.5 ? rs() * L.w * 0.22 : L.w - rs() * L.w * 0.22;
        b.fillStyle = LANE_COLORS[i % 3]; b.beginPath(); b.arc(x, y, 2 + ((y - hz) / (L.h - hz)) * 5, 0, 7); b.fill();
      }
    }
    return c;
  }

  // ---------- world ----------
  private quad(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }): void {
    const g = this.ctx;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath();
  }
  private strip(model: RunnerModel, x: number, t: number, zN: number, zF: number, fill: string): void {
    this.quad(this.proj(model, x - t, zF), this.proj(model, x + t, zF), this.proj(model, x + t, zN), this.proj(model, x - t, zN));
    this.ctx.fillStyle = fill; this.ctx.fill();
  }

  private drawTrack(model: RunnerModel): void {
    const g = this.ctx;
    const L = this.layout;
    // The track changes colour halfway through the scenery fade.
    const scene = sceneFor(this.sceneFade > SCENE_FADE_T / 2 && this.previousStep >= 0 ? this.previousStep : this.sceneStep);
    const zN = L.zNear, zF = SPAWN_AHEAD, E = 1.5;
    const a = this.proj(model, -E, zF), c = this.proj(model, E, zN);
    const tg = g.createLinearGradient(0, a.y, 0, c.y);
    tg.addColorStop(0, scene.track[0]); tg.addColorStop(0.5, scene.track[1]); tg.addColorStop(1, scene.track[2]);
    this.quad(a, this.proj(model, E, zF), c, this.proj(model, -E, zN)); g.fillStyle = tg; g.fill();
    const sp = 2.5, off = ((model.dist % sp) + sp) % sp;
    for (let z = zN + (sp - ((((zN + off) % sp) + sp) % sp)); z < zF; z += sp) {
      const l = this.proj(model, -E, z), r = this.proj(model, E, z);
      g.strokeStyle = `${scene.line}${0.5 * (1 - z / zF)})`; g.lineWidth = Math.max(1, 3 * l.k);
      g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(r.x, r.y); g.stroke();
    }
    for (const x of [-0.5, 0.5]) this.strip(model, x, 0.02, zN, zF, 'rgba(255,255,255,0.45)');
    this.strip(model, -E, 0.05, zN, zF, 'rgba(255,95,162,0.75)');
    this.strip(model, E, 0.05, zN, zF, 'rgba(54,226,200,0.75)');
  }

  private drawObject(model: RunnerModel, o: RunnerObject, z: number): void {
    const g = this.ctx;
    const lw = this.layout.laneW;
    const fade = clamp((SPAWN_AHEAD - z) / 8, 0, 1) * (z < 0 ? clamp(1 + z / 2, 0, 1) : 1);
    if (o.type === 'hurdle') {
      const sprite = this.hurdleSprites[Math.floor(o.at) % 2];
      const p = this.proj(model, o.lane, z, 0), w = 0.8 * lw * p.k, h = (w * 84) / 200;
      g.globalAlpha = fade;
      g.fillStyle = 'rgba(8,0,28,0.3)'; g.beginPath(); g.ellipse(p.x, p.y, w * 0.45, w * 0.08, 0, 0, 7); g.fill();
      g.drawImage(sprite, p.x - w / 2, p.y - h * 0.95, w, h);
      g.globalAlpha = 1;
      return;
    }
    const hh = o.high ? 1.05 + 0.06 * Math.sin(this.t * 4 + o.at) : 0.28;
    const size = o.big ? 0.7 : o.high ? 0.46 : 0.34;
    const p = this.proj(model, o.lane, z, hh), s = size * lw * p.k;
    const spin = this.reducedMotion ? 1 : 0.25 + 0.75 * Math.abs(Math.cos(this.t * 4 + o.at));
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = fade * (o.high ? 0.7 : 0.4);
    g.drawImage(this.glow(o.big ? '#ff8fd0' : '#ffc93c'), p.x - s, p.y - s, s * 2, s * 2);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = fade;
    g.drawImage(o.big ? this.bigStarSprite : this.starSprite, p.x - (s * spin) / 2, p.y - s / 2, s * spin, s);
    g.globalAlpha = 1;
  }

  // ---------- gates ----------
  /** A gate: a big picture panel on two posts, so she can see she runs through it. */
  private gateSprite(q: RunnerQuestion, i: number, w: number, h: number): HTMLCanvasElement {
    const [c, g] = makeCanvas(Math.ceil(w * this.dpr), Math.ceil(h * this.dpr));
    g.scale(this.dpr, this.dpr);
    const val = q.choices[i];
    const isColor = q.kind === 'color';
    const col = isColor ? COLOR_HEX[String(val)] : LANE_COLORS[i];
    const post = w * 0.09;
    g.fillStyle = '#ffffff'; rrPath(g, 2, h * 0.3, post, h * 0.7 - 2, post / 2); g.fill();
    rrPath(g, w - 2 - post, h * 0.3, post, h * 0.7 - 2, post / 2); g.fill();
    const ph = h * 0.66, pad = 4, r = Math.min(24, w * 0.12);
    const f = g.createLinearGradient(0, pad, 0, ph);
    if (isColor) { f.addColorStop(0, hexA(col, 1)); f.addColorStop(1, hexA(col, 0.88)); }
    else { f.addColorStop(0, '#3a2577'); f.addColorStop(1, '#22164f'); }
    g.fillStyle = f; rrPath(g, pad, pad, w - 2 * pad, ph - pad, r); g.fill();
    g.lineWidth = 6; g.strokeStyle = isColor ? 'rgba(255,255,255,0.95)' : col; g.stroke();
    const cx = w / 2, cy = ph / 2 + pad / 2, s = Math.min(w, ph) - 4 * pad;
    if (q.kind === 'pic') {
      g.font = `${Math.round(s * 0.7)}px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(PICTURE_EMOJI[String(val)] ?? '', cx, cy + s * 0.04);
    } else if (q.kind === 'shape') {
      g.shadowColor = col; g.shadowBlur = 16; shapePath(g, String(val), cx, cy, s * 0.32);
      g.fillStyle = '#ffffff'; g.fill(); g.shadowBlur = 0;
    } else if (q.kind === 'dots3' || q.kind === 'dots5') {
      drawDice(g, Number(val), cx, cy, s * 0.8);
    } else if (q.kind === 'num' || q.kind === 'letter') {
      glowText(g, String(val), cx, cy + s * 0.05, Math.round(s * 0.72), '#ffffff', col, 18);
    }
    return c;
  }

  private drawRow(model: RunnerModel, row: RunnerGateRow, z: number, ahead: boolean): void {
    const g = this.ctx;
    const L = this.layout;
    const gw = L.laneW * GATE_W, gh = L.laneW * GATE_H;
    let sprites = this.gateSprites.get(row);
    if (!sprites) { sprites = [0, 1, 2].map((i) => this.gateSprite(row.question, i, gw, gh)); this.gateSprites.set(row, sprites); }
    const appear = ahead ? clamp(this.gateT / 0.4, 0, 1) : 1;
    const fade = ahead ? appear : clamp(1 + z / 1.5, 0, 1);
    for (let i = 0; i < 3; i += 1) {
      if (!ahead && i === row.crossed) continue;
      const p = this.proj(model, i - 1, z, 0);
      const { x, y, w, h } = gateRect(L, model.player.x, i - 1, z);
      g.globalAlpha = fade;
      if (ahead && row.hint && i === row.question.correctIndex) {
        // Golden glow, one slow breath per second.
        const br = this.reducedMotion ? 1 : 0.5 + 0.5 * Math.sin(this.t * Math.PI * 2);
        g.globalAlpha = fade * (0.6 + 0.4 * br); g.shadowColor = '#ffd84a'; g.shadowBlur = 28 * p.k + 8; g.strokeStyle = '#ffe98f'; g.lineWidth = Math.max(3, 9 * p.k);
        rrPath(g, x - 6, y - 6, w + 12, h * 0.66 + 12, Math.min(30, w * 0.13) + 6); g.stroke(); g.shadowBlur = 0;
        g.globalAlpha = fade;
      }
      g.drawImage(sprites[i], x, y, w, h);
      if (ahead && model.player.target === i - 1) {
        g.globalAlpha = fade * 0.75; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2, 4 * p.k); g.setLineDash([12 * p.k + 4, 8 * p.k + 4]);
        rrPath(g, x - 3, y - 3, w + 6, h * 0.66 + 6, Math.min(28, w * 0.13)); g.stroke(); g.setLineDash([]);
      }
      g.globalAlpha = 1;
      if (ahead) this.gateRects[i] = { x, y, w, h };
    }
  }

  // ---------- runner ----------
  private drawPlayer(model: RunnerModel): void {
    const g = this.ctx;
    const P = model.player;
    const base = this.proj(model, P.x, 0, 0), feet = this.proj(model, P.x, 0, P.h), u = this.layout.laneW * 0.3;
    const sh = 1 / (1 + P.h * 2.2);
    g.fillStyle = `rgba(8,0,28,${0.5 * sh})`;
    g.beginPath(); g.ellipse(base.x, base.y, u * (0.3 + 0.75 * sh), u * 0.26 * sh + 2, 0, 0, 7); g.fill();
    g.save(); g.translate(feet.x, feet.y);
    const wob = this.wob > 0 && !this.reducedMotion ? Math.sin(this.t * 22) * 0.16 * (this.wob / 0.6) : 0;
    g.rotate((P.target - P.x) * 0.32 + wob);
    g.scale(1 + 0.14 * this.squash, 1 - 0.14 * this.squash);
    this.drawRunner(u, this.runPhase, P.jumping);
    g.restore();
  }

  private drawRunner(u: number, phase: number, air: boolean): void {
    const g = this.ctx;
    g.lineCap = 'round';
    const leg = (sx: number, lift: number) => {
      g.strokeStyle = '#2a2f6e'; g.lineWidth = u * 0.24;
      g.beginPath(); g.moveTo(sx * u, -0.85 * u); g.lineTo(sx * 1.15 * u, -lift * u - 0.1 * u); g.stroke();
      g.fillStyle = '#ff6fa8'; g.beginPath(); g.ellipse(sx * 1.15 * u, -lift * u - 0.05 * u, u * 0.18, u * 0.11, 0, 0, 7); g.fill();
    };
    leg(-0.2, air ? 0.28 : Math.max(0, Math.sin(phase)) * 0.34);
    leg(0.2, air ? 0.1 : Math.max(0, -Math.sin(phase)) * 0.34);
    const sw = air ? 0.6 : Math.sin(phase) * 0.35;
    const arm = (side: number, s: number) => {
      g.strokeStyle = '#1d6fc4'; g.lineWidth = u * 0.2;
      const hx = side * 0.66 * u, hy = (-1.05 - s * 0.35 - (air ? 0.55 : 0)) * u;
      g.beginPath(); g.moveTo(side * 0.42 * u, -1.55 * u); g.lineTo(hx, hy); g.stroke();
      g.fillStyle = '#ffd9b8'; g.beginPath(); g.arc(hx, hy, u * 0.12, 0, 7); g.fill();
    };
    arm(-1, sw); arm(1, -sw);
    const bg = g.createLinearGradient(-0.55 * u, 0, 0.55 * u, 0);
    bg.addColorStop(0, '#6ff6e9'); bg.addColorStop(0.45, '#25a9e0'); bg.addColorStop(1, '#163f9c');
    g.fillStyle = bg; rrPath(g, -0.5 * u, -1.88 * u, u, 1.08 * u, 0.42 * u); g.fill();
    const pg = g.createLinearGradient(0, -1.72 * u, 0, -1.08 * u);
    pg.addColorStop(0, '#ffd36b'); pg.addColorStop(1, '#ff7a3d');
    g.fillStyle = pg; rrPath(g, -0.3 * u, -1.74 * u, 0.6 * u, 0.62 * u, 0.16 * u); g.fill();
    const hy = -2.3 * u, hr = 0.56 * u, pt = Math.sin(phase) * 0.3;
    g.fillStyle = '#ff6fae'; g.beginPath(); g.ellipse(pt * 0.25 * u, hy + 0.58 * u, 0.17 * u, 0.33 * u, pt, 0, 7); g.fill();
    const hg = g.createRadialGradient(-0.2 * u, hy - 0.25 * u, hr * 0.1, 0, hy, hr);
    hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.55, '#d8defc'); hg.addColorStop(1, '#7f88d6');
    g.fillStyle = hg; g.beginPath(); g.arc(0, hy, hr, 0, 7); g.fill();
    g.strokeStyle = '#5ff3e6'; g.lineWidth = u * 0.1;
    g.beginPath(); g.arc(0, hy, hr * 0.97, -0.25, 0.35); g.stroke();
    g.beginPath(); g.arc(0, hy, hr * 0.97, Math.PI - 0.35, Math.PI + 0.25); g.stroke();
  }

  private drawParticles(): void {
    const g = this.ctx;
    g.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      g.globalAlpha = a;
      if (p.ring) { g.strokeStyle = p.col; g.lineWidth = p.size * a + 1; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.stroke(); }
      else { const s = p.size * (0.4 + 0.6 * a); g.drawImage(this.glow(p.col), p.x - s / 2, p.y - s / 2, s, s); }
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  // ---------- HUD ----------
  private drawHud(model: RunnerModel): void {
    const g = this.ctx;
    const L = this.layout;
    const pw = L.panelW;
    const panel = g.createLinearGradient(0, 12, 0, 72);
    panel.addColorStop(0, 'rgba(60,34,120,0.78)'); panel.addColorStop(1, 'rgba(24,12,58,0.78)');
    g.fillStyle = panel; rrPath(g, 12, 12, pw, 60, 18); g.fill();
    g.drawImage(this.starSprite, 20, 18, 46, 46);
    glowText(g, String(model.stars), 22 + 46 + (pw - 68) / 2, 43, L.narrow ? 28 : 34, '#ffffff', '#ffc93c', 10);
    const q = this.card;
    if (!q) return;
    const R = L.card, e = easeOut(this.cardT);
    g.globalAlpha = e * (this.cardHoldT > 0 ? clamp(this.cardHoldT / 0.4, 0, 1) : 1);
    const y = R.y - (1 - e) * 18;
    const cg = g.createLinearGradient(0, y, 0, y + R.h);
    cg.addColorStop(0, 'rgba(66,38,132,0.94)'); cg.addColorStop(1, 'rgba(26,13,62,0.94)');
    g.fillStyle = cg; rrPath(g, R.x + 6, y + 6, R.w - 12, R.h - 12, 22); g.fill();
    g.font = `600 ${L.narrow ? 15 : 17}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(230,220,255,0.7)';
    if (q.spell !== undefined) {
      this.drawName(q.spell, R, y);
      g.globalAlpha = 1;
      return;
    }
    g.fillText('Find', R.x + R.w * 0.2, y + R.h / 2);
    const cx = R.x + R.w * 0.6, cy = y + R.h / 2, s = R.h * 0.66;
    if (q.kind === 'pic') { g.font = `${Math.round(s)}px ${EMOJI}`; g.fillText(PICTURE_EMOJI[String(q.answer)] ?? '', cx, cy + 2); }
    else if (q.kind === 'color') { g.fillStyle = COLOR_HEX[String(q.answer)]; g.beginPath(); g.arc(cx, cy, s * 0.45, 0, 7); g.fill(); g.lineWidth = 3; g.strokeStyle = '#ffffff'; g.stroke(); }
    else if (q.kind === 'shape') { shapePath(g, String(q.answer), cx, cy, s * 0.4); g.fillStyle = '#ffe27a'; g.fill(); }
    else if (q.kind === 'dots3' || q.kind === 'dots5') drawDice(g, Number(q.answer), cx, cy, s);
    else glowText(g, String(q.answer), cx, cy + 2, Math.round(s * 0.95), '#ffe27a', '#ffb43c', 12);
    if (this.cardRight) glowText(g, '✓', R.x + R.w - 28, y + R.h / 2, 34, '#7dffb0', '#2bd47d');
    g.globalAlpha = 1;
  }

  /** Her name on the card: found letters filled in, the one to find in a gold box, the rest blank. */
  private drawName(at: number, R: Rect, y: number): void {
    const g = this.ctx;
    const slot = (R.w - 36) / RUNNER_NAME.length;
    const size = Math.round(Math.min(slot * 0.82, R.h * 0.5));
    const cy = y + R.h / 2 + 2;
    RUNNER_NAME.forEach((letter, i) => {
      const cx = R.x + 18 + slot * (i + 0.5);
      const found = i < at || (i === at && this.cardRight);
      if (i === at && !found) {
        g.strokeStyle = '#ffd34d'; g.lineWidth = 3;
        rrPath(g, cx - slot * 0.46, cy - size * 0.72, slot * 0.92, size * 1.4, 10); g.stroke();
        glowText(g, letter, cx, cy, size, '#ffe27a', '#ffb43c', 12);
      } else if (found) {
        glowText(g, letter, cx, cy, size, '#ffffff', '#7dffb0', 8);
      } else {
        g.fillStyle = 'rgba(230,220,255,0.45)'; g.fillRect(cx - slot * 0.3, cy + size * 0.42, slot * 0.6, 4);
      }
    });
  }
}
