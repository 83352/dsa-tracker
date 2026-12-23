// Writes dev.html: index.html + an import map that swaps supabase-js for test/mock-supabase.js.
// Usage: node test/make-dev.mjs, then serve the folder and open /dev.html
import fs from 'node:fs';
const html = fs.readFileSync('index.html', 'utf8');
// First thing in <head>: an import map only applies to modules nobody has asked for yet, and index.html preloads them.
const map = `\n  <script type="importmap">{"imports":{"./vendor/supabase-js-2.120.0.js":"./test/mock-supabase.js"}}</script>`;
fs.writeFileSync('dev.html', html.replace('<head>', '<head>' + map).replace(/^.*modulepreload.*vendor.*\n/m, ''));
console.log('dev.html written');
