// Extended acceptance and fault-injection tests. Uses isolated browser storage per case.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const catalog = require('../data/catalog.json');
const BASE = process.env.QA_URL || 'http://127.0.0.1:8081';
const KEY = 'channel-atlas.library.v1';
const mike = Object.values(catalog.channels).find(c => c.name === 'Doctor Mike' && c.url.includes('UC0QH'));
const results = [];
let browser;
const folderButton = (page, name, count) => page.getByRole('button', { name: `Open ${name}, ${count} channels`, exact: true });
const createButton = page => page.getByRole('button', { name: 'Create folder', exact: true }).last();
async function ready(page) { await page.goto(BASE); await page.getByRole('button', { name: 'Explore as guest', exact: true }).click(); await page.getByText('Find your next rabbit hole.', { exact: true }).waitFor(); }
async function library(page) { await page.getByRole('tab', { name: /My library/ }).click(); }
async function create(page, name) { await createButton(page).click(); await page.getByRole('textbox', { name: 'Folder name' }).fill(name); await createButton(page).click(); }
async function saved(page) {
  await page.waitForFunction(key => { const raw = localStorage.getItem(key); return raw && JSON.parse(raw).version === 1; }, KEY);
  await page.getByText('Saving…', { exact: true }).waitFor({ state: 'hidden' });
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
}
async function scenario(name, fn, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const start = Date.now();
  try {
    const detail = await fn(page, context);
    assert.deepEqual(errors, [], 'No uncaught browser exceptions');
    results.push({ name, status: 'PASS', durationMs: Date.now() - start, detail });
  } catch (e) {
    await page.screenshot({ path: `artifacts/qa/failure-${results.length + 1}.png` }).catch(() => {});
    results.push({ name, status: 'FAIL', durationMs: Date.now() - start, error: e.message, browserErrors: errors });
  } finally { await context.close(); }
  console.log(`${results.at(-1).status}: ${name}`);
}

(async () => {
  fs.mkdirSync('artifacts/qa', { recursive: true });
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
  await scenario('Cold start, catalog totals and all root topics', async page => {
    await ready(page);
    await page.getByText('29,798', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Open .* channels$/ }).count(), catalog.folders[catalog.rootId].folderIds.length);
    return { startupMs: await page.evaluate(() => performance.now()) };
  });
  await scenario('Browse nested original paths and return using breadcrumbs', async page => {
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await folderButton(page, 'Health', '5').click();
    await page.getByRole('button', { name: 'All topics', exact: true }).click();
    await page.getByText('Find your next rabbit hole.', { exact: true }).waitFor();
  });
  await scenario('Case-insensitive search, empty results and clear', async page => {
    await ready(page);
    const input = page.getByRole('textbox', { name: 'Search channels and topics' });
    await input.fill('dOcToR mIkE'); await page.getByText('Doctor Mike', { exact: true }).first().waitFor();
    await input.fill('zzzzNoMatchingChannel_938472'); await page.getByText('No channels found', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Clear search' }).click(); await page.getByText('Pick a direction', { exact: true }).waitFor();
  });
  await scenario('Global versus current-branch search scope', async page => {
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.getByRole('textbox', { name: 'Search channels and topics' }).fill('health');
    await page.getByRole('button', { name: 'This folder & subfolders', exact: true }).click();
    await page.getByText('12 results', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Entire map', exact: true }).click();
    await page.getByText('12 results', { exact: true }).waitFor({ state: 'hidden' });
    assert.ok(await page.getByRole('link', { name: /on YouTube$/ }).count() > 0);
  });
  await scenario('Whitespace query behaves as an empty query', async page => {
    await ready(page); await page.getByRole('textbox', { name: 'Search channels and topics' }).fill('   ');
    await page.getByText('Pick a direction', { exact: true }).waitFor();
    await page.getByText('29,798', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Entire map', exact: true }).count(), 0);
  });
  await scenario('First folder from channel assignment preserves the channel', async page => {
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.getByRole('button', { name: 'Add Doctor Mike to folders', exact: true }).click();
    await page.getByRole('button', { name: 'Create a folder', exact: true }).click();
    await page.getByRole('textbox', { name: 'Folder name' }).fill('Medicine'); await createButton(page).click();
    const value = await saved(page);
    assert.ok(value.bookmarks[mike.id]?.includes(value.collections[0].id), 'Channel should be bookmarked and assigned to the newly created folder');
  });
  await scenario('Folder validation: blank, trim, duplicate case and cancel', async page => {
    await ready(page); await library(page); await create(page, '   ');
    await page.getByText('Give this folder a name.', { exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Folder name' }).fill('  Science  '); await createButton(page).click();
    await folderButton(page, 'Science', '0').waitFor();
    await create(page, 'sCIENCE'); await page.getByText('A folder with that name already exists here.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const value = await saved(page); assert.equal(value.collections.length, 1); assert.equal(value.collections[0].name, 'Science');
  });
  await scenario('Multiple folder assignment, unassignment, unbookmark and reload', async page => {
    await ready(page); await library(page); await create(page, 'A'); await create(page, 'B');
    await page.getByRole('tab', { name: 'Explore the map' }).click(); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.getByRole('button', { name: 'Add Doctor Mike to folders', exact: true }).click();
    await page.getByRole('checkbox', { name: 'A', exact: true }).click(); await page.getByRole('checkbox', { name: 'B', exact: true }).click();
    await page.getByRole('checkbox', { name: 'A', exact: true }).click(); await page.getByRole('button', { name: 'Done', exact: true }).click();
    let value = await saved(page); assert.equal(value.bookmarks[mike.id].length, 1);
    await page.getByRole('button', { name: 'Remove bookmark for Doctor Mike', exact: true }).click();
    value = await saved(page); assert.ok(!Object.hasOwn(value.bookmarks, mike.id));
    await page.reload(); await library(page); await folderButton(page, 'B', '0').click(); await page.getByText('Make room for your favorites.', { exact: true }).waitFor();
  });
  await scenario('Storage quota failure is visible, retry persists pending changes', async page => {
    await page.addInitScript(() => {
      const original = Storage.prototype.setItem;
      window.qaFailWrites = true;
      Storage.prototype.setItem = function(key, value) { if (key === 'channel-atlas.library.v1' && window.qaFailWrites) throw new DOMException('Quota exceeded', 'QuotaExceededError'); return original.call(this, key, value); };
    });
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.getByRole('button', { name: 'Bookmark Doctor Mike', exact: true }).click();
    const retry = page.getByRole('button', { name: 'Changes haven’t saved. Tap to retry.' }); await retry.waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), null);
    await page.evaluate(() => window.qaFailWrites = false); await retry.click();
    const value = await saved(page); assert.ok(Object.hasOwn(value.bookmarks, mike.id));
    await retry.waitFor({ state: 'hidden' });
  });
  await scenario('Corrupt storage is protected and can be recovered with retry', async page => {
    await ready(page); await page.evaluate(key => localStorage.setItem(key, '{broken'), KEY); await page.reload();
    await page.getByRole('button', { name: 'Retry loading', exact: true }).waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEY), '{broken');
    await page.evaluate(key => localStorage.removeItem(key), KEY); await page.getByRole('button', { name: 'Retry loading', exact: true }).click();
    await page.getByText('Find your next rabbit hole.', { exact: true }).waitFor();
  });
  await scenario('Read failure retries without overwriting existing saved data', async page => {
    const seed = { version: 1, bookmarks: { [mike.id]: [] }, collections: [] };
    await page.addInitScript(({ key, seed }) => {
      const original = Storage.prototype.getItem;
      localStorage.setItem(key, JSON.stringify(seed)); window.qaFailReads = true;
      Storage.prototype.getItem = function(k) { if (k === key && window.qaFailReads) throw new Error('Storage unavailable'); return original.call(this, k); };
    }, { key: KEY, seed });
    await page.goto(BASE); await page.getByRole('button', { name: 'Explore as guest', exact: true }).click(); await page.getByRole('button', { name: 'Retry loading', exact: true }).waitFor();
    await page.evaluate(() => window.qaFailReads = false); await page.getByRole('button', { name: 'Retry loading', exact: true }).click();
    await library(page); await page.getByText('Doctor Mike', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY), seed);
  });
  await scenario('Offline folder browsing and search after initial load', async (page, context) => {
    await ready(page); await page.waitForFunction(() => Array.from(document.fonts).some(f => f.status === 'loaded'));
    await context.setOffline(true); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.getByRole('textbox', { name: 'Search channels and topics' }).fill('Doctor Mike'); await page.getByText('Doctor Mike', { exact: true }).first().waitFor();
  });
  await scenario('Valid and unresolved channel actions use safe YouTube URLs', async page => {
    await page.addInitScript(() => { window.qaLinks = []; window.open = url => { window.qaLinks.push(url); return null; }; });
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.getByRole('link', { name: 'Open Doctor Mike on YouTube', exact: true }).click();
    assert.equal(await page.evaluate(() => window.qaLinks[0]), mike.url);
    await page.getByRole('textbox', { name: 'Search channels and topics' }).fill('Aaj Tak');
    const fallback = page.getByRole('link', { name: 'Find Aaj Tak on YouTube', exact: true }); await fallback.waitFor(); await fallback.click();
    const links = await page.evaluate(() => window.qaLinks); const url = new URL(links[1]);
    assert.equal(url.hostname, 'www.youtube.com'); assert.equal(url.pathname, '/results'); assert.equal(url.searchParams.get('search_query'), 'Aaj Tak');
  });
  await scenario('Mobile phone, tablet, landscape and narrow widths have no horizontal overflow', async page => {
    await ready(page);
    for (const [width, height] of [[320, 568], [375, 812], [768, 1024], [812, 375], [900, 700], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      // useWindowDimensions updates asynchronously after the browser resize event.
      await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}x${height}`);
      await page.screenshot({ path: `artifacts/qa/layout-${width}x${height}.png` });
    }
  });
  await scenario('Folder assignment dialog actions remain visible in phone landscape', async page => {
    await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ version: 1, bookmarks: {}, collections: Array.from({ length: 30 }, (_, i) => ({ id: `f${i}`, name: `Folder ${i}`, parentId: null })) })), KEY);
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.setViewportSize({ width: 812, height: 375 });
    await page.getByRole('button', { name: 'Add Doctor Mike to folders', exact: true }).click();
    const done = page.getByRole('button', { name: 'Done', exact: true });
    await done.scrollIntoViewIfNeeded(); const bounds = await done.boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 375, `Done button must fit the viewport, got ${JSON.stringify(bounds)}`);
    await done.click();
  });
  await scenario('Search response time and large-result rendering stay bounded', async page => {
    await ready(page); const start = Date.now();
    await page.getByRole('textbox', { name: 'Search channels and topics' }).fill('a');
    await page.getByRole('link', { name: /on YouTube$/ }).first().waitFor();
    const elapsed = Date.now() - start;
    const rendered = await page.getByRole('link', { name: /on YouTube$/ }).count();
    assert.ok(elapsed < 3000, `Search took ${elapsed}ms`); assert.ok(rendered < 250, `${rendered} rows mounted`);
    return { responseMs: elapsed, renderedChannelRows: rendered };
  });
  await scenario('Unicode folder names, 80-character limit, keyboard submit and Escape', async page => {
    await ready(page); await library(page);
    await createButton(page).click();
    const input = page.getByRole('textbox', { name: 'Folder name' });
    await input.fill('विज्ञान & Café'); await input.press('Enter');
    await folderButton(page, 'विज्ञान & Café', '0').waitFor();
    await createButton(page).click(); await input.fill('x'.repeat(120)); assert.equal((await input.inputValue()).length, 80);
    await input.press('Escape'); await input.waitFor({ state: 'hidden' });
    assert.equal((await saved(page)).collections.length, 1);
  });
  await scenario('Rapid bookmark updates persist the final state', async page => {
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    for (let i = 0; i < 21; i++) {
      await page.getByRole('button', { name: `${i % 2 ? 'Remove bookmark for' : 'Bookmark'} Doctor Mike`, exact: true }).click();
    }
    assert.ok(Object.hasOwn((await saved(page)).bookmarks, mike.id));
    await page.reload(); await library(page); await page.getByText('Doctor Mike', { exact: true }).waitFor();
  });
  await scenario('Library search excludes channels that are not bookmarked', async page => {
    await ready(page); await folderButton(page, 'Doctor/Medicine/Health', '12').click();
    await page.getByRole('button', { name: 'Bookmark Doctor Mike', exact: true }).click(); await library(page);
    const search = page.getByRole('textbox', { name: 'Search bookmarked channels' });
    await search.fill('Doctor Mike'); await page.getByText('1 results', { exact: true }).waitFor();
    await search.fill('doctordude'); await page.getByText('No channels found', { exact: true }).waitFor();
  });
  await browser.close();
  const summary = { executedAt: new Date().toISOString(), browser: 'Headless Microsoft Edge', baseUrl: BASE, passed: results.filter(r => r.status === 'PASS').length, failed: results.filter(r => r.status === 'FAIL').length, results };
  fs.writeFileSync('artifacts/qa/results.json', JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  process.exitCode = summary.failed ? 1 : 0;
})().catch(async e => { console.error(e); if (browser) await browser.close(); process.exitCode = 1; });
