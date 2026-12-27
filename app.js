// DSA Mates: signing in, starting up and moving between pages. The pages themselves are in sheet.js, progress.js,
// social.js (Friends, Discover, Settings) and home.js; data.js loads and saves.
import { DOMAIN, TURNSTILE_KEY } from './config.js';
import { sb, $, state, store, on, emit, reduced, OUT, enter, toast, setBusy, plural, plain, sleep, dateKey, fnCall, applog, report, caught } from './core.js';
import { loadData, loadAll, openCopy, forgetCopies, subscribe, unsubscribe, live, flush, setNet, waiting } from './data.js';
import { syncSheet, placeNextbar, showAsk } from './sheet.js';
import { renderProgress } from './progress.js';
import { syncLinks } from './links.js';
import { initSocial } from './social.js';
import { initHome, initInstall, installed } from './home.js';
import './palette.js';
import { nudge } from './nudge.js';
window.__appRan = true; // boot.js checks this

const VIEWS = ['boot', 'home', 'auth', 'fail', 'app'];
function show(id) {
  document.documentElement.classList.remove('guest'); // theme.js showed the home page meanwhile
  VIEWS.forEach((x) => $(x).classList.toggle('hidden', x !== id));
  if (id === 'auth' || id === 'fail') enter($(id).querySelector('.gate-inner'), { y: 10 });
  placeNextbar();
}
const shown = (id) => !$(id).classList.contains('hidden');
const isOpen = () => shown('app');

// ---------- auth ----------
const toEmail = (u) => (u.includes('@') ? u : `${u}@${DOMAIN}`);

const MODES = {
  in: { title: 'Sign in', button: 'Sign in', busy: 'Signing in…', text: 'New here?', other: 'Create an account', to: 'up' },
  up: { title: 'Create your account', button: 'Create account', busy: 'Creating account…', text: 'Have an account?', other: 'Sign in instead', to: 'in' },
  forgot: { title: 'Reset your password', button: 'Send reset link', busy: 'Sending…', text: 'Remembered it?', other: 'Sign in instead', to: 'in' },
  reset: { title: 'Choose a new password', button: 'Save password', busy: 'Saving…', text: 'Remembered the old one?', other: 'Sign in instead', to: 'in' },
};
let mode = 'in';
let resetToken = new URLSearchParams(location.hash.slice(1)).get('reset');
if (resetToken) history.replaceState(null, '', location.pathname + location.search); // don't leave the one-time link in the address bar
function setAuthMode(to) {
  mode = to;
  const m = MODES[to];
  const fresh = to === 'up' || to === 'reset';
  $('user-row').classList.toggle('hidden', to === 'reset');
  $('pass-row').classList.toggle('hidden', to === 'forgot');
  $('confirm-row').classList.toggle('hidden', !fresh);
  $('mail-row').classList.toggle('hidden', to !== 'up');
  $('user-hint').classList.toggle('hidden', to !== 'up');
  $('pass-hint').classList.toggle('hidden', !fresh);
  $('forgot-note').classList.toggle('hidden', to !== 'forgot');
  $('auth-forgot').classList.toggle('hidden', to !== 'in');
  $('auth-legal').classList.toggle('hidden', to !== 'up');
  $('auth-pass2').required = fresh;
  showPass(false);
  $('auth-pass').autocomplete = fresh ? 'new-password' : 'current-password';
  $('auth-title').textContent = m.title;
  $('auth-submit').textContent = m.button;
  $('auth-switch-text').textContent = m.text;
  $('auth-toggle').textContent = m.other;
  $('captcha').classList.toggle('hidden', to !== 'up' || !TURNSTILE_KEY);
  authMsg('');
  if (to === 'up') captcha.load();
  if (fresh && !reduced()) $('confirm-row').animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: OUT });
}
$('auth-forgot').onclick = () => { setAuthMode('forgot'); $('auth-user').focus(); };

// Cloudflare Turnstile: only loaded on the sign-up form, and only when a site key is set in config.js.
const captcha = {
  id: null, token: '', loading: null,
  load() {
    if (!TURNSTILE_KEY || this.loading) return;
    this.loading = new Promise((ok, bad) => {
      const el = document.createElement('script');
      el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      el.onload = ok; el.onerror = bad;
      document.head.append(el);
    }).then(() => {
      this.id = window.turnstile.render('#captcha', {
        sitekey: TURNSTILE_KEY, size: 'flexible',
        callback: (t) => { this.token = t; }, 'expired-callback': () => { this.token = ''; }, 'error-callback': (code) => { this.token = ''; report('bot check', `error ${code}`, 'warn'); },
      });
    }).catch((err) => { report('bot check', err?.message || 'script did not load', 'warn'); this.loading = null; authMsg("The “are you human” check didn't load. Check your connection or ad blocker, then try again."); });
  },
  reset() { this.token = ''; if (this.id !== null) window.turnstile?.reset(this.id); },
};
$('auth-toggle').onclick = () => {
  const user = mode === 'reset' && storedUser(); // opened a reset link while still signed in
  resetToken = null;
  if (user) return who(user);
  if (booted === undefined) booted = null;
  setAuthMode(MODES[mode].to);
  $('auth-user').focus();
};

// Show or hide what's typed, in both password boxes at once.
function showPass(on) {
  for (const id of ['auth-pass', 'auth-pass2']) $(id).type = on ? 'text' : 'password';
  $('auth-show').textContent = on ? 'Hide' : 'Show';
  $('auth-show').setAttribute('aria-label', on ? 'Hide password' : 'Show password');
}
$('auth-show').onclick = () => showPass($('auth-pass').type === 'password');

function authMsg(text, field) {
  $('auth-msg').textContent = text;
  for (const id of ['auth-user', 'auth-pass', 'auth-pass2', 'auth-mail']) $(id).removeAttribute('aria-invalid');
  if (field) { $(field).setAttribute('aria-invalid', 'true'); $(field).focus(); }
}

// The email given at sign-up only counts once its code is entered, in Settings.
async function sendCode(email) {
  const go = () => { if (page !== 'settings') history.pushState(null, '', '#settings'); route(); $('s-mail')?.scrollIntoView({ block: 'center' }); };
  let msg = `We sent a code to ${email}.`, label = 'Enter code';
  try { await fnCall('recover', { action: 'set', email }); }
  catch (err) { caught('sign-up email', err); msg = `Your account is ready, but your email wasn't added. ${err.message}`; label = 'Settings'; }
  toast(msg, { ms: 15000, action: { label, run: go } });
}

$('auth-form').onsubmit = async (e) => {
  e.preventDefault();
  const user = $('auth-user').value.trim().toLowerCase();
  const password = $('auth-pass').value;
  const fresh = mode === 'up' || mode === 'reset';
  if (mode !== 'reset' && !user) return authMsg('Enter your username.', 'auth-user');
  if (mode === 'up' && !/^[a-z0-9_]{3,20}$/.test(user)) return authMsg('Usernames are 3–20 characters: lowercase letters, numbers or _.', 'auth-user');
  if (mode !== 'forgot' && !password) return authMsg('Enter your password.', 'auth-pass');
  if (fresh && password.length < 8) return authMsg('Use at least 8 characters.', 'auth-pass');
  if (fresh && password !== $('auth-pass2').value) return authMsg("Passwords don't match.", 'auth-pass2');
  const mail = mode === 'up' ? $('auth-mail').value.trim() : '';
  if (mail && !/^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i.test(mail)) return authMsg("That doesn't look like an email address.", 'auth-mail');
  if (mode === 'up' && TURNSTILE_KEY && !captcha.token) report('bot check', 'form sent before it finished', 'warn');
  if (mode === 'up' && TURNSTILE_KEY && !captcha.token) return authMsg('Finish the “are you human” check first.');
  const btn = $('auth-submit');
  const m = MODES[mode];
  authMsg('');
  setBusy(btn, true, m.busy);
  const done = () => setBusy(btn, false, m.button);
  try {
    if (mode === 'forgot') {
      await fnCall('recover', { action: 'reset', username: user });
      done();
      return authMsg('If that account has a recovery email, a reset link is on its way. It works for an hour.');
    }
    if (mode === 'reset') {
      const { data, error } = await sb.auth.verifyOtp({ token_hash: resetToken, type: 'recovery' });
      if (error) { done(); return authMsg(error.status === 403 ? 'That link has expired or was already used. Ask for a new one.' : plain(error)); }
      const saved = await sb.auth.updateUser({ password });
      resetToken = null;
      who(data.user);
      return toast(saved.error ? `You're signed in, but the password wasn't saved. ${plain(saved.error)} Set it in Settings.` : 'Password saved.', { ms: 5000 });
    }
    let no;
    if (mode === 'up') await fnCall('signup', { username: user, password, captcha: captcha.token }).catch((err) => { caught('sign up', err); no = err; });
    // "Taken" can be this person's own account: the answer to an earlier try got lost. Then the password fits.
    const { error } = no && no.code !== 409 ? { error: no } : await sb.auth.signInWithPassword({ email: toEmail(user), password });
    if (error) {
      done();
      if (no) { captcha.reset(); return authMsg(no.message, no.field === 'password' ? 'auth-pass' : 'auth-user'); }
      if (mode === 'up') { setAuthMode('in'); return authMsg(`Your account is ready, but signing in didn't work. ${plain(error)}`); }
      return error.code === 'invalid_credentials' ? authMsg('Wrong username or password.', 'auth-pass') : authMsg(plain(error));
    }
    // success: the auth listener switches views; keep the button busy until then
    if (mail) sendCode(mail);
  } catch (err) {
    caught(`sign-in form (${mode})`, err);
    done();
    authMsg(plain(err));
  }
};

// One page belongs to one person. When that changes the page starts again, so nothing of the last person stays in memory.
let booted;          // undefined until we know who it is; then their id, or null for nobody
let leaving = false; // signing out: start again at the end of that, not in the middle
function startAgain(note = '') {
  history.replaceState({ note }, '', location.pathname + location.search);
  location.reload();
}
function who(user) {
  const uid = user?.id || null;
  if (uid === booted) return;
  if (booted) return startAgain(uid ? '' : `You're signed out. ${unsent()}`);
  clearTimeout(authWatch);
  booted = uid;
  if (!uid) { forgetCopies(); return showSignedOut(); }
  state.me = user;
  if (/^#sign(in|up)$/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  document.title = 'DSA Mates';
  setTimeout(boot, 0); // outside the auth callback (supabase-js recommends not awaiting inside it)
}
const SESSION = /^sb-.+-auth-token$/;
function storedUser() { return store.get(store.keys().find((k) => SESSION.test(k)))?.user || null; }
async function leave(note) {
  leaving = true;
  await Promise.race([sb.auth.signOut({ scope: 'local' }), sleep(4000)]); // without a connection the library may wait half a minute
  store.keys().filter((k) => SESSION.test(k)).forEach(store.drop);
  startAgain(note);
}
on('gone', leave); // the account was deleted
function unsent() {
  const n = waiting();
  return n ? `${plural(n, 'change')} ${n === 1 ? "isn't" : "aren't"} on the server yet. ${n === 1 ? 'It goes' : 'They go'} out when you sign in here again.` : '';
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-signout]');
  if (!b) return;
  setBusy(b, true, 'Signing out…');
  await Promise.race([flush(() => true), sleep(3000)]);
  leave(unsent());
});

// ---------- pages ----------
const social = initSocial();
const PAGES = { '': 'v-sheet', progress: 'v-progress', friends: 'v-people', discover: 'v-people', settings: 'v-settings' };
let page = null;
function route() {
  if (!isOpen()) return;
  let h = location.hash.slice(1);
  if (h.startsWith('add=')) { social.invited(h.slice(4)); h = 'friends'; history.replaceState(null, '', '#friends'); page = page && ''; }
  const next = Object.hasOwn(PAGES, h) ? h : '';
  const changed = next !== page;
  const first = page === null;
  page = next;
  if (changed) applog.step(`page ${page || 'sheet'}`);
  if (changed && !first) for (const d of document.querySelectorAll('dialog[open]')) d.close(); // Back with a window open
  for (const id of new Set(Object.values(PAGES))) $(id).hidden = id !== PAGES[page];
  for (const a of document.querySelectorAll('[data-page]')) (a.dataset.page === page || (page === 'discover' && a.dataset.page === 'friends')) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.title = page ? `${page[0].toUpperCase()}${page.slice(1)} · DSA Mates` : 'DSA Mates';
  if (page === 'progress') renderProgress();
  if (!page && stale) { stale = false; syncSheet(); }
  social.open(page, changed);
  placeNextbar();
  if (!changed || first) return;
  const view = $(PAGES[page]);
  scrollTo(0, 0);
  if (page) view.focus({ preventScroll: true });
  enter(view, { y: 8 });
}
addEventListener('popstate', route); // also when a link or the app changes what follows #
// Its # address would be taken for a page.
document.querySelector('[data-skip-link]').onclick = (e) => { e.preventDefault(); const to = $(page ? PAGES[page] : 'list'); to.focus({ preventScroll: true }); to.scrollIntoView(); };
// Pressing the page you're already on takes you back to its top, as phone apps do.
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-page]');
  if (!a) return;
  if (a.dataset.page === page) { e.preventDefault(); scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); }
  else if (!a.dataset.page) { e.preventDefault(); history.pushState(null, '', location.pathname + location.search); route(); }
});

// Anything may have changed: every page redraws what it shows. The sheet waits until it is on screen again.
let stale = false;
on('all', () => {
  if (!isOpen()) return;
  social.badge();
  social.refresh();
  if (page) stale = true; else syncSheet();
});
on('net', () => {
  if (!state.me) return;
  const n = waiting();
  $('net').hidden = state.online;
  $('net').textContent = n ? `Offline. ${plural(n, 'change')} saved on this device` : 'Offline';
});

// ---------- starting up ----------
// The last copy kept on this device goes on screen at once; the server's answer then updates it in place.
async function boot() {
  const slow = setTimeout(() => isOpen() || show('boot'), 150); // quick starts never flash a loading screen
  const late = setTimeout(() => isOpen() || failBoot(new Error('The server took too long to answer')), 12000); // a later answer still opens the app
  try {
    await loadData();
    if (openCopy()) open();
    await arrive();
  } catch (err) { failBoot(err); } finally { clearTimeout(slow); clearTimeout(late); }
}
function open() { page = null; show('app'); social.badge(); syncSheet(); route(); }
function failBoot(err) {
  const why = plain(err);
  $('fail-msg').textContent = why.includes('connection') ? why : `${why[0].toUpperCase()}${why.slice(1).replace(/\.$/, '')}. Check your connection, then try again.`;
  if (shown('fail')) return;
  report('could not load', err);
  show('fail');
}
function tryAgain() {
  if (!state.me) return location.reload();
  show('boot');
  boot();
}
$('fail-retry').onclick = tryAgain;

// One way to catch up, whatever the reason: opened, came back, connection back, channels joined again, last try failed.
let running = null, again = false, retry, pause = 5000, upToDate = 0;
function refresh() {
  if (running) again = true; // its questions may be older than the reason for this call
  return running ||= catchUp().finally(() => { running = null; });
}
on('missed', refresh);
async function catchUp() {
  let all, failure;
  do {
    again = false;
    clearTimeout(retry);
    if (isOpen()) subscribe();
    const slow = setTimeout(() => setNet(false), 12000); // say so, and keep waiting
    try { all = await loadAll(); failure = null; } catch (err) { caught('refresh', err); all = false; failure = err; }
    clearTimeout(slow);
    setNet(!failure);
    if (isOpen()) emit('all'); else if (failure) failBoot(failure); else open();
    if (isOpen()) subscribe(); // who is on the sheet may have changed
  } while (again);
  if (all) { upToDate = Date.now(); pause = 5000; return; }
  retry = setTimeout(() => document.hidden || arrive(), pause);
  pause = Math.min(pause * 2, 60000);
}
// The app was opened or came back: get the latest state, send what waits, look for auto-ticks, and only then ask.
let arriving = false, hiddenAt = 0;
const caughtUp = () => state.online && !running && live() && Date.now() - upToDate < 3e5 && Date.now() - hiddenAt < 3e4;
async function arrive() {
  arriving = true;
  try {
    if (!caughtUp()) await refresh();
    flush();
    if (isOpen()) await Promise.race([syncLinks(), sleep(2500)]);
  } finally { arriving = false; }
  if (!isOpen()) return;
  showAsk();
  nudge();
}
function wake() { if (isOpen()) arrive(); else if (shown('fail')) tryAgain(); }
addEventListener('online', wake);
let napping; // stop listening half a minute after the tab is hidden: live connections are limited
document.addEventListener('visibilitychange', () => {
  clearTimeout(napping);
  if (!document.hidden) return wake();
  hiddenAt = Date.now();
  if (isOpen()) napping = setTimeout(unsubscribe, 30000);
});
// Two windows side by side: coming back changes focus, not visibility.
addEventListener('focus', () => setTimeout(() => { if (!arriving) showAsk(); }, 400));
// Left open past midnight: "today" starts again.
let today = dateKey();
setInterval(() => { if (!document.hidden && isOpen() && today !== dateKey()) { today = dateKey(); refresh(); } }, 60000);

// ---------- signed out: the home page, or the form at #signin / #signup ----------
// Invite and reset links, and the installed app, go straight to the form.
const home = initHome();
initInstall();
for (const el of document.querySelectorAll('[data-join]')) el.hidden = !TURNSTILE_KEY; // no human check yet = sign-up can't work, so don't offer it
$('home-closed').hidden = !!TURNSTILE_KEY;
const LEDE = $('auth').querySelector('.lede').textContent;
function showSignedOut() {
  const h = location.hash;
  if (!installed() && !/^#(sign(in|up)$|add=)/.test(h)) { show('home'); home.open(); return; }
  const from = h.startsWith('#add=') && social.invited(h.slice(5)); // remembered for the Friends page
  $('auth').querySelector('.lede').textContent = from ? `@${from} invited you. Create an account, or sign in, to connect.` : LEDE;
  setAuthMode((h === '#signup' || from) && TURNSTILE_KEY ? 'up' : 'in');
  show('auth');
}
addEventListener('hashchange', () => {
  if (/[#&]reset=/.test(location.hash)) return location.reload(); // it is read at the start
  if (booted !== null) return;
  showSignedOut();
  scrollTo(0, 0);
  if (shown('auth')) $('auth-user').focus();
});
$('auth-home').onclick = (e) => {
  if (storedUser() || installed()) return;
  e.preventDefault();
  resetToken = null;
  booted = null;
  history.pushState(null, '', location.pathname + location.search);
  showSignedOut();
};

// No auth answer at all (supabase-js didn't load or hung): say so after 12 s.
const authWatch = setTimeout(() => { if (booted === undefined) failBoot(new Error('Sign-in check took too long')); }, 12000);

sb.auth.onAuthStateChange((event, session) => {
  applog.token = session?.access_token || '';
  if (resetToken || leaving) return;
  // Offline with an expired session, supabase-js reports "nobody". The session is still stored, so keep the person in.
  who(session?.user || (event === 'INITIAL_SESSION' && storedUser()));
});
if (resetToken) { clearTimeout(authWatch); setAuthMode('reset'); show('auth'); }
// Start at once with the stored session. Links that need the form if that session has ended wait for the library.
else if (!/^#(add=|sign)/.test(location.hash) && storedUser()) who(storedUser());
if (history.state?.note) { toast(history.state.note, { ms: 8000 }); history.replaceState(null, ''); }

// Installable app: the service worker caches the site so it opens from the home screen, even offline.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch((err) => report('service worker', err, 'warn')));
}

// Visit counts (Vercel Web Analytics, no cookies). One per opening, and only the bare address is sent:
// what follows # or ? can hold a friend's username or a password reset link.
if (location.hostname === 'dsamates.vercel.app') {
  let counted = false;
  window.va = (...a) => { (window.vaq ??= []).push(a); };
  window.va('beforeSend', (e) => { if (counted) return null; counted = true; return { ...e, url: location.origin + location.pathname }; });
  const el = document.createElement('script');
  el.src = '/_vercel/insights/script.js';
  document.head.append(el);
}
