import assert from 'node:assert/strict';import {Chess,uci} from '../../dist/js/chess.js';
const prefsKey='mate-in-one-experience-v1',gameKey='player:qa-a:mate-computer-party-v1';
const read=(page,key)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const level=page=>page.locator('#computer-level');
const settings=async page=>{await page.locator('#menu-button').click();await page.locator('#settings-button').click();};
export async function computerLevelsAcceptance({origin,entry,scenario,release,login}){
 for(const [id,name] of [['beginner','Новичок — 5+'],['student','Ученик'],['experienced','Опытный'],['master','Мастер']])await scenario(origin,entry,'computer levels: '+id+' persists, plays legally and keeps motion',async page=>{
  await page.locator('#choose-chess').click(); await page.locator('#choose-computer').click();
  assert.ok(await page.locator('.board-heading #computer-level').isVisible());
  assert.equal(await level(page).locator('option').count(),4);await level(page).selectOption(id);assert.equal((await read(page,prefsKey)).computerLevel,id);await page.reload();assert.match(await page.locator('#computer-description').innerText(),new RegExp(name.replace('+','\\+')));
  await release(page);await page.locator('#choose-chess').click(); await page.locator('#choose-computer').click();await page.locator('[data-square="e2"]').click();await page.locator('[data-square="e4"]').click();await page.locator('[data-move-flight]').waitFor();
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'null')?.moves.length===2,gameKey,{timeout:20000});await page.waitForFunction(()=>!document.querySelector('[data-move-flight]'));
  const game=await read(page,gameKey),c=new Chess();for(const m of game.moves){assert.ok(c.moves({verbose:true}).some(x=>uci(x)===m));c.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]});}
  assert.equal(await page.locator('#motif').innerText(),name);assert.equal((await read(page,prefsKey)).computerLevel,id);assert.equal(await page.locator('#board .last-to').getAttribute('data-square'),game.moves[1].slice(2,4));
  await page.reload();await page.locator('#choose-chess').click(); await page.locator('#choose-computer').click();assert.deepEqual(await read(page,gameKey),game);
  assert.equal(await level(page).inputValue(),id);
  for(const viewport of [{width:320,height:568},{width:700,height:320}]){
   await page.setViewportSize(viewport);
   await page.waitForFunction(()=>{
    const rect=document.querySelector('#computer-level').getBoundingClientRect();
    const board=document.querySelector('#board').getBoundingClientRect();
    return document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth
     &&rect.height>=44&&rect.left>=0&&rect.right<=innerWidth&&rect.bottom<=board.top&&board.width>=160&&board.bottom<=innerHeight;
   });
  }
 },{seed:{[prefsKey]:JSON.stringify({detailed:false,sound:false,effects:true,moveAnimation:true,moveSpeed:4,computerLevel:id==='student'?'beginner':'student'})}});
 await scenario(origin,entry,'computer levels: selector belongs only to the computer board',async page=>{
  assert.equal(await level(page).isVisible(),false);
  await settings(page);assert.equal(await page.locator('#settings-content #computer-level').count(),0);
  await page.locator('#move-speed').selectOption('2');await page.locator('#close-modal').click();
  await page.locator('#choose-chess').click(); await page.locator('#choose-local').click();assert.equal(await level(page).isVisible(),false);
  await page.locator('#exit-button').click();await page.locator('#choose-learning').click();
  await page.locator('[data-lesson="board-orientation"]').click();assert.equal(await level(page).isVisible(),false);
  await page.locator('#exit-button').click();await page.locator('#choose-chess').click(); await page.locator('#choose-computer').click();
  assert.ok(await level(page).isVisible());assert.equal(await level(page).inputValue(),'student');
  await settings(page);assert.equal(await page.locator('#settings-content #computer-level').count(),0);
  await page.locator('#close-modal').click();assert.equal((await read(page,prefsKey)).moveSpeed,2);
  await page.locator('#menu-button').click();await page.locator('#how-button').click();
  await page.locator('#start-lesson').click();
  assert.equal(await level(page).evaluate(node=>node.hidden),true);
 },{learningProfiles:['a']});
 await scenario(origin,entry,'computer levels: change cancels pending old search and preserves profiles and achievements',async page=>{
  const rewards=await read(page,'player:qa-a:mate-one-progress-v1'),learning=await read(page,'player:qa-a:mate-learning-v1');
  await page.locator('#choose-chess').click(); await page.locator('#choose-computer').click();await page.locator('[data-square="e2"]').click();await page.locator('[data-square="e4"]').click();await page.waitForFunction(()=>window.__qaTimerGate.queued>0);
  await page.locator('#pause-button').click();
  await level(page).selectOption('beginner');await release(page);
  assert.deepEqual((await read(page,gameKey)).moves,['e2e4']);
  assert.equal(await page.locator('#board-label').innerText(),'Ход чёрных');
  await page.locator('#pause-button').click();
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)||'null')?.moves.length===2,gameKey);await page.waitForFunction(()=>!document.querySelector('[data-move-flight]'));
  const game=await read(page,gameKey);assert.deepEqual(game.moves,['e2e4','f7f5']);assert.equal(await page.locator('#motif').innerText(),'Новичок — 5+');
  assert.deepEqual(await read(page,'player:qa-a:mate-one-progress-v1'),rewards);assert.deepEqual(await read(page,'player:qa-a:mate-learning-v1'),learning);
  await login(page,'b');assert.equal((await read(page,'player:qa-b:mate-computer-party-v1')).moves.length,2);await login(page,'a');assert.deepEqual(await read(page,gameKey),game);
  await page.locator('#choose-chess').click(); await page.locator('#choose-computer').click();assert.equal(await level(page).inputValue(),'beginner');assert.equal((await read(page,prefsKey)).moveSpeed,4);
 });
}
