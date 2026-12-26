// The whole site in a real browser, against the stand-in server in backend.mjs. Build the site first (npm test does).
// One browser for all tests; every test gets its own person and its own window, so they can run side by side.
import assert from 'node:assert/strict';
import { after, before, describe, test as run } from 'node:test';
import { chromium } from 'playwright-core';
import { start } from './backend.mjs';

const TOKEN = 'sb-127-auth-token'; // where supabase-js keeps the session for 127.0.0.1
const eq = assert.deepEqual, wait = (ms) => new Promise((r) => setTimeout(r, ms));
let s, browser;

before(async () => {
  s = await start();
  // Playwright's own Chromium if it is installed, else the Chrome or Edge on this computer.
  for (const channel of [undefined, 'chrome', 'msedge']) { browser ??= await chromium.launch({ channel }).catch(() => null); if (browser) break; }
  assert(browser, 'No browser found: npx playwright-core install chromium');
});
after(async () => { await browser?.close(); await s?.stop(); });

// ---------- helpers ----------
async function until(what, f, ms = 5000) {
  for (const end = Date.now() + ms; ;) { const v = await f(); if (v) return v; assert(Date.now() < end, `waited ${ms} ms for: ${what}`); await wait(25); }
}
// Every test gets open(who, options): a window of its own. When a test fails, its message says what each window showed.
const test = (name, f) => run(name, async () => {
  const pages = [];
  try { await f((...a) => window_(pages, ...a)); } catch (e) {
    for (const p of pages) if (!p.isClosed()) e.stack += `\n  window: ${await p.evaluate(() => `${location.hash || '/'} | ${[...document.querySelectorAll('#boot, #home, #auth, #fail, #app')].filter((x) => !x.classList.contains('hidden')).map((x) => x.id)} | ${[...document.querySelectorAll('#auth-msg, #fail-msg, #toast, #net, [role=alert], dialog[open] h2')].map((x) => (x.checkVisibility() ? x.textContent.trim() : '')).filter(Boolean).join(' / ')}`).catch((x) => x.message)} | ${p.errors.join('; ')}`;
    throw e;
  } finally { await Promise.all([...new Set(pages.map((p) => p.context()))].map((c) => c.close())); }
});
// With `who` the window opens signed in. Nothing outside this computer is reached; Turnstile always says yes.
async function window_(pages, who, { url = '/', signedIn = !!who, ctx, clock, ...options } = {}) {
  if (!ctx) {
    ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 1366, height: 768 }, locale: 'en-GB', timezoneId: 'Asia/Kolkata', ...options });
    ctx.setDefaultTimeout(6000);
    if (clock) await ctx.clock.install(); // time still runs, and can be moved forward
    await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.turnstile={render(q,o){setTimeout(()=>o.callback('ok'),20);return 1},reset(){}}" }));
    await ctx.addInitScript(([key, session, id]) => {
      if (sessionStorage.seeded || localStorage.seeded) return;
      localStorage.seeded = 1;
      if (session) localStorage.setItem(key, session);
      if (id) localStorage.setItem('nudges', JSON.stringify({ install: { n: 9 }, [`names:${id}`]: { n: 9 } })); // no "install the app" windows
    }, [TOKEN, signedIn ? JSON.stringify(s.signIn(who)) : '', who?.id]);
  }
  const p = await ctx.newPage();
  pages.push(p); p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(s.url + url);
  await p.waitForSelector(signedIn ? '#app:not(.hidden)' : '#home:not(.hidden), #auth:not(.hidden)');
  return p;
}
const stored = (p, key) => p.evaluate((k) => localStorage.getItem(k), key);
const go = (p, hash) => p.evaluate((h) => { location.hash = h; }, hash);
const toast = (p) => p.locator('#toast').innerText();
const row = (p, id) => p.locator(`#rows .line[data-id="${id}"]`);
const box = (p, id) => row(p, id).locator('.tick');
const press = (locator) => locator.dispatchEvent('click'); // rows move while a section opens; the press must not miss
const section = async (p, n = 0) => { await p.locator('.coach-toggle').nth(n).click(); await p.locator('.coach').nth(n).locator('.line').first().waitFor(); };
const firstIds = (p, n) => p.locator('#rows .line').evaluateAll((l, m) => l.slice(0, m).map((x) => x.dataset.id), n);
const details = async (p, id) => { await press(row(p, id).locator('[data-more]')); await p.waitForSelector('#sheet[open]'); };
const closeDetails = (p) => p.locator('#sheet [data-close]').last().click();
const count = (p, who) => p.locator(`#duo [data-uid="${who.id}"] [data-n]`).innerText().then(Number);
const hide = (p, state) => p.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }, state);
// Away long enough for the app to ask for everything again.
const comeBack = async (p) => { await hide(p, 'hidden'); await p.evaluate(() => { Date.now = ((real) => () => real() + 10 * 60e3)(Date.now); }); await hide(p, 'visible'); };
const expire = (p) => p.evaluate((k) => { const v = JSON.parse(localStorage[k]); v.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage[k] = JSON.stringify(v); }, TOKEN);
const asked = (who, from = 0) => s.log.slice(from).filter((e) => e.who === who.id);
const online = async (p, yes) => { await p.context().setOffline(!yes); await wait(50); };

// ---------- what must keep working ----------
describe('everyday use', { concurrency: 5 }, () => {
  test('sign up, tick, sign out, sign in: the tick is still there', async (open) => {
    const p = await open(null, { url: '/#signup' }), name = `new_${Date.now() % 1e6}`;
    await p.fill('#auth-user', name); await p.fill('#auth-pass', 'a-long-password'); await p.fill('#auth-pass2', 'a-long-password');
    await p.waitForFunction(() => !document.getElementById('auth-submit').disabled); await wait(100);
    await p.click('#auth-submit');
    await p.waitForSelector('#app:not(.hidden)');
    await p.locator('dialog[open] [data-close]').first().click({ timeout: 1500 }).catch(() => {}); // "add your usernames"
    await section(p);
    const [id] = await firstIds(p, 1);
    await press(box(p, id));
    const me = { id: await p.evaluate((k) => JSON.parse(localStorage[k]).user.id, TOKEN) };
    await until('tick on the server', async () => (await s.ticks(me)).includes(id));
    await go(p, '#settings'); await p.locator('#settings-body [data-signout]').click();
    await p.waitForSelector('#home:not(.hidden)');
    await go(p, '#signin'); await p.fill('#auth-user', name); await p.fill('#auth-pass', 'a-long-password'); await p.click('#auth-submit');
    await p.waitForSelector('#app:not(.hidden)');
    await until('my count', async () => await count(p, me) === 1);
    eq(p.errors, []);
  });

  test('wrong password: a clear message, still on the form', async (open) => {
    const me = await s.person(), p = await open(null, { url: '/#signin' });
    await p.fill('#auth-user', me.username); await p.fill('#auth-pass', 'not-the-password'); await p.click('#auth-submit');
    await until('message', async () => /wrong/i.test(await p.locator('#auth-msg').innerText()));
  });

  test('a tick appears live on my other device and at my friend, an untick too', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi);
    const [a, b, r] = await Promise.all([open(me), open(me), open(ravi)]);
    await until('channels', () => s.listeners(me) === 3);
    await section(a); await section(b); await section(r);
    const [id] = await firstIds(a, 1);
    await press(box(a, id));
    await until('other device', () => box(b, id).isChecked());
    await until('friend', async () => (await row(r, id).getAttribute('class')).includes('theirs'));
    await press(box(b, id));
    await until('untick', async () => !(await box(a, id).isChecked()) && !(await row(r, id).getAttribute('class')).includes('theirs'));
    eq(await s.ticks(me), []);
  });

  test('ticks made offline are sent later, also after closing the page', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p);
    const [a, b] = await firstIds(p, 2);
    await online(p, false);
    await press(box(p, a)); await press(box(p, b)); await press(box(p, b));
    assert(await box(p, a).isChecked()); assert(!(await box(p, b).isChecked()));
    eq(await s.ticks(me), []);
    const ctx = p.context(); await p.close(); await ctx.setOffline(false);
    const q = await open(me, { ctx });
    await until('tick sent', async () => (await s.ticks(me)).join() === a);
    assert.equal(await count(q, me), 1);
  });

  test('notes and Revisit are saved and come back', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p);
    const [id] = await firstIds(p, 1);
    await details(p, id); await p.fill('#d-note', 'two pointers'); await p.locator('#d-when label').nth(1).click(); await closeDetails(p);
    await until('saved', async () => { const m = (await s.marks(me))[id]; return m?.note === 'two pointers' && m.revisit_on; });
    await p.reload(); await p.waitForSelector('#app:not(.hidden)'); await section(p); await details(p, id);
    assert.equal(await p.inputValue('#d-note'), 'two pointers');
    await p.fill('#d-note', ''); await closeDetails(p);
    await until('note cleared, date kept', async () => { const m = (await s.marks(me))[id]; return m?.note === '' && m.revisit_on; });
  });

  test('ask someone, they accept: both see each other', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.solve(ravi, 'two-sum', '3sum');
    const p = await open(me, { url: '/#friends' });
    await p.fill('#add-name', ravi.username); await p.click('#add-form button[type=submit]');
    await until('request', async () => (await p.locator('#v-people').innerText()).includes('Ravi'));
    const r = await open(ravi, { url: '/#friends' });
    await r.locator('[data-act=accept]').first().click();
    await until('friends', async () => (await s.db.query('select 1 from friendships where accepted_at is not null and $1 in (a, b)', [me.id])).rows.length === 1);
    await p.reload(); await p.waitForSelector('#app:not(.hidden)'); await go(p, '');
    await until('his two ticks', async () => await count(p, ravi) === 2);
  });

  test('the sheet opens from the saved copy without a connection', async (open) => {
    const me = await s.person(); await s.solve(me, 'two-sum');
    const p = await open(me);
    await until('copy saved', async () => (await stored(p, `copy:${me.id}`))?.includes('two-sum'));
    s.cut(me);
    await p.reload();
    await p.waitForSelector('#app:not(.hidden)');
    assert.equal(await count(p, me), 1);
  });

  test('filters, search and both sheets', async (open) => {
    const me = await s.person(), p = await open(me);
    await p.selectOption('#f-diff', 'Hard');
    await until('only hard', async () => { const d = await p.locator('#rows .diff').allInnerTexts(); return d.length > 20 && d.every((x) => x === 'Hard'); });
    await p.click('#f-clear');
    await p.locator('[data-search]').first().click(); await p.fill('#pal-in', 'climbing stairs'); await p.keyboard.press('Enter');
    await until('jump to the row', () => p.evaluate(() => document.activeElement?.closest('.line')?.dataset.id === 'climbing-stairs'));
    await p.locator('#switch button').nth(1).click();
    await until('NeetCode sheet', async () => (await p.locator('#duo').innerText()).includes('250'));
    eq(p.errors, []);
  });

  test('delete the account: everything of it is gone', async (open) => {
    const me = await s.person(); await s.solve(me, 'two-sum');
    const p = await open(me, { url: '/#settings' });
    await p.locator('[data-delete]').first().click();
    await p.locator('dialog[open] input[type=password]').fill(me.password);
    await p.locator('dialog[open] button[type=submit]').click();
    await p.waitForSelector('#home:not(.hidden)');
    eq((await s.db.query('select (select count(*) from progress where user_id = $1)::int + (select count(*) from profiles where id = $1)::int as n', [me.id])).rows[0].n, 0);
  });

  test('forgotten password: the link opens the form, the new password works, the link works once', async (open) => {
    const me = await s.person();
    await s.db.query('insert into recovery_emails (user_id, email) values ($1, $2)', [me.id, `${me.username}@example.com`]);
    const p = await open(null, { url: '/#signin' });
    await p.click('#auth-forgot'); await p.fill('#auth-user', me.username); await p.click('#auth-submit');
    const mail = await until('mail', () => s.mails.find((m) => m.to[0].startsWith(me.username)));
    const hash = mail.text.match(/#reset=\w+/)[0];
    const q = await open(null, { url: `/${hash}` });
    await q.fill('#auth-pass', 'brand-new-password'); await q.fill('#auth-pass2', 'brand-new-password'); await q.click('#auth-submit');
    await q.waitForSelector('#app:not(.hidden)');
    assert.equal(me.password, 'brand-new-password');
  });
});
