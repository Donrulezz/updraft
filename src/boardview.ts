// Second-screen live leaderboard for the booth: open the game with ?view=board
// in another window on the same computer and put that window on the second
// monitor. It needs no network. Board changes arrive through the storage event
// (and a slow re-read as a safety net), the run in progress through the
// "updraft" BroadcastChannel that the game window posts to.

import { boardKey, courseLabel, loadBoard, todayKey, type Entry } from "./board";
import { NINE_PINK, RING_GOLD } from "./effects";
import { clockText, fmt, panel, rankTitle, text, uiTransform } from "./hud";
import { helloMessage, newEntryRank, openChannel, parseMessage, type RunMessage } from "./live";
import { drawSky, makeView } from "./render";

const HIGHLIGHT_SECONDS = 10; // the new row glows this long
const BANNER_SECONDS = 3.5; // the "NEW #n" banner shows this long
const STALE_SECONDS = 5; // no message for this long: the game window is closed or hidden
const RELOAD_SECONDS = 5; // re-read the board even if no storage event came

const DIM = "rgba(255,255,255,0.75)";

export function startBoardView(canvas: HTMLCanvasElement, startCourse: string | null): void {
  document.title = "Updraft · today's top 10";
  canvas.setAttribute("aria-label", "Updraft leaderboard: today's top 10 and the run in progress.");
  canvas.style.cursor = "none";

  let time = 0;
  let course = startCourse || todayKey();
  let board: Entry[] = loadBoard(course);
  let live: RunMessage | null = null; // latest snapshot from the game window
  let lastFinal: RunMessage | null = null; // the last finished run
  let heardAt = -Infinity;
  let highlight = -1;
  let highlightAt = -Infinity;
  let reloadAt = RELOAD_SECONDS;

  function setCourse(next: string): void {
    if (next === course) return;
    course = next;
    board = loadBoard(course);
    highlight = -1;
    lastFinal = null;
  }

  function refresh(): void {
    const next = loadBoard(course);
    const rank = newEntryRank(board, next);
    if (rank >= 0) {
      highlight = rank;
      highlightAt = time;
    } else if (!next.length) {
      highlight = -1; // staff cleared the board
    }
    board = next;
  }

  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === boardKey(course)) refresh();
  });

  const channel = openChannel();
  channel?.addEventListener("message", (e: MessageEvent) => {
    const m = parseMessage(e.data);
    if (!m || m.type !== "run") return;
    heardAt = time;
    setCourse(m.course); // follow the game, also when it plays a ?seed= course
    live = m;
    if (m.phase === "done") lastFinal = m;
  });
  channel?.postMessage(helloMessage()); // ask the game window for the current run

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyF" && !e.repeat) toggleFullscreen();
  });
  canvas.addEventListener("dblclick", toggleFullscreen);

  function update(dt: number): void {
    time += dt;
    if (time >= reloadAt) {
      reloadAt = time + RELOAD_SECONDS;
      // Until the game window speaks up, follow the calendar (midnight rollover).
      if (heardAt === -Infinity) setCourse(startCourse || todayKey());
      refresh();
    }
    if (highlight >= 0 && time - highlightAt > HIGHLIGHT_SECONDS) highlight = -1;
  }

  function render(): void {
    const view = makeView(canvas);
    const connected = time - heardAt < STALE_SECONDS;
    const run = connected ? live : null;
    drawSky(view, time * 40, run?.phase === "play" && run.cloudNine);
    uiTransform(view);
    const ctx = view.ctx;
    drawTopTen(ctx, board, highlight, time, courseLabel(course));
    drawLivePanel(ctx, run, lastFinal, time);
    text(ctx, connected ? "live from the game window" : "waiting for the game window", 1300, 832, 20, DIM, "center", 600);

    const bannerAge = time - highlightAt;
    const entry = board[highlight];
    if (entry && bannerAge < BANNER_SECONDS) {
      // Over the half of the list that does not hold the new row, so it stays visible.
      const top = highlight <= 4 ? 570 : 190;
      ctx.globalAlpha = Math.min(1, bannerAge * 4, (BANNER_SECONDS - bannerAge) * 2);
      panel(ctx, 250, top, 1100, 220, 0.85);
      text(ctx, `NEW #${highlight + 1} TODAY!`, 800, top + 95, 80, NINE_PINK);
      text(ctx, `${entry.name}   ${fmt(entry.score)}`, 800, top + 175, 56, "#ffffff");
      ctx.globalAlpha = 1;
    }
  }

  let last = performance.now();
  function frame(now: number): void {
    update(Math.min(0.1, (now - last) / 1000));
    last = now;
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

/** The top 10, sized to be read from across the booth. */
function drawTopTen(ctx: CanvasRenderingContext2D, board: Entry[], highlight: number, time: number, course: string): void {
  panel(ctx, 50, 40, 960, 820, 0.6);
  text(ctx, "TODAY'S TOP 10", 530, 122, 64, RING_GOLD);
  text(ctx, `course: ${course}`, 530, 162, 26, DIM, "center", 600);
  if (!board.length) {
    text(ctx, "No scores yet.", 530, 430, 48, "#ffffff", "center", 700);
    text(ctx, "Be the first pilot!", 530, 500, 40, "#ffffff", "center", 600);
  }
  board.slice(0, 10).forEach((e, i) => {
    const y = 238 + i * 62;
    const hi = i === highlight;
    if (hi) {
      ctx.fillStyle = `rgba(255,122,217,${0.3 + 0.12 * Math.sin(time * 6)})`;
      ctx.beginPath();
      ctx.roundRect(80, y - 48, 900, 62, 16);
      ctx.fill();
    }
    text(ctx, `${i + 1}.`, 170, y, 44, "rgba(255,255,255,0.8)", "right", 700);
    text(ctx, e.name, 200, y, 50, hi ? NINE_PINK : "#ffffff", "left");
    text(ctx, `x${e.combo}`, 700, y, 32, "rgba(255,255,255,0.7)", "right", 600);
    text(ctx, fmt(e.score), 960, y, 50, "#ffffff", "right");
  });
}

/** The run in progress, its final score, or a call for the next pilot. */
function drawLivePanel(ctx: CanvasRenderingContext2D, run: RunMessage | null, lastFinal: RunMessage | null, time: number): void {
  const cx = 1300;
  panel(ctx, 1050, 40, 500, 820, 0.6);

  if (run && (run.phase === "countdown" || run.phase === "play")) {
    text(ctx, "NOW FLYING", cx, 122, 52, RING_GOLD);
    text(ctx, fmt(run.score), cx, 300, 130, "#ffffff");
    if (run.combo >= 2) text(ctx, `combo x${run.combo}`, cx, 380, 52, RING_GOLD);
    // Cloud Nine meter, as on the in-run HUD.
    const filled = run.cloudNine ? 9 : run.combo % 9;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(cx + (i - 4) * 46, 450, 16, 0, Math.PI * 2);
      ctx.fillStyle = i < filled ? (run.cloudNine ? NINE_PINK : RING_GOLD) : "rgba(255,255,255,0.2)";
      ctx.fill();
    }
    if (run.cloudNine) text(ctx, "CLOUD NINE!", cx, 530, 52, NINE_PINK);
    const urgent = run.phase === "play" && run.secondsLeft <= 10;
    text(ctx, run.phase === "countdown" ? "get ready…" : clockText(run.secondsLeft), cx, 680, 90, urgent ? "#ff8a8a" : "#ffffff");
    return;
  }

  if (run && run.phase === "done") {
    text(ctx, "FINAL SCORE", cx, 122, 52, RING_GOLD);
    text(ctx, fmt(run.score), cx, 300, 130, "#ffffff");
    text(ctx, rankTitle(run.score).toUpperCase(), cx, 390, 44, NINE_PINK);
    text(ctx, `best combo x${run.bestCombo}`, cx, 460, 40, "#ffffff", "center", 700);
    return;
  }

  text(ctx, "NEXT PILOT?", cx, 122, 52, RING_GOLD);
  ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 4);
  text(ctx, "PRESS & HOLD", cx, 290, 64, "#ffffff");
  ctx.globalAlpha = 1;
  text(ctx, "on the game screen", cx, 340, 32, DIM, "center", 600);
  if (lastFinal) {
    text(ctx, "LAST RUN", cx, 520, 40, RING_GOLD);
    text(ctx, fmt(lastFinal.score), cx, 620, 96, "#ffffff");
    text(ctx, rankTitle(lastFinal.score).toUpperCase(), cx, 680, 34, NINE_PINK);
  }
}
