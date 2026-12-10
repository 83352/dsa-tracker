// Writes dev.html: index.html + an import map that swaps supabase-js for test/mock-supabase.js.
// Usage: node test/make-dev.mjs, then serve the folder and open /dev.html
import fs from 'node:fs';
const html = fs.readFileSync('index.html', 'utf8');
const map = `<script type="importmap">{"imports":{"https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm":"./test/mock-supabase.js"}}</script>\n`;
fs.writeFileSync('dev.html', html.replace('<script type="module"', map + '  <script type="module"'));
console.log('dev.html written');
