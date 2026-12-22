import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const child = spawn(process.execPath, ['../server/index.js'], {
  env: {
    ...process.env,
    DB_PATH: ':memory:',
    PORT: '0',
    REDIS_URL: '',
    GROQ_API_KEY: '',
    LLM_API_KEY: '',
    LLM_API_BASE: '',
  },
});
child.stderr.pipe(process.stderr);
const browser = await chromium
  .launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true })
  .catch((e) => {
    child.kill();
    throw e;
  });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  const base = (await once(child.stdout, 'data'))[0].toString().match(/http:\/\/localhost:\d+/)[0];
  page.setDefaultTimeout(8000);
  await page.goto(base);
  await page.waitForSelector('.live', { timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'desktop.png' });
  for (const width of [1024, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 390) await page.screenshot({ path: 'mobile.png' });
    assert(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth));
  }
  await page.getByRole('button', { name: 'Scorecard' }).click();
  await page.locator('table').first().waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 8000 });
  await page.context().setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Scorecard' }).click({ timeout: 4000 });
  assert((await page.locator('table').count()) >= 2);
  console.log('Offline scorecard works');
  await page.context().setOffline(false);
  await page.reload();
  await page.waitForSelector('.live');
  for (const name of ['Leaderboard', 'Ask the match', 'Sign in', 'Wicket alerts']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.locator('dialog').waitFor();
    await page.keyboard.press('Escape');
  }
  console.log('Navigation works');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('New to Krikbuzz?', { exact: false }).click();
  await page.locator('[name=name]').fill('Browser Fan');
  await page.locator('[name=email]').fill('fan@example.org');
  await page.locator('[name=password]').fill('sample-user');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Browser Fan' }).waitFor();
  await page.locator('.options button').first().click();
  await page.getByText('Prediction locked').waitFor();
  await page.getByRole('button', { name: 'Jump to fan chat' }).click();
  await page.getByLabel('Message', { exact: true }).fill('Well played!');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByText('Well played!', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Ask the match' }).click();
  await page.getByText('Who is the top scorer?').click();
  await page.locator('.answer').waitFor();
  assert.match(await page.locator('.answer').innerText(), /leads the scoring/);
  console.log('Signup, prediction, chat and match questions work');
} finally {
  child.kill();
  await browser.close();
}
