# bld-trainer

3-Style, letter pair and parity trainer for blindfolded solving.

## Run

Requires Node 22.6 or newer.

```bash
npm run verify:cubing
npm test
npm run dev
npm run build
```

## Layers

    src/domain          models, scheduler, statistics, letter scheme, scramble generator
    src/infrastructure  storage, CSV/TSV import, cubing.js adapters, timer input
    src/application     use cases
    src/ui              React components, hooks, styles

## Import formats

CSV or TXT, header row optional. In CSV, quote commutators that contain a comma: `"[R' D' R, U]"`.

- Words: `pair, word`
- Commutators: `pair, commutator, category, buffer`
- Parity: `name, algorithm`

## Scramble rules

A single cycle through all 12 edges (or all 8 corners) is an odd permutation. Therefore:

| Scramble        | Edge targets         | Corner targets        |
| --------------- | -------------------- | --------------------- |
| Full, no parity | 10 (one edge solved) | 6 (one corner solved) |
| Full, parity    | 11                   | 7                     |
| Edges only      | 10                   | 0                     |
| Corners only    | 0                    | 6                     |

Targeted pairs need letters on distinct, non-buffer pieces. Buffers are UF and UFR.
The default lettering is Speffz; change it in Settings. Letters and buffers refer to your solving orientation; the scramble itself is always applied White top, Green front.

## Practice selection

Normally: due reviews, then unseen cards, then the soonest upcoming one. Counted over your drill attempts:

- every 8th pick is the least recently practiced card in the queue, however fast it is;
- every 4th pick is the least recently practiced "must practice" card, if any.

"Must practice" cards are also never scheduled more than 1 day ahead.

## Solve timer

Split modes: none, memo / execution, full breakdown (memo, then one press per commutator; parity is one step, executed between edges and corners). Splits of successful solves are added to the matching commutator cards, tagged "solve". They count in averages, rankings and graphs, not in scheduling, quota or mastery.

## Storage and export

Cards, attempts and solves are in IndexedDB with no history limit; settings and raw imports are in localStorage.

A V1 localStorage database is copied on first launch and left untouched. Export from the Library tab.

## Shortcuts

Training: Space reveal, stop, save. D failed. Esc discard. M must practice. C 3D cube.
Solve timer: Space start, split, save. Enter stop. Backspace undo split. D DNF. Esc discard.
Global: T theme. 1-7 tabs.

## Limits

- Imports, editing and training target 3x3.
- A card keeps one schedule shared by its word and commutator modes.
- A JSON export cannot be restored from inside the app yet.
