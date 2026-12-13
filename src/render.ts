// Canvas 2D renderer. Everything is drawn procedurally (gradients, circles,
// paths), so all artwork is original and there are no image files to ship.

import { Effects, NINE_PINK, RING_GOLD, SHARD_CYAN } from "./effects";
import { hash2, mulberry32, range } from "./rng";
import { CEILING, FLOOR, RING_RADIUS, Run, WORLD_H, type Feature } from "./sim";

export interface View {
  ctx: CanvasRenderingContext2D;
  w: number; // canvas size in device pixels
  h: number;
  s: number; // device pixels per world unit
  offY: number; // vertical letterbox offset in device pixels
  viewW: number; // visible world width
}

export function makeView(canvas: HTMLCanvasElement): View {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(window.innerWidth * dpr);
  const h = Math.round(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  // Show the whole sky height, but always at least ~1300 units of course
  // ahead, so portrait screens zoom out instead of hiding what is coming.
  const s = Math.min(h / WORLD_H, w / (h > w ? 820 : 1300));
  const ctx = canvas.getContext("2d")!;
  return { ctx, w, h, s, offY: (h - WORLD_H * s) / 2, viewW: w / s };
}

// ---------------------------------------------------------------- sprites

const cloudSprites: HTMLCanvasElement[] = [];
const stormSprites: HTMLCanvasElement[] = [];

function cloudSprite(seed: number, dark: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 170;
  const g = c.getContext("2d")!;
  const rand = mulberry32(seed);
  const puffs = 7 + Math.floor(rand() * 4);
  for (let i = 0; i < puffs; i++) {
    const x = range(rand, 70, 250);
    const y = range(rand, 70, 115) - Math.sin(((x - 70) / 180) * Math.PI) * 25;
    const r = range(rand, 32, 58);
    const grad = g.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
    if (dark) {
      grad.addColorStop(0, "rgba(120,104,160,0.95)");
      grad.addColorStop(0.7, "rgba(62,52,96,0.9)");
      grad.addColorStop(1, "rgba(40,34,70,0)");
    } else {
      grad.addColorStop(0, "rgba(255,255,255,0.95)");
      grad.addColorStop(0.75, "rgba(235,245,255,0.75)");
      grad.addColorStop(1, "rgba(220,236,255,0)");
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

function ensureSprites(): void {
  if (cloudSprites.length) return;
  for (let i = 0; i < 8; i++) cloudSprites.push(cloudSprite(1000 + i, false));
  for (let i = 0; i < 4; i++) stormSprites.push(cloudSprite(2000 + i, true));
}

// ---------------------------------------------------------------- world

export interface Scene {
  run: Run;
  ghost?: Run;
  ghostLabel?: string;
  camX: number;
  time: number;
  fx: Effects;
}

export function cameraFor(run: Run, view: View): number {
  return run.x - view.viewW * 0.27;
}

export function drawWorld(view: View, scene: Scene): void {
  ensureSprites();
  const { ctx, w, h, s, offY, viewW } = view;
  const { run, fx, time } = scene;
  const nine = run.inCloudNine;
  let shakeX = 0;
  let shakeY = 0;
  if (fx.shake > 0) {
    shakeX = (Math.random() - 0.5) * 30 * fx.shake;
    shakeY = (Math.random() - 0.5) * 30 * fx.shake;
  }
  const camX = scene.camX + shakeX;

  drawSky(view, camX, nine, shakeY);

  // World layer.
  ctx.setTransform(s, 0, 0, s, -camX * s, offY + shakeY);
  const features = run.course.between(camX - 200, camX + viewW + 200);
  for (const f of features) if (f.kind === "thermal") drawThermal(ctx, f, time);
  for (const f of features) if (f.kind === "storm") drawStorm(ctx, f, time);
  const next = nextRing(run);
  for (const f of features) if (f.kind === "ring") drawRingBack(ctx, f, f === next, nine);
  for (const f of features) if (f.kind === "shard" && !f.taken) drawShard(ctx, f.x, f.y, time);
  for (const fade of fx.fades) drawFade(ctx, fade.x, fade.y, fade.life, fade.good, nine);

  if (scene.ghost && !scene.ghost.finished) {
    drawGlider(ctx, scene.ghost, time, 0.32, false);
    if (scene.ghostLabel) {
      ctx.font = "700 20px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.textAlign = "center";
      ctx.fillText(scene.ghostLabel, scene.ghost.x, scene.ghost.y - 30);
    }
  }
  drawTrail(ctx, fx, nine);
  drawGlider(ctx, run, time, 1, nine);
  for (const f of features) if (f.kind === "ring") drawRingFront(ctx, f, f === next, nine);

  for (const p of fx.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
  for (const p of fx.popups) {
    ctx.globalAlpha = Math.min(1, (p.life / p.max) * 2);
    ctx.font = `800 ${p.size}px 'Segoe UI', system-ui, sans-serif`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(10,30,70,0.6)";
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;

  // Cloud sea floor and ceiling haze.
  cloudSea(ctx, camX, viewW, time);
  // Soft band at the ceiling (fades both ways, so no hard edge on tall screens).
  const haze = ctx.createLinearGradient(0, CEILING - 140, 0, CEILING + 50);
  haze.addColorStop(0, "rgba(255,255,255,0)");
  haze.addColorStop(0.75, "rgba(255,255,255,0.3)");
  haze.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = haze;
  ctx.fillRect(camX, CEILING - 140, viewW, 190);

  // Speed lines when fast.
  const speed = run.vx * (nine ? 1.35 : 1);
  if (speed > 620) {
    const a = Math.min(0.5, (speed - 620) / 600);
    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = 3;
    const rand = mulberry32(Math.floor(time * 20));
    for (let i = 0; i < 14; i++) {
      const x = camX + rand() * viewW;
      const y = 100 + rand() * 780;
      const len = 80 + rand() * 160;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }
  }

  // Screen flash.
  if (fx.flash > 0) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = `rgba(${fx.flashColor},${fx.flash * 0.9})`;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Sky gradient, sun glow and the far cloud layers. The board window draws it too. */
export function drawSky(view: View, camX: number, nine: boolean, shakeY = 0): void {
  ensureSprites();
  const { ctx, w, h, s, offY, viewW } = view;
  // Sky (screen space, fills the letterbox too).
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (nine) {
    sky.addColorStop(0, "#2a1458");
    sky.addColorStop(0.5, "#8b3fa8");
    sky.addColorStop(1, "#ffb38a");
  } else {
    sky.addColorStop(0, "#0a2559");
    sky.addColorStop(0.55, "#2f86d6");
    sky.addColorStop(1, "#a9dcff");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Sun glow.
  const sunX = w * 0.78;
  const sunY = offY + 230 * s;
  const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 420 * s);
  sun.addColorStop(0, nine ? "rgba(255,220,180,0.55)" : "rgba(255,250,220,0.45)");
  sun.addColorStop(1, "rgba(255,250,220,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Far parallax clouds.
  ctx.setTransform(s, 0, 0, s, 0, offY + shakeY);
  parallaxClouds(ctx, camX, viewW, 0.12, 11, 520, 860, 1.9, 0.32);
  parallaxClouds(ctx, camX, viewW, 0.35, 12, 160, 820, 1.1, 0.5);
}

function parallaxClouds(
  ctx: CanvasRenderingContext2D,
  camX: number,
  viewW: number,
  p: number,
  seed: number,
  yMin: number,
  yMax: number,
  scale: number,
  alpha: number,
): void {
  const TW = 700 * scale;
  const ox = camX * p;
  ctx.globalAlpha = alpha;
  const first = Math.floor(ox / TW) - 1;
  const last = Math.floor((ox + viewW) / TW) + 1;
  for (let i = first; i <= last; i++) {
    const rand = mulberry32(hash2(seed, i));
    const n = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < n; k++) {
      const sprite = cloudSprites[Math.floor(rand() * cloudSprites.length)];
      const x = i * TW + rand() * TW - ox;
      const y = range(rand, yMin, yMax);
      const sc = scale * range(rand, 0.7, 1.3);
      ctx.drawImage(sprite, x - 160 * sc, y - 85 * sc, 320 * sc, 170 * sc);
    }
  }
  ctx.globalAlpha = 1;
}

function cloudSea(ctx: CanvasRenderingContext2D, camX: number, viewW: number, time: number): void {
  const TW = 260;
  const first = Math.floor(camX / TW) - 1;
  const last = Math.floor((camX + viewW) / TW) + 1;
  for (let i = first; i <= last; i++) {
    const rand = mulberry32(hash2(77, i));
    const sprite = cloudSprites[Math.floor(rand() * cloudSprites.length)];
    const bob = Math.sin(time * 0.8 + i) * 6;
    const sc = range(rand, 1.1, 1.5);
    ctx.drawImage(sprite, i * TW - 160 * sc, FLOOR - 40 + bob - 85 * sc + 40, 320 * sc, 170 * sc);
  }
  const grad = ctx.createLinearGradient(0, FLOOR + 10, 0, WORLD_H + 200);
  grad.addColorStop(0, "rgba(240,248,255,0.95)");
  grad.addColorStop(1, "rgba(210,232,255,1)");
  ctx.fillStyle = grad;
  ctx.fillRect(camX - 10, FLOOR + 20, viewW + 20, WORLD_H + 400);
}

function nextRing(run: Run): Feature | undefined {
  let best: Feature | undefined;
  for (const f of run.course.between(run.x, run.x + 1400)) {
    if (f.kind === "ring" && !f.taken && !f.missed && f.x >= run.x && (!best || f.x < best.x)) best = f;
  }
  return best;
}

function drawThermal(ctx: CanvasRenderingContext2D, f: Extract<Feature, { kind: "thermal" }>, time: number): void {
  const grad = ctx.createLinearGradient(f.x, 0, f.x + f.w, 0);
  grad.addColorStop(0, "rgba(255,214,140,0)");
  grad.addColorStop(0.5, "rgba(255,214,140,0.22)");
  grad.addColorStop(1, "rgba(255,214,140,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(f.x, f.top, f.w, FLOOR - f.top);
  const span = FLOOR - f.top;
  ctx.strokeStyle = "rgba(255,236,190,0.55)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (let k = 0; k < 14; k++) {
    const y = FLOOR - ((time * 170 + k * 97) % span);
    const x = f.x + 20 + ((k * 53) % Math.max(1, f.w - 40));
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 10);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 10, y + 10);
    ctx.stroke();
  }
}

function drawStorm(ctx: CanvasRenderingContext2D, f: Extract<Feature, { kind: "storm" }>, time: number): void {
  const sprite = stormSprites[Math.abs(Math.floor(f.x)) % stormSprites.length];
  const sc = (f.r * 2.4) / 320;
  ctx.drawImage(sprite, f.x - 160 * sc, f.y - 100 * sc, 320 * sc, 170 * sc);
  // Danger outline so the hit area is honest.
  ctx.strokeStyle = `rgba(200,180,255,${0.25 + 0.15 * Math.sin(time * 6 + f.x)})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 12]);
  ctx.beginPath();
  ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  const flick = Math.sin(time * 9 + f.x * 0.37) + Math.sin(time * 23 + f.y);
  if (flick > 1.6) {
    const rand = mulberry32(Math.floor(time * 30) ^ Math.floor(f.x));
    ctx.strokeStyle = "rgba(230,240,255,0.95)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    let x = f.x + range(rand, -f.r * 0.4, f.r * 0.4);
    let y = f.y - f.r * 0.2;
    ctx.moveTo(x, y);
    for (let i = 0; i < 5; i++) {
      x += range(rand, -22, 22);
      y += f.r * 0.25;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function ringColor(next: boolean, nine: boolean, missed: boolean): string {
  if (missed) return "rgba(255,255,255,0.25)";
  if (nine) return NINE_PINK;
  return next ? RING_GOLD : "rgba(255,211,92,0.7)";
}

function drawRingBack(ctx: CanvasRenderingContext2D, f: Extract<Feature, { kind: "ring" }>, next: boolean, nine: boolean): void {
  if (f.taken) return;
  ctx.lineWidth = next ? 10 : 8;
  ctx.strokeStyle = ringColor(next, nine, f.missed);
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.ellipse(f.x, f.y, 20, RING_RADIUS, 0, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawRingFront(ctx: CanvasRenderingContext2D, f: Extract<Feature, { kind: "ring" }>, next: boolean, nine: boolean): void {
  if (f.taken) return;
  const color = ringColor(next, nine, f.missed);
  if (next && !f.missed) {
    ctx.lineWidth = 22;
    ctx.strokeStyle = nine ? "rgba(255,122,217,0.25)" : "rgba(255,211,92,0.25)";
    ctx.beginPath();
    ctx.ellipse(f.x, f.y, 20, RING_RADIUS, 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  }
  ctx.lineWidth = next ? 10 : 8;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.ellipse(f.x, f.y, 20, RING_RADIUS, 0, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
}

function drawFade(ctx: CanvasRenderingContext2D, x: number, y: number, life: number, good: boolean, nine: boolean): void {
  const t = 1 - life / (good ? 0.45 : 0.6);
  ctx.globalAlpha = 1 - t;
  ctx.lineWidth = 6;
  ctx.strokeStyle = good ? (nine ? NINE_PINK : RING_GOLD) : "rgba(255,120,120,0.9)";
  ctx.beginPath();
  const grow = good ? 1 + t * 0.8 : 1 - t * 0.4;
  ctx.ellipse(x, y, 20 * grow, RING_RADIUS * grow, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawShard(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  const spin = Math.sin(time * 4 + x * 0.01);
  ctx.fillStyle = "rgba(143,243,255,0.25)";
  ctx.beginPath();
  ctx.arc(x, y, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = SHARD_CYAN;
  ctx.beginPath();
  ctx.moveTo(x, y - 14);
  ctx.lineTo(x + 9 * spin, y);
  ctx.lineTo(x, y + 14);
  ctx.lineTo(x - 9 * spin, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(x - 2, y - 6, 4, 4);
}

function drawTrail(ctx: CanvasRenderingContext2D, fx: Effects, nine: boolean): void {
  const t = fx.trail;
  if (t.length < 2) return;
  ctx.lineCap = "round";
  for (let i = 1; i < t.length; i++) {
    const a = i / t.length;
    ctx.strokeStyle = nine ? `rgba(255,140,220,${a * 0.6})` : `rgba(255,255,255,${a * 0.5})`;
    ctx.lineWidth = 2 + a * 8;
    ctx.beginPath();
    ctx.moveTo(t[i - 1].x, t[i - 1].y);
    ctx.lineTo(t[i].x, t[i].y);
    ctx.stroke();
  }
}

function drawGlider(ctx: CanvasRenderingContext2D, run: Run, time: number, alpha: number, nine: boolean): void {
  const angle = Math.atan2(run.vy, run.vx * (nine ? 1.35 : 1));
  const stunned = run.stunLeft > 0 && Math.floor(time * 20) % 2 === 0;
  ctx.save();
  ctx.translate(run.x, run.y);
  ctx.rotate(angle * 0.85);
  ctx.globalAlpha = alpha * (stunned ? 0.4 : 1);
  if (nine && alpha === 1) {
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 60);
    glow.addColorStop(0, "rgba(255,170,230,0.7)");
    glow.addColorStop(1, "rgba(255,170,230,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.fill();
  }
  // Paper-glider body: two wings and a keel.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(-22, -18);
  ctx.lineTo(-12, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d8ecff";
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(-12, 0);
  ctx.lineTo(-22, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = nine ? NINE_PINK : "#1ea7fd";
  ctx.beginPath();
  ctx.moveTo(26, 1);
  ctx.lineTo(-12, 1);
  ctx.lineTo(-16, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
}
