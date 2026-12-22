import assert from 'node:assert/strict';

export async function menuSectionsAcceptance({origin, entry, scenario, login}) {
  await scenario(origin, entry, 'three sections and independent mini-game saves', async page => {
    const cards = page.locator('#mode-cards');
    const storage = key => page.evaluate(key => localStorage.getItem(key), key);
    const course = 'player:qa-a:mate-learning-v1';
    const mini = 'player:qa-a:mini-game:mate-learning-v1';
    const courseBefore = await storage(course);
    await page.setViewportSize({width: 320, height: 568});
    await page.locator('#menu-button').click();
    await page.locator('#settings-button').click();
    await page.locator('#move-animation-button').click();
    assert.equal(await page.locator('#move-animation-button').getAttribute('aria-pressed'), 'false');
    await page.locator('#close-modal').click();
    assert.deepEqual(await cards.locator('strong').allTextContents(),
      ['Учиться', 'Играть в шахматы', 'Мини-игры']);
    await page.locator('#choose-chess').click();
    assert.deepEqual(await cards.locator('strong').allTextContents(), ['Партия вдвоём', 'Против компьютера']);
    for (const width of [320, 700]) {
      await page.setViewportSize({width, height: width === 320 ? 568 : 320});
      const back = await page.locator('#home-back').boundingBox();
      assert.ok(back.height >= 44 && back.width >= 44);
      assert.ok(await cards.evaluate(el => el.scrollWidth <= el.clientWidth));
    }
    await page.locator('#home-back').click();
    await page.locator('#choose-practice').click();
    assert.deepEqual(await cards.locator('strong').allTextContents(), ['Мат за один ход', 'Найди шах', 'Спаси короля', 'Пешечный бой', 'Пешечный бой вдвоём']);
    await page.locator('#choose-mate').click();
    assert.equal(await page.locator('#hearts').isVisible(), true);
    await page.locator('#exit-button').click();
    await page.locator('#choose-practice').click();
    await cards.locator('[data-mini-game="mini-check"]').click();
    const saved = await storage(mini);
    assert.equal(JSON.parse(saved).resume.lessonId, 'mini-check');
    assert.equal(await storage(course), courseBefore);
    await page.reload();
    await page.locator('#choose-practice').click();
    await cards.locator('[data-mini-game="mini-check"]').click();
    assert.equal(await storage(mini), saved);
    await login(page, 'b');
    await page.locator('#choose-practice').click();
    await cards.locator('[data-mini-game="mini-save"]').click();
    assert.equal(JSON.parse(await storage('player:qa-b:mini-game:mate-learning-v1')).resume.lessonId, 'mini-save');
    assert.equal(await storage(mini), saved);
  }, {miniGameProfiles: ['a', 'b']});

  const oldResume = {lessonId: 'mini-check', index: 2, seed: 3};
  const oldCourse = {version: 1, achievements: {}, completed: [], seen: [], resume: oldResume};
  await scenario(origin, entry, 'legacy mini-game cursor opens in the new section', async page => {
    await page.locator('#choose-learning').click();
    await page.locator('#mode-cards [data-lesson="check"]').click();
    await page.locator('#exit-button').click();
    await page.locator('#choose-practice').click();
    await page.locator('[data-mini-game="mini-check"]').click();
    const [mini, course] = await page.evaluate(() => [
      JSON.parse(localStorage.getItem('player:qa-a:mini-game:mate-learning-v1')),
      JSON.parse(localStorage.getItem('player:qa-a:mate-learning-v1'))
    ]);
    assert.deepEqual(mini.resume, oldResume);
    assert.equal(course.resume.lessonId, 'check');
  }, {seed: {'player:qa-a:mate-learning-v1': JSON.stringify(oldCourse)}, miniGameProfiles: ['a'], learningProfiles: ['a']});

  await scenario(origin, entry, 'course keeps direct practice and quest navigation', async page => {
    await page.locator('#choose-learning').click();
    await page.locator('#choose-quest').click();
    await page.locator('#home-back').click();
    await page.locator('#mode-cards [data-lesson="check"]').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('player:qa-a:mate-learning-v1')));
    assert.equal(saved.resume.lessonId, 'check');
    assert.equal(await page.evaluate(() => localStorage.getItem('player:qa-a:mini-game:mate-learning-v1')), null);
  }, {learningProfiles: ['a']});
}
