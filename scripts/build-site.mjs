// Copies only the site's own files to dist/ (what Vercel publishes) and stamps ?v=<hash> on the
// code files, so a deploy never mixes an old cached file with a new one.
// Usage: node scripts/build-site.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const PAGES = ['index.html', 'privacy.html', 'terms.html'];
const CODE = ['app.js', 'social.js', 'config.js', 'boot.js', 'style.css'];
const REST = ['sw.js', 'manifest.json', 'data/problems.json', 'fonts', 'icons', 'vendor'];

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist/data', { recursive: true });
for (const f of REST) fs.cpSync(f, `dist/${f}`, { recursive: true });

const hash = createHash('sha1');
for (const f of CODE) hash.update(fs.readFileSync(f));
const v = hash.digest('hex').slice(0, 10);
const stamp = (text) => text.replace(/((?:src|href)="|from '\.\/)(app\.js|social\.js|config\.js|boot\.js|style\.css)(?=["'])/g, `$1$2?v=${v}`);
for (const f of [...PAGES, ...CODE]) fs.writeFileSync(`dist/${f}`, stamp(fs.readFileSync(f, 'utf8')));

const index = fs.readFileSync('dist/index.html', 'utf8');
const app = fs.readFileSync('dist/app.js', 'utf8');
for (const [name, text, need] of [['index.html', index, ['app.js', 'boot.js', 'style.css']], ['app.js', app, ['social.js', 'config.js']]]) {
  for (const f of need) if (!text.includes(`${f}?v=${v}`)) throw new Error(`${name}: ${f} was not stamped`);
}
if (/<script(?![^>]*\ssrc=)/.test(index)) throw new Error('index.html has an inline script; the security headers block those');

// Not errors, because the site can be tried without them, but sign-up must not open like this.
if (/TURNSTILE_KEY = ''/.test(fs.readFileSync('config.js', 'utf8'))) console.warn('NOTE: config.js has no TURNSTILE_KEY, so nobody can sign up.');
if (/id="contact-missing"/.test(fs.readFileSync('privacy.html', 'utf8'))) console.warn('NOTE: privacy.html has no contact address yet.');
console.log(`dist/ ready, version ${v}`);
