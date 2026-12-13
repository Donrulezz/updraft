// Booth flow: attract demo -> countdown -> 60 s run -> results (+ initials)
// -> today's top 10 -> back to the attract demo. One button drives all of it.
// With ?view=board the page is the second-screen leaderboard instead.

import "./style.css";
import { Sound } from "./audio";
import { addEntry, clearBoard, courseLabel, decodeToggles, encodeToggles, loadBoard, qualifies, todayKey, type Entry } from "./board";
import { startBoardView } from "./boardview";
import { Effects } from "./effects";
import { PadTracker, type PadList } from "./gamepad";
import { drawAttract, drawBoard, drawCountdown, drawFinish, drawHud, drawResults, type InitialsState } from "./hud";
import { openChannel, parseMessage, runMessage, type LivePhase } from "./live";
import { cameraFor, drawWorld, makeView, type Scene } from "./render";
import { seedFromText } from "./rng";
import { autopilotHold, DT, Replayer, Run, simulate, TICK_RATE, type GameEvent } from "./sim";

type Mode = "attract" | "countdown" | "play" | "finish" | "results" | "board";

const params = new URLSearchParams(location.search);
const RUN_SECONDS = clampInt(params.get("t"), 15, 180, 60);
const TOTAL_TICKS = RUN_SECONDS * TICK_RATE;
const LONG_PRESS = 0.45;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function clampInt(raw: string | null, lo: number, hi: number, fallback: number): number {
  const n = raw ? parseInt(raw, 10) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

const canvas = document.getElementById("game") as HTMLCanvasElement;
const sound = new Sound();
const fx = new Effects();

let courseKey = params.get("seed") || todayKey();
let seed = seedFromText(courseKey);
let board: Entry[] = loadBoard(courseKey);

let mode: Mode = "attract";
let modeTime = 0;
let time = 0;
let acc = 0;
let run = new Run(seed, TOTAL_TICKS);
let ghost: Run | undefined;
let ghostReplay: Replayer | undefined;
let ghostName = "";
let place = -1;
let initials: InitialsState | null = null;
let pendingEntry: Entry | null = null;
let lastSecond = -1;
let countLabel = "";

// ---------------------------------------------------------------- input

let held = false;
let pressStart = 0;
let lastPointerType = "";

function press(): void {
  if (held) return;
  held = true;
  pressStart = time;
  sound.unlock();
  onPress();
}

function release(): void {
  if (!held) return;
  held = false;
  onRelease(time - pressStart);
}

const BUTTON_KEYS = new Set(["Space", "ArrowUp", "KeyW", "Enter", "NumpadEnter"]);
let keyboardUsed = false;

// Arcade buttons on a USB encoder show up as a gamepad: any pad button is THE
// button. Polled once per frame; edges go through press()/release() like Space.
const pad = new PadTracker();

function readPads(): PadList {
  if (!("getGamepads" in navigator)) return []; // insecure context
  try {
    return navigator.getGamepads();
  } catch {
    return []; // blocked by a permissions policy
  }
}

function pollPad(): void {
  const edge = pad.poll(readPads());
  if (edge === "press") press();
  else if (edge === "release") release();
}

function bindInput(): void {
  canvas.addEventListener("pointerdown", (e) => {
    lastPointerType = e.pointerType;
    canvas.setPointerCapture(e.pointerId);
    press();
    e.preventDefault();
  });
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("blur", release);

  window.addEventListener("keydown", (e) => {
    keyboardUsed = true;
    if (e.ctrlKey && e.shiftKey && e.code === "Backspace") {
      // Booth staff: clear today's board (asks first).
      if (confirm(`Clear the top 10 for course ${courseKey}?`)) {
        clearBoard(courseKey);
        board = [];
        setupGhost();
      }
      return;
    }
    if (mode === "results" && initials) {
      if (handleInitialsKey(e)) {
        e.preventDefault();
        return;
      }
    }
    if (e.code === "KeyM" && !e.repeat) {
      sound.unlock();
      sound.toggleMute();
      return;
    }
    if (e.code === "KeyF" && !e.repeat) {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
      return;
    }
    if (BUTTON_KEYS.has(e.code)) {
      e.preventDefault();
      if (!e.repeat) press();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (BUTTON_KEYS.has(e.code)) release();
  });
}

function handleInitialsKey(e: KeyboardEvent): boolean {
  if (!initials) return false;
  if (/^Key[A-Z]$/.test(e.code) || /^Digit[0-9]$/.test(e.code)) {
    initials.letters[initials.slot] = e.code.slice(-1);
    sound.select();
    advanceSlot();
    return true;
  }
  if (e.code === "Backspace") {
    initials.slot = Math.max(0, initials.slot - 1);
    return true;
  }
  if (e.code === "Enter" || e.code === "NumpadEnter") {
    saveInitials();
    return true;
  }
  return false;
}

function onPress(): void {
  switch (mode) {
    case "attract":
      startCountdown();
      break;
    case "results":
      if (!initials && modeTime > 1.2) setMode("board");
      break;
    case "board":
      if (modeTime > 1.2) setMode("attract");
      break;
    default:
      break;
  }
}

function onRelease(duration: number): void {
  if (mode !== "results" || !initials) return;
  if (duration >= LONG_PRESS) {
    sound.select();
    advanceSlot();
  } else {
    const i = LETTERS.indexOf(initials.letters[initials.slot]);
    initials.letters[initials.slot] = LETTERS[(i + 1) % LETTERS.length];
    sound.tick();
  }
}

function advanceSlot(): void {
  if (!initials) return;
  if (initials.slot >= 2) saveInitials();
  else initials.slot++;
}

// ---------------------------------------------------------------- flow

function setMode(next: Mode): void {
  mode = next;
  modeTime = 0;
  if (next === "attract") {
    board = loadBoard(courseKey);
    startDemo();
  }
}

function setupGhost(): void {
  const leader = board[0];
  if (leader) {
    ghost = new Run(seed, TOTAL_TICKS);
    ghostReplay = new Replayer(decodeToggles(leader.toggles));
    ghostName = `${leader.name} ${leader.score.toLocaleString("en-US")}`;
  } else {
    ghost = undefined;
    ghostReplay = undefined;
  }
}

function startDemo(): void {
  // Roll the date over at midnight while the booth sits on the title screen.
  if (!params.get("seed") && courseKey !== todayKey()) {
    courseKey = todayKey();
    seed = seedFromText(courseKey);
    board = loadBoard(courseKey);
  }
  run = new Run(seed, TOTAL_TICKS);
  ghost = undefined;
  fx.reset();
}

function startCountdown(): void {
  setMode("countdown");
  run = new Run(seed, TOTAL_TICKS);
  setupGhost();
  fx.reset();
  acc = 0;
  lastSecond = -1;
  countLabel = "";
}

function finishRun(): void {
  setMode("finish");
  sound.finish();
  sound.setWind(0, false);
  const entry: Entry = {
    name: "???",
    score: run.score.total,
    rings: run.score.rings,
    combo: run.score.bestCombo,
    cloudNines: run.score.cloudNines,
    at: Date.now(),
    toggles: encodeToggles(run.toggles),
  };
  board = loadBoard(courseKey);
  if (qualifies(board, entry.score)) {
    pendingEntry = entry;
    place = board.filter((e) => e.score >= entry.score).length;
    initials = { letters: ["A", "A", "A"], slot: 0, holdProgress: 0 };
  } else {
    pendingEntry = null;
    place = -1;
    initials = null;
  }
}

function saveInitials(): void {
  if (!initials || !pendingEntry) return;
  pendingEntry.name = initials.letters.join("");
  // Re-check the score by replaying the recorded inputs before it goes on the board.
  const check = simulate(seed, TOTAL_TICKS, decodeToggles(pendingEntry.toggles));
  if (check.score.total === pendingEntry.score) place = addEntry(courseKey, pendingEntry);
  board = loadBoard(courseKey);
  initials = null;
  pendingEntry = null;
  sound.cloudNine();
  setMode("board");
}

// ---------------------------------------------------------------- board window

// Live run snapshots for the ?view=board window: 10 per second while flying,
// once per second otherwise (so it can tell the game window is there).
let live: BroadcastChannel | null = null;
let liveSentAt = -Infinity;
let liveSentPhase: LivePhase | null = null;

function openLiveFeed(): void {
  live = openChannel();
  live?.addEventListener("message", (e: MessageEvent) => {
    if (parseMessage(e.data)?.type === "hello") publishLive(true);
  });
}

function livePhase(): LivePhase {
  switch (mode) {
    case "attract":
      return "idle";
    case "countdown":
    case "play":
      return mode;
    default:
      return "done";
  }
}

function publishLive(force = false): void {
  if (!live) return;
  const phase = livePhase();
  const every = phase === "countdown" || phase === "play" ? 0.1 : 1;
  if (!force && phase === liveSentPhase && time - liveSentAt < every) return;
  liveSentAt = time;
  liveSentPhase = phase;
  const demo = phase === "idle"; // the attract autopilot is nobody's score
  live.postMessage(
    runMessage({
      phase,
      course: courseKey,
      score: demo ? 0 : run.score.total,
      combo: demo ? 0 : run.combo,
      bestCombo: demo ? 0 : run.score.bestCombo,
      secondsLeft: demo ? RUN_SECONDS : run.secondsLeft,
      cloudNine: !demo && run.inCloudNine,
    }),
  );
}

// ---------------------------------------------------------------- loop

const events: GameEvent[] = [];

function handleEvents(): void {
  for (const e of events) {
    fx.onEvent(e, run);
    if (mode !== "play") continue;
    switch (e.type) {
      case "ring":
        sound.ring(e.combo);
        break;
      case "shard":
        sound.shard();
        break;
      case "miss":
        sound.miss();
        break;
      case "storm":
        sound.storm();
        break;
      case "floor":
      case "ceiling":
        sound.bump();
        break;
      case "cloudNine":
        sound.cloudNine();
        break;
      case "cloudNineEnd":
        sound.cloudNineEnd();
        break;
    }
  }
  events.length = 0;
}

function stepSim(dt: number, input: () => boolean): void {
  acc += dt;
  let steps = 0;
  while (acc >= DT && steps < 30) {
    run.step(input(), events);
    if (ghost && ghostReplay && !ghost.finished) ghost.step(ghostReplay.holdAt(ghost.tick));
    acc -= DT;
    steps++;
  }
}

function update(dt: number): void {
  time += dt;
  modeTime += dt;
  switch (mode) {
    case "attract":
      stepSim(dt, () => autopilotHold(run));
      if (run.finished || run.tick > 40 * TICK_RATE) startDemo();
      break;
    case "countdown": {
      const n = 3 - Math.floor(modeTime / 0.8);
      const label = n > 0 ? String(n) : "GO!";
      if (label !== countLabel) {
        countLabel = label;
        sound.count(n <= 0);
      }
      if (modeTime >= 2.4) {
        setMode("play");
        acc = 0;
      }
      break;
    }
    case "play": {
      stepSim(dt, () => held);
      const sec = Math.ceil(run.secondsLeft);
      if (sec <= 10 && sec !== lastSecond && sec > 0) sound.tick();
      lastSecond = sec;
      sound.setWind(Math.min(1, Math.max(0, (run.vx - 330) / 650)), true);
      if (run.finished) finishRun();
      break;
    }
    case "finish":
      if (modeTime > 1.8) setMode("results");
      break;
    case "results":
      if (initials) {
        initials.holdProgress = held ? Math.min(1, (time - pressStart) / LONG_PRESS) : 0;
        if (modeTime > 30) saveInitials(); // walked away: keep what was entered
      } else if (modeTime > 12) setMode("board");
      break;
    case "board":
      if (modeTime > 10) setMode("attract");
      break;
  }
  handleEvents();
  fx.update(dt, mode === "results" || mode === "board" ? undefined : run);
  publishLive();
}

function render(): void {
  const view = makeView(canvas);
  const scene: Scene = {
    run,
    ghost: mode === "play" || mode === "countdown" ? ghost : undefined,
    ghostLabel: ghostName,
    camX: cameraFor(run, view),
    time,
    fx,
  };
  drawWorld(view, scene);
  switch (mode) {
    case "attract":
      drawAttract(view, time, courseLabel(courseKey), board, sound.muted);
      break;
    case "countdown":
      drawCountdown(view, countLabel, 1 - (modeTime % 0.8) / 0.8);
      break;
    case "play":
      drawHud(view, run, time, fx.banner, fx.bannerLife);
      break;
    case "finish":
      drawFinish(view, run.score.total);
      break;
    case "results":
      drawResults(view, run.score, place, initials, time, keyboardUsed || !pad.connected);
      break;
    case "board":
      drawBoard(view, board, place, time);
      break;
  }
  canvas.style.cursor = lastPointerType === "touch" || mode === "play" ? "none" : "pointer";
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  pollPad();
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// Debug hooks for automated checks. advance() runs the game loop by hand,
// which also works in a hidden tab where requestAnimationFrame is paused.
const debugHooks = {
  get mode() {
    return mode;
  },
  get score() {
    return run.score;
  },
  pilot() {
    return autopilotHold(run);
  },
  advance(seconds: number, hold?: (t: number) => boolean) {
    for (let t = 0; t < seconds; t += 1 / 60) {
      pollPad();
      if (hold) {
        const down = hold(time);
        if (down && !held) press();
        else if (!down && held) release();
      }
      update(1 / 60);
    }
    render();
    return mode;
  },
};

if (params.get("view") === "board") {
  startBoardView(canvas, params.get("seed"));
} else {
  bindInput();
  openLiveFeed();
  (window as unknown as { updraft: unknown }).updraft = debugHooks;
  setMode("attract");
  requestAnimationFrame(frame);
}
