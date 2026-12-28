// Saved coupons and the budget. Where they are kept is said by app.home; a copy as text takes them anywhere else.
import { app, keep, purse, st } from "./state.js";
import {
  amount,
  books,
  button,
  card,
  chip,
  choice,
  empty,
  esc,
  field,
  icon,
  legs,
  more,
  table,
  ticket,
  tiles,
  two,
} from "./ui.js";
import * as wallet from "./wallet.js";
import { coupons, fixed, HELPLINE, moment, MONEY, monthName, number, percent, zloty } from "./words.js";

const $ = s => document.querySelector(s);
const sum = x => x.reduce((a, b) => a + b, 0);

// ---- coupons ----
const STAMPS = {
  open: ["W GRZE", "wait"],
  check: ["SPRAWDŹ", "warn"],
  won: ["WYGRANY", "good"],
  lost: ["PRZEGRANY", "bad"],
  void: ["ZWROT", "wait"],
  cashed: ["CASH-OUT", "wait"],
};
function manage(c) {
  const n = c.id,
    act = (what, text) => button(what, text, "", { n });
  if (wallet.CLOSED.includes(c.status))
    return more(
      "Zmień",
      `<div class="buttons">${act("reopen", "Cofnij rozliczenie")}${act("drop", "Usuń kupon")}</div>`,
    );
  const ends = `<div class="buttons">${act("won", "Wygrany")}${act("lost", "Przegrany")}${act("void", "Zwrot stawki")}</div>`,
    cash = `<div class="inline">${field(`cash-${n}`, "Wypłata przed końcem (cash-out), zł", "", 'inputmode="decimal"')}${act("cash", "Zapisz")}</div>`,
    drop = `<div class="buttons">${act("drop", "Usuń kupon")}</div>`;
  return c.status === "check"
    ? ends + more("Zmień", cash, drop)
    : more("Jak się skończył? Zmień albo usuń", ends, cash, drop);
}
function saved(c) {
  const [word, kind] = STAMPS[c.status],
    done = wallet.CLOSED.includes(c.status);
  const items = [
    [zloty(c.stake), "stawka"],
    [number(c.odds), "kurs"],
    done ? [zloty(c.paid), "wróciło"] : [zloty(wallet.back(c)), "wraca, jeśli wejdzie"],
  ];
  if (done) items.push([zloty(c.paid - c.stake, true), "wynik"]);
  if (c.win) items.push([percent(c.win, c.win >= 0.095 ? 0 : 1), "szansa przy zapisie"]);
  const about = [
    moment(c.made_at),
    c.bookmaker,
    c.real ? "" : "na niby",
    c.tax === "standard" ? "" : "bez podatku",
    c.note,
  ];
  const ask =
    c.status === "check"
      ? `<p class="warned">${chip("! sprawdź u bukmachera", "warn")} Mecze się skończyły, ale tego kuponu program sam nie rozliczy: nie ma liczb zawodników albo jeden z typów był zwrócony. Jak się skończył?</p>`
      : "";
  return `<div id="kupon-${c.id}">${ticket(
    `<div><h3>Kupon ${c.id}</h3><span class="muted small">${esc(about.filter(Boolean).join(" · "))}</span></div><span class="stamp ${kind}">${word}</span>`,
    legs(c),
    tiles(items) + ask + manage(c),
  )}</div>`;
}
const SHOWN = 30; // coupons at once
export function minePage() {
  const every = purse.coupons,
    alive = every.filter(c => wallet.OPEN.includes(c.status)),
    done = every.filter(c => wallet.CLOSED.includes(c.status)),
    seen = { open: alive, done }[st.mine] ?? every;
  const state = alive.length
    ? `W grze: <b>${coupons(alive.length)} za ${zloty(sum(alive.map(c => c.stake)))}</b>. Jeśli ${alive.length === 1 ? "wejdzie" : "wejdą wszystkie"}, wraca ${zloty(sum(alive.map(wallet.back)))}.`
    : "Żaden kupon nie jest teraz w grze.";
  const add = `<div class="ways${every.length ? " few" : ""}"><a class="way" href="#wczytaj">${icon("camera")}<b>Dodaj ze zdjęcia</b><span>Zrzut ekranu kuponu z STS albo od innego bukmachera.</span></a><a class="way" href="#kupon">${icon("ticket")}<b>Złóż nowy</b><span>Z typów przy meczach, razem ze strzałami zawodników.</span></a></div>`;
  const kinds = [
    ["all", `Wszystkie ${every.length}`],
    ["open", `W grze ${alive.length}`],
    ["done", `Rozliczone ${done.length}`],
  ];
  const list = seen.slice(0, app.more ? undefined : SHOWN).map(saved),
    rest = seen.length > list.length ? `<div class="buttons">${button("older", "Pokaż starsze")}</div>` : "";
  return {
    lead: `<h2>Moje kupony</h2><p>${state}</p>`,
    body: every.length
      ? add +
        choice("mine", kinds, st.mine) +
        `<div class="tickets">${list.join("") || "<p>Takich kuponów nie masz.</p>"}${rest}</div>`
      : add +
        (app.account === "wait"
          ? '<p class="muted">Szukam Twoich kuponów…</p>'
          : empty(
              "Nie masz jeszcze zapisanych kuponów",
              "Po meczach kupon rozliczy się sam, a w budżecie zobaczysz, ile przyniósł.",
            )),
  };
}

// ---- money ----
const sign = x => (x > 0.004 ? "plus" : x < -0.004 ? "minus" : "");
function ticks(lo, hi) {
  let step = 0;
  for (let e = 0; !step; e++) step = [1, 2, 5].map(k => k * 10 ** e).find(s => (hi - lo) / s <= 3) ?? 0;
  const first = Math.floor(lo / step),
    end = Math.max(Math.ceil(hi / step), first + 1);
  return Array.from({ length: end - first + 1 }, (_, k) => step * (first + k));
}
// The result of the settled coupons one after another, in steps, for it only changes when a coupon ends
function course(points) {
  if (points.length < 2) return "";
  const n = points.length,
    every = Math.ceil(n / 120), // a phone has no room for more steps
    shown = points.map((_, k) => k + 1).filter(k => k % every === 0 || k === n),
    values = [0, ...shown.map(k => points[k - 1][1])],
    marks = ticks(Math.min(...values), Math.max(...values)),
    [lo, hi] = [marks[0], marks.at(-1)],
    at = v => (100 * (v - lo)) / (hi - lo);
  const grid = marks.map(
      t =>
        `<s class="${t ? "" : "zero"}" style="bottom:${at(t)}%"></s><em style="bottom:${at(t)}%">${zloty(t, true)}</em>`,
    ),
    steps = shown.map((k, j) => {
      const [a, b] = [values[j], values[j + 1]],
        tip = `po ${k} kuponach: ${zloty(b, true)}\n${moment(points[k - 1][0])}`;
      return `<u data-tip="${esc(tip)}" style="left:${(100 * j) / shown.length}%;width:${100 / shown.length}%"><i class="${b > a ? "rise" : "fall"}" style="bottom:${at(Math.min(a, b))}%;height:${at(Math.max(a, b)) - at(Math.min(a, b))}%"></i></u>`;
    });
  return `<p class="muted small">Wynik po kolejnych kuponach za prawdziwe pieniądze.</p><div class="course" role="img" aria-label="Wynik po ${n} kuponach: ${zloty(values.at(-1), true)}">${grid.join("")}${steps.join("")}<b style="left:100%;bottom:${at(values.at(-1))}%"></b></div>`;
}
function limit(b) {
  const form = `<form data-sub="limit" class="inline">${field("limit", "Ile najwyżej w miesiącu, zł", b.limit ?? "", 'inputmode="decimal" placeholder="np. 100"')}<button>Ustaw</button></form>`;
  if (!b.limit)
    return card(
      "Miesięczny limit",
      "<p>Ustal, ile najwyżej chcesz stracić w miesiącu. Program ostrzeże, zanim zapiszesz kupon ponad limit.</p>",
      form,
    );
  const spent = Math.max(b.spent, 0),
    left = b.limit - spent,
    share = Math.min(spent / b.limit, 1);
  return card(
    "Miesięczny limit",
    `<div class="meter${left <= 0.004 ? " over" : ""}" role="img" aria-label="wydane ${percent(share)} limitu"><i style="width:${100 * share}%"></i></div>`,
    `<p>Wydane ${zloty(spent)} z ${zloty(b.limit)}. <b>${left > 0.004 ? `Zostało ${zloty(left)}.` : "Limit na ten miesiąc jest wyczerpany. Zrób przerwę."}</b></p>`,
    '<p class="small muted">Wydane to stawki tego miesiąca, także te w grze, bez tego, co wróciło. Puste pole albo 0 to brak limitu.</p>',
    form,
  );
}
function results(b) {
  if (!b.all.coupons && !b.paper.coupons)
    return card("Jak Ci idzie", "<p>Tu zobaczysz wykres i miesiące, gdy rozliczy się pierwszy kupon.</p>");
  const cash = (x, s = false) => `<span class="cash ${s ? sign(x) : ""}">${zloty(x, s)}</span>`,
    out = [];
  if (b.all.coupons)
    out.push(
      tiles([
        [`${b.all.won} z ${b.all.coupons}`, "kuponów na plus"],
        [zloty(+fixed((100 * b.all.back) / b.all.staked, 1)), "wróciło z każdych 100 zł"],
      ]),
      course(b.course),
      table(
        ["Miesiąc", "Postawione", "Wróciło", "Wynik"],
        b.months.map(([k, x]) => [
          two(monthName(k), coupons(x.coupons)),
          cash(x.staked),
          cash(x.back),
          cash(x.result, true),
        ]),
      ),
    );
  if (b.books.length > 1)
    out.push(
      more(
        "Ile jest u którego bukmachera",
        table(
          ["Bukmacher", "Zostało"],
          b.books.map(([k, v]) => [esc(k || "bez nazwy"), zloty(v)]),
        ),
      ),
    );
  if (b.paper.coupons)
    out.push(
      `<p class="muted">Na niby: ${coupons(b.paper.coupons)}, wynik ${zloty(b.paper.result, true)}. Do budżetu się nie liczą.</p>`,
    );
  return card("Jak Ci idzie", ...out);
}
export function moneyPage() {
  const b = wallet.budget(purse, app.now),
    result = `<b>${zloty(b.all.result, true)}</b>`;
  const moves = [...purse.money]
    .reverse()
    .map(
      x =>
        `<div class="move"><span>${moment(x.at)} · ${MONEY[x.kind].toLowerCase()}${x.bookmaker ? ` · ${esc(x.bookmaker)}` : ""}</span><b>${zloty(x.amount, true)}</b>${button("unmoney", "✕", "off", { n: x.id, label: "Usuń ten wpis" })}</div>`,
    );
  const form = `<form data-sub="move">${choice("kind", Object.entries(MONEY), app.kind ?? "deposit")}<div class="grid2 two">${field("money", "Kwota w złotych", "", 'inputmode="decimal" placeholder="np. 50"')}${field("book", "Bukmacher", st.book, 'data-in="book" list="books" placeholder="np. STS"')}</div><div class="buttons"><button class="main">Dopisz</button></div>${books}</form>`;
  const play = b.all.open ? ` W grze: ${coupons(b.all.open)} za ${zloty(b.all.in_play)}.` : "";
  return {
    lead: b.funded
      ? `<h2>Budżet</h2><p class="figure">${zloty(b.balance)}</p><p>Kupony razem: ${result}.${play}</p>`
      : b.all.coupons || b.all.open
        ? `<h2>Budżet</h2><p class="figure">${zloty(b.all.result, true)}</p><p>Tyle przyniosły razem kupony za prawdziwe pieniądze.${play} Dopisz wpłatę, a zobaczysz, ile Ci zostało.</p>`
        : "<h2>Budżet</h2><p>Dopisz, ile masz u bukmachera. Program policzy, ile zostało i ile przyniosły kupony.</p>",
    body:
      `<div class="cols">${card("Wpłata albo wypłata", form, moves.length ? more("Wszystkie wpisy", moves.join("")) : "")}${limit(b)}</div>${results(b)}` +
      `<p class="muted small">${esc(HELPLINE)}</p>`,
  };
}

// ---- a copy as text ----
const copy = ({ coupons, money, limit, last }) =>
  JSON.stringify({ betmodel: 1, wallet: { coupons, money, limit, last } });
export const backupPage = () => ({
  lead: `<a class="back" href="#wiecej">Więcej</a><h2>Kopia zapasowa</h2><p>Kupony i budżet są ${app.account === "on" ? `${app.home}. Kopia przyda się, gdy zechcesz mieć je też gdzie indziej.` : `tylko ${app.home}. Kopia przenosi je na inny telefon albo komputer.`}</p>`,
  body:
    card(
      "Zrób kopię",
      `<p>Skopiuj ten tekst i zachowaj go u siebie, na przykład w notatkach.</p><textarea id="copy" rows="4" readonly aria-label="Kopia">${esc(copy(purse))}</textarea><div class="buttons">${button("copy", "Kopiuj", "main")}</div>`,
    ) +
    card(
      "Wczytaj kopię",
      '<form data-sub="restore"><div class="field"><label for="paste">Wklej tu skopiowany tekst</label><textarea id="paste" rows="4"></textarea></div><div class="buttons"><button>Wczytaj</button></div></form>',
    ),
});
const list = x => (Array.isArray(x) ? x : []);
function clean(w) {
  // only what a wallet can hold: the text may come from anywhere
  const num = x => (x != null && Number.isFinite(+x) ? +x : null),
    str = x => (x == null ? null : String(x)),
    when = x => (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x) ? String(x) : null);
  const leg = l => ({
    ...Object.fromEntries(["match_id", "league", "home", "away", "text"].map(k => [k, str(l[k])])),
    ...Object.fromEntries(["odds", "win", "low", "high"].map(k => [k, num(l[k])])),
    kickoff: when(l.kickoff),
    push: num(l.push) ?? 0,
    picks: list(l.picks).map(String),
    players: Object.fromEntries(Object.entries(l.players ?? {}).map(([k, v]) => [k, String(v)])),
    other: list(l.other).map(o => ({ text: String(o.text), state: str(o.state) })),
    ...(l.states ? { states: list(l.states).map(String) } : {}),
  });
  const coupon = c => ({
    ...Object.fromEntries(["id", "stake", "odds", "win", "low", "high", "paid"].map(k => [k, num(c[k])])),
    made_at: when(c.made_at) ?? app.now,
    settled_at: when(c.settled_at),
    real: Boolean(c.real),
    bookmaker: String(c.bookmaker ?? ""),
    tax: c.tax === "no_tax_promo" ? c.tax : "standard",
    note: String(c.note ?? ""),
    legs: list(c.legs).map(leg),
    status: STAMPS[c.status] ? c.status : "open",
    by_hand: Boolean(c.by_hand),
  });
  const kept = list(w.coupons)
      .map(coupon)
      .filter(c => c.id > 0 && c.stake > 0 && c.odds > 1),
    money = list(w.money)
      .filter(x => MONEY[x.kind] && num(x.amount))
      .map((x, k) => ({
        id: k + 1,
        at: when(x.at) ?? app.now,
        kind: x.kind,
        amount: num(x.amount),
        bookmaker: String(x.bookmaker ?? ""),
        note: String(x.note ?? ""),
      }));
  return {
    coupons: kept,
    money,
    limit: num(w.limit) || null,
    last: Math.max(num(w.last) ?? 0, 0, ...kept.map(c => c.id)),
  };
}

// ---- what clicks and typing do ----
const of = b => purse.coupons.find(c => c.id === +b.dataset.n);
function after(text, undo) {
  keep();
  app.draw();
  app.tell(text, () => {
    undo();
    keep();
    app.draw();
  });
}
function end(b, status, paid = null) {
  const c = of(b),
    { status: s, paid: p, settled_at, by_hand } = c;
  if (status === "open") wallet.reopen(purse, c.id);
  else wallet.close(purse, c.id, status, app.clock(), paid);
  after(
    status === "open" ? `Kupon ${c.id} znów jest w grze.` : `Kupon ${c.id}: ${STAMPS[status][0].toLowerCase()}.`,
    () => Object.assign(c, { status: s, paid: p, settled_at, by_hand }),
  );
}
export const actions = {
  won: b => end(b, "won"),
  lost: b => end(b, "lost"),
  void: b => end(b, "void"),
  reopen: b => end(b, "open"),
  cash(b) {
    const paid = amount($(`#cash-${+b.dataset.n}`).value);
    paid !== null && paid >= 0 ? end(b, "cashed", paid) : app.tell("Wpisz, ile wypłacił bukmacher, np. 25.");
  },
  drop(b) {
    const c = wallet.remove(purse, +b.dataset.n);
    after(`Kupon ${c.id} usunięty.`, () => wallet.restore(purse, c));
  },
  older() {
    app.more = true;
    app.draw();
  },
  unmoney(b) {
    const was = purse.money;
    wallet.removeMoney(purse, +b.dataset.n);
    after("Wpis usunięty.", () => (purse.money = was));
  },
  async copy() {
    $("#copy").select();
    try {
      await navigator.clipboard.writeText($("#copy").value);
      app.tell("Skopiowane.");
    } catch {
      app.tell("Tekst jest zaznaczony: skopiuj go z menu telefonu albo klawiszami.");
    }
  },
};
export const choices = { kind: v => (app.kind = v) };
const ADDED = {
  deposit: "Wpłata dopisana.",
  withdrawal: "Wypłata dopisana.",
  bonus: "Bonus dopisany.",
  correction: "Poprawka dopisana.",
};
export const sent = {
  limit() {
    const v = amount($("#limit").value) ?? 0;
    if (!(v >= 0)) return app.tell("Wpisz kwotę, np. 100.");
    const was = purse.limit;
    wallet.setLimit(purse, v);
    after(v ? `Limit: ${zloty(v)} na miesiąc.` : "Bez limitu.", () => (purse.limit = was));
  },
  move() {
    const kind = app.kind ?? "deposit",
      was = purse.money;
    purse.money = [...was];
    try {
      wallet.addMoney(purse, kind, amount($("#money").value), app.clock(), st.book.trim());
    } catch (e) {
      purse.money = was;
      return app.tell(`${e.message}. Wpisz ją cyframi, np. 50.`);
    }
    after(ADDED[kind], () => (purse.money = was));
  },
  restore() {
    let w;
    try {
      w = clean(JSON.parse($("#paste").value).wallet);
    } catch {
      return app.tell("To nie jest kopia kuponów i budżetu.");
    }
    const was = { ...purse };
    Object.assign(purse, w);
    after(`Wczytane: ${coupons(w.coupons.length)}.`, () => Object.assign(purse, was));
  },
};
