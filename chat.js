// Questions about a match, on its card. The program answers the usual ones by itself from the numbers of the card, at
// once, everywhere and without the internet. Any other goes to Claude together with these numbers: on claude.ai the page
// asks on the account of whoever is reading (the capability `sample` of the artifact); elsewhere, as in the app for the
// phone, the reader hands the question over to an app of their choice. Nothing leaves the page before somebody asks.
import { reasons } from "./engine.js";
import { chances, DEEDS, people } from "./slip.js";
import { app } from "./state.js";
import { address, button, esc, note, title } from "./ui.js";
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
  current = () => app.board.find(m => address(m.match_id) === location.hash),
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
// The ready questions, and how the words of another one begin that asks for the same
const READY = [
  ["Kto wygra i dlaczego?", why, /\b(dlacz|czemu|skad|fawory|wygra|przegra|remis|szans)/],
  ["W jakiej są formie?", form, /\b(form|passa|serii|ostatni|tabel|bilans|u siebie|wyjez)/],
  ["Czy obie strzelą?", both, /\b(btts|obie|oba|obydw)/],
  ["Ile będzie goli?", goals, /\b(gol|bram|over|under|powyzej|ponizej|wynik)/],
  ["Czy jakiś kurs się opłaca?", worth, /\b(oplac|warto|warta|kurs|atrakc|value|zysk|zarob|postaw|obstaw)/],
];
const letters = s => s.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, ""); // prettier-ignore
const deeds = (m, p, least) => {
  const c = chances(m);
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
// The answers of the program to a question in somebody's own words; none when it does not know what is meant
export function answers(m, question) {
  const asked = split(question),
    surname = p => split(p.name).filter((_, k, all) => k > 0 || all.length === 1),
    stem = x => (x.length > 4 ? x.slice(0, -1) : x), // Haaland and Haalanda, Bruno and Bruna
    who = people(m).filter(p => meant(surname(p).map(stem), asked)),
    found = READY.map(([, say, begins]) => [letters(question).search(begins), say])
      .filter(([at]) => at >= 0)
      .sort((a, b) => a[0] - b[0]);
  const list = [...who.slice(0, 2).map(p => player(m, p)), ...found.slice(0, 2).map(([, say]) => text(say(m)))];
  return list.length ? list : onCard(m, asked);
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
const talks = new Map(), // match -> what was said: { who: "me" | "program" | "claude", text }
  drafts = {}, // match -> the question that is being typed
  KEPT = 12, // so much of it goes along with the next question
  GONE = ["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"]; // for good
const FAILED = {
  not_granted: "Claude nie dostał zgody, żeby tu odpowiadać, więc odpowiadam sam.",
  rate_limited: "Limit pytań do Claude na teraz się skończył. Spróbuj później.",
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
const WHO = { program: "Program", claude: "Claude" };
const bubbles = m =>
  talk(m)
    .map(({ who, text }) =>
      who === "me"
        ? `<p class="me">${esc(text)}</p>`
        : `<p class="it"><small>${WHO[who]}</small>${esc(text || "Myślę…")}</p>`,
    )
    .join("");
const buttons = () =>
  (asking ? button("silence", "Zatrzymaj") : '<button class="main">Zapytaj</button>') +
  (hope ? "" : button("share", "Zapytaj Claude"));
const about = () =>
  hope
    ? "Gotowe pytania wyjaśnia program. Na Twoje odpowiada Claude na podstawie danych tego meczu, w ramach limitu Twojego konta. Może się mylić: liczby sprawdź na karcie."
    : "Program odpowiada sam, także bez internetu, ale rozumie tylko proste pytania. „Zapytaj Claude” przekazuje pytanie razem z danymi meczu: w okienku udostępniania wybierz Claude albo „Kopiuj” i wklej je w Claude.";
export const talkFold = m =>
  `<details class="fold" id="chat"${talk(m).length ? " open" : ""}><summary>Zapytaj o ten mecz</summary>
<div class="choice">${READY.map(([q], k) => button("ready", esc(q), "", { k })).join("")}</div>
<div id="talk" aria-live="polite" aria-busy="${Boolean(asking)}">${bubbles(m)}</div>
<form data-sub="ask"><div class="field"><label for="q">Twoje pytanie</label><input id="q" value="${esc(drafts[m.match_id] ?? "")}" autocomplete="off" maxlength="600" enterkeyhint="send" data-in="ask" placeholder="np. dlaczego nie ${esc(m[m.chances["1"].p >= m.chances["2"].p ? "away" : "home"])}?"></div><div class="buttons">${buttons()}</div></form>
${note(about())}</details>`;

// The conversation of the match on the screen as it stands now. asked: something was added there, so go to it
function show(asked = null) {
  const m = current(),
    box = $("#talk");
  if (!m || !box) return;
  box.innerHTML = bubbles(m);
  box.setAttribute("aria-busy", Boolean(asking));
  $("#chat .buttons").innerHTML = buttons();
  if (asked?.match_id === m.match_id) box.lastElementChild?.scrollIntoView({ block: "nearest" });
}
// Who answers has changed, and with it the whole part of the card
function again() {
  const m = current(),
    box = $("#chat");
  if (!m || !box) return;
  const { open } = box;
  box.outerHTML = talkFold(m);
  $("#chat").open = open;
}
function put(m, who, text) {
  talk(m).push({ who, text });
  show(m);
}
function byItself(m, question) {
  const none = hope
    ? "Na to sam nie odpowiem. Spróbuj gotowych pytań."
    : "Na to sam nie odpowiem. „Zapytaj Claude” wyśle to pytanie razem z danymi meczu.";
  put(m, "program", answers(m, question).join("\n\n") || none);
}
async function byClaude(m, question) {
  const turns = talk(m),
    answer = { who: "claude", text: "" },
    input = [
      { role: "user", content: `${RULES}\n\n${brief(m)}` },
      ...turns.slice(-KEPT).map(x => ({ role: x.who === "me" ? "user" : "assistant", content: x.text })),
    ];
  const { signal } = (asking = new AbortController());
  turns.push(answer);
  show(m);
  try {
    const x = await sample(input, { cache: false, signal, onText: x => ((answer.text = x.text), show()) });
    answer.text = x.truncated ? `${x.text}…` : x.text;
  } catch (e) {
    const code = e?.code;
    answer.text = e?.text ?? "";
    if (!answer.text) turns.splice(turns.indexOf(answer), 1);
    if (GONE.includes(code)) sample = hope = false;
    if (code !== "cancelled")
      turns.push({ who: "program", text: FAILED[code] ?? "Claude teraz nie odpowiada. Spróbuj jeszcze raz." });
    if (!hope) byItself(m, question);
  }
  asking = null;
  if (hope) show();
  else again();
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
    put(m, "me", question);
    await connect();
    if (sample) return byClaude(m, question);
    byItself(m, question);
  },
};
export const actions = {
  ready({ dataset: { k } }) {
    const m = current(),
      [question, say] = READY[k];
    if (!m || asking) return;
    put(m, "me", question);
    put(m, "program", text(say(m)));
  },
  silence: () => asking?.abort(),
  async share() {
    const m = current(),
      asked = drafts[m.match_id]?.trim() || talk(m).findLast(x => x.who === "me")?.text,
      text = `${asked || "Co warto wiedzieć o tym meczu?"}\n\n${ASKED}\n\n${brief(m, false)}`;
    try {
      if (navigator.share) return await navigator.share({ text });
    } catch (e) {
      if (e?.name === "AbortError") return; // closed without choosing anybody
    }
    try {
      await navigator.clipboard.writeText(text);
      app.tell("Skopiowane. Wklej to w Claude.");
    } catch {
      app.tell("Nie udało się skopiować pytania.");
    }
  },
};
