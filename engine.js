// The arithmetic of the program (betmodel) in JavaScript: score matrices, prices without margin, chances with their 90%
// interval, value after tax and the search for coupons. Every function has the name it has in Python.

const N = 11,
  Z = 1.645;
let S = null,
  RATE = null; // settings and the table that turns a mean number of goals into a rate

const LGAMMA = [0]; // log(k!)
for (let k = 1; k <= 61; k++) LGAMMA[k] = LGAMMA[k - 1] + Math.log(k);

function cmp(logRate, nu, top = 10) {
  const x = [];
  let max = -Infinity;
  for (let k = 0; k <= top; k++) {
    x[k] = logRate * k - nu * LGAMMA[k];
    if (x[k] > max) max = x[k];
  }
  let sum = 0;
  for (let k = 0; k <= top; k++) sum += x[k] = Math.exp(x[k] - max);
  for (let k = 0; k <= top; k++) x[k] /= sum;
  return x;
}

export function setup(about) {
  S = about;
  const n = 2001,
    mean = new Float64Array(n),
    rate = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    rate[i] = -6 + (10 * i) / (n - 1);
    mean[i] = Math.log(cmp(rate[i], S.nu, 60).reduce((s, p, k) => s + p * k, 0));
  }
  RATE = { mean, rate };
}

function goals(mean) {
  const x = Math.log(mean),
    { mean: m, rate: r } = RATE;
  let lo = 0,
    hi = m.length - 1;
  if (x <= m[0]) return cmp(r[0], S.nu);
  if (x >= m[hi]) return cmp(r[hi], S.nu);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (m[mid] <= x) lo = mid;
    else hi = mid;
  }
  return cmp(r[lo] + ((x - m[lo]) / (m[hi] - m[lo])) * (r[hi] - r[lo]), S.nu);
}

export function scoreMatrix(lh, la, rho) {
  const h = goals(lh),
    a = goals(la),
    m = new Float64Array(N * N),
    shift = -rho * h[1] * a[1];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) m[i * N + j] = h[i] * a[j];
  m[0] += shift;
  m[N + 1] += shift;
  m[1] -= shift;
  m[N] -= shift;
  let sum = 0;
  for (let k = 0; k < m.length; k++) sum += m[k] = Math.max(m[k], 0);
  for (let k = 0; k < m.length; k++) m[k] /= sum;
  return m;
}

// ---- picks: which scores win ----
const MASKS = new Map();
const cells = f => {
  const x = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) x[i * N + j] = f(i, j) ? 1 : 0;
  return x;
};
const RESULT = {
  1: (h, a) => h > a,
  X: (h, a) => h === a,
  2: (h, a) => h < a,
  "1X": (h, a) => h >= a,
  12: (h, a) => h !== a,
  X2: (h, a) => h <= a,
};

function rule(pick) {
  if (pick.includes("&")) {
    const p = pick.split("&").map(rule);
    return (h, a) => p.every(f => f(h, a));
  }
  if (RESULT[pick]) return RESULT[pick];
  let m = pick.match(/^(home_|away_|h1_|h2_)?(over|under)_(\d+\.5)$/);
  if (m) {
    const n = m[1] === "home_" ? h => h : m[1] === "away_" ? (h, a) => a : (h, a) => h + a,
      line = +m[3];
    return m[2] === "over" ? (h, a) => n(h, a) > line : (h, a) => n(h, a) < line;
  }
  if (pick === "btts_yes") return (h, a) => h > 0 && a > 0;
  if (pick === "btts_no") return (h, a) => !(h > 0 && a > 0);
  if ((m = pick.match(/^goals_(\d+)_(\d+)$/))) return (h, a) => h + a >= +m[1] && h + a <= +m[2];
  if ((m = pick.match(/^score_(\d+):(\d+)$/))) return (h, a) => h === +m[1] && a === +m[2];
  throw new Error("unknown pick " + pick);
}
export function mask(pick) {
  if (!MASKS.has(pick)) MASKS.set(pick, cells(rule(pick)));
  return MASKS.get(pick);
}
const dot = (m, x) => {
  let s = 0;
  for (let k = 0; k < m.length; k++) if (x[k]) s += m[k];
  return s;
};
export const handicap = pick => {
  const [, side, line] = pick.split("_");
  return [side, parseFloat(line)];
};
const halves = line => (Number.isInteger(line * 2) ? [line] : [line - 0.25, line + 0.25]);
function handicapMasks(pick) {
  if (!MASKS.has(pick)) {
    const [side, line] = handicap(pick),
      s = side === "H" ? 1 : -1;
    MASKS.set(
      pick,
      halves(line).map(x => [cells((h, a) => s * (h - a) + x > 0), cells((h, a) => s * (h - a) + x === 0)]),
    );
  }
  return MASKS.get(pick);
}
export const groupOf = pick => (RESULT[pick] || pick.startsWith("AH_") ? "result" : "goals");

// [won, void] for each of the given matrices
function chance(pick, m) {
  if (pick.startsWith("AH_")) {
    const x = handicapMasks(pick),
      mean = (k, y) => x.reduce((s, p) => s + dot(y, p[k]), 0) / x.length;
    return [m.full.map(y => mean(0, y)), m.full.map(y => mean(1, y))];
  }
  const x = { h1_: m.h1, h2_: m.h2 }[pick.slice(0, 3)] || m.full,
    k = mask(pick);
  return [x.map(y => dot(y, k)), x.map(() => 0)];
}

// ---- how far the goal rates may be off ----
// error: which of our errors applies; wider: factors of its standard errors for a forecast that is made days ahead
// Gives the goal rates at the centre and one standard error to both sides of every axis (RateError.points)
export function points(lh, la, rho, error, [wd, wt, wr = 1] = [1, 1]) {
  const [[aa, ab], [, dd]] = S.errors[error].cov,
    a = aa * wd * wd,
    b = ab * wd * wt,
    d = dd * wt * wt;
  const l00 = Math.sqrt(a),
    l10 = b / l00,
    l11 = Math.sqrt(d - l10 * l10),
    r = S.errors[error].rho * wr;
  return [
    [0, 0, 0],
    [l00, l10, 0],
    [-l00, -l10, 0],
    [0, l11, 0],
    [0, -l11, 0],
    [0, 0, r],
    [0, 0, -r],
  ].map(([d, t, r]) => [lh * Math.exp((t + d) / 2), la * Math.exp((t - d) / 2), rho + r]);
}
const around = (...x) => points(...x).map(p => scoreMatrix(...p));
export function interval(points) {
  const clip = v => Math.min(Math.max(v, 1e-9), 1);
  const x = points.map(p => Math.log(Math.min(Math.max(p, 1e-9), 1 - 1e-9) / clip(1 - p)));
  let v = 0;
  for (let k = 1; k < x.length; k += 2) v += ((x[k] - x[k + 1]) / 2) ** 2;
  const sd = Math.sqrt(v);
  return [1 / (1 + Math.exp(-(x[0] - Z * sd))), 1 / (1 + Math.exp(-(x[0] + Z * sd)))];
}
export const matrices = (lh, la, rho, half, ...e) => ({
  full: around(lh, la, rho, ...e),
  h1: around(lh * half, la * half, 0, ...e),
  h2: around(lh * (1 - half), la * (1 - half), 0, ...e),
});
const exact = (lh, la, rho, half) => ({
  full: [scoreMatrix(lh, la, rho)],
  h1: [scoreMatrix(lh * half, la * half, 0)],
  h2: [scoreMatrix(lh * (1 - half), la * (1 - half), 0)],
});

// ---- money ----
export const settings = () => S;
export const stakeTax = mode => (mode === "standard" ? 1 - S.tax.stake_rate : 1);
// What a won bet pays: large winnings lose another 10%
export function payout(stake, odds, mode = "standard") {
  const gross = stake * stakeTax(mode) * odds;
  return gross > S.tax.win_threshold_pln ? gross * (1 - S.tax.win_rate) : gross;
}
export const ev = (win, odds, push = 0, mode = "standard") => win * odds * stakeTax(mode) + push - 1;
export function evPaid(win, odds, push, mode, pln) {
  if (pln <= 0) return ev(win, odds, push, mode);
  return (win * payout(pln, odds, mode)) / pln + push - 1;
}
export function minOdds(win, low, push = 0, mode = "standard") {
  const k = stakeTax(mode);
  return Math.max((1 + S.betting.min_ev - push) / (win * k), (1 - push) / (low * k));
}
function kelly(win, odds, push, mode) {
  const net = odds * stakeTax(mode) - 1,
    lose = 1 - win - push,
    full = net > 0 ? (win * net - lose) / net / (1 - push) : 0;
  return Math.min(Math.max(full * S.betting.kelly_fraction, 0), S.betting.max_stake);
}
const round = (x, n = 4) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** n) / 10 ** n);

// ---- prices ----
const sane = total => total >= S.limits.book_sum[0] && total <= S.limits.book_sum[1];
function removeMargin(odds) {
  const raw = odds.map(x => 1 / x),
    total = raw.reduce((a, b) => a + b, 0);
  if (!sane(total)) return odds.map(() => NaN);
  let lo = 0.5,
    hi = 3;
  for (let i = 0; i < 60; i++) {
    const k = (lo + hi) / 2;
    if (raw.reduce((s, r) => s + r ** k, 0) > 1) lo = k;
    else hi = k;
  }
  return raw.map(r => r ** ((lo + hi) / 2));
}
function normalQuantile(p) {
  // Acklam's approximation; only the starting point of the search depends on it
  const a = [
      -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
      2.506628277459239,
    ],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [
      -0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968,
      2.938163982698783,
    ],
    d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = q =>
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5,
    r = q * q;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
}
function solve(A, b) {
  // Gaussian elimination
  const n = b.length,
    m = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k;
    [m[i], m[p]] = [m[p], m[i]];
    for (let k = i + 1; k < n; k++) {
      const f = m[k][i] / m[i][i];
      for (let j = i; j <= n; j++) m[k][j] -= f * m[i][j];
    }
  }
  const x = Array(n);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = m[i][n];
    for (let j = i + 1; j < n; j++) x[i] -= m[i][j] * x[j];
    x[i] /= m[i][i];
  }
  return x;
}
// Goal rates and low-score correction behind the prices, and how far they stay from the prices. qo: the chance of more
// goals than `line`. Without it the correction is the usual one and the number of goals rests on the price of the draw.
function impliedRates([q1, , q2], qo, line = 2.5) {
  const free = qo == null ? 2 : 3,
    ids = [0, 1, 2].slice(0, free);
  const clip = (v, lo, hi) => Math.min(Math.max(v, lo), hi),
    gap = clip(Math.sqrt(2.8) * normalQuantile((1 + q1 - q2) / 2), -2.5, 2.5);
  const lo = [-3, -3, S.limits.rho_min],
    hi = [3, 3, 0.5],
    one = mask("1"),
    two = mask("2"),
    over = mask("over_" + line);
  const error = z => {
    const m = scoreMatrix(Math.exp(z[0]), Math.exp(z[1]), z[2]);
    return [q1 - dot(m, one), q2 - dot(m, two), ...(free === 3 ? [qo - dot(m, over)] : [])];
  };
  const size = e => Math.hypot(...e);
  let z = [Math.log((2.8 + gap) / 2), Math.log((2.8 - gap) / 2), free === 3 ? -0.05 : S.typical_rho],
    e = error(z);
  for (let i = 0; i < 40 && size(e) > 1e-9; i++) {
    const col = ids.map(k => {
      const y = [...z];
      y[k] += 1e-5;
      const f = error(y);
      return e.map((v, r) => (v - f[r]) / 1e-5);
    });
    let step = solve(
      ids.map(r => ids.map(k => col[k][r] + (r === k ? 1e-9 : 0))),
      e,
    );
    const top = Math.max(...step.map(Math.abs), 1e-12);
    step = step.map(s => s * Math.min(1, 0.4 / top));
    let better = false;
    for (let p = 0; p < 8 && !better; p++) {
      const y = z.map((v, k) => clip(v + 0.4 ** p * (step[k] ?? 0), lo[k], hi[k])),
        f = error(y);
      if (size(f) < size(e)) {
        z = y;
        e = f;
        better = true;
      }
    }
    if (!better) break;
  }
  return [Math.exp(z[0]), Math.exp(z[1]), z[2], size(e)];
}

// ---- one match as the program shows it: forecast from the newest prices, value of every known price ----
const RESULTS = ["1", "X", "2", "1X", "12", "X2"],
  LINES = [0, 1, 2, 3, 4, 5].map(x => x + 0.5);
export const GOALS = [
  ...LINES.flatMap(x => [`over_${x}`, `under_${x}`]),
  "btts_yes",
  "btts_no",
  ...["home", "away"].flatMap(t => [0.5, 1.5, 2.5].flatMap(x => [`${t}_over_${x}`, `${t}_under_${x}`])),
  ...["0_1", "1_2", "1_3", "2_3", "2_4", "3_4", "3_5", "4_6"].map(x => "goals_" + x),
  ...["h1", "h2"].flatMap(t => [0.5, 1.5, 2.5].flatMap(x => [`${t}_over_${x}`, `${t}_under_${x}`])),
];
export const COMBINED = ["1", "X", "2", "1X", "X2"].flatMap(r =>
  ["over_1.5", "over_2.5", "over_3.5", "under_2.5", "under_3.5", "btts_yes"].map(g => `${r}&${g}`),
);
const signed = x => (x >= 0 ? "+" : "-") + Math.abs(x);

function handicapLines(m) {
  const grid = Array.from({ length: 25 }, (_, i) => -3 + i / 4);
  const off = grid.map(x => {
    const [w, v] = chance("AH_H_" + signed(x), { full: [m.full[0]] });
    return Math.abs(w[0] / (1 - v[0]) - 0.5);
  });
  const k = off.indexOf(Math.min(...off));
  return grid.slice(Math.max(k - 2, 0), k + 3).flatMap(x => ["AH_H_" + signed(x), "AH_A_" + signed(-x + 0)]);
}
// Whole numbers as Python prints them: a half goes to the even neighbour
const even = x => {
  const f = Math.floor(x),
    d = x - f;
  return d > 0.5 || (d === 0.5 && f % 2) ? f + 1 : f;
};
export const games = n =>
  `${n} ${n === 1 ? "mecz" : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? "mecze" : "meczów"}`;
const hours = (a, b) => (Date.parse(a + "Z") - Date.parse(b + "Z")) / 36e5;
export const utc = t => t.slice(0, 23);
const h = (a, b) => hours(utc(a), utc(b));

// Complete markets of one bookmaker that add up to something a bookmaker can offer. Those typed within an hour of the
// newest are averaged, without the ones from before the line-ups when there is one from after them.
function typedMarket(typed, keys, lineup) {
  const full = [...new Set(typed.map(x => x.bookmaker))]
    .map(b => keys.map(k => typed.find(x => x.bookmaker === b && x.pick === k)))
    .filter(x => x.every(Boolean))
    .filter(x => sane(x.reduce((s, y) => s + 1 / y.odds, 0)));
  if (!full.length) return null;
  const sets = full.map(x => ({ at: x.map(y => y.at).sort()[0], odds: x.map(y => y.odds) })),
    last = sets
      .map(x => x.at)
      .sort()
      .at(-1);
  const now = sets.filter(
      x => h(last, x.at) <= S.betting.max_price_gap_h && !(lineup && x.at < lineup && lineup <= last),
    ),
    mean = f => now.reduce((s, x) => s + f(x), 0) / now.length;
  return {
    at: now.length === 1 ? now[0].at : new Date(mean(x => Date.parse(utc(x.at) + "Z"))).toISOString().slice(0, 23),
    odds: keys.map((_, k) => 1 / mean(x => 1 / x.odds[k])), // of the chances: that of the prices may be no market
  };
}

const DAY = 24;
// Whose prices stand for the market. The known ones give way to a complete market that the user has typed when that is
// more than an hour newer, or when only that is from after the line-ups.
export function newer(at, typedAt, lineup) {
  return (
    !!typedAt && (!at || h(typedAt, at) > S.betting.max_price_gap_h || (!!lineup && at < lineup && typedAt >= lineup))
  );
}
const HERE = "typed";
function priceOf(raw, typed) {
  const p = raw.price,
    r = typedMarket(typed, ["1", "X", "2"], raw.lineup_at),
    g = typedMarket(typed, ["over_2.5", "under_2.5"], raw.lineup_at);
  const result = newer(p.at, r?.at, raw.lineup_at)
    ? { odds: r.odds, at: r.at, source: HERE }
    : { odds: [p.h, p.d, p.a], at: p.at, source: p.source };
  const goals = newer(p.goals_at, g?.at, raw.lineup_at)
    ? { odds: g.odds, at: g.at, source: HERE, line: 2.5 }
    : { odds: [p.o, p.u], at: p.goals_at, source: p.goals_source, line: p.line };
  return { result, goals };
}
export function judge(raw, typed, now) {
  const gap = S.betting.max_price_gap_h,
    L = S.limits,
    { result: R, goals: G } = priceOf(raw, typed),
    half = raw.first_half,
    left = h(raw.kickoff, now);
  const some = !!R.at,
    at = some ? R.at : null,
    goalsAt = some ? G.at : null,
    oldest = goalsAt && goalsAt < at ? goalsAt : at;
  const qo = goalsAt ? removeMargin(G.odds)[0] : NaN,
    both = Number.isFinite(qo);
  const fresh = some && h(raw.kickoff, oldest) <= L.fresh_h && !(raw.lineup_at && oldest < raw.lineup_at);
  const kind = !some ? "none" : !both ? "1x2" : raw.tier === "C" ? "alone" : fresh ? "fresh" : "early";
  // Without a price the model stands alone, its number of goals moved to the level of the market in the last weeks
  const level = some ? 1 : raw.level,
    goalPicks = raw.goal_picks[{ none: "model", alone: "alone" }[kind] || "blend"];
  let qh = null,
    qa = null,
    qrho = null,
    miss = 0,
    fix = {},
    final = [raw.model[0] * level, raw.model[1] * level, raw.model[2]];
  if (some) {
    [qh, qa, qrho, miss] = impliedRates(removeMargin(R.odds), both ? qo : null, both ? G.line : 2.5);
    if (kind === "1x2") {
      // one weight of the model for the result and one for goals
      const w = S.pools[raw.variant],
        [x, y] = [Math.log(raw.model[0] / qh), Math.log(raw.model[1] / qa)];
      fix = {
        [S.names.MODEL_SAYS]: [w.difference[1] * (x - y), w.total[1] * (x + y), 0],
        [S.names.CALIBRATION]: [w.difference[0], w.total[0], w.draw],
      };
    } else if (kind !== "alone") fix = { ...raw.fix[kind] }; // nothing is proved to improve the price of a small league
    const [d, t, dr] = Object.values(fix).reduce((s, x) => s.map((v, k) => v + x[k]), [0, 0, 0]);
    final = [qh * Math.exp((t + d) / 2), qa * Math.exp((t - d) / 2), qrho + dr];
  }
  if (!goalPicks && kind !== "alone") {
    // the league's average for the number of goals, the forecast only for who is better
    const k = raw.average_goals / (final[0] + final[1]);
    final = [final[0] * k, final[1] * k, final[2]];
    if (some) fix[S.names.LEAGUE_GOALS] = [0, 2 * Math.log(k), 0];
  }
  // The errors are larger days ahead: of the model alone, and of a forecast that rests on the price of one bookmaker
  const single = [R, G]
    .filter(x => some && x.at && x.source !== "avg")
    .map(x => x.at)
    .sort()[0];
  const wider = !some
    ? left > S.early.days * DAY
      ? S.early.error
      : undefined
    : single && h(raw.kickoff, single) > S.far.days * DAY
      ? S.far.error
      : undefined;
  const error = kind === "1x2" ? "price_1x2" : some ? "price" : raw.tier === "C" ? "model_C" : "model_main";
  const m = matrices(...final, half, error, wider),
    alone = { model: exact(...raw.model, half), market: some ? exact(qh, qa, qrho, half) : null };
  const conflict = miss > L.miss,
    rule_ = S.betting;

  const prices = [
    ["1", 0, R],
    ["X", 1, R],
    ["2", 2, R],
    [`over_${G.line}`, 0, G],
    [`under_${G.line}`, 1, G],
  ]
    .filter(([, k, x]) => some && x.at && x.source !== HERE)
    .map(([pick, k, x]) => ({ pick, odds: x.odds[k], bookmaker: x.source, tax: "standard", at: x.at }));
  // A typed price keeps the market's rates of its minute: has the market shortened the pick since?
  const known = some && R.source !== HERE;
  for (const x of typed) {
    let moved = null;
    if (known && x.market) {
      const [then, now_] = [exact(...x.market, half), alone.market].map(y => {
        const [w, v] = chance(x.pick, y);
        return w[0] * x.odds + v[0];
      });
      moved = now_ > then * (1 + S.drift);
    }
    prices.push({ ...x, moved, own: true });
  }
  let wrong = false;
  const ah = !some
    ? null
    : R.source === HERE
      ? Object.entries(raw.ah)
          .sort((a, b) => (a[1].at < b[1].at ? -1 : 1))
          .at(-1)
      : raw.ah[R.source]
        ? [R.source, raw.ah[R.source]]
        : null;
  if (ah) {
    const [bookmaker, { line, h: a, a: b, at }] = ah,
      [w, v] = chance("AH_H_" + signed(line), alone.market),
      fair = 1 / a / (1 / a + 1 / b);
    wrong = !(Math.abs(w[0] / (1 - v[0]) - fair) <= L.ah);
    if (!wrong)
      for (const [side, odds, ln] of [
        ["H", a, line],
        ["A", b, -line + 0],
      ])
        prices.push({ pick: `AH_${side}_${signed(ln)}`, odds, bookmaker, tax: "standard", at });
  }
  const names = [...RESULTS, ...handicapLines(m), ...GOALS, ...COMBINED];
  for (const x of prices) if (!names.includes(x.pick)) names.push(x.pick);
  const chances = {};
  for (const n of names) {
    const [win, push] = chance(n, m),
      v = push[0],
      [lo, hi] = interval(win.map((w, k) => w / (1 - push[k]))).map(x => x * (1 - v));
    chances[n] = {
      p: round(win[0]),
      low: round(lo),
      high: round(hi),
      min_odds: round(minOdds(win[0], lo, v), 2),
      model: round(chance(n, alone.model)[0][0]),
      market: some ? round(chance(n, alone.market)[0][0]) : null,
      raw: [win[0], lo, v],
    };
    if (v > 1e-9) chances[n].push = round(v);
  }
  // Why a price cannot be judged now: the market we know is from another hour or from before the line-ups, or the price
  // is, or the market has moved since it was typed
  const stale = (t, moved, group) => {
    const goals = group === "goals",
      market = goals ? oldest : at,
      lineup = raw.lineup_at;
    const older = than =>
      [...(at < than ? ["1, X i 2"] : []), ...(goals && !(goalsAt >= than) ? ["over i under 2.5"] : [])].join(" oraz ");
    if (lineup && market < lineup) return `kursy sprzed ogłoszenia składów: wpisz aktualne ${older(lineup)}`;
    if (lineup && t < lineup) return "kurs sprzed ogłoszenia składów: sprawdź, czy nadal jest";
    if (h(t, market) > gap) {
      const than = new Date(Date.parse(utc(t) + "Z") - gap * 36e5).toISOString().slice(0, 23);
      return `rynek znamy sprzed ${even(h(t, market))} h: wpisz też ${older(than)} z tej chwili`;
    }
    return moved || (moved == null && h(market, t) > gap)
      ? "rynek ruszył się po wpisaniu kursu: sprawdź, czy nadal jest"
      : null;
  };
  const offers = prices
    .map(({ moved, market: _, ...x }) => {
      const [win, low, push] = chances[x.pick].raw,
        group = groupOf(x.pick),
        stake = kelly(win, x.odds, push, x.tax);
      const [value, worst] = [win, low].map(w => evPaid(w, x.odds, push, x.tax, stake * rule_.bankroll_pln));
      const blocked = !some
        ? "bez kursów na wynik nie oceniam: sam model jest słabszy od bukmacherów"
        : conflict
          ? "kursy tego meczu przeczą sobie"
          : group === "goals" && !goalPicks
            ? "w tej lidze prognoza goli nie jest lepsza od średniej ligowej"
            : null;
      const old = blocked ? null : stale(x.at, moved, group);
      const reason =
        blocked ||
        (value < rule_.min_ev ? "za niski kurs" : null) ||
        old ||
        (worst <= 0 ? "na styk: zysk znika, gdy szansa jest trochę niższa" : null) ||
        (x.bookmaker === S.reference
          ? `${S.reference} nie przyjmuje zakładów z Polski: sprawdź kurs u swojego bukmachera`
          : null);
      return {
        ...x,
        group,
        p: round(win),
        push: round(push),
        low: round(low),
        ev: round(value),
        ev_low: round(worst),
        stake: round(stake, 5),
        alone: round(stake, 5),
        play: !reason,
        usable: !(blocked || old),
        min_odds: round(minOdds(win, low, push, x.tax), 2),
        reason,
        paper: true,
      };
    })
    .sort((a, b) => b.play - a.play || b.ev - a.ev);

  const warnings = [],
    notes = [],
    age = some ? h(now, oldest) : 0;
  if (some && raw.lineup_at && oldest < raw.lineup_at)
    warnings.push(
      "Kursy są sprzed ogłoszenia składów i pewnie już nieaktualne. Nowe z rynku przychodzą zwykle w kwadrans; szybciej typy wrócą, gdy wpiszesz kursy z tej chwili.",
    );
  else if (age > L.old_h) warnings.push(`Kursy są sprzed ${even(age)} godzin – sprawdź aktualne u bukmachera.`);
  if (conflict) warnings.push("Kursy 1X2 i over/under przeczą sobie: z tego meczu nie ma typów.");
  else if (some && qrho < L.suspect_rho)
    warnings.push("Rynek wycenia remis znacznie wyżej, niż wynika z goli – możliwe, że remis urządza obie strony.");
  const far = some
    ? Math.max(
        ...["1", "X", "2"].map(k => Math.abs(dot(alone.model.full[0], mask(k)) - dot(alone.market.full[0], mask(k)))),
      )
    : 0;
  if (far > 0.1)
    warnings.push(`Model i rynek różnią się o ${even(100 * far)} pkt proc. W takich meczach rację miał zwykle rynek.`);
  if (wrong) warnings.push("Kurs handicapu przeczy pozostałym kursom i jest pominięty.");
  if (left > S.near_days * DAY) {
    const first = [
      [raw.home, raw.before[0]],
      [raw.away, raw.before[1]],
    ]
      .filter(x => x[1])
      .map(([club, n]) => `${club} ${games(n)}`);
    const by = some || wider ? "przeciętnie o 2 punkty procentowe" : "zwykle o mniej niż 1 punkt procentowy";
    notes.push(
      `Prognoza na ${even(left / DAY)} dni przed meczem${wider ? ", dlatego przedział 90% jest szerszy." : "."}${first.length ? ` Wcześniej grają jeszcze: ${first.join(", ")}.` : ""} Do dnia przed meczem ${some ? "szanse" : "szanse z modelu"} zmieniają się ${by}${some ? "" : "; pierwszy kurs przesuwa je mocniej, przeciętnie o 3"}.`,
    );
    if (!some && raw.tier === "C")
      notes.push(
        `W tej lidze kurs liczy się dopiero od ${S.far.days} dni przed meczem: wcześniejsze nie okazały się pewnie lepsze od modelu.`,
      );
  }
  if (Math.abs(level - 1) >= 0.02 && goalPicks)
    notes.push(
      `Mecz nie ma jeszcze kursów. Liczba goli z modelu jest zmieniona o ${level > 1 ? "+" : "-"}${even(Math.abs(100 * (level - 1)))}%: o tyle różni się od modelu rynek w ostatnich tygodniach tej ligi.`,
    );
  if (kind === "alone")
    notes.push(
      `Prognoza to sam kurs rynku: w tej lidze model nie dodaje do niego nic pewnego.${goalPicks ? "" : " Typów na gole nie ma, bo nawet kurs nie okazał się tu pewnie lepszy od średniej ligowej."}`,
    );
  else if (!goalPicks)
    notes.push("Goli w tej lidze model nie przewiduje lepiej od średniej: pokazana jest średnia ligowa, bez typów.");
  const missing = [
    ...(some ? (both ? [] : ["kurs over/under 2.5"]) : ["kursy"]),
    ...raw.missing.map(x => (left > S.forecast_days * DAY ? x : x.replace(/ \(jest od .*\)$/, ""))),
    ...(some && raw.tier !== "C" && !ah ? ["kurs handicapu"] : []),
  ];
  const scores = [...m.full[0]]
    .map((p, k) => [`${Math.floor(k / N)}:${k % N}`, p])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const source = some
    ? {
        price_source: R.source,
        price_at: at,
        goals_source: goalsAt ? G.source : null,
        goals_at: goalsAt || null,
        line: goalsAt ? G.line : null,
      }
    : { price_source: null, price_at: null, goals_source: null, goals_at: null, line: null };
  return {
    ...raw,
    ...source,
    kind,
    error,
    wider,
    chances,
    offers,
    warnings,
    notes,
    missing,
    calm: !warnings.length,
    scores,
    final,
    market: some ? [qh, qa, qrho] : null,
    fix,
    typed,
  };
}

// The stakes of all picks on the matches of one day add up to at most max_daily of the bankroll. Judge() gives them alone.
export function shareDays(matches) {
  const wanted = {},
    day = m => m.kickoff.slice(0, 10);
  for (const m of matches) {
    const seen = new Set();
    for (const x of m.offers)
      if (x.play && !seen.has(x.group)) {
        seen.add(x.group);
        wanted[day(m)] = (wanted[day(m)] || 0) + x.alone;
      }
  }
  for (const m of matches) {
    const share = Math.min(1, S.betting.max_daily / (wanted[day(m)] || S.betting.max_daily));
    for (const x of m.offers) {
      x.stake = x.play ? round(x.alone * share, 5) : x.alone;
      x.limited = x.play && share < 1;
    }
  }
  return matches;
}

// How much every theme moves the chance of a pick, in the model alone or away from the price
function winning(pick) {
  if (!pick.startsWith("AH_")) return mask(pick);
  const [side, line] = handicap(pick),
    s = side === "H" ? 1 : -1,
    key = "win:" + pick;
  if (!MASKS.has(key))
    MASKS.set(
      key,
      cells((h, a) => s * (h - a) + line > 0),
    );
  return MASKS.get(key);
}
export function effects(rates, parts, pick) {
  const [lh, la, rho] = rates,
    k = winning(pick),
    full = dot(scoreMatrix(lh, la, rho), k);
  return Object.entries(parts)
    .map(([name, [d, t, r = 0]]) => [
      name,
      full - dot(scoreMatrix(lh * Math.exp(-(t + d) / 2), la * Math.exp(-(t - d) / 2), rho - r), k),
    ])
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}
export const reasons = (m, pick, kind, n = 3) =>
  effects(kind === "moves" ? m.final : m.model, kind === "moves" ? m.fix : m.themes, pick)
    .filter(x => Math.abs(x[1]) >= 0.0005)
    .slice(0, n);

// ---- coupons ----
const BANDS = [1.3, 1.6, 2, 2.6, 4],
  PER_BAND = 8;
const same = x => Math.round(x * 1e9) / 1e9; // the same prices in another order: the same total odds
function couponStake(value, odds, mode, fraction) {
  const net = odds * stakeTax(mode) - 1;
  return net > 0 ? Math.min(Math.max((fraction * value) / net, 0), S.betting.max_stake) : 0;
}
function* combinations(n, k, from = 0, head = []) {
  if (!k) {
    yield head;
    return;
  }
  for (let i = from; i <= n - k; i++) yield* combinations(n, k - 1, i + 1, [...head, i]);
}
function coupons(legs, lo, hi, mode, top, most, by, near) {
  const count = {},
    k = stakeTax(mode);
  legs = legs
    .map(x => ({ x, value: x.win * x.odds + x.push }))
    .sort((a, b) => b.value - a.value)
    .filter(({ x }) => {
      const b = BANDS.filter(v => v <= x.odds).length;
      count[b] = (count[b] || 0) + 1;
      return count[b] <= PER_BAND;
    });
  const p = legs.map(l => l.x.win + l.x.push),
    found = [];
  for (let n = S.coupon.legs_min; n <= Math.min(most, legs.length); n++) {
    for (const i of combinations(legs.length, n)) {
      let odds = 1,
        win = 1,
        value = 1,
        single = 0,
        clash = false;
      for (let a = 0; a < n && !clash; a++) {
        const l = legs[i[a]];
        for (let b = 0; b < a; b++) if (legs[i[b]].x.match_id === l.x.match_id) clash = true;
        odds *= l.x.odds;
        win *= p[i[a]];
        value *= l.value;
        single += l.x.win * l.x.odds * k + l.x.push - 1;
      }
      if (!clash && odds >= lo && odds <= hi) found.push({ i, odds, win, ev: value * k - 1, ev_singles: single / n });
    }
  }
  const key = near ? c => Math.abs(Math.log(c.odds / near)) : c => -c[by];
  found.forEach(c => (c.key = same(key(c))));
  found.sort((a, b) => a.key - b.key || b.win - a.win);
  const out = [];
  for (const c of found) {
    if (out.every(y => 2 * c.i.filter(v => y.i.includes(v)).length <= Math.min(c.i.length, y.i.length))) out.push(c);
    if (out.length === top) break;
  }
  return out.map(c => ({ ...c, legs: c.i.map(j => legs[j].x) }));
}
function couponInterval(legs) {
  const p = legs.map(x => x.win + x.push),
    all = p.reduce((a, b) => a * b, 1);
  const [down, up] = ["low", "high"].map(side =>
    Math.sqrt(legs.reduce((s, x, k) => s + Math.log(Math.max(x[side] + x.push, 1e-6) / p[k]) ** 2, 0)),
  );
  return [all * Math.exp(-down), Math.min(all * Math.exp(up), 1)];
}
const books = legs =>
  [...new Set(legs.map(x => x.bookmaker + "|" + x.tax))]
    .sort()
    .map(k => legs.filter(x => x.bookmaker + "|" + x.tax === k));

function search(legs, wish, top, anywhere = false, by = null) {
  const level = S.coupon.risk[wish.risk],
    middle = Math.sqrt(wish.lo * wish.hi),
    found = [];
  by = by || (wish.risk === "low" ? "win" : "ev");
  for (const g of books(legs)) {
    const { bookmaker, tax } = g[0];
    for (const c of coupons(
      g,
      anywhere ? 1 : wish.lo,
      anywhere ? Infinity : wish.hi,
      tax,
      top,
      level.legs_max,
      by,
      anywhere ? middle : null,
    )) {
      const stake = bookmaker === S.reference ? 0 : couponStake(c.ev, c.odds, tax, level.kelly_fraction),
        [low, high] = couponInterval(c.legs);
      const less = ev(c.win, c.odds, 0, tax) - evPaid(c.win, c.odds, 0, tax, stake * S.betting.bankroll_pln);
      found.push({
        odds: c.odds,
        win: c.win,
        ev: c.ev - less,
        ev_singles: c.ev_singles,
        low,
        high,
        stake,
        bookmaker,
        tax,
        rule: c.legs.every(x => x.play),
        legs: c.legs,
      });
    }
  }
  const best = c => same(anywhere ? Math.abs(Math.log(c.odds / middle)) : -c[by]),
    abroad = c => c.bookmaker === S.reference;
  return found.sort((a, b) => abroad(a) - abroad(b) || best(a) - best(b) || b.win - a.win).slice(0, top);
}
function reach(legs, most) {
  const out = [],
    prod = x => x.reduce((a, b) => a * b, 1);
  for (const g of books(legs)) {
    const by = Map.groupBy
      ? Map.groupBy(g, x => x.match_id)
      : g.reduce((m, x) => m.set(x.match_id, [...(m.get(x.match_id) || []), x]), new Map());
    if (by.size < S.coupon.legs_min) continue;
    const all = [...by.values()].map(v => v.map(x => x.odds));
    out.push([
      prod(
        all
          .map(v => Math.min(...v))
          .sort((a, b) => a - b)
          .slice(0, S.coupon.legs_min),
      ),
      prod(
        all
          .map(v => Math.max(...v))
          .sort((a, b) => b - a)
          .slice(0, most),
      ),
    ]);
  }
  return out.length ? [Math.min(...out.map(x => x[0])), Math.max(...out.map(x => x[1]))] : null;
}
// wish: {lo, hi, risk: low|balanced|high, value: lowest EV of every pick, group: all|result|goals}
export function find(matches, wish, top = 3) {
  const level = S.coupon.risk[wish.risk],
    mine = matches.flatMap(m => m.offers.filter(x => wish.group === "all" || x.group === wish.group).map(x => [m, x]));
  let x = mine
    .filter(([, o]) => o.usable)
    .map(([m, o]) => ({ match_id: m.match_id, calm: m.calm, ...o, win: o.p, high: m.chances[o.pick].high }));
  const out = {
    coupons: [],
    closest: null,
    why: null,
    reach: null,
    steps: [
      ["known", mine.length],
      ["judged", x.length],
    ],
  };
  if (!x.length) return out;
  if (level.min_chance) {
    x = x.filter(o => o.win + o.push >= level.min_chance);
    out.steps.push(["chance", x.length]);
  }
  if (level.no_warnings) {
    x = x.filter(o => o.calm);
    out.steps.push(["calm", x.length]);
  }
  let good = x.filter(o => o.ev >= wish.value);
  out.steps.push(["value", good.length]);
  if (level.certain) {
    good = good.filter(o => o.ev_low > 0);
    out.steps.push(["certain", good.length]);
  }
  out.coupons = search(good, wish, top);
  if (out.coupons.length) return out;
  let near = search(good, wish, 1, true);
  if (near.length) return { ...out, closest: near[0], why: "odds", reach: reach(good, level.legs_max) };
  near = search(x, wish, 1, false, "ev");
  if (near.length) return { ...out, closest: { ...near[0], stake: 0 }, why: "value" };
  return { ...out, reach: reach(x, level.legs_max) };
}

// Prices that look like a slip: far from what the match allows, or a market that adds up wrong
export function doubts(m, typed, name, number, percent) {
  const out = [];
  for (const [pick, odds] of Object.entries(typed)) {
    const c = m.chances[pick],
      fair = c ? (1 - (c.push || 0)) / c.p : null;
    if (fair && !(odds / fair > 0.55 && odds / fair < 1.45))
      out.push(`${name(pick)}: kurs ${number(odds)}, a uczciwy to ${number(fair)}`);
  }
  for (const g of [
    ["1", "X", "2"],
    ["over_2.5", "under_2.5"],
    ["btts_yes", "btts_no"],
  ]) {
    if (!g.every(p => typed[p])) continue;
    const total = g.reduce((s, p) => s + 1 / typed[p], 0);
    if (!(total > 0.97 && total < 1.25))
      out.push(`${g.map(name).join(" + ")}: suma szans z kursów to ${percent(total)}, a zwykle jest 102–115%`);
  }
  return out;
}
