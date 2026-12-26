// Part of build-site.mjs: stops at a syntax error, a missing file or an imported name that doesn't exist, in dist/.
import fs from 'node:fs';
import vm from 'node:vm';
const seen = new Map();
const load = (f) => seen.get(f) ?? seen.set(f, new vm.SourceTextModule(fs.readFileSync(`dist/${f}`, 'utf8'), { identifier: f })).get(f);
await load('app.js').link((name) => load(name.replace('./', '').split('?')[0]));
for (const f of ['steps.js', 'theme.js', 'boot.js', 'sw.js']) new vm.Script(fs.readFileSync(`dist/${f}`, 'utf8'), { filename: f });
