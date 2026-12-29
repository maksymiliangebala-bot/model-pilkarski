// The coupon that the user puts together (src/betmodel/slip.py). Its picks are kept as {match_id: [picks]}.

import { MOST as PICKS, Match, playerPick } from "./builder.js";
import { evPaid, interval, minOdds, payout, settings } from "./engine.js";

export const MOST = 12; // matches on one coupon
export const GROUPS = [
  ["Wynik", ["1", "X", "2", "1X", "12", "X2"]],
  ["Gole w meczu", ["over_1.5", "over_2.5", "over_3.5", "under_2.5", "under_3.5", "btts_yes", "btts_no"]],
  [
    "Gole drużyn",
    ["home_over_0.5", "home_over_1.5", "home_over_2.5", "away_over_0.5", "away_over_1.5", "away_over_2.5"],
  ],
  ["Połowy", ["h1_over_0.5", "h1_over_1.5", "h2_over_0.5", "h2_over_1.5"]],
  [
    "Rzadsze typy",
    [
      "over_0.5",
      "over_4.5",
      "under_1.5",
      "under_4.5",
      "goals_1_3",
      "goals_2_3",
      "goals_2_4",
      "AH_H_-1.5",
      "AH_A_-1.5",
      "AH_H_+1.5",
      "AH_A_+1.5",
    ],
  ],
];
export const DEEDS = [
  "goals_1",
  "shots_1",
  "shots_2",
  "shots_3",
  "target_1",
  "assists_1",
  "points_1",
  "shots_4",
  "shots_5",
  "goals_2",
];
const STARTS = 0.25, // nobody who starts less often than that is offered before the line-ups
  ODD = 0.2; // a price that seems to gain more is a slip of the pen or our mistake far more often than a gift
const MODELS = new WeakMap(); // engine.judge makes a new object whenever something about a match changes
const model = m => MODELS.get(m) || MODELS.set(m, new Match(m)).get(m);

export const offered = m => [...GROUPS, ["Dokładny wynik", m.scores.map(([s]) => "score_" + s)]];
export const people = m => m.people.filter(p => p.rates && (p.announced ? p.picked : p.chance >= STARTS && !p.ban));
export function named(m, picks) {
  const ids = picks.map(p => playerPick(p)?.[2]);
  return Object.fromEntries(m.people.filter(p => ids.includes(p.id)).map(p => [p.id, p.name]));
}
export function chances(m) {
  const out = {};
  for (const [, group] of offered(m))
    for (const p of group) out[p] = m.chances[p] ? m.chances[p].p : model(m).chance([p])[0];
  for (const p of people(m)) for (const [deed, x] of Object.entries(model(m).alone(p.id))) out[`${deed}@${p.id}`] = x;
  return out;
}
const SAID = new WeakMap();
export const every = m => SAID.get(m) || SAID.set(m, chances(m)).get(m); // they stay while the match is judged the same

// The picks of a match after a tap: a second tap takes a pick off; one that cannot come in with the new one, or that
// says nothing beyond it, gives way. Throws an Error with a Polish text for what cannot be joined.
export function tick(m, picks, pick) {
  if (picks.includes(pick)) return picks.filter(p => p !== pick);
  if (!picks.length) return [pick];
  const x = model(m),
    alone = x.chance([pick])[0];
  const kept = picks.filter(p => {
    const both = x.chance([p, pick])[0];
    return both > 1e-9 && Math.min(alone, x.chance([p])[0]) - both > 1e-9;
  });
  if (kept.length >= PICKS) throw new Error(`Z jednego meczu może być najwyżej ${PICKS} typów.`);
  return [...kept, pick];
}
export function tap(matches, draft, id, pick) {
  if (!draft[id] && Object.keys(draft).length >= MOST)
    throw new Error(`Na jednym kuponie może być najwyżej ${MOST} meczów.`);
  const picks = tick(
    matches.find(m => m.match_id === id),
    draft[id] || [],
    pick,
  );
  return Object.fromEntries(Object.entries({ ...draft, [id]: picks }).filter(([, v]) => v.length));
}

export function leg(m, picks) {
  const one = picks.length === 1 ? m.chances[picks[0]] : null;
  let win, low, high, push;
  if (one) [win, low, high, push] = [one.p, one.low, one.high, one.push || 0];
  else {
    const x = model(m).chance(picks);
    [win, [low, high], push] = [x[0], interval(x), 0];
  }
  const { match_id, league, home, away, kickoff } = m;
  return { match_id, league, home, away, kickoff, picks, players: named(m, picks), odds: null, push, win, low, high };
}
// The picks that can still come in: a player may be left out of the line-up, or have dropped out of the squad
export function still(m, picks) {
  const ready = new Set(m.people.filter(p => p.rates && (p.picked || !p.announced)).map(p => p.id));
  return picks.filter(p => !playerPick(p) || ready.has(playerPick(p)[2]));
}
export function together(legs) {
  const p = legs.map(x => x.win + (x.push || 0)),
    all = p.reduce((a, b) => a * b, 1);
  if (p.some(x => x < 1e-9)) return { win: 0, low: 0, high: 0 }; // something that cannot happen
  const off = side =>
    Math.sqrt(legs.reduce((s, x, k) => s + Math.log(Math.max(x[side] + (x.push || 0), 1e-9) / p[k]) ** 2, 0));
  return { win: all, low: all * Math.exp(-off("low")), high: Math.min(all * Math.exp(off("high")), 1) };
}
export function judge(matches, draft) {
  const by = new Map(matches.map(m => [m.match_id, m])),
    here = Object.entries(draft).filter(([i]) => by.has(i)),
    left = here.map(([i, picks]) => [by.get(i), still(by.get(i), picks), picks]),
    legs = left.filter(([, picks]) => picks.length).map(([m, picks]) => leg(m, picks));
  return {
    legs,
    ...together(legs),
    gone: Object.keys(draft).filter(i => !by.has(i)),
    out: left.flatMap(([m, picks, all]) => all.filter(p => !picks.includes(p)).map(p => [m, p])),
  };
}
export const withPlayers = legs => legs.some(x => (x.picks || []).some(playerPick));

// What a price for the coupon is worth. state: bad, thin, good, or odd (too good to be true)
export function worth(win, low, odds, tax, stake = 0) {
  [win, low] = [win, low].map(p => Math.max(p, 1e-9));
  const [value, worst] = [win, low].map(p => evPaid(p, odds, 0, tax, stake)),
    good = value >= settings().betting.min_ev && worst > 0;
  return {
    ev: value,
    ev_low: worst,
    back: payout(stake, odds, tax),
    fair: 1 / win,
    min_odds: minOdds(win, low, 0, tax),
    state: value > ODD ? "odd" : good ? "good" : value >= 0 ? "thin" : "bad",
  };
}
export const fromCoupon = (c, matches) =>
  c.legs.map(x => ({
    ...leg(
      matches.find(m => m.match_id === x.match_id),
      [x.pick],
    ),
    odds: x.odds,
  }));
