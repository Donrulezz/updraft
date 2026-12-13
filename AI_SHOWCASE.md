# How AI and JetBrains tools built Updraft

Updraft is a one-button, 60-second sky race for the Cloud9 booth line. It was
built by one person working with AI coding agents. This page explains which
tool did what, how the work was checked, and where the tools made a real
difference. The raw day-by-day notes are in [docs/BUILD-LOG.md](docs/BUILD-LOG.md).

## The tools and what each one did

| Tool | What it did in this project |
| --- | --- |
| **JetBrains WebStorm 2026.3.1** | The project's IDE. It hosts the Air agent sessions, and its project files (`.idea/`) are committed as evidence. The briefs also asked the agent to run WebStorm's inspections, but no inspection tool was reachable from the Air sessions, so none of them ran. The agent read the code by hand and relied on `tsc` and the tests instead. |
| **JetBrains Air** (the agent plugin bundled with WebStorm) | Ran Claude Code inside WebStorm. Each feature was one Air session working from a written brief. In session 3 the agent used the Chrome DevTools skill that comes with Air to drive the game window and the board window in headless Chrome, from inside the session. The session left its changes uncommitted so they could be reviewed first. |
| **Claude Code** (Anthropic's coding agent) | Built the first playable version before the IDE was set up. Air later detected the same agent and ran it inside WebStorm. Outside the IDE it also wrote the task briefs, reviewed each Air session's diff and set up the GitHub Pages deploy. |

Being honest about the timeline: the first playable version (simulation,
rendering, audio, leaderboard and tests) was written with Claude Code before
WebStorm was installed. Every change to the game's code after that went through Air
sessions inside WebStorm, and each one is a separate commit. The deploy
workflow, this page and the build log were written outside the IDE.

## The loop

1. **Brief.** Each task gets a short written brief in
   [docs/AIR-TASKS.md](docs/AIR-TASKS.md). It covers what to build, the
   constraints (keep the simulation deterministic, no Riot content), the tests
   to add and the checks to run. The brief also tells the agent **not to
   commit**.
2. **Air session in WebStorm.** A fresh agent session reads the brief, edits
   the code, adds tests and runs `npx tsc --noEmit` and `npm test` itself.
   It ends with a report of what it changed, what it tested and what it could
   not do.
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
| 2 | Code-quality pass over `src/` (planned as a WebStorm inspection pass, done by reading the code) | Six unused exports made private. The last unguarded `localStorage` calls were wrapped so a browser that blocks storage cannot crash the game. Two small spots simplified. No change to gameplay or visuals. | `tsc` clean and 14 tests pass. A full booth loop (attract → countdown → play → finish → results → board → attract) ran in the browser with no console errors. |
| 3 | Second-screen live leaderboard that works offline | `?view=board` opens a board window for a second monitor: today's top 10 in large type, the run in progress live (score, combo, Cloud Nine, time left), and a highlight when a new score lands. Live runs travel over a `BroadcastChannel` and board changes over the `storage` event, so there is no server. | 11 new unit tests (25 in total). The agent tested both windows itself. A separate check then ran them side by side in headless Chrome, from disk and over HTTP: the board showed the live run, matched the final score, highlighted the new entry, recovered from a reload in mid-run and kept the top 10 after the game window closed. |
| 4 | Booth endurance test and timer fix | `tests/endurance.test.ts` plays 300 full 60-second runs back to back through the same effects and leaderboard code the booth uses, in about 3 seconds. It found no leak, so the only source change is the timer, which now counts 1:00, 0:59 … 0:01. | 28 tests in total. The review broke the code on purpose in four ways, such as never removing particles. The new test caught three. The fourth, a `reset()` that leaves effects behind, slipped through, so the review added a small test for it outside the IDE. A full 60-second run in two real browser windows showed the right time on both clocks. |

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

**Reports that admit what is missing.** Session 2 was told not to change
visuals, so it left a timer bug alone and reported it instead: the clock reads
0:00 for the first second of every run. The same reports said that the
inspections had not run. An earlier version of this page suggested that they
had, and it was corrected after the reports were read again. Session 4
fixed the timer.

**Testing in a hidden tab.** Browsers pause `requestAnimationFrame` in a hidden
tab, so automated browser checks stalled at the countdown. The fix was a debug
hook, `advance(seconds, hold)`, that runs the real game loop by hand. Every
browser check in this project uses it, including the gamepad and storage
checks.

## Numbers

- One self-contained `index.html` of about 35 KB, with no image or sound
  files. Everything is drawn and synthesized in code, and it runs offline.
- 28 tests (simulation, leaderboard, gamepad, live board messages, booth
  endurance and the timer).
- GitHub Pages redeploys the demo on every push to `main` after the tests and
  the build pass. Demo: https://donrulezz.github.io/updraft/

## What is next

All four briefs in [docs/AIR-TASKS.md](docs/AIR-TASKS.md) are done. Still
untested: Firefox, a real arcade cabinet and two physical monitors.
