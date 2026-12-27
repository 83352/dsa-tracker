// Builds data/problems.json, and supabase/problems.sql (the ids the database accepts), from the lists in raw/:
//   nc250.txt    slug|title|E/M/H|pattern                                 neetcode.io/practice, NeetCode 250 tab
//   a2z-all.txt  tufSlug|leetcodeSlug or empty|title|B/C/P|step|substep   takeuforward.org, all 453 practice problems
//   links.txt    id|site|url|free/plus                                    another place to open a problem; the id stays
//   difficulty.txt  slug|E/M/H                                         LeetCode's difficulty of the A2Z problems not in nc250.txt
// Usage: node scripts/build-data.mjs, then run supabase/problems.sql on the live database BEFORE deploying the site.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => fs.readFileSync(root + f, 'utf8');
const stop = (why) => { throw new Error(why); };
const lines = (f) => read(f).split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => l.split('|').map((s) => s.trim()));
const one = (letters, letter, where) => ([...letters].includes(letter) ? letter : stop(`${where}: "${letter}" is none of ${[...letters]}`));

const lcDiff = Object.fromEntries(lines('raw/difficulty.txt').map(([id, d]) => [id, one('EMH', d, id)]));
const nc250 = lines('raw/nc250.txt').map(([id, title, d, section]) => ({ id, title, diff: lcDiff[id] = one('EMH', d, id), section }));

// A problem on LeetCode has LeetCode's slug as its id, shared between the sheets. The rest link to takeuforward's own page
// and get the id "tuf-<slug>" (cleaned to fit the database's [a-z0-9-] rule). Some different problems there lead to the
// same LeetCode problem (Inorder and Morris Inorder Traversal): the first keeps the LeetCode id, later ones get their own,
// so that each can be ticked by itself.
const tufId = (tuf) => 'tuf-' + tuf.toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-');
const seen = new Set();
const a2z = [];
for (const [tuf, lc, title, tier, section, sub] of lines('raw/a2z-all.txt')) {
  const useLc = lc && !seen.has(lc);
  const id = useLc ? lc : tufId(tuf);
  if (seen.has(id)) continue; // the same problem listed twice
  seen.add(id);
  a2z.push({ id, title, diff: lc ? lcDiff[lc] ?? stop(`raw/difficulty.txt has no line for ${lc}`) : '', tier: one('BCP', tier, tuf), section, sub, tuf: useLc ? null : tuf });
}
const links = new Map(), known = new Set([...seen, ...nc250.map((p) => p.id)]);
for (const [id, ...link] of lines('raw/links.txt')) {
  if (!known.has(id) || links.has(id)) stop(`raw/links.txt: ${known.has(id) ? 'two lines for' : 'unknown id'} ${id}`);
  if (!/^(GfG|C360|TUF|LeetCode)\|https:\/\/[^|]+\|(free|plus)$/.test(link.join('|'))) stop(`raw/links.txt: ${id} needs site|https://...|free or plus`);
  links.set(id, link);
}

// Compact rows: [id, title, difficulty letter, tier letter, section index, sub, tufSlug?, [site, url, free/plus]?]; data.js expands them.
const pack = (items) => {
  const sections = [...new Set(items.map((p) => p.section))];
  return {
    sections,
    rows: items.map((p) => {
      const r = [p.id, p.title, p.diff, p.tier || '', sections.indexOf(p.section), p.sub || ''];
      const link = links.get(p.id);
      if (p.tuf || link) r.push(p.tuf || '');
      if (link) r.push(link);
      return r;
    }),
  };
};
const sheets = [{ key: 'a2z', name: "Striver's A2Z", ...pack(a2z) }, { key: 'nc250', name: 'NeetCode 250', ...pack(nc250) }];
const ids = [...new Set(sheets.flatMap((s) => s.rows.map((r) => r[0])))].sort();
for (const id of ids) if (!/^[a-z0-9-]{1,120}$/.test(id)) stop(`the database does not accept the id ${id}`);

// Ticks belong to ids. An id that now means another problem, or is gone, takes everyone's tick with it.
const moved = JSON.parse(read('data/problems.json')).sheets.flatMap((old, i) => {
  const now = new Map(sheets[i].rows.map((r) => [r[0], r[1]]));
  return old.rows.filter((r) => now.get(r[0]) !== r[1]).map((r) => `${old.name}, ${r[0]}: "${r[1]}" is now ${now.has(r[0]) ? `"${now.get(r[0])}"` : 'gone'}`);
});
if (moved.length && !process.argv.includes('--ids-changed')) stop(`These ids no longer mean the same problem. If that is right, run again with --ids-changed.\n${moved.join('\n')}`);

fs.writeFileSync(`${root}data/problems.json`, JSON.stringify({ sheets }));
fs.writeFileSync(`${root}supabase/problems.sql`, `insert into public.problems (id) select unnest(string_to_array('${ids.join(',')}', ',')) on conflict do nothing;\n`);
const plus = [...links.values()].filter((l) => l[2] === 'plus').length;
console.log(`A2Z ${a2z.length} (${a2z.filter((p) => p.diff).length} with a difficulty), NeetCode ${nc250.length}, ${ids.length} different problems, ${links.size} other links (${plus} need TUF+)`);
