// If app.js never runs, show why on the loading screen instead of spinning forever.
(function () {
  var errs = [];
  window.addEventListener('error', function (e) {
    if (window.__appRan) return;
    errs.push(e.message ? e.message + (e.filename ? ' @ ' + e.filename.replace(location.origin, '') + ':' + e.lineno : '') : 'failed to load ' + ((e.target && (e.target.src || e.target.href)) || '?').replace(location.origin, ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) { if (!window.__appRan) errs.push(String(e.reason && e.reason.message || e.reason)); });
  setTimeout(function check() {
    if (window.__appRan) return;
    var files = [].map.call(document.querySelectorAll('link[rel="modulepreload"], script[type="module"]'), function (el) { return el.href || el.src; });
    var here = performance.getEntriesByType('resource').map(function (r) { return r.name; });
    if (!errs.length && files.some(function (f) { return here.indexOf(f) < 0; })) return setTimeout(check, 4000); // still on its way: slow, not broken
    Promise.all(files.map(function (f) {
      var name = f.replace(location.origin + '/', '');
      return fetch(f, { cache: 'no-store' }).then(function (r) { return name + ' ' + r.status + ' ' + (r.headers.get('content-type') || ''); }, function (x) { return name + ' fetch failed: ' + x.message; });
    })).then(function (probe) {
      if (window.__appRan) return;
      if (window.applog) window.applog.report('app did not start', (errs.length ? errs.join(' | ') : 'no error reported') + ' | ' + probe.filter(function (p) { return !/ 200 /.test(p); }).join(' | '));
      document.documentElement.classList.remove('guest');
      var l = document.querySelector('.boot-label');
      if (!l) return;
      l.style.cssText = 'max-width: 34ch; text-align: center; white-space: pre-wrap; user-select: text';
      l.textContent = 'The app didn’t load. Please send a screenshot of this.\n\n' + (errs.length ? errs.join('\n') : 'No error reported.') + '\n\n' + probe.join('\n') + '\n' + navigator.userAgent;
    });
  }, 12000);
})();
