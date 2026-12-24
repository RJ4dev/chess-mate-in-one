import test from 'node:test';
import assert from 'node:assert/strict';
import {choosePawnMove, pawnMoves, playPawn, pawnOutcome, loadPawnLevel, savePawnLevel} from '../dist/js/pawn-battle.js';

const quick = {yieldControl: async()=>{}};
const winning = {pieces:{b7:'w',h2:'w',h7:'b'},turn:'w',pass:null};
const vulnerable = {pieces:{b5:'w',h4:'w',a5:'b',g2:'b'},turn:'w',pass:null};
const levels = ['beginner','student','experienced','master'];
const legal = (position, move) => pawnMoves(position).some(m=>m.from+m.to===move);

test('fixed positions distinguish a beginner mistake and tactical defense',async()=>{
 assert.equal(await choosePawnMove(winning,{...quick,level:'student'}),'b7b8');
 for(const level of ['experienced','master'])assert.equal(await choosePawnMove(winning,{...quick,level}),'b7b8');
 const weak = await Promise.all(Array.from({length:20},(_,seed)=>choosePawnMove(winning,{...quick,level:'beginner',seed})));
 assert.ok(weak.every(move=>legal(winning,move)));
 assert.ok(weak.some(move=>move!=='b7b8'));
});

test('profile stores retain separate pawn levels without changing chess preferences',()=>{
 const profile=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)};};
 const a=profile(),b=profile();
 assert.equal(loadPawnLevel(a),'student');
 assert.equal(savePawnLevel(a,'master'),true);
 assert.equal(loadPawnLevel(a),'master');
 assert.equal(loadPawnLevel(b),'student');
 assert.equal(a.getItem('mate-in-one-experience-v1'),undefined);
 assert.equal(savePawnLevel(a,'bad'),false);
});

test('all searches cancel before returning a move',async()=>{
 for(const level of levels){
  let cancelled=false;
  assert.equal(await choosePawnMove(vulnerable,{level,yieldControl:async()=>{cancelled=true;},isCancelled:()=>cancelled}),null);
 }
});

test('experienced avoids an exposed capture and master anticipates a promotion race',async()=>{
 const defense={pieces:{a2:'w',d3:'w',g4:'w',a5:'w',g6:'b',h3:'b',f5:'b',e7:'b'},turn:'w',pass:null};
 const race={pieces:{g6:'w',d2:'w',f3:'w',e3:'b',f5:'b',f7:'b',d6:'b'},turn:'w',pass:null};
 const pick=(p,level)=>choosePawnMove(p,{...quick,level});
 const student=await pick(defense,'student'), experienced=await pick(defense,'experienced');
 const loses=move=>{
  const next=playPawn(defense,move);
  return pawnMoves(next).some(reply=>pawnOutcome(playPawn(next,reply.from+reply.to)).winner==='b');
 };
 // The immediate defense fixture uses a threatened pawn, so compare material exposure.
 const exposed=move=>{
  const next=playPawn(defense,move);
  return pawnMoves(next).some(reply=>reply.capturedSquare===move.slice(2));
 };
 assert.equal(exposed(student),true);
 assert.equal(exposed(experienced),false);
 assert.equal(loses(experienced),false);
 assert.equal(await pick(race,'experienced'),'g6f7');
 assert.equal(await pick(race,'master'),'g6g7');
});

test('seeded color-swapped games are reproducible and every ply is legal',async()=>{
 const initial={pieces:Object.fromEntries([...('abcdefgh')].flatMap(f=>[[f+'2','w'],[f+'7','b']])),turn:'w',pass:null};
 async function tournament(){
  const results=[];
  for(const [a,b] of [['beginner','student'],['student','experienced'],['experienced','master']]){
   for(const colors of [[a,b],[b,a]]){
    let p=initial;const moves=[];
    for(let ply=0;ply<96&&pawnOutcome(p).kind==='playing';ply++){
     const move=await choosePawnMove(p,{...quick,level:colors[p.turn==='w'?0:1],seed:97+ply});
     assert.ok(legal(p,move));
     p=playPawn(p,move);moves.push(move);
    }
    assert.notEqual(pawnOutcome(p).kind,'playing');
    results.push({colors,moves,outcome:pawnOutcome(p)});
   }
  }
  return results;
 }
 const results=await tournament();
 assert.deepEqual(await tournament(),results);
 console.log('Pawn comparison:',results.map(r=>[r.colors.join('/'),r.moves.length,r.outcome.winner||r.outcome.kind]));
});

test('experienced and master prevent an immediate opponent win',async()=>{
 const p={pieces:{a7:'w',b8:'b',h7:'b'},turn:'b',pass:null};
 for(const level of ['experienced','master'])assert.equal(await choosePawnMove(p,{...quick,level}),'b8a7');
});
