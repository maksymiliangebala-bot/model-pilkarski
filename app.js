// The page as an app on the phone: it fetches new data by itself, keeps the last ones for the time without the
// internet, and shows how to put its icon on the home screen. phone.py lays this file next to those of the page.
import { again, begin, busy, renew, stamp } from "./page.js";
import * as news from "./news.js";
import { app, keep, purse, st } from "./state.js";
import { button, card } from "./ui.js";
import { clock, minutes } from "./words.js";

const NOW = "now.json", // matches and settings in one file, so that they always belong together
  BOX = "model-data", // what earlier visits have fetched
  WAIT = 2500; // ms; after that the data of an earlier visit are better than an empty screen
const $ = s => document.querySelector(s),
  after = ms => new Promise(done => setTimeout(done, ms)),
  installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches,
  apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
app.phone = true;
app.note = news.remember;
if (installed) app.home = $("#home").textContent = "w tej aplikacji";

// ---- the data ----
async function fetched(name) {
  // asks every time, but the phone downloads only what has changed
  const answer = await fetch(name, { cache: "no-cache", signal: AbortSignal.timeout(30000) });
  if (!answer.ok) throw new Error(name);
  const text = await answer.text(),
    all = JSON.parse(text);
  try {
    await (await caches.open(BOX)).put(name, new Response(text));
  } catch {
    // a private window keeps nothing
  }
  return all;
}
async function kept(name) {
  const old = await caches.match(name, { cacheName: BOX });
  if (!old) throw new Error(name);
  return old.json();
}
const late = fetched(NOW),
  early = Promise.race([after(WAIT), late.catch(() => {})]).then(() => kept(NOW)),
  first = Promise.any([late, early]);
async function load(name) {
  const part = { "matches.json": "matches", "about.json": "about" }[name];
  if (part) return news.over(await first)[part];
  const x = await fetched(name).catch(() => kept(name));
  return name === "results.json" ? news.results(x) : x;
}

// Puts new data on the screen, but not under the fingers of somebody who is typing. true: there were some
function take(x) {
  app.offline = false;
  if (x.about.made_at <= app.about.made_at) return stamp();
  if (busy()) document.addEventListener("focusout", () => setTimeout(take, 300, x), { once: true });
  else {
    const { matches, about } = news.over(x);
    renew([matches, about]);
    again();
    app.tell(`Są nowe dane, z ${clock(x.about.made_at)}.`);
  }
  return true;
}
function lost() {
  app.offline = true;
  if (app.about) stamp();
}
async function ask(aloud = false) {
  if (!app.about) return location.reload(); // nothing has come so far
  const now = news.round(aloud);
  try {
    if (!take(await fetched(NOW)) && aloud)
      app.tell((await now) ? "Kursy i składy są z tej chwili." : "Masz najnowsze dane.");
  } catch {
    lost();
    if (aloud) app.tell(`Nie ma internetu. Zostają dane z ${clock(app.about.made_at)}.`);
  }
}

// ---- its own files: a new version waits for a moment when nobody is busy ----
const began = Date.now();
let files = null;
function change(worker) {
  const go = () => !busy() && document.body.dataset.screen !== "wczytaj" && worker.postMessage("go");
  if (Date.now() - began < 10000) go();
  document.addEventListener("visibilitychange", () => document.hidden && go());
}
async function register() {
  const workers = navigator.serviceWorker,
    had = workers.controller; // null: the first visit, there is nothing to change
  if (had) workers.addEventListener("controllerchange", () => location.reload(), { once: true });
  files = await workers.register("sw.js", { updateViaCache: "none" });
  if (had && files.waiting) change(files.waiting);
  files.addEventListener("updatefound", () => {
    const w = files.installing;
    w.addEventListener("statechange", () => had && w.state === "installed" && change(w));
  });
}
if (navigator.serviceWorker) register().catch(console.warn); // works without it, but not without the internet

// ---- the icon on the home screen ----
const STEPS = apple
  ? [
      "Stuknij <b>Udostępnij</b>, kwadrat ze strzałką w górę. W nowszym Safari jest pod trzema kropkami przy adresie strony.",
      "Wybierz <b>Do ekranu początkowego</b>, a potem <b>Dodaj</b>.",
    ]
  : ["Otwórz menu przeglądarki.", "Wybierz <b>Zainstaluj</b> albo <b>Dodaj do ekranu głównego</b>."];
const hint = closing =>
  card(
    "Ikona na ekranie telefonu",
    `<p>Model otworzy się wtedy na całym ekranie, jak aplikacja, i zadziała też bez internetu.</p><ol class="steps">${STEPS.map(s => `<li>${s}</li>`).join("")}</ol>`,
    `<p class="muted small">Aplikacja ma osobną pamięć. ${purse.coupons.length ? "Zapisane tu kupony przeniesie „Kopia zapasowa”." : "Dodaj ikonę, zanim zapiszesz pierwszy kupon."}</p>`,
    closing ? `<div class="buttons">${button("", "Nie teraz", "", { app: "later" })}</div>` : "",
  );
if (!installed)
  $("#view").addEventListener("drawn", () => {
    const at = document.body.dataset.screen;
    if (at === "wiecej") $("#view").insertAdjacentHTML("beforeend", hint(false));
    if (at === "mecze" && !st.noIcon) $("#view").insertAdjacentHTML("afterbegin", hint(true));
  });

document.addEventListener("click", e => {
  if (e.target.closest?.("#stamp")) ask(true);
  if (e.target.closest?.("[data-app=later]")) {
    st.noIcon = true;
    keep();
    app.draw();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  ask();
  files?.update().catch(() => {});
});
addEventListener("online", () => ask());
setInterval(() => document.hidden || ask(), 10 * 60000);
setInterval(() => {
  if (document.hidden || !app.about) return;
  news.round(); // asks only for what is due
  if (minutes(app.clock(), app.now) >= 10) app.refresh(); // on a screen left open the matches that have begun go
}, 60000);

await begin(load);
if (app.about) news.round();
late.then(take, lost);
if (installed) navigator.storage?.persist?.(); // the coupons are nowhere else
