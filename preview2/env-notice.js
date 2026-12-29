
/* Sound and the microphone do not work in every browser on a phone:
 * in-app browsers (Instagram, WhatsApp, TikTok...) and Chrome/Firefox on iOS
 * cannot reliably speak or record. Tell the person, in Arabic, to open the
 * page in Safari, and give them a copy-link button. */
(function () {
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var inApp = /(Instagram|FBAN|FBAV|FB_IAB|Twitter|TikTok|musical_ly|Snapchat|Pinterest|Line\/|WhatsApp|MicroMessenger|LinkedInApp)/i.test(ua);
  var iosOther = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  var noSpeech = !window.speechSynthesis || !window.SpeechSynthesisUtterance;
  var noMic = !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia;
  if (!(inApp || iosOther || noSpeech || noMic)) return;
  try {
    if (sessionStorage.getItem('elu-env-notice') === 'ok') return;
  } catch (e) {}

  var L1 = '\u0627\u0644\u0635\u0648\u062a \u0648\u0627\u0644\u0645\u0643\u0627\u0644\u0645\u0629 \u0627\u0644\u0635\u0648\u062a\u064a\u0629 \u0645\u0634 \u0628\u064a\u0634\u062a\u063a\u0644\u0648\u0627 \u0641\u064a \u0627\u0644\u0645\u062a\u0635\u0641\u062d \u062f\u0647.';
  var L2 = isIOS
    ? '\u0627\u0641\u062a\u062d \u0627\u0644\u0644\u064a\u0646\u0643 \u0641\u064a Safari: \u062f\u0648\u0633 \u0639\u0644\u0649 \u0632\u0631 \u0627\u0644\u0645\u0634\u0627\u0631\u0643\u0629 \u0648\u0627\u062e\u062a\u0627\u0631 Open in Safari\u060c \u0648\u0628\u0639\u062f\u0647\u0627 \u0627\u0633\u0645\u062d \u0628\u0627\u0644\u0645\u064a\u0643\u0631\u0648\u0641\u0648\u0646.'
    : '\u0627\u0641\u062a\u062d \u0627\u0644\u0644\u064a\u0646\u0643 \u0641\u064a Safari \u0623\u0648 Chrome\u060c \u0648\u0628\u0639\u062f\u0647\u0627 \u0627\u0633\u0645\u062d \u0628\u0627\u0644\u0645\u064a\u0643\u0631\u0648\u0641\u0648\u0646.';
  var COPY = '\u0627\u0646\u0633\u062e \u0627\u0644\u0644\u064a\u0646\u0643';
  var COPIED = '\u0627\u062a\u0646\u0633\u062e \u2713';
  var CLOSE = '\u062a\u0645\u0627\u0645';

  function build() {
    var wrap = document.createElement('div');
    wrap.setAttribute('role', 'alert');
    wrap.style.cssText = 'position:fixed;left:10px;right:10px;top:calc(8px + env(safe-area-inset-top,0px));z-index:2147483001;' +
      'background:#0b1e3a;color:#fff;border-radius:16px;padding:12px 14px;box-shadow:0 8px 28px rgba(0,0,0,.35);' +
      'font:600 13px/1.5 system-ui,-apple-system,sans-serif;direction:rtl;text-align:right';
    var t1 = document.createElement('div');
    t1.textContent = L1;
    t1.style.cssText = 'font-weight:700;margin-bottom:4px';
    var t2 = document.createElement('div');
    t2.textContent = L2;
    t2.style.cssText = 'font-weight:500;opacity:.92;margin-bottom:10px';
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;justify-content:flex-start';
    var copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = COPY;
    copy.style.cssText = 'background:#2563eb;color:#fff;border:0;border-radius:10px;padding:8px 12px;font:700 13px system-ui,-apple-system,sans-serif';
    var ok = document.createElement('button');
    ok.type = 'button';
    ok.textContent = CLOSE;
    ok.style.cssText = 'background:rgba(255,255,255,.14);color:#fff;border:0;border-radius:10px;padding:8px 12px;font:700 13px system-ui,-apple-system,sans-serif';
    copy.addEventListener('click', function () {
      var link = location.href.split('#')[0];
      var done = function () { copy.textContent = COPIED; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done, function () { fallback(link, done); });
      } else {
        fallback(link, done);
      }
    });
    ok.addEventListener('click', function () {
      try { sessionStorage.setItem('elu-env-notice', 'ok'); } catch (e) {}
      wrap.remove();
    });
    row.appendChild(copy);
    row.appendChild(ok);
    wrap.appendChild(t1);
    wrap.appendChild(t2);
    wrap.appendChild(row);
    document.body.appendChild(wrap);
  }

  function fallback(link, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = link;
      ta.style.cssText = 'position:fixed;top:-1000px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      done();
    } catch (e) {}
  }

  if (document.body) build();
  else document.addEventListener('DOMContentLoaded', build);
})();
