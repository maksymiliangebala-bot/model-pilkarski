/** A coupon of a bookmaker, from the text of its screenshot (scan.js) or from pasted text. Nothing here is saved: the
 * result is a proposal that the user checks and corrects.
 *
 * read(page, known, now) -> { status, bookmaker, tax, stake, odds, paid, made_at, legs, doubts }
 *   legs: [{ home, away, when, score, league, odds, mark, match, picks: [{ text, picks, mark, who }] }]
 *   match: the match of `known` that is meant, or null; picks: names of the program's picks, or null if it knows none
 *   status: open | won | lost | void | cashed | "" ; mark: won | lost | ""; times are those of the screenshot
 * known: [{ match_id, league, home, away, kickoff, also: [[names], [names]], people: [{ id, name, side }] }]
 *
 * General rules, no templates: a match is "one club - another", what stands near it belongs to it, money has labels,
 * and stake x odds x tax must give the win. Tried on real STS coupons and on made-up ones in other layouts. */

const BOOKS = ["STS", "Superbet", "Fortuna", "Betclic", "forBET", "LV BET", "Betfan", "Totalbet", "eToto", "Fuksiarz",
  "PZBuk", "ComeOn", "GoBet", "Betters", "Admiral Bet", "Lebull"]; // prettier-ignore
const MONTHS = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paz", "lis", "gru"];
const CITIES = Object.fromEntries(
  `monachium munich, madryt madrid, lizbona lisbon, mediolan milan, turyn turin, rzym roma, neapol napoli, marsylia
  marseille, nicea nice, kolonia koln, lipsk leipzig, brugia brugge, brugge bruges, kopenhaga copenhagen, sewilla sevilla,
  ateny athens, pireus piraeus, saloniki salonika, wieden wien, bazylea basel, zurych zurich, berno bern, genewa geneve,
  moguncja mainz, fryburg freiburg, brema bremen, hamburg hamburger, genua genoa, bolonia bologna, werona verona,
  florencja fiorentina, stambul istanbul, antwerpia antwerp, bruksela brussels, bukareszt bucharest, lozanna lausanne,
  lucerna luzern, strasburg strasbourg, walencja valencia, warsaw warszawa, amsterdam ajax, eindhoven psv, gandawa gent`
    .split(/,\s*/).map((x) => x.split(/\s+/)),
); // prettier-ignore
const LIGHT = new Set(("fc cf sc ac afc cfc as ss ssc us sv vfb vfl tsg bc cd ud rc ca kv kaa krc rsc kvc sk fk if bk ff rb " +
  "ks mks gks rks lks fsv 1 04 05 09 1899 1907 1913 1846 club de the").split(" ")); // prettier-ignore
const HALF = new Set("united city town real sporting athletic atletico royal union racing dynamo olympique".split(" "));
const LEAGUES = new RegExp(`\\b(lig[aię]|league|ligue|puchar|cup|copa|coupe|pokal|mistrzostw|ekstraklasa|serie [abc]|
  |division|klasa|championship|bundesliga|eredivisie|eliteserien|superliga|allsvenskan|segunda|primeira|towarzysk|
  |kwalifikacje|eliminacje|premiership|conference|mls)`.replace(/\n\s*\|?/g, "")); // prettier-ignore
const COUNTRIES = new Set(`polska anglia hiszpania wlochy niemcy francja portugalia holandia belgia turcja grecja austria
  szwajcaria dania norwegia szwecja szkocja irlandia walia czechy slowacja wegry rumunia bulgaria serbia chorwacja slowenia
  ukraina finlandia islandia cypr izrael brazylia argentyna usa meksyk japonia australia chile kolumbia europa swiat
  miedzynarodowe`.split(/\s+/)); // prettier-ignore
const SPORTS = /\b(pi[lt]ka no[zc]na|tenis|koszykowka|siatkowka|hokej|futsal|esport|reczna)\b/;
const NOISE = /udostepnij|dodaj kupon|kod kreskowy|skopiuj|kopiuj|szczegoly|powtorz|postaw ponownie|statystyki|transmisja|pokaz|ukryj|zamknij|wydarzenie|^(data|typ|wynik|kurs|mecz|liga|sport)$|bet ?builder|superkombinacja|mycombi|kreator zakladow|^(ako|solo|system|pojedynczy)\b|podatek/;
const MONEY = /(\d{1,3}(?:[ .]\d{3})+|\d+)(?:[.,](\d{2}))?\s*(?:z[lł1i]|pln)(?![a-z])/;
const STATES = [
  ["open", /\b(otwart[ya]|oczekujac[ya]|nierozliczon[ya]|w grze|w trakcie|aktywn[ya]|trwa)\b/],
  ["lost", /\bprzegran[ya]\b/],
  ["cashed", /\b(cash ?out|wyplacony)\b/],
  ["void", /\b(zwrot|zwrocon[ya]|anulowan[ya]|uniewaznion[ya])\b/],
  ["won", /\bwygran[ya]\b/],
];
const LABELS = {
  win: /\b(?:(?:mozliwa|potencjalna|ewentualna|maksymalna|przewidywana|max\.?) (?:wygrana|wyplata)|(?:bylo )?do wygrania|mozesz wygrac|wygrana (?:mozliwa|potencjalna|ewentualna))\b/,
  paid: /\b(?:wyplacon[aoy]|wyplata|otrzyman[aoy]|wygrana|zwrot|cash ?out)\b/,
  stake: /\b(?:stawka(?: calkowita| laczna)?|wklad|postawion[aoe] kwota|kwota(?: zakladu)?|postawiono)\b/,
  odds: /\b(?:kurs(?: calkowity| laczny| ako| koncowy| razem| kuponu)|(?:laczny|calkowity) kurs|ako)\b/,
  price: /\bkurs\b/,
  made: /\b(?:data )?(?:zawarcia|postawienia|zlozenia|utworzenia)\b|\b(?:postawion[yoa]|zawart[yoa]|zlozon[yoa])\b/,
};

/** Lower case without Polish and other marks. */
export const plain = (s) =>
  s.toLowerCase().replace(/ł/g, "l").replace(/ø/g, "o").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/ı/g, "i")
    .replace(/[đð]/g, "d").replace(/þ/g, "th").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim(); // prettier-ignore

/** Without the signs that icons leave behind at both ends. */
const clean = (s) => s.replace(/^[^\p{L}\d(+\-–]+|[^\p{L}\d)+.]+$/gu, "").replace(/\s+/g, " ").trim();
const number = (whole, rest = "00") => +`${whole.replace(/[ .]/g, "")}.${rest}`;

// ---------------------------------------------------------------- names of clubs and players

/** At most one letter differs (two in a long word), or one is the beginning of the other. */
export function same(a, b) {
  if (a === b) return 1;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  if (s.length >= 3 && l.startsWith(s)) return 0.9;
  if (s.length < 4 || l.length - s.length > 1) return 0;
  let row = Array.from({ length: l.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    const next = [i];
    for (let j = 1; j <= l.length; j++)
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (s[i - 1] !== l[j - 1])));
    row = next;
  }
  return row.at(-1) <= (s.length >= 8 ? 2 : 1) ? 0.85 : 0;
}

export const words = (s) =>
  plain(s).replace(/['’.]/g, "").split(/[^a-z0-9]+/).filter(Boolean)
    .map((w) => CITIES[w] ?? { utd: "united", man: "manchester", st: "saint", mgladbach: "monchengladbach" }[w] ?? w); // prettier-ignore
export const weight = (w) => (LIGHT.has(w) ? 0.1 : HALF.has(w) ? 0.5 : 1);
const total = (list) => list.reduce((s, w) => s + weight(w), 0);

/** How alike two names are, 0 to 1. "City" is not "United": what is left over on both sides counts against them. */
export function alike(a, b) {
  const [x, y] = [words(a), words(b)];
  const left = [...y];
  let [hit, over] = [0, false];
  for (const w of x) {
    let [best, at] = [0, -1];
    left.forEach((v, i) => {
      const s = same(w, v) * Math.min(weight(w), weight(v));
      if (s > best) [best, at] = [s, i];
    });
    if (at >= 0) left.splice(at, 1);
    else over ||= weight(w) > 0.2;
    hit += best;
  }
  const both = over && left.some((w) => weight(w) > 0.2);
  return total(x) + total(y) ? ((both ? 1.2 : 2) * hit) / (total(x) + total(y)) : 0;
}

/** Does every word of a part belong to the name? */
const within = (part, name) => {
  const full = words(name);
  return words(part).every((w) => full.some((v) => same(w, v)));
};

const likest = (name, names) => Math.max(0, ...names.map((n) => alike(name, n)));

const LOCAL = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" });
/** Time in Poland as YYYY-MM-DDTHH:MM. */
export const local = (utc) => LOCAL.format(new Date(/Z|[+-]\d\d:\d\d$/.test(utc) ? utc : `${utc}Z`)).replace(" ", "T");

/** The known match that is meant, or null. Both clubs must fit, and better than in any other match. */
export function meant(leg, known) {
  const day = (t) => Date.parse(`${t.slice(0, 10)}T12:00Z`) / 864e5;
  const found = [];
  for (const m of known) {
    const at = local(m.kickoff);
    if (leg.when && Math.abs(day(at) - day(leg.when)) > 1) continue;
    const [h, a] = [likest(leg.home, m.also[0]), likest(leg.away, m.also[1])];
    const near = !leg.when ? 0 : at === leg.when ? 0.3 : at.slice(0, 10) === leg.when.slice(0, 10) ? 0.1 : -0.1;
    if (Math.min(h, a) >= (near > 0.2 ? 0.45 : 0.6)) found.push([h + a + near, m]);
  }
  found.sort((x, y) => y[0] - x[0]);
  return found.length && (found.length === 1 || found[0][0] - found[1][0] > 0.15) ? found[0][1] : null;
}

/** The player whose surname stands in the text, and the text without the name. */
function player(text, people) {
  const said = [...text.matchAll(/[a-z][a-z'-]*/g)].map((m) => ({ w: m[0], at: m.index }));
  let best = null;
  for (const p of people) {
    const names = plain(p.name).split(/[\s.]+/).filter(Boolean);
    const hits = names.map((n) => said.find((x) => x.w === n) ?? (n.length > 4 && said.find((x) => same(x.w, n) > 0.8)));
    if (!hits.at(-1) && !(names.length > 2 && hits.filter(Boolean).length > 1)) continue;
    const score = hits.reduce((s, x, i) => s + (x ? (x.w === names[i] ? 1 : 0.8) : names[i].length === 1 ? 0 : -0.3), 0);
    if (!best || score > best.score) best = { p, score, hits, twin: false };
    else if (score === best.score) best.twin = true;
  }
  if (!best || best.twin) return null;
  let rest = text;
  for (const x of best.hits) if (x) rest = rest.replace(x.w, " ");
  for (const n of plain(best.p.name).split(" ")) rest = rest.replace(new RegExp(`\\b${n[0]}\\.`), " "); // "K. Havertz"
  return { ...best.p, rest };
}

// ---------------------------------------------------------------- picks

const UNKNOWN = /rozn|kart|faul|spalon|\baut|karn|dogryw|awans|minut|pierwsz\w* gol|ostatni\w* gol|do zera|interwenc|posiadan|slup|\bvar\b|podan|odbior|wslizg|sprint|zmian/;
const RULES = /\((?:z wylaczeniem|bez) dogrywki\)|\b(?:bez dogrywki|w regulaminowym czasie(?: gry)?|90 ?min\w*|reg\. czas)\b/g;

const VOCABULARY = `asysta asysty bramek bramka bramki celne celny dokladny druzyna druzyny goli gole gola handicap koncowy
  liczba meczu ponizej polowa powyzej podwojna rezultat rozne roznych rzuty rzutow strzaly strzalow strzela strzeli szansa
  wiecej wygra wynik zawodnik zwyciezca remis kartki kartek`.split(/\s+/);
/** Longer words that differ from one of ours by a letter were read wrong. */
const spell = (t) =>
  t.replace(/[a-z]{5,}/g, (w) => (VOCABULARY.includes(w) ? w : VOCABULARY.find((v) => v.length > 4 && Math.abs(v.length - w.length) < 2 && !v.startsWith(w) && !w.startsWith(v) && v[0] === w[0] && same(v, w) > 0.8) ?? w));

/** What a line of a coupon says in the program's names: { picks, who, bare } or null. bare: only an answer such as "Tak"
 * or "Powyżej 2.5", without the question. Every word must be understood; a guess would settle a coupon wrongly. */
export function parse(text, home = "", away = "", people = []) {
  let t = spell(plain(text)).replace(RULES, " ").replace(/(\d),(\d)/g, "$1.$2").replace(/[|"„”]/g, " ");
  if (UNKNOWN.test(t)) return null;
  const eat = (re) => {
    const m = t.match(re);
    if (m) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`;
    return m;
  };
  const left = () => t.replace(/\b(w|mecz\w*|spotkani\w*|zaklad\w*|typ|laczn\w*|calkowit\w*)\b/g, " ").replace(/[\s:;,.()\-/•·?]+/g, " ").trim(); // prettier-ignore
  const all = (...picks) => ({ picks, who: {}, bare: false });

  const p = player(t, people);
  if (p) {
    t = p.rest;
    const target = eat(/\bstrzal\w* (celn\w*|na bramke|w swiatlo( bramki)?)|\bceln\w* strzal\w*/);
    const kind = target ? "target" : eat(/\b(odda\w* )?strzal\w*/) ? "shots"
      : eat(/\b(gol\w*|bramk\w*)\s*(lub|albo|\/|i\/lub)\s*asyst\w*/) ? "points" : eat(/\basyst\w*/) ? "assists"
      : eat(/\b(strzel\w*( (gola|bramke))?|zdobedzie (gola|bramke)|gol\w*|bramk\w*)\b/) ? "goals" : null; // prettier-ignore
    eat(/\b(strzal\w*|gol\w*)\b/); // "strzały: 1+ strzał"
    if (!kind) return null;
    const more = eat(/(\d)\s?\+/) ?? eat(/\b(?:co najmniej|minimum|min\.?) (\d)\b/);
    const over = !more && eat(/(?:\b(?:powyzej|over|wiecej niz|ponad)\b|\+)\s*(\d)\.5\b/);
    const n = more ? +more[1] : over ? +over[1] + 1 : ["goals", "assists", "points"].includes(kind) ? 1 : 0;
    eat(/\b(tak|liczba|w dowolnym momencie|w meczu|zawodnik\w*|strzelec|suma)\b/), eat(/\b(liczba|zawodnik\w*|strzelec|gola)\b/);
    return n >= 1 && n <= 9 && !left() ? { picks: [`${kind}_${n}@${p.id}`], who: { [p.id]: p.name }, bare: false } : null;
  }

  // the clubs become @1 and @2
  const said = t.split(" ");
  for (const [mark, name, other] of [["@1", home, away], ["@2", away, home]])
    for (let size = Math.min(5, said.length); name && size > 0; size--)
      for (let i = 0; i + size <= said.length; i++) {
        const part = said.slice(i, i + size).join(" ").replace(/[^a-z0-9 .'-]/g, "");
        if (!/[a-z]{3}/.test(part) || !within(part, name) || alike(part, name) - alike(part, other) < 0.25) continue;
        const end = said[i + size - 1].match(/[:,;.]$/)?.[0] ?? "";
        said.splice(i, size, mark + end);
        size = 0;
        break;
      } // prettier-ignore
  t = said.join(" ").replace(/\b(?:([12])\.? ?druzyn[ay]|druzyn[ay] ([12]))\b/g, (_, a, b) => `@${a ?? b}`)
    .replace(/\bgospodarz\w*\b/g, "@1").replace(/\bgosci?e?\b|\bgosc\b/g, "@2"); // prettier-ignore

  // "1 i powyżej 1.5 gola", "Wynik i liczba goli: 1 i +1.5"
  const [, , said2] = t.match(/^(.*(?:wynik|zwyciezca).* (?:i|oraz|&|\/) .*(?:gol|bram).*?): ?(.+)$/) ?? [, , t];
  const two = said2.match(/^(.+?)\s+(?:i|oraz|&)\s+(.+)$/);
  if (two) {
    const parts = two.slice(1).map((x) => parse(x, home, away));
    if (parts.every((x) => x?.picks.length === 1)) return all(...parts.flatMap((x) => x.picks));
  }

  if (eat(/\b(dokladny wynik|wynik dokladny|correct score)\b/)) {
    const s = eat(/\b(\d{1,2})\s?[:-]\s?(\d{1,2})\b/);
    return s && !left() ? all(`score_${+s[1]}:${+s[2]}`) : null;
  }
  const chance = eat(/\bpodwojna szansa\b|\bdouble chance\b/);
  const pair = eat(/\b(1x|x2|12)\b/) ?? eat(/(@1|@2|remis|x|1|2) lub (remis|x|@1|@2|1|2)\b/);
  if (pair) {
    const code = !pair[2] ? pair[1].toUpperCase() : !/remis|x/.test(pair[0]) ? "12" : /1/.test(pair[0]) ? "1X" : "X2";
    return left() ? null : { ...all(code), bare: !chance };
  }
  if (chance) return null;

  const none = eat(/\b(remis nie ma zakladu|remis - zwrot|dnb|draw no bet)\b/);
  const both = eat(/\b(obie (druzyny )?(strzel\w*|zdobed\w*)( (co najmniej )?(jednego )?(gola|bramke))?|btts|gg\/ng)\b/);
  const yes = eat(/\b(tak|yes)\b/);
  const no = !yes && eat(/\b(nie strzel\w*( gola| bramki)?|nie|no)\b/);
  if (both) return left() ? null : { ...all(no ? "btts_no" : "btts_yes"), bare: false };

  const half = eat(/\b(1|2|i|ii|pierwsz\w+|drug\w+)\.? ?(polowa|polowie|polowy|pol\.)/);
  const cap = eat(/\b(ah|handicap( azjatycki)?)\b/);
  const side = eat(/@([12])/);
  const line = eat(/([+-])? ?\(?([+-])?(\d{1,2}\.\d{1,2})\)?(?![\d.])/);
  if (none) {
    const who = side?.[1] ?? eat(/\b([12])\b/)?.[1];
    return who && !line && !left() ? all(`AH_${who === "1" ? "H" : "A"}_+0`) : null;
  }
  if (cap) {
    const sign = line?.[1] ?? line?.[2];
    if (!side || !sign || half || left() || (line[3] * 4) % 1) return null;
    return all(`AH_${side[1] === "1" ? "H" : "A"}_${sign}${+line[3]}`);
  }
  const way = eat(/\b(powyzej|over|wiecej niz|ponad)\b/) ? "over" : eat(/\b(ponizej|under|mniej niz)\b/) ? "under" : "";
  const score = eat(/\b(strzel\w*|zdobed\w*)( co najmniej)?( 1| jednego)? (gola|bramke)\b/);
  const range = eat(/\b(\d) ?- ?(\d) (gol\w*|bram\w*)/) ?? eat(/\bmultigol\w*:? (\d) ?- ?(\d)\b/);
  const more = eat(/\b(\d) ?\+(?!\d)/); // "Gole: 3+"
  const goals = eat(/\b(liczba |suma |ilosc )?(strzelonych )?(gol\w*|bram\w*)\b/) || score || range;
  eat(/\b(powyzej\/ponizej|ponizej\/powyzej)\b/), eat(/\b(liczba|suma|ilosc)\b/);
  const before = half ? (/^(1|i|pierwsz\w+)$/.test(half[1]) ? "h1_" : "h2_") : side ? (side[1] === "1" ? "home_" : "away_") : "";
  if (range) return left() || before ? null : all(`goals_${range[1]}_${range[2]}`);
  if (line && !(half && side)) {
    const dir = way || { "+": "over", "-": "under" }[line[1] ?? line[2]] || "";
    if (!dir || line[3] % 1 !== 0.5 || left()) return null;
    return { ...all(`${before}${dir}_${line[3]}`), bare: !goals };
  }
  if (more) return goals && !way && !(half && side) && +more[1] && !left() ? all(`${before}over_${+more[1] - 0.5}`) : null;
  if (score && side && !half && !line) return left() ? null : all(`${before}${no ? "under" : "over"}_0.5`);
  if (no && side && !half && /strzel/.test(no[0])) return left() ? null : all(`${before}under_0.5`);
  if (goals || way || half) return null;

  const asked = eat(/\b(1x2|(koncowy )?(wynik|rezultat)( koncowy)?|zwyciezca|kto wygra|zwyciestwo|wygra(na)?)\b/) || /^\s*mecz\b/.test(t);
  const rest = left();
  const code = side ? { 1: "1", 2: "2" }[side[1]] : { 1: "1", x: "X", 2: "2", remis: "X" }[rest];
  return code && (side ? !rest : true) ? { ...all(code), bare: !asked } : null;
}

/** The picks of one leg from its lines; a question and its answer may stand in two lines, in any order. */
function understand(lines, leg, people) {
  const say = (t) => parse(t, leg.home, leg.away, people);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const [a, b] = [lines[i], lines[i + 1]];
    let own = say(a.text) ?? say(a.text.replace(/\s\S{1,2}$/, "")) ?? say(a.text.replace(/^\S{1,2}\s/, ""));
    const next = b && say(b.text);
    const mark = b ? a.mark || b.mark : a.mark;
    const answered = b && /^(tak|nie|yes|no)\W*$/i.test(b.text) ? say(`${a.text}: ${b.text}`) : null;
    if (answered) out.push({ text: `${a.text}: ${b.text}`, picks: answered.picks, who: answered.who, mark }), i++;
    else if (own && !own.bare) out.push({ text: a.text, picks: own.picks, who: own.who, mark: a.mark });
    else if (b && (!next || next.bare) && !/:\s*\S/.test(b.text)) {
      const [asked, answer] = own ? [b.text, a.text] : [a.text, b.text];
      const both = say(`${asked}: ${answer}`);
      if (both || !own || !next) out.push({ text: `${asked}: ${answer}`, picks: both?.picks ?? null, who: both?.who ?? {}, mark });
      else out.push(...[[a, own], [b, next]].map(([x, y]) => ({ text: x.text, picks: y.picks, who: y.who, mark: x.mark })));
      i++;
    } else out.push({ text: a.text, picks: own?.picks ?? null, who: own?.who ?? {}, mark: a.mark });
  } // prettier-ignore
  return out;
}

// ---------------------------------------------------------------- dates, prices, money

/** { when, rest }: the first date and time of the text as YYYY-MM-DDTHH:MM (time or day may be missing: null). */
export function dated(text, now) {
  const t = plain(text);
  const today = local(now.toISOString()).slice(0, 10);
  const shift = (n) => new Date(Date.parse(`${today}T12:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const make = (d, m, y) => {
    if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12)) return null;
    const two = (v) => String(v).padStart(2, "0");
    if (y) return `${y < 100 ? 2000 + +y : y}-${two(m)}-${two(d)}`;
    // without a year the nearest such day is meant
    const far = (x) => Math.abs(Date.parse(x) - Date.parse(today)) / 864e5;
    const near = [-1, 0, 1].map((k) => `${+today.slice(0, 4) + k}-${two(m)}-${two(d)}`).sort((a, b) => far(a) - far(b))[0];
    return far(near) < 50 ? near : null; // or it was read wrong
  };
  const names = MONTHS.join("|");
  const found = [
      [/\b(20\d\d)-(\d\d)-(\d\d)\b/, (m) => make(m[3], m[2], m[1])],
      [/\b(\d{1,2})[./](\d{1,2})[./ ]\s?(20\d\d|2\d(?!:))\b/, (m) => make(m[1], m[2], m[3])],
      [/\b(\d\d)(\d\d)[.,]?\s?(20\d\d)\b/, (m) => make(m[1], m[2], m[3])], // a dot was lost
      [new RegExp(`\\b(\\d{1,2})\\.? (${names})[a-z]*\\.?(?: (20\\d\\d))?`), (m) => make(m[1], MONTHS.indexOf(m[2]) + 1, m[3])],
      [/\b(\d{1,2})[./](\d{2})(?:\.?(?=[ ,]*(?:o |godz\.? )?\d{1,2}:\d\d)|\.(?!\d))/, (m) => make(m[1], m[2])], // "2.05" alone is a price
      [/\b(\d\d)(\d\d)[.,](?= ?\d{1,2}:\d\d)/, (m) => make(m[1], m[2])],
      [/\b(dzis|dzisiaj|today)\b/, () => shift(0)],
      [/\b(jutro|tomorrow)\b/, () => shift(1)],
      [/\bwczoraj\b/, () => shift(-1)],
    ];
  let [day, rest] = [null, t];
  for (const [re, f] of found) {
    const m = rest.match(re);
    const d = m && f(m);
    if (!d) continue;
    [day, rest] = [d, `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`];
    break;
  }
  const time = rest.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::\d\d)?\b/);
  const at = time && (day || +time[1] > 9 || time[1].length === 2) ? `${time[1].padStart(2, "0")}:${time[2]}` : null;
  if (at) rest = `${rest.slice(0, time.index)} ${rest.slice(time.index + time[0].length)}`;
  return { day, time: at, when: day && at ? `${day}T${at}` : day, rest: rest.replace(/\s+/g, " ").trim() };
}

/** A price: "2.61", "(1,38 ]", "x 1.85"; also "118", where the dot was too small to be seen. */
function price(text, alone = true) {
  const t = plain(text);
  const m = alone ? t.match(/^[^a-z\d]*(?:kurs|x|@)?[\s:]*(\d{1,3})[.,](\d{2})(?![\d%])[^\d]{0,4}$/) : t.match(/\s(\d{1,3})[.,](\d{2})$/);
  if (m) return +`${m[1]}.${m[2]}` >= 1.01 ? { odds: +`${m[1]}.${m[2]}` } : null;
  const lost = alone && t.match(/^[^a-z\d]*([1-9]\d{0,2})(\d\d)(?![\d%:+])[^\d]{0,4}$/);
  return lost && !/pln|zl/.test(t) ? { odds: +`${lost[1]}.${lost[2]}`, repaired: true } : null;
}

function cash(text) {
  const m = plain(text).match(MONEY);
  return m ? number(m[1], m[2]) : null;
}

// ---------------------------------------------------------------- the page

/** Pasted text as a page: one piece per line, without places. */
export const fromText = (text) => ({
  plain: true,
  chunks: text.split(/\r?\n|\t| {3,}/).map(clean).filter(Boolean).map((t, i) => ({ text: t, x0: 0, x1: 1, y0: 10 * i, y1: 10 * i + 6 })),
}); // prettier-ignore

/** Several screenshots of one long coupon as one page; what they show twice counts once. */
export function join(pages) {
  if (pages.length < 2) return pages[0];
  const [first, ...rest] = pages;
  const out = { ...first, chunks: [...first.chunks], parts: [{ from: 0, tone: first.tone }] };
  for (const p of rest) {
    const known = out.chunks.map((c) => plain(c.text));
    // the longest run of lines at the end of what we have that is found in the next picture
    let skip = 0;
    for (let n = Math.min(known.length, p.chunks.length); n > 1 && !skip; n--)
      for (let at = 0; at + n <= p.chunks.length && at < 12 && !skip; at++)
        for (let end = known.length; end > known.length - 12 && end >= n && !skip; end--)
          if (p.chunks.slice(at, at + n).every((c, i) => plain(c.text) === known[end - n + i])) {
            out.chunks.splice(end);
            skip = at + n;
          }
    const from = Math.max(...out.chunks.map((c) => c.y1), 0) + 40 - (p.chunks[skip]?.y0 ?? 0);
    const scale = first.width && p.width ? first.width / p.width : 1;
    out.parts.push({ from, tone: p.tone });
    out.chunks.push(...p.chunks.slice(skip).map((c) => ({ ...c, y0: c.y0 + from, y1: c.y1 + from, scale })));
  }
  out.tone = (x0, y0, x1, y1) => {
    const part = out.parts.findLast((q) => y0 >= q.from) ?? out.parts[0];
    return part.tone?.(x0, y0 - part.from, x1, y1 - part.from) ?? { red: 0, green: 0 };
  };
  return out;
}

const middle = (c) => (c.y0 + c.y1) / 2;

function rowsOf(chunks) {
  const rows = [];
  for (const c of [...chunks].sort((a, b) => middle(a) - middle(b))) {
    const row = rows.at(-1);
    if (row && Math.abs(middle(c) - row.y) < 0.45 * Math.max(row.high, c.y1 - c.y0)) {
      row.items.push(c);
      row.y0 = Math.min(row.y0, c.y0), row.y1 = Math.max(row.y1, c.y1);
    } else rows.push({ items: [c], y: middle(c), y0: c.y0, y1: c.y1, high: c.y1 - c.y0 });
  }
  for (const row of rows) row.items.sort((a, b) => a.x0 - b.x0);
  return rows;
} // prettier-ignore

const isLeague = (t) => {
  const p = plain(t).replace(/^[^a-z]+/, "");
  const parts = p.split(/\s*[,/>•·|]\s*|\s+-\s+/);
  return SPORTS.test(p) || (LEAGUES.test(p) && !/\d[.,]\d|\+/.test(p) && !/:/.test(p)) || (parts.length > 1 && COUNTRIES.has(parts[0]));
};

/** "One club - another", without the date that may stand beside it. */
function clubs(text, now) {
  const t = clean(text);
  const m = t.match(/^(.{2,}?)(?:\s+(?:vs?\.?|[•·:|])\s+|\s*[–—-]\s+|\s+[–—-]\s*)(.{2,})$/);
  if (!m || isLeague(t)) return null;
  const cut = (s) => clean(s.replace(/\s*\d{1,2}[.:]\d{2}.*$/, "").replace(/\s+\d+\s*[:-]\s*\d+.*$/, ""));
  if (stateOf(t) || /\b(kupon|zaklad)/.test(plain(t))) return null;
  const [home, away] = [cut(m[1]), cut(m[2])];
  const word = /\p{L}{2}/u;
  if (!word.test(home) || !word.test(away) || Math.max(home.length, away.length) > 40) return null;
  const said = plain(`${home} ${away}`);
  if (/\d\+|[+-]\d|\d\.\d|strza|\bgol|bramk|asyst|strzel|powyzej|ponizej|podwojna|druzyn|polow|wynik|\btak\b|\bnie\b|\bremis|handicap|\blub\b|:/.test(said)) return null;
  return [m[1], m[2], home, away].some((x) => /^\W*(dzis|jutro|wczoraj)/.test(plain(x))) || dated(m[1], now).day ? null : { home, away };
}

const stateOf = (text) => {
  const p = plain(text);
  return p.split(" ").length <= 6 && !MONEY.test(p) ? (STATES.find(([, re]) => re.test(p))?.[0] ?? "") : "";
};

/** What a label stands for: in the same piece, to its right, or below it. */
function valueOf(chunks, re, get, skip = () => false) {
  for (const c of chunks) {
    const p = plain(c.text);
    const m = p.match(re);
    if (!m || skip(c, p)) continue;
    const own = get(p.slice(m.index + m[0].length).replace(/^[\s:]+/, ""));
    if (own) return { value: own, label: c };
    const high = c.y1 - c.y0;
    const right = chunks.filter((x) => x !== c && x.x0 >= c.x1 && Math.abs(middle(x) - middle(c)) < 0.8 * Math.max(high, x.y1 - x.y0));
    const below = chunks.filter((x) => x.y0 > middle(c) && x.y0 - c.y1 < 2.4 * high && (x.x0 < c.x1 + high && x.x1 > c.x0 - high));
    right.sort((a, b) => a.x0 - b.x0);
    const next = right.findIndex((x) => Object.values(LABELS).some((l) => l.test(plain(x.text)))); // another label
    for (const x of [...(next < 0 ? right : right.slice(0, next)), ...below.sort((a, b) => a.y0 - b.y0)]) {
      const v = get(plain(x.text));
      if (v) return { value: v, label: c, at: x };
    }
  }
  return null;
} // prettier-ignore

/** The same in pasted text: the next line of the right kind, at most four lines on. */
function valueAfter(chunks, re, get, skip = () => false) {
  for (let i = 0; i < chunks.length; i++) {
    const p = plain(chunks[i].text);
    const m = p.match(re);
    if (!m || skip(chunks[i], p)) continue;
    const own = get(p.slice(m.index + m[0].length).replace(/^[\s:]+/, ""));
    if (own) return { value: own, label: chunks[i] };
    for (const x of chunks.slice(i + 1, i + 5)) {
      const v = get(plain(x.text));
      if (v) return { value: v, label: chunks[i], at: x };
    }
  }
  return null;
}

/** Red or green, if one of them clearly prevails in a part of the picture. */
function colour(page, x0, y0, x1, y1) {
  if (!page.tone || x1 <= x0) return "";
  const { red, green } = page.tone(x0, y0, x1, y1);
  const least = 0.12 * (y1 - y0) ** 2;
  return red > least && red > 3 * green ? "lost" : green > least && green > 3 * red ? "won" : "";
}

export function read(page, known = [], now = new Date()) {
  const chunks = page.chunks.map((c) => ({ ...c, text: clean(c.text) })).filter((c) => c.text);
  const pick = page.plain ? valueAfter : valueOf;
  const doubts = [];

  // ---- money
  const label = (re, get, skip) => pick(chunks, re, get, skip);
  const isWin = (_, p) => LABELS.win.test(p);
  const money = {
    win: label(LABELS.win, cash),
    stake: label(LABELS.stake, cash, isWin) ?? label(LABELS.stake, (t) => price(t)?.odds, isWin),
  };
  const used = new Set([money.win, money.stake].flatMap((x) => (x ? [x.label, x.at] : [])));
  money.paid = label(LABELS.paid, cash, (c, p) => LABELS.win.test(p) || used.has(c));
  const made = pick(chunks, LABELS.made, (t) => dated(t, now).when);

  // ---- matches
  const rows = rowsOf(chunks);
  const anchors = [];
  rows.forEach((row, r) => {
    for (const c of row.items) {
      const two = clubs(c.text, now);
      if (two) return anchors.push({ row: r, last: r, chunk: [c], ...two });
    }
  });
  if (!anchors.length) {
    // two names one below the other: of a known match, or at least of known clubs
    const name = (x) => clean(x.text).replace(/\s+\d{1,2}$/, "");
    const all = [...new Set(known.flatMap((m) => m.also.flat()))];
    const isClub = (x) => !/\d|:/.test(name(x)) && likest(name(x), all) >= 0.75;
    for (let r = 0; r + 1 < rows.length; r++)
      for (const c of rows[r].items) {
        const d = rows[r + 1].items.find((x) => page.plain || Math.abs(x.x0 - c.x0) < 0.6 * (c.y1 - c.y0));
        if (!d || !isClub(c) || !isClub(d)) continue;
        anchors.push({ row: r, last: r + 1, chunk: [c, d], home: name(c), away: name(d) });
        r++;
        break;
      }
  }

  const isLabel = (c) => {
    const p = plain(c.text);
    return [LABELS.win, LABELS.stake, LABELS.odds, LABELS.made].some((re) => re.test(p)) || (LABELS.paid.test(p) && c === money.paid?.label);
  };
  const stop = (row) => row.items.some((c) => isLabel(c) || MONEY.test(plain(c.text)) || /udostepnij|dodaj kupon|kod kreskowy/.test(plain(c.text)));
  const gap = (r) => (page.plain ? 0 : rows[r].y0 - rows[r - 1].y1);
  const kindOf = (row) => {
    const t = row.items.map((c) => c.text).join(" ");
    return clubs(t, now) ? "clubs" : isLeague(t) ? "league" : dated(t, now).day ? "date" : price(t) ? "price" : stateOf(t) ? "state" : "text";
  };
  // where the legs begin: at the widest gap between two matches, or, without gaps, so many rows above every match
  const starts = anchors.map((a) => a.row);
  let above = 0;
  if (anchors.length && page.plain) {
    const fits = (n) =>
      anchors.every((a, k) => a.row - n > (k ? anchors[k - 1].last : -1) && kindOf(rows[a.row - n]) === kindOf(rows[anchors[0].row - n]));
    while (fits(above + 1) && !["state"].includes(kindOf(rows[anchors[0].row - above - 1])) && !stop(rows[anchors[0].row - above - 1])) above++;
    if (anchors.length === 1 && above) above = ["date", "league", "price"].includes(kindOf(rows[anchors[0].row - 1])) ? 1 : 0;
    starts.forEach((s, k) => (starts[k] = s - above));
  }
  let inside = 0;
  if (!page.plain)
    for (let k = 1; k < anchors.length; k++) {
      let best = anchors[k].row;
      for (let r = anchors[k - 1].last + 1; r <= anchors[k].row; r++) if (gap(r) > gap(best)) best = r;
      starts[k] = best;
      for (let r = anchors[k - 1].last + 1; r <= anchors[k].row; r++) if (r !== best) inside = Math.max(inside, gap(r));
    }
  const near = 1.3 * Math.max(inside, 0.9 * (anchors[0] ? rows[anchors[0].row].high : 0));
  if (anchors.length && !page.plain)
    while (starts[0] > 0 && gap(starts[0]) < near && !stop(rows[starts[0] - 1]) && kindOf(rows[starts[0] - 1]) !== "state") starts[0]--;

  const legs = anchors.map((a, k) => {
    let end = k + 1 < anchors.length ? starts[k + 1] : a.last + 1;
    if (k + 1 === anchors.length)
      while (end < rows.length && !stop(rows[end]) && (page.plain || gap(end) < near)) end++;
    const mine = rows.slice(starts[k], end).flatMap((r) => r.items).filter((c) => !a.chunk.includes(c));
    const leg = { home: a.home, away: a.away, when: null, score: "", league: "", odds: null, mark: "", match: null, picks: [] };
    const own = dated(a.chunk[0].text, now);
    if (own.day) leg.when = own.when;
    const lines = [];
    const prices = [];
    for (const c of mine) {
      const d = dated(c.text, now);
      const score = (page.plain || a.last === a.row ? d.rest : "").match(/^\D*(\d{1,2}) ?[:-] ?(\d{1,2})\D*$/);
      if (d.day || (d.time && !/[a-z]{3}/.test(d.rest))) {
        if (!leg.when || leg.when.length < 11) leg.when = d.when ?? leg.when;
        if (score) leg.score = `${score[1]}:${score[2]}`;
        if (LEAGUES.test(d.rest)) leg.league ||= clean(c.text.split(/[•·]|\s-\s/)[0]);
      } else if (/^\W*\d{1,2} ?: ?\d{1,2}\W*$/.test(c.text)) leg.score = c.text.replace(/[^\d:]/g, "");
      else if (/^\W*\d\W*$/.test(c.text)) continue; // goals of one club, or an icon
      else if (isLeague(c.text)) leg.league ||= SPORTS.test(plain(c.text)) ? "" : clean(c.text);
      else if (NOISE.test(plain(c.text)) && !price(c.text)) {
        const p = plain(c.text).match(/(\d{1,3}[.,]\d{2})\W*$/);
        if (p) prices.push({ c, odds: +p[1].replace(",", ".") });
      } else if (stateOf(c.text) && plain(c.text).split(" ").length < 3) leg.mark ||= { won: "won", lost: "lost" }[stateOf(c.text)] ?? "";
      else if (price(c.text)) prices.push({ c, ...price(c.text) });
      else if (/\p{L}{2}|\d\+|\d[.,]\d|1x2|^\W*[12x]{1,2}\W*$/iu.test(c.text)) lines.push(c);
    }
    prices.sort((x, y) => !!x.repaired - !!y.repaired || y.c.x1 - x.c.x1);
    let at = prices[0]?.c;
    if (prices.length) [leg.odds, leg.repaired] = [prices[0].odds, !!prices[0].repaired];
    else {
      const c = lines.find((x) => price(x.text, false)); // at the end of the pick
      if (c) {
        leg.odds = price(c.text, false).odds;
        c.text = clean(c.text.replace(/\s\S+$/, ""));
        at = c;
      }
    }
    const sign = (c) => {
      const high = c.y1 - c.y0;
      return /[✓✔✅]/.test(c.raw ?? "") ? "won" : /[✗✘❌]/.test(c.raw ?? "") ? "lost" : colour(page, c.x0, c.y0, c.x1, c.y1) || colour(page, c.x0 - 3 * high, c.y0, c.x0 - 0.2 * high, c.y1);
    };
    const box = [starts[k], end - 1].map((r) => rows[r]);
    if (at) leg.mark ||= colour(page, at.x0 - 10, at.y0 - 6, page.width, at.y1 + 6);
    leg.mark ||= colour(page, 0, box[0].y0 - 10, page.width, box[0].y1 + 10) || colour(page, 0, box[0].y0 - 10, page.width, box[1].y1 + 10);
    leg.match = meant(leg, known);
    leg.picks = understand(lines.sort((x, y) => x.y0 - y.y0 || x.x0 - y.x0).map((c) => ({ text: clean(c.text), mark: sign(c) })), leg, leg.match?.people ?? []);
    if (leg.picks.length === 1) leg.picks[0].mark = leg.mark ||= leg.picks[0].mark;
    return leg;
  }); // prettier-ignore

  // ---- the whole coupon
  const outside = chunks.filter((c) => !anchors.length || middle(c) < rows[starts[0]].y0 || isLabel(c) || middle(c) > rows.at(-1).y0 - 1);
  let status = "";
  for (const c of outside) if (!isLabel(c) || /status/.test(plain(c.text))) status ||= stateOf(c.text);
  const product = legs.length && legs.every((x) => x.odds) ? legs.reduce((p, x) => p * x.odds, 1) : null;
  const below = (c) => anchors.length && middle(c) < rows[anchors.at(-1).last].y1;
  const last = anchors.length ? rows[anchors.at(-1).last].y1 : 0;
  const shown =
    label(LABELS.odds, (t) => price(t)?.odds) ?? pick(chunks, LABELS.price, (t) => price(t)?.odds, (c) => middle(c) < last || below(c));
  const near2 = (x, y, by) => x && y && Math.abs(x - y) <= by * y;
  const odds = shown?.value ?? (product ? Math.round(product * 100) / 100 : null);
  const exact = product && near2(product, odds, 0.012) ? product : odds; // a coupon shows two decimal places
  if (product && exact !== product) {
    doubts.push("Kursy meczów po pomnożeniu nie dają kursu łącznego. Sprawdź, czy dobrze się odczytały.");
    for (const x of legs) if (x.repaired) x.odds = null;
  }
  const stake = money.stake?.value ?? null;
  const paid = money.paid && !money.win ? money.paid.value : (money.paid?.value ?? null);
  const win = money.win?.value ?? paid;
  let tax = "standard";
  if (stake && odds && win) {
    const share = win / (stake * exact);
    if (Math.abs(share - 1) < 0.008) tax = "no_tax_promo";
    else if (Math.abs(share - 0.88) > 0.008 && status !== "cashed")
      doubts.push("Stawka, kurs i wygrana nie zgadzają się ze sobą. Sprawdź te liczby (może to bonus albo zły odczyt).");
  }
  if (!status) {
    if (legs.some((x) => x.mark === "lost")) status = "lost";
    else if (legs.length && legs.every((x) => x.mark === "won")) status = "won";
    else if (chunks.some((c) => /\bbylo do wygrania\b/.test(plain(c.text)))) status = "lost";
    else if (money.win) status = "open";
  }
  // colours that do not fit the end of the coupon mean something else
  const wrong = (status === "won" && legs.some((x) => x.mark === "lost")) || (status === "lost" && !legs.some((x) => x.mark === "lost"));
  if (wrong) for (const x of legs) for (const y of [x, ...x.picks]) y.mark = "";
  for (const x of legs) {
    if (status === "won") x.mark = "won";
    if (x.mark === "won") for (const y of x.picks) y.mark = "won"; // all picks of a won match came in
    delete x.repaired;
  }
  const said = plain(chunks.map((c) => c.text).join(" "));
  const bookmaker = BOOKS.find((b) => new RegExp(`\\b${plain(b).replace(" ", " ?")}\\b`).test(said)) ??
    (/dodaj kupon do profilu|pokaz kod kreskowy kuponu/.test(said) ? "STS" : "");
  if (/\bsystem\w* \d\b|\bsystemowy\b|\b\d ?\/ ?\d system/.test(said))
    doubts.push("To chyba kupon systemowy. Program liczy tylko kupony, w których muszą wejść wszystkie typy, więc koniec takiego zaznacz ręcznie.");
  if (!legs.length) doubts.push("Nie widzę tu żadnego meczu. Wybierz zrzut, na którym jest cały kupon, albo wpisz mecze poniżej.");
  if (!stake) doubts.push("Nie widzę stawki. Wpisz ją poniżej.");
  if (!odds) doubts.push("Nie widzę kursu. Wpisz go poniżej.");
  return { status, bookmaker, tax, stake, odds, paid: ["won", "cashed", "void"].includes(status) ? (paid ?? (status === "won" ? win : null)) : null,
    made_at: made?.value ?? null, legs, doubts }; // prettier-ignore
}

/** Is there a coupon at all? A picture of something else gives at most stray words. */
export const coupon = (x) => Boolean(x.stake || x.odds || x.legs.some((l) => l.match || l.odds || l.when));

// "Lech – Raków: 1" -> match and pick; a score is no pick: "Lech – Raków 2:1"
const cut = (t) =>
  /^(.+?\s[-–—]\s[^:]*[^:\d\s])\s*:\s*(\S.*)$/.exec(t) ?? /^(.+?\s[-–—]\s[^:]+?)\s*:\s+(\S.*)$/.exec(t);

/** What somebody has typed or pasted, as read() gives it: the text of a coupon, or lines "home – away: pick". */
export function written(text, known = [], now = new Date()) {
  const rows = text.split(/\r?\n/).map((t) => t.trim()).filter(Boolean); // prettier-ignore
  const blank = { status: "", bookmaker: "", tax: "standard", stake: null, odds: null, paid: null,
    made_at: null, legs: [], doubts: [] }; // prettier-ignore
  const row = (name, picks) => {
    const [home, away = ""] = name.split(/\s+[-–—]\s+/);
    const leg = { home, away, when: "", score: null, league: "", odds: null, mark: "" };
    const match = away ? meant(leg, known) : null;
    return { ...leg, match, picks: picks.map((t) => ({ text: t, picks: null, who: {}, mark: "", ...parse(t, home, away, match?.people) })) };
  };
  const typed = rows.map(cut);
  if (typed.length && typed.every(Boolean)) {
    const legs = new Map(); // the picks of one match belong together
    for (const [, name, pick] of typed) {
      const key = plain(name);
      legs.set(key, [...(legs.get(key) ?? [name]), pick]);
    }
    return { ...blank, legs: [...legs.values()].map(([name, ...picks]) => row(name, picks)) };
  }
  const found = read(fromText(rows.join("\n")), known, now);
  return coupon(found) ? found : { ...blank, legs: rows.map((t) => row(t, [])) };
}
