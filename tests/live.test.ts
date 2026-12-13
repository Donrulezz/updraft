import { describe, expect, it } from "vitest";
import type { Entry } from "../src/board";
import { helloMessage, newEntryRank, parseMessage, runMessage, type RunMessage } from "../src/live";

function entry(name: string, score: number, at: number): Entry {
  return { name, score, rings: 0, combo: 0, cloudNines: 0, at, toggles: "" };
}

const snapshot: RunMessage = runMessage({
  phase: "play",
  course: "2026-12-13",
  score: 4200,
  combo: 5,
  bestCombo: 7,
  secondsLeft: 31.5,
  cloudNine: false,
});

describe("live messages", () => {
  it("builds versioned messages", () => {
    expect(snapshot).toEqual({
      v: 1,
      type: "run",
      phase: "play",
      course: "2026-12-13",
      score: 4200,
      combo: 5,
      bestCombo: 7,
      secondsLeft: 31.5,
      cloudNine: false,
    });
    expect(helloMessage()).toEqual({ v: 1, type: "hello" });
  });

  it("round-trips through structured clone, as BroadcastChannel sends them", () => {
    expect(parseMessage(structuredClone(snapshot))).toEqual(snapshot);
    expect(parseMessage(structuredClone(helloMessage()))).toEqual(helloMessage());
  });

  it("accepts every phase", () => {
    for (const phase of ["idle", "countdown", "play", "done"] as const) {
      expect(parseMessage({ ...snapshot, phase })).toEqual({ ...snapshot, phase });
    }
  });

  it("drops extra fields", () => {
    expect(parseMessage({ ...snapshot, extra: "x" })).toEqual(snapshot);
  });

  it("rejects malformed messages and other versions", () => {
    expect(parseMessage(null)).toBeNull();
    expect(parseMessage("run")).toBeNull();
    expect(parseMessage({ type: "run" })).toBeNull();
    expect(parseMessage({ ...snapshot, v: 2 })).toBeNull();
    expect(parseMessage({ ...snapshot, type: "other" })).toBeNull();
    expect(parseMessage({ ...snapshot, phase: "paused" })).toBeNull();
    expect(parseMessage({ ...snapshot, score: "4200" })).toBeNull();
    expect(parseMessage({ ...snapshot, score: NaN })).toBeNull();
    expect(parseMessage({ ...snapshot, secondsLeft: Infinity })).toBeNull();
    expect(parseMessage({ ...snapshot, cloudNine: 1 })).toBeNull();
    expect(parseMessage({ ...snapshot, course: undefined })).toBeNull();
  });
});

describe("board diff", () => {
  const a = entry("AAA", 9000, 1);
  const b = entry("BBB", 7000, 2);
  const c = entry("CCC", 5000, 3);

  it("finds nothing when the board did not change", () => {
    expect(newEntryRank([a, b], [a, b])).toBe(-1);
    // A fresh copy from localStorage is not a new entry.
    expect(newEntryRank([a, b], structuredClone([a, b]))).toBe(-1);
  });

  it("finds the rank of an entry that landed", () => {
    expect(newEntryRank([a, c], [a, b, c])).toBe(1);
    expect(newEntryRank([b, c], [a, b, c])).toBe(0);
    expect(newEntryRank([a, b], [a, b, c])).toBe(2);
    expect(newEntryRank([], [a])).toBe(0);
  });

  it("finds the new entry when it pushes the 10th place off the board", () => {
    const full = Array.from({ length: 10 }, (_, i) => entry("PPP", 10000 - i * 100, i));
    const landed = entry("NEW", 9550, 99);
    const next = [...full.slice(0, 5), landed, ...full.slice(5, 9)];
    expect(newEntryRank(full, next)).toBe(5);
  });

  it("tells apart two entries with the same name and score", () => {
    const again = entry("AAA", 9000, 50);
    expect(newEntryRank([a], [a, again])).toBe(1);
  });

  it("ignores a clear and entries that only dropped off", () => {
    expect(newEntryRank([a, b, c], [])).toBe(-1);
    expect(newEntryRank([a, b, c], [a, b])).toBe(-1);
  });

  it("picks the best-ranked entry when several landed at once", () => {
    expect(newEntryRank([b], [a, b, c])).toBe(0);
  });
});
