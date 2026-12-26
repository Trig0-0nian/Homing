# Version 2: what changed and what didn't

## 1. The plan

**Left alone, byte for byte.** 31 files were checksummed before the work began and checked again at the end.

| Kept | Why |
|---|---|
| `src/engine/*` | The maths: walking distance, surfaces, Bayes, questions, the flock |
| `src/listener/*` | The network, its weights, and how a sentence is read |
| `src/world/builder, kolmipur, higueron, index` | The two towns every number was measured on |
| `training/*`, `scripts/evaluate.jsx` | Where the numbers come from |
| `src/ui/results.json`, `formulas.json`, `calls.jsx` | The numbers, the proofs, the scripted callers |

**Changed.**

| Before | Now | Why |
|---|---|---|
| All thinking ran on the page | `src/brain`: it runs in a worker, behind fifteen plain questions | The page froze for up to a quarter of a second while typing |
| Colours and sizes written where they were used | `src/styles/tokens.css`: named by job, in two themes | A night theme for night shifts, and contrast that can be tested |
| Four modes that each kept their own state | `src/state`: one `Session` for a description, with undo | Undo, links and saved cases all need one answer to "what is the input?" |
| Outside data used as it came | `src/schema`: everything from outside is checked first | Links, map replies, wind, the open line and old saved data can all be wrong |
| Boxes over the map | A rail, a command palette, and drawers beside the map | The map is the answer. It shouldn't be covered |
| Nothing was kept | A case log, with search, status and export | One call is a demo. A list of them is a job |

## 2. Tokens and schemas

**Tokens** say what a colour is for: `--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--text-primary`, `--text-secondary`, `--border-subtle`, `--accent-primary`, `--status-ok`, `--status-warn`, `--status-error`, `--status-info`. A panel sets `.on-surface` or `.on-rail` and everything inside takes the right values. `tests/contrast.jsx` reads the file and fails if any text drops below 4.5 to 1 on any ground, in either theme. It caught seven pairs while this was being made.

**Schemas** are written with Valibot, which is Zod's idea at a fraction of the size. Each one checks at run time and is also the type. The state, schema and worker layers are type-checked with `npm run check`. The project stays in JavaScript.

**Three kinds of state, kept apart.**

| Kind | Where | Examples |
|---|---|---|
| Fetched or saved | `remote.jsx`, `cases.jsx` | Real towns, searches, the case log |
| Shareable | `link.jsx`, `session.jsx`, `history.jsx` | The sentence, the answers, the town |
| Passing | `ui.jsx` | Which drawer is open, whether there is signal |

**Saving is optimistic.** A change shows at once and is written behind it. If the write fails, that record goes back and a message says so. Deleting offers Undo.

## 3. The interface

- **Rail.** The four modes, then cases and places. Folds and unfolds. On a phone it becomes a bar along the bottom.
- **Ctrl K** (or ⌘K). Every mode, town, example, landmark, saved case and switch, by a few letters.
- **Single keys** for everything common. Press `?` for the list.
- **Looking closer.** Click a phrase to see what it was worth, what you'd have without it, and which of eight ponds they probably meant. Settle it, or leave the phrase out. Click the number of houses for the patches to search, most likely first, with a note to copy for the driver.
- **Squares.** Under the number, one square for each thing said. Its area is the houses left. Point at one and the map goes back to that moment.
- **Night.** Lit windows, headlamps and pale birds.
- **Life.** Trains, boats, rickshaws and kiln smoke, which drifts with the wind the finder is using.

Every panel has four states. For real streets they are: the town; bones while it loads, with a line saying what is happening; "hardly anything is mapped there"; and "the servers are busy" with Try again.

- **On the caller's phone.** Share my location, a button that reads the question out loud, and signs on Yes and No for people who don't read. The location is only sent when they press the button, only down that line, and never goes into a link.
- **From a web address with no signal.** The page opens again after a refresh or a restart. It can be installed like an app.

## 4. Audit

| Check | Result |
|---|---|
| Kept files against their checksums | 31 of 31 the same |
| `npm run evaluate`, run again from a fresh copy | `results.json` comes out identical, every number |
| Tests | 37 pass: the 19 from before, 18 new |
| The worker against the engine called directly | Same probabilities, houses, bits, pin and questions, to the last digit |
| Page blocked while typing the opening sentence | 0 ms, was 453 ms |
| Page blocked while changing town | 0 ms, was 602 ms |
| Overflow, clipping, overlap, unnamed buttons | None, across every mode and drawer at 1440, 1366, 1024, 820, 390 and 340 px wide |
| Touch targets | 40 px or taller on touch screens, footer links aside |
| Refresh and new tab with the network cut | Both open. Before, both failed |
| Random use | 420 random actions, no errors |

The two blocking times come from the same build with and without the worker, on the same slow two-core machine, with drawing switched off so only thinking is counted.

**Found and fixed on the way**

- Built-in towns were being finished a second time on load, which grew the list of possible questions from 76 to 106. The numbers in the evaluation would no longer have described the app. A test now compares the two.
- The first map schema threw away the shapes of the buildings. A test now runs a real map reply through it.
- Two saves at once: if the first failed, its rollback would have removed the second.
- A caller's phone could say "no signal" while the line was working, if the public relay was down and the two pages were talking directly.
- On the narrowest phones, a hidden name tag pushed the page sideways once five things had been said.
- For its first five seconds the map thought someone had just touched it, and didn't follow the flock.

**If something breaks**

| What | What happens |
|---|---|
| The worker stops | The map says so, one button starts it again, and the words are still there |
| Workers aren't allowed | The same code runs in the page. `?noworker` forces it |
| No WebGL | A flat map. `?flat` forces it |
| The browser won't save | The change is undone and the message says so |
| A saved record is damaged | It is set aside and counted, and the rest open |
| The signal drops | Everything but new places and the open line carries on, and a refresh still opens the page |
| The phone's location is wrong | The words win if there are enough of them. One click leaves the phone out |
| The system asks for less motion | Birds appear where they belong without flying |

**What is left** is in [PRODUCTION.md](PRODUCTION.md): a server for shared cases, your own map and relay servers, and real calls to test with.
