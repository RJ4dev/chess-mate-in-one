import {SETUP_EXERCISE,INITIAL_SETUP,createSetup,setupOptions,placeSetup,setupPieces} from '../dist/js/setup-challenge.js';
import assert from 'node:assert/strict';
import {Chess,uci} from '../dist/js/chess.js';
import {EXERCISES,judgeMove,judgeSquare} from '../dist/js/exercises.js';
import {LESSONS,WORLDS,BEGINNER_TOPICS} from '../dist/js/curriculum.js';
const ids=new Set();
for(const e of EXERCISES){
 assert(!ids.has(e.id),`Duplicate ${e.id}`);ids.add(e.id);
 if(e.positionKind==='setupStudy'){
  assert.equal(e,SETUP_EXERCISE);assert.equal(e.goal,'assemblePosition');assert.equal(e.syncGroup,'setup-v1');assert.equal(e.fen,undefined);
  let s=createSetup(123);for(let i=0;i<32;i++)s=placeSetup(s,setupOptions(s).at(-1));
  const expected=Object.fromEntries(new Chess().board().flat().filter(Boolean).map(p=>[p.square,p.color==='w'?p.type.toUpperCase():p.type]));
  assert.deepEqual(INITIAL_SETUP,expected);assert.deepEqual(setupPieces(s),expected);assert.equal(s.assisted,false);continue;
 }
 if(e.positionKind==='boardStudy'){
  assert(['square','placePiece'].includes(e.goal));assert.equal(e.fen,undefined);assert.equal(e.syncGroup,'board-v1');assert(e.answers.length>0);
  for(const [sq,piece] of Object.entries(e.pieces)){assert(/^[a-h][1-8]$/.test(sq));assert(/^[prnbqkPRNBQK]$/.test(piece));}
  for(const square of e.answers){assert(/^[a-h][1-8]$/.test(square));assert.equal(judgeSquare(e,square).correct,true);}
  if(e.goal==='placePiece'){assert.equal(e.answers.length,1);assert(Object.keys(e.pieces).length<=31);assert(/^[prnbqkPRNBQK]$/.test(e.placePiece));assert(!e.pieces[e.answers[0]]);}
  assert(e.prompt&&e.hint&&e.explanation);continue;
 }
 assert.equal(e.positionKind,'legalChess');
 if(e.goal==='move'){assert(/^[a-h][1-8]$/.test(e.targetSquare),e.id);assert(['p','n','b','r','q','k'].includes(e.requiredPiece),e.id);assert(['beginner-v1','special-v1'].includes(e.syncGroup),e.id);}
 const c=new Chess(e.fen),turn=c.turn(),kings=c.board().flat().filter(p=>p?.type==='k');
 assert.equal(kings.length,2,e.id);
 const other=kings.find(p=>p.color!==turn);
 assert(!c.isAttacked(other.square,turn),`Nonmoving king already in check: ${e.id}`);
 assert.equal(c.isCheck(),e.goal==='save',`Wrong initial check status: ${e.id}`);
 if(e.goal==='savePiece'){
  assert.equal(e.syncGroup,'safety-v1');assert.equal(c.get(e.threatenedSquare)?.color,turn);assert.notEqual(c.get(e.threatenedSquare).type,'k');
  assert(c.isAttacked(e.threatenedSquare,turn==='w'?'b':'w'),`No threat: ${e.id}`);
 }
 if(e.syncGroup==='exchange-v1'){
  if(e.goal==='identifyProtection'){
   assert.equal(new Set(e.candidates).size,2,e.id);
   for(const sq of e.candidates)assert.equal(c.get(sq)?.color,turn,e.id);
   assert.equal(e.candidates.filter(sq=>c.isAttacked(sq,turn)===e.protectedPiece).length,1,e.id);
   for(const sq of e.candidates)assert.equal(judgeSquare(e,sq).correct,c.isAttacked(sq,turn)===e.protectedPiece,e.id);
   continue;
  }
  if(e.goal==='replyCapture'){
   const previous=new Chess(e.previousFen);
   const move=previous.move({from:e.previousMove.from,to:e.previousMove.to});
   assert(move.captured,e.id);assert.equal(previous.fen(),e.fen,e.id);
  }else{
   assert.equal(e.goal,'simpleExchange',e.id);
   const line=new Chess(e.fen);
   const [first,reply]=e.moves.map(value=>line.move({from:value.slice(0,2),to:value.slice(2,4)}));
   assert(first.captured&&reply.captured,e.id);
   assert.equal(first.piece,first.captured,e.id);
   assert.equal(reply.to,first.to,e.id);
   assert.equal(reply.captured,first.piece,e.id);
  }
 }
 let correct=0;
 for(const move of c.moves({verbose:true})){
  c.move(move);const expected=e.goal==='savePiece'?!c.isAttacked(move.from===e.threatenedSquare?move.to:e.threatenedSquare,c.turn()):e.goal==='replyCapture'?!!move.captured&&move.to===e.previousMove.to:e.goal==='simpleExchange'?!!move.captured&&uci(move)===e.moves[0]:e.goal==='move'?move.to===e.targetSquare&&(!e.requiredPiece||move.piece===e.requiredPiece)&&(!e.requireCapture||!!move.captured):e.goal==='save'||(e.goal==='check'?c.isCheck():c.isCheckmate());c.undo();
  assert.equal(judgeMove(e,uci(move)).correct,expected,`${e.id} ${uci(move)}`);if(expected)correct++;
 }
 assert(correct>0,`No solution: ${e.id}`);
 if(e.familyId==='double')assert(c.moves({verbose:true}).every(m=>m.piece==='k'),e.id);
}
for(const goal of ['check','save']){
 const pool=EXERCISES.filter(e=>e.goal===goal);assert.equal(pool.length,12);
 assert(new Set(pool.map(e=>e.familyId)).size>=3);
 assert.equal(pool.filter(e=>new Chess(e.fen).turn()==='w').length,6);
}
for(const l of LESSONS){assert(l.id==='board-assemble'?l.steps.length===1&&l.steps[0].stage==='independent':l.steps.length>=3&&l.steps.length<=5);for(const s of l.steps)assert(ids.has(s.exerciseId),`${l.id}: missing ${s.exerciseId}`);}
for(const topic of BEGINNER_TOPICS){
 const pool=EXERCISES.filter(e=>e.topicId===topic.id);assert.equal(pool.length,8,topic.id);
 assert.equal(new Set(pool.map(e=>e.fen+' '+e.targetSquare)).size,8,topic.id);
 assert(pool.some(e=>new Chess(e.fen).turn()==='w')&&pool.some(e=>new Chess(e.fen).turn()==='b'),topic.id);
 assert.equal(topic.lessonIds.length,2,topic.id);for(const id of topic.lessonIds){const l=LESSONS.find(l=>l.id===id);assert.equal(l.steps.length,4,id);assert(l.introduction&&l.hint&&l.taskTitle,id);assert.equal(l.textOnly,true,id);}
}
for(const w of WORLDS)for(const id of w.lessonIds)assert(LESSONS.some(l=>l.id===id));
console.log(`Validated ${EXERCISES.length} exercises, all legal answers, both colours, ${LESSONS.length} lessons.`);
