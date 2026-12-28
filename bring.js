// A coupon from screenshots or from typed text: scan.js and read.js make a proposal, the reader corrects and saves it.
// Pictures are read on this device and sent nowhere.
import { judge as judgeSlip, leg, together } from "./slip.js";
import { app, keep, purse, st } from "./state.js";
import { amount, books, button, card, chip, choice, esc, field, icon, note, select, warn } from "./ui.js";
import * as wallet from "./wallet.js";
import { legName, moment, number, percent, pickName } from "./words.js";

const $ = s => document.querySelector(s);
const ENDS = {
  open: "jeszcze w grze",
  won: "wygrany",
  lost: "przegrany",
  void: "zwrot stawki",
  cashed: "wypłacony przed końcem",
};
const MARK = { won: "✓", lost: "✗" };
const fresh = () => ({ busy: false, error: "", pages: [], items: [], joined: "many" });
let p = fresh(),
  reader = null, // read.js
  known = []; // matches of the last weeks and of the next ones

// "2026-12-27T20:00" on the clock of Warsaw -> UTC
function toUtc(t) {
  const guess = Date.parse(t + "Z"),
    shift = Date.parse(reader.local(new Date(guess).toISOString()) + "Z") - guess;
  return new Date(guess - shift).toISOString().slice(0, 19);
}
async function ready() {
  const past = app.results().catch(() => []);
  [reader, known] = await Promise.all([import("./read.js"), past.then(x => [...x, ...app.raw])]);
}

// ---- from pictures to a proposal ----
const shown = x => (x == null ? "" : number(x));
const proposal = r => ({
  status: r.status || "open",
  book: r.bookmaker || st.book,
  tax: r.tax === "no_tax_promo" ? r.tax : "standard",
  stake: shown(r.stake),
  odds: shown(r.odds),
  paid: shown(r.paid),
  made_at: r.made_at || "",
  real: "real",
  doubts: r.doubts ?? [],
  legs: r.legs.map(l => ({
    name: [l.home, l.away].filter(Boolean).join(" – "),
    when: l.when || "",
    odds: shown(l.odds),
    match: l.match,
    picks: l.picks.map(x => ({ ...x })),
  })),
});
function understand() {
  const pages = p.joined === "one" ? [reader.join(p.pages)] : p.pages;
  p.items = pages
    .map(x => reader.read(x, known, new Date()))
    .filter(reader.coupon)
    .map(proposal);
  p.error = p.items.length
    ? ""
    : "Nie widać tu kuponu. Zrób zrzut ekranu ze szczegółami kuponu: z meczami, typami, kursem i stawką.";
}
const here = () => document.body.dataset.screen === "wczytaj";
async function take(list) {
  const pictures = [...list].filter(f => f.type.startsWith("image/"));
  if (p.busy) return;
  if (!pictures.length) return app.tell("To nie jest obraz. Wybierz zrzut ekranu kuponu.");
  p = { ...fresh(), busy: true };
  if (here()) app.draw();
  else location.hash = "#wczytaj";
  try {
    const [{ scan }] = await Promise.all([import("./scan.js"), ready()]);
    for (const [k, f] of pictures.entries()) {
      const tell = (what, share) => {
        const box = $("#reading");
        if (!box) return;
        box.querySelector("i").style.width = `${100 * share}%`;
        box.querySelector("p").textContent =
          what === "load"
            ? "Pobieram czytnik (5 MB, tylko za pierwszym razem)…"
            : `Czytam zdjęcie${pictures.length > 1 ? ` ${k + 1} z ${pictures.length}` : ""}…`;
      };
      p.pages.push(await scan(f, { base: "", tell }));
    }
    understand();
  } catch (e) {
    p.error = e.message || "Nie udało się przeczytać zdjęcia.";
  }
  p.busy = false;
  if (here()) {
    app.draw();
    scrollTo(0, 0);
  } else
    app.tell(p.items.length ? "Kupon przeczytany. Sprawdź go i zapisz: Moje kupony, „Dodaj ze zdjęcia”." : p.error);
}
export function given(e) {
  // a picture dropped on the page or pasted into it
  if (e.type === "dragover") return e.preventDefault();
  const files = (e.dataTransfer ?? e.clipboardData)?.files;
  if (!files?.length) return;
  e.preventDefault();
  take(files);
}

// ---- the proposal, open to changes ----
const at = (k, f, l = null, i = null) =>
  `data-in="bring" data-ch="bring" data-r="${k}"${l === null ? "" : ` data-l="${l}"`}${i === null ? "" : ` data-i="${i}"`} data-f="${f}"`;
const matched = l =>
  l.match
    ? `✓ ${l.match.home} – ${l.match.away}, ${moment(l.match.kickoff)}`
    : "Tego meczu program nie zna. Kupon się zapisze, a wynik zaznaczysz po meczu.";
function meaning(l, x) {
  if (!x.text.trim() || !l.match) return "";
  if (!x.picks) return "zapisze się jako tekst, bo program tego nie rozliczy";
  return "✓ " + x.picks.map(k => pickName(k, l.match.home, l.match.away, x.who)).join(" i ");
}
// A leg as the wallet keeps it
function legOf(l) {
  const odds = amount(l.odds),
    real = l.picks.filter(x => x.text.trim()),
    text = x => ({ text: x.text.trim(), state: x.mark || "open" }),
    rest = { odds: odds > 1 ? odds : null };
  if (!l.match)
    return {
      ...rest,
      match_id: null,
      text: l.name.trim(),
      kickoff: l.when ? toUtc(l.when) : null,
      other: real.map(text),
    };
  const own = real.filter(x => x.picks),
    states = own.flatMap(x => x.picks.map(() => x.mark || "")),
    { match_id, league, home, away, kickoff } = l.match;
  return {
    ...rest,
    match_id,
    league,
    home,
    away,
    kickoff,
    picks: own.flatMap(x => x.picks),
    players: Object.assign({}, ...own.map(x => x.who)),
    other: real.filter(x => !x.picks).map(text),
    ...(states.some(Boolean) ? { states } : {}),
  };
}
// The chance of a coupon whose picks the program knows and whose matches have not begun, or null
function chance(legs) {
  const own = legs.map(
    l => l.match_id && l.picks.length && !l.other.length && app.board.find(m => m.match_id === l.match_id),
  );
  if (!own.length || !own.every(Boolean)) return null;
  const sure = judgeSlip(app.board, Object.fromEntries(legs.map(l => [l.match_id, l.picks])));
  if (sure.out.length || sure.legs.length !== legs.length) return null; // somebody will not play, or a match twice
  try {
    const each = own.map((m, k) => leg(m, legs[k].picks));
    return { ...together(each), each };
  } catch {
    return null; // picks that cannot be joined
  }
}
const names = c => c.legs.map(legName).join("|");
function told(k) {
  const x = p.items[k],
    legs = x.legs.map(legOf),
    c = chance(legs),
    twin = purse.coupons.find(
      s => s.stake === amount(x.stake) && Math.abs(s.odds - amount(x.odds)) < 0.005 && names(s) === names({ legs }),
    ),
    say = [...x.doubts, ...(twin ? [`Taki kupon jest już zapisany (numer ${twin.id}).`] : [])];
  return (
    say.map(t => `<p>${chip("! sprawdź", "warn")} ${esc(t)}</p>`).join("") +
    (c ? `<p>Szansa, że wejdzie cały: <b>${percent(c.win, c.win >= 0.095 ? 0 : 1)}</b>.</p>` : "")
  );
}
function review(x, k) {
  const legs = x.legs.map((l, i) => {
    const picks = l.picks.map((q, j) => {
      const id = `r${k}-l${i}-p${j}`,
        mark = MARK[q.mark] ? `<span class="mark ${q.mark}">${MARK[q.mark]}</span>` : "";
      return `<div class="line">${mark}<div class="field"><input id="${id}" ${at(k, "text", i, j)} value="${esc(q.text)}" autocomplete="off" aria-label="Typ"><span class="hint" id="${id}-s">${esc(meaning(l, q))}</span></div>${button("no_pick", "✕", "off", { n: [k, i, j], label: "Usuń typ" })}</div>`;
    });
    const id = `r${k}-l${i}`,
      when = l.match
        ? ""
        : `<div class="field"><label for="${id}-when">Kiedy</label><input type="datetime-local" id="${id}-when" ${at(k, "when", i)} value="${esc(l.when)}"></div>`;
    return `<fieldset class="leg"><legend class="sr">Mecz ${i + 1}</legend><div class="line"><div class="field"><label for="${id}-name">Mecz</label><input id="${id}-name" ${at(k, "name", i)} value="${esc(l.name)}" autocomplete="off"><span class="hint" id="${id}-m">${esc(matched(l))}</span></div>${button("no_leg", "✕", "off", { n: [k, i], label: "Usuń mecz" })}</div>${when}
${picks.join("")}<div class="line">${button("new_pick", "+ typ", "link", { n: [k, i] })}<label class="odds">kurs <input id="${id}-odds" ${at(k, "odds", i)} inputmode="decimal" value="${esc(l.odds)}"></label></div></fieldset>`;
  });
  const box = (f, label, rest = "") => field(`r${k}-${f}`, label, x[f], `${at(k, f)} ${rest}`),
    pickOne = (f, label, items) => select(`r${k}-${f}`, label, items, x[f], at(k, f));
  return `<form class="ticket" data-sub="bring" data-n="${k}"><div class="top"><h3>Sprawdź swój kupon</h3><span class="muted small">Popraw, co się nie zgadza, i zapisz.</span></div>
${legs.join("")}${button("new_leg", "+ mecz", "link", { n: k })}<div class="perf"></div>
<div class="grid2 two">${box("odds", "Kurs całego kuponu", 'inputmode="decimal"')}${box("stake", "Stawka, zł", 'inputmode="decimal"')}${box("book", "Bukmacher", 'list="books"')}${pickOne(
    "tax",
    "Podatek",
    [
      ["standard", "12% od stawki"],
      ["no_tax_promo", "gra bez podatku"],
    ],
  )}${pickOne("status", "Jak się skończył?", Object.entries(ENDS))}${box("paid", "Ile wróciło, zł (puste: policzę)", 'inputmode="decimal"')}${pickOne(
    "real",
    "Grasz",
    [
      ["real", "za prawdziwe pieniądze"],
      ["paper", "na niby"],
    ],
  )}</div>
<div id="r${k}-told" role="status">${told(k)}</div><div class="buttons"><button class="main">Zapisz kupon</button>${button("reject", "Nie zapisuj", "", { n: k })}</div>${k ? "" : books}</form>`;
}
export function bringPage() {
  const lead = text => `<a class="back" href="#moje">Moje kupony</a><h2>Dodaj swój kupon</h2><p>${text}</p>`;
  if (p.busy)
    return {
      lead: lead("Czytam zdjęcie na tym urządzeniu. Nigdzie go nie wysyłam."),
      body: `<div class="card" id="reading"><h3>Czytam Twój kupon</h3><div class="meter"><i style="width:0"></i></div><p>Zaczynam…</p></div>`,
    };
  if (p.items.length) {
    const many = [
      ["many", "to różne kupony"],
      ["one", "to jeden długi kupon"],
    ];
    return {
      lead: lead("Tyle udało się odczytać. Sprawdź i zapisz."),
      body:
        (p.pages.length > 1
          ? `<div class="field ask"><span class="label">Zdjęć jest ${p.pages.length}</span>${choice("joined", many, p.joined)}</div>`
          : "") + p.items.map(review).join(""),
    };
  }
  return {
    lead: lead("Zrób zrzut ekranu u bukmachera i wskaż go tutaj. Mecze, typy, kurs i stawkę odczyta program."),
    body:
      (p.error ? warn(p.error) : "") +
      `<label class="drop" for="pictures">${icon("camera")}<b>Wybierz zrzut ekranu kuponu</b><span>Może być kilka naraz. Na komputerze możesz go też przeciągnąć albo wkleić.</span><input type="file" id="pictures" data-ch="pictures" accept="image/*" multiple></label>` +
      note(
        "Zdjęcie zostaje na tym urządzeniu i nigdzie nie jest wysyłane. Najlepiej czytane są kupony STS; układy innych bukmacherów były ćwiczone tylko na wzorach, dlatego przed zapisaniem wszystko sprawdzasz.",
      ) +
      card(
        "Albo wpisz lub wklej typy",
        `<form data-sub="lines"><div class="field"><label for="lines">Każdy typ w osobnym wierszu</label><textarea id="lines" rows="4" placeholder="Real Madryt – Barcelona: Real wygra&#10;Inter – Milan: powyżej 2,5 gola"></textarea></div><div class="buttons"><button>Dalej</button></div></form>`,
      ),
  };
}

// ---- what clicks and typing do ----
const NEW = () => ({ text: "", picks: null, who: {}, mark: "" });
const sides = name => {
  const [home = "", away = ""] = name.split(/\s+[-–—]\s+/);
  return [home, away];
};
const parse = (row, q) => {
  const got = reader.parse(q.text, ...sides(row.name), row.match?.people ?? []);
  Object.assign(q, { picks: got?.picks ?? null, who: got?.who ?? {} });
};
const find = row => {
  const [home, away] = sides(row.name);
  row.match = away ? reader.meant({ ...row, home, away }, known) : null;
  row.picks.forEach(q => parse(row, q));
  return row;
};
function edit(t, done) {
  const { r, l, i, f } = t.dataset,
    x = p.items[r],
    row = x?.legs[l];
  if (!x) return;
  if (i != null) {
    row.picks[i].text = t.value;
    parse(row, row.picks[i]);
  } else if (row) {
    row[f] = t.value;
    if (f === "name" && done) {
      const was = row.match;
      find(row);
      if (!was !== !row.match) return app.draw(); // the field with the date comes or goes
    }
  } else x[f] = t.value;
  if (row) {
    $(`#r${r}-l${l}-m`).textContent = matched(row);
    row.picks.forEach((q, j) => ($(`#r${r}-l${l}-p${j}-s`).textContent = meaning(row, q)));
  }
  $(`#r${r}-told`).innerHTML = told(r);
}
const numbers = b => b.dataset.n.split(",").map(Number);
const redo = f => b => {
  f(...numbers(b));
  app.draw();
};
export const actions = {
  no_pick: redo((k, i, j) => p.items[k].legs[i].picks.splice(j, 1)),
  no_leg: redo((k, i) => p.items[k].legs.splice(i, 1)),
  new_pick: redo((k, i) => p.items[k].legs[i].picks.push(NEW())),
  new_leg: redo(k => p.items[k].legs.push({ name: "", when: "", odds: "", match: null, picks: [NEW()] })),
  reject: redo(k => {
    p.items.splice(k, 1);
    if (!p.items.length) p = fresh();
  }),
};
export const typing = { bring: t => edit(t, false) };
export const changes = { bring: t => edit(t, true), pictures: t => take(t.files) };
export const choices = { joined: v => ((p.joined = v), understand()) };
export const sent = {
  bring(form) {
    const k = +form.dataset.n,
      x = p.items[k],
      now = app.clock(),
      odds = amount(x.odds),
      stake = amount(x.stake),
      paid = amount(x.paid),
      legs = x.legs.filter(l => l.name.trim()).map(legOf);
    const say = text => {
      $(`#r${k}-told`).innerHTML = warn(text);
    };
    if (!legs.length || !(odds > 1) || !(stake > 0))
      return say("Potrzebny jest co najmniej jeden mecz, kurs większy niż 1 i stawka.");
    if (Number.isNaN(paid) || (x.status === "cashed" && paid === null))
      return say("Wpisz, ile wypłacił bukmacher, np. 25.");
    const c = chance(legs);
    c?.each.forEach(({ win, low, high, push }, j) => Object.assign(legs[j], { win, low, high, push }));
    if (legs.length === 1) legs[0].odds = odds;
    const starts = legs
      .map(l => l.kickoff)
      .filter(Boolean)
      .sort();
    const made_at = x.made_at ? toUtc(x.made_at) : starts[0] < now ? starts[0] : now; // at the latest at the first start
    const id = wallet.save(
      purse,
      {
        real: x.real === "real",
        bookmaker: x.book.trim(),
        tax: x.tax,
        stake,
        odds,
        legs,
        made_at,
        ...(c ? { win: c.win, low: c.low, high: c.high } : {}),
      },
      now,
    );
    if (wallet.CLOSED.includes(x.status)) {
      const end = starts.length && new Date(Date.parse(starts.at(-1).slice(0, 19) + "Z") + 72e5); // two hours later
      const at = end && end.toISOString().slice(0, 19) < now ? end.toISOString().slice(0, 19) : now;
      wallet.close(purse, id, x.status, at, x.status === "lost" ? null : paid);
    }
    p.items.splice(k, 1);
    keep();
    app.settle();
    if (p.items.length) app.draw();
    else {
      p = fresh();
      location.hash = "#moje";
    }
    app.tell(`Kupon ${id} zapisany.`);
  },
  async lines() {
    const text = $("#lines").value.trim();
    if (!text) return app.tell("Wpisz co najmniej jeden typ.");
    await ready();
    const x = proposal(reader.written(text, known, new Date()));
    p = { ...fresh(), items: [{ ...x, real: x.stake || st.slip.real ? "real" : "paper" }] };
    app.draw();
  },
};
