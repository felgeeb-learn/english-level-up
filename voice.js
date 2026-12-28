/* Better spoken voice for the app's listening and reading steps.
 *
 * The app asks the browser to read English text with its default English voice,
 * which on iPhone can be a flat, robotic one. This picks the most natural voice
 * the device actually has, and reads Arabic with an Arabic voice instead of an
 * English one trying to pronounce Arabic.
 */
(function () {
  var synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) return;

  var EN = ['Samantha (Enhanced)', 'Ava (Enhanced)', 'Serena (Enhanced)', 'Allison (Enhanced)', 'Samantha', 'Ava', 'Allison', 'Serena', 'Karen', 'Daniel', 'Moira', 'Tessa', 'Google UK English Female', 'Google US English', 'Microsoft Aria', 'Microsoft Libby', 'Microsoft Sonia'];

  function voices() {
    try {
      return synth.getVoices() || [];
    } catch (e) {
      return [];
    }
  }

  function choose(text) {
    var list = voices();
    if (!list.length) return null;
    var arabic = /[\u0600-\u06FF]/.test(String(text || ''));
    var pool = list.filter(function (v) {
      return arabic ? /^ar/i.test(v.lang) : /^en/i.test(v.lang);
    });
    if (!pool.length) return null;
    for (var i = 0; i < EN.length; i++) {
      var want = EN[i].toLowerCase();
      var hit = pool.filter(function (v) {
        return String(v.name).toLowerCase().indexOf(want) >= 0;
      })[0];
      if (hit) return hit;
    }
    var better = pool.filter(function (v) {
      return /enhanced|premium|neural|natural/i.test(v.name);
    })[0];
    if (better) return better;
    var gb = pool.filter(function (v) {
      return /^en-GB/i.test(v.lang);
    })[0];
    return gb || pool[0];
  }

  var speak = synth.speak.bind(synth);
  var unlocked = false;
  var warned = false;

  function warnOnce() {
    if (warned) return;
    warned = true;
    try {
      var d = document.createElement('div');
      d.textContent = '\u0645\u0641\u064a\u0634 \u0635\u0648\u062a\u061f \u062a\u0623\u0643\u062f \u0625\u0646 \u0632\u0631\u0627\u0631 \u0627\u0644\u0635\u0627\u0645\u062a (\u0627\u0644\u0633\u0627\u064a\u0644\u0646\u062a) \u0645\u0634 \u0645\u0648\u0644\u0651\u0639 \u0648\u0627\u0631\u0641\u0639 \u0627\u0644\u0635\u0648\u062a';
      d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(96px + env(safe-area-inset-bottom,0px));z-index:2147483000;' +
        'background:#1b2a4a;color:#fff;font:600 13px/1.4 system-ui,-apple-system,sans-serif;padding:10px 14px;border-radius:14px;' +
        'pointer-events:none;box-shadow:0 6px 24px rgba(0,0,0,.3)';
      document.body.appendChild(d);
      setTimeout(function () { d.remove(); }, 7000);
    } catch (e) {}
  }

  // iOS keeps speech silent until a real utterance has run once from a tap.
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    try {
      var u = new SpeechSynthesisUtterance(' ');
      u.volume = 0.01;
      u.rate = 1;
      speak(u);
    } catch (e) {}
  }
  synth.speak = function (u) {
    unlock();
    var started = false;
    var finished = false;
    try {
      u.addEventListener('start', function () { started = true; });
      u.addEventListener('end', function () { started = true; finished = true; });
    } catch (e) {}
    setTimeout(function () {
      if (started || finished) return;
      // some browsers never fire 'start' even though they are playing, so only
      // retry when nothing is actually being spoken
      try {
        if (synth.speaking || synth.pending) return;
      } catch (e) {}
      // nothing started: try once more, then tell him about the silent switch
      try {
        var retry = new SpeechSynthesisUtterance(String(u.text || ''));
        retry.lang = u.lang;
        retry.voice = u.voice;
        retry.rate = u.rate;
        retry.volume = u.volume;
        synth.cancel();
        speak(retry);
      } catch (e) {}
      setTimeout(function () {
        if (!synth.speaking && !synth.pending) warnOnce();
      }, 1200);
    }, 900);
    try {
      var v = choose(u.text);
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
      var rate = Number(u.rate) || 0.95;
      u.rate = Math.min(1, Math.max(0.8, rate));
      u.pitch = 1;
      u.volume = 1;
    } catch (e) {}
    return speak(u);
  };

  function warm() {
    try {
      synth.getVoices();
    } catch (e) {}
  }
  document.addEventListener('touchstart', function () { warm(); unlock(); }, { once: true, passive: true });
  document.addEventListener('click', function () { warm(); unlock(); }, { once: true });
  if (synth.addEventListener) synth.addEventListener('voiceschanged', warm);
})();
