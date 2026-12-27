// Applies the workspace theme before the app loads, so a dark workspace does
// not flash light on reload. Kept in sync with src/services/theme.ts.
(function () {
  try {
    if (location.pathname.indexOf('/dashboard') !== 0) return;
    var v = localStorage.getItem('sigmasense-theme');
    var dark = v === 'dark' || (v !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) { /* storage blocked: stay light */ }
})();
