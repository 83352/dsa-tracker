// The whole site in a real browser, against the stand-in server in backend.mjs. Build the site first (npm test does).
// One browser for all tests; every test gets its own person and its own window, so they can run side by side.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test as run } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from '../scripts/dev.mjs';
import { start } from './backend.mjs';

const TOKEN = 'sb-127-auth-token'; // where supabase-js keeps the session for 127.0.0.1
const eq = assert.deepEqual, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ROWS = JSON.parse(fs.readFileSync(new URL('../data/problems.json', import.meta.url))).sheets[0].rows, A2Z = ROWS.map((r) => r[0]);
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
// live: errors are reported as on the live site (elsewhere steps.js only collects them).
async function window_(pages, who, { url = '/', site = s, signedIn = !!who, ctx, clock, live, ...options } = {}) {
  if (!ctx) {
    ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 1366, height: 768 }, locale: 'en-GB', timezoneId: 'Asia/Kolkata', ...options });
    ctx.setDefaultTimeout(6000);
    if (clock) await ctx.clock.install(clock.time ? clock : {}); // time still runs, and can be moved forward
    await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.turnstile={render(q,o){(this.reset=()=>setTimeout(()=>o.callback('ok'),20))();return 1}}" }));
    if (live) await ctx.route(/\/steps\.js/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace(/https:\/\/\w+\.supabase\.co/, s.url).replace("'dsamates.vercel.app'", "'127.0.0.1'") }); });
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
  await p.goto(site.url + url);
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
const focus = (p, inside) => p.evaluate((q) => { const el = document.activeElement?.closest(q); return el && (el.dataset.id || el.dataset.row || el.textContent); }, inside);
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const holdEnter = async (p) => { for (const ms of [550, 40, 40, 40]) { await p.keyboard.down('Enter'); await wait(ms); } await p.keyboard.up('Enter'); }; // the first repeat comes after half a second
const visible = (p, ...ids) => p.evaluate((l) => l.filter((id) => document.getElementById(id)?.checkVisibility()), ids);
async function swipe(p, x, y, dy) { // one finger, about 0.2 seconds
  const c = p.cdp ??= await p.context().newCDPSession(p), t = (type, ...touchPoints) => c.send('Input.dispatchTouchEvent', { type, touchPoints });
  await t('touchStart', { x, y });
  for (let i = 1; i <= 12; i++) { await t('touchMove', { x, y: y + dy * i / 12 }); await wait(16); }
  await t('touchEnd'); await wait(200);
}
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
    await until('only hard', async () => { const d = await p.locator('#rows .diff').allTextContents(); return d.length > 20 && d.every((x) => x === 'Hard'); });
    await p.click('#f-clear');
    await p.locator('[data-search]').first().click(); await p.fill('#pal-in', 'climbing stairs'); await p.keyboard.press('Enter');
    await until('jump to the row', () => p.evaluate(() => document.activeElement?.closest('.line')?.dataset.id === 'climbing-stairs'));
    await p.locator('#switch button').nth(1).click();
    await until('NeetCode sheet', async () => (await p.locator('#duo').innerText()).includes('250'));
    eq(p.errors, []);
  });

  test('search: names, signs, other scripts, other sheet, many results, from another page', async (open) => {
    const me = await s.person(), two = [await s.person('రవి కుమార్'), await s.person('రవి తేజ')]; for (const f of two) await s.befriend(me, f); // one of them is on the sheet, search offers the other
    const p = await open(me, { url: '/#progress' }), results = async (q) => { await p.fill('#pal-in', q); return p.locator('#pal-list li').allInnerTexts(); };
    await p.locator('[data-search]:visible').first().click();
    const has = async (q, text) => { const list = await results(q); assert(list.slice(0, 3).some((t) => t.includes(text)), `${q}: ${list.slice(0, 3)}`); };
    await has('pow(x, n)', 'Pow'); await has('two-sum', 'Two Sum'); await has('0/1 knapsack', 'Knapsack'); await has('house robber', 'non adjacent'); // its name on the other sheet
    await has('రవి', 'Compare with రవి');
    assert.equal([...await results(`@${two[0].username}`), ...await results(`@${two[1].username}`)].filter((t) => t.includes('Compare with రవి')).length, 1);
    assert.match((await results('?'))[0], /Nothing matches/);
    assert((await results('array')).length > 60); assert.equal(await p.locator('#pal-more').innerText(), '');
    await results('a'); assert.match(await p.locator('#pal-more').innerText(), /Showing 100 of \d{3}/);
    await results('climbing stairs'); await p.keyboard.press('Enter');
    await until('on the sheet, at its row', () => p.evaluate(() => !location.hash && document.activeElement?.closest('.line')?.dataset.id === 'climbing-stairs' && document.activeElement.checkVisibility()));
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
    await p.click('#auth-forgot'); await p.fill('#auth-user', me.username);
    await p.route('**/functions/v1/recover', (r) => r.fulfill({ status: 500, json: { error: 'Something went wrong on our side.' } }), { times: 1 });
    await p.click('#auth-submit'); await until('our fault', async () => /on our side/.test(await p.locator('#auth-msg').innerText())); await p.click('#auth-submit');
    const mail = await until('mail', () => s.mails.find((m) => m.to[0].startsWith(me.username)));
    const hash = mail.text.match(/#reset=\w+/)[0];
    const save = async (q, password) => { await q.waitForSelector('#confirm-row:not(.hidden)'); eq(await q.evaluate(() => location.hash), ''); await q.fill('#auth-pass', password); await q.fill('#auth-pass2', password); await q.click('#auth-submit'); };
    await go(p, hash); await save(p, 'brand-new-password'); // in the window that is already open, as the installed app does
    await p.waitForSelector('#app:not(.hidden)'); assert.equal(me.password, 'brand-new-password');
    const q = await open(null, { url: `/${hash}` }); await save(q, 'another-password');
    await until('used up', async () => /expired or was already used/.test(await q.locator('#auth-msg').innerText())); assert.equal(me.password, 'brand-new-password');
  });

  test('the answer to a sign-up gets lost: trying again opens the account; a name of someone else stays taken', async (open) => {
    const ravi = await s.person('Ravi'), p = await open(null, { url: '/#signup' }), name = `lost_${Date.now() % 1e6}`, msg = () => p.locator('#auth-msg').innerText();
    const send = async (user) => { await p.fill('#auth-user', user); await p.fill('#auth-pass', 'a-long-password'); await p.fill('#auth-pass2', 'a-long-password'); await wait(100); await p.click('#auth-submit'); };
    await send(ravi.username); await until('taken', async () => /taken/.test(await msg()));
    await p.route('**/functions/v1/signup', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await send(name); await until('no answer', async () => /connection/.test(await msg()));
    await send(name); await p.waitForSelector('#app:not(.hidden)');
  });

  test('Up next: the first one left in the section I last ticked in', async (open) => {
    const me = await s.person(), arrays = ROWS.filter((r) => r[4] === 2).map((r) => r[0]);
    for (const [id, days] of [[arrays[0], 1], [arrays[2], 2], [A2Z[0], 5]]) await s.db.query('insert into progress (user_id, problem_id, done_at) values ($1, $2, now() - make_interval(days => $3))', [me.id, id, days]);
    const p = await open(me); eq(await p.locator('#next [data-next-done]').getAttribute('data-next-done'), arrays[1]);
  });

  test('today starts at midnight here, not in London', async (open) => {
    const me = await s.person(), night = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() - 864e5)}T01:00+05:30`).getTime(); // yesterday, one o'clock at night
    for (const [id, minutes] of [[A2Z[0], 50], [A2Z[1], 70]]) await s.db.query('insert into progress (user_id, problem_id, done_at) values ($1, $2, $3)', [me.id, id, new Date(night - minutes * 6e4)]);
    const p = await open(me, { clock: { time: night } }); eq(await p.locator('.today-n').first().innerText(), '1');
  });

  test('"Could you still solve it?" answered on another page is not asked again', async (open) => {
    const me = await s.person(), id = A2Z[0]; await s.solve(me, id); await s.db.query('insert into problem_marks (user_id, problem_id, revisit_on, stage) values ($1, $2, current_date - 1, 0)', [me.id, id]);
    const p = await open(me); await p.evaluate((x) => { const a = document.createElement('a'); a.dataset.open = x; document.body.append(a); a.click(); a.remove(); }, id); await comeBack(p);
    await until('the question', async () => /^Could you still solve/.test(await p.locator('#ask').innerText())); await go(p, '#progress'); await p.locator('[data-rev="still"]').click();
    await until('the question is gone', async () => !await p.locator('#ask').isVisible()); await until('saved', async () => (await s.marks(me))[id].stage === 1);
  });

  test('one press answers one question, also a triple click or a held key', async (open) => {
    const me = await s.person(), p = await open(me), solved = async (n) => { await wait(500); eq((await s.ticks(me)).length, n); };
    const next = p.locator('#next [data-next-done]');
    await next.click({ clickCount: 3 }); await solved(1);
    await next.focus(); await holdEnter(p); await solved(2);
    await p.evaluate(([k, ids]) => localStorage.setItem(k, JSON.stringify(ids.map((id) => ({ id, at: Date.now() })))), [`opened:${me.id}`, A2Z.slice(-2)]);
    await comeBack(p); await p.locator('#ask [data-ask="yes"]').dblclick(); await solved(3);
  });
});

// ---------- nothing a person entered gets lost ----------
describe('ticks and notes', { concurrency: 6 }, () => {
  test('an old tick taken away by mistake keeps its date; otherwise it goes after a few seconds, or when the app is left', async (open) => {
    const me = await s.person(), old = async (id) => { await s.solve(me, id); await s.db.query("update progress set done_at = now() - interval '40 days' where user_id = $1 and problem_id = $2", [me.id, id]); };
    const date = async (id) => (await s.db.query('select done_at::date::text d from progress where user_id = $1 and problem_id = $2', [me.id, id])).rows[0]?.d;
    const p = await open(me, { clock: true }); await section(p); const [a, b, c] = await firstIds(p, 3); for (const id of [a, b, c]) await old(id);
    await p.reload(); await p.waitForSelector('#app:not(.hidden)'); await until('loaded', async () => await count(p, me) === 3); await section(p); const was = await date(a), del = () => asked(me).filter((e) => e.method === 'DELETE').length;
    await press(box(p, a)); assert.match(await toast(p), /^Unticked .+Undo$/s); eq(await count(p, me), 2); await p.locator('#toast button').click(); eq(await box(p, a).isChecked(), true);
    await press(box(p, a)); await press(box(p, a)); eq(await box(p, a).isChecked(), true); await p.clock.runFor(20000); await wait(200); eq([del(), await date(a)], [0, was]);
    eq(await p.locator('.today-n').first().innerText(), '0'); eq(Object.keys(JSON.parse(await stored(p, `queue:${me.id}`) || '{}')), []);
    await press(box(p, b)); await wait(300); eq(del(), 0); await p.clock.runFor(9000); await until('sent', async () => !await date(b));
    await press(box(p, c)); await wait(300); eq(!!await date(c), true); await hide(p, 'hidden'); await until('sent at once', async () => !await date(c)); eq(p.errors, []);
  });

  test('Undo for an old tick: gone before it would be too late, works in the details, and in two windows', async (open) => {
    const me = await s.person(), ids = A2Z.slice(0, 5), was = {};
    const date = async (id) => (await s.db.query('select done_at::date::text d from progress where user_id = $1 and problem_id = $2', [me.id, id])).rows[0]?.d;
    for (const id of ids) { await s.solve(me, id); await s.db.query("update progress set done_at = now() - interval '40 days' where user_id = $1 and problem_id = $2", [me.id, id]); was[id] = await date(id); }
    const p = await open(me, { clock: true }), [a, b, c, d, e] = ids; await section(p); const q = await open(me, { ctx: p.context() }); await section(q);
    await press(box(p, a)); await p.locator('#toast').hover(); await p.clock.runFor(7000); eq(await p.locator('#toast button').isVisible(), true); await p.clock.runFor(900); await p.waitForSelector('#toast', { state: 'hidden' }); // the pointer can't keep it beyond the last moment
    await p.clock.runFor(9000); await until('sent', async () => !await date(a));
    await details(p, b); await p.locator('#d-tick').click(); eq(await p.locator('#d-tick').innerText(), 'Undo'); await p.locator('#d-tick').click(); eq(await p.locator('#d-tick').innerText(), 'Untick'); await closeDetails(p); await p.clock.runFor(9000); await wait(150); eq(await date(b), was[b]);
    await press(box(p, c)); await hide(q, 'hidden'); await wait(300); eq(await date(c), was[c]); await hide(q, 'visible'); await p.locator('#toast button').click(); await wait(300); eq(await date(c), was[c]); // another window that is put away sends nothing
    await press(box(p, d)); const r = await open(me, { ctx: p.context() }); await section(r); eq(await box(r, d).isChecked(), false); await p.locator('#toast button').click(); await r.clock.runFor(1000); await until('undone there too', () => box(r, d).isChecked());
    await online(p, false); await press(box(p, e)); await p.clock.runFor(9000); await press(box(p, e)); await online(p, true); await until('the real date', async () => await p.locator('.today-n').first().innerText() === '0' && !Object.keys(JSON.parse(await stored(p, `queue:${me.id}`) || '{}')).length); eq(await date(e), was[e]);
    eq([...p.errors, ...q.errors, ...r.errors], []);
  });

  test('messages wait for the keyboard, and give the focus back', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi); await s.solve(ravi, A2Z[3]); await s.solve(me, A2Z[1]);
    const p = await open(me, { clock: true }), done = p.locator('#next [data-next-done]'); await done.focus(); await p.keyboard.press('Enter');
    await p.locator('#toast button').last().focus(); await p.clock.runFor(20000); eq(await p.evaluate(() => document.activeElement.textContent), 'Undo');
    await p.keyboard.press('Enter'); eq(await p.evaluate(() => !!document.activeElement.closest('#next')), true);
    await p.locator('[data-goto]').focus(); await s.solve(ravi, A2Z[4]); await until('the new one', async () => await p.locator('[data-goto]').getAttribute('data-goto') === A2Z[4]); eq(await p.evaluate(() => 'goto' in document.activeElement.dataset), true);
    await p.evaluate(([k, x]) => localStorage.setItem(k, JSON.stringify([{ id: x, at: Date.now() }])), [`opened:${me.id}`, A2Z[1]]); await s.db.query("insert into problem_marks (user_id, problem_id, note, revisit_on, stage) values ($1, $2, '', current_date - 1, 0)", [me.id, A2Z[1]]);
    await go(p, '#progress'); await comeBack(p); await p.locator('#ask [data-ask="still"]').focus(); await p.keyboard.press('Enter'); eq(await p.evaluate(() => document.activeElement.closest('main')?.id), 'v-progress'); eq(p.errors, []);
  });

  test('two friends: "Show" after several solves opens that friend\'s day', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'), kiran = await s.person('Kiran'); await s.befriend(me, ravi); await s.befriend(me, kiran);
    const p = await open(me); await p.evaluate(([k, l]) => localStorage.setItem(k, JSON.stringify(l)), [`crew:${me.id}`, [ravi.id, kiran.id]]); await p.reload(); await p.waitForSelector('.crew');
    await wait(800); await s.db.query('insert into progress (user_id, problem_id) select $1, unnest($2::text[])', [kiran.id, A2Z.slice(0, 3)]);
    await until('the message', async () => /Kiran solved 3/.test(await toast(p))); await p.locator('#toast button').click(); await p.waitForSelector('.dayrow'); eq(await p.locator('#p-friend').inputValue(), kiran.id); eq(p.errors, []);
  });

  test('the day a problem comes back: your note is one press away, and an answer can be undone', async (open) => {
    const me = await s.person(), id = A2Z[0], other = A2Z[1]; for (const x of [id, other]) await s.solve(me, x);
    await s.db.query("insert into problem_marks (user_id, problem_id, note, revisit_on, stage) values ($1, $2, 'swap the ends', current_date - 1, 2), ($1, $3, '', current_date - 1, 0)", [me.id, id, other]);
    const p = await open(me, { url: '/#progress' }), due = p.locator(`.prow[data-id="${id}"]`); await due.waitFor();
    assert.doesNotMatch(await due.innerText(), /swap the ends/); await due.locator('[data-note]').click(); assert.match(await due.innerText(), /swap the ends/); eq(await p.locator(`.prow[data-id="${other}"] [data-note]`).count(), 0);
    await due.locator('[data-rev="again"]').click(); await until('saved', async () => (await s.marks(me))[id].stage === 0); await p.locator('#toast button').click(); await until('as before', async () => (await s.marks(me))[id].stage === 2);
    await p.evaluate(([k, x]) => localStorage.setItem(k, JSON.stringify([{ id: x, at: Date.now() }])), [`opened:${me.id}`, id]); await comeBack(p); await until('asked', () => p.locator('#ask').isVisible());
    await p.locator('[data-ask-note]').click(); assert.match(await p.locator('#ask').innerText(), /swap the ends/); eq(p.errors, []);
  });

  test('back from a problem by keyboard: the question has the focus, then the next problem; a note is one press away', async (open) => {
    const me = await s.person(), p = await open(me), next = p.locator('#next .btn.next'), id = await next.getAttribute('data-open');
    await next.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault())); await p.keyboard.press('Tab'); await next.focus(); await p.keyboard.press('Enter'); await comeBack(p);
    await until('the question', () => p.evaluate(() => document.activeElement.dataset.ask === 'yes')); await p.keyboard.press('Enter'); await until('ticked', async () => (await s.ticks(me)).includes(id));
    eq(await p.evaluate(() => !!document.activeElement.closest('#next')), true);
    await p.locator('#toast button', { hasText: 'Add a note' }).click(); eq(await p.evaluate(() => document.activeElement.id), 'd-note'); await p.keyboard.type('fresh idea'); await closeDetails(p);
    await until('saved', async () => (await s.marks(me))[id]?.note === 'fresh idea'); eq(p.errors, []);
  });

  test('a note saved right before the page closes, without a connection', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p); const [a, b] = await firstIds(p, 2);
    await s.note(me, b, 'old text'); await comeBack(p); await until('old note here', async () => (await stored(p, `copy:${me.id}`))?.includes('old text'));
    const mend = s.cut(me);
    await details(p, a); await p.fill('#d-note', 'new note'); await closeDetails(p);
    await details(p, b); await p.fill('#d-note', 'new text'); await closeDetails(p);
    await p.reload(); mend();
    await until('both saved', async () => { const m = await s.marks(me); return m[a]?.note === 'new note' && m[b]?.note === 'new text'; }, 8000);
  });

  test('text still being typed when the page closes', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p); const [id] = await firstIds(p, 1);
    await details(p, id); await p.locator('#d-note').pressSequentially('half written');
    await p.reload();
    await until('saved', async () => (await s.marks(me))[id]?.note === 'half written', 8000);
  });

  test('text still being typed when the session ends, sent after signing in again', async (open) => {
    const me = await s.person(), p = await open(me), other = await open(me, { ctx: p.context(), url: '/#settings' });
    await section(p); const [id] = await firstIds(p, 1);
    await details(p, id); await p.locator('#d-note').pressSequentially('half written');
    await other.locator('#settings-body [data-signout]').click();
    await p.waitForSelector('#home:not(.hidden), #auth:not(.hidden)');
    await go(p, '#signin'); await p.fill('#auth-user', me.username); await p.fill('#auth-pass', me.password); await p.click('#auth-submit');
    await until('saved', async () => (await s.marks(me))[id]?.note === 'half written', 8000);
    eq(p.errors, []);
  });

  test('a note written while the session cannot be renewed', async (open) => {
    const me = await s.person(), p = await open(me, { clock: true });
    await section(p); const [id] = await firstIds(p, 1);
    await p.waitForTimeout(500);
    const mend = s.fail(me, 'POST', /auth\/v1\/token/, 503);
    await expire(p);
    await details(p, id); await p.fill('#d-note', 'precious'); await closeDetails(p);
    for (let i = 0; i < 12; i++) { await p.clock.runFor(4000); await wait(40); } // the library tries for 30 s, then goes on without a session
    mend();
    for (let i = 0; i < 30 && !(await s.marks(me))[id]; i++) { await p.clock.runFor(5000); await wait(60); }
    assert.equal((await s.marks(me))[id]?.note, 'precious');
  });

  test('a second window writes its older list back: the newest tick is still sent, and only the newest', async (open) => {
    const me = await s.person(), p = await open(me), q = await open(me, { ctx: p.context() }); await section(p); const [a, b] = await firstIds(p, 2);
    const go = s.hold(me, 'POST', /rest\/v1\/progress/); await press(box(p, a)); await until('on its way', () => go.rule.hits);
    const older = await stored(q, `queue:${me.id}`); await press(box(p, b));
    await q.evaluate(([k, v]) => localStorage.setItem(k, v), [`queue:${me.id}`, older]); go(); // on a busy computer a window sees the other's changes a little late
    await until('both ticks', async () => (await s.ticks(me)).length === 2); eq(await stored(p, `queue:${me.id}`), '{}');
    for (let i = 0; i < 3; i++) await press(box(p, a)); // off, on, off
    await wait(900); eq(await s.ticks(me), [b]);
  });

  test('notes from two windows that were offline together, two of them on the same problem', async (open) => {
    const me = await s.person(), p = await open(me), q = await open(me, { ctx: p.context() });
    await section(p); await section(q); const [a, b, c] = await firstIds(p, 3), note = async (w, id, text) => { await details(w, id); await w.fill('#d-note', text); await closeDetails(w); };
    const mend = s.cut(me);
    await note(p, a, 'first window'); await note(p, c, 'one text'); await note(p, c, 'one better text');
    await note(q, b, 'second window'); await note(q, c, 'another text');
    await wait(600); mend();
    const texts = ['first window', 'second window', 'one better text\n\nanother text'];
    await until('all saved', async () => { const m = await s.marks(me); return [a, b, c].map((id) => m[id]?.note).join() === texts.join(); }, 9000);
    await wait(400); eq(Object.keys(await s.marks(me)).length, 3);
  });

  test('a note also changed on another device: both texts are kept, or it says that a part is gone', async (open) => {
    const me = await s.person(), p = await open(me); await section(p); const [a, b, c] = await firstIds(p, 3);
    const meet = async (id, theirs, mine, says) => { await s.note(me, id, theirs); await details(p, id); await p.fill('#d-note', mine); await closeDetails(p); await until(String(says), async () => says.test(await toast(p))); return (await s.marks(me))[id].note; };
    eq(await meet(a, 'from the phone', 'from here', /Both texts are kept/), 'from the phone\n\nfrom here');
    const long = await meet(b, 'x'.repeat(1500), 'y'.repeat(1500), /no room for all of the other text/); eq([long.length, long.endsWith('y'.repeat(1500))], [2000, true]);
    await meet(c, `${'x'.repeat(497)}\u{1F600}${'x'.repeat(1000)}`, 'y'.repeat(1500), /no room for all of the other text/); // the cut falls into the emoji
    await until('saved without half an emoji', async () => (await s.marks(me))[c].note === `${'x'.repeat(497)}\n\n${'y'.repeat(1500)}`);
  });

  test('solved or noted elsewhere: the open window and the rows follow', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi);
    const p = await open(me); await section(p); const [id] = await firstIds(p, 1); await until('channels', () => s.listeners(me) && s.listeners(ravi));
    const says = async () => [await p.locator('#d-tick').innerText(), ...await p.locator('#d-facts p').allInnerTexts()].join(' | ');
    await details(p, id); eq(await says(), "Mark solved | You haven't solved this yet | Ravi hasn't solved this yet");
    await s.solve(me, id); await s.solve(ravi, id); await until('both solved it', async () => await says() === 'Untick | You solved this today | Ravi solved this today');
    await p.click('#d-tick'); eq(await says(), "Mark solved | You haven't solved this yet | Ravi solved this today"); await closeDetails(p);
    await s.note(me, id, 'from the phone'); await comeBack(p); await until('marked', () => p.evaluate((q) => document.querySelector(q).matches('.marked:has([data-more] [href="#i-note"])'), `#rows .line[data-id="${id}"]`));
  });

  test('Revisit on a device that has not seen a newer note keeps that note', async (open) => {
    const me = await s.person(), p = await open(me), q = await open(me);
    await section(p); await section(q); const [id] = await firstIds(p, 1);
    await details(p, id); await p.fill('#d-note', 'newer'); await closeDetails(p);
    await until('note saved', async () => (await s.marks(me))[id]?.note === 'newer');
    await details(q, id); await q.locator('#d-when label').nth(1).click(); await closeDetails(q);
    await until('date saved', async () => (await s.marks(me))[id]?.revisit_on);
    assert.equal((await s.marks(me))[id].note, 'newer');
  });

  test('closing the details without typing does not bring an older note back', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p); const [id] = await firstIds(p, 1);
    await s.note(me, id, 'first'); await comeBack(p); await until('first note', async () => (await stored(p, `copy:${me.id}`))?.includes('first'));
    await details(p, id); await s.note(me, id, 'second'); await comeBack(p);
    await until('second note', async () => (await stored(p, `copy:${me.id}`))?.includes('second'));
    await closeDetails(p); await wait(500);
    assert.equal((await s.marks(me))[id].note, 'second');
  });

  test('the browser refuses to store anything: ticks and notes are still sent', async (open) => {
    const me = await s.person(), p = await open(me);
    await p.evaluate(() => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/queue|copy/.test(k)) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; });
    await section(p); const [id] = await firstIds(p, 1);
    await press(box(p, id)); await details(p, id); await p.fill('#d-note', 'kept'); await closeDetails(p);
    await until('both on the server', async () => (await s.ticks(me)).includes(id) && (await s.marks(me))[id]?.note === 'kept');
  });

  test('a server in trouble does not take ticks and notes back', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p); const [id] = await firstIds(p, 1);
    const mend = [s.fail(me, 'POST', /rest\/v1\/progress/, 405, { code: '25006', message: 'cannot execute INSERT in a read-only transaction' }), s.fail(me, 'POST', /problem_marks/, 500, { code: 'XX000', message: 'internal error' })];
    await press(box(p, id)); await details(p, id); await p.fill('#d-note', 'kept'); await closeDetails(p);
    await until('both tried', () => mend.every((m) => m.rule.hits)); await wait(200);
    assert(await box(p, id).isChecked());
    mend.forEach((f) => f()); await p.evaluate(() => dispatchEvent(new Event('online')));
    await until('both on the server', async () => (await s.ticks(me)).includes(id) && (await s.marks(me))[id]?.note === 'kept', 9000);
  });

  test('a tick the server refuses for good is taken back, with a message', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p); const [id] = await firstIds(p, 1);
    s.fail(me, 'POST', /rest\/v1\/progress/, 409, { code: '23503', message: 'no such problem' });
    await press(box(p, id));
    await until('taken back', async () => !(await box(p, id).isChecked()));
    assert.match(await toast(p), /didn.t accept/);
    eq(await stored(p, `queue:${me.id}`), '{}');
  });

  test('one tick the server refuses does not hold back the others', async (open) => {
    const me = await s.person(), p = await open(me), late = 9;
    await section(p, late); const ids = await p.locator('.coach').nth(late).locator('.line').evaluateAll((l) => l.slice(0, 7).map((x) => x.dataset.id));
    await s.db.query('delete from public.problems where id = $1', [ids[4]]); // put back at the end of this test
    const mend = s.cut(me); for (const id of ids) await press(box(p, id));
    mend(); await p.evaluate(() => dispatchEvent(new Event('online')));
    await until('the others are saved', async () => (await s.ticks(me)).length === 6);
    await until('taken back', async () => !(await box(p, ids[4]).isChecked())); assert.match(await toast(p), /didn.t accept/);
    eq(await stored(p, `queue:${me.id}`), '{}');
    await s.db.query('insert into public.problems (id) values ($1)', [ids[4]]);
  });

  test('what the server says decides: trouble keeps the tick, a refusal takes it back', async (open) => {
    const me = await s.person(), p = await open(me); await section(p); const [id] = await firstIds(p, 1);
    for (const [status, code, kept] of [[403, '42501', true], [429, undefined, true], [401, 'PGRST301', true], [503, '57014', true], [400, '23514', false], [400, 'P0001', false]]) {
      const rule = s.fail(me, 'POST', /rest\/v1\/progress/, status, { code, message: 'from the test' });
      await press(box(p, id)); await until(code, () => rule.rule.hits); await wait(80);
      assert.equal(await box(p, id).isChecked(), kept, `${status} ${code}`);
      if (kept) await press(box(p, id));
      await until('nothing left', async () => (await stored(p, `queue:${me.id}`)) === '{}');
      rule();
    }
  });

  test('an older answer does not undo a newer tick, note or friend tick', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi);
    const p = await open(me);
    await section(p); const [id, his] = await firstIds(p, 2);
    await until('channels', () => s.listeners(me) && s.listeners(ravi)); await wait(400);
    const post = s.hold(me, 'POST', /rest\/v1\/progress/, 'before'), lists = [me, ravi].map((who) => s.hold(me, 'GET', new RegExp(`progress.*${who.id}`))), notes = s.hold(me, 'GET', /problem_marks.*stage/);
    await press(box(p, id)); await until('my tick sent', () => post.rule.hits);
    await comeBack(p);
    await until('older lists on their way', () => lists.every((h) => h.rule.hits) && notes.rule.hits);
    post(); await details(p, id); await p.fill('#d-note', 'new'); await closeDetails(p); await s.solve(ravi, his);
    await until('all on the server', async () => (await s.ticks(me)).includes(id) && (await s.marks(me))[id]?.note === 'new'); await wait(200);
    lists.forEach((f) => f()); notes(); await wait(500);
    assert(await box(p, id).isChecked(), 'my tick'); assert((await row(p, his).getAttribute('class')).includes('theirs'), 'his tick');
    await details(p, id); assert.equal(await p.inputValue('#d-note'), 'new');
  });

  test('two windows: the answer to an older tick does not drop a newer untick', async (open) => {
    const me = await s.person(), p = await open(me), q = await open(me, { ctx: p.context() });
    await section(p); await section(q); const [id] = await firstIds(p, 1);
    await until('channels', () => s.listeners(me) === 2);
    const post = s.hold(me, 'POST', /rest\/v1\/progress/);
    await press(box(p, id)); await until('sent', () => post.rule.hits); await until('seen in the other window', () => box(q, id).isChecked());
    const mend = s.fail(me, 'DELETE', /progress/, 503);
    await press(box(q, id)); await until('untick tried', () => mend.rule.hits);
    post(); await wait(400); mend();
    await q.evaluate(() => dispatchEvent(new Event('online')));
    await until('unticked on the server', async () => !(await s.ticks(me)).includes(id), 8000);
    assert(!(await box(q, id).isChecked()));
  });

  test('notes stay after one failed request', async (open) => {
    const me = await s.person(), p = await open(me);
    await section(p); const [id] = await firstIds(p, 1);
    const mend = s.fail(me, 'GET', /problem_marks/, 401, { code: '42501', message: 'permission denied for table problem_marks' });
    await comeBack(p); await until('asked', () => mend.rule.hits); await wait(300); mend();
    await details(p, id); assert.equal(await p.locator('#d-note').count(), 1);
  });

  test('notes waiting to be sent by the previous version are sent, not deleted', async (open) => {
    const me = await s.person(); await s.note(me, '3sum', 'on the server');
    const p = await open(me);
    await until('copy', async () => (await stored(p, `copy:${me.id}`))?.includes('on the server'));
    s.cut(me);
    // what the version before this one left behind: a list of ids, the text only in the copy ("jump-game" has none there)
    await p.evaluate((id) => { const c = JSON.parse(localStorage[`copy:${id}`]); c.marks.push(['two-sum', { note: 'old queue', revisit_on: null, stage: 0 }]); localStorage[`copy:${id}`] = JSON.stringify(c); localStorage[`notes-queue:${id}`] = JSON.stringify(['two-sum', 'jump-game']); }, me.id);
    await s.note(me, 'jump-game', 'newer on the server');
    const ctx = p.context(); await p.close(); s.mend(me);
    await open(me, { ctx });
    await until('sent', async () => (await s.marks(me))['two-sum']?.note === 'old queue'); await wait(400);
    const m = await s.marks(me); eq([m['3sum'].note, m['jump-game'].note], ['on the server', 'newer on the server']);
  });
});

// ---------- opening, signing in and out, a bad connection ----------
describe('session and connection', { concurrency: 6 }, () => {
  test('a request that never gets an answer does not block the next tick', async (open) => {
    const me = await s.person(), p = await open(me, { clock: true });
    await section(p); const [a, b] = await firstIds(p, 2);
    const post = s.hold(me, 'POST', /rest\/v1\/progress/, 'before');
    await press(box(p, a)); await until('sent', () => post.rule.hits);
    post.rule.method = 'none'; // only this first request hangs
    await press(box(p, b));
    for (let i = 0; i < 6; i++) { await p.clock.runFor(4000); await wait(100); }
    await until('both ticks on the server', async () => (await s.ticks(me)).length === 2);
  });

  test('opened after more than an hour with no way to the server: the saved sheet at once', async (open) => {
    const me = await s.person(); await s.solve(me, 'two-sum');
    const p = await open(me); await until('copy', async () => (await stored(p, `copy:${me.id}`))?.includes('two-sum'));
    s.cut(me); await expire(p); await p.reload();
    await p.waitForSelector('#app:not(.hidden)', { timeout: 3000 });
    assert.equal(await count(p, me), 1);
  });

  test('sign out ends this device only', async (open) => {
    const me = await s.person(), p = await open(me, { url: '/#settings' }); await open(me);
    assert.equal(s.sessions(me), 2);
    await p.locator('#settings-body [data-signout]').click(); await p.waitForSelector('#home:not(.hidden)');
    await until('one session left', () => s.sessions(me) === 1); await wait(200); assert.equal(s.sessions(me), 1);
    assert.equal(await stored(p, TOKEN), null);
  });

  for (const [when, prepare] of [['', async () => {}], [' when the session has expired', expire]]) test(`sign out without a connection${when}`, async (open) => {
    const me = await s.person(), p = await open(me, { url: '/#settings' });
    await p.waitForSelector('#s-mail form'); s.cut(me); await prepare(p);
    await p.locator('#settings-body [data-signout]').click();
    await p.waitForSelector('#home:not(.hidden)', { timeout: 9000 }); // the app itself waits up to 3 + 4 seconds
    await p.reload(); await p.waitForSelector('#home:not(.hidden)');
    eq(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('copy:'))), []);
  });

  test('a failed refresh is tried again by itself', async (open) => {
    const me = await s.person(), p = await open(me); await wait(500);
    const mend = s.fail(me, 'POST', /rpc\/my_people/, 503, { message: 'busy' });
    await comeBack(p); await p.waitForSelector('#net:not([hidden])'); mend();
    await until('online again', async () => !(await p.locator('#net').isVisible()), 9000);
  });

  test('a friend\'s ticks made while the live connection was broken', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi);
    const p = await open(me); await section(p); const [id] = await firstIds(p, 1);
    await until('channels', () => s.listeners(me) && s.listeners(ravi)); await wait(300);
    s.drop(me); await until('dropped', () => !s.listeners(ravi)); await s.solve(ravi, id);
    await until('his tick', async () => (await row(p, id).getAttribute('class')).includes('theirs'), 9000);
  });

  test('auto-tick shows what it ticked, also before the live channel is ready', async (open) => {
    const me = await s.person(), name = `lc_${me.username}`; s.solves[name] = [['two-sum', 1766700000]];
    await s.db.query('insert into leetcode_links (user_id, username) values ($1, $2)', [me.id, name]);
    s.hold(me, 'JOIN', /./, 'before');
    const p = await open(me);
    await until('message', async () => /Two Sum/.test(await toast(p)));
    assert.equal(await count(p, me), 1); assert.equal(await p.locator('#map .d.m[data-id="two-sum"]').count(), 1);
  });

  test('auto-tick: LeetCode in trouble while connecting and later, and a name that is gone', async (open) => {
    const me = await s.person(), name = `lc_${me.username}`; s.solves[name] = 429;
    const p = await open(me, { url: '/#settings' }), lc = p.locator('.link-row[data-site="leetcode"]');
    const due = () => s.db.query('update leetcode_links set checked_at = null where user_id = $1', [me.id]); // the server allows one check a minute
    const check = async () => { await due(); await lc.locator('[data-link="sync"]').click(); };
    await lc.locator('[data-link="edit"]').click(); await lc.locator('input').fill(name); await lc.locator('[type="submit"]').click();
    await until('connected', async () => /within 15 minutes/.test(await toast(p))); eq(await lc.locator('.who span').innerText(), `${name} · not checked yet`);
    await check(); await until('the reason', async () => /last check failed: LeetCode answered 429/.test(await lc.innerText()));
    await due(); const start = s.hold(me, 'POST', /leetcode/, 'before');
    await p.reload(); await until('still there', async () => /last check failed/.test(await lc.innerText())); await until('the check at the start', () => start.rule.hits);
    s.solves[name] = [['two-sum', 1766700000]]; await lc.locator('[data-link="sync"]').click(); start(); // the press gets the answer of the check that is running
    await until('ticked', async () => /Two Sum/.test(await toast(p))); eq(await lc.locator('.who span').innerText(), `${name} · checked just now`);
    delete s.solves[name]; await check(); await until('gone', async () => (await lc.innerText()).includes(`no LeetCode user called “${name}”`));
  });

  test('something breaks in the page: one report arrives, without names', async (open) => {
    const me = await s.person(), p = await open(me, { live: true });
    await p.evaluate(() => { for (let i = 0; i < 3; i++) setTimeout(() => { throw new TypeError(`cannot read "Ravi Kumar" of ravi@example.com ${i}`); }); });
    const [r, ...more] = await until('the report', async () => { const { rows } = await s.db.query('select * from error_log where user_id = $1', [me.id]); return rows.length && rows; });
    eq([more.length, r.side, r.level, r.message], [0, 'app', 'error', 'cannot read “…” of [email] 0']); assert(r.trail.length > 0);
    assert(!JSON.stringify(r).includes(me.username));
  });

  test('a file of ours is missing: reported; an ad blocker stopping the visit counter is not', async (open) => {
    const me = await s.person(), p = await open(me, { live: true });
    await p.evaluate(() => Promise.all(['/_vercel/insights/script.js', '/gone.js'].map((src) => new Promise((onerror) => { document.head.append(Object.assign(document.createElement('script'), { src, onerror })); }))));
    const rows = await until('the report', async () => { const r = await s.db.query('select level, message from error_log where user_id = $1', [me.id]); return r.rows.length && r.rows; });
    eq(rows, [{ level: 'warn', message: '/gone.js' }]);
  });

  test('a friend who accepted while I had the app open is on the sheet, live', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.solve(ravi, 'two-sum');
    await s.db.query('insert into friendships (a, b, requested_by) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1)', [me.id, ravi.id]);
    const p = await open(me);
    await s.db.query('update friendships set accepted_at = now() where $1 in (a, b)', [me.id]);
    await go(p, '#friends'); await until('listed as friend', async () => /Your friends 1/.test(await p.locator('#v-people').innerText())); await go(p, '');
    await until('his tick', async () => await count(p, ravi).catch(() => 0) === 1);
    await until('live', () => s.listeners(ravi) === 1);
  });

  test('hidden for half a minute: the live connection closes, and is back on return', async (open) => {
    const me = await s.person(), p = await open(me, { clock: true }); await until('live', () => s.listeners(me) === 1);
    await hide(p, 'hidden'); await p.clock.fastForward(20000); await wait(200); eq(s.listeners(me), 1); await p.clock.fastForward(11000); await until('closed', () => !s.listeners(me));
    await hide(p, 'visible'); await until('live again', () => s.listeners(me) === 1);
  });

  test('another friend on the sheet: live for them, my own channel stays as it is', async (open) => {
    const me = await s.person(), two = [await s.person('Ravi'), await s.person('Anu')]; for (const f of two) await s.befriend(me, f);
    const p = await open(me); await section(p); const [id] = await firstIds(p, 1);
    await until('channels', () => s.listeners(me) === 1 && two.some(s.listeners));
    const [now, next] = s.listeners(two[0]) ? two : two.toReversed(), joins = s.joins(me);
    await p.selectOption('#compare', next.id); await until('follows the other', () => s.listeners(next) === 1 && !s.listeners(now));
    eq([s.listeners(me), s.joins(me)], [1, joins]);
    await s.solve(next, id); await until('their tick', async () => (await row(p, id).getAttribute('class')).includes('theirs'));
    s.fail(me, 'GET', new RegExp(`/progress.*${now.id}`), 400); await p.selectOption('#compare', now.id); await until('says so', async () => /Couldn't load/.test(await toast(p)));
    eq([await p.inputValue('#compare'), await count(p, next)], [next.id, 1]); // the name goes with the numbers
  });

  test('the first opening failed: the app opens by itself when the connection is back', async (open) => {
    const me = await s.person(), p = await open(me); await wait(500); // the copy is written
    await p.evaluate((k) => localStorage.removeItem(k), `copy:${me.id}`);
    s.cut(me); await p.reload(); await p.waitForSelector('#fail:not(.hidden)', { timeout: 13000 }); assert.match(await p.locator('#fail-msg').innerText(), /connection/);
    s.mend(me); await p.evaluate(() => dispatchEvent(new Event('online')));
    await p.waitForSelector('#app:not(.hidden)');
  });

  test('an invite link when the session has ended: sign in, then the invite', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'), p = await open(me);
    s.endSessions(me); await expire(p); await p.goto(`${s.url}/how.html`); await p.goto(`${s.url}/#add=${ravi.username}`);
    await p.waitForSelector('#auth:not(.hidden)');
    await p.click('#auth-toggle'); await p.fill('#auth-user', me.username); await p.fill('#auth-pass', me.password); await p.click('#auth-submit');
    await until('the invite', async () => (await p.locator('#v-people').innerText()).includes(ravi.username));
  });

  test('sign in without a connection: says so', async (open) => {
    const me = await s.person(), p = await open(null, { url: '/#signin' }); s.cut(me);
    await p.fill('#auth-user', me.username); await p.fill('#auth-pass', me.password); await p.click('#auth-submit');
    await until('message', async () => /connection/i.test(await p.locator('#auth-msg').innerText()));
    await online(p, false); await online(p, true); eq(p.errors, []);
  });

  test('odd addresses open the app', async (open) => {
    const me = await s.person();
    for (const hash of ['#add=%', '#constructor', '#nothing-here']) { const p = await open(me, { url: `/${hash}` }); eq([await p.locator('main.page:visible').count(), p.errors], [1, []], hash); }
  });

  test('the next person on this page sees nothing of the one before', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'), other = await s.person('Bala'); await s.befriend(me, ravi);
    const p = await open(me, { url: '/#discover' }); await p.waitForSelector('#results .prow');
    const post = s.hold(me, 'POST', /rest\/v1\/progress/), notes = s.hold(me, 'GET', /problem_marks/); await s.note(me, 'two-sum', 'private');
    await go(p, ''); await section(p); const [id] = await firstIds(p, 1); await press(box(p, id)); await until('sent', () => post.rule.hits);
    await comeBack(p); await until('asked', () => notes.rule.hits);
    await go(p, '#settings'); await p.locator('#settings-body [data-signout]').click(); await p.waitForSelector('#home:not(.hidden)');
    assert(!(await p.evaluate(() => document.querySelector('#app').textContent)).includes(me.username), 'signed out: no trace in the page');
    await go(p, '#signin'); await p.fill('#auth-user', other.username); await p.fill('#auth-pass', other.password); await p.click('#auth-submit'); await p.waitForSelector('#app:not(.hidden)');
    post(); notes(); await wait(500);
    eq(await count(p, other), 0); eq(await s.ticks(other), []); eq(await s.ticks(me), [id]);
    assert(!(await stored(p, `copy:${other.id}`) || '').includes('private'));
    eq(p.errors, []);
  });

  test('the session ends elsewhere while the app is open: it says so, and what is not sent yet', async (open) => {
    const me = await s.person(), p = await open(me); await section(p); const [id] = await firstIds(p, 1);
    const busy = s.fail(me, 'POST', /rest\/v1\/progress/, 503); await press(box(p, id)); await until('tried', () => busy.rule.hits);
    s.endSessions(me); await expire(p); await comeBack(p); await p.waitForSelector('#home:not(.hidden)');
    assert.match(await toast(p), /You're signed out\. 1 change isn't on the server yet/);
  });

  test('signed out elsewhere while the app was closed: the saved names and ticks go, unsent changes stay', async (open) => {
    const me = await s.person(), p = await open(me); await section(p); const [id] = await firstIds(p, 1);
    s.cut(me); await press(box(p, id)); await until('copy', async () => (await stored(p, `copy:${me.id}`))?.includes(me.username));
    await p.evaluate((k) => localStorage.removeItem(k), TOKEN); await p.reload(); await p.waitForSelector('#home:not(.hidden)');
    assert.equal(await stored(p, `copy:${me.id}`), null); assert((await stored(p, `queue:${me.id}`)).includes(id));
  });

  test('opening Settings asks for the recovery email once', async (open) => {
    const me = await s.person(), p = await open(me), from = s.log.length;
    await p.locator('a[data-page="settings"]').first().click(); await p.waitForSelector('#s-mail form'); await wait(300);
    assert.equal(asked(me, from).filter((e) => e.path.includes('recovery_emails')).length, 1);
    await p.goBack(); await p.waitForSelector('#v-sheet:not([hidden])'); await p.goForward(); await p.waitForSelector('#v-settings:not([hidden])');
  });

  test('back after a few seconds: nothing is loaded again', async (open) => {
    const me = await s.person(), p = await open(me); await until('channels', () => s.listeners(me) === 1); await wait(500);
    const from = s.log.length; await hide(p, 'hidden'); await wait(300); await hide(p, 'visible'); await wait(500);
    eq(asked(me, from).map((e) => e.path), []);
  });
});

// ---------- the pages themselves ----------
describe('pages and keyboard', { concurrency: 5 }, () => {
  test('the end of a sheet: Skip goes round, 100% only when all is solved, the finished section is named', async (open) => {
    const me = await s.person(); await s.solve(me, ...A2Z.slice(0, -3));
    const p = await open(me), next = () => p.locator('.next-title').innerText(), pct = () => p.locator('#duo [data-pct]').first().innerText(), seen = [];
    for (let i = 0; i < 7; i++) { seen.push(await next()); await p.locator('[data-skip]').click(); }
    eq(new Set(seen).size, 3); assert(seen.every((x, i) => !i || x !== seen[i - 1]), `skipped to the same one: ${seen}`);
    for (let i = 0; i < 2; i++) { await p.locator('#next [data-next-done]').click(); await wait(450); }
    const last = await next(); await p.locator('[data-skip]').click();
    eq([await next(), await pct()], [last, '99']);
    await p.locator('#next [data-next-done]').click();
    assert.match(await toast(p), /You finished .+Undo/s); eq(await pct(), '100');
    await p.locator('#toast button').click(); eq([await count(p, me), await next()], [452, last]);
  });

  test('a finished group that is folded opens when one of its problems is unticked elsewhere', async (open) => {
    const me = await s.person(), group = A2Z.slice(0, 22); await s.solve(me, ...group);
    const p = await open(me); await until('channel', () => s.listeners(me));
    await p.locator('.coach-toggle').first().click(); assert.match(await p.locator('.fold').first().innerText(), /All 22 solved/);
    await s.unsolve(me, group[3]);
    await row(p, group[3]).waitFor(); eq([await box(p, group[3]).isChecked(), await p.locator('.lines.far').count()], [false, 0]);
  });

  test('Progress: a friend\'s tick leaves unfolded days and the keyboard where they are', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi); await s.solve(me, ...A2Z.slice(0, 11));
    await s.db.query("insert into progress (user_id, problem_id, done_at) values ($1, $2, now() - interval '3 days')", [ravi.id, A2Z[0]]); // the same problem on two days
    const p = await open(me, { url: '/#progress' }), today = p.locator('.dayrow').first(); await until('channels', () => s.listeners(me) && s.listeners(ravi));
    await today.locator('[data-all]').click(); eq(await today.locator('li').count(), 11);
    eq(await today.locator('button').nth(8).evaluate((el) => el === document.activeElement), true);
    await p.locator(`.dayrow [data-details="${A2Z[0]}"]`).last().focus(); const day = await focus(p, '.dayrow');
    await s.solve(ravi, A2Z[30]); await until('his tick', async () => await today.locator('li').count() === 12);
    eq([await focus(p, '[data-details]') !== undefined, await focus(p, '.dayrow')], [true, day]);
    await p.keyboard.press('Enter'); await p.waitForSelector('#sheet[open]'); await s.solve(ravi, A2Z[31]); await until('his next tick', async () => await today.locator('li').count() === 13);
    await p.keyboard.press('Escape'); await until('back on the button', async () => await focus(p, '.dayrow') === day);
  });

  test('[ and ] keep the filter; the friend filter ends with the last friend', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi);
    const p = await open(me); await p.selectOption('#f-diff', 'Hard'); const heads = await p.locator('.coach').count();
    await p.locator('#f-diff').blur(); await p.keyboard.press(']'); await p.keyboard.press(']');
    eq([await p.locator('#f-diff').inputValue(), await p.locator('.coach').count(), await focus(p, '.coach') !== undefined], ['Hard', heads, true]);
    await p.locator('.cl').first().click(); eq(await p.locator('#f-diff').inputValue(), '');
    await p.selectOption('#f-status', 'partner'); await s.db.query('delete from friendships where $1 in (a, b)', [me.id]);
    await comeBack(p); await until('the whole sheet', async () => await p.locator('.coach').count() === 20 && await p.locator('#f-status').inputValue() === '');
  });

  test('switching sheets, solving and showing more: the keyboard stays where it was', async (open) => {
    const me = await s.person(), p = await open(me, { viewport: { width: 390, height: 844 } }), other = p.locator('#switch button').nth(1);
    await other.focus(); await p.keyboard.press('Enter'); eq([await other.evaluate((el) => el === document.activeElement), await other.getAttribute('aria-pressed')], [true, 'true']);
    await p.evaluate(() => scrollTo(0, 1500)); const bar = p.locator('#nextbar [data-next-done]'); await until('bar', () => bar.isVisible());
    await bar.focus(); await p.keyboard.press('Enter'); await until('ticked', async () => (await s.ticks(me)).length === 1); assert(await focus(p, '#nextbar'));
    await Promise.all(Array.from({ length: 25 }, (_, i) => s.person(`Many ${i}`))); await go(p, '#discover');
    await p.locator('[data-act="next-page"]').click(); await until('more people', async () => await p.locator('#results .prow').count() > 20);
    const at = await focus(p, '.prow'); eq(await p.locator('#results .prow').nth(20).getAttribute('data-id'), at);
  });

  test('a problem opens where the data says', async (open) => {
    const p = await open(await s.person()); await p.selectOption('#f-status', 'todo'); await until('all rows', async () => await p.locator('#rows .line').count() === 453); // a filter opens every section
    for (const [id, to] of [['reverse-integer', 'https://leetcode.com/problems/reverse-integer/'], ['tuf-left-rotate-array', 'https://leetcode.com/problems/rotate-array/'], ['tuf-pattern-1', 'https://www.geeksforgeeks.org/problems/print-square-wall-1605682270/1'],
      ['tuf-pattern-4', 'https://www.naukri.com/code360/problems/triangle_6573690'], ['tuf-second-highest-occurring-element', 'https://takeuforward.org/practice/dsa/second-highest-occurring-element']]) {
      eq(await p.locator(`#rows .line[data-id="${id}"] .pname`).evaluate((a) => [a.href, a.dataset.open, a.target, a.rel]), [to, id, '_blank', 'noopener']);
    }
  });

  test('back up with Shift+Tab: what has the focus is never under the section heading', async (open) => {
    const me = await s.person();
    for (const viewport of [{ width: 1366, height: 768 }, { width: 683, height: 384 }]) { // the second: the same laptop at 200%
      const p = await open(me, { viewport }); await section(p, 2); await p.locator('.coach').nth(2).locator('.tick').nth(24).focus(); const under = [];
      const covered = () => p.evaluate(() => { const el = document.activeElement, r = el.getBoundingClientRect(), x = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + 1); return el.closest('.line') && x?.closest('.coach-h, .top') ? [`${el.closest('.line').dataset.id} at ${Math.round(r.top)}`] : []; });
      for (let i = 0; i < 30; i++) { await p.keyboard.press('Shift+Tab'); if ((await covered()).length) { await wait(100); under.push(...await covered()); } } // Safari scrolls a moment later
      eq(under, [], `${viewport.width} px`);
    }
  });

  test('Compare by keyboard: the next Tab goes on with the same person', async (open) => {
    const me = await s.person(), [a, b] = [await s.person('Ravi'), await s.person('Sita')]; await s.befriend(me, a); await s.befriend(me, b);
    const p = await open(me, { url: '/#friends' }), compare = p.locator('[data-act="compare"]'); await compare.waitFor(); const id = await compare.getAttribute('data-id');
    await compare.focus(); await p.keyboard.press('Enter'); await until('on the sheet', async () => /is now on your sheet/.test(await toast(p))); eq(await focus(p, '.prow'), id);
  });

  test('an invite link for someone new: the sign-up form says who, and Friends still knows later', async (open) => {
    const ravi = await s.person('Ravi'), p = await open(null, { url: `/#add=${ravi.username}` }), lede = () => p.locator('#auth .lede').innerText(), title = () => p.locator('#auth-title').innerText();
    assert.match(await lede(), new RegExp(`@${ravi.username} invited you`)); const up = await title();
    await p.click('#auth-toggle'); assert.notEqual(await title(), up); assert.match(await lede(), /invited you/);
    await go(p, ''); await p.waitForSelector('#home:not(.hidden)'); await go(p, '#signup'); await p.waitForSelector('#auth:not(.hidden)');
    assert.doesNotMatch(await lede(), /invited/); eq(await title(), up);
    const name = `guest_${Date.now() % 1e6}`; await p.fill('#auth-user', name); await p.fill('#auth-pass', 'a-long-password'); await p.fill('#auth-pass2', 'a-long-password'); await wait(100); await p.click('#auth-submit');
    await p.waitForSelector('#app:not(.hidden)'); await p.locator('dialog[open] [data-close]').first().click({ timeout: 1500 }).catch(() => {});
    await go(p, '#settings'); await go(p, '#friends'); await until('name filled in', async () => await p.locator('#add-name').inputValue() === ravi.username);
    await p.locator('#add-form [type="submit"]').click(); await until('sent', async () => /Request sent/.test(await p.locator('#add-msg').innerText()));
    await go(p, '#settings'); await go(p, '#friends'); await p.waitForSelector('#add-form'); eq([await p.locator('#add-msg').innerText(), await p.locator('#add-name').inputValue()], ['', '']);
  });

  test('an invitation is over once we are friends', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'), asha = await s.person('Asha'); await s.befriend(me, ravi);
    await s.db.query('insert into friendships (a, b, requested_by) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1)', [asha.id, me.id]);
    const p = await open(me, { url: `/#add=${ravi.username}` }), now = async () => [await p.locator('#add-msg').innerText(), await p.locator('#add-name').inputValue()];
    await p.waitForSelector('#add-form'); eq(await now(), ['', '']);
    await go(p, `#add=${asha.username}`); await until('asha invited me', async () => (await now())[1] === asha.username);
    await p.locator(`[data-act="accept"][data-id="${asha.id}"]`).click(); await until('over', async () => (await now()).join('') === '');
  });

  test('leaving the page while a request is on its way: the answer comes as a message', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'), p = await open(me, { url: '/#friends' }), late = s.hold(me, 'POST', /add_friend/);
    await p.fill('#add-name', ravi.username); await p.keyboard.press('Enter'); await until('asked', () => late.rule.hits);
    await go(p, '#settings'); await p.waitForSelector('#v-settings:not([hidden])'); late();
    await until('message', async () => /Request sent/.test(await toast(p))); eq(p.errors, []);
  });

  test('an overdue Revisit can be given the same gap again', async (open) => {
    const me = await s.person(), id = A2Z[0]; await s.db.query("insert into problem_marks (user_id, problem_id, revisit_on, stage) values ($1, $2, current_date - 7, 0)", [me.id, id]);
    const p = await open(me); await section(p); await details(p, id);
    eq([await p.locator('#d-when :checked').count(), /^Due now/.test(await p.locator('#d-next').innerText())], [0, true]);
    await p.locator('#d-when label').nth(1).click(); assert.match(await p.locator('#d-next').innerText(), /^Comes back/);
    await until('saved', async () => new Date((await s.marks(me))[id].revisit_on) > new Date());
  });
});

// ---------- account, auto-tick and friends ----------
describe('settings and friends', { concurrency: 5 }, () => {
  const T = 1766700000; // a moment on 26 December 2025
  const one = async (sql, ...args) => (await s.db.query(sql, args)).rows[0];

  test('Settings: name, Discover, theme, password and the download', async (open) => {
    const me = await s.person(); await s.solve(me, 'two-sum'); await s.note(me, '3sum', 'two pointers');
    const p = await open(me, { url: '/#settings' }), note = (form) => p.locator(`${form} .note`).innerText(), told = (what) => until(what, async () => (await toast(p)).includes(what));
    await p.fill('#s-name-in', ' '); await p.keyboard.press('Enter'); eq(await note('#s-name'), 'Enter a name.');
    await p.fill('#s-name-in', 'Asha Rao'); await p.keyboard.press('Enter'); await told('Name saved');
    await p.locator('.switch-row').click(); await told('no longer listed');
    await go(p, '#discover'); await p.locator('[data-act="list-me"]').click(); await told("You're listed");
    eq(await one('select display_name, discoverable from profiles where id = $1', me.id), { display_name: 'Asha Rao', discoverable: true });
    await go(p, ''); await until('my new name on the sheet', async () => /Asha Rao/.test(await p.locator('#duo').innerText()));
    await go(p, '#settings'); await p.locator('.seg-row label', { hasText: 'Dark' }).click(); await p.reload(); await p.waitForSelector('#app:not(.hidden)');
    eq(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
    const [file] = await Promise.all([p.waitForEvent('download'), p.locator('[data-export]').click()]), data = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
    eq([data.username, data.solved.map((x) => x.problem), data.notes.map((x) => x.note)], [me.username, ['two-sum'], ['two pointers']]);
    await p.locator('#s-pass-more summary').press('Enter'); await until('the first field has the focus', () => p.evaluate(() => document.activeElement.id === 's-pass1'));
    await p.fill('#s-pass1', 'another-password'); await p.fill('#s-pass2', 'anoter-password'); await p.keyboard.press('Enter'); eq(await note('#s-pass'), "Passwords don't match.");
    await p.fill('#s-pass2', 'another-password'); await p.keyboard.press('Enter'); await told('Password changed'); eq(await p.evaluate(() => [document.querySelector('#s-pass-more').open, document.activeElement.tagName]), [false, 'SUMMARY']);
    await p.locator('#settings-body [data-signout]').click(); await p.waitForSelector('#home:not(.hidden)'); await go(p, '#signin');
    await p.fill('#auth-user', me.username); await p.fill('#auth-pass', 'another-password'); await p.click('#auth-submit'); await p.waitForSelector('#app:not(.hidden)'); eq(p.errors, []);
  });

  test('recovery email: a wrong code, sent again, confirmed, used for a forgotten password, removed', async (open) => {
    const me = await s.person(), p = await open(me, { url: '/#settings' }), mail = p.locator('#s-mail'), field = mail.locator('input'), to = 'asha@example.com';
    const mails = (what) => s.mails.filter((m) => m.to[0] === to && what.test(m.text)), code = () => mails(/Your code is/).at(-1).text.match(/\d{6}/)[0];
    await field.fill(to); await p.keyboard.press('Enter'); await mail.locator('[data-mail-form="verify"]').waitFor();
    await field.fill(code() === '000000' ? '111111' : '000000'); await p.keyboard.press('Enter'); await until('refused', async () => /Wrong code/.test(await mail.locator('.note').innerText()));
    await mail.locator('[data-mail="edit"]').click(); eq(await field.inputValue(), to); // "send again" does not ask for the address again
    await p.keyboard.press('Enter'); await mail.locator('[data-mail-form="verify"]').waitFor(); await field.fill(code()); await p.keyboard.press('Enter');
    await until('confirmed', async () => /asha@example\.com/.test(await mail.innerText()) && await field.count() === 0);
    const q = await open(null, { url: '/#signin' }); await q.click('#auth-forgot'); await q.fill('#auth-user', me.username); await q.click('#auth-submit');
    await until('the answer', async () => /a reset link is on its way/.test(await q.locator('#auth-msg').innerText())); await until('the link', () => mails(/#reset=/).length === 1);
    await mail.locator('[data-mail="remove"]').click(); await until('removed', async () => await field.count() === 1 && !await one('select 1 from recovery_emails where user_id = $1', me.id));
  });

  test('sign-up with a recovery email: the message leads to the place for the code', async (open) => {
    const p = await open(null, { url: '/#signup' }), name = `mail_${Date.now() % 1e6}`, to = `${name}@example.com`;
    await p.fill('#auth-user', name); await p.fill('#auth-pass', 'a-long-password'); await p.fill('#auth-pass2', 'a-long-password'); await p.fill('#auth-mail', to); await wait(100); await p.click('#auth-submit');
    await p.waitForSelector('#app:not(.hidden)'); await until('the message', async () => (await toast(p)).includes(to)); await p.locator('#toast button').click();
    await p.locator('[data-mail-form="verify"] input').fill(s.mails.find((m) => m.to[0] === to).text.match(/\d{6}/)[0]); await p.keyboard.press('Enter');
    await until('confirmed', async () => (await one('select email from recovery_emails r join profiles p on p.id = r.user_id where username = $1', name))?.email === to); eq(p.errors, []);
  });

  test('the sign-up form says what is missing and goes to that field', async (open) => {
    const p = await open(null, { url: '/#signup' });
    for (const [fields, says, at] of [[{}, /^Enter your username/, 'user'], [{ user: 'a b' }, /^Usernames are 3/, 'user'], [{ user: 'good_name' }, /^Enter your password/, 'pass'], [{ pass: 'short' }, /^Use at least 8/, 'pass'],
      [{ pass: 'long-enough', pass2: 'long-enouhg' }, /^Passwords don't match/, 'pass2'], [{ pass2: 'long-enough', mail: 'me@nowhere' }, /look like an email/, 'mail']]) {
      for (const [id, v] of Object.entries(fields)) await p.fill(`#auth-${id}`, v);
      await p.click('#auth-submit'); assert.match(await p.locator('#auth-msg').innerText(), says); eq(await p.evaluate(() => document.activeElement.id), `auth-${at}`);
    }
    await p.click('#auth-show'); eq(await p.locator('#auth-form input[type="password"]').count(), 0);
  });

  test('auto-tick in Settings: a wrong name, connected, checked, disconnected', async (open) => {
    const me = await s.person(), p = await open(me, { url: '/#settings' }), line = p.locator('.link-row[data-site="leetcode"]'), use = (what) => line.locator(`[data-link="${what}"]`).click();
    const note = (what) => until(String(what), async () => what.test(await line.locator('.note').innerText())), told = (what) => until(String(what), async () => what.test(await toast(p)));
    s.solves.settings_lc = [['two-sum', T]];
    await use('edit'); await p.keyboard.press('Enter'); await note(/^Enter your LeetCode username/);
    await p.keyboard.type('no_such_one'); await p.keyboard.press('Enter'); await note(/No LeetCode user called “no_such_one”/);
    await line.locator('input').fill('Settings_LC'); await p.keyboard.press('Enter'); await told(/Ticked Two Sum you already solved/); eq([await s.ticks(me), await count(p, me)], [['two-sum'], 1]);
    await use('sync'); await told(/Checked less than a minute ago/); assert.match(await line.innerText(), /settings_lc · checked just now/);
    await use('edit'); await use('cancel'); await use('edit'); await use('unlink'); await told(/LeetCode disconnected/);
    eq([await s.ticks(me), await one('select 1 from leetcode_links where user_id = $1', me.id)], [['two-sum'], undefined]);
  });

  test('the prompts: usernames, one right and one wrong; on a phone first the installation', async (open) => {
    const me = await s.person(), mine = `names:${me.id}`; s.solves.prompt_lc = [['two-sum', T]]; s.solves.prompt_gfg = [];
    const ready = async (options, before = () => {}) => {
      const p = await open(me, { clock: true, ...options }); await p.evaluate(() => localStorage.removeItem('nudges')); await p.reload(); await p.waitForSelector('#app:not(.hidden)');
      await p.evaluate(before); await wait(200); await p.clock.fastForward(6000); await p.waitForSelector('#sheet[open]'); return p;
    };
    const p = await ready(), names = p.locator('#sheet .names'); await p.keyboard.press('Tab');
    await names.locator('[type="submit"]').click(); assert.match(await p.locator('#nm-leetcode').innerText(), /at least one/);
    await p.fill('#nu-leetcode', 'prompt_lc'); await p.fill('#nu-gfg', 'no_such_one'); await p.keyboard.press('Enter');
    await until('one of two', async () => /No GeeksforGeeks user/.test(await p.locator('#nm-gfg').innerText()) && await p.locator('#nm-leetcode').innerText() === 'Connected');
    await p.fill('#nu-gfg', 'prompt_gfg'); await p.keyboard.press('Enter'); await until('both', async () => /^Connected/.test(await toast(p)) && await p.locator('#sheet[open]').count() === 0);
    eq([await s.ticks(me), JSON.parse(await stored(p, 'nudges'))[mine].n], [['two-sum'], 9]);
    const phone = await ready(PHONE, () => dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => { window.asked = true; }, userChoice: Promise.resolve({ outcome: 'accepted' }) })));
    await phone.locator('#sheet [data-go]').click(); await until('installed', async () => await phone.evaluate(() => window.asked) && JSON.parse(await stored(phone, 'nudges')).install.n === 9);
  });

  test('friends: ask, cancel, decline, report, block, unblock, remove, invite link', async (open) => {
    const [me, bala, chitra, devi, esha] = await Promise.all(['Asha', 'Bala', 'Chitra', 'Devi', 'Esha'].map((n) => s.person(n))); for (const x of [chitra, devi, esha]) await s.befriend(me, x);
    const p = await open(me, { url: '/#friends' }), told = (what, w = p) => until(what, async () => (await toast(w)).includes(what)), on = (act, who, w = p) => w.locator(`[data-act="${act}"][data-id="${who.id}"]`).click();
    const ask = async (name, says) => { await p.fill('#add-name', name); await p.keyboard.press('Enter'); await until(String(says), async () => says.test(await p.locator('#add-msg').innerText())); };
    await ask('x', /^Enter a username/); await ask('no_such_person', /^No one has/); await ask(me.username, /^That's you/); await ask(`@${bala.username.toUpperCase()}`, /^Request sent to bala/);
    await on('remove', bala); await told('Request cancelled');
    const late = s.hold(me, 'POST', /add_friend/); await p.fill('#add-name', bala.username); await p.keyboard.press('Enter'); await until('asked', () => late.rule.hits); await p.fill('#add-name', 'the_next_one');
    late(); await until('the answer', async () => await p.locator('#add-form [type="submit"]').innerText() === 'Send request'); eq(await p.locator('#add-name').inputValue(), 'the_next_one'); // typed meanwhile
    await ask(bala.username, /^You're already friends/);
    const q = await open(bala, { url: '/#friends' }); eq(await q.locator('#badge').innerText(), '1'); await on('remove', me, q); await told('Request declined', q); eq(await q.locator('#badge').isVisible(), false);
    await on('more', chitra); await p.locator('[data-do="report"]').click(); await p.click('#sheet [type="submit"]'); assert.match(await p.locator('#why-msg').innerText(), /^Say briefly/);
    await p.fill('#why', 'rude name'); await p.click('#sheet [type="submit"]'); await told('Report sent'); eq((await one('select reason from reports where reported = $1', chitra.id)).reason, 'rude name');
    await on('more', chitra); await p.locator('[data-do="block"]').click(); await told('Chitra blocked'); await on('unblock', chitra); await told('Chitra unblocked');
    await on('more', esha); await s.db.query('delete from auth.users where id = $1', [esha.id]); await p.locator('[data-do="block"]').click(); await told('This account no longer exists'); await until('off the list', async () => !await p.locator(`.prow[data-id="${esha.id}"]`).count());
    await on('more', devi); await p.locator('[data-do="remove"]').click(); await told('Devi removed'); await until('nobody left', async () => /No friends yet/.test(await p.locator('#lists').innerText()));
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']); await p.locator('[data-act="invite"]').click(); await told('Invite link copied');
    eq(await p.evaluate(() => navigator.clipboard.readText()), `${s.url}/#add=${me.username}`); eq([...p.errors, ...q.errors], []);
  });

  test('what people type is shown as text everywhere, and the page runs no script but its own', async (open) => {
    const bad = '"><img src=x onerror=hit=1>', [me, eve, zed] = await Promise.all(['Asha', 'Eve', 'Zed'].map((n) => s.person(n)));
    for (const x of [me, eve, zed]) await s.db.query('update profiles set display_name = $2 where id = $1', [x.id, bad]); await s.befriend(me, eve); await s.note(me, A2Z[0], bad); await s.solve(eve, A2Z[1]);
    const p = await open(me), clean = async (where) => { assert((await p.locator('body').evaluate((b) => b.innerText + [...b.querySelectorAll('input, textarea')].map((x) => x.value))).includes(bad), `${where}: the name is not there`); eq([await p.locator('img').count(), await p.evaluate(() => window.hit)], [0, undefined], where); };
    await clean('the sheet'); await section(p); await details(p, A2Z[0]); await clean('details'); eq(await p.locator('#d-note').inputValue(), bad); await closeDetails(p);
    await s.solve(eve, A2Z[2]); await until('the message', async () => (await toast(p)).includes(bad)); await clean('a message');
    for (const page of ['#progress', '#friends', '#settings']) { await go(p, page); await until(page, async () => (await p.locator('main:not([hidden])').last().innerText()).length > 99); await clean(page); }
    await go(p, '#friends'); await p.locator('[data-act="more"]').click(); await clean('one friend'); await p.locator('[data-do="report"]').click(); await clean('a report'); await p.locator('#sheet [data-close]').click();
    await go(p, '#discover'); await p.locator('#results .prow').first().waitFor(); await clean('Discover'); await p.keyboard.press('Control+k'); await p.fill('#pal-in', bad); await clean('search');
    eq(await p.evaluate(() => { const x = document.createElement('script'); x.textContent = 'window.ran = 1'; document.body.append(x); return window.ran; }), undefined); // the security headers of vercel.json
  });

  test('a name nobody can see, and one that two friends share: the username says who it is', async (open) => {
    const [me, a, b, c] = await Promise.all(['Asha', 'Ravi', 'Ravi', 'Zed'].map((n) => s.person(n))); for (const x of [a, b, c]) await s.befriend(me, x);
    await s.db.query('update profiles set display_name = $2 where id = $1', [c.id, '\u3164']);
    const p = await open(me); eq((await p.locator('#compare option').allInnerTexts()).filter((x) => /@|zed/i.test(x)).sort(), [`Ravi (@${a.username})`, `Ravi (@${b.username})`, c.username].sort());
    await go(p, '#discover'); await p.fill('#find', c.username); await until('found', async () => await p.locator('#results .who b').innerText().catch(() => '') === c.username); eq(p.errors, []);
  });

  test('Discover: a failure and trying again, asking from the list, nobody found', async (open) => {
    const me = await s.person(); await s.person('Zoya Q'); const p = await open(me, { url: '/#discover' }), list = p.locator('#results'), shows = (what) => until(String(what), async () => what.test(await list.innerText())), said = () => p.locator('#results-n').textContent();
    const down = s.fail(me, 'POST', /rpc\/discover/, 500); await p.fill('#find', '@zoya'); await shows(/Couldn't load people/); eq(await said(), "Couldn't load people"); down();
    await list.locator('[data-act="retry"]').click(); await shows(/^Zoya Q/); eq(await said(), '1 person'); await list.locator('[data-act="ask"]').click(); await shows(/Request sent/);
    await p.fill('#find', 'nobody has this name'); await shows(/No one found/); eq(await said(), 'No one found');
  });

  test('Progress: another friend, earlier days, a day in the calendar, Revisit', async (open) => {
    const [me, ravi, sita] = await Promise.all(['Asha', 'Ravi', 'Sita'].map((n) => s.person(n))); await s.befriend(me, ravi); await s.befriend(me, sita);
    const solved = (who, id, days) => s.db.query('insert into progress (user_id, problem_id, done_at) values ($1, $2, now() - make_interval(days => $3))', [who.id, id, days]);
    for (let d = 0; d < 12; d++) await solved(me, A2Z[d], d);
    await solved(sita, A2Z[20], 3); await s.db.query('insert into problem_marks (user_id, problem_id, revisit_on, stage) values ($1, $2, current_date - 2, 1), ($1, $3, current_date - 1, 0)', [me.id, A2Z[0], A2Z[1]]);
    const p = await open(me); await p.evaluate(([k, v]) => localStorage.setItem(k, v), [`crew:${me.id}`, JSON.stringify([ravi.id, sita.id])]); await p.reload(); await p.waitForSelector('#app:not(.hidden)');
    await go(p, '#progress'); const days = p.locator('.dayrow'), cell = (d) => p.locator('[data-day]').nth(-1 - d);
    await until('the friends', async () => await p.locator('#p-friend option').count() === 2); await p.selectOption('#p-friend', sita.id); assert.match(await p.locator('.paces').innerText(), /Sita\s+1 in the last 7 days/);
    eq(await days.count(), 7); await cell(10).click(); await until('that day', async () => await days.count() === 11); await p.locator('[data-more-days]').click(); eq(await days.count(), 12);
    const says = async (what, answer) => { await p.locator('.prow [data-rev]').first().waitFor(); await p.locator(`[data-rev="${what}"]`).first().click(); await until(answer, async () => (await toast(p)).includes(answer)); };
    await says('still', 'Good. It comes back in 21 days.'); await wait(450); await says('again', 'It comes back in 3 days.'); eq(await p.locator('[data-rev]').count(), 0); eq(p.errors, []);
  });

  test('the keyboard on the sheet and in the search', async (open) => {
    const me = await s.person(), p = await open(me); await section(p); const ids = await firstIds(p, 2), key = (k) => p.keyboard.press(k);
    await key('j'); await key('j'); eq(await focus(p, '.line'), ids[1]); await key('k'); eq(await focus(p, '.line'), ids[0]);
    await key('x'); await until('ticked', async () => (await s.ticks(me)).includes(ids[0]));
    await key('e'); await p.waitForSelector('#sheet[open]'); await key('Escape'); eq(await focus(p, '.line'), ids[0]);
    const [tab] = await Promise.all([p.context().waitForEvent('page'), key('o')]); await tab.close();
    await key('Control+k'); await p.keyboard.type('sum'); const at = () => p.locator('#pal-list [aria-selected="true"]').getAttribute('id'); await until('results', async () => await p.locator('#pal-list li').count() > 3);
    await key('ArrowDown'); await key('ArrowDown'); eq(await at(), 'pal-2'); await key('ArrowUp'); eq(await at(), 'pal-1'); await key('ArrowUp'); await key('ArrowUp'); assert.notEqual(await at(), 'pal-0'); // goes round
    await key('Control+k'); eq(await p.locator('dialog[open]').count(), 0);
  });

  test('several friends on the sheet: who solved what, and picking them', async (open) => {
    const me = await s.person(), mates = await Promise.all([...'ABCDEFGHIJK'].map((x) => s.person(`Mate ${x}`))), [a, b, c] = mates; await Promise.all(mates.map((x) => s.befriend(me, x)));
    await s.solve(a, A2Z[0], A2Z[1]); await s.solve(b, A2Z[0]); await s.solve(c, A2Z[0]);
    const p = await open(me), pick = p.locator('.choose'), show = pick.locator('[type="submit"]'), says = () => pick.locator('.note').innerText(), on = (x) => pick.locator(`[value="${x.id}"]`);
    await p.locator('[data-crew]').click(); for (const x of await pick.locator('.tick:checked').all()) await press(x);
    eq([await says(), await show.isEnabled()], ['Pick at least one friend.', false]);
    await pick.locator('[type="search"]').fill('mate c'); eq(await pick.locator('li:visible').count(), 1); await press(on(c)); await pick.locator('[type="search"]').fill('');
    for (const x of mates.slice(3, 8)) await press(on(x)); assert.match(await says(), /^That's 6, the most/); eq(await on(a).isDisabled(), true);
    for (const x of mates.slice(3, 8)) await press(on(x)); await press(on(a)); await press(on(b)); await show.click();
    await until('three of them', async () => await p.locator('#duo .crew li').count() === 3); eq(await p.locator('dialog[open]').count(), 0); assert.match(await p.locator('#legend').innerText(), /1 to 3 friends/);
    await section(p); const solved = (id) => row(p, id).locator('[data-in].on').count(); eq([await solved(A2Z[0]), await solved(A2Z[1]), await solved(A2Z[2])], [3, 1, 0]);
    const colour = (id) => p.locator(`#map .d[data-id="${id}"]`).evaluate((el) => getComputedStyle(el).getPropertyValue('--pc')); assert.notEqual(await colour(A2Z[0]), await colour(A2Z[1]));
    await p.evaluate(() => scrollTo(0, 0)); await p.locator(`#map .d[data-id="${A2Z[1]}"]`).hover(); assert.match(await p.locator('#tip').innerText(), /Mate A$/); eq(p.errors, []);
  });

  test('with motion on: ticks, a friend\'s tick, folding and a finished group end where they do without', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi); await s.solve(ravi, A2Z[0]);
    const p = await open(me, { reducedMotion: 'no-preference' }); await section(p); const group = await firstIds(p, 400), last = group.at(-1);
    await box(p, A2Z[0]).press('Space'); eq(await focus(p, '.line'), A2Z[0]); assert(await p.evaluate(() => document.getAnimations().length > 0)); // the dot of both of us
    await s.solve(me, ...group.slice(1, -1)); await until('all but one', async () => await count(p, me) === group.length - 1);
    await p.locator('.coach-toggle').nth(1).click(); await p.locator('.coach-toggle').nth(1).click(); await press(box(p, last)); await until('the group is done', async () => /You finished/.test(await toast(p)));
    await s.solve(ravi, last); await until('ravi has it too', async () => /\btheirs\b/.test(await row(p, last).getAttribute('class')));
    await until('all at rest', () => p.evaluate(() => !document.querySelector('.drawing, .d-loop') && document.getAnimations().every((x) => x.playState !== 'running' || x.effect.getTiming().iterations === Infinity)));
    eq([await row(p, last).evaluate((el) => el.className.split(' ').includes('mine')), await p.locator('.coach-body:visible').count(), p.errors], [true, 1, []]);
  });

  test('home page: the example can be tried', async (open) => {
    const p = await open(null), mine = () => p.locator('#home-me').innerText().then(Number), first = p.locator('#home-rows .tick').first(); await first.waitFor({ state: 'attached' });
    const n = await mine(), was = await first.isChecked(); await press(first); eq(await mine(), was ? n - 1 : n + 1);
    await p.locator('#home-map .cl').last().click(); eq(await mine(), (was ? n - 1 : n + 1) + 1); assert.match(await p.locator('#home-said').textContent(), /solved\. You: \d+/);
    assert.match(await p.locator('#home-try').textContent(), /This is an example/); await p.waitForFunction(() => /Your friend just solved/.test(document.getElementById('home-try').textContent)); // the friend answers, once
    const before = await mine(), told = (text) => until(text, async () => (await p.locator('#home-checked').textContent()) === text);
    await p.locator('#home-check').click(); await told('Ticked 2 problems from LeetCode.'); eq([await mine(), await p.locator('#home-auto .tick:checked').count()], [before + 2, 2]);
    await p.locator('#home-auto .tick').first().dispatchEvent('click'); await p.locator('#home-check').click(); await told('Nothing new on LeetCode.'); eq(await mine(), before + 1); // unticked by hand stays unticked
    const date = () => p.locator('#home-back').textContent(), soon = await date(); await p.locator('#home-when input').last().dispatchEvent('click'); assert.match(await date(), /^Comes back on \d+ \w+/); assert.notEqual(await date(), soon);
  });
});

// ---------- dialogs, touch and start ----------
describe('dialogs and start', { concurrency: 5 }, () => {
  const sheet = (p) => p.evaluate(() => { const d = document.getElementById('sheet'), r = d.getBoundingClientRect(); return { open: d.open, x: r.x, y: r.y, end: Math.round(d.querySelector('.sheet-acts').getBoundingClientRect().bottom), page: Math.round(scrollY) }; });

  test('phone: a finger scrolls the details to the last button; pulling the heading down closes them', async (open) => {
    const me = await s.person(), p = await open(me, { ...PHONE, viewport: { width: 360, height: 560 } });
    await section(p, 2); const id = (await firstIds(p, 4))[3]; await row(p, id).evaluate((el) => el.scrollIntoView({ block: 'center' })); await wait(100);
    await details(p, id); const a = await sheet(p); assert(a.end > 560 && a.page > 0, JSON.stringify(a));
    await swipe(p, 180, 420, -250); await swipe(p, 180, 420, -250);
    const b = await sheet(p); assert(b.open && b.end <= 560, JSON.stringify(b)); eq(b.page, a.page);
    for (const dy of [11, 45]) { // the handle, the name of the problem
      await closeDetails(p); await details(p, id); await wait(50); const { y } = await sheet(p);
      await swipe(p, 180, y + dy, 40); eq((await sheet(p)).open, true); // only a little: it stays
      await swipe(p, 180, y + dy, 200); const c = await sheet(p); eq([c.open, c.page], [false, a.page]);
      await details(p, id);
    }
  });

  test('a dialog closes when pressed beside it, not on its own edge, nor when a text selection ends outside', async (open) => {
    const me = await s.person(), p = await open(me); await section(p); const [id] = await firstIds(p, 1);
    const isOpen = (q) => p.evaluate((x) => document.querySelector(x).open, q);
    for (const [q, show, input] of [['#sheet', () => details(p, id), '#d-note'], ['#palette', () => p.locator('[data-search]').first().click(), '#palette input']]) {
      await show(); await p.fill(input, 'two words'); const r = await p.locator(q).boundingBox(), i = await p.locator(input).boundingBox();
      await p.mouse.click(r.x + 5, r.y + 5); await p.mouse.click(r.x + r.width - 5, r.y + r.height - 5); eq(await isOpen(q), true);
      await p.mouse.move(i.x + 60, i.y + 20); await p.mouse.down(); await p.mouse.move(r.x - 60, i.y + 20, { steps: 5 }); await p.mouse.up(); eq([await isOpen(q), await p.inputValue(input)], [true, 'two words']);
      await p.mouse.click(r.x - 60, r.y + 40); eq(await isOpen(q), false);
    }
    await until('note saved', async () => (await s.marks(me))[id]?.note === 'two words');
  });

  test('friends on the sheet: a failure is said in the window; a late answer leaves the next window alone', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'), asha = await s.person('Asha'); await s.befriend(me, ravi); await s.befriend(me, asha); await s.solve(ravi, A2Z[0]);
    const p = await open(me), pick = p.locator('.choose'), show = pick.locator('[type="submit"]'); await section(p);
    const choose = async () => { await p.locator('[data-crew]').click(); await pick.locator(`label:has([value="${asha.id}"])`).click(); };
    const broken = s.fail(me, 'GET', new RegExp(`/progress.*${asha.id}`), 400); await choose(); await show.click();
    await until('says why', async () => /Couldn't load/.test(await pick.locator('.note').innerText())); eq(await show.isEnabled(), true);
    broken(); await p.locator('#sheet .btn[data-close]').click();
    const late = s.hold(me, 'GET', new RegExp(`/progress.*${asha.id}`)); await choose(); await show.click(); await until('asked', () => late.rule.hits);
    await p.locator('#sheet .btn[data-close]').click(); await details(p, A2Z[1]); await p.fill('#d-note', 'half a tho'); late();
    await until('both on the sheet', async () => await p.locator('#duo .crew li').count() === 2);
    eq([(await sheet(p)).open, await p.inputValue('#d-note'), p.errors], [true, 'half a tho', []]);
  });

  test('a report answered late: the next window stays, and a failure is told', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'), asha = await s.person('Asha'); await s.befriend(me, ravi); await s.befriend(me, asha);
    const p = await open(me, { url: '/#friends' }), more = (who) => p.locator(`[data-act="more"][data-id="${who.id}"]`).click();
    const report = async () => { await more(ravi); await p.locator('[data-do="report"]').click(); await p.fill('#why', 'spam'); await p.locator('#sheet [type="submit"]').click(); };
    let late = s.hold(me, 'POST', /report_user/); await report(); await until('sent', () => late.rule.hits);
    await p.locator('#sheet [data-close]').click(); await more(asha); late(); await until('told', async () => /Report sent/.test(await toast(p)));
    eq([(await sheet(p)).open, await p.locator('#sheet-t').innerText().then((x) => x.includes('Asha'))], [true, true]);
    await p.locator('#sheet [data-close]').click(); late = s.hold(me, 'POST', /report_user/, 'before'); await report(); await until('sent again', () => late.rule.hits);
    await p.locator('#sheet [data-close]').click(); await more(asha); s.fail(me, 'POST', /report_user/, 500); late();
    await until('told', async () => /wasn't sent/.test(await toast(p))); eq([(await sheet(p)).open, p.errors], [true, []]);
  });

  test('"Skip to the content" stays on the page you are on', async (open) => {
    const me = await s.person(), p = await open(me), at = () => p.evaluate(() => [location.hash, document.activeElement.id]);
    for (const [hash, id] of [['', 'list'], ['#progress', 'v-progress'], ['#friends', 'v-people'], ['#settings', 'v-settings']]) {
      await go(p, hash); await p.waitForSelector(`#${id}:visible`); await p.locator('[data-skip-link]').focus(); await p.keyboard.press('Enter');
      eq(await at(), [hash, id]);
    }
  });

  test('someone new sees the home page before the app has loaded; a link to a form and a signed-in person do not', async (open) => {
    const me = await s.person(), p = await open(null), ctx = p.context(); let load; const loaded = new Promise((r) => { load = r; });
    await ctx.route(/\/app\.js/, async (r) => { await loaded; await r.continue().catch(() => {}); });
    const at = async (url) => { await p.goto('about:blank'); await p.goto(s.url + url, { waitUntil: 'commit' }); await p.waitForSelector('#toast', { state: 'attached' }); return visible(p, 'boot', 'home', 'auth', 'app'); };
    for (const [url, view] of [['/#signin', 'boot'], ['/#signup', 'boot'], [`/#add=${me.username}`, 'boot'], ['/#reset=abc', 'boot'], ['/#list', 'home'], ['/', 'home']]) eq([url, ...await at(url)], [url, view]);
    load(); await until('the example', () => p.locator('.home-map .cl').count()); eq(await visible(p, 'boot', 'home', 'auth', 'app'), ['home']);
    await p.locator('a[href="#signin"]').first().click(); await until('the form', async () => String(await visible(p, 'home', 'auth')) === 'auth');
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [TOKEN, JSON.stringify(s.signIn(me))]);
    await ctx.unroute(/\/app\.js/); await ctx.route(/\/app\.js/, () => {}); eq(await at('/'), ['boot']);
  });

  test('the app does not start: says why when something is broken, waits when it is only slow', async (open) => {
    const p = await open(null, { url: '/#signin' }), ctx = p.context(), label = () => p.locator('.boot-label').textContent();
    await ctx.addInitScript(() => { const real = setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms >= 4000 ? ms / 40 : ms, ...a); }); // 12 seconds pass in 0.3
    let load, n = 0; const loaded = new Promise((r) => { load = r; });
    await ctx.route(/\/core\.js/, async (r) => { if (!n++) await loaded; await r.continue(); });
    await p.goto('about:blank'); await p.goto(`${s.url}/#signin`, { waitUntil: 'commit' }); await p.waitForSelector('.boot-label'); await wait(1200); assert.match(await label(), /Drawing the dots/);
    load(); await p.waitForSelector('#auth:not(.hidden)');
    await ctx.unroute(/\/core\.js/); await ctx.route(/\/core\.js/, (r) => r.fulfill({ status: 404, body: '' }));
    for (const url of ['/#signin', '/']) { await p.goto('about:blank'); await p.goto(s.url + url); await until('the reason', async () => /didn’t load[^]*core\.js[^]* 404/.test(await label())); eq(await visible(p, 'boot', 'home'), ['boot']); }
  });

  test('dev.html shows made-up data and asks no other address', async () => {
    const server = await serve(0), url = `http://127.0.0.1:${server.address().port}`, ctx = await browser.newContext(), asked = [];
    try {
      await ctx.route(() => true, (r) => { const u = r.request().url(); if (!u.startsWith(url) || /vendor|supabase-js/.test(u)) asked.push(u); return u.startsWith(url) ? r.continue() : r.abort(); });
      const p = await ctx.newPage(); await p.goto(`${url}/dev.html?rich`); await p.waitForSelector('#app:not(.hidden) #rows .coach');
      assert(await p.evaluate(() => typeof window.__partner === 'function')); assert(+await p.locator('#duo [data-n]').first().innerText() > 0); eq(asked, []);
    } finally { await ctx.close(); server.close(); }
  });

  test('a double tap or a held Enter opens a window and presses nothing in it', async (open) => {
    const me = await s.person(), mates = await Promise.all([...'ABCDEFGHIJ'].map((x) => s.person(`Mate ${x}`))); await Promise.all(mates.map((x) => s.befriend(me, x)));
    const p = await open(me, { ...PHONE, url: '/#friends' }), more = p.locator('[data-act="more"]').nth(5), close = p.locator('#sheet [data-close]'); await more.waitFor();
    const mid = async (b) => { const r = await b.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    // Two taps 0.1 s apart. A busy computer can send the second one so late that it is a press of its own: then once more.
    const twice = async (b, n = 1) => {
      const at = await mid(b); await Promise.all([p.touchscreen.tap(...at), wait(100).then(() => p.touchscreen.tap(...at))]); await wait(400);
      const gap = await p.evaluate(() => window.taps.at(-1) - window.taps.at(-2)); if (gap < 400) return;
      assert(n < 5, `the second tap came ${gap} ms after the first`); await p.evaluate(() => document.querySelector('dialog[open]')?.close()); await twice(b, n + 1);
    };
    await p.evaluate(() => { window.taps = []; addEventListener('click', (e) => window.taps.push(e.timeStamp), true); });
    await more.click(); await wait(400); const [, y] = await mid(p.locator('#sheet [data-do="remove"]')); await close.click();
    await p.evaluate((by) => scrollBy(0, by), (await mid(more))[1] - y); await twice(more); eq((await sheet(p)).open, true); await close.click(); // the second tap was on "Remove friend"
    await more.focus(); await holdEnter(p); eq((await sheet(p)).open, true); await close.click();
    await twice(p.locator('[data-search]:visible').first()); eq(await p.locator('#palette[open]').count(), 1); await p.keyboard.press('Escape');
    eq((await s.db.query('select count(*)::int as n from friendships where $1 in (a, b)', [me.id])).rows[0].n, 10);
  });

  test('Back with a window or the search open closes it, and a note is kept', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi);
    const p = await open(me), opened = () => p.locator('dialog[open]').count();
    await go(p, '#friends'); await p.locator('[data-act="more"]').click(); eq(await opened(), 1); await p.goBack(); await until('closed', async () => !await opened()); eq(await visible(p, 'v-sheet', 'v-people'), ['v-sheet']);
    await go(p, '#progress'); await p.keyboard.press('Control+k'); eq(await opened(), 1); await p.goBack(); await until('closed', async () => !await opened()); eq(await visible(p, 'v-sheet', 'v-progress'), ['v-sheet']);
    await go(p, '#progress'); await go(p, ''); await section(p); await details(p, A2Z[0]); await p.fill('#d-note', 'half a thought'); await p.goBack(); await until('closed', async () => !await opened()); await until('saved', async () => (await s.marks(me))[A2Z[0]]?.note === 'half a thought');
  });

  test('a small phone: one line of buttons, messages beside the question, long names, targets of 44 px', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi); await s.solve(me, A2Z[0]); await s.solve(ravi, 'tuf-count-number-of-odd-digits-in-a-number');
    for (const [who, name] of [[me, 'Satyanarayanamurthy_Venkata'], [ravi, 'Lakshminarayanan_Subramaniam']]) await s.db.query('update profiles set display_name = $2 where id = $1', [who.id, name]);
    const p = await open(me, { ...PHONE, viewport: { width: 360, height: 740 } }), tops = (q) => p.locator(q).evaluateAll((l) => new Set(l.map((x) => Math.round(x.getBoundingClientRect().top))).size);
    const small = (q) => p.locator(q).evaluateAll((l) => l.filter((x) => x.checkVisibility() && x.getBoundingClientRect().height < 44).map((x) => `${x.textContent} ${Math.round(x.getBoundingClientRect().height)}`));
    eq(await tops('.next-actions .btn'), 1); await p.locator('[data-goto]').waitFor(); eq(await p.evaluate(() => document.documentElement.scrollWidth), 360); await p.evaluate(([k, ids]) => localStorage.setItem(k, JSON.stringify(ids.map((id) => ({ id, at: Date.now() })))), [`opened:${me.id}`, A2Z.slice(-3)]);
    await p.evaluate(() => scrollTo(0, 900)); await comeBack(p); await p.waitForSelector('#ask:not([hidden])'); eq(await tops('.ask-row .btn'), 1); await p.locator('#ask [data-ask="yes"]').click(); await p.waitForSelector('#toast:not([hidden])'); await wait(500);
    const [t, a] = await Promise.all(['#toast', '#ask'].map((q) => p.locator(q).boundingBox())); assert(t.y + t.height <= a.y || a.y + a.height <= t.y, `the message (${t.y} to ${t.y + t.height}) lies on the question (${a.y} to ${a.y + a.height})`);
    await go(p, '#progress'); await p.waitForSelector('.dayrow'); eq(await p.evaluate(() => document.documentElement.scrollWidth), 360); eq(await small('.dayrow .link'), []);
    await go(p, '#friends'); await p.waitForSelector('#add-form'); eq(await small('.seg a'), []); await go(p, '#settings'); await p.waitForSelector('#settings-body .seg-row label'); eq(await small('#settings-body :is(.btn, .link, .seg-row label, summary)'), []);
    const q = await open(null, { ...PHONE, url: '/#signin' }); eq(await q.locator('.alt .link').evaluateAll((l) => l.filter((x) => x.getBoundingClientRect().height < 44).length), 0);
  });

  test('sizes: counts on one line, the home page fits a small phone and does not jump', async (open) => {
    const me = await s.person(), p = await open(me, PHONE);
    assert((await p.locator('.t-of').first().boundingBox()).height < 30);
    const small = await open(null, { viewport: { width: 320, height: 640 } }); await until('the example', () => small.locator('.home-map .cl').count());
    eq(await small.evaluate(() => document.documentElement.scrollWidth), 320);
    for (const width of [390, 1366]) {
      const h = await open(null, { viewport: { width, height: 800 } }); await h.context().route(/problems\.json/, async (r) => { await wait(400); await r.continue(); });
      await h.addInitScript(() => { window.jump = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.jump += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
      await h.reload(); await until('the example', () => h.locator('.home-rows > *').count()); await wait(100);
      const jump = await h.evaluate(() => window.jump); assert(jump < .05, `${width} px: moved by ${jump}`);
    }
  });

  test('the friend\'s last solve, Up next on the map, words students use, the way out of a long filtered list', async (open) => {
    const me = await s.person(), ravi = await s.person('Ravi'); await s.befriend(me, ravi); await s.solve(ravi, 'edit-distance');
    const p = await open(me), next = await p.locator('#next [data-next-done]').getAttribute('data-next-done');
    eq(await p.locator('#map .d.nx').evaluateAll((l) => l.map((d) => d.dataset.id)), [next]); await p.locator('#next [data-skip]').click(); eq(await p.locator('#map .d.nx').count(), 1); assert.notEqual(await p.locator('#map .d.nx').getAttribute('data-id'), next);
    assert.match(await p.locator('[data-last]').innerText(), /^Last:\s+\S/); await p.locator('[data-goto]').click(); await until('its row', async () => await focus(p, '.line') === 'edit-distance');
    await p.locator('[data-day-list]').click(); await p.waitForSelector('.dayrow'); await go(p, '');
    await p.keyboard.press('Control+k'); for (const [typed, title] of [['2 sum', /Two Sum/], ['bfs', /BFS|Level|Breadth/i], ['dfs', /Traversal/], ['permutaton', /Permutation/]]) { await p.fill('#pal-in', typed); assert.match(await p.locator('#pal-list').innerText(), title); }
    await p.keyboard.press('Escape'); await p.selectOption('#f-diff', 'Hard'); await p.locator('#rows [data-clear]').click(); eq(await p.locator('#f-diff').inputValue(), ''); eq(p.errors, []);
  });

  test('search goes to a problem far down while a filter is on', async (open) => {
    const me = await s.person();
    for (const o of [PHONE, {}]) {
      const p = await open(me, o); await p.selectOption('#f-diff', 'Hard'); await p.locator('[data-search]:visible').first().click();
      await p.fill('#palette input', 'edit distance'); await p.keyboard.press('Enter');
      await until('on screen', () => p.evaluate(() => { const r = document.querySelector('#rows .line[data-id="edit-distance"]')?.getBoundingClientRect(); return r && r.top > 60 && r.bottom < innerHeight; }));
    }
  });
});

// ---------- the installed app: what the service worker keeps ----------
describe('installed', { concurrency: 3 }, () => {
  const DIST = process.env.SITE_DIR || 'dist', VERSION = fs.readFileSync(path.join(DIST, 'sw.js'), 'utf8').match(/v=(\w+)/)[1], NEXT = 'thenextone';
  let next; // the same site as a later version
  before(() => {
    next = fs.mkdtempSync(path.join(os.tmpdir(), 'dsa-mates-')); fs.cpSync(DIST, next, { recursive: true });
    for (const f of fs.readdirSync(next)) if (/\.(js|html)$/.test(f)) fs.writeFileSync(path.join(next, f), fs.readFileSync(path.join(next, f), 'utf8').replaceAll(VERSION, NEXT));
  });
  after(() => fs.rmSync(next, { recursive: true, force: true }));

  const version = (p) => p.evaluate(() => document.querySelector('script[type="module"]').src.split('v=')[1]);
  const kept = (p) => p.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url.replace(location.origin, ''))))).flat());
  // Every file of one version, and nothing of another.
  const complete = (p, v) => until(`version ${v} is kept, alone`, async () => { const all = await kept(p); return all.filter((u) => u.endsWith(`?v=${v}`)).length >= 17 && all.every((u) => !u.includes('?v=') || u.endsWith(`?v=${v}`)) && all; });
  const opens = (p) => p.waitForSelector('#app:not(.hidden) #rows .coach');
  async function installed(open, who) {
    const site = await s.site(), p = await open(who, { site, serviceWorkers: 'allow' });
    await complete(p, VERSION); await p.waitForFunction(() => navigator.serviceWorker.controller);
    return [p, site];
  }

  test('after one visit it opens without a connection; a tick made there is sent later', async (open) => {
    const me = await s.person(), [p, site] = await installed(open, me);
    site.down = true; const mend = s.cut(me); await p.reload(); await opens(p); await section(p);
    const [id] = await firstIds(p, 1); await press(box(p, id));
    await p.goto(`${site.url}/how.html`); assert.match(await p.locator('h1').innerText(), /\w/);
    site.down = false; mend(); await p.goto(site.url); await opens(p);
    await until('the tick is sent', async () => (await s.ticks(me)).includes(id));
    eq((await kept(p)).filter((u) => !u.startsWith('/') || /\/v1\//.test(u)), []); // nobody's data is in there
  });

  test('a new version is there on the next visit, whole, and replaces the old one', async (open) => {
    const [p, site] = await installed(open, await s.person());
    site.root = next; await p.reload(); await opens(p); assert.equal(await version(p), NEXT);
    await complete(p, NEXT);
    site.down = true; await p.reload(); await opens(p); assert.equal(await version(p), NEXT);
  });

  for (const [what, how] of [['is lost on the way', 'lost'], ['is not on the server', 'gone']]) test(`a new version of which a file ${what}: the old one opens, until everything is there`, async (open) => {
    const [p, site] = await installed(open, await s.person());
    site.root = next; site[how] = /sheet\.js/; await p.reload(); await opens(p); assert.equal(await version(p), VERSION);
    site.down = true; await p.reload(); await opens(p); assert.equal(await version(p), VERSION);
    site.down = false; site[how] = null; await p.reload(); await opens(p);
    await complete(p, NEXT); await p.reload(); await opens(p); assert.equal(await version(p), NEXT);
  });
});
