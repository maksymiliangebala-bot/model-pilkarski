// Puts a coupon together from a wish (wish.js). Every chance is the program's own. What the coupon would pay is told in
// the prices of a bookmaker: known ones, or an estimate from the chance that the market sees and from what bookmakers
// keep for themselves in the prices that are known. Between coupons that pay the same, the one that is nearest to being
// worth it is taken. Nothing here says that it is.
import { playerPick } from "./builder.js";
import { settings } from "./engine.js";
import { local } from "./read.js";
import { every, leg, MOST, people } from "./slip.js";
import { FAMILIES, USUAL } from "./grammar.js";

const AROUND = 0.1, // "około 5" is 4,5–5,5
  LEG = 1.7, // a usual price of one pick
  FAIR = 1.2, // nobody pays anything worth a coupon for less
  STARTS = 0.7, // players who probably begin the match are chosen, others only by name
  STEP = 0.01; // of the logarithm of the odds
const NEAREST = "Dokładnie takiego kursu nie da się złożyć. Ten jest najbliżej.";
const prod = list => list.reduce((a, b) => a * b, 1),
  day = m => local(m.kickoff).slice(0, 10),
  hour = m => +local(m.kickoff).slice(11, 13) + local(m.kickoff).slice(14, 16) / 60;

// ---- what a bookmaker pays
const KEPT = new WeakMap();
// The chances of 1, X and 2 in the prices of one bookmaker add up to so much, on average
export function margin(board) {
  if (!KEPT.has(board)) {
    const sums = board
      .map(m => ["1", "X", "2"].map(p => m.offers.find(x => x.pick === p && !x.own)?.odds))
      .filter(x => x.every(Boolean))
      .map(x => x.reduce((s, o) => s + 1 / o, 0));
    KEPT.set(board, sums.length ? sums.reduce((a, b) => a + b, 0) / sums.length : 1.07);
  }
  return KEPT.get(board);
}
const PAIRS = { "1X": ["1", "X"], 12: ["1", "2"], X2: ["X", "2"] };
// { odds, by } of one pick; by: whose price it is, "" for an estimate
export function price(board, m, pick) {
  const mine = m.offers.filter(x => x.pick === pick && x.own).sort((a, b) => b.odds - a.odds)[0],
    known = p => m.offers.find(x => x.pick === p && !x.own),
    offer = mine ?? known(pick);
  if (offer) return { odds: offer.odds, by: offer.bookmaker };
  const two = PAIRS[pick]?.map(known);
  if (two?.every(Boolean)) return { odds: 1 / (1 / two[0].odds + 1 / two[1].odds), by: "" };
  const x = m.chances[pick],
    p = x ? (x.market ?? x.p) / (1 - (x.push ?? 0)) : (every(m)[pick] ?? leg(m, [pick]).win);
  return { odds: Math.max(1 / (Math.max(p, 1e-6) * margin(board)), 1.01), by: "" };
}
// The same for everything that a coupon has on one match: a bookmaker keeps its share of every pick
const priced = (board, m, picks) =>
  picks.length === 1
    ? price(board, m, picks[0])
    : { odds: Math.max(1 / (Math.max(leg(m, picks).win, 1e-6) * margin(board) ** picks.length), 1.01), by: "" };
export function pays(board, picks) {
  const legs = Object.entries(picks).map(([id, x]) => priced(board, board.find(m => m.match_id === id), x)); // prettier-ignore
  return { odds: prod(legs.map(x => x.odds)), known: legs.every(x => x.by), legs };
}

// ---- what can be chosen
// Does the program stand behind its number of goals in this match? (engine.judge)
const sure = m => m.goal_picks[{ none: "model", alone: "alone" }[m.kind] ?? "blend"];
const onGoals = pick => !/^(1|X|2|1X|12|X2|AH_.*)$/.test(pick) && !playerPick(pick);
const named = (m, kinds, chosen = true) =>
  kinds
    .flatMap(k => FAMILIES[k] ?? [k])
    .flatMap(k => (k.endsWith("@") ? people(m).filter(p => !chosen || p.announced || p.chance >= STARTS).map(p => k + p.id) : [k])); // prettier-ignore
// The picks of a match that fit the wish: [{ pick, p, odds, score }]. score: how near the price is to where it pays
function options(board, m, w, avoid, least = FAIR) {
  const all = every(m),
    not = new Set([...named(m, w.not.kinds, false), ...avoid.filter(([id]) => id === m.match_id).map(x => x[1])]),
    wish = w.kinds.length ? w.kinds : USUAL,
    best = all["1"] >= all["2"] ? "1" : "2";
  const pays = p => m.offers.some(x => x.pick === p && x.usable && x.ev >= settings().betting.min_ev);
  const names = named(m, wish).filter(p => !not.has(p) && (sure(m) || !onGoals(p)) && (!w.value || pays(p)));
  const range = w.each && bounds(w.each);
  return [...new Set(names)]
    .filter(p => !(wish.includes("favourite") && /^[12]$/.test(p) && p !== best))
    .map(pick => {
      const x = m.chances[pick],
        p = x ? x.p : (all[pick] ?? leg(m, [pick]).win),
        { odds } = price(board, m, pick);
      return { pick, p, odds, score: Math.log(p * odds) - 0.5 * Math.log(p / (x?.low || 0.8 * p)) };
    })
    .filter(x => x.p >= (w.least ?? 0.02) && (range ? x.odds >= range[0] && x.odds <= range[1] : x.odds >= least));
}
// [5, 5] -> 4,5 to 5,5; [5, null] -> from 5; [null, 5] -> up to 5
function bounds([a, b]) {
  if (a && b) return a === b ? [a * (1 - AROUND), a * (1 + AROUND)] : [a, b];
  return a ? [a, a * 1.5] : [Math.max(b * 0.6, 1.01), b];
}

// Exactly n matches whose odds multiply to something between lo and hi, with the best sum of scores. games: [{ m, list,
// must }]; pull: how much the middle between lo and hi counts. A knapsack: best[k][b] is the best score of k matches with
// odds of about exp(b * STEP).
function pickOut(games, n, [lo, hi], pull = 0.1) {
  if (hi <= 1) return null; // what is already on the coupon pays more
  const top = Math.ceil(Math.log(hi) / STEP) + n,
    width = top + 1;
  let best = Array.from({ length: n + 1 }, () => new Float64Array(width).fill(-Infinity));
  best[0][0] = 0;
  const taken = [];
  for (const { list, must } of games) {
    const took = new Int16Array((n + 1) * width),
      next = best.map(row => (must ? new Float64Array(width).fill(-Infinity) : row.slice()));
    list.forEach((x, i) => {
      const d = Math.round(Math.log(x.odds) / STEP);
      for (let k = 1; k <= n; k++)
        for (let b = d; b < width; b++) {
          const v = best[k - 1][b - d] + x.score;
          if (v > next[k][b]) [next[k][b], took[k * width + b]] = [v, i + 1];
        }
    });
    best = next;
    taken.push(took);
  }
  const middle = Math.log(lo * hi) / 2,
    ends = [...best[n].keys()]
      .filter(b => best[n][b] > -Infinity && b * STEP >= Math.log(lo) - n * STEP)
      .sort((a, b) => rank(b) - rank(a));
  function rank(b) {
    return best[n][b] - pull * Math.abs(b * STEP - middle);
  }
  for (const end of ends.slice(0, 60)) {
    const out = [];
    let [k, b] = [n, end];
    for (let g = games.length - 1; g >= 0 && k > 0; g--) {
      const i = taken[g][k * width + b];
      if (!i) continue;
      const x = games[g].list[i - 1];
      out.push([games[g].m, x]);
      k--;
      b -= Math.round(Math.log(x.odds) / STEP);
    }
    const odds = prod(out.map(([, x]) => x.odds));
    if (k === 0 && odds >= lo * 0.9999 && odds <= hi * 1.0001) return out; // the steps are not quite exact
  }
  return null;
}
// The n best without any wish for the odds. by: what makes a pick good
function pickBest(games, n, by) {
  const each = games.map(g => ({ ...g, x: g.list.reduce((a, b) => (a && by(a) >= by(b) ? a : b), null) })),
    order = each.sort((a, b) => Boolean(b.must) - Boolean(a.must) || by(b.x) - by(a.x));
  return order.length < n ? null : order.slice(0, n).map(g => [g.m, g.x]);
}

// ---- several picks of one match
const FAMILY = p => playerPick(p)?.[0] ?? (onGoals(p) ? p.replace(/_(?:over|under)?_?\d.*$|_(?:yes|no)$/, "").replace(/^(?:over|under|btts)$/, "goals") : "result"); // prettier-ignore
// How strange a pick looks to somebody who wants a story of the match: who wins, how many goals, who shoots
function strange(m, x, rank) {
  const home = m.chances["1"].p >= m.chances["2"].p;
  if (playerPick(x.pick)) return 0.05 * rank;
  if (!onGoals(x.pick)) return x.pick.includes(home ? "2" : "1") ? 0.4 : 0;
  return (x.p < 0.5 ? 0.15 : 0.05) + (x.pick.startsWith(home ? "away" : "home") ? 0.2 : 0);
}
function within(board, m, w, avoid) {
  const had = w.fixed[m.match_id] ?? [],
    asked = w.odds && bounds(w.odds),
    paid = had.length ? priced(board, m, had).odds : 1,
    usual = asked ? Math.max(Math.round(Math.log(asked[0] * asked[1]) / 2 / Math.log(LEG)), had.length + (paid < asked[0])) : had.length || 3, // prettier-ignore
    n = Math.min(Math.max(w.count?.[0] ?? usual, had.length, 1), 6),
    range = asked ?? [LEG ** n * 0.6, LEG ** n * 1.4],
    aim = Math.log(range[0] * range[1]) / 2,
    keep = margin(board),
    wish = w.kinds.length ? w : { ...w, kinds: [...USUAL, "team", "goals_1@", "shots_1@", "shots_2@"] };
  // of the players only the most likely ones, or the search takes seconds
  const seen = {},
    some = options(board, m, wish, avoid, 1.1)
      .filter(x => x.p <= 0.88 && x.p >= 0.1)
      .sort((a, b) => b.p - a.p)
      .map(x => ({
        ...x,
        rank: (seen[FAMILY(x.pick) + playerPick(x.pick)?.[1]] =
          (seen[FAMILY(x.pick) + playerPick(x.pick)?.[1]] ?? -1) + 1),
      }))
      .filter(x => !playerPick(x.pick) || x.rank < 4)
      .map(x => ({ ...x, odd: strange(m, x, x.rank) }));
  const odds = x => 1 / (x.win * keep ** x.picks.length),
    about = p => playerPick(p)?.[2] ?? FAMILY(p), // one pick of every kind and of every player
    cost = x => Math.abs(Math.log(odds(x)) - (aim * x.picks.length) / n) + x.odd + 0.3 * (x.picks.length - new Set(x.picks.map(about)).size); // prettier-ignore
  let ways = [{ picks: had, odd: 0, win: had.length ? leg(m, had).win : 1 }];
  for (let k = had.length + 1; k <= n; k++) {
    const known = new Set();
    ways = ways
      .flatMap(y =>
        some
          .filter(x => !y.picks.includes(x.pick))
          .map(x => ({ y, x, picks: [...y.picks, x.pick], odd: y.odd + x.odd, win: y.win * x.p })),
      )
      .filter(z => (key => !known.has(key) && known.add(key))([...z.picks].sort().join()))
      .sort((a, b) => cost(a) - cost(b))
      .slice(0, 60)
      .map(z => ({ ...z, win: leg(m, z.picks).win }))
      .filter(z => z.win > 1e-6 && (k === 1 || z.win < 0.97 * Math.min(z.y.win, z.x.p))) // it can come in, and says more
      .sort((a, b) => cost(a) - cost(b))
      .slice(0, 12);
  }
  const fits = x => odds(x) >= range[0] && odds(x) <= range[1],
    best = ways.find(fits) ?? ways[0];
  if (!best) return { why: "one" };
  const order = p => (playerPick(p) ? 2 : +onGoals(p));
  return {
    picks: { [m.match_id]: [...best.picks].sort((a, b) => order(a) - order(b)) },
    notes: w.odds && !fits(best) ? [NEAREST] : [],
  };
}

// ---- the coupon
function pool(board, w, days) {
  const steps = [
    ["leagues", m => !w.leagues.length || w.leagues.includes(m.league)],
    ["days", m => (Array.isArray(days) ? days.includes(day(m)) : true)],
    ["hours", m => !w.hours || (hour(m) >= w.hours[0] && hour(m) <= w.hours[1])],
  ];
  let left = board.filter(m => !w.not.leagues.includes(m.league) && !w.not.matches.includes(m.match_id));
  for (const [k, [name, fits]] of steps.entries()) {
    const next = left.filter(fits);
    if (!next.length) {
      const soon = steps.slice(k + 1).reduce((x, [, f]) => x.filter(f), left)[0] ?? left[0];
      return { left: next, why: name, soon };
    }
    left = next;
  }
  return { left };
}
// A wish -> { picks: { match: [picks] }, notes: [what is not quite as it was wished for] }, or { why, soon } when there is
// no such coupon. why: "leagues", "days", "hours" (nobody plays there; soon: a match that is played), "one" (not from this
// match), "value" (no price pays), "goals" (the program does not stand behind them there), "picks" (nothing fits). near:
// the matches of the next days. avoid: [[match, pick]] of the coupons that were shown before
export function compose(w, { board, near, avoid = [] }) {
  const by = id => board.find(m => m.match_id === id),
    days = w.days ?? [...new Set(near.map(day))];
  if (w.one) {
    const m = by(w.one) ?? pool(board, w, days).left.find(x => x.offers.length) ?? pool(board, w, days).left[0];
    return m ? within(board, m, w, avoid) : { why: "picks" };
  }
  const fixed = Object.fromEntries(Object.entries(w.fixed).filter(([id]) => by(id))),
    had = Object.keys(fixed).length,
    paid = pays(board, fixed).odds,
    must = w.with.map(by).filter(m => m && !fixed[m.match_id]),
    range = w.odds && bounds(w.odds).map(x => x / paid);
  // how many matches are still to be found
  let sizes;
  if (w.count) sizes = [...Array(w.count[1] - w.count[0] + 1).keys()].map(k => w.count[0] + k - had);
  else if (range && !(had && range[0] <= 1.02)) {
    const n = Math.round(Math.log(Math.sqrt(range[0] * range[1])) / Math.log(LEG));
    sizes = [0, 1, -1, 2, -2, 3].map(d => Math.max(n, 1) + d).filter(k => k + had >= (range[1] < LEG ? 1 : 2));
  } else sizes = [had ? must.length : Math.max(must.length, 3)];
  sizes = [...new Set(sizes.map(k => Math.min(Math.max(k, must.length, 0), MOST - had)))];
  const done = (more, notes) => {
    const all = { ...fixed, ...Object.fromEntries(more.map(([m, x]) => [m.match_id, [x.pick]])) };
    return { picks: Object.fromEntries(board.filter(m => all[m.match_id]).map(m => [m.match_id, all[m.match_id]])), notes }; // prettier-ignore
  };
  const over = range && range[1] < 0.999 ? ["Te typy dają razem wyższy kurs, niż chcesz."] : [];
  if (sizes.every(k => k <= 0)) return had ? done([], over) : { why: "picks" };

  const lists = new Map(), // what can be chosen from a match, worked out once
    listed = m => lists.get(m) ?? lists.set(m, options(board, m, w, avoid, must.includes(m) ? 1.05 : FAIR)).get(m);
  const found = (list, n, limits, pull) => {
    const mine = must.map(m => ({ m, must: true, list: listed(m) })),
      rest = list.filter(m => !fixed[m.match_id] && !must.includes(m)).map(m => ({ m, list: listed(m) })),
      games = [...mine, ...rest.filter(g => g.list.length)];
    if (n < 1 || games.length < n || mine.some(g => !g.list.length)) return null;
    if (limits) return pickOut(games, n, limits, pull);
    if (w.each || w.least) return pickBest(games, n, x => x.score);
    if (w.style === "safe" || (w.kinds.length && w.kinds.every(k => k.endsWith("@")))) return pickBest(games, n, x => x.p); // prettier-ignore
    const usual = (w.style === "risky" ? 2.4 : LEG) ** n;
    return pickOut(games, n, [usual * 0.7, usual * 1.4]) ?? pickBest(games, n, x => x.score);
  };
  // The odds that were asked for, or as near to them as so many matches get. far: how many times off they may be
  const search = (list, n, widths) => {
    for (const far of range ? widths : [1]) {
      const more = found(list, n, range && [range[0] / far, range[1] * far], far > 1.5 ? 10 : 0.1);
      if (more) return { more, notes: over.length ? over : far > 1 ? [NEAREST] : [] };
    }
    return null;
  };
  const places = [pool(board, w, days), ...(w.days ? [] : [pool(board, w, "all")])],
    LATER = "W najbliższych dniach takich meczów jest za mało, więc szukałem też dalej.";
  for (const widths of range ? [[1, 1.33], [2], [4], [10], [1000]] : [[1]])
    for (const [k, { left }] of places.entries())
      for (const n of sizes) {
        const x = search(left, n, widths);
        if (x) return done(x.more, [...x.notes, ...(k ? [LATER] : [])]);
      }
  // fewer matches than were asked for
  const last = places.at(-1);
  for (let n = Math.min(Math.max(...sizes) - 1, last.left.length); n + had >= 1 && n >= Math.max(must.length, 1); n--) {
    const x = search(last.left, n, [1, 1.33, 2, 4, 10, 1000]);
    if (x) return done(x.more, [`Pasuje tylko tyle meczów: ${n + had}.`, ...x.notes]);
  }
  if (had) return done([], ["Do tych typów nic więcej nie pasuje."]);
  if (last.why) return { why: last.why, soon: last.soon };
  if (w.value) return { why: "value" };
  return { why: w.kinds.some(k => onGoals((FAMILIES[k] ?? [k])[0])) && !last.left.some(sure) ? "goals" : "picks" };
}
