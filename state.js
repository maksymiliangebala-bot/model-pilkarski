// What all screens share: the data of the program, and what the reader has chosen, typed and saved. Whatever the reader
// types stays in this browser; the owner of the page has it on their account, too (account.js).
import { empty } from "./wallet.js";

const KEYS = { choices: "betmodel-demo-1", wallet: "betmodel-wallet-1" };
export const app = {
  about: null, // settings, and what the program did when the data were made
  raw: [], // the matches of the program
  board: [], // and those that have not begun, judged at the time `now`
  now: null,
  kept: true, // does this browser keep anything?
  load: null, // name of a data file -> its contents
  phone: false, // is this the app for the phone? (phone/app.js)
  offline: false, // without the internet it shows the data of an earlier visit
  live: null, // when the phone itself last got prices and line-ups from their source (phone/news.js)
  home: "w tej przeglądarce", // where coupons and money are kept
  account: "", // are they on the account of the reader? "wait", "on", "late", "none"; "": there is no such thing here
  note() {}, // hears of every change (account.js)
  draw() {}, // draws the screen again (page.js)
  refresh() {}, // the same with the clock of now, and not while somebody is typing
  tell() {}, // shows a short message
};
const NO_SLIP = { picks: {}, odds: {}, total: "", stake: "", real: false };
export const st = {
  typed: [], // prices of single picks: { match_id, pick, odds, bookmaker, tax, at, market }
  draft: {}, // what stands in the price form of a match
  day: "near",
  league: "",
  look: "all",
  wish: { odds: "4–7", risk: "balanced", value: "3", group: "all", day: "near" },
  slip: NO_SLIP, // the coupon being put together
  book: "",
  tax: "standard",
  tab: "goals",
  deed: "goals_1",
  mine: "all",
};
export const purse = empty(); // saved coupons and money (wallet.js)

const read = key => {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
};
// true: there was something to remember
export function recall(choices = read(KEYS.choices), wallet = read(KEYS.wallet)) {
  Object.assign(st, choices);
  st.slip = { ...NO_SLIP, ...st.slip };
  Object.assign(purse, wallet);
  return Object.keys(choices).length > 0;
}
// auto: the program has changed something by itself
export function keep(auto = false) {
  app.note(auto);
  try {
    localStorage.setItem(KEYS.choices, JSON.stringify(st));
    localStorage.setItem(KEYS.wallet, JSON.stringify(purse));
    app.kept = true;
  } catch {
    app.kept = false;
  }
}
// Other picks on the coupon; the price of the whole coupon is another one then
export function setPicks(picks, odds = {}, total = "") {
  st.slip = { ...st.slip, picks, odds, total };
  keep();
}
// The wallet as another tab of this page has just left it
export const elsewhere = event => event.key === KEYS.wallet && (Object.assign(purse, empty(), read(KEYS.wallet)), true);
