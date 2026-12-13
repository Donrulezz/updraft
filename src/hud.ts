// Screen-space UI: the in-run HUD and the booth screens (title, countdown,
// results, initials, leaderboard). Laid out in a 1600x900 box that is scaled
// and centered on any screen. The board window (boardview.ts) shares the helpers.

import type { Entry } from "./board";
import { NINE_PINK, RING_GOLD } from "./effects";
import type { Run, Score } from "./sim";
import type { View } from "./render";

const UI_W = 1600;
const UI_H = 900;
const FONT = "'Segoe UI', system-ui, -apple-system, sans-serif";

export function uiTransform(view: View): void {
  const k = Math.min(view.w / UI_W, view.h / UI_H);
  view.ctx.setTransform(k, 0, 0, k, (view.w - UI_W * k) / 2, (view.h - UI_H * k) / 2);
}

export function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color = "#ffffff",
  align: CanvasTextAlign = "center",
  weight = 800,
): void {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(4, size * 0.14);
  ctx.strokeStyle = "rgba(8,24,60,0.55)";
  ctx.strokeText(value, x, y);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 0.55): void {
  ctx.fillStyle = `rgba(8,24,60,${alpha})`;
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 28);
  ctx.fill();
  ctx.stroke();
}

export const fmt = (n: number) => n.toLocaleString("en-US");

export function rankTitle(score: number): string {
  if (score >= 20000) return "Cloud Nine Ace";
  if (score >= 14000) return "Jetstream Pilot";
  if (score >= 9000) return "Gale Rider";
  if (score >= 5000) return "Gust Chaser";
  if (score >= 2000) return "Breeze Flyer";
  return "Paper Plane";
}

/** Time left as m:ss, rounded up to whole seconds first, so 59.5 s reads 1:00
 * and the clock shows 0:01 until the very end. */
export function clockText(left: number): string {
  const total = Math.max(0, Math.ceil(left));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- in-run HUD

export function drawHud(view: View, run: Run, time: number, banner: string, bannerLife: number): void {
  const ctx = view.ctx;
  uiTransform(view);
  text(ctx, fmt(run.score.total), 40, 78, 64, "#ffffff", "left");
  if (run.combo >= 2) text(ctx, `combo x${run.combo}`, 44, 120, 30, RING_GOLD, "left");

  const left = run.secondsLeft;
  const urgent = left <= 10;
  const timeText = clockText(left);
  const pulse = urgent ? 1 + 0.08 * Math.sin(time * 12) : 1;
  text(ctx, timeText, UI_W / 2, 84, 70 * pulse, urgent ? "#ff8a8a" : "#ffffff");

  // Cloud Nine meter: nine pips that fill with the combo.
  const filled = run.inCloudNine ? 9 : run.combo % 9;
  const x0 = UI_W - 40 - 9 * 34;
  text(ctx, run.inCloudNine ? "CLOUD NINE" : "9 IN A ROW = CLOUD NINE", UI_W - 40, 50, 22, run.inCloudNine ? NINE_PINK : "rgba(255,255,255,0.85)", "right", 700);
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.arc(x0 + i * 34 + 14, 78, 12, 0, Math.PI * 2);
    ctx.fillStyle = i < filled ? (run.inCloudNine ? NINE_PINK : RING_GOLD) : "rgba(255,255,255,0.2)";
    ctx.fill();
  }
  if (run.inCloudNine) {
    const frac = Math.max(0, run.cloudNineLeft / 4.5);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(x0, 100, 9 * 34 - 6, 8);
    ctx.fillStyle = NINE_PINK;
    ctx.fillRect(x0, 100, (9 * 34 - 6) * frac, 8);
  }

  if (bannerLife > 0) {
    ctx.globalAlpha = Math.min(1, bannerLife * 2);
    text(ctx, banner, UI_W / 2, 250, 64, NINE_PINK);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- screens

export function drawAttract(view: View, time: number, course: string, board: Entry[], muted: boolean): void {
  const ctx = view.ctx;
  uiTransform(view);
  ctx.fillStyle = "rgba(8,24,60,0.25)";
  ctx.fillRect(-2000, -2000, 6000, 6000);
  text(ctx, "UPDRAFT", 560, 250, 150, "#ffffff");
  text(ctx, "a one-button sky race", 560, 310, 34, "rgba(255,255,255,0.9)", "center", 600);

  const how: [string, string][] = [
    ["HOLD", "to rise"],
    ["LET GO", "to dive and build speed"],
    ["RINGS", "chain them for a combo"],
    ["9 IN A ROW", "Cloud Nine: double points"],
  ];
  how.forEach(([a, b], i) => {
    const y = 410 + i * 62;
    text(ctx, a, 330, y, 34, RING_GOLD, "right");
    text(ctx, b, 350, y, 30, "#ffffff", "left", 600);
  });

  const pulse = 0.65 + 0.35 * Math.sin(time * 4);
  ctx.globalAlpha = pulse;
  text(ctx, "PRESS & HOLD TO PLAY", 560, 740, 52, "#ffffff");
  ctx.globalAlpha = 1;
  text(ctx, `Today's course: ${course}  ·  60 seconds  ·  same course for everyone`, 560, 800, 22, "rgba(255,255,255,0.8)", "center", 600);
  text(ctx, muted ? "sound off (M)" : "sound on (M)", 40, 870, 18, "rgba(255,255,255,0.6)", "left", 600);
  if (view.h > view.w) text(ctx, "Best in landscape: rotate your phone", 800, 60, 44, "#ffffff", "center", 700);

  panel(ctx, 1080, 150, 440, 600);
  text(ctx, "TODAY'S TOP 10", 1300, 215, 36, RING_GOLD);
  if (!board.length) {
    text(ctx, "No scores yet.", 1300, 420, 30, "#ffffff", "center", 600);
    text(ctx, "Be the first pilot!", 1300, 470, 30, "#ffffff", "center", 600);
  }
  board.slice(0, 10).forEach((e, i) => {
    const y = 275 + i * 46;
    text(ctx, `${i + 1}.`, 1140, y, 28, "rgba(255,255,255,0.75)", "right", 700);
    text(ctx, e.name, 1160, y, 30, "#ffffff", "left");
    text(ctx, fmt(e.score), 1480, y, 30, "#ffffff", "right");
  });
}

export function drawCountdown(view: View, label: string, life: number): void {
  const ctx = view.ctx;
  uiTransform(view);
  const scale = 1 + (1 - life) * 0.4;
  ctx.globalAlpha = Math.min(1, life * 2.5);
  text(ctx, label, UI_W / 2, UI_H / 2 + 50, 180 * scale, label === "GO!" ? RING_GOLD : "#ffffff");
  ctx.globalAlpha = 1;
  text(ctx, "hold to rise · let go to dive", UI_W / 2, UI_H / 2 + 140, 32, "rgba(255,255,255,0.9)", "center", 600);
}

export function drawFinish(view: View, score: number): void {
  const ctx = view.ctx;
  uiTransform(view);
  text(ctx, "TIME!", UI_W / 2, UI_H / 2, 170, "#ffffff");
  text(ctx, fmt(score), UI_W / 2, UI_H / 2 + 100, 70, RING_GOLD);
}

export interface InitialsState {
  letters: string[];
  slot: number;
  holdProgress: number; // 0..1 while the button is held
}

export function drawResults(
  view: View,
  score: Score,
  place: number,
  initials: InitialsState | null,
  time: number,
  keyboardHint = true,
): void {
  const ctx = view.ctx;
  uiTransform(view);
  ctx.fillStyle = "rgba(8,24,60,0.35)";
  ctx.fillRect(-2000, -2000, 6000, 6000);
  panel(ctx, 300, 70, 1000, 760, 0.6);
  text(ctx, rankTitle(score.total).toUpperCase(), UI_W / 2, 160, 56, RING_GOLD);
  text(ctx, fmt(score.total), UI_W / 2, 270, 110, "#ffffff");
  const stats: [string, string][] = [
    ["rings", fmt(score.rings)],
    ["best combo", `x${score.bestCombo}`],
    ["Cloud Nines", fmt(score.cloudNines)],
    ["sky crystals", fmt(score.shards)],
  ];
  stats.forEach(([label, value], i) => {
    const x = 450 + i * 233;
    text(ctx, value, x, 360, 48, "#ffffff");
    text(ctx, label, x, 398, 24, "rgba(255,255,255,0.75)", "center", 600);
  });

  if (initials) {
    text(ctx, `NEW #${place + 1} TODAY!  ENTER YOUR INITIALS`, UI_W / 2, 490, 38, NINE_PINK);
    for (let i = 0; i < 3; i++) {
      const x = UI_W / 2 + (i - 1) * 130;
      const active = i === initials.slot;
      ctx.fillStyle = active ? "rgba(255,211,92,0.25)" : "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.roundRect(x - 52, 520, 104, 130, 18);
      ctx.fill();
      if (active) {
        ctx.strokeStyle = RING_GOLD;
        ctx.lineWidth = 4;
        ctx.stroke();
        if (initials.holdProgress > 0) {
          ctx.fillStyle = RING_GOLD;
          ctx.fillRect(x - 52, 660, 104 * initials.holdProgress, 8);
        }
      }
      const blink = active && Math.floor(time * 3) % 2 === 0;
      text(ctx, initials.letters[i], x, 625, 96, blink ? RING_GOLD : "#ffffff");
    }
    const hint = "tap = next letter   ·   hold = lock it in" + (keyboardHint ? "   ·   or type on the keyboard" : "");
    text(ctx, hint, UI_W / 2, 730, 26, "rgba(255,255,255,0.9)", "center", 600);
  } else {
    const msg = place >= 0 ? `You placed #${place + 1} today!` : "So close! Try again to make today's top 10.";
    text(ctx, msg, UI_W / 2, 540, 42, "#ffffff", "center", 700);
    const pulse = 0.6 + 0.4 * Math.sin(time * 4);
    ctx.globalAlpha = pulse;
    text(ctx, "press to continue", UI_W / 2, 720, 34, "rgba(255,255,255,0.9)", "center", 600);
    ctx.globalAlpha = 1;
  }
}

export function drawBoard(view: View, board: Entry[], highlight: number, time: number): void {
  const ctx = view.ctx;
  uiTransform(view);
  ctx.fillStyle = "rgba(8,24,60,0.35)";
  ctx.fillRect(-2000, -2000, 6000, 6000);
  panel(ctx, 400, 60, 800, 780, 0.6);
  text(ctx, "TODAY'S TOP 10", UI_W / 2, 140, 56, RING_GOLD);
  board.slice(0, 10).forEach((e, i) => {
    const y = 220 + i * 58;
    const hi = i === highlight;
    if (hi) {
      ctx.fillStyle = `rgba(255,122,217,${0.25 + 0.1 * Math.sin(time * 6)})`;
      ctx.beginPath();
      ctx.roundRect(440, y - 42, 720, 56, 14);
      ctx.fill();
    }
    text(ctx, `${i + 1}.`, 520, y, 36, "rgba(255,255,255,0.8)", "right", 700);
    text(ctx, e.name, 550, y, 38, hi ? NINE_PINK : "#ffffff", "left");
    text(ctx, `x${e.combo}`, 900, y, 28, "rgba(255,255,255,0.7)", "right", 600);
    text(ctx, fmt(e.score), 1130, y, 38, "#ffffff", "right");
  });
  if (!board.length) text(ctx, "No scores yet.", UI_W / 2, 420, 36);
}
