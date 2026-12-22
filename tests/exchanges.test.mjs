import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess,uci} from '../dist/js/chess.js';
import {exerciseById,solutions,judgeMove,judgeSquare} from '../dist/js/exercises.js';
import {LESSONS} from '../dist/js/curriculum.js';
import {beginLesson,nextStep,demonstrate,submitAnswer,markHelp,animateAnswer} from '../dist/js/lesson-engine.js';
import {recommendLesson} from '../dist/js/learning-route.js';
import {emptyLearning,createLearningStore,recordLearning} from '../dist/js/learning-progress.js';
import {createLearningSync} from '../dist/js/learning-sync.js';

const expected = {
 'piece-protection':['b3','g6','e4','b6'],
 'reply-capture':['c3d4','g6f5','e2e4','e7e5'],
 'simple-exchange':['a4d4','f6e4','b2e5','h4e4']
};

test('three short lessons use distinct boards, both colours, and a new unprompted final position',()=>{
 const positions=new Set();
 for(const [id,answers] of Object.entries(expected)){
  const lesson=LESSONS.find(l=>l.id===id);
  assert.ok(lesson,id);
  assert.deepEqual(lesson.steps.map(s=>s.stage),['show','guided','practice','independent']);
  const colours=new Set();
  for(const [index,step] of lesson.steps.entries()){
   const exercise=exerciseById(step.exerciseId);
   assert.deepEqual(solutions(exercise),[answers[index]],step.exerciseId);
   assert.ok(!positions.has(exercise.fen.split(' ')[0]),step.exerciseId);
   positions.add(exercise.fen.split(' ')[0]);
   const chess=new Chess(exercise.fen);
   assert.equal(chess.isCheck(),false);
   const otherKing=chess.board().flat().find(p=>p?.type==='k'&&p.color!==chess.turn());
   assert.equal(chess.isAttacked(otherKing.square,chess.turn()),false);
   colours.add(chess.turn());
  }
  assert.equal(colours.size,2);
 }
 const first=LESSONS.filter(l=>!Object.hasOwn(expected,l.id)).map(l=>l.id);
 for(const id of Object.keys(expected)){
  assert.equal(recommendLesson({...emptyLearning(),completed:first}).lessonId,id);
  first.push(id);
 }
});

test('protection examples require a friendly defender or an undefended candidate, not an arbitrary square',()=>{
 const e=exerciseById('protection-rook-w');
 assert.equal(judgeSquare(e,'b3').correct,true);
 assert.equal(judgeSquare(e,'f4').correct,false);
 assert.equal(judgeSquare(e,'a1').correct,false);
 assert.equal(judgeSquare(e,'b9').kind,'illegal');
});

test('a reply capture must retake on the last capture square',()=>{
 const e=exerciseById('reply-rook-w');
 assert.equal(judgeMove(e,'e2e4').correct,true);
 assert.equal(judgeMove(e,'e2e3').kind,'wrong');
 assert.equal(judgeMove(e,'e2d3').kind,'illegal');
});

test('exchange plays a legal same-square recapture and rejects an unrelated legal move',()=>{
 const e=exerciseById('exchange-rook-b');
 assert.equal(judgeMove(e,'h4h3').kind,'wrong');
 const result=judgeMove(e,'h4e4');
 assert.equal(result.move.captured,'r');
 assert.equal(result.reply.captured,'r');
 assert.equal(uci(result.reply),'e2e4');
 const after=new Chess(result.fenAfter);
 assert.equal(after.get('e4').color,'w');
 assert.equal(after.get('h4'),undefined);
});

test('both flights precede credit, and cancelling between flights discards the answer',async()=>{
 const state=beginLesson('simple-exchange');
 const moves=[];
 let committed=false;
 await animateAnswer(state,null,{
  animate:async (move,fen)=>{
   moves.push([uci(move),fen]);
  },
  isCurrent:()=>true,onCommit:()=>{committed=true;}
 });
 assert.deepEqual(moves.map(([move])=>move),['a4d4','d6d4']);
 assert.equal(new Chess(moves[1][1]).get('d4').color,'w');
 assert.equal(committed,true);
 let current=true;
 committed=false;
 await animateAnswer(state,null,{animate:async ()=>{current=false;},isCurrent:()=>current,onCommit:()=>{committed=true;}});
 assert.equal(committed,false);
});

test('independent position credits a clean answer; help and retry stay assisted',()=>{
 let state=beginLesson('piece-protection');
 state=nextStep(demonstrate(state));
 for(const square of ['g6','e4'])state=nextStep(submitAnswer(state,{kind:'square',value:square}));
 const answer={kind:'square',value:'b6'};
 assert.equal(submitAnswer(state,answer).result.assistance,'independent');
 assert.equal(submitAnswer(markHelp(state),answer).result.assistance,'assisted');
 const wrong=submitAnswer(state,{kind:'square',value:'g5'});
 assert.equal(submitAnswer({...wrong,phase:'playing'},answer).result.assistance,'assisted');
});

test('legacy sync sends known facts while exchange facts and the cursor stay local',async()=>{
 const data=new Map();
 const store=createLearningStore({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)});
 const fact={contentVersion:1,eventId:'exercise-test',lessonId:'simple-exchange',exerciseId:'exchange-rook-b',skillId:'simple-exchange',assistance:'independent'};
 const p=recordLearning(emptyLearning(),fact);
 p.achievements['check-rook-w']={assisted:true,independent:false};
 p.resume={lessonId:'simple-exchange',index:3,seed:0};
 store.save(p);
 const sent=[];
 const sync=createLearningSync({getSession:()=>({player:{id:'fixture'},token:'fixture'}),getStore:()=>store,client:{
  async request(path,body){
   if(path==='/capabilities')return {learning:{enabled:true,contentVersion:1,contentGroups:['board-v1','safety-v1']}};
   if(body)sent.push(...body.events);
   return {learning:emptyLearning(),accepted:body?.events.map(e=>e.eventId)};
  }
 }});
 await sync.run();
 assert.deepEqual(sent.map(e=>e.exerciseId),['check-rook-w']);
 assert.deepEqual(store.get().achievements['exchange-rook-b'],{assisted:false,independent:true});
 assert.equal(store.get().resume.index,3);
});

test('resize cancellation aborts either exchange flight and final review keeps the exchanged position',async()=>{
 const state=beginLesson('simple-exchange');
 for(const cancelAt of [1,2]){
  let count=0;
  const result=await animateAnswer(state,null,{
   animate:async ()=>++count!==cancelAt,
   isCurrent:()=>true,onCommit:()=>assert.fail('cancelled exchange was credited')
  });
  assert.equal(result,null);
  assert.equal(count,cancelAt);
 }
 let final=state;
 for(const [index,value] of expected['simple-exchange'].entries()){
  final=nextStep(index?submitAnswer(final,{kind:'move',value}):demonstrate(final));
 }
 assert.equal(final.phase,'finished');
 assert.equal(new Chess(final.result.fenAfter).get('h4'),undefined);
});
