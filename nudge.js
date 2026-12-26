// Two one-time prompts on the sheet: install the app (phones and tablets), then add LeetCode / GeeksforGeeks usernames.
// One at a time, never on top of anything else. "Not now" waits 14 days; after the second time it never comes back.
import { $, state, store, applog, openDialog, onScreen, setBusy, toast } from './core.js';
import { SITES, LATER, connect } from './links.js';
import { installWay, askInstall } from './home.js';

const DAY = 864e5, WAIT = 14 * DAY;
const all = () => store.get('nudges', {}) || {};
const due = (key) => { const r = all()[key]; return !r || (r.n < 2 && Date.now() - r.at > WAIT); };
const note = (key, done) => store.set('nudges', { ...all(), [key]: { n: done ? 9 : (all()[key]?.n || 0) + 1, at: Date.now() } });
const namesKey = () => `names:${state.me.id}`;
const linked = () => Object.values(state.links).some((m) => m.has(state.me.id));

const free = () => state.me && state.online && document.visibilityState === 'visible' && !$('app').classList.contains('hidden') && !$('v-sheet').hidden
  && !document.querySelector('dialog[open]') && $('ask').hidden && $('toast').hidden && !document.activeElement?.matches('input, textarea');
let timer, last = 0;
// Called when the app has opened or come back. Waits for a quiet moment, and gives up after half a minute.
export function nudge(tries = 6) {
  clearTimeout(timer);
  if (Date.now() - last < 6e5) return;
  timer = setTimeout(() => {
    if (!state.me) return;
    const show = installWay() && due('install') ? install : !linked() && due(namesKey()) ? names : null;
    if (!show) return;
    if (!free()) { if (tries > 1) nudge(tries - 1); return; }
    last = Date.now();
    applog.step(`prompt ${show.name}`);
    show();
  }, 5000);
}
addEventListener('appinstalled', () => note('install', true));

function install() {
  note('install');
  const steps = installWay() === 'steps';
  const dlg = openDialog(`<h2 id="sheet-t" tabindex="-1">Keep DSA Mates on your home screen</h2>
    <p>It opens full screen, and works without a connection.</p>
    ${steps ? '<ol class="steps"><li>Tap <b>Share</b>. If you don\'t see it, tap <b>•••</b> first.</li><li>Tap <b>Add to Home Screen</b>.</li><li>Open DSA Mates from there and sign in once.</li></ol>' : ''}
    <div class="sheet-acts">${steps ? '<button class="btn primary" type="button" data-done>Got it</button>' : '<button class="btn primary" type="button" data-go>Install the app</button>'}<button class="btn quiet" type="button" data-close>Not now</button></div>`);
  dlg.querySelector('h2').focus();
  dlg.onclick = async (e) => {
    if (e.target.closest('[data-done]')) { note('install', true); dlg.close(); }
    if (e.target.closest('[data-go]')) { dlg.close(); if (await askInstall()) note('install', true); }
  };
}

function names() {
  note(namesKey());
  const field = (site) => `<div class="field"><label for="nu-${site}">${SITES[site].name} username</label><input id="nu-${site}" data-site="${site}" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="${SITES[site].max}" aria-describedby="nm-${site}"><p id="nm-${site}" class="hint" role="alert"></p></div>`;
  const dlg = openDialog(`<h2 id="sheet-t" tabindex="-1">Let solved problems tick themselves</h2>
    <p>Add one or both usernames. We only read your public solved list, and never ask for those passwords.</p>
    <form class="names" novalidate>${Object.keys(SITES).map(field).join('')}
    <div class="sheet-acts"><button class="btn primary" type="submit">Connect</button><button class="btn quiet" type="button" data-close>Not now</button></div></form>`);
  dlg.querySelector('h2').focus();
  dlg.onsubmit = async (e) => {
    e.preventDefault();
    const inputs = [...dlg.querySelectorAll('input')];
    const b = dlg.querySelector('[type="submit"]');
    const say = (input, text) => { input.nextElementSibling.textContent = text; text ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid'); };
    inputs.forEach((i) => say(i, ''));
    const filled = inputs.filter((i) => i.value.trim() && !i.disabled);
    if (!filled.length) { say(inputs[0], 'Enter at least one username.'); return inputs[0].focus(); }
    setBusy(b, true, 'Checking…');
    let ticked = 0, wrong = null, later = false;
    // one after the other, so a problem on both sites isn't counted twice
    for (const i of filled) {
      try { const r = await connect(i.dataset.site, i.value.trim()); ticked += r.added?.length || 0; later ||= r.pending; i.disabled = true; i.nextElementSibling.textContent = 'Connected'; note(namesKey(), true); }
      catch (err) { applog.caught('connect prompt', err); say(i, err.message); wrong ??= i; }
    }
    if (!onScreen(b)) return;
    setBusy(b, false, 'Connect');
    if (wrong) return wrong.focus();
    dlg.close();
    toast(ticked ? `Connected. Ticked ${ticked} ${ticked === 1 ? 'problem' : 'problems'} you already solved.` : later ? LATER : 'Connected. New solves tick here by themselves.', { ms: 4200, who: 'me' });
  };
}
