(function () {
  var pref = 'dark';
  try { pref = localStorage.getItem('sage_crm_theme') || 'dark'; } catch (e) {}
  var dark = pref === 'dark' || (pref === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
