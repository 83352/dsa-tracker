// In-memory stand-in for supabase-js, used only by dev.html (built by test/make-dev.mjs).
// Lets the UI be exercised without real accounts. window.__partner(id, done) simulates the partner ticking live.
const ME = 'u-me', PARTNER = 'u-partner';
const db = {
  profiles: [{ id: ME, display_name: 'Teja' }, { id: PARTNER, display_name: 'Partner' }],
  progress: [
    { user_id: ME, problem_id: 'two-sum' }, { user_id: ME, problem_id: 'valid-anagram' },
    { user_id: PARTNER, problem_id: 'two-sum' }, { user_id: PARTNER, problem_id: 'contains-duplicate' },
    { user_id: PARTNER, problem_id: 'reverse-integer' },
  ],
};
const listeners = [];
const emit = (table, eventType, row) =>
  listeners.filter((l) => l.table === table).forEach((l) => l.cb({ eventType, new: eventType === 'DELETE' ? {} : row, old: eventType === 'DELETE' ? row : {} }));

function query(table) {
  return {
    select() { return { range: async () => ({ data: [...db[table]], error: null }), then: (r) => r({ data: [...db[table]], error: null }) }; },
    async upsert(row) {
      const key = table === 'progress' ? (r) => r.user_id === row.user_id && r.problem_id === row.problem_id : (r) => r.id === row.id;
      if (!db[table].some(key)) db[table].push(row); else Object.assign(db[table].find(key), row);
      if (window.__failNext) { window.__failNext = false; return { error: { message: 'simulated failure' } }; }
      return { error: null };
    },
    delete() {
      return { async match(m) { db[table] = db[table].filter((r) => !Object.entries(m).every(([k, v]) => r[k] === v)); return { error: null }; } };
    },
  };
}

export function createClient() {
  return {
    auth: {
      onAuthStateChange(cb) { setTimeout(() => cb('SIGNED_IN', { user: { id: ME, user_metadata: {} } }), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      async signOut() {}, async signInWithPassword() { return {}; }, async signUp() { return {}; },
    },
    from: query,
    channel() {
      const ch = { on(_t, f, cb) { listeners.push({ table: f.table, cb }); return ch; }, subscribe() { return ch; } };
      return ch;
    },
    removeChannel() {},
  };
}

window.__db = db;
window.__partner = (problem_id, done = true) => {
  const row = { user_id: PARTNER, problem_id };
  if (done) { db.progress.push(row); emit('progress', 'INSERT', row); }
  else { db.progress = db.progress.filter((r) => !(r.user_id === PARTNER && r.problem_id === problem_id)); emit('progress', 'DELETE', row); }
};
