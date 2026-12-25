"""Red Rim: the steep red country on the east side of the mountain.

One long fall from the crest to the fjord, cut by four narrow canyons with
their own rivers, with towers, fins and hoodoos between them.

Works on what shape.py, far.py, paint.py and plants.py left in /tmp/mt and
changes only the ground east of `redland()` in layout.py. Run it after them:
    python3 tools/mountain/redrock.py shape | paint | plant | all
Then stone.py -- pack, then `redrock.py clear`, then pack.py.
"""
import numpy as np, cv2, sys, json, os, shutil
sys.path.insert(0, 'tools/mountain')
from shape import *
from bake import sunlight, skylight, shade, pack
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d
cell = SPAN / N; F = SPAN * 5; fc = F / N; fx0, fz0 = X0 - 2 * SPAN, Z0 - 2 * SPAN
T = '/tmp/mt/'
for f in ('stage2.npz', 'maps.npz', 'ground.npy', 'fargound.npy', 'farwoods.npy', 'trees.npy', 'rocks.npy', 'treeshade.npy'):
    k = T + 'alpine_' + f
    if not os.path.exists(k): shutil.copy(T + f, k)          # what the other scripts made, untouched
def lerp(v, pts):
    p = np.array(pts, float); o = np.argsort(p[:, 0]); return np.interp(v, p[o, 0], p[o, 1])
gx, gz = np.meshgrid(X0 + (np.arange(N) + .5) * cell, Z0 + (np.arange(N) + .5) * cell)
def at(a, x, z):
    """Read a near map at places, linearly."""
    u, v = (x - X0) / cell - .5, (z - Z0) / cell - .5; i, j = np.clip(u.astype(int), 0, N - 2), np.clip(v.astype(int), 0, N - 2); u, v = u - i, v - j
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v

# The fall of the land, by z: the crest, half a kilometre of rim, two great
# steps further down, and nowhere flatter between them than he can glide.
FALL = [(5200, 1900), (3600, 2060), (2700, 2260), (2000, 2500), (1500, 2740), (1250, 2790), (1010, 2752), (905, 2400), (820, 2352),
        (-620, 1752), (-700, 1612), (-2300, 948), (-2375, 830), (-4040, 150), (-4330, 26), (-4480, 5), (-4600, -6), (-4760, -26), (-5300, -150)]
# The canyons: name, course, half width of the floor, depth under the open slope, how much of the drop is falls.
CANYONS = [
    dict(name='narrows', path=[(3150, 860), (3120, 640), (3010, 400), (3040, 130), (3160, -150), (3120, -460), (2960, -740), (2930, -1040), (3060, -1330), (3190, -1610), (3130, -1910), (2960, -2160), (2900, -2440), (3010, -2730), (3180, -2990), (3200, -3280), (3060, -3560), (2980, -3840), (3030, -4090), (3034, -4300), (3046, -4500), (3050, -4760)],
         half=[(860, 7), (400, 12), (-150, 15), (-700, 24), (-1100, 15), (-1650, 30), (-2000, 17), (-2440, 26), (-2900, 18), (-3300, 30), (-3800, 34), (-4150, 40), (-4400, 24)], deep=[(860, 30), (500, 95), (0, 135), (-900, 165), (-1600, 150), (-2300, 175), (-3000, 160), (-3600, 120), (-4000, 70), (-4330, 16)], falls=.52, step=330, wet=1.0),
    dict(name='fern', path=[(2690, 560), (2640, 380), (2600, 100), (2700, -190), (2660, -490), (2540, -770), (2520, -1090), (2620, -1400), (2720, -1690), (2660, -2000), (2740, -2270), (2880, -2440)],
         half=[(560, 6), (0, 9), (-800, 15), (-1400, 10), (-2440, 12)], deep=[(560, 26), (300, 70), (-500, 100), (-1400, 110), (-2100, 95), (-2440, 80)], falls=.6, step=250, wet=.7),
    dict(name='slot', path=[(3640, 560), (3710, 240), (3620, -80), (3490, -380), (3510, -710), (3650, -1010), (3690, -1330), (3570, -1630), (3490, -1940), (3590, -2260), (3630, -2580), (3510, -2880), (3370, -3130), (3215, -3270)],
         half=[(560, 7), (0, 10), (-900, 9), (-1500, 13), (-2300, 9), (-3270, 11)], deep=[(560, 30), (200, 80), (-600, 120), (-1500, 105), (-2300, 135), (-2900, 110), (-3270, 90)], falls=.5, step=290, wet=.55),
    dict(name='blue', path=[(4400, 500), (4300, 60), (4390, -320), (4490, -700), (4380, -1080), (4210, -1420), (4190, -1800), (4320, -2160), (4300, -2540), (4140, -2880), (4040, -3240), (3900, -3560), (3680, -3790), (3430, -3960), (3210, -4100), (3040, -4150)],
         half=[(500, 9), (0, 18), (-700, 30), (-1200, 17), (-2100, 32), (-2700, 18), (-3300, 28), (-4180, 26)], deep=[(500, 30), (100, 80), (-800, 120), (-2000, 130), (-2900, 120), (-3600, 80), (-4180, 34)], falls=.55, step=360, wet=.8),
]
BEACH = (3190, -4320, 95)                                    # the landing field on the beach: x, z, radius
BEDS = np.cumsum(np.r_[-420, np.random.default_rng(5).uniform(38, 92, 60)])
def open_slope(x, z):
    """The country before water got to it: one long fall with spurs running down it."""
    n1, n2 = fbm(x, z, 1150, 4, .5, 404), fbm(x, z, 310, 4, .5, 402); shore = .42 + .58 * ss(-4500, -3700, z)
    wz = z + (520 * n1 + 170 * n2 + 60 * fbm(x, z, 110, 3, .5, 416)) * shore * (.45 + .55 * ss(100, 600, np.abs(z - 950)))
    wz = wz - 260 * fbm(x, z, 1700, 3, .5, 417) * np.exp(-((z + 660) / 420) ** 2) + 330 * fbm(x, z, 1500, 3, .5, 418) * np.exp(-((z + 2340) / 460) ** 2)
    h = lerp(wz, FALL); wx = x + 130 * fbm(x, z, 640, 3, .5, 411)
    below, low = ss(960, 700, wz), ss(-4720, -4250, z)
    spur = fbm(wx, z * .52, 1050, 4, .5, 412, True); rib = fbm(wx + 60 * n2, z * .7, 330, 4, .5, 413, True)
    wild = ss(-.22, .25, fbm(x, z, 900, 3, .5, 415)); h = h + below * low * (125 * (spur + .05) + (14 + 40 * wild) * rib) + 16 * low * n2
    # The crest is broken into teeth.
    top = ss(1040, 1300, wz); h = h + top * (190 * fbm(x, z, 700, 5, .52, 414, True) + 20)
    return h + 60 * fbm(x, z, 3000, 3, .5, 405) * ss(5200, 6800, x) * low, wz
def strata(h, x, z, scale, keep=1.0):
    """Level beds, hard over soft. In places they make cliffs and ledges, in others the wind has worn them smooth."""
    gy, gx_ = np.gradient(gaussian_filter(h, 11 / scale), scale); steep = np.clip(np.hypot(gx_, gy), .02, 3)
    m = h + 26 * fbm(x, z, 520, 3, .5, 421) + 5 * fbm(x, z, 90, 3, .5, 422); k = np.clip(np.searchsorted(BEDS, m, side='right') - 1, 0, len(BEDS) - 2); a, b = BEDS[k], BEDS[k + 1]; t = (m - a) / (b - a)
    face = np.clip(11 * steep / (b - a), .06, .5); hard = np.where(k % 3 == 0, .30, np.where(k % 3 == 1, .62, .46)); rise = 1 - hard
    s = np.clip(t / (1 - face), 0, 1); c = np.clip((t - (1 - face)) / face, 0, 1); q = a + (b - a) * (rise * s ** 1.15 + hard * c)
    patch = ss(-.16, .22, fbm(x, z, 560, 4, .5, 423) + .25 * ss(.45, 1.1, steep)) * ss(.30, .55, steep) * keep
    return h + (q - m) * patch
def channel(c, base):
    """A canyon's course and the height of its floor: cascades and pools between falls."""
    P = curve([(a, b, 0) for a, b in c['path']], 2.0)[:, :2]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; r = np.random.default_rng(len(c['name']) * 7 + abs(int(P[0, 0])))
    want = gaussian_filter1d(at(base, P[:, 0], P[:, 1]), 110, mode='nearest') - lerp(P[:, 1], c['deep']); want = np.minimum.accumulate(want); want = want - np.linspace(0, 6, len(want)); bed = want.copy(); s0 = 0; falls = []
    while s0 < L[-1] - 60:
        s1 = min(L[-1], s0 + c['step'] * r.uniform(.62, 1.35)); i0, i1 = np.searchsorted(L, [s0, s1]); i1 = min(i1, len(L) - 1); D = want[i0] - want[i1]; t = (L[i0:i1 + 1] - s0) / max(1, s1 - s0)
        f = min(D * c['falls'] * r.uniform(.75, 1.25), 88, D * .82) if D > 16 and want[i1] > 3 else 0
        pool = .16; k = np.clip((t - pool) / (1 - pool), 0, 1); lip = ss(1 - 9 / max(20, s1 - s0), 1, t); bed[i0:i1 + 1] = want[i0] - (D - f) * k - f * lip; s0 = s1
        if f > 12: falls.append((round(float(P[i1, 0])), round(float(P[i1, 1])), round(float(f))))
    wide = 1 + .55 * fbm(L.reshape(1, -1), L.reshape(1, -1) * 0 + c['path'][0][0], 330, 3, .5, 431)[0]
    return dict(c, P=P, L=L, bed=bed, w=lerp(P[:, 1], c['half']) * np.clip(wide, .55, 1.8), fallen=falls)
def water(c): return np.interp(c['L'], [0, c['L'][-1]], [4.4, 11.0 * c['wet'] + 4.0])          # half its width
def carve(h, x, z, C, depth=1.0):
    """Cut the canyons: a floor, a sheer wall, a ledge with trees on it, another wall."""
    n1, n2, n3 = fbm(x, z, 150, 3, .55, 441), fbm(x, z, 46, 3, .55, 442), fbm(x, z, 420, 3, .5, 443); dist, floor_ = np.full(x.shape, 999.), np.full(x.shape, -999.)
    q = np.stack([x.ravel(), z.ravel()], 1); near0 = np.min([cKDTree(c['P']).query(q, workers=2)[0] for c in C], 0); warp = np.stack([fbm(x, z, 190, 3, .5, 444).ravel(), fbm(x, z, 190, 3, .5, 445).ravel()], 1) * (52 * ss(8, 46, near0))[:, None]
    for c in C:
        d, k = cKDTree(c['P']).query(q + warp, workers=2, distance_upper_bound=420); ok = np.isfinite(d).reshape(x.shape); k = np.minimum(k, len(c['P']) - 1); d = np.minimum(d, 420).reshape(x.shape); bed = c['bed'][k].reshape(x.shape); w = c['w'][k].reshape(x.shape)
        e = np.maximum(d - w * (1 + .30 * n2 * ss(4, 20, d)) - 9 * n1 * ss(10, 40, d), 0); one = np.clip(40 + 46 * n3 + 22 * n1, 14, 92); ledge = np.clip(17 + 26 * n1, 5, 40); two = np.clip(52 - 60 * n3 + 20 * n2, 12, 110)
        wall = one * ss(0, 11, e) + .55 * np.clip(e - 9, 0, ledge) + two * ss(ledge + 9, ledge + 21, e) + 1.05 * np.maximum(e - ledge - 20, 0) + 2.6 * np.maximum(e - 150, 0) + 3.5 * n2 * ss(8, 25, e)
        lip = .10 * d ** 1.2 * (e <= 0) * .5; cut = np.where(ok, bed + 1.0 + lip + wall, 9999); g = np.minimum(h, cut) if depth == 1 else h + (np.minimum(h, cut) - h) * depth
        near_ = d < dist; dist = np.where(near_, d, dist); floor_ = np.where(near_, bed, floor_); h = g
        if depth == 1:                                    # the river's own bed
            half = water(c)[k].reshape(x.shape); h = np.where(ok & (d < half * 1.6), np.minimum(h, bed + .9 * ss(half * .6, half * 1.6, d)), h)
    return h, dist, floor_
def blocks(h, x, z, items):
    """Towers and fins: (x, z, half length, half width, turn, height, how sharp the top is). They stand on the slope and lean with it."""
    n2, n3 = fbm(x, z, 52, 3, .55, 451), fbm(x, z, 19, 2, .5, 452); H0 = gaussian_filter(h, 6)
    for bx, bz, ra, rb, turn, tall, round_ in items:
        R_ = ra + tall * .5 + 14; i0, i1 = [int(np.clip((bx + s * R_ - x[0, 0]) / cell, 0, x.shape[1])) for s in (-1, 1)]; j0, j1 = [int(np.clip((bz + s * R_ - z[0, 0]) / cell, 0, x.shape[0])) for s in (-1, 1)]
        if i1 - i0 < 3 or j1 - j0 < 3: continue
        b = np.s_[j0:j1, i0:i1]; X, Z = x[b] - bx, z[b] - bz; c, s = np.cos(turn), np.sin(turn); u, v = X * c + Z * s, -X * s + Z * c; kx = np.maximum(np.abs(u) - (ra - rb), 0)
        r0 = np.hypot(kx, v) - rb + .8 * rb * n2[b] + 3.5 * n3[b]; j, i = int(np.clip((bz - z[0, 0]) / cell, 0, x.shape[0] - 1)), int(np.clip((bx - x[0, 0]) / cell, 0, x.shape[1] - 1)); g = H0[j, i]
        slope = (H0[b] - g) * .62; top = g + slope + tall * (1 - round_ * np.clip(1 + r0 / rb, 0, 1) ** 2) + 7 * n2[b] * (tall / 80)
        body = top - np.clip(r0 / 6.5, 0, 1) ** .8 * tall * .78 - (.10 + .16 * ss(-.2, .3, n3[b])) * tall * ss(-5, 0, r0) - .10 * tall * ss(-.42, -.30, r0 / rb); foot = h[b] + .22 * tall * np.exp(-np.maximum(r0, 0) / (tall * .17 + 3)); h[b] = np.maximum(h[b], np.where(r0 < 6.5, np.maximum(body, foot), foot))
    return h
def spread(rng, n, box, gap, C, clear, ok=None):
    """Scatter points in a box, no closer than `gap` and at least `clear` beyond a canyon's edge."""
    out = []; tries = 0
    while len(out) < n and tries < n * 60:
        tries += 1; x, z = rng.uniform(*box[:2]), rng.uniform(*box[2:])
        if any((x - a) ** 2 + (z - b) ** 2 < gap ** 2 for a, b in out): continue
        if any((lambda dk: dk[0] < c['w'][dk[1]] + clear)(c['tree'].query([x, z])) for c in C): continue
        out.append((x, z))
    return out
def towers(C):
    rng = np.random.default_rng(12); out = []
    # The Needles: a crowd of towers on the open slope between the slot and the blue fork.
    for box, n, gap, r, tall in (((3760, 4280, -1750, 60), 34, 82, (13, 27), (60, 165)), ((3190, 3480, -1450, -250), 13, 88, (12, 22), (50, 120)), ((4560, 5000, -2600, -100), 22, 115, (16, 38), (60, 190)), ((2700, 2900, -1500, -350), 9, 95, (12, 20), (45, 105)), ((3700, 3960, -3300, -2350), 11, 95, (13, 26), (55, 130)), ((2350, 2600, -2900, -1800), 10, 95, (13, 24), (45, 120))):
        for x, z in spread(rng, n, box, gap, C, 16): a = rng.uniform(*r); out.append((x, z, a * rng.uniform(1, 1.7), a, rng.uniform(0, 3.14), rng.uniform(*tall), rng.uniform(.08, .3)))
    # The Fins: long walls that run down the slope, a wing's breadth or two apart.
    for x0, x1, z0, z1, gap in ((3240, 3480, -2850, -1780, 62), (3760, 4060, -2450, -1900, 66), (2420, 2560, -3700, -3000, 70)):
        for k, x in enumerate(np.arange(x0, x1, gap)):
            z = z0 + rng.uniform(0, 120)
            while z < z1:
                L_ = rng.uniform(60, 150); out.append((x + rng.uniform(-9, 9), z + L_, L_, rng.uniform(8, 12), 1.571 + rng.uniform(-.10, .10), rng.uniform(34, 82), .1)); z += 2 * L_ + rng.uniform(45, 110)
    return [q for q in out if not any((lambda dk: dk[0] < c['w'][dk[1]] + q[3] + 6)(c['tree'].query([q[0], q[1]])) for c in C)]
@nb.njit(cache=True)
def upstream(rec, A, k, low, most):
    """From a cell up the largest branch, as far as there is enough water."""
    W = N; out = [k]
    while len(out) < most:
        j, i = k // W, k % W; best = low; to = -1
        for dj in range(-1, 2):
            for di in range(-1, 2):
                q = (j + dj) * W + i + di
                if (di or dj) and rec[q] == k and A[q] > best: best = A[q]; to = q
        if to < 0: break
        k = to; out.append(k)
    return np.array(out)
def creeks(h, C, w, n=22, first=None, avoid=None):
    """Where rain gathers on the slope and drops into a canyon. Cuts a small bed for each and returns their courses, spring first."""
    H = np.ascontiguousarray(h.copy()); rec, order, f = flow_order(H); A = stream_power(H.copy(), rec, order, cell, np.zeros_like(H), .4, 1., np.full_like(H, -400.)); a = A.ravel(); out = []; ends = []
    P = np.vstack([c['P'] for c in C]); W_ = np.concatenate([c['w'] for c in C]); own = np.concatenate([np.full(len(c['P']), i) for i, c in enumerate(C)]); d, k = cKDTree(P).query(np.stack([gx.ravel(), gz.ravel()], 1), workers=2, distance_upper_bound=120); k = np.minimum(k, len(P) - 1)
    rim = np.where(np.isfinite(d) & (d > W_[k] + 6) & (d < W_[k] + 13) & (a > 9000) & (w.ravel() > .9) & (gz.ravel() > -4050) & (gz.ravel() < 600))[0]; score = []
    for q in rim:
        up = upstream(rec, a, q, 2500., 60); score.append((np.sqrt(a[q]) + 60) * min(float(h.ravel()[up[min(24, len(up) - 1)]] - h.ravel()[q]), 130))
    def cut(c, size):
        c = np.stack([gaussian_filter1d(c[:, i], 1.6, mode='nearest') for i in (0, 1)], 1); s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; t = np.arange(0, s[-1], 4.0); c = np.stack([np.interp(t, s, c[:, i]) for i in (0, 1)], 1)
        half = np.interp(t, [0, t[-1]], [min(1.4, size * .5) if size < 5 else 4.2, size]); b = np.minimum.accumulate(at(h, c[:, 0], c[:, 1])) - .7; out.append(np.column_stack([c, half]))
        i0, i1 = [int(np.clip((v - X0) / cell + s_, 0, N)) for v, s_ in ((c[:, 0].min(), -4), (c[:, 0].max(), 5))]; j0, j1 = [int(np.clip((v - Z0) / cell + s_, 0, N)) for v, s_ in ((c[:, 1].min(), -4), (c[:, 1].max(), 5))]; e, m = cKDTree(c).query(np.stack([gx[j0:j1, i0:i1].ravel(), gz[j0:j1, i0:i1].ravel()], 1)); e, m = e.reshape(j1 - j0, i1 - i0), m.reshape(j1 - j0, i1 - i0)
        h[j0:j1, i0:i1] = np.where(e < 12, np.minimum(h[j0:j1, i0:i1], b[m] + .55 * np.maximum(e - half[m], 0)), h[j0:j1, i0:i1])
    # The first river comes over the rim, a third of a kilometre in one fall.
    for line, size in first or [([(3205, 1420), (3172, 1290), (3180, 1160), (3158, 1040), (3152, 940), (3150, 850)], 5.6)]: cut(curve([(a, b, 0) for a, b in line], 5.0)[:, :2], size)
    for q in rim[np.argsort(-np.array(score))]:
        x, z = gx.flat[q], gz.flat[q]
        if len(out) > n: break
        if any(np.hypot(x - u, z - v) < 170 for u, v in ends): continue
        up = upstream(rec, a, q, 2500., 330)[::-1]
        if len(up) < 26 or (d[up] < W_[k[up]] + 6).mean() > .16 or (avoid is not None and (avoid.ravel()[up] > .3).mean() > .04): continue
        ends.append((x, z)); cut(np.vstack([np.stack([gx.flat[up], gz.flat[up]], 1), P[k[q]]]), 2.4 + min(2.2, np.sqrt(a[q]) / 220))
    return out, np.log10(np.maximum(A, 25.))
def shape():
    q = np.load(T + 'alpine_stage2.npz'); h, far = q['h'].astype(np.float64), q['far'].astype(np.float64); w = redland(gx, gz); i0 = int(np.argmax(w.max(0) > 0)); j0, j1 = np.where(w.max(1) > 0)[0][[0, -1]]; box = np.s_[j0:j1 + 1, i0:]; x, z = gx[box], gz[box]
    old = gaussian_filter(h, 10)[box]; base, wz = open_slope(x, z); n = fbm(x, z, 380, 4, .55, 461)
    flank = ss(2060, 2560, x + 300 * n + 120 * fbm(x, z, 150, 3, .5, 463)) ** .8; m = old + (base - old) * flank; log('open slope', m.min(), m.max())
    full = np.ascontiguousarray(h.copy()); full[box] = m; C = [channel(c, full) for c in CANYONS]
    for c in C: c['tree'] = cKDTree(c['P']); log(c['name'], '%d m, %d falls' % (c['L'][-1], len(c['fallen'])), [f[2] for f in c['fallen']])
    # Weather: gullies that all lead into the canyons.
    pre, _, _ = carve(m, x, z, C, .6); full[box] = pre; H = np.ascontiguousarray(cv2.resize(full, (N // 2, N // 2), interpolation=cv2.INTER_AREA)); H1 = H.copy(); K = cv2.resize((w > .3).astype(np.float64), (N // 2, N // 2)) * .05; X2, Z2 = gx[::2, ::2], gz[::2, ::2]; K *= (.12 + .88 * ss(-.18, .28, fbm(X2, Z2, 900, 3, .5, 415))) * (Z2 < 880); K += .05 * ss(2620, 2380, X2) * (cv2.resize(w, (N // 2, N // 2)) > .3); lim = np.full_like(H, 1.35); guide = gaussian_filter(H, 20)
    for it in range(16):
        rec, order, f = flow_order(H); stream_power(H, rec, order, 2 * cell, np.ascontiguousarray(K), .46, 1., np.full_like(H, -400.)); H += (guide - gaussian_filter(H, 20)) * .14 * (K > 0); talus(H, lim, .10, 1, 2 * cell)
    worn = cv2.resize(H - H1, (N, N), interpolation=cv2.INTER_CUBIC)[box]; m = m + worn * ss(-4450, -4000, z); log('weather', worn.min(), worn.max())
    r = strata(m, x, z, cell); r = r + ss(900, 700, wz) * 3.2 * fbm(x, z, 44, 3, .5, 462); TW = towers(C); r = blocks(r, x, z, TW); r, d, bed = carve(r, x, z, C); r = strata(r, x, z, cell, .75 * ss(26, 60, d) * (1 - ss(170, 260, d))); log('canyons', r.min(), r.max(), len(TW))
    b = np.hypot(x - BEACH[0], z - BEACH[1]) + 26 * fbm(x, z, 130, 3, .5, 464) * ss(100, 180, np.hypot(x - BEACH[0], z - BEACH[1]))          # a level field of sand, and the spit it lies on
    far_ = np.maximum(b - BEACH[2], 0); spit = 6.5 - .042 * far_ - .00016 * far_ ** 2; wash = ss(9, 24, d); r = np.where(b < 420, np.maximum(r, np.minimum(spit, 6.5) * wash - 3 * (1 - wash)), r); r = r + (6.5 - r) * (1 - ss(BEACH[2], BEACH[2] + 70, b)) * wash
    r = gaussian_filter(r, .62); g = h.copy(); g[box] = h[box] + (r - h[box]) * ss(0, 1, w[box]); SIDE, wet = creeks(g, C, w); r = g[box]; g = h.copy(); k = ss(0, 1, w[box]); g[box] = h[box] + (r - h[box]) * k
    # The outer map, and one shared edge.
    X, Z = np.meshgrid(fx0 + (np.arange(N) + .5) * fc, fz0 + (np.arange(N) + .5) * fc); W = redland(X, Z); a0 = int(np.argmax(W.max(0) > 0)); a1 = N - int(np.argmax(W.max(0)[::-1] > 0)); b0, b1 = np.where(W.max(1) > 0)[0][[0, -1]]; box = np.s_[b0:b1 + 1, a0:a1]
    rf, _ = open_slope(X[box], Z[box]); o = gaussian_filter(far, 3)[box]; rf = o + (rf - o) * ss(2060, 2560, X[box]) ** .8; rf = strata(rf, X[box], Z[box], fc, .8); f = far.copy(); f[box] = far[box] + (rf - far[box]) * ss(0, 1, W[box])
    e = np.minimum(np.minimum(gx - X0, X0 + SPAN - gx), np.minimum(gz - Z0, Z0 + SPAN - gz)); up = cv2.remap(f.astype(np.float32), ((gx - fx0) / fc - .5).astype(np.float32), ((gz - fz0) / fc - .5).astype(np.float32), cv2.INTER_LINEAR).astype(np.float64)
    g = np.where(w > 0, up + (g - up) * ss(0, 260, e), g)
    np.savez(T + 'stage2.npz', h=g.astype(np.float32), far=f.astype(np.float32)); np.savez(T + 'canyons.npz', **{c['name'] + '_' + k: c[k] for c in C for k in ('P', 'bed', 'w', 'L')}, towers=np.array(TW), wet=wet.astype(np.float32), n=len(SIDE), **{'side%d' % i: a for i, a in enumerate(SIDE)}); log('shape', len(SIDE), 'creeks')
    return C
col = lambda r, g, b: np.array([r, g, b], np.float32)
def lay(img, c, a): img += (c - img) * np.clip(a, 0, 1)[..., None].astype(np.float32)
def srgb(img): img = np.clip(img, .004, .95); return (np.where(img < .0031308, img * 12.92, 1.055 * img ** (1 / 2.4) - .055) * 255 + .5).astype(np.uint8)
def sandstone(y, wob):
    """Colour of the beds by height. strata() in src/ground.js draws the same rock up close."""
    q = (y + 9 * wob).ravel(); z0 = np.zeros((1, q.size)); n = lambda w, sd: fbm(q.reshape(1, -1), z0, w, 3, .6, sd)[0].reshape(y.shape)
    a, b, c = n(150, 501), n(44, 502), n(15, 503); img = np.empty(y.shape + (3,), np.float32); img[:] = col(.300, .112, .052)
    lay(img, col(.385, .175, .088), ss(-.05, .35, a + .4 * b)); lay(img, col(.450, .285, .170), .85 * ss(.22, .42, b + .3 * c)); lay(img, col(.175, .058, .034), .8 * ss(.12, .40, -b + .35 * c)); return img * (1 + .30 * c)[..., None]
def waters():
    q = np.load(T + 'canyons.npz'); return q, [q[c['name'] + '_P'] for c in CANYONS], [q['side%d' % i] for i in range(int(q['n']))]
def paint():
    q = np.load(T + 'stage2.npz'); h, far = q['h'].astype(np.float64), q['far'].astype(np.float64); m = {k: v.astype(np.float64) for k, v in np.load(T + 'alpine_maps.npz').items()}; Q, rivers, side = waters(); land = redland(gx, gz)
    x, z = gx, gz; f1, f2, f3 = (fbm(x, z, w, 4, .55, 510 + i) for i, w in enumerate((420, 95, 27)))
    red = np.clip(ss(.30, .70, land + .30 * f1 + .16 * f2), 0, 1) * (land > .02); gy, gx_ = np.gradient(h, cell); slope = np.hypot(gx_, gy); gyb, gxb = np.gradient(gaussian_filter(h, 2.5), cell); sb = np.hypot(gxb, gyb)
    q = np.stack([x.ravel(), z.ravel()], 1); d = cKDTree(np.vstack(rivers)).query(q, workers=2, distance_upper_bound=300)[0].reshape(x.shape); d = np.where(land > 0, np.minimum(d, 300), 300); ds = np.minimum(cKDTree(np.vstack(side)[:, :2]).query(q, workers=2, distance_upper_bound=300)[0].reshape(x.shape), 300); field = np.hypot(x - BEACH[0], z - BEACH[1])
    wet = gaussian_filter(np.clip((Q['wet'].astype(np.float64) - 3.5) / 1.5, 0, 1), 3); shore = ss(40, 9, h) * (field < 420)
    # Green where water gathers, on the ledges of the canyons and in drifts between. The dry spurs stay red.
    lush = ss(-.02, .46, .16 + .55 * f1 + .30 * f2 + 1.5 * wet * .5 + .55 * np.exp(-(d / 75) ** 2) + .40 * np.exp(-(ds / 40) ** 2) + .16 * ss(700, 150, h) + .12 * ss(1500, 2300, h)) * (1 - ss(.85, 1.15, sb)) * (1 - shore)
    rock = gaussian_filter(ss(.92, 1.25, slope + .22 * f3 + .10 * f2), .8); rubble = gaussian_filter(np.maximum(ss(.50, .72, sb + .16 * f2) * (1 - ss(1.0, 1.3, sb)) * (1 - .75 * lush), .9 * (1 - ss(6, 15, d + 7 * f3))), 1)
    wood = lush * ss(-.16, .22, f2 + .7 * f1 + .25 * np.exp(-(d / 90) ** 2) + .1) * (1 - ss(.80, 1.10, slope)) * ss(9, 16, d) * ss(4, 9, ds) * (field > BEACH[2] + 60) * (h > 4)
    for k, v in dict(rock=rock, scree=rubble, snow=0 * h, wood=.80 * wood, farm=0 * h, bed=0 * h, f2=f2, f3=f3).items(): m[k] = m[k] + (v - m[k]) * red
    m['slope'] = slope; m['snow'] *= 1 - ss(.02, .3, land); m['lush'] = lush * red
    for k in ('trail', 'lane', 'pad', 'road'): m[k] = np.where(land > 0, 99, m[k])
    wood = m['wood']; canopy = gaussian_filter(wood, .8) * (7 + 15 * ss(1300, 500, h) * (1 - red) + 13 * red); S = np.array(SUN) / np.linalg.norm(SUN); near_ = cv2.dilate((land > 0).astype(np.uint8), np.ones((3, 3)), iterations=190) > 0          # the red walls throw shade beyond the edge
    sun = sunlight(h, h + canopy, cell, S, far, fc, 2 * SPAN); osun = sunlight(h + 6, h, cell, S, far, fc, 2 * SPAN); sky = skylight(np.maximum(h, 0), cell); sky = gaussian_filter(sky, .7) * (1 - .30 * gaussian_filter(wood, 1))
    for k, v in dict(sun=sun, open_sun=osun, sky=sky).items(): m[k] = np.where(near_, v, m[k])
    m['far_sun'], m['far_sky'] = sunlight(far, far, fc, S, far, fc, 0.), skylight(np.maximum(far, 0), fc); log('light')
    np.savez(T + 'maps.npz', **{k: v.astype(np.float32) for k, v in m.items()})
    # The ground photograph.
    M = 4096; ground = np.load(T + 'alpine_ground.npy'); src = {k: v.astype(np.float32) for k, v in dict(h=h, sb=sb, rock=rock, wood=wood, lush=lush, d=d, ds=ds, f1=f1, red=red, shore=shore, field=np.minimum(field, 900)).items()}; i0 = int(np.argmax(red.max(0) > 0)) * 2
    for top in range(0, M, 512):
        X, Zz = np.meshgrid(X0 + (np.arange(i0, M) + .5) * SPAN / M, Z0 + (np.arange(top, top + 512) + .5) * SPAN / M)
        mx, mz = np.meshgrid(((np.arange(i0, M) + .5) * N / M - .5).astype(np.float32), ((np.arange(top, top + 512) + .5) * N / M - .5).astype(np.float32)); U = {k: cv2.remap(v, mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) for k, v in src.items()}
        if U['red'].max() < .01: continue
        e1, e2, e3, e4 = (fbm(X, Zz, w, o, g, sd).astype(np.float32) for w, o, g, sd in ((38, 4, .6, 521), (11, 2, .7, 522), (170, 4, .55, 523), (620, 4, .5, 524)))
        img = np.empty(X.shape + (3,), np.float32); img[:] = col(.335, .150, .072)
        lay(img, col(.410, .215, .115), ss(-.05, .45, e4 + .5 * e3)); lay(img, col(.235, .092, .045), .7 * ss(.05, .5, -e4 + .6 * e3 + .3 * e1))
        lay(img, col(.165, .150, .075), .62 * ss(.05, .42, e3 + .45 * e1 + .25 * U['f1']) * (1 - ss(.45, .85, U['sb'])))          # sage and dry grass in drifts
        img *= (1 + .17 * e2 + .16 * e1)[..., None]; beds_ = sandstone(U['h'].astype(np.float64), e1)
        lay(img, beds_ * .55 + col(.19, .082, .042) * .45 * (1 + .5 * e2)[..., None], ss(.55, .85, U['sb'] + .10 * e1))
        # Grass: rank and dark in the wet, straw-gold and flowering on the open slopes, thinning out into the sand.
        g_ = ss(.30, .62, U['lush'] + .22 * e1 + .14 * e2); turf = np.empty_like(img); turf[:] = col(.098, .128, .034); lay(turf, col(.215, .185, .060), .8 * ss(.02, .40, e3 + .3 * e1 - .4 * U['wood'])); lay(turf, col(.052, .088, .026), .7 * ss(.1, .5, -e3 + .5 * e1 + .5 * U['wood'])); lay(turf, col(.250, .150, .060), .35 * ss(.25, .5, -e4 + .5 * e1)); turf *= (1 + .22 * e2 + .16 * e1)[..., None]
        lay(img, turf, .96 * g_); lay(img, col(.060, .062, .028) * (1 + .4 * e2)[..., None], .75 * ss(.35, .75, U['wood'] + .15 * e1))          # needles and moss under the trees
        lay(img, beds_, ss(.40, .58, U['rock'] + .25 * e2))
        lay(img, col(.300, .205, .130) * (1 + .1 * e2)[..., None], (1 - ss(6, 12, U['d'] + 5 * e1)) * .85); lay(img, col(.070, .105, .032), .8 * (1 - ss(3, 9, U['ds'] + 3 * e1)))
        lay(img, col(.480, .325, .205) * (1 + .06 * e2)[..., None], np.maximum(1 - ss(BEACH[2] - 8, BEACH[2] + 30, U['field'] + 12 * e1), U['shore'] * ss(-6, 1, U['h']))); lay(img, col(.10, .085, .060), 1 - ss(-22, 0, U['h']))
        a = ss(.38, .62, U['red'] + .22 * e1 + .10 * e2)[..., None].astype(np.float32) * (U['red'] > .02)[..., None]; g = ground[top:top + 512, i0:].astype(np.float32); ground[top:top + 512, i0:] = np.clip(g + (srgb(img).astype(np.float32) - g) * a + .5, 0, 255).astype(np.uint8)
    np.save(T + 'ground.npy', ground); log('ground')
    X, Zz = np.meshgrid(fx0 + (np.arange(N) + .5) * fc, fz0 + (np.arange(N) + .5) * fc); W = redland(X, Zz); e3, e4 = fbm(X, Zz, 420, 4, .55, 523), fbm(X, Zz, 1500, 4, .5, 524); R_ = ss(.35, .65, W + .3 * e3 * (W > .02)); gy, gx_ = np.gradient(far, fc); sl = np.hypot(gx_, gy)
    img = np.empty(X.shape + (3,), np.float32); img[:] = col(.320, .142, .068); lay(img, col(.395, .205, .110), ss(-.05, .45, e4 + .5 * e3)); green = ss(-.15, .30, e3 + .4 * e4) * (1 - ss(.75, 1.05, sl)); lay(img, col(.105, .125, .040), .9 * green); lay(img, sandstone(far, e3), ss(.65, .95, sl))
    g = np.load(T + 'alpine_fargound.npy').astype(np.float32); np.save(T + 'fargound.npy', np.clip(g + (srgb(img) - g) * R_[..., None] + .5, 0, 255).astype(np.uint8)); w = np.load(T + 'alpine_farwoods.npy'); np.save(T + 'farwoods.npy', (w * (1 - R_) + R_ * .75 * green * ss(0, .3, e4 + e3)).astype(np.float32)); log('far')
def plant():
    m = np.load(T + 'maps.npz'); h = np.load(T + 'stage2.npz')['h']; rng = np.random.default_rng(78); Q, rivers, side = waters()
    def scatter(step, x0, x1, z0, z1):
        x, z = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step)); return (x + rng.uniform(-.48, .48, x.shape) * step).ravel(), (z + rng.uniform(-.48, .48, z.shape) * step).ravel()
    noise = lambda x, z, w, s: fbm(x.reshape(1, -1), z.reshape(1, -1), w, 3, seed=s)[0]; RT, ST = cKDTree(np.vstack(rivers)), cKDTree(np.vstack(side)[:, :2]); clear = lambda x, z, gap: np.hypot(x - BEACH[0], z - BEACH[1]) > BEACH[2] + gap
    old = np.load(T + 'alpine_trees.npy'); edge = redland(old[:, 0], old[:, 1]) + .25 * noise(old[:, 0], old[:, 1], 140, 531); keep = edge < rng.uniform(.18, .55, len(old)); old = old[keep & (redland(old[:, 0], old[:, 1]) < .9)]
    # The woods: firs and spruces that grow very tall out of the wind, gold larches among them, cottonwoods by the water.
    x, z = scatter(8.4, 1900, 5080, -4700, 2900); land = redland(x, z); w = at(m['wood'], x, z); d, ds = RT.query(np.stack([x, z], 1))[0], ST.query(np.stack([x, z], 1))[0]; sky = at(m['sky'], x, z); y = at(h, x, z); sl = at(m['slope'], x, z)
    ok = (land > .8) & (rng.random(x.size) < 1.15 * w) & (sl < 1.15) & (y > 3) & clear(x, z, 60) & (d > 11) & (ds > 5); x, z, d, ds, sky, y, land = (v[ok] for v in (x, z, d, ds, sky, y, land)); u = rng.random(x.size); grove = noise(x, z, 260, 534); tall = np.clip(.5 + 1.1 * (1 - sky) + .7 * noise(x, z, 340, 535), .25, 1.35)
    damp = np.minimum(d, ds + 8) < 34; kind = np.where(damp & (u < .55), 3, np.where(grove > .16, 5, np.where(grove < -.14, 2, np.where(u < .5, 0, 1))))
    size = np.where(kind == 3, 17 * np.exp(rng.normal(0, .25, x.size)), np.where(kind == 2, 23, np.where(kind == 5, 26, 32)) * tall * np.exp(rng.normal(0, .24, x.size))) * (1 - .35 * ss(1900, 2700, y)); young = rng.random(x.size) < .18; size = np.where(young, size * .4, size); a = np.stack([x, z, np.clip(size, 3, 58), kind, at(m['open_sun'], x, z)], 1)
    # Junipers and stunted pines hold on where it is dry, right up the ledges.
    x, z = scatter(13, 1900, 5080, -4700, 2900); land = redland(x, z); sl = at(m['slope'], x, z); y = at(h, x, z); d = RT.query(np.stack([x, z], 1))[0]; p = (.34 * ss(-.05, .40, noise(x, z, 210, 532) + .5 * noise(x, z, 60, 533)) + .07) * (1 - ss(1.1, 1.5, sl)) * (at(m['wood'], x, z) < .3)
    ok = (rng.random(x.size) < p) & (land > .7) & (d > 16) & (y > 4) & clear(x, z, 60); b = np.stack([x, z, np.clip(4.4 * np.exp(rng.normal(0, .42, x.size)), 1.6, 13), np.where(rng.random(x.size) < .06, 4, 2), at(m['open_sun'], x, z)], 1)[ok]
    trees = pack(np.vstack([old, a, b]), T + 'trees.bin', rng); np.save(T + 'trees.npy', trees); print('trees', len(old), len(a), len(b), 'tall', (a[:, 2] > 35).sum())
    S = np.array(SUN) / np.linalg.norm(SUN); flat = np.hypot(S[0], S[2]); np.save(T + 'treeshade.npy', np.exp(-1.5 * shade(trees[:, :4].astype(np.float64), cell, S[0] / flat, S[2] / flat, S[1] / flat)) * .85 + .15)
    # Boulders below the walls, in the rivers, and a few great ones to steer round.
    old = np.load(T + 'alpine_rocks.npy'); old = old[redland(old[:, 0], old[:, 1]) < .5]; x, z = scatter(11, 2100, 5080, -4680, 1500); sl = at(m['slope'], x, z); d = RT.query(np.stack([x, z], 1))[0]
    p = .15 * at(m['scree'], x, z) * (sl < 1.1) + .012 + .28 * np.exp(-(np.maximum(d - 5, 0) / 7) ** 2) * (d > 3); ok = (rng.random(x.size) < p * (redland(x, z) > .7)) & (at(h, x, z) > .5) & (sl < 1.4) & clear(x, z, 6); x, z = x[ok], z[ok]
    new = np.stack([x, z, np.clip(np.exp(rng.normal(.45, .95, x.size)), .35, 19), rng.integers(0, 6, x.size), at(m['sun'], x, z)], 1); rocks = pack(np.vstack([old, new]), T + 'rocks.bin', rng); np.save(T + 'rocks.npy', rocks); print('rocks', len(old), len(new))
    # Rivers and creeks for the game: x, z, half width, every 5 m, down to the sea.
    P = json.load(open('public/world/places.json')); run = []
    def course(p, half):
        """Points close together where the water falls, far apart where it runs."""
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.arange(0, L[-1], 1.0); y = at(h, np.interp(t, L, p[:, 0]), np.interp(t, L, p[:, 1])); steep = np.abs(np.gradient(gaussian_filter1d(y, 2))); near_ = cv2.dilate((steep > .55).astype(np.uint8), np.ones((25, 1), np.uint8)).ravel(); keep = []; last = -99
        for i in range(len(t)):
            if t[i] - last >= (3.5 if near_[i] else 9.0): keep.append(i); last = t[i]
        k = t[keep]; x, z, w = np.interp(k, L, p[:, 0]), np.interp(k, L, p[:, 1]), np.interp(k, L, half); return [[round(float(a), 1), round(float(b), 1), round(float(c), 1)] for a, b, c in zip(x, z, w) if b > -4580]
    for c in CANYONS: run.append(course(Q[c['name'] + '_P'], water(dict(c, L=Q[c['name'] + '_L']))))
    P['river'] = run[0]; P['creeks'] = run[1:] + [course(s[:, :2], s[:, 2]) for s in side]; json.dump(P, open('public/world/places.json', 'w'), separators=(',', ':')); log('plants')
def clear():
    """Fell the trees that stand in the way of a dive through a rock. Run after stone.py."""
    import re
    S = json.load(open('public/world/stone.json'))['formations']; src = open('src/holes.js').read(); mid = {k: (float(a), float(b)) for k, a, b in re.findall(r"(\w+): \['.*?', (-?[\d.]+), (-?[\d.]+)\]", src)}; h = np.load(T + 'stage2.npz')['h']; t = np.load(T + 'trees.npy').astype(np.float64); top = at(h, t[:, 0], t[:, 1]) + t[:, 2]; gone = np.zeros(len(t), bool)
    for n, x, y, z, yaw, sc, _, flip in S:
        if n not in mid or max(redland(x, z), frostland(x, z)) < .5: continue
        dx, dz = t[:, 0] - x, t[:, 1] - z; near_ = np.hypot(dx, dz) < 300; u, v = dx * np.cos(yaw) - dz * np.sin(yaw) - mid[n][0] * sc * flip, dx * np.sin(yaw) + dz * np.cos(yaw); eye = y + mid[n][1] * sc
        gone |= near_ & (np.abs(u) < 13 + 6 * sc + .16 * t[:, 2]) & (v > -260) & (v < 110) & (top > np.where(v < 0, eye - v / 2.7, eye - v / 2.4) - 9)
    # The last glide of the ridge line comes in low over the wood above the barn: nothing tall there.
    a, b = np.array((-172., -3080.)), np.array((-122., -3290.)); k = np.clip(((t[:, :2] - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); gone |= (np.hypot(*(t[:, :2] - a - k[:, None] * (b - a)).T) < 22) & (t[:, 2] > 15)
    print('felled', gone.sum()); rng = np.random.default_rng(79); t = pack(t[~gone], T + 'trees.bin', rng); np.save(T + 'trees.npy', t); S_ = np.array(SUN) / np.linalg.norm(SUN); flat = np.hypot(S_[0], S_[2]); np.save(T + 'treeshade.npy', np.exp(-1.5 * shade(t[:, :4], cell, S_[0] / flat, S_[2] / flat, S_[1] / flat)) * .85 + .15)
if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('shape', 'all'): shape()
    if what in ('paint', 'all'): paint()
    if what in ('plant', 'paint', 'all'): plant()
    if what == 'clear': clear()
