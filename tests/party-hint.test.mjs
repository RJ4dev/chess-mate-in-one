import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalPartyUI} from '../dist/js/local-party-ui.js';

function fixture(opponent = null) {
 const nodes = new Map(), writes = [];
 const node = () => ({dataset:{}, classList:{toggle(){}}, querySelector(){}, setAttribute(){},
  replaceChildren(){}, append(){}});
 const doc = {body:node(), createElement:node, getElementById(id) {
  if (!nodes.has(id)) nodes.set(id,node());
  return nodes.get(id);
 }};
 let finish, calls = 0, options;
 const ui = createLocalPartyUI({doc, blocked:()=>false, paused:()=>false, toast(){}, opponent,
  getStorage:()=>({getItem(){},setItem(...args){writes.push(args);}}),
  suggest:(position, opts)=>{calls++; options=opts; return new Promise(resolve=>{finish=resolve;});}});
 ui.start();
 return {ui, writes, nodes, get calls(){return calls;}, finish:value=>finish(value), cancelled:()=>options.isCancelled()};
}
test('a legal party hint highlights both squares without writing the game', async () => {
 const f=fixture(), pending=f.ui.hint();
 await f.ui.hint();
 assert.equal(f.calls,1);
 f.finish('e2e4'); await pending;
 assert.match(f.nodes.get('board').innerHTML,/hint-from" data-square="e2"/);
 assert.match(f.nodes.get('board').innerHTML,/hint-to" data-square="e4"/);
 assert.deepEqual(f.writes,[]);
 f.ui.square('d2');
 assert.doesNotMatch(f.nodes.get('board').innerHTML,/hint-from"/);
});
test('selection and lifecycle cancellation discard stale hints', async () => {
 for (const stop of [ui=>ui.square('d2'),ui=>ui.cancel(),ui=>ui.start()]) {
  const f=fixture(), pending=f.ui.hint();
  stop(f.ui);
  assert.equal(f.cancelled(),true);
  f.finish('e2e4'); await pending;
  assert.doesNotMatch(f.nodes.get('board').innerHTML,/hint-from"/);
  assert.deepEqual(f.writes,[]);
 }
});
test('local black hints use the actual turn and illegal results can be retried', async () => {
 const f=fixture();
 f.ui.square('e2'); f.ui.square('e4');
 let pending=f.ui.hint(); f.finish('d2d4'); await pending;
 assert.doesNotMatch(f.nodes.get('board').innerHTML,/hint-from"/);
 pending=f.ui.hint(); f.finish('e7e5'); await pending;
 assert.match(f.nodes.get('board').innerHTML,/hint-to" data-square="e5"/);
 assert.equal(f.writes.length,1);
});
