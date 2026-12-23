import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPawnBattle,pawnMoves,playPawn,pawnOutcome,choosePawnMove} from '../dist/js/pawn-battle.js';
const pos=(pieces,turn='w',pass=null)=>({pieces,turn,pass});
const play=(game,...moves)=>{for(const move of moves)assert.equal(game.move(move),true,move);};

test('eight pawns each, White starts, strict turns and blocked doubles',()=>{
 const game=createPawnBattle();
 assert.equal(game.turn(),'w');
 for(const file of 'abcdefgh'){
  assert.equal(game.piece(file+'2').color,'w');
  assert.equal(game.piece(file+'7').color,'b');
 }
 assert.equal(game.move('a7a5'),false);
 assert.equal(game.move('a2b3'),false);
 assert.equal(game.move('h2i3'),false);
 assert.deepEqual(pawnMoves(pos({a2:'w',a3:'b'})),[]);
 assert.deepEqual(pawnMoves(pos({a2:'w',a4:'b'})).map(m=>m.to),['a3']);
 play(game,'a2a4','h7h5');
 assert.equal(game.turn(),'w');
 assert.equal(game.move('a4a6'),false);
});

test('both colours capture on the diagonal, including en passant only immediately',()=>{
 const game=createPawnBattle();
 play(game,'e2e4','h7h6','e4e5','d7d5');
 assert.equal(game.legal('e5').find(m=>m.to==='d6').capturedSquare,'d5');
 play(game,'e5d6');assert.equal(game.piece('d5'),undefined);
 const mirror=createPawnBattle();
 play(mirror,'h2h3','e7e5','h3h4','e5e4','d2d4','e4d3');
 assert.equal(mirror.piece('d4'),undefined);
 const expired=createPawnBattle();
 play(expired,'e2e4','h7h6','e4e5','d7d5','a2a3','h6h5');
 assert.equal(expired.move('e5d6'),false);
 const p=pos({a4:'w',b5:'b',a7:'b'});
 assert.equal(playPawn(p,'a4b5').pieces.b5,'w');
 assert.equal(playPawn(p,'a4a7'),null);
});

test('promotion rank and last capture win ahead of stalemate, with no moves after finish',()=>{
 for(const [p,move,winner] of [
  [pos({a7:'w',a2:'b'}),'a7a8','w'],
  [pos({a7:'w',a2:'b'},'b'),'a2a1','b'],
  [pos({a4:'w',b5:'b'}),'a4b5','w'],
  [pos({a4:'w',b5:'b'},'b'),'b5a4','b']
 ]){
  const next=playPawn(p,move);
  assert.equal(pawnOutcome(next).winner,winner);
  assert.equal(playPawn(next,'a2a1'),null);
 }
 assert.equal(pawnOutcome(pos({a4:'w',a5:'b'})).kind,'draw');
});

test('saved history restores exactly, corrupt history falls back to initial setup',()=>{
 const a=createPawnBattle();
 play(a,'e2e4','h7h6','e4e5','d7d5');
 const b=createPawnBattle(a.snapshot());
 assert.equal(b.restored,true);
 assert.deepEqual(b.snapshot(),a.snapshot());
 assert.equal(b.move('e5d6'),true);
 const broken=createPawnBattle({version:1,moves:['a2a4','a4a5']});
 assert.equal(broken.restored,false);
 assert.deepEqual(broken.snapshot().moves,[]);
});

test('deterministic opponent wins immediately, prevents a one-move loss when possible, and respects cancellation',async()=>{
 const options={yieldControl:async()=>{}};
 assert.equal(await choosePawnMove(pos({a7:'w',h2:'b'},'b'),options),'h2h1');
 const danger=pos({a7:'w',b8:'b',h7:'b'},'b');
 assert.equal(await choosePawnMove(danger,options),'b8a7');
 const game=createPawnBattle();
 const move=await choosePawnMove(game.position(),options);
 assert.equal(move,await choosePawnMove(game.position(),options));
 assert.equal(game.move(move),true);
 assert.equal(await choosePawnMove(game.position(),{...options,isCancelled:()=>true}),null);
 let cancelled=false;
 assert.equal(await choosePawnMove(game.position(),{yieldControl:async()=>{cancelled=true;},isCancelled:()=>cancelled}),null);
});
