// Applies the theme before first paint. Light (ice blue) is the default; the moon button switches to
// dark (charcoal) and the choice is remembered on that device.
(function () {
  var t = null;
  try { t = localStorage.getItem('vhr.theme'); } catch (e) { /* private mode */ }
  if (t !== 'dark') t = 'light';
  document.documentElement.dataset.theme = t;
  document.documentElement.classList.add('js'); // scripts run: the app replaces the search-engine copy, so hide it
  if (t === 'dark') { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', '#011B2E'); }
})();
