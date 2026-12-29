// The coupon that the reader puts together, what a price for it is worth, and the coupons that the program makes.
import { playerPick } from "./builder.js";
import { talkCard } from "./chat.js";
import { find } from "./engine.js";
import { days, judged, onDay } from "./matches.js";
import { judge, withPlayers, worth } from "./slip.js";
import { app, keep, purse, setPicks, st } from "./state.js";
import {
  amount,
  books,
  button,
  card,
  chip,
  choice,
  esc,
  fairOdds,
  field,
  icon,
  legs,
  more,
  note,
  oftenLine,
  select,
  table,
  ticket,
  tiles,
  warn,
} from "./ui.js";
import { bankroll, doubts, save } from "./wallet.js";
import {
  backOf,
  bookName,
  count,
  couponRisk,
  couponState,
  couponSteps,
  couponWhy,
  fixed,
  games,
  notYours,
  number,
  PAPER,
  percent,
  priceVerdict,
  risk,
  RISKS,
  SHOTS_NOTE,
  zloty,
} from "./words.js";

const $ = s => document.querySelector(s);
const own = () => judge(app.board, st.slip.picks);

// Picks that cannot come in any more leave the coupon, and the reader is told
let lost = "";
export function prune() {
  const x = own(),
    why = [];
  if (!x.gone.length && !x.out.length) return;
  if (x.gone.length)
    why.push(count(x.gone.length, "mecz już się zaczął", "mecze już się zaczęły", "meczów już się zaczęło"));
  const names = x.out.map(([m, p]) => m.people.find(q => q.id === playerPick(p)[2])?.name ?? "zawodnik");
  if (names.length) why.push(`nie zagra od początku: ${names.join(", ")}`);
  setPicks(Object.fromEntries(x.legs.map(l => [l.match_id, l.picks])));
  lost = `Z kuponu wypadły typy, na które jest za późno (${why.join("; ")}).`;
}

// ---- the price of the bookmaker ----
const SIGNS = {
  good: "✓",
  thin: "!",
  bad: "✗",
  odd: "!",
};
function warned() {
  const stake = amount(st.slip.stake);
  return stake > 0 ? doubts(purse, stake, st.slip.real, app.now) : [];
}
function told(x) {
  const odds = amount(st.slip.total),
    stake = amount(st.slip.stake) ?? 0;
  if (odds === null) return '<p class="muted">Wpisz kurs, a program powie, czy się opłaca.</p>';
  if (!(odds > 1)) return warn("Kurs musi być liczbą większą niż 1, np. 5,40.");
  if (!(stake >= 0)) return warn("Stawka musi być kwotą, np. 10.");
  const w = worth(x.win, x.low, odds, st.tax, stake),
    kind = w.state === "good" ? "good" : w.state === "bad" ? "bad" : "warn",
    back = stake ? ` Jeśli wejdzie, z ${zloty(stake)} wraca <b>${zloty(w.back)}</b>.` : "";
  return `<p class="verdict ${kind}">${SIGNS[w.state]} ${esc(priceVerdict(w))}${back}</p>${warned().map(warn).join("")}`;
}
const saveIt = () => (warned().length ? "Zapisz mimo to" : "Zapisz kupon");
function retell() {
  if (!$("#told")) return;
  $("#told").innerHTML = told(own());
  $("#save").textContent = saveIt();
}
const TAXES = [
  ["standard", "12% od stawki"],
  ["no_tax_promo", "gra bez podatku"],
];
function mine(x) {
  const w = worth(x.win, x.low, 2, st.tax),
    n = x.legs.flatMap(l => l.picks).length,
    s = st.slip;
  const paper = ticket(
    `<h3>Twój kupon</h3><span class="muted small">${count(n, "typ", "typy", "typów")} · ${games(x.legs.length)}</span>`,
    legs(x, true),
    tiles([
      [percent(x.win, x.win >= 0.095 ? 0 : 1), "szansa, że wejdzie cały"],
      [fairOdds(x.win), "uczciwy kurs, bez podatku i marży"],
      [number(w.min_odds), `od takiego kursu się opłaca${st.tax === "standard" ? ", z podatkiem" : ""}`],
    ]) + (withPlayers(x.legs) ? note(SHOTS_NOTE) : ""),
  );
  const quick = [5, 10, 20, 50].map(v => button("stake", `${v} zł`, "", { n: v })).join("");
  return `<div class="cols">${paper}<form class="card" data-sub="slip"><h3>Ile daje bukmacher?</h3>
<div class="grid2 two">${field("total", "Kurs całego kuponu", s.total, 'data-in="total" inputmode="decimal" placeholder="np. 5,40"')}${field("stake", "Stawka w złotych", s.stake, 'data-in="stake" inputmode="decimal" placeholder="np. 10"')}</div>
<div class="quick" role="group" aria-label="Szybka stawka">${quick}</div><div id="told" role="status">${told(x)}</div>
<div class="grid2 two">${field("book", "Bukmacher", st.book, 'data-in="book" list="books" placeholder="np. STS"')}${select("slip_tax", "Podatek", TAXES, st.tax, 'data-ch="slip_tax"')}</div>
<div class="field"><span class="label">Grasz</span>${choice(
    "real",
    [
      ["paper", "na niby"],
      ["real", "za prawdziwe pieniądze"],
    ],
    s.real ? "real" : "paper",
  )}</div>
<div class="buttons"><button class="main" id="save">${saveIt()}</button>${button("clear", "Wyczyść kupon")}</div>
${note("Program niczego nie obstawia. Kupon postaw u bukmachera, tu go tylko zapisujesz.")}${books}</form></div>`;
}
const EMPTY = `<div class="ways"><a class="way" href="#mecze">${icon("ball")}<b>Wybierz z meczów</b><span>Stuknij, co ma się wydarzyć: wynik, gole, strzał albo gol zawodnika.</span></a><a class="way" href="#wczytaj">${icon("camera")}<b>Mam już kupon</b><span>Wczytaj zrzut ekranu od bukmachera, a program go zapisze i rozliczy.</span></a></div>`;

// ---- coupons made by the program ----
const KINDS = { all: "wszystko", result: "wynik", goals: "gole" };
function range(text) {
  // "4–7" -> [4, 7], "5,5" -> 10% on both sides, as entry.total_odds
  const m = text.trim().match(/^(\d+(?:[.,]\d+)?)(?:\s*[-–—]\s*(\d+(?:[.,]\d+)?))?$/),
    x = (m ? [m[1], m[2]].filter(Boolean) : []).map(v => +v.replace(",", ".")).sort((a, b) => a - b),
    { around } = app.about.coupon;
  if (!x.length || x[0] < 1.1 || x.at(-1) > 10000) return null;
  return x.length > 1 ? x : [x[0] * (1 - around), x[0] * (1 + around)];
}
let made = []; // the coupons on the screen
function proposal(c, heading, money) {
  const k = made.push(c) - 1,
    [word, kind] = couponState(c),
    chips = [chip(`${kind === "good" ? "✓" : "!"} ${word}`, kind)];
  if (c.ev > 0) chips.push(chip(`! ${PAPER}`, "warn"));
  if (c.ev > 0 && notYours(c.bookmaker))
    chips.push(chip(`! ${notYours(c.bookmaker)}: przy meczach wpisz kursy swojego bukmachera`, "warn"));
  const numbers = [
    [percent(c.win, 1), `szansa kuponu, od ${percent(c.low)} do ${percent(c.high)}`],
    [backOf(c.ev), "wraca średnio z każdych 100 zł"],
    [backOf(c.ev_singles), "tyle wraca z tych samych typów granych osobno"],
  ];
  if (c.stake) numbers.push([zloty(+fixed(c.stake * money, 2)), `proponowana stawka, ${percent(c.stake, 2)} budżetu`]);
  const picks = c.legs.map(l =>
    judged(
      app.board.find(m => m.match_id === l.match_id),
      l,
    ),
  );
  return ticket(
    `<h3>${heading}: kurs ${number(c.odds)} (${esc(bookName(c.bookmaker))})</h3>`,
    `<div class="chips">${chips.join("")}</div>${picks.map(p => `<div class="leg">${p}</div>`).join("")}`,
    `${tiles(numbers)}${note(couponRisk(c))}<div class="buttons">${button("take", "Weź ten kupon", "", { n: k })}</div>`,
  );
}
function search(money) {
  const w = st.wish,
    odds = range(w.odds),
    value = amount(w.value);
  made = [];
  if (!odds) return warn(`Nie rozumiem kursu „${w.odds}”. Przykład: 5,5 albo 4-7`);
  if (!(value !== null && value >= -30 && value <= 50)) return warn("Zysk ze 100 zł podaj w złotych, od −30 do 50.");
  const wish = { lo: odds[0], hi: odds[1], risk: w.risk, value: value / 100, group: w.group },
    f = find(onDay(w.day), wish);
  if (f.coupons.length) return f.coupons.map((c, k) => proposal(c, `Kupon ${k + 1}`, money)).join("");
  const nothing = card(
    null,
    `<div class="banner"><b>Dziś nic nie graj</b></div><p>${couponWhy(f, wish)}</p>`,
    more("Ile kursów odpadło i dlaczego", table(["Warunek", "Zostaje kursów"], couponSteps(f, wish))),
    note("Masz lepszy kurs u swojego bukmachera albo grę bez podatku? Wpisz go przy meczu, a kupon policzy się sam."),
  );
  return nothing + (f.closest ? proposal(f.closest, "Najbliżej", money) : "");
}
let last = {}; // the search takes a moment, and the screen is drawn again after every tap
function found() {
  const money = bankroll(purse, app.now),
    key = JSON.stringify([st.wish, money]);
  if (last.board !== app.board || last.key !== key) last = { board: app.board, key, html: search(money), made };
  made = last.made;
  return last.html;
}
function maker() {
  const w = st.wish;
  return `<h2 class="sec">Szukaj kuponu, który się opłaca</h2><div class="card"><p>Powiedz, czego szukasz, a program sprawdzi wszystkie znane kursy. Gdy nic się nie opłaca, powie to wprost.</p>
<div class="grid2">${field("w_odds", "Kurs łączny", w.odds, 'data-in="w_odds"', "zakres, np. 4–7, albo jedna liczba")}${field("w_value", "Value: zysk ze 100 zł, co najmniej", w.value, 'data-in="w_value" inputmode="text"', "3 zł to reguła programu; poniżej zera kupon traci")}</div>
<div class="field"><span class="label">Ryzyko</span>${choice("risk", Object.entries(RISKS), w.risk)}<span class="hint">${esc(risk(w.risk))}</span></div>
<div class="grid2"><div class="field"><span class="label">Typy na</span>${choice("group", Object.entries(KINDS), w.group)}</div>${select("wday", "Mecze", days(), w.day, 'data-ch="wday"')}</div></div><div id="found">${found()}</div>`;
}

export function couponPage() {
  const x = own(),
    gone = lost && warn(lost);
  lost = "";
  return {
    lead: x.legs.length
      ? `<h2>${oftenLine(x.win)}</h2><p>Wpisz kurs, który daje bukmacher, i zobacz, czy się opłaca.</p>`
      : "<h2>Złóż swój kupon</h2><p>Program powie, jak często taki wchodzi i od jakiego kursu się opłaca.</p>",
    body:
      gone +
      (x.legs.length ? mine(x) : "") +
      (app.board.length ? talkCard() : "") +
      (x.legs.length ? "" : EMPTY) +
      (app.board.length ? maker() : ""),
  };
}

// ---- what clicks and typing do ----
const slip = new_ => (st.slip = { ...st.slip, ...new_ });
let timer = 0;
function again() {
  clearTimeout(timer); // the reader is still typing
  timer = setTimeout(() => $("#found") && ($("#found").innerHTML = found()), 350);
}
function back(was, text) {
  app.tell(text, () => {
    st.slip = was;
    keep();
    app.draw();
  });
}
export const actions = {
  stake(b) {
    slip({ stake: b.dataset.n });
    keep();
    $("#stake").value = b.dataset.n;
    retell();
  },
  clear() {
    const was = st.slip;
    setPicks({});
    app.draw();
    back(was, "Kupon wyczyszczony.");
  },
  take(b) {
    const c = made[+b.dataset.n],
      was = st.slip,
      had = Object.keys(was.picks).length;
    setPicks(
      Object.fromEntries(c.legs.map(l => [l.match_id, [l.pick]])),
      Object.fromEntries(c.legs.map(l => [l.match_id, l.odds])),
      number(c.odds),
    );
    if (!notYours(c.bookmaker)) st.book = c.bookmaker;
    st.tax = c.tax;
    keep();
    app.draw();
    scrollTo({ top: 0 });
    if (had) back(was, "Zastąpił Twój poprzedni kupon.");
  },
};
export const typing = {
  total: t => (slip({ total: t.value }), retell()),
  stake: t => (slip({ stake: t.value }), retell()),
  w_odds: t => ((st.wish.odds = t.value), again()),
  w_value: t => ((st.wish.value = t.value), again()),
};
export const changes = {
  slip_tax(t) {
    st.tax = t.value;
    app.draw();
  },
  wday(t) {
    st.wish.day = t.value;
    app.draw();
  },
};
export const choices = {
  risk: v => (st.wish.risk = v),
  group: v => (st.wish.group = v),
  real: v => slip({ real: v === "real" }),
};
export const sent = {
  slip() {
    const x = own(),
      odds = amount(st.slip.total),
      stake = amount(st.slip.stake);
    if (!(odds > 1) || !(stake > 0)) {
      $("#told").innerHTML = warn("Żeby zapisać kupon, wpisz kurs większy niż 1 i stawkę.");
      return $(odds > 1 ? "#stake" : "#total").focus();
    }
    const single = x.legs.length === 1 ? { [x.legs[0].match_id]: odds } : st.slip.odds,
      { win, low, high } = x;
    const id = save(
      purse,
      {
        real: st.slip.real,
        bookmaker: st.book.trim(),
        tax: st.tax,
        stake,
        odds,
        legs: x.legs.map(l => ({ ...l, odds: single[l.match_id] ?? null })),
        win,
        low,
        high,
      },
      app.clock(),
    );
    setPicks({});
    location.hash = "#moje";
    app.tell(`Kupon ${id} zapisany. Po meczach rozliczy się sam.`);
  },
};
