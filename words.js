// What the program says, in Polish (src/betmodel/labels.py)

import { playerPick } from "./builder.js";
import { settings, utc } from "./engine.js";

const SIDES = {
  1: "{0} wygra",
  X: "remis",
  2: "{1} wygra",
  "1X": "{0} nie przegra (1X)",
  12: "bez remisu (12)",
  X2: "{1} nie przegra (X2)",
};
const WHAT = {
  shots: ["odda strzał", "odda {}+ strzały"],
  target: ["odda celny strzał", "odda {}+ celne strzały"],
  goals: ["strzeli gola", "strzeli {}+ gole"],
  assists: ["zaliczy asystę", "zaliczy {}+ asysty"],
  points: ["gol lub asysta", "{}+ gole i asysty"],
};
const DEED = {
  goals_1: "Gol",
  goals_2: "2+ gole",
  shots_1: "Strzał",
  target_1: "Celny strzał",
  assists_1: "Asysta",
  points_1: "Gol lub asysta",
  shots_5: "5+ strzałów",
};
export const STATUS = {
  open: "czeka",
  won: "wygrany",
  lost: "przegrany",
  void: "zwrot",
  part: "częściowo",
  check: "sprawdź",
  cashed: "cash-out",
};
export const MONEY = { deposit: "Wpłata", withdrawal: "Wypłata", bonus: "Bonus", correction: "Poprawka" };
export const HELPLINE =
  "Graj tylko za tyle, ile możesz stracić. Gdy gra przestaje być zabawą, zadzwoń: Telefon Zaufania „Uzależnienia Behawioralne” 801 889 880, codziennie od 17 do 22.";
export const SHOTS_NOTE =
  "Szanse zawodników to szacunek, gdy zagrają od pierwszej minuty. Pojedyncze typy sprawdziły się na meczach z listopada i grudnia 2026; kilka typów z tego samego meczu wchodziło tam nieco częściej, niż obiecuje program.";

// Digits as Python prints them: an exact half goes to the even neighbour
export const fixed = (x, n) => {
  const y = Math.abs(x) * 10 ** n,
    f = Math.floor(y),
    tie = y - f === 0.5 && (2 * f + 1) % 5 ** n === 0;
  return tie && f % 2 === 0 ? ((Math.sign(x) * f) / 10 ** n).toFixed(n) : x.toFixed(n);
};
export function number(x, digits = 2, sign = false) {
  if (x == null || Number.isNaN(x)) return "–";
  let s = fixed(x, digits);
  if (+s === 0) s = s.replace("-", "");
  else if (sign && +s > 0) s = "+" + s;
  return s.replace(".", ",").replace("-", "−");
}
export const percent = (p, digits = 0, sign = false) =>
  p == null || Number.isNaN(p) ? "–" : number(100 * p, digits, sign) + "%";
export function zloty(x, sign = false) {
  if (x == null || Number.isNaN(x)) return "–";
  const whole = Math.abs(x - Math.round(x)) < 0.005,
    [a, b] = fixed(Math.abs(x), whole ? 0 : 2).split(".");
  const text = a.replace(/\B(?=(\d{3})+$)/g, "\u00a0") + (b ? "," + b : "");
  return (x <= -0.005 ? "−" : sign && x >= 0.005 ? "+" : "") + text + " zł";
}
export const backOf = ev => zloty(+fixed(100 * (1 + ev), 1));
export function count(n, one, few, many) {
  const some = [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100);
  return `${n} ${n === 1 ? one : some ? few : many}`;
}
export const coupons = n => count(n, "kupon", "kupony", "kuponów");
export const monthName = month => {
  const [year, k] = month.split("-").map(Number);
  return `${["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"][k - 1]} ${year}`;
};

// What has to happen, in the words of a coupon. who: names of the players by id
export function pickName(pick, home = "gospodarz", away = "gość", who = {}) {
  const x = playerPick(pick);
  if (x) {
    const deed = WHAT[x[0]][x[1] > 1 ? 1 : 0].replace("{}", x[1]).replace("5+ strzały", "5+ strzałów");
    return `${who[x[2]] || "zawodnik"}${x[0] === "points" ? ":" : ""} ${deed}`;
  }
  if (pick.includes("&"))
    return pick
      .split("&")
      .map(p => pickName(p, home, away))
      .join(" i ");
  if (SIDES[pick]) return SIDES[pick].replace("{0}", () => home).replace("{1}", () => away);
  if (pick.startsWith("AH_")) {
    const [, side, line] = pick.split("_");
    return `handicap ${side === "H" ? home : away} ${line === "+0" ? "0" : line.replace("-", "−").replace(".", ",")}`;
  }
  if (pick.startsWith("btts")) return `obie strzelą: ${pick.endsWith("yes") ? "tak" : "nie"}`;
  if (pick.startsWith("goals_")) {
    const [a, b] = pick.split("_").slice(1).map(Number);
    return `${a}–${b} ${b === 1 ? "gol" : b < 5 ? "gole" : "goli"} w meczu`;
  }
  if (pick.startsWith("score_")) return "wynik " + pick.slice(6);
  const [, side = "", way, line] = /^(home_|away_|h1_|h2_)?(over|under)_(.+)$/.exec(pick),
    whose = { home_: home, away_: away }[side],
    over = way === "over";
  if (whose && line === "0.5") return `${whose} ${over ? "strzeli" : "nie strzeli"} gola`;
  const before = whose ? whose + " " : side ? { h1_: "1. połowa: ", h2_: "2. połowa: " }[side] : "";
  return `${before}${over ? "powyżej" : "poniżej"} ${line.replace(".", ",")} gola`;
}
export const deedName = deed => DEED[deed] || deed.at(-1) + "+ strzały";
export const often = p =>
  p >= 0.95
    ? "prawie zawsze"
    : p >= 0.15
      ? `${Math.floor(10 * p + 0.5)} na 10`
      : p >= 0.002
        ? `1 na ${fixed(1 / p, 0)}`
        : "prawie nigdy";
function ofTen(shares) {
  const whole = shares.map(x => Math.floor(10 * x)),
    rest = shares.map((_, k) => k).sort((a, b) => whole[a] - 10 * shares[a] - (whole[b] - 10 * shares[b]));
  for (const k of rest.slice(0, 10 - whole.reduce((a, b) => a + b, 0))) whole[k]++;
  return whole;
}
// The forecast of a match in three plain sentences
export function inShort(m) {
  const c = m.chances,
    p = ["1", "2", "X"].map(k => c[k].p),
    name = [m.home, m.away],
    n = ofTen(p).map((k, i) => (k ? String(k) : `rzadko (1 na ${fixed(1 / p[i], 0)})`)),
    [a, b] = p[0] >= p[1] ? [0, 1] : [1, 0],
    over = c["over_2.5"].p,
    mood = over >= 0.58 ? "więcej niż" : over <= 0.42 ? "mniej niż" : "tyle, co",
    [score, chance] = m.scores[0];
  return [
    Math.abs(p[0] - p[1]) < 0.06
      ? `Wyrównany mecz. Na 10 takich meczów ${name[a]} wygrywa ${n[a]}, ${name[b]} ${n[b]}, a remisem kończy się ${n[2]}.`
      : `Faworyt: ${name[a]}. Na 10 takich meczów wygrywa ${n[a]}, remisuje ${n[2]}, a przegrywa ${n[b]}.`,
    `Goli pewnie ${mood} zwykle: średnio ${number(m.final[0] + m.final[1], 1)} w takim meczu. Obie drużyny strzelają w ${often(c.btts_yes.p)} meczów.`,
    `Najczęstszy wynik to ${score}, ale i on pada tylko raz na ${fixed(1 / chance, 0)} takich meczów.`,
  ];
}
export const legName = x => x.text || `${x.home} – ${x.away}`;
// The picks of a leg in words and how each ended ("" while nobody knows)
export const legPicks = x => [
  ...(x.picks || []).map((p, k) => [pickName(p, x.home, x.away, x.players), x.states?.[k] || ""]),
  ...(x.other || []).map(o => [o.text, o.state || ""]),
];
export const couponLines = c =>
  c.legs.map(x =>
    [
      legName(x),
      legPicks(x)
        .map(([t]) => t)
        .join(" + "),
    ]
      .filter(Boolean)
      .join(": "),
  );
export function couponNews(c) {
  const end = {
    won: `wygrany, wraca ${zloty(c.paid)}`,
    lost: "przegrany",
    void: `zwrot ${zloty(c.paid)}`,
    check: "mecze się skończyły, ale nie wszystko da się rozliczyć: sprawdź go u bukmachera",
  }[c.status];
  return `kupon ${c.id} po kursie ${number(c.odds)}: ${end}`;
}
// What a price is worth (slip.worth), for somebody who has never heard of expected value
export function priceVerdict(w) {
  const back = `z każdych 100 zł wraca średnio ${number(100 * (1 + w.ev), 0)} zł`;
  if (w.state === "bad") return `Za niski kurs: ${back}.`;
  if (w.state === "thin") return `Na styk: ${back}, ale tylko jeśli naszej szansy nie zawyżamy.`;
  if (w.state === "odd")
    return `Podejrzanie wysoki kurs: ${back.replace("wraca", "wracałoby")}. Sprawdź, czy jest dobrze przepisany i dotyczy tych samych typów. Przy tak dużej różnicy częściej myli się nasza szansa niż bukmacher.`;
  return `Kurs wyższy, niż wynika z szansy: ${back}.`;
}

// ---- days and hours, on the clock of Warsaw ----
const FORMAT = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const MONTHS =
  "stycznia,lutego,marca,kwietnia,maja,czerwca,lipca,sierpnia,września,października,listopada,grudnia".split(",");
const SHORT = {
  poniedziałek: "pon",
  wtorek: "wt",
  środa: "śr",
  czwartek: "czw",
  piątek: "pt",
  sobota: "sob",
  niedziela: "ndz",
};
const ms = t => Date.parse(utc(t) + "Z");
export const minutes = (a, b) => (ms(a) - ms(b)) / 6e4;
export const parts = t => Object.fromEntries(FORMAT.formatToParts(new Date(ms(t))).map(x => [x.type, x.value]));
export const clock = t => (({ hour, minute }) => `${hour}:${minute}`)(parts(t));
export const moment = t => (t ? (p => `${p.day}.${p.month} ${p.hour}:${p.minute}`)(parts(t)) : "–");
export const dayShort = t => (p => `${SHORT[p.weekday]} ${p.day}.${p.month}`)(parts(t));
export const dayName = t => (p => `${p.weekday}, ${+p.day} ${MONTHS[+p.month - 1]}`)(parts(t));
export const upper = s => s[0].toUpperCase() + s.slice(1);
export const span = m =>
  m < 100 ? `${fixed(m, 0)} min` : m < 2880 ? `${fixed(m / 60, 0)} h` : `${fixed(m / 1440, 0)} dni`;
export const age = (t, now) => (!t ? "nigdy" : minutes(now, t) < 2 ? "przed chwilą" : span(minutes(now, t)) + " temu");
export function until(t, now) {
  const m = minutes(t, now);
  if (m <= 0) return "mecz się zaczął";
  return "za " + (m < 120 ? `${fixed(m, 0)} min` : m < 2880 ? `${fixed(m / 60, 0)} h` : `${fixed(m / 1440, 0)} dni`);
}
export function lineupText(m) {
  if (m.lineup === "known") return "jest";
  if (m.lineup === "no_source") return "brak źródła";
  return "od\u00a0" + clock(new Date(ms(m.kickoff) - settings().limits.from_min * 6e4).toISOString().slice(0, 19));
}

// ---- prices and the coupons that the program makes ----
export const games = n => count(n, "mecz", "mecze", "meczów");
export const bookName = b => (b === "avg" ? "średnia rynku" : b);
export const notYours = b =>
  b === "avg" ? "to średnia rynku" : b === settings().reference ? `${b} nie przyjmuje zakładów z Polski` : null;
export const priceOf = (m, now) =>
  !m.price_at
    ? "bez kursów"
    : `${{ typed: "kursy wpisane", avg: "średnie kursy" }[m.price_source] || "kursy " + m.price_source} ${age(m.price_at, now)}`;
export const decision = x => (x.play ? "opłaca się, na razie na niby" : x.reason); // nothing is proved yet
export const PAPER = "na razie na niby: program nie udowodnił jeszcze, że wygrywa z bukmacherami";
export const factors = list =>
  list
    .map(([k, v]) => (n => `${n[0].toLowerCase() + n.slice(1)} ${number(100 * v, 1, true)}`)(k.split(" (")[0]))
    .join(", ") + (list.length ? " pkt proc." : "brak wyraźnych");
export const RISKS = { low: "niskie", balanced: "zbalansowane", high: "wysokie" };
export function risk(name) {
  const { coupon, betting } = settings(),
    x = coupon.risk[name];
  return [
    `${coupon.legs_min}–${x.legs_max} typy z różnych meczów`,
    x.min_chance && `każdy z szansą co najmniej ${percent(x.min_chance)}`,
    x.no_warnings && "bez meczów o starych, dziwnych lub sprzecznych kursach",
    x.certain
      ? "zysk także wtedy, gdy szansa jest trochę niższa, niż myślimy"
      : "zysk może zniknąć, gdy szansa jest trochę niższa, niż myślimy",
    `stawka najwyżej ${percent(betting.max_stake)} budżetu`,
  ]
    .filter(Boolean)
    .join(", ");
}
const range = (a, b) => `${number(a, 1)}–${number(b, 1)}`;
// found, wish: of engine.find
export function couponSteps(found, wish) {
  const names = {
    known: "Kursy na te dni",
    judged: "… które da się teraz ocenić (powód jest na karcie meczu)",
    chance: `… z szansą co najmniej ${percent(settings().coupon.risk[wish.risk].min_chance)}`,
    calm: "… z meczów bez ostrzeżeń o kursach",
    value: `… z których wraca średnio co najmniej ${backOf(wish.value)} z każdych 100 zł`,
    certain: "… także wtedy, gdy szansa jest trochę niższa, niż myślimy",
  };
  return found.steps.map(([k, n]) => [names[k], number(n, 0)]);
}
export function couponWhy(found, wish) {
  const odds = range(wish.lo, wish.hi),
    left = Object.fromEntries(found.steps);
  if (found.why === "odds")
    return `Są typy, które się opłacają, ale kursu ${odds} nie da się z nich złożyć: możliwe są kursy ${range(...found.reach)}. Najbliżej jest ten kupon.`;
  if (found.why === "value") {
    const start = `Żaden kupon o kursie ${odds} nie opłaca się przy tym ryzyku. Najbliżej jest ten`;
    return found.closest.ev > 0
      ? `${start}: cały wychodzi na plus tylko dlatego, że podatek płaci się raz, a osobno typy się nie bronią.`
      : `${start}, ale z każdych 100 zł wraca z niego średnio ${number(100 * (1 + found.closest.ev), 0)} zł.`;
  }
  if (found.reach)
    return `Przy tym ryzyku kursu ${odds} nie da się złożyć: możliwe są kursy ${range(...found.reach)}. Zmień kurs albo ryzyko.`;
  if (left.known && left.judged === 0)
    return "Żadnego kursu na te dni nie da się teraz ocenić: są na przykład sprzed ogłoszenia składów (powód jest na karcie meczu). Wpisz tam aktualne kursy, razem z kursami 1, X i 2.";
  if (left.chance && left.calm === 0)
    return "Wszystkie dość pewne typy są z meczów, których kursy są stare albo dziwne (powód jest na karcie meczu). Wpisz tam świeże kursy albo wybierz inne ryzyko.";
  return "Kupon potrzebuje kursów z co najmniej 2 różnych meczów u jednego bukmachera. Kursy wpiszesz na karcie meczu.";
}
export function couponState(c) {
  if (c.ev <= 0) return ["nie opłaca się: nie graj", "bad"];
  if (c.bookmaker === settings().reference) return ["tylko do porównania", "warn"];
  return c.rule ? ["każdy typ osobno się opłaca", "good"] : ["nie każdy typ osobno się opłaca", "warn"];
}
export function couponRisk(c) {
  const off = c.legs.some(x => x.push > 0),
    streak = (1 - c.win) ** 10;
  return (
    `Na 100 takich kuponów ${off ? "nieprzegranych" : "wygranych"} jest średnio ${number(100 * c.win, c.win >= 0.01 ? 0 : 1)}, ` +
    `a szansa na 10 przegranych z rzędu to ${streak >= 0.01 ? percent(streak) : "mniej niż 1%"}.` +
    (off ? " Zwrócony typ liczy się po kursie 1,00, więc wypłata bywa mniejsza." : "")
  );
}
