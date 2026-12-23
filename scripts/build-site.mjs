// Copies only the site's own files to dist/ (what Vercel publishes) and stamps ?v=<hash> on the
// code files, so a deploy never mixes an old cached file with a new one.
// Usage: node scripts/build-site.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const PAGES = ['index.html', 'how.html', 'privacy.html', 'terms.html'];
const CODE = ['app.js', 'config.js', 'core.js', 'data.js', 'sheet.js', 'details.js', 'palette.js', 'progress.js', 'links.js', 'social.js', 'home.js', 'nudge.js', 'theme.js', 'boot.js', 'steps.js', 'style.css'];
const REST = ['manifest.json', 'data/problems.json', 'fonts', 'icons', 'vendor'];

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist/data', { recursive: true });
for (const f of REST) fs.cpSync(f, `dist/${f}`, { recursive: true });

const hash = createHash('sha1');
for (const f of [...CODE, ...PAGES, 'data/problems.json']) hash.update(fs.readFileSync(f));
const v = hash.digest('hex').slice(0, 10);
const names = [...CODE, 'data/problems.json'].map((f) => f.replace(/[.]/g, '\\.')).join('|');
// every place a code file is named: href="x", src="x", from './x', import './x', fetch('x')
const stamp = (text) => text.replace(new RegExp(`((?:src|href)="|(?:from|import) '\\./|fetch\\(')(${names})(?=["'])`, 'g'), `$1$2?v=${v}`);
for (const f of [...PAGES, ...CODE]) fs.writeFileSync(`dist/${f}`, stamp(fs.readFileSync(f, 'utf8')));
// the service worker keeps exactly this version
fs.writeFileSync('dist/sw.js', fs.readFileSync('sw.js', 'utf8').replace("const V = '';", `const V = '?v=${v}';`));

const index = fs.readFileSync('dist/index.html', 'utf8');
for (const f of [...PAGES, ...CODE]) {
  const left = fs.readFileSync(`dist/${f}`, 'utf8').match(new RegExp(`(?:(?:src|href)="|(?:from|import) '\\./|fetch\\(')(?:${names})["']`));
  if (left) throw new Error(`dist/${f}: ${left[0]} was not stamped`);
}
for (const f of fs.readdirSync('.').filter((x) => x.endsWith('.js') && x !== 'sw.js')) if (!CODE.includes(f)) throw new Error(`${f} is not in the CODE list`);
if (!fs.readFileSync('dist/sw.js', 'utf8').includes(v)) throw new Error('sw.js was not stamped');
if (/<script(?![^>]*\ssrc=)/.test(index)) throw new Error('index.html has an inline script; the security headers block those');

// Not errors, because the site can be tried without them, but sign-up must not open like this.
if (/SIGNUP_OPEN = false/.test(fs.readFileSync('config.js', 'utf8'))) console.warn('NOTE: SIGNUP_OPEN is false in config.js, so the site does not offer sign-up.');
if (/id="contact-missing"/.test(fs.readFileSync('privacy.html', 'utf8'))) console.warn('NOTE: privacy.html has no contact address yet.');
console.log(`dist/ ready, version ${v}`);
