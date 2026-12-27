// Error log. A classic script that loads before everything else, so it also sees the app failing to start.
// Keeps the last 25 steps in memory and sends them only when something breaks. Never put what people type, names or
// emails into step(); the server scrubs reports again. Only the live site sends; elsewhere look at applog.sent.
(function () {
  var URL_ = 'https://sxcpqberkijtjymsdgvt.supabase.co/functions/v1/log';
  var KEEP = 'applog', MAX = 12; // reports per opening, so one looping bug can't flood the log
  var live = location.hostname === 'dsamates.vercel.app';
  var version = ((document.currentScript && document.currentScript.src.match(/v=(\w+)/)) || [])[1] || 'dev';
  var began = Date.now(), steps = [], waiting = [], seen = {}, count = 0, timer;

  function clean(v, max) {
    return String(v == null ? '' : v)
      .replace(/[^\s@<>"',;:(]+@[^\s@<>"',;)]+\.[a-z]{2,}/gi, '[email]')
      .replace(/eyJ[\w-]+(\.[\w-]+)*/g, '[token]')
      .replace(/\b(reset|token|password|code|add)=[^\s&"']+/gi, '$1=[hidden]')
      .replace(/[“"][^”"]{1,80}[”"]/g, '“…”')
      .split(location.origin).join('').slice(0, max);
  }
  function step(text) {
    steps.push(((Date.now() - began) / 1000).toFixed(1) + 's ' + clean(text, 140));
    if (steps.length > 25) steps.shift();
  }
  function read() { try { return JSON.parse(localStorage.getItem(KEEP)) || []; } catch (e) { return []; } }
  function save(list) { try { list.length ? localStorage.setItem(KEEP, JSON.stringify(list.slice(-10))) : localStorage.removeItem(KEEP); } catch (e) { /* storage blocked */ } }
  function send() {
    clearTimeout(timer);
    var batch = waiting.splice(0, 10);
    if (!batch.length) return;
    if (!live) { log.sent = log.sent.concat(batch); return; }
    var back = function () { save(read().concat(batch)); }; // offline: goes out with the next opening
    var headers = { 'Content-Type': 'application/json' };
    if (log.token) headers.Authorization = 'Bearer ' + log.token;
    try { fetch(URL_, { method: 'POST', keepalive: true, headers: headers, body: JSON.stringify({ events: batch }) }).then(function (r) { if (!r.ok) back(); }, back); } catch (e) { back(); }
    if (waiting.length) timer = setTimeout(send, 1500);
  }
  function report(place, err, level) {
    var message = clean((err && err.message) || err || 'no message', 500), stack = clean(err && err.stack, 2500);
    // Not ours: browser extensions, a harmless browser notice, and the visit counter (ad blockers stop it, nobody misses it).
    if (/(chrome|moz|safari-web)-extension:/.test(stack + message) || /ResizeObserver loop|^Script error\.?$|^\/_vercel\//.test(message)) return;
    var key = place + '|' + message.replace(/\d+/g, '#');
    if (seen[key] || count >= MAX) return;
    seen[key] = true; count++;
    waiting.push({ level: level === 'warn' ? 'warn' : 'error', place: clean(place, 120), message: message, stack: stack, trail: steps.slice(), page: clean(location.pathname + location.hash.split(/[=&]/)[0], 40), version: version });
    step('! ' + place + ': ' + message);
    clearTimeout(timer);
    timer = setTimeout(send, 1500);
  }
  // For catch blocks that only show a message: a refusal is expected, a mistake in the code is not.
  function caught(place, err) {
    var bug = err && /^(TypeError|ReferenceError|RangeError|SyntaxError|InvalidStateError|InvalidCharacterError|NotFoundError)$/.test(err.name);
    if (bug && !/fetch|network|load failed/i.test(err.message)) report(place, err); else step(place + ' refused: ' + ((err && err.message) || err));
  }
  var log = window.applog = { step: step, report: report, caught: caught, flush: send, token: '', sent: [], version: version };

  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && (t.src || t.href)) { if (navigator.onLine) report('file did not load', clean(t.src || t.href, 200).split('?')[0], 'warn'); return; }
    if (/-extension:/.test(e.filename || '')) return;
    report('page', e.error || (e.message + ' @ ' + (e.filename || '?') + ':' + e.lineno));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    if (r && r.name === 'AbortError') return;
    if (/failed to fetch|networkerror|load failed/i.test((r && r.message) || '')) { step('network: ' + r.message); return; }
    report('promise', r);
  });
  document.addEventListener('securitypolicyviolation', function (e) {
    if (/^(https?:|self|inline|eval|data|blob)/.test(e.blockedURI) && !/-extension/.test(e.sourceFile || '')) report('blocked by security rules', e.violatedDirective + ' ' + e.blockedURI.split('?')[0], 'warn');
  });
  // What was pressed, by its name in the code. Never its text: that can hold a friend's name.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button, a, summary, [role="button"], input[type="checkbox"], input[type="radio"]');
    if (!b) return;
    var name = b.id ? '#' + b.id : '', a = b.attributes;
    for (var i = 0; i < a.length && !name; i++) if (/^data-/.test(a[i].name)) name = '[' + a[i].name + (/^data-(page|link|mail|act|do)$/.test(a[i].name) ? '=' + a[i].value : '') + ']';
    step('press ' + (name || b.tagName.toLowerCase() + '.' + (String(b.className.baseVal || b.className).split(' ')[0] || '?')));
  }, true);
  document.addEventListener('submit', function (e) { step('submit ' + (e.target.id ? '#' + e.target.id : 'form')); }, true);
  window.addEventListener('offline', function () { step('offline'); });
  window.addEventListener('online', function () { step('online'); });
  document.addEventListener('visibilitychange', function () { step(document.visibilityState); if (document.visibilityState === 'hidden') send(); });

  var old = read();
  if (old.length) { save([]); waiting = old.concat(waiting); timer = setTimeout(send, 4000); }
  step('open ' + location.pathname + location.hash.split(/[=&]/)[0]);
})();
