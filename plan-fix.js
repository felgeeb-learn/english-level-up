/* Two plan buttons in the app do nothing useful:
 *  - "Practise" just re-selects the tab you are already on.
 *  - "Talk" does not switch to the coach at all.
 * This makes them work: Practise opens the lesson for the weakest skill,
 * Talk opens the coach. */
(function () {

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

  function tabButton(label) {
    var buttons = document.querySelectorAll('nav button, [role="tablist"] button, button');
    for (var i = 0; i < buttons.length; i++) {
      var t = (buttons[i].getAttribute('aria-label') || buttons[i].textContent || '').trim();
      if (t.indexOf(label) === 0) return buttons[i];
    }
    return null;
  }

  function lessonFor(skill) {
    var cards = document.querySelectorAll('button[aria-label]');
    var fallback = null;
    for (var i = 0; i < cards.length; i++) {
      var a = cards[i].getAttribute('aria-label') || '';
      if (a.indexOf('—') < 0) continue;
      if (a.toLowerCase().indexOf(skill) < 0) continue;
      if (/locked/i.test(a)) continue;
      return cards[i];
    }
    return fallback;
  }

  document.addEventListener(
    'click',
    function (ev) {
      var el = ev.target;
      if (!el || !el.closest) return;
      var btn = el.closest('button[aria-label]');
      if (!btn) return;
      var label = btn.getAttribute('aria-label') || '';

      if (label.indexOf('Talk:') === 0) {
        var coach = tabButton('Coach');
        if (coach) {
          ev.preventDefault();
          ev.stopPropagation();
          coach.click();
        }
        return;
      }

      if (label.indexOf('Practise:') === 0) {
        var m = label.match(/weakest skill|Boost your ([a-z]+)/i);
        var skill = '';
        var lower = label.toLowerCase();
        ['grammar', 'vocabulary', 'reading', 'listening', 'speaking', 'writing'].forEach(function (s) {
          if (lower.indexOf(s) >= 0) skill = s;
        });
        if (!skill) return;
        var card = lessonFor(skill);
        if (card) {
          ev.preventDefault();
          ev.stopPropagation();
          card.scrollIntoView({ block: 'center' });
          card.click();
          return;
        }
        // that skill's lesson is still locked: open the next unlocked lesson instead
        var any = null;
        var all = document.querySelectorAll('button[aria-label]');
        for (var j = 0; j < all.length; j++) {
          var al = all[j].getAttribute('aria-label') || '';
          if (al.indexOf('\u2014') < 0 || /locked/i.test(al)) continue;
          any = all[j];
          break;
        }
        if (any) {
          ev.preventDefault();
          ev.stopPropagation();
          any.scrollIntoView({ block: 'center' });
          any.click();
          toast('\u062f\u0631\u0633 \u0627\u0644\u0645\u0647\u0627\u0631\u0629 \u062f\u064a \u0644\u0633\u0647 \u0645\u0642\u0641\u0648\u0644\u060c \u0628\u062f\u0623\u0646\u0627\u0643 \u0645\u0646 \u0623\u0648\u0644 \u062f\u0631\u0633 \u0645\u062a\u0627\u062d');
        }
      }
    },
    true
  );
})();
