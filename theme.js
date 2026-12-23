// Runs before the page paints, so the chosen theme never flashes. Loaded by every page.
(function () {
  var dark = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    var want = null;
    try { want = localStorage.getItem('theme'); } catch (e) { /* storage blocked: follow the system */ }
    var t = want === 'light' || want === 'dark' ? want : dark.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) { m.content = t === 'dark' ? '#13110e' : '#f1f4f3'; });
  }
  apply();
  dark.addEventListener('change', apply);
  addEventListener('storage', function (e) { if (e.key === 'theme') apply(); });
  window.applyTheme = apply;
})();
