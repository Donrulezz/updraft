# Build log (raw notes for the methodology write-up and AI_SHOWCASE.md)

## 2026-12-12: first playable version

- Tooling so far: Claude Code (Anthropic's coding agent) in a terminal. The
  JetBrains setup (WebStorm + JetBrains Air running the agent inside the IDE)
  comes next, and later iterations happen there.
- Design choice: a one-button "hold to rise, release to dive" glider. It is
  learnable in seconds at a booth and still has skill depth (diving trades
  height for speed, combos, and the Cloud Nine power-up).
- I wrote a deterministic fixed-tick simulation first, so that:
  - a daily course is identical for every player;
  - a ghost replays today's best run from its button toggles alone;
  - scores are re-checked by replaying before they go on the board.
- The tests caught a real course bug. Dive valleys could put a ring at y=888,
  which overlaps the cloud floor (y=930). Ring y is now clamped to 820.
- Autopilot: a simple "aim at the next ring, avoid storms" controller drives
  the attract-mode demo and the balance tests. A dead band stops it twitching
  (2,244 → 452 button toggles per run).
- Autopilot balance over 9 seeds: 12k–22k points, 61–78 rings, Cloud Nine 1–4
  times. Holding the button forever or never pressing it scores about 600, so
  skill matters.
- The single-file build is about 30 KB with no external files.

## 2026-12-12: moved into WebStorm + JetBrains Air

- WebStorm 2026.3.1 installed (30-day trial until the hackathon's JetBrains
  code arrives). The Updraft folder was opened as a WebStorm project, which
  created `.idea/`. The bundled Air plugin and the IDE's MCP server plugin are
  enabled.
- From here on, feature work happens in Air agent sessions inside WebStorm.
  Task briefs live in `docs/AIR-TASKS.md`. Each session leaves its changes
  uncommitted so they can be reviewed in WebStorm's diff view before a commit.

## 2026-12-12: Air session 1, gamepad and arcade-button support (Task 1)

- The agent was Claude Code, running in a JetBrains Air session inside
  WebStorm and working from the Task 1 brief in `docs/AIR-TASKS.md`.
- What it made:
  - `src/gamepad.ts`: a DOM-free `PadTracker` that turns "any button on any
    pad is down" into press and release edges. Analog triggers count from 0.5.
  - The wiring in `src/main.ts`: the pad is polled once per frame and in the
    `advance()` debug loop, and its edges go through the same `press()` and
    `release()` path as the Space key.
  - The keyboard hint on the initials screen is hidden while a pad is in use.
- It added 8 unit tests in `tests/gamepad.test.ts` and ran `npx tsc` and
  `npm test` itself. Its local permission list shows it was allowed to run
  exactly those commands.
- Review from the terminal session afterwards:
  - `tsc` is clean and all 14 tests pass.
  - In the browser, a simulated pad drove a whole 60-second run through an
    analog trigger: 15,021 points, 57 rings, 3 Cloud Nines.
  - Initials entered with the pad alone worked: tap = next letter, hold =
    lock. The score was saved to today's board.

## 2026-12-12: Air session 2, inspection pass (Task 2)

- A new Air session in WebStorm ran the Task 2 brief.
- What it changed:
  - It made six exports that nothing imported private to their modules:
    `BOARD_SIZE`, `TRIGGER_THRESHOLD`, `uiTransform`, `fmt`, `rankTitle` and
    `drawGlider`.
  - It wrapped the remaining unguarded `localStorage` calls (the mute setting
    and clearing the board) in try/catch, so a browser that blocks storage
    cannot crash the game.
  - It simplified two small spots in `src/main.ts`, one of which had
    evaluated `hold(time)` twice per tick.
  - Gameplay, tuning and visuals are unchanged.
- I did not see the session's own report here. The changes are the kind that
  WebStorm's unused-export and code-style inspections flag.
- Review afterwards:
  - `tsc` is clean, all 14 tests pass, and the single-file build is 30.6 KB.
  - In the browser, an autopilot round went through the full booth loop
    (attract → countdown → play → finish → results → board → attract) and
    scored 15,260.
  - The mute key still saves its setting, and the console showed no errors.

## 2026-12-12: public repo and browser demo

- Public repo: https://github.com/Donrulezz/updraft (MIT).
- `.github/workflows/pages.yml` runs `npm ci`, `npm test` and `npm run build`
  on every push to main, then publishes the single-file build to GitHub Pages
  at https://donrulezz.github.io/updraft/. I wrote this deploy setup from the
  terminal session, since it is infrastructure rather than game code.
