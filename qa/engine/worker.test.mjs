import assert from 'node:assert/strict';
import test from 'node:test';
import {createEngine} from './worker.mjs';

function fixture(timeoutMs) {
  const workers = [];
  const engine = createEngine(() => {
    const worker = {commands: [], postMessage(line) { this.commands.push(line); },
      terminate() { this.terminated = true; }};
    workers.push(worker);
    return worker;
  }, {timeoutMs});
  return {engine, workers};
}
const position = '8/8/8/8/8/5K2/7Q/7k w - - 0 1';
const send = (worker, data) => worker.onmessage({data});

test('lazy UCI handshake and warm reuse', async () => {
  const {engine, workers} = fixture();
  assert.equal(workers.length, 0);
  const pending = engine.search(position, 123);
  const [worker] = workers;
  assert.deepEqual(worker.commands, ['uci']);
  send(worker, 'uciok');
  send(worker, 'readyok');
  assert.deepEqual(worker.commands.slice(-2), ['position fen ' + position, 'go nodes 123']);
  send(worker, 'bestmove h2g2');
  assert.equal(await pending, 'h2g2');
  const warm = engine.search(position);
  assert.equal(workers.length, 1);
  send(worker, 'bestmove h2h1');
  assert.equal(await warm, 'h2h1');
  engine.cancel();
});

test('cancel terminates pending boot and rejects stale search output', async () => {
  const {engine, workers} = fixture();
  const old = engine.search(position);
  engine.cancel();
  assert.equal(await old, null);
  assert.equal(workers[0].terminated, true);
  const fresh = engine.search(position);
  send(workers[0], 'bestmove h2h1');
  send(workers[1], 'uciok');
  send(workers[1], 'readyok');
  send(workers[1], 'bestmove h2g2');
  assert.equal(await fresh, 'h2g2');
  engine.cancel();
});

test('deadline terminates an unresponsive worker', async () => {
  const {engine, workers} = fixture(10);
  await assert.rejects(engine.search(position), /deadline/);
  assert.equal(workers[0].terminated, true);
});

test('active infinite search cancels at progress and ignores queued bestmove', async () => {
  const {engine, workers} = fixture();
  let seen = false;
  const pending = engine.search(position, Infinity, () => { seen = true; engine.cancel(); });
  const worker = workers[0];
  send(worker, 'uciok');
  send(worker, 'readyok');
  assert.equal(worker.commands.at(-1), 'go infinite');
  send(worker, 'info depth 1 nodes 20\nbestmove h2g2');
  assert.equal(seen, true);
  assert.equal(await pending, null);
  assert.equal(worker.terminated, true);
});
