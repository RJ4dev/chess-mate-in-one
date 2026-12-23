import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {suite, openings} from './suite.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdtemp, rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from '../browser/node_modules/playwright/index.mjs';

const read = path => readFile(new URL(path, import.meta.url));
const json = async path => JSON.parse(await read(path));
const stem = 'stockfish-19-lite-single';
const js = await read('assets/' + stem + '.js');
const wasm = await read('assets/' + stem + '.wasm');
const rows = suite();
assert.deepEqual(suite(), rows);
const shard = Number(process.env.ENGINE_SHARD || 0);
assert.ok(Number.isInteger(shard) && shard >= 0 && shard < 4);
const inputs = {holdout: rows.slice(shard * 15, shard * 15 + 15), regressions: []};
const starts = openings().slice(shard * 5, shard * 5 + 5);

const index = '<meta charset="utf-8"><script type="module">import {benchmark} from "./bench.mjs"; window.benchmark=benchmark;</script>';
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/qa/engine/') {
      res.writeHead(200, {'Content-Type': 'text/html'}).end(index);
    } else if (/^\/(?:dist\/(?:js|vendor)\/[\w-]+\.js|qa\/(?:engine|computer)\/[\w-]+\.mjs|qa\/engine\/assets\/[\w-]+\.(?:js|wasm))$/.test(path)) {
      const data = await read('../../' + path.slice(1));
      res.writeHead(200, {'Content-Type': path.endsWith('.wasm') ? 'application/wasm' : 'text/javascript'}).end(data);
    } else res.writeHead(404).end();
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
const sha256 = data => createHash('sha256').update(data).digest('hex');
const report = {revision: execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(),
  jsSha256: sha256(js), wasmSha256: sha256(wasm), engine: 'Stockfish.js 19.0.2 lite-single', jsBytes: js.length, wasmBytes: wasm.length, modes: {}};
try {
  browser = await chromium.launch();
  report.chromium = browser.version();
  report.shard = shard;
  if (shard === 0) report.file = await fileProbe(browser);
  report.suiteSha256 = sha256(JSON.stringify(rows));
  const context = await browser.newContext({serviceWorkers: 'block'});
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  await page.goto(origin + '/qa/engine/');
  await page.waitForFunction(() => typeof window.benchmark === 'function');
  report.modes.extended = await page.evaluate(data => window.benchmark(data), inputs);
  report.matches = await page.evaluate(async starts => {
    const {matchPairs} = await import('./matches.mjs');
    return matchPairs(starts);
  }, starts);
  await context.close();
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  server.close();
  await writeFile(new URL('report.json', import.meta.url), JSON.stringify(report, null, 2));
}


async function fileProbe(browser) {
  const dir = await mkdtemp(join(tmpdir(), 'lite-file-'));
  const html = join(dir, 'offline.html');
  const worker = (await read('worker.mjs')).toString().replace('export function', 'function');
  const source = (await read('bench.mjs')).toString();
  const factory = source.slice(source.indexOf('export function openEngine'), source.indexOf('export async function benchmark')).replace('export function', 'function');
  const serialized = JSON.stringify({workerSource: js.toString(), wasm64: wasm.toString('base64'), fen: rows[0].fen}).replaceAll('<', '\\u003c');
  await writeFile(html, '<meta charset="utf-8"><script>' + worker + '\nconst stem = "";\n' + factory +
    '\nwindow.probe = async () => { const data = ' + serialized + ';' +
    'const start = performance.now(); const engine = openEngine(data);' +
    'try { const move = await engine.search(data.fen); const firstMs = performance.now() - start;' +
    'const pending = engine.search(data.fen, 100000000); await new Promise(r => setTimeout(r, 20));' +
    'const at = performance.now(); engine.cancel(); const cancelled = await pending;' +
    'return {move, firstMs, cancelled, cancelSettlementMs: performance.now()-at, restart: await engine.search(data.fen)};' +
    '} finally { engine.cancel(); }};</script>');
  const context = await browser.newContext({offline: true, serviceWorkers: 'block'});
  try {
    const page = await context.newPage();
    const remote = [];
    page.on('request', req => { if (/^https?:/.test(req.url())) remote.push(req.url()); });
    await page.goto(pathToFileURL(html).href);
    const result = await page.evaluate(() => window.probe());
    assert.deepEqual(remote, []);
    assert.equal(result.cancelled, null);
    assert.equal(result.move, result.restart);
    assert.ok(rows[0].expected.includes(result.move));
    return result;
  } finally {
    await context.close();
    await rm(dir, {recursive: true, force: true});
  }
}
