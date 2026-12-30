# Generic Sudoku Solver & Interactive Visualizer — The Art of Logic

An editorial-grade, publication-ready **Sudoku Solver** and **Interactive Step-by-Step Visualizer** built around **64-bit bitmask candidate tracking**, **worklist-driven constraint propagation** (_Naked Singles_ & _Hidden Singles_), the **Minimum Remaining Values (MRV)** heuristic, **fail-fast contradiction detection**, and **LIFO-undo recursive backtracking**.

Designed to be walked through live or studied independently — every concept below builds **from plain-English human intuition up to bit-level execution**, backed by **real step-by-step traces** and **custom diagrams** pulled directly from the solver.

> **Interactive Companion:** **[Open Live Sudoku Visualizer](https://shivmore8215.github.io/CopyrightWork-Sudoku-Showcase/SudokuVisualizer)** _(defaults to `9×9 Medium` · supports any `R×C` sub-grid size `4×4`, `6×6`, `9×9`, `12×12`, `16×16` up to `64×64` · includes live `Compare methods` benchmarks)_  
> **Reference Engine:** [SudokuSolverOptimized.java](SudokuSolverOptimized.java)

---

### Choose Your Reading Path

- **First time here?** Start with the [12-Step Execution Flow Overview](#how-the-solver-executes-12-step-architecture-flow) and [Section 1: Deep Glossary & Upfront Validation](#1-start-here-deep-glossary--upfront-validation) — every concept starts from human paper intuition before showing code.
- **Exploring live?** Keep [Visual Shortcuts & Memory Stack Symbols](#visual-shortcuts-controls--shorthand-notations) open alongside the [Interactive Visualizer](https://shivmore8215.github.io/CopyrightWork-Sudoku-Showcase/SudokuVisualizer).
- **Reviewing architecture & benchmarks?** Follow Phases A–D straight through [Section 9: All 12 Core Algorithmic Optimizations](#9-core-algorithmic-optimizations-complete-12-step-map) and [Section 11: Comparison with Traditional Methods](#11-comparison-with-traditional-solving-methods).

![Interactive Visualizer Reference](assets/images/SudokuVisualizer.png)

### Visual Shortcuts, Controls & Shorthand Notations

Use this quick key to read every shortcut, control badge, and Call Stack symbol in the visualizer:

#### Keyboard & Touch Controls

| Mode          | Control / Key                       | Action                                                                                |
| ------------- | ----------------------------------- | ------------------------------------------------------------------------------------- |
| **Playback**  | `Space`                             | Play / Pause automatic step-by-step animation (outside open dropdowns/dialogs)        |
| **Playback**  | `→` / `←`                           | Step forward (`Next step`) or backward (`Previous`) one solver decision               |
| **Playback**  | `Home` / `End`                      | Jump to `Step 0` (initial clues) or jump to the final solved step                     |
| **Playback**  | `Speed` slider (`0.2×`–`Max`)       | Adjust step interval smoothly (`1.0×` default); live multiplier pill reflects setting |
| **Global**    | `Esc`                               | Close the topmost open dialog modal or menu dropdown and restore focus                |
| **Edit Grid** | On-screen Keypad (`1`–`N`, `Erase`) | Tap digits directly beneath the board while editing (shows live conflict count pill)  |
| **Edit Grid** | `1`–`9` _(or multi-digit `1`–`N`)_  | Type a clue into the selected cell (`0` or `Backspace`/`Delete` clears)               |
| **Edit Grid** | `←` `→` `↑` `↓`                     | Move the active edit cursor across the grid                                           |
| **Edit Grid** | `Enter`                             | Finish editing (**Done & Solve**) and run the solver on your custom board             |
| **Edit Grid** | `Esc`                               | Cancel edit changes and restore the previous puzzle cleanly                           |

#### Visual Shorthands & Memory Call Stack Symbols

| Shortcut / Symbol           | Meaning in the Visualizer                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **`30 / 81` & `% filled`**  | Live completion pill and stats progress bar showing how many cells are currently filled                      |
| **`R#C#`** _(e.g., `R1C3`)_ | 1-based grid coordinate: **R**ow `#`, **C**olumn `#` (e.g., `R1C3 = 2` means Row 1, Column 3 set to `2`)     |
| **`N×N · R×C boxes`**       | Full board dimension (`N×N`) tiled by sub-grid boxes of `R` rows × `C` columns (e.g., `9×9 · 3×3 boxes`)     |
| **`MRV`**                   | **Minimum Remaining Values** — chooses the empty cell with the fewest legal candidates when guessing         |
| **`LIFO`**                  | **Last-In, First-Out** — placements and stack frames unwind in exact reverse order during backtracking       |
| **`D0`, `D1`, `D2`…**       | **Recursion Depth** (`D0` = pure deduction with 0 guesses; `D1+` = nested hypothesis depths)                 |
| **`solveBoard(init)`**      | Root function call at **`STACK BASE (BOTTOM)`** running initial constraint propagation                       |
| **`solveBoard(R#C# = v)`**  | Recursive call frame testing guess `v` at cell `R#C#` (stacked upward toward **`↑ TOP OF STACK`**)           |
| **`#0`, `#1`, `#2`…**       | Memory stack frame slots ordered from bottom (`#0`) to top                                                   |
| **`SP →`**                  | **Stack Pointer** highlighting the currently executing top frame (`ERR #k` on dead end, `OK #k` when solved) |
| **`POP ↶`**                 | Top frame failing (`return false`) and popping off the memory stack during a **Backtrack** step              |
| **`RET ↵`**                 | Immediate caller frame receiving `false` from the popped child and **`RESUMING`**                            |
| **`│`**                     | Paused parent frame **`WAITING`** below on an active deeper recursive call                                   |
| **`rem:`**                  | Remaining untested candidate values for that guessed cell (e.g., `rem: 3` or `rem: none`)                    |
| **`Unit peer`** _(legend)_  | Soft cell tint showing all row, column, and box cells coupled to the current deduction step                  |

_(Tip: Click or press `Enter`/`Space` on any guess frame inside the **Call stack** panel to jump focus to that cell on the grid, or toggle **Pencil marks** to inspect live legal candidates in every blank cell.)_

---

### How the Solver Executes: 12-Step Architecture Flow

Everything below follows the exact **4-phase, 12-step runtime execution graph** from **`How It Works & Research Architecture`** in [SudokuVisualizer](SudokuVisualizer). On the docs site, hover any node or connecting arrow to inspect **why** it runs, and **click any node or edge to jump straight to its deep-dive section below**:

```text
  PHASE A — Setup & State Representation (Constructor + solve())
  [1. Lookup Tables] ──▶ [2. Unit Lookups] ──▶ [3. Live Empty-Cell List] ──▶ [4. Candidate Masks]
                                                                                       │
                                                                    solveBoard(NONE)   ▼
  PHASE B & C — Worklist Queuing & Propagation Loop (propagate())         [5. Primitive Worklists]
  ┌──────────────────────────▶ [6. Filled-Peer Skipping] ◀── (Naked/Hidden/Guess) ─────┘
  │                                      │
  │                                      ▼
  │                            [7. Worklist Dedup] ──▶ [8. Worklist Propagation]
  │                                    ▲                 │         │
  │                       Naked Single │                 │ cellQ=∅ │ mask == 0
  │                       placed ──────┘                 ▼         │
  │                                          [9. Complete-Unit Skip] │
  │                                                      │         │
  │                                          unit ≠ full ▼         │
  └─── Hidden Single placed ◀───────────────── [10. Hidden Singles] │
                                                   │     │         │
                                      Fixed point  │     │ Unit    │
                                                   ▼     │ fail    │
  PHASE C & D — Branching & Unwind        [11. MRV Selection]      │
  ┌── Guess bit & recurse (to Step 6) ───────┘     │     │         │
  │                                  best == NONE  │     ▼         ▼
  │                                                ▼   [12. Undo Log]
  │                                            [Solved]      │
  └────────────────────── LIFO Unwind & Retry next bit ──────┘
```

| Phase       | Step & Name                   | Human Brain Counterpart                            | Why This Step Exists (`SudokuSolverOptimized.java`)                                    | Deep-Dive Link                                           |
| :---------- | :---------------------------- | :------------------------------------------------- | :------------------------------------------------------------------------------------- | :------------------------------------------------------- |
| **Phase A** | **1. Lookup Tables**          | Instantly knowing which row/col/box a cell is in   | Precomputes 6 index tables once in constructor to eliminate `/` and `%` inside loops   | [Step 1](#step-1-lookup-tables) |
| **Phase A** | **2. Unit Lookups**           | Seeing a cell's 20 intersecting neighbors          | Precomputes `unitCellsCache[3][N][N][2]` once so searches allocate zero arrays         | [Step 2](#step-2-unit-lookups) |
| **Phase A** | **3. Live Empty-Cell List**   | Skipping printed clues permanently                 | Chains only blank cells (`emptyPrev[]`/`emptyNext[]`) for `O(1)` removal & restoration | [Step 3](#step-3-live-empty-cell-list) |
| **Phase A** | **4. Candidate Masks**        | Crossing out seen digits across row, col, & box    | Packs availability into `long[]` masks (`rowUsed`/`colUsed`/`boxUsed`) up to `N ≤ 64`  | [Step 4](#step-4-candidate-masks) |
| **Phase B** | **5. Primitive Worklists**    | Keeping a live mental to-do list of impacted work  | Frame-local `IntDeque` rings (`cellQueue`, `unitQueue`) avoid boxing & GC pauses       | [Step 5](#step-5-primitive-worklists) |
| **Phase B** | **6. Filled-Peer Skipping**   | Checking only still-empty neighbors when writing   | `enqueueCellIfNeeded()` discards `board[r][c] != 0` immediately                        | [Step 6](#step-6-filled-peer-skipping) |
| **Phase B** | **7. Worklist Dedup**         | Avoiding re-checking the same neighbor twice       | Generation stamps (`currentGeneration++`) prevent duplicate queueing in `O(1)`         | [Step 7](#step-7-worklist-dedup) |
| **Phase C** | **8. Worklist Propagation**   | Filling every **Lone Survivor** (Naked Single)     | Drains `cellQueue` first (`isSingleBit`), cascades peers (`8→6`), or halts (`8→12`)    | [Step 8](#step-8-worklist-propagation) |
| **Phase C** | **9. Complete-Unit Skip**     | Ignoring already-completed rows, cols, & boxes     | `unitUsed == fullMask` bypasses solved units in one bit comparison                     | [Step 9](#step-9-complete-unit-skip) |
| **Phase C** | **10. Hidden Singles**        | Asking *"Where can digit 7 still go in this box?"* | Single-pass `seenOnce`/`seenTwice` isolates sole homes (`10→6`) & catches unit fails   | [Step 10](#step-10-hidden-singles) |
| **Phase C** | **11. MRV Selection**         | Picking a **50/50 split** when pure scanning stalls| Walks `emptyHead` (`findBestCell()`); exits **Solved** on `NONE` or recurses (`11→6`)  | [Step 11](#step-11-mrv-selection) |
| **Phase D** | **12. Undo Log**              | Spotting a clash & erasing back to the last guess  | Unwinds forced moves in reverse **LIFO** order in `O(1)` per cell (`12→11`)            | [Step 12](#step-12-undo-log) |

#### Control-Flow Edge Transitions (Why Every Decision Is Made)

| Edge Transition     | Trigger / Condition                 | Why This Decision Happens                                                                               | Jump To                                                                                    |
| :------------------ | :---------------------------------- | :------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------- |
| **`1 → 2`**         | Constructor · Coordinate Map        | Band tables let `computeUnitCells()` index rows, cols & rectangular `R×C` boxes without runtime math     | [Step 2](#step-2-unit-lookups)                                                           |
| **`2 → 3`**         | `solve()` · Init Frontier           | `isValidBoard()` rejects invalid/duplicate boards; `initEmptyCellList()` threads remaining blanks       | [Step 3](#step-3-live-empty-cell-list)                                                   |
| **`3 → 4`**         | `solve()` · `markUsed()`            | Initial clues populate `rowUsed`/`colUsed`/`boxUsed` so every node in `emptyHead` knows legal digits    | [Step 4](#step-4-candidate-masks)                                                        |
| **`4 → 5`**         | `solveBoard(NONE)` → `propagate()`  | Enters propagation before any guessing, seeding all blanks & `3N` units into primitive `IntDeque`s      | [Step 5](#step-5-primitive-worklists)                                                    |
| **`5 → 6`**         | Queue Seeding · Dirty Scope         | Only empty peers of newly changed squares can lose candidates; solved squares stay untouched            | [Step 6](#step-6-filled-peer-skipping)                                                   |
| **`6 → 7`**         | Generation Check                    | Intersecting row & box peers would enqueue twice; stamping `currentGeneration` admits each at most once | [Step 7](#step-7-worklist-dedup)                                                         |
| **`7 → 8`**         | `cellQueue ≠ ∅`                     | Unique candidate cells drain through cheap `O(1)` `candidateMask` checks ahead of `N`-cell unit sweeps  | [Step 8](#step-8-worklist-propagation)                                                   |
| **`8 → 6`**         | `isSingleBit(mask) == true`         | Placing a Naked Single logs to `IntArrayList` and feeds newly constrained empty neighbors back to queue | [Step 8 Cascade](#step-by-step-real-example--cascade-easy-classic-step-1--r5c5--5)         |
| **`8 → 9`**         | `cellQueue = ∅, unitQueue ≠ ∅`      | Unit sweeps run only after all cheaper cell-level Naked Single waves have settled                       | [Step 9](#step-9-complete-unit-skip)                                                     |
| **`9 → 10`**        | `unitUsed ≠ fullMask`               | Only incomplete units can yield missing digits via `seenOnce`/`seenTwice` sweeps                        | [Step 10](#step-10-hidden-singles)                                                       |
| **`10 → 6`**        | Hidden Single Placed                | Locking a Hidden Single tightens its perpendicular units, re-waking peers so new Naked Singles fire     | [Step 10 Real Example](#step-by-step-real-example-medium-step-3--r5c1--7-in-column-1)      |
| **`10 → 11`**       | Fixed Point (`queues empty`)        | Both queues emptied without contradiction; deterministic singles exhausted, triggering MRV branching    | [Step 11](#step-11-mrv-selection)                                                        |
| **`11 → 6`**        | `minCount >= 2` · Recurse           | Places tightest candidate digit & recurses into `solveBoard(placedCode)` to test its ripple effect     | [Step 11](#step-11-mrv-selection)                                                        |
| **`11 → Solved`**   | `bestCellCode == NONE`              | Empty list exhausted cleanly without conflict; returns `true` immediately up the call stack            | [Section 10 Benchmarks](#10-end-to-end-architecture--puzzle-benchmarks)                    |
| **`8 → 12`**        | `mask == 0` (Cell Contradiction)    | Blank square hit `0` legal bits; stops dead-end deduction at once and unwinds frame slice               | [Case A: Cell Contradiction](#case-a--cell-contradiction-8--12-candidatemask--0)           |
| **`10 → 12`**       | Unit Missing-Digit Contradiction    | Unplaced digit vanished from every cell in unit; stops immediately for LIFO Undo rollback               | [Case B: Unit Contradiction](#case-b--unit-missing-digit-contradiction-10--12-fullmask--seenonce--unitused--0) |
| **`12 → 11`**       | `undo(board, log)` -> `return false`| Restores frame placements in reverse LIFO order (`O(1)` links) so parent MRV retries next candidate     | [Step 12](#step-12-undo-log)                                                             |

---

## Table of Contents

- [Visual Shortcuts & Memory Stack Symbols](#visual-shortcuts-controls--shorthand-notations)
- [How the Solver Executes: 12-Step Architecture Flow](#how-the-solver-executes-12-step-architecture-flow)

1. [Start Here: Deep Glossary & Upfront Validation](#1-start-here-deep-glossary--upfront-validation)
2. [Phase A (`Steps 1–4`): Setup, Geometry & 64-Bit Candidate Masks](#2-phase-a-steps-14-setup-geometry--64-bit-candidate-masks)
   - [Step 1: Lookup Tables](#step-1-lookup-tables)
   - [Step 2: Unit Lookups](#step-2-unit-lookups)
   - [Step 3: Live Empty-Cell List](#step-3-live-empty-cell-list)
   - [Step 4: Candidate Masks](#step-4-candidate-masks)
3. [Phase B (`Steps 5–7`): Primitive Worklists, Peer Pruning & Dedup](#3-phase-b-steps-57-primitive-worklists-peer-pruning--dedup)
   - [Step 5: Primitive Worklists](#step-5-primitive-worklists)
   - [Step 6: Filled-Peer Skipping](#step-6-filled-peer-skipping)
   - [Step 7: Worklist Dedup](#step-7-worklist-dedup)
4. [Phase C (`Step 8`): Worklist Propagation — Naked Singles](#4-phase-c-step-8-worklist-propagation--naked-singles)
5. [Phase C (`Steps 9–10`): Complete-Unit Skip & Hidden Singles](#5-phase-c-steps-910-complete-unit-skip--hidden-singles)
   - [Step 9: Complete-Unit Skip](#step-9-complete-unit-skip)
   - [Step 10: Hidden Singles](#step-10-hidden-singles)
6. [Phase C (`Step 11`): Fixed Point, MRV Selection & Branching](#6-phase-c-step-11-fixed-point-mrv-selection--branching)
7. [Fail-Fast Triggers (`8 → 12` & `10 → 12`): Dual Contradiction Detection](#7-fail-fast-triggers-8--12--10--12-dual-contradiction-detection)
8. [Phase D (`Step 12`): Recursive Backtracking & the LIFO Undo Log](#8-phase-d-step-12-recursive-backtracking--the-lifo-undo-log)
9. [Core Algorithmic Optimizations (Complete 12-Step Map)](#9-core-algorithmic-optimizations-complete-12-step-map)
10. [End-to-End Architecture & Puzzle Benchmarks](#10-end-to-end-architecture--puzzle-benchmarks)
11. [Comparison with Traditional Solving Methods](#11-comparison-with-traditional-solving-methods)
    - [At-a-Glance Scorecard & Visual Traversal Patterns](#at-a-glance-scorecard--visual-traversal-patterns)
    - [Full Uncapped 9×9 Benchmark Numbers Across All 5 Presets](#full-uncapped-99-benchmark-numbers-across-all-5-presets)
    - [11.1 vs. Simple (Standard) Backtracking](#111-vs-simple-standard-backtracking)
    - [11.2 vs. Reverse Backtracking](#112-vs-reverse-backtracking)
    - [11.3 vs. Spiral Backtracking](#113-vs-spiral-backtracking)
    - [11.4 vs. Best-First Search](#114-vs-best-first-search)
    - [11.5 vs. Dancing Links (DLX — Knuth's Algorithm X)](#115-vs-dancing-links-dlx--knuths-algorithm-x)
    - [11.6 Honest Limits of Our Solver](#116-honest-limits-of-our-solver)
12. [Repository Authors](#12-repository-authors)

---

## 1. Start Here: Deep Glossary & Upfront Validation

Before tracing Steps `1 → 12`, make sure every domain concept, data-structure term, and integer encoding inside [SudokuSolverOptimized.java](SudokuSolverOptimized.java) is crystal clear.

![Board Anatomy: Cells, Coordinates, Units & 20 Peers](assets/images/01-board-anatomy-and-peers.png)

_How to read this diagram: Center focus sits on `R5C5` — highlighting its 3 intersecting units (Row 5, Column 5, and Box 5) and all 20 directly constrained peer squares._

### Deep Term-by-Term Architecture Glossary

#### A. Board, Coordinate & Generic `R×C` Sub-Grid Terms

| Term                     | Exact Definition & Purpose                                                                                                                                         | Formula / Field in Code                                                   |
| :----------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ |
| **Cell & `code`**        | One single square on an `N × N` Sudoku board (`81` squares on `9×9`). Packed into one non-negative integer so queues and linked lists store `int` primitives, never `int[]` tuples. | `encodeCell(row, col) = row * n + col` (`0` to `n*n - 1`)                 |
| **`boxRows` × `boxCols`**| Height and width of each sub-grid box. Not restricted to square boxes (`3×3`): supports rectangular boards like `2×3` (`6×6`), `3×4` (`12×12`), or `4×4` (`16×16`).  | `n = boxRows * boxCols` (`n <= 64`)                                       |
| **`boxesAcross`**        | Number of box columns spanning left-to-right across the grid (for `6×6` with `2×3` boxes, `boxesAcross = 6 / 3 = 2`; for `9×9`, `9 / 3 = 3`).                      | `boxesAcross = n / boxCols`                                               |
| **`boxIndex(r, c)`**     | Maps `(row, col)` to its sequential `0 .. n-1` box ID in row-major order across the box bands cleanly using precomputed arrays.                                      | `rowBoxBand[row] * boxesAcross + colBoxBand[col]`                         |
| **Coordinate (`R#C#`)**  | Human 1-based address (**R**ow `#`, **C**olumn `#`), e.g. `R5C5`. Code uses 0-based `row = 4, col = 4`.                                                           | `cellRowTable[code]`, `cellColTable[code]`                                |
| **Given (Clue) vs Blank**| Starting fixed digits (`!= 0`) vs unsolved positions (`0`). Given cells stay permanently out of `emptyHead` and are marked upfront via `markUsed()`.                  | Tested via `board[row][col] != 0`                                         |
| **Unit (`unitCode`)**    | Any group of `N` cells requiring digits `1..N` once (`3N` total units: `N` rows + `N` columns + `N` boxes; `27` on `9×9`). Packed into `0 .. 3n - 1`.             | `encodeUnit(t, idx) = t * n + idx`; `UNIT_ROW=0, UNIT_COL=1, UNIT_BOX=2` |
| **Peer**                 | Any square sharing a Row, Column, or Box with cell `(r, c)`. Every square on an `N×N` board has `(N-1) + (N-1) + (boxRows-1)(boxCols-1)` = `3N - boxRows - boxCols` distinct peers (`20` on `9×9`). | Visited in `enqueuePeers(row, col, ...)`                                  |

#### B. Bitmask, Queue & Memory Terms

| Term                              | Exact Definition & Deep Purpose                                                                                                                                                 | Formula / Mechanism in Code                                               |
| :-------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------ |
| **Bit (`1L << (v - 1)`)**         | Maps digit `v ∈ [1, N]` to bit index `v - 1` inside a signed 64-bit Java `long` (or JS `BigInt`). Zero array allocation per set operation.                                         | `bit = 1L << (value - 1)`                                                 |
| **`fullMask`**                    | A mask whose lowest `N` bits are all `1` (all legal digits `1..N`). When `n == 64`, `1L << 64` wraps in Java (`64 % 64 = 0`), so the constructor sets `-1L` (all 64 bits `1`) explicitly! | `(n == 64) ? -1L : (1L << n) - 1L`                                        |
| **`rowUsed`/`colUsed`/`boxUsed`** | Three `long[n]` arrays tracking which digits already occupy each Row, Column, and Box. Set with `&#124;= bit` (`place`/`markUsed`), cleared with `&= ~bit` (`unplace`).               | Computed in `candidateMask()` & `unitUsedMask()`                          |
| **`candidateMask(r, c)`**         | Computes all legal digits remaining at `(r, c)` in 3 CPU instructions by combining used masks across its 3 units (`&#124;`), inverting (`~`), and masking to `fullMask`.               | `fullMask & ~(rowUsed[row] &#124; colUsed[col] &#124; boxUsed[boxIndex(r, c)])`   |
| **`isSingleBit(mask)`**           | O(1) power-of-two test returning `true` iff **exactly one** candidate bit is `1` (a Naked Single). `Long.numberOfTrailingZeros(mask) + 1` extracts that digit directly.        | `mask != 0L && (mask & (mask - 1)) == 0L`                                 |
| **Sentinel `NONE = -1`**          | Reserved invalid code marking empty linked-list ends (`emptyHead == -1`) and signaling full-board root initialization (`solveBoard(board, NONE)`).                               | `private static final int NONE = -1;`                                     |
| **Live Empty Doubly Linked List** | Four primitives (`emptyHead`, `emptyTail`, `emptyPrev[]`, `emptyNext[]`) chaining only blank squares so MRV never walks solved clues and unlinks/restores in `O(1)`.              | `initEmptyCellList()`, `removeEmptyCell()`, `restoreEmptyCell()`          |
| **`IntDeque` & `IntArrayList`**   | Custom primitive array structures backing `cellQueue`, `unitQueue`, and per-frame `log`, storing raw `int` codes without `Integer` object boxing.                               | Inner classes `IntDeque` (circular ring) & `IntArrayList`                 |
| **`currentGeneration`**           | Monotonic counter (`long`) incremented at the start of every `propagate()` call. Compares `cellPendingGeneration[code]` / `unitPendingGeneration[code]` to deduplicate queues without clearing arrays. | Cleared to `0L` upon `poll()`, stamped `currentGeneration` on add         |
| **`unitCellMaskScratch[i]`**      | Preallocated `long[n]` scratch buffer capturing cell masks during pass 1 of `checkHiddenSingles()` so pass 2 places discovered Hidden Singles without recomputing `candidateMask()`. | Single shared `long[n]` reused across every call                          |
| **`seenOnce` & `seenTwice`**      | Pair of bitmasks accumulated across a unit's blank cells: `seenOnce` marks digits appearing `>= 1` time; `seenTwice` catches collisions (`>= 2`); `seenOnce & ~seenTwice` extracts digits with a sole home. | Computed in `checkHiddenSingles()`                                        |
| **Fixed Point & Contradiction**   | **Fixed Point** = both worklists empty without conflict (`propagate()` returns `true`). **Contradiction** = a blank square hit `mask == 0` OR a unit's missing digit fits zero cells (`propagate()` returns `false`). | Triggers MRV branch (`Fixed Point`) or LIFO `undo()` (`Contradiction`)    |
| **LIFO & Backtracking**           | **Last-In, First-Out**: walking `IntArrayList log` backwards (`log.size()-1` down to `0`) clears placements in exact reverse chronological order before caller unplaces its failed guess. | `undo(board, log)` + `unplace(row, col, value)`                           |

### Upfront Validation (`isValidBoard` — Before Step 1 Executes)

Before allocating bitmask state or touching `emptyHead`, `solve(board)` invokes `isValidBoard(board)` in a single `O(N²)` pass (`SudokuSolverOptimized.java:620–652`):

1. **Structural Dimension Check:** Confirms `board != null`, `board.length == n`, and every row satisfies `board[row] != null && board[row].length == n` (rejects jagged or null inputs safely).
2. **Range Check:** Rejects any entry `< 0` or `> n`.
3. **One-Pass Bitwise Duplicate Detection:** Maintains scratch masks `rowSeen[n]`, `colSeen[n]`, and `boxSeen[n]`. For every non-zero clue, it sets `bit = 1L << (value - 1)` and checks `(rowSeen[row] & bit) != 0 || (colSeen[col] & bit) != 0 || (boxSeen[box] & bit) != 0`. For instance, the built-in **Invalid Test** puts two `5`s in Row 1 (`R1C1 = 5`, `R1C2 = 5`) — caught immediately before any search allocation occurs.

---

## 2. Phase A (`Steps 1–4`): Setup, Geometry & 64-Bit Candidate Masks

Once constructor validation passes (`boxRows > 0`, `boxCols > 0`, `boxRows * boxCols <= 64`) and `solve(board)` validates clues, Phase A executes **Steps 1 → 4** in strict order.

### Step 1: Lookup Tables

**Why this optimization exists:** Every peer scan, candidate check, and unit push needs a cell's row, column, sub-grid band, and unit decomposition (`code / n`, `code % n`, `row / boxRows`, `col / boxCols`). Executing integer division and modulo instructions millions of times inside tight loops wastes CPU cycles.

The constructor builds **six precomputed `int[]` arrays once**:

| Lookup Table          | Array Size | Precomputed Formula       | Used By                                     | Purpose                                              |
| :-------------------- | ---------: | :------------------------ | :------------------------------------------ | :--------------------------------------------------- |
| **`rowBoxBand[r]`**   |        `N` | `r / boxRows`             | `boxIndex()`, `enqueuePeers()`              | Finds vertical sub-grid band (`0 .. boxCols-1`)      |
| **`colBoxBand[c]`**   |        `N` | `c / boxCols`             | `boxIndex()`, `enqueuePeers()`              | Finds horizontal sub-grid band (`0 .. boxesAcross-1`)|
| **`cellRowTable[k]`** |       `N²` | `k / n`                   | `cellRow(code)`                             | Unpacks `row` from `cellCode` in 1 array read        |
| **`cellColTable[k]`** |       `N²` | `k % n`                   | `cellCol(code)`                             | Unpacks `col` from `cellCode` in 1 array read        |
| **`unitTypeTable[u]`**|       `3N` | `u / n` (`0`, `1`, or `2`)| `unitType(code)`                            | Unpacks Row / Col / Box from `unitCode`              |
| **`unitIndexTable[u]`**|      `3N` | `u % n` (`0 .. N-1`)      | `unitIndex(code)`                           | Unpacks unit number `0..N-1` from `unitCode`         |

**Worked Examples (Square `9×9` vs. Rectangular `6×6`):**
- On **`9×9` (`boxRows = 3, boxCols = 3, boxesAcross = 3`)**: Cell `R5C5` (`row = 4, col = 4`) has `cellCode = 4 * 9 + 4 = 40`. Unpacking `cellRowTable[40] = 4` and `cellColTable[40] = 4` avoids division, and `boxIndex(4, 4) = rowBoxBand[4] * 3 + colBoxBand[4] = 1 * 3 + 1 = 4` (**Box 5**, 0-based `4`).
- On **rectangular `6×6` (`boxRows = 2, boxCols = 3, boxesAcross = 6 / 3 = 2`)**: Cell `R4C5` (`row = 3, col = 4`) has `rowBoxBand[3] = 3 / 2 = 1` and `colBoxBand[4] = 4 / 3 = 1`, giving `boxIndex(3, 4) = 1 * 2 + 1 = 3` (**Box 4**, middle-right `2×3` box). Box starting row/col in `enqueuePeers()` is simply `rowBoxBand[r] * boxRows` and `colBoxBand[c] * boxCols`.

> **Edge `1 → 2` (Coordinate Map → `3N` Units):** With `rowBoxBand`, `colBoxBand`, and `boxesAcross` ready, the constructor immediately invokes `buildUnitCellsCache()` to pre-index all `3N` units.

---

### Step 2: Unit Lookups

**Why this optimization exists:** Calling `computeUnitCells()` repeatedly during Hidden Single scans would allocate fresh `int[n][2]` 2D arrays on every unit check—creating megabytes of heap churn during deep recursion.

`buildUnitCellsCache()` precomputes a 4D lookup structure **`unitCellsCache[3][n][n][2]`** once per solver instance (`486` ints for `9×9`):
- **Dimension 1 (`0..2`):** Unit type (`UNIT_ROW = 0`, `UNIT_COL = 1`, `UNIT_BOX = 2`).
- **Dimension 2 (`0..N-1`):** Which row, column, or rectangular box index (`unitIndex`).
- **Dimension 3 (`0..N-1`):** Sequential slot `i` inside that unit (`0 .. n-1`).
- **Dimension 4 (`0..1`):** `[0] = row`, `[1] = col`.

For rectangular boxes (`unitType == UNIT_BOX`), `computeUnitCells()` derives the box grid origin cleanly via `boxRowIndex = unitIndex / boxesAcross` and `boxColIndex = unitIndex % boxesAcross`, then walks `[startRow .. startRow + boxRows) × [startCol .. startCol + boxCols)`.

> **Edge `2 → 3` (Static Geometry → Dynamic Frontier):** Once static unit coordinates and lookup tables exist, `solve()` validates input clues (`isValidBoard()`) and threads all blank squares into the doubly linked empty-cell frontier (`initEmptyCellList()`).

---

### Step 3: Live Empty-Cell List

**Why this optimization exists:** When MRV (`findBestCell()`) looks for the tightest remaining square on a `16×16` (`256` cells) or `25×25` (`625` cells) grid, looping over all `N²` squares wastes time skipping already-solved digits and fixed clues.

Instead of allocating Java `Node` objects, the solver packs a **zero-object doubly linked list** across two flat `int[n * n]` arrays and two sentinel pointers:
- **`emptyHead`:** `cellCode` of the first empty square (`NONE = -1` when solved!).
- **`emptyTail`:** `cellCode` of the last empty square.
- **`emptyPrev[code]` / `emptyNext[code]`:** Links connecting only blank squares (`initEmptyCellList()` skips every clue `!= 0` permanently).

**Worked Pointer Trace (Why `removeEmptyCell` + `restoreEmptyCell` is `O(1)`):**
Suppose 3 blank cells remain in sequence: `[code 12] ↔ [code 40] ↔ [code 58]`:
1. `place()` sets digit at `40` and calls `removeEmptyCell(40)`:
   - Reads `p = emptyPrev[40] = 12` and `nx = emptyNext[40] = 58`.
   - Rewires neighbors: `emptyNext[12] = 58` and `emptyPrev[58] = 12` (or updates `emptyHead` / `emptyTail` if `p == NONE` or `nx == NONE`).
   - **Crucial detail:** Code `40` still holds `emptyPrev[40] = 12` and `emptyNext[40] = 58` untouched!
2. Later, if a guess fails and placements unwind in **reverse (LIFO) order**, `12` and `58` are guaranteed to be restored (or still active) when `restoreEmptyCell(40)` executes:
   - Reads frozen `p = 12`, `nx = 58` on `40` and simply sets `emptyNext[12] = 40` and `emptyPrev[58] = 40` — splicing `40` right back into its exact original spot in **strict `O(1)`**!

> **Edge `3 → 4` (`solve()` · `markUsed()`):** Now that only empty squares live in `emptyHead`, `solve()` scans the initial clues once and calls `markUsed()` so every blank node in the list immediately queries its remaining legal digits in `O(1)`.

---

### Step 4: Candidate Masks

#### Why Naive Candidate Tracking Fails

Creating `boolean[n + 1]` or `HashSet<Integer>` sets per blank cell slows down candidate intersection and makes recursive backtracking expensive to save and restore.

#### Bit-Level Architecture (`markUsed()`, `candidateMask()`, `place()`, `unplace()`)

A single 64-bit `long` (Java) or `BigInt` (JS visualizer) packs digit availability for every grid size up to **`N = 64`** (`8×8` boxes):

|   Digit   | Bit Shift (`1L << (v - 1)`) | 9-Bit Binary (`987654321`) | Decimal | Meaning                     |
| :-------: | :------------------------- | :------------------------: | ------: | :-------------------------- |
|  **`1`**  | `1L << 0`                  |        `000000001`         |     `1` | Digit 1 bit                 |
|  **`2`**  | `1L << 1`                  |        `000000010`         |     `2` | Digit 2 bit                 |
|  **`5`**  | `1L << 4`                  |        `000010000`         |    `16` | Digit 5 bit                 |
|  **`9`**  | `1L << 8`                  |        `100000000`         |   `256` | Digit 9 bit                 |
| **`1–9`** | `(1L << 9) - 1L`           |        `111111111`         |   `511` | `fullMask` (all 9 digits)   |
| **`1–64`**| `-1L` _(special `n == 64`)_ | `64` ones (`0xFFFF...`)   |  `-1L`  | Avoids Java `1L << 64 == 1L`|

- **`rowUsed[n]`, `colUsed[n]`, `boxUsed[n]`:** Initial clues call `markUsed(row, col, value)` (`|= bit`). Active deductions call `place(row, col, value)` (`markUsed` + `removeEmptyCell`), and backtracking calls `unplace(row, col, value)` (`&= ~bit` across all 3 arrays + `restoreEmptyCell`).

#### Real Example: Computing `candidateMask()` for `R5C5` in `Easy (Classic)`

![Bitmasks: Representing All 9 Candidates in a Single Integer](assets/images/02-bitmask-candidates.png)

_How to read this diagram: Three unit masks combine with bitwise OR (`|`), then invert (`fullMask & ~used`) to reveal bit 4 (`5`) as the sole remaining legal bit._

At Step 0 of **Easy (Classic)** on cell `R5C5` (`row = 4, col = 4, box = 4`):

1. `rowUsed[4]` = `{1, 3, 4, 8}` → binary `010001101`
2. `colUsed[4]` = `{1, 2, 6, 7, 8, 9}` → binary `111100011`
3. `boxUsed[4]` = `{2, 3, 6, 8}` → binary `010100110`

```java
long mask = fullMask & ~(rowUsed[row] | colUsed[col] | boxUsed[boxIndex(row, col)]);
```

- `rowUsed[4] | colUsed[4] | boxUsed[4]` = `111101111` (`{1, 2, 3, 4, 6, 7, 8, 9}` blocked)
- `fullMask & ~111101111` = **`000010000`** → **only bit 4 (Digit `5`) is legal** in **3 CPU instructions**!

> **Edge `4 → 5` (`solveBoard(NONE)` → `propagate()`):** Setup completes. `solve()` invokes `solveBoard(board, NONE)`, allocating the first frame's primitive worklists in Step 5 to extract every forced logical deduction before guessing.

[↑ Back to 12-Step Flow Graph](#how-the-solver-executes-12-step-architecture-flow)

---

## 3. Phase B (`Steps 5–7`): Primitive Worklists, Peer Pruning & Dedup

Whenever any move changes board state (initial clues at root, a Naked Single in Step 8, a Hidden Single in Step 10, or a speculative guess in Step 11), **Steps 5 → 7** funnel only newly affected blank cells and units into `propagate()`.

![Worklist Propagation Cascade](assets/images/05-worklist-propagation.png)

_How to read this diagram: Every forced placement pushes only its intersecting empty peers into `cellQueue` and its 3 units into `unitQueue`, rippling deterministically until queues empty._

### Step 5: Primitive Worklists

Inside `propagate(board, justPlacedCode, log)`:
1. **`IntDeque` Circular Ring Buffers (`cellQueue`, `unitQueue`):** Backed by raw `int[] data`, `head`, and `size` (`tail = (head + size) % data.length`), initialized with capacity `64`. Notice `add()` checks `size == data.length` and `grow()` linearizes circular wrapped elements into a doubled `int[]` array (`data.length * 2`), storing encoded `int` cell/unit IDs with **zero `Integer` object allocations**.
2. **`IntArrayList log`:** Frame-local dynamic `int[]` array allocated per `solveBoard()` frame (`initialCapacity = 16`) that captures every cell placed deterministically by `propagate()` so `undo()` rolls back strictly that frame's changes.
3. **Root Seeding (`justPlacedCode == NONE`) vs. Incremental Seeding (`justPlacedCode != NONE`):**
   - At root (`NONE`), `propagate()` seeds all blank squares via `enqueueCellIfNeeded()` and all `3N` units (`UNIT_ROW`, `UNIT_COL`, `UNIT_BOX` across `0 .. N-1`).
   - After an MRV recursive guess (`justPlacedCode = encodeCell(row, col)`), `propagate()` skips the full board and enqueues **only** `enqueuePeers(justRow, justCol, ...)` plus the guessed cell's **3 touched units**.

> **Edge `5 → 6` (Queue Seeding → Dirty Scope):** Seeding routes peers through `enqueuePeers()` and `enqueueCellIfNeeded()` so solved cells never enter the ring buffers.

---

### Step 6: Filled-Peer Skipping

**Why this optimization exists:** Placing a digit at `(row, col)` constrains its row peers, column peers, and box peers—many of which are already given clues or previously solved cells. Queuing filled squares would waste `cellQueue` capacity and repeat unnecessary mask queries.

Inside `enqueuePeers(row, col, board, cellQueue)`:
- Scans row `(row, c)` (`c != col`), column `(r, col)` (`r != row`), and sub-grid `[rowBoxBand[row]*boxRows .. +boxRows) × [colBoxBand[col]*boxCols .. +boxCols)` (`r != row && c != col`, skipping row/col intersections already queued above!).
- Inside `enqueueCellIfNeeded()`: **`if (board[row][col] != 0) return;`** exits immediately for every non-blank square!

> **Edge `6 → 7` (Dirty Filter → Unique Candidate Guard):** Only genuinely empty neighbors advance to the generation-stamp deduplication gate.

---

### Step 7: Worklist Dedup

**Why this optimization exists:** Overlapping placement waves can notify the same square multiple times inside one `propagate()` call. Clearing a `boolean[n * n]` `visited` array on every propagation pass would add `O(N²)` overhead even when only 5 neighbors changed!

1. At the top of `propagate()`, **`currentGeneration++`** establishes a unique monotonically increasing stamp (`long`) across all solver calls.
2. When adding a cell (`enqueueCellIfNeeded`) or unit (`enqueueUnitIfNeeded`), the worklist checks the generation stamp before pushing:

```java
if (cellPendingGeneration[code] == currentGeneration) return;
cellPendingGeneration[code] = currentGeneration;
cellQueue.add(code);
```

3. **Why poll-time zeroing (`= 0L`) matters:** The instant a cell or unit is dequeued (`poll()`), `propagate()` clears `cellPendingGeneration[code] = 0L` (or `unitPendingGeneration[unitCode] = 0L`). That means the cell/unit cannot be queued *multiple times while waiting*, yet **can** safely re-enter later in the very same propagation call if another deduction trims its neighbors!

> **Edge `7 → 8` (`cellQueue ≠ ∅`):** Deduplicated empty cells feed straight into Step 8 for `O(1)` Naked Single inspection.

---

## 4. Phase C (`Step 8`): Worklist Propagation — Naked Singles

> **Control-Flow Priority:** `while (!cellQueue.isEmpty() || !unitQueue.isEmpty())` always drains the **entire `cellQueue` inner loop** before popping **one** unit from `unitQueue`, because `isSingleBit(mask)` checks execute in `O(1)` per cell rather than `O(N)` per unit.

### Step 8: Worklist Propagation

When `cellQueue.poll()` returns `cellCode`:
1. Unpacks `row = cellRow(cellCode)` and `col = cellCol(cellCode)` via Step 1 lookup tables (`cellRowTable` / `cellColTable`), skipping if `board[row][col] != 0` (already filled earlier in the wave).
2. Computes `long mask = candidateMask(row, col);`.
3. Checks the two outcomes:
   - **Dead End (`mask == 0L`) → Edge `8 → 12`:** Zero legal digits remain — aborts `propagate()` immediately (`return false`).
   - **Naked Single (`isSingleBit(mask)`) → Edge `8 → 6`:** Locks the lone bit and seeds touched peers:

```java
if (isSingleBit(mask)) { // (mask != 0L && (mask & (mask - 1)) == 0L)
    int value = Long.numberOfTrailingZeros(mask) + 1;
    place(row, col, value);
    board[row][col] = value;
    log.add(cellCode);
    enqueuePeers(row, col, board, cellQueue);
    enqueueUnitIfNeeded(UNIT_ROW, row, unitQueue);
    enqueueUnitIfNeeded(UNIT_COL, col, unitQueue);
    enqueueUnitIfNeeded(UNIT_BOX, boxIndex(row, col), unitQueue);
}
```

- **`isSingleBit(mask)` math:** Subtracting `1` from a power of two (`000010000 - 1 = 000001111`) flips its lone `1` bit to `0` and all lower bits to `1`, making `(mask & (mask - 1)) == 0L`. With 2+ candidates, the highest `1` bit remains untouched (`!= 0`).
- **`Long.numberOfTrailingZeros(mask) + 1`:** Counts zero bits to the right of the single set bit in a single CPU instruction (`TZCNT` / `BSF`), mapping bit `4` straight back to digit `5`.

#### Step-by-Step Real Example & Cascade: `Easy (Classic)`, Step 1 — `R5C5 = 5`

![Naked Single Example: R5C5 = 5](assets/images/03-naked-single-example.png)

_How to read this diagram: Digits `{1,2,3,4,6,7,8,9}` all appear inside `R5C5`'s row, column, or box, forcing `5` immediately with zero guessing._

- **Step 1:** `R5C5 = 5` (`mask = 000010000`), appends to `log`, and ripples peers back via **Edge `8 → 6`** (`Filled-Peer Skipping` → `Worklist Dedup`).
- **Step 2:** `R6C4 = 9` loses candidate `5`, drops to `{9}` → ripples Row 6, Col 4, Box 5.
- **Step 3:** `R7C5 = 3` → **Step 4:** `R7C6 = 7` → **Step 5:** `R7C9 = 4` → ... → **Step 52: Solved!**
- All **51 empty cells** resolve in one continuous `8 → 6 → 7 → 8` domino chain (**0 Hidden Singles, 0 Guesses, 0 Backtracks**).

> **Edge `8 → 9` (`cellQueue = ∅, unitQueue ≠ ∅`):** Once `cellQueue` drains without contradictions while `unitQueue` still holds touched rows/cols/boxes, `propagate()` pops one `unitCode` and enters Step 9.

[↑ Back to 12-Step Flow Graph](#how-the-solver-executes-12-step-architecture-flow)

---

## 5. Phase C (`Steps 9–10`): Complete-Unit Skip & Hidden Singles

### Step 9: Complete-Unit Skip

**Why this optimization exists:** When a placement fills the last blank square in a row, column, or box, that move also pushes its 3 units onto `unitQueue`. Running an `N`-cell loop over a completed unit can never discover another hidden single.

Inside `checkHiddenSingles()`:
```java
long unitUsed = unitUsedMask(unitType, unitIndex);
if (unitUsed == fullMask) {
    return true;
}
```
`unitUsedMask()` selects `rowUsed[idx]`, `colUsed[idx]`, or `boxUsed[idx]` in `O(1)` and exits in a single comparison whenever all `N` bits are `1`.

> **Edge `9 → 10` (`unitUsed ≠ fullMask`):** Only incomplete units proceed into the `seenOnce`/`seenTwice` sweep across `unitCellsCache[unitType][unitIndex]`.

---

### Step 10: Hidden Singles

A **Hidden Single** occurs when every blank square still shows **2, 3, or 4 local candidates** (so Step 8 skipped them), **yet** across that whole Row, Column, or Box, one missing digit fits in **exactly one remaining empty square**.

![Hidden Single Example: R5C1 = 7 in Column 1](assets/images/04-hidden-single-example.png)

_How to read this diagram: Notice how `R3C2 = 7` (Box 1), `R6C7 = 7` (Row 6), and `R7C3 = 7` (Box 7) eliminate every other blank square in Column 1 — shading those blocking lines lightly red so `R5C1` stands out immediately as the lone legal home for `7`._

#### How the Bitwise `seenOnce` / `seenTwice` State Machine Works

Instead of counting occurrences in `int[N+1]` or running `N` separate passes per digit, `checkHiddenSingles()` inspects each empty cell in `unitCellsCache[unitType][unitIndex]` **once**, caches each cell's mask in `unitCellMaskScratch[i]` (also halting on `mask == 0L`), and updates two `long` masks:

```java
seenTwice |= (seenOnce & mask); // Bit becomes 1 iff digit already seen >= 1 time AND seen again now
seenOnce  |= mask;              // Bit becomes 1 iff digit appeared in >= 1 empty cell
```

For any missing digit bit (where `(unitUsed & bit) == 0`), the pair `(seenOnce, seenTwice)` encodes 3 exact outcomes:

| `seenOnce` bit | `seenTwice` bit | `(seenOnce & ~seenTwice)` | Meaning in This Unit                                                   | Solver Action                    |
| :------------: | :-------------: | :-----------------------: | :--------------------------------------------------------------------- | :------------------------------- |
|      `0`       |       `0`       |            `0`            | **Zero empty cells** allow this missing digit! Unit is impossible.     | `(fullMask & ~seenOnce & ~unitUsed) != 0L` → **Edge `10 → 12`** |
|      `1`       |       `0`       |          **`1`**          | **Appeared in EXACTLY ONE empty cell** across the whole unit!          | **Hidden Single** → locate & `place()`, **Edge `10 → 6`** |
|      `1`       |       `1`       |            `0`            | Appeared in **2 or more** empty cells — not forced by this unit yet.   | Ignore bit cleanly               |

Once `long hiddenSingles = seenOnce & ~seenTwice;` is non-zero, the solver iterates active single bits, scans `unitCellMaskScratch[i]` (reusing pass-1 masks without recomputing `candidateMask()`!), places the digit, **`break`s** out of the inner cell loop immediately, appends to `log`, and ripples peers + 3 units back to **Step 6 (`10 → 6`)** so any newly created Naked Singles resolve first!

#### Step-by-Step Real Example: `Medium`, Step 3 — `R5C1 = 7` in Column 1

After Steps 1–2 (`R6C3 = 1`, `R8C3 = 5`), `cellQueue` empties. Scanning **Column 1**:
- Filled clues: `R2C1 = 9`, `R4C1 = 3` (`unitUsed = {3, 9}`).
- Remaining 7 empty cells: `R1C1:{1,2,5,8}`, `R3C1:{2,5}`, **`R5C1:{2,4,6,7}`**, `R6C1:{4,6}`, `R7C1:{4,8}`, `R8C1:{1,6}`, `R9C1:{1,2,4,6,8}`.
- `seenOnce = {1,2,4,5,6,7,8}`, `seenTwice = {1,2,4,5,6,8}` → `seenOnce & ~seenTwice = {7}`! Even though `R5C1` has 4 local candidates `{2,4,6,7}`, **Edge `10 → 6`** locks `R5C1 = 7` immediately.

> **Edge `10 → 11` (Fixed Point — Both Queues Empty):** When `propagate()` exits `while (!cellQueue.isEmpty() || !unitQueue.isEmpty())` returning `true`, every pure single-pass deduction has settled and control moves to `findBestCell()`.

---

## 6. Phase C (`Step 11`): Fixed Point, MRV Selection & Branching

### Step 11: MRV Selection

**Why this heuristic exists:** At a fixed point, every remaining blank cell has 2+ candidates and no Hidden Singles exist. Choosing a cell in blind row-major order can branch on 7 possibilities (`~14%` success odds); picking the most constrained cell shrinks branching factors exponentially and triggers fail-fast contradictions sooner.

![MRV Heuristic Example: Choosing R1C3](assets/images/06-mrv-heuristic-example.png)

_How to read this diagram: Instead of branching on wide 5- or 7-option squares, MRV locks onto `R1C3` (`{2, 3}`), slicing branching factor down to 2._

Inside `findBestCell()` (`SudokuSolverOptimized.java:485–501`):
- Walks **only** `for (int code = emptyHead; code != NONE; code = emptyNext[code])` (**Step 3** list!).
- Evaluates `int candidateCount = Long.bitCount(candidateMask(row, col));`, updating `minimumCandidates` (initialized to `n + 1`) and `bestCode`.
- Stops early if `minimumCandidates == 1` is ever encountered (`break;`).

**Two Outgoing Decisions from `solveBoard()`:**
1. **Terminal Edge (`11 → Solved`, `bestCellCode == NONE`):**
   `emptyHead == NONE` means zero empty cells remain on a conflict-free board — `solveBoard()` returns **`true`** straight out up the recursion stack without rolling back!
2. **Branching Edge (`11 → 6`, `Guess Candidate & Recurse`):**
   `solveBoard()` loops `for (int value = 1; value <= n; value++)` over set candidate bits (`(mask & bit) != 0`), calls `place(row, col, value)` + sets `board[row][col] = value`, and calls **`solveBoard(board, encodeCell(row, col))`** — entering `propagate()` strictly at **Step 6** around that guessed square! If recursion returns `false`, the loop clears `board[row][col] = 0; unplace(row, col, value);` and tests the next bit. If **all** bits fail, it executes `undo(board, log); return false;` (**Edge `11 → 12`**).

#### Real Example: `Medium`, Step 4 → Step 5 (`R1C3` over `R1C8`)

At Step 4 (`R5C9 = 1`), logic stalls. Across Row 1: `R1C1` (`4` candidates), `R1C2` (`4`), **`R1C3` (`2` candidates: `{2, 3}`)**, `R1C4` (`3`), `R1C5` (`5`), `R1C8` (`7`). `findBestCell()` picks `R1C3` for 50/50 branching instead of guessing into `R1C8`.

[↑ Back to 12-Step Flow Graph](#how-the-solver-executes-12-step-architecture-flow)

---

## 7. Fail-Fast Triggers (`8 → 12` & `10 → 12`): Dual Contradiction Detection

Whenever an active assumption invalidates the board, `propagate()` halts at once along **two distinct contradiction edges** without exploring doomed subtrees:

![Dual Contradiction Detection](assets/images/07-contradiction-detection.png)

_How to read this diagram: Case A stops when one cell hits `0` legal bits; Case B stops when a unit loses every valid home for a missing digit._

### Case A — Cell Contradiction (`8 → 12`: `candidateMask == 0`)

Checked in **two** places: inside Step 8's `cellQueue` loop (`if (mask == 0L) return false;`, line `230`) **and** inside `checkHiddenSingles()` (`if (mask == 0L) return false;`, line `280`).
- **Real Trace (`Medium`, Step 33 `R9C7`):** After guessing `R1C3 = 2` (Depth 1) and `R1C1 = 1` (Depth 2), `R9C7` faces `{1,2,3,6,8,9}` in Row 9, `{1,2,3,4,5,6,7}` in Col 7, and `{1,2,6,8}` in Box 9 → `candidateMask(R9C7) == 0`. `propagate()` returns `false` straight into **Step 12**.

### Case B — Unit Missing-Digit Contradiction (`10 → 12`: `(fullMask & ~seenOnce & ~unitUsed) != 0`)

Even when **every blank square still has 2+ candidates**, an unplaced digit can be locked out of an entire unit (`line 287`):
```java
if ((fullMask & ~seenOnce & ~unitUsed) != 0L) {
    return false;
}
```
- **Real Trace (`Unsolvable Test`, Step 56 `Column 1`):** Placed values (`unitUsed`) = `{1, 3, 5}`. Remaining 6 blanks have `seenOnce = {2, 4, 6, 7, 8}` (`~seenOnce & ~unitUsed` exposes bit `8` = **`9`**). Because Digit `9` is missing from Column 1 yet blocked in all 6 blank squares (`R2C3=9`, `R6C2=9`, `R8C6=9`, `R9C9=9`), `checkHiddenSingles()` fails fast at once!

---

## 8. Phase D (`Step 12`): Recursive Backtracking & the LIFO Undo Log

### Step 12: Undo Log

![Recursive Backtracking & LIFO Undo Log](assets/images/08-backtracking-and-lifo-undo.png)

_How to read this diagram: Each guess pushes a reversible change slice onto the undo log so failed subtrees roll back cleanly in reverse chronological order._

#### How `IntArrayList log` Unwinds Cleanly Without Board Cloning

Instead of allocating and copying `int[n][n]` arrays on every recursive call, **one single board matrix** and **one linked empty-cell array pair** are mutated in place:

```java
private void undo(int[][] board, IntArrayList log) {
    for (int i = log.size() - 1; i >= 0; i--) {
        int cellCode = log.get(i);
        int row = cellRow(cellCode);
        int col = cellCol(cellCode);
        int value = board[row][col];
        board[row][col] = 0;
        unplace(row, col, value);
    }
}
```

- **Why caller `unplace()` and child `undo()` are separate:** The caller's MRV loop places the speculative guess itself (`board[row][col] = value; place(...)`), whereas the child frame's `IntArrayList log` records **every cell deduced by `propagate()`** under that guess. On `return false`, the child `undo()` unwinds all forced ripples backwards (`i = log.size() - 1` down to `0`), and then the parent caller `unplace()`s its own failed guess bit before advancing to the next digit (**Edge `12 → 11`**)!
- **Why strict LIFO reverse ordering is mathematically required:** If cell `A` was spliced out of `emptyHead` before cell `B`, restoring `B` before `A` guarantees that `A`'s stored neighbor pointers (`emptyPrev[A]`, `emptyNext[A]`) point strictly to active nodes already back inside the list—making `restoreEmptyCell()` `O(1)` and allocation-free.

#### Real Execution Trace: `Medium`, Steps 5 → 67

1. **Step 5 (Depth 1):** MRV guesses `R1C3 = 2` (`{2, 3}`), propagating Steps 6–8 (`R9C3=3, R3C1=5, R9C1=2`).
2. **Step 9 (Depth 2):** Propagation stalls; MRV guesses `R1C1 = 1` (`{1, 8}`), propagating Steps 10–32 (`log` holds 23 forced cells).
3. **Step 33 (`8 → 12`):** `R9C7` hits `0` candidates (`mask == 0`).
4. **Step 34 (`12 → 11` Backtrack Depth 2):** `undo(board, log)` restores Steps 32 → 10 in LIFO order; Depth 2 calls `unplace(0, 0, 1)`.
5. **Step 35 (Depth 2 Retry):** MRV tries alternate digit `R1C1 = 8`, propagating Steps 36–63 until `R5C8` contradicts (Step 64).
6. **Steps 65–67 (`12 → 11` Cascading Unwind):** Depth 2 unwinds Steps 63 → 36 and unplaces `R1C1 = 8`. All candidates `{1, 8}` at `R1C1` failed, so Depth 2 returns `false`; Depth 1 unwinds Steps 8 → 6 via its own `log`, unplaces `R1C3 = 2`, and cleanly advances to `R1C3 = 3` at Step 67!

---

## 9. Core Algorithmic Optimizations (Complete 12-Step Map)

All **12 steps** in [`How It Works & Research Architecture`](SudokuVisualizer) and [`SudokuSolverOptimized.java`](SudokuSolverOptimized.java), ordered identically to runtime execution:

![Under the Hood: Live Empty List, Lookup Tables & Zero-Allocation Primitives](assets/images/09-data-structures-and-optimizations.png)

_How to read this diagram: O(1) linked-list splicing skips solved cells during MRV scans, while precomputed lookup tables eliminate division and modulo instructions in hot loops._

| Step | Optimization Name            | Phase · Scope          | What Naive Code Does Instead                               | Deep Mechanism & Decision Rationale (`SudokuSolverOptimized.java`)                                  | Control-Flow Transitions |
| ---: | :--------------------------- | :--------------------- | :--------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- | :----------------------- |
|  `1` | **Lookup Tables**            | Setup · Constructor    | `/` & `%` divisions inside inner loops                     | `rowBoxBand`, `colBoxBand`, `cellRowTable`, `cellColTable`, `unitTypeTable`, `unitIndexTable` → O(1)| `1 → 2`                  |
|  `2` | **Unit Lookups**             | Setup · Constructor    | Allocates unit coordinate arrays on every check            | Builds `unitCellsCache[3][N][N][2]` once using `boxesAcross = n / boxCols` for any `R×C` box        | `1 → 2 → 3`              |
|  `3` | **Live Empty-Cell List**     | Setup · `solve()`      | Walks all `N²` cells including fixed clues during MRV      | Primitive `emptyHead`, `emptyTail`, `emptyPrev[]`, `emptyNext[]` skips clues & splices in `O(1)`    | `2 → 3 → 4`              |
|  `4` | **Candidate Masks**          | Setup · `solve()`      | Allocates `boolean[]` or `HashSet` per empty cell          | `rowUsed[]`, `colUsed[]`, `boxUsed[]` 64-bit `long` masks + `fullMask` (`-1L` when `n == 64`)       | `3 → 4 → 5`              |
|  `5` | **Primitive Worklists**      | Queue · `propagate()`  | Uses boxed `ArrayDeque<Integer>` or whole-board sweeps     | Frame-local circular `IntDeque` rings (`cellQueue`, `unitQueue`) & `IntArrayList` undo slices       | `4 → 5 → 6`              |
|  `6` | **Filled-Peer Skipping**     | Queue · `propagate()`  | Enqueues all `~3(N-1)` neighbors blindly                   | `if (board[row][col] != 0) return;` filters solved squares; avoids row/col/box double-visits        | `5,8,10,11 → 6 → 7`      |
|  `7` | **Worklist Dedup**           | Queue · `propagate()`  | Resets `boolean[N²]` `visited` arrays per wave             | `currentGeneration++` check + poll-time `= 0L` reset prevents same-wave duplicates in `O(1)`        | `6 → 7 → 8`              |
|  `8` | **Worklist Propagation**     | Deduce · `cellQueue`   | Runs full unit loops before settling 1-option cells        | Drains `cellQueue` first (`isSingleBit`, `numberOfTrailingZeros + 1`); ripples `8→6` or halts (`0`) | `7 → 8 → 6 / 9 / 12`     |
|  `9` | **Complete-Unit Skip**       | Deduce · Early Exit    | Sweeps already-solved rows, cols, & boxes                  | `if (unitUsed == fullMask) return true;` + `unitCellMaskScratch[i]` caching avoids recomputation     | `8 → 9 → 10`             |
| `10` | **Hidden Singles**           | Deduce · `unitQueue`   | Loops `1..N` per digit or allocates count arrays           | Single-pass `seenOnce`/`seenTwice` isolates sole homes (`10→6`) & catches missing-digit units (`0`) | `9 → 10 → 6 / 11 / 12`   |
| `11` | **MRV Selection**            | Search · `findBestCell`| Picks arbitrary row-major cells with wide options          | Walks `emptyHead` via `Long.bitCount()`, exits on `1`, branches (`11→6`), or proves **Solved** (`NONE`)| `10 → 11 → 6 / Solved` |
| `12` | **Undo Log**                 | Backtrack · `undo()`   | Clones `int[N][N]` matrices across every guess depth       | Walks frame `IntArrayList` backwards (`size()-1 → 0`), restoring bitmasks & `emptyHead` links in `O(1)`| `8,10 → 12 → 11`       |

[↑ Back to 12-Step Flow Graph](#how-the-solver-executes-12-step-architecture-flow)

---

## 10. End-to-End Architecture & Puzzle Benchmarks

Putting everything together, here is the complete execution pipeline from `solve(board)` to `SOLVED` or `UNSOLVABLE`:

![End-to-End Solver Flow: How All Methodologies Work Together](assets/images/10-solver-architecture-flowchart.png)

_How to read this diagram: Follow the outer loop from upfront conflict validation -> worklist propagation -> MRV branching -> fail-fast LIFO backtrack -> solved termination._

### Verified Trace Metrics Across All 6 Built-In Puzzles

The table below lists exact counts produced by the embedded solver engine in [SudokuVisualizer](SudokuVisualizer):

| Built-In Puzzle        | Starting Clues | Total Steps | Naked Singles | Hidden Singles | MRV Guesses | Contradictions | Backtracks | Max Depth | Outcome                                   |
| ---------------------- | -------------: | ----------: | ------------: | -------------: | ----------: | -------------: | ---------: | --------: | ----------------------------------------- |
| **Easy (Classic)**     |             30 |          52 |            51 |              0 |           0 |              0 |          0 |         0 | Solved (pure Naked Singles)               |
| **Medium**             |             30 |         231 |           186 |              4 |          18 |              9 |         13 |         5 | Solved (Deduction + MRV + Backtracking)   |
| **Hard**               |             21 |         666 |           324 |            151 |          81 |             38 |         71 |        13 | Solved (Deep MRV search tree)             |
| **Minimal (17 Clues)** |             17 |          65 |            45 |             19 |           0 |              0 |          0 |         0 | Solved (0 guesses despite 17 clues!)      |
| **Unsolvable Test**    |             18 |          58 |            21 |             30 |           2 |              2 |          2 |         1 | Exhaustive proof: No legal solution       |
| **Invalid Test**       |             30 |           0 |             0 |              0 |           0 |              — |          0 |         0 | Rejected upfront (duplicate `5` in Row 1) |

_(Note: `Backtracks` can exceed `Contradictions` because when every candidate at a guess node fails, popping back out of that parent guess also records a backtrack step.)_

---

## 11. Comparison with Traditional Solving Methods

Click **`Compare methods`** in the visualizer nav bar (`assets/js/baselines.js`, `assets/js/compare-worker.js`, `assets/js/compare-ui.js`) and click **`Animate path`** to watch all **6 approaches** race uncapped on the same puzzle with **Search Order Maps** (`#1 → #k`) and **Rewrites Heatmaps**.

```mermaid
flowchart LR
  P[Puzzle Board] --> B1["Simple / Reverse / Spiral BT<br/>Fixed geometric walk · Blind trial & error"]
  P --> B2["Best-First Search<br/>Min-Heap · Clones board every branch"]
  P --> B3["Dancing Links (DLX)<br/>4N²×N³ circular pointer mesh · S-heuristic"]
  P --> B4["Our Approach<br/>3N bitmasks · Naked/Hidden queues · MRV · LIFO undo"]
```

### At-a-Glance Scorecard & Visual Traversal Patterns

| Method                   | Traversal Pattern          | Memory Model                | `9×9 Hard` Effort (Placements) | Clue-Skew Safe | Logic Readable | Variants (`N > 64` / Custom) |
| ------------------------ | -------------------------- | --------------------------- | -----------------------------: | :------------: | :------------: | :--------------------------: |
| **Our Approach**         | Bitmask ripple + MRV       | 1 board + LIFO (`0` clones) |              **556** (`71` bt) |      Yes       |      Yes       |    `N ≤ 64` standard grid    |
| **Simple Backtracking**  | Row-major `R1C1 → R9C9`    | 1 board + index stack       |                  **1,114,771** |       No       |   Blind scan   |             Yes              |
| **Reverse Backtracking** | Reverse `R9C9 → R1C1`      | 1 board + index stack       |                    **169,510** |       No       |   Blind scan   |             Yes              |
| **Spiral Backtracking**  | Clockwise perimeter-inward | 1 board + index stack       |            **>38.1M+** (`>8s`) |       No       |   Blind scan   |             Yes              |
| **Best-First Search**    | Min-Heap frontier jumps    | **1,215** cloned boards     |            **1,207** (`96` bt) |     Mostly     |    Partial     |             Yes              |
| **Dancing Links (DLX)**  | Min-column exact cover     | **1,269** 4-way nodes       |              **308** (`27` bt) |      Yes       | Abstract cover |       Any Exact Cover        |

### Full Uncapped 9×9 Benchmark Numbers Across All 5 Presets

| Method                   |     Easy (Classic) |               Medium |                       Hard |          Minimal (17 Clues) |             Unsolvable Test |
| ------------------------ | -----------------: | -------------------: | -------------------------: | --------------------------: | --------------------------: |
| **Our Approach**         |    **51** (`0` bt) |    **208** (`13` bt) |          **556** (`71` bt) |             **64** (`0` bt) |     **53** (`2` bt, proved) |
| **Simple Backtracking**  | 4,208 (`4,157` bt) |   6,925 (`6,874` bt) | 1,114,771 (`1,114,711` bt) | `>11.1M` (`>2.3s`, running) | `>11.1M` (`>2.3s`, running) |
| **Reverse Backtracking** |   1,005 (`954` bt) |   2,450 (`2,399` bt) |     169,510 (`169,450` bt) |      390,994 (`390,930` bt) |      467,321 (`467,321` bt) |
| **Spiral Backtracking**  | 2,551 (`2,500` bt) | 20,614 (`20,563` bt) |  `>38.1M` (`>8s`, running) | `>11.1M` (`>2.3s`, running) | `>11.1M` (`>2.3s`, running) |
| **Best-First Search**    |   51 (`52` clones) |     70 (`75` clones) |     1,207 (`1,215` clones) |      2,104 (`2,109` clones) |    59,537 (`59,538` clones) |
| **Dancing Links (DLX)**  |   51 (`817` nodes) |    129 (`933` nodes) |        308 (`1,269` nodes) |          64 (`1,469` nodes) |          47 (`1,393` nodes) |

---

### 11.1 vs. Simple (Standard) Backtracking

```text
Simple BT : [01]→[02]→[03]→[04]→ ... →[81]   (blind row-by-row; misses forced cells ahead)
Our Solver: Clues → Naked/Hidden Ripple → MRV tightest pocket → LIFO Undo
```

| Plus Points (Where Our Approach Wins)                                                                             | Honest Trade-offs (Our Negatives)                                                                                  |
| :---------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| **~2,000× fewer steps on `9×9 Hard`:** `556` vs. `1,114,771` placements (`>11.1M+` vs. `64` on `Minimal`).        | **More code & setup:** Needs unit caches, bitmask tables, empty-cell DLL, and undo log vs. ~20 lines of recursion. |
| **Resolves Singles immediately:** `cellQueue` + `unitQueue` fill forced digits anywhere on the grid right away.   | **Tiny-board overhead:** On `4×4 Hard`, Simple BT got lucky in `12` placements (`0` bt) vs. our `19` (`1` bt).     |
| **Fail-fast checks:** MRV picks tight 2-option cells first; dual contradiction checks halt doomed branches early. | **Grid size cap:** Bitmasks cap board size at `N ≤ 64`; loop-based backtracking has no fixed bit-width limit.      |

---

### 11.2 vs. Reverse Backtracking

```text
Reverse BT: [01]←[02]←[03]←[04]← ... ←[81]   (starts bottom-right; wins/loses by clue luck)
```

| Plus Points (Where Our Approach Wins)                                                                                                                                           | Honest Trade-offs (Our Negatives)                                                                                                                            |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Immune to clue-layout skew:** Reverse BT swings wildly (`169k` on `9×9 Hard` vs. `6,704` losing to Forward's `2,531` on `16×16 Easy`). Ours stays consistent (`556` / `117`). | **Higher constant-factor machinery:** Carries the same setup tables and `N ≤ 64` bitmask ceiling compared to a simple reverse loop.                          |
| **Crushes sparse & impossible boards:** `64` vs. `390,994` on `Minimal`; `53` vs. `467,321` on `Unsolvable Test`.                                                               | **Lucky bottom-up chains:** If a puzzle is artificially rigged to unwind cleanly bottom-to-top, Reverse BT matches in linear steps with zero queue overhead. |

---

### 11.3 vs. Spiral Backtracking

```text
Spiral BT : ──▶──▶──▶──┐
            ┌──▶──▶─┐  │   (circles the outer border before touching inner constraint hubs)
            └──◀──◀─┘  ▼
            ◀──◀──◀──◀─┘
```

| Plus Points (Where Our Approach Wins)                                                                                                                                                       | Honest Trade-offs (Our Negatives)                                                                                        |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------- |
| **Follows logic, not geometry:** Perimeter cells interact weakly across boxes, letting bad guesses wrap around the board (`20,614` on `Medium`; `>38.1M+` in `8s` on `Hard` vs. our `556`). | **Topology precomputation:** Needs `unitCellsCache` and band tables upfront instead of a static spiral index array.      |
| **Peer ripple (`enqueuePeers`):** Every move immediately checks only the exact intersecting row, column, and box peers.                                                                     | **Less visually predictable path:** Jumping to highest-constraint pockets is less uniform than a fixed geometric spiral. |

---

### 11.4 vs. Best-First Search

```text
Best-First: Heap [ Board₀ ] ─clone─▶ [ Board₁, Board₂, Board₃ ... ]   (O(frontier) clones)
Our Solver: [ Single Mutable Board ] + [ Tiny LIFO Undo Indices ]      (0 clones · O(depth))
```

| Plus Points (Where Our Approach Wins)                                                                                                                                          | Honest Trade-offs (Our Negatives)                                                                                                                                                                                |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`0` board clones:** Best-First cloned `59,538` boards on `9×9 Unsolvable`, `73,159` on `16×16 Hard`, and `>815k` in `1.5s` on `16×16 Medium`. Ours mutates 1 board in place. | **Committed DFS path:** If an early 50/50 MRV guess is wrong, DFS must finish that branch—so Best-First occasionally gets lucky on a branch switch (`70` vs. `208` on `9×9 Medium`, at the cost of `75` clones). |
| **Hidden Single propagation:** `seenOnce & ~seenTwice` catches unit singles Best-First misses (`64` vs. `2,104` on `Minimal`; `53` vs. `59,537` on `Unsolvable`).              | **Best-First can be upgraded:** Adding Naked/Hidden propagation inside Best-First nodes would cut its placements, though heap/cloning memory would still remain.                                                 |

---

### 11.5 vs. Dancing Links (DLX — Knuth's Algorithm X)

```text
DLX (Alg X): 4N² Columns (Cell, Row-Val, Col-Val, Box-Val) ◀──4-way torus──▶ Candidate Rows
Our Solver : 3N 64-bit Bitmasks (rowU, colU, boxU) + cellQueue ⇄ unitQueue + MRV
```

| Plus Points (Where Our Approach Wins)                                                                                                                                          | Honest Trade-offs (Our Negatives)                                                                                                                                                                                                                                                        |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Zero Exact-Cover graph overhead:** No 4-way pointer mesh (`817–1,469` active nodes on `9×9`; `3,865+` on `16×16`)—just `3N` bitmasks & flat primitive arrays up to `N = 64`. | **DLX branches fewer times on hard boards:** DLX's S-heuristic checks _unit bi-location_ (a digit fitting only 2 cells in a unit) alongside cells, whereas our solver uses cell-only MRV: `308` vs. `556` on `9×9 Hard`; `158` vs. `248` on `16×16 Hard`; `47` vs. `53` on `Unsolvable`. |
| **Human-readable steps:** Emits **Naked Single**, **Hidden Single**, and **Unit Contradiction** steps instead of abstract matrix column covers.                                | **Narrower problem scope:** DLX solves _any_ Exact Cover variant (X-Sudoku, Killer cages, N-Queens) by adding columns; our bitmask engine targets rectangular-box `N×N` Sudoku.                                                                                                          |
| **Localized re-checks:** `cellQueue`/`unitQueue` inspect only touched units instead of scanning uncovered header columns when `minS > 1`.                                      | —                                                                                                                                                                                                                                                                                        |

---

### 11.6 Honest Limits of Our Solver

- **Singles only (no Pairs / X-Wing):** Stops pure deduction at Naked & Hidden Singles, then falls back to MRV guessing.
- **Cell-MRV only:** Does not branch on 2-place unit digits (where DLX wins on deep `Hard` trees).
- **Empty-list tie-breaking:** `findBest()` picks the first minimum-candidate tie rather than applying a secondary degree score.
- **`N ≤ 64` & single-threaded instance:** 64-bit masks cap grid size at `64×64`, and one solver instance runs sequentially.

---

## 12. Repository Authors

### Authors & Research Team

| Photo | Author | Role | Contributions |
| :---: | --- | --- | --- |
|       <img src="assets/images/team/shivraj.png" alt="Shivraj Vijay More" width="76" />        | **Shivraj Vijay More**         | Heuristics & Search Engineer | Designed the Minimum Remaining Values (MRV) search heuristic, contradiction detection, and the live execution step recorder.         |
| <img src="assets/images/team/dhanalakshmi.png" alt="Dhanalakshmi Shrimant Kare" width="76" /> | **Dhanalakshmi Shrimant Kare** | Lead Algorithm Architect     | Engineered the 64-bit candidate bitmasks, O(1) doubly linked empty-cell list, LIFO undo log, and worklist generation deduplication.  |
|     <img src="assets/images/team/nivedita.png" alt="Nivedita Sanjay Pawar" width="76" />      | **Nivedita Sanjay Pawar**      | Constraint Specialist        | Formulated `seenOnce` / `seenTwice` bitmask detection for naked & hidden singles, precomputed unit tables, and filled-peer skipping. |

> _"A wish once imagined is now becoming a reality — Kitty🐾"_

---
