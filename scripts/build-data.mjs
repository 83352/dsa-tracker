// Builds data/problems.json from the scraped lists in raw/.
// raw/nc250.txt : slug|title|E/M/H|pattern        (neetcode.io/practice, NeetCode 250 tab)
// raw/a2z-all.txt: takeuforward.org A2Z sheet, all 453 practice problems (see below)
// raw/nc.json   : neetcode-gh/leetcode .problemSiteData.json (used only for LeetCode difficulty lookup)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const lines = (f) => read(f).split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split('|').map((s) => s.trim()));

const DIFF = { E: 'Easy', M: 'Medium', H: 'Hard' };
const TIER = { B: 'Basic', C: 'Core', P: 'Pro' };

// LeetCode difficulty lookup from NeetCode's full problem list
const lcDiff = {};
try {
  for (const p of JSON.parse(read('raw/nc.json'))) {
    const slug = p.link.replace(/\/$/, '');
    lcDiff[slug] = p.difficulty;
  }
} catch { /* optional */ }

const nc250 = lines('raw/nc250.txt').map(([id, title, d, section]) => {
  lcDiff[id] = DIFF[d];
  return { id, title, diff: DIFF[d], section };
});

// raw/a2z-all.txt: tufSlug|leetcodeSlug(or empty)|title|B/C/P|step|substep — every practice problem in the sheet.
// LeetCode problems use the LeetCode slug as id (shared with NC250); the rest link to takeuforward's
// own problem page and get id "tuf-<slug>" (cleaned to fit the DB's [a-z0-9-] rule).
// Some different TUF problems map to the same LeetCode problem (e.g. "Inorder Traversal" and
// "Morris Inorder Traversal"). The first keeps the LeetCode id; later ones become their own
// TUF-linked problem so every sheet entry can be ticked separately.
const tufId = (tuf) => 'tuf-' + tuf.toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-');
const seen = new Set();
const a2z = [];
for (const [tuf, lc, title, tier, step, sub] of lines('raw/a2z-all.txt')) {
  const useLc = lc && !seen.has(lc);
  const id = useLc ? lc : tufId(tuf);
  if (seen.has(id)) continue; // same TUF problem listed twice
  seen.add(id);
  a2z.push({ id, title, diff: lc ? lcDiff[lc] || null : null, tier: TIER[tier], section: step, sub, tuf: useLc ? null : tuf });
}

// raw/links.txt: id|site|url|free/plus. Link overrides from the access audit (paid-only LeetCode
// problems swapped for a free copy elsewhere). The id, and so every tick, stays the same.
const links = new Map(lines('raw/links.txt').map(([id, site, url, access]) => [id, [site, url, access]]));
for (const id of links.keys()) if (!a2z.some((p) => p.id === id)) throw new Error(`raw/links.txt: unknown id ${id}`);

// Compact output: rows are [id, title, diff letter, tier letter, sectionIndex, sub, tufSlug?, [site, url, access]?];
// app.js expands them.
const pack = (items) => {
  const sections = [...new Set(items.map((p) => p.section))];
  return {
    sections,
    rows: items.map((p) => {
      const r = [p.id, p.title, p.diff ? p.diff[0] : '', p.tier ? p.tier[0] : '', sections.indexOf(p.section), p.sub || ''];
      const link = links.get(p.id);
      if (p.tuf || link) r.push(p.tuf || '');
      if (link) r.push(link);
      return r;
    }),
  };
};
const out = {
  generated: new Date().toISOString().slice(0, 10),
  sheets: [
    { key: 'a2z', name: "Striver's A2Z", ...pack(a2z) },
    { key: 'nc250', name: 'NeetCode 250', ...pack(nc250) },
  ],
};
fs.writeFileSync(path.join(root, 'data/problems.json'), JSON.stringify(out));

const both = a2z.filter((p) => nc250.some((q) => q.id === p.id)).length;
console.log(`A2Z: ${a2z.length} (with LC difficulty: ${a2z.filter((p) => p.diff).length})`);
console.log(`NC250: ${nc250.length}`);
console.log(`Link overrides: ${links.size} (${[...links.values()].filter((l) => l[2] === 'plus').length} need TUF+)`);
console.log(`In both sheets: ${both}; unique overall: ${a2z.length + nc250.length - both}`);
