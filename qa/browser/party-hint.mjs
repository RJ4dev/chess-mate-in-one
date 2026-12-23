import assert from 'node:assert/strict';

export async function partyHintAcceptance({origin, entry, scenario, release}) {
 for (const [id, route] of [
  ['local', '#choose-local'], ['computer', '#choose-computer'],
  ['pawn-local', '[data-pawn-mode="pawn-local"]'], ['pawn-computer', '[data-pawn-mode="pawn-computer"]'],
 ]) {
  await scenario(origin, entry, 'party hint preserves board and storage: ' + id, async page => {
   await page.setViewportSize({width:320,height:568});
   await page.locator(id.startsWith('pawn-')?'#choose-practice':'#choose-chess').click();
   await page.locator(route).click();
   const hint = page.locator('#hint-button');
   const state = () => page.evaluate(() => ({
    board:[...document.querySelectorAll('#board [data-square]')].map(cell=>cell.getAttribute('aria-label')),
    storage:Object.entries(localStorage).sort(([a],[b])=>a.localeCompare(b)),
   }));
   const before = await state();
   if (id==='computer') {
    await hint.click();
    await page.waitForFunction(()=>window.__qaTimerGate.queued>0);
    await page.locator('#pause-button').click();
    await release(page);
    assert.equal(await page.locator('#board .hint-to').count(),0);
    assert.equal(await hint.isEnabled(),false);
    await page.locator('#pause-button').click();
   } else await release(page);
   await hint.click();
   const target=page.locator('#board .hint-to');
   await target.waitFor({timeout:15000});
   assert.equal(await page.locator('#board .hint-from').count(),1);
   assert.deepEqual(await state(),before);
   await page.setViewportSize({width:700,height:320});
   assert.ok(await target.isVisible());
   await page.locator('#board .hint-from').click();
   assert.equal(await target.count(),0);
   await page.reload();
   assert.equal(await page.locator('#board .hint-to').count(),0);
  }, {reducedMotion:true});
 }
}
