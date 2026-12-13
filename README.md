# Updraft: a one-button sky race

**Play it in your browser: https://donrulezz.github.io/updraft/**

A 60-second booth game for Cloud9 events. Walk up, press and hold, and you
are flying. A short queue moves fast, and everyone in it races the same
course.

- **Hold** to rise. **Let go** to dive, and diving builds speed.
- Fly through **rings** to build a combo. Each ring is worth more than the last.
- Get **9 rings in a row** and you hit **Cloud Nine**: a speed burst and double points.
- Ride **thermals** (the warm rising columns) for free lift. Stay out of **storm cells**.
- When the 60 seconds are up you get a pilot title. A top-10 score lets you enter your initials.

## Built for a booth

| Booth need | How Updraft handles it |
| --- | --- |
| Anyone can play in 5 seconds | One button. A mouse click, a tap, the Space bar, any gamepad button, or an arcade button on a USB encoder all work. |
| Short sessions | Every run lasts exactly 60 seconds. `?t=45` changes that. |
| A reason to queue again | **Daily course**: the date picks the course, so the whole crowd races the same sky. Today's #1 flies along as a **ghost**. |
| Fair leaderboard | The simulation is deterministic, so every score is re-checked by replaying its recorded button presses before it goes on the board. |
| Runs unattended | An attract mode with an autopilot demo and the top 10. Idle screens return to the title on their own. |
| No setup | `npm run build` produces one self-contained `dist/index.html` (about 35 KB) that runs offline. There are no image or sound files, because everything is drawn and synthesized in code. |

Booth staff keys: `F` toggles fullscreen, `M` toggles sound, and `Ctrl+Shift+Backspace` clears today's top 10 after asking first.
`?seed=anything` picks a fixed course, for example for a tournament night.

## Second screen: live leaderboard

A second monitor can show today's top 10 in large type, the run in progress
(score, combo, Cloud Nine and time left, then the final score), and a short
highlight when a new score lands on the board. It needs no Wi-Fi or server:
both windows run in the same browser on the same computer.

1. **Game window** on the booth screen: open the game as usual, for example
   `https://donrulezz.github.io/updraft/` or `dist/index.html` from disk.
2. **Board window** on the second monitor: in the same browser, open a new
   window with the same address plus `?view=board`, for example
   `https://donrulezz.github.io/updraft/?view=board` or
   `file:///C:/booth/index.html?view=board`. Drag it to the second monitor
   and press `F` (or double-click) for fullscreen.

Use the same browser and the same copy of the game for both windows, because
the board lives in that browser's `localStorage`. The board window follows the
course the game window plays, `?seed=` included. If the game window is closed,
the board says "waiting for the game window" and still shows the top 10. The
board updates through the browser's `storage` event, and live runs come over a
`BroadcastChannel` named `updraft` (`src/boardview.ts`, `src/live.ts`).

## Run it

```bash
npm install
npm run dev      # play at http://localhost:5173
npm test         # simulation and leaderboard tests
npm run build    # writes the single-file booth build to dist/index.html
```

## How it works

- `src/sim.ts` holds the deterministic physics, the course generator, scoring and replays. It runs 120 fixed ticks per second and has no DOM or clock access.
- `src/render.ts` and `src/hud.ts` draw everything with the Canvas 2D API: procedural clouds, rings, a paper glider, and the HUD.
- `src/audio.ts` synthesizes every sound with the Web Audio API. Ring chimes climb a pentatonic scale as the combo grows.
- `src/board.ts` keeps the per-course top 10 in `localStorage`, with each run's button toggles delta-encoded for ghosts and re-checks.
- `src/main.ts` runs the booth flow: attract → countdown → run → results/initials → top 10 → attract.

## Original work

All names, artwork and sounds are original and made in code. The game uses no
Riot Games or other third-party IP. "Cloud Nine" is the name of an in-game
power-up.

## License

MIT. See [LICENSE](LICENSE).
