/* ═══════════════════════════════════════════════════════════════════════════
   WEB WORKER FOR UNCAPPED SOLVER BENCHMARKING
   Runs one solver method per worker completely uncapped in background threads,
   streaming live telemetry snapshots without blocking the main UI thread.
═══════════════════════════════════════════════════════════════════════════ */

/* global importScripts, SudokuBaselines */
'use strict';

importScripts('solver.js?v=20261201g', 'baselines.js?v=20261201g');

self.onmessage = function (e) {
  const msg = e.data;
  if (!msg || msg.type !== 'start') return;

  const { runId, methodId, board, boxRows, boxCols } = msg;
  try {
    const stepper = self.SudokuBaselines.createMethodStepper(methodId, board, boxRows, boxCols);
    const SLICE_OPS = 250_000;
    const SLICE_MS = 100;

    let out = stepper.step(SLICE_OPS, SLICE_MS);
    while (!out.done) {
      self.postMessage({ type: 'progress', runId, methodId, result: out.result });
      out = stepper.step(SLICE_OPS, SLICE_MS);
    }
    self.postMessage({ type: 'done', runId, methodId, result: out.result });
  } catch (err) {
    self.postMessage({
      type: 'error',
      runId,
      methodId,
      message: err && err.message ? err.message : String(err)
    });
  }
};
