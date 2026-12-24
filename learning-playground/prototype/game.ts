export const target = 1800;
export const seconds = 75;
export const looks = ['Lagoon', 'Orchid', 'Mango', 'Berry', 'Lime', 'Twilight'] as const;
export const colors = ['#0acda9', '#a067f6', '#ff932c', '#fa5481', '#88d932', '#418eff'];
export type Point = { x: number; z: number };
export type Phase = 'pick' | 'hunt' | 'clash' | 'result';
export const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const facing = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z);
export const offset = (a: Point, angle: number, distance: number) => ({
  x: a.x + Math.sin(angle) * distance,
  z: a.z + Math.cos(angle) * distance,
});

export class Snake {
  body: Point[];
  angle: number;
  score: number;
  skin: number;
  missing = 0;
  grace = 0;
  stopped = false;
  readonly identity = Symbol();
  attacker?: symbol;
  constructor(p: Point, angle: number, skin: number, score: number) {
    this.score = score;
    this.angle = angle;
    this.skin = skin;
    this.body = Array.from({ length: this.capacity }, (_, i) =>
      offset(p, angle, -i * this.spacing),
    );
  }
  get head() {
    return this.body[0];
  }
  get size() {
    return 0.31 + Math.sqrt(this.score) * 0.007;
  }
  get capacity() {
    return 11 + Math.floor(Math.sqrt(this.score) * 0.46);
  }
  get spacing() {
    return this.size * 0.86;
  }
  relationTo(other: Snake) {
    if (this.stopped) return 'food';
    if (this.score === other.score) return 'equal';
    return this.score < other.score ? 'edible' : 'danger';
  }
  // Overlapping segments are common on a bend. Take the one at the mouth,
  // not the first array entry inside the collision radius.
  pieceAt(mouth: Snake) {
    let best = ((mouth.size + this.size) * 0.93) ** 2;
    let hit = -1;
    for (let i = 0; i < this.body.length; i++) {
      const p = this.body[i];
      const d = (p.x - mouth.head.x) ** 2 + (p.z - mouth.head.z) ** 2;
      if (d < best) {
        hit = i;
        best = d;
      }
    }
    return hit;
  }
  feed(amount: number) {
    if (this.stopped) return;
    this.score += amount;
    this.missing = Math.max(0, this.missing - 2);
    while (this.body.length < this.capacity - this.missing)
      this.body.push({ ...this.body[this.body.length - 1] });
  }
  bite(index: number, keepHead = false) {
    if (index === 0 && !keepHead) this.stopped = true;
    if (keepHead) index = Math.max(1, index);
    const taken = this.stopped ? 1 : Math.min(3, this.body.length - 1);
    if (!taken) return false;
    this.body.splice(Math.min(index, this.body.length - taken), taken);
    this.missing += taken;
    // A stationary morsel disappears once, so the next one can be
    // collected immediately. Short jaw recovery separates moving bites.
    this.grace = this.stopped ? 0 : keepHead ? 0.85 : 0.15;
    return true;
  }
  move(dt: number, goal: number, speed: number) {
    this.grace = Math.max(0, this.grace - dt);
    if (this.stopped) return;
    this.angle += Math.max(-dt * 4.6, Math.min(dt * 4.6, wrap(goal - this.angle)));
    this.body[0] = offset(this.head, this.angle, speed * dt);
    for (let i = 1; i < this.body.length; i++) {
      const a = this.body[i - 1],
        b = this.body[i];
      const d = gap(a, b);
      if (d <= this.spacing) continue;
      b.x = a.x + ((b.x - a.x) * this.spacing) / d;
      b.z = a.z + ((b.z - a.z) * this.spacing) / d;
    }
  }
}

type Spark = Point & { skin: number; life: number };
export class Game {
  player = new Snake({ x: 0, z: 0 }, 1.25, 0, 100);
  rivals: Snake[] = [];
  food: (Point & { skin: number })[] = [];
  sparks: Spark[] = [];
  phase: Phase = 'pick';
  clock = seconds;
  elapsed = 0;
  finale = 0;
  paused = false;
  heading = this.player.angle;
  get won() {
    return this.player.score >= target;
  }
  get zoom() {
    return 1 + (this.player.size - 0.38) * 1.42;
  }
  start(skin: number) {
    this.player = new Snake({ x: 0, z: 0 }, 1.25, skin, 100);
    this.heading = this.player.angle;
    this.phase = 'hunt';
    this.paused = false;
    this.clock = seconds;
    this.elapsed = this.finale = 0;
    this.rivals = Array.from({ length: 16 }, (_, i) => this.rival(i, true));
    this.food = Array.from({ length: 360 }, (_, i) => this.snack(i));
    this.sparks = [];
  }
  private snack(i: number) {
    const p = offset(
      this.player.head,
      Math.random() * Math.PI * 2,
      this.zoom * Math.sqrt(Math.random()) * 17,
    );
    return { ...p, skin: i % looks.length };
  }
  private rival(i: number, first = false) {
    const angle = i * 2.4 + (first ? 0.88 : this.elapsed);
    const distance = first ? 4 + i * 0.83 : 9 + Math.random() * 7;
    const pos = offset(this.player.head, angle, distance * this.zoom);
    const strength = i % 4 === 3 ? 1.45 : 0.34 + 0.09 * (i % 6);
    return new Snake(
      pos,
      angle + 1.8,
      (this.player.skin + 1 + (i % 5)) % 6,
      Math.ceil(strength * this.player.score),
    );
  }
  private nearby(s: Snake) {
    // A long tail or a trail of food may still be within reach after
    // the far end leaves the camera.
    return s.body.some((p) => gap(p, this.player.head) < 10 * this.zoom);
  }
  private contact(a: Snake, b: Snake) {
    const kind = b.relationTo(a);
    if (a.stopped || (kind !== 'food' && kind !== 'edible')) return;
    const index = b.pieceAt(a);
    if (index < 0) {
      if (b.attacker === a.identity) b.attacker = undefined;
      return;
    }
    if (b.attacker === a.identity) return;
    // A head reached after a tail bite is a new contact, even during recovery.
    if (b.grace && (index !== 0 || b === this.player)) return;
    const hit = b.body[index];
    // In this study a direct hit on the player leaves a short, steerable
    // snake. Keep the full timer to measure a representative round.
    const piece = b.stopped;
    if (!b.bite(index, b === this.player)) return;
    if (b === this.player) b.attacker = a.identity;
    if (b === this.player && index === 0) {
      b.grace = 1.5;
      this.heading = a.angle + Math.PI / 2;
    }
    a.feed(piece ? 8 : index === 0 ? 40 : 10);
    this.sparks.push({ ...hit, skin: b.skin, life: 0.38 });
  }
  step(dt: number, reduced = false) {
    if (this.paused) return;
    if (this.phase === 'clash') {
      this.finale += dt;
      if (this.finale >= (reduced ? 1 : 3.25)) this.phase = 'result';
      return;
    }
    if (this.phase !== 'hunt') return;
    this.clock = Math.max(0, this.clock - dt);
    if (this.clock === 0) {
      this.phase = 'clash';
      return;
    }
    this.elapsed += dt;
    const me = this.player;
    me.move(dt, this.heading, 3.4 * this.zoom);
    for (const s of this.sparks) s.life -= dt;
    this.sparks = this.sparks.filter((s) => s.life > 0);
    this.rivals.forEach((r, i) => {
      const d = gap(r.head, me.head) / this.zoom;
      const hunt = r.relationTo(me) === 'danger' && d < 7 && (i + this.elapsed) % 9 < 2.2;
      const goal =
        hunt || d > 11
          ? facing(r.head, me.head)
          : r.angle + dt * 1.38 * Math.sin(i * 8 + this.elapsed * 0.89);
      r.move(dt, goal, (hunt ? 2.86 : 1.84) * this.zoom);
      this.contact(me, r);
      if (r.body.length) this.contact(r, me);
      if (!r.body.length || (d > 18 && !this.nearby(r))) this.rivals[i] = this.rival(i);
    });
    this.food.forEach((p, i) => {
      const d = gap(p, me.head);
      if (d < me.size * 1.8) {
        me.feed(3);
        this.sparks.push({ ...p, life: 0.25 });
      } else if (d < 18 * this.zoom) {
        const eater = this.rivals.find((r) => !r.stopped && gap(p, r.head) < r.size);
        if (!eater) return;
        eater.feed(2);
      }
      this.food[i] = this.snack(i);
    });
    // Replace distant rivals with ordinary prey when the local view empties.
    if (
      !this.rivals.some(
        (r) => r.relationTo(me) === 'edible' && gap(me.head, r.head) < 6 * this.zoom,
      )
    ) {
      const i = this.rivals.findIndex((r, i) => i % 4 !== 3 && !this.nearby(r));
      if (i >= 0) {
        this.rivals[i] = new Snake(
          offset(me.head, me.angle + 0.68, 5 * this.zoom),
          me.angle + 2.4,
          (me.skin + 1 + (i % 5)) % 6,
          Math.ceil(0.61 * me.score),
        );
      }
    }
  }
}
