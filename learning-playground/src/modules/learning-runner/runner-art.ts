/**
 * Learning Runner drawing: a pseudo-3D track, the runner, stars, soft blocks,
 * the three walls, the "Find" card and the star panel. Ported from the
 * standalone game (commit ce29e09). Visual state only; rules live in the model.
 */

import type { RunnerChoice, RunnerQuestion } from './runner-questions';
import { APPROACH_T, GO_T, SPAWN_AHEAD, STOPS_PER_RUN, type RunnerEvent, type RunnerModel, type RunnerStop } from './runner-stops-model';

const D = 7;
const FONT = '"Baloo 2","Fredoka","Trebuchet MS","Segoe UI",system-ui,sans-serif';
const EMOJI = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';
const LANE_COLORS = ['#ff5fa2', '#ffc93c', '#36e2c8'];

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
  walls: [Rect, Rect, Rect];
  buttons: { left: Rect; right: Rect; go: Rect };
  home: Rect;
}

export function computeLayout(w: number, h: number): RunnerLayout {
  const narrow = w < 900;
  const horizon = h * (narrow ? 0.38 : 0.36);
  const ground = h * (narrow ? 0.76 : 0.84);
  const laneW = Math.min(w * 0.27, (ground - horizon) * 0.62);
  const buttonR = Math.max(42, Math.min(56, Math.min(w, h) * 0.065));
  const panelW = narrow ? 120 : 170;
  const zNear = D / ((h + 30 - horizon) / (ground - horizon)) - D;
  // The Find card sits in the top row between the star panel and Home. When
  // its full width does not fit there, it shrinks (down to 240px) before
  // dropping below them, so short landscape screens keep room for the walls.
  const roomBeside = Math.min(w - 2 * (12 + panelW + 8), w - 2 * (12 + 80 + 8));
  const fullW = narrow ? Math.min(w - 24, 300) : Math.min(w * 0.3, 340);
  const cardW = fullW > roomBeside && roomBeside >= 240 ? roomBeside : fullW;
  const cardH = narrow ? 96 : 110;
  const fits = cardW <= roomBeside;
  const card = { x: (w - cardW) / 2, y: fits ? 12 : 106, w: cardW, h: cardH };
  const top = card.y + card.h + 14;
  const u = laneW * 0.3;
  // Controls sit in the bottom corners. Go stacks above Right, unless that
  // would leave the walls under 30% of the height (short landscape phones):
  // then Go joins the bottom row, left of Right.
  const m = 14;
  const d = buttonR * 2;
  const left = { x: m, y: h - m - d, w: d, h: d };
  const right = { x: w - m - d, y: h - m - d, w: d, h: d };
  const stackedGo = { x: w - m - d, y: h - m - 2 * d - 12, w: d, h: d };
  const go = stackedGo.y - 10 - top >= h * 0.3 ? stackedGo : { x: right.x - d - 12, y: right.y, w: d, h: d };
  // Walls reach the perspective line (at least 32% of the height) but always
  // stop 10px above the highest control, so no control covers a wall.
  const bottom = Math.min(Math.max(ground - u * 2.4, top + h * 0.32), go.y - 10);
  const wallH = bottom - top;
  const gap = Math.max(8, w * 0.012);
  const wallW = Math.max(w * 0.28, Math.min(w * 0.31, (w - 4 * gap) / 3, wallH * 1.25));
  const walls = [0, 1, 2].map((i) => ({ x: w / 2 + (i - 1) * (wallW + gap) - wallW / 2, y: top, w: wallW, h: wallH })) as RunnerLayout['walls'];
  return {
    w, h, narrow, horizon, ground, laneW, zNear, buttonR, panelW, card, walls,
    buttons: { left, right, go },
    home: { x: w - 12 - 80, y: 12, w: 80, h: 80 },
  };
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

/** A short spoken-style name for a choice, used for the wall buttons' labels. */
export function choiceLabel(kind: RunnerQuestion['kind'], value: RunnerChoice): string {
  if (kind === 'dots3' || kind === 'dots5') return `${value} ${value === 1 ? 'dot' : 'dots'}`;
  if (kind === 'letter') return `letter ${value}`;
  if (kind === 'num') return `number ${value}`;
  return String(value);
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; col: string; g: number; ring: boolean; grow: number; r: number }

export class RunnerView {
  layout: RunnerLayout;
  private readonly glowCache = new Map<string, HTMLCanvasElement>();
  private background: HTMLCanvasElement | null = null;
  private starSprite: HTMLCanvasElement;
  private blockSprite: HTMLCanvasElement;
  private wallSprites: Array<HTMLCanvasElement | null> = [null, null, null];
  private wallStop: RunnerStop | null = null;
  private particles: Particle[] = [];
  private wallWob = [0, 0, 0];
  private leaveT = [0, 0, 0];
  private wob = 0;
  private squash = 0;
  private runPhase = 0;
  private bannerT = 0;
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
    this.starSprite = this.buildStar();
    this.blockSprite = this.buildBlock();
    this.background = this.buildBackground();
  }

  resize(w: number, h: number, dpr: number): void {
    this.dpr = dpr;
    this.layout = computeLayout(w, h);
    this.background = this.buildBackground();
    this.wallStop = null;
  }

  /** React to what just happened in the model. */
  onEvent(e: RunnerEvent, model: RunnerModel): void {
    const L = this.layout;
    if (e.type === 'stop') { this.card = e.question; this.cardRight = false; this.cardT = 0; this.wallWob = [0, 0, 0]; }
    else if (e.type === 'right') {
      this.cardRight = true; this.cardHoldT = 1.2;
      this.leaveT = [this.t, this.t, this.t];
      const R = L.walls[e.wall];
      const q = model.stop?.question;
      const col = q?.kind === 'color' ? COLOR_HEX[String(q.answer)] : LANE_COLORS[e.wall];
      this.burst(R.x + R.w / 2, R.y + R.h / 2, col, 60);
    } else if (e.type === 'wrong') { this.wallWob[e.wall] = 1; this.wob = 0.6; this.squash = 1; }
    else if (e.type === 'refused') this.wallWob[e.wall] = 0.5;
    else if (e.type === 'land') this.squash = 1;
    else if (e.type === 'bump') { this.wob = 0.6; const p = this.proj(model, model.player.x, 0, 0.6); this.burst(p.x, p.y, '#c9a6ff', 12); }
    else if (e.type === 'hop') { const p = this.proj(model, model.player.x, 0, 0.6); this.burst(p.x, p.y, '#ffffff', 8); }
    else if (e.type === 'star') { const p = this.proj(model, e.lane, 0, e.high ? 1 : 0.3); this.burst(p.x, p.y, '#ffc93c', e.high ? 14 : 6); }
    else if (e.type === 'celebrate') {
      this.bannerT = 2.6;
      for (let i = 0; i < 5; i += 1) this.burst(L.w * (0.2 + 0.15 * i), L.horizon * (0.4 + 0.1 * (i % 3)), LANE_COLORS[i % 3], 30);
    }
  }

  tick(dt: number, model: RunnerModel): void {
    this.t += dt;
    this.wob = Math.max(0, this.wob - dt);
    this.squash = Math.max(0, this.squash - dt * 5);
    this.bannerT = Math.max(0, this.bannerT - dt);
    this.cardT = Math.min(1, this.cardT + dt * 3);
    for (let i = 0; i < 3; i += 1) this.wallWob[i] = Math.max(0, this.wallWob[i] - dt * 1.6);
    if (!model.stop && this.cardHoldT > 0) { this.cardHoldT -= dt; if (this.cardHoldT <= 0) this.card = null; }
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
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.background) g.drawImage(this.background, 0, 0, L.w, L.h);
    this.drawTrack(model);
    const objects = [...model.objects].sort((a, b) => b.at - a.at);
    for (const o of objects) {
      const z = o.at - model.dist;
      if (z > SPAWN_AHEAD + 1 || z < L.zNear || z < -0.2) continue;
      this.drawObject(model, o, z);
    }
    this.drawWalls(model);
    this.drawPlayer(model);
    for (const o of objects) { const z = o.at - model.dist; if (z < -0.2 && z >= L.zNear) this.drawObject(model, o, z); }
    this.drawParticles();
    this.drawHud(model);
    if (this.bannerT > 0) this.drawBanner();
  }

  // ---------- geometry ----------
  private kz(z: number): number { return D / (D + Math.max(z, -D * 0.85)); }
  private camX(model: RunnerModel): number { return this.layout.w / 2 - model.player.x * this.layout.laneW * 0.22; }
  private proj(model: RunnerModel, lane: number, z: number, h = 0): { x: number; y: number; k: number } {
    const L = this.layout;
    const k = this.kz(z);
    return { x: this.camX(model) + lane * L.laneW * k, y: L.horizon + (L.ground - L.horizon) * k - h * L.laneW * k, k };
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
  private buildStar(): HTMLCanvasElement {
    const [c, g] = makeCanvas(72, 72);
    g.shadowColor = '#ffcf4a'; g.shadowBlur = 12;
    const gr = g.createLinearGradient(0, 10, 0, 62); gr.addColorStop(0, '#fff3a8'); gr.addColorStop(0.5, '#ffc93c'); gr.addColorStop(1, '#ff9b2f');
    g.fillStyle = gr; starPath(g, 36, 37, 26, 12); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 2; g.stroke();
    return c;
  }

  /** A soft, friendly jelly block: something to steer around or hop over, never scary. */
  private buildBlock(): HTMLCanvasElement {
    const [c, g] = makeCanvas(160, 132);
    const x = 12, y = 14, w = 136, h = 106;
    g.shadowColor = '#b77bff'; g.shadowBlur = 16;
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#c9a6ff'); gr.addColorStop(1, '#7b4fe0');
    g.fillStyle = gr; rrPath(g, x, y, w, h, 30); g.fill(); g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,0.35)'; rrPath(g, x + 14, y + 10, w - 28, 22, 11); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 3; rrPath(g, x, y, w, h, 30); g.stroke();
    g.fillStyle = '#2a1458';
    g.beginPath(); g.arc(x + w * 0.36, y + h * 0.52, 7, 0, 7); g.arc(x + w * 0.64, y + h * 0.52, 7, 0, 7); g.fill();
    g.strokeStyle = '#2a1458'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.arc(x + w / 2, y + h * 0.62, 14, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
    return c;
  }

  private buildBackground(): HTMLCanvasElement {
    const L = this.layout;
    const [c, b] = makeCanvas(Math.round(L.w * this.dpr), Math.round(L.h * this.dpr));
    b.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const hz = L.horizon;
    const sky = b.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#0e0930'); sky.addColorStop(0.5, '#33196b'); sky.addColorStop(0.82, '#a24693'); sky.addColorStop(1, '#ff9a7a');
    b.fillStyle = sky; b.fillRect(0, 0, L.w, hz + 1);
    let seed = 11;
    const rs = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    b.fillStyle = '#fff';
    for (let i = 0; i < 140; i += 1) {
      b.globalAlpha = 0.25 + rs() * 0.6;
      b.beginPath(); b.arc(rs() * L.w, rs() * hz * 0.7, rs() * 1.3 + 0.3, 0, 7); b.fill();
    }
    b.globalAlpha = 1;
    const sr = Math.min(L.w, L.h) * 0.15, sx = L.w / 2, sy = hz - sr * 0.3;
    const sun = b.createLinearGradient(0, sy - sr, 0, sy + sr); sun.addColorStop(0, '#ffe98f'); sun.addColorStop(1, '#ff5f9e');
    b.save(); b.beginPath(); b.rect(0, 0, L.w, hz); b.clip();
    b.fillStyle = sun; b.beginPath(); b.arc(sx, sy, sr, 0, 7); b.fill(); b.restore();
    const ridge = (base: number, amp: number, col1: string, col2: string) => {
      b.beginPath(); b.moveTo(0, hz);
      for (let x = 0; x <= L.w + 40; x += 40) b.lineTo(x, hz - base - rs() * amp);
      b.lineTo(L.w, hz); b.closePath();
      const gg = b.createLinearGradient(0, hz - base - amp, 0, hz); gg.addColorStop(0, col1); gg.addColorStop(1, col2);
      b.fillStyle = gg; b.fill();
    };
    ridge(hz * 0.1, hz * 0.22, '#5a2a86', '#2a1458');
    ridge(hz * 0.05, hz * 0.12, '#3a1c6e', '#1c0e44');
    const gnd = b.createLinearGradient(0, hz, 0, L.h);
    gnd.addColorStop(0, '#2a1458'); gnd.addColorStop(1, '#0a0620');
    b.fillStyle = gnd; b.fillRect(0, hz, L.w, L.h - hz);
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
    const zN = L.zNear, zF = SPAWN_AHEAD, E = 1.5;
    const a = this.proj(model, -E, zF), c = this.proj(model, E, zN);
    const tg = g.createLinearGradient(0, a.y, 0, c.y);
    tg.addColorStop(0, '#22144e'); tg.addColorStop(0.5, '#2f1e6e'); tg.addColorStop(1, '#3d2a8c');
    this.quad(a, this.proj(model, E, zF), c, this.proj(model, -E, zN)); g.fillStyle = tg; g.fill();
    const sp = 2.5, off = ((model.dist % sp) + sp) % sp;
    for (let z = zN + (sp - ((((zN + off) % sp) + sp) % sp)); z < zF; z += sp) {
      const l = this.proj(model, -E, z), r = this.proj(model, E, z);
      g.strokeStyle = `rgba(150,130,255,${0.5 * (1 - z / zF)})`; g.lineWidth = Math.max(1, 3 * l.k);
      g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(r.x, r.y); g.stroke();
    }
    for (const x of [-0.5, 0.5]) this.strip(model, x, 0.02, zN, zF, 'rgba(190,175,255,0.55)');
    this.strip(model, -E, 0.05, zN, zF, 'rgba(255,95,162,0.75)');
    this.strip(model, E, 0.05, zN, zF, 'rgba(54,226,200,0.75)');
  }

  private drawObject(model: RunnerModel, o: RunnerModel['objects'][number], z: number): void {
    const g = this.ctx;
    const lw = this.layout.laneW;
    const fade = clamp((SPAWN_AHEAD - z) / 8, 0, 1) * (o.fade > 0 ? Math.max(0, 1 - o.fade / 0.4) : 1);
    if (o.type === 'block') {
      const p = this.proj(model, o.lane, z, 0), w = 0.78 * lw * p.k, h = (w * 132) / 160;
      g.globalAlpha = fade;
      g.fillStyle = 'rgba(8,0,28,0.45)'; g.beginPath(); g.ellipse(p.x, p.y, w * 0.45, w * 0.1, 0, 0, 7); g.fill();
      g.drawImage(this.blockSprite, p.x - w / 2, p.y - h, w, h);
      g.globalAlpha = 1;
      return;
    }
    const hh = o.high ? 1.05 + 0.06 * Math.sin(this.t * 4 + o.at) : 0.28;
    const p = this.proj(model, o.lane, z, hh), s = (o.high ? 0.46 : 0.34) * lw * p.k;
    const spin = this.reducedMotion ? 1 : 0.25 + 0.75 * Math.abs(Math.cos(this.t * 4 + o.at));
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = fade * (o.high ? 0.7 : 0.4);
    g.drawImage(this.glow('#ffc93c'), p.x - s, p.y - s, s * 2, s * 2);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = fade;
    g.drawImage(this.starSprite, p.x - (s * spin) / 2, p.y - s / 2, s * spin, s);
    g.globalAlpha = 1;
  }

  // ---------- walls ----------
  private wallSprite(q: RunnerQuestion, i: number, w: number, h: number): HTMLCanvasElement {
    const [c, g] = makeCanvas(Math.ceil(w * this.dpr), Math.ceil(h * this.dpr));
    g.scale(this.dpr, this.dpr);
    const val = q.choices[i];
    const isColor = q.kind === 'color';
    const col = isColor ? COLOR_HEX[String(val)] : LANE_COLORS[i];
    const pad = 6, r = Math.min(30, w * 0.12);
    const f = g.createLinearGradient(0, pad, 0, h - pad);
    if (isColor) { f.addColorStop(0, hexA(col, 1)); f.addColorStop(1, hexA(col, 0.85)); }
    else { f.addColorStop(0, hexA(col, 0.62)); f.addColorStop(0.6, hexA(col, 0.32)); f.addColorStop(1, hexA(col, 0.2)); }
    g.fillStyle = f; rrPath(g, pad, pad, w - 2 * pad, h - 2 * pad, r); g.fill();
    g.lineWidth = 5; g.strokeStyle = isColor ? 'rgba(255,255,255,0.95)' : col; g.stroke();
    const cx = w / 2, cy = h / 2, s = Math.min(w, h) - 4 * pad;
    if (q.kind === 'pic') {
      g.font = `${Math.round(s * 0.7)}px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(PICTURE_EMOJI[String(val)] ?? '', cx, cy + s * 0.04);
    } else if (q.kind === 'shape') {
      g.shadowColor = col; g.shadowBlur = 16; shapePath(g, String(val), cx, cy, s * 0.34);
      g.fillStyle = '#ffffff'; g.fill(); g.shadowBlur = 0;
    } else if (q.kind === 'dots3' || q.kind === 'dots5') {
      drawDice(g, Number(val), cx, cy, s * 0.82);
    } else if (q.kind === 'num' || q.kind === 'letter') {
      glowText(g, String(val), cx, cy + s * 0.05, Math.round(s * 0.74), '#ffffff', col, 18);
    }
    return c;
  }

  private drawWalls(model: RunnerModel): void {
    const s = model.stop;
    if (!s) return;
    const g = this.ctx;
    const L = this.layout;
    if (this.wallStop !== s) {
      this.wallSprites = L.walls.map((R, i) => this.wallSprite(s.question, i, R.w, R.h));
      this.wallStop = s;
    }
    for (let i = 0; i < 3; i += 1) {
      const state = s.walls[i];
      const R = L.walls[i];
      const sprite = this.wallSprites[i];
      if (state === 'gone' || !sprite) continue;
      let { x, y, w, h } = R;
      let a = 1;
      if (s.phase === 'approach') {
        const p = this.proj(model, i - 1, 24, 0), fw = L.laneW * 0.9 * p.k, fh = (fw * R.h) / R.w, e = easeOut(s.t / APPROACH_T);
        x = p.x - fw / 2 + (R.x - (p.x - fw / 2)) * e; y = p.y - fh + (R.y - (p.y - fh)) * e;
        w = fw + (R.w - fw) * e; h = fh + (R.h - fh) * e; a = clamp(s.t / 0.25, 0, 1);
      }
      if (state === 'leave') {
        const k = clamp((this.t - this.leaveT[i]) / 0.35, 0, 1), sc = 1 - 0.3 * k;
        x += (w * (1 - sc)) / 2 + (i - 1) * L.w * 0.25 * k; y += (h * (1 - sc)) / 2; w *= sc; h *= sc; a = 1 - k;
        if (a <= 0.01) continue;
      }
      if (s.phase === 'going' && i === s.pick) { const k = easeOut(s.t / GO_T) * 0.06; x -= (w * k) / 2; y -= (h * k) / 2; w *= 1 + k; h *= 1 + k; }
      g.save(); g.translate(x + w / 2, y + h / 2);
      if (this.wallWob[i] > 0 && !this.reducedMotion) g.rotate(Math.sin(this.t * 22) * 0.07 * this.wallWob[i]);
      if (s.hint && i === s.question.correctIndex && state === 'idle') {
        // Golden glow, one slow breath per second.
        const br = this.reducedMotion ? 1 : 0.5 + 0.5 * Math.sin(this.t * Math.PI * 2);
        g.globalAlpha = 0.6 + 0.4 * br; g.shadowColor = '#ffd84a'; g.shadowBlur = 28; g.strokeStyle = '#ffe98f'; g.lineWidth = 9;
        rrPath(g, -w / 2 - 7, -h / 2 - 7, w + 14, h + 14, Math.min(34, w * 0.13) + 6); g.stroke(); g.shadowBlur = 0;
      }
      g.globalAlpha = a * (state === 'out' ? 0.4 : 1);
      g.drawImage(sprite, -w / 2, -h / 2, w, h);
      if (state === 'out') { g.globalAlpha = 0.45; g.fillStyle = '#140b30'; rrPath(g, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, Math.min(30, w * 0.12)); g.fill(); }
      if ((s.phase === 'ready' || s.phase === 'bounce') && model.player.target === i - 1 && state === 'idle') {
        g.globalAlpha = 0.75; g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.setLineDash([14, 10]);
        rrPath(g, -w / 2 - 4, -h / 2 - 4, w + 8, h + 8, Math.min(34, w * 0.13)); g.stroke(); g.setLineDash([]);
      }
      g.restore(); g.globalAlpha = 1;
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
    const panel = g.createLinearGradient(0, 12, 0, 96);
    panel.addColorStop(0, 'rgba(60,34,120,0.78)'); panel.addColorStop(1, 'rgba(24,12,58,0.78)');
    g.fillStyle = panel; rrPath(g, 12, 12, pw, 84, 18); g.fill();
    g.drawImage(this.starSprite, 20, 18, 40, 40);
    glowText(g, String(model.stars), 22 + 40 + (pw - 62) / 2, 39, L.narrow ? 28 : 34, '#ffffff', '#ffc93c', 10);
    const sr = L.narrow ? 8 : 11, gap = (pw - 24) / STOPS_PER_RUN;
    for (let i = 0; i < STOPS_PER_RUN; i += 1) {
      starPath(g, 24 + gap * (i + 0.5), 76, sr, sr * 0.45);
      if (i < model.right) { g.fillStyle = '#ffd84a'; g.fill(); }
      else { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5; g.stroke(); }
    }
    const q = this.card;
    if (!q) return;
    const R = L.card, e = easeOut(this.cardT);
    g.globalAlpha = e * (!model.stop && this.cardHoldT > 0 ? clamp(this.cardHoldT / 0.4, 0, 1) : 1);
    const y = R.y - (1 - e) * 18;
    const cg = g.createLinearGradient(0, y, 0, y + R.h);
    cg.addColorStop(0, 'rgba(66,38,132,0.94)'); cg.addColorStop(1, 'rgba(26,13,62,0.94)');
    g.fillStyle = cg; rrPath(g, R.x + 6, y + 6, R.w - 12, R.h - 12, 22); g.fill();
    g.font = `600 ${L.narrow ? 15 : 17}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(230,220,255,0.7)';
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

  private drawBanner(): void {
    const g = this.ctx;
    const L = this.layout;
    const t = 2.6 - this.bannerT, a = Math.min(1, this.bannerT / 0.4, t / 0.2);
    g.globalAlpha = a;
    const y = L.h * 0.44, r = Math.min(40, L.w * 0.07), gap = r * 2.5;
    for (let i = 0; i < STOPS_PER_RUN; i += 1) {
      const ti = this.reducedMotion ? 1 : clamp((t - i * 0.12) / 0.3, 0, 1), sc = ti < 1 ? ti * (1.3 - 0.3 * ti) : 1;
      if (sc <= 0) continue;
      starPath(g, L.w / 2 + (i - 2) * gap, y, r * sc, r * 0.45 * sc); g.fillStyle = '#ffd84a'; g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke();
    }
    glowText(g, 'Wow!', L.w / 2, y + r * 2.4, Math.min(56, L.w * 0.1), '#ffffff', '#ff5fa2', 18);
    g.globalAlpha = 1;
  }
}

