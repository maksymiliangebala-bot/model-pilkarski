// Pieces of a screen, as in cards.py. Whatever comes from data or from the reader goes through esc().
import { playerPick } from "./builder.js";
import { app, st } from "./state.js";
import { fixed, legName, legPicks, moment, number, often, percent, pickName } from "./words.js";

export const esc = s =>
  String(s ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
export const amount = text => {
  // "12,50 zł" -> 12.5, "" -> null, anything else that is no number -> NaN
  const x = String(text ?? "")
    .replace(/\s|zł|pln/gi, "")
    .replace(",", ".");
  return !x ? null : /^-?\d+(\.\d+)?$/.test(x) ? +x : NaN;
};

const ICONS = {
  ball: '<circle cx="12" cy="12" r="9"/><path d="m12 7.6 4.1 3-1.6 4.8h-5L7.9 10.6zM12 3v4.6M20.5 9.2l-4.4 1.4M17.3 19.3l-2.8-3.9M6.7 19.3l2.8-3.9M3.5 9.2l4.4 1.4"/>',
  ticket: '<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM15 6v2M15 11v2M15 16v2"/>',
  saved: '<path d="M8 3h11v15l-3-2-3 2-2.5-1.7M5 6h8v15l-4-3-4 3z"/>',
  wallet: '<path d="M4 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zl11-4v4M16 14h.1"/>',
  more: '<path d="M5 12h.1M12 12h.1M19 12h.1"/>',
  camera: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/>',
  text: '<path d="M5 4h14v16H5zM8.5 9h7M8.5 12.5h7M8.5 16h4"/>',
  pen: '<path d="m4 20 1-4L16.5 4.5l3 3L8 19z"/>',
};
export const icon = name => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

export const card = (h, ...x) => `<div class="card">${h ? `<h3>${esc(h)}</h3>` : ""}${x.join("")}</div>`;
export const chip = (t, kind = "") => `<span class="chip ${kind}">${esc(t)}</span>`;
export const warn = t => `<p class="warned">${chip("! uwaga", "warn")} ${esc(t)}</p>`;
export const note = t => `<p class="small muted">${t}</p>`;
export const two = (a, b) => `${esc(a)}<br><span class="small muted">${esc(b)}</span>`;
export const tiles = list =>
  `<div class="tiles">${list.map(([v, k]) => `<div class="tile"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join("")}</div>`;
export const table = (head, rows, text = []) => {
  const cls = i => (text.includes(i) ? " class=text" : "");
  return `<div class="scroll"><table><thead><tr>${head.map((h, i) => `<th${cls(i)}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${cls(i)}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
};
export const more = (t, ...x) => `<details><summary>${esc(t)}</summary>${x.join("")}</details>`;
export const fold = (t, ...x) => `<details class="fold"><summary>${esc(t)}</summary>${x.join("")}</details>`;
export const empty = (heading, text, link = "") =>
  `<div class="card none"><h3>${esc(heading)}</h3><p>${esc(text)}</p>${link}</div>`;

// ---- controls. data-do names what a click does, data-in what typing does, data-ch what a choice does ----
export const button = (name, text, kind = "", data = {}) =>
  `<button type="button" class="${kind}" data-do="${name}"${Object.entries(data)
    .map(([k, v]) => ` ${k === "label" ? "aria-label" : "data-" + k}="${esc(v)}"`)
    .join("")}>${text}</button>`;
export const choice = (id, items, now, kind = "") =>
  `<div class="choice ${kind}" role="group" id="${id}">${items.map(([v, t]) => `<button type="button" data-do="choose" data-of="${id}" data-v="${esc(v)}" aria-pressed="${v === now}">${esc(t)}</button>`).join("")}</div>`;
export const field = (id, label, value, rest = "", hint = "") =>
  `<div class="field"><label for="${id}">${esc(label)}</label><input id="${id}" value="${esc(value)}" autocomplete="off" ${rest}>${hint ? `<span class="hint">${esc(hint)}</span>` : ""}</div>`;
export const options = (items, now) =>
  items.map(([v, t]) => `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(t)}</option>`).join("");
export const select = (id, label, items, now, rest = "") =>
  `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}" ${rest}>${options(items, now)}</select></div>`;
export const check = (id, label, on, rest = "") =>
  `<label class="check"><input type="checkbox" id="${id}"${on ? " checked" : ""} ${rest}> ${esc(label)}</label>`;
const BOOKS = "STS,Superbet,Fortuna,Betclic,forBET,LV BET,Betfan,Totalbet,eToto,Fuksiarz,PZBuk,ComeOn,GoBet".split(",");
export const books = `<datalist id="books">${BOOKS.map(b => `<option value="${b}">`).join("")}</datalist>`;

// ---- matches and picks ----
export const title = m => `${m.home} – ${m.away}`;
export const address = id => "#mecz-" + id.toLowerCase().replace(/[^a-z0-9]+/g, "-");
export const onSlip = (id, pick) => Boolean(st.slip.picks[id]?.includes(pick));
// Every chance of a match is a button that puts the pick on the coupon and takes it off again
export function pickButton(m, pick, label, p, kind = "o", small = "") {
  const full = `${pickName(pick, m.home, m.away, playerPick(pick) ? { [playerPick(pick)[2]]: label } : {})}: ${percent(p)}`;
  return `<button type="button" class="${kind}" style="--p:${fixed(100 * p, 0)}%" data-do="pick" data-m="${esc(m.match_id)}" data-p="${esc(pick)}" aria-pressed="${onSlip(m.match_id, pick)}" aria-label="${esc(full)}"><i>${esc(label)}${small ? `<small>${esc(small)}</small>` : ""}</i><b>${percent(p)}</b></button>`;
}
export function trio(m, names = false) {
  const c = m.chances,
    best = ["1", "X", "2"].reduce((a, b) => (c[b].p > c[a].p ? b : a));
  const label = { 1: m.home, X: "remis", 2: m.away };
  return `<div class="trio${names ? " names" : ""}">${["1", "X", "2"].map(k => pickButton(m, k, names ? label[k] : k, c[k].p, k === best ? "o top" : "o")).join("")}</div>`;
}

const MARKS = { won: ["✓", "won"], lost: ["✗", "lost"], void: ["↺", ""], part: ["½", ""], check: ["?", ""] };
const TOLD = { won: "wszedł", lost: "nie wszedł", void: "zwrot", part: "wszedł częściowo", check: "sprawdź" };
// The matches of a coupon with their picks. drop: can a pick be taken off here?
export const legs = (c, drop = false) =>
  c.legs
    .map(x => {
      const here = x.match_id && app.board.some(m => m.match_id === x.match_id),
        name = here ? `<a href="${address(x.match_id)}"><u>${esc(legName(x))}</u></a>` : esc(legName(x));
      const about = [
        x.kickoff && moment(x.kickoff),
        x.win != null && `szansa ${percent(x.win)}`,
        x.odds && `kurs ${number(x.odds)}`,
        x.near && `kurs ok. ${number(x.near)}`, // an estimate (compose.js)
      ].filter(Boolean);
      const lines = legPicks(x).map(([text, state], k) => {
        const [sign, kind] = MARKS[state] || [];
        return `<li><b>${sign ? `<span class="mark ${kind}" title="${TOLD[state]}">${sign}</span>` : ""}${esc(text)}</b>${drop ? button("pick", "✕", "off", { m: x.match_id, p: x.picks[k], label: `Usuń: ${text}` }) : ""}</li>`;
      });
      return `<div class="leg"><span class="who">${name}${about.length ? ", " + esc(about.join(" · ")) : ""}</span>${lines.length ? `<ul>${lines.join("")}</ul>` : ""}</div>`;
    })
    .join("");
export const ticket = (top, middle, bottom) =>
  `<div class="ticket"><div class="top">${top}</div>${middle}<div class="perf"></div>${bottom}</div>`;
export const fairOdds = p => (p > 0.001 ? number(1 / p) : "ponad 1000");
export const oftenLine = p =>
  /^\d/.test(often(p)) ? `${often(p)} takich kuponów wchodzi` : `Taki kupon wchodzi ${often(p)}`;
