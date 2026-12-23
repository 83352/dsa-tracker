// DSA Mates: signing in, starting up and moving between pages. The pages themselves are in sheet.js, progress.js,
// social.js (Friends, Discover, Settings) and home.js; data.js loads and saves.
import { TURNSTILE_KEY } from './config.js';
import { sb, $, state, on, emit, reduced, OUT, enter, toast, setBusy, fnCall, applog, report, caught } from './core.js';
import { loadData, loadAll, openCopy, forgetCopy, subscribe, unsubscribe, listening, flush, waiting } from './data.js';
import { syncSheet, renderSheet, placeNextbar, showAsk, hideAsk } from './sheet.js';
import { renderProgress } from './progress.js';
import { syncLinks } from './links.js';
import { initSocial } from './social.js';
import { initHome, initInstall, installed } from './home.js';
import './palette.js';
import { nudge } from './nudge.js';
window.__appRan = true; // boot.js checks this

const VIEWS = ['boot', 'home', 'auth', 'fail', 'app'];
function show(id) {
  VIEWS.forEach((x) => $(x).classList.toggle('hidden', x !== id));
  if (id === 'auth' || id === 'fail') enter($(id).querySelector('.gate-inner'), { y: 10 });
  placeNextbar();
}

// ---------- auth ----------
// Accounts are <username>@dsa.tejam.tech, created by the "signup" Edge Function.
const DOMAIN = 'dsa.tejam.tech';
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
  const leaving = mode === 'reset';
  resetToken = null;
  setAuthMode(MODES[mode].to);
  $('auth-user').focus();
  if (leaving && state.me) boot(); // opened a reset link while still signed in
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
  const who = state.me?.id;
  const go = () => { if (page !== 'settings') history.pushState(null, '', '#settings'); route(); $('s-mail')?.scrollIntoView({ block: 'center' }); };
  let msg = `We sent a code to ${email}.`, label = 'Enter code';
  try { await fnCall('recover', { action: 'set', email }); }
  catch (err) { caught('sign-up email', err); msg = `Your account is ready, but your email wasn't added. ${err.message}`; label = 'Settings'; }
  if (!state.me || (who && who !== state.me.id)) return;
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
      if (error) { done(); return authMsg('That link has expired or was already used. Ask for a new one.'); }
      const saved = await sb.auth.updateUser({ password });
      resetToken = null;
      state.me = data.user;
      booted = data.user.id;
      done();
      toast(saved.error ? `You're signed in, but the password wasn't saved: ${saved.error.message} Try again in Settings.` : 'Password saved.', { ms: 5000 });
      return boot();
    }
    if (mode === 'up') {
      try { await fnCall('signup', { username: user, password, captcha: captcha.token }); }
      catch (err) { caught('sign up', err); captcha.reset(); done(); return authMsg(err.message, err.field === 'password' ? 'auth-pass' : 'auth-user'); }
    }
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(user), password });
    if (error) {
      done();
      return authMsg(error.message === 'Invalid login credentials' ? 'Wrong username or password.' : error.message, 'auth-pass');
    }
    // success: the auth listener switches views; keep the button busy until then
    if (mail) sendCode(mail);
  } catch (err) {
    caught(`sign-in form (${mode})`, err);
    done();
    authMsg(err?.message || "Couldn't reach the server. Check your connection and try again.");
  }
};

const signOut = () => { hideAsk(); history.replaceState(null, '', location.pathname + location.search); sb.auth.signOut(); };
document.addEventListener('click', (e) => { if (e.target.closest('[data-signout]')) signOut(); });
$('fail-retry').onclick = () => (state.me ? boot() : location.reload());

// ---------- pages ----------
const social = initSocial();
const PAGES = { '': 'v-sheet', progress: 'v-progress', friends: 'v-people', discover: 'v-people', settings: 'v-settings' };
let page = null;
function route() {
  if (!state.me || $('app').classList.contains('hidden')) return;
  let h = location.hash.slice(1);
  if (h.startsWith('add=')) { social.invited(decodeURIComponent(h.slice(4))); h = 'friends'; history.replaceState(null, '', '#friends'); }
  const next = h in PAGES ? h : '';
  const changed = next !== page;
  const first = page === null;
  page = next;
  if (changed) applog.step(`page ${page || 'sheet'}`);
  for (const id of new Set(Object.values(PAGES))) $(id).hidden = id !== PAGES[page];
  for (const a of document.querySelectorAll('[data-page]')) (a.dataset.page === page || (page === 'discover' && a.dataset.page === 'friends')) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.title = page ? `${page[0].toUpperCase()}${page.slice(1)} · DSA Mates` : 'DSA Mates';
  if (page === 'progress') renderProgress();
  social.open(page, changed);
  placeNextbar();
  if (!changed || first) return;
  const view = $(PAGES[page]);
  scrollTo(0, 0);
  if (page) view.focus({ preventScroll: true });
  enter(view, { y: 8 });
}
addEventListener('hashchange', route);
// Pressing the page you're already on takes you back to its top, as phone apps do.
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-page]');
  if (!a) return;
  if (a.dataset.page === page) { e.preventDefault(); scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); }
  else if (!a.dataset.page) { e.preventDefault(); history.pushState(null, '', location.pathname + location.search); route(); }
});
addEventListener('popstate', route);

on('all', () => { if (state.data && state.me) renderSheet(); });
on('people', () => social.badge());
on('net', () => {
  const n = waiting();
  $('net').hidden = state.online || !state.me;
  $('net').textContent = n ? `Offline. ${n} ${n === 1 ? 'change' : 'changes'} saved on this device` : 'Offline';
});

// ---------- starting up ----------
// The last copy kept on this device goes on screen at once; the server's answer then updates it in place.
let round = 0;
async function boot() {
  const mine = ++round;
  const slow = setTimeout(() => { if (mine === round) show('boot'); }, 150); // quick starts never flash a loading screen
  try {
    await within(loadData(), 'The problem list');
    if (mine !== round) return;
    const ready = openCopy();
    if (ready) { clearTimeout(slow); social.badge(); open(); }
    await refresh(!ready);
    if (mine !== round) return;
    if (!ready) open();
  } catch (err) {
    if (mine === round) failBoot(err);
    return;
  } finally { clearTimeout(slow); }
  subscribe().catch(() => {});
  flush();
  Promise.race([syncLinks(), new Promise((r) => setTimeout(r, 2500))]).then(() => { showAsk(); nudge(); });
}
function open() { page = null; show('app'); syncSheet(); route(); }
// needed = there's nothing on screen yet, so a failure has to be shown
async function refresh(needed) {
  try { await within(loadAll(), 'The server'); state.online = true; } catch (err) { caught('refresh', err); if (needed) throw err; state.online = false; }
  emit('net');
  if (needed || !state.me) return;
  syncSheet();
  if (page === 'progress') renderProgress();
  social.refresh();
}
const within = (promise, what, ms = 12000) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(`${what} took too long to answer`)), ms))]);
function failBoot(err) {
  report('could not load', err);
  const why = err?.message ? `${err.message[0].toUpperCase()}${err.message.slice(1).replace(/\.$/, '')}. ` : '';
  $('fail-msg').textContent = `${why}Check your connection, then try again.`;
  show('fail');
}

// Catch up on anything missed while the tab was in the background.
let returning = false;
let napping; // stop listening half a minute after the tab is hidden: live connections are limited
document.addEventListener('visibilitychange', async () => {
  if (!state.me || $('app').classList.contains('hidden')) return;
  clearTimeout(napping);
  if (document.visibilityState !== 'visible') { napping = setTimeout(unsubscribe, 30000); return; }
  returning = true;
  const before = state.crew.join();
  try {
    await refresh(false);
    if (state.online && (!listening() || before !== state.crew.join())) subscribe().catch(() => {});
    flush();
    await Promise.race([syncLinks(), new Promise((r) => setTimeout(r, 2500))]);
  } finally { returning = false; }
  showAsk();
  nudge();
});
// The connection came back: catch up, then listen again. (Waiting ticks are sent by data.js.)
addEventListener('online', async () => {
  if (!state.me || $('app').classList.contains('hidden')) return;
  await refresh(false);
  if (state.online) subscribe().catch(() => {});
});
// Two windows side by side: coming back changes focus, not visibility.
addEventListener('focus', () => setTimeout(() => { if (!returning) showAsk(); }, 400));

// ---------- signed out: the home page, or the form at #signin / #signup ----------
// Invite and reset links, and the installed app, go straight to the form.
const HOME_TITLE = document.title;
const home = initHome();
initInstall();
$('home-join').hidden = !TURNSTILE_KEY; // no human check yet = sign-up can't work, so don't offer it
$('home-closed').hidden = !!TURNSTILE_KEY;
function showSignedOut() {
  const h = location.hash;
  const form = resetToken || installed() || /^#(sign(in|up)$|add=)/.test(h);
  if (!form) { show('home'); home.open(); return; }
  if (!resetToken) setAuthMode(h === '#signup' ? 'up' : 'in');
  show('auth');
}
addEventListener('hashchange', () => {
  if (booted !== null || state.me) return;
  showSignedOut();
  scrollTo(0, 0);
  if (!$('auth').classList.contains('hidden')) $('auth-user').focus();
});
$('auth-home').onclick = (e) => {
  if (state.me || installed()) return;
  e.preventDefault();
  resetToken = null;
  history.pushState(null, '', location.pathname + location.search);
  showSignedOut();
};

// No auth answer at all (supabase-js didn't load or hung): say so after 12 s.
const authWatch = setTimeout(() => { if (booted === undefined) failBoot(new Error('Sign-in check took too long')); }, 12000);

let booted; // undefined until the first auth event, so a signed-out start still shows the login form
// Offline with an expired session, supabase-js reports "nobody". The session is still stored, so keep the person in.
function storedUser() {
  try { return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.+-auth-token$/.test(k)))).user || null; } catch { return null; }
}
sb.auth.onAuthStateChange((event, session) => {
  applog.token = session?.access_token || '';
  if (!session && event === 'INITIAL_SESSION' && !resetToken) { const user = storedUser(); if (user) session = { user }; }
  const uid = session?.user?.id || null;
  if (uid === booted) return;
  clearTimeout(authWatch);
  booted = uid;
  if (!session) {
    if (state.me) forgetCopy(state.me.id); // signed out: leave nothing of theirs on this device
    round++;
    state.me = state.profile = null;
    state.done.clear(); state.at.clear(); state.marks.clear();
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    state.fresh.clear();
    state.people = [];
    state.crew = [];
    unsubscribe();
    hideAsk();
    $('toast').hidden = true;
    $('auth-form').reset();
    setAuthMode(resetToken ? 'reset' : 'in');
    document.title = HOME_TITLE;
    setBusy($('auth-submit'), false, MODES[mode].button);
    showSignedOut();
    return;
  }
  state.me = session.user;
  if (/^#sign(in|up)$/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  document.title = 'DSA Mates';
  if (resetToken) { setAuthMode('reset'); show('auth'); return; }
  // run outside the auth callback (supabase-js recommends not awaiting inside it)
  setTimeout(boot, 0);
});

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
