/* The live conversation coach: scenes by level, IELTS speaking, hands-free talk,
 * a mistake notebook that follows the learner, and a report after every talk.
 *   EluCoach.mount(element, { level, name }) */
(function () {
  var U = window.EluUI, S = window.EluSpeech, h = U.h, ar = U.ar;
  var LV = ['A1', 'A2', 'B1', 'B2', 'C1'];
  var STYLE = {
    A1: 'Use very short, simple sentences (max 10 words) and present tense. One easy question at a time.',
    A2: 'Use simple sentences (max 14 words), common words. One question at a time.',
    B1: 'Use clear everyday English, 1-2 sentences. Ask for reasons and examples.',
    B2: 'Use natural English, 2 sentences. Challenge the learner to explain, compare and justify.',
    C1: 'Use rich, natural English with idioms. Probe assumptions and ask for nuance.',
  };
  var LIMIT = 12; // learner turns before the talk wraps itself up

  function key(k) { return 'elu-coach-' + k + '-' + U.profile(); }

  /* Free plan: one AI-checked talk per student per day. Everything else (the scenes,
     the questions, the mistake notebook, the report) keeps working without the AI.
     The paid voice is never used here at all - the coach speaks with the phone voice. */
  var AI_PER_DAY = 1;
  function qkey() { return 'elu-ai-used-' + U.profile() + '-' + U.day(); }
  function aiUsed() { return Number(U.read(qkey()) || 0) || 0; }
  function aiLeft() { return Math.max(0, AI_PER_DAY - aiUsed()); }
  function useAI() { U.write(qkey(), aiUsed() + 1); }
  function norm(t) { return String(t || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim(); }

  function book() { return U.read(key('mistakes')) || []; }
  function remember(said, better, why) {
    var b = book(), n = norm(better), hit = b.filter(function (m) { return norm(m.better) === n; })[0];
    if (hit) { hit.n++; hit.at = U.day(); hit.ok = 0; } else b.unshift({ said: said, better: better, why: why || '', n: 1, at: U.day(), ok: 0 });
    U.write(key('mistakes'), b.slice(0, 60));
  }

  function prompt(scene, level, turn, goalsText) {
    var past = book().filter(function (m) { return m.ok < 2; }).slice(0, 3).map(function (m) { return '"' + m.better + '"'; });
    return scene.t + '. ROLE-PLAY: you are ' + scene.role + '. Stay in this role and react to what the learner actually said before asking ONE new question. Never repeat a question. ' +
      STYLE[level] + ' Learner goals: ' + goalsText + '. Correct only real grammar or word-choice mistakes, not punctuation or capitals; if the sentence is right, leave the correction empty. ' +
      (past.length ? 'The learner recently got these wrong, so give a natural chance to use them: ' + past.join('; ') + '. ' : '') +
      (turn >= LIMIT - 1 ? 'This is the last turn: close the conversation warmly with no question.' : '');
  }

  function ask(scene, level, history, message, turn) {
    return fetch('./actions', { method: 'POST', body: JSON.stringify({ action: 'coachReply', args: {
      profileId: U.profile(), level: level, scenario: prompt(scene, level, turn, scene.goals.join('; ')), sceneId: scene.id,
      history: history.slice(-10), message: message.slice(0, 1500), localDate: U.day() } }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && j.data && j.data.reply ? j.data : null; })
      .catch(function () { return null; });
  }

  /* Word-by-word check for "say it again" practice. */
  function compare(want, got) {
    var w = norm(want).split(' '), g = norm(got).split(' '), t = [], i, j;
    for (i = 0; i <= w.length; i++) { t[i] = [0]; for (j = 1; j <= g.length; j++) t[i][j] = i === 0 ? 0 : w[i - 1] === g[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1]); }
    var hit = []; i = w.length; j = g.length;
    while (i && j) { if (w[i - 1] === g[j - 1]) { hit[i - 1] = true; i--; j--; } else if (t[i - 1][j] >= t[i][j - 1]) i--; else j--; }
    return { score: w.length ? Math.round(t[w.length][g.length] / w.length * 100) : 0, words: w.map(function (x, k) { return { w: x, ok: !!hit[k] }; }) };
  }

  function mount(root, props) {
    var level = LV.indexOf(props.level) >= 0 ? props.level : 'A1';
    var pref = U.read(key('pref')) || { voice: true, hands: false, arabic: true };
    var live = null, gone = false, run = 0;
    root.className = 'elu'; root.innerHTML = '';
    function stopAll() { run++; if (live) { live.cancel(); live = null; } S.hush(); }
    function show(kids) { stopAll(); root.innerHTML = ''; root.appendChild(h('div', {}, kids)); }
    function savePref() { U.write(key('pref'), pref); }

    /* ---- choose ---- */
    function menu(tab) {
      tab = tab || 'talk';
      var mine = book();
      var chips = h('div', { cls: 'chips' }, [['talk', 'Conversations · محادثات'], ['ielts', 'IELTS Speaking'], ['book', 'My mistakes · أخطائي' + (mine.length ? ' (' + mine.length + ')' : '')]].map(function (c) {
        return h('button', { cls: 'chip', type: 'button', 'aria-pressed': String(tab === c[0]), onclick: function () { menu(c[0]); } }, c[1]);
      }));
      var body;
      if (tab === 'book') body = notebook(mine);
      else {
        var list = window.ELU_SCENES.filter(function (s) { return tab === 'ielts' ? s.ielts : !s.ielts; });
        var fit = function (s) { return LV.indexOf(s.min) <= LV.indexOf(level); };
        list = list.filter(fit).reverse().concat(list.filter(function (s) { return !fit(s); }));
        body = list.map(function (s) {
          return h('button', { cls: 'scene', type: 'button', onclick: function () { brief(s); } }, [h('span', { 'aria-hidden': 'true', text: s.icon }), h('span', {}, [h('b', { text: s.t }), h('span', { cls: 'dim', lang: 'ar', dir: 'rtl', text: s.a })]), h('span', { cls: 'tag', text: s.min + '+' + (fit(s) ? '' : ' · challenge') })]);
        });
      }
      show([h('h1', { text: 'Conversation Coach' }), ar('اتكلم مع المدرب بصوتك، يصححلك، ويفتكر أخطاءك للمرة الجاية'), chips].concat(body));
    }

    function notebook(list) {
      if (!list.length) return [h('div', { cls: 'card' }, [h('p', { text: 'No mistakes saved yet. Have a conversation, and every correction will be kept here to practise.' }), ar('لسه مفيش أخطاء محفوظة. اعمل محادثة وكل تصحيح هيتحفظ هنا.')])];
      return [ar('قول الجملة الصح بصوتك. لما تقولها صح مرتين بتخرج من القايمة.')].concat(list.slice(0, 15).map(function (m) { return drill(m); }));
    }

    function drill(m) {
      var out = h('div', { role: 'status' });
      var card = h('div', { cls: 'card' }, [
        m.said ? h('p', { cls: 'dim' }, [h('s', { text: m.said })]) : null, h('p', { style: 'font-weight:700;font-size:17px', text: m.better }), m.why ? ar(m.why) : null, out,
        h('div', { cls: 'row' }, [
          h('button', { cls: 'link', onclick: function () { S.say(m.better); } }, '🔊 Listen · اسمع'),
          S.supported() ? h('button', { cls: 'link', onclick: function (e) {
            var b = e.currentTarget;
            if (live) { live.stop(); return; }
            b.textContent = '■ Stop · خلصت';
            live = S.listen({ maxMs: 12000 });
            live.done.then(function (r) {
              live = null; b.textContent = '🎙 Say it · قولها'; out.innerHTML = '';
              if (gone || r.error === 'cancelled') return;
              if (r.error) { out.appendChild(ar(S.why(r.error)[1])); return; }
              var c = compare(m.better, r.text);
              out.appendChild(h('p', { style: 'margin-top:8px' }, c.words.map(function (x) { return h('span', {}, [h('mark', { cls: x.ok ? '' : 'no', text: x.w }), ' ']); })));
              out.appendChild(ar(c.score >= 85 ? 'ممتاز! ' + c.score + '٪' : 'جرّب تاني، ركز على الكلمات الحمرا (' + c.score + '٪)'));
              if (c.score >= 85) {
                var all = book(); all.forEach(function (x) { if (x.better === m.better) x.ok++; });
                U.write(key('mistakes'), all.filter(function (x) { return x.ok < 2; }));
              }
            });
          } }, '🎙 Say it · قولها') : null,
        ]),
      ]);
      return card;
    }

    /* ---- before the talk ---- */
    function brief(s) {
      var card = s.cards && s.cards[Math.floor(Math.random() * s.cards.length)];
      function toggle(k, en, a) {
        var b = h('button', { cls: 'chip', type: 'button', 'aria-pressed': String(!!pref[k]), onclick: function () { pref[k] = !pref[k]; savePref(); b.setAttribute('aria-pressed', String(pref[k])); } }, en + ' · ' + a);
        return b;
      }
      show([
        h('button', { cls: 'link', onclick: function () { menu(s.ielts ? 'ielts' : 'talk'); } }, '‹ Back · رجوع'),
        h('h1', { text: s.icon + ' ' + s.t }), ar(s.a),
        card ? h('div', { cls: 'card' }, [h('p', { style: 'font-weight:700', text: card.q }), h('p', { cls: 'dim', style: 'margin-top:6px', text: 'You should say:' }), h('ul', { style: 'margin:4px 0 0;padding-inline-start:20px' }, card.c.map(function (x) { return h('li', { text: x }); }))]) : null,
        h('div', { cls: 'card' }, [h('p', { cls: 'd', style: 'font-weight:700', text: 'Try to · حاول' })].concat(s.goals.map(function (g) { return h('p', { style: 'margin-top:6px', text: '◦ ' + g }); }))),
        h('div', { cls: 'chips', style: 'flex-wrap:wrap' }, [toggle('voice', 'Coach voice', 'صوت المدرب'), S.supported() && !s.cards ? toggle('hands', 'Hands-free', 'المايك يفتح لوحده') : null, toggle('arabic', 'Arabic help', 'ترجمة')]),
        h('button', { cls: 'btn', onclick: function () { talk(s, card); } }, 'Start · ابدأ'),
      ]);
    }

    /* ---- the talk ---- */
    function talk(s, card) {
      var hist = [], turns = [], fixes = [], ups = [], busy = false, offline = 0, step = 0, started = Date.now(), suggested = '';
      var aiOn = aiLeft() > 0, counted = false;
      var log = h('div', { 'aria-live': 'polite' });
      var help = h('div', {}), status = h('p', { cls: 'dim', role: 'status', style: 'min-height:21px;text-align:center' });
      var input = h('input', { type: 'text', 'aria-label': 'Your reply in English', placeholder: 'Type in English…', maxlength: '600', autocomplete: 'off', enterkeyhint: 'send' });
      var send = h('button', { cls: 'send', type: 'submit', 'aria-label': 'Send reply', text: '➤' });
      var mic = S.supported() ? h('button', { cls: 'mic', type: 'button', 'aria-label': 'Speak your reply', text: '🎙', onclick: function () { live ? live.stop() : listen(); } }) : null;
      var form = h('form', { cls: 'row', style: 'flex:1', onsubmit: function (e) { e.preventDefault(); reply(input.value, 0); } }, [input, send]);
      show([
        h('div', { cls: 'row', style: 'justify-content:space-between' }, [h('p', { cls: 'd', style: 'font-weight:800;font-size:19px', text: s.icon + ' ' + s.t }), h('button', { cls: 'link', onclick: function () { turns.length ? report() : menu(s.ielts ? 'ielts' : 'talk'); } }, 'Finish · إنهاء')]),
        card ? h('details', { cls: 'card' }, [h('summary', { text: card.q }), h('ul', { style: 'margin:0;padding-inline-start:20px' }, card.c.map(function (x) { return h('li', { text: x }); }))]) : null,
        !aiOn ? h('div', { cls: 'note', role: 'status' }, [h('p', { text: 'Your AI-checked talk for today is used. This talk still runs - the coach asks the questions and your answers are saved - but there is no AI correction until tomorrow.' }), ar('حصتك المجانية من المدرب الذكي خلصت النهاردة. المحادثة شغالة والأسئلة بتتغير، لكن مفيش تصحيح من الـAI لحد بكرة.')]) : null,
        log, help, h('div', { cls: 'dock' }, [status, h('div', { cls: 'row' }, [mic, form])]),
      ]);
      var me = run;
      function active() { return !gone && me === run; }
      function down() { if (log.children.length > 1) requestAnimationFrame(function () { window.scrollTo(0, document.documentElement.scrollHeight); }); }
      function bubble(text, a) {
        var arabic = a && h('p', { cls: 'ar', lang: 'ar', text: a, style: pref.arabic ? '' : 'display:none' });
        log.appendChild(h('div', { cls: 'msg c' }, [h('p', { text: text }), arabic, h('div', { cls: 'acts' }, [
          h('button', { cls: 'link', onclick: function () { S.say(text); } }, '🔊 Again'), h('button', { cls: 'link', onclick: function () { S.say(text, { rate: 0.75 }); } }, '🐢 Slow'),
          arabic && !pref.arabic ? h('button', { cls: 'link', lang: 'ar', onclick: function (e) { arabic.style.display = ''; e.currentTarget.remove(); } }, 'ترجمة') : null])]));
        down();
      }
      function coach(text, a) {
        hist.push({ role: 'coach', text: text });
        bubble(text, a);
        if (!pref.voice) return;
        S.say(text).then(function () { if (active() && pref.hands && !busy && !live && !card && turns.length < LIMIT && !document.hidden) listen(); });
      }
      function listen() {
        if (busy) return;
        var long = !!(card && !turns.length);
        mic.textContent = '■'; mic.classList.add('on'); mic.setAttribute('aria-label', 'Stop and send');
        status.textContent = 'Opening the microphone…';
        live = S.listen({ long: long, maxMs: long ? 120000 : 30000,
          onstate: function (x) { status.textContent = x === 'recording' ? 'Listening… tap ■ when you finish · دوس ■ لما تخلص' : 'Writing what you said… · بنكتب كلامك'; },
          oninterim: function (t) { input.value = t; },
          onlevel: function (l, sec) { if (long) status.textContent = 'Speaking ' + U.clock(sec) + ' / 2:00 · tap ■ when you finish'; } });
        live.done.then(function (r) {
          live = null; if (!active()) return;
          mic.textContent = '🎙'; mic.classList.remove('on'); mic.setAttribute('aria-label', 'Speak your reply');
          status.textContent = '';
          if (r.error === 'cancelled') return;
          if (r.error) { input.value = ''; var w = S.why(r.error); help.innerHTML = ''; help.appendChild(h('div', { cls: 'note bad', role: 'alert' }, [h('p', { text: w[0] }), ar(w[1])])); return; }
          reply(r.text, r.seconds);
        });
      }
      function reply(text, seconds) {
        text = String(text || '').trim();
        if (!text || busy) return;
        if (live) { live.cancel(); }
        S.hush();
        if (!/[A-Za-z]/.test(text)) { help.innerHTML = ''; help.appendChild(ar('جرّب تقولها بالإنجليزي، حتى لو كلمتين. دوس 💡 لو محتاج مساعدة.')); hint(); return; }
        input.value = ''; help.innerHTML = '';
        busy = true; send.disabled = true;
        log.appendChild(h('div', { cls: 'msg me', text: text })); down();
        turns.push({ text: text, seconds: seconds || 0 });
        var before = hist.slice();
        hist.push({ role: 'learner', text: text });
        if (!aiOn) { busy = false; send.disabled = false; status.textContent = ''; return scripted('quota'); }
        status.textContent = 'Coach is thinking… · المدرب بيفكر';
        ask(s, level, before, text, turns.length).then(function (d) {
          if (!active()) return;
          busy = false; send.disabled = false; status.textContent = '';
          if (!d) return scripted();
          if (!counted) { counted = true; useAI(); aiOn = aiLeft() > 0; }
          offline = 0;
          var better = String(d.correction || '').trim();
          if (better && norm(better) !== norm(text)) {
            fixes.push({ said: text, better: better, why: d.correctionAr });
            remember(text, better, d.correctionAr);
            log.appendChild(h('div', { cls: 'fix' }, [h('p', {}, [h('b', { text: '✏️ Say: ' }), better]), d.correctionAr ? ar(d.correctionAr) : null]));
          }
          var up = String(d.natural || '').trim();
          if (up && norm(up) !== norm(text) && norm(up) !== norm(better)) { ups.push(up); log.appendChild(h('div', { cls: 'fix up' }, [h('b', { text: '✨ More natural: ' }), up])); }
          suggested = d.suggested || '';
          step++;
          coach(d.reply, d.replyAr);
          after();
        });
      }
      /* The AI is not answering: keep the learner talking with prepared questions, and say so. */
      function scripted(reason) {
        if (reason === 'quota' && !offline) log.appendChild(h('div', { cls: 'note', role: 'status' }, [h('p', { text: 'Practice mode: the AI correction for today is used up, so I keep asking the questions and you keep answering. Tomorrow it checks your English again.' }), ar('وضع التدريب: تصحيح الـAI خلص النهاردة، فمش هصحح. هفضل أسأل وانت تجاوب، وبكرة يرجع يصحح.')]));
        else if (!offline) log.appendChild(h('div', { cls: 'note bad', role: 'status' }, [h('p', { text: 'The AI coach isn’t answering right now, so I can’t correct you. Keep practising with these questions — I’ll reconnect when it’s back.' }), ar('المدرب الذكي مش بيرد دلوقتي، فمفيش تصحيح. كمّل على الأسئلة دي وهيرجع لوحده أول ما يشتغل.')]));
        offline++; step++; suggested = '';
        var q = s.qs[step];
        if (q) { coach(q); after(); } else report();
      }
      function after() {
        help.innerHTML = '';
        if (turns.length >= LIMIT) { help.appendChild(h('button', { cls: 'btn', onclick: report }, 'See my report · شوف تقريرك')); return; }
        help.appendChild(h('button', { cls: 'link', onclick: hint }, '💡 Help me answer · ساعدني'));
        down();
      }
      function hint() {
        var starters = { A1: ['I like…', 'I have…', 'Yes, because…'], A2: ['I usually…', 'Last week I…', 'I’d like to…, because…'], B1: ['In my experience,…', 'The main reason is that…', 'For example,…'], B2: ['It depends on…', 'I’d argue that…, whereas…', 'One drawback is…'], C1: ['To a certain extent,…', 'What matters here is…', 'That said,…'] }[level];
        help.innerHTML = '';
        help.appendChild(h('div', { cls: 'card' }, [suggested ? h('p', {}, [h('span', { cls: 'dim', text: 'You could say: ' }), suggested]) : null, h('div', { cls: 'chips', style: 'flex-wrap:wrap' }, starters.map(function (t) { return h('button', { cls: 'chip', type: 'button', onclick: function () { input.value = t.replace('…', ' ').replace(/…/g, '').replace(/\s+$/, ' '); input.focus(); } }, t); }))]));
        down();
      }

      function report() {
        var n = turns.reduce(function (a, t) { return a + U.words(t.text); }, 0);
        var spoken = turns.filter(function (t) { return t.seconds > 1; });
        var sec = spoken.reduce(function (a, t) { return a + t.seconds; }, 0);
        var wpm = sec > 5 ? Math.round(spoken.reduce(function (a, t) { return a + U.words(t.text); }, 0) / sec * 60) : null;
        var uniq = {}; turns.forEach(function (t) { norm(t.text).split(' ').forEach(function (w) { uniq[w] = 1; }); });
        var sessions = U.read(key('log')) || [], last = sessions[sessions.length - 1];
        var avg = Math.round(n / turns.length * 10) / 10;
        sessions.push({ at: U.day(), scene: s.id, turns: turns.length, words: n, avg: avg, fixes: fixes.length, checked: !offline });
        U.write(key('log'), sessions.slice(-40));
        var clear = turns.length - fixes.length;
        var tip = avg < 6 ? ['Your answers are short. Next time add “because…” or “for example…” to every answer.', 'إجاباتك قصيرة. المرة الجاية زوّد because أو for example في كل رد.']
          : fixes.length > turns.length / 2 ? ['Slow down a little and use shorter sentences. Accuracy first, speed later.', 'هدّي شوية وقول جمل أقصر. الدقة الأول والسرعة بعدين.']
          : ['Good flow. Next time try a harder scene, or use one new expression in each answer.', 'ماشي كويس. المرة الجاية جرّب موقف أصعب أو استخدم تعبير جديد في كل رد.'];
        show([
          h('h1', { text: 'Your report · تقريرك' }),
          h('div', { cls: 'stats' }, [[turns.length, 'answers · ردود'], [avg, 'words each · كلمة للرد'], [wpm || Object.keys(uniq).length, wpm ? 'words/min · سرعة' : 'different words']].map(function (x) { return h('div', {}, [h('b', { text: String(x[0]) }), x[1]]); })),
          last && last.avg ? h('p', { cls: 'dim', style: 'margin-top:10px', text: 'Last time: ' + last.avg + ' words per answer.' }) : null,
          offline ? h('div', { cls: 'note' }, [h('p', { text: 'The AI was offline for part of this talk, so some answers weren’t checked.' }), ar('المدرب كان مش متصل جزء من المحادثة، ففي ردود ماتصححتش.')])
            : h('p', { style: 'margin-top:14px;font-weight:700', text: clear + ' of ' + turns.length + ' answers needed no correction.' }),
          h('div', { cls: 'note good' }, [h('p', { text: tip[0] }), ar(tip[1])]),
          fixes.length ? h('h3', { text: 'Say these again · قولهم تاني صح' }) : null,
        ].concat(fixes.slice(0, 6).map(function (f) { return drill({ said: f.said, better: f.better, why: f.why, ok: 0 }); }),
          ups.length ? [h('h3', { text: 'More natural ways · تعبيرات طبيعية أكتر' })].concat(ups.slice(0, 5).map(function (u) { return h('div', { cls: 'fix up', text: u }); })) : [],
          [h('button', { cls: 'btn', onclick: function () { brief(s); } }, 'Talk again · محادثة تانية'), h('button', { cls: 'btn alt', onclick: function () { menu(s.ielts ? 'ielts' : 'talk'); } }, 'Choose another scene · موقف تاني')]));
        window.scrollTo(0, 0);
      }

      if (card) {
        coach('Here is your topic: ' + card.q + ' Take a minute to think, then tap the microphone and speak for one to two minutes.', 'ده موضوعك. فكّر دقيقة، وبعدين دوس على المايك واتكلم دقيقة لدقيقتين.');
      } else coach(s.qs[0], s.oa);
      after();
    }

    menu();
    return function () { gone = true; stopAll(); };
  }

  window.EluCoach = { mount: mount, compare: compare };
})();
