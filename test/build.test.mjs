// The scripts: what the build must stop, what changes the version, and what the development server must not share.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { serve } from '../scripts/dev.mjs';

// Runs a script in a copy of the project in which something was changed.
async function run(t, script, change = () => {}, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsa-mates-')), at = (f) => path.join(dir, f);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const f of fs.readdirSync('.')) if (/\.(js|html|css|json)$/.test(f) || ['data', 'fonts', 'icons', 'raw', 'scripts', 'vendor'].includes(f)) fs.cpSync(f, at(f), { recursive: true });
  for (const f of ['supabase/problems.sql', 'supabase/functions/_shared/kit.ts']) fs.cpSync(f, at(f));
  change((f, from, to) => { const old = fs.readFileSync(at(f), 'utf8'), now = old.replace(from, to); assert.notEqual(now, old, `${f}: nothing changed`); fs.writeFileSync(at(f), now); }, at);
  const child = spawn(process.execPath, [`scripts/${script}`, ...args], { cwd: dir }); let out = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; });
  const code = await new Promise((ok) => child.on('close', ok));
  return { code, out, version: out.match(/version (\w+)/)?.[1], read: (f) => fs.readFileSync(at(f), 'utf8') };
}

describe('the build', { concurrency: 4 }, () => {
  for (const [what, why, change] of [
    ['a syntax error', /links\.js/, (edit) => edit('links.js', /$/, '\nconst x = ;\n')],
    ['an imported name that does not exist', /nudgeX/, (edit) => edit('app.js', 'import { nudge }', 'import { nudgeX }')],
    ['an import that gets no version', /not stamped/, (edit) => edit('app.js', "from './core.js'", 'from "./core.js"')],
    ['the library renamed in core.js only', /does not exist/, (edit) => edit('core.js', '/supabase-js-2.120.0', '/another-2.120.0')],
    ['a missing icon', /icon-192/, (edit, at) => fs.rmSync(at('icons/icon-192.png'))],
    ['a manifest that names a missing picture', /shot-old\.png does not exist/, (edit) => edit('manifest.json', 'shot-wide', 'shot-old')],
    ['a broken manifest', /JSON/, (edit) => edit('manifest.json', '"name": "DSA Mates",', '"name": "DSA Mates"')],
    ['a page without the manifest', /does not name manifest/, (edit) => edit('index.html', /.*rel="manifest".*\r?\n/, '')],
    ['a link to a page that is gone', /help\.html does not exist/, (edit) => edit('index.html', 'href="terms.html"', 'href="help.html"')],
    ['a missing preload link', /preloads/, (edit) => edit('index.html', /.*modulepreload" href="data\.js.*\r?\n/, '')],
    ['a module that is in no list', /extra\.js is in none/, (edit, at) => fs.writeFileSync(at('extra.js'), 'export const a = 1;\n')],
    ['a page that is in no list', /about\.html is in none/, (edit, at) => fs.copyFileSync(at('terms.html'), at('about.html'))],
    ['an inline script', /inline script/, (edit) => edit('how.html', '</body>', '<script>1</script></body>')],
    ['another backend in steps.js than in config.js', /steps\.js does not contain/, (edit) => edit('config.js', /https:\/\/\w+/, 'https://another')],
    ['another domain in the functions than in config.js', /kit\.ts does not contain/, (edit) => edit('config.js', "DOMAIN = '", "DOMAIN = 'another.")],
    ['another library version in the functions', /kit\.ts does not contain/, (edit) => edit('supabase/functions/_shared/kit.ts', 'supabase-js@', 'supabase-js@9')],
    ['a problem the database does not know', /new-problem/, (edit) => edit('data/problems.json', '"two-sum"', '"new-problem"')],
  ]) test(`stops at ${what}`, async (t) => { const r = await run(t, 'build-site.mjs', change); assert.notEqual(r.code, 0, r.out); assert.match(r.out, why); });

  test('every published file, the headers and the service worker change the version', async (t) => {
    const all = await Promise.all([undefined, undefined, (edit, at) => fs.appendFileSync(at('icons/icon-192.png'), 'x'), (edit) => edit('vercel.json', "object-src 'none'", "object-src 'self'"), (edit) => edit('sw.js', /$/, '\n// x\n')].map((c) => run(t, 'build-site.mjs', c)));
    assert.deepEqual(all.map((r) => r.code), [0, 0, 0, 0, 0]);
    assert.equal(all[0].version, all[1].version); assert.equal(new Set(all.map((r) => r.version)).size, 4);
  });
});

describe('the problem data', () => {
  test('building it again gives the same files', async (t) => {
    const r = await run(t, 'build-data.mjs'); assert.equal(r.code, 0, r.out);
    for (const f of ['data/problems.json', 'supabase/problems.sql']) assert.equal(r.read(f), fs.readFileSync(f, 'utf8'), f);
  });
  test('a problem on LeetCode has a difficulty', async (t) => {
    const r = await run(t, 'build-data.mjs', (edit) => edit('raw/difficulty.txt', /^triangle\|M\n/m, '')); assert.notEqual(r.code, 0); assert.match(r.out, /difficulty\.txt has no line for triangle/);
  });
  test('a mistyped link', async (t) => {
    const row = /^meeting-rooms\|GfG\|https:(.*)\|free$/m;
    await Promise.all([
      ['another problem', 'meeting-room|GfG|https:$1|free', /unknown id meeting-room\b/],
      ['twice the same', '$&\n$&', /two lines for meeting-rooms/],
      ['a site the app has no name for', 'meeting-rooms|GFG|https:$1|free', /meeting-rooms needs/],
      ['not https', 'meeting-rooms|GfG|http:$1|free', /meeting-rooms needs/],
      ['neither free nor plus', 'meeting-rooms|GfG|https:$1|fre', /meeting-rooms needs/],
    ].map(async ([what, line, why]) => { const r = await run(t, 'build-data.mjs', (edit) => edit('raw/links.txt', row, line)); assert.notEqual(r.code, 0, what); assert.match(r.out, why, what); }));
  });
  test('an id does not move to another problem unnoticed', async (t) => {
    const change = (edit) => edit('raw/a2z-all.txt', /^(?=[^#])/m, 'pair-sum|two-sum|Pair With Given Sum|C|Arrays|Medium\n');
    const r = await run(t, 'build-data.mjs', change); assert.notEqual(r.code, 0); assert.match(r.out, /two-sum: "Two Sum" is now "Pair With Given Sum"/);
    assert.equal((await run(t, 'build-data.mjs', change, '--ids-changed')).code, 0);
  });
});

test('the guide names buttons that exist, and numbers that are right', () => {
  const read = (f) => fs.readFileSync(f, 'utf8'), guide = read('how.html').replace(/<[^>]+>/g, ' '), site = ['index.html', 'app.js', 'sheet.js', 'social.js', 'links.js', 'details.js', 'progress.js'].map(read).join('\n');
  for (const name of ['Check now', 'Change', 'Skip', 'Solved with help', 'Not yet', 'Did you solve it?', 'Show more friends', 'Show me in Discover', 'Forgot your password?', 'Up next']) { assert(guide.includes(name), `how.html doesn't mention ${name}`); assert(site.includes(name === 'Did you solve it?' ? 'Did you solve' : name), `the site has no ${name}`); }
  const [a2z, nc] = JSON.parse(read('data/problems.json')).sheets.map((x) => x.rows), both = a2z.filter((r) => nc.some((x) => x[0] === r[0])).length;
  for (const text of [`A2Z has ${a2z.length} problems`, `NeetCode 250 has ${nc.length}`, `${both} problems are on both`]) assert(guide.includes(text), text);
  const alone = a2z.filter((r) => r[0].startsWith('tuf-') && !['GfG', 'LeetCode'].includes(r[7]?.[0])).length; assert(Math.abs(alone - +guide.match(/about (\d+) of the 453/)[1]) <= 2, `${alone} can't tick by themselves`);
  assert(guide.includes('Six A2Z problems have no free version')); assert.equal(a2z.filter((r) => r[7]?.[2] === 'plus').length, 6);
});

test('the development server shares the site and nothing else, with this computer only', async (t) => {
  const server = await serve(0); t.after(() => server.close()); const { address, port } = server.address(); assert.equal(address, '127.0.0.1');
  // Straight over the connection: fetch would tidy these up first.
  const get = (p) => new Promise((ok, no) => { let all = ''; net.connect(port, address, function () { this.end(`GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`); }).on('data', (d) => { all += d; }).on('end', () => ok({ status: +all.split(' ')[1], all })).on('error', no); });
  for (const p of ['/', '/index.html', '/app.js?v=1', '/style.css', '/manifest.json', '/data/problems.json', '/icons/icon-192.png', '/fonts/anek-latin-latin.woff2', '/vendor/supabase-js-2.120.0.js', '/test/mock-supabase.js']) assert.equal((await get(p)).status, 200, p);
  for (const p of ['/backup/', '/backup/x.json', '/.git/config', '/.env', '/HANDOFF.md', '/supabase/schema.sql', '/test/backend.mjs', '/scripts/dev.mjs', '/data/../HANDOFF.md', '/data/..%2FHANDOFF.md', '/data/..%5CHANDOFF.md', '/data%5C..%5C.git%5Cconfig', '/index.html::$DATA', '/C:/Windows/win.ini', '/%', '/nothing.js']) assert.equal((await get(p)).status, 404, p);
  const dev = await get('/dev.html'); assert.match(dev.all, /connect-src 'self'/); assert(dev.all.indexOf('importmap') < dev.all.indexOf('modulepreload')); assert.doesNotMatch(dev.all, /preload" href="vendor/);
  assert.match((await get('/sw.js')).all, /unregister/);
});
