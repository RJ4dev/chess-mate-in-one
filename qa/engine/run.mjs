import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from '../browser/node_modules/playwright/index.mjs';

const read = path => readFile(new URL(path, import.meta.url));
const json = async path => JSON.parse(await read(path));
const stem = 'stockfish-19-lite-single';
const js = await read('assets/' + stem + '.js');
const wasm = await read('assets/' + stem + '.wasm');
const inputs = {holdout: (await json('../computer/master-holdout.json')).cases,
  regressions: (await json('../computer/master-regressions.json'))};
assert.ok(inputs.holdout.length && inputs.regressions.length);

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
  for (const mode of ['local-assets', 'embedded-offline']) {
    const context = await browser.newContext({serviceWorkers: 'block'});
    const page = await context.newPage();
    try {
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await page.goto(origin + '/qa/engine/');
      await page.waitForFunction(() => typeof window.benchmark === 'function');
      const embedded = mode === 'embedded-offline';
      if (embedded) {
        await context.unrouteAll();
        await context.route('**/*', route => route.request().url().startsWith('blob:') ? route.continue() : route.abort());
        await context.setOffline(true);
      }
      report.modes[mode] = await page.evaluate(data => window.benchmark(data),
        embedded ? {...inputs, workerSource: js.toString(), wasm64: wasm.toString('base64')} : inputs);
    } finally {
      await context.close();
    }
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  server.close();
  await writeFile(new URL('report.json', import.meta.url), JSON.stringify(report, null, 2));
}
