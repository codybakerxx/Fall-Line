"""North Icefall: the winter country on the west side of the mountain.

A long fall of snow from the crest to a frozen bay: a glacier with icefalls,
crevasses and tunnels in the middle, forest and ski runs on its east side,
rock, couloirs and a gorge of ice on its west side.

Works on what redrock.py left in /tmp/mt and changes only the ground west of
`frostland()` in layout.py:
    python3 tools/mountain/winter.py shape | paint | plant | all
`winter.py base` takes a fresh copy of what redrock.py left. Run it once after redrock.py.
"""
import os, shutil
from redrock import *
import json, gzip
from layout import giants, field_ice, frostland, glacier, glacier_fall, winter_fall, resort_fall, RESORT, ribs, tunnels, mouths, slots, pistes, powder, yards, LEVEL, PARK, PARKOUT, LODGE, lifts, BAY, RUNS, cabins
for f in ('stage2.npz', 'maps.npz', 'ground.npy', 'fargound.npy', 'farwoods.npy', 'trees.npy', 'rocks.npy', 'treeshade.npy'):
    k = T + 'summer_' + f
    if not os.path.exists(k) or sys.argv[1:] == ['base']: shutil.copy(T + f, k)          # what the other scripts made, untouched

# Two rivers under the snow: the gorge of ice in the west, a creek through the
# forest in the east, and the melt that comes out of the glacier's mouth.
GORGES = [
    dict(name='frost', path=[(-4560, 800), (-4590, 560), (-4660, 260), (-4700, -60), (-4640, -380), (-4560, -700), (-4590, -1050), (-4690, -1380), (-4730, -1720), (-4640, -2050), (-4540, -2360), (-4540, -2700), (-4620, -3010), (-4600, -3330), (-4470, -3640), (-4390, -3920), (-4400, -4180), (-4380, -4460), (-4370, -4760)],
         half=[(800, 7), (300, 12), (-300, 18), (-900, 13), (-1500, 24), (-2100, 15), (-2700, 26), (-3300, 16), (-4000, 30), (-4400, 26)], deep=[(800, 26), (400, 90), (-300, 135), (-1200, 150), (-2200, 160), (-3000, 140), (-3700, 95), (-4200, 34)], falls=.56, step=320, wet=.7),
    dict(name='spruce', path=[(-3010, 420), (-2990, 160), (-3020, -160), (-2990, -520), (-2950, -860), (-2960, -1210), (-2990, -1560), (-2975, -1920), (-2950, -2260), (-2965, -2610), (-3030, -2940), (-3015, -3280), (-2975, -3580), (-3020, -3880), (-3125, -4120), (-3165, -4420), (-3180, -4760)],
         half=[(420, 5), (0, 8), (-900, 12), (-1900, 9), (-2900, 13), (-3700, 16), (-4300, 20)], deep=[(420, 18), (100, 46), (-900, 66), (-2000, 74), (-3000, 70), (-3700, 48), (-4200, 20)], falls=.5, step=230, wet=.45),
    dict(name='melt', path=[(-3790, -3090), (-3760, -3260), (-3700, -3460), (-3690, -3700), (-3760, -3920), (-3740, -4150), (-3690, -4400), (-3680, -4760)],
         half=[(-3090, 20), (-3300, 16), (-3700, 24), (-4200, 26)], deep=[(-3090, 8), (-3260, 46), (-3600, 64), (-3950, 44), (-4250, 16)], falls=.5, step=260, wet=.75),
]
def fall(x, z):
    """How high the open slope lies: down beside the glacier, or down the ski resort, with a few steps for the black runs."""
    k = ss(*RESORT, x); y = lerp(z, winter_fall) * (1 - k) + lerp(z, resort_fall) * k
    return y + (7 + 17 * ss(-3425, -3480, x) * ss(-3600, -3540, x)) * np.sin(z / 92. + x / 260.) * ss(-560, -760, z) * ss(-4000, -3800, z) * ss(-3610, -3560, x)
def winter_slope(x, z):
    """The slope before the ice: spurs in the west, open rolling ground in the east."""
    n1, n2 = fbm(x, z, 1150, 4, .5, 604), fbm(x, z, 310, 4, .5, 602); shore = .42 + .58 * ss(-4500, -3700, z); wild = ss(-4050, -4450, x)
    wz = z + (430 * n1 + 130 * n2 + 50 * fbm(x, z, 110, 3, .5, 616)) * shore * (.45 + .55 * ss(100, 600, np.abs(z - 950))) + 60 * wild
    wz = wz - 150 * fbm(x, z, 1700, 3, .5, 617) * np.exp(-((z + 660) / 420) ** 2) + 150 * fbm(x, z, 1500, 3, .5, 618) * np.exp(-((z + 2340) / 460) ** 2)
    h = fall(x, wz); wx = x + 130 * fbm(x, z, 640, 3, .5, 611); below, low = ss(960, 700, wz), ss(-4720, -4250, z)
    spur = fbm(wx, z * .5, 980, 4, .5, 612, True); rib = fbm(wx + 60 * n2, z * .5, 300, 4, .52, 613, True); roll = fbm(x, z, 420, 3, .5, 619)
    h = h + below * low * ((62 + 105 * wild) * (spur + .05) + (10 + 78 * wild) * rib + 30 * roll * (1 - wild)) + 14 * low * n2
    top = ss(1040, 1300, wz); return h + top * (330 * fbm(x, z, 640, 5, .54, 614, True) + 40) + 60 * fbm(x, z, 3000, 3, .5, 605) * ss(5200, 6800, -x) * low, wz
def along(P):
    """Course of a line with everything it carries, every 2 m, and how far along."""
    c = curve([(p[0], p[1], 0) for p in P], 2.0)[:, :2]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; at_ = [L[np.argmin(np.hypot(c[:, 0] - p[0], c[:, 1] - p[1]))] for p in P]
    return c, L, [np.interp(L, at_, [p[k] for p in P]) for k in range(2, len(P[0]))]
def ice_sheet(m, x, z):
    """Lay the glacier in its bed: a smooth tongue, two icefalls broken into blocks, moraines along its sides."""
    c, L, (w,) = along(glacier); d, k = cKDTree(c).query(np.stack([x.ravel(), z.ravel()], 1), workers=2); d, k = d.reshape(x.shape), k.reshape(x.shape); w = w[k]; e = d - w * (1 + .16 * fbm(x, z, 260, 3, .5, 621)); zz = z + 34 * fbm(x, z, 210, 3, .5, 622) + .00022 * d * d * (z < 900)
    y = lerp(zz, glacier_fall) + 9 * (1 - np.clip(d / w, 0, 1.2) ** 2) + 5 * fbm(x, z * .4, 120, 3, .5, 623) + 15 * fbm(x * .55, z, 240, 2, .5, 627); broken = np.exp(-((zz + 1000) / 130) ** 2) + np.exp(-((zz + 2195) / 130) ** 2)
    # Seracs: blocks that lean and stand at odds where the ice goes over a step.
    q = x / 23 + 1.4 * fbm(x, z, 70, 2, .5, 624), z / 15 + 1.2 * fbm(x, z, 60, 2, .5, 625); i, j = np.floor(q[0]), np.floor(q[1]); r = np.sin(i * 127.1 + j * 311.7) * 43758.5453; r = r - np.floor(r); u, v = np.abs(q[0] - i - .5) * 2, np.abs(q[1] - j - .5) * 2; y = y + broken * ss(20, -40, e) * ((r - .35) * 15 - 9 * ss(.62, .98, np.maximum(u, v)))
    bank = y - 3 - 9 * np.exp(-((e - 26) / 15) ** 2) * -1 - 7 * np.exp(-((e - 6) / 7) ** 2); wall = bank + 1.35 * np.maximum(e - 40, 0) + 9 * fbm(x, z, 60, 3, .5, 626) * ss(40, 90, e); floor_ = y - 6 - (.55 + 2.1 * ss(-3640, -3560, x) * ss(-2700, -1700, z)) * np.maximum(e, 0)          # the ski side hangs lower: a wall of ice and rock looks down on it
    inside = ss(8, -8, e); near_ = ss(-3300, -3110, z) * ss(1150, 900, z); g = m + (np.clip(m, floor_, wall) - m) * near_; g = g + (y - g) * inside
    return g, inside, e, broken * inside
def spine(x, z):
    """The rock ridges: how high they stand over the snow at every point. Sharp along the top, notched, steep on both sides, and they end in a prow."""
    out = np.zeros(x.shape); n1, n2 = fbm(x, z, 70, 3, .55, 671), fbm(x, z, 24, 3, .55, 672)
    for P in ribs:
        c, L, (tall, w) = along(P); j0, j1, i0, i1 = [int(np.clip(v, 0, s)) for v, s in ((np.searchsorted(z[:, 0], c[:, 1].min() - 130), z.shape[0]), (np.searchsorted(z[:, 0], c[:, 1].max() + 130), z.shape[0]), (np.searchsorted(x[0], c[:, 0].min() - 150), x.shape[1]), (np.searchsorted(x[0], c[:, 0].max() + 150), x.shape[1]))]; b = np.s_[j0:j1, i0:i1]
        if j1 - j0 < 4 or i1 - i0 < 4: continue
        # Teeth and notches along the crest, some deep enough to fly through.
        s = L / 1.; teeth = 1 + .34 * fbm(s, 0 * s, 95, 3, .6, 673 + int(-P[0][0])) + .16 * np.abs(fbm(s, 0 * s, 34, 2, .5, 674 + int(-P[0][0]))); gap = np.ones(len(s)); rng = np.random.default_rng(int(-P[0][0]) + int(P[0][1]) + 9000); at_ = rng.uniform(110, 200)
        while at_ < L[-1] - 90: gap *= 1 - rng.uniform(.35, .75) * np.exp(-((s - at_) / rng.uniform(16, 30)) ** 2); at_ += rng.uniform(130, 300)
        ends = ss(0, 70, L) * ss(0, 26, L[-1] - L); hgt = gaussian_filter1d(tall * teeth * gap, 2) * ends
        d, k = cKDTree(c).query(np.stack([(x[b] + 9 * n1[b]).ravel(), (z[b] + 9 * n2[b]).ravel()], 1)); d, k = d.reshape(x[b].shape), k.reshape(x[b].shape); t = np.clip(d / (w[k] * (1 + .22 * n1[b])), 0, 1.4); y = hgt[k] * (np.maximum(1 - t, 0) ** .92 + .10 * np.maximum(1 - t / 1.35, 0))
        out[b] = np.maximum(out[b], y * (1 + .16 * n2[b]))
    return out
def hills(x, z, rib, C):
    """Snow hills in staggered rows: a long back to climb, a steep face to drop off. None on the ski runs, over the crevasses or where a tunnel comes out."""
    out = np.zeros(x.shape); rng = np.random.default_rng(52); keep = [(cKDTree(along([(a, b, 0) for a, b in p[4]])[0]), p[2] + 30) for p in pistes] + [(cKDTree(along([(a, b, 0) for a, b in PARK['line']])[0]), PARK['half'] + 60)] + [(cKDTree([(a + u * p, b + v * q) for u in (-1, 0, 1) for v in (-1, 0, 1)]), 40) for a, b, p, q in yards] + [(cKDTree(along([(a, b, 0) for a, b in q])[0]), 16) for q in lifts] + [(cKDTree(along([q[:2] + (0,) for q in P])[0]), 40) for P in slots] + [(cKDTree(c['P']), 46) for c in C]
    for name, (end, run) in mouths.items(): c, L, _ = along(tunnels[name]); keep.append((cKDTree(c[(L if end == 0 else L[-1] - L) < run * .9]), 62))
    keep.append((cKDTree(along([(-3888, 460, 0), (-3888, 270, 0)])[0]), 45)); keep.append((cKDTree([q[:2] for q in cabins]), 30)); keep.append((cKDTree([(q[1], q[2] + e) for q in giants + field_ice if q[0] == 'wave' for e in (-60, 0, 60, 120, 180)]), 70)); made = []; g, _, (gw,) = along(glacier); G = cKDTree(g)
    row = 0
    for zz in np.arange(760, -4060, -112.):
        for xx in np.arange(-4960 + (row % 2) * 88, -2620, 176.):
            a, b = xx + rng.uniform(-26, 26), zz + rng.uniform(-22, 22); r = rng.uniform(58, 118) * (1 if a > -4250 else .8); tall, turn = rng.uniform(.36, .62), rng.uniform(-.5, .5); room = min(t.query((a, b))[0] - m for t, m in keep); room = min(room, np.hypot(a - BAY[0], b - BAY[1]) - BAY[2] - 40)
            j, i = int((b - z[0, 0]) / cell), int((a - x[0, 0]) / cell)
            if not (2 < j < z.shape[0] - 2 and 2 < i < x.shape[1] - 2) or frostland(a, b) < .9 or rib[j, i] > 14: continue
            r = min(r, room + r * .15)
            if r < 40: continue
            dg, kg = G.query((a, b)); on = dg < gw[kg] and -3130 < b < 985; made.append((a, b, r, r * tall * (1 if on else 1.1 if b > -330 else .8 if a < -3560 else .22), turn))          # in the resort only swells, or a board would never get out of the hollows
        row += 1
    for a, b, r, tall, turn in made:
        j0, j1, i0, i1 = [int(np.clip(v / cell, 0, s)) for v, s in ((b - 1.5 * r - z[0, 0], z.shape[0]), (b + 1.5 * r - z[0, 0], z.shape[0]), (a - 1.5 * r - x[0, 0], x.shape[1]), (a + 1.5 * r - x[0, 0], x.shape[1]))]; q = np.s_[j0:j1, i0:i1]; u, v = x[q] - a, z[q] - b; c, s = np.cos(turn), np.sin(turn); u, v = c * u - s * v, s * u + c * v
        f = np.maximum(1 - (u / r) ** 2 - np.where(v < 0, (v / (.80 * r)) ** 2, (v / (1.25 * r)) ** 2), 0) ** 1.8 * tall; out[q] = np.maximum(out[q], f) + .35 * np.minimum(out[q], f)
    return out * (1 - ss(2, 16, rib)) , len(made)
def gentle(y, most, step=2.):
    """The same way down with nothing steeper than `most`: hollows filled above a drop, edges cut below it, half and half."""
    up, down = y.copy(), y.copy()
    for i in range(1, len(y)): up[i] = max(up[i], up[i - 1] - most * step)
    for i in range(len(y) - 2, -1, -1): down[i] = min(down[i], down[i + 1] + most * step)
    return gaussian_filter1d((up + down) / 2, 8, mode='nearest')
def joined(y, c, L, laid, cap):
    """A run that leaves another or comes into it does so at the other's height."""
    for end, s in ((0, L), (-1, L[-1] - L)):
        for c0, y0 in laid:
            d = np.hypot(*(c0 - c[end]).T); k = int(np.argmin(d))
            if d[k] < 14: y = y + (y0[k] - y[end]) * (1 - ss(20, 220, s)); break
    # Two that run side by side for a while may not stand one over the other like steps.
    for c0, y0 in laid:
        d, k = cKDTree(c0).query(c); room = .42 * np.maximum(d - 9, 0) + .3; y = y + (np.clip(y, y0[k] - room, y0[k] + room) - y) * (1 - ss(45, 130, d))
    y = np.minimum.accumulate(gentle(y, cap)); laid.append((c, y)); return y
def terrace(h, x, z):
    """Level ground for the lodge and the ends of the lifts, banked up below and cut in above."""
    for a, b, p, q in yards:
        d = np.hypot(np.maximum(np.abs(x - a) - p, 0), np.maximum(np.abs(z - b) - q, 0)); k = 1 - ss(0, 46, d); inside = d <= 0; h = h + (h[inside].mean() - .035 * (b - z) * (d < 60) - h) * k          # with a little fall for the melt
    a, b, p, q, r = LEVEL; d = np.hypot(np.maximum(np.abs(x - a) - p, 0), np.maximum(np.abs(z - b) - q, 0)); h = h + (h[d <= 0].mean() - h) * (1 - ss(0, r, d))
    return h
def loose(h, x, z, q, most, tell=False):
    """Powder keeps its swells, but nothing in it that a board could not get out of again."""
    for name, half, P in powder:
        c, L, _ = along([(a, b, 0) for a, b in P]); y = np.minimum.accumulate(gaussian_filter1d(SAMPLE(gaussian_filter(h, 3), x, z, c), 26, mode='nearest')); y = np.minimum.accumulate(gaussian_filter1d(gentle(y, .85), 20, mode='nearest'))
        if tell: log('  %-10s %4d m, slope %.2f' % (name, L[-1], (y[0] - y[-1]) / L[-1]))
        d, k = cKDTree(c).query(q, workers=2, distance_upper_bound=half + 60); ok = np.isfinite(d); k = np.minimum(k, len(c) - 1); d = np.where(ok, d, 999.).reshape(x.shape); yy = y[k].reshape(x.shape)
        rest = 3 * np.tanh((h - gaussian_filter(h, 5)) / 5); h = h + (yy + rest - h) * (1 - ss(half * .7, half + 46, d)) * (1 - ss(0, .6, most))
    return h
def ski_runs(h, x, z):
    """Level each run across its width, so that it reads as a road of snow. The snow beside it stands higher."""
    off = np.full(x.shape, 99.); q = np.stack([x.ravel(), z.ravel()], 1); H = gaussian_filter(h, 3); most, total, level = np.zeros(x.shape), np.full(x.shape, 1e-12), np.zeros(x.shape)
    laid = []
    # The park first: a steep run-in, then one even slope to the foot.
    c, L, _ = along([(a, b, 0) for a, b in PARK['line']]); y0, y1 = SAMPLE(H, x, z, c[[0, -1]]); e = PARK['runin']; rest = (y0 - PARK['steep'] * e * .8 - y1) / (L[-1] - e); s = L; steep = lambda s: np.where(s < e * .6, PARK['steep'], PARK['steep'] + (rest - PARK['steep']) * ss(e * .6, e * 1.35, s)); y = y0 - np.r_[0, np.cumsum(steep(s[1:]) * np.diff(s))]; y = y - (y[-1] - y1) * s / L[-1]
    log('park: %d m long, slope %.2f' % (L[-1], (y[80] - y[-20]) / (L[-20] - L[80]))); park = (c, y, L); laid.append((c, y))
    runs = [(n, col, half, steep_, P) for n, col, half, steep_, P in pistes] + [('Park out', 'red', 14, .6, PARKOUT)]
    h = loose(h, x, z, q, 0 * h, True); H = gaussian_filter(h, 3)
    for name, colour, half, cap, P in [('Park', 'park', PARK['half'], 9, None)] + runs:
        if P is None: c, y, L = park; soft = 74
        else: c, L, _ = along([(a, b, 0) for a, b in P]); y = np.minimum.accumulate(gaussian_filter1d(gaussian_filter1d(SAMPLE(H, x, z, c), 18, mode='nearest'), 18, mode='nearest')); y = joined(gentle(y, cap), c, L, laid, cap); soft = 48 if colour == 'blue' else 34; g = np.gradient(y, 2); log('  %-10s %4d m down %3d, slope %.2f, steepest %.2f' % (name, L[-1], y[0] - y[-1], (y[0] - y[-1]) / L[-1], -g.min()))
        d, k = cKDTree(c).query(q, workers=2, distance_upper_bound=half + soft + 8); ok = np.isfinite(d); k = np.minimum(k, len(c) - 1); t = np.gradient(c, axis=0); side = np.sign((q[:, 0] - c[k, 0]) * t[k, 1] - (q[:, 1] - c[k, 1]) * t[k, 0]); d = np.where(ok, d, 999.).reshape(x.shape); yy = y[k].reshape(x.shape)
        k = 1 - ss(half + 3, half + soft, d); u = k * np.exp(-np.maximum(d - half * .7, 0) / 3.5); most = np.maximum(most, k); total += u; level += u * (yy - .45)          # where two meet, the nearer one decides
        s = (np.where(ok, d.ravel() * side, 99.)).reshape(x.shape) * 14 / half; off = np.where(np.abs(s) < np.abs(off), s, off)
    # The ground on either side goes up or down with a run, or every traverse would be a ditch or a dam.
    move = (level / total - h) * most; near_ = gaussian_filter(move * most, 13) / (gaussian_filter(most * most, 13) + .06); h = h + move + near_ * (1 - most) * ss(-3530, -3470, x) * ss(-2900, -2960, x)
    return loose(h, x, z, q, gaussian_filter(most, 2)), off
def SAMPLE(a, x, z, c):
    u, v = (c[:, 0] - x[0, 0]) / cell, (c[:, 1] - z[0, 0]) / cell; return cv2.remap(a.astype(np.float32), u.astype(np.float32).reshape(1, -1), v.astype(np.float32).reshape(1, -1), cv2.INTER_LINEAR)[0].astype(np.float64)
def horns(C):
    """Rock towers and ribs that stick out of the snow, most of them in the west."""
    rng = np.random.default_rng(31); out = []
    for box, n, gap, r, tall, sharp in (((-4960, -4280, -3300, 560), 46, 120, (14, 34), (45, 165), (.35, .8)), ((-5000, -4300, 560, 1000), 7, 150, (24, 44), (90, 190), (.6, .9)), ((-3170, -2760, -3300, 200), 12, 170, (11, 22), (30, 80), (.3, .7))):
        for x, z in spread(rng, n, box, gap, C, 18): a = rng.uniform(*r); out.append((x, z, a * rng.uniform(1, 2.2), a, 1.571 + rng.uniform(-.7, .7), rng.uniform(*tall), rng.uniform(*sharp)))
    g, L, (w,) = along(glacier); t = cKDTree(g); P = [cKDTree(along([(a, b, 0) for a, b in p[4]])[0]) for p in pistes]
    return [q for q in out if (lambda dk: dk[0] > w[dk[1]] + 45 + q[2])(t.query(q[:2])) and all(p.query(q[:2])[0] > 34 + q[2] for p in P)]
def shape():
    q = np.load(T + 'summer_stage2.npz'); h, far = q['h'].astype(np.float64), q['far'].astype(np.float64); w = frostland(gx, gz); i1 = N - int(np.argmax(w.max(0)[::-1] > 0)); j0, j1 = np.where(w.max(1) > 0)[0][[0, -1]]; box = np.s_[j0:j1 + 1, :i1]; x, z = gx[box], gz[box]
    old = gaussian_filter(h, 10)[box]; base, wz = winter_slope(x, z); long_ = gaussian_filter(base - fall(x, z), 24, mode='nearest'); base = base - long_ * (.45 + .45 * ss(-4300, -4050, x)) * ss(760, 520, z) * ss(-4300, -4000, z)          # no level stretches: bumps stay, benches go
    n = fbm(x, z, 380, 4, .55, 661)
    flank = ss(2430, 2960, -x + 260 * n + 100 * fbm(x, z, 150, 3, .5, 663)) ** .8; m = old + (base - old) * flank; m, ice, e, broken = ice_sheet(m, x, z)
    m = m - 98 * ss(-3480, -4235, z) * np.exp(-((x - BAY[0]) / 430) ** 2) * ss(4, 60, m)          # a wide hollow that lets the runs down to the bay
    log('open slope', m.min(), m.max()); lay = m
    full = np.ascontiguousarray(h.copy()); full[box] = m; C = [channel(c, full) for c in GORGES]
    for c in C: c['tree'] = cKDTree(c['P']); log(c['name'], '%d m, %d falls' % (c['L'][-1], len(c['fallen'])), [f[2] for f in c['fallen']])
    # Frost and water wear the western rock into ribs and couloirs. The east stays smooth under its snow.
    pre, _, _ = carve(m, x, z, C, .6); full[box] = pre; H = np.ascontiguousarray(cv2.resize(full, (N // 2, N // 2), interpolation=cv2.INTER_AREA)); H1 = H.copy(); X2, Z2 = gx[::2, ::2], gz[::2, ::2]; hold = np.zeros((N, N)); hold[box] = ice; K = cv2.resize((w > .3).astype(np.float64), (N // 2, N // 2)) * .058 * (.10 + .90 * np.maximum(ss(-4180, -4420, X2), ss(-2950, -2700, X2))) * (Z2 < 880) * (1 - cv2.resize(hold, (N // 2, N // 2))); lim = np.full_like(H, 1.4); guide = gaussian_filter(H, 20)
    for it in range(16):
        rec, order, f = flow_order(H); stream_power(H, rec, order, 2 * cell, np.ascontiguousarray(K), .46, 1., np.full_like(H, -400.)); H += (guide - gaussian_filter(H, 20)) * .14 * (K > 0); talus(H, lim, .10, 1, 2 * cell)
    worn = cv2.resize(H - H1, (N, N), interpolation=cv2.INTER_CUBIC)[box]; worn = np.where(worn < 0, -190 * np.tanh(-worn / 190), worn); m = m + worn * ss(-4450, -4000, z) * (1 - ice); log('weather', worn.min(), worn.max())
    r = strata(m, x, z, cell, (.26 * ss(-4150, -4400, x) + .22 * ss(-2980, -2760, x)) * ss(-.05, .30, fbm(x, z, 330, 3, .5, 665))); r = r + (ss(900, 700, wz) * 3.2 * fbm(x, z, 44, 3, .5, 662)) * (1 - ice) * (.35 + .65 * ss(-4100, -4400, x)); TW = horns(C); r = blocks(r, x, z, TW); r = r + (m - r) * ice
    rib = spine(x, z); dome, count = hills(x, z, rib, C); n9 = fbm(x, z, 40, 4, .55, 675); r = r + rib * (1 + .10 * n9) + 5 * n9 * ss(4, 30, rib) + dome; ice = ice * (1 - ss(5, 14, rib)); log('ridges', len(ribs), 'up to', rib.max(), 'hills', count, 'up to', dome.max())
    even = np.zeros(x.shape)
    for n, a, b, _, _ in field_ice:                             # an even slope to run at the wave, and out of it
        if n == 'wave': k = (1 - ss(62, 112, np.abs(x - a))) * ss(-250, -170, z - b) * (1 - ss(190, 270, z - b)); r = r + (gaussian_filter(r, 13) - r) * k; even = np.maximum(even, k)
    r = terrace(r, x, z); r, off = ski_runs(r, x, z); r = terrace(r, x, z); r, d, bed = carve(r, x, z, C); log('gorges', r.min(), r.max(), len(TW))
    b = np.hypot(x - BAY[0], z - BAY[1]) + 26 * fbm(x, z, 130, 3, .5, 664) * ss(100, 180, np.hypot(x - BAY[0], z - BAY[1])); far_ = np.maximum(b - BAY[2], 0); spit = 6 - .042 * far_ - .00016 * far_ ** 2; wash = ss(9, 24, d); r = np.where(b < 420, np.maximum(r, np.minimum(spit, 6) * wash - 3 * (1 - wash)), r); r = r + (6 - r) * (1 - ss(BAY[2], BAY[2] + 70, b)) * wash
    r = gaussian_filter(r, .62)
    for a, b_, size in [(a, b_, 9) for a, b_, _ in cabins]:          # level ground for every house
        q = np.hypot(x - a, z - b_); k = 1 - ss(size, size * 2.6, q); r = r + (np.median(r[q < size * .8]) - r) * k
    g = h.copy(); g[box] = h[box] + (r - h[box]) * ss(0, 1, w[box]); SIDE, wet = creeks(g, C, w, 13, [([(-4540, 1330), (-4560, 1200), (-4540, 1080), (-4556, 960), (-4560, 800)], 4.0)], np.maximum(hold, np.pad((np.abs(off) < 26) | (even > .05), ((j0, N - j1 - 1), (0, N - i1))))); r = g[box]; g = h.copy(); g[box] = h[box] + (r - h[box]) * ss(0, 1, w[box])
    X, Z = np.meshgrid(fx0 + (np.arange(N) + .5) * fc, fz0 + (np.arange(N) + .5) * fc); W = frostland(X, Z); a0 = int(np.argmax(W.max(0) > 0)); a1 = N - int(np.argmax(W.max(0)[::-1] > 0)); b0, b1 = np.where(W.max(1) > 0)[0][[0, -1]]; box2 = np.s_[b0:b1 + 1, a0:a1]
    rf, _ = winter_slope(X[box2], Z[box2]); o = gaussian_filter(far, 3)[box2]; rf = o + (rf - o) * ss(2430, 2960, -X[box2]) ** .8; rf = strata(rf, X[box2], Z[box2], fc, .7); f = far.copy(); f[box2] = far[box2] + (rf - far[box2]) * ss(0, 1, W[box2])
    e_ = np.minimum(np.minimum(gx - X0, X0 + SPAN - gx), np.minimum(gz - Z0, Z0 + SPAN - gz)); up = cv2.remap(f.astype(np.float32), ((gx - fx0) / fc - .5).astype(np.float32), ((gz - fz0) / fc - .5).astype(np.float32), cv2.INTER_LINEAR).astype(np.float64); g = np.where(w > 0, up + (g - up) * ss(0, 200, e_), g)
    whole = lambda a, v=0.: (lambda k: (k.__setitem__(box, a), k)[1])(np.full((N, N), v, np.float32))
    np.savez(T + 'stage2.npz', h=g.astype(np.float32), far=f.astype(np.float32)); np.savez(T + 'winter.npz', ice=whole(ice), rib=whole(rib), dome=whole(dome), lay=whole(lay), edge=whole(np.clip(e, -999, 999), 999.), broken=whole(broken), off=whole(np.clip(off, -99, 99), 99.), **{c['name'] + '_' + k: c[k] for c in C for k in ('P', 'bed', 'w', 'L')}, towers=np.array(TW), wet=wet.astype(np.float32), n=len(SIDE), **{'side%d' % i: a for i, a in enumerate(SIDE)}); log('shape', len(SIDE), 'creeks')
def waters():
    q = np.load(T + 'winter.npz'); return q, [q[c['name'] + '_P'] for c in GORGES], [q['side%d' % i] for i in range(int(q['n']))]
def dist(P, x, z, most=300.): return np.minimum(cKDTree(P).query(np.stack([x.ravel(), z.ravel()], 1), workers=2, distance_upper_bound=most)[0].reshape(x.shape), most)
def paint():
    q = np.load(T + 'stage2.npz'); h, far = q['h'].astype(np.float64), q['far'].astype(np.float64); m = {k: v.astype(np.float64) for k, v in np.load(T + 'summer_maps.npz').items()}; Q, rivers, side = waters(); land = frostland(gx, gz); x, z = gx, gz
    f1, f2, f3 = (fbm(x, z, w, 4, .55, 610 + i) for i, w in enumerate((420, 95, 27))); f = np.clip(ss(.26, .66, land + .30 * f1 + .18 * f2), 0, 1) * (land > .02); gy, gx_ = np.gradient(h, cell); slope = np.hypot(gx_, gy); gyb, gxb = np.gradient(gaussian_filter(h, 2.5), cell); sb = np.hypot(gxb, gyb)
    ice, e, off, broken, rib, dome = (Q[k].astype(np.float64) for k in ('ice', 'edge', 'off', 'broken', 'rib', 'dome')); d = np.where(land > 0, dist(np.vstack(rivers), x, z), 300); ds = np.where(land > 0, dist(np.vstack(side)[:, :2], x, z), 300); bay = np.hypot(x - BAY[0], z - BAY[1]); run = 1 - ss(15, 24, np.abs(off)); west = ss(-4150, -4400, x)
    curv = gaussian_filter(h, 5) - gaussian_filter(h, 1.2)                         # hollows hold their snow, edges are blown bare
    rock = gaussian_filter(ss(1.24, 1.58, .55 * slope + .45 * sb + .30 * f3 + .20 * f2 - .035 * curv + .02 * west + .42 * ss(6, 40, rib) - .5 * ss(3, 12, dome) * (rib < 4)), .8) * (1 - ice) * (1 - run); shore = ss(5.0, 1.6, h) * (bay > 60)
    # Bare ice: where the glacier breaks, low down where the summer eats its snow, and down the walls beside the falls.
    low = ss(-1700, -2900, z); fall = np.abs(np.gradient(gaussian_filter(h, 1), cell)[0]); blue = ice * np.clip(1.15 * np.minimum(broken, 1) * ss(-.25, .20, f3 + .4 * f2) + low * ss(.02, .30, f2 + .4 * f3 + .10) + .8 * ss(-24, -4, e) * ss(-.1, .3, f2) + .75 * ss(.22, .42, f1 + .5 * f2) + ss(.9, 1.3, slope), 0, 1)
    hang = (1 - ss(10, 34, d + 10 * f3)) * ss(.85, 1.25, slope) * .95; hang = np.maximum(hang, (1 - ss(4, 13, ds + 4 * f3)) * ss(.8, 1.15, slope)); blue = np.maximum(blue, gaussian_filter(hang, .8)); rock = rock * (1 - blue)
    moraine = np.clip(ss(1.5, 5, rib) * ss(16, 8, rib) * ss(-.2, .2, f3) * .75 + ss(2, 12, e) * ss(44, 26, e) * ss(-.35, .1, f3 + .5 * f2) * .8, 0, 1) * (1 - run); scree = gaussian_filter(np.maximum(moraine, shore * .95), .7) * (1 - rock)
    # Forest on the east side, up to the tree line, in groves with glades between; a few stands on the ledges of the west.
    line = ss(2080, 1820, h + 140 * f1); east = ss(-3640, -3560, x) * ss(-1, 30, e); wood = np.clip(ss(-.30, .12, f2 * .9 + .8 * f1 + .16) * east + ss(.02, .35, f2 + .5 * f1 - .02) * (1 - east) * ss(1250, 850, h) * ss(20, 60, e), 0, 1) * line * (1 - ss(.85, 1.15, slope)) * (1 - ss(15, 22, 40 - np.abs(off))) * ss(8, 15, d) * ss(3, 8, ds) * ss(BAY[2] + 25, BAY[2] + 70, bay) * (h > 4) * (1 - ice)
    for k, v in dict(rock=rock, scree=scree, snow=(1 - rock) * (1 - scree) * (1 - .9 * blue), wood=.82 * wood, farm=0 * h, bed=0 * h, f2=f2, f3=f3).items(): m[k] = m[k] + (v - m[k]) * f
    m['slope'] = slope; m['lush'] = m['lush'] * (1 - ss(0, .1, land)) + blue * f
    for k in ('trail', 'lane', 'pad', 'road'): m[k] = np.where(land > 0, 99, m[k])
    wood = m['wood']; S = np.array(SUN) / np.linalg.norm(SUN); red = redland(gx, gz); canopy = gaussian_filter(wood, .8) * (7 + 15 * ss(1300, 500, h) * (1 - red) + 13 * red); near_ = cv2.dilate((land > 0).astype(np.uint8), np.ones((3, 3)), iterations=190) > 0
    sun = sunlight(h, h + canopy, cell, S, far, fc, 2 * SPAN); osun = sunlight(h + 6, h, cell, S, far, fc, 2 * SPAN); sky = skylight(np.maximum(h, 0), cell); sky = gaussian_filter(sky, .7) * (1 - .30 * gaussian_filter(wood, 1))
    for k, v in dict(sun=sun, open_sun=osun, sky=sky).items(): m[k] = np.where(near_, v, m[k])
    m['far_sun'], m['far_sky'] = sunlight(far, far, fc, S, far, fc, 0.), skylight(np.maximum(far, 0), fc); np.savez(T + 'maps.npz', **{k: v.astype(np.float32) for k, v in m.items()}); log('light; snow side in the sun', round(float(osun[land > .9].mean()), 2))
    M = 4096; ground = np.load(T + 'summer_ground.npy'); src = {k: v.astype(np.float32) for k, v in dict(h=h, sb=sb, rock=m['rock'], scree=m['scree'], wood=wood, blue=blue, f=f, d=d, off=np.clip(np.abs(off), 0, 40), shore=shore).items()}; i1 = (N - int(np.argmax(f.max(0)[::-1] > 0))) * 2
    for top in range(0, M, 512):
        X, Zz = np.meshgrid(X0 + (np.arange(i1) + .5) * SPAN / M, Z0 + (np.arange(top, top + 512) + .5) * SPAN / M); mx, mz = np.meshgrid(((np.arange(i1) + .5) * N / M - .5).astype(np.float32), ((np.arange(top, top + 512) + .5) * N / M - .5).astype(np.float32)); U = {k: cv2.remap(v, mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) for k, v in src.items()}
        if U['f'].max() < .01: continue
        e1, e2, e3, e4 = (fbm(X, Zz, w, o, g, sd).astype(np.float32) for w, o, g, sd in ((38, 4, .6, 621), (11, 2, .7, 622), (170, 4, .55, 623), (620, 4, .5, 624)))
        img = np.empty(X.shape + (3,), np.float32); img[:] = col(.52, .57, .64); lay(img, col(.57, .60, .64), ss(-.05, .4, e4 + .5 * e3)); lay(img, col(.40, .49, .60), .62 * ss(.02, .45, -e3 + .5 * e1)); img *= (1 + .07 * e2 + .08 * e1)[..., None]
        lay(img, col(.56, .59, .64), 1 - ss(13, 17, U['off'])); lay(img, col(.38, .43, .47), .55 * ss(.45, .9, U['wood'] + .2 * e1))          # needles, twigs and shade under the trees
        k = np.empty_like(img); k[:] = col(.20, .44, .60); lay(k, col(.42, .64, .75), ss(-.1, .45, e3 + .7 * e1)); lay(k, col(.10, .27, .42), .7 * ss(.1, .5, -e1 + .5 * e2)); lay(k, col(.70, .79, .85), .5 * ss(.2, .5, e2 + .5 * e1)); lay(img, k, ss(.32, .62, U['blue'] + .20 * e1 + .12 * e2))
        r = np.empty_like(img); r[:] = col(.135, .132, .130); lay(r, col(.205, .192, .175), ss(0, .5, e3 + .5 * e1)); lay(r, col(.072, .072, .076), .7 * ss(.1, .5, -e1 - .4 * e3)); r *= (1 + .3 * e2)[..., None]; lay(img, r * 1.15, ss(.40, .60, U['scree'] + .25 * e2)); lay(img, r, ss(.40, .60, U['rock'] + .25 * e2)); lay(img, col(.055, .062, .070), 1 - ss(-22, 0, U['h']))
        a = ss(.40, .60, U['f'] + .24 * e1 + .14 * e2)[..., None].astype(np.float32) * (U['f'] > .02)[..., None]; g = ground[top:top + 512, :i1].astype(np.float32); ground[top:top + 512, :i1] = np.clip(g + (srgb(img).astype(np.float32) - g) * a + .5, 0, 255).astype(np.uint8)
    np.save(T + 'ground.npy', ground); log('ground')
    X, Zz = np.meshgrid(fx0 + (np.arange(N) + .5) * fc, fz0 + (np.arange(N) + .5) * fc); W = frostland(X, Zz); e3, e4 = fbm(X, Zz, 420, 4, .55, 623), fbm(X, Zz, 1500, 4, .5, 624); R_ = ss(.35, .65, W + .3 * e3 * (W > .02)); gy, gx_ = np.gradient(far, fc); sl = np.hypot(gx_, gy)
    img = np.empty(X.shape + (3,), np.float32); img[:] = col(.52, .57, .64); lay(img, col(.40, .49, .60), .5 * ss(0, .5, -e3)); green = ss(-.05, .35, e3 + .4 * e4) * (1 - ss(.75, 1.05, sl)) * ss(1700, 1300, far); lay(img, col(.10, .13, .13), .75 * green); lay(img, col(.13, .13, .13) * (1 + .5 * e3)[..., None], ss(.80, 1.10, sl + .2 * e3)); lay(img, col(.055, .062, .070), 1 - ss(-22, 0, far))
    g = np.load(T + 'summer_fargound.npy').astype(np.float32); np.save(T + 'fargound.npy', np.clip(g + (srgb(img) - g) * R_[..., None] + .5, 0, 255).astype(np.uint8)); w = np.load(T + 'summer_farwoods.npy'); np.save(T + 'farwoods.npy', (w * (1 - R_) + R_ * .75 * green * ss(0, .3, e4 + e3)).astype(np.float32)); log('far')
    # The lines of the snow groomer: metres from the middle of the nearest run.
    x0, x1, z0, z1 = RUNS; i0, i2, j0, j1 = int((x0 - X0) / cell), int((x1 - X0) / cell), int((z0 - Z0) / cell), int((z1 - Z0) / cell); open('public/world/runs.bin', 'wb').write(gzip.compress(np.round((np.clip(off[j0:j1, i0:i2], -25.6, 25.4) + 25.6) * 5).astype(np.uint8).tobytes(), 9, mtime=0))
def plant():
    m = np.load(T + 'maps.npz'); h = np.load(T + 'stage2.npz')['h']; rng = np.random.default_rng(88); Q, rivers, side = waters(); off, e, ice = Q['off'], Q['edge'], Q['ice']
    def scatter(step, x0, x1, z0, z1):
        x, z = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step)); return (x + rng.uniform(-.48, .48, x.shape) * step).ravel(), (z + rng.uniform(-.48, .48, z.shape) * step).ravel()
    noise = lambda x, z, w, s: fbm(x.reshape(1, -1), z.reshape(1, -1), w, 3, seed=s)[0]; RT, ST = cKDTree(np.vstack(rivers)), cKDTree(np.vstack(side)[:, :2])
    OPEN = cKDTree(np.vstack([np.column_stack([c, np.full(len(c), 0.)])[:, :2] for _, w, P_ in powder for c in [along([(a, b, 0) for a, b in P_])[0]]])); OPENW = np.concatenate([np.full(len(along([(a, b, 0) for a, b in P_])[0]), w) for _, w, P_ in powder])
    def line(x, z, ax, az, bx, bz): t = np.clip(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1); return np.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t)
    def rope(x, z): return np.min([line(x, z, *a, *b) for a, b in lifts], 0)
    def glade(x, z): d, k = OPEN.query(np.stack([x, z], 1)); return d - OPENW[k]          # beyond the edge of the powder lines
    def yard(x, z): return np.min([np.hypot(np.maximum(np.abs(x - a) - p, 0), np.maximum(np.abs(z - b) - q, 0)) for a, b, p, q in yards], 0)
    def free(x, z, gap): return (np.hypot(x - BAY[0], z - BAY[1]) > BAY[2] + 25) & (np.abs(at(off, x, z)) > 14 + gap) & (rope(x, z) > 8 + gap) & (glade(x, z) > gap) & (yard(x, z) > 4 + gap) & (at(ice, x, z) < .1) & np.all([np.hypot(x - a, z - b) > 17 for a, b, *_ in cabins], 0)
    old = np.load(T + 'summer_trees.npy'); keep = frostland(old[:, 0], old[:, 1]) + .25 * noise(old[:, 0], old[:, 1], 140, 631) < rng.uniform(.12, .5, len(old)); old = old[keep & (frostland(old[:, 0], old[:, 1]) < .85)]
    x, z = scatter(6.6, -5080, -2150, -4720, 1000); land = frostland(x, z); x, z = x[land > .45], z[land > .45]; w = at(m['wood'], x, z); y, sl, sky = at(h, x, z), at(m['slope'], x, z), at(m['sky'], x, z); d, ds = RT.query(np.stack([x, z], 1))[0], ST.query(np.stack([x, z], 1))[0]
    ok = (rng.random(x.size) < 1.05 * w) & (sl < 1.15) & (y > 3) & (d > 9) & (ds > 3.5) & free(x, z, 2.5); x, z, y, sky = x[ok], z[ok], y[ok], sky[ok]; tall = np.clip(.62 + .7 * (1 - sky) + .75 * noise(x, z, 300, 635), .35, 1.3); size = 33 * tall * np.exp(rng.normal(0, .22, x.size)) * (1 - .40 * ss(1450, 2050, y)); young = rng.random(x.size) < .16; size = np.where(young, size * .36, size); kind = np.where(rng.random(x.size) < .5, 0, 1); a = np.stack([x, z, np.clip(size, 1.8, 54), kind, at(m['open_sun'], x, z)], 1)
    # Lone trees out in the glades, bent pines on the rocky side, a few dead ones.
    x, z = scatter(17, -5080, -2150, -4720, 700); y, sl = at(h, x, z), at(m['slope'], x, z); p = (.10 + .30 * ss(0, .4, noise(x, z, 160, 633))) * ss(2000, 1500, y) * (1 - ss(1.0, 1.35, sl)) * (at(m['wood'], x, z) < .35)
    ok = (rng.random(x.size) < p) & (frostland(x, z) > .5) & (y > 4) & (RT.query(np.stack([x, z], 1))[0] > 12) & free(x, z, 3); x, z = x[ok], z[ok]; u = rng.random(x.size); b = np.stack([x, z, np.clip(12.5 * np.exp(rng.normal(0, .5, x.size)), 1.6, 36), np.where(u < .05, 4, np.where(u < .35, 2, np.where(u < .7, 0, 1))), at(m['open_sun'], x, z)], 1)
    trees = pack(np.vstack([old, a, b]), T + 'trees.bin', rng); np.save(T + 'trees.npy', trees); print('trees', len(old), len(a), len(b))
    S = np.array(SUN) / np.linalg.norm(SUN); flat = np.hypot(S[0], S[2]); np.save(T + 'treeshade.npy', np.exp(-1.5 * shade(trees[:, :4].astype(np.float64), cell, S[0] / flat, S[2] / flat, S[1] / flat)) * .85 + .15)
    old = np.load(T + 'summer_rocks.npy'); old = old[frostland(old[:, 0], old[:, 1]) < .5]; x, z = scatter(11, -5080, -2250, -4700, 1300); sl = at(m['slope'], x, z); d = RT.query(np.stack([x, z], 1))[0]; E = at(e, x, z)
    p = .10 * at(m['scree'], x, z) + .010 + .05 * ss(-4150, -4400, x) + .22 * np.exp(-(np.maximum(d - 5, 0) / 7) ** 2) * (d > 3) + .16 * (E > 2) * (E < 40); ok = (rng.random(x.size) < p) & (frostland(x, z) > .6) & (at(h, x, z) > .5) & (sl < 1.3) & free(x, z, 1.5); x, z = x[ok], z[ok]
    new = np.stack([x, z, np.clip(np.exp(rng.normal(.55, .95, x.size)), .35, 17), rng.integers(0, 6, x.size), at(m['sun'], x, z)], 1); rocks = pack(np.vstack([old, new]), T + 'rocks.bin', rng); np.save(T + 'rocks.npy', rocks); print('rocks', len(old), len(new))
    P = json.load(open('public/world/places.json'))
    def course(p, half):
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.arange(0, L[-1], 1.0); y = at(h, np.interp(t, L, p[:, 0]), np.interp(t, L, p[:, 1])); steep = np.abs(np.gradient(gaussian_filter1d(y, 2))); near_ = cv2.dilate((steep > .55).astype(np.uint8), np.ones((25, 1), np.uint8)).ravel(); keep = []; last = -99
        for i in range(len(t)):
            if t[i] - last >= (3.5 if near_[i] else 9.0): keep.append(i); last = t[i]
        k = t[keep]; x, z, w = np.interp(k, L, p[:, 0]), np.interp(k, L, p[:, 1]), np.interp(k, L, half); return [[round(float(a), 1), round(float(b), 1), round(float(c), 1)] for a, b, c, d in zip(x, z, w, np.interp(k, t, np.minimum.accumulate(y))) if d > -.6]          # no further than the sea
    P['melt'] = [course(Q[c['name'] + '_P'], water(dict(c, L=Q[c['name'] + '_L']))) for c in GORGES] + [course(s[:, :2], s[:, 2]) for s in side]; walk = lambda p: [[round(float(a), 1), round(float(b), 1)] for a, b in along([(a, b, 0) for a, b in p])[0][::6]]; P['pistes'] = [dict(name=n, colour=c, half=w, points=walk(p)) for n, c, w, _, p in pistes + [('Park out', 'red', 14, 0, PARKOUT)]]; P['park'] = dict(points=walk(PARK['line']), half=PARK['half'], runin=PARK['runin']); P['powder'] = [dict(name=n, half=w, points=walk(p)) for n, w, p in powder]; P['lifts'] = [[list(a), list(b)] for a, b in lifts]; P['lodge'] = list(LODGE); P.pop('chair', None); P['cabins'] = [list(q) for q in cabins]
    json.dump(P, open('public/world/places.json', 'w'), separators=(',', ':')); log('plants')
if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('shape', 'all'): shape()
    if what in ('paint', 'all'): paint()
    if what in ('plant', 'paint', 'all'): plant()
