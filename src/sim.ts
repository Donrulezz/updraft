// Deterministic game simulation. No rendering, no DOM, no clocks: the same
// seed plus the same input ticks always gives the same run. That is what makes
// the daily course fair and lets a ghost replay today's best run exactly.

import { hash2, mulberry32, range } from "./rng";

export const TICK_RATE = 120; // simulation steps per second
export const DT = 1 / TICK_RATE;
export const WORLD_H = 1000; // virtual world height; the screen shows all of it
export const CEILING = 70;
export const FLOOR = 930;
const CHUNK_W = 2400;

const GRAVITY = 1500;
const LIFT = 2900; // upward acceleration while the button is held
const THERMAL_LIFT = 2100;
const MAX_VY = 1100;
const BASE_VX = 430;
const MIN_VX = 330;
const MAX_VX = 980;
const DIVE_GAIN = 0.55; // how much falling speed turns into forward speed
const CLIMB_COST = 0.16;
const DRAG = 0.22; // pulls speed back toward BASE_VX
export const RING_RADIUS = 62;
const SHARD_RADIUS = 30;
const PLAYER_RADIUS = 16;
const CLOUD_NINE_SECONDS = 4.5;
const STUN_SECONDS = 0.8;

export type Ring = { kind: "ring"; x: number; y: number; taken: boolean; missed: boolean };
export type Shard = { kind: "shard"; x: number; y: number; taken: boolean };
export type Thermal = { kind: "thermal"; x: number; w: number; top: number };
export type Storm = { kind: "storm"; x: number; y: number; r: number };
export type Feature = Ring | Shard | Thermal | Storm;

export type GameEvent =
  | { type: "ring"; combo: number; points: number; x: number; y: number }
  | { type: "shard"; points: number; x: number; y: number }
  | { type: "miss"; x: number; y: number }
  | { type: "storm"; x: number; y: number }
  | { type: "floor" }
  | { type: "ceiling" }
  | { type: "cloudNine" }
  | { type: "cloudNineEnd" };

export interface Score {
  total: number;
  rings: number;
  shards: number;
  distance: number;
  bestCombo: number;
  cloudNines: number;
  stormHits: number;
}

/** Lazily generated course for one seed. Chunks are independent, so any
 * chunk can be rebuilt from (seed, index) alone. */
export class Course {
  private chunks = new Map<number, Feature[]>();
  constructor(readonly seed: number) {}

  chunk(index: number): Feature[] {
    let features = this.chunks.get(index);
    if (!features) {
      features = buildChunk(this.seed, index);
      this.chunks.set(index, features);
    }
    return features;
  }

  /** Features whose x lies in [x0, x1]. */
  between(x0: number, x1: number): Feature[] {
    const out: Feature[] = [];
    const first = Math.max(0, Math.floor(x0 / CHUNK_W));
    const last = Math.floor(x1 / CHUNK_W);
    for (let i = first; i <= last; i++) {
      for (const f of this.chunk(i)) {
        const right = f.kind === "thermal" ? f.x + f.w : f.x;
        if (right >= x0 && f.x <= x1) out.push(f);
      }
    }
    return out;
  }
}

function buildChunk(seed: number, index: number): Feature[] {
  const rand = mulberry32(hash2(seed, index));
  const out: Feature[] = [];
  const start = index * CHUNK_W;
  if (index === 0) {
    // Gentle opening so every player gets a combo going.
    for (let i = 0; i < 4; i++) out.push(ring(900 + i * 330, 500 - i * 40));
    shardTrail(out, 520, 560, 6, 70, 0);
    return out;
  }
  const difficulty = Math.min(1, index / 14);
  let x = start + 150;
  const end = start + CHUNK_W - 150;
  while (x < end) {
    const pick = rand();
    if (pick < 0.3) x = diveValley(out, rand, x, difficulty);
    else if (pick < 0.52) x = thermalTower(out, rand, x);
    else if (pick < 0.52 + 0.18 + difficulty * 0.12) x = stormGate(out, rand, x, difficulty);
    else x = ringArc(out, rand, x, difficulty);
    x += range(rand, 160, 320) * (1 - difficulty * 0.35);
  }
  return out;
}

const ring = (x: number, y: number): Ring => ({ kind: "ring", x, y, taken: false, missed: false });
const shard = (x: number, y: number): Shard => ({ kind: "shard", x, y, taken: false });

function shardTrail(out: Feature[], x: number, y: number, count: number, gap: number, slope: number) {
  for (let i = 0; i < count; i++) out.push(shard(x + i * gap, y + i * slope));
}

/** Rings that fall away and climb back: rewards diving for speed. */
function diveValley(out: Feature[], rand: () => number, x: number, d: number): number {
  const top = range(rand, 220, 380);
  const depth = range(rand, 280, 420 + d * 120);
  const n = 5;
  const step = range(rand, 260, 320);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    out.push(ring(x + i * step, Math.min(820, top + depth * Math.sin(Math.PI * t))));
  }
  return x + (n - 1) * step;
}

/** A rising air column with rings stacked above it. */
function thermalTower(out: Feature[], rand: () => number, x: number): number {
  const w = range(rand, 220, 320);
  const top = range(rand, 160, 300);
  out.push({ kind: "thermal", x, w, top });
  shardTrail(out, x + 20, 820, 5, w / 5, -110);
  out.push(ring(x + w + 160, top + 40));
  out.push(ring(x + w + 450, top + 140));
  return x + w + 450;
}

/** Two storm cells with a ring in the gap between them. */
function stormGate(out: Feature[], rand: () => number, x: number, d: number): number {
  const gapY = range(rand, 280, 720);
  const gap = 250 - d * 50;
  const r = range(rand, 70, 95 + d * 25);
  out.push({ kind: "storm", x, y: gapY - gap / 2 - r, r });
  out.push({ kind: "storm", x: x + range(rand, -40, 40), y: gapY + gap / 2 + r, r });
  out.push(ring(x, gapY));
  shardTrail(out, x + 160, gapY, 4, 60, 0);
  return x + 400;
}

/** A gentle arc of rings with shards between them. */
function ringArc(out: Feature[], rand: () => number, x: number, d: number): number {
  const y0 = range(rand, 260, 740);
  const lift = range(rand, -260, 260);
  const n = 3 + Math.floor(rand() * 3);
  const step = range(rand, 280, 360) - d * 40;
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const y = clamp(y0 + lift * Math.sin(Math.PI * t), 180, 820);
    out.push(ring(x + i * step, y));
    if (i < n - 1) out.push(shard(x + i * step + step / 2, y));
  }
  return x + (n - 1) * step;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** One player's run. Call step() once per tick with whether the button is held. */
export class Run {
  readonly course: Course;
  tick = 0;
  x = 120;
  y = 500;
  vx = BASE_VX;
  vy = 0;
  holding = false;
  combo = 0;
  cloudNineLeft = 0;
  stunLeft = 0;
  readonly score: Score = { total: 0, rings: 0, shards: 0, distance: 0, bestCombo: 0, cloudNines: 0, stormHits: 0 };
  /** Ticks at which the button state changed (enough to replay the run). */
  readonly toggles: number[] = [];
  private distanceCarry = 0;

  constructor(seed: number, readonly totalTicks: number) {
    this.course = new Course(seed);
  }

  get finished(): boolean {
    return this.tick >= this.totalTicks;
  }

  get secondsLeft(): number {
    return Math.max(0, (this.totalTicks - this.tick) / TICK_RATE);
  }

  get inCloudNine(): boolean {
    return this.cloudNineLeft > 0;
  }

  step(hold: boolean, events?: GameEvent[]): void {
    if (this.finished) return;
    if (hold !== this.holding) {
      this.toggles.push(this.tick);
      this.holding = hold;
    }
    const emit = (e: GameEvent) => events?.push(e);
    const prevX = this.x;

    // Vertical forces.
    let ay = GRAVITY;
    if (hold && this.stunLeft <= 0) ay -= LIFT;
    if (this.inThermal()) ay -= THERMAL_LIFT;
    this.vy = clamp(this.vy + ay * DT, -MAX_VY, MAX_VY);

    // Forward speed: diving builds it, climbing spends it, drag settles it.
    if (this.vy > 0) this.vx += this.vy * DIVE_GAIN * DT;
    else this.vx += this.vy * CLIMB_COST * DT;
    this.vx += (BASE_VX - this.vx) * DRAG * DT;
    this.vx = clamp(this.vx, MIN_VX, MAX_VX);
    const boost = this.inCloudNine ? 1.35 : 1;

    this.x += this.vx * boost * DT;
    this.y += this.vy * DT;

    if (this.y < CEILING) {
      this.y = CEILING;
      if (this.vy < -300) emit({ type: "ceiling" });
      this.vy = Math.max(0, this.vy) + 60;
      this.vx *= 0.995;
    }
    if (this.y > FLOOR) {
      this.y = FLOOR;
      if (this.vy > 200) {
        emit({ type: "floor" });
        this.breakCombo();
      }
      this.vy = -260;
      this.vx = Math.max(MIN_VX, this.vx * 0.8);
    }

    this.collide(prevX, emit);

    // Distance points: 1 per 40 units, doubled in Cloud Nine.
    this.distanceCarry += ((this.x - prevX) / 40) * (this.inCloudNine ? 2 : 1);
    const whole = Math.floor(this.distanceCarry);
    if (whole > 0) {
      this.distanceCarry -= whole;
      this.score.distance += whole;
      this.score.total += whole;
    }

    if (this.cloudNineLeft > 0) {
      this.cloudNineLeft -= DT;
      if (this.cloudNineLeft <= 0) emit({ type: "cloudNineEnd" });
    }
    if (this.stunLeft > 0) this.stunLeft -= DT;
    this.tick++;
  }

  private inThermal(): boolean {
    for (const f of this.course.between(this.x - 400, this.x + 10)) {
      if (f.kind === "thermal" && this.x >= f.x && this.x <= f.x + f.w && this.y > f.top) return true;
    }
    return false;
  }

  private breakCombo(): void {
    this.combo = 0;
  }

  private collide(prevX: number, emit: (e: GameEvent) => void): void {
    const mult = this.inCloudNine ? 2 : 1;
    for (const f of this.course.between(prevX - 120, this.x + 120)) {
      if (f.kind === "ring" && !f.taken && !f.missed) {
        if (prevX <= f.x && this.x >= f.x) {
          // Crossed the ring's plane this tick: inside or outside?
          const t = (f.x - prevX) / Math.max(1e-6, this.x - prevX);
          const yAt = this.y - this.vy * DT * (1 - t);
          if (Math.abs(yAt - f.y) <= RING_RADIUS) {
            f.taken = true;
            this.combo++;
            this.score.rings++;
            this.score.bestCombo = Math.max(this.score.bestCombo, this.combo);
            const points = Math.round((100 + 25 * Math.min(this.combo, 20)) * mult);
            this.score.total += points;
            emit({ type: "ring", combo: this.combo, points, x: f.x, y: f.y });
            if (this.combo % 9 === 0) {
              this.cloudNineLeft = CLOUD_NINE_SECONDS;
              this.score.cloudNines++;
              emit({ type: "cloudNine" });
            }
          } else {
            f.missed = true;
            if (this.combo > 0) emit({ type: "miss", x: f.x, y: f.y });
            this.breakCombo();
          }
        }
      } else if (f.kind === "shard" && !f.taken) {
        if (Math.abs(f.x - this.x) < SHARD_RADIUS + PLAYER_RADIUS && Math.abs(f.y - this.y) < SHARD_RADIUS + PLAYER_RADIUS) {
          f.taken = true;
          const points = 15 * mult;
          this.score.shards++;
          this.score.total += points;
          emit({ type: "shard", points, x: f.x, y: f.y });
        }
      } else if (f.kind === "storm" && this.stunLeft <= 0 && !this.inCloudNine) {
        const dx = f.x - this.x;
        const dy = f.y - this.y;
        if (dx * dx + dy * dy < (f.r + PLAYER_RADIUS) ** 2) {
          this.stunLeft = STUN_SECONDS;
          this.vx = Math.max(MIN_VX, this.vx * 0.7);
          this.vy = dy > 0 ? -350 : 350;
          this.score.stormHits++;
          this.breakCombo();
          emit({ type: "storm", x: this.x, y: this.y });
        }
      }
    }
  }
}

/** Replays recorded toggles to rebuild a run (used for ghosts and checks). */
export class Replayer {
  private next = 0;
  private hold = false;
  constructor(private readonly toggles: readonly number[]) {}

  holdAt(tick: number): boolean {
    while (this.next < this.toggles.length && this.toggles[this.next] <= tick) {
      this.hold = !this.hold;
      this.next++;
    }
    return this.hold;
  }
}

export function simulate(seed: number, totalTicks: number, toggles: readonly number[]): Run {
  const run = new Run(seed, totalTicks);
  const replay = new Replayer(toggles);
  while (!run.finished) run.step(replay.holdAt(run.tick));
  return run;
}

/** Simple autopilot for the attract-mode demo: aims at the next ring. */
export function autopilotHold(run: Run): boolean {
  let target: Ring | undefined;
  for (const f of run.course.between(run.x + 20, run.x + 900)) {
    if (f.kind === "ring" && !f.taken && !f.missed && (!target || f.x < target.x)) target = f;
  }
  const aimY = target ? target.y : 500;
  const lead = run.y + run.vy * 0.28;
  // A small dead band keeps the demo glider from twitching every tick.
  let hold = run.holding ? lead > aimY - 10 : lead > aimY + 10;
  for (const f of run.course.between(run.x, run.x + 260)) {
    if (f.kind === "storm") {
      const willHit = Math.abs(f.y - lead) < f.r + 40;
      if (willHit) hold = f.y > run.y;
    }
  }
  return hold;
}
