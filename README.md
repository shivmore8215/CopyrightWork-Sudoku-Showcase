# Generic Sudoku Solver & Interactive Visualizer — The Art of Logic

An editorial-grade, publication-ready **Sudoku Solver** and **Interactive Step-by-Step Visualizer** built around **64-bit bitmask candidate tracking**, **worklist-driven constraint propagation** (_Naked Singles_ & _Hidden Singles_), the **Minimum Remaining Values (MRV)** heuristic, **fail-fast contradiction detection**, and **LIFO-undo recursive backtracking**.

Designed to be walked through live or studied independently — every concept below builds **from plain-English human intuition up to bit-level execution**, backed by **real step-by-step traces** and **custom diagrams** pulled directly from the solver.

> **Interactive Companion:** **[Open Live Sudoku Visualizer](https://shivmore8215.github.io/CopyrightWork-Sudoku-Showcase/SudokuVisualizer)** _(defaults to `9×9 Medium` · supports any `R×C` sub-grid size `4×4`, `6×6`, `9×9`, `12×12`, `16×16` up to `64×64` · includes live `Compare methods` benchmarks)_  
> **Reference Engine:** [SudokuSolverOptimized.java](SudokuSolverOptimized.java)

---

### Choose Your Reading Path

- **First time here?** Read the [6-Layer Strategy Overview](#how-the-solver-thinks-6-layer-strategy-overview) and [Section 1: Plain-English Basics](#1-start-here-basic-terms-explained-simply) first — no prior Sudoku coding experience needed.
- **Exploring interactively?** Use [Visual Shortcuts & Memory Stack Symbols](#visual-shortcuts-controls--shorthand-notations) alongside the [Live Visualizer](https://shivmore8215.github.io/CopyrightWork-Sudoku-Showcase/SudokuVisualizer).
- **Evaluating algorithm engineering & performance?** Jump straight to [Section 9: 11 Core Optimizations](#9-under-the-hood-all-11-core-algorithmic-optimizations) and [Section 11: Comparison with Traditional Methods](#11-comparison-with-traditional-solving-methods).

![Interactive Visualizer Reference](assets/images/SudokuVisualizer.png)

### Visual Shortcuts, Controls & Shorthand Notations

Use this quick key to read every shortcut, control badge, and Call Stack symbol in the visualizer:

#### Keyboard & Touch Controls

| Mode          | Control / Key                      | Action                                                                                   |
| ------------- | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| **Playback**  | `Space`                            | Play / Pause automatic step-by-step animation (outside open dropdowns/dialogs)           |
| **Playback**  | `→` / `←`                          | Step forward (`Next step`) or backward (`Previous`) one solver decision                  |
| **Playback**  | `Home` / `End`                     | Jump to `Step 0` (initial clues) or jump to the final solved step                        |
| **Playback**  | `Speed` slider (`0.2×`–`Max`)      | Adjust step interval smoothly (`1.0×` default); live multiplier pill reflects setting    |
| **Global**    | `Esc`                              | Close the topmost open dialog modal or menu dropdown and restore focus                   |
| **Edit Grid** | On-screen Keypad (`1`–`N`, `Erase`) | Tap digits directly beneath the board while editing (shows live conflict count pill)   |
| **Edit Grid** | `1`–`9` _(or multi-digit `1`–`N`)_ | Type a clue into the selected cell (`0` or `Backspace`/`Delete` clears)                 |
| **Edit Grid** | `←` `→` `↑` `↓`                    | Move the active edit cursor across the grid                                              |
| **Edit Grid** | `Enter`                            | Finish editing (**Done & Solve**) and run the solver on your custom board                |
| **Edit Grid** | `Esc`                              | Cancel edit changes and restore the previous puzzle cleanly                              |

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

### How the Solver Thinks: 6-Layer Strategy Overview

Before reading the detailed math below, notice how closely the engine mirrors an expert human solver:

| Stage | Human Intuition | Solver Mechanism | When It Fires |
| :--- | :--- | :--- | :--- |
| **0. Validate** | Check that no row, col, or box starts with duplicate digits. | `isValidBoard()` single pass | Upfront before `solve()` begins |
| **1. Naked Single** | *"Only one number isn't blocked in this square."* | Single `1` bit in `candidateMask()` | Whenever a cell narrows to 1 option |
| **2. Hidden Single** | *"Only one cell in this row/col/box can still hold a 7."* | `seenOnce & ~seenTwice` unit sweep | Whenever cell-level deductions stall |
| **3. Worklist Ripple** | Check only the neighbors affected by the number I just wrote. | `cellQueue` ⇄ `unitQueue` + generation stamps | Automatically after every placement |
| **4. MRV Guess** | *"Pure deduction paused — pick a 50/50 square instead of a 7-way square."* | `findBestCell()` over live empty linked list | Only when propagation reaches a fixed point |
| **5. Contradiction & Undo** | *"That forced two impossible conflicts — erase back to my last assumption."* | Dual contradiction checks + `undo(board, log)` LIFO | Immediately on dead end; unwinds cleanly |

---

## Table of Contents

- [Visual Shortcuts & Memory Stack Symbols](#visual-shortcuts-controls--shorthand-notations)
- [How the Solver Thinks: 6-Layer Overview](#how-the-solver-thinks-6-layer-strategy-overview)
1. [Start Here: Basic Terms Explained Simply](#1-start-here-basic-terms-explained-simply)
2. [Foundation: Bitmasks — Storing 9 Possibilities in One Integer](#2-foundation-bitmasks--storing-9-possibilities-in-one-integer)
3. [Methodology 1: Naked Singles (Cell-Level Deduction)](#3-methodology-1-naked-singles-cell-level-deduction)
4. [Methodology 2: Hidden Singles (Unit-Level Deduction)](#4-methodology-2-hidden-singles-unit-level-deduction)
5. [Methodology 3: Worklist-Driven Constraint Propagation](#5-methodology-3-worklist-driven-constraint-propagation)
6. [Methodology 4: Minimum Remaining Values (MRV) Heuristic](#6-methodology-4-minimum-remaining-values-mrv-heuristic)
7. [Methodology 5: Dual Contradiction Detection (Fail-Fast)](#7-methodology-5-dual-contradiction-detection-fail-fast)
8. [Methodology 6: Recursive Backtracking & the LIFO Undo Log](#8-methodology-6-recursive-backtracking--the-lifo-undo-log)
9. [Under the Hood: All 11 Core Algorithmic Optimizations](#9-under-the-hood-all-11-core-algorithmic-optimizations)
10. [End-to-End Architecture & Puzzle Benchmarks](#10-end-to-end-architecture--puzzle-benchmarks)
11. [Comparison with Traditional Solving Methods](#11-comparison-with-traditional-solving-methods)
    - [At-a-Glance Scorecard & Visual Traversal Patterns](#at-a-glance-scorecard--visual-traversal-patterns)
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

| Term                          | What It Means (No Jargon)                                                                                                                                                    | In Our Code                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Cell**                      | One single square on the Sudoku board (81 squares in a standard 9×9 puzzle).                                                                                                 | Encoded as `code = row * n + col` (0 to 80).                          |
| **Coordinate (`R5C5`)**       | A human-friendly address: **R**ow 5, **C**olumn 5 (1-based for humans; 0-based `row=4, col=4` in code).                                                                      | `cellRowTable[code]`, `cellColTable[code]`                            |
| **Given (Clue)**              | A starting digit provided by the puzzle that cannot be changed.                                                                                                              | Marked immediately via `markUsed(...)` and skipped in the empty list. |
| **Empty Cell**                | A blank square (`0` or `.`) that the solver needs to fill.                                                                                                                   | Linked in `emptyPrev[]` / `emptyNext[]` doubly linked list.           |
| **Unit (House)**              | Any group of `N` cells that must contain digits `1` through `N` exactly once. A 9×9 board has **27 units**: 9 Rows, 9 Columns, and 9 Boxes (3×3 sub-grids).                  | `UNIT_ROW = 0`, `UNIT_COL = 1`, `UNIT_BOX = 2`                        |
| **Peer**                      | Any cell that shares at least one unit (Row, Column, or Box) with a target cell. Every cell has **20 peers**: 8 in its row + 8 in its column + 4 remaining cells in its box. | Enqueued by `enqueuePeers(row, col, ...)`                             |
| **Candidate (Pencil Mark)**   | A digit that is still legally allowed in an empty cell because none of that cell's 20 peers have used it yet.                                                                | Returned by `candidateMask(row, col)`                                 |
| **Constraint Propagation**    | Automatically filling forced cells whenever earlier placements narrow down the remaining choices — like knocking over dominoes, **with zero guessing**.                      | `propagate(...)`                                                      |
| **Fixed Point**               | The moment propagation stops finding any new forced moves (`cellQueue` and `unitQueue` are both empty).                                                                      | Loop exit of <code>while (!cellQueue.isEmpty() &#124;&#124; !unitQueue.isEmpty())</code> |
| **Heuristic**                 | A smart rule of thumb for making a choice when logic alone isn't enough.                                                                                                     | `findBestCell()` using MRV                                            |
| **Contradiction**             | Proof that the current board state is impossible (either a cell has 0 legal digits left, or a unit has nowhere left to place a needed digit).                                | Returns `false` immediately from `propagate()`                        |
| **Backtracking**              | Rewinding a wrong guess back to the last decision point and trying the next option instead.                                                                                  | `unplace(...)` + `undo(board, log)`                                   |
| **Call Stack & Depth**        | The chain of active guesses currently being tested. **Depth 0** = pure logic (0 guesses). **Depth 1** = 1 active guess, **Depth 2** = a guess inside a guess, and so on.     | `guessStack` in `SudokuVisualizer.html`                               |
| **LIFO (Last-In, First-Out)** | Undoing changes in the **exact reverse order** they were made (just like taking plates off the top of a stack).                                                              | Reverse loop in `undo(board, log)`                                    |
| **O(1) vs O(N²)**             | **O(1)** means "constant time — always takes the same few steps regardless of board size." **O(N²)** means "must scan the whole `N × N` board (e.g. all 81 cells)."          | Bitmasks & linked lists replace O(N²) scans with O(1) ops             |

### Upfront Validation (`isValidBoard` & `findConflicts`)

Before solving begins, the solver checks two things:

1. **Dimensions**: The board must be `N × N` where `N = boxRows * boxCols` and `N <= 64` (so any sub-grid like `2×2`, `2×3`, `3×3`, `4×4`, up to `8×8` works in `SudokuSolverOptimized`).
2. **No Duplicate Clues**: No row, column, or box may already contain the same digit twice. For instance, the built-in **Invalid Test** puzzle puts two `5`s in Row 1 (`R1C1 = 5` and `R1C2 = 5`). `isValidBoard()` catches this immediately in a single pass and rejects the board before running any search.

---

## 2. Foundation: Bitmasks — Storing 9 Possibilities in One Integer

### The Problem with Naive Approaches

If you ask a computer _"Which digits are still allowed in cell `R5C5`?"_, a beginner implementation creates a `boolean[10]` array or `HashSet<Integer>` and loops through all 20 peers every time. Doing that thousands of times creates memory garbage and wastes CPU cycles.

### How a Bitmask Solves This

A **bitmask** packs a whole yes/no checklist into the binary `1`s and `0`s of a single integer (`long` in Java, or `BigInt` in the browser visualizer — giving 64 bits for any board up to `64 × 64`).

Each digit `d` (`1` through `9`) maps to **bit position `d - 1`** (`1L << (d - 1)`), read from **right to left**:

| Digit | Bit Shift | 9-Bit Binary (`987654321`) | Decimal | Meaning |
| :---: | :--- | :---: | ---: | :--- |
| **`1`** | `1L << 0` | `000000001` | `1` | Digit 1 is active |
| **`2`** | `1L << 1` | `000000010` | `2` | Digit 2 is active |
| **`5`** | `1L << 4` | `000010000` | `16` | Digit 5 is active |
| **`9`** | `1L << 8` | `100000000` | `256` | Digit 9 is active |
| **`1–9`** | `(1L << 9) - 1` | `111111111` | `511` | `fullMask` (all 9 digits) |

> **3-Operator Cheat Sheet:**  
> `|` (**OR**) merges blocked digits across Row, Column, and Box; `~` (**NOT**) flips `1`s and `0`s to expose what is **still free**; `&` (**AND**) clips results to valid digits `1..N`.

The solver keeps just **three tiny arrays** for the entire board:

- `rowUsed[r]` — which digits are already placed in row `r`
- `colUsed[c]` — which digits are already placed in column `c`
- `boxUsed[b]` — which digits are already placed in box `b`

### Real Example: Computing Candidates for `R5C5` in `Easy (Classic)`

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

## 3. Methodology 1: Naked Singles (Cell-Level Deduction)

> **Core Question:** _"Looking at this ONE empty cell, how many digits are still legally possible?"_
> If the answer is **exactly 1**, that digit is a **Naked Single** — it is standing out in the open with no other candidates beside it.

### Step-by-Step Real Example: `Easy (Classic)`, Step 1 — `R5C5 = 5`

![Naked Single Example: R5C5 = 5](assets/images/03-naked-single-example.png)

_How to read this diagram: Digits `{1,2,3,4,6,7,8,9}` all appear inside `R5C5`'s row, column, or box, forcing `5` immediately with zero guessing._

1. **Inspect `R5C5`'s 3 Units:**
   - **Row 5** already contains `{1, 3, 4, 8}` (`R5C1=4, R5C4=8, R5C6=3, R5C9=1`).
   - **Column 5** already contains `{1, 2, 6, 7, 8, 9}` (`R1C5=7, R2C5=9, R4C5=6, R6C5=2, R8C5=1, R9C5=8`).
   - **Box 5** reinforces `{2, 3, 6, 8}`.
2. **Eliminate Digits `1–9`:**
   - `1, 2, 3, 4, 6, 7, 8, 9` all appear in at least one peer of `R5C5`.
   - Only **`5`** remains!
3. **How the Code Detects This in O(1):**
   ```java
   if (isSingleBit(mask)) { // (mask != 0L && (mask & (mask - 1)) == 0L)
       int value = Long.numberOfTrailingZeros(mask) + 1; // 4 trailing zeros + 1 = 5
   }
   ```
   **Why `mask & (mask - 1) == 0` works:** Subtracting `1` from a power of two (like `000010000 - 1 = 000001111`) flips its single `1` bit to `0` and all lower `0`s to `1`, so bitwise AND gives `0`. If two or more bits are `1`, the highest `1` bit stays untouched and the result is non-zero!

---

## 4. Methodology 2: Hidden Singles (Unit-Level Deduction)

> **Core Question:** _"Looking across an entire Row, Column, or 3×3 Box, is there a missing digit that can fit into ONLY ONE cell in that unit?"_

### Why Is It Called "Hidden"?

Sometimes a cell still has **2, 3, or 4 legal candidates** (so Naked Single skips right over it), **yet** one of its candidates cannot legally go anywhere else in that Row, Column, or Box! That lone valid home is _hidden_ among the cell's other pencil marks until you scan the whole unit.

### Step-by-Step Real Example: `Medium`, Step 3 — `R5C1 = 7` in Column 1

![Hidden Single Example: R5C1 = 7 in Column 1](assets/images/04-hidden-single-example.png)

_How to read this diagram: Notice how `R3C2 = 7` (Box 1), `R6C7 = 7` (Row 6), and `R7C3 = 7` (Box 7) eliminate every other blank square in Column 1 — shading those blocking lines lightly red so `R5C1` stands out immediately as the lone legal home for `7`._

After Steps 1 and 2 place `R6C3 = 1` and `R8C3 = 5`, **no Naked Singles remain** anywhere on the board. Look closely at **Column 1** (`C1`):

1. `R2C1 = 9` and `R4C1 = 3` are already filled.
2. What about the remaining 7 empty cells in Column 1?
   - `R1C1`: `{1, 2, 5, 8}` — `7` is blocked by `R3C2 = 7` (same Box 1)
   - `R3C1`: `{2, 5}` — `7` is blocked by `R3C2 = 7` (same Box 1)
   - **`R5C1`: `{2, 4, 6, 7}` — has 4 candidates, including `7`!**
   - `R6C1`: `{4, 6}` — `7` is blocked by `R6C7 = 7` (same Row 6)
   - `R7C1`: `{4, 8}` — `7` is blocked by `R7C3 = 7` (same Box 7)
   - `R8C1`: `{1, 6}` — `7` is blocked by `R7C3 = 7` (same Box 7)
   - `R9C1`: `{1, 2, 4, 6, 8}` — `7` is blocked by `R7C3 = 7` (same Box 7)
3. **Conclusion:** Even though `R5C1` has 4 possible candidates `{2, 4, 6, 7}`, **no other cell in Column 1 can hold `7`**. Therefore, `R5C1` **must** be `7`!

### How `checkHiddenSingles()` Finds ALL Hidden Singles in One Pass (`seenOnce` / `seenTwice`)

Instead of looping 9 times (once per digit `1..9`) or allocating scratch count arrays, the solver sweeps the unit **once** using two bitmasks:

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

On Column 1 at Step 2:

- `seenOnce` = `{1, 2, 4, 5, 6, 7, 8}` (`011111011`)
- `seenTwice` = `{1, 2, 4, 5, 6, 8}` (`010111011`)
- `seenOnce & ~seenTwice` = **`{7}` (`001000000`)** → Bit 6 (`7`) appeared **once and never twice**! The solver finds the matching cell (`R5C1`) and places `7`.

---

## 5. Methodology 3: Worklist-Driven Constraint Propagation

A naive solver checks all 81 cells and all 27 units in a giant loop after every single placement — doing mostly redundant work on unaffected squares. Our solver uses **targeted worklist propagation**.

![Worklist Propagation Cascade](assets/images/05-worklist-propagation.png)

_How to read this diagram: Every forced placement pushes only its intersecting empty peers into `cellQueue` and its 3 units into `unitQueue`, rippling deterministically until queues empty._

### How the Ripple Effect Works

Whenever a digit is placed at `(row, col)`:

1. **Only its empty peers** (at most 20 cells in Row `row`, Col `col`, and Box `boxIndex(row, col)`) could possibly have lost a candidate — so **only those empty peers** are pushed onto `cellQueue`.
2. **Only its 3 units** (`UNIT_ROW`, `UNIT_COL`, `UNIT_BOX`) could have gained a new Hidden Single — so **only those 3 units** are pushed onto `unitQueue`.
3. `propagate()` drains `cellQueue` (checking Naked Singles) and `unitQueue` (checking Hidden Singles) back and forth until both queues are empty — reaching a **fixed point**.

### Step-by-Step Real Cascade: `Easy (Classic)` Solves Without a Single Guess

- **Step 1:** `R5C5 = 5` → notifies Row 5, Col 5, Box 5 peers & units.
- **Step 2:** `R6C4 = 9` (Box 5 peer) loses candidate `5`, leaving only `{9}` → notifies Row 6, Col 4, Box 5.
- **Step 3:** `R7C5 = 3` (Col 5 peer) loses candidate `5`, leaving only `{3}` → notifies Row 7, Col 5, Box 8.
- **Step 4:** `R7C6 = 7` (Row 7 & Box 8 peer) narrows to `{7}`!
- **Step 5:** `R7C9 = 4` → ... → **Step 52: Solved!** All **51 empty cells** fall like dominoes in one propagation pass (**0 Hidden Singles, 0 Guesses, 0 Backtracks**).

### Four Queue Rules That Eliminate Wasted Work

1. **Two Specialized Queues (`cellQueue` & `unitQueue`)**: Fast cell-level Naked Singles are drained before scanning units for Hidden Singles.
2. **Filled-Peer Skipping**: `enqueueCellIfNeeded()` exits immediately if `board[row][col] != 0`.
3. **Generation-Stamp Deduplication**: Instead of resetting boolean `inQueue[]` arrays on every call, `propagate()` simply increments `currentGeneration++`. If `cellPendingGeneration[code] == currentGeneration`, the cell is already queued and skipped in O(1).
4. **Complete-Unit Early Exit**: `checkHiddenSingles()` checks `if (unitUsed == fullMask) return true;` to skip any row, column, or box that already contains all digits `1–9`.

---

## 6. Methodology 4: Minimum Remaining Values (MRV) Heuristic

Harder Sudoku puzzles reach a **stall point** where propagation finishes (`cellQueue` and `unitQueue` are empty), yet empty cells still remain — every remaining empty cell has **2 or more candidates** and no Hidden Singles exist.

At that moment, the solver must **branch (make a guess)**. **Which cell should it guess on?**

> **MRV ("Fail-First") Rule:** Always pick the empty cell with the **fewest remaining legal candidates**.

![MRV Heuristic Example: Choosing R1C3](assets/images/06-mrv-heuristic-example.png)

_How to read this diagram: Instead of branching on wide 5- or 7-option squares, MRV locks onto `R1C3` (`{2, 3}`), slicing branching factor down to 2._

### Step-by-Step Real Example: `Medium`, Step 4 → Step 5

After Step 4 (`R5C9 = 1`), propagation stalls. Look at the candidate counts in Row 1:

- `R1C1`: 4 candidates (`{1, 2, 5, 8}`)
- `R1C2`: 4 candidates (`{1, 2, 3, 8}`)
- **`R1C3`: 2 candidates (`{2, 3}`)** ← **Picked by MRV!**
- `R1C4`: 3 candidates (`{1, 2, 9}`)
- `R1C5`: 5 candidates (`{1, 2, 3, 5, 9}`)
- `R1C8`: 7 candidates (`{2, 3, 4, 5, 6, 7, 9}`)

### Why MRV Shrinks the Search Tree Dramatically

- Guessing on `R1C8` (7 choices) gives only a **14% chance** of guessing right on the first try and creates up to 7 subtrees to explore.
- Guessing on `R1C3` (2 choices: `2` or `3`) gives a **50% chance** immediately, keeps the branching factor at `2`, and exposes any false assumption much sooner!
- **How `findBestCell()` implements MRV in minimal time:** It walks _only_ the **Live Empty-Cell Doubly Linked List** (`emptyHead` → `emptyNext[code]`), counts bits with `Long.bitCount(candidateMask(row, col))`, and exits early if `candidateCount == 1` is ever encountered.

---

## 7. Methodology 5: Dual Contradiction Detection (Fail-Fast)

The faster a solver realizes a guess was wrong, the less dead-end work it does. Inside `propagate()`, **two different checks** catch impossible states the moment they happen:

![Dual Contradiction Detection](assets/images/07-contradiction-detection.png)

_How to read this diagram: Case A stops the moment one cell has `0` legal bits left; Case B stops the moment a unit loses every valid slot for a missing digit._

### Case A — Cell-Level Contradiction (`candidateMask == 0`)

_Real example from **Medium, Step 33 (`R9C7`)**:_
After guessing `R1C3 = 2` (Depth 1) and `R1C1 = 1` (Depth 2), propagation fills Steps 10–32. Suddenly `R9C7` gets queued and checked:

- `Row 9` already has `{1, 2, 3, 6, 8, 9}`
- `Col 7` already has `{1, 2, 3, 4, 5, 6, 7}`
- `Box 9` reinforces `{1, 2, 6, 8}`
- Together, **all 9 digits `{1..9}` are blocked**, so `candidateMask(R9C7) == 0` (`000000000`). **Zero legal options remain!** Propagation halts immediately.

### Case B — Unit-Level Missing-Digit Contradiction (`(fullMask & ~seenOnce & ~unitUsed) != 0`)

_Real example from **Unsolvable Test, Step 56 (`Column 1`)**:_
Even when **every empty cell still has 2+ candidates**, an entire unit can already be doomed! Look at Column 1 at Step 55:

- Already placed (`unitUsed`): `{1, 3, 5}` (`R1C1=3, R4C1=1, R7C1=5`)
- Empty cells have candidates: `R2C1:{2,4}`, `R3C1:{4,6,7,8}`, `R5C1:{2,6,7,8}`, `R6C1:{2,6,7,8}`, `R8C1:{4,7}`, `R9C1:{6,7,8}`
- `seenOnce` = `{2, 4, 6, 7, 8}`
- Notice **Digit `9`** is missing from Column 1, yet **every empty cell in Column 1 sees a `9`** (`R2C3=9` in Box 1, `R6C2=9` in Box 4, `R8C6=9` in Row 8, `R9C9=9` in Row 9)!
- In **one bitwise line**, `checkHiddenSingles()` checks:
  ```java
  if ((fullMask & ~seenOnce & ~unitUsed) != 0L) return false;
  ```
  Bit 8 (Digit `9`) lights up immediately — **caught before even one extra cell is searched!**

---

## 8. Methodology 6: Recursive Backtracking & the LIFO Undo Log

When `propagate()` returns `false` (Contradiction), the solver must **backtrack** — erasing the failed guess _and every forced move that cascaded from it_ — and try the next candidate.

![Recursive Backtracking & LIFO Undo Log](assets/images/08-backtracking-and-lifo-undo.png)

_How to read this diagram: Each guess pushes a reversible change slice onto the undo log so failed subtrees roll back cleanly in reverse chronological order._

### Step-by-Step Real Execution Trace: `Medium`, Steps 5 → 67

1. **Step 5 (Depth 1):** Guess `R1C3 = 2` (from `{2, 3}`). Propagates Steps 6–8 (`R9C3=3, R3C1=5, R9C1=2`).
2. **Step 9 (Depth 2):** Logic stalls again; MRV picks `R1C1` (`{1, 8}`). Try `R1C1 = 1` first. Propagates Steps 10–32 (`log` records 23 cells).
3. **Step 33 (Contradiction):** `R9C7` hits 0 candidates!
4. **Step 34 (Backtrack Depth 2):** `undo(board, log)` unwinds Steps 32 down to 10 in reverse order, then unplaces `R1C1 = 1`.
5. **Step 35 (Depth 2, Next Option):** Try `R1C1 = 8`. Propagates Steps 36–63.
6. **Step 64 (Contradiction):** `R5C8` hits 0 candidates!
7. **Steps 65 & 66 (Cascading Backtrack):** Depth 2 undoes Steps 63–36 and unplaces `R1C1 = 8`. Because **all candidates `{1, 8}` at `R1C1` failed**, the solver proves parent guess `R1C3 = 2` was wrong — so Step 66 also pops Depth 1 and undoes Steps 8–6!
8. **Step 67 (Depth 1, Next Option):** Solver cleanly tries `R1C3 = 3` and continues toward the final solution!

### Why the LIFO Undo Log Beats Board Copying

A typical backtracking solver copies all 81 integers (`board.clone()`) at every guess depth. Instead, our solver mutates **one single board** in place and passes a tiny local `IntArrayList log` into `propagate()`:

- Every propagated placement calls `log.add(cellCode)`.
- When rolling back, `undo(board, log)` iterates **backwards (`i = log.size() - 1` down to `0`)**.
- **Why LIFO (reverse) order is essential:** When a cell is spliced out of the doubly linked empty list during `place()`, its `emptyPrev[code]` and `emptyNext[code]` fields still hold the exact neighbors that surrounded it at that moment. Restoring cells in exact **Last-In, First-Out** order guarantees those neighbor links are valid again, allowing `restoreEmptyCell(code)` to splice every cell back into its original position in **O(1)**!

---

## 9. Under the Hood: All 11 Core Algorithmic Optimizations

Here is how all **11 optimizations** in [SudokuSolverOptimized.java](SudokuSolverOptimized.java) work together to eliminate redundant scans, divisions, and heap allocations:

![Under the Hood: Live Empty List, Lookup Tables & Zero-Allocation Primitives](assets/images/09-data-structures-and-optimizations.png)

_How to read this diagram: O(1) linked-list splicing skips solved cells during MRV scans, while precomputed lookup tables eliminate division and modulo instructions in hot loops._

| #   | Optimization                              | What Naive Code Does                                    | What Our Solver Does Instead                                                                  | Code Location                                    |
| --- | ----------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1   | **Candidate Bitmasks**                    | `boolean[9]` or `HashSet` per cell                      | Single 64-bit `long` mask (`rowUsed`, `colUsed`, `boxUsed`) supporting up to `N = 64`         | `candidateMask()`, `markUsed()`                  |
| 2   | **Worklist Propagation**                  | Rescans all 81 cells & 27 units every loop              | `cellQueue` & `unitQueue` examine only peers/units touched by recent placements               | `propagate()`, `enqueuePeers()`                  |
| 3   | **LIFO Undo Log**                         | Clones entire `int[N][N]` board per recursion           | Appends packed `cellCode` to `IntArrayList log` and reverses changes in O(1)/cell             | `undo()`, `unplace()`                            |
| 4   | **`seenOnce`/`seenTwice` Hidden Singles** | Inner loop over digits `1..N` + frequency array         | Two bitmasks detect all hidden singles & missing-digit unit errors in 1 pass                  | `checkHiddenSingles()`                           |
| 5   | **Precomputed Unit Lookups**              | Recomputes row/col/box cell coordinates repeatedly      | Static `unitCellsCache[3][N][N][2]` built once in constructor                                 | `buildUnitCellsCache()`                          |
| 6   | **Primitive Int Encodings**               | `Integer` boxing, `int[]` tuples, `ArrayDeque<Integer>` | Packs `{r,c}` and `{unitType, unitIndex}` into `int` codes + custom `IntDeque`/`IntArrayList` | `encodeCell()`, `IntDeque`, `IntArrayList`       |
| 7   | **Live Empty-Cell Doubly Linked List**    | MRV scans all `N²` cells including filled ones          | `emptyHead` / `emptyPrev[]` / `emptyNext[]` splices filled cells out in O(1)                  | `initEmptyCellList()`, `findBestCell()`          |
| 8   | **Precomputed Band & Coordinate Tables**  | `/` and `%` integer divisions inside hot loops          | `cellRowTable`, `cellColTable`, `rowBoxBand`, `colBoxBand`, `unitTypeTable`, `unitIndexTable` | Constructor + `boxIndex()`                       |
| 9   | **Filled-Peer Skipping**                  | Enqueues all 20 peers even if already solved            | `if (board[row][col] != 0) return;` filters out solved cells before queueing                  | `enqueueCellIfNeeded()`                          |
| 10  | **Complete-Unit Early Exit**              | Scans units that already have digits `1..N`             | `if (unitUsed == fullMask) return true;` bypasses full units in 1 comparison                  | `checkHiddenSingles()`                           |
| 11  | **Worklist Generation Deduplication**     | Clears `boolean[81]` `visited` arrays each round        | Increments `currentGeneration++` and compares `cellPendingGeneration[code]`                   | `enqueueCellIfNeeded()`, `enqueueUnitIfNeeded()` |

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

| Method                   | Traversal Pattern              | Memory Model                     | `9×9 Hard` Effort (Placements)   | Clue-Skew Safe | Logic Readable | Arbitrary `N>64` / Variants |
| ------------------------ | ------------------------------ | -------------------------------- | -------------------------------- | :------------: | :------------: | :-------------------------: |
| **Our Approach**         | Bitmask ripple + MRV           | 1 board + LIFO (`0` clones)      | `█░░░░░░░░░` **556** (`71` bt)   | Yes            | Yes            | `N ≤ 64` standard grid      |
| **Simple Backtracking**  | Row-major `R1C1 → R9C9`        | 1 board + index stack            | `███████░░░` **1,114,771**       | No             | Blind scan     | Yes                         |
| **Reverse Backtracking** | Reverse `R9C9 → R1C1`          | 1 board + index stack            | `█████░░░░░` **169,510**         | No             | Blind scan     | Yes                         |
| **Spiral Backtracking**  | Clockwise perimeter-inward     | 1 board + index stack            | `██████████` **>38.1M+** (`>8s`) | No             | Blind scan     | Yes                         |
| **Best-First Search**    | Min-Heap frontier jumps        | **1,215** cloned boards (high)   | `██░░░░░░░░` **1,207** (`96` bt) | Mostly         | Partial        | Yes                         |
| **Dancing Links (DLX)**  | Min-column exact cover         | **1,269** 4-way matrix nodes     | `█░░░░░░░░░` **308** (`27` bt)   | Yes            | Abstract cover | Any Exact Cover             |

<details>
<summary><strong>Full Uncapped 9×9 Benchmark Numbers Across All 5 Solvable/Unsolvable Presets</strong></summary>

| Method                    | Easy (Classic)     | Medium              | Hard                        | Minimal (17 Clues)          | Unsolvable Test             |
| ------------------------- | -----------------: | ------------------: | --------------------------: | --------------------------: | --------------------------: |
| **Our Approach**          | **51** (`0` bt)    | **208** (`13` bt)   | **556** (`71` bt)           | **64** (`0` bt)             | **53** (`2` bt, proved)     |
| **Simple Backtracking**   | 4,208 (`4,157` bt) | 6,925 (`6,874` bt)  | 1,114,771 (`1,114,711` bt)  | `>11.1M` (`>2.3s`, running) | `>11.1M` (`>2.3s`, running) |
| **Reverse Backtracking**  | 1,005 (`954` bt)   | 2,450 (`2,399` bt)  | 169,510 (`169,450` bt)      | 390,994 (`390,930` bt)      | 467,321 (`467,321` bt)      |
| **Spiral Backtracking**   | 2,551 (`2,500` bt) | 20,614 (`20,563` bt)| `>38.1M` (`>8s`, running)   | `>11.1M` (`>2.3s`, running) | `>11.1M` (`>2.3s`, running) |
| **Best-First Search**     | 51 (`52` clones)   | 70 (`75` clones)    | 1,207 (`1,215` clones)      | 2,104 (`2,109` clones)      | 59,537 (`59,538` clones)    |
| **Dancing Links (DLX)**   | 51 (`817` nodes)   | 129 (`933` nodes)   | 308 (`1,269` nodes)         | 64 (`1,469` nodes)          | 47 (`1,393` nodes)          |

</details>

---

### 11.1 vs. Simple (Standard) Backtracking

```text
Simple BT : [01]→[02]→[03]→[04]→ ... →[81]   (blind row-by-row; misses forced cells ahead)
Our Solver: Clues → Naked/Hidden Ripple → MRV tightest pocket → LIFO Undo
```

| Plus Points (Where Our Approach Wins) | Honest Trade-offs (Our Negatives) |
| :--- | :--- |
| **~2,000× fewer steps on `9×9 Hard`:** `556` vs. `1,114,771` placements (`>11.1M+` vs. `64` on `Minimal`). | **More code & setup:** Needs unit caches, bitmask tables, empty-cell DLL, and undo log vs. ~20 lines of recursion. |
| **Resolves Singles immediately:** `cellQueue` + `unitQueue` fill forced digits anywhere on the grid right away. | **Tiny-board overhead:** On `4×4 Hard`, Simple BT got lucky in `12` placements (`0` bt) vs. our `19` (`1` bt). |
| **Fail-fast checks:** MRV picks tight 2-option cells first; dual contradiction checks halt doomed branches early. | **Grid size cap:** Bitmasks cap board size at `N ≤ 64`; loop-based backtracking has no fixed bit-width limit. |

---

### 11.2 vs. Reverse Backtracking

```text
Reverse BT: [01]←[02]←[03]←[04]← ... ←[81]   (starts bottom-right; wins/loses by clue luck)
```

| Plus Points (Where Our Approach Wins) | Honest Trade-offs (Our Negatives) |
| :--- | :--- |
| **Immune to clue-layout skew:** Reverse BT swings wildly (`169k` on `9×9 Hard` vs. `6,704` losing to Forward's `2,531` on `16×16 Easy`). Ours stays consistent (`556` / `117`). | **Higher constant-factor machinery:** Carries the same setup tables and `N ≤ 64` bitmask ceiling compared to a simple reverse loop. |
| **Crushes sparse & impossible boards:** `64` vs. `390,994` on `Minimal`; `53` vs. `467,321` on `Unsolvable Test`. | **Lucky bottom-up chains:** If a puzzle is artificially rigged to unwind cleanly bottom-to-top, Reverse BT matches in linear steps with zero queue overhead. |

---

### 11.3 vs. Spiral Backtracking

```text
Spiral BT : ──▶──▶──▶──┐
            ┌──▶──▶─┐  │   (circles the outer border before touching inner constraint hubs)
            └──◀──◀─┘  ▼
            ◀──◀──◀──◀─┘
```

| Plus Points (Where Our Approach Wins) | Honest Trade-offs (Our Negatives) |
| :--- | :--- |
| **Follows logic, not geometry:** Perimeter cells interact weakly across boxes, letting bad guesses wrap around the board (`20,614` on `Medium`; `>38.1M+` in `8s` on `Hard` vs. our `556`). | **Topology precomputation:** Needs `unitCellsCache` and band tables upfront instead of a static spiral index array. |
| **Peer ripple (`enqueuePeers`):** Every move immediately checks only the exact intersecting row, column, and box peers. | **Less visually predictable path:** Jumping to highest-constraint pockets is less uniform than a fixed geometric spiral. |

---

### 11.4 vs. Best-First Search

```text
Best-First: Heap [ Board₀ ] ─clone─▶ [ Board₁, Board₂, Board₃ ... ]   (O(frontier) clones)
Our Solver: [ Single Mutable Board ] + [ Tiny LIFO Undo Indices ]      (0 clones · O(depth))
```

| Plus Points (Where Our Approach Wins) | Honest Trade-offs (Our Negatives) |
| :--- | :--- |
| **`0` board clones:** Best-First cloned `59,538` boards on `9×9 Unsolvable`, `73,159` on `16×16 Hard`, and `>815k` in `1.5s` on `16×16 Medium`. Ours mutates 1 board in place. | **Committed DFS path:** If an early 50/50 MRV guess is wrong, DFS must finish that branch—so Best-First occasionally gets lucky on a branch switch (`70` vs. `208` on `9×9 Medium`, at the cost of `75` clones). |
| **Hidden Single propagation:** `seenOnce & ~seenTwice` catches unit singles Best-First misses (`64` vs. `2,104` on `Minimal`; `53` vs. `59,537` on `Unsolvable`). | **Best-First can be upgraded:** Adding Naked/Hidden propagation inside Best-First nodes would cut its placements, though heap/cloning memory would still remain. |

---

### 11.5 vs. Dancing Links (DLX — Knuth's Algorithm X)

```text
DLX (Alg X): 4N² Columns (Cell, Row-Val, Col-Val, Box-Val) ◀──4-way torus──▶ Candidate Rows
Our Solver : 3N 64-bit Bitmasks (rowU, colU, boxU) + cellQueue ⇄ unitQueue + MRV
```

| Plus Points (Where Our Approach Wins) | Honest Trade-offs (Our Negatives) |
| :--- | :--- |
| **Zero Exact-Cover graph overhead:** No 4-way pointer mesh (`817–1,469` active nodes on `9×9`; `3,865+` on `16×16`)—just `3N` bitmasks & flat primitive arrays up to `N = 64`. | **DLX branches fewer times on hard boards:** DLX's S-heuristic checks *unit bi-location* (a digit fitting only 2 cells in a unit) alongside cells, whereas our solver uses cell-only MRV: `308` vs. `556` on `9×9 Hard`; `158` vs. `248` on `16×16 Hard`; `47` vs. `53` on `Unsolvable`. |
| **Human-readable steps:** Emits **Naked Single**, **Hidden Single**, and **Unit Contradiction** steps instead of abstract matrix column covers. | **Narrower problem scope:** DLX solves *any* Exact Cover variant (X-Sudoku, Killer cages, N-Queens) by adding columns; our bitmask engine targets rectangular-box `N×N` Sudoku. |
| **Localized re-checks:** `cellQueue`/`unitQueue` inspect only touched units instead of scanning uncovered header columns when `minS > 1`. | — |

---

### 11.6 Honest Limits of Our Solver

- **Singles only (no Pairs / X-Wing):** Stops pure deduction at Naked & Hidden Singles, then falls back to MRV guessing.
- **Cell-MRV only:** Does not branch on 2-place unit digits (where DLX wins on deep `Hard` trees).
- **Empty-list tie-breaking:** `findBest()` picks the first minimum-candidate tie rather than applying a secondary degree score.
- **`N ≤ 64` & single-threaded instance:** 64-bit masks cap grid size at `64×64`, and one solver instance runs sequentially.

---

## 12. Repository Authors

### Authors & Research Team

| #   | Author                         | Role                         | Technical Focus                                                                                                                    |
| --- | ------------------------------ | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Shivraj Vijay More**         | Heuristics & Search Engineer | Designed the Minimum Remaining Values (MRV) search heuristic, contradiction detection, and the live execution step recorder        |
| 2   | **Dhanalakshmi Shrimant Kare** | Lead Algorithm Architect     | Engineered the 64-bit candidate bitmasks, O(1) doubly linked empty-cell list, LIFO undo log, and worklist generation deduplication |
| 3   | **Nivedita Sanjay Pawar**      | Constraint Specialist        | Formulated `seenOnce`/`seenTwice` bitmask detection for naked & hidden singles, precomputed unit tables, and filled-peer skipping  |

> _"A wish once imagined is now becoming a reality — Kitty🐾"_  
> **Copyright © 2026: All Rights Reserved.**

---
