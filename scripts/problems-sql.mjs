// Prints the SQL that keeps public.problems in step with data/problems.json.
// Run after changing the sheets, BEFORE deploying them: ticks on unknown ids are refused by a foreign key.
// Usage: node scripts/problems-sql.mjs > supabase/problems.sql
import fs from 'node:fs';
const { sheets } = JSON.parse(fs.readFileSync('data/problems.json', 'utf8'));
const ids = [...new Set(sheets.flatMap((s) => s.rows.map((r) => String(r[0]))))].sort();
if (ids.some((id) => !/^[a-z0-9-]{1,120}$/.test(id))) throw new Error('unexpected problem id');
console.log(`insert into public.problems (id) select unnest(string_to_array('${ids.join(',')}', ',')) on conflict do nothing;`);
