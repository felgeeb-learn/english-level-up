/* One place for talking and listening, used by the placement test and the coach.
 *
 *   EluSpeech.say(text, { rate })      -> Promise, resolves when the voice stops
 *   EluSpeech.playFile(url)            -> { done: Promise, stop() }
 *   EluSpeech.listen({ long, maxMs })  -> { done: Promise<{text, seconds, error}>, stop(), cancel() }
 *
 * Listening has two engines: the browser's own recogniser, and a recording sent
 * to our speech-to-text service. If one fails, the next try uses the other.
 */
(function () {
  var AI = 'https://english-level-up-ai.felgeeb-learn.workers.dev';
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // mic-fallback.js replaces these on iPhone; this file loads first and keeps the real one.
  var Native = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  var serverDown = false;
  var nativeDown = false;
  var current = null;

  function session(type) {
    // Without this an iPhone keeps the quiet "phone call" speaker after using the mic.
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) {}
  }

  function say(text, opt) {
    opt = opt || {};
    session('playback');
    return new Promise(function (resolve) {
      var over = false;
      var end = function () { if (!over) { over = true; resolve(); } };
      try {
        var synth = window.speechSynthesis;
        if (!synth || !window.SpeechSynthesisUtterance) return end();
        synth.cancel();
        var u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-GB';
        u.rate = opt.rate || 0.95;
        u.addEventListener('end', end);
        u.addEventListener('error', end);
        synth.speak(u);
        // Some Android voices never report the end; do not leave the learner stuck.
        setTimeout(end, 9000 + String(text).length * 110 / (opt.rate || 1));
      } catch (e) { end(); }
    });
  }
  function hush() { try { window.speechSynthesis.cancel(); } catch (e) {} }

  function playFile(url) {
    hush();
    session('playback');
    var a = window.EluAudio ? window.EluAudio.el() : new Audio();
    var finish;
    var done = new Promise(function (resolve, reject) {
      finish = resolve;
      a.onended = function () { resolve(true); };
      a.onerror = function () { reject(new Error('audio')); };
      a.src = url;
      a.playbackRate = 1;
      var p = a.play();
      if (p && p.catch) p.catch(function (e) { if (e && e.name !== 'AbortError') reject(e); });
    });
    return { done: done, el: a, stop: function () { try { a.pause(); } catch (e) {} finish(false); } };
  }

  function clean(t) {
    t = String(t || '').replace(/\s+/g, ' ').replace(/^[-–—,\s]+/, '').trim();
    if (!/[A-Za-z]/.test(t)) return '';
    if (/^(thank you|thanks) for watching/i.test(t) || /subtitles? by|amara\.org|transcribed by/i.test(t)) return '';
    return t;
  }

  function mime() {
    var list = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < list.length; i++) {
      try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return '';
  }

  function transcribe(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onerror = reject;
      r.onload = function () {
        var ctrl = window.AbortController ? new AbortController() : null;
        var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 30000);
        fetch(AI + '/transcribe', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ args: { audio: String(r.result) } }),
          signal: ctrl ? ctrl.signal : undefined,
        }).then(function (x) {
          clearTimeout(t);
          if (!x.ok) throw new Error('stt ' + x.status);
          return x.json();
        }).then(function (j) {
          if (!j || !j.data) throw new Error('stt shape');
          resolve(clean(j.data.text));
        }).catch(function (e) { clearTimeout(t); reject(e); });
      };
      r.readAsDataURL(blob);
    });
  }

  function byRecorder(o) {
    var stream, mr, ctx, tick, hard, cancelled = false, stopped = false, began = 0, peak = 0;
    var chunks = [];
    var settle;
    var done = new Promise(function (r) { settle = r; });
    function release() {
      clearInterval(tick);
      clearTimeout(hard);
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      if (ctx && ctx.close) try { ctx.close(); } catch (e) {}
      ctx = null;
      session('playback');
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      if (mr && mr.state !== 'inactive') mr.stop();
    }
    session('play-and-record');
    try { // has to be created inside the tap on iPhone
      var AC = window.AudioContext || window.webkitAudioContext;
      ctx = AC ? new AC() : null;
      if (ctx && ctx.resume) ctx.resume();
    } catch (e) { ctx = null; }

    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
      stream = s;
      if (cancelled || stopped) { release(); return settle({ text: '', seconds: 0, error: 'cancelled' }); }
      var opt = { audioBitsPerSecond: 32000 };
      var m = mime();
      if (m) opt.mimeType = m;
      try { mr = new MediaRecorder(s, opt); } catch (e) { mr = new MediaRecorder(s); }
      mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = function () {
        var seconds = (Date.now() - began) / 1000;
        var hadMeter = !!ctx;
        release();
        if (cancelled) return settle({ text: '', seconds: 0, error: 'cancelled' });
        var blob = new Blob(chunks, { type: mr.mimeType || 'audio/mp4' });
        if (!blob.size || (hadMeter && peak < 0.012)) return settle({ text: '', seconds: seconds, error: 'no-speech' });
        if (o.onstate) o.onstate('transcribing');
        transcribe(blob).then(function (t) {
          serverDown = false;
          settle({ text: t, seconds: seconds, error: t ? '' : 'no-speech', blob: blob });
        }, function () {
          serverDown = true;
          settle({ text: '', seconds: seconds, error: Native && !nativeDown ? 'switch' : 'service', blob: blob });
        });
      };
      mr.start(250);
      began = Date.now();
      if (o.onstate) o.onstate('recording');
      hard = setTimeout(stop, o.maxMs || 20000);
      var analyser, buf, quiet = 0, heard = false;
      if (ctx) {
        try {
          analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          ctx.createMediaStreamSource(s).connect(analyser);
          buf = new Uint8Array(1024);
        } catch (e) { analyser = null; ctx = null; }
      }
      tick = setInterval(function () {
        var level = 0;
        if (analyser) {
          analyser.getByteTimeDomainData(buf);
          var sum = 0;
          for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
          level = Math.sqrt(sum / buf.length);
          peak = Math.max(peak, level);
          if (level > 0.03) { heard = true; quiet = 0; }
          else if (heard && !o.long) { quiet += 100; if (quiet >= 1800) stop(); } // room to think mid-sentence
        }
        if (o.onlevel) o.onlevel(Math.min(1, level * 9), (Date.now() - began) / 1000);
      }, 100);
    }).catch(function (e) {
      release();
      settle({ text: '', seconds: 0, error: e && /NotAllowed|Security/.test(e.name) ? 'denied' : 'no-mic' });
    });
    return {
      done: done,
      stop: stop,
      cancel: function () { cancelled = true; if (mr && mr.state !== 'inactive') mr.stop(); else { stopped = true; release(); settle({ text: '', seconds: 0, error: 'cancelled' }); } },
    };
  }

  function byNative(o) {
    var rec, finals = '', interim = '', began = Date.now(), over = false, stopping = false, quietT, hard, tick, settle;
    var done = new Promise(function (r) { settle = r; });
    function end(error) {
      if (over) return;
      over = true;
      clearTimeout(quietT); clearTimeout(hard); clearInterval(tick);
      session('playback');
      var t = clean(finals + ' ' + interim);
      settle({ text: error === 'cancelled' ? '' : t, seconds: (Date.now() - began) / 1000, error: error === 'cancelled' ? error : t ? '' : error || 'no-speech' });
    }
    function stop() {
      if (stopping) return;
      stopping = true;
      try { rec.stop(); } catch (e) {}
      setTimeout(function () { end(''); }, 1500);
    }
    function open() {
      rec = new Native();
      rec.lang = 'en-GB';
      rec.interimResults = true;
      rec.continuous = !!o.long;
      rec.onresult = function (e) {
        // Rebuild from the whole list: Android repeats earlier results.
        var f = '', n = '';
        for (var i = 0; i < e.results.length; i++) {
          var t = e.results[i][0].transcript.trim();
          if (e.results[i].isFinal) { if (f && t.toLowerCase().indexOf(f.toLowerCase()) === 0) f = t; else f += ' ' + t; }
          else n = t;
        }
        interim = n;
        rec._final = f;
        if (o.oninterim) o.oninterim(clean(finals + ' ' + f + ' ' + n));
        clearTimeout(quietT);
        if (!o.long) quietT = setTimeout(stop, 1900);
      };
      rec.onerror = function (e) {
        if (e.error === 'not-allowed') { stopping = true; end('denied'); }
        else if (e.error === 'service-not-allowed' || e.error === 'network' || e.error === 'language-not-supported') {
          nativeDown = true; stopping = true; end(canRecord && !serverDown ? 'switch' : 'service');
        } else if (e.error === 'audio-capture') { stopping = true; end('no-mic'); }
      };
      rec.onend = function () {
        finals = (finals + ' ' + (rec._final || '')).trim();
        rec._final = '';
        if (!stopping && o.long && Date.now() - began < (o.maxMs || 60000) - 1500) {
          finals = (finals + ' ' + interim).trim(); interim = '';
          try { open(); return; } catch (e) {}
        }
        end('');
      };
      rec.start();
    }
    session('play-and-record');
    try { open(); } catch (e) { nativeDown = true; end(canRecord ? 'switch' : 'service'); }
    hard = setTimeout(stop, o.maxMs || 20000);
    tick = setInterval(function () { if (o.onlevel) o.onlevel(null, (Date.now() - began) / 1000); }, 200);
    if (o.onstate) o.onstate('recording');
    return { done: done, stop: stop, cancel: function () { stopping = true; try { rec.abort(); } catch (e) {} end('cancelled'); } };
  }

  function listen(o) {
    o = o || {};
    if (current) current.cancel();
    hush();
    var recorderFirst = isIOS || o.long;
    var useRecorder = canRecord && (recorderFirst ? !(serverDown && Native && !nativeDown) : !Native || nativeDown);
    var h;
    if (useRecorder) h = byRecorder(o);
    else if (Native) h = byNative(o);
    else h = { done: Promise.resolve({ text: '', seconds: 0, error: 'unsupported' }), stop: function () {}, cancel: function () {} };
    current = h;
    h.done.then(function () { if (current === h) current = null; });
    return h;
  }

  var WHY = {
    denied: ['Microphone is blocked. Allow it for this site, then try again.',
      isIOS ? 'المايك مقفول: دوس على aA جنب العنوان ← Website Settings ← Microphone ← Allow' : 'المايك مقفول: دوس على القفل جنب العنوان ← Permissions ← Microphone ← Allow'],
    'no-mic': ['No microphone found, or another app is using it.', 'مفيش مايك شغال، أو تطبيق تاني بيستخدمه (مكالمة مثلًا)'],
    'no-speech': ['I didn’t hear anything. Hold the phone closer and try again.', 'مسمعتش حاجة، قرّب الموبايل وجرّب تاني'],
    'switch': ['That didn’t go through. Tap the mic once more — I’ll use another way.', 'ماوصلنيش الصوت، دوس على المايك مرة كمان وهجرّب طريقة تانية'],
    service: ['The speech service is not answering right now. You can type instead.', 'خدمة تحويل الصوت مش بترد دلوقتي، تقدر تكتب'],
    unsupported: ['This browser can’t use the microphone. Open the page in Safari or Chrome.', 'المتصفح ده مبيدعمش المايك، افتح اللينك في Safari أو Chrome'],
  };

  window.EluSpeech = {
    say: say, hush: hush, playFile: playFile, listen: listen,
    supported: function () { return !!(Native || canRecord); },
    why: function (code) { return WHY[code] || WHY.service; },
  };
})();
