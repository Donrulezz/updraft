// Booth endurance: hundreds of back-to-back runs through the same objects the
// game window keeps alive (one Effects, one board), checking that nothing grows
// from run to run and that each player starts from a clean slate.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addEntry, boardKey, decodeToggles, encodeToggles, loadBoard, qualifies, type Entry } from "../src/board";
import { Effects } from "../src/effects";
import { clockText } from "../src/hud";
import { autopilotHold, DT, Run, simulate, TICK_RATE, type GameEvent } from "../src/sim";

const RUNS = 300;
const RUN_SECONDS = 60;
const TOTAL_TICKS = RUN_SECONDS * TICK_RATE;
const FRAME = 1 / 60;
const FINISH_SECONDS = 1.8; // main.ts keeps drawing the glider for 1.8 s after a run
const COURSE = "endurance";

// Hard caps at about 3x the peak seen over 300 runs (107 particles, 8 popups,
// 3 fades). A leak blows through them within a few runs.
const MAX_PARTICLES = 300;
const MAX_POPUPS = 30;
const MAX_FADES = 15;
const MAX_TRAIL = 42; // Effects.update keeps exactly this many trail points

/** In-memory localStorage: the test runs in Node, where there is none. */
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

beforeAll(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterAll(() => {
  vi.unstubAllGlobals();
});

interface Peak {
  particles: number;
  popups: number;
  fades: number;
  trail: number;
}

/** One booth run, driven the way main.ts drives it: an accumulator steps the
 * 120 Hz simulation inside 60 Hz frames, then the frame's events go to fx. */
function playRun(seed: number, fx: Effects, peak: Peak): Run {
  const run = new Run(seed, TOTAL_TICKS);
  const events: GameEvent[] = [];
  let acc = 0;
  const frame = (step: boolean) => {
    if (step) {
      acc += FRAME;
      let steps = 0;
      while (acc >= DT && steps < 30) {
        run.step(autopilotHold(run), events);
        acc -= DT;
        steps++;
      }
    }
    for (const e of events) fx.onEvent(e, run);
    events.length = 0;
    fx.update(FRAME, run);
    peak.particles = Math.max(peak.particles, fx.particles.length);
    peak.popups = Math.max(peak.popups, fx.popups.length);
    peak.fades = Math.max(peak.fades, fx.fades.length);
    peak.trail = Math.max(peak.trail, fx.trail.length);
  };
  while (!run.finished) frame(true);
  for (let t = 0; t < FINISH_SECONDS; t += FRAME) frame(false);
  return run;
}

describe("booth endurance", () => {
  it(`stays bounded and resets cleanly over ${RUNS} consecutive runs`, () => {
    const fx = new Effects();
    const peak: Peak = { particles: 0, popups: 0, fades: 0, trail: 0 };
    let boardChecks = 0;

    for (let i = 0; i < RUNS; i++) {
      const seed = 1000 + i * 7919;
      fx.reset(); // startCountdown() does this before every player
      expect(fx.particles).toHaveLength(0);
      expect(fx.popups).toHaveLength(0);
      expect(fx.fades).toHaveLength(0);
      expect(fx.trail).toHaveLength(0);
      expect(fx.shake).toBe(0);
      expect(fx.flash).toBe(0);
      expect(fx.bannerLife).toBe(0);

      const run = playRun(seed, fx, peak);
      expect(run.tick).toBe(TOTAL_TICKS);
      expect(run.score.total).toBeGreaterThan(0);

      // The stored replay decodes to exactly the recorded toggles.
      const encoded = encodeToggles(run.toggles);
      expect(decodeToggles(encoded)).toEqual(run.toggles);

      // finishRun() + saveInitials(): a qualifying score is re-checked by
      // replaying its stored inputs, then goes on the board.
      const board = loadBoard(COURSE);
      if (qualifies(board, run.score.total)) {
        const check = simulate(seed, TOTAL_TICKS, decodeToggles(encoded));
        expect(check.score).toEqual(run.score);
        expect(check.x).toBe(run.x);
        const entry: Entry = {
          name: "AAA",
          score: run.score.total,
          rings: run.score.rings,
          combo: run.score.bestCombo,
          cloudNines: run.score.cloudNines,
          at: i,
          toggles: encoded,
        };
        addEntry(COURSE, entry);
        boardChecks++;
      }
      const after = loadBoard(COURSE);
      expect(after.length).toBeLessThanOrEqual(10);
      const stored = JSON.parse(localStorage.getItem(boardKey(COURSE)) ?? "[]") as unknown[];
      expect(stored.length).toBeLessThanOrEqual(10);
    }

    // Caps checked once at the end with the peak over all runs, so a failure
    // names the worst value instead of stopping at the first bad frame.
    expect(peak.particles).toBeLessThan(MAX_PARTICLES);
    expect(peak.popups).toBeLessThan(MAX_POPUPS);
    expect(peak.fades).toBeLessThan(MAX_FADES);
    expect(peak.trail).toBeLessThanOrEqual(MAX_TRAIL);
    expect(loadBoard(COURSE)).toHaveLength(10);
    expect(boardChecks).toBeGreaterThanOrEqual(10);

    fx.reset();
    expect(fx.particles.length + fx.popups.length + fx.fades.length + fx.trail.length).toBe(0);
  }, 30_000);

  it("reset() clears effects that are still on screen", () => {
    const fx = new Effects();
    fx.particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 9, max: 9, size: 1, color: "#fff" });
    fx.popups.push({ x: 0, y: 0, text: "+1", life: 9, max: 9, size: 1, color: "#fff" });
    fx.fades.push({ x: 0, y: 0, life: 9, good: true });
    fx.trail.push({ x: 0, y: 0 });
    fx.shake = fx.flash = fx.bannerLife = 9;
    fx.reset();
    expect([fx.particles.length, fx.popups.length, fx.fades.length, fx.trail.length]).toEqual([0, 0, 0, 0]);
    expect([fx.shake, fx.flash, fx.bannerLife]).toEqual([0, 0, 0]);
  });
});

describe("clock", () => {
  it("rounds the time left up to whole seconds before splitting it", () => {
    expect(clockText(60)).toBe("1:00");
    expect(clockText(59.5)).toBe("1:00");
    expect(clockText(59)).toBe("0:59");
    expect(clockText(10.2)).toBe("0:11");
    expect(clockText(1)).toBe("0:01");
    expect(clockText(0.5)).toBe("0:01");
    expect(clockText(0)).toBe("0:00");
  });
});
