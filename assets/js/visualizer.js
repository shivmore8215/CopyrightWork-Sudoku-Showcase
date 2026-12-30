/* ═══════════════════════════════════════════════════════════════════════════
   SUDOKU VISUALIZER UI CONTROLLER
   Manages multi-size grid rendering, step playback, pencil marks, interactive
   editing, custom size selection, and localStorage puzzle management.
═══════════════════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  const {
    EV,
    createSolver,
    serializeBoard,
    parsePuzzle,
    generatePuzzle
  } = window.SudokuEngine;
  const { SIZE_PRESETS, PUZZLES_BY_SIZE } = window.SudokuPuzzles;

  /* ═══════════════════════════════════════════════════════════════════
     APP STATE (Default: 9x9 -> 3x3 boxes)
  ═══════════════════════════════════════════════════════════════════ */
  let currentBoxRows = 3;
  let currentBoxCols = 3;
  let currentN = 9;
  let Solver = createSolver(currentBoxRows, currentBoxCols);

  let steps = [];
  let currentStep = 0;
  let playTimer = null;
  let isPlaying = false;
  let showPencil = false;
  let editMode = false;
  let editBoard = new Int32Array(currentN * currentN);
  let preEditState = null;
  let editTypedFresh = false;
  let loadedStr = '';
  let currentPuzzleMeta = PUZZLES_BY_SIZE['3x3'].find(p => p.name === 'Medium') || PUZZLES_BY_SIZE['3x3'][1];
  let noticeTimer = null;
  const modalStack = [];
  const modalOpenerMap = new Map();

  const NAV_MODAL_MAP = {
    'how-modal': 'btn-how-it-works',
    'authors-modal': 'btn-authors',
    'human-brain-modal': 'btn-human-brain',
    'compare-modal': 'btn-compare-methods'
  };

  const $ = id => document.getElementById(id);

  function sizeKey(br = currentBoxRows, bc = currentBoxCols) {
    return `${br}x${bc}`;
  }

  /* ═══════════════════════════════════════════════════════════════════
     GRID GEOMETRY & RESPONSIVE SIZING
  ═══════════════════════════════════════════════════════════════════ */
  function getLayoutMetrics(n) {
    if (n <= 4) return { px: '440px', cellFont: '2.2rem', pencilFont: '0.92rem', dense: false, scroll: false };
    if (n <= 6) return { px: '440px', cellFont: '1.78rem', pencilFont: '0.74rem', dense: false, scroll: false };
    if (n <= 9) return { px: '440px', cellFont: '1.5rem', pencilFont: '0.62rem', dense: false, scroll: false };
    if (n <= 12) return { px: '480px', cellFont: '1.12rem', pencilFont: '0.48rem', dense: true, scroll: false };
    if (n <= 16) return { px: '512px', cellFont: '0.9rem', pencilFont: '0.42rem', dense: true, scroll: false };
    const pxNum = Math.max(504, n * 28);
    return { px: `${pxNum}px`, cellFont: '0.72rem', pencilFont: '0.35rem', dense: true, scroll: true };
  }

  function buildGrid() {
    const g = $('sudoku-grid');
    const card = document.querySelector('.board-card');
    const wrap = document.querySelector('.board-grid-wrapper');
    const metrics = getLayoutMetrics(currentN);

    g.style.setProperty('--grid-n', String(currentN));
    g.style.setProperty('--box-rows', String(currentBoxRows));
    g.style.setProperty('--box-cols', String(currentBoxCols));
    g.style.setProperty('--grid-px', metrics.px);
    g.style.setProperty('--cell-font', metrics.cellFont);
    g.style.setProperty('--pencil-font', metrics.pencilFont);

    card?.classList.toggle('board-dense', metrics.dense);
    wrap?.classList.toggle('board-scrollable', metrics.scroll);

    g.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (let r = 0; r < currentN; r++) {
      for (let c = 0; c < currentN; c++) {
        const el = document.createElement('div');
        const classes = ['cell'];
        if (c === currentN - 1) classes.push('last-col');
        else if ((c + 1) % currentBoxCols === 0) classes.push('box-right');
        if (r === currentN - 1) classes.push('last-row');
        else if ((r + 1) % currentBoxRows === 0) classes.push('box-bottom');

        el.className = classes.join(' ');
        el.dataset.baseClass = classes.join(' ');
        el.dataset.row = String(r);
        el.dataset.col = String(c);
        el.setAttribute('role', 'gridcell');
        el.setAttribute('aria-label', `Row ${r + 1} Column ${c + 1}`);
        el.addEventListener('click', onCellClick);
        frag.appendChild(el);
      }
    }
    g.appendChild(frag);
    updateSizeLabels();
  }

  function updateSizeLabels() {
    const label = `${currentN}×${currentN}`;
    const boxLabel = `${currentBoxRows}×${currentBoxCols} boxes`;
    if ($('size-trigger-label')) $('size-trigger-label').textContent = `Size: ${label}`;
    if ($('size-trigger-pill')) $('size-trigger-pill').textContent = `${currentBoxRows}×${currentBoxCols}`;
    if ($('board-geometry-pill')) $('board-geometry-pill').textContent = `${label} · ${boxLabel}`;
    if ($('board-puzzle-name') && currentPuzzleMeta) {
      $('board-puzzle-name').textContent = currentPuzzleMeta.name;
    }
  }

  function getCell(r, c) {
    return document.querySelector(`.cell[data-row="${r}"][data-col="${c}"]`);
  }

  /* ═══════════════════════════════════════════════════════════════════
     BOARD SIZE SWITCHING
  ═══════════════════════════════════════════════════════════════════ */
  function setBoardSize(boxRows, boxCols, options = {}) {
    const { autoLoadFirst = true, openEditEmpty = false, generateCustom = false } = options;
    stopPlay();
    if (editMode) toggleEditMode(false, { skipSolve: true });

    currentBoxRows = boxRows;
    currentBoxCols = boxCols;
    currentN = boxRows * boxCols;
    Solver = createSolver(boxRows, boxCols);
    editBoard = new Int32Array(currentN * currentN);
    window._editRC = null;
    editTypedFresh = false;

    buildGrid();
    buildSizeDropdown();

    const key = sizeKey(boxRows, boxCols);
    const list = PUZZLES_BY_SIZE[key];

    if (openEditEmpty) {
      const emptyBoard = new Int32Array(currentN * currentN);
      currentPuzzleMeta = { name: `Custom ${currentN}×${currentN}`, sub: `${boxRows}×${boxCols} sub-grids` };
      loadEmptyForEdit(emptyBoard);
      buildPuzzleDropdown();
      return;
    }

    if (generateCustom || !list || !list.length) {
      const generated = generatePuzzle(boxRows, boxCols);
      const genMeta = {
        name: `Generated ${currentN}×${currentN}`,
        sub: `${boxRows}×${boxCols} sub-grids · Random valid puzzle`
      };
      loadBoardAndSolve(generated, genMeta);
      buildPuzzleDropdown();
      return;
    }

    if (autoLoadFirst) {
      loadAndSolve(list[0].str, list[0]);
    }
    buildPuzzleDropdown();
  }

  function loadEmptyForEdit(emptyBoard) {
    loadedStr = serializeBoard(emptyBoard, currentN);
    editBoard = emptyBoard.slice();
    steps = [{
      type: EV.GIVEN,
      row: null,
      col: null,
      val: 0,
      depth: 0,
      candidates: [],
      unitType: null,
      unitIndex: null,
      stack: [],
      title: 'Empty Grid Ready',
      explainShort: 'Enter clues in the grid',
      explainLong: `Click any cell and enter values 1–${currentN} to build a custom ${currentN}×${currentN} puzzle.`,
      board: emptyBoard.slice()
    }];
    applyStep(0);
    toggleEditMode(true);
  }

  /* ═══════════════════════════════════════════════════════════════════
     STEP RENDERING
  ═══════════════════════════════════════════════════════════════════ */
  function applyStep(idx) {
    if (!steps.length) return;
    if (idx < 0) idx = 0;
    if (idx >= steps.length) idx = steps.length - 1;
    currentStep = idx;

    const step = steps[idx];
    const board = step.board;
    const initialBoard = steps[0].board;
    const candMasks = showPencil ? Solver.computeCands(board) : null;
    const total = currentN * currentN;

    const unitSet = new Set();
    if (step.unitType !== null && step.unitIndex !== null) {
      const cells = Solver.getUnitCells(step.unitType, step.unitIndex);
      for (const [ur, uc] of cells) unitSet.add(ur * currentN + uc);
    } else if ((step.type === EV.NAKED || step.type === EV.GUESS) && step.row !== null && step.col !== null) {
      const sr = Math.floor(step.row / currentBoxRows) * currentBoxRows;
      const sc = Math.floor(step.col / currentBoxCols) * currentBoxCols;
      for (let i = 0; i < currentN; i++) {
        unitSet.add(step.row * currentN + i);
        unitSet.add(i * currentN + step.col);
      }
      for (let rr = sr; rr < sr + currentBoxRows; rr++) {
        for (let cc = sc; cc < sc + currentBoxCols; cc++) {
          unitSet.add(rr * currentN + cc);
        }
      }
    }

    const undoneSet = new Set(step.type === EV.BACKTRACK && Array.isArray(step.undone) ? step.undone : []);

    const cellEv = new Array(total).fill(null);
    for (let i = 0; i <= idx; i++) {
      const s = steps[i];
      if (s.row === null) continue;
      const code = s.row * currentN + s.col;
      if (s.type === EV.CONTRA || s.type === EV.BACKTRACK || s.type === EV.SOLVED) continue;
      if (board[code] !== 0) cellEv[code] = s.type;
    }

    document.querySelectorAll('.cell').forEach(cell => {
      const r = +cell.dataset.row;
      const c = +cell.dataset.col;
      const code = r * currentN + c;
      const val = board[code];
      const isGiven = initialBoard[code] !== 0;

      cell.className = cell.dataset.baseClass || 'cell';
      if (editMode) {
        cell.classList.add('edit-mode');
        cell.textContent = val ? String(val) : '';
        return;
      }

      if (isGiven) cell.classList.add('given');
      if (unitSet.has(code)) cell.classList.add('unit-tint');
      if (cellEv[code]) cell.classList.add('ev-' + cellEv[code]);
      if (step.type === EV.CONTRA) {
        if (step.row === r && step.col === c) cell.classList.add('ev-contra');
        else if (step.row === null && unitSet.has(code)) cell.classList.add('ev-contra-unit');
      } else if (step.type === EV.BACKTRACK) {
        if (step.row === r && step.col === c) cell.classList.add('ev-backtrack-cell');
        else if (undoneSet.has(code)) cell.classList.add('ev-undone-cell');
      }
      if (step.row === r && step.col === c) cell.classList.add('active-cell');
      if (val && !isGiven && cellEv[code]) cell.classList.add('warm-highlight');

      cell.innerHTML = '';
      if (val) {
        cell.textContent = String(val);
        cell.setAttribute('aria-label', `Row ${r + 1} Column ${c + 1}: ${val}${isGiven ? ', given clue' : ''}`);
      } else {
        cell.setAttribute('aria-label', `Row ${r + 1} Column ${c + 1}: empty`);
      }
      if (!val && showPencil && candMasks && candMasks[code]) {
        const mask = candMasks[code];
        const wrap = document.createElement('div');
        wrap.className = 'pencil-wrap';
        for (let v = 1; v <= currentN; v++) {
          const pm = document.createElement('div');
          pm.className = 'pencil-mark';
          if (mask & (1n << BigInt(v - 1))) pm.textContent = String(v);
          wrap.appendChild(pm);
        }
        cell.appendChild(wrap);
      }
    });

    const filledCount = board.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0);
    const progEl = $('board-progress-pill');
    if (progEl) progEl.textContent = `${filledCount} / ${total}`;

    renderCurrentStepCard(step, idx);
    renderStack(step);
    updateStats(idx, filledCount, total);
    updateScrubber(idx);
  }

  function renderCurrentStepCard(step, idx) {
    const stepCard = $('card-current-step');
    if (editMode) {
      if (stepCard) stepCard.setAttribute('data-step-type', 'edit');
      $('explanation-badge').textContent = 'Edit Mode';
      $('step-headline').textContent = `Editing ${currentN}×${currentN} Grid`;
      $('explanation-text').textContent = currentN <= 9
        ? `Click any cell and type 1–${currentN} or tap the keypad below (0 or Erase clears). Click "Done & Solve" to run the solver.`
        : `Click any cell and type 1–${currentN} or tap the keypad below (two digits supported). Click "Done & Solve" to run the solver.`;
      return;
    }

    if (idx === 0 && step.type === EV.GIVEN) {
      if (stepCard) stepCard.setAttribute('data-step-type', 'ready');
      $('explanation-badge').textContent = 'Ready';
      $('step-headline').textContent = 'See the logic unfold.';
      $('explanation-text').textContent = `Press Play or use the arrow keys to explore each solver decision on this ${currentN}×${currentN} board (${currentBoxRows}×${currentBoxCols} sub-grids).`;
      return;
    }

    const EV_NAMES = {
      given: 'Given Clue',
      naked: 'Naked Single',
      hidden: 'Hidden Single',
      guess: 'Guess (MRV)',
      contra: 'Contradiction',
      backtrack: 'Backtrack',
      solved: 'Solved',
      unsolvable: 'Unsolvable'
    };

    if (stepCard) stepCard.setAttribute('data-step-type', step.type || 'ready');
    $('explanation-badge').textContent = EV_NAMES[step.type] || step.type;
    $('step-headline').textContent = step.title || `Step ${idx + 1}`;
    $('explanation-text').innerHTML = step.explainLong || step.explainShort || '';
  }

  function renderStack(step) {
    const container = $('stack-container');
    const scrollArea = $('stack-scroll-area');
    const spLabel = $('stack-sp-label');
    const stack = step.stack || [];

    $('stack-frame-count').textContent = `${stack.length} FRAME${stack.length !== 1 ? 'S' : ''}`;

    if (!stack.length) {
      if (spLabel) spLabel.textContent = 'SP: EMPTY';
      if (step.type === EV.UNSOLVABLE) {
        const isDuplicate = step.explainShort === 'Duplicate clues detected.';
        container.innerHTML = `
          <div class="stack-empty stack-empty-fail">
            <div class="stack-empty-main">${isDuplicate ? 'Solver not started (invalid board)' : 'Call stack unwound (0 frames)'}</div>
            <div class="stack-empty-sub">${isDuplicate ? 'Duplicate clues conflict before calling <code>solveBoard()</code>' : 'All recursive calls returned <code>false</code> — no legal solution exists'}</div>
          </div>`;
      } else {
        container.innerHTML = `
          <div class="stack-empty">
            <div class="stack-empty-main">Stack empty</div>
            <div class="stack-empty-sub">Press Play or Next step to invoke <code>solveBoard()</code></div>
          </div>`;
      }
      if (scrollArea) scrollArea.scrollTop = 0;
      return;
    }

    const topIdx = stack.length - 1;
    const isBacktrackStep = step.type === EV.BACKTRACK;
    const isContraStep = step.type === EV.CONTRA;
    const isSolvedStep = step.type === EV.SOLVED;

    if (spLabel) {
      if (isBacktrackStep) spLabel.textContent = `SP → POP #${topIdx}`;
      else if (isContraStep) spLabel.textContent = `SP → ERR #${topIdx}`;
      else if (isSolvedStep) spLabel.textContent = `SP → OK #${topIdx}`;
      else spLabel.textContent = `SP → #${topIdx}`;
    }

    container.innerHTML = '';
    const frag = document.createDocumentFragment();

    for (let i = topIdx; i >= 0; i--) {
      const frame = stack[i];
      const isTop = i === topIdx;
      const isResumingCaller = isBacktrackStep && i === topIdx - 1;
      const fnLabel = frame.isRoot
        ? 'solveBoard(init)'
        : `solveBoard(R${frame.row + 1}C${frame.col + 1} = ${frame.val})`;

      let ptrText = '│';
      let stateClass = 'mem-frame-waiting';
      let badgeText = `D${frame.depth} · WAITING`;
      let badgeClass = 'frame-badge-parent';
      let detailText = '';

      if (isTop) {
        if (isBacktrackStep) {
          ptrText = 'POP ↶';
          stateClass = 'mem-frame-backtrack active';
          badgeText = `D${frame.depth} · ↶ POP`;
          badgeClass = 'frame-badge-backtrack';
          const remNote = frame.remaining && frame.remaining.length
            ? `next: ${frame.remaining[0]}`
            : 'no options left';
          detailText = `return false · failed ${frame.val} · ${remNote}`;
        } else if (isContraStep) {
          ptrText = 'SP →';
          stateClass = 'mem-frame-contra active';
          badgeText = `D${frame.depth} · ✕ DEAD END`;
          badgeClass = 'frame-badge-contra';
          detailText = frame.isRoot
            ? 'contradiction at root · returning false'
            : `contradiction · failed ${frame.val} of [${frame.candidates.join(', ')}]`;
        } else if (isSolvedStep) {
          ptrText = 'SP →';
          stateClass = 'mem-frame-solved active';
          badgeText = `D${frame.depth} · ✓ SOLVED`;
          badgeClass = 'frame-badge-solved';
          detailText = frame.isRoot
            ? 'all units satisfied · return true'
            : `confirmed ${frame.val} · return true`;
        } else if (step.type === EV.GUESS) {
          ptrText = 'SP →';
          stateClass = 'mem-frame-guess active';
          badgeText = `D${frame.depth} · GUESS`;
          badgeClass = 'frame-badge-guess';
          const remStr = frame.remaining && frame.remaining.length
            ? `rem: ${frame.remaining.join(', ')}`
            : 'rem: none';
          detailText = `trying ${frame.val} of [${frame.candidates.join(', ')}] · ${remStr}`;
        } else {
          ptrText = 'SP →';
          stateClass = 'mem-frame-active active';
          badgeText = `D${frame.depth} · ACTIVE`;
          badgeClass = 'frame-badge-active';
          detailText = frame.isRoot
            ? 'constraint propagation (singles)'
            : `guess ${frame.val} of [${frame.candidates.join(', ')}] · propagating`;
        }
      } else if (isResumingCaller) {
        ptrText = 'RET ↵';
        stateClass = 'mem-frame-resuming';
        badgeText = `D${frame.depth} · RESUMING`;
        badgeClass = 'frame-badge-resume';
        const popped = stack[topIdx];
        const targetCell = `R${popped.row + 1}C${popped.col + 1}`;
        const nextAction = popped.remaining && popped.remaining.length
          ? `trying ${targetCell}=${popped.remaining[0]} next`
          : `${targetCell} exhausted · unwinding`;
        detailText = frame.isRoot
          ? `caller ← false from ${targetCell}=${popped.val} · ${nextAction}`
          : `chose ${frame.val} · caller ← false · ${nextAction}`;
      } else if (isSolvedStep) {
        ptrText = '│';
        stateClass = 'mem-frame-solved-caller';
        badgeText = `D${frame.depth} · ✓ OK`;
        badgeClass = 'frame-badge-solved';
        detailText = frame.isRoot
          ? 'initial call · returning true'
          : `chose ${frame.val} of [${frame.candidates.join(', ')}] · returning true`;
      } else {
        detailText = frame.isRoot
          ? 'initial call · waiting on child frame'
          : `chose ${frame.val} of [${frame.candidates.join(', ')}] · awaiting return`;
      }

      const item = document.createElement('div');
      item.className = `mem-frame ${stateClass}`;
      item.title = frame.isRoot
        ? `Frame #${i} · ${fnLabel} · ${detailText}`
        : `Frame #${i} · ${fnLabel} · ${detailText} (click to highlight cell)`;

      const gutter = document.createElement('div');
      gutter.className = 'mem-frame-gutter';
      gutter.innerHTML = `<span class="mem-ptr">${ptrText}</span><span class="mem-slot">#${i}</span>`;

      const body = document.createElement('div');
      body.className = 'mem-frame-body';

      const topRow = document.createElement('div');
      topRow.className = 'mem-frame-top';

      const sigEl = document.createElement('span');
      sigEl.className = 'mem-fn-sig';
      sigEl.textContent = fnLabel;

      const badgeEl = document.createElement('span');
      badgeEl.className = `frame-badge ${badgeClass}`;
      badgeEl.textContent = badgeText;

      topRow.appendChild(sigEl);
      topRow.appendChild(badgeEl);

      const metaEl = document.createElement('div');
      metaEl.className = 'mem-frame-meta';
      metaEl.textContent = detailText;

      body.appendChild(topRow);
      body.appendChild(metaEl);

      item.appendChild(gutter);
      item.appendChild(body);

      if (!frame.isRoot && frame.row !== null && frame.col !== null) {
        const highlightFrameCell = () => {
          document.querySelectorAll('.cell').forEach(cl => cl.classList.remove('active-cell'));
          getCell(frame.row, frame.col)?.classList.add('active-cell');
        };
        item.tabIndex = 0;
        item.setAttribute('role', 'button');
        item.setAttribute('aria-label', `${fnLabel} (${badgeText}). Activate to highlight row ${frame.row + 1} column ${frame.col + 1}.`);
        item.addEventListener('click', highlightFrameCell);
        item.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            highlightFrameCell();
          }
        });
      }

      frag.appendChild(item);
    }

    container.appendChild(frag);
    if (scrollArea) scrollArea.scrollTop = 0;
  }

  function updateStats(idx, filledCount, totalCount) {
    if (!steps.length) return;
    let place = 0, naked = 0, hidden = 0, guess = 0, back = 0, maxD = 0;
    const end = Math.min(idx + 1, steps.length);

    for (let i = 0; i < end; i++) {
      const s = steps[i];
      if (s.type === EV.NAKED) { place++; naked++; }
      else if (s.type === EV.HIDDEN) { place++; hidden++; }
      else if (s.type === EV.GUESS) guess++;
      else if (s.type === EV.BACKTRACK) back++;
      if (s.depth > maxD) maxD = s.depth;
    }

    $('st-place').textContent = place;
    $('st-naked').textContent = naked;
    $('st-hidden').textContent = hidden;
    $('st-guess').textContent = guess;
    $('st-back').textContent = back;
    $('st-depth').textContent = maxD;

    const total = totalCount || (currentN * currentN);
    const board = steps[idx]?.board;
    const filled = typeof filledCount === 'number'
      ? filledCount
      : (board ? board.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0) : 0);
    const pct = total > 0 ? Math.round((filled / total) * 100) : 0;

    const compBadge = $('stats-completion-badge');
    const compFill = $('stats-progress-fill');
    if (compBadge) compBadge.textContent = `${pct}% filled`;
    if (compFill) compFill.style.width = `${pct}%`;
  }

  function updateScrubber(idx) {
    const s = $('scrubber');
    const maxIdx = Math.max(0, steps.length - 1);
    s.max = maxIdx;
    s.value = idx;
    const pct = maxIdx > 0 ? ((idx / maxIdx) * 100).toFixed(2) : '0';
    s.style.setProperty('--scrub-pct', `${pct}%`);
    s.setAttribute('aria-valuetext', `Step ${idx} of ${maxIdx}`);
    $('step-counter-label').textContent = `Step ${idx} of ${maxIdx}`;

    const atStart = idx <= 0 || editMode;
    const atEnd = idx >= maxIdx || editMode;
    if ($('btn-reset')) $('btn-reset').disabled = atStart;
    if ($('btn-back')) $('btn-back').disabled = atStart;
    if ($('btn-fwd')) $('btn-fwd').disabled = atEnd;
    if ($('btn-play')) $('btn-play').disabled = editMode || maxIdx === 0;
  }

  /* ═══════════════════════════════════════════════════════════════════
     PLAYBACK ENGINE
  ═══════════════════════════════════════════════════════════════════ */
  const SPEED_DELAYS = [1200, 600, 280, 120, 50, 20, 8, 3];
  const SPEED_LABELS = ['0.2×', '0.4×', '0.7×', '1.0×', '1.5×', '2.5×', '4.0×', 'Max'];

  function updateSpeedLabel() {
    const v = +($('speed-slider')?.value || 4);
    const lbl = $('speed-value-label');
    if (lbl) lbl.textContent = SPEED_LABELS[Math.max(0, Math.min(7, v - 1))];
  }

  function getDelay() {
    const v = +$('speed-slider').value;
    return SPEED_DELAYS[Math.max(0, Math.min(7, v - 1))];
  }

  function setPlayButtonState(playing) {
    const btn = $('btn-play');
    if (!btn) return;
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    btn.setAttribute('aria-label', playing ? 'Pause solver steps' : 'Play solver steps');
    btn.innerHTML = playing
      ? `<svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><rect x="4.2" y="3.2" width="2.6" height="9.6" rx="0.6" fill="currentColor"/><rect x="9.2" y="3.2" width="2.6" height="9.6" rx="0.6" fill="currentColor"/></svg><span>Pause</span>`
      : `<svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><polygon points="5,3.2 12.6,8 5,12.8" fill="currentColor"/></svg><span>Play</span>`;
  }

  function playTick() {
    if (currentStep >= steps.length - 1) {
      stopPlay();
      return;
    }
    applyStep(currentStep + 1);
    playTimer = setTimeout(playTick, getDelay());
  }

  function startPlay() {
    if (isPlaying || editMode) return;
    if (currentStep >= steps.length - 1) applyStep(0);
    isPlaying = true;
    setPlayButtonState(true);
    playTick();
  }

  function stopPlay() {
    if (!isPlaying) return;
    clearTimeout(playTimer);
    isPlaying = false;
    setPlayButtonState(false);
  }

  function togglePlay() {
    isPlaying ? stopPlay() : startPlay();
  }

  /* ═══════════════════════════════════════════════════════════════════
     PUZZLE LOADING & SOLVING
  ═══════════════════════════════════════════════════════════════════ */
  function loadAndSolve(puzzleStr, meta) {
    const board = parsePuzzle(puzzleStr, currentN);
    if (!board) {
      showNotice(`Invalid ${currentN}×${currentN} puzzle — expected ${currentN * currentN} values (0–${currentN} or .).`);
      return;
    }
    loadBoardAndSolve(board, meta);
  }

  function loadBoardAndSolve(board, meta) {
    stopPlay();
    if (editMode) toggleEditMode(false, { skipSolve: true });

    loadedStr = serializeBoard(board, currentN);
    editBoard = board.slice();
    if (meta) currentPuzzleMeta = meta;
    updateSizeLabels();

    const result = Solver.solve(board);
    if (!result.valid) {
      showNotice(`Puzzle has duplicate clues in a row, column, or ${currentBoxRows}×${currentBoxCols} box.`);
      steps = [{
        type: EV.UNSOLVABLE,
        row: null,
        col: null,
        val: 0,
        depth: 0,
        candidates: [],
        unitType: null,
        unitIndex: null,
        stack: [],
        title: '✕ No Legal Solution Exists',
        explainShort: 'Duplicate clues detected.',
        explainLong: `This ${currentN}×${currentN} puzzle contains duplicate values in the same row, column, or ${currentBoxRows}×${currentBoxCols} box. Therefore, there is <strong>no legal solution</strong> for this puzzle.`,
        board: board.slice()
      }];
      applyStep(0);
      renderConflictBoard(board);
      return;
    }

    steps = result.steps;
    if (result.capped) {
      showNotice(`Step trace capped at ${steps.length - 1} steps for visualization speed.`);
    }
    applyStep(0);
  }

  function renderConflictBoard(board) {
    const conf = Solver.findConflicts(board);
    document.querySelectorAll('.cell').forEach(cell => {
      const r = +cell.dataset.row;
      const c = +cell.dataset.col;
      const code = r * currentN + c;
      cell.className = cell.dataset.baseClass || 'cell';
      cell.innerHTML = '';
      if (board[code]) {
        cell.textContent = String(board[code]);
        if (conf.has(code)) cell.classList.add('ev-contra');
      }
    });
  }

  /* ═══════════════════════════════════════════════════════════════════
     DROPDOWNS: SIZE SELECTOR & LOAD PUZZLE
  ═══════════════════════════════════════════════════════════════════ */
  function setDropdownOpen(dd, trigger, open) {
    if (!dd) return;
    dd.classList.toggle('open', open);
    if (trigger) trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      positionDropdown(dd);
    } else if (dd.style) {
      dd.style.left = '';
      dd.style.right = '';
    }
  }

  function closeAllDropdowns(restoreTrigger) {
    const sizeDd = $('size-dropdown');
    const puzzleDd = $('puzzle-dropdown');
    if (sizeDd?.classList.contains('open')) {
      setDropdownOpen(sizeDd, $('btn-size-trigger'), false);
      if (restoreTrigger) $('btn-size-trigger')?.focus();
    }
    if (puzzleDd?.classList.contains('open')) {
      setDropdownOpen(puzzleDd, $('btn-load-trigger'), false);
      if (restoreTrigger) $('btn-load-trigger')?.focus();
    }
  }

  function buildSizeDropdown() {
    const dd = $('size-dropdown');
    if (!dd) return;
    dd.innerHTML = '';

    const heading = document.createElement('div');
    heading.className = 'dropdown-section-label';
    heading.textContent = 'Select Puzzle Size';
    dd.appendChild(heading);

    const activeKey = sizeKey();
    let matchedPreset = false;

    SIZE_PRESETS.forEach(preset => {
      const isActive = preset.key === activeKey;
      if (isActive) matchedPreset = true;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.className = 'dropdown-item' + (isActive ? ' active' : '');
      btn.innerHTML = `
        <div class="dropdown-item-title">
          <span>${preset.label}</span>
          <span class="dropdown-badge">${preset.boxLabel}</span>
        </div>
        <span class="dropdown-item-desc">${preset.desc}</span>
      `;
      btn.addEventListener('click', () => {
        setDropdownOpen(dd, $('btn-size-trigger'), false);
        setBoardSize(preset.boxRows, preset.boxCols, { autoLoadFirst: true });
      });
      dd.appendChild(btn);
    });

    if (!matchedPreset) {
      const customActive = document.createElement('div');
      customActive.className = 'dropdown-item active';
      customActive.innerHTML = `
        <div class="dropdown-item-title">
          <span>${currentN}×${currentN} (Active Custom)</span>
          <span class="dropdown-badge">${currentBoxRows}×${currentBoxCols} boxes</span>
        </div>
        <span class="dropdown-item-desc">Custom sub-grid configuration</span>
      `;
      dd.appendChild(customActive);
    }

    const divider = document.createElement('div');
    divider.className = 'dropdown-divider';
    dd.appendChild(divider);

    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.setAttribute('role', 'menuitem');
    customBtn.className = 'dropdown-item';
    customBtn.innerHTML = `
      <div class="dropdown-item-title">
        <span>+ Custom Size (R×C)…</span>
      </div>
      <span class="dropdown-item-desc">Any boxRows × boxCols up to N = 64</span>
    `;
    customBtn.addEventListener('click', () => {
      setDropdownOpen(dd, $('btn-size-trigger'), false);
      $('custom-box-rows').value = String(currentBoxRows);
      $('custom-box-cols').value = String(currentBoxCols);
      updateCustomSizePreview();
      openModal('size-modal');
    });
    dd.appendChild(customBtn);
  }

  function buildPuzzleDropdown() {
    const dd = $('puzzle-dropdown');
    dd.innerHTML = '';

    const heading = document.createElement('div');
    heading.className = 'dropdown-section-label';
    heading.textContent = `${currentN}×${currentN} (${currentBoxRows}×${currentBoxCols}) Puzzles`;
    dd.appendChild(heading);

    const list = PUZZLES_BY_SIZE[sizeKey()] || [];
    list.forEach(p => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.className = 'dropdown-item' + (currentPuzzleMeta && currentPuzzleMeta.name === p.name ? ' active' : '');
      btn.innerHTML = `
        <div class="dropdown-item-title">
          <span>${p.name}</span>
        </div>
        <span class="dropdown-item-desc">${p.sub}</span>
      `;
      btn.addEventListener('click', () => {
        setDropdownOpen(dd, $('btn-load-trigger'), false);
        loadAndSolve(p.str, p);
        buildPuzzleDropdown();
      });
      dd.appendChild(btn);
    });

    if (list.length) {
      const div1 = document.createElement('div');
      div1.className = 'dropdown-divider';
      dd.appendChild(div1);
    }

    const genBtn = document.createElement('button');
    genBtn.type = 'button';
    genBtn.setAttribute('role', 'menuitem');
    genBtn.className = 'dropdown-item';
    genBtn.innerHTML = `
      <div class="dropdown-item-title">
        <span class="dropdown-item-inline">
          <svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="2.2"/>
            <circle cx="5.5" cy="5.5" r="0.8" fill="currentColor" stroke="none"/>
            <circle cx="10.5" cy="5.5" r="0.8" fill="currentColor" stroke="none"/>
            <circle cx="8" cy="8" r="0.8" fill="currentColor" stroke="none"/>
            <circle cx="5.5" cy="10.5" r="0.8" fill="currentColor" stroke="none"/>
            <circle cx="10.5" cy="10.5" r="0.8" fill="currentColor" stroke="none"/>
          </svg>
          <span>Generate Random ${currentN}×${currentN} Puzzle</span>
        </span>
      </div>
      <span class="dropdown-item-desc">Create &amp; solve a fresh ${currentBoxRows}×${currentBoxCols} board</span>
    `;
    genBtn.addEventListener('click', () => {
      setDropdownOpen(dd, $('btn-load-trigger'), false);
      const generated = generatePuzzle(currentBoxRows, currentBoxCols);
      loadBoardAndSolve(generated, {
        name: `Random ${currentN}×${currentN}`,
        sub: `${currentBoxRows}×${currentBoxCols} sub-grids · Generated`
      });
      buildPuzzleDropdown();
    });
    dd.appendChild(genBtn);

    const pasteBtn = document.createElement('button');
    pasteBtn.type = 'button';
    pasteBtn.setAttribute('role', 'menuitem');
    pasteBtn.className = 'dropdown-item';
    pasteBtn.innerHTML = `
      <div class="dropdown-item-title">
        <span>+ Paste ${currentN}×${currentN} String…</span>
      </div>
      <span class="dropdown-item-desc">Load any custom ${currentN * currentN}-cell puzzle</span>
    `;
    pasteBtn.addEventListener('click', () => {
      setDropdownOpen(dd, $('btn-load-trigger'), false);
      openPasteModal();
    });
    dd.appendChild(pasteBtn);
  }

  function openPasteModal() {
    const total = currentN * currentN;
    $('paste-title').textContent = `Paste ${currentN}×${currentN} Puzzle`;
    $('paste-sub').innerHTML = currentN <= 9
      ? `Enter <b>${total}</b> digits (<code>1–${currentN}</code> for clues, <code>0</code> or <code>.</code> for blanks) or space-separated numbers.`
      : `Enter <b>${total}</b> space/comma-separated values (<code>1–${currentN}</code>, <code>0</code> or <code>.</code> for blanks) or a ${total}-char <code>1–9/A–Z</code> string.`;
    const sampleList = PUZZLES_BY_SIZE[sizeKey()];
    $('paste-input').placeholder = sampleList?.[0]?.str || Array(total).fill(0).join(currentN <= 9 ? '' : ' ');
    $('paste-input').value = '';
    $('paste-error').textContent = '';
    openModal('paste-modal');
  }

  function updateCustomSizePreview() {
    const br = parseInt($('custom-box-rows').value, 10);
    const bc = parseInt($('custom-box-cols').value, 10);
    const errEl = $('size-error');
    const previewEl = $('custom-size-preview');

    if (!Number.isInteger(br) || !Number.isInteger(bc) || br <= 0 || bc <= 0) {
      previewEl.textContent = 'Enter positive integers for box rows and box columns.';
      errEl.textContent = 'Sub-grid dimensions must be at least 1×1.';
      return null;
    }
    const n = br * bc;
    if (n > 64) {
      previewEl.textContent = `Requested grid: ${n}×${n} (${n * n} cells)`;
      errEl.textContent = `Board dimension N = ${br} × ${bc} = ${n} exceeds the 64-bit bitmask limit (max 64).`;
      return null;
    }
    if (n === 1) {
      previewEl.textContent = 'Grid Size: 1 × 1 (1 cell) · Trivial board';
      errEl.textContent = 'Choose dimensions with N ≥ 2 (for example 2×2 for 4×4 or 2×3 for 6×6).';
      return null;
    }
    errEl.textContent = '';
    previewEl.innerHTML = `Grid Size: <strong>${n} × ${n}</strong> (${n * n} cells) · Values <strong>1–${n}</strong> · <strong>${3 * n}</strong> units (${br}×${bc} sub-grids)`;
    return { boxRows: br, boxCols: bc };
  }

  /* ═══════════════════════════════════════════════════════════════════
     LOCAL STORAGE (My Puzzles)
  ═══════════════════════════════════════════════════════════════════ */
  const LS_KEY = 'sudoku-vis-custom';
  function getSavedPuzzles() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; }
  }
  function setSavedPuzzles(arr) {
    localStorage.setItem(LS_KEY, JSON.stringify(arr));
  }

  function renderSavedList() {
    const list = $('saved-list');
    const saved = getSavedPuzzles();
    list.innerHTML = '';

    if (!saved.length) {
      list.innerHTML = '<p class="saved-empty-msg">No custom saved puzzles yet. Click "Save Current Board" above to bookmark one.</p>';
      return;
    }

    saved.forEach((p, i) => {
      const br = p.boxRows || 3;
      const bc = p.boxCols || 3;
      const sn = br * bc;
      const row = document.createElement('div');
      row.className = 'saved-row';
      row.innerHTML = `
        <div class="saved-row-info">
          <span class="saved-row-name">${p.name}</span>
          <span class="saved-row-size">${sn}×${sn} (${br}×${bc})</span>
        </div>
        <div class="saved-row-actions">
          <button type="button" class="btn-control btn-saved-action" data-act="load">Load</button>
          <button type="button" class="btn-control btn-saved-action btn-saved-delete" data-act="del">Delete</button>
        </div>
      `;

      row.querySelector('[data-act="load"]').addEventListener('click', () => {
        closeModal('manage-modal');
        if (br !== currentBoxRows || bc !== currentBoxCols) {
          setBoardSize(br, bc, { autoLoadFirst: false });
        }
        loadAndSolve(p.str, { name: p.name, sub: `Saved ${sn}×${sn} Puzzle` });
      });

      row.querySelector('[data-act="del"]').addEventListener('click', () => {
        const arr = getSavedPuzzles();
        arr.splice(i, 1);
        setSavedPuzzles(arr);
        renderSavedList();
      });

      list.appendChild(row);
    });
  }

  /* ═══════════════════════════════════════════════════════════════════
     INTERACTIVE GRID EDIT MODE
  ═══════════════════════════════════════════════════════════════════ */
  function updateEditCellIndicator() {
    const pill = $('edit-cell-pill');
    if (!pill) return;
    if (window._editRC) {
      const [r, c] = window._editRC;
      const val = editBoard[r * currentN + c];
      pill.textContent = val ? `R${r + 1}C${c + 1} = ${val}` : `Editing R${r + 1}C${c + 1}`;
    } else {
      pill.textContent = 'Select any cell';
    }
  }

  function applyDigitToActiveEditCell(val) {
    if (!editMode) return;
    if (!window._editRC) {
      window._editRC = [0, 0];
      getCell(0, 0)?.classList.add('active-cell');
    }
    const [r, c] = window._editRC;
    const idx = r * currentN + c;
    editBoard[idx] = val;
    const cellEl = getCell(r, c);
    if (cellEl) {
      cellEl.textContent = val ? String(val) : '';
      cellEl.setAttribute('aria-label', val ? `Row ${r + 1} Column ${c + 1}: ${val}` : `Row ${r + 1} Column ${c + 1}: empty`);
    }
    editTypedFresh = false;
    validateEdit();
  }

  function renderEditKeypad() {
    const pad = $('edit-keypad');
    if (!pad) return;
    pad.innerHTML = '';

    if (currentN > 25) {
      const tip = document.createElement('span');
      tip.className = 'edit-keypad-hint';
      tip.textContent = `Large ${currentN}×${currentN} grid: type digits 1–${currentN} on your keyboard.`;
      pad.appendChild(tip);
    } else {
      const frag = document.createDocumentFragment();
      for (let v = 1; v <= currentN; v++) {
        const keyBtn = document.createElement('button');
        keyBtn.type = 'button';
        keyBtn.className = 'edit-key-btn';
        keyBtn.textContent = String(v);
        keyBtn.setAttribute('aria-label', `Enter ${v}`);
        keyBtn.addEventListener('click', () => applyDigitToActiveEditCell(v));
        frag.appendChild(keyBtn);
      }
      pad.appendChild(frag);
    }

    const eraseBtn = document.createElement('button');
    eraseBtn.type = 'button';
    eraseBtn.className = 'edit-key-btn edit-key-erase';
    eraseBtn.textContent = 'Erase';
    eraseBtn.setAttribute('aria-label', 'Clear selected cell');
    eraseBtn.addEventListener('click', () => applyDigitToActiveEditCell(0));
    pad.appendChild(eraseBtn);
  }

  function toggleEditMode(forceState, opts = {}) {
    const { skipSolve = false, cancel = false } = opts;
    const nextState = forceState !== undefined ? forceState : !editMode;
    if (nextState === editMode) return;

    editMode = nextState;
    const toggleBtn = $('btn-toggle-edit-mode');
    const heroEditBtn = $('btn-edit-puzzles');
    const heroEditLabel = $('btn-edit-puzzles-label');
    const editBar = $('edit-mode-bar');

    if (toggleBtn) {
      toggleBtn.innerHTML = editMode
        ? `<svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6"/></svg><span>Done Editing (Solve Grid)</span>`
        : `<svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.5 2.5a1.4 1.4 0 0 1 2 2L5.5 12.5 2.5 13.5l1-3 8-8Z"/><path d="m10 4 2 2"/></svg><span>Edit Grid Interactively</span>`;
    }
    if (heroEditLabel) {
      heroEditLabel.textContent = editMode ? 'Done & Solve' : 'Edit My Puzzles';
    } else if (heroEditBtn) {
      heroEditBtn.textContent = editMode ? 'Done & Solve' : 'Edit My Puzzles';
    }
    if (heroEditBtn) heroEditBtn.classList.toggle('editing-active', editMode);
    if (editBar) editBar.hidden = !editMode;

    if (!editMode) {
      window._editRC = null;
      editTypedFresh = false;
      if (cancel && preEditState) {
        const restored = preEditState;
        preEditState = null;
        loadBoardAndSolve(restored.board, restored.meta);
        return;
      }
      preEditState = null;
      if (!skipSolve) {
        loadBoardAndSolve(editBoard.slice(), {
          name: `Custom ${currentN}×${currentN} Board`,
          sub: `${currentBoxRows}×${currentBoxCols} Interactive User Input`
        });
      }
      return;
    }

    stopPlay();
    const baseBoard = (steps.length && steps[0].board && steps[0].board.length === currentN * currentN)
      ? steps[0].board.slice()
      : new Int32Array(currentN * currentN);
    preEditState = {
      board: baseBoard.slice(),
      meta: currentPuzzleMeta ? { ...currentPuzzleMeta } : null
    };
    editBoard = baseBoard.slice();

    document.querySelectorAll('.cell').forEach(cell => {
      const r = +cell.dataset.row;
      const c = +cell.dataset.col;
      const val = editBoard[r * currentN + c];
      cell.textContent = val ? String(val) : '';
      cell.className = (cell.dataset.baseClass || 'cell') + ' edit-mode';
      cell.setAttribute('aria-label', val ? `Row ${r + 1} Column ${c + 1}: ${val}` : `Row ${r + 1} Column ${c + 1}: empty`);
    });

    window._editRC = [0, 0];
    getCell(0, 0)?.classList.add('active-cell');
    editTypedFresh = false;
    renderEditKeypad();
    validateEdit();
    closeModal('manage-modal');
    renderCurrentStepCard(steps[0] || {}, 0);
    updateScrubber(currentStep);
    showNotice(currentN <= 9
      ? `Click any cell and type 1–${currentN} or tap the keypad below.`
      : `Click any cell and type 1–${currentN} (multi-digit supported) or tap the keypad below.`);
  }

  function onCellClick() {
    if (!editMode) return;
    const r = +this.dataset.row;
    const c = +this.dataset.col;
    window._editRC = [r, c];
    editTypedFresh = false;
    document.querySelectorAll('.cell').forEach(cl => cl.classList.remove('active-cell'));
    this.classList.add('active-cell');
    updateEditCellIndicator();
  }

  function moveEdit(r, c, dr, dc) {
    const nr = Math.max(0, Math.min(currentN - 1, r + dr));
    const nc = Math.max(0, Math.min(currentN - 1, c + dc));
    window._editRC = [nr, nc];
    editTypedFresh = false;
    document.querySelectorAll('.cell').forEach(cl => cl.classList.remove('active-cell'));
    getCell(nr, nc)?.classList.add('active-cell');
    updateEditCellIndicator();
  }

  function validateEdit() {
    const conf = Solver.findConflicts(editBoard);
    document.querySelectorAll('.cell').forEach(cell => {
      const r = +cell.dataset.row;
      const c = +cell.dataset.col;
      const code = r * currentN + c;
      cell.classList.remove('edit-conflict');
      if (conf.has(code)) cell.classList.add('edit-conflict');
    });

    const total = currentN * currentN;
    const filled = editBoard.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0);
    const progEl = $('board-progress-pill');
    if (progEl) progEl.textContent = `${filled} / ${total}`;

    const confPill = $('edit-conflict-pill');
    if (confPill) {
      if (conf.size > 0) {
        confPill.textContent = `${conf.size} conflict${conf.size > 1 ? 's' : ''}`;
        confPill.className = 'edit-conflict-pill err';
      } else {
        confPill.textContent = 'No conflicts';
        confPill.className = 'edit-conflict-pill ok';
      }
    }
    updateEditCellIndicator();
  }

  function getFocusableInModal(modalEl) {
    if (!modalEl) return [];
    return Array.from(modalEl.querySelectorAll(
      'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed');
  }

  document.addEventListener('keydown', e => {
    const topModalId = modalStack[modalStack.length - 1];
    const anyModalOpen = topModalId ? $(topModalId) : document.querySelector('.modal-backdrop.open');

    if (anyModalOpen && e.key === 'Tab') {
      const focusable = getFocusableInModal(anyModalOpen);
      if (focusable.length) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if (e.key === 'Escape') {
      if (anyModalOpen) {
        if (topModalId) closeModal(topModalId);
        else ['how', 'authors', 'human-brain', 'compare', 'manage', 'paste', 'save', 'size'].forEach(id => closeModal(`${id}-modal`));
        return;
      }
      if ($('size-dropdown')?.classList.contains('open') || $('puzzle-dropdown')?.classList.contains('open')) {
        closeAllDropdowns(true);
        return;
      }
    }

    const openDd = document.querySelector('.dropdown-menu.open');
    if (openDd && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      const items = Array.from(openDd.querySelectorAll('button.dropdown-item:not(:disabled)'));
      if (items.length) {
        e.preventDefault();
        const curIdx = items.indexOf(document.activeElement);
        let nextIdx = 0;
        if (e.key === 'ArrowDown') nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % items.length;
        else if (e.key === 'ArrowUp') nextIdx = curIdx <= 0 ? items.length - 1 : curIdx - 1;
        else if (e.key === 'End') nextIdx = items.length - 1;
        items[nextIdx]?.focus();
      }
      return;
    }

    // Ignore global shortcuts while typing in a modal input/textarea
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      return;
    }

    if (editMode && window._editRC) {
      const [r, c] = window._editRC;
      const idx = r * currentN + c;

      if (e.key >= '0' && e.key <= '9') {
        const digit = +e.key;
        if (currentN <= 9) {
          if (digit === 0) {
            editBoard[idx] = 0;
            getCell(r, c).textContent = '';
          } else if (digit <= currentN) {
            editBoard[idx] = digit;
            getCell(r, c).textContent = String(digit);
          }
        } else {
          if (editTypedFresh) {
            const combined = editBoard[idx] * 10 + digit;
            if (combined >= 1 && combined <= currentN) {
              editBoard[idx] = combined;
              getCell(r, c).textContent = String(combined);
            } else if (digit === 0) {
              editBoard[idx] = 0;
              getCell(r, c).textContent = '';
              editTypedFresh = false;
            } else {
              editBoard[idx] = digit;
              getCell(r, c).textContent = String(digit);
            }
          } else {
            if (digit === 0) {
              editBoard[idx] = 0;
              getCell(r, c).textContent = '';
            } else {
              editBoard[idx] = digit;
              getCell(r, c).textContent = String(digit);
              editTypedFresh = true;
            }
          }
        }
        validateEdit();
      } else if (['Backspace', 'Delete'].includes(e.key)) {
        editBoard[idx] = 0;
        getCell(r, c).textContent = '';
        editTypedFresh = false;
        validateEdit();
      } else if (e.key === 'ArrowRight') moveEdit(r, c, 0, 1);
      else if (e.key === 'ArrowLeft') moveEdit(r, c, 0, -1);
      else if (e.key === 'ArrowDown') moveEdit(r, c, 1, 0);
      else if (e.key === 'ArrowUp') moveEdit(r, c, -1, 0);
      else if (e.key === 'Enter') toggleEditMode(false);
      else if (e.key === 'Escape') toggleEditMode(false, { cancel: true });
      e.preventDefault();
      return;
    }

    if (!editMode && !anyModalOpen && !openDd) {
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stopPlay(); applyStep(currentStep + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlay(); applyStep(currentStep - 1); }
      else if (e.key === 'Home') { e.preventDefault(); stopPlay(); applyStep(0); }
      else if (e.key === 'End') { e.preventDefault(); stopPlay(); applyStep(steps.length - 1); }
    }
  });

  /* ═══════════════════════════════════════════════════════════════════
     NOTICES & MODALS (Accessible Focus Trap + Nav Sync)
  ═══════════════════════════════════════════════════════════════════ */
  function showNotice(msg) {
    const bar = $('notice-bar');
    if (!bar) return;
    bar.textContent = msg;
    bar.classList.add('is-visible');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { bar.classList.remove('is-visible'); }, 4200);
  }

  function syncNavModalStates() {
    Object.entries(NAV_MODAL_MAP).forEach(([modalId, btnId]) => {
      const isOpen = $(modalId)?.classList.contains('open');
      $(btnId)?.classList.toggle('is-active', Boolean(isOpen));
    });
    document.body.classList.toggle('modal-open', modalStack.length > 0);
  }

  function openModal(id) {
    const modal = $(id);
    if (!modal) return;
    closeAllDropdowns(false);
    if (!modal.classList.contains('open')) {
      modalOpenerMap.set(id, document.activeElement instanceof HTMLElement ? document.activeElement : null);
      const idx = modalStack.indexOf(id);
      if (idx !== -1) modalStack.splice(idx, 1);
      modalStack.push(id);
    }
    modal.classList.add('open');
    syncNavModalStates();
    if (id === 'how-modal') scheduleOptFlowRender();

    requestAnimationFrame(() => {
      if (id === 'how-modal') renderOptFlowGraph();
      const preferred = modal.querySelector('input:not([type="hidden"]), textarea, .btn-hero-solid, .modal-close-btn');
      const target = preferred || getFocusableInModal(modal)[0];
      target?.focus?.();
    });
  }

  function closeModal(id) {
    const modal = $(id);
    if (!modal || !modal.classList.contains('open')) return;
    modal.classList.remove('open');
    const idx = modalStack.indexOf(id);
    if (idx !== -1) modalStack.splice(idx, 1);
    if (id === 'compare-modal') window.SudokuCompareUI?.onModalClose?.();
    syncNavModalStates();

    const opener = modalOpenerMap.get(id);
    modalOpenerMap.delete(id);
    if (opener && opener.isConnected && modalStack.length === 0) {
      opener.focus();
    }
  }

  ['how', 'authors', 'human-brain', 'compare', 'manage', 'paste', 'save', 'size'].forEach(id => {
    $(`${id}-modal`)?.addEventListener('click', e => {
      if (e.target === $(`${id}-modal`)) closeModal(`${id}-modal`);
    });
  });

  function switchModal(fromId, toId) {
    const opener = modalOpenerMap.get(fromId);
    closeModal(fromId);
    openModal(toId);
    if (opener) modalOpenerMap.set(toId, opener);
  }

  $('btn-how-it-works')?.addEventListener('click', () => openModal('how-modal'));
  $('how-modal-close')?.addEventListener('click', () => closeModal('how-modal'));
  $('how-modal-ok')?.addEventListener('click', () => closeModal('how-modal'));
  $('how-to-authors-btn')?.addEventListener('click', () => switchModal('how-modal', 'authors-modal'));

  $('btn-authors')?.addEventListener('click', () => openModal('authors-modal'));
  $('btn-footer-authors')?.addEventListener('click', () => openModal('authors-modal'));
  $('authors-modal-close')?.addEventListener('click', () => closeModal('authors-modal'));
  $('authors-modal-ok')?.addEventListener('click', () => closeModal('authors-modal'));
  $('authors-to-how-btn')?.addEventListener('click', () => switchModal('authors-modal', 'how-modal'));

  $('btn-human-brain')?.addEventListener('click', () => {
    renderBrainWorkbench();
    openModal('human-brain-modal');
  });
  $('human-brain-close')?.addEventListener('click', () => closeModal('human-brain-modal'));
  $('human-brain-ok')?.addEventListener('click', () => closeModal('human-brain-modal'));
  $('brain-practice-live')?.addEventListener('click', () => {
    closeModal('human-brain-modal');
    stopPlay();
    setBoardSize(3, 3, { autoLoadFirst: false });
    const med = PUZZLES_BY_SIZE['3x3'].find(p => p.name === 'Medium') || PUZZLES_BY_SIZE['3x3'][1];
    showPencil = true;
    if ($('pencil-toggle')) $('pencil-toggle').checked = true;
    loadAndSolve(med.str, med);
    buildPuzzleDropdown();
    showNotice('Loaded 9×9 Medium with Pencil Marks enabled — step through to watch human logic live.');
  });

  $('btn-compare-methods')?.addEventListener('click', () => {
    stopPlay();
    window.SudokuCompareUI?.open?.(getActiveContext());
  });
  $('compare-modal-close')?.addEventListener('click', () => closeModal('compare-modal'));
  $('compare-modal-ok')?.addEventListener('click', () => closeModal('compare-modal'));

  function getActiveContext() {
    const board = editMode
      ? editBoard.slice()
      : (steps[0]?.board ? steps[0].board.slice() : new Int32Array(currentN * currentN));
    return {
      board,
      boxRows: currentBoxRows,
      boxCols: currentBoxCols,
      meta: currentPuzzleMeta || { name: `${currentN}×${currentN} Board`, sub: '' }
    };
  }

  window.SudokuVisualizerAPI = {
    getContext: getActiveContext,
    openModal,
    closeModal,
    loadPuzzleFromComparison(puzzleMeta) {
      if (!puzzleMeta || !puzzleMeta.str) return;
      loadAndSolve(puzzleMeta.str, puzzleMeta);
      buildPuzzleDropdown();
    }
  };

  $('btn-edit-puzzles')?.addEventListener('click', () => {
    if (editMode) {
      toggleEditMode(false);
      return;
    }
    renderSavedList();
    openModal('manage-modal');
  });
  $('manage-close')?.addEventListener('click', () => closeModal('manage-modal'));
  $('manage-close-btn')?.addEventListener('click', () => closeModal('manage-modal'));

  $('btn-toggle-edit-mode')?.addEventListener('click', () => toggleEditMode());

  $('btn-clear-grid')?.addEventListener('click', () => {
    closeModal('manage-modal');
    setBoardSize(currentBoxRows, currentBoxCols, { openEditEmpty: true });
  });

  $('btn-save-current')?.addEventListener('click', () => {
    closeModal('manage-modal');
    $('save-name').value = '';
    openModal('save-modal');
  });

  $('save-cancel')?.addEventListener('click', () => closeModal('save-modal'));
  $('save-cancel-x')?.addEventListener('click', () => closeModal('save-modal'));
  $('save-ok')?.addEventListener('click', () => {
    const name = $('save-name').value.trim() || `My ${currentN}×${currentN} Sudoku`;
    if (loadedStr) {
      const arr = getSavedPuzzles();
      arr.push({ name, str: loadedStr, boxRows: currentBoxRows, boxCols: currentBoxCols });
      setSavedPuzzles(arr);
      showNotice(`Saved "${name}" (${currentN}×${currentN}) successfully!`);
    }
    closeModal('save-modal');
  });

  function positionDropdown(dd) {
    if (!dd || !dd.classList.contains('open')) return;
    dd.style.left = '';
    dd.style.right = '';
    const rect = dd.getBoundingClientRect();
    if (rect.left < 8) {
      dd.style.left = '0';
      dd.style.right = 'auto';
    } else if (rect.right > window.innerWidth - 8) {
      dd.style.right = '0';
      dd.style.left = 'auto';
    }
  }

  $('btn-size-trigger')?.addEventListener('click', e => {
    e.stopPropagation();
    const sizeDd = $('size-dropdown');
    const puzzleDd = $('puzzle-dropdown');
    const willOpen = !sizeDd?.classList.contains('open');
    setDropdownOpen(puzzleDd, $('btn-load-trigger'), false);
    setDropdownOpen(sizeDd, $('btn-size-trigger'), willOpen);
  });

  $('btn-load-trigger')?.addEventListener('click', e => {
    e.stopPropagation();
    const sizeDd = $('size-dropdown');
    const puzzleDd = $('puzzle-dropdown');
    const willOpen = !puzzleDd?.classList.contains('open');
    setDropdownOpen(sizeDd, $('btn-size-trigger'), false);
    setDropdownOpen(puzzleDd, $('btn-load-trigger'), willOpen);
  });

  window.addEventListener('resize', () => {
    positionDropdown($('size-dropdown'));
    positionDropdown($('puzzle-dropdown'));
  });

  document.addEventListener('click', e => {
    if (!e.target.closest('#puzzle-dropdown') && !e.target.closest('#btn-load-trigger')) {
      setDropdownOpen($('puzzle-dropdown'), $('btn-load-trigger'), false);
    }
    if (!e.target.closest('#size-dropdown') && !e.target.closest('#btn-size-trigger')) {
      setDropdownOpen($('size-dropdown'), $('btn-size-trigger'), false);
    }
  });

  $('paste-cancel')?.addEventListener('click', () => closeModal('paste-modal'));
  $('paste-cancel-x')?.addEventListener('click', () => closeModal('paste-modal'));
  $('paste-ok')?.addEventListener('click', () => {
    const str = $('paste-input').value;
    const board = parsePuzzle(str, currentN);
    if (!board) {
      $('paste-error').textContent = `Invalid — need ${currentN * currentN} values (0–${currentN} or . for blanks).`;
      return;
    }
    closeModal('paste-modal');
    loadBoardAndSolve(board, { name: `Pasted ${currentN}×${currentN}`, sub: `${currentBoxRows}×${currentBoxCols} Custom Input` });
  });

  $('size-cancel')?.addEventListener('click', () => closeModal('size-modal'));
  $('size-cancel-x')?.addEventListener('click', () => closeModal('size-modal'));
  $('custom-box-rows')?.addEventListener('input', updateCustomSizePreview);
  $('custom-box-cols')?.addEventListener('input', updateCustomSizePreview);

  $('size-apply-generate')?.addEventListener('click', () => {
    const dims = updateCustomSizePreview();
    if (!dims) return;
    closeModal('size-modal');
    setBoardSize(dims.boxRows, dims.boxCols, { generateCustom: true });
  });

  $('size-apply-empty')?.addEventListener('click', () => {
    const dims = updateCustomSizePreview();
    if (!dims) return;
    closeModal('size-modal');
    setBoardSize(dims.boxRows, dims.boxCols, { openEditEmpty: true });
  });

  /* ═══════════════════════════════════════════════════════════════════
     CONTROLS WIRING
  ═══════════════════════════════════════════════════════════════════ */
  $('btn-reset')?.addEventListener('click', () => { stopPlay(); applyStep(0); });
  $('btn-back')?.addEventListener('click', () => { stopPlay(); applyStep(currentStep - 1); });
  $('btn-fwd')?.addEventListener('click', () => { stopPlay(); applyStep(currentStep + 1); });
  $('btn-play')?.addEventListener('click', togglePlay);

  $('scrubber')?.addEventListener('input', e => {
    stopPlay();
    applyStep(+e.target.value);
  });

  $('btn-edit-done')?.addEventListener('click', () => toggleEditMode(false));
  $('btn-edit-cancel')?.addEventListener('click', () => toggleEditMode(false, { cancel: true }));
  $('btn-edit-clear-board')?.addEventListener('click', () => {
    if (!editMode) return;
    editBoard.fill(0);
    document.querySelectorAll('.cell').forEach(cell => {
      const r = +cell.dataset.row;
      const c = +cell.dataset.col;
      cell.textContent = '';
      cell.setAttribute('aria-label', `Row ${r + 1} Column ${c + 1}: empty`);
    });
    validateEdit();
  });

  $('speed-slider')?.addEventListener('input', updateSpeedLabel);

  $('pencil-toggle')?.addEventListener('change', e => {
    showPencil = e.target.checked;
    applyStep(currentStep);
  });

  /* ═══════════════════════════════════════════════════════════════════
     HOW IT WORKS: INTERACTIVE EXECUTION FLOW GRAPH
  ═══════════════════════════════════════════════════════════════════ */
  const OPT_FLOW_NODES = {
    'lookup-tables': {
      kind: 'Point · Step 1',
      title: 'Lookup Tables',
      meta: 'Constructor · O(1) Geometry',
      tone: 'slate',
      reason: 'Dividing by boxRows and boxCols inside propagation loops adds costly integer division across N^2 cells. Precomputing rowBoxBand, colBoxBand, and unit index lookup arrays reduces coordinate mapping to a single O(1) read for any R×C grid.'
    },
    'unit-lookups': {
      kind: 'Point · Step 2',
      title: 'Unit Lookups',
      meta: 'Constructor · 3N Peer Cache',
      tone: 'slate',
      reason: 'Recomputing row, column, and R×C box coordinates during recursive search causes heap churn. Prebuilding unitCellsCache once in the constructor lets every deduction wave iterate pre-indexed peers with zero object allocation.'
    },
    'empty-list': {
      kind: 'Point · Step 3',
      title: 'Live Empty-Cell List',
      meta: 'Setup · Doubly Linked Arrays',
      tone: 'slate',
      reason: 'Scanning already-filled positions slows down large 16×16 or 25×25 grids. Primitive emptyPrev[] and emptyNext[] arrays linked from emptyHead skip solved clues completely and splice/restore cells in strict O(1) time.'
    },
    'candidate-masks': {
      kind: 'Point · Step 4',
      title: 'Candidate Masks',
      meta: 'Setup · 64-Bit Bitmasks',
      tone: 'slate',
      reason: 'Maintains candidate availability in three compact long[] bitmask tables (rowUsed, colUsed, boxUsed). Every cell up to N ≤ 64 resolves its legal digits via one bitwise OR and complement against fullMask.'
    },
    'primitive-worklists': {
      kind: 'Point · Step 5',
      title: 'Primitive Worklists',
      meta: 'propagate() · IntDeque Rings',
      tone: 'blue',
      reason: 'Allocates frame-local primitive IntDeque rings (cellQueue and unitQueue) instead of boxed Integer queues or full-board rescans, eliminating garbage-collection pauses while propagation cascades.'
    },
    'filled-peer-skip': {
      kind: 'Point · Step 6',
      title: 'Filled-Peer Skipping',
      meta: 'Propagate · Dirty Filter',
      tone: 'blue',
      reason: 'When a cell is solved or guessed, only its row, column, and box neighbors lose candidates. Enqueueing immediately ignores any peer with board[idx] != 0 so already-known cells never enter cellQueue.'
    },
    'worklist-dedup': {
      kind: 'Point · Step 7',
      title: 'Worklist Dedup',
      meta: 'Propagate · Generation Stamp',
      tone: 'blue',
      reason: 'Overlapping units often notify the same neighbor cell twice in one deduction wave. Stamping cellQueuedGen[] and unitQueuedGen[] against currentGeneration prevents duplicate queueing in O(1) without clearing arrays.'
    },
    'worklist-prop': {
      kind: 'Point · Step 8',
      title: 'Worklist Propagation',
      meta: 'cellQueue · Naked Singles',
      tone: 'blue',
      reason: 'Drains cellQueue first because checking if candidateMask has 1 bit (isSingleBit) is O(1) per cell. Every Naked Single is recorded into the undo log and cascades outward before expensive unit scans execute.'
    },
    'complete-unit-skip': {
      kind: 'Point · Step 9',
      title: 'Complete-Unit Skip',
      meta: 'unitQueue · Early Guard',
      tone: 'green',
      reason: 'Once every digit 1..N is used inside a row, column, or box (unitUsed == fullMask), hidden-single scanning cannot uncover new moves. One integer equality check bypasses solved units immediately.'
    },
    'hidden-singles': {
      kind: 'Point · Step 10',
      title: 'Hidden Singles',
      meta: 'unitQueue · seenOnce / seenTwice',
      tone: 'green',
      reason: 'When a cell has multiple local candidates, one of those digits may still appear in only one remaining cell of its unit. Accumulating seenOnce and seenTwice bitmasks isolates forced placements and detects missing-digit failures.'
    },
    'mrv-selection': {
      kind: 'Point · Step 11',
      title: 'MRV Selection',
      meta: 'solveBoard() · Tightest Branch',
      tone: 'amber',
      reason: 'Once deduction hits a fixed point, picking an arbitrary empty cell multiplies branching factor. Walking emptyHead picks the cell with fewest legal digits (fail-first) and exits immediately on 2 candidates.'
    },
    'undo-log': {
      kind: 'Point · Step 12',
      title: 'Undo Log',
      meta: 'undo() · LIFO In-Place Unwind',
      tone: 'red',
      reason: 'Copying N×N arrays at every search node wastes memory. Recording each propagated cell into a per-frame IntArrayList lets failed branches pop forced moves in reverse LIFO order and restore bitmasks and emptyHead links in-place.'
    },
    'solved': {
      kind: 'Terminal · Fixed Point',
      title: 'Solved',
      meta: 'bestCell == NONE · Verified',
      tone: 'emerald',
      reason: 'MRV traversal reaches emptyHead == NONE with zero bitmask conflicts across all rows, columns, and boxes, unwinding straight back out as true with no rollback needed.'
    }
  };

  const OPT_FLOW_EDGES = [
    {
      id: 'e-lookup-units',
      from: 'lookup-tables',
      to: 'unit-lookups',
      type: 'h',
      tone: 'slate',
      title: 'Lookup Tables -> Unit Lookups',
      meta: 'Constructor · Coordinate Map',
      reason: 'Uses precomputed rowBoxBand and colBoxBand indices to map every board cell into its exact 3N row, column, and rectangular R×C box arrays without division.'
    },
    {
      id: 'e-units-empty',
      from: 'unit-lookups',
      to: 'empty-list',
      type: 'h',
      tone: 'slate',
      title: 'Unit Lookups -> Live Empty-Cell List',
      meta: 'solve() · Init Frontier',
      reason: 'After validating given clues for duplicates (isValidBoard), solve() threads only blank positions into emptyPrev[] / emptyNext[] so given clues are never scanned again.'
    },
    {
      id: 'e-empty-masks',
      from: 'empty-list',
      to: 'candidate-masks',
      type: 'h',
      tone: 'slate',
      title: 'Live Empty-Cell List -> Candidate Masks',
      meta: 'solve() · markUsed()',
      reason: 'Registers all initial given clues into rowUsed, colUsed, and boxUsed 64-bit masks so every node in the live empty list can query remaining candidates in one bitwise operation.'
    },
    {
      id: 'e-masks-worklists',
      from: 'candidate-masks',
      to: 'primitive-worklists',
      type: 'v',
      tone: 'blue',
      title: 'Candidate Masks -> Primitive Worklists',
      meta: 'solveBoard(NONE) -> propagate()',
      reason: 'Before making any guess, solveBoard enters propagate() and allocates frame-local cellQueue and unitQueue IntDeques to harvest all clue-forced deductions first.'
    },
    {
      id: 'e-worklists-peers',
      from: 'primitive-worklists',
      to: 'filled-peer-skip',
      type: 'h',
      tone: 'blue',
      title: 'Primitive Worklists -> Filled-Peer Skipping',
      meta: 'Queue Seeding · Dirty Scope',
      reason: 'Rather than sweeping the whole board after every move, enqueueing examines only the changed cell’s unit peers and immediately discards already-filled cells.'
    },
    {
      id: 'e-peers-dedup',
      from: 'filled-peer-skip',
      to: 'worklist-dedup',
      type: 'h',
      tone: 'blue',
      title: 'Filled-Peer Skipping -> Worklist Dedup',
      meta: 'Generation Check · No Duplicates',
      reason: 'A peer sharing both a row and a box with newly placed cells would otherwise be pushed twice; comparing queuedGen != currentGeneration guarantees O(1) uniqueness.'
    },
    {
      id: 'e-dedup-prop',
      from: 'worklist-dedup',
      to: 'worklist-prop',
      type: 'h',
      tone: 'blue',
      title: 'Worklist Dedup -> Worklist Propagation',
      meta: 'cellQueue ≠ ∅',
      reason: 'Feeds unique empty peers into cellQueue so cheap single-cell naked-single bitmask checks execute immediately ahead of full-unit scans.'
    },
    {
      id: 'e-prop-ripple',
      from: 'worklist-prop',
      to: 'filled-peer-skip',
      type: 'top-arch',
      tone: 'blue',
      pill: 'Naked Single',
      dashed: true,
      title: 'Worklist Propagation -> Filled-Peer Skipping',
      meta: 'isSingleBit(mask) == true',
      reason: 'Why loop back? Placing a forced Naked Single eliminates that candidate from neighbors and units, creating brand-new Naked Singles that must resolve before unit scans or branching.'
    },
    {
      id: 'e-prop-skip',
      from: 'worklist-prop',
      to: 'complete-unit-skip',
      type: 'v',
      tone: 'green',
      pill: 'cellQueue = ∅',
      title: 'Worklist Propagation -> Complete-Unit Skip',
      meta: 'Queues · Unit Fallback',
      reason: 'Only when cellQueue drains completely with no more local Naked Singles does propagate() step into unitQueue to look for unit-wide hidden singles.'
    },
    {
      id: 'e-skip-hidden',
      from: 'complete-unit-skip',
      to: 'hidden-singles',
      type: 'h',
      tone: 'green',
      title: 'Complete-Unit Skip -> Hidden Singles',
      meta: 'unitUsed ≠ fullMask',
      reason: 'Only units that still have unplaced digits pass this guard; already-complete rows, columns, and boxes are skipped in a single mask comparison.'
    },
    {
      id: 'e-hidden-ripple',
      from: 'hidden-singles',
      to: 'filled-peer-skip',
      type: 'diag-up',
      tone: 'green',
      pill: 'Hidden Single',
      dashed: true,
      title: 'Hidden Singles -> Filled-Peer Skipping',
      meta: 'Placed · Re-seed Ripple',
      reason: 'Why loop back? Locking a hidden single into a cell immediately tightens its perpendicular row/col/box peers, pushing those empty neighbors straight back into cellQueue.'
    },
    {
      id: 'e-hidden-mrv',
      from: 'hidden-singles',
      to: 'mrv-selection',
      type: 'h',
      tone: 'amber',
      title: 'Hidden Singles -> MRV Selection',
      meta: 'Fixed Point · Both Queues Empty',
      reason: 'Both cellQueue and unitQueue drained without contradiction. Every pure logical deduction is exhausted, so control transitions from propagate() back to findBestCell().'
    },
    {
      id: 'e-mrv-branch',
      from: 'mrv-selection',
      to: 'filled-peer-skip',
      type: 'v-up',
      tone: 'amber',
      pill: 'Guess bit',
      title: 'MRV Selection -> Filled-Peer Skipping',
      meta: 'minCount >= 2 · Recurse',
      reason: 'Picks the most constrained remaining cell (minimum legal candidates), places one candidate bit, and recurses into solveBoard(placedCode) so incremental ripple resolves its consequences.'
    },
    {
      id: 'e-mrv-solved',
      from: 'mrv-selection',
      to: 'solved',
      type: 'h',
      tone: 'emerald',
      title: 'MRV Selection -> Solved',
      meta: 'bestCell == NONE',
      reason: 'Finding no remaining empty cell inside the live empty list proves every unit constraint holds simultaneously, terminating search immediately.'
    },
    {
      id: 'e-prop-undo',
      from: 'worklist-prop',
      to: 'undo-log',
      type: 'left-rail',
      tone: 'red',
      pill: 'mask = 0',
      title: 'Worklist Propagation -> Undo Log',
      meta: 'Fail-Fast Cell Contradiction',
      reason: 'An empty cell dropped to zero legal digits (mask == 0). Branching deeper is provably impossible, so propagation aborts at once to unwind all moves forced in this frame.'
    },
    {
      id: 'e-hidden-undo',
      from: 'hidden-singles',
      to: 'undo-log',
      type: 'v-down-right',
      tone: 'red',
      pill: 'Unit fail',
      title: 'Hidden Singles -> Undo Log',
      meta: 'Missing Digit Contradiction',
      reason: 'An unplaced digit disappeared from every cell in this row/col/box ((fullMask & ~seenOnce & ~unitUsed) != 0). Propagation stops immediately and rolls back via Undo Log.'
    },
    {
      id: 'e-undo-mrv',
      from: 'undo-log',
      to: 'mrv-selection',
      type: 'right-rail',
      tone: 'purple',
      pill: 'LIFO Unwind',
      dashed: true,
      title: 'Undo Log -> MRV Selection',
      meta: 'Return false · Retry Next Bit',
      reason: 'Reverts propagated placements in reverse LIFO order and restores emptyHead links cleanly in-place, returning false so caller MRV unplaces its failed guess and tests the next candidate bit.'
    }
  ];

  const OPT_FLOW_DEFAULT = {
    kind: 'Control Flow',
    title: 'Runtime Execution Graph',
    meta: 'Hover or click any point or edge',
    tone: 'slate',
    body: 'Point to any optimization node or connecting arrow above to see why that optimization runs and what triggers the decision along that execution path.'
  };

  let optFlowPinned = null;
  let optFlowActive = null;
  let optFlowWired = false;
  let optFlowRaf = 0;

  function setInspectorState(info, isActive) {
    const box = $('opt-flow-inspector');
    const kindEl = $('opt-inspector-kind');
    const titleEl = $('opt-inspector-title');
    const metaEl = $('opt-inspector-meta');
    const bodyEl = $('opt-inspector-body');
    if (!box || !kindEl || !titleEl || !metaEl || !bodyEl) return;

    box.className = `opt-flow-inspector tone-${info.tone || 'slate'}${isActive ? ' is-active' : ''}`;
    kindEl.textContent = info.kind;
    titleEl.textContent = info.title;
    metaEl.textContent = info.meta;
    bodyEl.textContent = info.body || info.reason;
  }

  function applyOptFlowSelection(sel) {
    optFlowActive = sel || optFlowPinned || null;
    const stage = $('opt-flow-stage');
    if (!stage) return;

    const nodes = stage.querySelectorAll('[data-flow-node]');
    const edgeGroups = stage.querySelectorAll('.opt-edge-group');
    const edgePills = stage.querySelectorAll('.opt-edge-pill');

    nodes.forEach(n => n.classList.remove('is-active', 'is-endpoint'));
    edgeGroups.forEach(g => g.classList.remove('is-active', 'is-related'));
    edgePills.forEach(p => p.classList.remove('is-active', 'is-related'));

    if (!optFlowActive) {
      stage.classList.remove('is-exploring');
      setInspectorState(OPT_FLOW_DEFAULT, false);
      return;
    }

    stage.classList.add('is-exploring');

    if (optFlowActive.type === 'node') {
      const nodeId = optFlowActive.id;
      const data = OPT_FLOW_NODES[nodeId];
      stage.querySelector(`[data-flow-node="${nodeId}"]`)?.classList.add('is-active');
      OPT_FLOW_EDGES.forEach(edge => {
        if (edge.from === nodeId || edge.to === nodeId) {
          stage.querySelector(`.opt-edge-group[data-flow-edge="${edge.id}"]`)?.classList.add('is-related');
          stage.querySelector(`.opt-edge-pill[data-flow-edge="${edge.id}"]`)?.classList.add('is-related');
          const otherId = edge.from === nodeId ? edge.to : edge.from;
          stage.querySelector(`[data-flow-node="${otherId}"]`)?.classList.add('is-endpoint');
        }
      });
      if (data) setInspectorState(data, true);
    } else if (optFlowActive.type === 'edge') {
      const edge = OPT_FLOW_EDGES.find(e => e.id === optFlowActive.id);
      if (!edge) return;
      stage.querySelector(`.opt-edge-group[data-flow-edge="${edge.id}"]`)?.classList.add('is-active');
      stage.querySelector(`.opt-edge-pill[data-flow-edge="${edge.id}"]`)?.classList.add('is-active');
      stage.querySelector(`[data-flow-node="${edge.from}"]`)?.classList.add('is-endpoint');
      stage.querySelector(`[data-flow-node="${edge.to}"]`)?.classList.add('is-endpoint');
      setInspectorState({
        kind: 'Edge · Decision',
        title: edge.title,
        meta: edge.meta,
        tone: edge.tone,
        body: edge.reason
      }, true);
    }
  }

  function buildOptEdgeGeometry(edge, boxes) {
    const a = boxes[edge.from];
    const b = boxes[edge.to];
    if (!a || !b) return null;

    let d = '';
    let pillX = 0;
    let pillY = 0;
    let dotX = null;
    let dotY = null;

    if (edge.type === 'h') {
      const ltr = b.cx > a.cx;
      const sx = ltr ? a.right + 2 : a.left - 2;
      const ex = ltr ? b.left - 4 : b.right + 4;
      const sy = a.cy;
      d = `M ${sx} ${sy} L ${ex} ${sy}`;
      dotX = (sx + ex) * 0.5;
      dotY = sy;
    } else if (edge.type === 'v') {
      const sx = a.cx;
      const sy = a.bottom + 2;
      const ex = b.cx;
      const ey = b.top - 4;
      d = `M ${sx} ${sy} L ${ex} ${ey}`;
      pillX = (sx + ex) * 0.5;
      pillY = (sy + ey) * 0.5;
      if (!edge.pill) { dotX = pillX; dotY = pillY; }
    } else if (edge.type === 'v-up') {
      const sx = a.left + a.w * 0.64;
      const sy = a.top - 2;
      const ex = b.left + b.w * 0.68;
      const ey = b.bottom + 4;
      const midY = (sy + ey) * 0.5;
      d = `M ${sx} ${sy} C ${sx} ${midY + 6}, ${ex} ${midY - 6}, ${ex} ${ey}`;
      pillX = (sx + ex) * 0.5;
      pillY = midY;
    } else if (edge.type === 'top-arch') {
      const sx = a.left + a.w * 0.55;
      const sy = a.top - 2;
      const ex = b.left + b.w * 0.42;
      const ey = b.top - 4;
      const archY = Math.min(sy, ey) - 34;
      d = `M ${sx} ${sy} C ${sx} ${archY}, ${ex} ${archY}, ${ex} ${ey}`;
      pillX = (sx + ex) * 0.5;
      pillY = Math.min(sy, ey) - 25.5;
    } else if (edge.type === 'diag-up') {
      const sx = a.left + a.w * 0.74;
      const sy = a.top - 2;
      const ex = b.left + b.w * 0.24;
      const ey = b.bottom + 4;
      const midY = (sy + ey) * 0.5;
      d = `M ${sx} ${sy} C ${sx} ${midY - 2}, ${ex} ${midY + 2}, ${ex} ${ey}`;
      pillX = (sx + ex) * 0.5;
      pillY = midY;
    } else if (edge.type === 'left-rail') {
      const sx = a.left - 2;
      const sy = a.cy;
      const rx = Math.max(10, a.left - 18);
      const ex = b.left - 4;
      const ey = b.cy;
      const r = 10;
      d = `M ${sx} ${sy} L ${rx + r} ${sy} Q ${rx} ${sy}, ${rx} ${sy + r} L ${rx} ${ey - r} Q ${rx} ${ey}, ${rx + r} ${ey} L ${ex} ${ey}`;
      pillX = a.cx;
      pillY = ey;
    } else if (edge.type === 'v-down-right') {
      const sx = a.left + a.w * 0.54;
      const sy = a.bottom + 2;
      const ex = b.left + b.w * 0.28;
      const ey = b.top - 4;
      const midY = (sy + ey) * 0.5;
      d = `M ${sx} ${sy} C ${sx} ${midY}, ${ex} ${midY}, ${ex} ${ey}`;
      pillX = (sx + ex) * 0.5;
      pillY = midY;
    } else if (edge.type === 'right-rail') {
      const sx = a.right + 2;
      const sy = a.cy;
      const rx = Math.min(b.right - 14, Math.max(a.right + 26, b.cx + 22));
      const ey = b.bottom + 4;
      const r = 10;
      d = `M ${sx} ${sy} L ${rx - r} ${sy} Q ${rx} ${sy}, ${rx} ${sy - r} L ${rx} ${ey}`;
      pillX = rx;
      pillY = (b.bottom + a.top) * 0.5 + 2.5;
    }

    return { d, pillX, pillY, dotX, dotY };
  }

  function renderOptFlowGraph() {
    const stage = $('opt-flow-stage');
    const edgesLayer = $('opt-flow-edges-layer');
    const pillsLayer = $('opt-flow-pills');
    const svg = $('opt-flow-svg');
    if (!stage || !edgesLayer || !pillsLayer || !svg) return;

    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 100 || sRect.height < 60) return;

    svg.setAttribute('viewBox', `0 0 ${sRect.width} ${sRect.height}`);
    const boxes = {};
    stage.querySelectorAll('[data-flow-node]').forEach(el => {
      const nr = el.getBoundingClientRect();
      boxes[el.dataset.flowNode] = {
        left: nr.left - sRect.left,
        top: nr.top - sRect.top,
        right: nr.right - sRect.left,
        bottom: nr.bottom - sRect.top,
        w: nr.width,
        h: nr.height,
        cx: nr.left - sRect.left + nr.width * 0.5,
        cy: nr.top - sRect.top + nr.height * 0.5
      };
    });

    edgesLayer.textContent = '';
    pillsLayer.textContent = '';
    const SVG_NS = 'http://www.w3.org/2000/svg';

    OPT_FLOW_EDGES.forEach(edge => {
      const geom = buildOptEdgeGeometry(edge, boxes);
      if (!geom || !geom.d) return;

      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'opt-edge-group');
      g.dataset.flowEdge = edge.id;
      if (!edge.pill) {
        g.setAttribute('tabindex', '0');
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', `${edge.title}: ${edge.meta}`);
      }

      const vis = document.createElementNS(SVG_NS, 'path');
      vis.setAttribute('d', geom.d);
      vis.setAttribute('class', `opt-edge-line tone-${edge.tone}${edge.dashed ? ' is-dashed' : ''}`);
      vis.setAttribute('marker-end', `url(#opt-arr-${edge.tone})`);
      g.appendChild(vis);

      if (geom.dotX !== null && !edge.pill) {
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', geom.dotX.toFixed(1));
        dot.setAttribute('cy', geom.dotY.toFixed(1));
        dot.setAttribute('r', '3.3');
        dot.setAttribute('class', `opt-edge-dot tone-${edge.tone}`);
        g.appendChild(dot);
      }

      const hit = document.createElementNS(SVG_NS, 'path');
      hit.setAttribute('d', geom.d);
      hit.setAttribute('class', 'opt-edge-hit');
      g.appendChild(hit);
      edgesLayer.appendChild(g);

      if (edge.pill) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `opt-edge-pill tone-${edge.tone}`;
        pill.dataset.flowEdge = edge.id;
        pill.style.left = `${geom.pillX.toFixed(1)}px`;
        pill.style.top = `${geom.pillY.toFixed(1)}px`;
        pill.textContent = edge.pill;
        pill.setAttribute('aria-label', `${edge.title}: ${edge.meta}`);
        pillsLayer.appendChild(pill);
      }
    });

    if (optFlowActive) applyOptFlowSelection(optFlowActive);
  }

  function scheduleOptFlowRender() {
    cancelAnimationFrame(optFlowRaf);
    optFlowRaf = requestAnimationFrame(renderOptFlowGraph);
  }

  function initOptFlowGraph() {
    const stage = $('opt-flow-stage');
    if (!stage || optFlowWired) return;
    optFlowWired = true;

    const handleTriggerTarget = target => {
      const nodeEl = target.closest('[data-flow-node]');
      if (nodeEl) return { type: 'node', id: nodeEl.dataset.flowNode };
      const edgeEl = target.closest('[data-flow-edge]');
      if (edgeEl) return { type: 'edge', id: edgeEl.dataset.flowEdge };
      return null;
    };

    stage.addEventListener('pointerover', e => {
      const item = handleTriggerTarget(e.target);
      if (item) applyOptFlowSelection(item);
    });

    stage.addEventListener('pointerleave', () => {
      applyOptFlowSelection(optFlowPinned);
    });

    stage.addEventListener('focusin', e => {
      const item = handleTriggerTarget(e.target);
      if (item) applyOptFlowSelection(item);
    });

    stage.addEventListener('focusout', e => {
      if (!stage.contains(e.relatedTarget)) {
        applyOptFlowSelection(optFlowPinned);
      }
    });

    stage.addEventListener('click', e => {
      const item = handleTriggerTarget(e.target);
      if (!item) {
        optFlowPinned = null;
        applyOptFlowSelection(null);
        return;
      }
      if (optFlowPinned && optFlowPinned.type === item.type && optFlowPinned.id === item.id) {
        optFlowPinned = null;
      } else {
        optFlowPinned = item;
      }
      applyOptFlowSelection(optFlowPinned);
    });

    stage.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const item = handleTriggerTarget(e.target);
      if (!item || item.type !== 'edge') return;
      if (e.target.tagName.toLowerCase() !== 'button') {
        e.preventDefault();
        optFlowPinned = (optFlowPinned?.id === item.id) ? null : item;
        applyOptFlowSelection(optFlowPinned);
      }
    });

    window.addEventListener('resize', () => {
      if ($('how-modal')?.classList.contains('open')) scheduleOptFlowRender();
    });
  }

  /* ═══════════════════════════════════════════════════════════════════
     HOW THE HUMAN BRAIN APPROACHES SUDOKU — 5-STAGE WORKBENCH
  ═══════════════════════════════════════════════════════════════════ */
  const BRAIN_HABITS = [
    {
      badge: 'Habit 01 of 05 · Eye Elimination',
      title: 'Cross Out What Is Already Taken',
      thought: '“Before guessing anything, box givens (3, 4, 9) are already ruled out. Next my eyes sweep the row and column to cross out every blocker I find.”',
      human: 'Look at the highlighted center square (2,2). Digits 3, 4, and 9 are already given in this 3×3 box, leaving 6 possibilities. Click Scan Row and Scan Col to reveal external blockers and cross them out visually.',
      solverHtml: 'Merges <code>rowUsed</code>, <code>colUsed</code>, and <code>boxUsed</code> 64-bit masks inside <code>candidateMask()</code> so any N×N grid crosses out all seen digits in one CPU step.'
    },
    {
      badge: 'Habit 02 of 05 · Forced Move',
      title: 'Spot the Lone Survivor',
      thought: '“Every digit except 7 has been crossed out here! Filling 7 in immediately knocks 7 out of the tiny pencil notes next door.”',
      human: 'Once 8 of the 9 options are eliminated, only one number can legally fit inside that square. You ink it in right away and glance at adjacent squares to cross that new digit off their lists.',
      solverHtml: 'Detects single-bit masks via <code>isSingleBit()</code> inside <code>cellQueue</code> first, then wakes only neighboring empty squares via Filled-Peer Skipping.'
    },
    {
      badge: 'Habit 03 of 05 · Pattern Scan',
      title: 'Hunt for One Digit’s Sole Home',
      thought: '“None of these squares is down to a single digit on its own—let me sweep Rows 4 & 5 and Column 5 just asking: where can a 7 still hide in this box?”',
      human: 'Notice none of these blank squares holds just 1 candidate. Instead of staring at each cell individually, click the sightline chips or Sweep button to reveal where external 7s block—leaving only R6,C6 open for 7.',
      solverHtml: 'Sweeps each unit linearly with <code>seenOnce</code> and <code>seenTwice</code> bitmasks inside <code>checkHiddenSingles()</code> to isolate any digit locked to a single empty cell.'
    },
    {
      badge: 'Habit 04 of 05 · Calculated Risk',
      title: 'Write Pencil Marks & Pick 50/50 Odds',
      thought: '“Pure scanning paused—zero forced moves remain. Rather than guessing on a 4-way square (25% odds), I’ll bookmark this tight 50/50 split and test one number.”',
      human: 'Skilled players minimize branching regret: compare candidate counts, find the tightest square ({2, 8}), test 2? or 8? to watch peer marks update immediately, and keep a mental bookmark before tracing downstream.',
      solverHtml: 'At fixed point, Minimum Remaining Values (MRV) scans the live empty list via <code>findBestCell()</code> to branch strictly on the cell with the fewest bits.'
    },
    {
      badge: 'Habit 05 of 05 · Catch & Rewind',
      title: 'Spot Dead Ends & Erase Back',
      thought: '“Wait—playing 2? just forced two 5s into the same box! No problem: erase back to my 50/50 bookmark and flip straight to 8.”',
      human: 'Humans catch rule clashes immediately instead of pushing deeper down a broken trail. Compare what happens on the 2? clash vs erasing back cleanly to 8 along the alternate branch.',
      solverHtml: 'Fail-fast cell/unit contradiction checks abort broken deduction immediately, and the LIFO Undo Log reverses bitmasks and empty-cell links cleanly in-place.'
    }
  ];

  const brainState = {
    step: 0,
    visited: new Set([0]),
    scan: { row: false, col: false, box: false },
    lonePlaced: false,
    hiddenSwept: false,
    hiddenPlaced: false,
    splitChoice: 0,
    rewound: false
  };

  function makeSightChip(label, stateClass, onClick) {
    const el = document.createElement(onClick ? 'button' : 'span');
    if (onClick) {
      el.type = 'button';
      el.addEventListener('click', onClick);
    }
    el.className = `brain-sight-chip ${stateClass || ''}`.trim();
    el.textContent = label;
    return el;
  }

  function makePencilGrid(opts = {}) {
    const {
      cands = [1, 2, 3, 4, 5, 6, 7, 8, 9],
      struck = new Set(),
      survivors = new Set(),
      mrvDigits = new Set()
    } = opts;

    const wrap = document.createElement('div');
    wrap.className = 'brain-pencils';
    const candSet = new Set(cands);
    for (let d = 1; d <= 9; d++) {
      const span = document.createElement('span');
      span.className = 'brain-pencil-d';
      if (!candSet.has(d)) {
        span.classList.add('is-blank');
        span.textContent = '0';
      } else {
        span.textContent = String(d);
        if (struck.has(d)) span.classList.add('is-struck');
        else if (survivors.has(d)) span.classList.add('is-survivor');
        else if (mrvDigits.has(d)) span.classList.add('is-mrv');
      }
      wrap.appendChild(span);
    }
    return wrap;
  }

  function makeBrainCell(cfg) {
    const isInteractive = typeof cfg.onClick === 'function';
    const el = document.createElement(isInteractive ? 'button' : 'div');
    if (isInteractive) el.type = 'button';
    el.className = `brain-cell ${cfg.classes || ''}`.trim();
    if (cfg.ariaLabel) el.setAttribute('aria-label', cfg.ariaLabel);
    if (isInteractive) el.addEventListener('click', cfg.onClick);

    if (cfg.digit !== undefined && cfg.digit !== null) {
      if (cfg.tag) {
        const tag = document.createElement('span');
        tag.className = `brain-cell-tag ${cfg.tagClass || ''}`.trim();
        tag.textContent = cfg.tag;
        el.appendChild(tag);
      }
      const num = document.createElement('span');
      num.className = 'brain-cell-digit';
      num.textContent = String(cfg.digit);
      el.appendChild(num);
    } else if (cfg.pencils) {
      el.appendChild(makePencilGrid(cfg.pencils));
    }
    return el;
  }

  function makeBrainBtn(label, cls, onClick, disabled = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cls;
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function setBrainBookmark(text, tone = '') {
    const bar = $('brain-bookmark-bar');
    if (!bar) return;
    bar.className = `brain-bookmark-bar ${tone ? `tone-${tone}` : ''}`.trim();
    bar.textContent = text;
  }

  function renderBrainScene(stepIdx) {
    const colBox = $('brain-col-sightlines');
    const rowBox = $('brain-row-sightlines');
    const gridEl = $('brain-mini-grid');
    const actEl = $('brain-action-bar');
    if (!colBox || !rowBox || !gridEl || !actEl) return;

    colBox.textContent = '';
    rowBox.textContent = '';
    gridEl.textContent = '';
    actEl.textContent = '';

    if (stepIdx === 0) {
      const { row, col } = brainState.scan;
      const toggle = unit => {
        brainState.scan[unit] = !brainState.scan[unit];
        renderBrainWorkbench();
      };
      colBox.append(
        makeSightChip('—', 'is-dim'),
        makeSightChip(col ? 'Col: 1, 5' : 'Col ?', `is-clickable ${col ? 'is-active-scan' : ''}`, () => toggle('col')),
        makeSightChip('—', 'is-dim')
      );
      rowBox.append(
        makeSightChip('—', 'is-dim'),
        makeSightChip(row ? 'Row: 2, 6, 8' : 'Row ?', `is-clickable ${row ? 'is-active-scan' : ''}`, () => toggle('row')),
        makeSightChip('—', 'is-dim')
      );

      const struck = new Set();
      if (row) [2, 6, 8].forEach(d => struck.add(d));
      if (col) [1, 5].forEach(d => struck.add(d));
      const allDone = row && col;
      const remaining = 6 - struck.size;

      const cells = [
        { digit: 3, classes: 'is-given is-box-lit' },
        { pencils: { cands: [2, 6, 8] } },
        { digit: 9, classes: 'is-given is-box-lit' },
        { pencils: { cands: [1, 7] }, classes: row ? 'is-beam' : '' },
        {
          classes: allDone ? 'is-target-emerald' : 'is-target',
          tag: allDone ? 'Only 7' : `${remaining} left`,
          tagClass: allDone ? 'tag-lock' : '',
          pencils: { cands: [1, 2, 5, 6, 7, 8], struck, survivors: allDone ? new Set([7]) : new Set() },
          ariaLabel: `Focus square with ${remaining} remaining candidates`,
          onClick: () => {
            const next = !allDone;
            brainState.scan = { row: next, col: next, box: false };
            renderBrainWorkbench();
          }
        },
        { pencils: { cands: [1, 5] }, classes: row ? 'is-beam' : '' },
        { pencils: { cands: [5, 6, 8] } },
        { pencils: { cands: [2, 7] }, classes: col ? 'is-beam' : '' },
        { digit: 4, classes: 'is-given is-box-lit' }
      ];
      cells.forEach(c => gridEl.appendChild(makeBrainCell(c)));

      if (allDone) {
        setBrainBookmark('Only 7 survives! Row (2, 6, 8), Col (1, 5) & Box (3, 4, 9) eliminate the other 8 digits', 'green');
      } else if (row) {
        setBrainBookmark('Row reveals 2, 6, 8 (crossed out) → 3 options left · Click Scan Col next');
      } else if (col) {
        setBrainBookmark('Column reveals 1, 5 (crossed out) → 4 options left · Click Scan Row next');
      } else {
        setBrainBookmark('Box givens (3, 4, 9) already ruled out → 6 options left · Scan Row & Col');
      }

      actEl.append(
        makeBrainBtn(row ? 'Row (2,6,8) ✓' : 'Scan Row', `btn-brain-chip ${row ? 'is-done' : ''}`, () => toggle('row')),
        makeBrainBtn(col ? 'Col (1,5) ✓' : 'Scan Col', `btn-brain-chip ${col ? 'is-done' : ''}`, () => toggle('col')),
        makeBrainBtn(allDone ? 'Next: Place Lone 7' : 'Scan Row & Col', 'btn-brain-act', () => {
          if (allDone) {
            setBrainStep(1);
          } else {
            brainState.scan = { row: true, col: true, box: false };
            renderBrainWorkbench();
          }
        })
      );
      if (row || col) {
        actEl.append(makeBrainBtn('Reset', 'btn-brain-reset', () => {
          brainState.scan = { row: false, col: false, box: false };
          renderBrainWorkbench();
        }));
      }
      return;
    }

    if (stepIdx === 1) {
      const done = brainState.lonePlaced;
      colBox.append(
        makeSightChip('—', 'is-dim'),
        makeSightChip('1, 5', 'is-dim'),
        makeSightChip('—', 'is-dim')
      );
      rowBox.append(
        makeSightChip('—', 'is-dim'),
        makeSightChip('2, 6, 8', 'is-dim'),
        makeSightChip('—', 'is-dim')
      );

      const cells = [
        { digit: 3, classes: 'is-given' },
        { pencils: { cands: [2, 6, 8] } },
        { digit: 9, classes: 'is-given' },
        {
          classes: done ? 'is-target-emerald' : '',
          tag: done ? 'Now 1' : '',
          tagClass: 'tag-lock',
          pencils: {
            cands: [1, 7],
            struck: done ? new Set([7]) : new Set(),
            survivors: done ? new Set([1]) : new Set()
          }
        },
        done
          ? {
            digit: 7,
            classes: 'is-placed',
            tag: 'Solved',
            tagClass: 'tag-lock',
            ariaLabel: 'Center cell solved with 7',
            onClick: () => { brainState.lonePlaced = false; renderBrainWorkbench(); }
          }
          : {
            classes: 'is-target-emerald',
            tag: '1 left',
            tagClass: 'tag-lock',
            pencils: { cands: [7], survivors: new Set([7]) },
            ariaLabel: 'Click to place lone survivor 7',
            onClick: () => { brainState.lonePlaced = true; renderBrainWorkbench(); }
          },
        { pencils: { cands: [1, 5] } },
        { pencils: { cands: [5, 6, 8] } },
        {
          classes: done ? 'is-target-emerald' : '',
          tag: done ? 'Now 2' : '',
          tagClass: 'tag-lock',
          pencils: {
            cands: [2, 7],
            struck: done ? new Set([7]) : new Set(),
            survivors: done ? new Set([2]) : new Set()
          }
        },
        { digit: 4, classes: 'is-given' }
      ];
      cells.forEach(c => gridEl.appendChild(makeBrainCell(c)));

      if (done) {
        setBrainBookmark('Locked 7! Placing it crossed 7 off neighbors — revealing lone 1 and 2', 'green');
        actEl.append(
          makeBrainBtn('Next: Hunt One Digit', 'btn-brain-act', () => setBrainStep(2)),
          makeBrainBtn('Reset', 'btn-brain-reset', () => {
            brainState.lonePlaced = false;
            renderBrainWorkbench();
          })
        );
      } else {
        setBrainBookmark('Center square has only 7 left — tap it to ink 7 and trigger the ripple');
        actEl.append(makeBrainBtn('Write Lone 7', 'btn-brain-act', () => {
          brainState.lonePlaced = true;
          renderBrainWorkbench();
        }));
      }
      return;
    }

    if (stepIdx === 2) {
      const swept = brainState.hiddenSwept;
      const locked = brainState.hiddenPlaced;
      const triggerSweep = () => {
        brainState.hiddenSwept = true;
        renderBrainWorkbench();
      };

      colBox.append(
        makeSightChip('Open', 'is-dim'),
        makeSightChip(swept ? 'Col: 7' : 'Col C5 ?', `is-clickable ${swept ? 'is-active-scan' : ''}`, triggerSweep),
        makeSightChip('Open', swept ? 'is-active-emerald' : 'is-dim')
      );
      rowBox.append(
        makeSightChip(swept ? 'Row: 7' : 'Row R4 ?', `is-clickable ${swept ? 'is-active-scan' : ''}`, triggerSweep),
        makeSightChip(swept ? 'Row: 7' : 'Row R5 ?', `is-clickable ${swept ? 'is-active-scan' : ''}`, triggerSweep),
        makeSightChip('Open', swept ? 'is-active-emerald' : 'is-dim')
      );

      const cells = [
        { pencils: { cands: [6, 7, 9], struck: swept ? new Set([7]) : new Set() }, classes: swept ? 'is-beam' : '' },
        { digit: 8, classes: `is-given ${swept ? 'is-beam' : ''}` },
        { pencils: { cands: [4, 6, 7], struck: swept ? new Set([7]) : new Set() }, classes: swept ? 'is-beam' : '' },
        { digit: 2, classes: `is-given ${swept ? 'is-beam' : ''}` },
        { pencils: { cands: [5, 7, 9], struck: swept ? new Set([7]) : new Set() }, classes: swept ? 'is-beam' : '' },
        { digit: 1, classes: `is-given ${swept ? 'is-beam' : ''}` },
        { digit: 3, classes: 'is-given' },
        { pencils: { cands: [4, 5, 7], struck: swept ? new Set([7]) : new Set() }, classes: swept ? 'is-beam' : '' },
        locked
          ? {
            digit: 7,
            classes: 'is-placed',
            tag: 'Hidden 7',
            tagClass: 'tag-lock',
            ariaLabel: 'Bottom-right cell locked as 7',
            onClick: () => { brainState.hiddenPlaced = false; renderBrainWorkbench(); }
          }
          : {
            classes: swept ? 'is-target-emerald' : '',
            tag: swept ? 'Sole 7' : '',
            tagClass: 'tag-lock',
            pencils: { cands: [4, 7], survivors: swept ? new Set([7]) : new Set() },
            ariaLabel: 'Bottom-right cell with candidates 4 and 7',
            onClick: () => {
              if (!brainState.hiddenSwept) {
                brainState.hiddenSwept = true;
              } else {
                brainState.hiddenPlaced = true;
              }
              renderBrainWorkbench();
            }
          }
      ];
      cells.forEach(c => gridEl.appendChild(makeBrainCell(c)));

      if (locked) {
        setBrainBookmark('Locked 7 into R6,C6 — its only unblocked home in this box!', 'green');
        actEl.append(
          makeBrainBtn('Next: 50/50 Choice', 'btn-brain-act', () => setBrainStep(3)),
          makeBrainBtn('Reset', 'btn-brain-reset', () => {
            brainState.hiddenSwept = false;
            brainState.hiddenPlaced = false;
            renderBrainWorkbench();
          })
        );
      } else if (swept) {
        setBrainBookmark('External 7s cross off 4 cells — only bottom-right {4,7} stays open for 7!', 'green');
        actEl.append(
          makeBrainBtn('Place 7 in Sole Home', 'btn-brain-act', () => {
            brainState.hiddenPlaced = true;
            renderBrainWorkbench();
          }),
          makeBrainBtn('Reset', 'btn-brain-reset', () => {
            brainState.hiddenSwept = false;
            renderBrainWorkbench();
          })
        );
      } else {
        setBrainBookmark('No cell has a lone option — sweep external 7s to hunt where 7 fits');
        actEl.append(makeBrainBtn('Sweep sightlines for 7', 'btn-brain-act', triggerSweep));
      }
      return;
    }

    if (stepIdx === 3) {
      const choice = brainState.splitChoice;
      const peerStruck = choice ? new Set([choice]) : new Set();

      if (choice === 2) {
        colBox.append(makeSightChip('3 opts', 'is-dim'), makeSightChip('2? Guess', 'is-active-scan'), makeSightChip('3 opts', 'is-dim'));
        rowBox.append(makeSightChip('2? Guess', 'is-active-scan'), makeSightChip('2 opts', 'is-dim'), makeSightChip('3 opts', 'is-dim'));
      } else if (choice === 8) {
        colBox.append(makeSightChip('2 opts', 'is-dim'), makeSightChip('8? Guess', 'is-active-emerald'), makeSightChip('3 opts', 'is-dim'));
        rowBox.append(makeSightChip('8? Guess', 'is-active-emerald'), makeSightChip('3 opts', 'is-dim'), makeSightChip('2 opts', 'is-dim'));
      } else {
        colBox.append(makeSightChip('3 opts', 'is-dim'), makeSightChip('2 opts', 'is-dim'), makeSightChip('4 opts', 'is-dim'));
        rowBox.append(makeSightChip('Min 2', 'is-dim'), makeSightChip('3 opts', 'is-dim'), makeSightChip('3 opts', 'is-dim'));
      }

      const pick = val => {
        const next = (brainState.splitChoice === val) ? 0 : val;
        brainState.splitChoice = next;
        brainState.rewound = (next === 8);
        renderBrainWorkbench();
      };

      const cells = [
        { digit: 3, classes: 'is-given' },
        choice
          ? {
            digit: `${choice}?`,
            classes: 'is-guess',
            tag: 'Guess #1',
            tagClass: 'tag-guess',
            ariaLabel: `Tentative guess ${choice}`,
            onClick: () => pick(choice)
          }
          : {
            classes: 'is-target',
            tag: '50/50',
            tagClass: 'tag-odds',
            pencils: { cands: [2, 8], mrvDigits: new Set([2, 8]) },
            ariaLabel: 'Tightest 2-option 50/50 square with candidates 2 and 8',
            onClick: () => pick(2)
          },
        {
          classes: choice ? 'is-beam' : '',
          pencils: { cands: [2, 5, 8, 9], struck: peerStruck }
        },
        { digit: 7, classes: 'is-given' },
        {
          classes: choice === 2 ? 'is-beam' : '',
          pencils: { cands: [2, 5, 9], struck: choice === 2 ? peerStruck : new Set() }
        },
        { digit: 6, classes: 'is-given' },
        {
          classes: choice === 8 ? 'is-beam' : '',
          pencils: { cands: [5, 8, 9], struck: choice === 8 ? peerStruck : new Set() }
        },
        { digit: 1, classes: 'is-given' },
        { digit: 4, classes: 'is-given' }
      ];
      cells.forEach(c => gridEl.appendChild(makeBrainCell(c)));

      if (choice === 2) {
        setBrainBookmark('Testing 2?: crosses 2 off (1,3) & (2,2) peers — trace downstream next!', 'amber');
      } else if (choice === 8) {
        setBrainBookmark('Testing 8?: crosses 8 off (1,3) & (3,1) peers — clean path with zero clashes!', 'green');
      } else {
        setBrainBookmark('Compare 25% odds ({2,5,8,9}) vs tight 50/50 square ({2,8}) — pick 2? or 8?');
      }

      const nextLabel = choice === 8
        ? 'Next: Trace 8? → Solved'
        : choice === 2
          ? 'Next: Trace 2? → Clash'
          : 'Next: See What Happens';

      actEl.append(
        makeBrainBtn('Try 2? (50/50)', `btn-brain-chip ${choice === 2 ? 'is-done' : ''}`, () => pick(2)),
        makeBrainBtn('Try 8? (50/50)', `btn-brain-chip ${choice === 8 ? 'is-done' : ''}`, () => pick(8)),
        makeBrainBtn(nextLabel, 'btn-brain-act', () => {
          if (brainState.splitChoice === 8) {
            brainState.rewound = true;
          } else {
            brainState.splitChoice = 2;
            brainState.rewound = false;
          }
          setBrainStep(4);
        })
      );
      if (choice) {
        actEl.append(makeBrainBtn('Reset', 'btn-brain-reset', () => {
          brainState.splitChoice = 0;
          brainState.rewound = false;
          renderBrainWorkbench();
        }));
      }
      return;
    }

    // Step 4: Clash & Rewind (synced with Stage 4 50/50 choice & exact same 5 givens: 3, 7, 6, 1, 4)
    const rewound = brainState.rewound;
    if (rewound) {
      colBox.append(makeSightChip('—', 'is-dim'), makeSightChip('Valid: 8', 'is-active-emerald'), makeSightChip('—', 'is-dim'));
      rowBox.append(makeSightChip('Clean', 'is-active-emerald'), makeSightChip('Clean', 'is-active-emerald'), makeSightChip('Clean', 'is-active-emerald'));
    } else {
      colBox.append(makeSightChip('—', 'is-dim'), makeSightChip('2? Guess', 'is-active-scan'), makeSightChip('—', 'is-dim'));
      rowBox.append(makeSightChip('Chain: 8?', 'is-dim'), makeSightChip('Forced 5!', 'is-active-scan'), makeSightChip('Forced 5!', 'is-active-scan'));
    }

    const setStage5Branch = useClean => {
      brainState.rewound = useClean;
      brainState.splitChoice = useClean ? 8 : 2;
      renderBrainWorkbench();
    };

    const cells = rewound
      ? [
        { digit: 3, classes: 'is-given' },
        { digit: 8, classes: 'is-placed', tag: 'Valid 8', tagClass: 'tag-lock', ariaLabel: 'Solved cleanly with 8; click to compare 2? clash', onClick: () => setStage5Branch(false) },
        { digit: 5, classes: 'is-placed' },
        { digit: 7, classes: 'is-given' },
        { digit: 2, classes: 'is-placed' },
        { digit: 6, classes: 'is-given' },
        { digit: 9, classes: 'is-placed', tag: 'Clean', tagClass: 'tag-lock' },
        { digit: 1, classes: 'is-given' },
        { digit: 4, classes: 'is-given' }
      ]
      : [
        { digit: 3, classes: 'is-given' },
        { digit: '2?', classes: 'is-guess', tag: 'Guess #1', tagClass: 'tag-guess', ariaLabel: 'Click to erase back to 50/50 split and try 8', onClick: () => setStage5Branch(true) },
        { digit: '8?', classes: 'is-guess', tag: 'Chain', tagClass: 'tag-guess' },
        { digit: 7, classes: 'is-given' },
        { digit: 5, classes: 'is-clash', tag: 'Clash!', tagClass: 'tag-clash' },
        { digit: 6, classes: 'is-given' },
        { digit: 5, classes: 'is-clash', tag: 'Clash!', tagClass: 'tag-clash' },
        { digit: 1, classes: 'is-given' },
        { digit: 4, classes: 'is-given' }
      ];
    cells.forEach(c => gridEl.appendChild(makeBrainCell(c)));

    if (rewound) {
      setBrainBookmark('Branch 8 works! Zero dead ends — all 9 digits lock into place cleanly', 'green');
      actEl.append(
        makeBrainBtn('Test 2? Clash', 'btn-brain-chip', () => setStage5Branch(false)),
        makeBrainBtn('Back to Start', 'btn-brain-act', () => setBrainStep(0))
      );
    } else {
      setBrainBookmark('Dead end! Assuming 2? rippled downstream and forced two 5s inside the same box', 'red');
      actEl.append(makeBrainBtn('Erase Back to 50/50 & Try 8', 'btn-brain-act', () => setStage5Branch(true)));
    }
  }

  function renderBrainWorkbench() {
    const idx = brainState.step;
    const habit = BRAIN_HABITS[idx];
    if (!habit) return;

    document.querySelectorAll('.brain-tab').forEach(tab => {
      const s = +tab.dataset.brainStep;
      const active = s === idx;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    const panel = $('brain-studio-panel');
    if (panel) panel.setAttribute('aria-labelledby', `brain-tab-${idx}`);

    const badgeEl = $('brain-habit-badge');
    const titleEl = $('brain-narr-title');
    const thoughtEl = $('brain-thought-bubble');
    const humanEl = $('brain-human-text');
    const solverEl = $('brain-solver-text');
    const counterEl = $('brain-step-counter');
    const dotsEl = $('brain-progress-dots');
    const prevBtn = $('brain-prev-btn');
    const nextBtn = $('brain-next-btn');

    if (badgeEl) badgeEl.textContent = habit.badge;
    if (titleEl) titleEl.textContent = habit.title;
    if (thoughtEl) thoughtEl.textContent = habit.thought;
    if (humanEl) humanEl.textContent = habit.human;
    if (solverEl) solverEl.innerHTML = habit.solverHtml;
    if (counterEl) counterEl.textContent = `${idx + 1} / ${BRAIN_HABITS.length}`;

    if (dotsEl) {
      dotsEl.textContent = '';
      for (let i = 0; i < BRAIN_HABITS.length; i++) {
        const dot = document.createElement('span');
        dot.className = 'brain-prog-dot';
        if (i === idx) dot.classList.add('is-current');
        else if (brainState.visited.has(i)) dot.classList.add('is-visited');
        dotsEl.appendChild(dot);
      }
    }

    if (prevBtn) prevBtn.disabled = idx === 0;
    if (nextBtn) nextBtn.disabled = idx === BRAIN_HABITS.length - 1;

    renderBrainScene(idx);
  }

  function setBrainStep(idx) {
    if (idx < 0 || idx >= BRAIN_HABITS.length) return;
    brainState.step = idx;
    brainState.visited.add(idx);
    renderBrainWorkbench();
  }

  function initBrainWorkbench() {
    const tabList = $('brain-tabs');
    if (!tabList || tabList.dataset.wired) return;
    tabList.dataset.wired = '1';

    tabList.addEventListener('click', e => {
      const btn = e.target.closest('.brain-tab');
      if (!btn) return;
      setBrainStep(+btn.dataset.brainStep);
    });

    tabList.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const tabs = Array.from(tabList.querySelectorAll('.brain-tab'));
      const cur = tabs.indexOf(document.activeElement);
      if (cur === -1) return;
      e.preventDefault();
      let next = cur;
      if (e.key === 'ArrowRight') next = (cur + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (cur - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      setBrainStep(next);
      tabs[next]?.focus();
    });

    $('brain-prev-btn')?.addEventListener('click', () => setBrainStep(brainState.step - 1));
    $('brain-next-btn')?.addEventListener('click', () => setBrainStep(brainState.step + 1));

    renderBrainWorkbench();
  }

  /* ═══════════════════════════════════════════════════════════════════
     INITIAL BOOTSTRAP (Default 9x9 -> Medium)
  ═══════════════════════════════════════════════════════════════════ */
  const defaultPuzzle = PUZZLES_BY_SIZE['3x3'].find(p => p.name === 'Medium') || PUZZLES_BY_SIZE['3x3'][1];
  initOptFlowGraph();
  initBrainWorkbench();
  updateSpeedLabel();
  setPlayButtonState(false);
  setBoardSize(3, 3, { autoLoadFirst: false });
  loadAndSolve(defaultPuzzle.str, defaultPuzzle);
  buildPuzzleDropdown();
})();
