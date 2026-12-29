// The clickable page: its frame, the way between the screens and the clock of the reader. Forecasts, line-ups and prices
// come from matches.json and about.json, written by the program; engine.js, builder.js and slip.js work out what depends
// on the reader.
import { caution, connect } from "./account.js";
import * as bring from "./bring.js";
import * as chat from "./chat.js";
import * as coupon from "./coupon.js";
import { judge, setup, shareDays, utc } from "./engine.js";
import * as info from "./info.js";
import * as matches from "./matches.js";
import * as mine from "./mine.js";
import { judge as judgeSlip } from "./slip.js";
import { app, elsewhere, keep, purse, recall, st } from "./state.js";
import { address, esc, onSlip, warn } from "./ui.js";
import { bankroll, OPEN, settle } from "./wallet.js";
import { clock, count, couponNews, dayShort, minutes, often, upper } from "./words.js";

const $ = s => document.querySelector(s),
  $$ = s => [...document.querySelectorAll(s)],
  view = $("#view"),
  lead = $("#lead");
const get = file => fetch(file).then(r => (r.ok ? r.json() : Promise.reject(new Error(file))));

// ---- the matches as they stand now ----
// The data stand still and the clock of the reader does not, but it may be wrong: it never runs behind the data
app.clock = () => new Date(Math.max(Date.now(), Date.parse(utc(app.about.made_at) + "Z"))).toISOString().slice(0, 23);
function judgeAll(id = null) {
  // id: the only match whose prices have changed
  app.now = app.clock();
  const kept = new Map(id ? app.board.map(m => [m.match_id, m]) : []);
  const one = r =>
    (r.match_id !== id && kept.get(r.match_id)) ||
    judge(
      r,
      st.typed.filter(x => x.match_id === r.match_id),
      app.now,
    );
  app.board = shareDays(app.raw.filter(r => r.kickoff > app.now).map(one));
  const known = matches.days().map(x => x[0]); // a day that was chosen earlier may be gone
  if (!known.includes(st.day)) st.day = known[0];
  if (!known.includes(st.wish.day)) st.wish.day = known[0];
  if (!app.board.some(m => m.league === st.league)) st.league = "";
  coupon.prune();
  stamp();
}
export function stamp() {
  const { made_at } = app.about,
    made = `z ${dayShort(made_at)}, ${clock(made_at)}`;
  $("#stamp").textContent = app.offline
    ? `bez internetu, dane ${made}`
    : matches.live()
      ? `kursy i składy z ${clock(app.live)}, reszta ${made}`
      : `dane ${made}`;
}

// ---- results of played matches settle the coupons ----
let past = null;
app.results = () =>
  (past ??= app.load("results.json").catch(e => {
    past = null; // the next one who asks tries again
    throw e;
  }));
app.settle = async () => {
  if (!purse.coupons.some(c => OPEN.includes(c.status))) return;
  const played = await app.results().catch(() => null);
  if (!played) return;
  const news = settle(purse, played, app.now);
  if (!news.length) return;
  keep(true);
  app.tell(news.slice(0, 3).map(c => upper(couponNews(c))).join(". ") + "."); // prettier-ignore
  if (["moje", "budzet"].includes(document.body.dataset.screen) && !busy()) app.draw();
};

// ---- screens ----
const SCREENS = {
  mecze: () => matches.matchesPage(bankroll(purse, app.now)),
  kupon: coupon.couponPage,
  moje: mine.minePage,
  budzet: mine.moneyPage,
  wiecej: info.morePage,
  wczytaj: bring.bringPage,
  "jak-czytac": info.readingPage,
  wyniki: info.qualityPage,
  "na-zywo": info.livePage,
  kopia: mine.backupPage,
};
const TAB = {
  mecz: "mecze",
  wczytaj: "moje",
  "jak-czytac": "wiecej",
  wyniki: "wiecej",
  "na-zywo": "wiecej",
  kopia: "wiecej",
};
const OLD = { kupony: "kupon" }; // addresses of the earlier page
export const busy = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName); // somebody is typing
const about = d => `${d.closest("[id]")?.id}|${d.querySelector("summary").textContent}`;
let shown = null, // the address on the screen
  top = 0; // where the list of matches was left

function draw(what = null) {
  if (what === "slip" && document.body.dataset.screen !== "kupon") return marks();
  if (what && what !== "slip") judgeAll(what);
  const hash = decodeURIComponent(location.hash.slice(1)),
    wanted = OLD[hash] ?? hash,
    m = wanted.startsWith("mecz-") && app.board.find(x => address(x.match_id) === "#" + wanted),
    at = m ? "mecz" : SCREENS[wanted] ? wanted : "mecze",
    before = document.body.dataset.screen,
    same = shown === hash;
  if (!same && before === "mecze") top = scrollY;
  const open = new Set(same ? $$("#view details[open]").map(about) : []),
    x = m ? matches.matchPage(m, bankroll(purse, app.now)) : SCREENS[at]();
  document.body.dataset.screen = at;
  lead.innerHTML = x.lead;
  const gone = wanted.startsWith("mecz-") && !m ? warn("Ten mecz już się zaczął albo nie ma go w tych danych.") : "";
  view.innerHTML =
    gone + (["kupon", "moje", "budzet", "wczytaj"].includes(at) && caution() ? warn(caution()) : "") + x.body;
  for (const d of $$("#view details")) if (open.has(about(d))) d.open = true;
  for (const a of $$("nav a"))
    if (a.hash === "#" + (TAB[at] ?? at)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  for (const b of $$(".choice.line")) {
    const on = b.querySelector("[aria-pressed=true]");
    if (on) b.scrollLeft = on.offsetLeft - b.offsetLeft - (b.clientWidth - on.offsetWidth) / 2;
  }
  marks();
  if (!same) {
    scrollTo(0, at === "mecze" && before === "mecz" ? top : 0);
    if (shown !== null) view.focus({ preventScroll: true });
  }
  shown = hash;
  view.dispatchEvent(new Event("drawn"));
}
app.draw = draw;

// What is on the coupon shows on every button and in the bar at the bottom
function marks() {
  for (const b of $$('[data-do="pick"][aria-pressed]'))
    b.setAttribute("aria-pressed", onSlip(b.dataset.m, b.dataset.p));
  const n = Object.values(st.slip.picks).flat().length,
    bar = $("#bar"),
    hide = !n || ["kupon", "wczytaj"].includes(document.body.dataset.screen);
  $('nav a[href="#kupon"]').dataset.n = n || "";
  bar.hidden = hide;
  document.body.classList.toggle("slip", !hide);
  if (!hide)
    bar.innerHTML = `<span><b>Twój kupon: ${count(n, "typ", "typy", "typów")}</b><br>wchodzi ${esc(often(judgeSlip(app.board, st.slip.picks).win))}</span><b class="see">Zobacz</b>`;
}

let undo = null,
  timer = 0;
app.tell = (text, back = null) => {
  const box = $("#toast");
  undo = back;
  box.innerHTML = `<span>${esc(text)}</span>${back ? '<button type="button" data-do="undo">Cofnij</button>' : ""}`;
  box.classList.add("on");
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove("on"), back ? 9000 : 6000);
};

// ---- what clicks and typing do ----
const all = key => Object.assign({}, ...[matches, chat, coupon, mine, bring].map(x => x[key]));
const CHOICES = all("choices"),
  TYPING = all("typing"),
  CHANGES = all("changes"),
  SENT = all("sent"),
  ACTIONS = {
    ...all("actions"),
    undo() {
      $("#toast").classList.remove("on");
      undo?.();
      undo = null;
    },
    choose({ dataset: { of, v } }) {
      if (CHOICES[of]) CHOICES[of](v);
      else st[of] = v;
      keep();
      draw();
      $(`#${of} [data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
    },
  };
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-do]");
  if (b) ACTIONS[b.dataset.do]?.(b);
});
document.addEventListener("input", e => {
  const act = TYPING[e.target.dataset?.in];
  if (!act) return;
  act(e.target);
  keep();
});
document.addEventListener("change", e => {
  const act = CHANGES[e.target.dataset?.ch];
  if (!act) return;
  act(e.target);
  keep();
});
document.addEventListener("keydown", e => {
  // Enter sends what stands in the field of the conversation, as people expect of a chat
  if (e.key !== "Enter" || e.shiftKey || e.isComposing || !e.target.matches?.("[data-send]")) return;
  e.preventDefault();
  e.target.form.requestSubmit();
});
document.addEventListener("submit", e => {
  e.preventDefault();
  SENT[e.target.dataset.sub]?.(e.target);
});
for (const kind of ["dragover", "drop", "paste"]) document.addEventListener(kind, e => app.about && bring.given(e));
addEventListener("hashchange", () => app.about && draw());
addEventListener("storage", e => app.about && elsewhere(e) && !busy() && draw());

const tip = $("#tip");
for (const kind of ["pointermove", "pointerdown"])
  document.addEventListener(kind, e => {
    const m = e.target.closest?.("[data-tip]");
    if (!m) return (tip.style.opacity = 0);
    tip.textContent = m.dataset.tip;
    tip.style.opacity = 1;
    tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 10) + "px";
  });

// ---- the beginning ----
export function renew([raw, about]) {
  Object.assign(app, { raw, about });
  past = null; // newer results have come with them
  info.forget();
  setup(about);
  if (about.hours && !app.phone)
    $("#fresh").textContent = `Nowe dane przychodzą ${matches.rhythm()}, gdy zatwierdzi je właściciel strony.`;
  judgeAll();
}
// load(name of a data file) -> its contents; the page itself fetches them from where it stands
export async function begin(load = get) {
  app.load = load;
  // A new version of the page reloads it for everybody who is reading: what they typed and where they were stays
  const hot = window.claude?.hot;
  hot?.snapshot(() => ({
    st,
    purse,
    hash: location.hash,
    top: scrollY,
    open: $$("#view details[open]").map(about),
    talks: chat.saved(),
  }));
  const was = await new Promise(done => (hot?.ready ? hot.ready(x => done(x ?? {})) : done(hot?.data ?? {})));
  const had = was.st?.slip ? recall(was.st, was.purse) : recall();
  try {
    renew(await Promise.all([app.load("matches.json"), app.load("about.json")]));
  } catch (e) {
    console.error(e);
    $("#stamp").textContent = "brak danych";
    view.innerHTML = "<p>Nie udało się wczytać meczów. Sprawdź internet i otwórz jeszcze raz.</p>";
    return;
  }
  try {
    if (was.hash) history.replaceState(null, "", was.hash);
  } catch {
    // the page begins with the list
  }
  chat.recall(was.talks);
  draw();
  chat.connect();
  for (const d of $$("#view details")) if (was.open?.includes(about(d))) d.open = true;
  if (was.top) scrollTo(0, was.top);
  await connect(had);
  app.settle();
}
// The screen once more with what is known now; a coupon that is just being brought stays as it is
export function again() {
  if (document.body.dataset.screen !== "wczytaj") draw();
  app.settle();
}
app.refresh = () => {
  if (busy()) return document.addEventListener("focusout", () => setTimeout(app.refresh, 300), { once: true });
  judgeAll();
  again();
};
// A page left open looks at the clock again when somebody comes back to it
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && app.now && minutes(app.clock(), app.now) >= 5 && !busy()) app.refresh();
});
