import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { startFixture } from '../server/fixture.js';

const { base, stop } = await startFixture();
let browser;
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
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
  assert.equal(await page.evaluate(() => localStorage.getItem('kb_token')), null);
  assert(!(await page.evaluate(() => document.cookie)).includes('kb_session'));
  await page.reload();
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
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Browser Fan' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  assert(!(await page.context().cookies()).some((c) => c.name === 'kb_session'));
  console.log('Cookie session, prediction, chat, match questions and sign out work');
} finally {
  await stop();
  await browser?.close();
}
