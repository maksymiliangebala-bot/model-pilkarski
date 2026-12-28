// Coupons and money on the reader's own Claude account. The page stands in a frame of claude.ai, and Safari empties the
// memory of such a frame when it is closed: what is saved on an iPhone would be gone. So the owner's coupons also go to
// the database of the page (its capabilities `db` and `user`), into a corner that nobody else can read. Nobody but the
// owner may write there. For all others, and in the app for the phone, everything stays where it is typed.
//
// Every coupon, every entry of the budget and the limit is a document { rev, data }; data: null means it was removed.
// The browser keeps its own copy. Of two versions the one with the higher rev counts, the time of the change in ms.
import { app, keep, purse, recall, st } from "./state.js";

const ANSWER = 10000, // ms; a reader who has waited that long is told
  PAUSE = 30000, // ms until something that did not work is tried again
  CALM = 1500, // ms without a tap before the choices are stored
  PAGE = 500, // documents read at once
  LISTS = { coupon: "coupons", money: "money" }, // begin of a key -> where it belongs
  LATER = ["unavailable", "resource_exhausted"]; // codes of what may work in a while
const seen = new Map(), // key -> { rev, text, id }: every piece as it was at the last look
  stored = new Map(), // key -> rev of what the account has
  waiting = new Set(); // keys of what it does not have yet
let box = null, // the corner of the reader
  sure = false, // everything there is known, so what is missing is really missing
  sending = false,
  latest = 0,
  fresh = false, // this browser remembered nothing, and nothing has been chosen since
  choices = "",
  timer = 0;

// What the program works out by itself never beats what somebody has decided on another device
const later = (rev, auto) => (auto ? rev + 1 : (latest = Math.max(Date.now(), rev + 1, latest + 1)));

// Everything that is kept, each piece under a key that is the same on every device
function pieces() {
  const all = new Map([["limit", purse]]);
  for (const c of purse.coupons) all.set((c.key ??= `coupon-${c.made_at}-${c.id}`), c);
  for (const x of purse.money) all.set((x.key ??= `money-${x.at}-${x.id}`), x);
  return all;
}
function plain(key, x) {
  if (key === "limit") return { limit: x.limit };
  const { key: _, rev, id, ...rest } = x;
  return key.startsWith("money") ? rest : { id, ...rest };
}
const looked = (key, x) => ({
  rev: x.rev,
  text: JSON.stringify(plain(key, x)),
  id: key.startsWith("coupon") ? x.id : null,
});

// Called before the browser keeps its copy: what has changed here gets its rev and goes to the account
function note(auto = false) {
  const all = pieces(),
    { gone } = purse;
  for (const [key, x] of all) {
    const was = seen.get(key),
      is = looked(key, x);
    if (was?.text === is.text && was.rev === is.rev) continue;
    // with a rev of its own it comes from another tab, which has sent it already
    const here = was ? was.rev === is.rev : is.rev === undefined || gone[key];
    if (here) {
      is.rev = x.rev = later(Math.max(is.rev ?? 0, gone[key]?.rev ?? 0), auto);
      waiting.add(key);
    }
    delete gone[key];
    seen.set(key, is);
  }
  for (const [key, was] of seen) {
    if (all.has(key)) continue;
    seen.delete(key);
    if (gone[key]) continue;
    gone[key] = { rev: later(was.rev, auto), id: was.id };
    waiting.add(key);
  }
  const text = JSON.stringify(st);
  if (text !== choices) {
    choices = text;
    fresh &&= auto;
    clearTimeout(timer);
    timer = setTimeout(() => (waiting.add("choices"), send()), CALM);
  }
  send();
}

// Two devices may have given the same number to different coupons: the later one gets the next free number
function number() {
  const when = x => (x.made_at ?? x.at) + x.key,
    before = (a, b) => (when(a) < when(b) ? -1 : 1),
    used = new Set();
  purse.last = Math.max(purse.last, 0, ...[...purse.coupons, ...Object.values(purse.gone)].map(x => x.id ?? 0));
  for (const c of [...purse.coupons].sort(before)) used.has(c.id) ? (c.id = ++purse.last) : used.add(c.id);
  purse.coupons.sort((a, b) => b.id - a.id);
  purse.money.sort(before).forEach((x, k) => (x.id = k + 1));
}

// Documents of the account that are newer than what is here
function take(docs) {
  const all = pieces(),
    { gone } = purse;
  let news = false;
  for (const doc of docs) {
    const key = doc.id,
      { rev, data, id } = structuredClone(doc.data());
    stored.set(key, rev);
    if (key === "choices") {
      if (fresh) {
        recall(data, {});
        choices = JSON.stringify(st);
        news = true;
        fresh = false;
      }
      continue;
    }
    const list = LISTS[key.split("-")[0]];
    if (rev <= (all.get(key)?.rev ?? gone[key]?.rev ?? -1)) continue;
    if (!list && key !== "limit") continue; // a later version of the page may keep more there
    news = true;
    waiting.delete(key);
    if (!list) {
      Object.assign(purse, { rev, limit: data.limit });
      continue;
    }
    purse[list] = purse[list].filter(x => x.key !== key);
    if (data) purse[list].push({ ...data, key, rev });
    if (data) delete gone[key];
    else gone[key] = { rev, id };
  }
  if (!news) return;
  seen.clear();
  for (const [key, x] of pieces()) seen.set(key, looked(key, x));
  number();
  keep(true);
  app.refresh();
}

function say(state) {
  if (state === app.account) return;
  app.account = state;
  app.home = state === "on" ? "na Twoim koncie Claude i tylko Ty je widzisz" : "w tej przeglądarce";
  document.querySelector("#home").textContent = app.home;
  if (["moje", "budzet", "kopia"].includes(document.body.dataset.screen)) app.refresh();
}

// One document after another: the account wants no two writes at the same time
async function send() {
  if (!sure || sending || !waiting.size) return;
  sending = true;
  let key = null;
  try {
    while (waiting.size) {
      [key] = waiting;
      waiting.delete(key);
      const x = pieces().get(key),
        off = purse.gone[key],
        doc =
          key === "choices"
            ? { rev: later(stored.get(key) ?? 0), data: st }
            : x
              ? { rev: x.rev, data: plain(key, x) }
              : off && { ...off, data: null };
      if (!doc) continue;
      await box.doc(key).set(JSON.parse(JSON.stringify(doc)));
      stored.set(key, doc.rev);
    }
    say("on");
  } catch (e) {
    console.warn("account:", e);
    waiting.add(key);
    sure = LATER.includes(e?.code); // anything else will not work during this visit
    say("late");
    if (sure) setTimeout(send, PAUSE * (0.5 + Math.random()));
  }
  sending = false;
}

function listen(done) {
  let stop = () => {};
  stop = box
    .orderBy("rev", "desc")
    .limit(PAGE)
    .onSnapshot(
      async snap => {
        take(snap.docs);
        if (sure || snap.metadata.fromCache) return;
        try {
          for (let page = snap; page.size === PAGE;) {
            const known = stored.size;
            page = await box.where("rev", "<=", page.docs.at(-1).data().rev).orderBy("rev", "desc").limit(PAGE).get();
            take(page.docs);
            if (stored.size === known) break;
          }
        } catch (e) {
          return failed(e);
        }
        for (const [key, x] of [...pieces(), ...Object.entries(purse.gone)])
          if (x.rev > (stored.get(key) ?? 0)) waiting.add(key);
        sure = true;
        if (waiting.size) send();
        else say("on");
        done();
      },
      e => failed(e),
    );
  function failed(e) {
    console.warn("account:", e);
    stop();
    say("late");
    if (LATER.includes(e?.code)) setTimeout(listen, PAUSE, done);
    done();
  }
}

// had: did this browser remember anything? Ends when the coupons of the account are here, or when there is no sense in
// waiting for them any longer
export async function connect(had) {
  const { claude } = globalThis;
  if (!claude?.use) return; // the app for the phone, or a copy on somebody's own computer
  purse.gone ??= {};
  if (purse.limit == null) purse.rev ??= 0; // no limit so far: nothing that could replace one of another device
  choices = JSON.stringify(st);
  fresh = !had;
  app.note = note;
  keep(true);
  say("wait");
  await new Promise(done => {
    let mine = false;
    setTimeout(() => {
      if (app.account === "wait") say(mine ? "late" : "none");
      done();
    }, ANSWER);
    (async () => {
      const [user, db] = await Promise.all(["user", "db"].map(x => claude.use(x))),
        id = db && (await user?.isOwner()) ? await user.id() : null;
      mine = Boolean(id);
      if (!mine) return (say("none"), done());
      box = db.collection(`data/users/${id}`);
      listen(done);
    })().catch(e => {
      console.warn("account:", e);
      say("none");
      done();
    });
  });
}

// What the reader of the coupons has to know about the place where they are; "" when all is well
const frail = globalThis.self !== globalThis.top && /^Apple/.test(globalThis.navigator?.vendor);
export function caution() {
  if (app.account === "late")
    return "Nie mogę się teraz połączyć z Twoim kontem Claude. Nowe zmiany są na razie tylko w tej przeglądarce.";
  if (app.account === "none" && frail)
    return "Safari kasuje pamięć tej strony po zamknięciu i zapisane tu kupony znikną. Strona jest Twoja? Zaloguj się na claude.ai i otwórz ją jeszcze raz, a trafią na Twoje konto. Nie jest? Zrób kopię zapasową w zakładce Więcej.";
  if (!app.kept && app.account !== "on")
    return "Ta przeglądarka nie pozwala zapisywać: kupony znikną po zamknięciu strony.";
  return "";
}
