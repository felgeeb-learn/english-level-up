/* English Level Up — offline progress engine.
 *
 * The original app talked to a hosted backend for every action (state, lessons,
 * words, placement, profiles). This file keeps that same action contract but
 * stores everything in this browser's localStorage, so the app runs as a plain
 * static site with no server and no account.
 *
 * AI actions (read units, coach replies, writing feedback) have no engine here
 * yet, so they answer exactly the way the original backend answered when it had
 * no AI available: a 403 with the same shape the app already handles.
 */
(function () {
  var LS_KEY = 'elu-state-v1';
  var AI_UNAVAILABLE = {
    error: 'AI help is not connected on this copy yet.',
    code: 'ai_not_connected',
  };

  function today() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }
  function dayShift(iso, n) {
    var d = new Date(iso + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }
  function emptyProgress() {
    return {
      placement: null,
      level: null,
      xp: 0,
      streak: 0,
      lastActive: null,
      lessons: [],
      savedWords: [],
      writing: [],
      lastPosition: null,
      read: { completed: [], tracking: [] },
      plan: {},
      activity: {},
      nextWord: 1,
    };
  }
  function load() {
    var db = null;
    try {
      db = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    } catch (e) {
      db = null;
    }
    if (!db || typeof db !== 'object') db = { nextProfile: 1, profiles: [], data: {} };
    if (!db.profiles) db.profiles = [];
    if (!db.data) db.data = {};
    if (!db.nextProfile) db.nextProfile = 1;
    return db;
  }
  function store(db) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(db));
    } catch (e) {
      /* storage full or blocked — the app keeps working for this session */
    }
  }
  function ensure(db, id) {
    id = Number(id) || 1;
    var p = db.profiles.filter(function (x) {
      return x.id === id;
    })[0];
    if (!p) {
      p = { id: id, name: '', level: null, xp: 0 };
      db.profiles.push(p);
      if (id >= db.nextProfile) db.nextProfile = id + 1;
    }
    if (!db.data[id]) db.data[id] = emptyProgress();
    var d = db.data[id];
    var base = emptyProgress();
    Object.keys(base).forEach(function (k) {
      if (d[k] === undefined) d[k] = base[k];
    });
    if (!d.read) d.read = { completed: [], tracking: [] };
    if (!d.read.completed) d.read.completed = [];
    if (!d.read.tracking) d.read.tracking = [];
    if (!d.plan) d.plan = {};
    if (!d.activity) d.activity = {};
    return { profile: p, data: d };
  }
  function view(db, id) {
    var e = ensure(db, id);
    return {
      profileId: e.profile.id,
      name: e.profile.name || '',
      lastPosition: e.data.lastPosition || null,
      profiles: db.profiles.map(function (p) {
        return { id: p.id, name: p.name || '', level: p.level || null, xp: p.xp || 0 };
      }),
      level: e.data.level || null,
      placement: e.data.placement || null,
      xp: e.data.xp || 0,
      streak: e.data.streak || 0,
      lastActive: e.data.lastActive || null,
      lessons: e.data.lessons || [],
      savedWords: e.data.savedWords || [],
      writing: e.data.writing || [],
    };
  }
  function touchStreak(d, localDate) {
    var day = localDate || today();
    if (d.lastActive === day) return;
    if (d.lastActive && dayShift(d.lastActive, 1) === day) d.streak = (d.streak || 0) + 1;
    else d.streak = 1;
    d.lastActive = day;
  }
  function bumpActivity(d, day, xp) {
    var a = d.activity[day] || { xp: 0, actions: 0 };
    a.xp = (a.xp || 0) + (xp || 0);
    a.actions = (a.actions || 0) + 1;
    d.activity[day] = a;
  }
  function dueCards(d, day) {
    return (d.savedWords || [])
      .filter(function (w) {
        return !w.due || w.due <= day;
      })
      .map(function (w) {
        return {
          id: w.id,
          word: w.word,
          meaningAr: w.meaningAr || '',
          example: w.example || '',
        };
      });
  }

  var handlers = {
    getState: function (db, a) {
      return view(db, a.profileId);
    },
    savePlacement: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var placement = {
        level: a.level,
        percent: a.percent,
        skills: a.skills || {},
        version: a.version,
        totalQuestions: a.totalQuestions,
        counts: a.counts,
        skillLevels: a.skillLevels,
        confidence: a.confidence,
        borderline: a.borderline,
        capReason: a.capReason,
        band: a.band,
        bands: a.bands,
        takenAt: new Date().toISOString(),
      };
      e.data.placement = placement;
      e.data.level = a.level;
      if (a.name) e.profile.name = a.name;
      e.profile.level = a.level;
      touchStreak(e.data, day);
      bumpActivity(e.data, day, 0);
      return view(db, a.profileId);
    },
    levelUp: function (db, a) {
      var e = ensure(db, a.profileId);
      e.data.level = a.newLevel;
      e.profile.level = a.newLevel;
      if (a.name) e.profile.name = a.name;
      touchStreak(e.data, a.localDate || today());
      return view(db, a.profileId);
    },
    setPosition: function (db, a) {
      var e = ensure(db, a.profileId);
      e.data.lastPosition = a.position;
      return { ok: true };
    },
    completeLesson: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var list = e.data.lessons;
      var found = list.filter(function (l) {
        return l.lessonId === a.lessonId;
      })[0];
      var gained = 0;
      if (!found) {
        list.push({
          lessonId: a.lessonId,
          stars: a.stars || 1,
          score: a.score || 0,
          at: new Date().toISOString(),
        });
        gained = a.xpEarned || 0;
      } else if ((a.stars || 0) > (found.stars || 0)) {
        found.stars = a.stars;
        found.score = Math.max(found.score || 0, a.score || 0);
        gained = a.xpEarned || 0;
      }
      e.data.xp = (e.data.xp || 0) + gained;
      e.profile.xp = e.data.xp;
      touchStreak(e.data, day);
      bumpActivity(e.data, day, gained);
      return view(db, a.profileId);
    },
    toggleWord: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var words = e.data.savedWords;
      var idx = -1;
      words.forEach(function (w, i) {
        if (w.word === a.word) idx = i;
      });
      if (idx >= 0) words.splice(idx, 1);
      else
        words.push({
          id: e.data.nextWord++,
          word: a.word,
          meaningAr: a.meaningAr || '',
          example: a.example || '',
          due: day,
          interval: 0,
          ease: 2.5,
          reps: 0,
        });
      return { state: view(db, a.profileId) };
    },
    gradeCard: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var w = e.data.savedWords.filter(function (x) {
        return x.id === a.cardId;
      })[0];
      if (w) {
        var g = a.grade;
        if (g === 'again') {
          w.interval = 0;
          w.ease = Math.max(1.3, (w.ease || 2.5) - 0.2);
          w.due = dayShift(day, 1);
        } else {
          var step = g === 'easy' ? 3 : g === 'hard' ? 1 : 2;
          w.reps = (w.reps || 0) + 1;
          w.interval = w.interval ? Math.round(w.interval * (w.ease || 2.5)) : step;
          w.due = dayShift(day, Math.max(1, w.interval));
        }
        bumpActivity(e.data, day, 0);
      }
      return { ok: true };
    },
    setPlanItem: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var list = e.data.plan[day] || [];
      var i = list.indexOf(a.itemId);
      if (a.done && i < 0) list.push(a.itemId);
      if (!a.done && i >= 0) list.splice(i, 1);
      e.data.plan[day] = list;
      return { ok: true };
    },
    getDashboard: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var activity = [];
      for (var i = 13; i >= 0; i--) {
        var d = dayShift(day, -i);
        var rec = e.data.activity[d] || { xp: 0, actions: 0 };
        activity.push({ day: d, xp: rec.xp || 0, actions: rec.actions || 0 });
      }
      return {
        activity: activity,
        dueCards: dueCards(e.data, day),
        totalCards: (e.data.savedWords || []).length,
        planDone: e.data.plan[day] || [],
      };
    },
    getReadState: function (db, a) {
      var e = ensure(db, a.profileId);
      return { completed: e.data.read.completed, tracking: e.data.read.tracking };
    },
    completeReadUnit: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var has = e.data.read.completed.some(function (c) {
        return c.level === a.level && c.unit === a.unit;
      });
      if (!has) e.data.read.completed.push({ level: a.level, unit: a.unit });
      touchStreak(e.data, day);
      bumpActivity(e.data, day, 0);
      return view(db, a.profileId);
    },
    trackWordUse: function (db, a) {
      var e = ensure(db, a.profileId);
      var day = a.localDate || today();
      var list = e.data.read.tracking;
      var entry = list.filter(function (t) {
        return t.level === a.level && t.unit === a.unit && t.word === a.word;
      })[0];
      var sentence = String(a.sentence || '');
      var word = String(a.word || '').toLowerCase();
      var accepted = word.length > 1 && sentence.toLowerCase().indexOf(word) >= 0;
      if (!entry) {
        entry = { level: a.level, unit: a.unit, word: a.word, meaningAr: a.meaningAr || '', uses: 0 };
        list.push(entry);
      }
      if (accepted) entry.uses = (entry.uses || 0) + 1;
      touchStreak(e.data, day);
      return { accepted: accepted, uses: entry.uses, activated: entry.uses >= 5 };
    },
    resetProgress: function (db, a) {
      var e = ensure(db, a.profileId);
      var id = e.profile.id;
      var name = e.profile.name;
      db.data[id] = emptyProgress();
      db.profiles = db.profiles.map(function (p) {
        return p.id === id ? { id: id, name: name, level: null, xp: 0 } : p;
      });
      return view(db, id);
    },
    createProfile: function (db, a) {
      var id = db.nextProfile++;
      db.profiles.push({ id: id, name: (a.name || '').trim(), level: null, xp: 0 });
      db.data[id] = emptyProgress();
      return view(db, id);
    },
    renameProfile: function (db, a) {
      var e = ensure(db, a.profileId);
      e.profile.name = (a.name || '').trim();
      return view(db, a.profileId);
    },
    deleteProfile: function (db, a) {
      var id = Number(a.profileId);
      if (db.profiles.length > 1) {
        db.profiles = db.profiles.filter(function (p) {
          return p.id !== id;
        });
        delete db.data[id];
      }
      var next = db.profiles[0] ? db.profiles[0].id : 1;
      ensure(db, next);
      return view(db, next);
    },
    exportProfile: function (db, a) {
      return { data: view(db, a.profileId) };
    },
    importProfile: function (db, a) {
      var payload = a.data || {};
      var src = payload.data || payload;
      var id = db.nextProfile++;
      db.profiles.push({
        id: id,
        name: (src.name || 'Imported') + ' (imported)',
        level: src.level || null,
        xp: src.xp || 0,
      });
      var fresh = emptyProgress();
      fresh.placement = src.placement || null;
      fresh.level = src.level || null;
      fresh.xp = src.xp || 0;
      fresh.streak = src.streak || 0;
      fresh.lastActive = src.lastActive || null;
      fresh.lessons = Array.isArray(src.lessons) ? src.lessons : [];
      fresh.savedWords = Array.isArray(src.savedWords) ? src.savedWords : [];
      fresh.writing = Array.isArray(src.writing) ? src.writing : [];
      fresh.lastPosition = src.lastPosition || null;
      db.data[id] = fresh;
      return view(db, id);
    },
    getReadUnit: function () {
      return { __error: AI_UNAVAILABLE };
    },
    coachReply: function () {
      return { __error: AI_UNAVAILABLE };
    },
    checkWriting: function () {
      return { __error: AI_UNAVAILABLE };
    },
  };

  // Actions that need a language model. They go to a small Cloudflare Worker
  // (free Workers AI allowance) instead of this browser. If that is
  // unreachable, the app gets the same answer it used to get: "no AI here".
  var AI_ENDPOINT = 'https://english-level-up-ai.felgeeb-learn.workers.dev';
  var AI_ACTIONS = { coachReply: 1, checkWriting: 1, getReadUnit: 1 };

  function aiCall(action, args) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 60000) : null;
    return realFetch(AI_ENDPOINT + '/' + action, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ args: args || {} }),
      signal: ctrl ? ctrl.signal : undefined,
    })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) return null;
        return r.text();
      })
      .then(function (txt) {
        if (!txt) return null;
        try {
          var parsed = JSON.parse(txt);
          return parsed && parsed.data ? parsed : null;
        } catch (e) {
          return null;
        }
      })
      .catch(function (e) {
        if (timer) clearTimeout(timer);
        return null;
      });
  }

  function respond(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : input && input.url;
      var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      if (method === 'POST' && url && /\/actions\/?$/.test(String(url).split('?')[0])) {
        var body = {};
        try {
          body = JSON.parse((init && init.body) || '{}');
        } catch (e) {
          body = {};
        }
        var action = body.action;
        var args = body.args || {};
        if (AI_ACTIONS[action]) {
          return aiCall(action, args).then(function (res) {
            if (!res) return respond(AI_UNAVAILABLE, 403);
            // The writing step expects the updated profile state alongside the
            // feedback, the way the hosted backend returned it.
            if (action === 'checkWriting' && res.data) {
              try {
                res.data.state = view(load(), args.profileId);
              } catch (e) {
                /* feedback still shows without it */
              }
            }
            return respond(res, 200);
          });
        }
        var handler = handlers[action];
        if (!handler) return Promise.resolve(respond({ error: 'unknown action ' + action }, 400));
        var db = load();
        var result;
        try {
          result = handler(db, args);
        } catch (err) {
          return Promise.resolve(respond({ error: String(err && err.message ? err.message : err) }, 500));
        }
        if (result && result.__error) {
          return Promise.resolve(respond(result.__error, 403));
        }
        store(db);
        return Promise.resolve(respond({ data: result, version: 1 }, 200));
      }
    } catch (e) {
      /* fall through to the network */
    }
    return realFetch(input, init);
  };
})();
