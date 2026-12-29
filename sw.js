const LIST = {"files": ["./", "index.html", "page.js", "state.js", "account.js", "ui.js", "matches.js", "chat.js", "coupon.js", "mine.js", "bring.js", "info.js", "glue.js", "wish.js", "grammar.js", "compose.js", "engine.js", "builder.js", "slip.js", "wallet.js", "words.js", "scan.js", "read.js", "app.js", "news.js", "app.css", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-condensed-latin-ext-600-normal.woff2", "fonts/barlow-condensed-latin-ext-700-normal.woff2", "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-500-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "fonts/barlow-latin-700-normal.woff2", "fonts/barlow-latin-ext-400-normal.woff2", "fonts/barlow-latin-ext-500-normal.woff2", "fonts/barlow-latin-ext-600-normal.woff2", "fonts/barlow-latin-ext-700-normal.woff2", "fonts/fonts.css"], "version": "model-files-116a4fa6ea2b", "reader": ["ocr/core.js", "ocr/pol.txt", "ocr/LICENSE.txt"], "readerVersion": "model-reader-20e4cf9762cc"};
// Keeps the files of the app on the phone, so that it opens at once and also without the internet. phone.py writes the
// line above: LIST with their names. The data are not among them: app.js looks after those.
const { files, version, reader, readerVersion } = LIST; // reader: big files that read screenshots, kept once they were needed
const names = new Set([...files, ...reader].map(f => new URL(f, location.href).pathname));

self.addEventListener("install", e =>
  e.waitUntil(caches.open(version).then(c => c.addAll(files.map(f => new Request(f, { cache: "reload" }))))),
);
self.addEventListener("message", e => e.data === "go" && self.skipWaiting()); // app.js knows a good moment
async function tidy() {
  const old = k => /^model-(files|reader)-/.test(k) && k !== version && k !== readerVersion;
  await Promise.all((await caches.keys()).filter(old).map(k => caches.delete(k)));
  await self.clients.claim();
}
self.addEventListener("activate", e => e.waitUntil(tidy()));

async function given(request) {
  const had = await caches.match(request, { ignoreSearch: true });
  if (had) return had;
  const answer = await fetch(request);
  if (answer.ok) await (await caches.open(readerVersion)).put(request, answer.clone());
  return answer;
}
self.addEventListener("fetch", e => {
  const { method, url } = e.request;
  if (method === "GET" && names.has(new URL(url).pathname)) e.respondWith(given(e.request));
});
