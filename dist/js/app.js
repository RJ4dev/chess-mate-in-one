import {createPawnBattle,choosePawnMove,suggestPawnMove,loadPawnLevel,savePawnLevel} from './pawn-battle.js';
import {parentProgress} from './parent-progress.js';
import {learningBadges} from './learning-badges.js';
import {createFamilyStore} from './family.js';
import {recommendLesson} from './learning-route.js';
import {chooseComputerMove,COMPUTER_LEVELS} from './computer.js';
import {createLocalPartyUI} from './local-party-ui.js';
import {Chess,evaluateMove} from './chess.js';
import {PUZZLES} from './puzzles.js';
import {createRound,submitMove,retryPuzzle,useHint,nextPuzzle,choosePuzzles,ActiveClock,createRoundId,canResumeClock} from './game.js';
import {loadProgress,saveProgress,recordResult} from './progress.js';
import {pieceSvg,pieceNames,icon} from './pieces.js';
import {wrongMoveCopy,finishedRoundView} from './messages.js';

import {kingGuide} from './king-guide.js';
import {createAnimations} from './animations.js';
import {RANKING_API} from './config.js';
import {createRankingClient,playerStorage,readSession,createRequestGate} from './ranking-client.js';
import {fitGameBoard} from './viewport.js';
import {loadExperience,saveExperience,createSounds,APPEARANCES,COMPANIONS} from './experience.js';
import {createLearningUI} from './learning-ui.js';
import {LESSONS,WORLDS,BEGINNER_WORLDS,lessonById} from './curriculum.js';
import {createLearningStore} from './learning-progress.js';
import {createLearningSync} from './learning-sync.js';
import {createCoachAudio,voiceAssetBase} from './coach-audio.js';
import {VOICE_CLIPS} from './voice-pack.js';

const $=id=>document.getElementById(id);
let storage;try{storage=window.localStorage;}catch{storage=null;}
const experience=loadExperience(storage),sounds=createSounds();
const appScript=[...document.querySelectorAll('script[type="module"][src]')].find(script=>new URL(script.src).pathname.endsWith('/js/app.js'));
const coach=createCoachAudio({clips:VOICE_CLIPS,assetBase:voiceAssetBase(document.URL,appScript?.src)});
let effectTimer,busy=false,actionEpoch=0,defenseTimer,modalReturnTarget;
const animations=createAnimations({enabled:()=>experience.effects,reduced:()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches,motionEnabled:()=>experience.moveAnimation,speed:()=>experience.moveSpeed});
function cancelAction(){coach.cancel();actionEpoch++;busy=false;clearTimeout(defenseTimer);animations.cancel();learning.cancel();localParty?.cancel();computerParty?.cancel();pawnParties[mode]?.cancel();document.querySelector('.pocket-score')?.classList.remove('score-target');if(typeof state!=='undefined')$('round-score').textContent=String(state.score);if(typeof mode!=='undefined'&&canResumeClock({mode,phase:state.phase,paused,modalOpen:overlayOpen(),hidden:document.hidden}))clock.start();}
const profileGate=createRequestGate();
let session=readSession(storage);
let scopedStorage=playerStorage(storage,session?.player.id);
let pawnLevel=loadPawnLevel(scopedStorage);
const ranking=createRankingClient({base:RANKING_API,token:()=>session?.token||''});
function readPending(id){try{const a=JSON.parse(storage?.getItem('mate-pending:'+id)||'[]');return Array.isArray(a)?a.filter(x=>typeof x.roundId==='string'&&Number.isInteger(x.score)).slice(0,100):[];}catch{return [];}}
let sending=false;
async function flushScores(){
 if(sending||!session||!ranking.configured)return;
 sending=true;const id=session.player.id;
 try{for(const item of readPending(id)){if(session?.player.id!==id)break;const r=await ranking.request('/results',item);const rest=readPending(id).filter(x=>x.roundId!==item.roundId);storage.setItem('mate-pending:'+id,JSON.stringify(rest));if(session?.player.id===id){session.player=r.player;try{storage?.setItem('mate-player-session',JSON.stringify(session));}catch{}$('total-stars').textContent=String(session.player.stars);}}}catch{toast('Общий рейтинг обновится позже. Очки остаются на устройстве.');}finally{sending=false;}
}
function queueScore(){
 if(!session||state.training||!state.answers.length)return;
 try{const id=session.player.id,a=readPending(id),item={roundId,score:state.score},found=a.find(x=>x.roundId===roundId);if(found){found.score=item.score;}else{if(a.length>=100){toast('Очередь рейтинга заполнена. Подключись к серверу перед следующей игрой.');return;}a.push(item);}storage.setItem('mate-pending:'+id,JSON.stringify(a));}catch{toast('Не удалось сохранить отправку в рейтинг. Личные очки сохранены отдельно.');}
}

function tone(kind){if(experience.sound&&!document.hidden)sounds.play(kind);}
function updateComputerDescription(){const label=$('computer-description');if(label)label.textContent=COMPUTER_LEVELS.find(l=>l.id===experience.computerLevel).name+' · ты играешь белыми';}
function applyExperience(){
 document.body.classList.toggle('simple-ui',!experience.detailed);document.body.classList.toggle('effects-off',!experience.effects);
 const appearance=APPEARANCES.find(a=>a.id===experience.appearance),companion=COMPANIONS.find(c=>c.id===experience.companion);
 document.body.dataset.appearance=appearance.id;
 for(const [variable,value] of Object.entries({'--paper':appearance.paper,'--board-light':appearance.light,'--board-dark':appearance.dark,'--board-frame':appearance.frame,'--green':appearance.green,'--green-dark':appearance.greenDark}))document.body.style.setProperty(variable,value);
 $('computer-level').value=mode==='pawn-computer'?pawnLevel:experience.computerLevel;updateComputerDescription();
 $('move-speed').value=String(experience.moveSpeed);$('move-animation-button').textContent='Движение фигур: '+(experience.moveAnimation?'вкл':'выкл');$('move-animation-button').setAttribute('aria-pressed',String(experience.moveAnimation));
 $('appearance-choice').value=appearance.id;$('companion-choice').value=companion.id;
 $('home-companion-icon').innerHTML=pieceSvg(companion.piece,'w');$('home-companion-name').textContent=companion.name;
 $('companion-preview').innerHTML=pieceSvg(companion.piece,'w');$('companion-preview-name').textContent=companion.name;
 $('guide-avatar').innerHTML=pieceSvg(companion.piece,'w');
 $('view-button').textContent='Подробно: '+(experience.detailed?'вкл':'выкл');$('view-button').setAttribute('aria-pressed',String(experience.detailed));
 for(const [id,key,label] of [['sound-button','sound','Звук'],['effects-button','effects','Эффекты']]){
  $(id).textContent=label+': '+(experience[key]?'вкл':'выкл');$(id).setAttribute('aria-pressed',String(experience[key]));
 }
}
function effect(kind){
 if(!experience.effects||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const frame=document.querySelector('.board-frame');frame.classList.remove('happy-board','try-board');
 requestAnimationFrame(()=>{if(experience.effects)frame.classList.add(kind==='mate'?'happy-board':'try-board');});
 if(kind==='mate'){
  clearTimeout(effectTimer);$('celebration').innerHTML=Array.from({length:18},(_,i)=>`<span style="--x:${(i*37)%100}vw;--drift:${(i%2?1:-1)*(20+i*4)}px;--delay:${i%5*.06}s;--spin:${i*39}deg">${i%3?'✦':'★'}</span>`).join('');
  effectTimer=setTimeout(()=>$('celebration').replaceChildren(),1700);
 }
}
let progress=loadProgress(scopedStorage),mode='ready',lessonIndex=-1,selected=null,focusSquare='a1',paused=false,defenseShown=false;
let roundId=createRoundId(),state=createRound(pick()),toastTimer,lastSaveSucceeded=true,solutionView=null;
const clock=new ActiveClock();
const learningStores=new Map();
function learningStore(){const id=session?.player.id||'';if(!learningStores.has(id))learningStores.set(id,createLearningStore(scopedStorage));return learningStores.get(id);}
let familyActive=false,miniGameActive=false;
const miniGameStores=new Map();
function courseProgress(){
 const progress=learningStore().get();
 return progress.resume?.lessonId.startsWith('mini-')?{...progress,resume:null}:progress;
}
function miniGameStore(){
 const id=session?.player.id||'';
 if(!miniGameStores.has(id)){
  const storage=scopedStorage;
  const store=createLearningStore({
   getItem:key=>storage.getItem('mini-game:'+key),
   setItem:(key,value)=>storage.setItem('mini-game:'+key,value)
  });
  const legacy=learningStore().get().resume;
  let hasSavedMiniGame=true;
  try{hasSavedMiniGame=storage.getItem('mini-game:mate-learning-v1')!=null;}catch{}
  if(!hasSavedMiniGame&&legacy?.lessonId.startsWith('mini-')){
   store.save({...store.get(),resume:legacy});
  }
  miniGameStores.set(id,store);
 }
 return miniGameStores.get(id);
}
const familyStores=new Map();
function familyStore(){const id=session?.player.id||'';if(!familyStores.has(id))familyStores.set(id,createFamilyStore(scopedStorage));return familyStores.get(id);}
let learningSync;
const suggestChess=(fen,options)=>chooseComputerMove(fen,{...options,level:'master'});
const localParty=createLocalPartyUI({doc:document,getStorage:()=>scopedStorage,suggest:suggestChess,isCurrent:()=>mode==='local',blocked:()=>mode!=='local'||overlayOpen()||document.hidden,paused:()=>paused,toast,animations});
const computerParty=createLocalPartyUI({doc:document,getStorage:()=>scopedStorage,suggest:suggestChess,isCurrent:()=>mode==='computer',blocked:()=>mode!=='computer'||overlayOpen()||document.hidden,paused:()=>paused,toast,opponent:(fen,options)=>chooseComputerMove(fen,{...options,level:experience.computerLevel}),opponentName:()=>COMPUTER_LEVELS.find(l=>l.id===experience.computerLevel).name,storageKey:'mate-computer-party-v1',animations});
const pawnParties=Object.fromEntries(['pawn-computer','pawn-local'].map(id=>[id,createLocalPartyUI({
 doc:document,getStorage:()=>scopedStorage,isCurrent:()=>mode===id,
 blocked:()=>mode!==id||overlayOpen()||document.hidden,paused:()=>paused,toast,animations,
 opponent:id==='pawn-computer'?(position,options)=>choosePawnMove(position,{...options,level:pawnLevel,seed:Object.keys(position.pieces).sort().reduce((n,s)=>Math.imul(n,31)^s.charCodeAt(0)^s.charCodeAt(1),0)}):null,
 suggest:suggestPawnMove,opponentName:()=>COMPUTER_LEVELS.find(l=>l.id===pawnLevel).name,createGame:createPawnBattle,pawnBattle:true,
 storageKey:`mate-${id}-v1`
})]));
function startPawnBattle(id){
 cancelAction();clock.pause();closeMenu(false);closeModal();leaveHome();
 mode=id;paused=false;
 if(id==='pawn-computer'){$('computer-level').value=pawnLevel;$('computer-level').hidden=false;}
 document.body.classList.add('is-learning','is-pawn-battle');
 pawnParties[id].start();updateProfile();
}
const learning=createLearningUI({doc:document,store:()=>familyActive?familyStore():miniGameActive?miniGameStore():learningStore(),animations,blocked:()=>mode!=='learn'||overlayOpen()||document.hidden,paused:()=>paused,toast,tone,home:()=>showHome(miniGameActive?'practice':undefined),narrate:text=>coach.say(text),voiceEnabled:()=>coach.enabled,isCurrent:()=>mode==='learn',collaborative:()=>familyActive,confirmSetupRestart,onProgress:()=>{if(!familyActive&&!miniGameActive)void learningSync?.run();}});
learningSync=createLearningSync({getSession:()=>session,getStore:learningStore,client:ranking,onChange:()=>updateLearningStatus(),onMerged:()=>{learning.refreshProgress();if(mode==='home')renderHome();}});
let homeView='modes';
const originalModeCards=$('mode-cards').innerHTML;
function updateProfile(){
 $('player-button').textContent=session?.player.name||'Гость';$('player-button').title='Сменить игрока: '+(session?.player.name||'Гость');
 $('total-stars').textContent=session?session.player.stars:progress.stars;
}
function showHome(view='modes'){
 cancelAction();clock.pause();if(mode==='play'&&state.answers.length)settle();
 familyActive=false;miniGameActive=false;
 closeMenu(false);if($('modal').open)closeModal();
 $('repeat-voice').hidden=true;mode='home';$('computer-level').hidden=true;homeView=view;paused=false;document.body.classList.add('is-home');document.body.classList.remove('is-learning','is-pawn-battle');$('mode-home').hidden=false;
 if(learningStore().get().resume?.lessonId.startsWith('mini-'))miniGameStore();
 renderHome();$('mode-home').scrollTop=0;updateProfile();$('mode-title').focus({preventScroll:true});
}
function renderHome(){
 const p=courseProgress(),cards=$('mode-cards'),suggestion=recommendLesson(p);
 $('learning-next').hidden=!['lessons','quest'].includes(homeView);
 const nextLesson=lessonById(suggestion.lessonId,suggestion.resume?.seed);
 $('learning-next-button').textContent=(suggestion.kind==='continue'?'Продолжим: ':suggestion.kind==='review'?'Повторим: ':'Попробуем: ')+nextLesson.title;
 $('learning-next-reason').textContent=({continue:'Продолжи с сохранённого шага на этом устройстве.',practice:'Продолжим практику: здесь другие позиции той же темы.',next:'Короткое занятие без спешки. Остальные главы тоже доступны.',review:'Все главы отмечены пройденными. Можно спокойно повторить знакомую тему.'})[suggestion.kind];
 $('learning-next-button').onclick=()=>{const next=recommendLesson(courseProgress());startLearning(next.lessonId,next.resume);};
 $('mode-home').dataset.view=homeView;
 $('mode-title').textContent=homeView==='quest'?'Карта приключения':homeView==='lessons'?'Учимся шахматам':homeView==='chess'?'Играть в шахматы':homeView==='practice'?'Мини-игры':'Во что сыграем?';
 $('home-copy').textContent=homeView==='lessons'?'Начни с доски или выбери уже знакомую тему':homeView==='quest'?'Любую главу можно повторить':'Короткие задания без спешки';
 $('home-back').hidden=homeView==='modes';
 $('continue-learning').hidden=!p.resume||['chess','practice'].includes(homeView);
 if(p.resume)$('continue-learning').textContent='Продолжить: '+lessonById(p.resume.lessonId,p.resume.seed).title;
 updateLearningStatus();
 if(homeView==='modes'){
  cards.innerHTML=originalModeCards;
  $('choose-learning').onclick=()=>showHome('lessons');
  $('choose-chess').onclick=()=>showHome('chess');
  $('choose-practice').onclick=()=>showHome('practice');
 }else if(homeView==='chess'){
  cards.replaceChildren($('chess-cards').content.cloneNode(true));
  updateComputerDescription();
  $('choose-computer').onclick=()=>{cancelAction();clock.pause();closeMenu(false);closeModal();leaveHome();mode='computer';$('computer-level').value=experience.computerLevel;$('computer-level').hidden=false;paused=false;document.body.classList.add('is-learning');computerParty.start();updateProfile();};
  $('choose-local').onclick=()=>{cancelAction();clock.pause();closeMenu(false);closeModal();leaveHome();mode='local';paused=false;document.body.classList.add('is-learning');localParty.start();updateProfile();};
 }else if(homeView==='practice'){
  cards.replaceChildren($('mini-game-cards').content.cloneNode(true));
  $('choose-mate').onclick=()=>{leaveHome();newRound();};
  for(const button of cards.querySelectorAll('[data-pawn-mode]'))button.onclick=()=>startPawnBattle(button.dataset.pawnMode);
  for(const button of cards.querySelectorAll('[data-mini-game]')){
   button.onclick=()=>{
    const id=button.dataset.miniGame,resume=miniGameStore().get().resume;
    startLearning(id,resume?.lessonId===id?resume:undefined,false,true);
   };
  }
 }else{
  const groups=homeView==='quest'?[...BEGINNER_WORLDS,...WORLDS]:[...BEGINNER_WORLDS,{title:'Уже знаю ходы фигур',lessonIds:LESSONS.filter(l=>!l.textOnly).map(l=>l.id)}];
  cards.innerHTML=groups.map(w=>`<div class="world-group"><h2>${w.title}</h2>${w.lessonIds.map(id=>{const l=lessonById(id);return `<button class="mode-card" data-lesson="${id}"><span class="mode-symbol" aria-hidden="true">${p.completed.includes(id)?'✓':'♙'}</span><span><strong>${l.title}</strong><small>${p.completed.includes(id)?'Занятие пройдено · можно повторить':(l.id==='board-assemble'?'32 фигуры · можно продолжить позже':l.steps.length+' шага · '+(l.textOnly?'текстовые подсказки':'без потери сердечек'))}</small></span><span aria-hidden="true">→</span></button>`;}).join('')}</div>`).join('');
  if(homeView==='lessons'){
   cards.prepend($('learning-cards').content.cloneNode(true));
   $('choose-quest').onclick=()=>showHome('quest');
   $('choose-family').onclick=showFamily;
  }
 }
 cards.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>startLearning(b.dataset.lesson));
}
function updateLearningStatus(){
 $('learning-status').textContent=!learningStore().durable?'Браузер не сохраняет продолжение после закрытия страницы.':learningSync?.status==='synced-all'?'Ходы фигур, шах, защита и мат синхронизированы. Ориентация доски, расстановка, спасение фигур, особые ходы, размены и продолжение — на этом устройстве.':learningSync?.status==='synced'?'Шах, защита и мат синхронизированы. Ходы фигур, ориентация доски, расстановка, спасение фигур, особые ходы, размены и продолжение — на этом устройстве.':learningSync?.status==='syncing'?'Сверяем учебные достижения…':session?'Учебный прогресс на этом устройстве. Серверная синхронизация пока недоступна.':'Гость: учебный прогресс хранится на этом устройстве. Можно играть без регистрации.';
}
function leaveHome(){$('computer-level').hidden=true;$('mode-home').hidden=true;document.body.classList.remove('is-home');document.body.classList.remove('is-learning','is-board-study','is-exchange-lesson','is-pawn-battle');}
function confirmSetupRestart(restart,cancel=closeModal){
 modal('<h2 class="modal-title" id="modal-title">Начать заново?</h2><p class="modal-copy">Незавершённая сборка будет сброшена. Пройденные занятия и достижения сохранятся.</p><button class="primary-button" id="setup-reset-confirm">Сбросить и начать заново</button><button class="secondary-button" id="setup-reset-cancel">Отмена</button>');
 $('setup-reset-confirm').onclick=()=>{closeModal();restart();};$('setup-reset-cancel').onclick=cancel;
}
function chooseSetupAttempt(){
 const owner=learningStore(),resume=owner.get().resume;
 if(resume?.lessonId!=='board-assemble'){showHome('lessons');return;}
 modal(`<h2 class="modal-title" id="modal-title">Собери всю доску</h2><p class="modal-copy">Есть незавершённая сборка на этом устройстве${resume.setup.assisted?' — с помощью':''}.</p><button class="primary-button" id="setup-continue">Продолжить — ${resume.setup.squares.length} из 32</button><button class="secondary-button" id="setup-new">Начать заново</button><button class="secondary-button" id="setup-home">На главную</button>`);
 $('setup-continue').onclick=()=>{if(owner!==learningStore())return;const current=owner.get().resume;if(current?.lessonId==='board-assemble')startLearning('board-assemble',current);else showHome('lessons');};
 $('setup-new').onclick=()=>confirmSetupRestart(()=>{if(owner===learningStore())startLearning('board-assemble',false);},()=>{if(owner===learningStore())chooseSetupAttempt();else showHome();});
 $('setup-home').onclick=()=>showHome();
}
function startLearning(id,resume,shared=false,miniGame=false){if(id==='board-assemble'&&resume===undefined&&!shared&&learningStore().get().resume?.lessonId===id){chooseSetupAttempt();return;}cancelAction();clock.pause();if(mode==='play'&&state.answers.length)settle();closeMenu(false);closeModal();familyActive=shared;miniGameActive=miniGame;leaveHome();mode='learn';paused=false;document.body.classList.add('is-learning');learning.start(id,resume);updateProfile();}
$('home-back').onclick=()=>showHome(homeView==='quest'?'lessons':undefined);$('continue-learning').onclick=()=>{const resume=courseProgress().resume;if(resume)startLearning(resume.lessonId,resume);};
const lessons=[
 {id:'lesson-check',fen:'k7/8/2K5/8/8/8/8/1R6 w - - 0 1',mateMovesUci:['b1a1'],motif:'rook',title:'Сначала — шах',text:'Нажми на ладью b1, затем на клетку a1.',after:'Шах! Но ещё не мат.',why:'Король может уйти на b8. Посмотри на его защиту.'},
 {id:'lesson-mate',fen:'k7/2K5/8/8/8/8/8/1R6 w - - 0 1',mateMovesUci:['b1a1'],motif:'rook',title:'Теперь — мат!',text:'Наш король стал ближе. Снова передвинь ладью с b1 на a1.',after:'Получилось! Это мат.',why:'Ладья дала шах. Наш король закрыл выходы. Чёрному королю не спастись!'},
 {id:'lesson-stalemate',fen:'7k/5K2/8/6Q1/8/8/8/8 w - - 0 1',mateMovesUci:['g5g6'],motif:'queen',title:'А это будет пат',text:'Подними ферзя с g5 на g6. Посмотрим, что случится.',after:'Это пат. Мата нет.',why:'Ходов нет, но и шаха нет. Для победы нам нужен именно шах и ни одного спасения.'}
];
const badges=[
 {id:'first-mate',name:'Первый мат',description:'Найди свой первый мат',icon:'star'},
 {id:'five-mates',name:'Пять открытий',description:'Реши 5 разных задач',icon:'check'},
 {id:'two-friends',name:'Дружба фигур',description:'Поставь мат ладьёй и ферзём',icon:'heart'}
];
const motifNames={rook:'Ладья и король',queen:'Ферзь и король',bishop:'Помощь слона',knight:'Помощь коня','queen-pawn':'Ферзь и пешка'};
function pick(){const pool=progress?.solved.length>=10?PUZZLES:PUZZLES.filter(p=>['rook','queen'].includes(p.motif));return choosePuzzles(pool,progress?.solved||[]);}
function current(){return state.puzzles[state.index];}
function scrollGame(){}
function overlayOpen(){return $('modal').open||!$('main-menu').hidden;}
function active(){return !busy&&mode!=='ready'&&state.phase==='playing'&&!paused&&!overlayOpen();}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3000);}
function settle(){if(mode!=='play'||state.training)return;progress=recordResult(progress,roundId,state.score,state.answers);lastSaveSucceeded=saveProgress(scopedStorage,progress);if(!lastSaveSucceeded)toast('Игра работает, но браузер не сохраняет награды.');queueScore();void flushScores();}
function newRound(training=false){
 cancelAction();
 leaveHome();
 if(mode==='play'&&state.answers.length)settle();
 void flushScores();
 lessonIndex=-1;mode='play';state=createRound(pick(),{training});roundId=createRoundId();selected=null;paused=false;defenseShown=false;solutionView=null;clock.reset();clock.start();render();scrollGame();
}
function startReady(){mode='play';clock.reset();clock.start();render();scrollGame();}
function startLesson(index=0){
 cancelAction();
 leaveHome();
 if(mode==='play'&&state.answers.length)settle();
 lessonIndex=index;mode='lesson';state=createRound([lessons[index]],{training:true});selected=null;paused=false;defenseShown=false;solutionView=null;clock.reset();render();scrollGame();
}
function boardFen(){
 if(solutionView)return solutionView.fenAfter;
 const f=state.feedback;
 if(f&&(state.phase==='review'||state.phase==='feedback'||state.phase==='finished'))return defenseShown&&f.fenDefense?f.fenDefense:f.fenAfter||current().fen;
 return current().fen;
}
function renderBoard(){
 const restore=document.activeElement?.dataset.square;
 const chess=new Chess(boardFen());
 const legal=selected&&active()?new Chess(current().fen).moves({square:selected,verbose:true}).map(m=>m.to):[];
 const f=state.feedback;const guide=f&&!defenseShown?kingGuide(boardFen()):null;const crosses=guide&&['mate','stalemate'].includes(guide.kind)?new Set(guide.blocked):new Set();
 const highlighted=solutionView?.move||(f?(defenseShown&&f.defense?f.defense:f.move):null);
 let html='';
 for(let rank=8;rank>=1;rank--)for(let file=0;file<8;file++){
  const square=String.fromCharCode(97+file)+rank,piece=chess.get(square);
  const dark=(file+rank)%2===1;
  const feminine=piece&&['r','p'].includes(piece.type);
  const name=piece?`${piece.color==='w'?(feminine?'белая':'белый'):(feminine?'чёрная':'чёрный')} ${pieceNames[piece.type]}`:'пустая клетка';
  const classes=['square',dark?'dark':'',piece?'has-piece':'',selected===square?'selected':'',legal.includes(square)?'target':'',highlighted?.from===square?'last-move last-from':highlighted?.to===square?'last-move last-to':'',piece?.type==='k'&&piece.color===chess.turn()&&chess.isCheck()?'king-check':''].filter(Boolean).join(' ');
  html+=`<button class="${classes}" data-square="${square}" aria-label="${square}, ${name}" aria-pressed="${selected===square}" tabindex="${focusSquare===square?0:-1}">${piece?pieceSvg(piece.type,piece.color):''}${crosses.has(square)?'<span class="blocked-cross" aria-hidden="true">×</span>':''}${file===0?`<span class="coordinate rank-label">${rank}</span>`:''}${rank===1?`<span class="coordinate file-label">${String.fromCharCode(97+file)}</span>`:''}</button>`;
 }
 $('board').innerHTML=html;$('board').classList.toggle('paused-board',paused);
 if(restore)$('board').querySelector(`[data-square="${restore}"]`)?.focus({preventScroll:true});
}
function renderBadges(){
 const list=badges.map(b=>`<div class="badge-item ${progress.badges.includes(b.id)?'unlocked':''}"><span class="badge-medal">${icon(b.icon)}</span><span>${b.name}<br><small>${progress.badges.includes(b.id)?'Уже в коллекции':'Ещё впереди'}</small></span></div>`).join('');
 $('badge-row').innerHTML=list;
}
function render(){
 updateProfile();
 if(mode==='home'){renderHome();return;}
 if(mode==='learn'){learning.render();return;}
 if(mode==='local'){localParty.render();return;}
 if(pawnParties[mode]){pawnParties[mode].render();return;}
 if(mode==='computer'){computerParty.render();return;}
 $('repeat-voice').hidden=true;
 $('hint-button').hidden=false;$('training-button').hidden=mode==='lesson';$('solution-button').textContent='Посмотреть решение';$('primary-button').disabled=false;
 document.body.classList.toggle('is-ready',mode==='ready');
 document.body.dataset.phase=mode==='lesson'?'lesson':state.phase;
 renderBoard();renderBadges();
 const lesson=mode==='lesson',p=current(),feedback=state.feedback;
 $('player-button').textContent=(session?.player.name||'Гость');$('player-button').title='Сменить игрока: '+(session?.player.name||'Гость');
 $('total-stars').textContent=session?session.player.stars:progress.stars;
 $('round-score').textContent=state.score;
 $('board-label').textContent=paused?'Пауза':state.phase==='review'&&feedback?.kind==='mate'?'Мат!':defenseShown?'Защита короля':'Ход белых';
 $('motif').textContent=motifNames[p.motif]||'Мат в один';
 $('round-label').textContent=lesson?`УЧИМСЯ ВМЕСТЕ · ${lessonIndex+1} ИЗ 3`:state.training?'СВОБОДНАЯ ТРЕНИРОВКА':mode==='ready'?'ТВОЁ ПРИКЛЮЧЕНИЕ':`ЗАДАЧА ${state.index+1} ИЗ ${state.puzzles.length}`;
 $('steps').innerHTML=Array.from({length:lesson?3:state.puzzles.length},(_,i)=>`<span class="step ${i<(lesson?lessonIndex:state.index)?'done':i===(lesson?lessonIndex:state.index)?'current':''}" aria-hidden="true"></span>`).join('');
 $('steps').setAttribute('aria-label',lesson?`Учебный пример ${lessonIndex+1} из 3`:`Задача ${state.index+1} из ${state.puzzles.length}`);
 $('hearts').innerHTML=lesson||state.training?'<span class="training-symbol" aria-hidden="true">∞</span>':Array.from({length:3},(_,i)=>icon('heart',i>=state.lives?'lost':'')).join('');
 $('hearts').setAttribute('aria-label',lesson||state.training?'Без ограничения попыток':`Попыток осталось: ${state.lives}`);
 $('mission-tag').textContent=lesson?'ЗНАКОМИМСЯ С МАТОМ':state.training?'БЕЗ СПЕШКИ И СЕРДЕЧЕК':'МАТ В 1 ХОД';
 $('hint-button').disabled=paused||(mode!=='ready'&&state.phase!=='playing');
 $('hint-dots').textContent=Array.from({length:3},(_,i)=>i<state.hints?'●':'○').join(' ');
 $('pause-button').disabled=mode==='ready'||state.phase==='finished';
 $('training-button').hidden=lesson;
 $('earned').hidden=true;$('hint-text').hidden=true;$('defense-button').hidden=true;$('solution-button').hidden=true;
 $('primary-button').hidden=false;
 let title,text,button,note;
 if(paused){title='Немного отдохнём';text='Фигуры подождут. Время на паузе.';button='Продолжить';note='Можно думать столько, сколько хочется.';}
 else if(mode==='ready'){title='Найдём первый мат?';text='Один точный ход — и королю некуда бежать.';button='Играть';note='5 задач · 3 попытки · сколько угодно времени';}
 else if(lesson){
  const l=lessons[lessonIndex];
  title=state.phase==='review'?l.after:l.title;text=state.phase==='review'?l.why:l.text;
  button=state.phase==='review'?(lessonIndex===2?'Играть самому':'Следующий пример'):'Покажи нужную фигуру';
  note='В учебных примерах можно пробовать без ошибок.';
  if(state.phase==='review'&&feedback?.fenDefense)$('defense-button').hidden=false;
 }
 else if(state.phase==='review'){
  const a=state.answers.at(-1);const shown=a.kind==='shown';
  title=shown?'Разобрались вместе!':'Ура, это мат!';text=p.explanation;
  button=state.index===state.puzzles.length-1?'Мои результаты':'Следующая задача';
  note=shown?'Эту задачу ещё можно решить самостоятельно.':'Королю некуда уйти. Ты нашёл решение!';
  if(a.score){$('earned').hidden=false;$('earned').innerHTML=icon('star')+`<strong>+${a.score}</strong> звёзд за решение`;}
 }
 else if(state.phase==='feedback'){
  const copy=wrongMoveCopy(feedback);title=copy.title;text=copy.text;
  button='Попробовать ещё';note=state.training?'Тренируемся без потери сердечек.':`Осталось попыток: ${state.lives}. Мы учимся — всё в порядке.`;
  $('defense-button').hidden=!feedback.fenDefense;
 }
 else if(state.phase==='finished'){
  const view=finishedRoundView(state,lastSaveSucceeded);title=view.title;text=(view.explanation?view.explanation.text+' ':'')+view.summary;
  button='Новая игра';note=state.training?'Тренировка закончена. Можно отдохнуть.':view.storageScope==='durable'?'Все звёзды за раунд сохранены. Можно отдохнуть.':'Награды останутся до закрытия страницы. Браузер не разрешает сохранить их надолго.';
  if(state.lives===0){$('defense-button').hidden=!feedback.fenDefense;$('solution-button').hidden=false;}
 }
 else {
  title='Поставь мат за один ход';text='Найди шах, от которого чёрному королю не спастись.';button='';note='Нажми на белую фигуру, затем на клетку.';$('primary-button').hidden=true;
  if(state.hints){$('hint-text').hidden=false;$('hint-text').textContent=state.hints===1?p.hintSteps[0]:'Попробуй эту фигуру. Клетки с точками — её законные ходы.';}
 }
 $('message').innerHTML=`<h2>${title}</h2><p>${text}</p>`;
 $('primary-button').innerHTML=button+' '+icon('arrow');$('mission-note').textContent=note;
 $('defense-button').textContent=defenseShown?'Снова показать шах':'Показать защиту короля';
 $('board-caption').textContent=paused?'Отдыхаем. Время остановлено.':selected?'Теперь выбери клетку с точкой':state.phase==='review'?'Посмотри, как фигуры помогли друг другу':state.phase==='feedback'?'Нажми «Попробовать ещё», чтобы вернуть позицию':'Нажми на фигуру, затем на клетку';
 if(state.phase==='finished'&&mode==='play'&&!state.training)$('player-button').textContent=(session?.player.name||'Гость');
 $('total-stars').textContent=session?session.player.stars:progress.stars;
}
async function onSquare(square){
 if(pawnParties[mode]){pawnParties[mode].square(square);return;}
 if(mode==='computer'){computerParty.square(square);return;}
 if(mode==='local'){localParty.square(square);return;}
 if(mode==='learn'){await learning.square(square);return;}
 if(mode==='ready')startReady();
 if(!active())return;
 const chess=new Chess(current().fen),piece=chess.get(square);focusSquare=square;
 if(piece?.color==='w'){selected=selected===square?null:square;if(selected)tone('select');renderBoard();$('board-caption').textContent=selected?'Теперь выбери клетку с точкой':'Нажми на фигуру, затем на клетку';return;}
 if(!selected){toast('Сначала выбери белую фигуру.');return;}
 const move=selected+square,from=selected;selected=null;
 const outcome=mode==='lesson'?{result:evaluateMove(current().fen,move)}:submitMove(state,move,clock.elapsed());
 if(mode==='lesson'&&move!==current().mateMovesUci[0]){render();toast('Попробуем ход из учебного примера.');return;}
 if(outcome.result.kind==='illegal'){render();toast('Эта фигура так не ходит. Сердечко на месте.');return;}
 clock.pause();busy=true;const epoch=++actionEpoch,before=state.score;
 await animations.move({from:$('board').querySelector(`[data-square="${from}"]`),to:$('board').querySelector(`[data-square="${square}"]`),board:$('board'),move:outcome.result.move});
 if(epoch!==actionEpoch)return;
 if(mode!=='lesson'&&outcome.state.lives<state.lives){await animations.heart($('hearts').querySelectorAll('.icon')[state.lives-1]);if(epoch!==actionEpoch)return;}
 if(mode==='lesson'){state={...state,phase:'review',feedback:outcome.result};}else{state=outcome.state;}
 defenseShown=false;
 if(state.phase==='finished')settle();
 render();tone(outcome.result.kind==='mate'?'mate':'retry');
 if(outcome.result.kind==='mate'&&mode!=='lesson'){
  const counter=$('round-score'),origin=$('board').querySelector(`[data-square="${square}"]`),target=counter.getBoundingClientRect();
  const pocket=document.querySelector('.pocket-score');if(target.bottom>window.innerHeight)pocket.classList.add('score-target');
  counter.textContent=String(before);
  await animations.stars({from:origin,to:counter,amount:9,before,after:state.score,counter});pocket.classList.remove('score-target');
  if(epoch!==actionEpoch)return;counter.textContent=String(state.score);
 }
 busy=false;
 if(outcome.result.reason==='defense'&&outcome.result.defense){
  defenseTimer=setTimeout(async()=>{
   if(epoch!==actionEpoch||!state.feedback||$('modal').open||paused)return;
   busy=true;const d=outcome.result.defense;
   await animations.move({from:$('board').querySelector(`[data-square="${d.from}"]`),to:$('board').querySelector(`[data-square="${d.to}"]`),board:$('board'),move:d});
   if(epoch!==actionEpoch)return;defenseShown=true;busy=false;render();
  },1000);
 }
}

function primary(){
 if(pawnParties[mode]){pawnParties[mode].primary();return;}
 if(mode==='computer'){computerParty.primary();return;}
 if(mode==='local'){localParty.primary();return;}
 if(mode==='learn'){if(paused){paused=false;render();}else learning.primary();return;}
 if(busy)return;cancelAction();
 if(paused){paused=false;if(state.phase==='playing'&&mode==='play')clock.start();render();return;}
 if(mode==='ready'){startReady();return;}
 if(mode==='lesson'){
  if(state.phase==='review'){if(lessonIndex<2)startLesson(lessonIndex+1);else newRound();}
  else{selected=current().mateMovesUci[0].slice(0,2);render();}
  return;
 }
 if(state.phase==='feedback'){state=retryPuzzle(state);defenseShown=false;clock.start();render();return;}
 if(state.phase==='review'){
  state=nextPuzzle(state);selected=null;defenseShown=false;
  if(state.phase==='finished')settle();else{clock.reset();clock.start();}
  render();scrollGame();return;
 }
 if(state.phase==='finished')newRound();
}
function hint(){
 const party=mode==='local'?localParty:mode==='computer'?computerParty:pawnParties[mode];
 if(party){void party.hint();return;}
 if(mode==='learn'){learning.hint();return;}
 if(busy)return;cancelAction();tone('hint');
 if(mode==='ready')startReady();
 if(!active())return;
 if(mode==='lesson'){selected=current().mateMovesUci[0].slice(0,2);render();return;}
 state=useHint(state);selected=state.hints===2?current().mateMovesUci[0].slice(0,2):null;
 if(state.phase==='review')clock.pause();render();
}
function modal(html,rankingWindow=false){if(!$('modal').open)modalReturnTarget=$('main-menu').contains(document.activeElement)?$('menu-button'):document.activeElement;closeMenu(false);if($('settings-content').parentElement===$('modal-content'))$('settings-store').append($('settings-content'));$('modal').setAttribute('aria-labelledby','modal-title');profileGate.cancel();cancelAction();$('modal').classList.toggle('ranking-modal',rankingWindow);clock.pause();$('modal-content').innerHTML=html;if(!$('modal').open)$('modal').showModal();}
function closeModal(){profileGate.cancel();if($('player-pin'))$('player-pin').value='';$('modal').close();}
function showFamily(){
 const p=familyStore().get(),ids=['check','defense','mate'];
 modal(`<div class="modal-eyebrow">ИГРАЕМ С БЛИЗКИМ</div><h2 class="modal-title" id="modal-title">Семейная глава</h2><div class="modal-copy"><p>Два участника и одно устройство. Сначала смотрим пример вместе, потом выполняем задания по очереди: участник 1, участник 2, участник 1. Договоритесь, кто начинает. Читать и помогать друг другу можно.</p><p>Пройдено семейных глав: <strong>${ids.filter(id=>p.completed.includes(id)).length} из 3</strong>. Это отдельное участие: личные уроки, значки и рейтинг не меняются. Повторять можно сколько угодно.</p><p id="family-owner"></p></div><div id="family-chapters" class="profile-actions">${ids.map(id=>`<button class="secondary-button" data-family="${id}">${lessonById(id).title}${p.completed.includes(id)?' · вместе пройдено':''}</button>`).join('')}</div>${p.resume&&ids.includes(p.resume.lessonId)?'<button class="primary-button" id="family-continue">Продолжить общую главу</button>':''}<p class="modal-copy">Семейные главы и их продолжение сохраняются только в этом браузере, отдельно для гостя и каждого вошедшего игрока. Второму участнику не нужен вход в чужой профиль. Здесь используются текстовые пояснения.</p>`);
 $('family-owner').textContent='Сохранение для: '+(session?.player.name||'Гость')+'.';
 $('family-chapters').querySelectorAll('[data-family]').forEach(b=>b.onclick=()=>startLearning(b.dataset.family,undefined,true));
 if($('family-continue'))$('family-continue').onclick=()=>{const r=familyStore().get().resume;if(r&&ids.includes(r.lessonId))startLearning(r.lessonId,r,true);};
}
function showHow(){modal(`<div class="modal-eyebrow">ТРИ МАЛЕНЬКИХ ШАГА</div><h2 class="modal-title" id="modal-title">Давай найдём мат!</h2><div class="modal-copy"><p><strong>1. Найди шах.</strong> Какая фигура может напасть на короля?</p><p><strong>2. Проверь выходы.</strong> Может ли король убежать, взять фигуру или закрыться?</p><p><strong>3. Если спасения нет — это мат!</strong></p><p>Точки показывают, куда ходит выбранная фигура. Подсказки не отнимают сердечки.</p></div><button class="primary-button" id="start-lesson">Попробуем вместе ${icon('arrow')}</button><p class="keyboard-note">Клавиатура: стрелки — клетка; Enter — выбрать; Esc — отменить выбор.</p>`);$('start-lesson').onclick=()=>{closeModal();startLesson();};}
function showAlbum(){const studyBadges=learningBadges(learningStore().get());modal(`<div class="modal-eyebrow">ШАХМАТНЫЙ ИССЛЕДОВАТЕЛЬ</div><h2 class="modal-title" id="modal-title">Моя коллекция</h2><p class="modal-copy">У тебя <strong>${session?session.player.stars:progress.stars}</strong> звёзд и <strong>${progress.solved.length}</strong> разных решённых задач.</p><h3>За матовые задачи</h3><div class="modal-badges">${badges.map(b=>`<div class="badge-item ${progress.badges.includes(b.id)?'unlocked':''}"><span class="badge-medal">${icon(b.icon)}</span><span><strong>${b.name}</strong><br>${progress.badges.includes(b.id)?'Награда твоя!':b.description}</span></div>`).join('')}</div><h3>За учебные занятия</h3><p class="modal-copy">Открыто <strong>${studyBadges.filter(b=>b.unlocked).length} из ${studyBadges.length}</strong>. Значки отмечают пройденные занятия. Учиться с помощью тоже можно!</p><div class="modal-badges">${studyBadges.map(b=>`<div class="badge-item ${b.unlocked?'unlocked':''}"><span class="badge-medal" aria-hidden="true">${icon(b.unlocked?'check':'star')}</span><span><strong>${b.name}</strong><br>${b.unlocked?'Значок твой! ':''}Занятия: ${b.done} из ${b.total}${b.unlocked?'':'. Пройди '+(b.total===1?'занятие':'оба занятия')+', чтобы открыть значок.'}</span></div>`).join('')}</div><p class="modal-copy">Пропуск дней ничего не отнимает. Награды за матовые задачи и список решённых задач — на этом устройстве. Учебные значки следуют за сохранённым прогрессом занятий; ориентация доски, расстановка, спасение фигур и особые ходы пока сохраняются только здесь. Учебные значки не добавляют звёзд в рейтинг.</p>`);}
function showParents(){
 const report=parentProgress(courseProgress()),next=lessonById(report.next.lessonId,report.next.resume?.seed);
 const family=familyStore().get(),familyDone=['check','defense','mate'].filter(id=>family.completed.includes(id)).length;
 updateLearningStatus();
 modal(`<div class="modal-eyebrow">СПОКОЙНОЕ ОБУЧЕНИЕ</div><h2 class="modal-title" id="modal-title">Взрослым: учебный прогресс</h2><p id="parent-profile" class="modal-copy"></p><div class="modal-copy"><p>Личных занятий пройдено: <strong>${report.completed} из ${report.total}</strong>. Прохождение может быть с помощью; оно само по себе не подтверждает самостоятельное знание.</p><p>Семейных глав вместе: <strong>${familyDone} из 3</strong>. Это отдельное участие на этом устройстве, без личных наград.</p><h3>Что попробовать дальше</h3><p>${report.next.kind==='continue'?'Можно продолжить сохранённое занятие.':report.next.kind==='review'?'Все занятия отмечены пройденными. Предлагается спокойное повторение.':report.next.kind==='practice'?'Продолжим практику на других позициях знакомой темы.':'Предлагается следующее непройденное занятие базового маршрута.'} Это предложение: взрослый может выбрать другую тему.</p></div><button class="primary-button" id="parent-next">${report.next.kind==='continue'?'Продолжить: ':report.next.kind==='review'?'Повторить: ':'Попробовать: '}${next.title}</button><button class="secondary-button" id="parent-catalogue">Выбрать другую тему</button><details class="modal-copy"><summary>Отметки по всем занятиям (${report.total})</summary><p>Считаются задания после общего примера. «Без помощи» — сохранённые самостоятельные решения. «С поддержкой» включает подсказку, показ решения, повтор знакомой позиции или попытку после ошибки. У одного задания могут быть обе отметки в разных попытках. Это история работы, а не оценка способностей.</p>${report.lessons.map(l=>`<p><strong>${l.title}</strong> — ${l.completed?'пройдено':'ещё не завершено'}<br>Без помощи: ${l.independent} из ${l.total}. С поддержкой: ${l.assisted} из ${l.total}.</p>`).join('')}</details><details class="modal-copy"><summary>Об игре и сохранении</summary><p>Начать можно с доски и ходов фигур в «Обучении». Дальше доступны шах, защита, мат и особые ходы. При необходимости читайте короткие объяснения ребёнку. Для игры с близким есть семейные главы и партия вдвоём.</p><p>В режиме «Мат за один ход»: 5 задач и 3 общие попытки. Невозможный ход не штрафуется, подсказки не отнимают сердечки. Ограничения времени нет. В тренировке сердечки и очки не расходуются. 200 проверенных матовых позиций; проверка работает в браузере. Рекламы и покупок нет.</p><p>Имя и PIN открывают существующий профиль на другом устройстве. Звёзды за завершённые раунды сохраняются на сервере. Личные матовые значки, решённые задачи и партии — в этом браузере. Семейное участие и продолжение уроков тоже местные; незавершённый матовый раунд после закрытия страницы начнётся заново.</p><p>Один спокойный раунд лучше гонки за звёздами. Обсудите, почему выбранный ход помогает, и предложите похожую новую позицию.</p></details><p id="parent-storage" class="modal-copy"></p><p class="keyboard-note">Данные на момент открытия окна. Для другого игрока войдите в его профиль кнопкой имени вверху.</p>`);
 $('parent-profile').textContent='Текущий игрок: '+(session?.player.name||'Гость')+'. Показаны только его личные отметки.';
 $('parent-storage').textContent=$('learning-status').textContent;
 $('parent-next').onclick=()=>{const suggestion=recommendLesson(courseProgress());startLearning(suggestion.lessonId,suggestion.resume);};
 $('parent-catalogue').onclick=()=>showHome('lessons');
}


function showPlayer(){
 modal(`<h2 id="modal-title" class="modal-title">Кто играет?</h2><p class="modal-copy">Гость играет без регистрации. Для общего рейтинга создай имя и PIN из 6 цифр. Имя будет видно другим игрокам.</p><p id="current-player" class="modal-copy"></p><form id="player-form"><label class="profile-label">Имя или никнейм<input id="player-name" name="name" minlength="2" maxlength="24" autocomplete="username" required></label><label class="profile-label">PIN — 6 цифр<input id="player-pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" required></label><div class="profile-actions"><button class="primary-button" type="submit" name="action" value="login">Войти</button><button class="secondary-button" type="submit" name="action" value="create">Создать игрока</button></div><p id="profile-status" class="modal-copy" role="status"></p></form><button id="guest-player" class="secondary-button">Играть гостем</button><p class="keyboard-note">Старые гостевые награды остаются на этом устройстве. PIN нигде не показывается в рейтинге.</p>`);
 $('current-player').textContent=session?'Сейчас: '+session.player.name:'Сейчас: Гость';
 if(!ranking.configured)$('profile-status').textContent='Сервис общего рейтинга готовится к подключению. Пока можно играть гостем.';
 $('guest-player').onclick=()=>switchPlayer(null);
 $('player-form').onsubmit=async event=>{
  event.preventDefault();if(!ranking.configured)return;
  const form=event.currentTarget,buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  const isCurrent=profileGate.begin();
  const endpoint=event.submitter?.value==='create'?'/players':'/sessions';
  try{const result=await ranking.request(endpoint,{name:$('player-name').value,pin:$('player-pin').value});if(!isCurrent()||!$('modal').open||$('player-form')!==form)return;$('player-pin').value='';switchPlayer(result);}catch(error){if(isCurrent()&&$('profile-status')&&$('player-form')===form)$('profile-status').textContent=error.message;}finally{buttons.forEach(b=>b.disabled=false);}
 };
}
function switchPlayer(value){
 profileGate.cancel();
 learningSync.cancel();
 if(mode==='play'&&state.answers.length)settle();
 cancelAction();clock.pause();session=value;
 try{if(value)storage?.setItem('mate-player-session',JSON.stringify(value));else storage?.removeItem('mate-player-session');}catch{toast('Вход сохранится только до закрытия страницы.');}
 scopedStorage=playerStorage(storage,session?.player.id);pawnLevel=loadPawnLevel(scopedStorage);progress=loadProgress(scopedStorage);mode='ready';state=createRound(pick());roundId=createRoundId();selected=null;defenseShown=false;solutionView=null;paused=false;
 familyActive=false;miniGameActive=false;learning.reset();closeModal();showHome();void flushScores();void learningSync.run();
}
async function showRanking(){
 modal('<h2 id="modal-title" class="modal-title">Рейтинг игроков</h2><p id="ranking-status" class="modal-copy" role="status">Загружаем звёзды…</p><ol id="ranking-list" class="ranking-list"></ol>',true);
 try{await flushScores();const result=await ranking.request('/leaderboard');if(!$('ranking-list'))return;const list=$('ranking-list');list.replaceChildren();
  for(const p of result.players){const row=document.createElement('li'),name=document.createElement('span'),score=document.createElement('strong');name.textContent=p.name;score.textContent='★ '+p.stars;row.append(name,score);if(p.id===session?.player.id)row.className='ranking-self';list.append(row);}
  $('ranking-status').textContent=result.players.length?'Накопленные звёзды игроков':'Здесь появится первый игрок!';
 }catch(error){if($('ranking-status'))$('ranking-status').textContent=error.message;}
}
function showSettings(){modal('');$('modal-content').append($('settings-content'));$('modal').setAttribute('aria-labelledby','settings-title');}
function resumeComputer(){
 if(document.hidden||overlayOpen()||paused)return;
 if(mode==='computer')computerParty.render();
 else if(mode==='local')localParty.render();
 else if(pawnParties[mode])pawnParties[mode].render();
}
function closeMenu(restoreFocus=false){if($('main-menu').hidden)return;$('main-menu').hidden=true;$('menu-button').setAttribute('aria-expanded','false');if(restoreFocus)$('menu-button').focus({preventScroll:true});if(canResumeClock({mode,phase:state.phase,paused,modalOpen:overlayOpen(),hidden:document.hidden}))clock.start();resumeComputer();}
$('menu-button').onclick=()=>{if(!$('main-menu').hidden){closeMenu(true);return;}$('main-menu').hidden=false;$('menu-button').setAttribute('aria-expanded','true');cancelAction();clock.pause();$('settings-button').focus({preventScroll:true});};
$('menu-button').onkeydown=event=>{if(event.key==='ArrowDown'){event.preventDefault();if($('main-menu').hidden)$('menu-button').click();else $('settings-button').focus();}};
$('main-menu').onkeydown=event=>{const buttons=[...$('main-menu').querySelectorAll('button')];let index=buttons.indexOf(document.activeElement);if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();buttons[(index+(event.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus();}};
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('main-menu').hidden){event.preventDefault();closeMenu(true);}});
document.addEventListener('pointerdown',event=>{if(!$('main-menu').contains(event.target)&&!$('menu-button').contains(event.target))closeMenu(false);});
$('main-menu').addEventListener('focusout',event=>{if(event.relatedTarget&&!$('main-menu').contains(event.relatedTarget)&&event.relatedTarget!==$('menu-button'))closeMenu(false);});
$('settings-button').onclick=showSettings;
$('voice-button').onclick=()=>{
 const wanted=!coach.enabled;coach.enable(wanted);
 $('voice-button').textContent='Голос помощника: '+(coach.enabled?'вкл':'выкл');
 $('voice-button').setAttribute('aria-pressed',String(coach.enabled));
 $('repeat-voice').disabled=!coach.enabled;
 $('repeat-voice').hidden=mode!=='learn'||!coach.enabled||learning.textOnly;
 $('voice-status').textContent=wanted&&!coach.enabled?'Озвучка недоступна. Текстовые пояснения остаются.':'Голос Ксении включается отдельно от игровых звуков.';
 if(coach.enabled)coach.say('Привет! Будем учиться шахматам вместе.');
};
$('voice-volume').oninput=event=>coach.setVolume(Number(event.target.value)/100);
$('repeat-voice').onclick=()=>{if(mode==='learn'&&!learning.textOnly&&!paused&&!overlayOpen()){learning.render();coach.repeat();}};
$('modes-button').onclick=()=>showHome();
$('exit-button').onclick=()=>showHome(pawnParties[mode]?'practice':undefined);
document.querySelector('.brand').onclick=event=>{event.preventDefault();showHome();};
$('player-button').onclick=showPlayer;$('ranking-button').onclick=showRanking;
$('view-button').onclick=()=>{cancelAction();experience.detailed=!experience.detailed;applyExperience();if(!saveExperience(storage,experience))toast('Вид экрана изменён только на этот сеанс.');};
$('sound-button').onclick=()=>{experience.sound=!experience.sound;if(experience.sound)tone('select');else sounds.mute();applyExperience();if(!saveExperience(storage,experience))toast('Настройка звука изменена только на этот сеанс.');};
$('effects-button').onclick=()=>{cancelAction();experience.effects=!experience.effects;if(!experience.effects){clearTimeout(effectTimer);$('celebration').replaceChildren();document.querySelector('.board-frame').classList.remove('happy-board','try-board');}applyExperience();if(!saveExperience(storage,experience))toast('Настройка эффектов изменена только на этот сеанс.');};
$('move-animation-button').onclick=()=>{cancelAction();experience.moveAnimation=!experience.moveAnimation;applyExperience();if(!saveExperience(storage,experience))toast('Настройка движения изменена только на этот сеанс.');};
$('computer-level').onchange=event=>{
 const level=event.target.value;
 if(mode==='pawn-computer'){
  if(level===pawnLevel||!COMPUTER_LEVELS.some(l=>l.id===level))return;
  cancelAction();
  pawnLevel=level;
  if(!savePawnLevel(scopedStorage,level))toast('Уровень пешечного боя изменён только на этот сеанс.');
  pawnParties[mode].render();
  return;
 }
 if(mode!=='computer'||level===experience.computerLevel||!COMPUTER_LEVELS.some(l=>l.id===level))return;
 cancelAction();
 experience.computerLevel=level;
 applyExperience();
 if(!saveExperience(storage,experience))toast('Уровень изменён только на этот сеанс.');
 computerParty.render();
};
$('move-speed').onchange=event=>{const speed=Number(event.target.value);if(![2,4,8].includes(speed))return;cancelAction();experience.moveSpeed=speed;applyExperience();if(!saveExperience(storage,experience))toast('Скорость изменена только на этот сеанс.');};
$('appearance-choice').onchange=event=>{const id=event.target.value;if(!APPEARANCES.some(a=>a.id===id))return;experience.appearance=id;applyExperience();$('appearance-status').textContent=saveExperience(storage,experience)?'Оформление сохранено в этом браузере.':'Оформление изменено только на этот сеанс.';};
$('companion-choice').onchange=event=>{const id=event.target.value;if(!COMPANIONS.some(c=>c.id===id))return;experience.companion=id;applyExperience();$('appearance-status').textContent=saveExperience(storage,experience)?'Спутник сохранён в этом браузере. Голос помощника прежний.':'Спутник изменён только на этот сеанс.';};
$('appearance-choice').innerHTML=APPEARANCES.map(a=>`<option value="${a.id}">${a.name}</option>`).join('');
$('companion-choice').innerHTML=COMPANIONS.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
applyExperience();
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
$('brand-mark').innerHTML=pieceSvg('n','w');$('stamp-piece').innerHTML=pieceSvg('n','w');
$('board').addEventListener('click',event=>{const square=event.target.closest('[data-square]')?.dataset.square;if(square)onSquare(square);});
$('board').addEventListener('keydown',event=>{
 const sq=event.target.closest('[data-square]')?.dataset.square;if(!sq)return;
 if(event.key==='Escape'){if(pawnParties[mode])pawnParties[mode].clearSelection();else if(mode==='computer')computerParty.clearSelection();else if(mode==='local')localParty.clearSelection();else if(mode==='learn')learning.clearSelection();else{selected=null;render();}return;}
 const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
 if(delta){event.preventDefault();const file=Math.max(0,Math.min(7,sq.charCodeAt(0)-97+delta[0])),rank=Math.max(1,Math.min(8,+sq[1]+delta[1]));focusSquare=String.fromCharCode(97+file)+rank;const target=$('board').querySelector(`[data-square="${focusSquare}"]`);$('board').querySelectorAll('button').forEach(b=>b.tabIndex=-1);target.tabIndex=0;target.focus();}
});
$('primary-button').onclick=primary;$('hint-button').onclick=hint;$('how-button').onclick=showHow;$('album-button').onclick=showAlbum;$('parent-button').onclick=showParents;$('parent-menu-button').onclick=showParents;$('close-modal').onclick=closeModal;
$('mobile-start').onclick=startReady;
$('modal').addEventListener('click',event=>{if(event.target===$('modal')){const r=$('modal').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeModal();}});
$('modal').addEventListener('close',()=>{if(modalReturnTarget?.isConnected&&modalReturnTarget.getClientRects().length)modalReturnTarget.focus({preventScroll:true});profileGate.cancel();if($('player-pin'))$('player-pin').value='';if(active()&&mode==='play'&&!document.hidden)clock.start();resumeComputer();});
$('pause-button').onclick=()=>{cancelAction();paused=!paused;if(paused)clock.pause();else if(state.phase==='playing'&&mode==='play')clock.start();render();};
$('training-button').onclick=()=>{closeModal();newRound(true);};
$('defense-button').onclick=()=>{
 cancelAction();
 solutionView=null;defenseShown=!defenseShown;render();
};
$('solution-button').onclick=()=>{if(mode==='learn'){learning.showSolution();return;}const p=current(),r=evaluateMove(p.fen,p.mateMovesUci[0]);solutionView=r;defenseShown=false;renderBoard();modal(`<div class="modal-eyebrow">РАЗБИРАЕМСЯ ВМЕСТЕ</div><h2 class="modal-title" id="modal-title">Посмотри на решение</h2><p class="modal-copy">${p.explanation}</p><p class="modal-copy">Ход: <strong>${r.move.from} → ${r.move.to}</strong>. После закрытия окна на доске останется матовая позиция.</p>`);};
window.addEventListener('online',()=>{void flushScores();void learningSync.run();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAction();clock.pause();sounds.mute();}else{if(active()&&mode==='play')clock.start();resumeComputer();}});
render();showHome();void learningSync.run();

fitGameBoard(document);
