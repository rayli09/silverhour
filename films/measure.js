// Measures film scans on Wikimedia Commons, for films/scans.json. Paste it into the console on commons.wikimedia.org, then:
//   await measure(['Photographs taken on Kodak Gold 200 film'])
// It answers the numbers in the order of `stats` in scans.json, after how many scans and photographers they came from,
// and the grain of flat areas. Take about 200 photos from "Taken with ..." categories of digital cameras for `digital`.
// For black and white film pass { mono: true }.
const light = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const at = (list, p) => { const s = Float32Array.from(list).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const middle = (list) => at(list.filter((v) => v != null), 0.5);

/** A picture without its outer 5%, which may be film edge, with a short side of `short`. */
async function open(url, short) {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const x = bitmap.width * 0.05 | 0, y = bitmap.height * 0.05 | 0, cw = bitmap.width - 2 * x, ch = bitmap.height - 2 * y;
  const k = Math.min(1, short / Math.min(cw, ch)), w = Math.round(cw * k), h = Math.round(ch * k);
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, x, y, cw, ch, 0, 0, w, h);
  return { d: g.getImageData(0, 0, w, h).data, w, h };
}

/** Tone and colour in Oklab: levels, the lean of shadows, lights and middle greys, then skies, leaves and reds. */
function colour({ d, w, h }) {
  const n = w * h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), C = new Float32Array(n), H = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = light[d[4 * i]], g = light[d[4 * i + 1]], b = light[d[4 * i + 2]];
    const l = Math.cbrt(0.41222146 * r + 0.53633255 * g + 0.051445995 * b), m = Math.cbrt(0.2119035 * r + 0.6806995 * g + 0.10739696 * b), s = Math.cbrt(0.08830246 * r + 0.28171885 * g + 0.6299787 * b);
    L[i] = 0.21045426 * l + 0.7936178 * m - 0.004072047 * s;
    A[i] = 1.9779985 * l - 2.4285922 * m + 0.4505937 * s;
    B[i] = 0.025904037 * l + 0.78277177 * m - 0.80867577 * s;
    C[i] = Math.hypot(A[i], B[i]);
    H[i] = (Math.atan2(B[i], A[i]) * 57.29578 + 360) % 360;
  }
  const pick = (test) => { const q = []; for (let i = 0; i < n; i++) if (test(i)) q.push(i); return q; };
  const lean = (test) => { const q = pick(test); return q.length > n * 0.005 ? [A, B].map((v) => q.reduce((s, i) => s + v[i], 0) / q.length) : [null, null]; };
  const subject = (test, least, order) => { const q = pick(test); return order.map((v) => (q.length < n * least ? null : at(q.map((i) => v[i]), 0.5))); };
  const low = at(L, 0.03), high = at(L, 0.97);
  return [
    ...[1, 5, 25, 50, 75, 95, 99].map((p) => at(L, p / 100)),
    ...lean((i) => L[i] <= low && C[i] < 0.1), ...lean((i) => L[i] >= high && L[i] < 0.985 && C[i] < 0.07), ...lean((i) => C[i] < 0.05 && L[i] > 0.4 && L[i] < 0.7),
    C.reduce((s, v) => s + v, 0) / n, at(C, 0.9),
    ...subject((i) => i < n / 2 && H[i] > 200 && H[i] < 285 && C[i] > 0.03 && L[i] > 0.45, 0.05, [H, C, L]),
    ...subject((i) => H[i] > 95 && H[i] < 165 && C[i] > 0.03 && L[i] > 0.2 && L[i] < 0.75, 0.05, [L, C, H]),
    ...subject((i) => H[i] > 10 && H[i] < 45 && C[i] > 0.12, 0.004, [H, C, L]),
  ];
}

/** The spread of brightness in 32 pixel squares that hold nothing but grain, for four ranges of brightness. */
function grain({ d, w, h }) {
  const b = 32, n = b * b, mid = (b - 1) / 2, den = n * (n - 1) / 12, edges = [0.15, 0.35, 0.55, 0.75, 0.93], found = [[], [], [], []];
  for (let y = 0; y + b <= h; y += b) for (let x = 0; x + b <= w; x += b) {
    const v = new Float32Array(n), cell = new Float32Array(16);
    let sum = 0, sx = 0, sy = 0, power = 0;
    for (let j = 0; j < b; j++) for (let i = 0; i < b; i++) {
      const p = 4 * ((y + j) * w + x + i), t = (0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]) / 255;
      v[j * b + i] = t; sum += t; sx += t * (i - mid); sy += t * (j - mid);
    }
    const mean = sum / n, k = edges.findLastIndex((e) => mean >= e);
    if (k < 0 || k > 3) continue;
    for (let j = 0; j < b; j++) for (let i = 0; i < b; i++) {
      const t = v[j * b + i] - mean - (i - mid) * sx / den - (j - mid) * sy / den;
      power += t * t; cell[(j >> 3) * 4 + (i >> 3)] += t / 64;
    }
    const spread = Math.sqrt(power / n);
    // Anything larger than grain shows up in the means of 8 pixel cells.
    if (spread >= 0.0015 && Math.sqrt(cell.reduce((s, c) => s + c * c, 0) / 16) <= 0.3 * spread) found[k].push(spread);
  }
  return found.map((q) => (q.length < 15 ? null : at(q, 0.5)));
}

async function members(category) {
  const out = [];
  let next;
  do {
    const ask = new URLSearchParams({ action: 'query', format: 'json', generator: 'categorymembers', gcmtype: 'file', gcmlimit: 50, prop: 'imageinfo', iiprop: 'url|size|user|mime', iiurlwidth: 960, gcmtitle: `Category:${category}`, ...(next && { gcmcontinue: next }) });
    const r = await (await fetch(`/w/api.php?${ask}`)).json();
    for (const page of Object.values(r.query?.pages ?? {})) if (page.imageinfo?.[0].mime === 'image/jpeg') out.push(page.imageinfo[0]);
    next = r.continue?.gcmcontinue;
  } while (next && out.length < 500);
  return out;
}

globalThis.measure = async (categories, { mono = false } = {}) => {
  const files = (await Promise.all(categories.map(members))).flat(), many = {}, people = {}, grains = [];
  const all = [];
  for (const f of files) {
    const nth = many[f.user] = (many[f.user] ?? 0) + 1;
    if (nth > 14 || all.length >= 110) continue;
    const c = colour(await open(f.thumburl, 400));
    if (mono ? c[13] >= 0.03 : c[13] <= 0.015) continue;   // a colour photo in a silver category, or the other way round
    all.push(c); (people[f.user] ??= []).push(c);
    if (nth <= 4 && grains.length < 18 && Math.min(f.width, f.height) >= 1950 && f.size > 9e5 && f.size < 2.2e7) grains.push(grain(await open(f.url, 2000)));
  }
  const each = Object.values(people);
  const stats = all[0].map((_, i) => { const a = middle(all.map((c) => c[i])), b = middle(each.map((p) => middle(p.map((c) => c[i])))); return a == null ? null : +((a + b) / 2).toFixed(3); });
  // The smoother quarter: the rest is texture that passed for grain, and noisy scanners.
  return { scan: [all.length, each.length, ...stats], grain: [0, 1, 2, 3].map((k) => at(grains.map((g) => g[k]).filter((v) => v != null), 0.25)) };
};
