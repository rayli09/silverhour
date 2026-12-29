"""Compares every film with real scans of it, and writes the corrections that films/fit.py applies.

    git clone https://github.com/waitblock/wikimedia-commons-fp-set
    python3 films/match.py spectral_film_lut Fixer wikimedia-commons-fp-set/images

films/scans.json says how scans on Wikimedia Commons measure: the middle of all scans of a film averaged with the middle of
its photographers, so one person's scanner doesn't decide. films/measure.js took the numbers. The scans show other
subjects than our photos, so only the difference between scans and ordinary digital photos counts, and it counts for less
when few people took the scans. Our side is the difference between the same digital photos with and without the film.
"""
import json, pathlib, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageFile
from scipy.optimize import least_squares
ImageFile.LOAD_TRUNCATED_IMAGES = True; Image.MAX_IMAGE_PIXELS = None
HERE = pathlib.Path(__file__).parent; sys.path.insert(0, str(HERE)); PHOTOS = pathlib.Path(sys.argv[3]); sys.argv[3] = '/dev/null'
import fit
SCANS = json.loads((HERE / 'scans.json').read_text()); NAMES = SCANS['stats']
M1 = np.array([[.41222146, .53633255, .051445995], [.2119035, .6806995, .10739696], [.08830246, .28171885, .6299787]])
M2 = np.array([[.21045426, .7936178, -.004072047], [1.9779985, -2.4285922, .4505937], [.025904037, .78277177, -.80867577]])

def small(path):
    im = Image.open(path); w, h = im.size; k = 110 / min(w, h); im.draft('RGB', (int(w * k * 3), int(h * k * 3))); im = im.convert('RGB')
    w, h = im.size; im = im.crop((w // 20, h // 20, w - w // 20, h - h // 20)); k = 100 / min(im.size)
    return np.asarray(im.resize((round(im.size[0] * k), round(im.size[1] * k)), Image.LANCZOS), np.float32) / 255
def lch(s):
    L, a, b = (np.cbrt(np.clip(fit.lin(s), 0, None) @ M1.T) @ M2.T).T; return L, a, b, np.hypot(a, b), np.degrees(np.arctan2(b, a)) % 360
def subjects(s):
    """Which parts of the digital photo are sky, leaves and strong reds. The film is measured on the same parts."""
    n = len(s); L, _, _, C, H = lch(s); up = np.arange(n) < n / 2
    m = dict(sky=up & (H > 200) & (H < 285) & (C > .03) & (L > .45), leaf=(H > 95) & (H < 165) & (C > .03) & (L > .2) & (L < .75), red=(H > 10) & (H < 45) & (C > .12))
    return {k: v if v.sum() >= n * dict(sky=.05, leaf=.05, red=.004)[k] else None for k, v in m.items()}
def measure(s, parts):
    L, a, b, C, H = lch(s); o = [np.percentile(L, p) for p in (1, 5, 25, 50, 75, 95, 99)]
    lo, hi = np.percentile(L, [3, 97])
    for m in ((L <= lo) & (C < .1), (L >= hi) & (L < .985) & (C < .07), (C < .05) & (L > .4) & (L < .7)): o += [a[m].mean(), b[m].mean()] if m.sum() > len(s) * .005 else [np.nan] * 2
    o += [C.mean(), np.percentile(C, 90)]
    for k, order in (('sky', 'hCL'), ('leaf', 'LCh'), ('red', 'hCL')):
        m = parts[k]; v = dict(L=L, C=C, h=H); o += [np.nan] * 3 if m is None else [np.degrees(np.arctan2(np.median(b[m]), np.median(a[m]))) % 360 if q == 'h' else np.median(v[q][m]) for q in order]
    return np.array(o)
def through(table, s):
    n = len(table); x = np.clip(s, 0, 1) * (n - 1); i = np.minimum(x.astype(int), n - 2); f = x - i; o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): o = o + (np.abs(1 - a - f[:, 0]) * np.abs(1 - b - f[:, 1]) * np.abs(1 - c - f[:, 2]))[:, None] * table[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c]
    return o
AX = np.linspace(0, 1, 17); GRID = fit.scene(fit.lin(np.stack(np.meshgrid(AX, AX, AX, indexing='ij'), -1).reshape(-1, 3)))
def shown(name, fix):
    c = fit.matched(name, fix)(GRID); y = np.clip(c @ [.2126, .7152, .0722], 0, 1)[:, None]
    with np.errstate(all='ignore'): k = np.minimum(1, np.minimum(np.where(c > 1, (1 - y) / (c - y), 1).min(1), np.where(c < 0, y / (y - c), 1).min(1)))
    return fit.scr(np.clip(y + (c - y) * k[:, None], 0, 1)).reshape(17, 17, 17, 3)
def ours(name, fix, photos):
    """How the film changes the photos, in the middle of them."""
    t = shown(name, fix); return t, np.nanmedian([measure(through(t, s), parts) - before for s, parts, before in photos], 0)
# How much a difference in each number matters. Zero: it depends on the subject too much to use.
CARE = dict(L1=.03, L5=.025, L25=.03, L50=.03, L75=.03, L95=.015, L99=.012, sa=.004, sb=.004, ha=.003, hb=.004, ma=.004, mb=.006, C=.006, C90=.012, skyh=8, skyC=.015, leafC=.01, leafh=6, redh=3, redC=.015)
def wanted(name):
    people = SCANS['films'][name][1]; v = lambda r: np.array([np.nan if x is None else x for x in r[2:]], float)
    return (v(SCANS['films'][name]) - v(SCANS['digital'])) * people / (people + 6)
def match(job):
    name, photos = job; goal = wanted(name); care = np.array([1 / CARE[k] if k in CARE else 0 for k in NAMES]); use = np.isfinite(goal) & (care > 0)
    mono = fit.FILMS[name][0].__class__.__name__ == 'Silver'
    if mono: use &= np.array([k[0] == 'L' for k in NAMES])
    # Corrections stay small unless the scans insist.
    room = np.array([.06] * 6 + [.1] * 3 + [.04] * 3 + [.04, .025, .05]); free = np.arange(12, 15) if mono else np.arange(15)
    def full(x): p = np.zeros(15); p[free] = x * room[free]; return p
    def miss(x):
        t, got = ours(name, full(x), photos); d = np.where(use, (got - np.nan_to_num(goal)) * care, 0); d = np.nan_to_num(d)
        grey = t[8, 8, 8]; return np.concatenate([d, x * .7, [(grey.mean() - .485) / .02], (grey - grey.mean()) / .02])
    r = least_squares(miss, np.zeros(len(free)), diff_step=.15, bounds=(-2.5, 2.5), max_nfev=9, loss='soft_l1')
    before, after = (ours(name, f, photos)[1] for f in (np.zeros(15), full(r.x)))
    e = lambda got: np.sqrt(np.nanmean(((got - goal) * care)[use] ** 2)); w = lambda v: ' '.join('%6.1f' % (x if k[-1] == 'h' else x * 1000 if k[-1] in 'ab' else x * 100) if u else '     -' for x, k, u in zip(v, NAMES, use))
    print('%s: off by %.2f, now %.2f\n  scans  %s\n  before %s\n  after  %s' % (name, e(before), e(after), w(goal), w(before), w(after)), flush=True)
    return name, [round(float(v), 4) for v in full(r.x)]
if __name__ == '__main__':
    with Pool() as pool:
        photos = []
        for s in pool.map(small, sorted(PHOTOS.glob('*.jpg'))):
            s = s.reshape(-1, 3)[::3]
            if lch(s)[3].mean() > .015: p = subjects(s); photos.append((s, p, measure(s, p)))
        print(' ' * 8, ' '.join('%6s' % n for n in NAMES))
        done = dict(pool.imap_unordered(match, [(n, photos) for n in SCANS['films']]))
    fit.MATCHED.write_text('{\n' + ',\n'.join('  "%s": %s' % (n, json.dumps(done[n])) for n in fit.FILMS if n in done) + '\n}\n')
