import {Chess, uci} from '../../dist/js/chess.js';
import {chooseComputerMove} from '../../dist/js/computer.js';
import {satisfies} from '../computer/master-criteria.mjs';
import {createEngine} from './worker.mjs';

const stem = 'stockfish-19-lite-single';

export function openEngine({wasm64, workerSource}) {
  const embedded = typeof workerSource === 'string';
  return createEngine(() => {
    if (!embedded) return new Worker('./assets/' + stem + '.js');
    const script = URL.createObjectURL(new Blob([
      'self.addEventListener("error", event => self.postMessage("pilot-error " + event.message));\n' +
      'self.addEventListener("unhandledrejection", event => self.postMessage("pilot-error " + String(event.reason)));\n',
      workerSource,
    ], {type: 'text/javascript'}));
    // A local file document and its worker can have distinct opaque origins.
    // An inline data URL does not require a cross-context Blob registry lookup.
    const wasm = 'data:application/wasm;base64,' + wasm64;
    const revoke = () => { URL.revokeObjectURL(script); };
    let worker;
    try { worker = new Worker(script + '#' + encodeURIComponent(wasm)); }
    catch (error) { revoke(); throw error; }
    return {
      postMessage: command => worker.postMessage(command),
      set onmessage(handler) { worker.onmessage = handler; },
      set onerror(handler) { worker.onerror = handler; },
      terminate() { worker.terminate(); revoke(); },
    };
  });
}

export async function benchmark({holdout, regressions, wasm64, workerSource}) {
  const engine = openEngine({wasm64, workerSource});
  const rows = [...holdout, ...regressions];
  const results = [];
  async function measure(search) {
    let last = performance.now(), maxTickGapMs = 0, ticks = 0;
    const start = last;
    const timer = setInterval(() => {
      const now = performance.now();
      maxTickGapMs = Math.max(maxTickGapMs, now - last);
      last = now;
      ticks++;
    }, 10);
    try {
      const move = await search();
      const end = performance.now();
      return {move, ms: end - start, ticks, maxTickGapMs: Math.max(maxTickGapMs, end - last)};
    } finally {
      clearInterval(timer);
    }
  }
  try {
    for (const [index, row] of rows.entries()) {
      const legal = new Chess(row.fen).moves({verbose: true}).map(uci);
      const lite = await measure(() => engine.search(row.fen));
      const master = await measure(() => chooseComputerMove(row.fen, {level: 'master', seed: 0}));
      for (const result of [lite, master]) {
        result.legal = legal.includes(result.move);
        result.pass = result.legal && satisfies(row, result.move);
        if (!result.legal) throw new Error('Illegal move at row ' + index + ': ' + result.move);
      }
      results.push({index, id: row.id, lite, master});
    }
    const pending = engine.search(rows[0].fen, 100000000);
    await new Promise(resolve => setTimeout(resolve, 20));
    const start = performance.now();
    engine.cancel();
    const cancelled = await pending;
    const cancelMs = performance.now() - start;
    if (cancelled !== null) throw new Error('Cancelled search returned a move');
    const next = await engine.search(rows[0].fen);
    if (!new Chess(rows[0].fen).moves({verbose: true}).map(uci).includes(next)) {
      throw new Error('Restart after cancel did not return a legal move');
    }
    const summary = Object.fromEntries(['lite', 'master'].map(name => {
      const warm = results.slice(1).map(row => row[name].ms).sort((a, b) => a - b);
      return [name, {passed: results.filter(row => row[name].pass).length,
        firstMs: results[0][name].ms, warmP95Ms: warm[Math.ceil(warm.length * 0.95) - 1],
        maxTickGapMs: Math.max(...results.map(row => row[name].maxTickGapMs))}];
    }));
    return {results, summary, cancelSettlementMs: cancelMs};
  } finally {
    engine.cancel();
  }
}
