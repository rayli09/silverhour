"""Fits every film to published measurements and writes core/src/stocks.blood.

    pip install numpy scipy colour-science
    git clone https://github.com/JanLohse/spectral_film_lut
    git clone https://github.com/AllastorV/Fixer
    python3 films/fit.py spectral_film_lut Fixer core/src/stocks.blood

Both projects read the curves off the makers' data sheets. This only takes their numbers; none of their code runs.
What a data sheet cannot say (how strongly the layers hold each other back, how hard a lab prints) starts from the values
in FILMS. films/match.py then compares the result with real scans and writes the small corrections in films/matched.json.
"""
import ast, copy, json, pathlib, sys, warnings
import numpy as np, colour
from scipy.optimize import nnls, lsq_linear, least_squares
from scipy.interpolate import PchipInterpolator
warnings.filterwarnings('ignore')
SFL, FIXER, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]

def measurements():
    """Every film in spectral_film_lut, read as plain data."""
    out = {}
    for f in sorted((SFL / 'src/spectral_film_lut/data').glob('*/*.py')):
        tree = ast.parse(f.read_text())
        named = {n.targets[0].id: n.value for n in tree.body if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) and isinstance(n.value, ast.Dict)}
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and getattr(node.func, 'id', '') == 'FilmData':
                d = out[f.stem] = {}
                for k in node.keywords:
                    try:
                        v = k.value   # a few films keep a curve for each speed: `curve[800]`
                        d[k.arg] = ast.literal_eval(named[v.value.id])[ast.literal_eval(v.slice)] if isinstance(v, ast.Subscript) else ast.literal_eval(v)
                    except ValueError: pass   # worked out in code there; not needed here
    return out
F = measurements()
SRC = SFL / 'src/spectral_film_lut/core/densiometry.py'
ST = {}
for n in ast.parse(open(SRC).read()).body:
    if isinstance(n, ast.Assign) and getattr(n.targets[0], 'id', '') in ('STATUS_A', 'STATUS_M') and isinstance(n.value, ast.List): ST[n.targets[0].id] = ast.literal_eval(n.value)
W = np.arange(380, 731, 5.)
num = lambda d: tuple(np.array(sorted((float(k), float(v)) for k, v in d.items())).T)
def on(d, tail=None):
    x, y = num(d); v = np.interp(W, x, y)
    if tail == 'log':   # sensitivities fall off beyond the chart
        lo, hi = W < x[0], W > x[-1]
        v[lo] = y[0] - (x[0] - W[lo]) * .03; v[hi] = y[-1] - (W[hi] - x[-1]) * .05
    if tail == 'dye':
        lo, hi = W < x[0], W > x[-1]
        v[lo] = y[0] * np.exp(-((x[0] - W[lo]) / 45) ** 2); v[hi] = y[-1] * np.exp(-((W[hi] - x[-1]) / 45) ** 2)
    return v
def status(m):
    s = np.stack([10 ** on(c, 'log') for c in ST[m]]); return s / s.sum(1, keepdims=True)
A_, M_ = status('STATUS_A'), status('STATUS_M')
cm = colour.MSDS_CMFS['CIE 1931 2 Degree Standard Observer'].copy().align(colour.SpectralShape(380, 730, 5)).values
ill = lambda n: colour.SDS_ILLUMINANTS[n].copy().align(colour.SpectralShape(380, 730, 5)).values
D65, D55, D50 = ill('D65'), ill('D55'), ill('D50')
A = ill('A')
XYZ2 = np.array([[3.2404542, -1.5371385, -.4985314], [-.969266, 1.8760108, .041556], [.0556434, -.2040259, 1.0572252]])
WP = np.array([.95047, 1, 1.08883])
BR = np.array([[.8951, .2664, -.1614], [-.7502, 1.7135, .0367], [.0389, -.0685, 1.0296]])
def view(light):
    """Weights that turn light passed at each wavelength into linear sRGB, white-adapted."""
    w = cm * light[:, None]; w = w / w[:, 1].sum(); white = w.sum(0)
    cat = np.linalg.inv(BR) @ np.diag((BR @ WP) / (BR @ white)) @ BR
    return w @ cat.T @ XYZ2.T
V65, V50 = view(D65), view(D50)
SH = colour.SpectralShape(380, 730, 5)
def patches():
    R = []
    for k in colour.SDS_COLOURCHECKERS:
        try: R += [sd.copy().align(SH).values for sd in colour.SDS_COLOURCHECKERS[k].values()]
        except Exception: pass
    R = np.array(R); R = R[(R.min(1) >= 0) & (R.max(1) <= 1.05)]
    rng = np.random.default_rng(1); mix = [R]
    for _ in range(2):
        i = rng.integers(0, len(R), (400, 2)); t = rng.random((400, 1)); mix.append(R[i[:, 0]] * t + R[i[:, 1]] * (1 - t))
    return np.vstack(mix)
R = patches()
RGB = R @ V65
ok = RGB.min(1) > .002; Rk, RGBk = R[ok], RGB[ok]
def sense(sens, light=D55):
    """How much of linear red, green and blue each layer takes in; grey stays grey."""
    out = []
    for s in sens:
        e = Rk @ (s * light) / (s * light).sum()
        w = 1 / (e + .02)
        X = np.vstack([RGBk * w[:, None], [[300.] * 3]]); y = np.append(e * w, 300)
        out.append(lsq_linear(X, y, (-.12, 1.2)).x)
    m = np.array(out); return m / m.sum(1, keepdims=True)
sens_of = lambda d: np.stack([10 ** on(c, 'log') for c in d['log_sensitivity']])
REF = F['kodak_5207']['spectral_density']
def split(d):
    """Finds the three dyes of a negative from its neutral curve, starting from dyes that were published."""
    t = on(d['d_ref_sd']) - on(d['d_min_sd']); m = (W >= 420) & (W <= 690)
    raw = [num(c) for c in REF]
    mk = lambda s: np.stack([np.interp((W - o) / 1, x, y, left=y[0] * .7, right=0) for (x, y), o in zip(raw, s)])
    def res(s):
        D = mk(s); a, r = nnls(D[:, m].T, t[m]); return D[:, m].T @ a - t[m]
    s = min((least_squares(res, x0, bounds=(-30, 30), diff_step=.05) for x0 in ([0, 0, 0], [10, -5, 0], [-10, 5, 5])), key=lambda r: r.cost).x
    D = mk(s); a, _ = nnls(D[:, m].T, t[m]); return D * a[:, None]
def curves(d, lo=None):
    c = []
    for s in d['sensiometric_curve']:
        x, y = num(s); b = d.get('exposure_base') or 10
        if b != 10: x = x * np.log10(b)
        x, i = np.unique(x, return_index=True); c.append((x, y[i]))
    return c
def dyes(d):
    if d.get('spectral_density') and d['density_measure'] == 'status_a' or d.get('spectral_density'):
        D = np.stack([on(c, 'dye') for c in d['spectral_density']])
        if d['density_measure'] == 'status_a':   # papers print the base into each dye
            D = np.clip(D - np.minimum(D.min(1, keepdims=True), .3), 0, None)
        return D
    return split(d)
def layers(d, mask, status_):
    """Density curves as amounts of dye. `mask` is how far coloured couplers cancel the dyes' side absorptions."""
    D = dyes(d); X = status_ @ D.T; D = D / np.diag(X)[:, None]; X = status_ @ D.T
    Xm = X * (1 - mask) + np.eye(3) * mask
    c = curves(d); lo = min(x[0] for x, _ in c); hi = max(x[-1] for x, _ in c); g = np.linspace(lo, hi, 256)
    Y = []
    for x, y in c:
        f = PchipInterpolator(x, y); v = f(np.clip(g, x[0], x[-1])); Y.append(v)
    Y = np.array(Y); base = Y.min(1); amt = np.linalg.inv(Xm) @ (Y - base[:, None])
    return g, amt, D, base, X
def at(g, amt, x):
    """Curves at log exposures `x` (n,3), running on straight past the ends, easing off."""
    out = np.empty_like(x)
    for i in range(3 if amt.shape[0] == 3 else 1):
        a = amt[i]; out[:, i] = np.interp(x[:, i], g, a)
        k = (a[-1] - a[-9]) / (g[-1] - g[-9])
        if k > .15: over = np.clip(x[:, i] - g[-1], 0, None); out[:, i] += k * .8 * (1 - np.exp(-over / .8))
    return out
lin = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
scr = lambda v: np.where(v <= .0031308, np.clip(v, 0, None) * 12.92, 1.055 * np.clip(v, 1e-9, None) ** (1 / 2.4) - .055)
def scene(l, mid=.8, up=.2):
    """A finished photo back to about the light the camera saw: contrast was added and the highlights were rolled in."""
    x = np.log2(np.clip(l, 2e-5, None) / .19); h = np.clip(x, 0, None)
    return .18 * 2 ** (x * mid + up * h * h)
def inter(k):
    """Each layer holds the two others back by `k`. Rows add up to 1, so grey stays grey."""
    return np.eye(3) * (1 + 3 * k) - k * np.ones((3, 3))
MID = .19
class Negative:
    def __init__(s, film, paper, mask=.7, k=.05, ev=.5, light=D55, bal=(0, 0, 0), con=1.0, mid=MID):
        f, p = F[film], F[paper]
        s.S = sense(sens_of(f), light); s.g, s.a, D, base, _ = layers(f, mask, M_)
        s.K = inter(k); s.con = con
        s.ref = np.log10(12.5 / f['iso']) - np.log10(1.0) + ev * .301
        ps = sens_of(p); lamp = A * 1.0
        Dm = on(f['d_min_sd']); q = ps * lamp * 10 ** -Dm; q /= q.sum(1, keepdims=True)
        # The paper's three layers see the negative's dyes; the mask cancels most of the side absorptions here too.
        P = q @ D.T; s.P = P * (1 - mask) + np.diag(np.diag(P)) * mask
        s.pg, s.pa, s.PD, pb, _ = layers(p, 0, A_)
        grey = at(s.g, s.a, np.full((1, 3), s.ref)) @ s.P.T
        # Finds the paper exposure that prints grey as grey.
        t = np.log10(np.array([mid] * 3))
        r = least_squares(lambda h: np.log10(np.clip(s.paper(h[None]), 1e-5, 1))[0] - t, [np.median(s.pg)] * 3, x_scale=.1)
        s.off = r.x + con * grey[0] + np.array(bal)
    def paper(s, h):
        T = 10 ** -(at(s.pg, s.pa, h) @ s.PD); return T @ V50
    def neg(s, l):
        e = np.clip(l @ s.S.T, 1e-5, None); x = np.log10(e / .18); return at(s.g, s.a, x @ s.K.T + s.ref)
    def __call__(s, l): return s.paper(s.off - s.con * (s.neg(l) @ s.P.T - 0))
class Slide:
    def __init__(s, film, k=.05, ev=0, light=D55, mid=MID, con=1.0, neutral=.5):
        f = F[film]; s.S = sense(sens_of(f), light); s.K = inter(k); s.g, s.a, s.D, b, _ = layers(f, 0, A_); s.con = con
        lum = np.array([.2126, .7152, .0722])
        g = np.linspace(s.g[0], s.g[-1], 400); y = s.show(np.repeat(g[:, None], 3, 1)) @ lum
        o = np.argsort(y); s.ref = np.full(3, np.interp(mid * 2 ** ev, y[o], g[o]))
        r = least_squares(lambda h: np.log10(np.clip(s.show(h[None]), 1e-5, 1))[0] - np.log10(mid * 2 ** ev), s.ref, x_scale=.1).x
        s.ref = s.ref * (1 - neutral) + r * neutral
    def show(s, h): return 10 ** -(at(s.g, s.a, h) @ s.D) @ V50
    def __call__(s, l):
        e = np.clip(l @ s.S.T, 1e-5, None); return s.show(np.log10(e / .18) * s.con @ s.K.T + s.ref)
# --- the second source, brought into the same shape
def fx(id): return json.loads((FIXER / f'bake/data/stocks/{id}.json').read_text())
pair = lambda a, b: dict(zip(a, b))
e = fx('kodak-ektachrome-e100'); ch = e['sensitometry']['channels']; ss = e['spectral_sensitivity']['channels']; dd = e['dye_density']['curves']
F['kodak_e100'] = dict(iso=100, density_measure='status_a', rms=8,
    log_sensitivity=[pair(ss[c]['wavelength'], ss[c]['value']) for c in 'rgb'],
    sensiometric_curve=[pair(ch[c]['x'], ch[c]['density']) for c in 'rgb'],
    spectral_density=[pair(dd[c]['wavelength'], dd[c]['value']) for c in ('cyan', 'magenta', 'yellow')])
class Silver:
    """Black and white: one layer, printed on Multigrade paper."""
    def __init__(s, sens, curve, grade='2', ev=.4, tone=(1, 1, 1), con=1.0, mid=MID, light=D55):
        s.S = np.repeat(sense([sens], light), 3, 0); s.K = np.eye(3); s.con = con; s.P = np.eye(3)
        x, y = curve; g = np.linspace(x[0], x[-1], 256); a = PchipInterpolator(x, y)(g); a = a - a.min(); s.g, s.a = g, np.repeat(a[None], 3, 0)
        # Speed point: density .1 above fog sits 1 log below middle grey in ISO terms.
        s.ref = np.interp(.1, a, g) + 1.0 + ev * .301
        p = fx('ilford-multigrade-iv-rc')['grades'][grade]; px, i = np.unique(p['x'], return_index=True); pd = np.array(p['density'])[i]; pd = np.maximum.accumulate(pd - pd.min())
        s.pg = np.linspace(px[0], px[-1], 256); s.pa = np.repeat(np.interp(s.pg, px, pd)[None], 3, 0)
        # Silver is grey at every wavelength; a paper's tone leans it a little.
        t = np.exp(-.5 * ((W - np.array([[640], [540], [440]])) / 45) ** 2); t = t / t.sum(0); s.PD = t * np.array(tone)[:, None]
        mid_ = at(s.g, s.a, np.full((1, 3), s.ref))[0]
        o = np.interp(-np.log10(mid), s.pa[0], s.pg); s.off = o + con * mid_
    paper = Negative.paper; neg = Negative.neg; __call__ = lambda s, l: s.paper(s.off - s.con * s.neg(l))
def bwcurve(id): c = fx(id)['sensitometry']['channels']['k']; x, i = np.unique(c['x'], return_index=True); return x, np.array(c['density'])[i]
def hp5sens():
    c = fx('ilford-hp5plus')['spectral_sensitivity']['channels']['k']; v = np.interp(W, c['wavelength'], c['value'], left=0, right=0)
    return np.clip(v, 0, None) / A * A.mean()      # the chart was made under tungsten light
class Sensor:
    """An early digital camera. It has no film to measure: this is set by eye after photos from pocket cameras of about 2003.
    A small CCD saw few stops, so skies run out to white and shadows close, and the camera made colours loud."""
    V = np.zeros((len(W), 3))
    def __init__(s):
        s.S = np.array([[1.09, -.07, -.02], [-.03, .94, .09], [-.03, .03, 1.0]]); s.K = inter(.11); s.con = 1.0; s.ref = np.zeros(3)
        s.g = np.linspace(-3.5, 1.5, 256); stops = s.g / .30103
        up, low = np.clip(stops, 0, None), np.clip(-stops, 0, None)
        level = .485 + np.where(stops > 0, .52 * (1 - np.exp(-(up / 1.55) ** 1.25)) * 1.03, -.485 * (1 - np.exp(-(low / 2.35) ** 1.15)))
        # Darks keep some blue, whites lean a little cool.
        cast = np.array([[-.004], [.0], [.012]]) * np.clip(1 - level, 0, 1) ** 2 + np.array([[-.012], [.002], [.006]]) * np.clip(level, 0, 1) ** 2 * np.clip(6 * (1.0 - level), 0, 1)
        s.a = -np.log10(np.clip(lin(np.clip(level + cast, 0, 1)), 3e-4, 1)); s.D = np.stack([W >= 590, (W >= 490) & (W < 590), W < 490]) * 1.0
    def show(s, h): return 10 ** -(at(s.g, s.a, h) @ s.D) @ s.V
    __call__ = lambda s, l: s.show(np.log10(np.clip(l @ s.S.T, 1e-5, None) / .18) @ s.K.T)
for i, band in enumerate((W >= 590, (W >= 490) & (W < 590), W < 490)): Sensor.V[band, i] = 1 / band.sum()
GREY = np.linspace(-9, 5.5, 160)          # stops around middle grey
def balance(f, q, tint=None, tone=None):
    """What a lab does: brings the greys back towards neutral. `q` is how far; the rest is the film's own cast.
    `tint(level)` adds a wanted lean, in density, for a print level 0..1. `tone(level)` answers the level it should have."""
    neg = isinstance(f, (Negative, Silver))
    pg = f.pg if neg else f.g; pa = (f.pa if neg else f.a).copy(); D = f.PD if neg else f.D
    l = .18 * 2. ** np.repeat(GREY[:, None], 3, 1)
    h = f.off - f.con * (f.neg(l) @ f.P.T) if neg else np.log10(l / .18) * f.con + f.ref
    a = at(pg, pa, h); rgb = 10 ** -(a @ D) @ V50; Y = rgb @ [.2126, .7152, .0722]
    want = np.clip(Y if tone is None else lin(tone(scr(np.clip(Y, 0, 1)))), 1e-4, None)[:, None] * np.ones(3)
    cast = np.log10(np.clip(rgb, 1e-5, None)) - np.log10(np.clip(Y, 1e-4, None)[:, None])
    want = want * 10 ** (cast * (1 - q))
    if tint is not None: want = want * 10 ** -np.array([tint(v) for v in scr(np.clip(Y, 0, 1))])
    b = a.copy()
    for _ in range(12):     # Newton on dye amounts
        r = np.log10(np.clip(10 ** -(b @ D) @ V50, 1e-5, None)) - np.log10(want)
        J = np.stack([(np.log10(np.clip(10 ** -((b + .01 * np.eye(3)[i]) @ D) @ V50, 1e-5, None)) - np.log10(want) - r) / .01 for i in range(3)], -1)
        b = b - np.clip(np.linalg.solve(J + 1e-6 * np.eye(3), r[..., None])[..., 0], -.3, .3)
    d = np.clip(b, 0, None) - a
    for i in range(3):
        o = np.argsort(h[:, i]); x, u = np.unique(h[o, i], return_index=True)
        pa[i] += np.interp(pg, x, d[o, i][u]); pa[i] = np.clip(pa[i], 0, None)
        pa[i] = np.maximum.accumulate(pa[i]) if pa[i][-1] > pa[i][0] else np.maximum.accumulate(pa[i][::-1])[::-1]
    if neg: f.pa = pa
    else: f.a = pa
    return f
def lean(sh=(0, 0, 0), hi=(0, 0, 0)):
    sh, hi = np.array(sh), np.array(hi); return lambda v: sh * (1 - v) ** 2 + hi * v ** 2

# --- the films
N, K, FU = Negative, 'kodak_supra_endura', 'fuji_ca_super_c'
T = 10 ** on(F['kodak_trix_400']['log_sensitivity'][0], 'log')
# For each: the model, how far the lab brings its greys to neutral, and a lean.
FILMS = {
 'gold-200':      (N('kodak_gold_200', K, k=.08, con=.81), .45, lean((-.01, 0, .01), (-.012, 0, .05))),
 'ultramax-400':  (N('kodak_ultramax_400', K, k=.1, con=.84), .6, lean((0, 0, 0), (-.004, 0, .012))),
 'portra-400':    (N('kodak_portra_400', 'kodak_portra_endura', k=.05, ev=.9, con=.8), .8, lean((0, 0, 0), (-.006, 0, .02))),
 'ektar-100':     (N('kodak_ektar_100', K, k=.13, ev=.3, con=.82), .7),
 'ektachrome':    (Slide('kodak_e100', k=.08, con=.95), .6),
 'kodachrome-64': (Slide('kodachrome_64', k=.09, con=.98), .6, lean((-.01, 0, 0), (-.004, 0, .012))),
 'vision-500t':   (N('kodak_5219', 'kodak_portra_endura', k=.08, light=A, con=.93), .8, lean((.12, 0, -.03), (-.02, 0, .03))),
 'tri-x-400':     (Silver(T, bwcurve('kodak-trix400'), '3', con=1.12), 0),
 'pro-400h':      (N('fuji_pro_400h', FU, k=.06, ev=1.0, con=.96, mid=.225), .85, lean((.03, 0, -.012), (.006, -.006, 0))),
 'superia-400':   (N('fuji_superia_xtra_400', FU, k=.11, con=.94, mid=.205), .7, lean((0, -.012, 0), (0, -.01, .006))),
 'velvia-50':     (Slide('fuji_velvia_50', k=.2, con=1.0), .6, lean((-.01, .01, -.01))),
 'provia-100f':   (Slide('fuji_provia_100f', k=.09, con=.94), .6),
 'hp5-plus':      (Silver(hp5sens(), bwcurve('ilford-hp5plus'), '2', con=.95), 0),
 'instax':        (Slide('fuji_instax_color', k=.03, con=.78, mid=.205), .5, lean((.03, 0, -.04), (0, 0, .02))),
 'fp-100c':       (Slide('fuji_fp100c', k=.05, con=.88), .5),
 'max-800':       (N('kodak_portra_800', K, k=.1, ev=.2, con=.98), .55, lean((-.02, -.012, .012), (-.012, 0, .035))),
 'ccd':           (Sensor(), 0),
}

MATCHED = pathlib.Path(__file__).with_name('matched.json')
def bump(v, at, wide): return np.exp(-((v - at) / wide) ** 2) * np.clip(v * 12, 0, 1) * np.clip((1 - v) * 12, 0, 1)
def matched(name, fix=None):
    """A film with its corrections from real scans: how its layers see colour, its leans, and its shadows, middle and lights."""
    model, q, *lean_ = FILMS[name]; f = copy.deepcopy(model)
    if isinstance(f, Sensor): return f
    lean_ = lean_[0] if lean_ else lean()
    if fix is None: fix = json.loads(MATCHED.read_text()).get(name, [0] * 15)
    c, sh, hi, (low, mid, high) = np.split(np.array(fix, float), [6, 9, 12]); M = np.zeros((3, 3)); M[~np.eye(3, dtype=bool)] = c; M -= np.diag(M.sum(1))
    f.S = f.S + M
    # Greys keep their order: a tone may not turn back.
    tone = lambda v: np.interp(v, LEVELS, np.maximum.accumulate(np.clip(LEVELS + low * bump(LEVELS, .2, .15) + mid * bump(LEVELS, .5, .2) + high * bump(LEVELS, .85, .18), 0, 1)))
    return balance(f, q, lambda v: lean_(v) + sh * (1 - v) ** 2 + hi * v ** 2, tone)
LEVELS = np.linspace(0, 1, 257)

# --- what the core needs of each
N_, L16 = 40, np.arange(400, 701, 20.)
# How grainy each film is. The data sheets' granularity made prints far smoother than real scans (a scanner sees the
# clumps sharper than the 48 micron hole they are measured through, and Kodak and Ilford publish another number or none). So
# these are set until a grey patch has the grain of the smoother scans of that film: see films/measure.js. FP-100C and Instax
# have too few scans and are estimates.
GRAIN = {'gold-200': 18, 'ultramax-400': 14.4, 'portra-400': 10.4, 'ektar-100': 7.6, 'ektachrome': 14, 'kodachrome-64': 21.6, 'vision-500t': 11.5, 'tri-x-400': 27, 'pro-400h': 14.5, 'superia-400': 13.3, 'velvia-50': 22, 'provia-100f': 14, 'hp5-plus': 18, 'instax': 7.2, 'fp-100c': 7.8, 'max-800': 23, 'ccd': 9}
axis = np.concatenate([[0], np.geomspace(1e-4, 4.4763, 21)]); CUBE = scene(np.stack(np.meshgrid(axis, axis, axis, indexing='ij'), -1).reshape(-1, 3))
def pack(f):
    neg = isinstance(f, (Negative, Silver)); e = np.log10(np.clip(CUBE @ f.S.T, 1e-5, None) / .18)
    x = e @ f.K.T; out = dict(sense=f.S, neg=neg)
    if neg:
        out['couple'] = f.K; r = np.linspace(max(x.min(), -4.5), min(x.max(), 3.2), N_)
        a = at(f.g, f.a, np.repeat(r[:, None], 3, 1) + f.ref); a0 = a.min(0)
        out['exposed'] = (r[0], r[1] - r[0], (a - a0).T); out['printing'] = f.con * f.P; out['aim'] = f.off - f.con * f.P @ a0
        n = np.stack([np.interp(x[:, i], r, a[:, i] - a0[i]) for i in range(3)], -1); h = out['aim'] - n @ out['printing'].T; pg, pa, D = f.pg, f.pa, f.PD
    else:
        out['couple'] = f.con * f.K; h = e @ out['couple'].T; pg, pa, D = f.g, f.a, f.D
        out['printing'], out['aim'] = np.zeros((3, 3)), np.zeros(3); 
    lo, hi = h.min(), h.max()
    sh = np.zeros(3) if neg else f.ref
    lo = max(lo, (pg[0] - sh).min() - .02); hi = min(hi, (pg[-1] - sh).max() + .02)
    r = np.linspace(lo, hi, N_); a = np.stack([np.interp(r + sh[i], pg, pa[i]) for i in range(3)], -1)
    out['paper'] = (r[0], r[1] - r[0], a.T)
    d = np.stack([np.interp(h[:, i], r, a[:, i]) for i in range(3)], -1)
    d = np.vstack([d, np.zeros((40, 3)), np.repeat(np.linspace(0, d.max(), 200)[:, None], 3, 1)])
    D16 = np.stack([np.interp(L16, W, q) for q in D]); true = 10 ** -(d @ D) @ getattr(f, 'V', V50); T = 10 ** -(d @ D16)
    w = 1 / (np.abs(true).max(1) + .01)
    out['weights'] = np.linalg.lstsq(np.vstack([T * w[:, None], np.eye(16) * .02]), np.vstack([true * w[:, None], np.zeros((16, 3))]), rcond=None)[0].T
    out['dyes'] = D16; return out
def run(o, l):
    e = np.log10(np.clip(scene(l) @ o['sense'].T, 1e-5, None) / .18) @ o['couple'].T
    pick = lambda c, x: np.stack([np.interp(x[:, i], c[0] + c[1] * np.arange(N_), c[2][i]) for i in range(3)], -1)
    h = o['aim'] - pick(o['exposed'], e) @ o['printing'].T if o['neg'] else e
    return 10 ** -(pick(o['paper'], h) @ o['dyes']) @ o['weights'].T
if __name__ == '__main__':
    P = {}; ax = np.linspace(0, 1, 9); g = lin(np.stack(np.meshgrid(ax, ax, ax), -1).reshape(-1, 3))
    for n in FILMS:
        f = matched(n); P[n] = o = pack(f); a, b = (scr(np.clip(v, 0, 1)) for v in (f(scene(g)), run(o, g))); print(n, 'fit error mean %.4f max %.4f' % (abs(a - b).mean(), abs(a - b).max()))
    v = lambda a: '[' + ', '.join('%.4g' % x if ('.' in '%.4g' % x and 'e' not in '%.4g' % x) else '%.4f' % x for x in a) + ']'
    m = lambda a: '[' + ', '.join(v(r) for r in a) + ']'
    out = ['/// What each film was measured to do. Written by films/fit.py from published measurements; do not edit by hand.', '/// NOTICES.md says where the numbers come from.', 'namespace silverhour', '']
    C = lambda c: 'Curve { from: %.4f, step: %.5f, density: %s }' % (c[0], c[1], m(c[2]))
    for n, o in P.items():
        neg = '.Some(Negative { layers: %s, printing: %s, aim: %s })' % (C(o['exposed']), m(o['printing']), v(o['aim'])) if o['neg'] else '.None'
        out += ['pub const %s: Stock = Stock {' % n.upper().replace('-', '_'), '    sense: ' + m(o['sense']), '    couple: ' + m(o['couple']), '    negative: ' + neg, '    dye: ' + C(o['paper']), '    dyes: ' + m(o['dyes']), '    seen: ' + m(o['weights']), '    grain: %.4f' % (GRAIN[n] / 1000), '    mono: ' + ('true' if n in ('tri-x-400', 'hp5-plus') else 'false'), '}', '']
    open(OUT, 'w').write('\n'.join(out))
