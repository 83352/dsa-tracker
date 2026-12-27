// The signed-out home page, and "Install app" (home page and Settings).
// The example sheet is the real A2Z list with made-up progress. Tapping a group, or ticking a row, solves a problem
// on the page only: nothing is saved.
import { $, esc, state, on, emit, reduced, shortName, spokenName, toast, onDay, addDays, plural, setBusy, OUT } from './core.js';
import { loadData } from './data.js';

const ROWS = ['two-sum', 'majority-element', 'maximum-subarray', 'next-permutation'];
const FOUND = ['max-consecutive-ones-iii', 'fruit-into-baskets']; // what "Check now" ticks; you have none of that section yet
// Share of each section solved in the example, in sheet order: [you, friend].
const PACE = [[1, 1], [1, .7], [.6, .8], [.35, .5], [.5, 0], [.15, .4], [0, .25], [.3, 0], [.25, .15], [0, .3], [0, .1], [.2, 0]];

export function initHome() {
  const mine = new Set(), theirs = new Set();
  let drawn = false, timer = 0;
  const all = () => state.data.sheets[0];

  function paint(id) {
    const m = mine.has(id), t = theirs.has(id);
    for (const d of $('home').querySelectorAll(`[data-h="${CSS.escape(id)}"]`)) {
      if (d.classList.contains('line')) { d.classList.toggle('mine', m); d.classList.toggle('theirs', t); d.querySelector('.tick').checked = m; } else { d.classList.toggle('m', m); d.classList.toggle('p', t); }
    }
  }
  function count() {
    $('home-me').textContent = mine.size;
    $('home-pt').textContent = theirs.size;
    $('home-both').textContent = [...mine].filter((id) => theirs.has(id)).length;
  }
  function toggle(p, on) {
    finish();
    on ? mine.add(p.id) : mine.delete(p.id);
    paint(p.id); count();
    $('home-said').textContent = `${p.title} ${on ? 'solved' : 'unticked'}. You: ${mine.size}.`;
  }

  // The dots fill in once, in sheet order, the way months of ticks would.
  let queue = [];
  function finish() {
    clearInterval(timer);
    for (const [set, id] of queue.splice(0)) { set.add(id); paint(id); }
    count();
  }
  function fill() {
    all().groups.forEach((g, i) => {
      (PACE[i] || [0, 0]).forEach((share, who) => {
        const n = Math.round(share * g.items.length);
        // people skip around a little: past the first few, every seventh problem is left for later
        g.items.slice(0, n).forEach((p, k) => { if (share === 1 || (k + who * 3) % 7 !== 5) queue.push([who ? theirs : mine, p.id, i + k / g.items.length]); });
      });
    });
    queue.sort((a, b) => a[2] - b[2]);
    if (reduced() || document.hidden) return finish();
    const step = Math.ceil(queue.length / 45);
    timer = setInterval(() => {
      for (const [set, id] of queue.splice(0, step)) { set.add(id); paint(id); }
      count();
      if (!queue.length) clearInterval(timer);
    }, 32);
  }

  const lines = (ids) => ids.map((id) => all().items.find((p) => p.id === id)).filter(Boolean).map((p) => `<div class="line" data-h="${esc(p.id)}">
      <label class="berth me"><input type="checkbox" class="tick" aria-label="${esc(p.title)}: solved by you, in the example"><span class="box"><svg aria-hidden="true"><use href="#i-check"/></svg></span></label>
      <span class="berth pt" aria-hidden="true"><i></i></span>
      <span class="pname"><span class="t">${esc(p.title)}</span></span>
      <span class="meta">${p.diff ? `<span class="diff ${p.diff}">${p.diff}</span>` : ''}</span></div>`).join('');
  function draw() {
    if (drawn) return;
    drawn = true;
    $('home-map').innerHTML = all().groups.map((g) => `<button class="cl" type="button" data-sec="${g.idx}" aria-label="${esc(spokenName(g.name))}: solve the next problem in the example">
      <span class="cl-dots">${g.items.map((p) => `<i class="d" data-h="${esc(p.id)}"></i>`).join('')}</span>
      <span class="cl-n">${esc(shortName(g.name))}</span></button>`).join('');
    $('home-rows').innerHTML = lines(ROWS);
    $('home-auto').innerHTML = lines(FOUND);
    fill();
  }
  // The promise of the page, seen once: a moment after your first solve, your friend solves something too.
  let answered = false;
  function answer(sec) {
    if (answered) return;
    answered = true;
    setTimeout(() => {
      const p = all().groups.find((g) => g.idx === sec).items.find((x) => !theirs.has(x.id));
      if (!p) return;
      theirs.add(p.id); paint(p.id); count();
      $('home-said').textContent = $('home-try').textContent = `Your friend just solved ${p.title}, in this example.`;
      if (!reduced()) $('home-map').querySelector(`[data-h="${CSS.escape(p.id)}"]`).animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.5)', offset: .5 }, { transform: 'scale(1)' }], { duration: 620, easing: OUT });
    }, 1500);
  }
  $('home-map').onclick = (e) => {
    const cl = e.target.closest('.cl');
    if (!cl) return;
    finish();
    const p = all().groups.find((g) => g.idx === +cl.dataset.sec).items.find((x) => !mine.has(x.id));
    answer(+cl.dataset.sec);
    if (p) toggle(p, true); else $('home-said').textContent = 'You solved this whole group.';
  };
  $('home-rows').onchange = $('home-auto').onchange = (e) => toggle(state.byId.get(e.target.closest('.line').dataset.h), e.target.checked);

  // "Check now" says and does what the one in Settings does.
  let found = false;
  $('home-check').onclick = (e) => {
    const b = e.currentTarget;
    setBusy(b, true, 'Checking…');
    setTimeout(() => {
      setBusy(b, false, 'Check now');
      $('home-ago').textContent = 'your_username · checked just now';
      const fresh = found ? [] : FOUND.filter((id) => state.byId.has(id) && !mine.has(id));
      found = true;
      for (const id of fresh) toggle(state.byId.get(id), true);
      $('home-checked').textContent = fresh.length ? `Ticked ${plural(fresh.length, 'problem')} from LeetCode.` : 'Nothing new on LeetCode.';
    }, 600);
  };
  const back = () => { $('home-back').textContent = `Comes back ${onDay(addDays(+$('home-when').querySelector(':checked').value))}.`; };
  $('home-when').onchange = back;
  back();

  // Without the list there is nothing to draw: the words and buttons still work.
  return { open: () => loadData().then(draw).catch(() => { $('home-demo').hidden = $('home-check').closest('.home-ex').hidden = true; }) };
}

// ---------- install ----------
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let offer = null; // Chrome, Edge and Samsung Internet hand us the prompt; Safari has only its Share menu
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// How a phone or tablet can install: 'ask' (the browser's own window), 'steps' (Share menu), or null: can't, or already has it.
export const installWay = () => (installed() || !(ios || matchMedia('(pointer: coarse)').matches) ? null
  : offer ? 'ask' : ios && !/Instagram|FBAN|FBAV|Line\//.test(navigator.userAgent) ? 'steps' : null);
export async function askInstall() {
  const o = offer; offer = null; // a prompt can be shown only once
  if (!o) return false;
  await o.prompt();
  emit('install');
  return (await o.userChoice)?.outcome === 'accepted';
}
export function initInstall() {
  function paint() {
    const how = installed() ? 'You have the app open now.'
      : offer ? 'Opens from your home screen or desktop, in its own window.'
      : ios ? 'In Safari, tap Share, then Add to Home Screen.'
      : 'In your browser’s menu, choose Install app or Add to Home screen.';
    for (const p of document.querySelectorAll('[data-install-how]')) p.textContent = how;
    for (const b of document.querySelectorAll('[data-install]')) b.hidden = !offer;
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; paint(); });
  addEventListener('appinstalled', () => { offer = null; paint(); toast('DSA Mates is installed.'); });
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-install]') || !offer) return;
    await askInstall();
  });
  on('install', paint); // Settings was drawn
  paint();
}
