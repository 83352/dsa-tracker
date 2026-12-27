// Copies only the site's own files to dist/ (what Vercel publishes) and stamps ?v=<version> on the code files, so a
// deploy never mixes an old cached file with a new one. Vercel runs nothing else: what this doesn't stop goes live.
// Usage: node scripts/build-site.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const PAGES = ['index.html', 'how.html', 'privacy.html', 'terms.html'];
const CODE = ['app.js', 'config.js', 'core.js', 'data.js', 'sheet.js', 'details.js', 'palette.js', 'progress.js', 'links.js', 'social.js', 'home.js', 'nudge.js', 'theme.js', 'boot.js', 'steps.js', 'style.css'];
const REST = ['manifest.json', 'data/problems.json', 'fonts', 'icons', 'vendor'];
const read = (f) => fs.readFileSync(f, 'utf8');
const stop = (why) => { throw new Error(why); };

for (const f of fs.readdirSync('.')) if (/\.(js|html)$/.test(f) && !['sw.js', 'dev.html', ...PAGES, ...CODE].includes(f)) stop(`${f} is in none of the lists in build-site.mjs`);
// The database refuses ticks on ids it doesn't know.
const ids = JSON.parse(read('data/problems.json')).sheets.flatMap((s) => s.rows.map((r) => r[0])), known = read('supabase/problems.sql').match(/[a-z0-9-]+(?=[,'])/g);
const differ = [...ids.filter((id) => !known.includes(id)), ...known.filter((id) => !ids.includes(id))];
if (differ.length) stop(`supabase/problems.sql and data/problems.json differ (${[...new Set(differ)]}): run build-data.mjs`);
// These files can't read config.js or core.js. Different values there fail only on the live site.
const value = (name) => read('config.js').match(new RegExp(`${name} = '([^']+)'`))[1], lib = read('core.js').match(/'\.\/(vendor\/[^']+)'/)?.[1] ?? stop('core.js: the library was not found');
const kit = 'supabase/functions/_shared/kit.ts', url = value('SUPABASE_URL');
for (const [f, part] of [['steps.js', url], ['vercel.json', url], ['vercel.json', url.replace('https', 'wss')], [kit, `'${value('DOMAIN')}'`], [kit, `@${lib.match(/[\d.]+\d/)[0]}'`]]) if (!read(f).includes(part)) stop(`${f} does not contain ${part}`);

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist/data', { recursive: true });
for (const f of [...PAGES, ...CODE, ...REST]) fs.cpSync(f, `dist/${f}`, { recursive: true });

// The version changes with every published file, and with the headers, because a saved page keeps the ones it came with.
const hash = createHash('sha1');
const published = fs.readdirSync('dist', { recursive: true }).map((f) => `dist/${f.replaceAll('\\', '/')}`).filter((f) => fs.statSync(f).isFile()).sort();
for (const f of [...published, 'sw.js', 'vercel.json']) hash.update(f).update(fs.readFileSync(f));
const v = hash.digest('hex').slice(0, 10);

// Every place a code file is named: href="x", src="x", from './x', import './x', fetch('x')
const stamped = [...CODE, 'data/problems.json'], names = stamped.map((f) => f.replaceAll('.', '\\.')).join('|');
for (const f of [...PAGES, ...CODE]) {
  const text = read(f).replace(new RegExp(`((?:src|href)="|(?:from|import) '\\./|fetch\\(')(${names})(?=["'])`, 'g'), `$1$2?v=${v}`);
  const left = text.match(new RegExp(`["'\`](?:\\.?/)?(?:${names})["'\`]`)); // named in another way, it would load twice
  if (left) stop(`${f}: ${left[0]} was not stamped`);
  if (/<script(?![^>]*\ssrc=)/.test(text)) stop(`${f} has an inline script; the security headers block those`);
  fs.writeFileSync(`dist/${f}`, text);
}

// The service worker keeps exactly this version, complete.
const shell = ['/', ...PAGES.slice(1).map((f) => `/${f}`), ...stamped.map((f) => `/${f}?v=${v}`), '/fonts/anek-latin-latin.woff2', '/manifest.json', '/icons/icon-192.png', `/${lib}`];
// Without its manifest the site can't be installed, and nothing else shows it.
if (!/rel="manifest" href="manifest\.json"/.test(read('index.html'))) stop('index.html does not name manifest.json');
const { icons, screenshots } = JSON.parse(read('manifest.json')), linked = PAGES.flatMap((f) => [...read(f).matchAll(/(?:href|src)="\/?([\w./-]+\.\w+)/g)].map((m) => m[1]));
for (const f of [...shell, ...[...icons, ...screenshots].map((x) => `/${x.src}`), ...linked.map((x) => `/${x}`)]) if (!fs.existsSync(`dist${f.split('?')[0]}`)) stop(`${f} does not exist`);
const worker = read('sw.js').replace("const V = '';", `const V = '?v=${v}';`).replace('const SHELL = [];', `const SHELL = ${JSON.stringify(shell)};`);
if (!worker.includes(`'?v=${v}'`) || !worker.includes(`"/${lib}"`)) stop('sw.js was not filled in');
fs.writeFileSync('dist/sw.js', worker);

const preload = [...read('index.html').matchAll(/"modulepreload" href="([^"]+)"/g)].map((m) => m[1]).sort();
const modules = [lib, ...CODE.filter((f) => f !== 'app.js' && /^(im|ex)port /m.test(read(f)))].sort();
if (String(preload) !== String(modules)) stop(`index.html preloads ${preload}\nbut the app uses ${modules}`);
// Reads every script and checks that each imported name exists, without running anything.
if (process.allowedNodeEnvironmentFlags.has('--experimental-vm-modules')) execFileSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', 'scripts/link.mjs'], { stdio: 'inherit' });
else console.warn('NOTE: this Node version cannot check the imports.');

// Not errors, because the site can be tried without them, but sign-up must not open like this.
if (/SIGNUP_OPEN = false/.test(read('config.js'))) console.warn('NOTE: SIGNUP_OPEN is false in config.js, so the site does not offer sign-up.');
if (/id="contact-missing"/.test(read('privacy.html'))) console.warn('NOTE: privacy.html has no contact address yet.');
console.log(`dist/ ready, version ${v}`);
