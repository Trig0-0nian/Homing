# Model card: the listener

**Job.** Read a spoken or typed description of a place and mark, for every word, whether it names a landmark, what kind, what relation it stands in, and whether a new thought starts there.

**Shape.** Words are split into hashed character pieces of two to four letters (8,192 buckets, 32 numbers each), averaged, passed through a 64-unit layer and two bidirectional GRU layers of 64 units each way. Four linear outputs. 397,837 parameters, stored as signed bytes, about 530 KB inside the page.

**Training.** 150,000 sentences from `training/grammar.py`: 38 kinds of landmark, 26 relations, distances, compass moves, filler, typing mistakes and mixed languages, in English, Bangla, Banglish and Spanish. 8,000 steps of 192 sentences with AdamW, about 20 minutes on two CPU cores. No pre-trained weights and no outside text.

**Tests.** Two sets were written by hand. `dev.json` (110 sentences) was used to find gaps in the grammar. `handwritten.json` (75 sentences) was written afterwards, never used to change the network, and is the one reported.

| | Sentences | F1 | Keywords, F1 | Whole sentence right |
|---|---|---|---|---|
| All | 75 | 0.92 | 0.55 | 83% |
| English | 30 | 0.89 | 0.56 | 73% |
| Bangla | 15 | 0.98 | 0.56 | 93% |
| Banglish | 15 | 0.88 | 0.52 | 80% |
| Spanish | 15 | 0.95 | 0.56 | 93% |

On 3,000 held-out generated sentences, per-word tags are 99.8% right. That number says little about real speech, which is why the hand-written set exists.

**Where it fails.** Long rambling sentences, pronouns ("the pond is far but the river is close" loses the "far"), and slang it hasn't met. Fifteen sentences per language is a small test, so read the per-language numbers loosely.

**What it has not been tested on.** Recordings of real calls, speakers outside the four languages, or anyone in distress. It should not decide where an ambulance goes.

**On your device.** Everything the network reads stays in the browser.
