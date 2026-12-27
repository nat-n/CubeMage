# Solve mode

Use **Coach → Solve** for a full-cube route from the current position. It keeps the 3D player, move previews, undo, redo and AR turn cues. A quarter turn or a half turn of an outer face costs one move. Changing how you hold the cube costs none.

**Quick solve** stops the search for a minimum and loads the shortest verified route already found for this position. If tapped during initialisation it reuses the small tables and starts the two-phase solver directly. If the first search is already running, the next verified solution is used immediately. Quick solve leaves playback under your control. A new position defaults to optimal search.

## Search

The search runs in a dedicated browser worker. The two public functions in `dist/solver.js` operate on instances of the bundled Cube class.

- `fast(cube)` searches three choices of middle slice in both directions. It orients the pieces and places the slice edges, then finishes the permutations with a restricted move set. The first verified route is available while the solver tries to shorten it. There is no 20-move guarantee for this route.
- `optimal(cube, {candidate})` uses iterative deepening with admissible bounds. A verified candidate caps the search. The answer is optimal only after all shorter lengths have been excluded. The proof checks three projections of the cube, the corner permutation and the complete resulting state. It skips adjacent turns of the same face and fixes an order for commuting opposite faces.
- `init()` prepares the small transition and distance tables. For the full exact solver, call `build()` once or load its returned bytes with `attach(bytes)`. The worker verifies the SHA-256 digest of the cached table before accepting it. The small-table search can independently solve short positions with `optimal(cube, {light:true,maxDepth:12})`. A null result means no solution was established within that bound.

The large table represents 140,908,410 distances. It uses 16 symmetries and keeps the low two bits of each distance because a single move changes a distance by at most one. Construction uses four bits per entry. The packed result occupies 35,227,103 bytes in IndexedDB when available. No solver table is shipped with the page. The app remembers proven suffixes in memory and saves the current route with normal practice progress.

The initial fixed example has a precomputed shortest solution. Reversing its scramble gives an 18-turn upper bound. Both implementations of the exact search excluded all shorter paths. The shortcut is keyed by exact sticker state. Any changed position requires a fresh proof or an already proven suffix.

## Reproduction

Run `node tools/benchmark.cjs` from the project root for the six paired cases and 80 deterministic random cubes. Add `--starter` to repeat the full proof for the built-in example. Run `node tests/solver.cjs` and `node tests/solve-mode.cjs` for correctness, playback and cancellation checks. The reference breadth-first enumeration covers 46,741 distinct positions through depth four. Tests compare a sample of 518 positions against both exact search paths.

## Measurements

These are single-run measurements under Node.js 24 on an Intel Xeon Platinum 8573C. Timings exclude camera work, animation, initialisation and browser storage. The small tables took 0.69 s to initialise. The large table took an additional 10.44 s to build. A browser can reuse its cached copy.

| 80 fixed random positions | Median time to first route | Median to final fast route | 95th percentile | Final length | At most 20 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Small tables | 3.9 ms | 103.8 ms | 129.9 ms | 17–21 | 72/80 |
| Full tables | 3.7 ms | 67.2 ms | 393.1 ms | 17–20 | 80/80 |

The following comparison calls each algorithm directly with warm tables. The exact solver receives the two-phase route as its upper bound. The app skips the fast algorithm if its initial short search finds a solution.

| Proven length | Fast length | Fast time | Additional exact time |
| ---: | ---: | ---: | ---: |
| 4 | 10 | 0.24 ms | 0.56 ms |
| 8 | 13 | 0.23 ms | 0.14 ms |
| 12 | 16 | 0.18 ms | 0.83 ms |
| 14 | 19 | 0.86 ms | 115 ms |
| 15 | 19 | 9.39 ms | 287 ms |
| 16 | 19 | 9.96 ms | 13.13 s |

The starter proof through 17 moves expanded 206,590,831 search nodes. The first version took 350.9 seconds. Testing the strongest projection first and packing the table reduced the measured proof time to 326.6 seconds and halved the table size. Hard positions can take much longer. These figures do not predict a particular phone's performance.

## Algorithm references

- [Herbert Kociemba on optimal solvers and three-axis bounds](https://kociemba.org/math/optimal.htm)
- [Symmetry reduction and pruning tables](https://kociemba.org/math/pruning.htm)
- [The 20-move bound in the half-turn metric](https://www.cube20.org/)
