// Short-lived visual feedback driven by simulation events: sparkles, score
// popups, the glider's trail, screen shake and flashes. Purely cosmetic, so it
// may use Math.random freely without touching the deterministic simulation.

import type { GameEvent, Run } from "./sim";

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
  max: number;
  size: number;
  color: string;
}

export interface Fade {
  x: number;
  y: number;
  life: number;
  good: boolean;
}

export const RING_GOLD = "#ffd35c";
export const SHARD_CYAN = "#8ff3ff";
export const NINE_PINK = "#ff7ad9";

export class Effects {
  particles: Particle[] = [];
  popups: Popup[] = [];
  fades: Fade[] = [];
  trail: { x: number; y: number }[] = [];
  shake = 0;
  flash = 0;
  flashColor = "255,255,255";
  banner = "";
  bannerLife = 0;

  reset(): void {
    this.particles = [];
    this.popups = [];
    this.fades = [];
    this.trail = [];
    this.shake = 0;
    this.flash = 0;
    this.bannerLife = 0;
  }

  private burst(x: number, y: number, n: number, color: string, speed: number, size: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      const max = 0.4 + Math.random() * 0.5;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, size: size * (0.6 + Math.random() * 0.8), color });
    }
  }

  popup(x: number, y: number, text: string, color: string, size = 34): void {
    this.popups.push({ x, y, text, life: 0.9, max: 0.9, size, color });
  }

  showBanner(text: string, seconds = 1.6): void {
    this.banner = text;
    this.bannerLife = seconds;
  }

  onEvent(e: GameEvent, run: Run): void {
    switch (e.type) {
      case "ring": {
        const color = run.inCloudNine ? NINE_PINK : RING_GOLD;
        this.burst(e.x, e.y, 14 + Math.min(e.combo, 12), color, 380, 7);
        this.fades.push({ x: e.x, y: e.y, life: 0.45, good: true });
        this.popup(e.x + 40, e.y - 70, `+${e.points}`, color);
        if (e.combo >= 2) this.popup(e.x + 40, e.y - 30, `x${e.combo}`, "#ffffff", 26);
        break;
      }
      case "shard":
        this.burst(e.x, e.y, 6, SHARD_CYAN, 220, 5);
        break;
      case "miss":
        this.fades.push({ x: e.x, y: e.y, life: 0.6, good: false });
        this.popup(run.x + 30, run.y - 60, "combo lost", "#ffb3b3", 24);
        break;
      case "storm":
        this.shake = 0.35;
        this.flash = 0.25;
        this.flashColor = "190,170,255";
        this.burst(e.x, e.y, 18, "#c9b8ff", 420, 6);
        this.popup(run.x + 30, run.y - 60, "zapped!", "#d6c8ff", 30);
        break;
      case "floor":
        this.shake = 0.18;
        this.burst(run.x, run.y + 10, 12, "#ffffff", 260, 9);
        break;
      case "ceiling":
        this.shake = 0.1;
        break;
      case "cloudNine":
        this.flash = 0.4;
        this.flashColor = "255,170,230";
        this.showBanner("CLOUD NINE!  x2 points");
        this.burst(run.x, run.y, 40, NINE_PINK, 600, 8);
        break;
      case "cloudNineEnd":
        break;
    }
  }

  update(dt: number, run: Run | undefined): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.5 * dt;
      p.vy = p.vy * (1 - 2.5 * dt) + 200 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.popups) {
      p.life -= dt;
      p.y -= 60 * dt;
    }
    this.popups = this.popups.filter((p) => p.life > 0);
    for (const f of this.fades) f.life -= dt;
    this.fades = this.fades.filter((f) => f.life > 0);
    if (run) {
      this.trail.push({ x: run.x, y: run.y });
      if (this.trail.length > 42) this.trail.shift();
    }
    this.shake = Math.max(0, this.shake - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.bannerLife = Math.max(0, this.bannerLife - dt);
  }
}
