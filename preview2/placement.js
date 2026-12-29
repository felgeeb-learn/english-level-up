/* The placement test: language check, reading, listening, writing and speaking,
 * laid out like IELTS and scored on the CEFR with an estimated band.
 *   EluPlacement.mount(element, { initialName, onFinish(result, name), onSkip(name) })
 * Every answer is saved on the phone, so a call or a closed tab loses nothing. */
(function () {
  var D = window.ELU_PLACEMENT, E = window.EluEngine, S = window.EluSpeech;
  var LANG_ITEMS = 10;
  var NAMES = { language: ['Grammar & words', 'قواعد وكلمات'], reading: ['Reading', 'قراءة'], listening: ['Listening', 'استماع'], writing: ['Writing', 'كتابة'], speaking: ['Speaking', 'محادثة'] };
  var ORDER = ['language', 'reading', 'listening', 'writing', 'speaking'];
  var CUES_AR = 'جاوب على النقط دي وانت بتتكلم';

  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'text') n.textContent = v;
      else if (k in n && k !== 'list' && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k === 'cls' ? 'class' : k, v);
    });
    [].concat(kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function ar(t, tag) { return h(tag || 'p', { cls: 'ar', lang: 'ar', text: t }); }
  function words(t) { t = String(t || '').trim(); return t ? t.split(/\s+/).length : 0; }
  function clock(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function day() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function profile() { try { return Number(localStorage.getItem('elu-profile')) || 1; } catch (e) { return 1; } }
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function write(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function shuffled(n, seed) {
    var a = []; for (var i = 0; i < n; i++) a.push(i);
    for (var j = n - 1; j > 0; j--) { seed = (seed * 16807) % 2147483647; var k = seed % (j + 1), t = a[j]; a[j] = a[k]; a[k] = t; }
    return a;
  }
  function hash(s) { var x = 7; for (var i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 2147483647; return x || 1; }

  /* ---- marking by the AI examiner ---- */
  function askExaminer(kind, task, text, level, extra) {
    var prompt = kind === 'speaking'
      ? 'SPOKEN answers, typed by speech-to-text: ignore punctuation, capitals and small mishearings. Judge vocabulary, grammar range and accuracy, and how fully the questions are answered. Questions: ' + task
      : task;
    var args = { profileId: profile(), prompt: prompt, text: text.slice(0, 2000), level: level, localDate: day(), exam: kind };
    Object.keys(extra || {}).forEach(function (k) { args[k] = extra[k]; });
    return fetch('./actions', { method: 'POST', body: JSON.stringify({ action: 'checkWriting', args: args }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var d = j && j.data;
        if (!d || typeof d.score !== 'number' || !(d.score >= 0 && d.score <= 10)) return null;
        var m = { score: d.score, feedback: d.feedback, feedbackAr: d.feedbackAr, corrected: d.corrected, tip: d.tip };
        if (typeof d.band === 'number' && d.band >= 0 && d.band <= 9) m.band = d.band;
        if (d.criteria) m.criteria = d.criteria;
        return m;
      })
      .catch(function () { return null; });
  }

  function markWriting(st) {
    var w = st.writing;
    if (!w || w.mark || w.skipped) return Promise.resolve();
    var task = byLevel(D.writing, w.level);
    return askExaminer('writing', task.q, w.text, w.level, { minWords: task.min }).then(function (m) { w.mark = m; });
  }
  function markSpeaking(st) {
    var s = st.speaking;
    if (!s || s.mark || s.skipped || !s.answers.length) return Promise.resolve();
    var task = byLevel(D.speaking, s.level);
    var said = s.answers.filter(function (a) { return a.text; });
    if (!said.length) return Promise.resolve();
    var sec = said.reduce(function (n, a) { return n + a.seconds; }, 0);
    var n = said.reduce(function (n, a) { return n + words(a.text); }, 0);
    s.wpm = sec ? Math.round(n / (sec / 60)) : 0;
    return askExaminer('speaking', said.map(function (a) { return task.parts[a.part].q; }).join(' | '),
      said.map(function (a) { return a.text; }).join('\n'), s.level, { wordsPerMinute: s.wpm }).then(function (m) { s.mark = m; });
  }
  function byLevel(list, l) { return list.filter(function (x) { return x.l === l; })[0]; }

  /* ---- result ---- */
  function abilities(st) {
    var out = { language: st.language.theta, reading: st.reading.theta, listening: st.listening.theta, writing: null, speaking: null };
    var w = st.writing, s = st.speaking;
    if (w && w.mark) out.writing = E.productive(w.mark, w.level, words(w.text), byLevel(D.writing, w.level).min);
    if (s && s.mark) {
      // About 55 words a minute is slow but steady; this checks the answers are long enough to judge.
      var task = byLevel(D.speaking, s.level);
      var wanted = task.parts.reduce(function (n, p) { return n + p.max * 0.45; }, 0);
      var said = s.answers.reduce(function (n, a) { return n + words(a.text); }, 0);
      out.speaking = E.productive(s.mark, s.level, said, wanted);
    }
    return out;
  }
  function sub(st, skill) {
    var a = st.language.answers.filter(function (x) { return x.s === skill; });
    return E.estimate(a.map(function (x) { return { b: x.b, c: x.c, ok: x.ok }; }), st.language.theta, 0.6).theta;
  }
  function buildResult(st) {
    var ab = abilities(st), all = E.overall(ab);
    var pct = function (t) { return Math.round(Math.max(3, Math.min(100, ((t + 0.5) / 5) * 100))); };
    var tally = function (list) { return { correct: list.filter(function (x) { return x.ok; }).length, total: list.length }; };
    var skills = {}, lv = {}, th = { grammar: sub(st, 'grammar'), vocab: sub(st, 'vocab'), reading: ab.reading, listening: ab.listening, speaking: ab.speaking };
    Object.keys(th).forEach(function (k) { if (th[k] !== null) { skills[k] = pct(th[k]); lv[k] = E.LEVELS[E.levelIndex(th[k])]; } });
    var counts = {
      grammar: tally(st.language.answers.filter(function (x) { return x.s === 'grammar'; })),
      vocab: tally(st.language.answers.filter(function (x) { return x.s === 'vocab'; })),
      reading: tally(st.reading.answers), listening: tally(st.listening.answers),
    };
    var total = st.language.answers.length + st.reading.answers.length + st.listening.answers.length + (ab.writing !== null ? 1 : 0) + (ab.speaking !== null ? st.speaking.answers.length : 0);
    return {
      version: 3, level: all.level, percent: pct(all.theta), totalQuestions: total, skills: skills, skillLevels: lv, counts: counts,
      confidence: all.provisional ? 'provisional' : all.near ? 'medium' : 'high', borderline: all.near,
      capReason: null, review: [], band: all.band, bands: all.bands, provisional: all.provisional, cap: all.cap,
    };
  }

  /* ---- screens ---- */
  function mount(root, props) {
    var KEY = 'elu-placement-v3-' + profile();
    var st = read(KEY);
    if (!st || st.v !== 3 || Date.now() - st.at > 3 * 864e5) st = null;
    var name = (st && st.name) || props.initialName || '';
    var live = null, timers = [], gone = false;
    root.className = 'elu';
    root.innerHTML = '';

    function save() { st.at = Date.now(); write(KEY, st); }
    function every(fn, ms) { var t = setInterval(fn, ms); timers.push(t); return t; }
    function quiet() {
      timers.forEach(clearInterval); timers = [];
      if (live) { live.cancel ? live.cancel() : live.stop(); live = null; }
      S.hush();
    }
    function show(kids) {
      quiet();
      root.innerHTML = '';
      root.appendChild(h('div', {}, kids));
      window.scrollTo(0, 0);
    }
    function head(section, share, right) {
      var at = ORDER.indexOf(section);
      return h('div', {}, [
        h('div', { cls: 'steps', role: 'progressbar', 'aria-label': 'Test progress', 'aria-valuenow': String(Math.round((at + share) / 5 * 100)), 'aria-valuemin': '0', 'aria-valuemax': '100' },
          ORDER.map(function (s, i) { return h('i', {}, h('b', { style: 'width:' + (i < at ? 100 : i === at ? Math.round(share * 100) : 0) + '%' })); })),
        h('div', { cls: 'top' }, [h('span', { text: (at + 1) + '/5 · ' + NAMES[section][0] + ' · ' + NAMES[section][1] }), right || h('span', {})]),
      ]);
    }

    function intro() {
      var input = h('input', { type: 'text', id: 'elu-name', value: name, maxlength: '40', autocomplete: 'given-name', placeholder: 'Your name' });
      input.addEventListener('input', function () { name = input.value; });
      show([
        h('div', { cls: 'hero' }, [
          h('h1', { text: 'Find your English level' }),
          h('p', { style: 'margin-top:8px', text: 'About 20 minutes: a short adaptive grammar and vocabulary check, one reading text, one recording, a short piece of writing and a short talk. You get a CEFR level and an estimated band.' }),
          ar('قراءة واستماع وكتابة وكلام، بنظام قريب من IELTS. في الآخر هتعرف مستواك ومعاه band تقديري.'),
        ]),
        h('div', { cls: 'card' }, ORDER.map(function (s, i) {
          var mins = ['3–4', '3', '3', '6–15', '4–6'][i];
          return h('p', { style: 'display:flex;gap:10px;padding:5px 0;font-weight:600' }, [h('span', { text: NAMES[s][0] }), h('span', { cls: 'dim', lang: 'ar', text: NAMES[s][1] }), h('span', { cls: 'dim', style: 'margin-inline-start:auto', text: mins + ' min' })]);
        })),
        h('div', { cls: 'note' }, [h('p', { text: 'Find a quiet place, turn the sound up, and allow the microphone when asked. Don’t use a dictionary.' }), ar('خليك في مكان هادي، علّي الصوت، واسمح للمايك. ومن غير قاموس عشان النتيجة تطلع حقيقية.')]),
        h('label', { 'for': 'elu-name', style: 'display:block;margin-top:18px;font-weight:700', text: 'Your name · اسمك' }), input,
        st ? h('button', { cls: 'btn', onclick: function () { st.name = name.trim(); save(); go(); } }, 'Continue my test · كمّل امتحانك') : null,
        h('button', { cls: st ? 'btn alt' : 'btn', onclick: function () {
          st = { v: 3, at: Date.now(), name: name.trim(), seed: Math.floor(Math.random() * 1e9) + 1, language: { answers: [], theta: 2 }, reading: { answers: [], used: [], theta: null }, listening: { answers: [], used: [], theta: null }, writing: null, speaking: null };
          save(); go();
        } }, st ? 'Start again · ابدأ من الأول' : 'Start the test · ابدأ الامتحان'),
        h('button', { cls: 'btn alt', onclick: function () { props.onSkip(name.trim()); } }, 'I’m a beginner — start at A1 · أنا مبتدئ'),
        h('p', { cls: 'dim', style: 'margin-top:14px', text: 'This is an estimate to choose your course. It is not an official IELTS result.' }), ar('ده تقدير عشان تختار الكورس المناسب، مش نتيجة IELTS رسمية.'),
      ]);
    }

    function go() {
      if (st.language.answers.length < LANG_ITEMS) return language();
      if (!st.reading.done) return section('reading');
      if (!st.listening.done) return section('listening');
      if (!st.writing) return writing();
      if (!st.speaking || !st.speaking.done) return speaking();
      return finish();
    }

    function options(q, id, pressed, pick) {
      var order = q.tf ? [0, 1, 2] : shuffled(q.o.length, hash(id + st.seed));
      var box = h('div', { cls: q.tf ? 'tf' : '', role: 'group', 'aria-label': 'Answers' });
      order.forEach(function (i) {
        box.appendChild(h('button', { cls: 'opt', type: 'button', 'aria-pressed': String(pressed === i), onclick: function (e) {
          [].forEach.call(box.children, function (b) { b.setAttribute('aria-pressed', 'false'); });
          e.currentTarget.setAttribute('aria-pressed', 'true');
          pick(i);
        } }, q.o[i]));
      });
      return box;
    }

    function language() {
      var L = st.language, n = L.answers.length, q = L.next && D.lang.filter(function (x) { return x.id === L.next; })[0];
      if (!q) {
        q = E.nextLanguage(D.lang, L.answers, L.theta, Math.random);
        L.next = q.id; save(); // reloading the page must not swap the question
      }
      var chosen = null;
      var next = h('button', { cls: 'btn', disabled: true, onclick: function () { commit(chosen); } }, 'Next · التالي');
      function commit(i) {
        L.answers.push({ id: q.id, s: q.s, b: E.LEVELS.indexOf(q.l), c: E.chance(q), ok: i === q.a, p: i });
        L.theta = E.estimate(L.answers).theta;
        L.next = null; save(); go();
      }
      show([
        head('language', n / LANG_ITEMS, h('span', { text: (n + 1) + ' / ' + LANG_ITEMS })),
        h('h2', { text: q.q }),
        options(q, q.id, null, function (i) { chosen = i; next.disabled = false; }),
        next,
        h('button', { cls: 'link', onclick: function () { commit(-1); } }, 'I don’t know · مش عارف'),
      ]);
    }

    function section(kind) {
      var X = st[kind], sets = D[kind];
      if (X.theta === null) X.theta = st.language.theta;
      var set = X.now && sets.filter(function (s) { return s.id === X.now; })[0];
      if (!set) { set = E.nextSet(sets, X.used, X.theta); X.now = set.id; X.picks = {}; X.plays = 0; save(); }
      var next = h('button', { cls: 'btn', onclick: function () {
        set.qs.forEach(function (q, i) { X.answers.push({ id: set.id, n: i, b: E.LEVELS.indexOf(set.l), c: E.chance(q), ok: X.picks[i] === q.a, p: X.picks[i] }); });
        X.used.push(set.id);
        var e = E.estimate(X.answers, st.language.theta, 0.9);
        X.theta = e.theta; X.now = null;
        // One set for everyone. A second only when the first is uncertain or
        // disagrees with the grammar/vocabulary estimate.
        var unsure = e.sd >= 0.75 || Math.abs(e.theta - st.language.theta) >= 1.0;
        if (X.used.length >= 2 || !unsure) X.done = true;
        save(); go();
      } }, 'Next · التالي');
      function check() { next.disabled = Object.keys(X.picks).length < set.qs.length; }
      var qs = set.qs.map(function (q, i) {
        return h('div', { cls: 'q' }, [h('p', { text: (i + 1) + '. ' + q.q }), options(q, set.id + i, X.picks[i], function (k) { X.picks[i] = k; save(); check(); })]);
      });
      check();
      var top = kind === 'reading'
        ? h('div', { cls: 'card passage', tabindex: '0', 'aria-label': 'Reading text' }, h('p', { text: set.text }))
        : player(set, X);
      show([
        head(kind, Math.min(0.95, (X.used.length + 0.4) / 1.9), h('span', { text: 'Text ' + (X.used.length + 1) })),
        h('h2', { text: set.title }),
        ar(kind === 'reading' ? 'اقرا النص وجاوب. Not given يعني النص ماقالش.' : 'اقرا الأسئلة الأول، وبعدين شغّل. التسجيل بيتسمع مرتين بس.'),
        top].concat(qs, next, h('p', { cls: 'dim', style: 'text-align:center;margin-top:8px', text: 'Answer every question to continue · جاوب على كل الأسئلة' })));
    }

    function player(set, X) {
      var label = h('p', { cls: 'dim', style: 'margin-top:10px;text-align:center', role: 'status' });
      var bar = h('b', {});
      var btn = h('button', { cls: 'btn navy', style: 'margin-top:0' });
      function paint(playing) {
        var left = 2 - X.plays;
        btn.textContent = playing ? 'Playing… · شغّال' : left === 2 ? '▶ Play · شغّل' : left === 1 ? '▶ Play again · مرة أخيرة' : 'No plays left · خلصت المرتين';
        btn.disabled = playing || left <= 0;
      }
      btn.addEventListener('click', function () {
        X.plays++; save(); paint(true);
        label.textContent = '';
        live = S.playFile(set.file);
        var a = live.el;
        var t = every(function () { if (a.duration) bar.style.width = (a.currentTime / a.duration * 100) + '%'; }, 200);
        live.done.then(function (full) { clearInterval(t); live = null; if (full) bar.style.width = '100%'; paint(false); }, function () {
          clearInterval(t); live = null;
          // The file did not load: use the voice service or the phone's voice, and do not count this play twice.
          label.textContent = 'The recording didn’t load, so another voice is reading it.';
          S.say(set.text).then(function () { paint(false); });
        });
      });
      paint(false);
      return h('div', { cls: 'card' }, [btn, h('div', { cls: 'meter' }, bar), label]);
    }

    function taskLevel() {
      var m = (st.language.theta + st.reading.theta * 1.5 + st.listening.theta * 1.5) / 4;
      return E.LEVELS[Math.max(0, Math.min(4, Math.round(m)))];
    }

    function writing() {
      var lvl = taskLevel(), task = byLevel(D.writing, lvl);
      st.draft = st.draft || { text: '', started: Date.now() };
      var ta = h('textarea', { id: 'elu-w', spellcheck: 'false', autocapitalize: 'sentences', autocomplete: 'off', placeholder: 'Write in English…' });
      ta.setAttribute('autocorrect', 'off');
      ta.value = st.draft.text;
      var count = h('span', {}), time = h('span', {});
      var send = h('button', { cls: 'btn' }, 'Send my writing · سلّم');
      function paint() { var n = words(ta.value); count.textContent = n + ' words · aim for ' + task.min + '–' + task.max; send.disabled = n < 10; }
      ta.addEventListener('input', function () { st.draft.text = ta.value; save(); paint(); });
      send.addEventListener('click', function () {
        if (words(ta.value) < task.min * 0.7 && !send.dataset.sure) {
          send.dataset.sure = '1'; send.textContent = 'It’s short — send anyway? · قصيرة، تسلّم برضه؟'; return;
        }
        done({ level: lvl, text: ta.value.trim(), mark: null });
      });
      function done(w) { st.writing = w; st.draft = null; save(); if (!w.skipped) markWriting(st).then(save); go(); }
      paint();
      show([
        head('writing', 0.4, time),
        h('h2', { text: 'Write' }),
        h('div', { cls: 'card' }, [h('p', { text: task.q }), ar(task.ar)]),
        h('label', { 'for': 'elu-w', style: 'display:block;margin:16px 0 6px;font-weight:700', text: 'Your answer · إجابتك' }), ta,
        h('p', { cls: 'dim', style: 'margin-top:6px' }, [count]),
        send,
        h('button', { cls: 'link', onclick: function () { done({ level: lvl, skipped: true }); } }, 'Skip writing · عدّي الكتابة'),
      ]);
      every(function () {
        var left = task.mins * 60 - (Date.now() - st.draft.started) / 1000;
        time.textContent = left > 0 ? clock(left) : 'Time’s up — finish your sentence';
      }, 500);
    }

    function speaking() {
      if (!st.speaking) st.speaking = { level: taskLevel(), answers: [] };
      var sp = st.speaking, task = byLevel(D.speaking, sp.level), i = sp.answers.length;
      function end() { sp.done = true; save(); go(); }
      if (sp.skipped || i >= task.parts.length) return end();
      if (!S.supported()) { sp.skipped = true; return end(); }
      var part = task.parts[i];
      var box = h('div', {});
      var titles = { 1: ['Part 1 · Short answer', 'رد في جملتين أو تلاتة'], 2: ['Part 2 · Talk about a topic', 'اتكلم لوحدك عن الموضوع'], 3: ['Part 3 · Discussion', 'قول رأيك واشرح السبب'] };
      show([
        head('speaking', i / task.parts.length, h('span', { text: (i + 1) + ' / ' + task.parts.length })),
        h('p', { cls: 'dim', text: titles[part.p][0] }),
        h('h2', { style: 'margin-top:4px', text: part.q }),
        ar(titles[part.p][1]),
        part.cues ? h('div', { cls: 'card' }, [ar(CUES_AR), h('ul', { style: 'margin:8px 0 0;padding-inline-start:20px' }, part.cues.map(function (c) { return h('li', { text: c }); }))]) : null,
        h('button', { cls: 'link', onclick: function () { S.say(part.q); } }, '🔊 Hear the question · اسمع السؤال'),
        box,
        h('button', { cls: 'link', onclick: function () { sp.skipped = true; end(); } }, 'I can’t speak now — skip speaking · مش هقدر أتكلم دلوقتي'),
      ]);
      ready();

      function ready(msg) {
        box.innerHTML = '';
        if (msg) box.appendChild(h('div', { cls: 'note bad', role: 'alert' }, [h('p', { text: msg[0] }), ar(msg[1])]));
        if (part.prep && !msg) {
          var left = part.prep, big = h('p', { cls: 'big', style: 'text-align:center;margin-top:16px', text: clock(left) });
          box.appendChild(big);
          box.appendChild(ar('وقت تحضير، فكّر في اللي هتقوله'));
          var t = every(function () { left--; big.textContent = clock(left); if (left <= 0) { clearInterval(t); big.textContent = 'Ready?'; } }, 1000);
        }
        box.appendChild(h('button', { cls: 'btn', onclick: record }, '🎙 Start speaking · ابدأ الكلام'));
        box.appendChild(h('p', { cls: 'dim', style: 'text-align:center;margin-top:8px', text: 'Up to ' + part.max + ' seconds' }));
      }
      function record() {
        timers.forEach(clearInterval); timers = [];
        box.innerHTML = '';
        var time = h('span', { cls: 'big', text: '0:00' }), lvl = h('b', {}), state = h('p', { cls: 'dim', role: 'status', text: 'Opening the microphone…' });
        var stop = h('button', { cls: 'btn stop', onclick: function () { stop.disabled = true; live && live.stop(); } }, '■ I’m done · خلصت');
        box.appendChild(h('div', { cls: 'card', style: 'text-align:center' }, [state, time, h('div', { cls: 'meter' }, lvl)]));
        box.appendChild(stop);
        live = S.listen({
          long: true, maxMs: part.max * 1000,
          onstate: function (s) {
            state.textContent = '';
            if (s === 'recording') { state.appendChild(h('span', { cls: 'rec' })); state.appendChild(document.createTextNode(' Recording — speak now · اتكلم')); }
            else { state.textContent = 'Saving your answer… · بنحفظ إجابتك'; stop.disabled = true; }
          },
          onlevel: function (l, s) { time.textContent = clock(s); lvl.style.width = (l === null ? Math.min(100, s / part.max * 100) : l * 100) + '%'; },
        });
        live.done.then(function (r) {
          live = null;
          if (gone || r.error === 'cancelled') return;
          if (r.error === 'service') { // nothing to mark without a transcript: be honest and move on
            sp.failed = true; sp.skipped = true;
            box.innerHTML = '';
            box.appendChild(h('div', { cls: 'note bad', role: 'alert' }, [h('p', { text: 'The speech service isn’t answering, so speaking can’t be marked now. The rest of your test still counts.' }), ar('خدمة الصوت مش بترد دلوقتي، فالكلام مش هيتصحح. باقي الامتحان محسوب عادي.')]));
            box.appendChild(h('button', { cls: 'btn', onclick: end }, 'See my result · شوف النتيجة'));
            box.appendChild(h('button', { cls: 'btn alt', onclick: function () { sp.failed = sp.skipped = false; ready([' ', 'جرّب تاني']); } }, 'Try again · جرّب تاني'));
            return;
          }
          if (r.error) { sp.failed = r.error === 'switch' || sp.failed; return ready(S.why(r.error)); }
          sp.failed = false;
          box.innerHTML = '';
          var said = words(r.text);
          box.appendChild(h('div', { cls: 'card' }, [h('p', { cls: 'dim', text: 'What we heard · اللي سمعناه' }), h('p', { style: 'margin-top:4px', text: '“' + r.text + '”' })]));
          if (said < 8) box.appendChild(ar('الإجابة قصيرة، لو تقدر تقول أكتر سجّل تاني.'));
          box.appendChild(h('button', { cls: 'btn', onclick: function () { sp.answers.push({ part: i, text: r.text, seconds: Math.round(r.seconds) }); save(); go(); } }, 'Next · التالي'));
          if (!sp.retried) box.appendChild(h('button', { cls: 'btn alt', onclick: function () { sp.retried = true; save(); record(); } }, 'Record again (once in the test) · سجّل تاني، مرة واحدة'));
        });
      }
    }

    function finish() {
      show([h('div', { style: 'text-align:center;padding-top:90px', role: 'status' }, [h('div', { cls: 'big', text: '…' }), h('h2', { style: 'margin-top:16px', text: 'Marking your test' }), h('p', { cls: 'ar', style: 'text-align:center', lang: 'ar', text: 'بنصحح الكتابة والكلام، ممكن ياخد نص دقيقة' })])]);
      markWriting(st).then(function () { save(); return markSpeaking(st); }).then(function () { save(); if (!gone) result(); });
    }

    function result() {
      var r = buildResult(st);
      var B = function (k) { return r.bands[k] === undefined ? null : r.bands[k].toFixed(1); };
      function why(k) {
        var x = st[k];
        if (x.failed) return 'speech service was down · خدمة الصوت كانت واقفة';
        return x.skipped ? 'you skipped it · إنت عدّيتها' : 'examiner didn’t answer · المصحح ماردش';
      }
      var rows = ['listening', 'reading', 'writing', 'speaking'].map(function (k) {
        return h('div', {}, [
          h('div', { cls: 'skill' }, [h('span', { text: NAMES[k][0] + ' · ' + NAMES[k][1] }), h('span', { cls: 'bar' }, h('b', { style: 'width:' + (B(k) ? r.bands[k] / 9 * 100 : 0) + '%' })), h('em', { text: B(k) || '—' })]),
          B(k) ? null : h('p', { cls: 'dim', text: 'Not marked: ' + why(k) }),
        ]);
      });
      function feedback(title, m, wpm) {
        if (!m) return null;
        var c = m.criteria && Object.keys(m.criteria).filter(function (k) { return typeof m.criteria[k] === 'number'; }).map(function (k) { return k + ' ' + E.half(m.criteria[k]).toFixed(1); }).join(' · ');
        return h('div', { cls: 'card' }, [h('p', { cls: 'd', style: 'font-weight:800;font-size:18px', text: title }), c ? h('p', { cls: 'dim', text: c }) : null, m.feedback ? h('p', { style: 'margin-top:6px', text: m.feedback }) : null, m.feedbackAr ? ar(m.feedbackAr) : null,
          m.tip ? h('p', { cls: 'note', text: '💡 ' + m.tip }) : null, wpm ? h('p', { cls: 'dim', style: 'margin-top:8px', text: 'Speed: about ' + wpm + ' words a minute. Pronunciation isn’t scored.' }) : null,
          m.corrected ? h('details', {}, [h('summary', { text: 'Corrected version · النسخة المصححة' }), h('p', { style: 'white-space:pre-line', text: m.corrected })]) : null]);
      }
      var wrong = st.language.answers.filter(function (a) { return !a.ok; }).map(function (a) { return { q: D.lang.filter(function (x) { return x.id === a.id; })[0], p: a.p }; });
      ['reading', 'listening'].forEach(function (k) { st[k].answers.forEach(function (a) { if (!a.ok) wrong.push({ q: D[k].filter(function (x) { return x.id === a.id; })[0].qs[a.n], p: a.p, k: k }); }); });
      var unmarked = ['writing', 'speaking'].some(function (k) { var x = st[k]; return !x.skipped && !x.mark && (k === 'writing' || x.answers.length); });

      show([
        h('div', { cls: 'hero', style: 'text-align:center' }, [
          h('p', { cls: 'dim', text: (st.name ? st.name + ', your level is' : 'Your level is') }),
          h('p', { cls: 'd', style: 'font-size:76px;font-weight:800;line-height:1', text: r.level }),
          h('p', { cls: 'd', style: 'font-size:20px;font-weight:700;margin-top:4px', text: 'Estimated IELTS band ' + r.band.toFixed(1) }),
          r.near || r.borderline ? h('p', { cls: 'dim', text: 'Close to the line between ' + r.borderline.replace('–', ' and ') }) : null,
          h('p', { cls: 'ar', style: 'text-align:center', lang: 'ar', text: 'تقدير للمذاكرة، مش شهادة رسمية' }),
        ]),
        r.provisional ? h('div', { cls: 'note', role: 'status' }, [h('p', { text: 'Provisional: this level uses only the skills that were marked.' }), ar('نتيجة مبدئية، محسوبة من المهارات اللي اتصححت بس.')]) : null,
        r.cap ? h('div', { cls: 'note' }, [h('p', { text: 'Your skills came out higher than your grammar and vocabulary, so the course starts one step lower to close the gap.' }), ar('مهاراتك أعلى من قواعدك وكلماتك، فهتبدأ أقل بدرجة عشان تسد الفجوة.')]) : null,
        h('h3', { text: 'Your bands · درجاتك' }), h('div', {}, rows),
        h('p', { cls: 'dim', style: 'margin-top:12px', text: 'Grammar ' + r.skillLevels.grammar + ' (' + r.counts.grammar.correct + '/' + r.counts.grammar.total + ') · Vocabulary ' + r.skillLevels.vocab + ' (' + r.counts.vocab.correct + '/' + r.counts.vocab.total + '). Questions got harder as you did well, so half right can still be a good level.' }),
        unmarked ? h('button', { cls: 'btn alt', onclick: finish }, 'Try marking again · جرّب التصحيح تاني') : null,
        feedback('Writing · الكتابة', st.writing.mark), feedback('Speaking · الكلام', st.speaking.mark, st.speaking.wpm),
        wrong.length ? h('details', { cls: 'card' }, [h('summary', { text: 'Review ' + wrong.length + ' missed questions · راجع اللي غلطت فيه' })].concat(wrong.map(function (w) {
          return h('div', { style: 'padding:10px 0;border-top:1px solid var(--border)' }, [h('p', { style: 'font-weight:700', text: w.q.q }), w.p >= 0 ? h('p', { cls: 'dim', text: 'You: ' + w.q.o[w.p] }) : null, h('p', { text: '✓ ' + w.q.o[w.q.a] }), h('p', { cls: 'dim', text: w.q.why }), ar(w.q.ar)]);
        }))) : null,
        h('button', { cls: 'btn', onclick: function () {
          if (unmarked) write('elu-placement-pending', { profile: profile(), st: st }); else write('elu-placement-pending', null);
          write(KEY, null);
          props.onFinish(r, st.name);
        } }, 'Start my ' + r.level + ' course · ابدأ الكورس'),
      ]);
    }

    intro();
    return function () { gone = true; quiet(); };
  }

  /* If the examiner was down during the test, mark the saved answers later. */
  function catchUp() {
    var p = read('elu-placement-pending');
    if (!p || !p.st || p.profile !== profile()) return;
    markWriting(p.st).then(function () { return markSpeaking(p.st); }).then(function () {
      var missing = ['writing', 'speaking'].some(function (k) { var x = p.st[k]; return !x.skipped && !x.mark && (k === 'writing' || x.answers.length); });
      if (missing) return;
      var db = read('elu-state-v1'), d = db && db.data && db.data[p.profile];
      write('elu-placement-pending', null);
      if (!d || !d.placement || d.placement.version !== 3) return;
      var r = buildResult(p.st);
      var bar = h('div', { cls: 'elu', style: 'position:fixed;left:10px;right:10px;top:calc(8px + env(safe-area-inset-top,0px));z-index:9999;padding:0' }, h('div', { cls: 'card', role: 'status', style: 'box-shadow:0 8px 28px rgba(0,0,0,.3);margin:0' }, [
        h('p', { style: 'font-weight:700', text: 'Your writing and speaking are marked: ' + r.level + ', band ' + r.band.toFixed(1) }), ar('الكتابة والكلام اتصححوا، ودي نتيجتك الكاملة.'),
        h('button', { cls: 'btn', onclick: function () {
          db = read('elu-state-v1'); d = db.data[p.profile];
          ['level', 'percent', 'skills', 'skillLevels', 'counts', 'totalQuestions', 'confidence', 'borderline', 'band', 'bands'].forEach(function (k) { d.placement[k] = r[k]; });
          d.level = r.level;
          db.profiles.forEach(function (x) { if (x.id === p.profile) x.level = r.level; });
          write('elu-state-v1', db); location.reload();
        } }, 'Update my level · حدّث مستوايا'),
        h('button', { cls: 'link', onclick: function () { bar.remove(); } }, 'Keep my current level · سيبه زي ما هو'),
      ]));
      document.body.appendChild(bar);
    });
  }

  window.EluPlacement = { mount: mount, buildResult: buildResult };
  window.EluUI = { h: h, ar: ar, words: words, clock: clock, read: read, write: write, profile: profile, day: day };
  window.addEventListener('load', function () { setTimeout(catchUp, 2500); });
})();
