/* Two plan buttons in the app do nothing useful:
 *  - "Practise" just re-selects the tab you are already on.
 *  - "Talk" does not switch to the coach at all.
 * This makes them work: Practise opens a lesson for the weakest skill,
 * Talk opens the coach. */
(function () {
  var busy = false;

  function toast(msg) {
    try {
      var d = document.createElement('div');
      d.textContent = msg;
      d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(90px + env(safe-area-inset-bottom,0px));z-index:2147483000;' +
        'background:#1b2a4a;color:#fff;font:600 13px/1.4 system-ui,-apple-system,sans-serif;padding:10px 14px;border-radius:14px;' +
        'pointer-events:none;box-shadow:0 6px 24px rgba(0,0,0,.3)';
      document.body.appendChild(d);
      setTimeout(function () { d.remove(); }, 4500);
    } catch (e) {}
  }

  // the bottom nav listens for pointer events, not plain .click()
  function realClick(el) {
    if (!el) return;
    var opts = { bubbles: true, cancelable: true, view: window, button: 0, buttons: 1, isPrimary: true, pointerId: 1, pointerType: 'touch' };
    try {
      el.dispatchEvent(new PointerEvent('pointerdown', opts));
      el.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, opts, { buttons: 0 })));
    } catch (e) {}
    try {
      el.dispatchEvent(new MouseEvent('mousedown', Object.assign({}, opts, { buttons: 1 })));
      el.dispatchEvent(new MouseEvent('mouseup', Object.assign({}, opts, { buttons: 0 })));
    } catch (e) {}
    el.click();
  }

  function tabButton(label) {
    var buttons = document.querySelectorAll('nav button, [role="tablist"] button, button');
    for (var i = 0; i < buttons.length; i++) {
      var t = (buttons[i].getAttribute('aria-label') || buttons[i].textContent || '').trim();
      if (t.indexOf(label) === 0) return buttons[i];
    }
    return null;
  }

  // lesson cards look like "Present Perfect \u2014 Grammar, completed with 3 stars"
  function isLessonCard(a) {
    if (!a || a.indexOf('\u2014') < 0) return false;
    return !/^(Practise|Talk|Open|Resume|Review|Retake|Take)/i.test(a);
  }

  function lessonFor(skill) {
    var all = Array.prototype.slice.call(document.querySelectorAll('button[aria-label]'));
    var cards = all.filter(function (b) { return isLessonCard(b.getAttribute('aria-label') || ''); });
    var mine = cards.filter(function (b) {
      return (b.getAttribute('aria-label') || '').toLowerCase().indexOf(skill) >= 0;
    });
    var open = function (b) { return !/locked/i.test(b.getAttribute('aria-label') || ''); };
    var fresh = function (b) { return !/completed/i.test(b.getAttribute('aria-label') || ''); };
    return mine.filter(function (b) { return open(b) && fresh(b); })[0] ||
      mine.filter(open)[0] ||
      cards.filter(function (b) { return open(b) && fresh(b); })[0] ||
      cards.filter(open)[0] ||
      null;
  }

  document.addEventListener(
    'click',
    function (ev) {
      if (busy) return;
      var el = ev.target;
      if (!el || !el.closest) return;
      var btn = el.closest('button[aria-label]');
      if (!btn) return;
      var label = btn.getAttribute('aria-label') || '';

      if (label.indexOf('Talk:') === 0) {
        var coach = tabButton('Coach');
        if (!coach) return;
        ev.preventDefault();
        ev.stopPropagation();
        busy = true;
        try { realClick(coach); } catch (e) {}
        setTimeout(function () { busy = false; }, 400);
        return;
      }

      if (label.indexOf('Practise:') === 0) {
        var lower = label.toLowerCase();
        var skill = '';
        ['grammar', 'vocabulary', 'reading', 'listening', 'speaking', 'writing'].forEach(function (s) {
          if (lower.indexOf(s) >= 0) skill = s;
        });
        var card = lessonFor(skill || 'grammar');
        if (!card) return;
        ev.preventDefault();
        ev.stopPropagation();
        busy = true;
        try {
          card.scrollIntoView({ block: 'center' });
          realClick(card);
        } catch (e) {}
        setTimeout(function () { busy = false; }, 600);
        if (!/completed|locked/i.test(card.getAttribute('aria-label') || '')) return;
        toast('\u0628\u062f\u0623\u0646\u0627\u0643 \u062f\u0631\u0633 \u0645\u0646 \u0627\u0644\u0645\u0647\u0627\u0631\u0629 \u0627\u0644\u0636\u0639\u064a\u0641\u0629 \u2014 \u0627\u0644\u0645\u0631\u0627\u062c\u0639\u0629 \u0628\u062a\u062b\u0628\u062a');
      }
    },
    true
  );
})();
