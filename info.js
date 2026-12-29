// What stands under "Więcej": how to read the chances, do they come true, and what the program collects.
import { rhythm } from "./matches.js";
import { app } from "./state.js";
import { card, esc } from "./ui.js";
import { clock, dayShort, HELPLINE } from "./words.js";

const LINKS = [
  ["#jak-czytac", "Jak czytać szanse", "co znaczy procent, kurs i „opłaca się”"],
  ["#wyniki", "Czy to działa?", "ile typów naprawdę weszło i czy da się zarobić"],
  ["#na-zywo", "Na żywo", "kiedy i skąd przyszły składy, sędziowie i kursy"],
  ["#kopia", "Kopia zapasowa", "przenieś kupony i budżet na inne urządzenie"],
];
export const morePage = () => ({
  lead: "<h2>Więcej</h2>",
  body:
    `<div class="card links">${LINKS.map(([to, t, s]) => `<a href="${to}"><b>${t}</b><span class="muted">${s}</span></a>`).join("")}</div>` +
    card(
      "Graj z głową",
      `<p>${esc(HELPLINE)}</p><p class="muted">Program tylko liczy: nie stawia zakładów i nie łączy się z bukmacherem. Gra jest dla pełnoletnich i tylko u legalnych bukmacherów.</p>`,
    ),
});
const back = (title, text = "") =>
  `<a class="back" href="#wiecej">Więcej</a><h2>${title}</h2>${text ? `<p>${text}</p>` : ""}`;

const ANSWERS = [
  [
    "Co znaczy procent?",
    "Szansa 60% znaczy, że z 10 takich typów wchodzi około 6, a 4 nie. Nawet typ na 90% raz na dziesięć razy nie wejdzie.",
  ],
  [
    "Co znaczy „opłaca się od kursu”?",
    "To najniższy kurs, przy którym po podatku 12% zostaje średnio co najmniej 3 zł z każdych 100 zł, także gdy szansa jest trochę niższa, niż myślimy. Przy niższym na dłuższą metę się traci, nawet gdy typ często wchodzi.",
  ],
  [
    "Dlaczego długi kupon wchodzi tak rzadko?",
    "Bo szanse się mnożą. Cztery typy po 70% z różnych meczów to razem tylko 24%.",
  ],
  [
    "Kilka typów z jednego meczu",
    "Program liczy je razem: gol napastnika i wygrana jego drużyny często idą w parze, więc wspólna szansa jest większa niż sam iloczyn. Bukmacher wie to samo i daje za taki kupon niższy kurs.",
  ],
  [
    "Strzały i gole zawodników",
    "Szansa zawodnika dotyczy meczu, w którym zagra od pierwszej minuty. To szacunek z jego poprzednich meczów i siły obu drużyn; czy takie typy wygrywają z kursami bukmacherów, nie da się sprawdzić, bo dawnych kursów na zawodników nie ma.",
  ],
  [
    "Co znaczy „na niby”?",
    "Kupon zapisany bez pieniędzy. Rozlicza się tak samo, ale nie liczy się do budżetu. Dobry sposób, żeby sprawdzić siebie, zanim postawisz złotówkę.",
  ],
  [
    "Dlaczego często widać „Dziś nic nie graj”?",
    "Bo bukmacher zna szanse równie dobrze, a do tego bierze marżę i podatek. Program mówi „nic nie graj”, gdy żaden znany kurs nie daje zysku, zamiast wciskać kupon na siłę.",
  ],
];
export const readingPage = () => ({
  lead: back("Jak czytać szanse"),
  body: `<div class="cols">${ANSWERS.map(([q, a]) => card(q, `<p>${a}</p>`)).join("")}</div>`,
});

const asks = () =>
  `O kursy, składy i wyniki meczów z Twoich kuponów pyta też ESPN, wprost z telefonu, gdy jest otwarta. ${app.live ? `Ostatnia odpowiedź: ${clock(app.live)}.` : "Na razie bez odpowiedzi."}`;
export function livePage() {
  const { live, made_at, hours } = app.about,
    who = app.phone
      ? `Nowe dane aplikacja pobiera sama, gdy tylko są gotowe. ${asks()}`
      : hours
        ? `Program sprawdza źródła ${rhythm()}. Nową wersję strony zatwierdza jej właściciel.`
        : "Ta strona sama niczego nie zbiera, robi to program na komputerze.";
  return {
    lead: back("Na żywo", `Tak wyglądało zbieranie w ${dayShort(made_at)} o ${clock(made_at)}. ${who}`),
    body: `${live.collector}${card("Składy i sędziowie", live.collected)}<div class="cols">${card("Ostatnie nowości", live.events)}${card("Źródła", live.feeds)}</div>`,
  };
}

let quality = null; // two parts, written by the program
export const forget = () => (quality = null);
export function qualityPage() {
  const lead = back("Czy to działa?");
  if (quality) return { lead, body: quality };
  Promise.all(["season.json", "study.json"].map(f => app.load(f).catch(() => ""))).then(x => {
    quality = x.join("") || null;
    if (document.body.dataset.screen !== "wyniki") return;
    if (quality) app.draw();
    else
      document.querySelector("#view").innerHTML =
        "<p>Nie udało się wczytać wyników. Sprawdź internet i spróbuj jeszcze raz.</p>";
  });
  return { lead, body: "<p>Wczytuję wyniki…</p>" };
}
