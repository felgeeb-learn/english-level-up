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
  synth.speak = function (u) {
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
  document.addEventListener('touchstart', warm, { once: true, passive: true });
  document.addEventListener('click', warm, { once: true });
  if (synth.addEventListener) synth.addEventListener('voiceschanged', warm);
})();
