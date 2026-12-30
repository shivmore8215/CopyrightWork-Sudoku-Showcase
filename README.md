# Generic Sudoku Solver & Interactive Visualizer — The Art of Logic

An editorial-grade, publication-ready **Sudoku Solver** and **Interactive Step-by-Step Visualizer** built around **64-bit bitmask candidate tracking**, **worklist-driven constraint propagation** (_Naked Singles_ & _Hidden Singles_), the **Minimum Remaining Values (MRV)** heuristic, **fail-fast contradiction detection**, and **LIFO-undo recursive backtracking**.

Designed to be walked through live or studied independently — every concept below builds **from plain-English human intuition up to bit-level execution**, backed by **real step-by-step traces** and **custom diagrams** pulled directly from the solver.

> **Interactive Companion:** **[Open Live Sudoku Visualizer](https://shivmore8215.github.io/CopyrightWork-Sudoku-Showcase/SudokuVisualizer)** _(defaults to `9×9 Medium` · supports any `R×C` sub-grid size `4×4`, `6×6`, `9×9`, `12×12`, `16×16` up to `64×64` · includes live `Compare methods` benchmarks)_  
> **Reference Engine:** [SudokuSolverOptimized.java](SudokuSolverOptimized.java)

---

### Choose Your Reading Path

- **First time here?** Start with the [12-Step Execution Flow Overview](#how-the-solver-executes-12-step-architecture-flow) and [Section 1: Plain-English Basics](#1-start-here-basic-terms-explained-simply) — every concept starts from human paper intuition before showing code.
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

Everything below follows the exact **4-phase, 12-step control flow** shown interactively inside **`How It Works & Research Architecture`** in [SudokuVisualizer](SudokuVisualizer):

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

| Phase        | Step & Name                   | Human Brain Counterpart                           | Why This Step / Decision Exists                                                      | Covered In |
| :----------- | :---------------------------- | :------------------------------------------------ | :----------------------------------------------------------------------------------- | :--------- |
| **Phase A**  | **1. Lookup Tables**          | Instantly knowing which row/col/box a cell is in  | Precomputes `rowBoxBand`/`colBoxBand` & unit tables once to eliminate `/` and `%`    | Section 2  |
| **Phase A**  | **2. Unit Lookups**           | Seeing a cell's 20 neighbors automatically      | Caches all `3N` unit coordinates upfront so deduction loops allocate zero objects    | Section 2  |
| **Phase A**  | **3. Live Empty-Cell List**   | Skipping already-filled printed clues             | Threads only blanks into `emptyPrev[]`/`emptyNext[]` for `O(1)` removal & restore   | Section 2  |
| **Phase A**  | **4. Candidate Masks**        | Crossing out seen digits across row, col, & box   | Tracks `rowUsed`/`colUsed`/`boxUsed` in 64-bit longs (`candidateMask` in 3 CPU ops)  | Section 2  |
| **Phase B**  | **5. Primitive Worklists**    | Keeping a mental to-do list of impacted squares   | Primitive `IntDeque` rings (`cellQueue`, `unitQueue`) drive iterative ripples        | Section 3  |
| **Phase B**  | **6. Filled-Peer Skipping**   | Checking only still-empty neighbors when you write | Skips peers where `board[idx] != 0` immediately before queueing work                | Section 3  |
| **Phase B**  | **7. Worklist Dedup**         | Not re-checking the same neighbor twice           | Generation stamps (`currentGeneration++`) deduplicate in `O(1)` without clearing     | Section 3  |
| **Phase C**  | **8. Worklist Propagation**   | Filling every **Lone Survivor** (Naked Single)    | Drains `cellQueue` first (`isSingleBit`), ripples peers (`8 → 6`), halts on `0` bits | Section 4  |
| **Phase C**  | **9. Complete-Unit Skip**     | Ignoring already-completed rows, cols, & boxes    | Exits `unitUsed == fullMask` units in one bit comparison before sweeping             | Section 5  |
| **Phase C**  | **10. Hidden Singles**        | Asking *"Where can digit 7 still go in this box?"*| Single-pass `seenOnce`/`seenTwice` detects sole digit homes & loops peers (`10 → 6`) | Section 5  |
| **Phase C**  | **11. MRV Selection**         | Picking a **50/50 split** when pure scanning pauses | Picks tightest empty cell (`findBestCell`); terminates as **Solved** when none remain | Section 6  |
| **Phase D**  | **12. Undo Log**              | Spotting a clash & erasing back to the last guess | Fail-fast contradictions unwind forced moves in reverse **LIFO** order cleanly       | Sections 7–8 |

---

## Table of Contents

- [Visual Shortcuts & Memory Stack Symbols](#visual-shortcuts-controls--shorthand-notations)
- [How the Solver Executes: 12-Step Architecture Flow](#how-the-solver-executes-12-step-architecture-flow)

1. [Start Here: Basic Terms Explained Simply](#1-start-here-basic-terms-explained-simply)
2. [Phase A (Steps 1–4): Lookup Tables, Live Empty List & 64-Bit Candidate Masks](#2-phase-a-steps-14-lookup-tables-live-empty-list--64-bit-candidate-masks)
3. [Phase B (Steps 5–7): Primitive Worklists, Filled-Peer Skipping & Dedup](#3-phase-b-steps-57-primitive-worklists-filled-peer-skipping--dedup)
4. [Phase C (Step 8): Worklist Propagation — Naked Singles](#4-phase-c-step-8-worklist-propagation--naked-singles)
5. [Phase C (Steps 9–10): Complete-Unit Skip & Hidden Singles](#5-phase-c-steps-910-complete-unit-skip--hidden-singles)
6. [Phase C (Step 11): Fixed Point, MRV Selection & Branching](#6-phase-c-step-11-fixed-point-mrv-selection--branching)
7. [Fail-Fast Triggers (`8 → 12` & `10 → 12`): Dual Contradiction Detection](#7-fail-fast-triggers-8--12--10--12-dual-contradiction-detection)
8. [Phase D (Step 12): Recursive Backtracking & the LIFO Undo Log](#8-phase-d-step-12-recursive-backtracking--the-lifo-undo-log)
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

## 1. Start Here: Basic Terms Explained Simply

Before looking at solving algorithms, let's make sure every single term is crystal clear — even for someone who has never written a Sudoku solver before.

![Board Anatomy: Cells, Coordinates, Units & 20 Peers](assets/images/01-board-anatomy-and-peers.png)

_How to read this diagram: Center focus sits on `R5C5` — highlighting its 3 intersecting units (Row 5, Column 5, and Box 5) and all 20 directly constrained peer squares._

### Plain-English Glossary

| Term                          | What It Means (No Jargon)                                                                                                                                                    | In Our Code                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Cell**                      | One single square on the Sudoku board (81 squares in a standard 9×9 puzzle).                                                                                                 | Encoded as `code = row * n + col` (0 to 80).                                             |
| **Coordinate (`R5C5`)**       | A human-friendly address: **R**ow 5, **C**olumn 5 (1-based for humans; 0-based `row=4, col=4` in code).                                                                      | `cellRowTable[code]`, `cellColTable[code]`                                               |
| **Given (Clue)**              | A starting digit provided by the puzzle that cannot be changed.                                                                                                              | Marked immediately via `markUsed(...)` and skipped in the empty list.                    |
| **Empty Cell**                | A blank square (`0` or `.`) that the solver needs to fill.                                                                                                                   | Linked in `emptyPrev[]` / `emptyNext[]` doubly linked list.                              |
| **Unit (House)**              | Any group of `N` cells that must contain digits `1` through `N` exactly once. A 9×9 board has **27 units**: 9 Rows, 9 Columns, and 9 Boxes (3×3 sub-grids).                  | `UNIT_ROW = 0`, `UNIT_COL = 1`, `UNIT_BOX = 2`                                           |
| **Peer**                      | Any cell that shares at least one unit (Row, Column, or Box) with a target cell. Every cell has **20 peers**: 8 in its row + 8 in its column + 4 remaining cells in its box. | Enqueued by `enqueuePeers(row, col, ...)`                                                |
| **Candidate (Pencil Mark)**   | A digit that is still legally allowed in an empty cell because none of that cell's 20 peers have used it yet.                                                                | Returned by `candidateMask(row, col)`                                                    |
| **Constraint Propagation**    | Automatically filling forced cells whenever earlier placements narrow down the remaining choices — like knocking over dominoes, **with zero guessing**.                      | `propagate(...)`                                                                         |
| **Fixed Point**               | The moment propagation stops finding any new forced moves (`cellQueue` and `unitQueue` are both empty).                                                                      | Loop exit of <code>while (!cellQueue.isEmpty() &#124;&#124; !unitQueue.isEmpty())</code> |
| **Heuristic**                 | A smart rule of thumb for making a choice when logic alone isn't enough.                                                                                                     | `findBestCell()` using MRV                                                               |
| **Contradiction**             | Proof that the current board state is impossible (either a cell has 0 legal digits left, or a unit has nowhere left to place a needed digit).                                | Returns `false` immediately from `propagate()`                                           |
| **Backtracking**              | Rewinding a wrong guess back to the last decision point and trying the next option instead.                                                                                  | `unplace(...)` + `undo(board, log)`                                                      |
| **Call Stack & Depth**        | The chain of active guesses currently being tested. **Depth 0** = pure logic (0 guesses). **Depth 1** = 1 active guess, **Depth 2** = a guess inside a guess, and so on.     | `guessStack` in `SudokuVisualizer.html`                                                  |
| **LIFO (Last-In, First-Out)** | Undoing changes in the **exact reverse order** they were made (just like taking plates off the top of a stack).                                                              | Reverse loop in `undo(board, log)`                                                       |
| **O(1) vs O(N²)**             | **O(1)** means "constant time — always takes the same few steps regardless of board size." **O(N²)** means "must scan the whole `N × N` board (e.g. all 81 cells)."          | Bitmasks & linked lists replace O(N²) scans with O(1) ops                                |

### Upfront Validation (`isValidBoard` & `findConflicts`)

Before solving begins, the solver checks two things:

1. **Dimensions**: The board must be `N × N` where `N = boxRows * boxCols` and `N <= 64` (so any sub-grid like `2×2`, `2×3`, `3×3`, `4×4`, up to `8×8` works in `SudokuSolverOptimized`).
2. **No Duplicate Clues**: No row, column, or box may already contain the same digit twice. For instance, the built-in **Invalid Test** puzzle puts two `5`s in Row 1 (`R1C1 = 5` and `R1C2 = 5`). `isValidBoard()` catches this immediately in a single pass and rejects the board before running any search.

---

## 2. Phase A (Steps 1–4): Lookup Tables, Live Empty List & 64-Bit Candidate Masks

Once upfront validation succeeds, the solver prepares the board in **four sequential setup steps** before any deduction begins.

### Steps 1 → 3: Eliminating Runtime Math, Heap Allocation & Clue Scans

1. **Step 1 — Lookup Tables** _(Constructor · O(1) Geometry)_:
   Computing `r / boxRows` and `c / boxCols` inside tight inner propagation loops adds integer division overhead across up to `N²` squares. The constructor precomputes `rowBoxBand`, `colBoxBand`, `cellRowTable`, `cellColTable`, `unitTypeTable`, and `unitIndexTable` once so every coordinate conversion takes a single `O(1)` array read for any `R×C` board.
2. **Step 2 — Unit Lookups** _(Transition `1 → 2`: Constructor · `3N` Peer Cache)_:
   Using those band lookup tables, `buildUnitCellsCache()` maps every cell into all `3N` row, column, and rectangular `R×C` box arrays upfront—guaranteeing propagation allocates zero coordinate arrays during recursive search.
3. **Step 3 — Live Empty-Cell List** _(Transition `2 → 3`: `solve()` · Doubly Linked Arrays)_:
   Scanning already-filled positions slows down `16×16` or `25×25` boards. After validating clues (`isValidBoard()`), `initEmptyCellList()` threads only blank cells into primitive `emptyPrev[]` / `emptyNext[]` arrays anchored at `emptyHead`, letting placements unlink and backtracks restore squares in strict `O(1)`.

### Step 4: Candidate Masks — Storing All Choices in One 64-Bit Integer

#### The Problem with Naive Approaches

If you ask a computer _"Which digits are still allowed in cell `R5C5`?"_, a beginner implementation creates a `boolean[10]` array or `HashSet<Integer>` and loops through all 20 peers every time. Doing that thousands of times creates memory garbage and wastes CPU cycles.

#### How a Bitmask Solves This (Transition `3 → 4`)

As `solve()` scans the initial givens once, `markUsed()` records used digits into three compact `long[]` arrays so every square in `emptyHead` can resolve its legal digits via a single bitwise check (`long` in Java, or `BigInt` in the browser visualizer — giving 64 bits for any board up to `64 × 64`).

Each digit `d` (`1` through `9`) maps to **bit position `d - 1`** (`1L << (d - 1)`), read from **right to left**:

|   Digit   | Bit Shift       | 9-Bit Binary (`987654321`) | Decimal | Meaning                   |
| :-------: | :-------------- | :------------------------: | ------: | :------------------------ |
|  **`1`**  | `1L << 0`       |        `000000001`         |     `1` | Digit 1 is active         |
|  **`2`**  | `1L << 1`       |        `000000010`         |     `2` | Digit 2 is active         |
|  **`5`**  | `1L << 4`       |        `000010000`         |    `16` | Digit 5 is active         |
|  **`9`**  | `1L << 8`       |        `100000000`         |   `256` | Digit 9 is active         |
| **`1–9`** | `(1L << 9) - 1` |        `111111111`         |   `511` | `fullMask` (all 9 digits) |

> **3-Operator Cheat Sheet:**  
> `|` (**OR**) merges blocked digits across Row, Column, and Box; `~` (**NOT**) flips `1`s and `0`s to expose what is **still free**; `&` (**AND**) clips results to valid digits `1..N`.

The solver keeps just **three tiny arrays** for the entire board:

- `rowUsed[r]` — which digits are already placed in row `r`
- `colUsed[c]` — which digits are already placed in column `c`
- `boxUsed[b]` — which digits are already placed in box `b`

#### Real Example: Computing Candidates for `R5C5` in `Easy (Classic)`

![Bitmasks: Representing All 9 Candidates in a Single Integer](assets/images/02-bitmask-candidates.png)

_How to read this diagram: Three unit masks combine with bitwise OR (`|`), then invert (`fullMask & ~used`) to reveal bit 4 (`5`) as the sole remaining legal bit._

Look at cell `R5C5` (`row = 4, col = 4, box = 4`) at Step 0 of **Easy (Classic)**:

1. `rowUsed[4]` has `{1, 3, 4, 8}` → binary `010001101`
2. `colUsed[4]` has `{1, 2, 6, 7, 8, 9}` → binary `111100011`
3. `boxUsed[4]` has `{2, 3, 6, 8}` → binary `010100110`

Combine all blocked digits with **bitwise OR (`|`)**, then flip the bits with **bitwise NOT (`~`)** and mask to 9 bits (`fullMask & ...`):

```java
long mask = fullMask & ~(rowUsed[row] | colUsed[col] | boxUsed[boxIndex(row, col)]);
```

- `rowUsed[4] | colUsed[4] | boxUsed[4]` = `111101111` (`{1, 2, 3, 4, 6, 7, 8, 9}` are blocked)
- `fullMask & ~111101111` = **`000010000`** → **only bit 4 (Digit `5`) is `1`!**

That took **3 CPU instructions** instead of 3 loops.

---

## 3. Phase B (Steps 5–7): Primitive Worklists, Filled-Peer Skipping & Dedup

From Step 4 (**Candidate Masks**), `solveBoard(NONE)` enters `propagate()` to harvest every clue-forced deduction before making a single guess. Rather than rescanning all `N²` cells and `3N` units in a blind outer loop after every move, **Steps 5 → 7** act as a fast primitive conveyor belt feeding impacted empty coordinates into deduction.

![Worklist Propagation Cascade](assets/images/05-worklist-propagation.png)

_How to read this diagram: Every forced placement pushes only its intersecting empty peers into `cellQueue` and its 3 units into `unitQueue`, rippling deterministically until queues empty._

### Steps 5 → 7: Filtering & Queueing Only Touched Work

1. **Step 5 — Primitive Worklists** _(Transition `4 → 5`: `solveBoard()` → `propagate()`)_:
   Allocates frame-local primitive `IntDeque` rings (`cellQueue` and `unitQueue`) holding packed integer cell/unit codes. Initial propagation seeds all empty cells and `3N` units; every subsequent move seeds only the impacted neighborhood—with zero `Integer` boxing or GC churn.
2. **Step 6 — Filled-Peer Skipping** _(Transition `5 → 6`: Dirty Scope Pruning)_:
   When a digit is placed at `(row, col)`, only its intersecting row, column, and box peers can lose a candidate—and any peer already solved (`board[idx] != 0`) cannot change. `enqueueCellIfNeeded()` skips filled cells immediately so queue work remains proportional strictly to remaining unknowns.
3. **Step 7 — Worklist Dedup** _(Transition `6 → 7`: Generation Stamp Guard)_:
   Because a neighbor often shares both a row and a box with newly solved squares, naive queueing pushes the same cell twice in one wave. Instead of clearing `boolean[]` arrays (`Arrays.fill`), `propagate()` increments `currentGeneration++` and checks `cellPendingGeneration[code] != currentGeneration` in `O(1)`, feeding unique empty cells into **`cellQueue`** for Step 8.

---

## 4. Phase C (Step 8): Worklist Propagation — Naked Singles

> **Core Question (`cellQueue ≠ ∅`):** _"Looking at this ONE queued empty cell, how many candidate bits remain?"_
> If the answer is **exactly 1**, that digit is a **Naked Single** — standing in the open with no other legal options.

`propagate()` drains `cellQueue` ahead of multi-cell unit scans because checking `isSingleBit(mask)` costs just a few bitwise CPU operations per queued cell.

### Step-by-Step Real Example & Cascade: `Easy (Classic)`, Step 1 — `R5C5 = 5`

![Naked Single Example: R5C5 = 5](assets/images/03-naked-single-example.png)

_How to read this diagram: Digits `{1,2,3,4,6,7,8,9}` all appear inside `R5C5`'s row, column, or box, forcing `5` immediately with zero guessing._

1. **Inspect `R5C5`'s Bitmask:**
   - **Row 5** has `{1, 3, 4, 8}`, **Column 5** has `{1, 2, 6, 7, 8, 9}`, **Box 5** reinforces `{2, 3, 6, 8}` — leaving only **`5`**.
2. **How Step 8 Detects & Places in O(1):**
   ```java
   if (isSingleBit(mask)) { // (mask != 0L && (mask & (mask - 1)) == 0L)
       int value = Long.numberOfTrailingZeros(mask) + 1; // 4 trailing zeros + 1 = 5
   }
   ```
   **Why `mask & (mask - 1) == 0` works:** Subtracting `1` from a power of two (`000010000 - 1 = 000001111`) clears the lone `1` bit and sets all lower bits, so bitwise `&` yields `0`. Any mask with 2+ candidates leaves a higher bit intact (`!= 0`).
3. **Why Step 8 Loops Back (`8 → 6`) — The Domino Cascade:**
   Whenever Step 8 places a Naked Single (`R5C5 = 5`), it logs the move to the frame's **Undo Log** and ripples its intersecting row/col/box neighbors straight back into **Step 6 (`Filled-Peer Skipping`)**:
   - `R5C5 = 5` → wakes `R6C4 = 9` → wakes `R7C5 = 3` → wakes `R7C6 = 7` → `R7C9 = 4` → ... → **Step 52: Solved!**
   - All **51 empty cells** fall in one continuous `8 → 6 → 7 → 8` loop (**0 Hidden Singles, 0 Guesses, 0 Backtracks**).

*(If any cell in `cellQueue` drops to **`mask == 0`**, Step 8 aborts immediately along fail-fast edge **`8 → 12`** — covered in [Section 7](#7-fail-fast-triggers-8--12--10--12-dual-contradiction-detection).)*

---

## 5. Phase C (Steps 9–10): Complete-Unit Skip & Hidden Singles

> **Control-Flow Transition (`8 → 9`: `cellQueue = ∅`):** Once no cell has 1 option left, `propagate()` checks `unitQueue` before giving up on pure deduction.

### Step 9: Complete-Unit Skip (`unitUsed == fullMask`)

Before scanning any queued row, column, or box, `checkHiddenSingles()` tests `if (unitUsed == fullMask) return true;`. Any unit that already holds all digits `1..N` cannot reveal new forced moves and exits in **one comparison**. Only uncompleted units (`unitUsed ≠ fullMask`, transition **`9 → 10`**) advance into Step 10.

### Step 10: Hidden Singles (`seenOnce` / `seenTwice`)

Sometimes every blank square still has **2, 3, or 4 local candidates** (so Step 8 skips right over it), **yet** across a whole Row, Column, or Box, one missing digit fits in **only one remaining cell**!

![Hidden Single Example: R5C1 = 7 in Column 1](assets/images/04-hidden-single-example.png)

_How to read this diagram: Notice how `R3C2 = 7` (Box 1), `R6C7 = 7` (Row 6), and `R7C3 = 7` (Box 7) eliminate every other blank square in Column 1 — shading those blocking lines lightly red so `R5C1` stands out immediately as the lone legal home for `7`._

#### Step-by-Step Real Example: `Medium`, Step 3 — `R5C1 = 7` in Column 1

After Steps 1–2 fill `R6C3 = 1` and `R8C3 = 5`, **`cellQueue` is empty**. Look at **Column 1** (`C1`):

1. `R2C1 = 9` and `R4C1 = 3` are filled.
2. Among the 7 empty squares in Column 1:
   - `R1C1`: `{1, 2, 5, 8}` (`7` blocked by `R3C2 = 7`)
   - `R3C1`: `{2, 5}` (`7` blocked by `R3C2 = 7`)
   - **`R5C1`: `{2, 4, 6, 7}` — has 4 local candidates, including `7`!**
   - `R6C1`: `{4, 6}` (`7` blocked by `R6C7 = 7`)
   - `R7C1`, `R8C1`, `R9C1`: `7` blocked by `R7C3 = 7`
3. **One-Pass Bitmask Sweep (`seenOnce` / `seenTwice`):**
   ```java
   long seenOnce = 0L;
   long seenTwice = 0L;
   for (int i = 0; i < cells.length; i++) {
       // ... compute candidate mask for empty cell i ...
       seenTwice |= (seenOnce & mask); // Bit becomes 1 if seen before AND seen again now
       seenOnce  |= mask;              // Bit becomes 1 if seen in at least 1 cell
   }
   long hiddenSingles = seenOnce & ~seenTwice; // Appeared in EXACTLY ONE cell!
   ```
   On Column 1: `seenOnce` = `{1,2,4,5,6,7,8}`, `seenTwice` = `{1,2,4,5,6,8}`, so `seenOnce & ~seenTwice` isolates **`{7}`** (`R5C1`) in a single sweep!
4. **Why Step 10 Loops Back (`10 → 6`):** Placing `R5C1 = 7` narrows its Row 5 and Box 4 peers, pushing those empty neighbors back into **Step 6 (`Filled-Peer Skipping`)** so newly created Naked Singles resolve immediately before returning to `MRV`.

---

## 6. Phase C (Step 11): Fixed Point, MRV Selection & Branching

When both `cellQueue` and `unitQueue` drain completely without finding contradictions (**Fixed Point** — edge **`10 → 11`**), pure single-pass logic is exhausted and control moves into **`findBestCell()`** (**Step 11 · MRV Selection**).

![MRV Heuristic Example: Choosing R1C3](assets/images/06-mrv-heuristic-example.png)

_How to read this diagram: Instead of branching on wide 5- or 7-option squares, MRV locks onto `R1C3` (`{2, 3}`), slicing branching factor down to 2._

### Two Outgoing Decisions from Step 11 (`Solved` vs. `Guess & Recurse`)

1. **Terminal Edge (`11 → Solved`, `bestCell == NONE`):**
   Walking `emptyHead → emptyNext[]` finds zero empty cells remaining while all `rowUsed`, `colUsed`, and `boxUsed` masks remain conflict-free. `solveBoard()` returns **`true`** straight out!
2. **Branching Edge (`11 → 6`, `Guess Candidate & Recurse`):**
   Otherwise, **MRV ("Fail-First")** picks the empty cell with the fewest candidate bits (`Long.bitCount(mask)`), places one candidate digit, and recursively invokes `solveBoard(placedCode)`—re-entering **Step 6 (`Filled-Peer Skipping`)** to propagate strictly that guess's ripple!

### Real Example: `Medium`, Step 4 → Step 5 (`R1C3` over `R1C8`)

At Step 4 (`R5C9 = 1`), logic stalls. Across Row 1: `R1C1` has 4 candidates, `R1C4` has 3, `R1C8` has 7, while **`R1C3` has just 2 (`{2, 3}`)**.

- Guessing on `R1C8` gives **14% odds** (up to 7 branches).
- Choosing `R1C3` via MRV gives **50/50 odds** and exposes bad hypotheses immediately.

---

## 7. Fail-Fast Triggers (`8 → 12` & `10 → 12`): Dual Contradiction Detection

Whenever an active assumption breaks rules, **two fail-fast checks** inside `propagate()` halt deduction at once and transition into **Step 12 (`Undo Log`)**:

![Dual Contradiction Detection](assets/images/07-contradiction-detection.png)

_How to read this diagram: Case A (`8 → 12`) stops when one cell drops to `0` legal bits; Case B (`10 → 12`) stops when a unit loses every valid home for a missing digit._

### Case A — Cell Contradiction (`8 → 12`: `candidateMask == 0`)

_From **Medium, Step 33 (`R9C7`)**:_ After guessing `R1C3 = 2` (Depth 1) and `R1C1 = 1` (Depth 2), `R9C7` gets evaluated: its Row (`{1,2,3,6,8,9}`), Column (`{1,2,3,4,5,6,7}`), and Box (`{1,2,6,8}`) collectively block **all 9 digits**, leaving `candidateMask == 0`. `propagate()` returns `false` immediately.

### Case B — Unit Missing-Digit Contradiction (`10 → 12`: `(fullMask & ~seenOnce & ~unitUsed) != 0`)

_From **Unsolvable Test, Step 56 (`Column 1`)**:_ Even when **every empty cell still holds 2+ local candidates**, a digit may have nowhere left in the unit! Column 1 already placed `{1, 3, 5}` (`unitUsed`), and none of its remaining 6 blank cells can take **`9`** (`seenOnce = {2, 4, 6, 7, 8}`). In one bitwise test:

```java
if ((fullMask & ~seenOnce & ~unitUsed) != 0L) return false;
```

Bit 8 (Digit `9`) lights up immediately—proving the branch impossible without another search step.

---

## 8. Phase D (Step 12): Recursive Backtracking & the LIFO Undo Log

> **Recovery Transition (`12 → 11`: `undo(board, log)`):** Reverse every placement deduced since the last guess and retry the next candidate bit.

![Recursive Backtracking & LIFO Undo Log](assets/images/08-backtracking-and-lifo-undo.png)

_How to read this diagram: Each guess pushes a reversible change slice onto the undo log so failed subtrees roll back cleanly in reverse chronological order._

### Step-by-Step Real Execution Trace: `Medium`, Steps 5 → 67

1. **Step 5 (Depth 1):** MRV guesses `R1C3 = 2` (`{2, 3}`), propagating Steps 6–8 (`R9C3=3, R3C1=5, R9C1=2`).
2. **Step 9 (Depth 2):** Propagation stalls; MRV guesses `R1C1 = 1` (`{1, 8}`), propagating Steps 10–32 (`log` holds 23 forced cells).
3. **Step 33 (`8 → 12` Contradiction):** `R9C7` hits `0` candidates.
4. **Step 34 (`12 → 11` Backtrack Depth 2):** `undo(board, log)` unwinds Steps 32 down to 10 in reverse order, then unplaces `R1C1 = 1`.
5. **Step 35 (Depth 2 Retry):** MRV tries alternate bit `R1C1 = 8`, propagating Steps 36–63 until `R5C8` contradicts (Step 64).
6. **Steps 65–67 (`12 → 11` Cascading Unwind):** Because both `{1, 8}` at `R1C1` failed, Depth 2 unwinds completely back to Depth 1 (`R1C3 = 2`), Depth 1 unwinds Steps 8–6, and Step 67 cleanly tests `R1C3 = 3`!

### Why the LIFO Undo Log Beats Board Copying

Rather than cloning `int[N][N]` per branch, `propagate()` appends each `cellCode` onto a local primitive `IntArrayList log`, and `undo(board, log)` walks backwards (`i = log.size() - 1` down to `0`). Because every removed node retains its original `emptyPrev[code]` / `emptyNext[code]` links from insertion time, unwinding in strict **Last-In, First-Out (LIFO)** order lets `restoreEmptyCell(code)` splice cells right back into `emptyHead` in **O(1)**!

---

## 9. Core Algorithmic Optimizations (Complete 12-Step Map)

All **12 steps** in [`How It Works & Research Architecture`](SudokuVisualizer) & [SudokuSolverOptimized.java](SudokuSolverOptimized.java), ordered in exact runtime execution sequence:

![Under the Hood: Live Empty List, Lookup Tables & Zero-Allocation Primitives](assets/images/09-data-structures-and-optimizations.png)

_How to read this diagram: O(1) linked-list splicing skips solved cells during MRV scans, while precomputed lookup tables eliminate division and modulo instructions in hot loops._

| Step | Optimization Name            | Phase · Role          | What Naive Code Does Instead                               | Why Our Solver Uses This Decision (`SudokuSolverOptimized.java`)                                    | Control-Flow Transitions |
| ---: | :--------------------------- | :-------------------- | :--------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- | :----------------------- |
|  `1` | **Lookup Tables**            | Setup · Geometry      | `/` & `%` divisions inside inner propagation loops         | `rowBoxBand`, `colBoxBand`, `cellRowTable`, `cellColTable`, `unitTypeTable`, `unitIndexTable` → O(1) | `1 → 2`                  |
|  `2` | **Unit Lookups**             | Setup · Peer Cache    | Rebuilds row/col/box cell coordinates dynamically          | Constructor caches `unitCellsCache[3][N][N][2]` once — zero runtime allocations                     | `1 → 2 → 3`              |
|  `3` | **Live Empty-Cell List**     | Setup · Frontier      | Scans all `N²` cells including fixed clues                 | Primitive `emptyHead` / `emptyPrev[]` / `emptyNext[]` skips clues & splices in `O(1)`               | `2 → 3 → 4`              |
|  `4` | **Candidate Masks**          | Setup · Bitmasks      | Allocates `boolean[]` or `HashSet` per square              | `rowUsed`, `colUsed`, `boxUsed` 64-bit `long[]` masks up to `N = 64`                                | `3 → 4 → 5`              |
|  `5` | **Primitive Worklists**      | Queue · `IntDeque`    | Boxed `Integer` queues or full-board rescans               | Frame-local `cellQueue` & `unitQueue` (`IntDeque`) avoid GC pauses during ripples                   | `4 → 5 → 6`              |
|  `6` | **Filled-Peer Skipping**     | Queue · Dirty Filter  | Pushes all `~3(N-1)` neighbors blindly                     | Checks `if (board[r][c] != 0) return;` so work skips solved cells                                   | `5,8,10,11 → 6 → 7`      |
|  `7` | **Worklist Dedup**           | Queue · Gen Stamp     | Clears `boolean[81]` arrays every wave (`Arrays.fill`)     | Increments `currentGeneration++` & checks `cellPendingGeneration[code]` in `O(1)`                   | `6 → 7 → 8`              |
|  `8` | **Worklist Propagation**     | Deduce · Naked Single | Checks heavy unit loops before settling 1-option cells     | Drains `cellQueue` (`isSingleBit`) first; logs moves, ripples `8 → 6`, or aborts `0` bits (`8 → 12`)| `7 → 8 → 6 / 9 / 12`     |
|  `9` | **Complete-Unit Skip**       | Deduce · Early Exit   | Sweeps solved rows/cols/boxes repeatedly                   | `if (unitUsed == fullMask) return true;` skips complete units in 1 comparison                       | `8 → 9 → 10`             |
| `10` | **Hidden Singles**           | Deduce · Unit Sweep   | Loops `1..N` per digit or allocates count histograms       | Single-pass `seenOnce`/`seenTwice` isolates sole digit homes (`10 → 6`) & catches missing digits (`10 → 12`)| `9 → 10 → 6 / 11 / 12` |
| `11` | **MRV Selection**            | Search · Branching    | Guesses row-by-row on arbitrary wide-option squares        | Walks `emptyHead` via `findBestCell()` to fork on fewest bits (`11 → 6`) or terminate **Solved**    | `10 → 11 → 6 / Solved`   |
| `12` | **Undo Log**                 | Backtrack · LIFO      | Clones entire `int[N][N]` board per recursive call         | Frame `IntArrayList log` reverses placements + restores `emptyHead` links in `O(1)` (`12 → 11`)     | `8,10 → 12 → 11`         |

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
