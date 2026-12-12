# How AI and JetBrains tools built Updraft

Updraft is a one-button, 60-second sky race for the Cloud9 booth line. It was
built by one person working with AI coding agents. This page explains which
tool did what, how the work was checked, and where the tools made a real
difference. The raw day-by-day notes are in [docs/BUILD-LOG.md](docs/BUILD-LOG.md).

## The tools and what each one did

| Tool | What it did in this project |
| --- | --- |
| **JetBrains WebStorm 2026.3.1** | The project's IDE. It hosts the Air agent sessions, and its project files (`.idea/`) are committed as evidence. Its inspections were part of the Task 2 brief, and the agent's changes in that session are the kind those inspections flag. |
| **JetBrains Air** (the agent plugin bundled with WebStorm) | Ran Claude Code inside WebStorm with the IDE's view of the project. Each feature was one Air session working from a written brief. The session left its changes uncommitted so they could be reviewed first. |
| **Claude Code** (Anthropic's coding agent) | Built the first playable version before the IDE was set up. Air later detected the same agent and ran it inside WebStorm. Outside the IDE it also wrote the task briefs, reviewed each Air session's diff and set up the GitHub Pages deploy. |

Being honest about the timeline: the first playable version (simulation,
rendering, audio, leaderboard and tests) was written with Claude Code before
WebStorm was installed. Every change to the game's code after that went through Air
sessions inside WebStorm, and each one is a separate commit. The deploy
workflow and these docs were written outside the IDE.

## The loop

1. **Brief.** Each task gets a short written brief in
   [docs/AIR-TASKS.md](docs/AIR-TASKS.md). It covers what to build, the
   constraints (keep the simulation deterministic, no Riot content), the tests
   to add and the checks to run. The brief also tells the agent **not to
   commit**.
2. **Air session in WebStorm.** A fresh agent session reads the brief, edits
   the code, adds tests and runs `npx tsc --noEmit` and `npm test` itself.
   Its local permission list shows it was allowed to run exactly those
   commands and nothing broader.
3. **Review.** The diff is read line by line. The checks are run again, and
   the game is played in a browser through a debug hook (`window.updraft`)
   that can drive the game loop and simulate input.
4. **Commit.** Each commit message records which session made the change and
   how it was verified.

The agent never commits its own work, so every change passes a second look.

## Air sessions so far

| Session | Brief | Result | How it was verified |
| --- | --- | --- | --- |
| 1 | Gamepad and arcade-button support | A DOM-free `PadTracker` (`src/gamepad.ts`) that turns "any button on any pad" into press and release edges. Analog triggers count from 0.5, and a pad that disconnects while held releases. Pad edges go through the same code path as the Space key. | 8 new unit tests. A simulated pad drove a full 60-second run in the browser (15,021 points, 57 rings) and entered initials using tap and hold alone. |
| 2 | Inspection pass over `src/` | Six unused exports made private. The last unguarded `localStorage` calls were wrapped so a browser that blocks storage cannot crash the game. Two small spots simplified. No change to gameplay or visuals. | `tsc` clean and 14 tests pass. A full booth loop (attract → countdown → play → finish → results → board → attract) ran in the browser with no console errors. |

## Where AI made the difference

**A fair leaderboard without a server.**
- Claude Code wrote the physics as a deterministic, fixed-tick simulation (120 ticks per second, a seeded random generator, and no clock
  or DOM access).
- Because of that, a run can be stored as the ticks where the button changed
  state, and that recording is used in two ways:
  - Today's #1 run replays as a **ghost**.
  - Every score is **re-checked by replaying** it before it goes on the board.
- The whole leaderboard stays on the device and works offline.

**Tests that caught a real bug.** A test asserts that every ring sits inside
the playable band. It found that "dive valley" sections could place a ring at
y=888, which overlaps the cloud floor at y=930. Ring height is now clamped to
820.

**One autopilot, two jobs.** A simple "aim at the next ring, avoid storms"
controller does two things:
- It plays the attract-mode demo.
- It was used to balance the game across many daily courses:
  - It scores 12k–22k across nine test seeds.
  - Holding the button forever, or never pressing it, scores about 600, so
    skill matters.
  - A dead band cut its button toggles from 2,244 to 452 per run, which made
    the demo look human.

**Booth hardware.** Arcade cabinets often wire their big button through a USB
encoder that the computer sees as a gamepad, not a keyboard. Air session 1
added gamepad support with its logic kept free of DOM globals so it could be
unit tested. A simulated pad then played the game end to end.

**Testing in a hidden tab.** Browsers pause `requestAnimationFrame` in a hidden
tab, so automated browser checks stalled at the countdown. The fix was a debug
hook, `advance(seconds, hold)`, that runs the real game loop by hand. Every
browser check in this project uses it, including the gamepad and storage
checks.

## Numbers

- One self-contained `index.html` of about 30 KB, with no image or sound
  files. Everything is drawn and synthesized in code, and it runs offline.
- 14 unit tests (simulation, leaderboard, gamepad).
- GitHub Pages redeploys the demo on every push to `main` after the tests and
  the build pass. Demo: https://donrulezz.github.io/updraft/

## What is next

More Air sessions are planned (see [docs/AIR-TASKS.md](docs/AIR-TASKS.md)):
- a second-screen live leaderboard for the booth that works without Wi-Fi;
- an endurance test that runs hundreds of booth cycles in a row.

This page will be updated as each one lands.
