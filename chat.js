// The conversation: questions about a match, on its card, and coupons put together from a description, there and on the
// screen with the coupon (glue.js). The program answers the usual questions by itself from the numbers of the card, at
// once, everywhere and without the internet. Any other goes to Claude together with these numbers: on claude.ai the page
// asks on the account of whoever is reading (the capability `sample` of the artifact); elsewhere, as in the app for the
// phone, the reader hands the question over to an app of their choice. Nothing leaves the page before somebody asks.
import { reasons } from "./engine.js";
import * as glue from "./glue.js";
import { DEEDS, every, leg, MOST, people } from "./slip.js";
import { app, keep, setPicks, st } from "./state.js";
import { address, button, esc, note, pickButton, title } from "./ui.js";
import { read } from "./wish.js";
import {
  backOf,
  bookName,
  clock,
  dayName,
  decision,
  deedName,
  fixed,
  HELPLINE,
  moment,
  number,
  PAPER,
  percent,
  pickName,
  priceOf,
  upper,
} from "./words.js";

const $ = s => document.querySelector(s),
  name = (m, p) => pickName(p, m.home, m.away),
  chance = (m, p) => percent(m.chances[p].p),
  from = (m, p) => number(m.chances[p].min_odds),
  ROOM = { match_id: "kupon" }, // the conversation about the coupon stands where that of a match does
  current = () => (location.hash === "#kupon" ? ROOM : app.board.find(m => address(m.match_id) === location.hash)),
  text = lines => lines.filter(Boolean).join(" ");

// ---- the facts of the card without its marks ----
const SIGNS = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const plain = html =>
  html
    .replace(/<span class="g" data-tip="([^"]*)"><span[^>]*>(.)<\/span>(<em>.*?<\/em>)?<\/span>/g, "$2 $1; ") // a match
    .replace(/<br>/g, ", ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(x?)([\da-f]+);/gi, (_, hex, n) => String.fromCodePoint(parseInt(n, hex ? 16 : 10)))
    .replace(/&(\w+);/g, (x, n) => SIGNS[n] ?? x)
    .replace(/\s+/g, " ")
    .trim();
const facts = m =>
  [...m.facts.matchAll(/<tr>(.*?)<\/tr>/gs)]
    .map(([, row]) => [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(x => plain(x[1])))
    .filter(x => x.length === 3); // [what, home, away]
const others = m => [...m.facts.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/gs)].map(x => [plain(x[1]), plain(x[2])]);
const fact = (m, start) => facts(m).filter(([what]) => what.startsWith(start));

// ---- what the program answers by itself ----
const points = v => number(100 * v, Math.abs(v) >= 0.0095 ? 0 : 1, true);
function moved(m, pick, up, n) {
  const list = reasons(m, pick, "effects", 99).filter(([, v]) => v > 0 === up);
  return list.slice(0, n).map(([k, v]) => `${k[0].toLowerCase()}${k.slice(1).split(" (")[0]} ${points(v)}`);
}
const season = m =>
  fact(m, "Gospodarz u siebie").map(
    ([, h, a]) => `W tym sezonie, wygrane–remisy–porażki: ${m.home} u siebie ${h}, ${m.away} na wyjeździe ${a}.`,
  );
function why(m) {
  const c = m.chances,
    [first, other] = c["1"].p >= c["2"].p ? ["1", "2"] : ["2", "1"],
    club = { 1: m.home, 2: m.away },
    [up, down] = [moved(m, first, true, 4), moved(m, first, false, 2)],
    safe = first === "2" ? "1X" : "X2";
  return [
    Math.abs(c["1"].p - c["2"].p) < 0.06 && "Wyrównany mecz.",
    `${club[first]} wygrywa w ${chance(m, first)} takich meczów, ${club[other]} w ${chance(m, other)}, a remisem kończy się ${chance(m, "X")}.`,
    m.price_at &&
      `Wygrana ${club[first]} według rynku: ${percent(c[first].market)}, według samego modelu: ${percent(c[first].model)}.`,
    up.length && `Za tą wygraną przemawiają w modelu (punkty procentowe): ${up.join(", ")}.`,
    down.length && `Przeciw: ${down.join(", ")}.`,
    ...season(m),
    `Faworyt to nie pewniak: ${name(m, safe)} w ${chance(m, safe)} takich meczów.`,
  ];
}
const LAST = 5; // matches of a team that are named
const form = m => {
  const last = x => x.split(";").slice(0, LAST).join(",");
  return [
    ...fact(m, "Ostatnie mecze").map(
      ([, h, a]) =>
        `Ostatnie mecze, od najnowszego (W wygrana, R remis, P porażka). ${m.home}: ${last(h)}. ${m.away}: ${last(a)}.`,
    ),
    ...season(m),
    ...fact(m, "Miejsce w tabeli").map(([what, h, a]) => `${what}: ${m.home} ${h}; ${m.away} ${a}.`),
  ];
};
const both = m => [
  `Obie drużyny strzelają w ${chance(m, "btts_yes")} takich meczów (możemy się mylić: od ${percent(m.chances.btts_yes.low)} do ${percent(m.chances.btts_yes.high)}).`,
  `${m.home} strzela co najmniej jednego gola w ${chance(m, "home_over_0.5")} z nich, ${m.away} w ${chance(m, "away_over_0.5")}.`,
  ...fact(m, "Obie strzeliły").map(([what, h, a]) => `${what}: ${m.home} ${h}, ${m.away} ${a}.`),
  `Typ „tak” opłaca się od kursu ${from(m, "btts_yes")}, a „nie” od ${from(m, "btts_no")}.`,
];
const goals = m => [
  `Średnio ${number(m.final[0] + m.final[1], 1)} gola w takim meczu: ${m.home} ${number(m.final[0], 1)}, ${m.away} ${number(m.final[1], 1)}.`,
  `Powyżej 2,5 gola: ${chance(m, "over_2.5")}, opłaca się od kursu ${from(m, "over_2.5")}. Poniżej 2,5 gola: ${chance(m, "under_2.5")}, opłaca się od ${from(m, "under_2.5")}.`,
  `Najczęstszy wynik to ${m.scores[0][0]}, ale i on pada tylko raz na ${fixed(1 / m.scores[0][1], 0)} takich meczów.`,
];
const MAIN = ["1", "X", "2", "over_2.5", "under_2.5", "btts_yes", "btts_no"];
function worth(m) {
  const x = [...m.offers].sort((a, b) => b.play - a.play || b.ev - a.ev)[0],
    list = `Opłaca się dopiero od kursu: ${MAIN.map(p => `${name(m, p)} ${from(m, p)}`).join("; ")}.`;
  if (!x) return ["Nie znam jeszcze żadnych kursów na ten mecz.", list];
  const told = `${name(m, x.pick)} po ${number(x.odds)} (${bookName(x.bookmaker)})`,
    back = `z każdych 100 zł wraca średnio ${backOf(x.ev)}`;
  if (x.play) return [`Tak: ${told}, ${back}. ${upper(PAPER)}.`];
  return [
    `Żaden znany kurs się nie opłaca. Najbliżej jest ${told}: ${back}, a opłaca się od ${number(x.min_odds)}.`,
    "Duża szansa to nie to samo co zysk: bukmacher też ją zna i daje za nią niski kurs.",
    list,
  ];
}
const likely = (m, ...picks) => picks.sort((a, b) => m.chances[b].p - m.chances[a].p),
  winner = m => (m.chances["1"].p >= m.chances["2"].p ? ["1", "1X"] : ["2", "X2"]),
  dearest = m => {
    const x = m.offers.filter(o => !o.pick.startsWith("AH_")).sort((a, b) => b.play - a.play || b.ev - a.ev)[0];
    return x ? [x.pick] : [];
  };
// The ready questions, how the words of another one begin that asks for the same, and the picks that the answer is about,
// the main one first
const READY = [
  ["Kto wygra i dlaczego?", why, /\b(dlacz|czemu|skad|fawory|wygra|przegra|remis|szans)/, winner],
  ["W jakiej są formie?", form, /\b(form|passa|serii|ostatni|tabel|bilans|u siebie|wyjez)/, () => []],
  ["Czy obie strzelą?", both, /\b(btts|obie|oba|obydw)/, m => likely(m, "btts_yes", "btts_no")],
  ["Ile będzie goli?", goals, /\b(gol|bram|over|under|powyzej|ponizej|wynik)/, m => likely(m, "over_2.5", "under_2.5")],
  ["Czy jakiś kurs się opłaca?", worth, /\b(oplac|warto|warta|kurs|atrakc|value|zysk|zarob|postaw|obstaw)/, dearest],
];
const letters = s => s.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, ""); // prettier-ignore
const deeds = (m, p, least) => {
  const c = every(m);
  return DEEDS.map(d => [deedName(d).toLowerCase(), c[`${d}@${p.id}`]])
    .filter(([, x]) => x >= least)
    .map(([d, x]) => `${d} ${percent(x)}`)
    .join(", ");
};
const player = (m, p) =>
  `${p.name}: ${deeds(m, p, 0.01) || "nic wyraźnego"}. ` +
  (p.announced
    ? "Gra od pierwszej minuty."
    : `Od pierwszej minuty zagra w ${percent(p.chance)} przypadków, a te szanse dotyczą takiego meczu.`);
const split = s => letters(s).split(/[^a-z]+/).filter(Boolean); // prettier-ignore
// Is one of these words meant by one of those of the question? It may have another ending there.
const meant = (words, asked, least = 4) =>
  words.some(x => asked.some(w => w === x || (x.length >= least && w.startsWith(x))));
// Facts of the card, and of what is missing there, that share a word with the question
function onCard(m, asked) {
  const fits = what => meant(split(what).filter(w => w.length > 4).map(w => w.slice(0, 5)), asked); // prettier-ignore
  return [
    ...facts(m)
      .filter(([what]) => fits(what))
      .map(([what, h, a]) => `${what}: ${m.home} ${h}, ${m.away} ${a}.`),
    ...others(m)
      .filter(([what]) => fits(what))
      .map(([what, x]) => `${what}: ${x}.`),
    ...m.missing.filter(fits).map(what => `Tego program jeszcze nie wie: ${what}.`),
  ];
}
// The answers of the program to a question in somebody's own words, [{ text, picks }]; none when it does not know what is
// meant
export function answers(m, question) {
  const asked = split(question),
    surname = p => split(p.name).filter((_, k, all) => k > 0 || all.length === 1),
    stem = x => (x.length > 4 ? x.slice(0, -1) : x), // Haaland and Haalanda, Bruno and Bruna
    who = people(m).filter(p => meant(surname(p).map(stem), asked)),
    found = READY.map(([, say, begins, picks]) => [letters(question).search(begins), say, picks])
      .filter(([at]) => at >= 0)
      .sort((a, b) => a[0] - b[0]);
  const list = [
    ...who.slice(0, 2).map(p => ({ text: player(m, p), picks: ["goals_1", "shots_1"].map(d => `${d}@${p.id}`) })),
    ...found.slice(0, 2).map(([, say, picks]) => ({ text: text(say(m)), picks: picks(m) })),
  ];
  return list.length ? list : onCard(m, asked).map(x => ({ text: x, picks: [] }));
}

// ---- what the page knows about the match, for Claude ----
const MORE =
  "1X,12,X2,over_0.5,over_1.5,over_3.5,over_4.5,under_1.5,under_3.5,home_over_0.5,home_over_1.5,home_over_2.5,away_over_0.5,away_over_1.5,away_over_2.5,h1_over_0.5,h1_over_1.5,h2_over_0.5,h2_over_1.5".split(
    ",",
  );
const RULES = `Jesteś pomocnikiem w aplikacji „Model piłkarski”, która liczy szanse w meczach piłkarskich. Rozmawiasz po polsku ze zwykłym graczem, który nie zna statystyki.
- Najpierw odpowiedz wprost w jednym zdaniu, potem najwyżej w czterech krótkich zdaniach podaj liczby, z których to wynika. Pisz zwykłym tekstem, bez nagłówków, gwiazdek i tabel.
- Używaj tylko danych poniżej. Czego w nich nie ma, tego nie wiesz: powiedz to i nie zgaduj. Kontuzji, składów, wyników i nowin nie dopowiadaj z pamięci.
- Najbardziej prawdopodobny wynik to nie to samo co dobry kurs. Kurs opłaca się dopiero od wartości podanej w danych (po podatku 12%, z zapasem 3 zł na każde 100 zł). Przy niższym na dłuższą metę się traci.
- Prognoza zaczyna od kursu rynku i poprawia go o to, co wie model; w niektórych ligach to sam kurs, a bez kursu sam model. Model nie wygrywa z rynkiem, więc nie obiecuj zysku.
- Gdy ktoś podaje fakt, który nie pasuje do prognozy, sprawdź go w danych, przyznaj, co się zgadza, i wyjaśnij, skąd mimo to taka szansa.
- Nie namawiaj do gry i nie doradzaj stawek. Komuś, kto pisze o odrabianiu strat, długach albo o tym, że nie może przestać, podaj tę pomoc: ${HELPLINE}
- Na pytania niezwiązane z tym meczem, piłką ani z czytaniem szans odpowiedz jednym zdaniem, że pomagasz tu tylko w tym.`;
const ASKED =
  "Odpowiedz krótko i po polsku, tylko na podstawie poniższych danych z programu „Model piłkarski”. Czego w nich nie ma, tego nie zgaduj. Kurs opłaca się dopiero od wartości podanej przy typie, po podatku 12%.";

// whole: false leaves out what an app that gets it as a message can do without
export function brief(m, whole = true) {
  const line = p => {
    const x = m.chances[p];
    return `- ${[
      `${name(m, p)}: ${percent(x.p)}`,
      `opłaca się od kursu ${number(x.min_odds)}`,
      whole && `90% przedział ${percent(x.low)}–${percent(x.high)}`,
      whole && `sam model ${percent(x.model)}`,
      x.market != null && `rynek ${percent(x.market)}`,
    ]
      .filter(Boolean)
      .join(", ")}`;
  };
  const offer = x =>
    `- ${name(m, x.pick)} po ${number(x.odds)} (${x.own ? "wpisany przez pytającego, " : ""}${bookName(x.bookmaker)}): ${decision(x)}, z każdych 100 zł wraca średnio ${backOf(x.ev)}`;
  const squad = side =>
    people(m)
      .filter(p => p.side === side && (p.announced || p.chance >= 0.5))
      .map(p => {
        const about = [p.place, p.announced ? "w składzie" : `zagra ${percent(p.chance)}`].filter(Boolean).join(", ");
        return `- ${p.name} (${about}): ${deeds(m, p, 0.05) || "–"}`;
      });
  const drivers = p => `- ${name(m, p)}: ${[...moved(m, p, true, 5), ...moved(m, p, false, 5)].join(", ")}`;
  const part = (heading, lines) => (lines.length ? [`${heading}:`, ...lines] : []);
  return [
    `MECZ: ${title(m)}, ${m.league_name}, ${dayName(m.kickoff)}, ${clock(m.kickoff)} czasu polskiego. Dane z ${moment(app.about.made_at)}, ${priceOf(m, app.now)}.`,
    ...part("SZANSE", (whole ? [...MAIN, ...MORE] : MAIN).map(line)),
    `NAJCZĘSTSZE WYNIKI: ${m.scores.map(([s, p]) => `${s} ${percent(p)}`).join(", ")}. Średnio goli: ${m.home} ${number(m.final[0])}, ${m.away} ${number(m.final[1])}.`,
    ...part(
      "CO W MODELU PODNOSI I OBNIŻA SZANSĘ, w punktach procentowych wobec przeciętnego meczu tej ligi",
      (whole ? ["1", "2", "over_2.5", "btts_yes"] : ["1", "2"]).map(drivers),
    ),
    ...part("ZNANE KURSY", m.offers.map(offer)),
    ...part(
      `FAKTY, najpierw ${m.home}, potem ${m.away} (W–R–P to wygrane, remisy i porażki)`,
      facts(m).map(([what, h, a]) => `- ${what}: ${h} | ${a}`),
    ),
    ...others(m).map(([what, x]) => `- ${what}: ${x}`),
    ...(whole ? part(`ZAWODNICY, ${m.home}, szanse gdy zagrają od początku`, squad("home")) : []),
    ...(whole ? part(`ZAWODNICY, ${m.away}, szanse gdy zagrają od początku`, squad("away")) : []),
    m.missing.length > 0 && `CZEGO PROGRAM NIE WIE: ${m.missing.join(", ")}.`,
    ...[...m.warnings, ...m.notes].map(x => `UWAGA: ${x}`),
  ]
    .filter(Boolean)
    .join("\n");
}

// ---- the conversation ----
const talks = new Map(), // match -> what was said: { who: "me" | "program" | "claude", text, picks, of, coupon }
  drafts = {}, // match -> the question that is being typed
  KEPT = 12, // so much of it goes along with the next question
  GONE = ["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"]; // for good
const FAILED = {
  not_granted: "Claude nie dostał zgody, żeby tu odpowiadać, więc odpowiadam sam.",
  rate_limited: "Limit pytań do Claude na teraz się skończył. Spróbuj później.",
  invalid_json: "Claude odpowiedział niejasno, więc składam sam.",
  session_expired: "Zaloguj się na claude.ai jeszcze raz i powtórz pytanie.",
  refused: "Na to pytanie Claude nie odpowie. Zapytaj inaczej.",
};
let sample = null, // asks Claude; null where the page cannot
  hope = Boolean(globalThis.claude?.use), // can it still turn out that the page can?
  ready = null,
  asking = null; // stops the question that is on its way

const talk = m => talks.get(m.match_id) ?? talks.set(m.match_id, []).get(m.match_id);
export const saved = () => [...talks]; // for the next version of the page, which takes the place of this one
export function recall(list) {
  for (const [id, x] of list ?? []) talks.set(id, x.filter(t => t.text)); // prettier-ignore
}
const turn = (who, text, picks = [], m = null) => ({ who, text, picks, of: m?.match_id });
const WHO = { program: "Program", claude: "Claude" };
// The picks that an answer is about, one tap from the coupon
function chips({ picks, of }) {
  const m = picks?.length && app.board.find(x => x.match_id === of);
  if (!m) return "";
  const who = Object.fromEntries(m.people.map(x => [x.id, x.name])),
    one = p => pickButton(m, p, upper(pickName(p, m.home, m.away, who)), every(m)[p] ?? leg(m, [p]).win, "q");
  return `<div class="picks">${picks.map(one).join("")}</div>`;
}
function bubbles(m) {
  const list = talk(m),
    last = list.findLastIndex(x => x.coupon),
    match = m === ROOM ? null : m;
  const one = (x, k) =>
    x.who === "me"
      ? `<p class="me">${esc(x.text)}</p>`
      : `<div class="it"><small>${WHO[x.who]}</small><p>${esc(x.text || "Myślę…")}</p>${chips(x)}</div>${x.coupon ? glue.card(x, k, { match, last: k === last }) : ""}`;
  return list.map(one).join("");
}
const tap = q => button("say", esc(q), "", { q }),
  row = list => (list.length ? `<div class="choice">${list.join("")}</div>` : "");
// What the answers since the last coupon were about: "sklej z tego kupon" joins the main pick of each
const told = turns => turns.slice(turns.findLastIndex(x => x.coupon) + 1).filter(x => x.picks?.length);
// What can be said with one tap: after a coupon how to change it, after an answer a coupon from it, else how to begin
function choices(m) {
  const list = talk(m),
    then = asking ? [] : glue.next(list.at(-1), m !== ROOM),
    some = told(list).length ? [tap("Sklej z tego kupon")] : [];
  if (then.length) return row(then.map(tap));
  if (m === ROOM) return row(list.length ? some : glue.examples().map(tap));
  const rest = READY.map(([q], k) => button("ready", esc(q), "", { k }));
  return row(some.length ? [...some, ...rest] : [...rest, tap("Złóż kupon z tego meczu")]);
}
const buttons = m =>
  (asking ? button("silence", "Zatrzymaj") : `<button class="main">${m === ROOM ? "Złóż" : "Zapytaj"}</button>`) +
  (hope ? "" : button("share", "Zapytaj Claude"));
const ABOUT = {
  room: "Kupon składa program ze swoich szans. Opis, którego nie rozumie, tłumaczy mu Claude, w ramach limitu Twojego konta.",
  roomAlone:
    "Proste opisy program rozumie sam, także bez internetu. Z trudniejszym pomoże „Zapytaj Claude”: w okienku udostępniania wybierz Claude, a jego odpowiedź skopiuj i wklej tutaj.",
  match:
    "Gotowe pytania wyjaśnia program i on składa kupony. Na inne odpowiada Claude na podstawie danych tego meczu, w ramach limitu Twojego konta. Może się mylić: liczby sprawdź na karcie.",
  matchAlone:
    "Program odpowiada sam, także bez internetu, ale rozumie tylko proste pytania. „Zapytaj Claude” przekazuje pytanie razem z danymi meczu: w okienku udostępniania wybierz Claude albo „Kopiuj” i wklej je w Claude.",
};
const inside = (m, label, hint) =>
  `<div id="talk" aria-live="polite" aria-busy="${Boolean(asking)}">${bubbles(m)}</div><div id="say">${choices(m)}</div>
<form data-sub="ask"><div class="field"><label for="q">${label}</label><textarea id="q" rows="2" maxlength="4000" enterkeyhint="send" autocomplete="off" data-in="ask" data-send placeholder="${esc(hint)}">${esc(drafts[m.match_id] ?? "")}</textarea></div><div class="buttons">${buttons(m)}</div></form>
${note(ABOUT[(m === ROOM ? "room" : "match") + (hope ? "" : "Alone")])}`;
export const talkFold = m =>
  `<details class="fold" id="chat"${talk(m).length ? " open" : ""}><summary>Zapytaj o ten mecz</summary>${inside(m, "Twoje pytanie albo typy na kupon", `np. dlaczego nie ${m[m.chances["1"].p >= m.chances["2"].p ? "away" : "home"]}?`)}</details>`;
// The same on the screen with the coupon: a description becomes a coupon
export const talkCard = () =>
  `<section class="card" id="chat"><h3>Opisz kupon, a go złożę</h3><p>Napisz zwykłymi słowami, czego chcesz: ile meczów, kiedy, jaki kurs. Możesz też wkleić typy z rozmowy z chatbotem.</p>${inside(ROOM, "Jaki ma być kupon?", "np. 3 mecze na jutro, kurs około 5, bez remisów")}</section>`;

// The conversation on the screen as it stands now. asked: something was added there, so go to it
function show(asked = null) {
  const m = current(),
    box = $("#talk");
  if (!m || !box) return;
  box.innerHTML = bubbles(m);
  box.setAttribute("aria-busy", Boolean(asking));
  $("#chat form .buttons").innerHTML = buttons(m);
  $("#say").innerHTML = choices(m);
  if (asked?.match_id !== m.match_id) return;
  // a coupon is longer than the screen of a phone: begin with what was asked
  const long = talk(m).at(-1)?.coupon,
    mine = box.querySelectorAll(".me");
  (long ? mine[mine.length - 1] : box.lastElementChild)?.scrollIntoView({ block: long ? "start" : "nearest" });
}
// Who answers has changed, and with it the whole part of the screen
function again() {
  const m = current(),
    box = $("#chat");
  if (!m || !box) return;
  const { open } = box;
  box.outerHTML = m === ROOM ? talkCard() : talkFold(m);
  if (m !== ROOM) $("#chat").open = open;
}
function put(m, ...turns) {
  talk(m).push(...turns);
  show(m);
}
// The program's own answers to a question about a match, in the conversation of m
function byItself(m, about, question, x) {
  const lacks = glue.lacks(x).join("\n"),
    none = hope
      ? "Na to sam nie odpowiem. Spróbuj gotowych pytań."
      : "Na to sam nie odpowiem. „Zapytaj Claude” wyśle to pytanie razem z danymi meczu.",
    list = answers(about, question);
  if (m !== about && !list.length && !lacks) list.push({ text: text(why(about)), picks: winner(about) });
  const named = m === about ? "" : `${title(about)}. `;
  put(
    m,
    ...(list.length
      ? list.map(x => turn("program", named + x.text, x.picks, about))
      : [turn("program", lacks || none)]),
  );
}
const spoken = m =>
  talk(m)
    .filter(x => x.text)
    .slice(-KEPT);
// Claude's answer to a question about a match, from the numbers of its card
async function explain(m, options) {
  const input = [
    { role: "user", content: `${RULES}\n\n${brief(m)}` },
    ...spoken(m).map(x => ({ role: x.who === "me" ? "user" : "assistant", content: x.text })),
  ];
  const x = await sample(input, options),
    picks = read(x.text, { board: [m], now: app.now, match: m }).wish.fixed[m.match_id] ?? []; // what it speaks of
  return turn("claude", x.truncated ? `${x.text}…` : x.text, picks.filter(p => !p.startsWith("score_")).slice(0, 4), m);
}
// Claude's reading of a description; the coupon itself is the program's
async function translate(m, room, { signal }) {
  const half = e => Promise.reject({ code: e?.code }), // what there is of the JSON is nothing to read
    json = await sample.json(glue.prompt(spoken(m), room.was), { cache: false, signal }).catch(half),
    x = glue.heard(json),
    say = typeof json?.say === "string" ? json.say : "";
  return x ? { ...glue.answer(x, { ...room, say }), who: "claude" } : turn("claude", say || glue.HELP);
}
// One question at a time goes to Claude. When it does not answer, the program says why, and where it never will, or always
// can, does by itself what it can
async function byClaude(m, what, otherwise, always) {
  const turns = talk(m),
    answer = turn("claude", ""),
    { signal } = (asking = new AbortController());
  turns.push(answer);
  show(m);
  let failed = null;
  try {
    Object.assign(answer, await what({ cache: false, signal, onText: x => ((answer.text = x.text), show()) }));
  } catch (e) {
    failed = e?.code ?? "unknown";
    answer.text = e?.text ?? "";
    if (!answer.text) turns.splice(turns.indexOf(answer), 1);
    if (GONE.includes(failed)) sample = hope = false;
    if (failed !== "cancelled")
      turns.push(turn("program", FAILED[failed] ?? "Claude teraz nie odpowiada. Spróbuj jeszcze raz."));
  }
  asking = null;
  if (!hope) again();
  if (failed && (!hope || (always && !["cancelled", "refused"].includes(failed)))) otherwise();
  else show(answer.coupon ? m : null);
}
async function ask(m, question) {
  if (!m || !question || asking) return;
  const turns = talk(m),
    match = m === ROOM ? null : m,
    room = { match, was: glue.before(turns), told: told(turns), seen: turns.filter(x => x.coupon).map(x => x.coupon.picks) }, // prettier-ignore
    x = glue.understand(question, room),
    about = x.match ?? match, // the match that a question is about
    coupon = x.about || !about,
    alone = () => (coupon ? put(m, glue.answer(x, room)) : byItself(m, about, question, x));
  put(m, turn("me", question));
  if ((x.about && (x.clear || x.trouble)) || (!x.about && about && about !== match)) return alone();
  await connect();
  if (!sample) return alone();
  return byClaude(m, o => (coupon ? translate(m, room, o) : explain(m, o)), alone, coupon);
}

// ---- for the page ----
// Can the page ask Claude? Where it cannot, the answer may take a while.
export const connect = () =>
  (ready ??= (async () => {
    if (!hope) return;
    sample = await globalThis.claude.use("sample").catch(() => null);
    hope = Boolean(sample);
    if (!hope) again();
  })());
export const typing = { ask: t => (drafts[current().match_id] = t.value) };
export const sent = {
  async ask() {
    const m = current(),
      question = $("#q").value.trim();
    if (!m || !question || asking) return;
    drafts[m.match_id] = $("#q").value = "";
    return ask(m, question);
  },
};
export const actions = {
  ready({ dataset: { k } }) {
    const m = current(),
      [question, what, , picks] = READY[k];
    if (m && !asking) put(m, turn("me", question), turn("program", text(what(m)), picks(m), m));
  },
  say: ({ dataset: { q } }) => ask(current(), q),
  silence: () => asking?.abort(),
  // The coupon of an answer becomes the reader's; on the card of a match its picks join the others
  glue({ dataset: { n } }) {
    const m = current(),
      { coupon } = talk(m)[+n],
      was = st.slip,
      left = Object.entries(coupon.picks).filter(([id]) => app.board.some(x => x.match_id === id)),
      picks = { ...(m === ROOM ? {} : was.picks), ...Object.fromEntries(left) };
    if (Object.keys(picks).length > MOST) return app.tell(`Na jednym kuponie może być najwyżej ${MOST} meczów.`);
    talk(m)[+n].taken = true;
    setPicks(picks);
    if (coupon.wish.stake) st.slip.stake = String(coupon.wish.stake).replace(".", ",");
    keep();
    app.draw();
    if (m === ROOM) scrollTo({ top: 0 });
    const said =
      m !== ROOM
        ? "Dodane do Twojego kuponu."
        : Object.keys(was.picks).length
          ? "Zastąpił Twój poprzedni kupon."
          : "To teraz Twój kupon. Wpisz kurs swojego bukmachera.";
    app.tell(said, () => {
      st.slip = was;
      keep();
      app.draw();
    });
  },
  async share() {
    const m = current(),
      turns = talk(m),
      last = turns.findLastIndex(x => x.who === "me"),
      draft = drafts[m.match_id]?.trim(),
      asked = draft || turns[last]?.text,
      text =
        m === ROOM
          ? glue.handover(asked, glue.before(draft ? turns : turns.slice(0, Math.max(last, 0))))
          : `${asked || "Co warto wiedzieć o tym meczu?"}\n\n${ASKED}\n\n${brief(m, false)}`;
    try {
      if (navigator.share) return await navigator.share({ text });
    } catch (e) {
      if (e?.name === "AbortError") return; // closed without choosing anybody
    }
    try {
      await navigator.clipboard.writeText(text);
      app.tell(m === ROOM ? "Skopiowane. Wklej to w Claude, a odpowiedź tutaj." : "Skopiowane. Wklej to w Claude.");
    } catch {
      app.tell("Nie udało się skopiować pytania.");
    }
  },
};
