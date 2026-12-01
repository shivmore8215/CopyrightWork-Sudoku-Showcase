/* ═══════════════════════════════════════════════════════════════════════════
   TRADITIONAL SOLVER BASELINES & UNCAPPED STEPPER ENGINE
   Implements 5 comparison methods alongside SudokuEngine (our solver) for any
   generic N×N Sudoku (N = boxRows × boxCols), with resumable steppers so Web
   Workers (or async chunks) can run completely uncapped without UI freezes:
     1. Our Approach (SudokuEngine: 64-bit bitmasks, worklist propagation,
        seenOnce/seenTwice hidden singles, MRV, LIFO undo)
     2. Standard Backtracking (row-major 0 .. N²-1)
     3. Reverse Backtracking (reverse N²-1 .. 0)
     4. Spiral Backtracking (perimeter-inward clockwise spiral)
     5. Best-First Search (min-heap priority queue over cloned board states)
     6. Dancing Links (iterative Knuth's Algorithm X on 4N² exact-cover matrix)
═══════════════════════════════════════════════════════════════════════════ */

(function (global) {
  'use strict';

  /* ─────────────────────────────────────────────────────────────────────────
     SHARED GEOMETRY, VALIDATION & TELEMETRY
  ───────────────────────────────────────────────────────────────────────── */

  function createGeometry(boxRows, boxCols) {
    const n = boxRows * boxCols;
    const total = n * n;
    const boxesAcross = n / boxCols;
    const cellRow = new Int32Array(total);
    const cellCol = new Int32Array(total);
    const cellBox = new Int32Array(total);
    for (let r = 0; r < n; r++) {
      const rb = ((r / boxRows) | 0) * boxesAcross;
      for (let c = 0; c < n; c++) {
        const code = r * n + c;
        cellRow[code] = r;
        cellCol[code] = c;
        cellBox[code] = rb + ((c / boxCols) | 0);
      }
    }
    return { boxRows, boxCols, n, total, boxesAcross, cellRow, cellCol, cellBox };
  }

  function validateInitialBoard(board, geo) {
    const { n, total, cellRow, cellCol, cellBox } = geo;
    if (!board || board.length !== total) return null;
    const FULL = (1n << BigInt(n)) - 1n;
    const BITS = new Array(n + 1);
    for (let v = 1; v <= n; v++) BITS[v] = 1n << BigInt(v - 1);

    const rowU = new Array(n).fill(0n);
    const colU = new Array(n).fill(0n);
    const boxU = new Array(n).fill(0n);

    for (let code = 0; code < total; code++) {
      const v = board[code];
      if (!Number.isInteger(v) || v < 0 || v > n) return null;
      if (v === 0) continue;
      const r = cellRow[code];
      const c = cellCol[code];
      const b = cellBox[code];
      const bit = BITS[v];
      if ((rowU[r] & bit) || (colU[c] & bit) || (boxU[b] & bit)) return null;
      rowU[r] |= bit;
      colU[c] |= bit;
      boxU[b] |= bit;
    }
    return { FULL, BITS, rowU, colU, boxU };
  }

  function createTelemetry(total) {
    return {
      firstVisitOrder: new Int32Array(total),
      visitOrderSeq: [],
      touchCounts: new Int32Array(total),
      visitKinds: new Array(total).fill('unvisited'),
      ord: 0,
      maxTouches: 0
    };
  }

  function initGivenKinds(board, tel) {
    for (let i = 0; i < board.length; i++) {
      if (board[i] !== 0) tel.visitKinds[i] = 'given';
    }
  }

  function recordCellTouch(tel, code, kind) {
    const t = tel.touchCounts[code] + 1;
    tel.touchCounts[code] = t;
    if (t > tel.maxTouches) tel.maxTouches = t;
    if (tel.firstVisitOrder[code] === 0) {
      tel.ord += 1;
      tel.firstVisitOrder[code] = tel.ord;
      tel.visitOrderSeq.push(code);
      tel.visitKinds[code] = kind;
    }
  }

  function buildResult(meta, geo, tel, fields) {
    const orderHint = typeof meta.orderHint === 'function' ? meta.orderHint(geo.n) : meta.orderHint;
    return {
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      category: meta.category,
      tagline: meta.tagline,
      orderHint,
      n: geo.n,
      totalCells: geo.total,
      running: Boolean(fields.running),
      stopped: Boolean(fields.stopped),
      valid: fields.valid !== false,
      solved: Boolean(fields.solved),
      capped: Boolean(fields.capped),
      capReason: fields.capReason || null,
      attempts: fields.attempts || 0,
      backtracks: fields.backtracks || 0,
      guesses: fields.guesses || 0,
      deductions: fields.deductions || 0,
      nodesVisited: fields.nodesVisited || 0,
      maxDepth: fields.maxDepth || 0,
      memoryLabel: fields.memoryLabel || '',
      auxObjects: fields.auxObjects || 0,
      elapsedMs: fields.elapsedMs || 0,
      firstVisitOrder: fields.copyTel ? tel.firstVisitOrder.slice() : tel.firstVisitOrder,
      visitOrderSeq: fields.copyTel ? tel.visitOrderSeq.slice() : tel.visitOrderSeq,
      touchCounts: fields.copyTel ? tel.touchCounts.slice() : tel.touchCounts,
      visitKinds: fields.copyTel ? tel.visitKinds.slice() : tel.visitKinds,
      maxVisitOrdinal: tel.ord,
      maxTouches: tel.maxTouches,
      finalBoard: fields.finalBoard || null
    };
  }

  function popcountBigInt(m, n) {
    if (n <= 32) {
      let v = Number(m) >>> 0;
      v = v - ((v >>> 1) & 0x55555555);
      v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
      return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
    }
    let x = m;
    let count = 0;
    while (x !== 0n) {
      x &= (x - 1n);
      count++;
    }
    return count;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     TRAVERSAL ORDER GENERATORS (Forward, Reverse, Spiral)
  ───────────────────────────────────────────────────────────────────────── */

  function buildForwardOrder(n) {
    const out = [];
    for (let i = 0; i < n * n; i++) out.push(i);
    return out;
  }

  function buildReverseOrder(n) {
    const out = [];
    for (let i = n * n - 1; i >= 0; i--) out.push(i);
    return out;
  }

  function buildSpiralOrder(n) {
    const out = [];
    let top = 0;
    let bottom = n - 1;
    let left = 0;
    let right = n - 1;

    while (top <= bottom && left <= right) {
      for (let c = left; c <= right; c++) out.push(top * n + c);
      top++;
      for (let r = top; r <= bottom; r++) out.push(r * n + right);
      right--;
      if (top <= bottom) {
        for (let c = right; c >= left; c--) out.push(bottom * n + c);
        bottom--;
      }
      if (left <= right) {
        for (let r = bottom; r >= top; r--) out.push(r * n + left);
        left++;
      }
    }
    return out;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     1–3. RESUMABLE ITERATIVE FIXED-ORDER BACKTRACKING STEPPER
  ───────────────────────────────────────────────────────────────────────── */

  function createOrderedBacktrackStepper(flatBoard, geo, fullOrder, meta, opts = {}) {
    const maxOps = opts.maxOps ?? Infinity;
    const maxMs = opts.maxMs ?? Infinity;
    const tel = createTelemetry(geo.total);
    const work = new Int32Array(flatBoard);
    initGivenKinds(work, tel);

    const state = validateInitialBoard(work, geo);
    if (!state) {
      const doneRes = buildResult(meta, geo, tel, {
        valid: false,
        solved: false,
        memoryLabel: 'In-place board · fixed index stack',
        finalBoard: work
      });
      return { step: () => ({ done: true, result: doneRes }) };
    }

    const { n, cellRow, cellCol, cellBox } = geo;
    const { FULL, BITS, rowU, colU, boxU } = state;

    const emptyOrder = [];
    for (let i = 0; i < fullOrder.length; i++) {
      const code = fullOrder[i];
      if (work[code] === 0) emptyOrder.push(code);
    }

    const len = emptyOrder.length;
    if (len === 0) {
      const doneRes = buildResult(meta, geo, tel, {
        solved: true,
        nodesVisited: 1,
        memoryLabel: '1 board + fixed index stack (0 clones)',
        finalBoard: work
      });
      return { step: () => ({ done: true, result: doneRes }) };
    }

    const nextCandidate = new Int32Array(len).fill(1);
    let pos = 0;
    let totalOps = 0;
    let attempts = 0;
    let backtracks = 0;
    let guesses = 0;
    let nodesVisited = 1;
    let maxDepth = 0;
    let activeMs = 0;
    let finished = false;
    let capped = false;
    let capReason = null;

    function snapshot(copyTel) {
      return buildResult(meta, geo, tel, {
        running: !finished,
        solved: finished && !capped && pos === len,
        capped,
        capReason,
        attempts,
        backtracks,
        guesses,
        deductions: 0,
        nodesVisited,
        maxDepth,
        memoryLabel: '1 board + fixed index stack (0 clones)',
        auxObjects: 0,
        elapsedMs: activeMs,
        copyTel,
        finalBoard: finished ? work : null
      });
    }

    function step(budgetOps = Infinity, budgetMs = Infinity) {
      if (finished) return { done: true, result: snapshot(false) };

      const sliceStart = performance.now();
      let sliceOps = 0;

      while (pos >= 0 && pos < len) {
        if (sliceOps >= budgetOps) break;
        if ((sliceOps & 2047) === 0 && (performance.now() - sliceStart) >= budgetMs) break;
        if (totalOps >= maxOps) {
          capped = true;
          capReason = `${maxOps.toLocaleString()} ops cap`;
          finished = true;
          break;
        }
        if ((sliceOps & 2047) === 0 && (activeMs + (performance.now() - sliceStart)) >= maxMs) {
          capped = true;
          capReason = `${maxMs} ms limit`;
          finished = true;
          break;
        }

        const code = emptyOrder[pos];
        const r = cellRow[code];
        const c = cellCol[code];
        const b = cellBox[code];

        const prevVal = work[code];
        if (prevVal !== 0) {
          const prevBit = BITS[prevVal];
          rowU[r] &= ~prevBit;
          colU[c] &= ~prevBit;
          boxU[b] &= ~prevBit;
          work[code] = 0;
          backtracks++;
        }

        const allowed = FULL & ~(rowU[r] | colU[c] | boxU[b]);
        let chosen = 0;
        let v = nextCandidate[pos];

        while (v <= n) {
          totalOps++;
          sliceOps++;
          if ((allowed & BITS[v]) !== 0n) {
            chosen = v;
            nextCandidate[pos] = v + 1;
            break;
          }
          v++;
        }

        if (chosen !== 0) {
          const bit = BITS[chosen];
          work[code] = chosen;
          rowU[r] |= bit;
          colU[c] |= bit;
          boxU[b] |= bit;

          guesses++;
          attempts++;
          recordCellTouch(tel, code, 'guess');

          pos++;
          nodesVisited++;
          if (pos > maxDepth) maxDepth = pos;
          if (pos < len) nextCandidate[pos] = 1;
        } else {
          nextCandidate[pos] = 1;
          pos--;
        }
      }

      activeMs += performance.now() - sliceStart;
      if (pos < 0 || pos === len) finished = true;

      return { done: finished, result: snapshot(!finished) };
    }

    return { step };
  }

  /* ─────────────────────────────────────────────────────────────────────────
     4. RESUMABLE BEST-FIRST SEARCH STEPPER (Min-Heap of Cloned Boards)
  ───────────────────────────────────────────────────────────────────────── */

  class MinHeap {
    constructor() {
      this.items = [];
    }
    get size() {
      return this.items.length;
    }
    push(node) {
      const a = this.items;
      a.push(node);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].score <= a[i].score) break;
        const tmp = a[p];
        a[p] = a[i];
        a[i] = tmp;
        i = p;
      }
    }
    pop() {
      const a = this.items;
      const top = a[0];
      const last = a.pop();
      if (a.length > 0) {
        a[0] = last;
        let i = 0;
        const len = a.length;
        while (true) {
          let smallest = i;
          const l = (i << 1) + 1;
          const r = l + 1;
          if (l < len && a[l].score < a[smallest].score) smallest = l;
          if (r < len && a[r].score < a[smallest].score) smallest = r;
          if (smallest === i) break;
          const tmp = a[i];
          a[i] = a[smallest];
          a[smallest] = tmp;
          i = smallest;
        }
      }
      return top;
    }
  }

  function createBestFirstStepper(flatBoard, geo, meta, opts = {}) {
    const maxOps = opts.maxOps ?? Infinity;
    const maxMs = opts.maxMs ?? Infinity;
    const tel = createTelemetry(geo.total);
    const rootBoard = new Int32Array(flatBoard);
    initGivenKinds(rootBoard, tel);

    const initState = validateInitialBoard(rootBoard, geo);
    if (!initState) {
      const doneRes = buildResult(meta, geo, tel, {
        valid: false,
        solved: false,
        memoryLabel: 'Min-Heap of cloned boards',
        finalBoard: rootBoard
      });
      return { step: () => ({ done: true, result: doneRes }) };
    }

    const { n, total, cellRow, cellCol, cellBox } = geo;
    const { FULL, BITS, rowU, colU, boxU } = initState;

    let initialEmpty = 0;
    for (let i = 0; i < total; i++) if (rootBoard[i] === 0) initialEmpty++;

    if (initialEmpty === 0) {
      const doneRes = buildResult(meta, geo, tel, {
        solved: true,
        nodesVisited: 1,
        memoryLabel: 'Min-Heap (1 board state)',
        auxObjects: 1,
        finalBoard: rootBoard
      });
      return { step: () => ({ done: true, result: doneRes }) };
    }

    function inspectState(board, rU, cU, bU, emptyCount) {
      let bestCode = -1;
      let bestMask = 0n;
      let minC = n + 1;
      for (let code = 0; code < total; code++) {
        if (board[code] !== 0) continue;
        const m = FULL & ~(rU[cellRow[code]] | cU[cellCol[code]] | bU[cellBox[code]]);
        const cnt = popcountBigInt(m, n);
        if (cnt === 0) return { bestCode: code, bestMask: 0n, minC: 0, score: Infinity };
        if (cnt < minC) {
          minC = cnt;
          bestCode = code;
          bestMask = m;
          if (minC === 1) break;
        }
      }
      return {
        bestCode,
        bestMask,
        minC,
        score: emptyCount * (n + 2) + minC
      };
    }

    const tInit = performance.now();
    const heap = new MinHeap();
    const rootInfo = inspectState(rootBoard, rowU, colU, boxU, initialEmpty);
    let activeMs = performance.now() - tInit;

    if (rootInfo.minC === 0) {
      const doneRes = buildResult(meta, geo, tel, {
        solved: false,
        backtracks: 1,
        nodesVisited: 1,
        memoryLabel: 'Min-Heap of cloned boards (1 state)',
        auxObjects: 1,
        elapsedMs: activeMs,
        finalBoard: rootBoard
      });
      return { step: () => ({ done: true, result: doneRes }) };
    }

    heap.push({
      board: rootBoard,
      rowU,
      colU,
      boxU,
      emptyCount: initialEmpty,
      depth: 0,
      bestCode: rootInfo.bestCode,
      bestMask: rootInfo.bestMask,
      minC: rootInfo.minC,
      score: rootInfo.score,
      lastCode: -1,
      lastKind: 'guess'
    });

    let totalOps = 0;
    let attempts = 0;
    let backtracks = 0;
    let guesses = 0;
    let deductions = 0;
    let nodesVisited = 0;
    let maxDepth = 0;
    let peakQueueSize = 1;
    let totalClones = 1;
    let solvedBoard = null;
    let finished = false;
    let capped = false;
    let capReason = null;

    function snapshot(copyTel) {
      return buildResult(meta, geo, tel, {
        running: !finished,
        solved: Boolean(solvedBoard),
        capped,
        capReason,
        attempts,
        backtracks,
        guesses,
        deductions,
        nodesVisited,
        maxDepth,
        memoryLabel: `Min-Heap (${totalClones.toLocaleString()} cloned boards, peak ${peakQueueSize.toLocaleString()})`,
        auxObjects: totalClones,
        elapsedMs: activeMs,
        copyTel,
        finalBoard: finished ? (solvedBoard || rootBoard) : null
      });
    }

    function step(budgetOps = Infinity, budgetMs = Infinity) {
      if (finished) return { done: true, result: snapshot(false) };

      const sliceStart = performance.now();
      let sliceOps = 0;

      while (heap.size > 0) {
        if (sliceOps >= budgetOps) break;
        if ((sliceOps & 255) === 0 && (performance.now() - sliceStart) >= budgetMs) break;
        if (totalOps >= maxOps) {
          capped = true;
          capReason = `${maxOps.toLocaleString()} ops cap`;
          finished = true;
          break;
        }
        if ((sliceOps & 255) === 0 && (activeMs + (performance.now() - sliceStart)) >= maxMs) {
          capped = true;
          capReason = `${maxMs} ms limit`;
          finished = true;
          break;
        }

        const cur = heap.pop();
        nodesVisited++;
        if (cur.depth > maxDepth) maxDepth = cur.depth;

        if (cur.lastCode !== -1) {
          attempts++;
          if (cur.lastKind === 'deduced') deductions++;
          else guesses++;
          recordCellTouch(tel, cur.lastCode, cur.lastKind);
        }

        if (cur.emptyCount === 0) {
          solvedBoard = cur.board;
          finished = true;
          break;
        }

        const code = cur.bestCode;
        const mask = cur.bestMask;
        const r = cellRow[code];
        const c = cellCol[code];
        const b = cellBox[code];
        const childKind = cur.minC === 1 ? 'deduced' : 'guess';

        for (let v = n; v >= 1; v--) {
          const bit = BITS[v];
          if ((mask & bit) === 0n) continue;
          totalOps++;
          sliceOps++;

          const nextBoard = cur.board.slice();
          const nextR = cur.rowU.slice();
          const nextC = cur.colU.slice();
          const nextB = cur.boxU.slice();
          nextBoard[code] = v;
          nextR[r] |= bit;
          nextC[c] |= bit;
          nextB[b] |= bit;
          totalClones++;

          const nextEmpty = cur.emptyCount - 1;
          if (nextEmpty === 0) {
            heap.push({
              board: nextBoard,
              rowU: nextR,
              colU: nextC,
              boxU: nextB,
              emptyCount: 0,
              depth: cur.depth + 1,
              bestCode: -1,
              bestMask: 0n,
              minC: 0,
              score: -1,
              lastCode: code,
              lastKind: childKind
            });
            continue;
          }

          const info = inspectState(nextBoard, nextR, nextC, nextB, nextEmpty);
          if (info.minC === 0) {
            backtracks++;
            attempts++;
            if (childKind === 'deduced') deductions++;
            else guesses++;
            recordCellTouch(tel, code, childKind);
            continue;
          }

          heap.push({
            board: nextBoard,
            rowU: nextR,
            colU: nextC,
            boxU: nextB,
            emptyCount: nextEmpty,
            depth: cur.depth + 1,
            bestCode: info.bestCode,
            bestMask: info.bestMask,
            minC: info.minC,
            score: info.score,
            lastCode: code,
            lastKind: childKind
          });
        }

        if (heap.size > peakQueueSize) peakQueueSize = heap.size;
      }

      activeMs += performance.now() - sliceStart;
      if (heap.size === 0 || solvedBoard) finished = true;

      return { done: finished, result: snapshot(!finished) };
    }

    return { step };
  }

  /* ─────────────────────────────────────────────────────────────────────────
     5. RESUMABLE ITERATIVE DANCING LINKS — KNUTH'S ALGORITHM X (DLX)
  ───────────────────────────────────────────────────────────────────────── */

  function createDancingLinksStepper(flatBoard, geo, meta, opts = {}) {
    const maxOps = opts.maxOps ?? Infinity;
    const maxMs = opts.maxMs ?? Infinity;
    const tel = createTelemetry(geo.total);
    const work = new Int32Array(flatBoard);
    initGivenKinds(work, tel);

    const state = validateInitialBoard(work, geo);
    if (!state) {
      const doneRes = buildResult(meta, geo, tel, {
        valid: false,
        solved: false,
        memoryLabel: '4-way toroidal DLX matrix',
        finalBoard: work
      });
      return { step: () => ({ done: true, result: doneRes }) };
    }

    const { n, total, cellRow, cellCol, cellBox } = geo;
    const { FULL, BITS, rowU, colU, boxU } = state;
    const numCols = 4 * total;

    const tSetup = performance.now();

    const emptyCells = [];
    const candMasks = new Array(total);
    let candRowCount = 0;

    for (let code = 0; code < total; code++) {
      if (work[code] !== 0) continue;
      emptyCells.push(code);
      const m = FULL & ~(rowU[cellRow[code]] | colU[cellCol[code]] | boxU[cellBox[code]]);
      candMasks[code] = m;
      candRowCount += popcountBigInt(m, n);
    }

    if (emptyCells.length === 0) {
      const doneRes = buildResult(meta, geo, tel, {
        solved: true,
        nodesVisited: 1,
        memoryLabel: '4-way DLX (0 active constraints)',
        auxObjects: 1,
        elapsedMs: performance.now() - tSetup,
        finalBoard: work
      });
      return { step: () => ({ done: true, result: doneRes }) };
    }

    const activeColMap = new Int32Array(numCols).fill(-1);
    let activeCols = 0;
    for (let code = 0; code < total; code++) {
      if (work[code] === 0) activeColMap[code] = ++activeCols;
    }
    for (let r = 0; r < n; r++) {
      for (let v = 1; v <= n; v++) {
        if ((rowU[r] & BITS[v]) === 0n) activeColMap[total + r * n + (v - 1)] = ++activeCols;
      }
    }
    for (let c = 0; c < n; c++) {
      for (let v = 1; v <= n; v++) {
        if ((colU[c] & BITS[v]) === 0n) activeColMap[2 * total + c * n + (v - 1)] = ++activeCols;
      }
    }
    for (let b = 0; b < n; b++) {
      for (let v = 1; v <= n; v++) {
        if ((boxU[b] & BITS[v]) === 0n) activeColMap[3 * total + b * n + (v - 1)] = ++activeCols;
      }
    }

    const maxNodes = 1 + activeCols + candRowCount * 4;
    const L = new Int32Array(maxNodes);
    const R = new Int32Array(maxNodes);
    const U = new Int32Array(maxNodes);
    const D = new Int32Array(maxNodes);
    const C = new Int32Array(maxNodes);
    const S = new Int32Array(activeCols + 1);
    const nodeCell = new Int32Array(maxNodes).fill(-1);
    const nodeVal = new Int32Array(maxNodes);

    for (let c = 0; c <= activeCols; c++) {
      L[c] = c === 0 ? activeCols : c - 1;
      R[c] = c === activeCols ? 0 : c + 1;
      U[c] = c;
      D[c] = c;
      C[c] = c;
      S[c] = 0;
    }

    let nextNode = activeCols + 1;
    for (let i = 0; i < emptyCells.length; i++) {
      const code = emptyCells[i];
      const r = cellRow[code];
      const c = cellCol[code];
      const b = cellBox[code];
      const mask = candMasks[code];

      for (let v = 1; v <= n; v++) {
        if ((mask & BITS[v]) === 0n) continue;
        const c1 = activeColMap[code];
        const c2 = activeColMap[total + r * n + (v - 1)];
        const c3 = activeColMap[2 * total + c * n + (v - 1)];
        const c4 = activeColMap[3 * total + b * n + (v - 1)];
        if (c1 < 0 || c2 < 0 || c3 < 0 || c4 < 0) continue;

        const cols = [c1, c2, c3, c4];
        const first = nextNode;
        for (let k = 0; k < 4; k++) {
          const col = cols[k];
          const nd = nextNode++;
          C[nd] = col;
          nodeCell[nd] = code;
          nodeVal[nd] = v;

          U[nd] = U[col];
          D[nd] = col;
          D[U[col]] = nd;
          U[col] = nd;
          S[col]++;

          L[nd] = k === 0 ? first + 3 : nd - 1;
          R[nd] = k === 3 ? first : nd + 1;
        }
      }
    }

    const totalNodesAllocated = nextNode;
    let activeMs = performance.now() - tSetup;

    function cover(col) {
      L[R[col]] = L[col];
      R[L[col]] = R[col];
      for (let i = D[col]; i !== col; i = D[i]) {
        for (let j = R[i]; j !== i; j = R[j]) {
          U[D[j]] = U[j];
          D[U[j]] = D[j];
          S[C[j]]--;
        }
      }
    }

    function uncover(col) {
      for (let i = U[col]; i !== col; i = U[i]) {
        for (let j = L[i]; j !== i; j = L[j]) {
          S[C[j]]++;
          U[D[j]] = j;
          D[U[j]] = j;
        }
      }
      L[R[col]] = col;
      R[L[col]] = col;
    }

    const frames = [];
    const solutionNodes = [];
    let wantEnter = true;
    let totalOps = 0;
    let attempts = 0;
    let backtracks = 0;
    let guesses = 0;
    let deductions = 0;
    let nodesVisited = 0;
    let maxDepth = 0;
    let solved = false;
    let finished = false;
    let capped = false;
    let capReason = null;

    function snapshot(copyTel) {
      return buildResult(meta, geo, tel, {
        running: !finished,
        solved,
        capped,
        capReason,
        attempts,
        backtracks,
        guesses,
        deductions,
        nodesVisited,
        maxDepth,
        memoryLabel: `4-way DLX (${totalNodesAllocated.toLocaleString()} matrix nodes, ${activeCols.toLocaleString()} cols)`,
        auxObjects: totalNodesAllocated,
        elapsedMs: activeMs,
        copyTel,
        finalBoard: finished ? work : null
      });
    }

    function step(budgetOps = Infinity, budgetMs = Infinity) {
      if (finished) return { done: true, result: snapshot(false) };

      const sliceStart = performance.now();
      let sliceOps = 0;

      while (!finished) {
        if (sliceOps >= budgetOps) break;
        if ((sliceOps & 2047) === 0 && (performance.now() - sliceStart) >= budgetMs) break;
        if (totalOps >= maxOps) {
          capped = true;
          capReason = `${maxOps.toLocaleString()} ops cap`;
          finished = true;
          break;
        }
        if ((sliceOps & 2047) === 0 && (activeMs + (performance.now() - sliceStart)) >= maxMs) {
          capped = true;
          capReason = `${maxMs} ms limit`;
          finished = true;
          break;
        }

        if (wantEnter) {
          nodesVisited++;
          if (frames.length > maxDepth) maxDepth = frames.length;

          if (R[0] === 0) {
            for (let i = 0; i < solutionNodes.length; i++) {
              const nd = solutionNodes[i];
              work[nodeCell[nd]] = nodeVal[nd];
            }
            solved = true;
            finished = true;
            break;
          }

          let bestCol = R[0];
          let minS = S[bestCol];
          if (minS > 1) {
            for (let c = R[bestCol]; c !== 0; c = R[c]) {
              totalOps++;
              sliceOps++;
              if (S[c] < minS) {
                minS = S[c];
                bestCol = c;
                if (minS <= 1) break;
              }
            }
          }

          if (minS === 0) {
            if (guesses === 0) backtracks++;
            wantEnter = false;
          } else {
            cover(bestCol);
            frames.push({
              bestCol,
              isSingle: minS === 1,
              currRow: D[bestCol],
              activeRow: 0
            });
            wantEnter = false;
          }
        } else {
          if (frames.length === 0) {
            solved = false;
            finished = true;
            break;
          }

          const f = frames[frames.length - 1];
          if (f.activeRow !== 0) {
            const prevR = f.activeRow;
            for (let j = L[prevR]; j !== prevR; j = L[j]) uncover(C[j]);
            solutionNodes.pop();
            if (!f.isSingle) backtracks++;
            f.currRow = D[f.currRow];
            f.activeRow = 0;
          }

          if (f.currRow !== f.bestCol) {
            totalOps++;
            sliceOps++;
            const r = f.currRow;
            f.activeRow = r;
            attempts++;
            if (f.isSingle) deductions++;
            else guesses++;
            recordCellTouch(tel, nodeCell[r], f.isSingle ? 'deduced' : 'guess');

            solutionNodes.push(r);
            for (let j = R[r]; j !== r; j = R[j]) cover(C[j]);
            wantEnter = true;
          } else {
            uncover(f.bestCol);
            frames.pop();
            wantEnter = false;
          }
        }
      }

      activeMs += performance.now() - sliceStart;
      return { done: finished, result: snapshot(!finished) };
    }

    return { step };
  }

  /* ─────────────────────────────────────────────────────────────────────────
     6. OUR APPROACH (SudokuEngine Uncapped Telemetry Wrapper)
  ───────────────────────────────────────────────────────────────────────── */

  function createOurApproachStepper(flatBoard, geo, meta, opts = {}) {
    const Engine = global.SudokuEngine || (typeof require === 'function' ? require('./solver.js') : null);
    if (!Engine) throw new Error('SudokuEngine is required before SudokuBaselines.');

    return {
      step() {
        const tel = createTelemetry(geo.total);
        const input = new Int32Array(flatBoard);
        initGivenKinds(input, tel);

        const solver = Engine.createSolver(geo.boxRows, geo.boxCols);
        const maxSteps = opts.maxSteps ?? Infinity;
        const EV = Engine.EV;

        let attempts = 0;
        let backtracks = 0;
        let guesses = 0;
        let deductions = 0;
        let maxDepth = 0;

        const t0 = performance.now();
        const res = solver.solve(input, {
          recordSteps: false,
          maxSteps,
          onEvent(type, r, c, depth) {
            if (depth > maxDepth) maxDepth = depth;
            if (type === EV.NAKED || type === EV.HIDDEN) {
              deductions++;
              attempts++;
              if (r !== null && c !== null) recordCellTouch(tel, r * geo.n + c, 'deduced');
            } else if (type === EV.GUESS) {
              guesses++;
              attempts++;
              if (r !== null && c !== null) recordCellTouch(tel, r * geo.n + c, 'guess');
            } else if (type === EV.BACKTRACK) {
              backtracks++;
            }
          }
        });
        const elapsedMs = performance.now() - t0;

        if (!res.valid) {
          return {
            done: true,
            result: buildResult(meta, geo, tel, {
              valid: false,
              solved: false,
              memoryLabel: `1 board + ${3 * geo.n} bitmasks + LIFO undo log`,
              elapsedMs,
              finalBoard: input
            })
          };
        }

        return {
          done: true,
          result: buildResult(meta, geo, tel, {
            solved: res.solved,
            capped: res.capped,
            capReason: res.capped ? `${maxSteps.toLocaleString()} steps cap` : null,
            attempts,
            backtracks,
            guesses,
            deductions,
            nodesVisited: 1 + guesses,
            maxDepth,
            memoryLabel: `1 board + ${3 * geo.n} bitmasks + LIFO undo (0 clones)`,
            auxObjects: 0,
            elapsedMs,
            finalBoard: res.finalBoard
          })
        };
      }
    };
  }

  /* ─────────────────────────────────────────────────────────────────────────
     METHOD CATALOG, STEPPER FACTORY & SYNC RUNNER
  ───────────────────────────────────────────────────────────────────────── */

  const METHOD_SPECS = [
    {
      id: 'ours',
      name: 'Our Approach (Bitmask + Worklist + MRV)',
      shortName: 'Our Approach',
      category: 'Ours',
      orderHint: 'Propagation cascade → tightest MRV pockets',
      tagline: 'Bitmasks, Naked/Hidden Singles worklist, MRV, fail-fast checks, LIFO undo'
    },
    {
      id: 'backtrack-forward',
      name: 'Standard Backtracking',
      shortName: 'Backtracking',
      category: 'Blind Order',
      orderHint: n => `Row-major scan (R1C1 → R${n}C${n})`,
      tagline: 'Fixed top-left to bottom-right order with no propagation or MRV'
    },
    {
      id: 'backtrack-reverse',
      name: 'Reverse Backtracking',
      shortName: 'Reverse BT',
      category: 'Blind Order',
      orderHint: n => `Reverse scan (R${n}C${n} → R1C1)`,
      tagline: 'Fixed bottom-right to top-left order; luck depends on clue skew'
    },
    {
      id: 'backtrack-spiral',
      name: 'Spiral Backtracking',
      shortName: 'Spiral BT',
      category: 'Blind Order',
      orderHint: 'Clockwise perimeter-inward spiral',
      tagline: 'Fixed geometric spiral traversal ignoring constraint density'
    },
    {
      id: 'best-first',
      name: 'Best-First Search',
      shortName: 'Best-First',
      category: 'Best-First',
      orderHint: 'Min-Heap priority queue (MRV score)',
      tagline: 'Expands lowest-cost cloned board states from a priority queue'
    },
    {
      id: 'dancing-links',
      name: 'Dancing Links (DLX)',
      shortName: 'Dancing Links',
      category: 'Exact Cover',
      orderHint: 'Knuth Algorithm X · min-size column',
      tagline: '4-way circular exact-cover matrix with S-heuristic'
    }
  ];

  function createMethodStepper(methodId, flatBoard, boxRows = 3, boxCols = 3, options = {}) {
    const geo = createGeometry(boxRows, boxCols);
    const meta = METHOD_SPECS.find(m => m.id === methodId);
    if (!meta) throw new Error(`Unknown methodId: ${methodId}`);

    switch (methodId) {
      case 'ours':
        return createOurApproachStepper(flatBoard, geo, meta, options);
      case 'backtrack-forward':
        return createOrderedBacktrackStepper(flatBoard, geo, buildForwardOrder(geo.n), meta, options);
      case 'backtrack-reverse':
        return createOrderedBacktrackStepper(flatBoard, geo, buildReverseOrder(geo.n), meta, options);
      case 'backtrack-spiral':
        return createOrderedBacktrackStepper(flatBoard, geo, buildSpiralOrder(geo.n), meta, options);
      case 'best-first':
        return createBestFirstStepper(flatBoard, geo, meta, options);
      case 'dancing-links':
        return createDancingLinksStepper(flatBoard, geo, meta, options);
      default:
        throw new Error(`Unsupported methodId: ${methodId}`);
    }
  }

  function compareAll(flatBoard, boxRows = 3, boxCols = 3, options = {}) {
    const geo = createGeometry(boxRows, boxCols);
    const results = METHOD_SPECS.map(spec => {
      const stepper = createMethodStepper(spec.id, flatBoard, boxRows, boxCols, options);
      return stepper.step(Infinity, Infinity).result;
    });

    return {
      geo,
      initialBoard: new Int32Array(flatBoard),
      results
    };
  }

  const api = {
    METHOD_SPECS,
    createGeometry,
    createMethodStepper,
    compareAll,
    buildForwardOrder,
    buildReverseOrder,
    buildSpiralOrder
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.SudokuBaselines = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
