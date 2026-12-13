// Booth leaderboard, kept in the browser's localStorage, one board per course.
// Each entry stores its button toggles, so the leader's run can fly as a ghost
// and every score can be re-checked by replaying it.

export interface Entry {
  name: string;
  score: number;
  rings: number;
  combo: number;
  cloudNines: number;
  at: number;
  toggles: string;
}

const BOARD_SIZE = 10;
/** The localStorage key of a course's board (the board window watches it). */
export const boardKey = (course: string) => `updraft.v1.board.${course}`;

export function loadBoard(course: string): Entry[] {
  try {
    const raw = localStorage.getItem(boardKey(course));
    const list = raw ? (JSON.parse(raw) as Entry[]) : [];
    return Array.isArray(list) ? list.filter((e) => typeof e.score === "number").slice(0, BOARD_SIZE) : [];
  } catch {
    return [];
  }
}

export function qualifies(board: Entry[], score: number): boolean {
  return score > 0 && (board.length < BOARD_SIZE || score > board[board.length - 1].score);
}

/** Inserts the entry and returns its 0-based rank, or -1 if it did not place. */
export function addEntry(course: string, entry: Entry): number {
  const board = loadBoard(course);
  board.push(entry);
  board.sort((a, b) => b.score - a.score || a.at - b.at);
  const kept = board.slice(0, BOARD_SIZE);
  try {
    localStorage.setItem(boardKey(course), JSON.stringify(kept));
  } catch {
    // Storage full or blocked: the run still counts on screen.
  }
  return kept.indexOf(entry);
}

export function clearBoard(course: string): void {
  try {
    localStorage.removeItem(boardKey(course));
  } catch {
    // Storage blocked: nothing was saved, so there is nothing to clear.
  }
}

/** Today's course key in local time, e.g. "2026-12-13": the daily course. */
export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "2026-12-13" -> "Dec 13"; any other course key is shown as it is. */
export function courseLabel(key: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return key;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Delta-encodes toggle ticks in base 36: [12, 40, 41] -> "c,s,1". */
export function encodeToggles(toggles: readonly number[]): string {
  let prev = 0;
  return toggles
    .map((t) => {
      const d = t - prev;
      prev = t;
      return d.toString(36);
    })
    .join(",");
}

export function decodeToggles(text: string): number[] {
  if (!text) return [];
  let t = 0;
  return text.split(",").map((part) => (t += parseInt(part, 36)));
}
