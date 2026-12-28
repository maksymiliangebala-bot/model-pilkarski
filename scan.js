/** The text of a screenshot, read on this device: the picture is sent nowhere.
 *
 * scan(file, { base, tell }) -> { width, height, chunks: [{ text, x0, y0, x1, y1 }], tone(x0, y0, x1, y1) }
 * A chunk is a piece of a line without wide gaps. tone counts red and green pixels, the colours in which bookmakers mark
 * what was lost and won. Tesseract (Apache License 2.0, see ocr/README.md) does the reading in a worker; its files are
 * loaded with the first picture. */

const TILE = 12; // the colour around a pixel is the most frequent one in 5 x 5 tiles of so many pixels
const REACH = 2;
const FAINT = 18; // colours that differ by less are the same
const WEAK = 70; // text that differs from its surroundings by less stays faint
const LONG = 30; // pixels of one colour in a row that are no letter any more, but the ground next to a card or a label
const MOST = 14e6; // pixels of an enlarged picture; phones run out of memory with more
const SMALL = 29; // height of words in pixels below which the picture is enlarged and read again
const WANTED = 36;
const GAP = 1.1; // a wider gap between words, in heights of the line, starts a new chunk
const FILES = { core: "ocr/core.js", words: "ocr/pol.txt" };
const SIZE = 5.2e6; // bytes of both files

const WORKER = `
let api, core;
onmessage = async ({ data }) => {
  try {
    if (data.core) {
      importScripts(data.core);
      core = await TesseractCore({ TesseractProgress: (p) => postMessage({ progress: p }), printErr() {}, print() {} });
      core.FS.writeFile("pol.traineddata", data.words);
      api = new core.TessBaseAPI();
      if (api.Init(null, "pol", 1) === -1) throw Error("the language data cannot be used");
      api.SetVariable("tessedit_pageseg_mode", "11"); // text anywhere on the picture
      postMessage({ done: true });
    } else {
      core.FS.writeFile("/input", data.image);
      if (api.SetImageFile(1, 0) === 1) throw Error("the picture cannot be used");
      api.Recognize(null);
      postMessage({ done: JSON.parse(api.GetJSONText(0)).blocks });
    }
  } catch (error) {
    postMessage({ error: String(error) });
  }
};`;

let started = null;

function engine(base, tell) {
  started ??= start(base, tell).catch((error) => {
    started = null; // the next picture tries again
    throw error;
  });
  return started;
}

async function start(base, tell) {
  let got = 0;
  const load = async (name) => {
    const answer = await fetch(base + name);
    if (!answer.ok) throw Error(`${name}: ${answer.status}`);
    const parts = [];
    for (const reader = answer.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      if (done) return new Blob(parts, { type: "text/javascript" });
      parts.push(value);
      tell("load", Math.min(1, (got += value.length) / SIZE));
    }
  };
  const [core, words] = await Promise.all([load(FILES.core), load(FILES.words).then((x) => x.text())]);
  const worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" })));
  const ask = (message, move, progress = () => {}) =>
    new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Error(data.error));
        else if (data.done) resolve(data.done);
        else progress(data.progress / 100);
      };
      worker.onerror = (e) => reject(Error(e.message));
      worker.postMessage(message, move);
    });
  const data = Uint8Array.from(atob(words), (c) => c.charCodeAt(0));
  await ask({ core: URL.createObjectURL(core), words: data }, [data.buffer]);
  return (image, progress) => ask({ image }, [image.buffer], progress);
}

/** The most frequent colour around every tile, 16 levels per channel. */
function surroundings(rgba, w, h) {
  const across = Math.ceil(w / TILE);
  const down = Math.ceil(h / TILE);
  const count = new Int32Array(4096);
  const lists = [];
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const seen = [];
      for (let y = j * TILE; y < Math.min(h, (j + 1) * TILE); y++)
        for (let x = i * TILE, k = 4 * (y * w + x); x < Math.min(w, (i + 1) * TILE); x++, k += 4) {
          const key = ((rgba[k] >> 4) << 8) | ((rgba[k + 1] >> 4) << 4) | (rgba[k + 2] >> 4);
          if (!count[key]++) seen.push(key);
        }
      lists.push(seen.flatMap((key) => [key, count[key]]));
      for (const key of seen) count[key] = 0;
    }
  const mode = new Int32Array(across * down);
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const seen = [];
      let best = 0;
      for (let b = Math.max(0, j - REACH); b <= Math.min(down - 1, j + REACH); b++)
        for (let a = Math.max(0, i - REACH); a <= Math.min(across - 1, i + REACH); a++) {
          const list = lists[b * across + a];
          for (let k = 0; k < list.length; k += 2) {
            if (!count[list[k]]) seen.push(list[k]);
            if ((count[list[k]] += list[k + 1]) > best) [best, mode[j * across + i]] = [count[list[k]], list[k]];
          }
        }
      for (const key of seen) count[key] = 0;
    }
  return { mode, across, down };
}

/** Dark text on white, whatever the colours of the screen: how far every pixel is from the colours around it. */
function ink(rgba, w, h) {
  const { mode, across, down } = surroundings(rgba, w, h);
  const far = new Uint8Array(w * h);
  const top = new Uint8Array(across * down);
  const near = (i, j, step) => {
    const out = [];
    for (let b = Math.max(0, j - step); b <= Math.min(down - 1, j + step); b++)
      for (let a = Math.max(0, i - step); a <= Math.min(across - 1, i + step); a++) out.push(b * across + a);
    return out;
  };
  const from = (k, [r, g, b]) =>
    Math.max(Math.abs(rgba[k] - r), Math.abs(rgba[k + 1] - g), Math.abs(rgba[k + 2] - b));
  const run = new Uint16Array(w); // how long the colour of a neighbouring tile has lasted in this row
  for (let j = 0; j < down; j++) {
    const grounds = [];
    for (let i = 0; i < across; i++) {
      const [own, ...others] = [...new Set([j * across + i, ...near(i, j, 1)].map((t) => mode[t]))].map(
        (k) => [k >> 8, (k >> 4) & 15, k & 15].map((c) => 16 * c + 8),
      );
      grounds.push([own, others]);
    }
    for (let y = j * TILE; y < Math.min(h, (j + 1) * TILE); y++) {
      for (let x = 0, k = 4 * y * w; x < w; x++, k += 4) {
        const [own, others] = grounds[(x / TILE) | 0];
        far[y * w + x] = from(k, own);
        run[x] = others.some((c) => from(k, c) <= FAINT) ? (x ? run[x - 1] : 0) + 1 : 0;
      }
      for (let x = w - 1; x >= 0; x--)
        if (run[x] < LONG) x -= Math.max(0, run[x] - 1);
        else for (const to = x - run[x]; x > to + 1; x--) far[y * w + x] = 0;
      for (let x = 0; x < w; x++) {
        const t = j * across + ((x / TILE) | 0);
        if (far[y * w + x] > top[t]) top[t] = far[y * w + x];
      }
    }
  }
  const head = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`);
  const out = new Uint8Array(head.length + w * h).fill(255);
  out.set(head);
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const full = Math.max(WEAK, ...near(i, j, 2).map((t) => top[t])) - FAINT;
      for (let y = j * TILE; y < Math.min(h, (j + 1) * TILE); y++)
        for (let x = i * TILE; x < Math.min(w, (i + 1) * TILE); x++) {
          const d = far[y * w + x] - FAINT;
          if (d > 0) out[head.length + y * w + x] = 255 - Math.min(255, (255 * d) / full);
        }
    }
  return out;
}

function tones(rgba, w, h) {
  const clamp = (v, most) => Math.max(0, Math.min(most, Math.round(v)));
  return (x0, y0, x1, y1) => {
    const out = { red: 0, green: 0 };
    for (let y = clamp(y0, h); y < clamp(y1, h); y++)
      for (let x = clamp(x0, w), k = 4 * (y * w + x); x < clamp(x1, w); x++, k += 4) {
        const [r, g, b] = [rgba[k], rgba[k + 1], rgba[k + 2]];
        const wide = Math.max(r, g, b) - Math.min(r, g, b);
        if (wide < 60) continue;
        if (r > g && r > b && Math.abs(g - b) < 0.35 * wide) out.red++;
        else if (g > r && g > b && b - r < 0.75 * wide && r - b < 0.5 * wide) out.green++;
      }
    return out;
  };
}

/** Pieces of lines without wide gaps, from top to bottom. */
function pieces(blocks) {
  const words = blocks
    .flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)))
    .map((x) => ({ text: x.text.trim(), sure: x.confidence, ...x.bbox }))
    .filter((x) => x.text && (x.sure > 25 || /\d|\p{L}{2}/u.test(x.text)))
    .sort((a, b) => a.x0 - b.x0);
  const tall = median(words.filter((x) => /[\p{L}\d]{3}/u.test(x.text)).map((x) => x.y1 - x.y0));
  const out = [];
  for (const { sure, ...x } of words) {
    const [middle, height] = [(x.y0 + x.y1) / 2, x.y1 - x.y0];
    if (height < 0.4 * tall && !/^[-–—•·.,:+]+$/.test(x.text)) continue; // a dotted line is not text
    const to = out.findLast((c) => {
      const high = Math.max(height, c.y1 - c.y0);
      const row = Math.abs(middle - (c.y0 + c.y1) / 2) < 0.4 * high;
      return row && x.x0 - c.x1 < GAP * high && x.x0 - c.x1 > -0.4 * high;
    });
    if (to) Object.assign(to, { text: `${to.text} ${x.text}`, x1: x.x1, y0: Math.min(to.y0, x.y0), y1: Math.max(to.y1, x.y1) });
    else out.push(x);
  }
  return out.filter((c) => /[\p{L}\d]/u.test(c.text)).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1);
}

const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];

export async function scan(file, { base = "", tell = () => {} } = {}) {
  let picture;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw Error("Nie umiem otworzyć tego pliku. Wybierz zrzut ekranu (PNG albo JPG).");
  }
  const { width, height } = picture;
  const largest = Math.sqrt(MOST / (width * height));
  let ask;
  try {
    ask = await engine(base, tell);
  } catch (error) {
    throw Error("Czytnik zrzutów się nie wczytał. Sprawdź internet i spróbuj jeszcze raz albo wklej tekst kuponu.", {
      cause: error,
    });
  }
  const read = async (scale) => {
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const c = canvas.getContext("2d", { willReadFrequently: true });
    c.imageSmoothingQuality = "high";
    c.fillStyle = "#fff"; // under pictures with see-through parts
    c.fillRect(0, 0, w, h);
    c.drawImage(picture, 0, 0, w, h);
    const { data } = c.getImageData(0, 0, w, h);
    canvas.width = 0; // gives the memory back at once
    const blocks = await ask(ink(data, w, h), (p) => tell("read", p));
    return { width: w, height: h, chunks: pieces(blocks), tone: tones(data, w, h), scale };
  };
  let page = await read(Math.min(1, largest));
  const tall = median(page.chunks.filter((x) => /[\p{L}\d]{3}/u.test(x.text)).map((x) => x.y1 - x.y0));
  const more = Math.min(largest, (page.scale * WANTED) / (tall || WANTED));
  if (tall < SMALL && more > 1.2 * page.scale) page = await read(more);
  picture.close();
  return page;
}
