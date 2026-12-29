/* Bottom tab labels: the app puts "English · العربية" in one line, which wraps
   unevenly on a narrow phone. Split each label into two lines so all five tabs
   line up. Purely presentational; the buttons keep their own handlers. */
(function () {
  function fix() {
    var labels = document.querySelectorAll('nav[aria-label="Main"] button > span');
    for (var i = 0; i < labels.length; i++) {
      var sp = labels[i];
      if (sp.dataset.eluSplit) continue;
      var raw = sp.textContent || '';
      if (raw.indexOf('·') < 0) continue;
      var parts = raw.split('·');
      var en = parts[0].trim();
      var ar = parts.slice(1).join('·').trim();
      if (!en || !ar) continue;
      sp.textContent = '';
      var a = document.createElement('span');
      a.textContent = en;
      var b = document.createElement('span');
      b.setAttribute('dir', 'rtl');
      b.setAttribute('lang', 'ar');
      b.textContent = ar;
      sp.appendChild(a);
      sp.appendChild(b);
      sp.classList.add('elu-navlabel');
      sp.dataset.eluSplit = '1';
    }
  }
  function start() {
    fix();
    try {
      new MutationObserver(fix).observe(document.body, { childList: true, subtree: true });
    } catch (e) {
      /* older browsers: the first pass is enough */
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
