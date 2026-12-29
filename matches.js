// The list of matches and the page of one match, with the bet builder.
import { talkFold } from "./chat.js";
import { COMBINED, doubts, effects, GOALS, newer, reasons } from "./engine.js";
import { DEEDS, every, offered, people, tap } from "./slip.js";
import { app, keep, setPicks, st } from "./state.js";
import {
  address,
  amount,
  books,
  button,
  card,
  check,
  chip,
  choice,
  esc,
  field,
  fold,
  more,
  note,
  onSlip,
  options,
  pickButton,
  select,
  table,
  tiles,
  title,
  trio,
  two,
  warn,
} from "./ui.js";
import {
  backOf,
  bookName,
  clock,
  count,
  dayName,
  dayShort,
  decision,
  deedName,
  factors,
  fixed,
  inShort,
  lineupText,
  minutes,
  moment,
  notYours,
  number,
  often,
  PAPER,
  percent,
  pickName,
  priceOf,
  SHOTS_NOTE,
  span,
  until,
  upper,
  zloty,
} from "./words.js";

const name = (m, p) => pickName(p, m.home, m.away);
export const near = list => list.filter(m => minutes(m.kickoff, app.now) <= 1440 * app.about.near_days);
export const days = () => [
  ...(near(app.board).length ? [["near", `najbliższe ${app.about.near_days} dni`]] : []),
  ...[...new Set(app.board.map(m => dayShort(m.kickoff)))].map(d => [d, d]),
  ["all", "wszystkie"],
];
export const onDay = v =>
  v === "near" ? near(app.board) : app.board.filter(m => v === "all" || dayShort(m.kickoff) === v);
export const best = (matches, played = true) =>
  matches
    .flatMap(m => {
      const seen = new Set();
      return m.offers
        .filter(x => (x.play || !played) && !seen.has(x.group) && seen.add(x.group))
        .map(x => ({ ...x, match: m }));
    })
    .sort((a, b) => b.play - a.play || b.ev - a.ev);

// ---- what a price is worth ----
const priced = rows =>
  table(
    ["Typ", "Szansa", "Kurs", "Opłaca się od", "Ze 100 zł wraca"],
    rows.map(([n, about, x]) => [two(n, about), percent(x.p), number(x.odds), number(x.min_odds), backOf(x.ev)]),
  );
// One pick with everything needed to judge it. money: what stakes are counted from; a pick of a coupon has none
export function judged(m, x, money = null) {
  const back = x.push ? `, zwrot ${percent(x.push)}` : "";
  const list = [
    [percent(x.p), `szansa, od ${percent(x.low)} do ${percent(m.chances[x.pick].high)}${back}`],
    [backOf(x.ev), "wraca średnio z każdych 100 zł"],
    [number(x.min_odds), "opłaca się od kursu"],
  ];
  if (money != null) {
    const end = x.stake ? "ją zmniejszył" : "wykorzystany",
      limit = x.limited ? `, limit ${percent(app.about.betting.max_daily)} na dzień ${end}` : "";
    list.push([zloty(+fixed(x.stake * money, 2)), `stawka, ${percent(x.stake, 2)} budżetu${limit}`]);
  }
  return (
    `<div class="banner">${money != null ? chip("✓ opłaca się", "good") : ""}<b>${esc(name(m, x.pick))}</b><span>po ${number(x.odds)}${money != null ? ` (${esc(bookName(x.bookmaker))})` : ""}</span></div>` +
    `<p class="muted small"><a href="${address(m.match_id)}"><u>${esc(title(m))}</u></a>, ${moment(m.kickoff)}, ${esc(m.league_name)}${money != null ? `. ${upper(PAPER)}.` : ""}</p>${tiles(list)}` +
    `<dl><dt>Co ją podnosi, a co obniża</dt><dd>${esc(factors(reasons(m, x.pick, "effects")))}</dd><dt>Czego nie wiemy</dt><dd>${esc(m.missing.join(", "))}</dd></dl>`
  );
}

// ---- the list ----
const REST = 36 * 60; // minutes after which also the strength of the teams is out of date: a round has been played
const hourAgo = t => minutes(app.now, t) > 60 * app.about.betting.max_price_gap_h;
export const live = () => !!app.live && !hourAgo(app.live); // the phone asks for prices and line-ups itself
export const behind = () => !live() && hourAgo(app.about.made_at); // no price of these data can be of this hour any more
export const missed = () =>
  live() || app.about.hours ? minutes(app.now, app.about.made_at) > (live() ? REST : 125) : behind(); // a page made every hour is late
export const rhythm = () =>
  (([a, b]) => `co godzinę od ${a} do ${b}, a przed meczami także po ogłoszeniu składów`)(app.about.hours); // once the owner has allowed the new page
function stale() {
  const A = app.about,
    hour = +clock(app.now).slice(0, 2),
    night = A.hours && minutes(app.now, A.made_at) < 720 && (hour <= A.hours[0] || hour >= A.hours[1]);
  if (live()) return "kursy i składy są nowe, ale drużyny bez ostatnich wyników";
  if (night) return `nowe będą rano, po ${A.hours[0]}`;
  return "nowszych kursów, składów i wyników tu nie ma";
}
function verdict(money) {
  const A = app.about,
    plays = best(app.board),
    n = plays.length,
    old = !A.prices_at || minutes(app.now, A.prices_at) > 60 * A.limits.old_h,
    whose = A.prices_at ? `kursy z ${moment(A.prices_at)}` : "nie ma kursów";
  const chips = [
    missed() && chip(`! dane sprzed ${span(minutes(app.now, A.made_at))}: ${stale()}`, "warn"),
    old
      ? chip(`! ${whose}: sprawdź u bukmachera`, "warn")
      : chip(`${behind() ? "" : "✓ "}${whose}`, behind() ? "" : "good"),
  ].filter(Boolean);
  const text = n
    ? `<b>${count(n, "kurs się opłaca", "kursy się opłacają", "kursów się opłaca")}</b><span>${PAPER}</span>`
    : "<b>Dziś nic nie graj</b><span>Żaden znany kurs nie daje zysku po podatku. Masz lepszy u swojego bukmachera? Wpisz go na kuponie.</span>";
  return (
    card(null, `<div class="banner">${text}</div><div class="chips">${chips.join("")}</div>`) +
    plays.map(x => card(null, judged(x.match, x, money))).join("")
  );
}
function row(m) {
  const c = m.chances,
    known = m.lineup === "known",
    link = address(m.match_id),
    plays = best([m]).map(x => chip(`✓ ${name(m, x.pick)} po ${number(x.odds)} się opłaca`, "good"));
  const state = known ? chip("✓ są składy", "good") : `<span class="muted">skład ${lineupText(m)}</span>`;
  return `<article class="m"><a class="about" href="${link}"><span class="t">${clock(m.kickoff)}</span><span class="lg">${esc(m.league_name)}</span>${state}</a>
<a class="teams" href="${link}">${esc(m.home)} <i>–</i> ${esc(m.away)}</a>${trio(m)}
<div class="duo">${pickButton(m, "over_2.5", "powyżej 2,5", c["over_2.5"].p, "q")}${pickButton(m, "btts_yes", "obie strzelą", c.btts_yes.p, "q")}</div>
${plays.length ? `<div class="chips">${plays.join("")}</div>` : ""}<a class="go" href="${link}">Zawodnicy, gole i inne typy</a></article>`;
}
const LIKELY =
  "1,X,2,1X,12,X2,over_1.5,over_2.5,over_3.5,under_2.5,under_3.5,btts_yes,btts_no,home_over_0.5,home_over_1.5,away_over_0.5,away_over_1.5".split(
    ",",
  );
const FAIR = 1.2; // nobody pays anything worth a coupon for a pick that is likelier than that
const likely = m =>
  LIKELY.filter(k => m.chances[k].p <= 1 / FAIR).reduce((a, b) => (m.chances[b].p > m.chances[a].p ? b : a));
function sure(matches) {
  const rows = matches
    .map(m => [m, likely(m)])
    .sort(([a, p], [b, q]) => b.chances[q].p - a.chances[p].p)
    .slice(0, 15)
    .map(([m, p]) => {
      const x = m.chances[p],
        on = onSlip(m.match_id, p);
      return `<div class="sure"><a href="${address(m.match_id)}"><b>${esc(name(m, p))}</b><span class="muted small">${esc(title(m))}, ${moment(m.kickoff)}</span></a><span class="n"><b>${often(x.p)}</b><span class="muted small">opłaca się od ${number(x.min_odds)}</span></span><button type="button" class="add" data-do="pick" data-m="${esc(m.match_id)}" data-p="${esc(p)}" aria-pressed="${on}" aria-label="${esc(`Na kupon: ${name(m, p)}`)}"></button></div>`;
    });
  return card(
    "Co najpewniej wejdzie",
    `<p>Po jednym typie z meczu, od najbardziej prawdopodobnego. Duża szansa to nie to samo co zysk: bukmacher też o niej wie i daje niski kurs. Sprawdź, czy Twój jest co najmniej taki, jak podano.</p>`,
    rows.join(""),
  );
}
export function matchesPage(money) {
  const leagues = [...new Map(app.board.map(m => [m.league, m.league_name]))];
  const lead = `<h2>Kto wygra?</h2><p>Stuknij procent, a typ trafi na kupon.</p>${app.board.length ? choice("day", days(), st.day, "line") : ""}`;
  if (!app.board.length)
    return {
      lead,
      body: card(
        "Te mecze już się zaczęły",
        `<p>Te dane są z ${moment(app.about.made_at)} i sięgają do ${dayShort(app.raw.at(-1).kickoff)}. Nowsze prognozy ma program na komputerze.</p>`,
      ),
    };
  const seen = onDay(st.day).filter(m => !st.league || m.league === st.league);
  let list = "",
    day = null;
  for (const m of st.look === "sure" ? [] : seen) {
    const d = dayName(m.kickoff);
    if (d !== day) list += `<h3 class="day">${upper(d)}</h3>`;
    day = d;
    list += row(m);
  }
  const close = best(seen, false)
    .slice(0, 8)
    .map(x => [name(x.match, x.pick), `${title(x.match)} · ${decision(x)}`, x]);
  const tools = `<div class="tools">${choice(
    "look",
    [
      ["all", "Mecze"],
      ["sure", "Co najpewniej wejdzie"],
    ],
    st.look,
  )}<select id="league" data-ch="league" aria-label="Liga">${options([["", "wszystkie ligi"], ...leagues], st.league)}</select></div>`;
  const none = card(null, "<p>W wybranych dniach i ligach nikt nie gra.</p>");
  return {
    lead,
    body:
      verdict(money) +
      tools +
      (!seen.length ? none : st.look === "sure" ? sure(seen) : list) +
      (seen.length
        ? fold(
            "Które kursy są najbliżej opłacalności",
            close.length ? priced(close) : "<p>Nie ma żadnych kursów do oceny.</p>",
          )
        : ""),
  };
}

// ---- the builder ----
const TABS = { goals: "Wynik i gole", people: "Zawodnicy", teams: "Drużyny i połowy", rare: "Rzadsze typy" };
const IN = {
  goals: ["Wynik", "Gole w meczu"],
  teams: ["Gole drużyn", "Połowy"],
  rare: ["Rzadsze typy", "Dokładny wynik"],
};
const TOP = 6; // players of a team before the others are folded
function players(m, p) {
  const who = people(m),
    deeds = DEEDS.filter(d => who.some(x => p[`${d}@${x.id}`] >= 0.01));
  if (!deeds.length) return "<p>Nie znamy jeszcze zawodników tego meczu.</p>";
  const deed = deeds.includes(st.deed) ? st.deed : deeds[0];
  const side = s => {
    const rows = who
        .filter(x => x.side === s && p[`${deed}@${x.id}`] >= 0.01)
        .sort((a, b) => p[`${deed}@${b.id}`] - p[`${deed}@${a.id}`])
        .map(x => {
          const pick = `${deed}@${x.id}`,
            starts = !x.announced && x.chance < 0.7 ? `zagra ${often(x.chance)}` : "",
            about = [x.place, starts].filter(Boolean).join(", ");
          return [pickButton(m, pick, x.name, p[pick], "q", about), onSlip(m.match_id, pick)];
        }),
      first = rows.filter(([, on], k) => on || k < TOP).map(([b]) => b),
      others = rows.filter(([, on], k) => !on && k >= TOP).map(([b]) => b);
    return `<div><h4>${esc(m[s])}</h4>${first.join("") || '<p class="muted small">nikt</p>'}${others.length ? more(`Pozostali z ${m[s]} (${others.length})`, ...others) : ""}</div>`;
  };
  return (
    choice(
      "deed",
      deeds.map(d => [d, deedName(d)]),
      deed,
      "wrap",
    ) +
    `<div class="sides">${side("home")}${side("away")}</div>` +
    note(
      (who.some(x => x.announced)
        ? ""
        : "Składu jeszcze nie ma: szansa zawodnika dotyczy meczu, w którym zagra od początku. ") + SHOTS_NOTE,
    )
  );
}
function build(m) {
  const p = every(m),
    tab = TABS[st.tab] ? st.tab : "goals";
  const inside =
    tab === "people"
      ? players(m, p)
      : offered(m)
          .filter(([group]) => IN[tab].includes(group))
          .map(([group, picks]) => {
            const rows = picks
              .filter(k => !["1", "X", "2"].includes(k))
              .map(k => pickButton(m, k, name(m, k), p[k], "q"));
            return `<h4>${esc(group)}</h4><div class="picks">${rows.join("")}</div>`;
          })
          .join("");
  return `<section class="card" id="build"><h3>Zbuduj kupon z tego meczu</h3><p>Stuknij, co ma się wydarzyć. Procent mówi, na ile to prawdopodobne. Drugie stuknięcie zdejmuje typ z kuponu.</p>${choice("tab", Object.entries(TABS), tab, "line")}${inside}</section>`;
}

// ---- one match ----
const P_HEAD = h =>
  `<div class="p h"><span>${esc(h)}</span><span></span><b>Szansa</b><span>90%</span><span>Opłaca się od</span><span class="x">Model</span><span class="x">Rynek</span></div>`;
const lines = (m, names, heading) =>
  P_HEAD(heading) +
  names
    .map(n => {
      const x = m.chances[n];
      return `<div class="p"><span>${esc(name(m, n).replace(/^handicap /, ""))}</span><span class="track"><i style="width:${100 * x.p}%"></i><s style="left:${100 * x.low}%;width:${100 * (x.high - x.low)}%"></s></span><b>${percent(x.p)}</b><span>${percent(x.low).slice(0, -1)}–${percent(x.high)}</span><span>${number(x.min_odds)}</span><span class="x">${percent(x.model)}</span><span class="x">${percent(x.market)}</span></div>`;
    })
    .join("");
const LADDER = [0, 1, 2, 3, 4, 5].map(x => x + 0.5);
const HOW = `<p class="small muted wide"><b>Szansa</b> to nasza końcowa prognoza: kurs poprawiony o to, co wie model, a gdy kursów nie ma, sam model. Kolumna <b>90%</b> i kreska na pasku pokazują, jak bardzo możemy się mylić. <b>Opłaca się od</b> to najniższy kurs, przy którym po podatku zostaje co najmniej 3 zł z każdych 100 zł, także gdy szansa jest trochę niższa, niż myślimy. Przy handicapie szansa nie obejmuje zwrotu stawki.</p>`;
const explained = m => Object.keys(m.fix).length > 0; // is there anything between the price and the forecast?

function because(m) {
  const rows = [m.chances["1"].p >= m.chances["2"].p ? "1" : "2", "over_2.5"].map(p => {
    const said = reasons(m, p, "effects", 5).map(([k, v]) => {
      const n = k.split(" (")[0];
      return `<span class="${v > 0 ? "up" : "down"}">${esc(n[0].toLowerCase() + n.slice(1))} ${number(100 * Math.abs(v), Math.abs(v) >= 0.0095 ? 0 : 1)}</span>`;
    });
    return `<dt>${esc(name(m, p))}</dt><dd>${said.join("") || "nic wyraźnego"}</dd>`;
  });
  return card(
    "Skąd te szanse?",
    `<dl>${rows.join("")}</dl>`,
    note(
      `O ile punktów procentowych każda rzecz podnosi (▲) albo obniża (▼) szansę w samym modelu, wobec przeciętnego meczu tej ligi. Czego nie wiemy: ${esc(m.missing.join(", "))}.`,
    ),
  );
}
function moves(m, p, n = 8) {
  const list = effects(m.model, m.themes, p)
      .filter(x => Math.abs(x[1]) >= 0.0005)
      .slice(0, n),
    top = Math.max(...list.map(x => Math.abs(x[1])), 1e-9);
  return (
    `<div><h4>${esc(name(m, p))}</h4>` +
    list
      .map(([k, v]) => {
        const w = (48 * Math.abs(v)) / top,
          side =
            v > 0
              ? "left:50%;border-radius:0 4px 4px 0;background:var(--s1)"
              : `left:${50 - w}%;border-radius:4px 0 0 4px;background:var(--s2)`;
        return `<div class="e"><span>${esc(k)}</span><span class="z"><i style="${side};width:${w}%"></i></span><b>${number(100 * v, 1, true)}</b></div>`;
      })
      .join("") +
    "</div>"
  );
}
function playersEffect(m) {
  const sum = (rates, fix) =>
    ["1", "2", "over_2.5"]
      .map(p => {
        const x = effects(rates, fix, p).filter(([k]) => app.about.players_themes.includes(k));
        return `${name(m, p)} ${number(100 * x.reduce((s, [, v]) => s + v, 0), 1, true)}`;
      })
      .join(", ");
  return `W prognozie samego modelu: ${sum(m.model, m.themes)}${explained(m) ? `; ponad to, co wie kurs: ${sum(m.final, m.fix)}` : ""} (pkt proc.).`;
}
function past(m) {
  const out = []; // changes that nobody can see are left out, as in the program
  const add = (at, x, basis) => {
    const r = [
      `${x.variant === "lineups" ? "ze składami" : "bez składów"}, ${basis}`,
      ...["1", "X", "2", "over_2.5"].map(k => percent(x[k], 1)),
    ];
    if (out.at(-1)?.slice(1).join() !== r.join()) out.push([at, ...r]);
  };
  for (const x of m.history) add(moment(x.made_at), x, x.price_at ? "kursy z " + moment(x.price_at) : "bez kursów");
  const typed = m.price_source === "typed";
  if (typed || (live() && m.price_at))
    add(
      "teraz",
      { variant: m.variant, ...Object.fromEntries(Object.entries(m.chances).map(([k, x]) => [k, x.p])) },
      typed ? "Twoje kursy" : `kursy z ${moment(m.price_at)}`,
    );
  const rows = out.reverse().map(([at, basis, ...c]) => [two(at, basis), ...c]),
    head = ["Policzone", "1", "X", "2", "Powyżej 2,5 gola"],
    n = app.about.latest;
  return table(head, rows.slice(0, n)) + (rows.length > n ? more("Wcześniejsze", table(head, rows.slice(n))) : "");
}
// What typing does here: it is judged against a fresh price of the market, and stands for the market when that is old
function takes(m) {
  const same = "Kursy na powyżej i poniżej 2,5 gola robią to samo dla goli.";
  if (!m.price.at) return `Kursy na 1, X i 2 razem dają prognozie punkt wyjścia i przeliczają całość. ${same}`;
  if (newer(m.price.at, app.now, m.lineup_at))
    return `Kursy na 1, X i 2 razem zastępują starsze kursy rynku i przeliczają całość. ${same}`;
  return `Rynek jest znany z tej godziny (${priceOf({ price_at: m.price.at, price_source: m.price.source }, app.now)}), więc prognoza się nie zmieni. Zobaczysz, ile są warte Twoje kursy.`;
}
// What the typed prices are worth, right above the button that asks for it
const verdicts = m =>
  m.offers
    .filter(x => x.own)
    .map(
      x =>
        `<p class="verdict ${x.play ? "good" : x.ev < 0 ? "bad" : "warn"}"><b>${esc(name(m, x.pick))}</b> po ${number(x.odds)}: ${esc(decision(x))}. Z każdych 100 zł wraca średnio ${backOf(x.ev)}.</p>`,
    )
    .join("");
function form(m) {
  const d = st.draft[m.match_id] || {},
    typed = (k, label) =>
      field(`o_${k}`, label, d[k] || "", `data-in="odds" data-k="${k}" inputmode="decimal" placeholder="np. 2,10"`);
  const ah = Object.keys(m.chances).filter(k => k.startsWith("AH_")),
    group = (t, l) =>
      `<optgroup label="${t}">${options(
        l.map(p => [p, name(m, p)]),
        d.pick,
      )}</optgroup>`,
    goals = GOALS.filter(p => !p.endsWith("r_2.5") || p.includes("_over_") || p.includes("_under_"));
  return `<p class="muted">${takes(m)}</p><form data-sub="odds"><div class="grid2">${field("book", "Bukmacher", st.book, 'data-in="book" list="books" placeholder="np. STS"')}${select(
    "tax",
    "Podatek",
    [
      ["standard", "12% od stawki"],
      ["no_tax_promo", "gra bez podatku"],
    ],
    st.tax,
    'data-ch="tax"',
  )}</div>
<div class="grid5">${typed("1", m.home)}${typed("X", "remis")}${typed("2", m.away)}${typed("over_2.5", "powyżej 2,5 gola")}${typed("under_2.5", "poniżej 2,5 gola")}</div>
<div class="grid2"><div class="field"><label for="o_pick">Inny typ</label><select id="o_pick" data-ch="odds" data-k="pick"><option value="">wybierz…</option>${group("Wynik", ["1X", "12", "X2"])}${group("Handicap azjatycki", ah)}${group("Gole", goals)}${group("Dwa typy naraz", COMBINED)}</select></div>${typed("odds", "Kurs innego typu")}</div>
<div id="msg" role="status">${verdicts(m)}</div><div class="buttons"><button class="main">Oceń kursy</button>${m.typed.length ? button("forget", `Usuń moje kursy (${m.typed.length})`) : ""}</div>${books}</form>`;
}
// Line-ups that came after the data of the program (phone/news.js)
function eleven(m) {
  const side = t =>
    `<div><h4>${esc(m[t.side])}${t.shape ? ` <span class="muted">${esc(t.shape)}</span>` : ""}</h4><p>${esc(t.men.map(([, who]) => who).join(", "))}</p></div>`;
  return card(
    "Ogłoszone składy",
    `<div class="cols">${m.eleven.map(side).join("")}</div>`,
    note(
      `Znane od ${clock(m.lineup_at)}. Liczą się już w szansach zawodników i w nowszych kursach, od których zaczyna prognoza. Siłę drużyn program policzył przed nimi.`,
    ),
  );
}
export function matchPage(m, money) {
  const A = app.about,
    known = m.lineup === "known",
    plays = best([m]),
    offers = m.offers.map(x => [
      name(m, x.pick),
      `${bookName(x.bookmaker)}, ${x.own ? "Twój kurs" : moment(x.at)} · ${decision(x)}`,
      x,
    ]);
  const c = m.chances,
    ah = Object.keys(c).filter(k => k.startsWith("AH_")),
    ranges = GOALS.filter(k => k.startsWith("goals_")),
    team = ["home", "away"].flatMap(t => [0.5, 1.5, 2.5].map(x => `${t}_over_${x}`)),
    both = [
      "1&over_1.5",
      "1&over_2.5",
      "1X&over_1.5",
      "2&over_1.5",
      "2&over_2.5",
      "X2&over_1.5",
      "1&btts_yes",
      "2&btts_yes",
    ];
  const lead = `<a class="back" href="#mecze">Wszystkie mecze</a><p class="when">${esc(m.league_name)} · ${dayName(m.kickoff)}, ${clock(m.kickoff)} · ${until(m.kickoff, app.now)}</p><h2>${esc(m.home)} <i>–</i> ${esc(m.away)}</h2>${trio(m, true)}`;
  const states = [
    chip(known ? "✓ są składy" : `skład ${lineupText(m)}`, known ? "good" : ""),
    chip(m.referee ? `sędzia: ${m.referee}` : "sędzia jeszcze nieznany"),
    chip(priceOf(m, app.now), m.price_at ? "" : "warn"),
  ];
  const why = ["1", "X", "2", "over_2.5", "btts_yes"].map(n => [
    two(name(m, n), factors(reasons(m, n, "moves"))),
    percent(c[n].market, 1),
    percent(c[n].p, 1),
    number(100 * (c[n].p - c[n].market), 1, true),
  ]);
  const scores = m.scores.map(
    ([s, p]) =>
      `<div class="e score"><span>${s}</span><span class="track"><i style="width:${(92 * p) / m.scores[0][1]}%"></i></span><b>${percent(p, 1)}</b></div>`,
  );
  const body = [
    card(
      null,
      `<ul class="say">${inShort(m)
        .map(x => `<li>${esc(x)}</li>`)
        .join("")}</ul><div class="chips">${states.join("")}</div>`,
      m.warnings.map(warn).join("") + m.notes.map(x => note(esc(x))).join(""),
    ),
    talkFold(m),
    ...plays.map(x => card(null, judged(m, x, money))),
    m.eleven && eleven(m),
    build(m),
    because(m),
    `<details class="fold" id="own"${m.typed.length ? " open" : ""}><summary>Wpisz kursy swojego bukmachera</summary>${form(m)}</details>`,
    fold(
      "Znane kursy na ten mecz",
      offers.length ? priced(offers) : "<p>Ten mecz nie ma jeszcze żadnych kursów.</p>",
      m.offers.some(x => x.bookmaker === A.reference && !x.own)
        ? note(
            `Kursy ${A.reference} pochodzą ze stron ESPN i pokazują, co teraz myśli rynek. ${notYours(A.reference)}, więc wpisz kursy swojego bukmachera.`,
          )
        : "",
    ),
    fold(
      "Wszystkie szanse na wynik",
      lines(m, ["1", "X", "2", "1X", "12", "X2"], "Kto wygra"),
      lines(m, ah, "Handicap azjatycki"),
      `<h4>5 najczęstszych wyników</h4>${scores.join("")}`,
      more("Wynik razem z golami", lines(m, both, "Dwa typy naraz")),
      HOW,
    ),
    fold(
      "Wszystkie szanse na gole",
      tiles([
        [number(m.final[0]), `średnio ${m.home}`],
        [number(m.final[1]), `średnio ${m.away}`],
        [number(m.final[0] + m.final[1]), "średnio razem"],
      ]),
      lines(
        m,
        LADDER.map(x => `over_${x}`),
        "Gole w meczu",
      ),
      lines(m, ["btts_yes", "btts_no"], "Czy obie strzelą"),
      lines(m, team, "Gole drużyn"),
      more(
        "Gole poniżej",
        lines(
          m,
          LADDER.map(x => `under_${x}`),
          "Gole w meczu",
        ),
      ),
      more("Przedziały goli", lines(m, ranges, "Przedział")),
      more("Połowy", lines(m, ["h1_over_0.5", "h1_over_1.5", "h2_over_0.5", "h2_over_1.5", "h2_over_2.5"], "Połowa")),
    ),
    fold(
      "Zawodnicy i ich forma",
      m.eleven ? note("Tabela jest sprzed ogłoszenia składów: kolumna „Gra” pokazuje szansę na grę od początku.") : "",
      m.players.replace("<p data-effect></p>", `<p>${esc(playersEffect(m))}</p>`),
    ),
    fold("Drużyny, tabela, sędzia i pogoda", m.facts),
    explained(m) &&
      fold(
        "Dlaczego prognoza różni się od kursu",
        '<p class="muted">Prognoza zaczyna od kursu, bo rynek zna większość tego, co wie model, i poprawia go o resztę. Pod każdym zdarzeniem trzy największe poprawki w punktach procentowych.</p>',
        table(["Zdarzenie", "Kurs", "Prognoza", "Różnica"], why, [0]),
      ),
    fold(
      "Co przesuwa sam model",
      `<p class="muted">Punkty procentowe względem przeciętnego meczu tej ligi: niebieskie podnoszą szansę, pomarańczowe obniżają.${explained(m) ? " Kurs większość z tego już zna, więc końcową prognozę te same rzeczy zmieniają dużo mniej." : ""}</p><div class="cols">${["1", "2", "over_2.5", "btts_yes"].map(p => moves(m, p)).join("")}</div>`,
    ),
    fold("Jak zmieniała się prognoza", past(m)),
  ];
  return { lead, body: body.filter(Boolean).join("") };
}

// ---- what clicks and typing do ----
const current = () => app.board.find(m => address(m.match_id) === location.hash);
export const actions = {
  pick(b) {
    const { m: id, p } = b.dataset,
      old = st.slip.picks[id] || [];
    let picks;
    try {
      picks = tap(app.board, st.slip.picks, id, p);
    } catch (e) {
      return app.tell(e.message);
    }
    const now = picks[id] || [],
      gone = old.filter(k => !now.includes(k) && k !== p),
      { [id]: _, ...odds } = st.slip.odds;
    setPicks(picks, odds); // the price of the whole coupon is another one now
    app.draw("slip");
    const m = app.board.find(x => x.match_id === id),
      who = Object.fromEntries(m.people.map(x => [x.id, x.name]));
    if (gone.length)
      app.tell(
        `Zdjęte z kuponu: ${gone.map(k => pickName(k, m.home, m.away, who)).join(", ")}. Nowy typ to zastępuje.`,
      );
  },
  forget() {
    const m = current();
    st.typed = st.typed.filter(x => x.match_id !== m.match_id);
    delete st.draft[m.match_id];
    keep();
    app.draw(m.match_id);
  },
};
export const typing = {
  odds: t => ((st.draft[current().match_id] ??= {})[t.dataset.k] = t.value),
  book: t => (st.book = t.value),
};
export const changes = {
  odds: typing.odds,
  tax: t => (st.tax = t.value),
  league(t) {
    st.league = t.value;
    app.draw();
  },
};
export const sent = {
  odds() {
    const m = current(),
      d = st.draft[m.match_id] || {},
      typed = {},
      sure = document.querySelector("#sure")?.checked;
    const say = (text, box = "") => (document.querySelector("#msg").innerHTML = warn(text) + box);
    for (const k of ["1", "X", "2", "over_2.5", "under_2.5", "odds"]) {
      const v = amount(d[k]);
      if (v === null) continue;
      if (!(v >= 1.01 && v <= 1000)) return say(`Nie rozumiem kursu „${d[k]}”. Przykład: 2,30`);
      if (k === "odds" && !d.pick) return say("Wybierz, którego typu dotyczy ten kurs.");
      typed[k === "odds" ? d.pick : k] = v;
    }
    if (d.pick && !typed[d.pick]) return say("Podaj kurs innego typu albo wyczyść jego wybór.");
    if (!Object.keys(typed).length || !st.book.trim()) return say("Podaj nazwę bukmachera i co najmniej jeden kurs.");
    const odd = doubts(m, typed, p => name(m, p), number, percent);
    if (odd.length && !sure)
      return say(
        `Wygląda na pomyłkę: ${odd.join("; ")}. Popraw albo zaznacz, że kurs jest prawdziwy.`,
        check("sure", "Kurs jest prawdziwy, oceń go mimo to", false),
      );
    const at = app.clock(),
      who = st.book.trim(); // the market's rates of this minute are kept with the price, as in the program
    const market =
      m.price_at && m.price_source !== "typed" && minutes(at, m.price_at) <= 60 * app.about.betting.max_price_gap_h
        ? m.market
        : null;
    st.typed = st.typed
      .filter(x => !(x.match_id === m.match_id && x.bookmaker === who && x.pick in typed))
      .concat(
        Object.entries(typed).map(([pick, odds]) => ({
          match_id: m.match_id,
          pick,
          odds,
          bookmaker: who,
          tax: st.tax,
          at,
          market,
        })),
      );
    keep();
    app.draw(m.match_id);
    const plays = best([app.board.find(x => x.match_id === m.match_id)]).length;
    app.tell(plays ? "Policzone: jest kurs, który się opłaca." : "Policzone. Wynik jest pod Twoimi kursami.");
  },
};
