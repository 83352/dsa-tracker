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
  // Nobody signed in on this device: show the home page at once, not the loading dots. The same rule as showSignedOut() in app.js.
  try {
    if (!Object.keys(localStorage).some(function (k) { return /^sb-.+-auth-token$/.test(k); }) && !/^#(sign(in|up)$|add=)|[#&]reset=/.test(location.hash)
      && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone) document.documentElement.classList.add('guest');
  } catch (e) { /* storage blocked: wait for the app */ }
})();
