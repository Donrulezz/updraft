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
