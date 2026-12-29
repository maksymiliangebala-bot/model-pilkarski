// The phone asks ESPN itself: for the prices of this minute, for line-ups and, when a match on a saved coupon is over,
// for its result. So these are new also when nobody has made new data for hours; how strong the teams are stays as the
// program worked it out. The rules are the program's: what a page says (ingest/espn.py), which price stands
// (market.newest), what a result is (known.played), how often to ask (live.py). tests/test_news.py compares them.
// If ESPN does not answer this phone, the app asks more and more seldom and shows the data of the program.
import { newer } from "./engine.js";
import { app, purse } from "./state.js";
import { title } from "./ui.js";
import { OPEN } from "./wallet.js";
import { count, fixed, minutes } from "./words.js";

const BOX = "betmodel-news-1", // kept in this browser: when line-ups were first seen, and the matches on open coupons
  SIDES = ["home", "away"],
  ONCE = 5, // questions at a time
  wait = n => 5 * 2 ** Math.min(n, 5); // minutes until what got no answer n times before is asked again

// ---- what a page says ----
function number(text, even = null) {
  const s = String(text ?? "").trim();
  if (/^(EVEN|EV|PK)$/i.test(s)) return even;
  return s === "" || !Number.isFinite(+s) ? null : +s;
}
// "+105" -> 2.05, "-120" -> 1.8333
function decimal(american) {
  const x = number(american, 100);
  return x == null || Math.abs(x) < 100 ? null : +fixed(1 + (x > 0 ? x / 100 : 100 / -x), 4);
}
function price(e) {
  const o = (e.competitions[0].odds ?? []).find(x => x?.provider.name === app.about.reference);
  if (!o || e.status.type.state !== "pre") return null;
  const now = (market, side) => o[market]?.[side]?.close ?? {},
    quote = (market, side) => decimal(now(market, side).odds),
    out = { h: quote("moneyline", "home"), d: quote("moneyline", "draw"), a: quote("moneyline", "away") };
  if (Object.values(out).includes(null)) return null;
  const line = number(String(now("total", "over").line ?? "").replace(/^[ou]+/, ""));
  if (line >= 0.5 && line <= 5.5 && line % 1 === 0.5)
    Object.assign(out, { line, o: quote("total", "over"), u: quote("total", "under") });
  const ah = number(now("pointSpread", "home").line, 0);
  if (ah != null) Object.assign(out, { ah, ah_h: quote("pointSpread", "home"), ah_a: quote("pointSpread", "away") });
  return out;
}
// The matches of a day that have not begun: number at ESPN -> { kickoff, off, price }
export function listed(page, now) {
  const out = {};
  for (const e of page.events ?? [])
    try {
      const kickoff = new Date(e.date).toISOString().slice(0, 19);
      if (kickoff > now) out[e.id] = { kickoff, off: app.about.espn.off.includes(e.status.type.name), price: price(e) };
    } catch {
      // an odd one is left out, as in the program
    }
  return out;
}
// Both starting elevens; null until both are there
export function lineups(page) {
  const teams = (page.rosters ?? []).map(t => ({
    side: t.homeAway,
    shape: t.formation ?? "",
    men: (t.roster ?? [])
      .filter(p => p.athlete && p.starter)
      .sort((a, b) => a.formationPlace - b.formationPlace) // the goalkeeper is number 1
      .map(p => [p.athlete.id, p.athlete.fullName]),
  }));
  return teams.length === 2 && teams.every(t => t.men.length === 11) ? teams : null;
}
// A match that is over as a row of results.json. null: it is not, or the score and the list of goals do not agree
export function result(page, m) {
  const { status, competitors } = page.header.competitions[0],
    teams = SIDES.map(s => competitors.find(t => t.homeAway === s));
  if (status.type.name !== "STATUS_FULL_TIME") return null;
  const events = (page.keyEvents ?? []).map(e => ({
    what: e.type?.type ?? "",
    minute: Math.floor((e.clock?.value ?? 0) / 60) + 1,
    half: e.period?.number,
    team: e.team?.id,
    goal: !!e.scoringPlay && !e.shootout,
    who: (e.participants ?? []).filter(p => p.athlete).map(p => p.athlete.id),
  }));
  const goals = events.filter(e => e.goal),
    made = (t, first) => goals.filter(g => g.team === t.team.id && (!first || g.half === 1)).length,
    score = [false, true].flatMap(first => teams.map(t => made(t, first)));
  if (teams.some((t, k) => String(t.score) !== String(score[k]))) return null;

  const on = {},
    off = {},
    scored = {},
    at = (when, id) => Math.min(when[id] ?? 90, 90);
  for (const e of events) {
    if (e.what === "substitution")
      for (const id of e.who) {
        on[id] ??= e.minute;
        off[id] = e.minute;
      }
    if (e.goal && e.what !== "own-goal" && e.who.length) scored[e.who[0]] = (scored[e.who[0]] ?? 0) + 1;
  }
  const names = Object.fromEntries(m.people.map(p => [p.id, p.name]));
  const people = !lineups(page)
    ? []
    : page.rosters.flatMap(t => {
        const men = t.roster
            .filter(p => p.athlete)
            .map(p => [p, Object.fromEntries((p.stats ?? []).map(x => [x.name, x.value]))]),
          counted = men.some(([, x]) => x.totalShots > 0); // not one shot: nobody counted
        return men.map(([p, x]) => {
          const id = m.espn.who[p.athlete.id] ?? `espn:${p.athlete.id}`,
            played = (p.subbedOut ? at(off, p.athlete.id) : 90) - (p.starter ? 0 : at(on, p.athlete.id)),
            [shots, target, assists] = ["totalShots", "shotsOnTarget", "goalAssists"].map(k =>
              counted ? (x[k] ?? null) : null,
            );
          return {
            id,
            name: names[id] ?? p.athlete.fullName,
            side: t.homeAway,
            did: [p.starter || p.subbedIn ? Math.max(played, 1) : 0, shots, target, scored[p.athlete.id] ?? 0, assists],
          };
        });
      });
  const { match_id, league, home, away, kickoff, also } = m;
  return { match_id, league, home, away, kickoff, off: false, score, also, people };
}

// ---- what has been learned, laid over the data of the program ----
const learned = new Map(); // match -> { told, kickoff, off, price, at, teams, seen }
let made = null; // the data as the program made them

// One match with its news. The model has not seen the line-ups; the price has, once it is newer than they are
export function fresher(m, x) {
  const { reference, far, made_at } = made.about,
    out = { ...m };
  if (x.told > made_at) out.kickoff = x.kickoff; // otherwise the program has looked at it later
  if (x.teams && m.lineup !== "known") {
    const starts = new Set(x.teams.flatMap(t => t.men.map(([id]) => m.espn.who[id] ?? `espn:${id}`)));
    Object.assign(out, {
      lineup: "known",
      lineup_at: x.seen,
      eleven: x.teams,
      missing: m.missing.map(k => (k === "składy" ? "wpływ składów (model liczył przed nimi)" : k)),
      people: m.people.map(p => ({ ...p, announced: true, picked: starts.has(p.id), chance: +starts.has(p.id) })),
    });
  }
  if (!x.price) return out;
  if (m.tier === "C" && minutes(out.kickoff, x.at) > 1440 * far.days) return out; // not proved better than the model
  const { h, d, a, line, o, u, ah, ah_h, ah_a } = x.price,
    stands = (at, source) => (source === reference ? x.at > at : newer(at, x.at, out.lineup_at));
  out.price = { ...m.price };
  if (stands(m.price.at, m.price.source)) Object.assign(out.price, { h, d, a, at: x.at, source: reference });
  if (o && u && stands(m.price.goals_at, m.price.goals_source))
    Object.assign(out.price, { o, u, line, goals_at: x.at, goals_source: reference });
  if (ah_h && ah_a && !(m.ah[reference]?.at >= x.at))
    out.ah = { ...m.ah, [reference]: { line: ah, h: ah_h, a: ah_a, at: x.at } };
  return out;
}
// The data for the screens. data: new ones of the program, if any
export function over(data = made) {
  made = data;
  const matches = data.matches
    .map(m => [m, learned.get(m.match_id) ?? {}])
    .filter(([, x]) => !(x.off && x.told > data.about.made_at))
    .map(x => fresher(...x))
    .sort((a, b) => (a.kickoff < b.kickoff ? -1 : +(a.kickoff > b.kickoff)));
  const at = matches
    .map(m => m.price.at)
    .filter(Boolean)
    .sort()
    .at(-1);
  return { matches, about: { ...data.about, prices_at: at ?? null } };
}

// ---- what this browser keeps ----
function box() {
  try {
    return { seen: {}, open: {}, ...JSON.parse(localStorage.getItem(BOX)) };
  } catch {
    return { seen: {}, open: {} };
  }
}
function put(b) {
  try {
    localStorage.setItem(BOX, JSON.stringify(b));
  } catch {
    // a private window keeps nothing
  }
}
// The matches on open coupons, so that their results can be asked for when newer data have them no more
export function remember() {
  const b = box();
  if (!app.raw.length) return b; // the data are not here yet
  const open = purse.coupons.filter(c => OPEN.includes(c.status)).flatMap(c => c.legs.map(x => x.match_id)),
    raw = new Map(app.raw.map(m => [m.match_id, m]));
  for (const id of open) {
    if (b.open[id] || !raw.get(id)?.espn?.id) continue;
    const { match_id, league, home, away, kickoff, also, espn, people } = raw.get(id);
    const who = people.map(p => ({ id: p.id, name: p.name }));
    b.open[id] = { match_id, league, home, away, kickoff, also, espn, people: who };
  }
  for (const id of Object.keys(b.open)) if (!open.includes(id)) delete b.open[id];
  for (const id of Object.keys(b.seen)) if (!raw.has(id)) delete b.seen[id];
  put(b);
  return b;
}
// The results of the program and those that it does not have yet
export function results(rows) {
  const has = new Set(rows.map(r => r.match_id)),
    own = Object.values(box().open).map(m => m.row);
  return [...rows, ...own.filter(r => r && !has.has(r.match_id))];
}

// ---- the questions ----
// ESPN need not learn whose app this is: the question comes from a frame that has no address of its own
const ASKER = `<script>onmessage = async ({ data: [n, url] }) => {
  let text = null;
  try {
    const answer = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(20000) });
    if (answer.ok) text = await answer.text();
  } catch {}
  parent.postMessage([n, text], "*");
};</script>`;
const waiting = new Map();
let asker = null,
  last = 0;
function open() {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.hidden = true;
  frame.srcdoc = ASKER;
  addEventListener("message", e => {
    if (e.source !== frame.contentWindow) return;
    const [n, text] = e.data;
    waiting.get(n)?.(text);
  });
  return new Promise(done => {
    frame.addEventListener("load", () => done(frame.contentWindow), { once: true });
    document.body.append(frame);
  });
}
async function ask(path) {
  const n = ++last,
    url = `${app.about.espn.base}${path}&region=us&lang=en`;
  let timer;
  const text = await new Promise(done => {
    waiting.set(n, done);
    timer = setTimeout(done, 25000, null);
    (asker ??= open()).then(to => to.postMessage([n, url], "*"));
  });
  clearTimeout(timer);
  waiting.delete(n);
  if (text == null) throw new Error(path);
  return JSON.parse(text);
}

const asked = new Map(); // question -> { at, good, bad }: when it was asked, the time of the last answer, and how often in
// a row there was none
let silent = { until: 0, times: 0 }; // rounds without a single answer
function due(path, every, aloud) {
  const was = asked.get(path);
  if (!was) return true;
  const age = (Date.now() - was.at) / 6e4 + 0.2; // the clock that calls round() is not exact
  return age >= (aloud ? app.about.espn.asked_min : was.bad ? wait(was.bad - 1) : every);
}
// What is worth asking now: [question, minutes for which the answer will do, what to do with it]. lists: the days whose
// matches and prices the screen shows
async function questions(now, aloud, news) {
  const { espn: E, limits, near_days } = app.about,
    all = [],
    lists = new Map(), // a day of a league -> minutes to its next kick-off
    b = remember(),
    ours = new Map(made.matches.map(m => [m.espn.id, m.match_id])),
    learn = (id, x) => learned.set(id, { ...learned.get(id), ...x });
  for (const m of app.raw) {
    const left = minutes(m.kickoff, now),
      league = E.leagues[m.league];
    if (!m.espn.id || left <= 0 || left > 1440 * near_days) continue;
    const day = `${league}/scoreboard?dates=${m.kickoff.slice(0, 10).replaceAll("-", "")}`;
    lists.set(day, Math.min(left, lists.get(day) ?? left));
    if (m.lineup === "waiting" && left <= limits.from_min)
      all.push([
        `${league}/summary?event=${m.espn.id}`,
        E.lineup_every_min,
        page => {
          const teams = lineups(page);
          if (!teams) return;
          if (!b.seen[m.match_id]) news.push(m);
          b.seen[m.match_id] ??= app.clock();
          learn(m.match_id, { teams, seen: b.seen[m.match_id] });
        },
      ]);
  }
  for (const [day, left] of lists)
    all.push([
      day,
      left <= E.prices_from_min ? E.prices_every_min : E.scoreboard_every_min,
      page => {
        const told = app.clock(),
          at = new Date(Date.parse(told + "Z") - 6e4 * E.price_delay_min).toISOString().slice(0, 23);
        for (const [id, { price, ...x }] of Object.entries(listed(page, told)))
          if (ours.has(id)) learn(ours.get(id), price ? { ...x, told, price, at } : { ...x, told });
      },
    ]);
  const ended = Object.values(b.open).filter(m => minutes(now, m.kickoff) >= E.final_after_min),
    known = ended.length ? new Set((await app.results().catch(() => [])).map(r => r.match_id)) : null;
  for (const m of ended)
    if (!known.has(m.match_id))
      all.push([
        `${E.leagues[m.league]}/summary?event=${m.espn.id}`,
        wait(1),
        async page => {
          m.row = result(page, m);
          if (m.row) (await app.results().catch(() => [])).push(m.row);
        },
      ]);
  return { jobs: all.filter(([path, every]) => due(path, every, aloud)), lists: [...lists.keys()], save: () => put(b) };
}
async function work(aloud) {
  if (!made?.about.espn || navigator.onLine === false || (!aloud && Date.now() < silent.until)) return false;
  const news = [],
    { jobs, lists, save } = await questions(app.clock(), aloud, news);
  let good = 0,
    begun = 0;
  const next = async () => {
    // the others only once one of the first has been answered
    for (let job; (good || begun < ONCE) && (job = jobs.shift());) {
      const [path, , use] = job,
        was = asked.get(path) ?? { bad: 0 };
      begun++;
      try {
        await use(await ask(path));
        asked.set(path, { at: Date.now(), good: app.clock(), bad: 0 });
        good++;
      } catch (e) {
        console.warn("news:", e);
        asked.set(path, { ...was, at: Date.now(), bad: was.bad + 1 });
      }
    }
  };
  if (jobs.length) {
    await Promise.all(Array.from({ length: ONCE }, next));
    silent = good ? { until: 0, times: 0 } : { until: Date.now() + 6e4 * wait(silent.times), times: silent.times + 1 };
    if (!good) return false;
    save();
    const { matches, about } = over(),
      times = lists.map(x => asked.get(x)?.good ?? "").sort();
    Object.assign(app, { raw: matches, about, live: times[0] || null }); // as old as the oldest answer, if all came
    app.refresh();
  }
  if (news.length)
    app.tell(news.length > 1 ? `Są składy na ${count(news.length, "mecz", "mecze", "meczów")}.` : `Są składy: ${title(news[0])}.`); // prettier-ignore
  return !!app.live && minutes(app.clock(), app.live) <= app.about.espn.asked_min + 1;
}
let going = null;
// Asks what is due; the answer says whether the prices and line-ups on the screen are those of now. aloud: the reader
// wants to know, so most of it is due
export const round = (aloud = false) => (going ??= work(aloud).finally(() => (going = null)));
