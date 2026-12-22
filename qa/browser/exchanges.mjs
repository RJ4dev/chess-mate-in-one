import assert from 'node:assert/strict';

const key='player:qa-a:mate-learning-v1';
const progress=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const phase=(page,p)=>page.waitForFunction(value=>document.body.dataset.phase===value,p);
const square=(page,name)=>page.locator(`#board [data-square="${name}"]`);
const primary=page=>page.locator('#primary-button').click();
async function lesson(page,id){
 await page.locator('.brand').click();
 await page.locator('#choose-learning').click();
 await page.locator(`[data-lesson="${id}"]`).click();
 await phase(page,'demo');
}
async function advance(page,p='playing'){
 await primary(page);
 await phase(page,p);
}
async function move(page,uci){
 await square(page,uci.slice(0,2)).click();
 await square(page,uci.slice(2)).click();
}
const settings=async page=>{
 await page.locator('#menu-button').click();
 await page.locator('#settings-button').click();
 await page.locator('#move-animation-button').click();
 await page.locator('#close-modal').click();
};

export async function exchangeAcceptance({origin,entry,scenario}){
 const options={learningProfiles:['a'],groups:['beginner-v1','safety-v1']};
 await scenario(origin,entry,'exchange lessons: protection, fresh independent choice and local progress',async(page,context,network)=>{
  await lesson(page,'piece-protection');
  await advance(page,'review');
  await advance(page);
  assert.equal(await page.locator('.protection-candidate').count(),2);
  assert.ok(await page.locator('#message p').isVisible());
  await square(page,'b6').click();
  await phase(page,'feedback');
  await advance(page);
  for(const [sq,next] of [['g6','playing'],['e4','playing'],['b6','finished']]){
   await square(page,sq).click();
   await phase(page,'review');
   await advance(page,next);
  }
  const p=await progress(page);
  assert.deepEqual(p.achievements['protection-knight-b'],{assisted:true,independent:false});
  assert.deepEqual(p.achievements['protection-rook-b'],{assisted:false,independent:true});
  assert.ok(p.completed.includes('piece-protection'));
  assert.equal(await page.locator('#total-stars').innerText(),'123');
  assert.ok(network.events.every(e=>!e.exerciseId.startsWith('protection-')));
 },options);

 await scenario(origin,entry,'exchange lessons: retake, hint persists after reload, both colours',async page=>{
  await settings(page);
  await lesson(page,'reply-capture');
  assert.match(await square(page,'d4').getAttribute('class'),/last-to/);
  await advance(page,'review');await advance(page);
  await move(page,'g6f5');await phase(page,'review');await advance(page);
  await page.locator('#hint-button').click();
  await page.reload();
  await page.locator('#choose-learning').click();
  await page.locator('#learning-next-button').click();
  await phase(page,'playing');
  assert.equal((await progress(page)).resume.index,2);
  await move(page,'e2e4');await phase(page,'review');await advance(page);
  await move(page,'e7e5');await phase(page,'review');await advance(page,'finished');
  const p=await progress(page);
  assert.deepEqual(p.achievements['reply-rook-w'],{assisted:true,independent:false});
  assert.deepEqual(p.achievements['reply-rook-b'],{assisted:false,independent:true});
 },options);

 await scenario(origin,entry,'exchange lessons: first capture and animated reply, menu cancellation, mobile geometry',async page=>{
  await lesson(page,'simple-exchange');
  await primary(page);
  const flight=page.locator('[data-move-flight]');
  await flight.waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-square="d4"]').ariaLabel.includes('белая ладья'));
  await flight.waitFor();
  assert.equal((await progress(page)).achievements['exchange-rook-w'],undefined);
  await page.locator('#menu-button').click();
  await page.locator('#menu-button').click();
  await phase(page,'demo');
  assert.match(await square(page,'d4').getAttribute('aria-label'),/чёрная ладья/);
  assert.equal((await progress(page)).achievements['exchange-rook-w'],undefined);
  await primary(page);
  await page.waitForFunction(()=>document.querySelector('[data-square="d4"]').ariaLabel.includes('белая ладья'));
  await flight.waitFor();
  await page.setViewportSize({width:411,height:914});
  await flight.waitFor({state:'detached'});
  await phase(page,'demo');
  assert.match(await square(page,'d4').getAttribute('aria-label'),/чёрная ладья/);
  assert.equal((await progress(page)).achievements['exchange-rook-w'],undefined);
  await advance(page,'review');
  assert.match(await square(page,'d4').getAttribute('class'),/last-to/);
  await advance(page);
  await page.setViewportSize({width:700,height:320});
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight);
  for(const [uci,next] of [['f6e4','playing'],['b2e5','playing'],['h4e4','finished']]){
   await move(page,uci);await phase(page,'review');await advance(page,next);
  }
  const p=await progress(page);
  assert.deepEqual(p.achievements['exchange-rook-b'],{assisted:false,independent:true});
  assert.match(await square(page,'e4').getAttribute('aria-label'),/белая ладья/);
  for(const name of ['h4','e2'])assert.match(await square(page,name).getAttribute('aria-label'),/пустая клетка/);
 },options);
}
