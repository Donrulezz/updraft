// Messages between the game window and the second-screen board window, and
// the board diff that picks what to highlight. Pure apart from openChannel(),
// so it is tested directly. Both windows run on the same computer and nothing
// leaves it: live run updates go over a BroadcastChannel, board changes over
// the storage event.

import type { Entry } from "./board";

const CHANNEL = "updraft";
const VERSION = 1;

/** idle = attract demo, done = the run is over and its score is final. */
export type LivePhase = "idle" | "countdown" | "play" | "done";
const PHASES: readonly LivePhase[] = ["idle", "countdown", "play", "done"];

/** Game -> board: a snapshot of the current run. */
export interface RunMessage {
  v: typeof VERSION;
  type: "run";
  phase: LivePhase;
  course: string;
  score: number;
  combo: number;
  bestCombo: number;
  secondsLeft: number;
  cloudNine: boolean;
}

/** Board -> game: "I just opened, send me the current run". */
interface HelloMessage {
  v: typeof VERSION;
  type: "hello";
}

type LiveMessage = RunMessage | HelloMessage;

export function runMessage(fields: Omit<RunMessage, "v" | "type">): RunMessage {
  return { v: VERSION, type: "run", ...fields };
}

export function helloMessage(): HelloMessage {
  return { v: VERSION, type: "hello" };
}

/** The channel both windows share, or null where BroadcastChannel is missing. */
export function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL) : null;
  } catch {
    return null; // opaque origins in some browsers refuse it
  }
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Checks an incoming message; returns null for anything malformed or from another version. */
export function parseMessage(data: unknown): LiveMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const m = data as Record<string, unknown>;
  if (m.v !== VERSION) return null;
  if (m.type === "hello") return helloMessage();
  if (m.type !== "run") return null;
  if (!PHASES.includes(m.phase as LivePhase) || typeof m.course !== "string") return null;
  if (!isNum(m.score) || !isNum(m.combo) || !isNum(m.bestCombo) || !isNum(m.secondsLeft)) return null;
  if (typeof m.cloudNine !== "boolean") return null;
  return runMessage({
    phase: m.phase as LivePhase,
    course: m.course,
    score: m.score,
    combo: m.combo,
    bestCombo: m.bestCombo,
    secondsLeft: m.secondsLeft,
    cloudNine: m.cloudNine,
  });
}

// An entry is stored once, with its final name, so these fields identify it.
const entryId = (e: Entry) => `${e.at}|${e.score}|${e.name}`;

/**
 * Compares two versions of a board and returns the 0-based rank of the entry
 * that just landed on it, or -1 if none did (no change, a clear, or entries
 * only dropping off the bottom). If several landed at once, the best-ranked wins.
 */
export function newEntryRank(prev: readonly Entry[], next: readonly Entry[]): number {
  const seen = new Set(prev.map(entryId));
  return next.findIndex((e) => !seen.has(entryId(e)));
}
