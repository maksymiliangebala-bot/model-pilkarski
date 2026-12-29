// The words of a coupon's description, in Polish, and what each of them means: clubs with their endings, days, leagues,
// kinds of picks. A text is cut into tokens by GRAMMAR, a list of phrases; wish.js finds out what they say together.
import { plain, same, weight, words } from "./read.js";

export { plain };
export const uniq = list => [...new Set(list)];
const sum = list => list.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------- the clubs of the coming matches

// Endings of a name in a sentence: Celticu, Arsenalem, Rangersów, Barcelony, Celtikiem, Zalewskiego
const ENDS = /^(?:|u|a|e|y|i|o|ie|em|iem|om|ow|owi|ami|ach|ia|ii|sow|som|sami|i?ego|i?emu|im|ym)$/;
export function bent(word, name, slips = true) {
  if (word === name) return true;
  if (name.length < 3 || word.length < 3) return false;
  const cut = [name.replace(/[aoeyi]$/, ""), name.replace(/ca?$/, "k")].filter(x => x !== name && x.length > 2),
    ends = x => word.startsWith(x) && word !== x && ENDS.test(word.slice(x.length)); // "nic" is not Nice
  if ([name, ...cut].some(ends)) return true;
  return slips && word.length > 4 && word[0] === name[0] && same(word, name) === 0.85; // a letter was mistyped
}
// What people say for a club that has another name in the data
const NICKNAMES = {
  real: "real madrid",
  krolewscy: "real madrid",
  atletico: "atletico madrid",
  athletic: "athletic bilbao",
  barca: "barcelona",
  barsa: "barcelona",
  city: "manchester city",
  united: "manchester united",
  spurs: "tottenham",
  koguty: "tottenham",
  kanonierzy: "arsenal",
  union: "union berlin",
  sporting: "sporting cp",
  juve: "juventus",
  bvb: "borussia dortmund",
  gladbach: "borussia monchengladbach",
  psg: "paris saint-germain",
};
const NAMES = new WeakMap(); // the names of a board
export function clubsOf(board) {
  if (NAMES.has(board)) return NAMES.get(board);
  const clubs = new Map();
  for (const m of board)
    for (const [k, side] of ["home", "away"].entries()) {
      const key = `${m.league}|${m[side]}`;
      if (!clubs.has(key)) clubs.set(key, { key, name: m[side], names: [], games: [] });
      const c = clubs.get(key);
      for (const n of [m[side], ...m.also[k]].map(words)) if (n.length) c.names.push(n);
      if (/^\w+$/.test(plain(m[side]))) c.names.push([plain(m[side])]); // Hamburg, which words() turns into Hamburger
      c.games.push({ m, side });
    }
  const list = [...clubs.values()];
  NAMES.set(board, list);
  return list;
}
const total = list => sum(list.map(weight));
// How much of the name of a club stands in these words, 0 to 1; 0 when one of them does not belong there
function covers(said, club, { surnames, written }) {
  let most = 0;
  // Pagis is a player, not a mistyped Paris, and short words are taken for mistyped only when they are written like names
  const slips = w => !surnames.has(w) && (w.length > 5 || written.has(w)),
    fits = (names, w) => names.findIndex(n => bent(w, n, slips(w)));
  for (const name of club.names) {
    const left = [...name];
    let hit = 0;
    for (const w of said) {
      const at = fits(left, w);
      if (at < 0) {
        hit = 0;
        break;
      }
      hit += weight(left[at]);
      left.splice(at, 1);
    }
    most = Math.max(most, hit / total(name));
  }
  // "Sporting Lizbona" for Sp Lisbon, which the data also call Sporting CP
  const once = new Set(said).size === said.length;
  if (!most && once && said.length > 1 && total(said) >= 1.5 && said.every(w => fits(club.names.flat(), w) >= 0))
    return 0.9;
  return most;
}
// The club whose name begins with this word of the text: { club, size } or { doubt: [names], size }, else null
function clubAt(said, ctx) {
  for (let size = Math.min(4, said.length); size > 0; size--) {
    const some = said.slice(0, size),
      nick = size === 1 && (NICKNAMES[some[0]] ?? NICKNAMES[Object.keys(NICKNAMES).find(n => bent(some[0], n, false))]),
      names = words(some.join(" "));
    if (!names.length || (size === 1 && some[0].length < 3)) continue;
    const rate = x => ctx.clubs.map(c => [covers(x, c, ctx), c]).sort((a, b) => b[0] - a[0]);
    const [[sure, meant], other = [0]] = nick ? rate(words(nick)) : [[0]];
    if (sure >= 0.6 && sure - other[0] > 0.1) return { club: meant, size };
    const [[best, club], next = [0]] = rate(names);
    if (best >= 0.45 && best - next[0] > 0.1) return { club, size };
    if (best >= 0.45 && total(names) >= 1 && some.join("").length > 3)
      return { doubt: rate(names).filter(([x]) => best - x <= 0.1).map(([, c]) => c.name), size }; // prettier-ignore
  }
  return null;
}

// ---------------------------------------------------------------- what a description is made of

const NUMBERS = { jeden: 1, jedna: 1, jedno: 1, jednego: 1, jednym: 1, dwa: 2, dwie: 2, dwoch: 2, dwoma: 2, trzy: 3, trzech: 3, trzema: 3, cztery: 4, czterech: 4, czterema: 4, piec: 5, pieciu: 5, szesc: 6, szesciu: 6, siedem: 7, siedmiu: 7, osiem: 8, osmiu: 8, dziewiec: 9, dziewieciu: 9, dziesiec: 10, dziesieciu: 10, jedenascie: 11, jedenastu: 11, dwanascie: 12, dwunastu: 12, pare: [2, 3], paru: [2, 3], kilka: [3, 5], kilku: [3, 5] }; // prettier-ignore
const digits = x => (x == null ? null : (NUMBERS[x] ?? +x)),
  range = (a, b = a) => [[digits(a)].flat()[0], [digits(b)].flat().at(-1)].sort((x, y) => x - y);
const NUM = `(\\d{1,2}|${Object.keys(NUMBERS).join("|")})`,
  DEC = "(\\d{1,5}(?:\\.\\d{1,2})?)",
  CASH = "(\\d[\\d ]*(?:\\.\\d\\d?)?)",
  ZL = "(?:zl\\w*|pln|zeta|zetow)",
  GOAL = "(?:gol(?!ki)\\w*|bram(?!karz)\\w*)",
  LEAST =
    "(?:od|min(?:imum|imalnie)?\\.?|co najmniej|przynajmniej|powyzej|ponad|(?:wiekszy|wyzszy|wiecej) niz|nie (?:mniejszy|nizszy|mniej) niz|>=?)",
  MOSTLY =
    "(?:do|max\\w*\\.?|maks\\w*\\.?|(?:co )?najwyzej|ponizej|(?:mniejszy|nizszy|mniej) niz|nie (?:wiekszy|wyzszy|wiecej) niz|<=?)",
  ABOUT =
    "(?:(?:calkowit\\w+|laczn\\w+|koncow\\w+|ogoln\\w+|kuponu|calosci|calego|ako|razem|ma byc|mial\\w? byc|byl\\w*|zeby|by|wynosil\\w?|bedzie|niech|w granicach|w okolic\\w+|w przedziale|na poziomie|rzedu|gdzies|tak|jakies|jakis|mniej wiecej|okolo|ok\\.?|kolo|circa|w przyblizeniu|blisko|rowny|to|o wartosci|na|po)(?=[\\s\\d:=~@])\\s*|[:=~@]\\s*)*",
  WHOLE = "(?:mecz|spotk|typ|zdarz|dni|zl|pln|%|proc)", // no price of a coupon stands before these
  UNIT = "(?:mecz|spotk|typ|zdarz|dni|zl|pln|%|proc|gol|bram|strzal|asyst)",
  THINGS =
    "(?:mecz|spotkan|zdarze|typ|pewniak|pozycj|zaklad|druzyn|zespol|ekip|faworyt|strzelc|zawodnik|pilkarz|wygran|remis|over|under)";
const MONTHS =
  "styczni\\w*|lut\\w*|marc\\w*|kwietni\\w*|maj\\w*|czerwc\\w*|lipc\\w*|sierpni\\w*|wrzesni\\w*|pazdziernik\\w*|listopad\\w*|grudni\\w*".split(
    "|",
  );
const WEEK =
  "niedziel\\w*,poniedzial\\w*,wtor\\w*,srod\\w*,czwart(?:ek|k\\w*),piat(?:ek|k[uo]\\w*),sobot\\w*".split(","); // prettier-ignore
const DAY = `(?:dzis\\w*|jutr\\w*|pojutrz\\w*|${WEEK.join("|")}|\\d{1,2}[./](?:0?[1-9]|1[0-2])(?:[./](?:20)?\\d\\d)?(?![\\d%])|\\d{1,2} (?:${MONTHS.join("|")})|sylwest\\w*|now\\w+ rok\\w*)`;

export const shift = (day, n) => new Date(Date.parse(`${day}T12:00Z`) + n * 864e5).toISOString().slice(0, 10);
function dayOf(text, today) {
  const date = (d, m) => {
    const [year, two] = [+today.slice(0, 4), v => String(v).padStart(2, "0")],
      far = x => Math.abs(Date.parse(x) - Date.parse(today)) / 864e5;
    const near = [year, year + 1].map(y => `${y}-${two(m)}-${two(d)}`).sort((a, b) => far(a) - far(b))[0];
    return d > 0 && d < 32 && far(near) < 40 ? near : null; // else it was no date
  };
  if (/^dzis/.test(text)) return today;
  if (/^jutr/.test(text)) return shift(today, 1);
  if (/^pojutrz/.test(text)) return shift(today, 2);
  if (/^sylwest/.test(text)) return date(31, 12);
  if (/^now/.test(text)) return date(1, 1);
  const number = /^(\d{1,2})[./](\d{1,2})/.exec(text) ?? /^(\d{1,2}) ([a-z]+)/.exec(text);
  if (number) return date(+number[1], +number[2] || MONTHS.findIndex(x => new RegExp(`^${x}$`).test(number[2])) + 1);
  const k = WEEK.findIndex(x => new RegExp(`^(?:${x})$`).test(text)),
    now = new Date(`${today}T12:00Z`).getUTCDay();
  return k < 0 ? null : shift(today, (k - now + 7) % 7);
}
const days = (from, to) => {
  const out = [];
  for (let d = from; d <= to && out.length < 40; d = shift(d, 1)) out.push(d);
  return out;
};

const LIG = "li(?:g\\w*|dze)";
// The leagues of the program: country, and what they are called
export const LEAGUES = {
  AUT: ["Austria", `bundes${LIG} austriack\\w*|austriack\\w*(?: bundes${LIG})?|austri[ai]`],
  D1: ["Niemcy", `bundes${LIG}|niemieck\\w*|niemc\\w*|niemiec`],
  E0: ["Anglia", `premier ?(?:${LIG}|league)|epl|angielsk\\w*|angli[ai]`],
  SC0: ["Szkocja", "(?:scottish )?premiership|szkock\\w*|szkocj\\w*"],
  SP1: ["Hiszpania", `la ?${LIG}|primera division|hiszpansk\\w*|hiszpani\\w*`],
  I1: ["Włochy", "seri[ae] a|calcio|wlosk\\w*|wloch\\w*|wloszech"],
  F1: ["Francja", "ligue ?1|francusk\\w*|francj\\w*"],
  P1: ["Portugalia", "liga portugal|primeira(?: liga)?|portugal\\w*"],
  B1: ["Belgia", "jupiler\\w*|belgijsk\\w*|belgi[ai]"],
  N1: ["Holandia", "eredivisi\\w*|holendersk\\w*|holandi[ai]|niderland\\w*"],
  T1: ["Turcja", "super ?lig|tureck\\w*|turcj\\w*"],
  G1: ["Grecja", "greck\\w*|grecj\\w*"],
  POL: ["Polska", "ekstraklas\\w*|polsk\\w*|polsce"],
  DNK: ["Dania", `super${LIG}|dunsk\\w*|dani[ai]`],
  NOR: ["Norwegia", "eliteserien|norwesk\\w*|norwegi[ai]"],
  SWZ: ["Szwajcaria", "szwajcarsk\\w*|szwajcari[ai]"],
};
export const TOP = ["E0", "SP1", "I1", "D1", "F1"];

const OVER = [1.5, 2.5, 3.5].map(x => `over_${x}`),
  UNDER = [2.5, 3.5].map(x => `under_${x}`);
export const USUAL = ["1", "2", "1X", "X2", "over_1.5", "over_2.5", ...UNDER, "btts_yes", "btts_no"], // when nobody says what kind
  FAMILIES = {
    result: ["1", "2", "1X", "X2"],
    win: ["1", "2"],
    favourite: ["1", "2"],
    double: ["1X", "X2"],
    goals: [...OVER, ...UNDER, "btts_yes", "btts_no"],
    over: OVER,
    under: UNDER,
    team: ["home_over_0.5", "home_over_1.5", "away_over_0.5", "away_over_1.5"],
    half: ["h1_over_0.5", "h1_over_1.5", "h2_over_0.5", "h2_over_1.5"],
    players: ["goals_1@", "shots_1@", "shots_2@", "target_1@", "assists_1@"], // of anybody
  };
export const KIND_NAMES = {
  result: "wynik",
  win: "wygrane",
  favourite: "faworyci",
  double: "podwójna szansa",
  goals: "gole",
  over: "dużo goli",
  under: "mało goli",
  team: "gole drużyn",
  half: "gole w połowach",
  players: "zawodnicy",
};

// ---------------------------------------------------------------- the grammar

const T = (t, x) => ({ t, ...x }),
  kind = (...kinds) => T("kind", { kinds }),
  pick = name => T("pick", { said: [name] }), // of a match, no matter which side is spoken of
  side = (home, away, many = false) => T("side", { said: [home, away], many }), // of one of its clubs
  half = x => Math.floor(+x) + 0.5,
  goals = (way, line, club = false) => T("total", { way, line, club }),
  hours = (from, to) => T("hours", { hours: [from, to] }),
  time = m => +m[1] + (m[2] ?? 0) / 60,
  cash = text => +text.replace(/ /g, "");
const ORDER = ["pierwsz", "drug", "trzec", "czwart", "piat", "szost", "siodm", "osm"]; // and "ostatn" is -1
const MANY = "y|ow|om|ami|ach|k[ai]|ek|ze|em"; // overy, overów
const REST = "(?!(?:w|we|na|z|ze|do|i|oraz|po|za|dla|lub) )[a-z]+ "; // words between a number and what is counted

// [phrase, token or what makes one of it], the first that fits; null: it says nothing about the coupon
const GRAMMAR = [
  // ---- what a chatbot writes beside a pick, bookmakers, and other noise
  ["(?:(?:w|we|na|z|ze|do|u|od|dla) )?(?:e?fortun(?:a|y|ie|e)(?! sittard)|(?:superbet|betclic|fuksiarz|totalbet|betfan|betters|bukmacher)\\w*|sts(?:-?ie|u|em)?|lv ?bet|forbet|pzbuk|comeon|buk(?:a|u|i|ow|iem)?)", null],
  [`(?:i |a )?oplac\\w* sie (?:dopiero )?(?:od )?(?:kursu )?${DEC}|(?:uczciw|sprawiedliw)\\w+ kurs\\w*\\s*${ABOUT}${DEC}`, null],
  ["po (?:jednym|1) typ\\w* (?:z|na|w) (?:kazd\\w+ )?mecz\\w*|bez dogrywki|w regulaminowym czasie(?: gry)?", null],
  // ---- money
  [`(?:zeby |aby |by |i |do )?(?:wygra|zarobi|zrobi|wyciagn|zgarn|wysz|wyjs|bylo|wroci|dosta|wyplat)\\w*\\s*(?:ok\\.?|okolo|jakies|z tego|co najmniej|min\\w*\\.?|ponad|:)?\\s*${CASH}\\s*${ZL}`, m => T("prize", { v: cash(m[1]) })],
  [`(?:(?:zeby|aby|by) (?:wygra|zarobi|bylo|dosta|wroci)|zrobi|wyciagn|zgarn)\\w*\\s*(?:z tego )?(\\d{2,6})(?![.\\d%])(?!\\s*${UNIT})`, m => T("prize", { v: +m[1] })],
  ["podwoi\\w*", T("prize", { times: 2 })],
  ["potroi\\w*", T("prize", { times: 3 })],
  [`${CASH}\\s*${ZL}`, m => T("stake", { v: cash(m[1]) })],
  // ---- the price
  [`(?:(?:kazd\\w+|typ\\w*|mecz\\w*|zdarze\\w*|z nich)\\s+(?:ma miec |ma |miec |z |po |o )?)*kurs\\w*\\s*${ABOUT}(?:(${LEAST})|(${MOSTLY}))?\\s*${DEC}(?![\\d.])(?!\\s*${WHOLE})(?:\\s*(?:-|do|a)\\s*${DEC}(?![\\d.])(?!\\s*${WHOLE}))?`, m => {
    const [a, b] = [+m[3], m[4] && +m[4]],
      odds = b ? [Math.min(a, b), Math.max(a, b)] : m[1] ? [a, null] : m[2] ? [null, a] : [a, a];
    return T("odds", { odds, each: /^kazd|kurs(?:y|ach|ami|ow)\b/.test(m[0]) || (/^[tmz]/.test(m[0]) && a < 2.5) });
  }],
  [`ako\\s*${DEC}(?![\\d.])(?!\\s*${WHOLE})`, m => T("odds", { odds: [+m[1], +m[1]] })],
  ["po (\\d\\.\\d{1,2})(?![\\d%])", m => T("odds", { odds: [+m[1], +m[1]], each: true })],
  ["([2-9]|\\d{2,4}) ?x|razy (\\d{1,4})", m => T("odds", { odds: [+(m[1] ?? m[2]), +(m[1] ?? m[2])] })],
  ["(?:wyzsz|wieksz)\\w+ kurs\\w*", T("turn", { by: 1.6 })],
  ["(?:nizsz|mniejsz)\\w+ kurs\\w*", T("turn", { by: 0.6 })],
  // ---- the chance
  [`(?:(?:szans|prawdopodobienstw|pewnosc)\\w*\\s+)?(?:(?:na poziomie|rown\\w+|wynosi\\w*|ok\\.?|okolo|to)\\s*)*(${LEAST}\\s*)?(\\d{1,3})(?:\\.\\d+)?\\s?(?:%|proc\\w*)(?:\\s?\\+|\\s*(?:lub|i) wiecej)?`, m => T("percent", { v: +m[2] / 100 })],
  // ---- days and hours
  [`(?:od )?(${DAY})\\s*(?:-|do)\\s*(${DAY})`, (m, { today }) => {
    const [a, b] = [dayOf(m[1], today), dayOf(m[2], today)];
    return a && b && T("days", { days: days(a, b < a ? shift(b, 7) : b) });
  }],
  [`do (${DAY})`, (m, { today }) => (d => d && T("days", { days: days(today, d) }))(dayOf(m[1], today))],
  [`(?:(?:pon|wt|sr|czw|pt|sob|ndz|nd)\\.? )?(${DAY})`, (m, { today }) => (d => d && T("days", { days: [d] }))(dayOf(m[1], today))],
  ["(?:najblizsz\\w+ |ten |tym |w )?weekend\\w*", (_, { today }) => {
    const sunday = dayOf("niedziela", today);
    return T("days", { days: days(shift(sunday, -1) < today ? today : shift(sunday, -1), sunday) });
  }],
  [`(?:(?:w ciagu|przez|na|w) )?(?:(?:najblizsz|nastepn|kolejn|nadchodzac)\\w+ )?(?:${NUM}\\s*)?(?:dni|dob[ayeie]*)(?: do przodu)?`, (m, { today, near }) => T("days", { days: days(today, shift(today, (m[1] ? range(m[1])[1] : near) - 1)) })],
  ["(?:w |na |do konca )?(?:tego|tym|ten|biezac\\w+) (?:tydzien|tygodni\\w*)", (_, { today }) => T("days", { days: days(today, dayOf("niedziela", today)) })],
  ["(?:w |na )?(?:przyszl|nastepn)\\w+ (?:tydzien|tygodni\\w*)", (_, { today }) => {
    const sunday = dayOf("niedziela", today);
    return T("days", { days: days(shift(sunday, 1), shift(sunday, 7)) });
  }],
  ["wszystki\\w+ (?:dni|mecz)\\w*|cal\\w+ ofert\\w*|kiedykolwiek|obojetnie kiedy|dowoln\\w+ d(?:ni|zien)\\w*", T("days", { days: "all" })],
  ["wieczor\\w*", hours(17, 24)],
  ["po ?poludni\\w*", hours(12, 18)],
  ["przed poludniem|rano|porann\\w*|z rana", hours(0, 12)],
  [`po (?:godz\\w*\\.? )?(9|1\\d|2[0-3])(?:[:.](\\d\\d))?(?![\\d.])(?!\\s*${UNIT})`, m => hours(time(m), 24)],
  [`(?:przed|do) (?:godz\\w*\\.? )?(9|1\\d|2[0-4])(?::(\\d\\d))?(?![\\d.])(?!\\s*${UNIT})`, m => hours(0, time(m))],
  ["(?:o )?(?:godz\\w*\\.? )?(1\\d|2[0-3]):([0-5]\\d)", m => hours(time(m) - 0.01, time(m) + 0.01)],
  // ---- leagues
  [`${LIG} (?:mistrzow|europ\\w*|konferencji)|(?:champions|europa|conference) league|mls|championship|2\\.? ?bundes${LIG}|seri[ae] b|segunda\\w*|(?:puchar|reprezentac|mundial|kwalifikacj)\\w*`, m => T("never", { what: m[0], league: true })],
  [`(?:pieciu )?(?:najlepsz|czolow|duz|najwieksz|glown|top)\\w*(?: ?5)? ${LIG}|top ?5`, T("league", { codes: TOP })],
  ...Object.entries(LEAGUES).map(([code, [, x]]) => [`(?:${LIG} )?(?:${x})(?: ${LIG})?`, T("league", { codes: [code] })]),
  // ---- how many, and are all of them from one match?
  ["bet ?builder\\w*|kreator\\w*|(?:z|w|na|do) (?:jedn\\w+|tego(?: sam\\w+)?|tym(?: sam\\w+)?|ten|jeden) (?:mecz|spotkani)\\w*", T("one")],
  ["z (?:meczu|spotkania)|na (?:mecz|spotkanie)", T("match", { from: true })],
  [`(?:(${LEAST})|(${MOSTLY}))?\\s*${NUM}(?:\\s*(?:-|do|lub|albo|czy)\\s*${NUM})?(?!\\s*(?:gol|bram|strzal|asyst|celn|dni|dob|${ZL}|proc|%|godz|\\+|\\.\\d|:))(?=\\s*(?:${REST}){0,3}?(${THINGS}))`, m => {
    const [a, b] = range(m[3], m[4] ?? m[3]);
    return T("count", { n: m[4] ? [a, b] : m[1] ? [a, a + 2] : m[2] ? [Math.min(2, b), b] : [a, b], games: /^(?:mecz|spotk)/.test(m[5]) });
  }],
  [`(?<=(?:kupon\\w*|ako) )(?:z|ze) ${NUM}(?![\\d.])(?!\\s*(?:gol|bram|${ZL}|%))`, m => T("count", { n: range(m[1]) })],
  ["singiel|singl\\w*|single|solo|pojedyncz\\w*", T("count", { n: [1, 1] })],
  ["dubel\\w*|dubl\\w*|double(?! chance)|dwojk\\w*|podwojn\\w+ kupon\\w*", T("count", { n: [2, 2] })],
  ["trojk\\w*|tripl\\w*|tripel|treble|potrojn\\w*", T("count", { n: [3, 3] })],
  ["czwork\\w*", T("count", { n: [4, 4] })],
  ["piatk[aei]", T("count", { n: [5, 5] })],
  ["tasm\\w*|tasiem\\w*", T("count", { n: [6, 8], long: true })],
  ["wiecej (?:mecz|typ|zdarze)\\w*", T("more", { n: 1 })],
  ["mniej (?:mecz|typ|zdarze)\\w*", T("more", { n: -1 })],
  // ---- what the program does not know
  ["(?:zolt\\w+ |czerwon\\w+ )?kart(?:ka|ki|ek|kach|kami|ke)|rzut\\w* (?:rozn|karn|woln)\\w*|rozn(?:e|ych)|rog(?:i|ow)|(?:korner|faul|spalon|dogryw|awans|interwencj|posiadani|slupk|poprzeczk|sedzi|wslizg|odbior)\\w*|aut(?:y|ow)|karn(?:y|e|ego|ych)|do zera|czyst\\w+ kont\\w*|hat-?trick\\w*|(?:pierwsz|ostatni)\\w+ (?:gol|bramk)\\w*", m => T("never", { what: m[0] })],
  ["(pierwsz|drug|trzec|czwart|piat|szost|siodm|osm|ostatn)(?:a|ego|ej|i|iego|iej|y)(?: (?:mecz|typ|pozycj|zdarzeni|spotkani)\\w*)?", m => T("nth", { n: ORDER.indexOf(m[1]), word: m[0] })],
  // ---- players
  [`${GOAL}\\s*(?:lub|albo|i/lub|/)\\s*asyst\\w*|asyst\\w*\\s*(?:lub|albo|/)\\s*${GOAL}`, T("deed", { deed: "points_1" })],
  ["(?:zaliczy\\w* )?asyst\\w*", T("deed", { deed: "assists_1" })],
  [`(?:odda\\w* )?(?:(?:co najmniej|min\\w*\\.?|przynajmniej) )?(?:(?:powyzej|over|ponad) (\\d)\\.5 |${NUM}\\s?\\+?\\s*)?(celn\\w+ )?strzal\\w*( celn\\w*| w swiatlo(?: bramki)?| na bramke)?`, m => {
    const n = m[1] ? +m[1] + 1 : m[2] ? range(m[2])[0] : 1;
    return T("deed", { deed: m[3] || m[4] ? "target_1" : `shots_${Math.min(Math.max(n, 1), 5)}` });
  }],
  ["strzelc\\w*|strzelec\\w*", T("deed", { deed: "goals_1" })],
  ["zawodni\\w*|pilkarz\\w*", T("players")],
  // ---- goals
  [`(?:btts|bts|gg|obie (?:druzyny |ekipy |strony )?(?:tez )?(?:nie )?(?:strzel|zdobed|trafi)\\w*(?: (?:co najmniej |po |jednego |jednej )*${GOAL})?|${GOAL} (?:z )?(?:obu|obydwu|dwoch) (?:druzyn|stron|ekip)|obustronn\\w+ ${GOAL})(?:\\s*[:=-]?\\s*(tak|nie|yes|no)(?![a-z]))?`, m => pick(/^n/.test(m[1] ?? "") || / nie (?:strz|zdob|traf)/.test(m[0]) ? "btts_no" : "btts_yes")],
  [`nie obie (?:druzyny )?(?:strzel|zdobed)\\w*(?: ${GOAL})?|nie btts`, pick("btts_no")],
  [`(\\d) ?- ?(\\d)\\s*${GOAL}`, m => pick(`goals_${m[1]}_${m[2]}`)],
  [`(?:(p)owyzej|over\\w*|(p)onad|(w)iecej niz|\\+)\\s*(\\d)(?:\\.[05])?(?![\\d.%])(?!\\s*(?:${MONTHS.join("|")}|${THINGS}))(?:\\s*${GOAL})?`, m => goals("over", half(m[4]), Boolean(m[1] ?? m[2] ?? m[3]))],
  [`(?:(p)onizej|under\\w*|(m)niej niz)\\s*(\\d)(\\.5)?(?:\\.0)?(?![\\d.%])(?!\\s*(?:${MONTHS.join("|")}|${THINGS}))(?:\\s*${GOAL})?`, m => goals("under", m[4] ? half(m[3]) : m[3] - 0.5, Boolean(m[1] ?? m[2]))],
  [`- ?(\\d)\\.5(?:\\s*${GOAL})?`, m => goals("under", half(m[1]))],
  [`(?:min\\w*\\.?|co najmniej|przynajmniej)\\s*${NUM}\\s*${GOAL}|${NUM} ?\\+\\s*${GOAL}|${NUM} (?:${GOAL} )?(?:lub|i|albo) wiecej(?: ${GOAL})?`, m => goals("over", range(m[1] ?? m[2] ?? m[3])[0] - 0.5)],
  [`(?:(?:co )?najwyzej|maks\\w*\\.?|max\\w*\\.?|nie wiecej niz|do)\\s*${NUM}\\s*${GOAL}`, m => goals("under", range(m[1])[0] + 0.5)],
  ["(?:w |do )?(?:(1|i|pierwsz\\w*)|2|ii|drug\\w*)\\.? ?(?:polow|czesc)\\w*|do przerwy", m => T("half", { h: m[1] || /przerwy/.test(m[0]) ? "h1" : "h2" })],
  [`(?:duzo|grad|sporo|wiele) ${GOAL}|bramkow\\w*|over(?:${MANY})?`, kind("over")],
  [`(?:malo|niewiele) ${GOAL}|bezbramkow\\w*|under(?:${MANY})?`, kind("under")],
  ["(?:handicap\\w*|hcp|ah)(?: azjatyck\\w*)?", T("handicap")],
  // ---- who wins
  ["1x2|kto wygra", kind("result")],
  [`typ(?:em|u)?\\s*[:=-]?\\s*(1x|x2|12|1|x|2)(?![\\w.])(?!\\s*(?:${MONTHS.join("|")}))|(1x|x2)(?![\\w.])`, m => pick((m[1] ?? m[2]).toUpperCase())],
  ["nie (?:przegra(?:ja|c)?|da sie pokonac)|(?:co najmniej|przynajmniej|min\\.?) (?:remis|zremisuj)\\w*|(?:lub|albo|badz) remis\\w*|remis\\w* (?:lub|albo|badz)(?: (?:wygran|zwyciestw)\\w*)?", m => side("1X", "X2", /ja$/.test(m[0]))],
  ["nie (?:wygra(?:ja)?|zwyciez(?:y|a)|pokona(?:ja)?)|straci punkty", side("X2", "1X")],
  ["przegra(?:ja|na)?(?![a-z])|porazk\\w*", m => side("2", "1", /ja$/.test(m[0]))],
  ["(?:podwojn\\w+ szans|podpork)\\w*|podporek|double chance", kind("double")],
  ["remis(?:y|ow|ami|ach)", kind("X")],
  ["(?:(?:bedzie|padnie) )?(?:remis|zremisuj)\\w*", pick("X")],
  ["fawory[tc]\\w*", kind("favourite")],
  ["wygran(?:e|ych|ymi)|zwyciezc\\w*|zwyciestw(?:a|ach|ami)?(?![a-z])|zwycieskie", kind("win")],
  ["wygrac", { ...side("1", "2"), wish: false }], // "chcę wygrać" says nothing about the picks
  ["wygra(?:ja|na|nej)?|wygrywa(?:ja)?|zwyciez(?:y|a|ca)|zwyciestw[oe]m?|pokona(?:ja)?|ogra(?:ja)?|wins?", m => side("1", "2", /ja$/.test(m[0]))],
  [`nie (?:strzel|zdobed)\\w*(?: ${GOAL})?`, side("home_under_0.5", "away_under_0.5")],
  [`(?:strzel(?!c|ec)|zdobe?dz?|trafi)\\w*(?: (?:co najmniej|min\\w*\\.?|przynajmniej))?(?: (?:(?:${NUM}(?: ?\\+)?|powyzej (\\d)\\.5) )?${GOAL}| (dublet\\w*))?`, m => {
    const n = Math.min(m[3] ? 2 : m[2] ? +m[2] + 1 : m[1] ? range(m[1])[0] : 1, 3);
    return T("side", { said: ["home", "away"].map(x => `${x}_over_${n - 0.5}`), many: /^(?:strzela|zdobeda|trafia)(?![a-z])/.test(m[0]), scores: n });
  }],
  ["(?:(?:dokladn\\w+ )?wynik\\w*(?: dokladn\\w+)?)?\\s*:?\\s*(\\d) ?: ?(\\d)(?!\\d)", m => pick(`score_${m[1]}:${m[2]}`)],
  ["(?:wynik|rezultat)\\w*", kind("result")],
  [`${GOAL} (?:druzyn|zespol)\\w*`, kind("team")],
  [GOAL, T("goal")],
  ["gospodarz\\w*|u siebie|domow\\w+", T("where", { side: "home" })],
  ["gosci\\w*|gosc|przyjezdn\\w*|na wyjezdzie|wyjazdow\\w+", T("where", { side: "away" })],
  // ---- how sure
  ["(?:pewniejsz|bezpieczniejsz)\\w+|mniejsz\\w+ ryzyk\\w*", T("turn", { by: 0.6, safe: true })],
  ["bardziej ryzykown\\w+|(?:ryzykowniejsz|odwazniejsz)\\w+|wieksz\\w+ ryzyk\\w*", T("turn", { by: 1.6 })],
  ["(?:(?:naj)?w(?:yzsz|ieksz)|wysok|duz)\\w* (?:szans|prawdopodobienstw)\\w*|nisk\\w+ kurs\\w*", T("style", { v: "safe" })],
  ["naj(?:pewniejsz|bezpieczniejsz)\\w+|(?:najbardziej )?(?:pewn(?!ie(?![a-z]))|prawdopodobn)\\w*|(?:bezpieczn|spokojn|ostrozn|solidn|murowan)\\w*|(?:niski\\w*|mal\\w+|bez) (?:ryzyk|szalenstw)\\w*|(?:nic|zadn\\w+|nie(?: (?:chce|za|zbyt))*) (?:zbyt |za )?(?:ryzykown|szalon|odwazn)\\w*", T("style", { v: "safe" })],
  ["(?:ryzykown|szalon|odwazn|kosmiczn)\\w*|grub(?:o|y|a|e|ej|ego|ym|sz\\w+)|(?:wysok|duz|najwyzsz|najwieksz)\\w+ (?:kurs|ryzyk|wygran)\\w*|duzo wygra\\w*|na maksa", T("style", { v: "risky" })],
  ["value(?: ?bet\\w*)?|(?:oplacaln|wartosciow)\\w*|(?:sie )?oplaca(?:ja)?(?: sie)?", T("value")],
  // ---- what to do with the coupon that is there
  ["(?:z |do )?(?:tego|tych|tej|te|to|ta)(?: (?:typ|odpowied|opis|rozmow|propozycj)\\w*)?(?= (?:do |na )?(?:moj\\w+ )?kupon| razem|$)|z (?:tego|tych|tej)(?: (?:typ|odpowied|opis|rozmow)\\w*)?(?! (?:mecz|spotka|sam|tygod|lig|dni))", T("those")],
  ["(?:ten|tego|taki|takiego|tak\\w+) sam\\w* (?:kupon|zestaw)\\w*|podobn\\w+ (?:kupon|zestaw)\\w*", T("same")],
  ["(?:zamien|podmien|wymien|zmien)\\w*", T("swap")],
  ["zamiast|w miejsce", T("swap", { one: true })],
  ["(?:usun|wyrzuc|wywal|skasuj|zdejm|wykresl)\\w*", T("not", { drop: true })],
  ["bez|oprocz|poza(?! tym)|procz|(?:wyklucz|pomin|unikaj)\\w*|z wyjatkiem|(?:byle|tylko|ale) nie|nie (?:chce|bierz|dawaj)\\w*", T("not")],
  ["(?:dodaj|dorzuc|doloz|dolacz|dolicz)\\w*|dobierz|dobrac", T("add")],
  ["jeszcze(?! raz)", T("add", { soft: true })],
  ["(?:(?:cos|jakis|zupelnie) )?inn\\w+(?: (?:kupon|zestaw|propozycj|typ|mecz|wersj|opcj)\\w*)?|jeszcze raz|inaczej|(?:nastepn|kolejn)\\w+ (?:kupon|zestaw|propozycj)\\w*|(?:prze)?losuj", T("other")],
  ["reszt\\w*|pozostal\\w*|poza tym", T("rest")],
  ["w sumie|lacznie|razem|ogolem", T("sum")],
  ["od nowa|od poczatku|now(?:y|ego) kupon\\w*|zacznij(?:my)? od nowa", T("new")],
  ["(?:zrob|zloz|sklej|sklec|uloz|stworz|wygeneruj|przygotuj|zaproponuj|polec|zlep|poskladaj|zbuduj)\\w*", T("make")],
  ["kupon\\w*|ako", T("coupon")],
  ["mecz(?:e|ow|ach|ami)|spotka(?:n|nia|niach|niami)", T("match", { many: true })],
  ["mecz\\w*|spotkani\\w*", T("match")],
  ["kurs\\w*", T("price")],
  // ---- between
  ["(?:i|oraz|a|plus|do tego|a takze|takze|tez|potem|ani|lub|albo|czy|ale|natomiast)(?![a-z])|[,;+&]", m => T("sep", { v: m[0] })],
  ["[:=]|-+>?|\\|", T("sep", { v: ":" })],
  ["(\\d) ?\\+(?![\\d.])", m => T("plus", { n: +m[1] })],
  ["na", T("on")],
  ["(?:z|ze|w|we)", T("of")],
].map(([phrase, token]) => [new RegExp(`(?:${phrase})(?![a-z0-9])`, "y"), typeof token === "function" ? token : () => token]); // prettier-ignore

// Words that add nothing to what is meant
const EMPTY = new Set(
  plain(`aby ach aha akurat aktualnie bardziej bardzo bedzie beda bo byc byl byla bylo byly bym chce chcemy chcialbym chcialabym
  chodzi chyba ci ciekawa ciekawe ciekawego ciekawy ciekawych co cos czego czegos czesc czym czyms czas da dac dadza daj dajcie
  dam daje daja oferuje oferuja dla do dobra dobre dobrego dobry dobrych dobrze dodatkowo dopasuj dopisz dosc dotyczy druzyn druzyna druzyne druzyny dzien
  dziekuje dzieki ekip ekipa ekipy fajna fajne fajnego fajny fajnych gdzie glownie go gra graja grac gram gramy gry grze hej ich
  ile in is ja jak jaka jaki jakie jakies jakis jakiegos jako je jednak jego jej jest jestem juz kazda kazde kazdego kazdy kazdym
  kiedy klub klubow kluby kolejka kolejki kolejke konkretnie konkretny konkretne ktora ktore ktorego ktorej ktory ktorych ktorym
  liga lige ligi ligach ligami lidze lig ma maja mam masz mi miec mial mialo mnie moga moze mozesz mozna moj moje moim musi my
  mysle najblizsza najblizsze najblizszy najblizszych najlepiej najlepsza najlepsze najlepszy najlepszych najlepszego nadal nam
  nas nie niech niego no o obstaw obstawic obstawiam obstawiania obstawienia obstawilbys od ode ok okej okolo of on one oni ono oto opcja
  oparty osobno pasuje po podaj podajcie pod podobny pokaz polaczenie polacz polecasz polecisz pomoz pomozesz popros poprosze
  porzadny poszukaj postaw postawic potrzebuje powinien powinno pozycja pozycje pozycji prawie prosze prosba propozycja propozycje
  propozycji proponujesz przede przy raczej roznych rozne sadze sadzisz sam sama same samego samych samym sensowny sensowne
  sensownego sezon sezonie sie siema skladal skladac skladaj sobie sprobuj stawiam stawiac super szukam szukaj tak taka taki takie
  takiego takich tam te tego tej temu ten to toba trzeba tu tutaj twoim twoj twoje tych tylko tym typ typa typach typami typem
  typie typow typowac typu typy u uwazam uwzglednij w warto wchodzi we wedlug wejda wejdzie wez jakas dasz dajesz powiesz powiedz kto lepiej duzo marzeniem fajnie ladny ladne szybko szybki dzisiejszy widzisz wlasnie wsrod wszystkie
  wszystkich wszystko wybierz wybor wybrane wydaje wydarzen wydarzenia wylacznie wyszlo wyszukaj z za zagra zagrac zagraj zagraja
  zagralbys zaklad zaklady zakladow zakladu zalezy zaraz zdarzen zdarzenia zdarzeniami zdarzenie zdaniem ze zeby zebym zespol
  zespolow zespoly zestaw zestawu zestawienie znajdz znow teraz musze pewnie`).split(" "),
);
// ---------------------------------------------------------------- from words to tokens

export const tidy = text =>
  plain(
    text
      .replace(/\*\*|__|[`"„”“»«]|\p{Extended_Pictographic}|\u{fe0f}/gu, " ")
      .replace(/[’‘´]/g, "'")
      .replace(/[→⇒➜➡]/g, ":")
      .replace(/−/g, "-")
      .replace(/róż(?=n)/gi, "roz-"), // "różne" are no corners, which are "rożne"
  )
    .replace(/roz-n\w*/g, " ")
    .replace(/(\d),(?=\d)/g, "$1.") // 2,5
    .replace(/^[\s>#•·*|-]*(?:\d{1,2}[.)]\s+|[a-h]\)\s+)?/, "") // the number of a line
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Do these two words, side by side, belong to the name of a player? "Nico Williams", though Nico could be Nice
const named = (players, a, b) => a && b && players.some(x => x.some((n, k) => bent(b, x[k + 1] ?? "", false) && bent(a, n, false))); // prettier-ignore
export function tokens(text, ctx) {
  const out = [];
  for (let at = 0; at < text.length;) {
    if (/[\s().!?]/.test(text[at])) {
      at++;
      continue;
    }
    let size = 0,
      token = null;
    for (const [re, make] of GRAMMAR) {
      re.lastIndex = at;
      const m = re.exec(text);
      token = m?.[0] ? make(m, ctx) : undefined;
      if (token === undefined || (token === null && /^\d/.test(m[0]))) continue; // or it only looked like a date
      size = m[0].length;
      break;
    }
    // A name may begin with one of our words; it wins against the short ones
    const next = [...text.slice(at).matchAll(/[a-z0-9'.]+/g)].slice(0, 4),
      gap = k => text.slice(at + next[k - 1].index + next[k - 1][0].length, at + next[k].index),
      apart = next.findIndex((_, k) => k > 0 && !/^[ -]$/.test(gap(k))), // the words of a name stand side by side
      said = (apart < 0 ? next : next.slice(0, apart)).map(x => x[0]),
      [before] = /[a-z0-9'.]+(?=[ -]$)/.exec(text.slice(0, at)) ?? [],
      found = size < 4 && /[a-z0-9]/.test(text[at]) ? clubAt(said, ctx) : null,
      player = found?.size === 1 && (named(ctx.players, said[0], said[1]) || named(ctx.players, before, said[0])),
      club = player ? null : found;
    if (club) {
      const last = next[club.size - 1];
      size = last.index + last[0].length;
      token = club.club ? T("club", { club: club.club }) : T("doubt", { names: club.doubt, word: text.slice(at, at + size) }); // prettier-ignore
    } else if (!size) {
      const [word] = /^(?:[a-z0-9][a-z0-9.'%/-]*|.)/.exec(text.slice(at)),
        bare = word.replace(/[.'/-]+$/, "");
      size = word.length;
      if (/^(?:12|1|2|x)$/.test(bare)) token = T("digit", { said: [bare.toUpperCase()] });
      else if (/^\d+(?:\.\d+)?$/.test(bare)) token = T("number", { v: +bare, exact: bare.includes(".") });
      else
        token =
          /[a-z0-9]/.test(bare) && (!EMPTY.has(bare) || (ctx.written.has(bare) && ctx.surnames.has(bare)))
            ? T("word", { word: bare })
            : null;
    }
    if (token) out.push({ ...token });
    at += size;
  }
  return out;
}
export const together = (a, b) => a !== b && a.games.some(({ m }) => b.games.some(g => g.m === m)); // do they play each other?
const meet = (a, b) => a !== b && a.games[0].m === b.games[0].m; // and is it the next match of both?
// The tokens between commas and the words that join. after: the word before a clause
export function clauses(line) {
  const out = [Object.assign([], { after: "" })];
  let pair = -1; // where the second club of a match stands
  line.forEach((x, k) => {
    const [a, b] = [line[k - 1], line[k + 1]];
    if (x.t === "club" && a?.t === "club" && pair !== k - 1 && together(a.club, x.club)) pair = k;
    if (x.t !== "sep") out.at(-1).push(x);
    // "Hull - Leeds" and "Hull i Leeds" are one match, not two winners, but "Hull - Leeds: Hull" begins anew; of Celtic and
    // Rangers, who meet only later, the next matches are meant, unless it says "Rangers - Celtic"
    else if (a?.t === "half" && x.v === ":")
      return; // "1. połowa: powyżej 0,5 gola"
    else if (a?.t === "club" && b?.t === "club" && pair !== k - 1 && (x.v === ":" ? together : meet)(a.club, b.club))
      pair = k + 1;
    else out.push(Object.assign([], { after: x.v }));
  });
  return out;
}
// The tokens of these kinds, but for those that are not wanted (wish.mark)
export const some = (clause, ...kinds) => clause.filter(x => !x.no && kinds.includes(x.t));
