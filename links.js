// Auto-tick from LeetCode and GeeksforGeeks (set up in Settings).
// The "leetcode" Edge Function reads each linked account's public solves (LeetCode: last 20 accepted; GfG: all) and
// ticks sheet problems. It runs every 15 min on the server and when the app opens. Code360 keeps its list private.
import { esc, state, emit, on, fnCall, caught, toast, setBusy, plural } from './core.js';
import { saveCopy, setLink, landed } from './data.js';
import { forgetOpened } from './sheet.js';

export const SITES = {
  leetcode: { name: 'LeetCode', max: 40, help: 'Your username, as on your LeetCode profile. Ticks your latest accepted solutions.' },
  gfg: { name: 'GeeksforGeeks', max: 60, help: 'The last part of your GfG profile link. Also ticks problems you solved before.' },
};
function ago(iso) {
  if (!iso) return 'not checked yet';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'checked just now';
  if (m < 60) return `checked ${m} min ago`;
  return m < 1440 ? `checked ${Math.round(m / 60)} h ago` : `checked ${plural(Math.round(m / 1440), 'day')} ago`;
}
let editing = null;
export function linkRow(site) {
  const { name, help, max } = SITES[site];
  const link = state.links[site].get(state.me.id);
  const b = (what, label, cls = '') => `<button class="btn ${cls}" type="button" data-link="${what}">${label}</button>`;
  return `<div class="link-row" data-site="${site}">${editing === site
    ? `<form class="inline" novalidate><label for="ln-${site}">${name} username</label><input id="ln-${site}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${max}" value="${esc(link?.username || '')}" aria-describedby="lh-${site}">
      <button class="btn primary" type="submit">${link ? 'Save' : 'Connect'}</button><p class="note" role="alert"></p><p class="hint" id="lh-${site}">${help}</p><p class="pair">${b('cancel', 'Cancel', 'quiet')}${link ? b('unlink', 'Disconnect', 'quiet') : ''}</p></form>`
    : `<span class="who"><b>${name}</b><span>${link ? `${esc(link.username)} · ${ago(link.checked_at)}` : 'Not connected'}</span></span><span class="pacts">${link ? b('sync', 'Check now') + b('edit', 'Change', 'quiet') : b('edit', 'Connect')}</span>`}</div>`;
}
const redraw = (site, focus) => { const el = document.querySelector(`.link-row[data-site="${site}"]`); if (!el) return; el.outerHTML = linkRow(site); if (focus) document.querySelector(`.link-row[data-site="${site}"] ${focus}`)?.focus(); };
const titles = (ids) => (ids.length === 1 ? state.byId.get(ids[0])?.title || ids[0] : plural(ids.length, 'problem'));

let busy = false, asked = 0;
// site = the one whose button was pressed. Without it (the app was opened or came back) only new ticks are announced,
// and it is asked at most once a minute, as the server checks no more often than that.
export async function syncLinks(site = null) {
  if (busy || (!site && Date.now() - asked < 60000) || !Object.values(state.links).some((m) => m.has(state.me.id))) return;
  busy = true;
  asked = Date.now();
  try {
    const { results = [] } = await fnCall('leetcode', { action: 'sync' });
    const own = results.filter((r) => r.user_id === state.me.id);
    for (const r of own) { const link = state.links[r.site || 'leetcode'].get(r.user_id); if (link && !r.skipped && !r.error) link.checked_at = new Date().toISOString(); }
    const ticked = own.filter((r) => r.added?.length);
    if (ticked.length) {
      const ids = ticked.flatMap((r) => r.added);
      await landed(ids);
      forgetOpened(ids);
      toast(`Ticked ${titles(ids)} from ${ticked.map((r) => SITES[r.site || 'leetcode'].name).join(' and ')}`, { ms: 3600, who: 'me' });
    } else if (site) {
      const r = own.find((x) => (x.site || 'leetcode') === site);
      toast(r?.error ? `${SITES[site].name} didn't answer: ${r.error}` : r?.skipped ? 'Checked less than a minute ago. Try again shortly.' : `Nothing new on ${SITES[site].name}.`);
    }
    saveCopy();
  } catch (err) { caught('sync', err); if (site) toast(`Couldn't check ${SITES[site].name}: ${err.message}`); }
  finally { busy = false; for (const s of Object.keys(SITES)) if (editing !== s) redraw(s, s === site ? '[data-link="sync"]' : ''); }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-link]');
  if (!b) return;
  const { site } = b.closest('.link-row').dataset;
  const what = b.dataset.link;
  if (what === 'edit') { const was = editing; editing = site; if (was) redraw(was); redraw(site, 'input'); }
  if (what === 'cancel') { editing = null; redraw(site, '[data-link="edit"]'); }
  if (what === 'sync') { setBusy(b, true, 'Checking…'); syncLinks(site); }
  if (what === 'unlink') {
    setBusy(b, true);
    try { await fnCall('leetcode', { action: 'unlink', site }); setLink(site, null); editing = null; redraw(site, '[data-link="edit"]'); emit('all'); toast(`${SITES[site].name} disconnected. Your ticks stay.`); }
    catch (err) { caught('disconnect', err); setBusy(b, false); b.closest('form').querySelector('.note').textContent = err.message; }
  }
});
export async function connect(site, username) {
  const r = await fnCall('leetcode', { action: 'link', site, username });
  setLink(site, { username: r.username, checked_at: new Date().toISOString() });
  editing = null;
  redraw(site);
  await landed(r.added || []);
  emit('all');
  return r;
}
document.addEventListener('submit', async (e) => {
  const row = e.target.closest('.link-row');
  if (!row) return;
  e.preventDefault();
  const { site } = row.dataset;
  const input = e.target.querySelector('input'), btn = e.target.querySelector('[type="submit"]'), msg = e.target.querySelector('.note'), label = btn.textContent;
  const username = input.value.trim();
  const fail = (text) => { msg.textContent = text; input.setAttribute('aria-invalid', 'true'); input.focus(); };
  if (!username) return fail(`Enter your ${SITES[site].name} username.`);
  setBusy(btn, true, 'Checking…');
  try {
    const r = await connect(site, username);
    document.querySelector(`.link-row[data-site="${site}"] [data-link="sync"]`)?.focus();
    toast(r.added?.length ? `Connected. Ticked ${titles(r.added)} you already solved.` : 'Connected. New solves tick here by themselves.', { ms: 4200, who: 'me' });
  } catch (err) { caught('connect', err); setBusy(btn, false, label); fail(err.message); }
});
