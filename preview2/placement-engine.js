/* Scoring for the placement test: a Rasch-style ability estimate with a guessing
 * floor. Scale: 0 = middle of A1 … 4 = middle of C1. No page code here, so it
 * can be tested on its own (tests/engine.test.js). */
(function (root) {
  var LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
  var CUTS = [0.5, 1.5, 2.5, 3.5]; // checked by simulation in tests/engine.test.js
  var GRID = [];
  for (var g = -1; g <= 5.001; g += 0.05) GRID.push(g);

  function pRight(theta, b, c) { return c + (1 - c) / (1 + Math.exp(-2.2 * (theta - b))); }

  // answers: [{ b: difficulty, c: chance of guessing, ok: boolean }]
  function estimate(answers, mean, sd) {
    mean = mean === undefined ? 2 : mean;
    sd = sd || 1.5;
    var w = GRID.map(function (t) {
      var lp = -((t - mean) * (t - mean)) / (2 * sd * sd);
      answers.forEach(function (a) {
        var p = pRight(t, a.b, a.c);
        lp += Math.log(a.ok ? p : 1 - p);
      });
      return lp;
    });
    var top = Math.max.apply(null, w), sum = 0, m = 0, v = 0;
    w = w.map(function (x) { return Math.exp(x - top); });
    GRID.forEach(function (t, i) { sum += w[i]; m += t * w[i]; });
    m /= sum;
    GRID.forEach(function (t, i) { v += (t - m) * (t - m) * w[i]; });
    return { theta: m, sd: Math.sqrt(v / sum) };
  }

  function levelIndex(theta) { var i = 0; while (i < 4 && theta >= CUTS[i]) i++; return i; }

  // Ability <-> IELTS-style band. Level edges sit on the published CEFR ranges:
  // B1 from 4.0, B2 from 5.5, C1 from 7.0.
  var MAP = [[-0.5, 1.5], [0.5, 3], [1.5, 4], [2.5, 5.5], [3.5, 7], [4.5, 8]];
  function interp(x, a, b) {
    var i = 1;
    if (x <= MAP[0][a]) return MAP[0][b];
    while (i < MAP.length - 1 && x > MAP[i][a]) i++;
    var p = MAP[i - 1], q = MAP[i];
    return Math.min(MAP[MAP.length - 1][b], p[b] + ((x - p[a]) / (q[a] - p[a])) * (q[b] - p[b]));
  }
  function band(theta) { return interp(theta, 0, 1); }
  function thetaOfBand(b) { return interp(b, 1, 0); }
  function half(x) { return Math.round(x * 2) / 2; }

  function chance(q) { return 1 / q.o.length; }

  // The unused question whose difficulty is closest to the current estimate.
  function nextLanguage(bank, done, theta, rnd) {
    var used = {}, gram = 0;
    done.forEach(function (d) { used[d.id] = 1; if (d.s === 'grammar') gram++; });
    var want = gram * 2 > done.length ? 'vocab' : 'grammar';
    var best = null, score = 1e9;
    bank.forEach(function (q) {
      if (used[q.id]) return;
      var s = Math.abs(LEVELS.indexOf(q.l) - theta) + (q.s === want ? 0 : 0.6) + rnd() * 0.25;
      if (s < score) { score = s; best = q; }
    });
    return best;
  }
  function nextSet(sets, usedIds, theta) {
    var best = null, score = 1e9;
    sets.forEach(function (s) {
      if (usedIds.indexOf(s.id) >= 0) return;
      var d = Math.abs(LEVELS.indexOf(s.l) - theta);
      if (d < score) { score = d; best = s; }
    });
    return best;
  }

  /* A marked writing or speaking answer -> ability. An easy task cannot prove a
   * high level, and a very short answer cannot score well. */
  function productive(mark, taskLevel, words, minWords) {
    var b = LEVELS.indexOf(taskLevel), t;
    if (typeof mark.band === 'number') t = thetaOfBand(mark.band);
    else t = b - 1.3 + (Math.max(0, Math.min(10, mark.score)) / 10) * 2.2;
    t = Math.min(t, b + 0.95);
    var share = words / minWords;
    if (share < 0.25) t = Math.min(t, b - 1.5);
    else if (share < 0.6) t -= 0.8;
    else if (share < 0.85) t -= 0.3;
    return Math.max(-0.5, Math.min(4.5, t));
  }

  /* parts: { reading, listening, writing, speaking, language } — ability or null */
  function overall(parts) {
    var four = ['listening', 'reading', 'writing', 'speaking'].filter(function (k) { return typeof parts[k] === 'number'; });
    var bands = {};
    four.forEach(function (k) { bands[k] = half(band(parts[k])); });
    var raw = four.reduce(function (s, k) { return s + band(parts[k]); }, 0) / four.length;
    var theta = thetaOfBand(raw);
    var lvl = levelIndex(theta), cap = null;
    if (typeof parts.language === 'number') {
      var top = levelIndex(parts.language) + 1;
      if (lvl > top) { lvl = top; cap = 'language'; }
    }
    var near = null;
    CUTS.forEach(function (c, i) { if (Math.abs(theta - c) <= 0.2) near = LEVELS[i] + '–' + LEVELS[i + 1]; });
    // The band shown must belong to the level shown.
    var lo = [0, 3, 4, 5.5, 7][lvl], hi = [2.5, 3.5, 5, 6.5, 8][lvl];
    return { theta: theta, level: LEVELS[lvl], band: Math.max(lo, Math.min(hi, half(raw))), bands: bands, near: near, cap: cap, provisional: four.length < 4 };
  }

  var api = { LEVELS: LEVELS, CUTS: CUTS, pRight: pRight, estimate: estimate, levelIndex: levelIndex, band: band, thetaOfBand: thetaOfBand, half: half, chance: chance, nextLanguage: nextLanguage, nextSet: nextSet, productive: productive, overall: overall };
  if (typeof module !== 'undefined') module.exports = api;
  else root.EluEngine = api;
})(typeof window !== 'undefined' ? window : this);
