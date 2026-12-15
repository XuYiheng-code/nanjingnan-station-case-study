import {chromium} from '@playwright/test';
import {mkdir, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const out = 'artifacts/experience/responsive';
await mkdir(out, {recursive: true});
const browser = await chromium.launch({channel: 'chromium'}), results = [];
try {
  for (const [width, height] of [[320,568], [844,390], [1024,768], [1280,720], [1920,1080]]) {
    const context = await browser.newContext({viewport: {width, height}}), page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:5189/app.html?view=experience&qa=1');
    await page.locator('.experience-app[data-ready=true]').waitFor({timeout: 60000});
    if (width >= 1024) {
      const primary = await page.evaluate(() => {
        const panel = document.querySelector('.experience-side').getBoundingClientRect();
        return ['inspect', 'guide', 'brief_request'].map(id => {
          const rect = document.querySelector(`[data-action=${id}]`).getBoundingClientRect();
          return {id, visible: rect.top >= panel.top && rect.bottom <= panel.bottom};
        });
      });
      assert.ok(primary.every(item => item.visible), `Opening primary actions stay visible: ${JSON.stringify(primary)}`);
    }
    await page.evaluate(() => {window.__EXPERIENCE_TEST__.setPaused(true); window.__THREE_GAME_TEST_HOOKS__.setState('active-play');});
    await page.waitForTimeout(900);
    if (width === 844) {
      await page.getByRole('button', {name: '现场报告与行动', exact: false}).click();
      await page.locator('[data-action=inspect]').first().click();
      await page.getByRole('button', {name: '现场报告与行动', exact: false}).click();
    }
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      duplicateIds: [...document.querySelectorAll('[id]')].map(el => el.id).filter((id, i, all) => all.indexOf(id) !== i),
      clipped: [...document.querySelectorAll('.experience-header button,.experience-locations button,.experience-action,.experience-brand')]
        .filter(el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden')
        .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.textContent),
      actions: [...document.querySelectorAll('.experience-action')].map(el => ({height: el.getBoundingClientRect().height, width: el.getBoundingClientRect().width})),
    }));
    assert.equal(layout.overflow, false); assert.deepEqual(layout.clipped, []); assert.deepEqual(layout.duplicateIds, []);
    assert.ok(layout.actions.every(a => a.height === 0 || a.height >= 44));
    await page.screenshot({path: `${out}/${width}x${height}.png`});
    assert.deepEqual(errors, []); results.push({width,height,layout,errors}); await context.close();
  }
  await writeFile(`${out}/results.json`, JSON.stringify(results,null,2));
  console.log('Responsive checks passed at five additional sizes');
} finally {await browser.close();}
