// Saved coupons and the budget (src/betmodel/wallet.py). All of it stays in this browser. Times are UTC, ISO format.

import { playerPick } from "./builder.js";
import { handicap, mask, payout, settings, stakeTax, utc } from "./engine.js";
import { fixed } from "./words.js";

export const OPEN = ["open", "check"],
  CLOSED = ["won", "lost", "void", "cashed"];
const SIGN = { deposit: 1, bonus: 1, withdrawal: -1, correction: 1 },
  ENDS = { won: [1, 0], lost: [0, 0], void: [0, 1] },
  DID = ["minutes", "shots", "target", "goals", "assists"],
  WAIT = 48, // hours for the numbers of the players; then the user is asked
  LATE = 72, // a match played so much later than planned is void
  KEPT = 20 * 24; // the page knows the results of three weeks: an older coupon is left to the user
const hours = (a, b) => (Date.parse(utc(a) + "Z") - Date.parse(utc(b) + "Z")) / 36e5,
  cents = x => +fixed(x, 2),
  total = x => x.reduce((a, b) => a + b, 0);
const MONTH = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit" });
export const monthOf = t => {
  const p = Object.fromEntries(MONTH.formatToParts(new Date(utc(t) + "Z")).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}`;
};

export const empty = () => ({ coupons: [], money: [], limit: null, last: 0 });
// The exact price: a coupon shows two decimal places, bookmakers pay by the product of the prices
const price = c => {
  const whole = c.legs.reduce((all, x) => all * (x.odds || 0), 1);
  return Math.abs(whole - c.odds) < 0.01 ? whole : c.odds;
};
export const back = c => cents(payout(c.stake, price(c), c.tax));
const find = (w, id) => w.coupons.find(c => c.id === id);

export function save(w, c, now) {
  const id = ++w.last,
    rest = { win: null, low: null, high: null, note: "", made_at: now };
  w.coupons.unshift({ ...rest, ...c, id, status: "open", paid: null, settled_at: null, by_hand: false });
  return id;
}
// The user says how a coupon ended. paid is needed for a cash-out, otherwise it is worked out
export function close(w, id, status, now, paid = null) {
  const c = find(w, id);
  if (!CLOSED.includes(status) || (status === "cashed" && paid == null)) throw new Error("Podaj, ile wróciło.");
  paid ??= { won: back(c), lost: 0, void: c.stake }[status];
  Object.assign(c, { status, paid, settled_at: now, by_hand: true });
}
export const reopen = (w, id) =>
  Object.assign(find(w, id), { status: "open", paid: null, settled_at: null, by_hand: false });
export function remove(w, id) {
  const c = find(w, id);
  w.coupons = w.coupons.filter(x => x !== c);
  return c;
}
export function restore(w, c) {
  w.coupons = [...w.coupons, c].sort((a, b) => b.id - a.id);
}

// (part won, part void) of a pick on the score; null when the half-time score is needed but not known
export function settlePick(pick, [hg, ag, hh = null, ah = null]) {
  if (pick.startsWith("AH_")) {
    const [side, line] = handicap(pick),
      d = side === "H" ? hg - ag : ag - hg,
      x = Number.isInteger(line * 2) ? [line] : [line - 0.25, line + 0.25];
    return [x.filter(l => d + l > 0).length / x.length, x.filter(l => d + l === 0).length / x.length];
  }
  if (/^h[12]_/.test(pick)) {
    if (hh == null || ah == null) return null;
    [hg, ag] = pick.startsWith("h1_") ? [hh, ah] : [hg - hh, ag - ah];
  }
  if (pick.startsWith("score_") && Math.max(hg, ag) > 10) return [0, 0];
  return [mask(pick)[Math.min(hg, 10) * 11 + Math.min(ag, 10)] ? 1 : 0, 0];
}
function did(r, leg, who) {
  // the id of a player may have changed since the coupon was saved: then the name decides
  const p = r.people.find(x => x.id === who) || r.people.find(x => x.name === leg.players?.[who]);
  if (!p) return { minutes: 0 };
  const d = Object.fromEntries(DID.map((k, i) => [k, p.did[i]]));
  return { ...d, points: d.goals == null || d.assists == null ? null : d.goals + d.assists };
}
// How every pick of a leg ended: [part won, part void], null while it is open, "check" where nobody will tell the page
function grade(leg, played, now, last) {
  const start = leg.kickoff || last,
    late = start != null && hours(now, start) > WAIT,
    told = (leg.other || []).map(x => ENDS[x.state] || null);
  if (!leg.match_id) return (told.length ? told : [null]).map(x => x || (late ? "check" : null));
  const r = played.get(leg.match_id);
  if (!r) return [...leg.picks.map(() => (hours(now, leg.kickoff) > KEPT ? "check" : null)), ...told];
  const off = r.off || hours(r.kickoff, leg.kickoff) > LATE,
    known = r.people.some(p => p.did[0] > 0);
  const own = leg.picks.map(pick => {
    if (off) return [0, 1];
    const x = playerPick(pick);
    if (!x) return settlePick(pick, r.score) ?? (late ? "check" : null);
    const d = did(r, leg, x[2]);
    if (known && !(d.minutes > 0)) return [0, 1]; // did not play: the stake comes back
    if (known && d[x[0]] != null) return [d[x[0]] >= x[1] ? 1 : 0, 0];
    return late ? "check" : null;
  });
  return [...own, ...told.map(x => x || (off ? [0, 1] : "check"))];
}
const is = (x, won, off) => Array.isArray(x) && x[0] === won && x[1] === off;
const stateOf = x =>
  x == null ? "open" : x === "check" ? x : is(x, 1, 0) ? "won" : is(x, 0, 0) ? "lost" : is(x, 0, 1) ? "void" : "part";
// [status, what came back] of a coupon whose picks ended like that; null while it is alive
export function outcome(c, marks) {
  const every = marks.flat(1);
  if (every.some(x => is(x, 0, 0))) return ["lost", 0];
  if (every.includes(null)) return null;
  if (every.length && every.every(x => is(x, 0, 1))) return ["void", c.stake];
  let odds = price(c);
  for (const [k, got] of marks.entries()) {
    const own = c.legs[k].odds;
    if (got.every(x => is(x, 1, 0))) continue;
    if (got.includes("check") || !own || got.some(x => !is(x, ...got[0]))) return ["check", null];
    const [won, off] = got[0];
    if (marks.length === 1) return ["won", cents(c.stake * (won * own * stakeTax(c.tax) + off))];
    odds *= (won * own + off) / own;
  }
  return ["won", cents(payout(c.stake, odds, c.tax))];
}
// Settle the coupons whose matches are over. Returns those that are closed now or need the user
export function settle(w, played, now) {
  const by = new Map(played.map(r => [r.match_id, r])),
    news = [];
  for (const c of w.coupons) {
    if (!OPEN.includes(c.status) || c.by_hand) continue;
    const last =
        c.legs
          .map(x => x.kickoff)
          .filter(Boolean)
          .sort()
          .at(-1) ?? null,
      marks = c.legs.map(x => grade(x, by, now, last));
    c.legs.forEach((x, k) => {
      if (x.match_id) x.states = marks[k].slice(0, x.picks.length).map(stateOf);
    });
    const [status, paid] = outcome(c, marks) || ["open", null];
    if (status === c.status) continue;
    Object.assign(c, { status, paid, settled_at: CLOSED.includes(status) ? now : null });
    if (status !== "open") news.push(c);
  }
  return news;
}

// ---- money ----
export function setLimit(w, amount) {
  if (amount < 0) throw new Error("Limit nie może być ujemny");
  w.limit = amount || null;
}
export function addMoney(w, kind, amount, now, bookmaker = "", note = "") {
  if (!amount || (amount < 0 && kind !== "correction")) throw new Error("Kwota musi być większa od zera");
  const id = 1 + Math.max(0, ...w.money.map(x => x.id));
  w.money.push({ id, at: now, kind, amount: SIGN[kind] * amount, bookmaker, note });
}
export const removeMoney = (w, id) => (w.money = w.money.filter(x => x.id !== id));
function sums(c) {
  const done = c.filter(x => CLOSED.includes(x.status)),
    staked = total(done.map(x => x.stake)),
    came = total(done.map(x => x.paid || 0));
  return {
    coupons: done.length,
    won: done.filter(x => x.status === "won" || (x.paid || 0) > x.stake).length,
    staked,
    back: came,
    result: came - staked,
    open: c.length - done.length,
    in_play: total(c.filter(x => OPEN.includes(x.status)).map(x => x.stake)),
  };
}
export function budget(w, now) {
  const real = w.coupons.filter(c => c.real),
    of = k => sums(real.filter(c => monthOf(c.made_at) === k)),
    month = of(monthOf(now)),
    months = [...new Set(real.map(c => monthOf(c.made_at)))].sort().reverse(),
    books = [...new Set([...real, ...w.money].map(x => x.bookmaker))].sort((a, b) => !a - !b || (a < b ? -1 : 1));
  const balance = book =>
    total(w.money.filter(x => book == null || x.bookmaker === book).map(x => x.amount)) +
    total(real.filter(c => book == null || c.bookmaker === book).map(c => (c.paid || 0) - c.stake));
  let all = 0;
  const course = real
    .filter(c => CLOSED.includes(c.status))
    .sort((a, b) => (a.settled_at < b.settled_at ? -1 : a.settled_at > b.settled_at ? 1 : 0))
    .map(c => [c.settled_at, cents((all += (c.paid || 0) - c.stake))]);
  return {
    funded: w.money.length > 0,
    balance: balance(),
    put: total(w.money.map(x => x.amount)),
    all: sums(real),
    paper: sums(w.coupons.filter(c => !c.real)),
    month,
    spent: month.staked + month.in_play - month.back,
    limit: w.limit,
    months: months.map(k => [k, of(k)]),
    books: books.map(k => [k, balance(k)]),
    course,
  };
}
// The money that stakes are counted from: the budget of the user, or the paper money of the settings
export function bankroll(w, now) {
  const b = budget(w, now);
  return b.funded ? b.balance + b.all.in_play : settings().betting.bankroll_pln;
}
// What the user should know before a coupon with this stake is saved
export function doubts(w, stake, real, now) {
  if (!real) return [];
  const b = budget(w, now),
    big = settings().betting.max_daily,
    whole = x => Math.round(x),
    out = [];
  if (b.limit && b.spent + stake > b.limit)
    out.push(
      `Z tym kuponem przekraczasz swój miesięczny limit ${whole(b.limit)} zł: w tym miesiącu wydane jest już ${whole(Math.max(b.spent, 0))} zł.`,
    );
  if (b.funded && stake > b.balance + 0.005)
    out.push(`W budżecie jest ${whole(Math.max(b.balance, 0))} zł, mniej niż ta stawka.`);
  else if (b.funded && stake > big * (b.balance + b.all.in_play))
    out.push(
      `To więcej niż ${whole(100 * big)}% budżetu na jeden kupon. Kilka przegranych z rzędu zdarza się każdemu, a przy takich stawkach zjadają cały budżet.`,
    );
  return out;
}
