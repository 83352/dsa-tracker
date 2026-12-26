// The project's real SQL on an in-memory Postgres (PGlite), with small stand-ins for Supabase's auth, realtime and cron
// schemas. Used by db.test.mjs and backend.mjs. Never touches the live database.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

// SERVER_DIR: a folder with another version of supabase/, to try this site with that server.
const ROOT = process.env.SERVER_DIR ? pathToFileURL(`${process.env.SERVER_DIR}/`) : new URL('..', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, ROOT), 'utf8');

// before(db): runs between the first two-person schema and the public migrations, to test what they do to older rows.
// oldRights: Supabase used to give every role all rights on new tables. The live tables were made that way; a new project no
// longer does it, so there everything rests on the grants in the migrations.
export async function makeDb({ before = async () => {}, oldRights = true } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema realtime; create schema cron; create schema extensions;
    create table auth.users (id uuid primary key, email text unique, created_at timestamptz not null default now());
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    create table realtime.messages (id serial, topic text, extension text, payload jsonb, event text, private boolean);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
      $$ insert into realtime.messages (topic, extension, payload, event, private) values ($3, 'broadcast', $1, $2, $4) $$;
    create table cron.job (jobid bigint generated always as identity primary key, jobname text unique, schedule text, command text);
    create table cron.job_run_details (jobid bigint, start_time timestamptz, end_time timestamptz);
    create function cron.schedule(text, text, text) returns bigint language sql as $$
      insert into cron.job (jobname, schedule, command) values ($1, $2, $3)
      on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
    create function cron.alter_job(job_id bigint, schedule text) returns void language sql as $$ update cron.job set schedule = $2 where jobid = $1 $$;
    grant usage on schema auth, realtime, public to anon, authenticated, service_role;
    grant select on realtime.messages to authenticated;
    create publication supabase_realtime;`);
  if (oldRights) await db.exec(`
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  await db.exec(read('supabase/schema.sql').split('-- DSA Mates')[0].replace(/^create extension.*$/gm, ''));
  await before(db);
  for (const file of fs.readdirSync(new URL('supabase/migrations', ROOT)).sort()) {
    await db.exec(read(`supabase/migrations/${file}`).replace('--@@problems@@', read('supabase/problems.sql')));
  }
  return db;
}
