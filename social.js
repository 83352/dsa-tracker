// Friends, Discover and Settings. app.js decides which page is open and calls open() here.
// Pages live at #friends, #discover and #settings; an invite link is #add=<username>.
import { sb, state, store, $, esc, icon, SITES, finder, plain, plural, toast, setBusy, friends, byActivity, crew, isGroup, hue, fnCall, caught, emit, openDialog, onScreen, solvedAt } from './core.js';
import { refreshPeople, putOnSheet, saveCopy, forgetAll, named } from './data.js';
import { linkRow } from './links.js';

export function initSocial() {
  const view = $('v-people');
  let found = { q: '', page: 0, rows: [], more: false, busy: false };
  let pane = '';     // which page is on screen: '' = the sheet
  let wanted = '';   // what's typed in "Find a friend"
  let invite = '';   // username from an invite link

  const ADD = {
    sent: (n) => `Request sent to ${n}.`, accepted: (n) => `You and ${n} are now friends.`, already: (n) => `You're already friends with ${n}, or your request is waiting.`,
    self: () => "That's you.", unknown: () => 'No one has that username.', full: () => 'You have 50 friends, which is the limit.',
    their_full: (n) => `${n} already has 50 friends, which is the limit.`, slow: () => "That's 30 requests today. Try again tomorrow.", gone: () => 'That request is no longer there.',
  };
  const kind = (k) => state.people.filter((p) => p.kind === k);
  const byId = (id) => state.people.find((p) => p.id === id) || found.rows.find((p) => p.id === id);
  let edits = 0; // requests, removals and blocks made here: a list asked for before one of them is out of date
  async function rpc(name, args) {
    const { data, error, status } = await sb.rpc(name, args);
    if (name !== 'discover') edits++;
    if (error) throw new Error(error.code === '23503' ? 'This account no longer exists.' : plain(error, status));
    return data;
  }

  // ---------- called by the router in app.js ----------
  function open(name, changed) {
    pane = name;
    if (name === 'settings') return renderSettings();
    if (name !== 'friends' && name !== 'discover') return;
    if (!changed) return;
    wanted = '';
    if (found.q) found = { q: '', page: 0, rows: [], more: false, busy: false };
    renderPeople();
    refreshPeople().catch(() => {});
    search('', true); // from Friends too: Discover is one tap away, so its list is ready by then
  }
  function invited(username) { return invite = username.toLowerCase().replace(/%[0-9a-f]{0,2}|[^a-z0-9_]/g, '').slice(0, 20); }

  function badge() {
    const n = kind('received').length;
    $('badge').hidden = !n;
    $('badge').textContent = n;
    $('nav-friends').setAttribute('aria-label', n ? `Friends, ${plural(n, 'request')} waiting` : 'Friends');
  }

  // ---------- friends ----------
  const who = (p, sub) => `<span class="who"><b>${esc(p.display_name)}</b><span>@${esc(p.username)}${sub ? ` · ${sub}` : ''}</span></span>`;
  const btn = (act, p, label, cls = '') => `<button class="btn ${cls}" type="button" data-act="${act}" data-id="${p.id}" aria-label="${label}: ${esc(p.display_name)}">${label}</button>`;
  const more = (p) => `<button class="btn quiet icon-only" type="button" data-act="more" data-id="${p.id}" aria-label="More options for ${esc(p.display_name)}">${icon('more')}</button>`;
  const row = (p, sub, actions) => `<li class="prow" data-id="${p.id}">${who(p, sub)}<span class="pacts">${actions}</span></li>`;
  const block = (title, rows, note = '') => rows.length ? `<section class="pblock"><h2>${title}</h2>${note}<ul class="plist">${rows.join('')}</ul></section>` : '';

  function renderPeople() {
    const at = (h) => `<a href="#${h}"${pane === h ? ' aria-current="page"' : ''}>${h === 'friends' ? 'Your friends' : 'Discover'}</a>`;
    view.innerHTML = `<div class="sub-head"><h1>${pane === 'friends' ? 'Friends' : 'Discover'}</h1><nav class="seg" aria-label="Friends pages">${at('friends')}${at('discover')}</nav></div>
      ${pane === 'friends'
        ? `<div id="asks"></div><form id="add-form" class="add" novalidate>
            <label for="add-name">${invite ? `@${esc(invite)} invited you. Send a request to connect.` : 'Add by username'}</label>
            <div class="add-row"><input id="add-name" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="21" value="${esc(invite)}" aria-describedby="add-msg">
            <button class="btn primary" type="submit">Send request</button>
            <button class="btn" type="button" data-act="invite">Share invite link</button></div>
            <p id="add-msg" class="note" role="status"></p>
          </form><div id="lists"></div>`
        : `<div id="listed"></div>
          <div class="search wide">${icon('search')}<input id="find" type="search" placeholder="Search by name or username" aria-label="Search people" autocomplete="off" spellcheck="false" maxlength="30" value="${esc(found.q)}"></div>
          <p id="results-n" class="sr" role="status"></p><div id="results"></div>`}`;
    if (pane === 'friends') { renderLists(); if (invite) $('add-name').focus({ preventScroll: true }); } else { renderListed(); renderResults(); }
  }

  function renderLists() {
    const el = $('lists');
    if (!el) return;
    // The invitation is over once we're friends, or my request is on its way.
    if (invite && (invite === state.profile.username || state.people.some((p) => p.username === invite && p.kind !== 'received'))) {
      if ($('add-name').value === invite) $('add-name').value = '';
      invite = '';
      document.querySelector('#add-form label').textContent = 'Add by username';
    }
    const f = byActivity(friends());
    const typing = document.activeElement?.id === 'find-friend' && document.activeElement.selectionStart; // a refresh must not interrupt typing
    const sent = block('Waiting for an answer', kind('sent').map((p) => row(p, '', btn('remove', p, 'Cancel request'))), f.length ? '' : '<p class="note">You\'ll see each other\'s solved problems once they accept.</p>');
    $('asks').innerHTML = block('Requests', kind('received').map((p) => row(p, '', btn('accept', p, 'Accept', 'primary') + btn('remove', p, 'Decline') + more(p))));
    el.innerHTML = [
      block(`Your friends <span class="n">${f.length} of 50</span>`, f.map((p) => row(p, `${p.solved} solved${p.today ? `, ${p.today} today` : ''}`,
        (crew().includes(p.id) ? `<span class="on-sheet${hue(p.id)}"><i aria-hidden="true"></i>On your sheet</span>` : btn('compare', p, isGroup() ? 'Add to sheet' : 'Compare')) + more(p))), f.length >= 10 ? `<div class="search">${icon('search')}<input id="find-friend" type="search" placeholder="Find a friend" aria-label="Find a friend" aria-describedby="find-none" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40" value="${esc(wanted)}"></div><p id="find-none" class="note" role="status"></p>` : ''),
      f.length || sent ? '' : `<div class="empty"><p class="empty-t">No friends yet</p><p>Add someone by username, send them your invite link, or look in Discover. You'll see each other's solved problems once they accept.</p><a class="btn" href="#discover">Open Discover</a></div>`,
      sent,
      block('Blocked', kind('blocked').map((p) => row(p, '', btn('unblock', p, 'Unblock'))), '<p class="note">They can\'t find you or send you requests.</p>'),
    ].join('');
    if (f.length < 10) wanted = '';
    filterFriends();
    if (typing !== false && typing !== undefined && $('find-friend')) { $('find-friend').focus({ preventScroll: true }); $('find-friend').setSelectionRange(typing, typing); }
  }
  function filterFriends() {
    const box = $('find-friend');
    if (!box) return;
    const match = finder(wanted);
    let n = 0;
    for (const li of box.closest('.pblock').querySelectorAll('.prow')) {
      const p = byId(li.dataset.id);
      li.hidden = !match(`${p.display_name} ${p.username}`);
      if (!li.hidden) n++;
    }
    $('find-none').textContent = n ? '' : `No friend matches “${wanted.trim()}”.`;
  }

  // ---------- discover ----------
  function renderListed() {
    const el = $('listed');
    if (el) el.innerHTML = state.profile.discoverable ? '' : `<div class="callout"><p>You're not listed here. If you turn this on, anyone signed in can see your name, username and total solved.</p><button class="btn" type="button" data-act="list-me">Show me in Discover</button></div>`;
  }
  const ACTION = {
    none: (p) => btn('ask', p, 'Add friend'), sent: () => '<span class="state">Request sent</span>',
    received: (p) => btn('accept', p, 'Accept', 'primary'), friend: () => '<span class="state">Friends</span>',
  };
  function renderResults() {
    const el = $('results');
    if (!el) return;
    const n = found.rows.length; // read aloud: how many, not the whole list
    $('results-n').textContent = found.busy ? '' : found.error ? "Couldn't load people" : !n ? 'No one found' : `${n}${found.more ? ' or more' : ''} ${n === 1 ? 'person' : 'people'}`;
    if (found.error) { el.innerHTML = `<div class="empty"><p class="empty-t">Couldn't load people</p><p>${esc(found.error)}</p><button class="btn" type="button" data-act="retry">Try again</button></div>`; return; }
    if (!found.rows.length) {
      el.innerHTML = found.busy ? '<p class="note">Looking…</p>' : `<div class="empty"><p class="empty-t">${found.q ? 'No one found' : 'No one else is listed yet'}</p><p>${found.q ? "People can turn off being listed, and you don't show up in your own search. If you know someone's username, add them from Your friends." : state.profile.discoverable ? "You're listed, so others can find you. You don't see yourself here." : 'Other people show up here once they are listed.'}</p></div>`;
      return;
    }
    el.innerHTML = `<ul class="plist">${found.rows.map((p) => row(p, `${p.solved} solved`, ACTION[p.kind](p) + more(p))).join('')}</ul>${found.more ? '<button class="btn wide" type="button" data-act="next-page">Show more</button>' : ''}`;
  }
  let turn = 0;
  async function search(q, fresh) {
    if (fresh && found.busy && found.q === q && !found.rows.length) return; // already on its way
    const mine = ++turn; // an older, slower answer must not replace a newer one
    const old = fresh && found.q === q && found.rows.length && !found.busy ? found : null; // seen before: keep showing it while it refreshes
    const from = edits;
    if (!old) found = fresh ? { q, page: 0, rows: [], more: false, busy: true } : { ...found, page: found.page + 1, busy: true };
    if (fresh && !old) renderResults();
    try {
      const data = named(await rpc('discover', { p_search: q, p_page: old ? 0 : found.page }));
      if (mine !== turn) return;
      if (old) {
        const rows = data.slice(0, 20);
        if (from !== edits || JSON.stringify(rows) === JSON.stringify(old.rows.slice(0, 20))) return;
        found = { q, page: 0, rows, more: data.length > 20, busy: false };
        return renderResults();
      }
      const seen = new Set(found.rows.map((p) => p.id));
      found.rows = found.rows.concat(data.slice(0, 20).filter((p) => !seen.has(p.id)));
      found.more = data.length > 20;
      found.error = null;
    } catch (err) {
      caught('discover', err);
      if (mine !== turn || old) return;
      if (fresh) found.error = err.message; else { found.page--; toast(err.message); }
    }
    found.busy = false;
    renderResults();
  }
  let typing;
  view.addEventListener('input', (e) => {
    if (e.target.id === 'find-friend') { wanted = e.target.value; filterFriends(); return; }
    if (e.target.id !== 'find') return;
    clearTimeout(typing);
    typing = setTimeout(() => search(e.target.value.trim().replace(/^@/, ''), true), 300);
  });

  // ---------- actions ----------
  async function add(username, name = username) {
    const r = await rpc('add_friend', { p_username: username });
    const p = found.rows.find((x) => x.username === username);
    if (p && r === 'sent') p.kind = 'sent';
    if (p && r === 'accepted') p.kind = 'friend';
    if (r === 'sent' || r === 'accepted') await refreshPeople();
    return { ok: r === 'sent' || r === 'accepted', text: ADD[r](name) };
  }
  view.addEventListener('submit', async (e) => {
    if (e.target.id !== 'add-form') return;
    e.preventDefault();
    const input = $('add-name'), typed = input.value;
    const name = typed.trim().replace(/^@/, '').toLowerCase();
    const say = (t) => { if (pane === 'friends') $('add-msg').textContent = t; else toast(t); }; // the page may have been left meanwhile
    if (!/^[a-z0-9_]{3,20}$/.test(name)) { say('Enter a username: 3–20 letters, numbers or _.'); return input.focus(); }
    const b = e.target.querySelector('[type="submit"]');
    setBusy(b, true, 'Sending…');
    say('');
    try {
      const r = await add(name);
      say(r.text);
      if (r.ok) { if (input.value === typed) input.value = ''; invite = ''; } // the next name may be there already
    } catch (err) { caught('add friend', err); say(err.message); }
    setBusy(b, false, 'Send request');
    input.focus();
  });

  async function act(what, id, el) {
    const p = byId(id);
    if (what === 'more') return openMore(p);
    if (what === 'retry') return search(found.q, true);
    if (what === 'next-page') {
      setBusy(el, true, 'Loading…');
      const n = found.rows.length;
      await search(found.q, false);
      $('results')?.querySelectorAll('.prow')[n]?.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    if (what === 'invite') {
      const link = `${location.origin}/#add=${state.profile.username}`;
      if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ title: 'DSA Mates', text: "Let's do Striver's A2Z together.", url: link }).catch(() => {});
      try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { $('add-msg').textContent = `Your invite link: ${link}`; }
      return;
    }
    if (el) setBusy(el, true, what === 'compare' && 'Loading…');
    try {
      if (what === 'compare') { if (await putOnSheet(id)) toast(`${p.display_name} is now on your sheet.`, { who: 'pt', action: { label: 'Open sheet', run: () => { location.hash = ''; } } }); renderLists(); }
      if (what === 'ask') toast((await add(p.username, p.display_name)).text);
      if (what === 'list-me') { await setListed(true); renderListed(); renderResults(); toast("You're listed in Discover. Turn it off in Settings."); }
      if (what === 'accept') {
        const r = await rpc('accept_friend', { p_user: id });
        if (r === 'accepted') { const f = found.rows.find((x) => x.id === id); if (f) f.kind = 'friend'; }
        await refreshPeople();
        toast(r === 'accepted' ? ADD.accepted(p.display_name) : ADD[r](p.display_name), { who: r === 'accepted' ? 'pt' : null, action: r === 'accepted' && !crew().includes(id) ? { label: 'Compare', run: () => act('compare', id) } : null });
      }
      if (what === 'remove') {
        await rpc('remove_friend', { p_user: id });
        const f = found.rows.find((x) => x.id === id); if (f) f.kind = 'none';
        await refreshPeople();
        toast(p.kind === 'friend' ? `${p.display_name} removed.` : p.kind === 'sent' ? 'Request cancelled.' : 'Request declined.');
      }
      if (what === 'block') { await rpc('block_user', { p_user: id }); found.rows = found.rows.filter((x) => x.id !== id); await refreshPeople(); toast(`${p.display_name} blocked.`); }
      if (what === 'unblock') { await rpc('unblock_user', { p_user: id }); await refreshPeople(); toast(`${p.display_name} unblocked.`); }
    } catch (err) { caught('friend action', err); toast(err.message, { ms: 5000 }); await refreshPeople().catch(() => {}); } // the list may be out of date
    if (el?.isConnected) setBusy(el, false);
    if (pane === 'discover') renderResults();
    // The button that was pressed is gone: go on with the same person, if they are still listed.
    if (!view.hidden && !view.contains(document.activeElement)) (view.querySelector(`[data-act="more"][data-id="${id}"]`) || view).focus({ preventScroll: true });
  }
  view.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) act(b.dataset.act, b.dataset.id, b);
  });

  // ---------- small dialog (more options, delete account) ----------
  const dlg = $('sheet');
  function openMore(p) {
    const isFriend = state.people.some((x) => x.id === p.id && x.kind === 'friend');
    openDialog(`<h2 id="sheet-t" tabindex="-1" autofocus>${esc(p.display_name)} <span>@${esc(p.username)}</span></h2>
      ${Object.keys(SITES).filter((s) => state.links[s].has(p.id)).map((s) => `<p class="note">${SITES[s].name}: <b>${esc(state.links[s].get(p.id).username)}</b></p>`).join('')}
      <div class="sheet-acts">
        ${isFriend ? '<button class="btn" type="button" data-do="remove">Remove friend</button>' : ''}
        <button class="btn" type="button" data-do="block">Block</button>
        <button class="btn" type="button" data-do="report">Report</button>
        <button class="btn quiet" type="button" data-close>Cancel</button>
      </div>`);
    dlg.onclick = (e) => {
      const what = e.target.closest('[data-do]')?.dataset.do;
      if (what === 'report') return openReport(p);
      if (what) { dlg.close(); act(what, p.id); }
    };
  }
  function openReport(p) {
    openDialog(`<h2 id="sheet-t">Report ${esc(p.display_name)}</h2>
      <form novalidate><div class="field"><label for="why">What's wrong?</label><textarea id="why" rows="3" maxlength="500"></textarea></div>
      <p id="why-msg" class="note" role="alert"></p>
      <div class="sheet-acts"><button class="btn primary" type="submit">Send report</button><button class="btn quiet" type="button" data-close>Cancel</button></div></form>`);
    dlg.onsubmit = async (e) => {
      e.preventDefault();
      const why = $('why').value.trim();
      if (!why) { $('why-msg').textContent = 'Say briefly what happened.'; return $('why').focus(); }
      const b = dlg.querySelector('[type="submit"]');
      setBusy(b, true, 'Sending…');
      try { const r = await rpc('report_user', { p_user: p.id, p_reason: why }); if (onScreen(b)) dlg.close(); toast(r === 'ok' ? 'Report sent. You can block them too.' : "That's 10 reports today. Try again tomorrow."); }
      catch (err) { caught('report a person', err); if (!onScreen(b)) return toast(`The report wasn't sent. ${err.message}`); setBusy(b, false, 'Send report'); $('why-msg').textContent = err.message; }
    };
    $('why').focus();
  }

  // ---------- settings ----------
  async function setListed(on) {
    const { error, status } = await sb.from('profiles').update({ discoverable: on }).eq('id', state.me.id);
    if (error) throw new Error(plain(error, status));
    state.profile.discoverable = on;
    saveCopy();
  }
  const row2 = (title, text, body, cls = '') => `<div class="set ${cls}"><div class="set-t"><h3>${title}</h3>${text ? `<p>${text}</p>` : ''}</div><div>${body}</div></div>`;
  const part = (title, ...rows) => `<section class="part"><h2>${title}</h2>${rows.join('')}</section>`;
  const KEYS = [['Search', '/', 'Ctrl K'], ['Next and previous problem', 'j', 'k'], ['Tick', 'x'], ['Open the problem', 'o'], ['Details and note', 'e'], ['Previous and next section', '[', ']']];
  function renderSettings() {
    const theme = store.text('theme') || 'system';
    $('settings-body').innerHTML = [
      part('Auto-tick', `<p class="note">Problems you solve on these sites tick themselves within 15 minutes, or when you open the app. If you untick one, it stays unticked.</p>`, ...Object.keys(SITES).map(linkRow)),
      part('You',
        row2('Name', `Friends see this. Your username is <b>@${esc(state.profile.username)}</b> and can't be changed.`,
          `<form id="s-name" class="inline" novalidate><input id="s-name-in" aria-label="Name" maxlength="30" autocomplete="nickname" value="${esc(state.profile.display_name)}"><button class="btn" type="submit">Save</button><p class="note" role="alert"></p></form>`),
        row2('Show me in Discover', 'Anyone signed in can then see your name, username and total solved. Only friends see which problems.',
          `<label class="switch-row"><input id="s-listed" type="checkbox" role="switch"${state.profile.discoverable ? ' checked' : ''}><span class="knob" aria-hidden="true"></span><span class="sr">Show me in Discover</span></label>`, 'slim')),
      part('App',
        row2('How it works', 'Auto-tick, friends, Revisit and who sees what, explained.', '<a class="btn" href="how.html">Open the guide</a>', 'slim'),
        row2('Theme', '', `<div class="seg-row">${['system', 'light', 'dark'].map((t) => `<label><input type="radio" name="theme" value="${t}"${t === theme ? ' checked' : ''}><span>${t[0].toUpperCase()}${t.slice(1)}</span></label>`).join('')}</div>`),
        row2('Install', '<span data-install-how></span>', '<button class="btn" type="button" data-install hidden>Install the app</button>', 'slim'),
        `<div class="keys">${row2('Keyboard shortcuts', '', `<dl>${KEYS.map(([what, ...keys]) => `<div><dt>${what}</dt><dd>${keys.map((k) => `<kbd class="kbd">${k}</kbd>`).join(' ')}</dd></div>`).join('')}</dl>`)}</div>`),
      part('Account',
        row2('Recovery email', 'Optional. Used only to reset your password if you forget it. Nobody else sees it.', '<div id="s-mail"><p class="note">Loading…</p></div>'),
        row2('Password', 'At least 8 characters.',
          '<details id="s-pass-more"><summary class="btn">Change password</summary><form id="s-pass" class="stack" novalidate><input id="s-pass1" type="password" aria-label="New password" placeholder="New password" autocomplete="new-password"><input id="s-pass2" type="password" aria-label="Confirm new password" placeholder="Confirm new password" autocomplete="new-password"><button class="btn primary" type="submit">Save new password</button><p class="note" role="alert"></p></form></details>'),
        row2('Your data', 'Your ticks with their dates, and your notes, as a JSON file.', '<button class="btn" type="button" data-export>Download</button>', 'slim'),
        row2('Sign out', 'On this device only.', '<button class="btn danger" type="button" data-signout>Sign out</button>', 'slim'),
        row2('Delete account', 'Removes your ticks, notes, friends and everything else we store about you.', '<button class="btn" type="button" data-delete aria-label="Delete my account">Delete…</button>', 'slim')),
    ].join('');
    $('s-pass-more').ontoggle = (e) => { if (e.target.open) $('s-pass1').focus(); };
    emit('install');
    loadMail();
  }
  function download() {
    const rows = [...(state.done.get(state.me.id) || [])].map((id) => ({ problem: id, title: state.byId.get(id)?.title, solved_at: solvedAt(state.me.id, id) ? new Date(solvedAt(state.me.id, id)).toISOString() : null }));
    const file = new Blob([JSON.stringify({ username: state.profile.username, exported_at: new Date().toISOString(), solved: rows, notes: [...state.marks].map(([problem, m]) => ({ problem, ...m })) }, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: 'dsa-mates.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function loadMail() {
    const { data, error } = await sb.from('recovery_emails').select('email, pending_email').eq('user_id', state.me.id).maybeSingle();
    renderMail(error ? { error: true } : data || {});
  }
  let mail = {}; // the recovery email as last shown
  function renderMail(now, edit = false) {
    const { email, pending_email: pending, error } = mail = now, el = $('s-mail');
    if (!el) return;
    if (error) { el.innerHTML = '<p class="note">Couldn\'t load this. <button class="link" type="button" data-mail="reload">Try again</button></p>'; return; }
    if (pending && !edit) el.innerHTML = `<form class="inline" data-mail-form="verify" novalidate><input aria-label="6-digit code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code"><button class="btn primary" type="submit">Confirm</button><p class="note" role="alert">We sent a code to ${esc(pending)}.</p></form><button class="link" type="button" data-mail="edit">Use another address or send again</button>`;
    else if (email && !edit) el.innerHTML = `<p class="mail-now"><b>${esc(email)}</b></p><p class="pair"><button class="btn" type="button" data-mail="edit">Change</button><button class="btn quiet" type="button" data-mail="remove">Remove</button></p>`;
    else el.innerHTML = `<form class="inline" data-mail-form="set" novalidate><input type="email" aria-label="Email" autocomplete="email" maxlength="254" placeholder="you@example.com" value="${esc(pending || '')}"><button class="btn" type="submit">Send code</button><p class="note" role="alert"></p></form>`;
  }
  $('settings-body').addEventListener('click', async (e) => {
    if (e.target.closest('[data-export]')) download();
    if (e.target.closest('[data-delete]')) askDelete();
    const what = e.target.closest('[data-mail]')?.dataset.mail;
    if (what === 'reload') loadMail();
    if (what === 'edit') { renderMail(mail, true); const input = $('s-mail').querySelector('input'); input.focus(); input.select(); }
    if (what === 'remove') {
      setBusy(e.target, true);
      try { await fnCall('recover', { action: 'remove' }); renderMail({}); toast('Recovery email removed.'); } catch (err) { caught('remove email', err); setBusy(e.target, false); toast(err.message, { ms: 5000 }); }
    }
  });
  $('settings-body').addEventListener('change', async (e) => {
    if (e.target.name === 'theme') { store.setText('theme', e.target.value); window.applyTheme(); return; }
    if (e.target.id !== 's-listed') return;
    const on = e.target.checked;
    try { await setListed(on); toast(on ? "You're listed in Discover." : "You're no longer listed."); }
    catch (err) { caught('discover switch', err); e.target.checked = !on; toast("Couldn't save that. Check your connection and try again."); }
  });
  $('settings-body').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.closest('.link-row')) return; // links.js
    const say = (t) => { form.querySelector('.note').textContent = t; };
    const b = form.querySelector('[type="submit"]');
    const input = form.querySelector('input');
    const label = b.textContent;
    say('');
    const run = async (busy, job) => { setBusy(b, true, busy); try { await job(); } catch (err) { caught('settings form', err); say(err.message); } if (b.isConnected) setBusy(b, false, label); };
    if (form.id === 's-name') {
      const name = input.value.trim();
      if (!name) { say('Enter a name.'); return input.focus(); }
      return run('Saving…', async () => {
        const { error, status } = await sb.from('profiles').update({ display_name: name }).eq('id', state.me.id);
        if (error) throw new Error(plain(error, status));
        state.profile.display_name = name;
        state.profiles.set(state.me.id, name);
        saveCopy();
        emit('all');
        toast('Name saved.');
      });
    }
    if (form.id === 's-pass') {
      if ($('s-pass1').value.length < 8) { say('Use at least 8 characters.'); return $('s-pass1').focus(); }
      if ($('s-pass1').value !== $('s-pass2').value) { say("Passwords don't match."); return $('s-pass2').focus(); }
      return run('Saving…', async () => {
        const { error } = await sb.auth.updateUser({ password: $('s-pass1').value });
        if (error) throw new Error(plain(error));
        form.reset();
        $('s-pass-more').open = false;
        $('s-pass-more').querySelector('summary').focus();
        toast('Password changed.');
      });
    }
    if (form.dataset.mailForm === 'set') return run('Sending…', async () => {
      const email = input.value.trim();
      await fnCall('recover', { action: 'set', email });
      renderMail({ pending_email: email });
      $('s-mail').querySelector('input').focus();
    });
    if (form.dataset.mailForm === 'verify') return run('Checking…', async () => {
      const r = await fnCall('recover', { action: 'verify', code: input.value.trim() });
      renderMail({ email: r.email });
      toast('Recovery email saved.');
    });
  });
  const askDelete = () => {
    openDialog(`<h2 id="sheet-t">Delete your account?</h2><p>This removes your ticks, friends and settings for good. It can't be undone.</p>
      <form novalidate><div class="field"><label for="del-pass">Your password</label><input id="del-pass" type="password" autocomplete="current-password"></div>
      <p id="del-msg" class="note" role="alert"></p>
      <div class="sheet-acts"><button class="btn primary" type="submit">Delete account</button><button class="btn quiet" type="button" data-close>Keep my account</button></div></form>`);
    dlg.onsubmit = async (e) => {
      e.preventDefault();
      const b = dlg.querySelector('[type="submit"]');
      setBusy(b, true, 'Deleting…');
      try {
        await fnCall('account', { action: 'delete', password: $('del-pass').value });
        forgetAll();
        emit('gone', 'Your account is deleted.');
      } catch (err) { caught('delete account', err); if (!onScreen(b)) return toast(`Your account wasn't deleted. ${err.message}`); setBusy(b, false, 'Delete account'); $('del-msg').textContent = err.message; $('del-pass').focus(); }
    };
  };

  return {
    open, invited, badge,
    refresh: () => { if (pane === 'friends') renderLists(); },
  };
}
