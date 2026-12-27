/* Microphone fallback for the app's speaking steps.
 *
 * The app asks the browser's own speech recognition (webkitSpeechRecognition).
 * On iPhone that rides on Apple's dictation service: if dictation is off, Siri
 * is off, or the mic permission was never granted, it fails instantly and the
 * app can only say "the mic didn't catch that".
 *
 * On iOS (and anywhere the browser has no speech recognition at all) this file
 * replaces it with a small recorder: the normal microphone permission, a few
 * seconds of audio, and the text comes back from our own speech-to-text
 * service. The app sees the same events it always did.
 */
(function () {
  var AI = 'https://english-level-up-ai.felgeeb-learn.workers.dev';
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var Native = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (Native && !isIOS) return; // desktop browsers keep their own recogniser
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return;

  function pickMime() {
    var candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < candidates.length; i++) {
      try {
        if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
      } catch (e) {
        /* ignore */
      }
    }
    return '';
  }

  function Rec() {
    this.lang = 'en-GB';
    this.interimResults = false;
    this.continuous = false;
    this.maxAlternatives = 1;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
    this.onstart = null;
    this.onaudioend = null;
    this._done = false;
  }

  Rec.prototype.start = function () {
    var self = this;
    if (self._done) return;
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then(function (stream) {
        var mime = pickMime();
        var mr;
        try {
          mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        } catch (e) {
          mr = new MediaRecorder(stream);
        }
        var chunks = [];
        mr.ondataavailable = function (ev) {
          if (ev.data && ev.data.size) chunks.push(ev.data);
        };
        mr.onstop = function () {
          stream.getTracks().forEach(function (t) {
            try {
              t.stop();
            } catch (e) {}
          });
          if (self._aborted) {
            self._finish();
            return;
          }
          var blob = new Blob(chunks, { type: mr.mimeType || 'audio/mp4' });
          self._transcribe(blob);
        };
        try {
          mr.start();
        } catch (e) {
          self._fail('audio-capture');
          return;
        }
        if (self.onstart) self.onstart();
        self._watch(mr, stream);
      })
      .catch(function () {
        self._fail('not-allowed');
      });
  };

  Rec.prototype.stop = function () {
    if (this._mr && this._mr.state !== 'inactive') this._mr.stop();
  };

  Rec.prototype.abort = function () {
    this._aborted = true;
    this.stop();
  };

  Rec.prototype._watch = function (mr, stream) {
    var self = this;
    var started = Date.now();
    var heard = false;
    var quietSince = 0;
    var ctx = null;
    var timer = null;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      var src = ctx.createMediaStreamSource(stream);
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      var buf = new Uint8Array(analyser.fftSize);
      timer = setInterval(function () {
        analyser.getByteTimeDomainData(buf);
        var sum = 0;
        for (var i = 0; i < buf.length; i++) {
          var v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        var rms = Math.sqrt(sum / buf.length);
        if (rms > 0.035) {
          heard = true;
          quietSince = 0;
        } else if (heard) {
          if (!quietSince) quietSince = Date.now();
          else if (Date.now() - quietSince > 1100) self.stop();
        }
        if (Date.now() - started > 9000) self.stop();
        if (!heard && Date.now() - started > 6000) self.stop();
      }, 100);
    } catch (e) {
      setTimeout(function () {
        self.stop();
      }, 6000);
    }
    mr.addEventListener('stop', function () {
      if (timer) clearInterval(timer);
      if (ctx && ctx.close) {
        try {
          ctx.close();
        } catch (e) {}
      }
    });
  };

  Rec.prototype._transcribe = function (blob) {
    var self = this;
    var reader = new FileReader();
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      fetch(AI + '/transcribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ args: { audio: dataUrl } }),
      })
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (j) {
          var text = j && j.data && j.data.text ? String(j.data.text).trim() : '';
          if (!text) {
            self._fail('no-speech');
            return;
          }
          if (self.onresult) {
            self.onresult({ results: [[{ transcript: text, confidence: 1 }]], resultIndex: 0 });
          }
          self._finish();
        })
        .catch(function () {
          self._fail('network');
        });
    };
    reader.onerror = function () {
      self._fail('audio-capture');
    };
    reader.readAsDataURL(blob);
  };

  Rec.prototype._fail = function (code) {
    if (this._failed) return;
    this._failed = true;
    if (this.onerror) this.onerror({ error: code, message: code });
    this._finish();
  };

  Rec.prototype._finish = function () {
    if (this._done) return;
    this._done = true;
    if (this.onend) this.onend();
  };

  window.SpeechRecognition = Rec;
  window.webkitSpeechRecognition = Rec;
})();
