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


  var active = null;

  var NOTES = {
    'not-allowed': 'Microphone blocked. Allow it from the aA menu in the address bar, then tap the mic again.',
    'no-speech': 'No speech heard. Tap the mic and speak clearly.',
    network: 'Could not reach the speech service. Check the connection and try again.',
    'audio-capture': 'Could not record audio on this device.',
  };

  var statusEl = null;

  function status(msg) {
    try {
      if (!msg) {
        if (statusEl && statusEl.parentNode) statusEl.parentNode.removeChild(statusEl);
        statusEl = null;
        return;
      }
      if (!statusEl) {
        statusEl = document.createElement('div');
        statusEl.style.cssText =
          'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(90px + env(safe-area-inset-bottom,0px));z-index:2147483000;' +
          'background:rgba(27,42,74,.94);color:#fff;font:600 13px/1.2 -apple-system,system-ui,sans-serif;padding:8px 14px;' +
          'border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.25);pointer-events:none;';
        document.body.appendChild(statusEl);
      }
      statusEl.textContent = msg;
    } catch (e) {}
  }

  function toast(msg) {
    try {
      var d = document.createElement('div');
      d.textContent = msg;
      d.style.cssText =
        'position:fixed;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147483000;' +
        'background:#1b2a4a;color:#fff;font:500 14px/1.35 -apple-system,system-ui,sans-serif;padding:12px 14px;' +
        'border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.28);opacity:0;transition:opacity .2s ease;pointer-events:none;';
      document.body.appendChild(d);
      requestAnimationFrame(function () {
        d.style.opacity = '1';
      });
      setTimeout(function () {
        d.style.opacity = '0';
        setTimeout(function () {
          if (d.parentNode) d.parentNode.removeChild(d);
        }, 400);
      }, 6000);
    } catch (e) {}
  }

  function Rec() {
    var self = this;
    this.lang = 'en-GB';
    this.interimResults = false;
    this.continuous = false;
    this.maxAlternatives = 1;
    this._onresult = null;
    this._onerror = null;
    this._onend = null;
    this._onstart = null;
    ['onresult', 'onerror', 'onend', 'onstart'].forEach(function (k) {
      var priv = '_' + k;
      Object.defineProperty(self, k, {
        get: function () { return self[priv]; },
        set: function (v) { if (typeof v === 'function') self[priv] = v; },
        configurable: true,
      });
    });
    this._done = false;
    this._mr = null;
    this._ctx = null;
    this._peak = 0;
  }

  Rec.prototype.start = function () {
    var self = this;
    if (self._started) return;

    // A second tap on the mic while recording means "stop and send what I said".
    if (active && active !== self && !active._done) {
      self._started = true;
      self._done = true; // this instance stays quiet; the running one delivers the text
      active._stopWhenReady = true;
      active.stop();
      return;
    }

    self._started = true;
    active = self;
    armDone();
    setTimeout(function () {
      self.stop(); // hard limit: the recording always ends
    }, 13000);
    var origSetTimeout = window.setTimeout;
    var captured = (self._appTimers = []);
    if (!window.__eluTimerCapture) {
      var wrapper = function (fn, ms) {
        var id = origSetTimeout.apply(window, arguments);
        if (window.__eluTimerCapture && ms >= 3000) window.__eluTimerCapture.push(id);
        return id;
      };
      window.__eluTimerCapture = captured;
      window.setTimeout = wrapper;
      origSetTimeout(function () {
        if (window.setTimeout === wrapper) window.setTimeout = origSetTimeout;
        window.__eluTimerCapture = null;
      }, 0);
    }
    if (self._onstart) {
      try {
        self._onstart();
      } catch (e) {}
    }

    // The audio context has to be created inside the tap, or iOS keeps it suspended.
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        self._ctx = new AC();
        if (self._ctx.resume) self._ctx.resume();
      }
    } catch (e) {
      self._ctx = null;
    }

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
        self._mr = mr;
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
          self._closeCtx();
          if (self._aborted) {
            self._finish();
            return;
          }
          var blob = new Blob(chunks, { type: mr.mimeType || 'audio/mp4' });
          if (!blob.size) {
            self._fail('audio-capture');
            return;
          }
          self._transcribe(blob);
        };
        try {
          mr.start(250);
        } catch (e) {
          self._fail('audio-capture');
          return;
        }
        if (self._stopWhenReady) {
          self.stop();
          return;
        }
        self._watch(stream);
      })
      .catch(function () {
        self._closeCtx();
        if (!self._retried) {
          self._retried = true;
          setTimeout(function () {
            self._started = false;
            self.start();
          }, 250);
          return;
        }
        self._fail('not-allowed');
      });
  };

  Rec.prototype.stop = function () {
    var self = this;
    if (this._appTimers && this._appTimers.length) {
      this._appTimers.forEach(function (id) {
        try { clearTimeout(id); } catch (e) {}
      });
      this._appTimers = [];
    }
    var mr = this._mr;
    if (mr && mr.state && mr.state !== 'inactive') {
      try {
        mr.stop();
      } catch (e) {}
      return;
    }
    // Nothing is recording yet: remember the request and end the session shortly
    // either way, so the next tap on the mic still works.
    self._stopWhenReady = true;
    setTimeout(function () {
      if (self._done) return;
      if (self._aborted) self._finish();
      else self._fail('no-speech');
    }, 1500);
  };

  Rec.prototype.abort = function () {
    this._aborted = true;
    this.stop();
    if (!this._mr) {
      var self = this;
      setTimeout(function () {
        if (!self._done) self._finish();
      }, 300);
    }
  };

  Rec.prototype._closeCtx = function () {
    if (this._ctx && this._ctx.close) {
      try {
        this._ctx.close();
      } catch (e) {}
    }
    this._ctx = null;
  };

  Rec.prototype._watch = function (stream) {
    var self = this;
    var started = Date.now();
    var heard = false;
    var quietSince = 0;
    var timer = null;
    var hard = setTimeout(function () {
      self.stop();
    }, 12000); // never record forever

    try {
      var ctx = self._ctx;
      if (!ctx) throw new Error('no audio context');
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
        if (rms > self._peak) self._peak = rms;
        if (rms > 0.03) {
          heard = true;
          quietSince = 0;
        } else if (heard) {
          if (!quietSince) quietSince = Date.now();
          else if (Date.now() - quietSince > 1100) self.stop();
        }
        if (Date.now() - started > 9000) self.stop();
      }, 100);
    } catch (e) {
      setTimeout(function () {
        self.stop();
      }, 6000);
    }

    var cleanup = function () {
      if (timer) clearInterval(timer);
      clearTimeout(hard);
      self._closeCtx();
    };
    if (self._mr) self._mr.addEventListener('stop', cleanup);
  };

  Rec.prototype._transcribe = function (blob) {
    var self = this;
    if (self._peak < 0.012) {
      self._fail('no-speech'); // nothing was said: don't send silence to be guessed at
      return;
    }
    status('Transcribing…');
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
          status('');
          var text = j && j.data && j.data.text ? String(j.data.text).trim() : '';
          text = clean(text);
          if (!text) {
            self._fail('no-speech');
            return;
          }
          var deliver = function () {
            if (self._onresult) {
              self._onresult({ results: [[{ transcript: text, confidence: 1, isFinal: true }]], resultIndex: 0 });
            }
            self._finish();
          };
          var busy = function () {
            try {
              return /Coach is thinking/i.test(document.body.innerText);
            } catch (e) {
              return false;
            }
          };
          if (!busy()) {
            deliver();
            return;
          }
          status('\u0627\u0633\u062a\u0646\u0649 \u0644\u062d\u062f \u0645\u0627 \u0627\u0644\u0645\u062f\u0631\u0628 \u064a\u0631\u062f');
          var waited = 0;
          var timer = setInterval(function () {
            waited += 400;
            if (!busy() || waited > 20000) {
              clearInterval(timer);
              deliver();
            }
          }, 400);
        })
        .catch(function () {
          status('');
          self._fail('network');
        });
    };
    reader.onerror = function () {
      status('');
      self._fail('audio-capture');
    };
    reader.readAsDataURL(blob);
  };

  function clean(text) {
    var t = String(text || '').trim();
    if (!t) return '';
    // The learner is speaking English. Anything with no Latin letters is the model guessing.
    if (!/[A-Za-z]/.test(t)) return '';
    if (/^(thank you|thanks) for watching/i.test(t)) return '';
    if (/subtitles? by|amara\.org|transcribed by/i.test(t)) return '';
    t = t.replace(/\s+/g, ' ').replace(/^[-–—,\s]+/, '').trim();
    if (t.split(' ').length > 60) t = t.split(' ').slice(0, 60).join(' ');
    return t;
  }

  Rec.prototype._fail = function (code) {
    status('');
    if (this._done || this._failed) return;
    this._failed = true;
    if (NOTES[code]) toast(NOTES[code]);
    if (this._onerror) this._onerror({ error: code, message: code });
    this._finish();
  };

  Rec.prototype._finish = function () {
    if (this._done) return;
    status('');
    disarmDone();
    this._done = true;
    if (active === this) active = null;
    if (this._onend) this._onend();
  };

  function doneButton(node) {
    if (!node || !node.closest) return null;
    var el = node.closest('button[aria-label="Done speaking, send"]');
    if (el) return el;
    return null;
  }

  function onDoneTap(ev) {
    var el = doneButton(ev.target);
    if (!el) return;
    if (!active || active._done) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    active.stop();
  }

  var warmed = false;
  function warmMic() {
    if (warmed) return;
    warmed = true;
    try {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then(function (stream) {
          stream.getTracks().forEach(function (t) {
            try {
              t.stop();
            } catch (e) {}
          });
        })
        .catch(function () {});
    } catch (e) {}
  }
  document.addEventListener('touchend', warmMic, { once: true, passive: true });
  document.addEventListener('click', warmMic, { once: true });

  function watchBusySend(btn) {
    if (!btn || !btn.disabled) return;
    var thinking = false;
    try {
      thinking = /Coach is thinking/i.test(document.body.innerText);
    } catch (e) {}
    if (!thinking) return;
    toast('\u0627\u0633\u062a\u0646\u0649 \u0644\u062d\u062f \u0645\u0627 \u0627\u0644\u0645\u062f\u0631\u0628 \u064a\u0631\u062f \u0648\u0627\u0628\u0639\u062a');
    var tries = 0;
    var wait = setInterval(function () {
      tries += 1;
      var b = document.querySelector('button[aria-label="Send reply"]');
      var inp = document.querySelector('input[name="message"]');
      var busy = false;
      try {
        busy = /Coach is thinking/i.test(document.body.innerText);
      } catch (e) {}
      if (!b || !inp || tries > 60) {
        clearInterval(wait);
        return;
      }
      if (!busy && !b.disabled && inp.value.trim()) {
        clearInterval(wait);
        b.click();
      }
    }, 500);
  }

  // A disabled button swallows clicks, so watch the touch itself.
  document.addEventListener(
    'pointerdown',
    function (ev) {
      var el = null;
      try {
        el = document.elementFromPoint(ev.clientX, ev.clientY);
      } catch (e) {}
      if (!el || !el.closest) return;
      watchBusySend(el.closest('button[aria-label="Send reply"]'));
    },
    true
  );

  document.addEventListener(
    'click',
    function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var btn = t.closest('button[aria-label="Send reply"]');
      if (!btn || !btn.disabled) return;
      var thinking = false;
      try {
        thinking = /Coach is thinking/i.test(document.body.innerText);
      } catch (e) {}
      if (!thinking) return;
      toast('\u0627\u0633\u062a\u0646\u0649 \u0644\u062d\u062f \u0645\u0627 \u0627\u0644\u0645\u062f\u0631\u0628 \u064a\u0631\u062f \u0648\u0627\u0628\u0639\u062a');
      // The app drops anything sent while it is answering. Keep the text and
      // send it ourselves the moment the coach is free.
      var tries = 0;
      var wait = setInterval(function () {
        tries += 1;
        var b = document.querySelector('button[aria-label="Send reply"]');
        var inp = document.querySelector('input[name="message"]');
        var busy = false;
        try {
          busy = /Coach is thinking/i.test(document.body.innerText);
        } catch (e) {}
        if (!b || !inp || tries > 60) {
          clearInterval(wait);
          return;
        }
        if (!busy && !b.disabled && inp.value.trim()) {
          clearInterval(wait);
          b.click();
        }
      }, 500);
    },
    true
  );

  function armDone() {
    document.addEventListener('click', onDoneTap, true);
    document.addEventListener('touchend', onDoneTap, true);
  }

  function disarmDone() {
    document.removeEventListener('click', onDoneTap, true);
    document.removeEventListener('touchend', onDoneTap, true);
  }

  window.SpeechRecognition = Rec;
  window.webkitSpeechRecognition = Rec;
})();
