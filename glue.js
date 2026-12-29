// Coupons in the conversation (chat.js): what the program answers to a description, and how the coupon looks there. The
// reader takes it with a tap; the program never changes a coupon by itself. On claude.ai Claude helps with a description
// that wish.js does not understand, but only turns it into the same wish: every number stays the program's.
import { compose, margin, pays } from "./compose.js";
import { local, plain } from "./read.js";
import { judge, withPlayers, worth } from "./slip.js";
import { app, st } from "./state.js";
import { button, esc, legs, note, oftenLine, onSlip, ticket, tiles, title, warn } from "./ui.js";
import { FAMILIES, KIND_NAMES, LEAGUES, TOP } from "./grammar.js";
import { begins, empty, follow, joined, orders, read } from "./wish.js";
import {
  backOf,
  bookName,
  clock,
  count,
  dayName,
  dayShort,
  deedName,
  games,
  HELPLINE,
  minutes,
  moment,
  number,
  PAPER,
  percent,
  pickName,
  upper,
  zloty,
} from "./words.js";

const by = id => app.board.find(m => m.match_id === id),
  near = () => app.board.filter(m => minutes(m.kickoff, app.now) <= 1440 * app.about.near_days),
  list = x => [...new Set(x)].map(t => `„${t}”`).join(", ");

// ---- what a sentence asks for
const ASKS = /\?\s*$|^\W*(?:a )?(?:co|czy|dlaczego|czemu|ile|jak|jaki\w*|kto|kiedy|gdzie|skad|po co)\b/,
  ADVICE = /obstaw|postaw|zagra|poleca|poleci|propon|typ(?:y|ow)\b|kupon/, // "co dziś obstawić?" is no question
  WHAT = /^\W*(?:a )?(?:co (?:to|znacz|oznacz)|jak (?:to )?dzia)/; // but "co to jest AKO?" is one
// room: { match: whose card this is, or null; was: the coupon that is spoken of (before()); told: [{ of, picks }], what
// the answers since then were about; seen: the coupons that were shown }
// -> { ...wish.read(), about, asks, clear, match }. about: does it speak of a coupon? asks: is it a question? clear: was
// all of it understood? match: the one that a question is about
export function understand(text, { match = null, was = null, told = [] } = {}) {
  const said = plain(text),
    spoken = match ?? (was?.wish.one ? by(was.wish.one) : null), // "dodaj btts" to a coupon from one match
    x = read(text, { board: app.board, now: app.now, near: app.about.near_days, match: spoken }),
    { wish: w, orders: o } = x,
    asks = WHAT.test(said) || (ASKS.test(said) && !ADVICE.test(said) && !o.make),
    changes = o.other || o.same || o.turn !== 1 || o.more || o.off.length || o.nth.length,
    whole = Object.entries(w).some(([k, v]) => !["fixed", "with", "not"].includes(k) && (Array.isArray(v) ? v.length : v)), // prettier-ignore
    filters = whole || Object.values(w.not).some(v => v.length);
  // "sklej z tego kupon": of what the last answers have said, the main pick of each
  if (o.those && !Object.keys(w.fixed).length)
    for (const { of, picks } of told) if (by(of)) w.fixed[of] = joined(by(of), [...(w.fixed[of] ?? []), picks[0]]);
  // "zamień drugi": of the coupon as it stands on the screen
  const shown = was && !was.wish.one ? Object.keys(was.picks) : [];
  for (const [n, word] of o.nth) (shown.at(n) ? o.off : x.unknown).push(shown.at(n) ?? word);
  const named = [...Object.keys(w.fixed), ...w.with],
    picks = Object.values(w.fixed).flat().length,
    here = match && !o.games && !w.days && !w.leagues.length && named.every(id => id === match.match_id);
  if (here && !w.one) w.one = match.match_id; // on the card of a match a coupon is from this match
  const asked = o.make || o.fresh || o.add || o.swap || (was && changes),
    enough = match ? picks > 1 || w.odds || w.count || (was && filters) : named.length || filters || o.off.length;
  return {
    ...x,
    about: Boolean(!WHAT.test(said) && (x.trouble || asked || (!asks && enough))),
    asks,
    clear: !x.unknown.length,
    match: asks && named.length === 1 ? by(named[0]) : match,
  };
}

// ---- the wish in words, so that the reader sees what the program has understood
const short = x => number(x).replace(/,00$|(?<=,\d)0$/, ""); // 5 and 7,9, not 5,00 and 7,90
const span = ([a, b]) => (a && b ? (a === b ? `około ${short(a)}` : `${short(a)}–${short(b)}`) : a ? `od ${short(a)}` : `do ${short(b)}`); // prettier-ignore
const time = h => `${Math.floor(h + 0.01)}:${String(Math.round((h + 0.01 - Math.floor(h + 0.01)) * 60)).padStart(2, "0")}`; // prettier-ignore
const league = code => app.board.find(m => m.league === code)?.league_name ?? LEAGUES[code]?.[0] ?? code;
const kindName = k =>
  KIND_NAMES[k] ??
  (k.endsWith("@") ? `${deedName(k.slice(0, -1)).toLowerCase()} zawodnika` : k === "X" ? "remis" : pickName(k));
function daysName(days) {
  const names = days.map(d => dayShort(`${d}T12:00`)),
    row = days.every((d, k) => !k || Date.parse(d) - Date.parse(days[k - 1]) === 864e5);
  return days.length > 2 && row ? `${names[0]} – ${names.at(-1)}` : names.join(" i ");
}
function terms(w) {
  const { one, not } = w,
    n = w.count && (w.count[0] === w.count[1] ? w.count[0] : null),
    said = one ? k => count(k, "typ", "typy", "typów") : games;
  return [
    one && (by(one) ? `mecz ${title(by(one))}` : "z jednego meczu"),
    w.count && (n ? said(n) : `${w.count[0]}–${said(w.count[1])}`),
    w.days && (w.days === "all" ? "wszystkie dni" : daysName(w.days)),
    w.hours && (w.hours[1] >= 24 ? `od ${time(w.hours[0])}` : w.hours[0] <= 0 ? `do ${time(w.hours[1])}` : w.hours[1] - w.hours[0] < 0.1 ? `o ${time(w.hours[0])}` : `${time(w.hours[0])}–${time(w.hours[1])}`), // prettier-ignore
    w.leagues.length && w.leagues.map(league).join(", "),
    !one && w.with.length && `z meczem ${w.with.map(by).filter(Boolean).map(title).join(" i ")}`,
    w.kinds.length && w.kinds.map(kindName).join(", "),
    w.odds && `kurs ${span(w.odds)}`,
    w.each && `każdy typ po ${span(w.each)}`,
    w.least && `każdy typ z szansą od ${percent(w.least)}`,
    w.style === "safe" && "jak najpewniej",
    w.style === "risky" && "z wysokim kursem",
    w.value && "tylko opłacalne kursy",
    w.stake && `za ${zloty(w.stake)}`,
    not.leagues.length && `bez: ${not.leagues.map(league).join(", ")}`,
    not.kinds.length && `bez: ${not.kinds.map(kindName).join(", ")}`,
  ].filter(Boolean);
}

// ---- the answer
const WHY = {
  leagues: w => `W tych danych nie ma teraz takich meczów: ${w.leagues.map(league).join(", ")}.`,
  days: (w, m) => `Nikt wtedy nie gra (${daysName(w.days ?? [])}).${m ? ` Najbliżej: ${title(m)}, ${dayShort(m.kickoff)}, ${clock(m.kickoff)}.` : ""}`, // prettier-ignore
  hours: (_, m) => `O tej porze nikt nie gra.${m ? ` Najbliżej: ${title(m)}, ${dayShort(m.kickoff)}, ${clock(m.kickoff)}.` : ""}`, // prettier-ignore
  one: () => "Z tego meczu nie da się złożyć takiego kuponu. Zmień kurs albo rodzaj typów.",
  goals: () => "W tych meczach prognoza goli nie jest lepsza od średniej ligowej, więc typów na gole nie układam.",
  value: () =>
    "Żaden znany kurs nie daje teraz zysku po podatku, więc opłacalnego kuponu uczciwie nie złożę. Mogę złożyć najpewniejszy albo o kursie, jaki podasz.",
  picks: () => "Nie znajduję typów, które spełniają wszystkie warunki. Zmień kurs, dni albo rodzaj typów.",
};
const EXAMPLE = "„3 mecze na jutro, kurs około 5, bez remisów” albo „Leeds wygra i Celtic wygra”";
export const HELP = `Nie wiem, co ma być na kuponie. Napisz na przykład: ${EXAMPLE}.`;
const ASIDE = `Na to sam nie odpowiem: tu składam kupony. Napisz na przykład: ${EXAMPLE}.`;
const doubt = ([word, names]) =>
  word ? `Nie wiem, o kogo chodzi. „${upper(word)}” to ${names.slice(0, 4).join(" czy ")}?` : `Kto ma wygrać: ${names.join(" czy ")}?`; // prettier-ignore

// What is asked for and the program has no numbers for
export const lacks = x =>
  [
    x.abroad.length && `Tych rozgrywek program nie liczy: ${list(x.abroad)}. Zna: ${[...new Set(app.board.map(m => m.league_name))].join(", ")}.`, // prettier-ignore
    x.never.length && `Tego program nie liczy: ${list(x.never)}. Układam typy na wynik, gole i zawodników.`,
  ].filter(Boolean);

// x: what understand() or heard() has found -> a turn of the conversation: { who, text, coupon }. coupon: { picks, wish,
// own }; own: every pick was named by the reader. say: what Claude says to it
export function answer(x, { was = null, seen = [], say = "", who = "program" } = {}) {
  const told = (...lines) => ({ who, text: [say, ...lines.flat()].filter(Boolean).join("\n") });
  if (x.trouble) return told(`Kuponu na odrobienie strat nie ułożę: tak traci się najszybciej. ${HELPLINE}`);
  const { wish: w, kept } = follow(x, was, app.board),
    lost = [];
  for (const [id, picks] of Object.entries(w.fixed)) {
    if (!by(id)) continue;
    w.fixed[id] = joined(by(id), picks);
    if (w.fixed[id].length < new Set(picks).size) lost.push(title(by(id)));
  }
  const heard = terms(w),
    named = Object.keys(w.fixed).length + w.with.length,
    wishes = named || heard.length || w.not.matches.length || x.orders.make || x.orders.add,
    wanted = x.about !== false && wishes,
    lacking = lacks(x),
    elsewhere = !named && ((x.abroad.length && !w.leagues.length) || (x.never.length && !w.kinds.length)),
    missed = [
      ...x.doubts.map(doubt),
      x.unknown.length && `Tych słów nie znam${wanted ? ", więc pomijam" : ""}: ${list(x.unknown)}.`,
      lost.length && `Typy z meczu ${lost.join(" i ")} wykluczają się albo powtarzają, więc zostaje późniejszy.`,
    ];
  if (lacking.length && (!wanted || elsewhere)) return told(lacking); // a coupon of something else would be no answer
  if (x.doubts.length && (!wanted || !(named || heard.length))) return told(missed); // first of all: who is meant?
  if (!wanted) return told(x.asks ? [] : missed, !say && (x.asks ? ASIDE : HELP));
  const other = x.orders.other,
    avoid = other ? seen.flatMap(p => Object.entries(p).flatMap(([id, picks]) => picks.map(k => [id, k]))) : [],
    c = compose(w, { board: app.board, near: near(), avoid });
  if (c.why) {
    const none = "Innego takiego kuponu już nie znajduję. Zmień coś w opisie, np. kurs albo dni.";
    return told(other && avoid.length ? none : WHY[c.why](w, c.soon), lacking, missed);
  }
  const own = Object.entries(c.picks).every(([id, picks]) => picks.every(p => kept.fixed[id]?.includes(p))),
    n = Object.keys(c.picks).length,
    still = own && !w.stake && !begins(x, was) && JSON.stringify(c.picks) === JSON.stringify(was.picks),
    mine = still ? "Te typy są Twoje, więc zostają. Napisz, co dodać, wyrzucić albo zamienić." : `Oto kupon z tych typów${w.stake ? ` za ${zloty(w.stake)}` : ""}.`,
    found = own ? mine : heard.length ? `Szukałem tak: ${heard.join("; ")}.` : `Bez innych życzeń wybrałem ${games(n)} z najbliższych dni.`; // prettier-ignore
  return {
    ...told((!say || heard.length > 0) && found, c.notes, lacking, missed),
    coupon: { picks: c.picks, wish: { ...kept, one: w.one && Object.keys(c.picks)[0] }, own },
  };
}
// The coupon that the next sentence is about: the last one that was shown, or what the reader has made of it since
export function before(turns) {
  const last = turns.findLast(x => x.coupon),
    mine = st.slip.picks,
    picks = Object.keys(mine).length && (!last || last.taken) ? mine : last?.coupon.picks;
  if (!picks || !Object.keys(picks).some(by)) return null;
  const left = Object.fromEntries(Object.entries(picks).filter(([id]) => by(id)));
  return { picks: left, wish: last?.coupon.wish ?? empty(), odds: pays(app.board, left).odds };
}

// ---- how a coupon looks in the conversation
export const taken = ({ picks }) => Object.entries(picks).every(([id, x]) => x.every(p => onSlip(id, p)));
export function card({ coupon }, k, { match = null, last = false } = {}) {
  const x = judge(app.board, coupon.picks);
  if (!x.legs.length) return warn("Te mecze już się zaczęły.");
  const picks = Object.fromEntries(x.legs.map(l => [l.match_id, l.picks])),
    p = pays(app.board, picks),
    w = worth(x.win, x.low, p.odds, st.tax),
    many = x.legs.length > 1,
    back = `z każdych 100 zł wraca średnio ${backOf(w.ev)}`,
    known = [...new Set(p.legs.map(l => l.by).filter(Boolean))].map(bookName);
  const said =
    w.ev < 0
      ? `Po takim kursie na dłuższą metę się traci: ${back}.`
      : `Po takim kursie ${back}, ${p.known ? PAPER : "ale to kurs oszacowany: sprawdź go u bukmachera"}.`;
  const hints = [
    x.gone.length || x.out.length ? warn("Części typów już nie ma: mecz się zaczął albo zawodnik nie gra.") : "",
    note(
      p.known
        ? `Kursy: ${esc(known.join(", "))}. U Twojego bukmachera będą trochę inne.`
        : `Kurs to szacunek${known.length ? ` z kursów ${esc(known.join(", "))}` : ""} i zwykłej marży bukmacherów${many ? "" : ", a za kilka typów z jednego meczu każdy płaci po swojemu"}. Swój wpiszesz na kuponie.`,
    ),
    withPlayers(x.legs) ? note("Szansa zawodnika dotyczy meczu, w którym zagra od początku.") : "",
  ];
  const take = taken(coupon) ? '<p class="taken">✓ Jest na Twoim kuponie</p>' : button("glue", match ? "Na mój kupon" : "Weź ten kupon", "main", { n: k }), // prettier-ignore
    other = last && !coupon.own ? button("say", "Inny zestaw", "", { q: "inny zestaw" }) : "";
  return ticket(
    `<h3>${many ? games(x.legs.length) : count(x.legs[0].picks.length, "typ", "typy", "typów")}</h3><span class="muted small">${esc(oftenLine(x.win))}</span>`,
    legs({ legs: x.legs.map((l, i) => ({ ...l, [p.legs[i].by ? "odds" : "near"]: p.legs[i].odds })) }),
    `${tiles([
      [percent(x.win, x.win >= 0.095 ? 0 : 1), "szansa, że wejdzie cały"],
      [
        number(p.odds, p.odds < 100 ? 2 : 0),
        p.known && known.length === 1 ? `tyle daje ${known[0]}` : "tyle mniej więcej da bukmacher",
      ],
      [number(w.min_odds, w.min_odds < 100 ? 2 : 0), "od takiego kursu się opłaca"],
    ])}<p class="verdict ${w.ev < 0 ? "bad" : "warn"}">${esc(said)}</p>${hints.join("")}<div class="buttons">${take}${other}</div>`,
  );
}
// What to say next, one tap each
export function next(turn, match) {
  if (!turn?.coupon) return [];
  const { picks, wish, own } = turn.coupon,
    size = Object.keys(picks).length;
  if (own) return [match || size === 1 ? "jeszcze jeden typ" : "jeszcze jeden mecz"];
  return ["pewniejszy", "wyższy kurs", wish.one || match ? "jeszcze jeden typ" : size < 12 && "jeszcze jeden mecz", !wish.kinds.length && "tylko gole"].filter(Boolean); // prettier-ignore
}
// What to begin with. The day is the first one with enough matches
export function examples() {
  const today = dayName(app.now),
    soon = near(),
    day = soon.filter(m => dayName(m.kickoff) === today).length > 2 ? " na dziś" : "",
    good = soon.filter(x => x.offers.length && x.shots),
    m = good.find(x => TOP.includes(x.league)) ?? good[0] ?? soon[0];
  return [`3 pewniaki${day}`, "kurs około 5", "same gole, kurs 3–4", m && `bet builder: ${title(m)}`].filter(Boolean);
}

// ---------------------------------------------------------------- with Claude

const KINDS = `"1" gospodarz wygra, "X" remis, "2" gość wygra, "1X", "12", "X2", "over_1.5" (gole powyżej 1,5; tak samo over_0.5–over_4.5 i under_…), "btts_yes" obie strzelą, "btts_no", "home_over_0.5" gospodarz strzeli (tak samo away_…, …_over_1.5), "h1_over_0.5" gol w 1. połowie (h2_… w 2.), "favourite" wygra faworyt, "goals_1@" gol dowolnego zawodnika, "shots_1@" strzał, "shots_2@" 2+ strzały, "target_1@" celny strzał, "assists_1@" asysta`;
const line = (m, k) => `${k + 1} | ${title(m)} | ${dayShort(m.kickoff)} ${clock(m.kickoff)} | ${m.league}`;
const pickLines = picks =>
  Object.entries(picks)
    .filter(([id]) => by(id))
    .map(([id, x]) => {
      const m = by(id),
        who = Object.fromEntries(m.people.map(p => [p.id, p.name]));
      return `${title(m)}: ${x.map(p => pickName(p, m.home, m.away, who)).join(" + ")}`;
    });
// What Claude reads: the rules, the matches without any number, and what has been said
export function prompt(turns, was) {
  const rules = `Jesteś pomocnikiem w aplikacji „Model piłkarski”. Ktoś opisuje po polsku kupon, jaki chce złożyć, a Ty zamieniasz opis na JSON. Typy dobiera potem program ze swoich szans i kursów, których tu nie masz, więc niczego nie zgaduj i nie obiecuj zysku.
Odpowiedz samym JSON-em: {"say": "…", "coupon": {…} albo null}
- "say": jedno krótkie zdanie po polsku: jak rozumiesz prośbę, bez liczb, których nikt nie podał. Gdy to nie jest prośba o kupon, odpowiedz w "say" najwyżej trzema zdaniami, a "coupon" daj null. Wyników, składów i nowin nie podawaj z pamięci. O szanse w konkretnym meczu odeślij do jego karty.
- Komuś, kto pisze o odrabianiu strat, długach albo o tym, że nie może przestać, nie układaj kuponu, tylko podaj w "say" tę pomoc: ${HELPLINE}
- "coupon" zawiera tylko to, o co ktoś prosi, a gdy zmienia poprzedni kupon, wszystko, co ma obowiązywać po zmianie:
  "matches": [od, do] ile meczów, "odds": [od, do] kurs całego kuponu (jedna liczba: dwa razy ta sama, brak końca: null), "each_odds": [od, do] kurs każdego typu, "each_chance": najmniejsza szansa każdego typu, np. 0.6, "days": ["RRRR-MM-DD"], "hours": [od, do], "leagues": [kody], "no_leagues": [kody], "kinds": [rodzaje typów], "no_kinds": [rodzaje], "picks": [{"match": numer, "pick": "typ słowami, np. Leeds wygra, powyżej 2,5 gola, Haaland strzeli gola"}], "must": [numery meczów, które mają być, z dowolnym typem], "without": [numery meczów], "one_match": numer meczu, z którego mają być wszystkie typy, "style": "safe" (jak najpewniej) albo "risky", "stake": stawka w złotych.
Rodzaje typów: ${KINDS}.
Dziś jest ${dayName(app.now)}, ${clock(app.now)} (${local(app.now).slice(0, 10)}).
Ligi: ${[...new Map(app.board.map(m => [m.league, m.league_name]))].map(x => x.join(" ")).join(", ")}.
MECZE: numer | gospodarz – gość | kiedy | liga
${app.board.map(line).join("\n")}`;
  const now = was && Object.keys(was.picks).length ? `\nOBECNY KUPON:\n${pickLines(was.picks).join("\n")}\nZ życzenia: ${terms(was.wish).join("; ") || "–"}` : ""; // prettier-ignore
  return [
    { role: "user", content: rules + now },
    ...turns.map(x => ({
      role: x.who === "me" ? "user" : "assistant",
      content: x.coupon ? `${x.text}\n${pickLines(x.coupon.picks).join("\n")}` : x.text,
    })),
  ];
}
// Claude's JSON -> what understand() gives. Only what the program knows is taken over
export function heard(json) {
  const c = json?.coupon,
    out = { wish: empty(), orders: { ...orders(), make: true, fresh: true }, unknown: [], never: [], abroad: [], doubts: [] }, // prettier-ignore
    w = out.wish;
  if (!c || typeof c !== "object") return null;
  const num = v => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null),
    pair = (v, top) => {
      const [a, b] = Array.isArray(v) ? [num(v[0]), num(v[1])] : [num(v), num(v)];
      return (a || b) && !((a ?? 0) > top || (b ?? 0) > top)
        ? a && b
          ? [Math.min(a, b), Math.max(a, b)]
          : [a, b]
        : null;
    },
    match = v => app.board[Math.round(num(v) ?? 0) - 1],
    texts = v => (Array.isArray(v) ? v.filter(x => typeof x === "string") : []),
    codes = v => texts(v).filter(x => LEAGUES[x]),
    usual = pick => /^(?:1|X|2|1X|12|X2|btts_(?:yes|no)|(?:home_|away_|h[12]_)?(?:over|under)_\d\.5|goals_\d_\d|(?:goals|shots|target|assists|points)_[1-5]@)$/.test(pick) || pick in FAMILIES, // prettier-ignore
    many = pair(c.matches, 12);
  w.count = many && [Math.max(1, Math.round(many[0] ?? many[1])), Math.max(1, Math.round(many[1] ?? many[0]))];
  w.odds = pair(c.odds, 100000);
  w.each = pair(c.each_odds, 1000);
  w.least = num(c.each_chance) && c.each_chance < 1 ? c.each_chance : null;
  const days = texts(c.days).filter(x => /^20\d\d-\d\d-\d\d$/.test(x));
  w.days = days.length ? days.sort() : null;
  w.hours = Array.isArray(c.hours) && c.hours.length === 2 && c.hours.every(h => typeof h === "number" && h >= 0 && h <= 24) ? c.hours : null; // prettier-ignore
  w.leagues = codes(c.leagues);
  w.not.leagues = codes(c.no_leagues);
  w.kinds = texts(c.kinds).filter(usual);
  w.not.kinds = texts(c.no_kinds).filter(usual);
  w.style = ["safe", "risky"].includes(c.style) ? c.style : "";
  w.stake = num(c.stake);
  w.one = match(c.one_match)?.match_id ?? null;
  w.not.matches = (Array.isArray(c.without) ? c.without : []).map(match).filter(Boolean).map(m => m.match_id); // prettier-ignore
  for (const x of Array.isArray(c.picks) ? c.picks : []) {
    const m = match(x?.match);
    if (!m || typeof x.pick !== "string") continue;
    const own = read(x.pick, { board: app.board, now: app.now, match: m }).wish.fixed[m.match_id];
    if (own) w.fixed[m.match_id] = [...(w.fixed[m.match_id] ?? []), ...own];
    else out.unknown.push(x.pick);
  }
  w.with = (Array.isArray(c.must) ? c.must : []).map(match).filter(m => m && !w.fixed[m.match_id]).map(m => m.match_id); // prettier-ignore
  return out;
}

// For an app that gets it as a message (the phone's): the description with the matches and what the program thinks of
// them. The answer comes back as lines that wish.js reads.
const MAIN = ["1", "X", "2", "1X", "X2", "over_1.5", "over_2.5", "under_2.5", "under_3.5", "btts_yes", "btts_no"];
export function handover(text, was = null) {
  const x = understand(text ?? "", { was }),
    { leagues, days } = x.wish;
  if (x.asks && !x.about) return `${text}\n\nOdpowiedz krótko i po polsku.`;
  const now = text && !begins(x, was) ? was.picks : {}, // "wyższy kurs", but of which coupon?
    mine = app.board.filter(m => now[m.match_id]),
    wished = app.board.filter(m => (!leagues.length || leagues.includes(m.league)) && (!Array.isArray(days) || days.includes(local(m.kickoff).slice(0, 10)))), // prettier-ignore
    more = wished.length && (leagues.length || days) ? wished : near(),
    some = [...new Set([...mine, ...more])].slice(0, 25);
  const row = m => `- ${title(m)} (${moment(m.kickoff)}, ${m.league_name}): ${MAIN.map(p => `${pickName(p, m.home, m.away)} ${percent(m.chances[p].p)}`).join(", ")}`; // prettier-ignore
  return `${text || "Złóż mi kupon z 3 meczów."}${mine.length ? `\n\nObecny kupon:\n${pickLines(now).join("\n")}` : ""}

Złóż ten kupon tylko z meczów i typów z listy poniżej, z szansami programu „Model piłkarski”. Bukmacher daje zwykle kurs około ${number(1 / margin(app.board))} podzielone przez szansę. Odpowiedz samymi wierszami „Gospodarz – Gość: typ”, słowami z listy, bez niczego więcej: wkleję je z powrotem do aplikacji.

${some.map(row).join("\n")}`;
}
