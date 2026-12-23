import {createLocalParty} from './local-party.js';
import {pieceSvg,pieceNames} from './pieces.js';
const KEY='mate-local-party-v1';
export function createLocalPartyUI({doc,getStorage,blocked,paused,toast,isCurrent=()=>true,opponent=null,opponentName=()=>'Ученик',storageKey=KEY,animations=null,createGame=createLocalParty,pawnBattle=false,suggest=null}){
 const $=id=>doc.getElementById(id);let game=createGame(),selected=null,promotion=null,focus='a1',epoch=0,thinking=false,failed=false,animating=false;
 const active=()=>!animating&&!thinking&&!blocked()&&!paused()&&game.status().kind==='playing'&&(!opponent||game.turn()==='w');
 let hintEpoch=0,hintPending=false,hintMove=null;
 const canHint=()=>suggest&&isCurrent()&&active()&&!promotion;
 const position=()=>pawnBattle?game.position():game.fen();
 function clearHint(){
  hintEpoch++;hintPending=false;hintMove=null;
  $('board').querySelectorAll?.('.hint-from,.hint-to').forEach(cell=>cell.classList.remove('hint-from','hint-to'));
  $('hint-text').hidden=true;
  $('hint-dots').textContent='○';
  if(suggest)$('hint-button').disabled=!canHint();
 }
 async function hint(){
  if(!canHint()||hintPending||hintMove)return;
  const id=++hintEpoch,owner=game,key=JSON.stringify(position());
  const isCancelled=()=>id!==hintEpoch||!canHint()||game!==owner||JSON.stringify(position())!==key;
  hintPending=true;render(true);
  try{
   const value=await suggest(position(),{isCancelled});
   if(isCancelled())return;
   hintMove=typeof value==='string'&&game.legal(value.slice(0,2)).find(m=>m.from+m.to+(m.promotion||'')===value);
   if(!hintMove)toast('Не удалось найти подсказку. Можно повторить.');
  }catch{
   if(!isCancelled())toast('Не удалось найти подсказку. Можно повторить.');
  }finally{
   if(id===hintEpoch){hintPending=false;if(isCurrent()&&!blocked())render(true);}
  }
 }
 function save(){try{getStorage().setItem(storageKey,JSON.stringify(game.snapshot()));}catch{toast('Партия сохранится только до выхода из режима.');}}
 function commit(value,computer=false){
  if((!computer&&!active())||animating||blocked()||paused()||!isCurrent())return false;
  const move=typeof value==='string'&&game.legal(value.slice(0,2)).find(m=>m.from+m.to+(m.promotion||'')===value);
  if(!move||!game.move(value)){toast('Этот ход сейчас невозможен.');return false;}
  clearHint();selected=null;promotion=null;save();
  if(!animations){render();return true;}
  const id=++epoch;animating=true;$('hint-button').disabled=true;
  const complete=()=>{if(id!==epoch||!isCurrent())return;animating=false;render();};
  try{Promise.resolve(animations.move({from:$('board').querySelector(`[data-square="${move.from}"]`),to:$('board').querySelector(`[data-square="${move.to}"]`),board:$('board'),move})).then(complete,complete);}catch{complete();}
  return true;
 }
 function think(){
  if(!opponent||animating||thinking||failed||!isCurrent()||blocked()||paused()||game.turn()!=='b'||game.status().kind!=='playing')return;
  const id=++epoch;thinking=true;render();
  Promise.resolve(animations?.pause?.({duration:350})).then(()=>{if(id!==epoch||!isCurrent()||blocked()||paused())return null;return opponent(pawnBattle?game.position():game.fen(),{isCancelled:()=>id!==epoch||!isCurrent()});}).then(value=>{
   if(id!==epoch||!isCurrent())return;thinking=false;
   if(blocked()||paused())return;
   if(!value||!commit(value,true))throw Error('Computer returned no legal move');
  }).catch(()=>{if(id!==epoch||!isCurrent())return;thinking=false;failed=true;toast('Не удалось рассчитать ход. Можно повторить.');render();});
 }
 function render(skipThink=false){
  if(animating)return;
  const last=game.snapshot().moves.at(-1),lastFrom=last?.slice(0,2),lastTo=last?.slice(2,4);
  const status=game.status(),legal=selected&&!promotion&&active()?game.legal(selected):[],restore=doc.activeElement?.dataset.square;
  doc.body.dataset.phase=status.kind==='playing'?'playing':'finished';
  let html='';
  for(let rank=8;rank>=1;rank--)for(let file=0;file<8;file++){
   const square=String.fromCharCode(97+file)+rank,p=game.piece(square),color=p?.color==='w'?(['p','r'].includes(p?.type)?'белая':'белый'):(['p','r'].includes(p?.type)?'чёрная':'чёрный');
   html+=`<button class="square ${(file+rank)%2?'dark':''} ${p?'has-piece':''} ${square===selected?'selected':''} ${square===lastFrom?'last-move last-from':square===lastTo?'last-move last-to':''} ${(status.check||status.kind==='mate')&&p?.type==='k'&&p.color===game.turn()?'king-check':''} ${legal.some(m=>m.to===square)?'target':''} ${hintMove?.from===square?'hint-from':hintMove?.to===square?'hint-to':''}" data-square="${square}" aria-label="${square}, ${p?color+' '+pieceNames[p.type]:'пустая клетка'}" aria-pressed="${square===selected}" tabindex="${square===focus?0:-1}">${p?pieceSvg(p.type,p.color):''}${file===0?`<span class="coordinate rank-label">${rank}</span>`:''}${rank===1?`<span class="coordinate file-label">${String.fromCharCode(97+file)}</span>`:''}</button>`;
  }
  $('board').innerHTML=html;$('board').classList.toggle('paused-board',paused());if(restore)$('board').querySelector(`[data-square="${restore}"]`)?.focus({preventScroll:true});
  $('board-label').textContent=game.turn()==='w'?'Ход белых':'Ход чёрных';$('motif').textContent=pawnBattle?'Пешечный бой':opponent?opponentName():'Партия вдвоём';$('round-label').textContent=(opponent?'КОМПЬЮТЕР · ':'ДВА ИГРОКА · ')+game.snapshot().moves.length+' ПОЛУХОДОВ';
  $('steps').innerHTML='';$('steps').setAttribute('aria-label','Свободная партия');$('hearts').textContent='♔';$('hearts').setAttribute('aria-label','Без сердечек и рейтинга');
  for(const id of ['earned','defense-button','training-button','solution-button','hint-button','hint-text','repeat-voice'])$(id).hidden=true;
  const hintAvailable=canHint();
  $('hint-button').hidden=!suggest||status.kind!=='playing';$('hint-button').disabled=!hintAvailable||hintPending||!!hintMove;
  $('hint-dots').textContent=hintMove?'●':'○';
  $('hint-text').hidden=!hintAvailable||(!hintPending&&!hintMove);
  $('hint-text').textContent=hintPending?'Ищем ход…':hintMove?`Можно сыграть: ${hintMove.from} → ${hintMove.to}${hintMove.promotion?' · '+pieceNames[hintMove.promotion]:''}.`:'';
  $('pause-button').disabled=status.kind!=='playing';$('mission-tag').textContent='ИГРАЕМ ПО ОЧЕРЕДИ';
  let title=status.check?'Шах! Защити короля':game.turn()==='w'?'Ход белых':'Ход чёрных',text='Выбери свою фигуру, затем клетку с точкой.';
  if(status.kind==='pawn-win'){
   title=status.winner==='w'?'Белые победили!':'Чёрные победили!';
   text=status.reason==='rank'?'Пешка дошла до края доски.':'Взята последняя пешка соперника.';
  }
  else if(status.kind==='mate'){title='Мат!';text=(status.winner==='w'?'Белые':'Чёрные')+' выиграли. Можно начать новую партию.';}
  else if(status.kind!=='playing'){title='Ничья';text=({stalemate:'Пат: ходов нет, но король не под шахом.',repetition:'Позиция повторилась три раза.',material:'Недостаточно фигур для мата.',draw:'Пятьдесят ходов без взятий и ходов пешек.'})[status.kind];if(pawnBattle)text='У стороны на ходе нет доступных ходов.';}
  if(opponent&&game.turn()==='b'&&status.kind==='playing'){title=failed?'Повторим расчёт?':'Компьютер думает…';text='Ты играешь белыми. Дождись хода чёрных.';}
  if(pawnBattle&&status.kind==='playing'&&(!opponent||game.turn()==='w'))text='Доведи пешку до края доски или возьми все пешки соперника.';
  if(promotion){title='Кем станет пешка?';text='Выбери новую фигуру, чтобы завершить ход.';}
  if(paused()){title='Пауза';text='Фигуры подождут.';}
  $('message').replaceChildren();const h=doc.createElement('h2'),p=doc.createElement('p');h.textContent=title;p.textContent=text;$('message').append(h,p);
  if(promotion&&!paused()){
   const request=promotion;
   for(const [type,name] of [['q','Ферзь'],['r','Ладья'],['b','Слон'],['n','Конь']]){const b=doc.createElement('button');b.textContent=name;b.className='secondary-button';b.dataset.promotion=type;b.onclick=()=>{if(promotion===request&&active())commit(request.value+type);};$('message').append(b);}
  }
  $('primary-button').hidden=status.kind==='playing'&&!failed&&!pawnBattle;$('primary-button').disabled=pawnBattle&&paused();$('primary-button').textContent=failed?'Повторить ход':'Новая партия';
  $('mission-note').textContent=(opponent?(pawnBattle?'Ты играешь белыми. ':'Ты играешь белыми. Уровень: '+opponentName()+'. '):'')+'Партия сохраняется на этом устройстве для текущего профиля. Звёзды и рейтинг не меняются.';
  $('board-caption').textContent=promotion?'Выбери фигуру в панели':last?`Последний ход: ${lastFrom} → ${lastTo}`:status.kind==='playing'?'Белые и чёрные играют по очереди':'Партия завершена';
  if(!skipThink)think();
 }
 return {render,hint,start(){clearHint();epoch++;animating=false;animations?.cancel?.();thinking=false;failed=false;let saved;try{const raw=getStorage()?.getItem(storageKey);if(raw)saved=JSON.parse(raw);}catch{toast('Не удалось прочитать сохранённую партию.');}game=createGame(saved);if(!game.restored)toast('Сохранение партии повреждено. Открыта новая доска.');selected=null;promotion=null;render();},
  cancel(){if(!isCurrent())return;clearHint();const wasAnimating=animating;epoch++;animating=false;animations?.cancel?.();thinking=false;if(promotion){promotion={...promotion};render(true);}else if(wasAnimating)render(true);},clearSelection(){clearHint();selected=null;promotion=null;render();},
  square(square){if(!active()||promotion)return;clearHint();focus=square;const p=game.piece(square);if(p?.color===game.turn()){selected=selected===square?null:square;render();return;}if(!selected)return;const moves=game.legal(selected).filter(m=>m.to===square);if(moves.some(m=>m.promotion)){promotion={value:selected+square};render();return;}commit(selected+square);},
  primary(){if(failed&&!blocked()&&!paused()){failed=false;render();return;}if(!blocked()&&!paused()&&(pawnBattle||game.status().kind!=='playing')){clearHint();epoch++;animations?.cancel?.();thinking=false;animating=false;failed=false;game=createGame();selected=null;promotion=null;save();render();}}
 };
}
