import { describe, expect, it } from "vitest";
import { autopilotHold, Course, Run, simulate, TICK_RATE } from "../src/sim";

const SECONDS = 60;
const TICKS = SECONDS * TICK_RATE;

function autopilotRun(seed: number): Run {
  const run = new Run(seed, TICKS);
  while (!run.finished) run.step(autopilotHold(run));
  return run;
}

describe("course", () => {
  it("is the same for the same seed and different for another", () => {
    const a = new Course(42).between(0, 20000).map((f) => `${f.kind}:${Math.round(f.x)}`);
    const b = new Course(42).between(0, 20000).map((f) => `${f.kind}:${Math.round(f.x)}`);
    const c = new Course(43).between(0, 20000).map((f) => `${f.kind}:${Math.round(f.x)}`);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("keeps rings inside the playable band", () => {
    for (const seed of [1, 2, 3, 99, 2026]) {
      for (const f of new Course(seed).between(0, 60000)) {
        if (f.kind === "ring") {
          expect(f.y).toBeGreaterThan(120);
          expect(f.y).toBeLessThan(880);
        }
      }
    }
  });
});

describe("run", () => {
  it("replays exactly from recorded button toggles (ghosts and score checks)", () => {
    const live = autopilotRun(7);
    const replay = simulate(7, TICKS, live.toggles);
    expect(replay.score).toEqual(live.score);
    expect(replay.x).toBe(live.x);
  });

  it("rewards play: the autopilot beats doing nothing and holding forever", () => {
    for (const seed of [1, 5, 2026]) {
      const pilot = autopilotRun(seed).score.total;
      const idle = simulate(seed, TICKS, []).score.total;
      const hold = simulate(seed, TICKS, [0]).score.total;
      expect(pilot).toBeGreaterThan(idle * 1.5);
      expect(pilot).toBeGreaterThan(hold * 1.5);
    }
  });

  it("lets a decent player reach Cloud Nine at least once", () => {
    let reached = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) if (autopilotRun(seed).score.cloudNines > 0) reached++;
    expect(reached).toBeGreaterThanOrEqual(6);
  });
});
