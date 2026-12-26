# Architecture

One HTML file, no server. A sentence goes in one end and birds come out of the other.

```
 words ──► listener ──► clauses ──► matched to landmarks ──► surfaces ──► belief ──► flock
          (neural net)  (rel, kind,  (which mosque? where     (one per     (Bayes on   (each bird
                         distance)    are they coming from?)   clause)      a grid)     is a guess)
                                                                              │
                                                                              ├──► what to ask next
                                                                              └──► where to send the van

 a door ──► true facts about it ──► the 2 or 3 that narrow it most ──► words ──► read back by the listener
```

The page and the engine talk through a worker:

```
 page ─── ask("read", the words) ───► worker: listener + engine
      ◄── plain numbers ────────────
```

| Folder | What is in it |
|---|---|
| `src/listener` | Word splitting, the network's forward pass, distances ("cuadra y media"), clauses, matching names to landmarks. `weights.json` is the trained network. |
| `src/engine` | `terrain` (ground costs, fast marching), `sense` (walk, sight, sound, smell from each landmark), `vocabulary` (what each word means as a surface), `posterior`, `questions`, `flock`, `speak` (places back into words), `personal` (your own "near"). |
| `src/world` | The two invented towns and the builder that lays houses along their lanes. |
| `src/render` | WebGL2 scene, camera, models, and a 2D fallback. No 3D library. |
| `src/online` | Real places from OpenStreetMap, the open line (MQTT over WebSocket, AES-GCM), voice in, voice out, and the kept copy. |
| `src/brain` | The engine behind fifteen plain questions. `brain` answers them, `worker` runs it, `client` asks, `protocol` is the contract. One addition: a phone's shared location joins in as one more likelihood. |
| `src/schema` | The shape of everything that comes from outside, checked when it arrives. |
| `src/state` | Stores, a description being worked on, undo, links, the case log, fetched data. |
| `src/styles` | `tokens.css` first, then one file per part of the page. |
| `src/ui` | The shell, the four modes, the drawers, the palette, the notes page, the caller's phone page. |
| `training` | The sentence generator, the trainer, and two hand-written test sets. |
| `scripts` | Build and evaluation. |

## Choices worth knowing about

**The grid.** 160 by 108 cells of 8 m. Distances from one landmark take about 8 ms to solve and are kept, so after a short warm-up a sentence costs 10 to 30 milliseconds from words to map.

**A door for every landmark.** Walks are measured from the ground in front of a landmark's door, not from its edges. That makes walking distance a true metric between points, which the detour argument needs.

**Never certain.** Each clause keeps 6% for "they have this wrong". Two clauses that contradict each other leave two patches on the map instead of none.

**Start points.** "Past the school" depends on where you come from. If nobody said, the finder averages over the bus stand, the market and the station.

**The flock.** `Flock.aim` takes the new belief, lets every bird that is still a fair sample stay where it is, and moves the rest. The number that move is the total variation distance between old and new, which is the least possible.

**`.jsx` everywhere.** Interface code uses JSX with a 20-line helper that makes plain DOM nodes. There is no framework. Every source file uses the same extension so one build command treats them all alike.

**The worker has no file of its own.** It is carried inside the page as text and started from memory, because a page opened from disk isn't allowed to load a second file. If a browser refuses even that, the same code runs in the page.

**Offline from a web address.** `sw.ecma` keeps the last good copy of the page. With a signal the newest page always wins; with none, or after four seconds of a bad one, the kept copy opens. Opened from disk, none of this is needed.

**The latest question wins.** Someone typing asks a new question before the last is answered. Each kind of question has one place in the queue, so old ones are dropped, not worked through.

## Rebuilding

```bash
npm install
npm run build        # writes index.html
npm test
npm run check        # types for the state, schema and worker layers
npm run evaluate     # reruns the simulated callers, writes src/ui/results.json
```

Training needs Python with `jax`, `optax` and `numpy`:

```bash
cd training && python3 train.py      # about 20 minutes on two CPU cores
```
