// One problem, up close: who solved it and when, when it should come back, and a private note.
import { $, esc, icon, state, on, mine, crew, hue, doneSet, nameOf, solvedAt, siteOf, openAttrs, NEW_TAB, onDay, openDialog, sameControl } from './core.js';
import { tick, canUndo, markOf, setMark, revisitIn, isDue, STEPS } from './data.js';

let shown = null; // while the dialog is open: { save, news }
const save = () => shown?.save();
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', save);
for (const what of ['ticks', 'marks', 'all']) on(what, () => shown?.news());

export function openDetails(id, write = false) {
  const p = state.byId.get(id);
  const back = document.activeElement;
  let timer, seen = markOf(id).note; // the text the note box was filled with
  const when = (uid) => { const t = solvedAt(uid, id); return t ? ` ${onDay(t)}` : ''; };
  const dlg = openDialog(`<h2 id="sheet-t" tabindex="-1" autofocus>${esc(p.title)}<span>${[p.section, p.diff || p.tier].filter(Boolean).map(esc).join(' · ')}</span></h2>
    <div class="facts" id="d-facts"></div>
    ${state.marksOn ? `<fieldset class="choice"><legend>Revisit</legend><div class="seg-row" id="d-when"></div><p class="hint" id="d-next" role="status"></p></fieldset>
      <div class="field"><label for="d-note">Note</label><textarea id="d-note" rows="4" maxlength="2000" placeholder="The idea, in your own words">${esc(seen)}</textarea><p class="hint">Saved by itself. Only you can see it.</p></div>` : ''}
    <div class="sheet-acts row"><a class="btn primary" ${openAttrs(p)}>Open on ${esc(siteOf(p))}${icon('out')}${NEW_TAB}</a><button class="btn" type="button" id="d-tick"></button><button class="btn quiet" type="button" data-close>Done</button></div>`,
  { onClose: () => { save(); shown = null; sameControl(back)?.focus({ preventScroll: true }); } });
  function solved() {
    const m = mine().has(id);
    $('d-facts').innerHTML = `<p><i class="d ${m ? 'm' : ''}" aria-hidden="true"></i>${m ? `You solved this${when(state.me.id)}` : "You haven't solved this yet"}</p>
      ${crew().map((uid) => `<p class="${hue(uid)}"><i class="d ${doneSet(uid).has(id) ? 'p' : ''}" aria-hidden="true"></i>${esc(nameOf(uid))} ${doneSet(uid).has(id) ? `solved this${when(uid)}` : "hasn't solved this yet"}</p>`).join('')}`;
    const undo = m ? 0 : canUndo(id); // the message with its Undo lies behind this window
    $('d-tick').textContent = m ? 'Untick' : undo ? 'Undo' : 'Mark solved';
    clearTimeout(timer);
    if (undo) timer = setTimeout(() => $('d-tick').isConnected && shown && solved(), undo + 50);
  }
  function revisit() {
    if (!state.marksOn) return;
    const { revisit_on: on, stage } = markOf(id), due = isDue(id);
    $('d-when').innerHTML = [[0, 'Off'], ...STEPS.map((d, i) => [d, d === 7 ? '1 week' : d === 21 ? '3 weeks' : d === 60 ? '2 months' : `${d} days`, i])]
      .map(([d, label, i]) => `<label><input type="radio" name="when" value="${d}"${(on ? !due && i === stage : !d) ? ' checked' : ''}><span>${label}</span></label>`).join('');
    $('d-next').textContent = due ? 'Due now. Pick when it should come back.' : on ? `Comes back ${onDay(Date.parse(`${on}T00:00`))}. Each time you remember it, the gap grows.` : 'Pick when this should come back, so you don’t forget it.';
  }
  const box = $('d-note');
  shown = {
    save() { const note = box?.value.trim(), was = seen; if (box && note !== was) { seen = note; setMark(id, { note }, was); } },
    news() { solved(); if (box?.value.trim() === seen && markOf(id).note !== seen) box.value = seen = markOf(id).note; }, // changed elsewhere, untouched here
  };
  solved(); revisit();
  dlg.onchange = (e) => {
    if (e.target.name === 'when') { const d = +e.target.value; revisitIn(id, d, Math.max(0, STEPS.indexOf(d))); revisit(); $('d-when').querySelector(':checked').focus(); }
    if (e.target === box) save();
  };
  $('d-tick').onclick = () => tick(id, !mine().has(id));
  if (write) box?.focus();
}
