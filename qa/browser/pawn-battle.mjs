import assert from 'node:assert/strict';
import {createPawnBattle,choosePawnMove} from '../../dist/js/pawn-battle.js';

const key=(player,mode)=>`player:qa-${player}:mate-${mode}-v1`;
const history=(page,k)=>page.evaluate(name=>JSON.parse(localStorage.getItem(name))?.moves,k);
const square=(page,name)=>page.locator(`#board [data-square="${name}"]`);
const settled=page=>page.waitForFunction(()=>!document.querySelector('[data-move-flight]'));
async function open(page,mode) {
 await page.locator('#choose-practice').click();
 await page.locator(`[data-pawn-mode="${mode}"]`).click();
}
async function move(page,value) {
 await square(page,value.slice(0,2)).click();
 await square(page,value.slice(2)).click();
 await settled(page);
}

export async function pawnBattleAcceptance({origin,entry,scenario,release,login}) {
 const local='pawn-local',cpu='pawn-computer',localKey=key('a',local),cpuKey=key('a',cpu);
 await scenario(origin,entry,'pawn battle: local en passant, disabled animation and restore',async page=>{
  await page.locator('#menu-button').click();
  await page.locator('#settings-button').click();
  await page.locator('#move-animation-button').click();
  assert.equal(await page.locator('#move-animation-button').getAttribute('aria-pressed'),'false');
  await page.locator('#close-modal').click();
  await open(page,local);
  assert.equal(await page.locator('#board .has-piece').count(),16);
  assert.equal(await page.locator('#computer-level').isVisible(),false);
  assert.ok(await page.locator('#message p').isVisible());
  const moves=['e2e4','h7h6','e4e5','d7d5'];
  for(const ply of moves){
   await square(page,ply.slice(0,2)).click();
   await square(page,ply.slice(2)).click();
   assert.equal(await page.locator('[data-move-flight]').count(),0);
  }
  await page.reload();await open(page,local);
  assert.deepEqual(await history(page,localKey),moves);
  await move(page,'e5d6');
  assert.match(await square(page,'d5').getAttribute('aria-label'),/пустая/);
  assert.match(await square(page,'d6').getAttribute('aria-label'),/белая пешка/);
  assert.equal(await history(page,cpuKey),undefined);
  await page.locator('#exit-button').click();
  assert.equal(await page.locator('#mode-home').getAttribute('data-view'),'practice');
 });

 await scenario(origin,entry,'pawn battle: first rank win, restart, and mobile fit',async page=>{
  await open(page,local);
  for(const viewport of [{width:320,height:568},{width:700,height:320}]){
   await page.setViewportSize(viewport);
   await page.waitForFunction(()=>{
    const board=document.querySelector('#board').getBoundingClientRect();
    const button=document.querySelector('#primary-button').getBoundingClientRect();
    return board.width>=160&&board.left>=0&&board.right<=innerWidth&&board.bottom<=innerHeight&&
     button.bottom<=innerHeight&&document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight;
   });
  }
  for(const ply of ['a2a4','h7h5','a4a5','h5h4','a5a6','h4h3','a6b7','h3g2','b7b8'])await move(page,ply);
  await page.waitForFunction(()=>document.body.dataset.phase==='finished');
  assert.match(await page.locator('#message h2').innerText(),/Белые победили/);
  assert.match(await square(page,'b8').getAttribute('aria-label'),/белая пешка/);
  await page.locator('#primary-button').click();
  assert.deepEqual(await history(page,localKey),[]);
  assert.equal(await page.locator('#board .has-piece').count(),16);
 },{reducedMotion:true});

 await scenario(origin,entry,'pawn levels: change cancels a pending reply and saves by profile',async page=>{
  const level=page.locator('#computer-level');
  const pref='player:qa-a:mate-pawn-level-v1';
  await open(page,cpu);
  assert.equal(await level.locator('option').count(),4);
  assert.equal(await level.inputValue(),'student');
  await level.selectOption('master');
  await move(page,'e2e4');
  await page.waitForFunction(()=>window.__qaTimerGate.queued>0);
  await level.selectOption('beginner');
  assert.deepEqual(await history(page,cpuKey),['e2e4']);
  const game=createPawnBattle({version:1,moves:['e2e4']});
  const position=game.position(), seed=Object.keys(position.pieces).sort().reduce((n,s)=>Math.imul(n,31)^s.charCodeAt(0)^s.charCodeAt(1),0);
  const reply=await choosePawnMove(position,{level:'beginner',seed,yieldControl:async()=>{}});
  await release(page);
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.moves.length===2,cpuKey);
  assert.deepEqual(await history(page,cpuKey),['e2e4',reply]);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),pref),'beginner');
  await page.reload();await open(page,cpu);
  assert.equal(await level.inputValue(),'beginner');
  await login(page,'b');await open(page,cpu);
  assert.equal(await level.inputValue(),'student');
  await level.selectOption('experienced');
  await login(page,'a');await open(page,cpu);
  assert.equal(await level.inputValue(),'beginner');
  await page.locator('.brand').click();await page.locator('#choose-chess').click();await page.locator('#choose-computer').click();
  assert.equal(await level.inputValue(),'student');
 },{device:{isMobile:true,hasTouch:true,viewport:{width:320,height:568}},reducedMotion:true});

 await scenario(origin,entry,'pawn battle: cancel computer work, isolate profiles and resume exactly once',async page=>{
  await open(page,cpu);
  await square(page,'e2').tap();await square(page,'e4').tap();
  await page.locator('[data-move-flight]').waitFor();await settled(page);
  await page.waitForFunction(()=>window.__qaTimerGate.queued>0);
  assert.deepEqual(await history(page,cpuKey),['e2e4']);
  await login(page,'b');await release(page);
  assert.deepEqual(await history(page,cpuKey),['e2e4']);
  await open(page,local);
  assert.equal(await page.locator('#board .has-piece').count(),16);
  assert.equal(await history(page,key('b',cpu)),undefined);
  await login(page,'a');await open(page,cpu);
  const game=createPawnBattle({version:1,moves:['e2e4']});
  const reply=await choosePawnMove(game.position(),{yieldControl:async()=>{}});
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.moves.length===2,cpuKey);
  await settled(page);
  assert.deepEqual(await history(page,cpuKey),['e2e4',reply]);
  assert.match(await square(page,reply.slice(2)).getAttribute('class'),/last-to/);
  await page.reload();await open(page,cpu);
  assert.deepEqual(await history(page,cpuKey),['e2e4',reply]);
  await page.locator('#pause-button').click();
  assert.equal(await page.locator('#primary-button').isEnabled(),false);
  await page.locator('#pause-button').click();
  await move(page,'a2a3');
  await page.waitForFunction(()=>window.__qaTimerGate.queued>0);
  await page.setViewportSize({width:700,height:320});
  await page.waitForFunction(()=>matchMedia('(orientation: landscape)').matches);
  assert.deepEqual((await history(page,cpuKey)).slice(-1),['a2a3']);
  await page.locator('#primary-button').tap();
  await release(page);
  assert.deepEqual(await history(page,cpuKey),[]);
  assert.equal(await page.locator('#board .has-piece').count(),16);
  assert.equal(await page.locator('#board-label').innerText(),'Ход белых');
 },{device:{isMobile:true,hasTouch:true,viewport:{width:320,height:568}}});
}
