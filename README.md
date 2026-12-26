# Homing

**Say where you are. No address needed.**

"My father fell. We're behind the big mosque, there's a pond beside us."

That sentence would get an ambulance driver who grew up there to within a few doors. A map search can do nothing with it. Homing reads it, works out how likely every patch of ground is, and sends a flock of birds to settle where you probably are. 1,138 houses become 19.

![Homing narrowing a spoken description to 19 houses](docs/screens/1-say-where.jpg)

![Homing at night, with the case log open](docs/screens/6-night-and-cases.jpg)

## Open it

Double-click `index.html`. That one file is the whole app: the maps, the trained network, the fonts. It works with no signal and nothing to install.

To put it online, push this folder to GitHub and turn on Pages for the main branch. The footer finds the repository link by itself.

Once someone has opened the web address, it keeps working with no signal, even after closing the browser. `sw.ecma` does that. If your host doesn't serve `.ecma` files as scripts (GitHub Pages does), rename it to `sw.js`.

For a picture to show when the link is shared, put your address in `homepage` in `package.json` and run `npm run build`, or edit the `og:image` line near the top of `index.html`.

## What you can do with it

| | |
|---|---|
| **Say where** | Type or speak a description in English, Bangla, Banglish or Spanish. Point at any phrase to see the ground it stands for. Answer the question it suggests and watch the flock move. |
| **Take a call** | You are the dispatcher. Questions cost 15 seconds each. Being wrong costs the walk from the van. |
| **Get found** | You are the one who's lost. Talk the flock down to your pin in as few words as you can. It learns what *you* mean by "near". |
| **Name a door** | Click any house and get an address a person can say out loud, checked by reading it back. Print it as a card. |

Around them:

- **Looking closer.** Click a phrase to see what it was worth, and which of the eight ponds they probably meant. Click the house count for the patches to search, most likely first.
- **Cases.** Keep a description, mark it sent or found, search, export. It stays on your device.
- **Ctrl K** finds any mode, town, landmark, example or saved case. `?` lists the keys. Everything can be undone.
- **Night.** A dark theme with the lamps lit.

With a signal you also get:

- **Your own streets.** Search for any place on Earth. Its buildings, roads and landmarks come from OpenStreetMap, and it is kept on your device afterwards.
- **An open line.** Send someone a link. Their words appear on your map as they type, and your questions appear on their phone with Yes and No buttons, read out loud if they'd sooner listen. If the phone knows where it is, one tap adds that to the words. Sealed end to end.
- **Speech**, where the browser supports it.
- **Live wind**, because "I can smell the brick kiln" only helps if you know which way the smoke is going.

## How well does it work?

All of this comes from `npm run evaluate`.

| Reading 75 hand-written sentences it had never seen | Homing's network | Keyword matching |
|---|---|---|
| Landmark and relation both right (F1) | **0.92** | 0.55 |
| Whole sentence right | **83%** | 44% |

| Finding 400 simulated callers per town, median miss | 1 fact | 2 | 3 | 4 |
|---|---|---|---|---|
| Kolmipur, Homing | 244 m | 122 m | 75 m | **57 m** |
| Kolmipur, pin on the first landmark named | 222 m | 222 m | 221 m | 221 m |
| Higuerón, Homing | 166 m | 96 m | 64 m | **51 m** |
| Higuerón, pin on the first landmark named | 149 m | 148 m | 147 m | 144 m |

With one fact there is nothing to gain. The difference comes from combining. When it says it is 90% sure, it is right 89% of the time in one town and 91% in the other.

The callers are simulated and share the finder's idea of what "behind" means, so treat these as the best case. The limits are listed in full under **Notes and proofs** in the app.

## What's inside

- A neural network of 397,837 parameters, trained from random weights for this job, with its forward pass written by hand in JavaScript. No model API and no server.
- Walking distance solved by fast marching over real ground, so "ten minutes from the market" goes round the river.
- One quantity, the detour `T(a,b) + T(b,c) − T(a,c)`, that gives "between", "past", "before" and "you've gone too far" their meaning.
- Questions ranked by mutual information, and asked only while the answer saves more time than it costs.
- A flock that is an exact sample of the probability and moves as few birds as possible when it changes.
- A WebGL2 renderer with no 3D library, and a flat fallback for older machines.
- All of the thinking in a worker, so the map never waits for it.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/MODEL_CARD.md](docs/MODEL_CARD.md), and [docs/PRODUCTION.md](docs/PRODUCTION.md) for what a real deployment would still need. [docs/UPGRADE.md](docs/UPGRADE.md) covers version 2.

## Working on it

```bash
npm install
npm run build      # src/ -> index.html
npm test           # 37 tests
npm run check      # types
npm run evaluate   # about four minutes
```

To retrain the network: `pip install jax optax numpy`, then `cd training && python3 train.py`.

## Keys

`1` to `4` switch modes, `5` cases, `6` places. `/` goes to the sentence, `Y` and `N` answer the first question, `K` keeps the case, `A` shows where to look first, `Ctrl Z` undoes. On the map, arrows move, `+` and `-` zoom, `[` and `]` turn. Press `?` in the app for the rest.

## Please note

Kolmipur and Higuerón are invented. This is a research prototype and has never been used by an emergency service. If you are in danger, call your local number.

MIT licence. Map data © OpenStreetMap contributors. Typeface: Anek by Ek Type.
