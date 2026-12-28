/* ═══════════════════════════════════════════════════════════════════════════
   SEARCH ORDER & METHOD COMPARISON UI CONTROLLER (IDEA C — UNCAPPED LIVE)
   Runs all 6 solvers completely uncapped using parallel Web Workers (with an
   automatic time-sliced async fallback when opened via file://), streaming live
   Search Order & Path overlays, Rewrites Heatmaps, and comparison telemetry.
═══════════════════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  const { parsePuzzle } = window.SudokuEngine;
  const { PUZZLES_BY_SIZE } = window.SudokuPuzzles;
  const { METHOD_SPECS, createGeometry, createMethodStepper } = window.SudokuBaselines;

  const $ = id => document.getElementById(id);

  let currentCtx = null;      // { board, boxRows, boxCols, meta, isPresetPreview }
  let currentCompare = null;  // { geo, initialBoard, results }
  let overlayMode = 'order';  // 'order' | 'touches'

  let activeRunId = 0;
  let activeWorkers = [];
  let fallbackTimer = null;
  let fallbackJobs = [];

  let cardRefs = [];
  let rowRefs = [];
  let hoveredCellByCard = []; // cell code or null
  const expandedInfoIds = new Set();

  const EVAL_WARMUP_MS = 900;

  let animTimer = null;
  let animRunning = false;
  let animStep = null;
  let evaluating = false;
  let evalTimer = null;

  /* ─────────────────────────────────────────────────────────────────────────
     FORMATTING, ESCAPING & COLOR HELPERS
  ───────────────────────────────────────────────────────────────────────── */

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatCompactCount(num) {
    if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
    if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
    return String(num);
  }

  function formatTime(ms) {
    if (ms < 0.05) return '< 0.1 ms';
    if (ms < 10) return `${ms.toFixed(2)} ms`;
    if (ms < 1000) return `${ms.toFixed(1)} ms`;
    return `${(ms / 1000).toFixed(2)} s`;
  }

  function lerpRgb(c1, c2, t) {
    const clamped = Math.max(0, Math.min(1, t));
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * clamped);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * clamped);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * clamped);
    return `rgb(${r}, ${g}, ${b})`;
  }

  function getOrderColor(ord, maxOrd) {
    const t = maxOrd <= 1 ? 0 : (ord - 1) / (maxOrd - 1);
    const cStart = [28, 59, 54];     // #1c3b36 (deep forest)
    const cMid = [22, 138, 108];     // #168a6c (teal-emerald)
    const cEnd = [178, 232, 206];    // #b2e8ce (soft sage mint)
    const bg = t < 0.5
      ? lerpRgb(cStart, cMid, t * 2)
      : lerpRgb(cMid, cEnd, (t - 0.5) * 2);
    const fg = t < 0.66 ? '#ffffff' : '#152e2a';
    return { bg, fg };
  }

  function getTouchColor(touches) {
    if (touches <= 1) return { bg: '#d1fae5', fg: '#065f46' };
    if (touches <= 4) return { bg: '#fef3c7', fg: '#92400e' };
    if (touches <= 25) return { bg: '#fed7aa', fg: '#9a3412' };
    if (touches <= 200) return { bg: '#fecaca', fg: '#991b1b' };
    if (touches <= 1000) return { bg: '#ef4444', fg: '#ffffff' };
    return { bg: '#9333ea', fg: '#ffffff' };
  }

  function getStatusBadge(res) {
    if (res.ready) return { text: 'Ready', cls: 'cmp-badge-ready' };
    if (res.running) return { text: 'Running…', cls: 'cmp-badge-running' };
    if (res.stopped) return { text: 'Stopped', cls: 'cmp-badge-stopped' };
    if (!res.valid) return { text: 'Invalid', cls: 'cmp-badge-contra' };
    if (res.capped) return { text: 'Capped', cls: 'cmp-badge-capped' };
    if (res.solved) return { text: 'Solved', cls: 'cmp-badge-solved' };
    return { text: 'Unsolvable', cls: 'cmp-badge-unsolvable' };
  }

  /* ─────────────────────────────────────────────────────────────────────────
     RUN LIFECYCLE (WEB WORKERS + FILE:// ASYNC FALLBACK)
  ───────────────────────────────────────────────────────────────────────── */

  function clearEvalTimer() {
    if (evalTimer) {
      clearTimeout(evalTimer);
      evalTimer = null;
    }
    evaluating = false;
  }

  function stopWorkersAndTimers() {
    clearEvalTimer();
    for (let i = 0; i < activeWorkers.length; i++) {
      try { activeWorkers[i].terminate(); } catch { /* ignore */ }
    }
    activeWorkers = [];
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    fallbackJobs = [];
  }

  function stopActiveRunByUser() {
    if (!currentCompare) return;
    stopAnimation();
    stopWorkersAndTimers();
    activeRunId++;
    let stoppedAny = false;
    currentCompare.results.forEach((res, idx) => {
      if (res.running) {
        res.running = false;
        res.stopped = true;
        stoppedAny = true;
        updateSingleCard(idx);
      }
    });
    if (stoppedAny) {
      updateTableRows();
      updateRunStatusBar();
      renderTakeaway();
    } else {
      refreshAllCardsVisuals();
      updateRunStatusBar();
    }
  }

  function createStateResult(spec, geo, isRunning) {
    const orderHint = typeof spec.orderHint === 'function' ? spec.orderHint(geo.n) : spec.orderHint;
    return {
      id: spec.id,
      name: spec.name,
      shortName: spec.shortName,
      category: spec.category,
      tagline: spec.tagline,
      orderHint,
      n: geo.n,
      totalCells: geo.total,
      ready: !isRunning,
      running: Boolean(isRunning),
      stopped: false,
      valid: true,
      solved: false,
      capped: false,
      capReason: null,
      attempts: 0,
      backtracks: 0,
      guesses: 0,
      deductions: 0,
      nodesVisited: 0,
      maxDepth: 0,
      memoryLabel: isRunning ? 'Evaluating…' : 'Ready · click Animate path',
      auxObjects: 0,
      elapsedMs: 0,
      firstVisitOrder: new Int32Array(geo.total),
      visitOrderSeq: [],
      touchCounts: new Int32Array(geo.total),
      visitKinds: new Array(geo.total).fill('unvisited'),
      maxVisitOrdinal: 0,
      maxTouches: 0,
      finalBoard: null
    };
  }

  function startMethodFallback(runId, idx, spec, board, boxRows, boxCols) {
    const stepper = createMethodStepper(spec.id, board, boxRows, boxCols);
    fallbackJobs.push({ runId, idx, stepper, lastRender: 0 });
    if (!fallbackTimer) pumpFallbackJobs(runId);
  }

  function pumpFallbackJobs(runId) {
    if (runId !== activeRunId || fallbackJobs.length === 0) {
      fallbackTimer = null;
      return;
    }

    const sliceStart = performance.now();
    const stillRunning = [];
    let updatedAny = false;

    for (let i = 0; i < fallbackJobs.length; i++) {
      const job = fallbackJobs[i];
      if (job.runId !== activeRunId) continue;

      const budgetMs = Math.max(2, Math.floor(12 / fallbackJobs.length));
      const out = job.stepper.step(50_000, budgetMs);
      currentCompare.results[job.idx] = out.result;

      const now = performance.now();
      if (out.done || (now - job.lastRender) >= 120) {
        job.lastRender = now;
        updateSingleCard(job.idx);
        updatedAny = true;
      }

      if (!out.done) {
        stillRunning.push(job);
      }
      if ((now - sliceStart) > 20 && i < fallbackJobs.length - 1) {
        for (let k = i + 1; k < fallbackJobs.length; k++) stillRunning.push(fallbackJobs[k]);
        break;
      }
    }

    fallbackJobs = stillRunning;
    if (updatedAny) {
      updateTableRows();
      updateRunStatusBar();
      renderTakeaway();
    }

    if (evaluating && currentCompare.results.every(r => !r.running)) {
      beginAnimationFromEvaluation(runId);
    }

    if (fallbackJobs.length > 0 && runId === activeRunId) {
      fallbackTimer = setTimeout(() => pumpFallbackJobs(runId), 0);
    } else {
      fallbackTimer = null;
    }
  }

  function prepareContext(ctx) {
    stopAnimation();
    stopWorkersAndTimers();
    activeRunId++;
    currentCtx = ctx;

    const geo = createGeometry(ctx.boxRows, ctx.boxCols);
    currentCompare = {
      geo,
      initialBoard: new Int32Array(ctx.board),
      results: METHOD_SPECS.map(spec => createStateResult(spec, geo, false))
    };

    renderPresetBar();
    renderLegendStrip();
    buildInitialCards();
    buildInitialTable();
    updateRunStatusBar();
    renderTakeaway();
  }

  function launchUncappedBenchmark() {
    if (!currentCtx) return;
    stopAnimation();
    stopWorkersAndTimers();
    const runId = ++activeRunId;
    const { board, boxRows, boxCols } = currentCtx;
    const geo = createGeometry(boxRows, boxCols);

    evaluating = true;
    currentCompare = {
      geo,
      initialBoard: new Int32Array(board),
      results: METHOD_SPECS.map(spec => createStateResult(spec, geo, true))
    };

    buildInitialCards();
    buildInitialTable();
    updateRunStatusBar();
    renderTakeaway();

    evalTimer = setTimeout(() => beginAnimationFromEvaluation(runId), EVAL_WARMUP_MS);

    const canTryWorker = typeof Worker === 'function' && window.location.protocol !== 'file:';

    METHOD_SPECS.forEach((spec, idx) => {
      if (!canTryWorker) {
        startMethodFallback(runId, idx, spec, board, boxRows, boxCols);
        return;
      }

      let worker;
      let receivedMessage = false;
      try {
        worker = new Worker('assets/js/compare-worker.js?v=20261201i');
      } catch {
        startMethodFallback(runId, idx, spec, board, boxRows, boxCols);
        return;
      }

      activeWorkers.push(worker);

      worker.onmessage = e => {
        if (runId !== activeRunId) return;
        const msg = e.data;
        if (!msg || msg.runId !== runId) return;
        receivedMessage = true;

        if (msg.type === 'error') {
          try { worker.terminate(); } catch { /* ignore */ }
          startMethodFallback(runId, idx, spec, board, boxRows, boxCols);
          return;
        }

        currentCompare.results[idx] = msg.result;
        if (animRunning) {
          updateCardTelemetryOnly(idx);
        } else {
          updateSingleCard(idx);
        }
        updateTableRows();
        updateRunStatusBar();
        renderTakeaway();

        if (msg.type === 'done') {
          try { worker.terminate(); } catch { /* ignore */ }
          if (evaluating && currentCompare.results.every(r => !r.running)) {
            beginAnimationFromEvaluation(runId);
          }
        }
      };

      worker.onerror = () => {
        if (runId !== activeRunId) return;
        try { worker.terminate(); } catch { /* ignore */ }
        if (!receivedMessage) {
          startMethodFallback(runId, idx, spec, board, boxRows, boxCols);
        }
      };

      worker.postMessage({
        type: 'start',
        runId,
        methodId: spec.id,
        board: new Int32Array(board),
        boxRows,
        boxCols
      });
    });
  }

  /* ─────────────────────────────────────────────────────────────────────────
     ANIMATION CONTROL (EVALUATE-THEN-PLAY)
  ───────────────────────────────────────────────────────────────────────── */

  function stopAnimation() {
    if (animTimer) {
      clearInterval(animTimer);
      animTimer = null;
    }
    animRunning = false;
    animStep = null;
  }

  function beginAnimationFromEvaluation(runId) {
    if (runId !== activeRunId || !evaluating) return;
    clearEvalTimer();

    const maxLen = currentCompare.results.reduce(
      (mx, r) => Math.max(mx, r.visitOrderSeq.length),
      0
    );
    if (maxLen === 0) {
      refreshAllCardsVisuals();
      updateRunStatusBar();
      renderTakeaway();
      return;
    }
    startAnimationLoop();
  }

  function startAnimationLoop() {
    if (!currentCompare) return;
    const maxLenInit = currentCompare.results.reduce(
      (mx, r) => Math.max(mx, r.visitOrderSeq.length),
      0
    );
    if (maxLenInit === 0) return;

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      animRunning = false;
      animStep = null;
      refreshAllCardsVisuals();
      updateRunStatusBar();
      return;
    }

    animRunning = true;
    animStep = 0;

    const stepDelta = maxLenInit > 120 ? Math.ceil(maxLenInit / 90) : 1;
    const intervalMs = maxLenInit > 80 ? 35 : 70;

    refreshAllCardsVisuals();
    updateRunStatusBar();

    animTimer = setInterval(() => {
      const liveMaxLen = currentCompare.results.reduce(
        (mx, r) => Math.max(mx, r.visitOrderSeq.length),
        0
      );
      animStep += stepDelta;
      if (animStep >= liveMaxLen) {
        stopAnimation();
        refreshAllCardsVisuals();
        updateRunStatusBar();
        return;
      }
      refreshAllCardsVisuals();
    }, intervalMs);
  }

  function onAnimateClick() {
    if (!currentCompare || evaluating) return;
    if (animRunning) {
      stopAnimation();
      refreshAllCardsVisuals();
      updateRunStatusBar();
      return;
    }

    // First click on Ready state: evaluate solvers briefly then launch animation with available paths
    if (currentCompare.results.every(r => r.ready)) {
      launchUncappedBenchmark();
      return;
    }

    startAnimationLoop();
  }

  /* ─────────────────────────────────────────────────────────────────────────
     MODE, LEGEND & PRESET TOOLBAR
  ───────────────────────────────────────────────────────────────────────── */

  function setOverlayMode(mode, opts = {}) {
    overlayMode = mode === 'touches' ? 'touches' : 'order';
    $('btn-mode-order')?.classList.toggle('active', overlayMode === 'order');
    $('btn-mode-order')?.setAttribute('aria-selected', String(overlayMode === 'order'));
    $('btn-mode-touches')?.classList.toggle('active', overlayMode === 'touches');
    $('btn-mode-touches')?.setAttribute('aria-selected', String(overlayMode === 'touches'));
    renderLegendStrip();
    if (!opts.skipRender) refreshAllCardsVisuals();
  }

  function renderLegendStrip() {
    const strip = $('compare-legend-strip');
    if (!strip) return;
    if (overlayMode === 'order') {
      strip.innerHTML = `
        <div class="cmp-legend-item"><span class="cmp-swatch cmp-swatch-given">·</span><span>Given clue</span></div>
        <div class="cmp-legend-item"><span class="cmp-swatch cmp-swatch-grad"></span><span>Visit order: Early (#1) → Mid → Late</span></div>
        <div class="cmp-legend-item"><span class="cmp-swatch cmp-swatch-unreached"></span><span>Not visited yet</span></div>
        <div class="cmp-legend-item"><span class="cmp-path-sample"></span><span>First-visit traversal path</span></div>
      `;
    } else {
      strip.innerHTML = `
        <div class="cmp-legend-item"><span class="cmp-swatch cmp-swatch-given">·</span><span>Given clue</span></div>
        <div class="cmp-legend-item"><span class="cmp-swatch" style="background:#d1fae5;"></span><span>1× Clean (no backtrack)</span></div>
        <div class="cmp-legend-item"><span class="cmp-swatch" style="background:#fef3c7;"></span><span>2–4× Minor retry</span></div>
        <div class="cmp-legend-item"><span class="cmp-swatch" style="background:#fed7aa;"></span><span>5–25× Backtracking</span></div>
        <div class="cmp-legend-item"><span class="cmp-swatch" style="background:#ef4444;"></span><span>200+× Heavy thrashing</span></div>
        <div class="cmp-legend-item"><span class="cmp-swatch" style="background:#9333ea;"></span><span>1,000+× Extreme loop</span></div>
      `;
    }
  }

  function renderPresetBar() {
    const { boxRows, boxCols, meta, isPresetPreview } = currentCtx;
    const n = boxRows * boxCols;
    const key = `${boxRows}x${boxCols}`;
    const presets = PUZZLES_BY_SIZE[key] || [];

    const emptyCount = currentCtx.board.reduce((acc, v) => acc + (v === 0 ? 1 : 0), 0);
    const clueCount = currentCtx.board.length - emptyCount;

    const badge = $('compare-active-badge');
    if (badge) {
      badge.textContent = `${meta.name} · ${n}×${n} (${clueCount} clues, ${emptyCount} empty)`;
    }

    const syncBtn = $('compare-sync-board');
    if (syncBtn) {
      syncBtn.classList.toggle('is-hidden', !(isPresetPreview && meta?.str));
    }

    const pills = $('compare-preset-pills');
    if (!pills) return;
    pills.innerHTML = '';

    const mainCtx = window.SudokuVisualizerAPI?.getContext?.();
    const activePill = document.createElement('button');
    activePill.className = 'compare-preset-pill' + (!isPresetPreview ? ' active' : '');
    activePill.textContent = 'Active Board';
    activePill.addEventListener('click', () => {
      if (!mainCtx) return;
      prepareContext({ ...mainCtx, isPresetPreview: false });
    });
    pills.appendChild(activePill);

    presets.forEach(p => {
      const btn = document.createElement('button');
      const isSelected = isPresetPreview && meta?.name === p.name;
      btn.className = 'compare-preset-pill' + (isSelected ? ' active' : '');
      btn.textContent = p.name.replace(/\s*\([^)]*\)\s*/g, '').trim() || p.name;
      btn.title = `${p.name} — ${p.sub}`;
      btn.addEventListener('click', () => {
        const board = parsePuzzle(p.str, n);
        if (!board) return;
        prepareContext({
          board,
          boxRows,
          boxCols,
          meta: p,
          isPresetPreview: true
        });
      });
      pills.appendChild(btn);
    });
  }

  function updateRunStatusBar() {
    if (!currentCompare) return;
    const readyCount = currentCompare.results.filter(r => r.ready).length;
    const runningCount = currentCompare.results.filter(r => r.running).length;
    const stoppedCount = currentCompare.results.filter(r => r.stopped).length;
    const doneCount = currentCompare.results.length - runningCount - readyCount;

    const stopBtn = $('btn-compare-stop');
    const animBtn = $('btn-compare-animate');
    const statusPill = $('compare-run-status');

    if (stopBtn) {
      stopBtn.classList.toggle('is-hidden', !(evaluating || runningCount > 0));
    }

    if (animBtn) {
      if (evaluating) {
        animBtn.disabled = true;
        animBtn.innerHTML = `<svg class="line-icon cmp-spin-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/></svg><span>Evaluating…</span>`;
        animBtn.title = 'Evaluating solvers before starting path animation';
      } else if (animRunning) {
        animBtn.disabled = false;
        animBtn.innerHTML = `<svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/></svg><span>Stop replay</span>`;
        animBtn.title = 'Stop path animation replay';
      } else {
        animBtn.disabled = false;
        animBtn.innerHTML = `<svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><polygon points="5,3.2 12.8,8 5,12.8" fill="currentColor"/></svg><span>Animate path</span>`;
        animBtn.title = readyCount === 6
          ? 'Evaluate all 6 solving methods and animate their paths'
          : 'Animate available search paths across all 6 methods';
      }
    }

    if (statusPill) {
      statusPill.classList.toggle('is-running', evaluating || runningCount > 0);
      if (readyCount === 6) {
        statusPill.textContent = 'Ready · click Animate path';
      } else if (evaluating) {
        statusPill.textContent = `Evaluating solvers… (${doneCount}/6 ready)`;
      } else if (animRunning) {
        statusPill.textContent = runningCount > 0
          ? `Animating paths · ${runningCount} still running…`
          : 'Animating paths…';
      } else if (runningCount > 0) {
        statusPill.textContent = `${doneCount}/6 finished · ${runningCount} running…`;
      } else if (stoppedCount > 0) {
        statusPill.textContent = `${6 - stoppedCount}/6 finished · ${stoppedCount} stopped`;
      } else {
        statusPill.textContent = 'All 6 completed (uncapped)';
      }
    }
  }

  /* ─────────────────────────────────────────────────────────────────────────
     CARD & MINI-GRID RENDERING (IN-PLACE UPDATES)
  ───────────────────────────────────────────────────────────────────────── */

  function describeIdleHover(res, geo) {
    if (res.ready) return 'Ready · click Animate path to evaluate & play';
    if (!res.valid) return 'Invalid clues rejected before search';
    if (res.running) {
      return `Searching uncapped… ${res.attempts.toLocaleString()} attempts (${formatTime(res.elapsedMs)})`;
    }
    if (res.stopped) {
      return `Stopped by user at ${res.attempts.toLocaleString()} attempts (${formatTime(res.elapsedMs)})`;
    }
    if (res.maxTouches <= 1 && res.maxVisitOrdinal > 0) {
      return `Clean pass · max 1 touch per cell (${res.maxVisitOrdinal} visited)`;
    }
    if (res.maxTouches > 1) {
      let peakCode = 0;
      let peakVal = 0;
      for (let i = 0; i < res.touchCounts.length; i++) {
        if (res.touchCounts[i] > peakVal) {
          peakVal = res.touchCounts[i];
          peakCode = i;
        }
      }
      const r = geo.cellRow[peakCode] + 1;
      const c = geo.cellCol[peakCode] + 1;
      return `Hotspot: R${r}C${c} rewritten ${peakVal.toLocaleString()}×`;
    }
    return 'Hover any cell to inspect visit order & rewrites';
  }

  function describeCellHover(res, geo, code) {
    const r = geo.cellRow[code] + 1;
    const c = geo.cellCol[code] + 1;
    const initVal = currentCompare.initialBoard[code];
    if (initVal !== 0) {
      return `R${r}C${c} · Starting clue (${initVal})`;
    }
    const ord = res.firstVisitOrder[code];
    const touches = res.touchCounts[code];
    if (ord === 0) {
      if (res.ready) return `R${r}C${c} · Empty cell (not run yet)`;
      if (res.running) return `R${r}C${c} · Not reached yet (running…)`;
      if (res.stopped) return `R${r}C${c} · Not reached before Stop`;
      return `R${r}C${c} · Never reached (pruned earlier)`;
    }
    const kindLabel = res.visitKinds[code] === 'deduced' ? 'Deduced' : 'Guess';
    const finalVal = res.solved && res.finalBoard ? ` → ${res.finalBoard[code]}` : '';
    return `R${r}C${c} · Visit #${ord} · ${touches.toLocaleString()}× tried · ${kindLabel}${finalVal}`;
  }

  function buildSvgPathMarkup(res, geo, limit) {
    const seq = res.visitOrderSeq;
    const count = limit === null ? seq.length : Math.min(seq.length, limit);
    if (count === 0) return '';

    const n = geo.n;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const code = seq[i];
      const r = geo.cellRow[code];
      const c = geo.cellCol[code];
      const x = (((c + 0.5) / n) * 100).toFixed(2);
      const y = (((r + 0.5) / n) * 100).toFixed(2);
      pts.push(`${x},${y}`);
    }

    const [sx, sy] = pts[0].split(',');
    const [ex, ey] = pts[pts.length - 1].split(',');
    const isOrdered = res.id.startsWith('backtrack-');
    const strokeCol = isOrdered ? 'rgba(28, 59, 54, 0.36)' : 'rgba(28, 59, 54, 0.24)';
    const strokeW = n <= 9 ? (isOrdered ? '0.95' : '0.68') : n <= 16 ? '0.62' : '0.45';
    const tipColor = res.id === 'ours' ? '#10b981' : '#d97706';

    let svg = '';
    if (pts.length >= 2) {
      svg += `<polyline points="${pts.join(' ')}" fill="none" stroke="${strokeCol}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" />`;
    }
    svg += `<circle cx="${sx}" cy="${sy}" r="${n <= 9 ? 1.8 : 1.15}" fill="#1c3b36" stroke="#ffffff" stroke-width="0.6" />`;
    if (count > 1) {
      svg += `<circle cx="${ex}" cy="${ey}" r="${n <= 9 ? 1.75 : 1.1}" fill="${tipColor}" stroke="#ffffff" stroke-width="0.6" />`;
    }
    return svg;
  }

  function paintCanvasGrid(canvas, res, geo, limit) {
    const n = geo.n;
    const size = 240;
    if (canvas.width !== size) canvas.width = size;
    if (canvas.height !== size) canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cellPx = size / n;
    const init = currentCompare.initialBoard;
    const maxOrd = Math.max(1, res.maxVisitOrdinal);

    ctx.clearRect(0, 0, size, size);
    for (let code = 0; code < geo.total; code++) {
      const r = geo.cellRow[code];
      const c = geo.cellCol[code];
      let fill = '#faf8f3';
      if (init[code] !== 0) {
        fill = '#e5e1d6';
      } else {
        const ord = res.firstVisitOrder[code];
        const visible = ord > 0 && (limit === null || ord <= limit);
        if (visible) {
          fill = overlayMode === 'order'
            ? getOrderColor(ord, maxOrd).bg
            : getTouchColor(res.touchCounts[code]).bg;
        }
      }
      ctx.fillStyle = fill;
      ctx.fillRect(c * cellPx, r * cellPx, cellPx + 0.4, cellPx + 0.4);
    }

    ctx.strokeStyle = 'rgba(28, 59, 54, 0.35)';
    ctx.lineWidth = 1;
    for (let r = geo.boxRows; r < n; r += geo.boxRows) {
      const y = Math.round(r * cellPx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    for (let c = geo.boxCols; c < n; c += geo.boxCols) {
      const x = Math.round(c * cellPx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
  }

  function setCellLabel(cell, txt) {
    let span = cell.firstElementChild;
    if (!txt) {
      if (span) span.textContent = '';
      else cell.textContent = '';
      return;
    }
    if (!span) {
      span = document.createElement('span');
      span.className = 'mini-cell-txt';
      cell.textContent = '';
      cell.appendChild(span);
    }
    span.textContent = txt;
  }

  function styleMiniCells(gridEl, res, geo, limit) {
    const init = currentCompare.initialBoard;
    const maxOrd = Math.max(1, res.maxVisitOrdinal);
    const showNumbers = geo.n <= 9;
    const cells = gridEl.children;

    for (let code = 0; code < cells.length; code++) {
      const cell = cells[code];
      cell.classList.remove('mini-given', 'mini-unreached', 'mini-active-tip');
      if (init[code] !== 0) {
        cell.classList.add('mini-given');
        cell.style.background = '#e6e2d7';
        cell.style.color = '#6b7572';
        setCellLabel(cell, showNumbers ? '·' : '');
        continue;
      }

      const ord = res.firstVisitOrder[code];
      const visible = ord > 0 && (limit === null || ord <= limit);

      if (!visible) {
        cell.classList.add('mini-unreached');
        cell.style.background = '#faf8f3';
        cell.style.color = '#b8b3a4';
        setCellLabel(cell, '');
        continue;
      }

      if (overlayMode === 'order') {
        const pal = getOrderColor(ord, maxOrd);
        cell.style.background = pal.bg;
        cell.style.color = pal.fg;
        setCellLabel(cell, showNumbers ? String(ord) : '');
      } else {
        const t = res.touchCounts[code];
        const pal = getTouchColor(t);
        cell.style.background = pal.bg;
        cell.style.color = pal.fg;
        setCellLabel(cell, showNumbers ? formatCompactCount(t) : '');
      }
      if (limit !== null && ord === limit) cell.classList.add('mini-active-tip');
    }
  }

  function buildInitialCards() {
    if (!currentCompare) return;
    const { geo, results } = currentCompare;
    const container = $('compare-maps-grid');
    if (!container) return;
    container.innerHTML = '';
    cardRefs = [];
    hoveredCellByCard = new Array(results.length).fill(null);

    const frag = document.createDocumentFragment();

    results.forEach((res, idx) => {
      const card = document.createElement('div');
      card.className = 'compare-map-card' + (res.id === 'ours' ? ' is-ours' : '');

      const header = document.createElement('div');
      header.className = 'cmp-card-header';
      const titleRow = document.createElement('div');
      titleRow.className = 'cmp-card-title-row';
      titleRow.innerHTML = `
        <span class="cmp-card-name">${escHtml(res.shortName)}</span>
        ${res.id === 'ours' ? '<span class="cmp-ours-pill">OURS</span>' : ''}
      `;
      const badgeEl = document.createElement('span');
      header.appendChild(titleRow);
      header.appendChild(badgeEl);
      card.appendChild(header);

      const sub = document.createElement('div');
      sub.className = 'cmp-card-sub';
      sub.textContent = res.orderHint;
      card.appendChild(sub);

      const hoverEl = document.createElement('div');
      hoverEl.className = 'mini-hover-bar';

      const stage = document.createElement('div');
      stage.className = 'mini-grid-stage';

      let gridEl = null;
      let canvasEl = null;

      if (geo.n <= 16) {
        gridEl = document.createElement('div');
        gridEl.className = 'mini-sudoku-grid' + (geo.n >= 12 ? ' mini-dense' : '');
        gridEl.style.setProperty('--mini-n', String(geo.n));
        gridEl.style.setProperty('--mini-font', geo.n <= 4 ? '0.68rem' : geo.n <= 6 ? '0.6rem' : '0.48rem');

        const cellFrag = document.createDocumentFragment();
        for (let r = 0; r < geo.n; r++) {
          for (let c = 0; c < geo.n; c++) {
            const code = r * geo.n + c;
            const cell = document.createElement('div');
            cell.className = 'mini-cell';
            if (c < geo.n - 1 && (c + 1) % geo.boxCols === 0) cell.classList.add('mini-box-right');
            if (r < geo.n - 1 && (r + 1) % geo.boxRows === 0) cell.classList.add('mini-box-bottom');
            cell.dataset.code = String(code);
            cellFrag.appendChild(cell);
          }
        }
        gridEl.appendChild(cellFrag);
        stage.appendChild(gridEl);

        gridEl.addEventListener('mousemove', e => {
          const target = e.target.closest('.mini-cell');
          if (!target) return;
          const code = +target.dataset.code;
          hoveredCellByCard[idx] = code;
          hoverEl.textContent = describeCellHover(currentCompare.results[idx], geo, code);
        });
        gridEl.addEventListener('mouseleave', () => {
          hoveredCellByCard[idx] = null;
          hoverEl.textContent = describeIdleHover(currentCompare.results[idx], geo);
        });
      } else {
        canvasEl = document.createElement('canvas');
        canvasEl.className = 'mini-canvas';
        stage.appendChild(canvasEl);

        canvasEl.addEventListener('mousemove', e => {
          const rect = canvasEl.getBoundingClientRect();
          const c = Math.max(0, Math.min(geo.n - 1, Math.floor(((e.clientX - rect.left) / rect.width) * geo.n)));
          const r = Math.max(0, Math.min(geo.n - 1, Math.floor(((e.clientY - rect.top) / rect.height) * geo.n)));
          const code = r * geo.n + c;
          hoveredCellByCard[idx] = code;
          hoverEl.textContent = describeCellHover(currentCompare.results[idx], geo, code);
        });
        canvasEl.addEventListener('mouseleave', () => {
          hoveredCellByCard[idx] = null;
          hoverEl.textContent = describeIdleHover(currentCompare.results[idx], geo);
        });
      }

      const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svgEl.setAttribute('class', 'mini-path-svg');
      svgEl.setAttribute('viewBox', '0 0 100 100');
      svgEl.setAttribute('preserveAspectRatio', 'none');
      stage.appendChild(svgEl);

      const runningOverlayEl = document.createElement('div');
      runningOverlayEl.className = 'mini-running-overlay';
      const runningChipEl = document.createElement('span');
      runningChipEl.className = 'mini-running-chip';
      runningChipEl.textContent = 'Computing uncapped…';
      runningOverlayEl.appendChild(runningChipEl);
      stage.appendChild(runningOverlayEl);

      card.appendChild(stage);
      card.appendChild(hoverEl);

      const statsEl = document.createElement('div');
      statsEl.className = 'mini-card-stats';
      statsEl.innerHTML = `
        <div class="mini-stat"><span class="mini-stat-val">0</span><span class="mini-stat-lbl">Attempts</span></div>
        <div class="mini-stat"><span class="mini-stat-val">0</span><span class="mini-stat-lbl">Backtracks</span></div>
        <div class="mini-stat"><span class="mini-stat-val">0×</span><span class="mini-stat-lbl">Max touch</span></div>
        <div class="mini-stat"><span class="mini-stat-val">0 clones</span><span class="mini-stat-lbl">Aux alloc</span></div>
      `;
      card.appendChild(statsEl);

      const valEls = statsEl.querySelectorAll('.mini-stat-val');
      cardRefs.push({
        badgeEl,
        gridEl,
        canvasEl,
        svgEl,
        runningOverlayEl,
        runningChipEl,
        hoverEl,
        attEl: valEls[0],
        btEl: valEls[1],
        touchEl: valEls[2],
        auxEl: valEls[3],
        paintedFinal: false
      });

      frag.appendChild(card);
    });

    container.appendChild(frag);
    refreshAllCardsVisuals();
  }

  function updateCardTelemetryOnly(idx) {
    if (!currentCompare || !cardRefs[idx]) return;
    const { geo, results } = currentCompare;
    const res = results[idx];
    const ref = cardRefs[idx];

    const badge = getStatusBadge(res);
    ref.badgeEl.className = `cmp-status-badge ${badge.cls}`;
    ref.badgeEl.textContent = badge.text;

    const hoveredCode = hoveredCellByCard[idx];
    ref.hoverEl.textContent = hoveredCode !== null
      ? describeCellHover(res, geo, hoveredCode)
      : describeIdleHover(res, geo);

    const auxSummary = res.id === 'best-first'
      ? `${formatCompactCount(res.auxObjects)} clones`
      : res.id === 'dancing-links'
        ? `${formatCompactCount(res.auxObjects)} nodes`
        : '0 clones';

    ref.attEl.textContent = formatCompactCount(res.attempts);
    ref.btEl.textContent = formatCompactCount(res.backtracks);
    ref.touchEl.textContent = `${formatCompactCount(res.maxTouches)}×`;
    ref.auxEl.textContent = auxSummary;
  }

  function updateSingleCard(idx) {
    if (!currentCompare || !cardRefs[idx]) return;
    const { geo, results } = currentCompare;
    const res = results[idx];
    const ref = cardRefs[idx];

    if (res.ready) {
      ref.runningOverlayEl.classList.remove('visible');
      if (ref.gridEl) styleMiniCells(ref.gridEl, res, geo, 0);
      if (ref.canvasEl) paintCanvasGrid(ref.canvasEl, res, geo, 0);
      if (ref.svgEl) ref.svgEl.innerHTML = '';
    } else if (evaluating && res.running) {
      ref.runningOverlayEl.classList.add('visible');
      ref.runningChipEl.textContent = res.attempts > 0
        ? `Evaluating… ${formatCompactCount(res.attempts)}`
        : 'Evaluating…';
      if (!ref.paintedFinal) {
        if (ref.gridEl) styleMiniCells(ref.gridEl, res, geo, 0);
        if (ref.canvasEl) paintCanvasGrid(ref.canvasEl, res, geo, 0);
        if (ref.svgEl) ref.svgEl.innerHTML = '';
        ref.paintedFinal = true;
      }
    } else {
      ref.runningOverlayEl.classList.remove('visible');
      if (ref.gridEl) styleMiniCells(ref.gridEl, res, geo, animStep);
      if (ref.canvasEl) paintCanvasGrid(ref.canvasEl, res, geo, animStep);
      if (ref.svgEl) {
        ref.svgEl.innerHTML = (overlayMode === 'order' || animStep !== null)
          ? buildSvgPathMarkup(res, geo, animStep)
          : '';
      }
    }

    updateCardTelemetryOnly(idx);
  }

  function refreshAllCardsVisuals() {
    if (!currentCompare) return;
    for (let i = 0; i < currentCompare.results.length; i++) {
      updateSingleCard(i);
    }
  }

  /* ─────────────────────────────────────────────────────────────────────────
     QUANTITATIVE TABLE, INFO EXPLANATIONS & DYNAMIC TAKEAWAYS
  ───────────────────────────────────────────────────────────────────────── */

  const METHOD_COMPARISON_INFO = {
    ours: {
      title: 'Our Approach — Bitmask Ripple + MRV + LIFO',
      pattern: '⚡ 3N Bitmasks → cellQueue ⇄ unitQueue → MRV → LIFO Undo',
      pros: [
        '0 board clones & 0 pointer graph (1 mutable board + LIFO indices).',
        'Fills Naked & Hidden Singles (seenOnce & ~seenTwice) immediately.',
        'Dual fail-fast checks catch cell & unit contradictions at once.'
      ],
      cons: [
        'No Pairs/Triples/X-Wing rules; falls back to MRV guessing after Singles.',
        'Bitmasks cap grid dimension at N ≤ 64 (64×64).'
      ]
    },
    'backtrack-forward': {
      title: 'Our Approach vs. Standard Backtracking',
      pattern: 'Standard: R1C1 → R2C1 → … → RNCN  |  Ours: Forced Singles → MRV',
      pros: [
        'Eliminates blind row scanning (~2,000× fewer attempts on 9×9 Hard).',
        'MRV branches on tight 2-option cells instead of upper-left corners.'
      ],
      cons: [
        'More machinery than ~20-line loop recursion.',
        'Tiny lucky boards (e.g. 4×4 Hard: 12 vs 19 steps) need less setup.'
      ]
    },
    'backtrack-reverse': {
      title: 'Our Approach vs. Reverse Backtracking',
      pattern: 'Reverse: RNCN → … → R1C1  |  Ours: Clue-density driven',
      pros: [
        'Immune to clue-layout skew (Reverse loses badly on 16×16 Easy).',
        'Avoids 390k–467k-step blowups on Minimal & Unsolvable puzzles.'
      ],
      cons: [
        'Higher constant-factor setup & N ≤ 64 bitmask limit.',
        'Bottom-up forced chains can finish linearly in Reverse with less code.'
      ]
    },
    'backtrack-spiral': {
      title: 'Our Approach vs. Spiral Backtracking',
      pattern: 'Spiral: ↻ Border ring inward  |  Ours: Interacting peer ripple',
      pros: [
        'Follows logical unit couplings, avoiding 38M+ border-loop thrashing.',
        'enqueuePeers() jumps straight to conflicting row/col/box neighbors.'
      ],
      cons: [
        'Needs precomputed unit & band lookup tables upfront.',
        'Adaptive MRV jumps are less visually uniform than a fixed spiral.'
      ]
    },
    'best-first': {
      title: 'Our Approach vs. Best-First Search',
      pattern: 'Best-First: Min-Heap [Cloned Boards]  |  Ours: 1 Board + LIFO',
      pros: [
        '0 cloned boards vs tens of thousands of heap clones (O(depth) RAM).',
        'Hidden Single unit scans crush Minimal (64 vs 2,104) & Unsolvable (53 vs 59.5k).'
      ],
      cons: [
        'Committed DFS branch can trail a lucky frontier jump (e.g. Medium: 208 vs 70).',
        'Best-First could also add propagation per node (still needs cloning).'
      ]
    },
    'dancing-links': {
      title: 'Our Approach vs. Dancing Links (DLX)',
      pattern: 'DLX: 4N²×N³ 4-Way Torus (S-heuristic)  |  Ours: 3N Bitmasks',
      pros: [
        'Zero 4-way pointer matrix (27 bitmasks vs 817–3,881+ DLX nodes).',
        'Human-readable Naked/Hidden Single trace instead of matrix covers.'
      ],
      cons: [
        'DLX branches fewer steps on deep Hard boards (308 vs 556) via unit bi-location.',
        'DLX generalizes directly to Killer/X-Sudoku/Exact Cover variants.'
      ]
    }
  };

  function buildLiveDetailNote(res, ours) {
    if (!currentCompare || res.ready) {
      return '<span class="cmp-live-pill">Ready</span><span>Click <strong>Animate path</strong> above to evaluate live numbers.</span>';
    }
    if (res.running) {
      return `<span class="cmp-live-pill">Running</span><span>${res.attempts.toLocaleString()} attempts · ${formatTime(res.elapsedMs)}</span>`;
    }
    if (!res.valid) {
      return '<span class="cmp-live-pill">0 steps</span><span>Invalid clues caught upfront in one O(N²) pass.</span>';
    }
    if (res.id === 'ours') {
      return `
        <span class="cmp-live-pill">${res.attempts.toLocaleString()} placements</span>
        <span class="cmp-live-pill">${res.deductions.toLocaleString()} deduced singles</span>
        <span class="cmp-live-pill">0 clones · ${formatTime(res.elapsedMs)}</span>
      `;
    }
    if (res.id === 'best-first') {
      const ratioPill = res.attempts > ours.attempts && ours.attempts > 0
        ? `<span class="cmp-live-pill">${(res.attempts / ours.attempts).toFixed(1)}× more steps</span>`
        : `<span class="cmp-live-pill">${res.attempts.toLocaleString()} vs ${ours.attempts.toLocaleString()} steps</span>`;
      return `
        ${ratioPill}
        <span class="cmp-live-pill">${res.auxObjects.toLocaleString()} board clones vs 0</span>
        <span class="cmp-live-pill">${res.maxTouches.toLocaleString()}× vs ${ours.maxTouches.toLocaleString()}× max rewrite</span>
      `;
    }
    if (res.id === 'dancing-links') {
      return `
        <span class="cmp-live-pill">${res.attempts.toLocaleString()} vs ${ours.attempts.toLocaleString()} steps</span>
        <span class="cmp-live-pill">${res.auxObjects.toLocaleString()} matrix nodes vs ${3 * currentCompare.geo.n} bitmasks</span>
        <span class="cmp-live-pill">${formatTime(res.elapsedMs)} vs ${formatTime(ours.elapsedMs)}</span>
      `;
    }
    const mult = ours.attempts > 0 ? `${(res.attempts / ours.attempts).toFixed(1)}×` : '—';
    return `
      <span class="cmp-live-pill">${res.attempts.toLocaleString()} vs ${ours.attempts.toLocaleString()} (${mult})</span>
      <span class="cmp-live-pill">${res.maxTouches.toLocaleString()}× vs ${ours.maxTouches.toLocaleString()}× max rewrite</span>
      <span class="cmp-live-pill">${res.stopped ? 'Stopped manually' : formatTime(res.elapsedMs)}</span>
    `;
  }

  function buildInitialTable() {
    const tbody = $('compare-table-body');
    if (!tbody || !currentCompare) return;
    tbody.innerHTML = '';
    rowRefs = [];

    currentCompare.results.forEach(res => {
      const info = METHOD_COMPARISON_INFO[res.id] || {};
      const isExpanded = expandedInfoIds.has(res.id);
      const prosHtml = (info.pros || []).map(p => `<li>${escHtml(p)}</li>`).join('');
      const consHtml = (info.cons || []).map(c => `<li>${escHtml(c)}</li>`).join('');

      const tr = document.createElement('tr');
      if (res.id === 'ours') tr.className = 'cmp-row-ours';

      tr.innerHTML = `
        <td>
          <div class="cmp-td-method-row">
            <button
              type="button"
              class="cmp-info-btn"
              aria-expanded="${isExpanded ? 'true' : 'false'}"
              aria-label="Explain ${escHtml(res.name)}"
              title="Compare ${escHtml(res.shortName)} vs. Our Approach (Pros & Trade-offs)"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="8" cy="8" r="6.2"/>
                <path d="M8 7.3v3.9"/>
                <circle cx="8" cy="4.9" r="0.7" fill="currentColor" stroke="none"/>
              </svg>
            </button>
            <div class="cmp-td-method-copy">
              <div class="cmp-td-method">${escHtml(res.name)}</div>
              <div class="cmp-td-tag">${escHtml(res.orderHint)}</div>
            </div>
          </div>
        </td>
        <td><span class="cmp-status-badge"></span></td>
        <td>
          <div class="cmp-bar-cell">
            <span class="cmp-num">0</span>
            <div class="cmp-bar-track"><div class="cmp-bar-fill" style="width:2%"></div></div>
          </div>
        </td>
        <td class="cmp-num">0</td>
        <td class="cmp-num">0</td>
        <td class="cmp-num">0</td>
        <td class="cmp-mem-col"></td>
        <td class="cmp-num">0 ms</td>
      `;

      const detailTr = document.createElement('tr');
      detailTr.className = 'cmp-detail-row';
      if (!isExpanded) detailTr.hidden = true;
      detailTr.innerHTML = `
        <td colspan="8">
          <div class="cmp-detail-box">
            <div class="cmp-detail-head">
              <span class="cmp-detail-title">${escHtml(info.title || res.name)}</span>
              <button type="button" class="cmp-detail-close" aria-label="Close explanation">
                <svg class="line-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>
              </button>
            </div>
            <div class="cmp-detail-pattern">${escHtml(info.pattern || res.orderHint)}</div>
            <div class="cmp-detail-grid">
              <div class="cmp-detail-col cmp-detail-col-ours">
                <div class="cmp-detail-label">Plus Points (Our Approach)</div>
                <ul class="cmp-detail-list">${prosHtml}</ul>
              </div>
              <div class="cmp-detail-col cmp-detail-col-con">
                <div class="cmp-detail-label">Honest Trade-offs (Negatives)</div>
                <ul class="cmp-detail-list">${consHtml}</ul>
              </div>
            </div>
            <div class="cmp-detail-live"></div>
          </div>
        </td>
      `;

      const infoBtn = tr.querySelector('.cmp-info-btn');
      const closeBtn = detailTr.querySelector('.cmp-detail-close');

      function setExpanded(next) {
        if (next) expandedInfoIds.add(res.id);
        else expandedInfoIds.delete(res.id);
        infoBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
        detailTr.hidden = !next;
      }

      infoBtn.addEventListener('click', () => setExpanded(detailTr.hidden));
      closeBtn.addEventListener('click', () => setExpanded(false));

      const tds = tr.children;
      rowRefs.push({
        badgeEl: tds[1].firstElementChild,
        attNumEl: tds[2].querySelector('.cmp-num'),
        barFillEl: tds[2].querySelector('.cmp-bar-fill'),
        btEl: tds[3],
        guessEl: tds[4],
        dedEl: tds[5],
        memEl: tds[6],
        timeEl: tds[7],
        liveNoteEl: detailTr.querySelector('.cmp-detail-live')
      });

      tbody.appendChild(tr);
      tbody.appendChild(detailTr);
    });

    updateTableRows();
  }

  function updateTableRows() {
    if (!currentCompare) return;
    const results = currentCompare.results;
    const ours = results[0];
    const maxAttempts = Math.max(1, ...results.map(r => r.attempts));

    results.forEach((res, idx) => {
      const ref = rowRefs[idx];
      if (!ref) return;

      const badge = getStatusBadge(res);
      ref.badgeEl.className = `cmp-status-badge ${badge.cls}`;
      ref.badgeEl.textContent = badge.text;

      const pct = res.attempts === 0 ? 2 : Math.max(2, Math.round((res.attempts / maxAttempts) * 100));
      const barCls = res.id === 'ours'
        ? 'cmp-bar-ours'
        : res.running
          ? 'cmp-bar-running'
          : res.stopped || res.capped
            ? 'cmp-bar-capped'
            : 'cmp-bar-base';

      ref.attNumEl.textContent = res.attempts.toLocaleString();
      ref.barFillEl.className = `cmp-bar-fill ${barCls}`;
      ref.barFillEl.style.width = `${pct}%`;

      ref.btEl.textContent = res.backtracks.toLocaleString();
      ref.guessEl.textContent = res.guesses.toLocaleString();
      ref.dedEl.textContent = res.deductions.toLocaleString();
      ref.memEl.textContent = res.memoryLabel;
      ref.timeEl.textContent = formatTime(res.elapsedMs);
      if (ref.liveNoteEl) {
        ref.liveNoteEl.innerHTML = buildLiveDetailNote(res, ours);
      }
    });
  }

  function renderTakeaway() {
    const box = $('compare-takeaway');
    if (!box || !currentCompare) return;

    const ours = currentCompare.results[0];
    const fwd = currentCompare.results[1];
    const rev = currentCompare.results[2];
    const spi = currentCompare.results[3];
    const bfs = currentCompare.results[4];
    const dlx = currentCompare.results[5];
    const n = currentCompare.geo.n;

    if (ours.ready) {
      box.innerHTML = `
        <div class="readme-callout-body">
          <div class="readme-callout-title">Ready to Compare (${escHtml(currentCtx.meta.name)} · ${n}×${n})</div>
          <div class="readme-callout-desc">
            Choose any difficulty above and click <strong>Animate path</strong> to evaluate all 6 solving methods uncapped and animate their search paths across the grid.
          </div>
        </div>
      `;
      return;
    }

    if (ours.running) {
      box.innerHTML = `
        <div class="readme-callout-body">
          <div class="readme-callout-title">Evaluating Solvers (${escHtml(currentCtx.meta.name)} · ${n}×${n})</div>
          <div class="readme-callout-desc">Running all 6 approaches in background threads and preparing path animation…</div>
        </div>
      `;
      return;
    }

    if (!ours.valid) {
      box.innerHTML = `
        <div class="readme-callout-body">
          <div class="readme-callout-title">Upfront Conflict Rejection</div>
          <div class="readme-callout-desc">
            Duplicate starting clues were detected immediately during the initial single pass across all 6 solvers (<code>0</code> search steps wasted).
          </div>
        </div>
      `;
      return;
    }

    const blindList = [fwd, rev, spi];
    const activeBlind = blindList.filter(r => r.running || r.stopped);
    const maxBlindAttempts = Math.max(...blindList.map(r => r.attempts));
    const maxBlindTouch = Math.max(...blindList.map(r => r.maxTouches));
    const ratio = ours.attempts > 0 ? (maxBlindAttempts / ours.attempts).toFixed(1) : '1.0';

    const blindVal = activeBlind.length > 0
      ? `>${formatCompactCount(maxBlindAttempts)} vs ${ours.attempts.toLocaleString()}`
      : `${ratio}× fewer steps`;
    const blindSub = activeBlind.length > 0
      ? `${activeBlind.length} blind method${activeBlind.length > 1 ? 's' : ''} still running · max ${formatCompactCount(maxBlindTouch)}× rewrites`
      : `Max ${formatCompactCount(maxBlindTouch)}× rewrites on one cell vs ${ours.maxTouches}×`;

    const bfsVal = `0 vs ${formatCompactCount(bfs.auxObjects)} clones`;
    const bfsSub = bfs.running
      ? `Min-Heap still cloning boards (${formatCompactCount(bfs.attempts)} steps)`
      : `${bfs.attempts.toLocaleString()} steps · Heap cloning vs LIFO undo`;

    const dlxVal = `${3 * n} masks vs ${formatCompactCount(dlx.auxObjects)} nodes`;
    const dlxSub = dlx.running
      ? `4-way exact-cover matrix running`
      : `DLX: ${dlx.attempts.toLocaleString()} vs Ours: ${ours.attempts.toLocaleString()} steps (readable Singles)`;

    box.innerHTML = `
      <div class="readme-callout-body">
        <div class="readme-callout-title">Scorecard Snapshot (${escHtml(currentCtx.meta.name)} · ${n}×${n})</div>
        <div class="compare-kpi-grid">
          <div class="compare-kpi-card">
            <div class="compare-kpi-label">vs. Fixed Backtracking</div>
            <div class="compare-kpi-val">${blindVal}</div>
            <div class="compare-kpi-sub">${blindSub}</div>
          </div>
          <div class="compare-kpi-card">
            <div class="compare-kpi-label">vs. Best-First Search</div>
            <div class="compare-kpi-val">${bfsVal}</div>
            <div class="compare-kpi-sub">${bfsSub}</div>
          </div>
          <div class="compare-kpi-card">
            <div class="compare-kpi-label">vs. Dancing Links (DLX)</div>
            <div class="compare-kpi-val">${dlxVal}</div>
            <div class="compare-kpi-sub">${dlxSub}</div>
          </div>
        </div>
      </div>
    `;
  }

  /* ─────────────────────────────────────────────────────────────────────────
     PUBLIC ENTRY POINTS & CONTROLS
  ───────────────────────────────────────────────────────────────────────── */

  function open(ctx) {
    if (!ctx || !ctx.board) return;
    prepareContext({ ...ctx, isPresetPreview: false });
    window.SudokuVisualizerAPI?.openModal?.('compare-modal');
  }

  function onModalClose() {
    stopAnimation();
    stopWorkersAndTimers();
    activeRunId++;
  }

  $('btn-mode-order')?.addEventListener('click', () => setOverlayMode('order'));
  $('btn-mode-touches')?.addEventListener('click', () => setOverlayMode('touches'));
  $('btn-compare-animate')?.addEventListener('click', onAnimateClick);
  $('btn-compare-stop')?.addEventListener('click', stopActiveRunByUser);
  $('compare-sync-board')?.addEventListener('click', () => {
    if (!currentCtx?.meta?.str) return;
    window.SudokuVisualizerAPI?.loadPuzzleFromComparison?.(currentCtx.meta);
    window.SudokuVisualizerAPI?.closeModal?.('compare-modal');
  });

  window.SudokuCompareUI = {
    open,
    onModalClose
  };
})();
