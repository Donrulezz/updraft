# Tasks for the agent session in JetBrains Air (WebStorm)

Each task is a self-contained brief for the coding agent running in a JetBrains
Air session inside WebStorm. Do one task per session. When a task is done, the
agent leaves the changes uncommitted so they can be reviewed in WebStorm's
diff view first.

Project facts the agent should know:

- Updraft is a one-button browser game for a Cloud9 event booth. Stack:
  TypeScript, Vite, Vitest, Canvas 2D, Web Audio. No runtime dependencies.
- The simulation in `src/sim.ts` is deterministic: a 120 Hz fixed tick, and
  replays are stored as button toggles. Never let input timing leak into the
  simulation except through the single `held` button state in `src/main.ts`.
- Checks that must pass after every task: `npx tsc --noEmit` and `npm test`.
- All art, names and sounds must stay original (no Riot Games content).
- Sessions 1 to 3 found that no WebStorm inspection tool is reachable from an
  Air session. Where a brief below asks for inspections, do not spend time
  probing for one. Say in the report that they did not run.

---

## Task 1: gamepad and arcade-button support

Booth cabinets often wire their big arcade button through a USB encoder that
shows up as a gamepad, not a keyboard. Make any gamepad button work as THE
button.

What to build:

1. A small pure module, `src/gamepad.ts`, that tracks whether any button on
   any connected pad is pressed and reports edges (pressed / released) between
   two polls. Keep it free of DOM globals so it can be unit tested. Pass the
   pad list in as an argument.
2. In `src/main.ts`, poll `navigator.getGamepads()` once per animation frame
   and also in the `advance()` debug hook's loop. Feed the edges into the
   existing `press()` and `release()` functions, so hold-to-rise, tap and
   long-press initials entry all work exactly like the Space key.
3. If a pad disconnects while its button is held, release.
4. Analog triggers count as pressed when their value is at least 0.5.
5. On the initials screen in `src/hud.ts`, the hint ends with "or type on the
   keyboard". When a pad is connected and no key has been pressed this
   session, leave that part out.

Tests: add `tests/gamepad.test.ts` covering press edge, release edge, two
buttons held at once (releasing one keeps it held), trigger threshold and
disconnect-while-held.

Before finishing:

- Run WebStorm's code inspections on the changed files (through the IDE's MCP
  tools if available) and fix what they flag.
- Run `npx tsc --noEmit` and `npm test`, and report both results.
- Do not commit.

## Task 2: inspection pass over `src/`

Run WebStorm's inspections over `src/` and fix real problems only: unused
code, possible null access, type issues and similar. Do not change gameplay,
tuning numbers or visuals. Report what was found and what was changed. Run
`npx tsc --noEmit` and `npm test`. Do not commit.

## Task 3: second-screen live leaderboard (offline)

The hackathon brief suggests a "local live leaderboard that can be displayed on
a separate monitor at the event booth", ideally working without Wi-Fi. Add one.

What to build:

1. A board-only view, opened with `?view=board` in a second browser window on
   the same computer (for example dragged onto a second monitor and made
   fullscreen with F). It shows:
   - today's top 10 as large text readable from a distance;
   - the current run live: the score and combo while someone is playing, then
     the final score;
   - a short highlight when a new entry lands on the board.
2. No network. Use the browser's `storage` event for board changes, and a
   `BroadcastChannel("updraft")` for live run updates from the game window.
   It must work both from the GitHub Pages demo and from the single-file build
   opened from disk.
3. Keep the drawing in the same original visual style (`src/render.ts`,
   `src/hud.ts`). Put the new view in its own module, for example
   `src/boardview.ts`, and keep `src/sim.ts` untouched.
4. Document the booth setup (two windows, which URL goes where) in a short
   section of `README.md`.

Tests: unit-test the message format and the board diff that decides what to
highlight. Keep that logic in a pure function.

Before finishing: run WebStorm's inspections on the changed files, run
`npx tsc --noEmit` and `npm test`, and report the results. Do not commit.

## Task 4: booth endurance test

Judges want proof that the game "resets cleanly between players and remains
responsive during sustained use". Add an automated endurance test.

1. In `tests/endurance.test.ts`, run at least 300 consecutive autopilot runs
   across different seeds through the simulation. Feed each run's events into
   `Effects` the way `src/main.ts` does.
2. Assert that nothing grows without bound:
   - particle, popup, fade and trail counts stay under a fixed cap during a run;
   - `Effects.reset()` empties them between runs;
   - board entries never exceed 10;
   - encoded replays round-trip exactly.
3. If the test finds a real leak or unbounded growth, fix it in the source with
   the smallest change.
4. Keep the test under about 10 seconds so it can run on every push.
5. Fix the timer. `clockText()` in `src/hud.ts` shows 0:00 for the whole first
   second of a 60-second run (59.5 seconds left gives `0:00`). Round the total
   up to whole seconds first, then split it into minutes and seconds. Add a
   unit test for 60, 59.5, 59, 10.2, 1, 0.5 and 0 seconds left. This changes
   both the game's timer and the board window's timer.

Before finishing: run `npx tsc --noEmit` and `npm test` and report the results
and the test's run time. Do not commit.
