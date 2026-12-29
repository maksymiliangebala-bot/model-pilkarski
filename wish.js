// A coupon described in plain words: "3 pewniaki na jutro, kurs około 5, bez Premier League", or the picks that somebody
// or another chatbot has written down. read() finds out what the coupon should be like, and what it did not understand:
// it says so and never guesses. compose.js then puts the coupon together from the numbers of the program.
//
// grammar.js cuts the text into tokens. Most say something about the whole coupon; a pick belongs to the match that is
// spoken of, or, without one, is a wish for all matches.
import { settings } from "./engine.js";
import { bent, clauses, clubsOf, plain, some, tidy, together, tokens, uniq } from "./grammar.js";
import { local } from "./read.js";
import { people, tick } from "./slip.js";

export const empty = () => ({
  fixed: {}, // match -> picks that must be on the coupon
  with: [], // matches that must be on it, with any pick
  count: null, // [least, most] matches, or picks when all are of one match
  odds: null, // [least, most] of the whole coupon
  each: null, // the same of every pick
  least: null, // the lowest chance of every pick
  days: null, // ["2026-12-29"], or "all"
  hours: null, // [from, to]
  leagues: [],
  kinds: [], // families of picks, picks, or deeds of players: "shots_1@"
  style: "", // "safe", "risky"
  one: null, // the match that all the picks are of; "any": the program chooses it
  value: false, // only what pays
  stake: null,
  not: { matches: [], leagues: [], kinds: [] },
});
// What to do with the coupon that is there
export const orders = () => ({
  make: false, // it asks for a coupon
  fresh: false, // for a new one
  same: false, // for this one, but for what follows
  those: false, // "z tego": of the picks that the last answers were about
  games: false, // it counts matches, not picks
  add: false,
  drop: false, // take off, and put nothing in its place
  swap: false,
  other: false, // "inny zestaw"
  more: 0, // so many matches more
  turn: 1, // so many times higher odds
  off: [], // matches that go
  nth: [], // the same by their place on the coupon: [[0 for the first, -1 for the last, word]]
});
// Somebody who wants to win back what they have lost gets help, not a coupon
const TROUBLE =
  /\b(?:odrob\w*|odegra\w*|odkuc|odkuje|dlug(?:i|ow|u|ach)?|pozyczk\w*|pozyczon\w*|chwilowk\w*|ostatni\w* (?:pieniadz|kas|wyplat)\w*|przegral\w* (?:wszystk|cal|wyplat|pensj)\w*|nie moge przestac|uzalezni\w*)\b/;

// The matches that { m, club, vs } may mean, the next one first
const gamesOf = x => (x.m ? [x.m] : x.club.games.filter(g => !x.vs || x.vs.games.some(y => y.m === g.m)).map(g => g.m));

// ---- players
const NAMES = new WeakMap(); // player -> { all: the words of the name, last: those of the surname }
function nameOf(p) {
  if (!NAMES.has(p)) {
    const words = plain(p.name).replace(/['’]/g, "").split(/[\s.]+/).filter(Boolean), // prettier-ignore
      last = words.findLast((x, k) => !k || !/^(?:jr|sr|junior)$/.test(x)); // Vinicius Junior is called Vinicius
    NAMES.set(p, { all: words.flatMap(x => x.split("-")), last: last.split("-") });
  }
  return NAMES.get(p);
}
const PLAYERS = new WeakMap(); // board -> the names of all its players, and a set of their surnames
function playersOf(board) {
  if (!PLAYERS.has(board)) {
    const names = board.flatMap(m => people(m).map(nameOf));
    PLAYERS.set(board, { players: names.map(x => x.all), surnames: new Set(names.flatMap(x => x.last)) });
  }
  return PLAYERS.get(board);
}
// Words that are names of players become tokens. A word is looked up when the text speaks of what players do, or when it
// is written like a name: first in the match whose card this is, then in those of the same line, then everywhere.
function findPlayers(lines, [written, inside], board, match) {
  const flat = lines.flat(2),
    deeds = some(flat, "deed", "players", "goal").length > 0 || flat.some(x => x.scores),
    like = (part, n) => (part === n ? 1 : n.length > 3 && bent(part, n, part.length > 6) ? 0.9 : 0),
    likes = (part, names) => Math.max(...names.map(n => like(part, n)));
  // How much of a name stands in a clause: Bruno Fernandes, not any Fernandes. A whole one counts more: Gabriel, not Tiago
  // Gabriel
  function rate(clause, names) {
    const parts = some(clause, "word").flatMap(x => x.parts);
    return parts.reduce((s, p) => s + likes(p, names), names.every(n => parts.some(p => like(p, n))) ? 0.05 : 0);
  }
  function search(clause, games) {
    const open = () => some(clause, "word").filter(x => x.part.length > 2 && (deeds || x.name));
    if (!open().length) return;
    let found = games.flatMap(m =>
      people(m).map(p => ({ m, p, name: nameOf(p), hit: open().find(x => likes(x.part, nameOf(p).last)) })),
    );
    while ((found = found.filter(f => f.hit?.t === "word")).length) {
      const rates = found.map(f => rate(clause, f.name.all)),
        most = Math.max(...rates),
        { hit, name } = found[rates.indexOf(most)],
        best = found.filter((f, k) => rates[k] === most && f.hit === hit),
        who = [...new Map(best.map(f => [f.p.id, f])).values()];
      for (const x of some(clause, "word")) if (x !== hit && x.parts.some(p => likes(p, name.all))) x.t = "used";
      if (who.length === 1) Object.assign(hit, { t: "player", games: best });
      else Object.assign(hit, { t: "doubt", names: uniq(who.map(f => `${f.p.name} (${f.m[f.p.side]})`)) });
    }
  }
  for (const line of lines) {
    const clubs = line.map(clause => some(clause, "club").map(x => x.club)),
      pairs = clubs.flatMap(x => x.slice(1).flatMap((b, k) => (together(x[k], b) ? gamesOf({ club: x[k], vs: b }) : []))), // prettier-ignore
      places = [match ? [match] : [], pairs, clubs.flat().map(c => c.games[0].m), board];
    for (const clause of line) {
      for (const x of some(clause, "word")) {
        x.name = written.has(x.word);
        x.stranger = inside.has(x.word);
        x.parts = x.word
          .replace(/(?<=\w\w)'\w{0,3}$/, "")
          .replace(/'/g, "")
          .split("-"); // Kane'a, Calverta-Lewina
        x.part = x.parts.findLast(p => p.length > 2) ?? x.parts.at(-1); // where a surname is
      }
      for (const games of places) search(clause, uniq(games));
    }
  }
}

// ---- what is not wanted
const JOINS = /^(?:i|ani|oraz|lub)$/;
const SORT = { club: "club", nth: "club", league: "league", kind: "kind", pick: "kind", total: "kind", goal: "kind", deed: "kind", where: "kind", players: "kind", side: "kind" }; // prettier-ignore
const complete = clause => some(clause, "club", "player").length && some(clause, "side", "pick", "total", "digit").length; // prettier-ignore
// Marks what "bez" speaks of (no) and what "zamień ... na" takes away (gone). "Bez Serie A, La Ligi i Bundesligi" goes on
// as long as things of the same kind follow, and after "i" with any; "bez Celticu z Premier League" ends with Celtic. In
// "remisów i goli nie chcę" it stands behind.
function mark(lines) {
  for (const line of lines) {
    let sort = "";
    for (const [k, clause] of line.entries()) {
      const at = clause.findIndex(x => x.t === "not"),
        behind = at > 0 && !clause.slice(at).some(x => SORT[x.t]) && clause.some(x => SORT[x.t]);
      if (behind) {
        for (let n = k; n >= 0; n--) {
          for (const x of line[n]) if (SORT[x.t]) x.no = true;
          if (!JOINS.test(line[n].after)) break;
        }
        sort = "";
        continue;
      }
      const rest = clause.slice(Math.max(at, 0)),
        first = rest.find(x => SORT[x.t]),
        wanted = complete(clause) || some(clause, "add", "make", "swap", "rest").length > 0,
        on = first && !wanted && (SORT[first.t] === sort || JOINS.test(clause.after));
      if (at < 0 && !(sort && on)) sort = "";
      if (at < 0 && !sort) continue;
      if (first) sort = SORT[first.t];
      let begun = false;
      for (const x of rest) {
        if (begun && (x.t === "on" || x.t === "of" || (SORT[x.t] && SORT[x.t] !== sort))) {
          sort = ""; // here begins what is wanted again
          break;
        }
        if (SORT[x.t]) x.no = begun = true;
      }
    }
    const flat = line.flat(),
      swap = flat.findIndex(x => x.t === "swap");
    if (swap < 0) continue;
    const on = flat.findIndex((x, k) => k > swap && x.t === "on"),
      after = flat.filter((x, k) => k > swap && x.t === "club" && !x.no && (flat[swap].one || on < 0 || k < on));
    for (const x of flat[swap].one || on < 0 ? after.slice(0, 1) : after) x.gone = true;
  }
}
const banned = x =>
  x.kinds ?? { goal: ["goals"], players: ["players"], side: ["win"], total: [x.way], deed: [`${x.deed}@`], where: [x.side === "home" ? "1" : "2"] }[x.t] ?? x.said; // prettier-ignore

// ---- what the whole coupon should be like
const AND = /^(?:i|oraz|plus|[+&]|do tego|a takze|takze|tez)$/;
function whole(lines, out) {
  const { wish: w, orders: o } = out,
    flat = lines.flat(2),
    listed = lines.length > 1 && some(flat, "club").length > 0; // the numbers in a list are told about its picks
  let prize = null;
  const says = {
    make: () => (o.make = true),
    coupon: () => (o.make = true),
    new: () => (o.make = o.fresh = true),
    same: () => (o.same = true),
    those: () => (o.those = true),
    add: () => (o.add = true),
    swap: () => (o.swap = true),
    not: x => (o.drop ||= Boolean(x.drop)),
    other: () => (o.other = true),
    more: x => (o.more += x.n),
    turn: x => ((o.turn *= x.by), x.safe && (w.style = "safe")),
    days: x => (w.days = x.days === "all" ? "all" : uniq([...(Array.isArray(w.days) ? w.days : []), ...x.days]).sort()),
    league: x => w.leagues.push(...x.codes),
    style: x => (w.style = x.v),
    value: () => (w.value = true),
    one: () => (w.one = "any"),
    prize: x => (prize = x),
    word: x => out.unknown.push(x.word),
    nth: x => (some(flat, "swap").length ? o.nth.push([x.n, x.word]) : out.unknown.push(x.word)),
    doubt: x => out.doubts.push([x.word, x.names]),
    never: x => (x.league ? out.abroad : out.never).push(x.what),
    hours: (x, beside) => beside || (w.hours = x.hours),
    percent: (x, beside) => beside || (w.least = x.v),
    odds: (x, beside) => (x.each ? (w.each = x.odds) : beside || (w.odds = x.odds)),
    stake(x) {
      if (w.stake && x.v !== w.stake) prize = { v: Math.max(x.v, w.stake) }; // "z 20 zł na 200 zł"
      w.stake = Math.min(x.v, w.stake ?? x.v);
    },
    number(x, beside, before) {
      if (beside) return;
      if (before.at(-1)?.t === "on" && w.stake && x.v >= 2 * w.stake)
        prize = { v: x.v }; // "za 10 zł na 100"
      else if (!w.odds && x.v > 1 && (x.exact || some(flat, "price").length)) w.odds = [x.v, x.v];
      else out.unknown.push(String(x.v).replace(".", ","));
    },
    count(x, _, before, clause) {
      const joins = o.add || (AND.test(clause.after) && some(before, "club", "player").length);
      if (joins && !some(flat, "one", "sum").length)
        o.more += x.n[0]; // "Leeds wygra i dwa pewniaki"
      else w.count = x.n;
      if (x.games) o.games = true;
      if (x.long) w.style ||= "safe";
    },
  };
  for (const clause of lines.flat()) {
    const beside = listed || complete(clause);
    for (const x of clause)
      if (!x.no) says[x.t]?.(x, beside, flat.slice(0, flat.indexOf(x)), clause);
      else if (x.t === "club") o.off.push(...x.club.games.map(g => g.m.match_id));
      else if (x.t === "nth") o.nth.push([x.n, x.word]);
      else if (x.t === "league") w.not.leagues.push(...x.codes);
      else w.not.kinds.push(...banned(x));
  }
  if (prize) {
    const net = 1 - settings().tax.stake_rate, // the tax is taken from the stake
      odds = prize.times ? prize.times / net : w.stake ? prize.v / (w.stake * net) : 0;
    if (odds > 1) w.odds ??= [odds, odds];
  }
  w.leagues = uniq(w.leagues).filter(c => !w.not.leagues.includes(c));
  out.unknown = uniq(out.unknown);
}

// ---- the matches that are named, and what should happen there
// Somebody is named, but who? One of several, or a player whom the program does not know: "gol Kane'a", "kane strzeli"
const vague = clause => some(clause, "doubt").length > 0;
const stranger = clause =>
  !some(clause, "club").length && some(clause, "word").some(x => x.stranger || clause.some(y => y.scores));
// -> [{ m, club, vs, said, who }]. said: [[code]], or [[code for the home side, for the away side]] where the club decides;
// who: picks on players
function claims(lines, out, match) {
  const item = x => ({ said: [], who: [], ...x }),
    list = match ? [item({ m: match, context: true })] : [],
    wished = (...kinds) => out.wish.kinds.push(...kinds.filter(k => !out.wish.kinds.includes(k)));
  // what goes on from one clause to the next
  let now = list[0] ?? null, // the match that is spoken of
    pattern = [], // the last picks that suit any club: those that follow in a list get them, too
    deed = "", // what players should do
    last = [], // the players of the last clause: [{ there, id, open }]; open: nothing was said of them yet
    others = false; // "reszta": from here on it is about other matches

  function clubsIn(clause) {
    const named = [];
    for (const x of some(clause, "club")) {
      const before = named.at(-1);
      if (x.gone) {
        out.orders.off.push(...x.club.games.map(g => g.m.match_id));
        now = item({ club: x.club, away: true }); // "zamień Leeds na remis" stays in this match
      } else if (before && !before.vs && together(before.club, x.club)) before.vs = x.club;
      else named.push(item({ club: x.club }));
    }
    for (const x of named) {
      const pair = x.vs ? null : list.findLast(y => y.vs && [y.club, y.vs].includes(x.club));
      if (pair) [x.m] = gamesOf(pair); // "Hull – Leeds: Leeds wygra" speaks of this match
    }
    return named;
  }
  // What is said to happen: [{ said, many }]
  function happens(clause, named, players) {
    const half = some(clause, "half")[0]?.h,
      anybody = some(clause, "players").length > 0,
      alone = named.length === 1 && !named[0].vs && !half && !some(clause, "match").length, // one club, not "w meczu"
      side = code => [`home_${code}`, `away_${code}`],
      out_ = [];
    for (const x of some(clause, "pick", "side", "total", "goal", "kind", "digit")) {
      const code = `${x.way}_${x.line}`;
      if (x.t === "kind") wished(...x.kinds);
      else if (x.t === "pick" || (x.t === "side" && !(x.scores && (players.length || anybody || stranger(clause)))))
        out_.push(x);
      else if (x.t === "total" && some(clause, "handicap").length)
        out_.push({ said: ["H", "A"].map(s => `AH_${s}_${x.way === "over" ? "+" : "-"}${x.line}`) });
      // "Leeds powyżej 1,5 gola" is about this team; "Leeds powyżej 2,5 gola" only after "Hull – Leeds:"
      else if (x.t === "total")
        out_.push({
          said: alone && x.club && (x.line < 2 || named[0].m) ? side(code) : [half ? `${half}_${code}` : code],
        });
      else if (x.t === "goal" && !players.length && !anybody && !last.length && !vague(clause) && !stranger(clause)) {
        if (alone) out_.push({ said: side("over_0.5") });
        else if (half) out_.push({ said: [`${half}_over_0.5`] });
        else if (!some(clause, "total", "pick").length) wished("goals");
      } else if (x.t === "digit") {
        if (named.length || (now && !now.context) || (match && clause.after === ":")) out_.push(x);
        else out.unknown.push(x.said[0].toLowerCase());
      }
    }
    if (half && !out_.length && !some(clause, "goal").length) wished("half");
    return out_;
  }
  // Players and what they should do; true when the clause was about them
  function playersDo(clause, named, players) {
    const anybody = some(clause, "players").length > 0, // "gole zawodników"
      scores = clause.find(x => x.scores)?.scores ?? (some(clause, "goal").length ? 1 : 0),
      of = players.length || anybody || (last.length && !named.length),
      more = some(clause, "plus")[0]?.n, // "strzały: Haaland 3+"
      does = some(clause, "deed")[0]?.deed ?? (scores && of ? `goals_${Math.min(scores, 2)}` : ""),
      code = d => (more && /^(?:shots|goals)/.test(d) ? d.replace(/\d/, more) : d);
    if (does && !players.length && last.length && !named.length) {
      // "Haaland: gol lub asysta", "Haaland 2+ strzały i gol"
      for (const x of last) {
        if (x.open) x.there.who.pop();
        x.there.who.push(`${code(does)}@${x.id}`);
        x.open = false;
      }
      return true;
    }
    deed = does || deed;
    if (!players.length) {
      if (vague(clause) || stranger(clause)) return false;
      if (does) wished(`${does}@`);
      else if (anybody && !deed) wished("players");
      last = [];
      return Boolean(does);
    }
    last = [];
    for (const { games } of players) {
      const here = now && !now.context ? gamesOf(now) : [],
        { m, p } = games.find(g => g.m === here[0]) ?? games.find(g => here.includes(g.m)) ?? games[0];
      let there = list.find(x => gamesOf(x)[0] === m);
      if (!there) list.push((there = item({ m })));
      there.m = m;
      there.guess = false;
      there.who.push(`${code(deed || "goals_1")}@${p.id}`);
      last.push({ there, id: p.id, open: !does && !more });
      out.wish.kinds = out.wish.kinds.filter(x => x !== `${deed}@`); // "strzelcy: Haaland" speaks of him alone
      now = there;
    }
    return true;
  }
  // The same without any match: a wish for all of them
  const family = ([home, away], where) =>
    !away ? home : where ? (where === "home" ? home : away) : /^[12]$/.test(home) ? "win" : /over/.test(home) ? "team" : "double"; // prettier-ignore

  for (const line of lines)
    for (const [k, clause] of line.entries()) {
      if (some(clause, "never").length) continue; // it asks for something else
      if (some(clause, "rest").length) [now, pattern, last, others] = [null, [], [], true];
      const players = some(clause, "player"),
        named = clubsIn(clause),
        said = happens(clause, named, players),
        where = some(clause, "where")[0]?.side,
        strange = vague(clause) || clause.some(x => x.t === "word" && (x.name || some(clause, "side").length)),
        many = others || some(clause, "count").length > 0 || clause.some(x => x.t === "match" && x.many);
      playersDo(clause, named, players);
      list.push(...named);
      if (named.length) now = named.at(-1);
      const place = named.length ? named : now && !many && !vague(clause) ? [now] : [];
      if (said.length) {
        if (!place.length && !strange) for (const x of said) if (x.wish !== false) wished(family(x.said, where));
        for (const x of place) {
          if (x.away) list.push(Object.assign(x, { away: false }));
          for (const y of said) x.said.push(where && !named.length ? [family(y.said, where)] : y.said);
        }
        // "Leeds, Celtic i Rangers wygrają", "... i Rangers na remis": the same for those that stand before
        const all = said.some(x => x.many) || (named.length && /^(?:i|oraz)$/.test(clause.after) && said.every(x => x.said.length === 1)); // prettier-ignore
        if (all) for (const x of list.filter(y => y.guess)) x.said = said.map(y => y.said);
        for (const x of list) x.guess = false;
        pattern = said.map(x => x.said).filter(x => x.length === 1);
      } else if (where && !named.length) {
        if (match) now.said.push([where === "home" ? "1" : "2"]);
        else wished(where === "home" ? "1" : "2");
      } else if (!players.length && line[k + 1]?.after !== ":" && !some(clause, "match").length) {
        // only the name of a club: it wins, or gets what the others in the list have got
        for (const x of named.filter(y => !y.vs)) {
          x.said = pattern.length ? [...pattern] : [["1", "2"]];
          x.guess = !pattern.length;
        }
      }
    }
  return list;
}

// text -> { wish, orders, unknown, never, abroad, doubts, trouble }. unknown: words that it did not understand; never,
// abroad: picks and leagues that the program has no numbers for; doubts: names that fit several, [[word, [names]]].
// match: the one whose card the reader is on
export function read(text, { board, now, near = 3, match = null }) {
  const names = like => new Set((text.match(like) ?? []).map(x => plain(x).replace(/’/g, "'"))),
    written = names(/\p{Lu}[\p{L}'’-]{2,}/gu), // like a name
    inside = names(/(?<=[\p{L}\d,;:] )\p{Lu}[\p{L}'’-]{2,}/gu), // and not because a sentence begins there
    ctx = { clubs: clubsOf(board), today: local(now).slice(0, 10), near, written, ...playersOf(board) },
    lines = text.split(/\r?\n+/).map(tidy).filter(Boolean).map(x => clauses(tokens(x, ctx))), // prettier-ignore
    w = empty(),
    o = orders(),
    out = { wish: w, orders: o, unknown: [], never: [], abroad: [], doubts: [], trouble: TROUBLE.test(tidy(text)) };
  findPlayers(lines, [written, inside], board, match);
  mark(lines);
  whole(lines, out);
  for (const x of claims(lines, out, match)) {
    if (x.context && !x.said.length && !x.who.length) continue;
    // the next match of this club, or the one on a day that is wished for
    const games = gamesOf(x),
      m = games.find(g => Array.isArray(w.days) && w.days.includes(local(g.kickoff).slice(0, 10))) ?? games[0],
      side = x.club?.games.find(g => g.m === m)?.side,
      picks = [...x.who];
    for (const said of x.said)
      if (said.length === 1 || side) picks.push(said.length === 1 || side === "home" ? said[0] : said[1]);
      else out.doubts.push(["", [m.home, m.away]]); // "wygra", but who?
    if (picks.length) w.fixed[m.match_id] = uniq([...(w.fixed[m.match_id] ?? []), ...picks]);
    else if (!w.with.includes(m.match_id)) w.with.push(m.match_id);
  }
  w.with = w.with.filter(id => !w.fixed[id]);
  const all = [...w.with, ...Object.keys(w.fixed)],
    from = all.length === 1 && lines.flat(2).some(x => x.from); // "z meczu Hull – Leeds"
  if (w.one || from) w.one = match?.match_id ?? all[0] ?? "any";
  o.off = uniq(o.off).filter(id => !w.fixed[id]);
  // what is told back to the readers stands as they have written it, with the Polish letters
  const own = new Map((text.match(/[\p{L}\d]+/gu) ?? []).map(x => [plain(x), x])),
    back = x => x.replace(/[a-z\d]+/g, word => own.get(word) ?? word);
  for (const k of ["unknown", "never", "abroad"]) out[k] = uniq(out[k].map(back));
  out.doubts = out.doubts.map(([word, names]) => [back(word), names]);
  o.nth = o.nth.map(([n, word]) => [n, back(word)]);
  return out;
}

// The picks of one match, one after another: one that cannot come in with a later one gives way (slip.tick)
export const joined = (m, picks) => uniq(picks).reduce((have, p) => tick(m, have, p), []);

// Does a sentence begin a new coupon? Else it speaks of the one that is there: "zamień Celtic", "wyższy kurs", "jeszcze
// jeden mecz". was: { picks, wish, odds }, or null
export function begins({ wish: w, orders: o }, was) {
  const named = Object.keys(w.fixed).length + w.with.length,
    changes = o.same || o.add || o.swap || o.other || o.turn !== 1 || o.more < 0 || (o.more > 0 && !named),
    wider = was?.wish.one && (o.games || w.days || w.leagues.length > 0); // "3 mecze na jutro" are not of one match
  return !was || o.fresh || (!changes && Boolean(o.make || wider || (named > 0 && !o.off.length)));
}
// The wish after a sentence. -> { wish, kept }: what to put together now, and what the conversation remembers. The picks
// that the program has chosen stay only for the moment: "tylko gole" may change them, but not what the reader has named.
export function follow(x, was, board) {
  const { wish: w, orders: o } = x,
    named = Object.keys(w.fixed).length + w.with.length,
    not = { ...w.not, matches: uniq([...w.not.matches, ...o.off]) };
  if (begins(x, was)) {
    const wish = { ...w, not, count: o.more > 0 ? [named + o.more, named + o.more] : w.count };
    return { wish, kept: wish };
  }
  const said = Object.entries(w).filter(([k, v]) => !["not", "fixed", "with"].includes(k) && (Array.isArray(v) ? v.length : v)), // prettier-ignore
    out = { ...was.wish, ...Object.fromEntries(said), with: w.with },
    size = Object.keys(was.picks).length,
    single = was.wish.one && !(o.games && o.more > 0) && was.picks[was.wish.one]?.length; // picks of a coupon from one match
  out.not = Object.fromEntries(Object.keys(not).map(k => [k, uniq([...was.wish.not[k], ...not[k]])]));
  // picks after what was said: without what goes, with what comes
  const after = picks => {
    const all = Object.fromEntries(Object.entries(picks).filter(([id]) => !o.off.includes(id)));
    for (const [id, list] of Object.entries(w.fixed)) {
      const m = board.find(x => x.match_id === id);
      all[id] = o.add && m ? joined(m, [...(all[id] ?? []), ...list]) : list;
    }
    return all;
  };
  const mine = after(was.wish.fixed), // what the reader has named
    all = x => Object.values(x).flat().length;
  out.fixed = mine;
  if (o.add || o.swap || o.off.length || o.more) {
    // the coupon stays as it is but for this; an earlier wish for its price does not
    if (o.more >= 0) out.fixed = after(was.picks);
    out.odds = w.odds;
    const ids = [...Object.keys(out.fixed), ...w.with],
      more = o.more || (o.add && !named ? 1 : 0);
    let n = ids.length;
    if (single && ids.every(id => id === was.wish.one)) n = Math.max(single, out.fixed[was.wish.one]?.length ?? 0);
    else if (was.wish.one)
      out.one = null; // another match makes it a coupon from several
    else if (o.more < 0 || (o.off.length && !(o.drop && o.turn === 1 && !w.style))) n = Math.max(size, n); // a hole is filled
    out.count = [Math.max(n + more, 1), Math.max(n + more, 1)];
  } else {
    const odds = Math.round(was.odds * o.turn * 10) / 10,
      n = single || size;
    if (o.turn !== 1)
      Object.assign(out, { odds: [odds, odds], count: w.count ?? was.wish.count ?? [n, n], style: w.style });
    // where every pick is the reader's own, only more matches can change the price
    if (!w.count && (w.odds || o.turn !== 1) && all(mine) >= all(was.picks)) out.count = null;
  }
  return { wish: out, kept: { ...out, fixed: mine } };
}
