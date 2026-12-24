"""Red Rim: canyon country on the east side of the mountain.

Works on what shape.py, far.py, paint.py and plants.py left in /tmp/mt and
changes only the ground east of `redland()` in layout.py. Run it after them:
    python3 tools/mountain/redrock.py shape | paint | all
"""
import numpy as np, cv2, sys, json, os, shutil
sys.path.insert(0, 'tools/mountain')
from shape import *
from bake import sunlight, skylight, shade, pack
cell = SPAN / N; F = SPAN * 5; fc = F / N; fx0, fz0 = X0 - 2 * SPAN, Z0 - 2 * SPAN
T = '/tmp/mt/'
for f in ('stage2.npz', 'maps.npz', 'ground.npy', 'fargound.npy', 'farwoods.npy', 'trees.npy', 'rocks.npy', 'treeshade.npy'):
    k = T + 'alpine_' + f
    if not os.path.exists(k): shutil.copy(T + f, k)          # what the other scripts made, untouched
def lerp(v, pts):
    p = np.array(pts, float); o = np.argsort(p[:, 0]); return np.interp(v, p[o, 0], p[o, 1])
def smooth_step_path(points, n=8):
    return curve(points, 2.0)

# The river: x, z, height of its bed. Steep places are falls.
RIVER = [(3120, 470, 1205), (3075, 330, 1150), (2960, 200, 1105), (2925, 40, 1050), (2990, -110, 1000), (2972, -170, 984), (2966, -186, 906), (2915, -300, 880), (2790, -500, 836),
         (2700, -760, 780), (2745, -1000, 738), (2835, -1190, 704), (2852, -1222, 700), (2858, -1238, 612), (2905, -1390, 592), (3000, -1560, 566), (2985, -1740, 542), (2880, -1900, 524), (2800, -2040, 512), (2745, -2190, 494),
         (2738, -2262, 486), (2738, -2276, 452), (2742, -2316, 447), (2742, -2328, 424), (2746, -2372, 419), (2748, -2384, 398), (2790, -2560, 380), (2900, -2760, 352), (3000, -3000, 316), (3040, -3230, 284), (2960, -3440, 252),
         (2820, -3640, 214), (2790, -3860, 172), (2860, -4080, 126), (2900, -4290, 74), (2870, -4480, 24), (2850, -4600, 4), (2840, -4760, -8), (2840, -4900, -22)]
BAR = (2885, -1905, 95)                                    # the landing field on the river bar: x, z, radius
WIDE = [(500, 20), (200, 26), (-100, 24), (-300, 34), (-700, 26), (-1100, 24), (-1300, 44), (-1600, 60), (-1900, 78), (-2150, 46), (-2400, 40), (-2700, 26), (-3000, 22), (-3400, 30), (-3900, 40), (-4300, 80), (-4600, 180), (-4900, 260)]
# Height of the benchland east of the canyon, by z, and of the rim behind it.
BENCH = [(2600, 2100), (1700, 2010), (1160, 1968), (1010, 1950), (520, 1330), (200, 1262), (-400, 1160), (-1000, 1050), (-1600, 940), (-2200, 846), (-2800, 762), (-3300, 690), (-3800, 610), (-4150, 520), (-4400, 330), (-4620, 60), (-4800, -40), (-5200, -160)]
BEDS = np.array([-400, -160, -20, 34, 84, 150, 196, 268, 318, 402, 452, 520, 566, 640, 690, 772, 842, 905, 985, 1046, 1130, 1180, 1262, 1330, 1392, 1950, 2010, 2095, 2170, 2260, 2400, 3000], float)
# Buttes and mesas: x, z, foot radii, turn, height over the bench, share of it that is sheer.
BUTTES = [(3610, -1985, 96, 60, .5, 235, .62), (4010, -2230, 88, 56, .35, 218, .62), (3860, -1560, 128, 98, 1.1, 205, .6), (4560, -2560, 300, 120, .25, 190, .58), (3470, -2560, 27, 22, .2, 168, .8), (3535, -2610, 17, 15, 1.2, 118, .82), (3590, -2650, 12, 11, 0, 74, .8),
          (4230, -3080, 82, 62, 2.0, 226, .62), (3560, -3330, 74, 40, .8, 150, .64), (4660, -3520, 170, 90, 1.4, 208, .6), (3900, -3700, 52, 38, .4, 172, .66), (4820, -1500, 190, 130, .7, 260, .6), (4350, -700, 120, 80, .3, 190, .6), (3700, -560, 54, 34, 1.7, 142, .66),
          (3380, -1080, 40, 26, .4, 120, .7), (2330, -2140, 60, 40, .2, 120, .66), (2300, -3150, 44, 30, 1.0, 120, .7)]
rs = np.random.default_rng(21)
for _ in range(34):                                          # and more towards the horizon
    x, z = rs.uniform(5250, 9400), rs.uniform(-3900, 2300); r = float(np.exp(rs.normal(4.9, .5))); BUTTES.append((x, z, r, r * rs.uniform(.45, .9), rs.uniform(0, 3), float(np.clip(rs.normal(230, 60), 110, 380)), .6))
SLOT = [(4060, -2930), (3930, -3010), (3830, -2960), (3730, -3040), (3650, -3010), (3560, -3090), (3470, -3060), (3370, -3140), (3270, -3120), (3170, -3200), (3060, -3215)]

R = curve(RIVER, 2.0)
from scipy.spatial import cKDTree
RT = cKDTree(R[:, :2]); from scipy.ndimage import gaussian_filter1d
RS = gaussian_filter1d(R[:, 2], 130, mode='nearest')          # the fall of the canyon as a whole, without its steps
def nearest(x, z):
    d, k = RT.query(np.stack([x.ravel(), z.ravel()], 1), workers=2); return d.reshape(x.shape), R[k, 2].reshape(x.shape), R[k, 1].reshape(x.shape), RS[k].reshape(x.shape)
def beds(m, steep):
    """Flat-lying rock: hard beds stand up as cliffs, soft ones run out as slopes."""
    k = np.clip(np.searchsorted(BEDS, m, side='right') - 1, 0, len(BEDS) - 2); a, b = BEDS[k], BEDS[k + 1]; t = (m - a) / (b - a)
    face = np.clip(13 * steep / (b - a), .05, .42); rise = np.where(b - a > 300, .22, np.where(k % 3 == 0, .52, .34))
    soft = np.clip(t / (1 - face), 0, 1); hard = np.clip((t - (1 - face)) / face, 0, 1)
    return a + (b - a) * (rise * soft ** 1.6 + (1 - rise) * hard)
def country(x, z, old, scale):
    """Height of the red country at (x, z). `old` is the alpine ground there, smoothed."""
    east = ss(-120, 260, x - lerp(z, [(p[1], p[0]) for p in RIVER]))
    n1, n2, n3 = fbm(x, z, 760, 4, .5, 401), fbm(x, z, 230, 4, .5, 402), fbm(x, z, 74, 3, .5, 403)
    d, bed, rz, _ = nearest(x, z)
    # Walls swing in and out: alcoves, buttresses and side gulches.
    f1, f2 = fbm(x, z, 420, 4, .52, 406), fbm(x, z, 420, 4, .52, 407); dw, _, rzw, bedw = nearest(x + 190 * f1 * ss(60, 260, d), z + 190 * f2 * ss(60, 260, d)); wide = lerp(rzw, WIDE)
    east = np.maximum(east, ss(250, 800, z)); bend = 230 * fbm(x, z, 980, 4, .5, 404) + 80 * n2; wz = z + bend
    bench = lerp(wz, BENCH) + (18 * n1 + 14 * n2) * ss(300, -300, z) + 90 * ss(4300, 5600, x) + 60 * fbm(x, z, 2600, 3, .5, 405) * ss(4800, 6500, x)
    side = np.maximum(old, np.minimum(bench, bedw + 210 + 110 * n1))        # the west side: old slopes, with a bench of their own
    m = side + (bench - side) * east
    # The canyon: walls in steps down to a floor that the river has made.
    e = np.maximum(np.where(d < 90, d, dw) - wide * (1 + .5 * n2), 0); wall = bed + (bedw - bed) * ss(30, 130, e) + 2.0 + (1.18 + .35 * n1) * e + 2.2 * np.maximum(e - 330, 0) + 70 * ss(0, 260, e) * n2 + 26 * n3 * ss(0, 60, e)
    m = np.minimum(m, wall)
    gy, gx = np.gradient(gaussian_filter(m, 2.2 * 5 / scale), scale); steep = np.clip(np.hypot(gx, gy), .02, 3)
    h = beds(m + 7 * n3 * ss(20, 90, e) * ss(.25, .8, steep), steep) + (1.3 * n3 + 2.2 * n2) * ss(60, 160, e)
    h = np.where(e < 60, bed + (h - bed) * ss(2, 46, e) + 1.2 * ss(0, 30, e), h)
    # Buttes: an apron of fallen rock, then a sheer block with a level top.
    for bx, bz, ra, rb, turn, tall, share in BUTTES:
        far_ = np.hypot(x - bx, z - bz) < max(ra, rb) * 2.2 + tall * 2.3
        if not far_.any(): continue
        X, Z = x[far_] - bx, z[far_] - bz; c, s = np.cos(turn), np.sin(turn); u, v = X * c + Z * s, -X * s + Z * c; a = np.arctan2(v / rb, u / ra)
        q = np.hypot(u / ra, v / rb); r0 = np.minimum(ra, rb) * (q - 1) * np.sqrt((ra * np.cos(a)) ** 2 + (rb * np.sin(a)) ** 2) / min(ra, rb)          # metres outside the block, about
        r0 = r0 + (.16 * min(ra, rb)) * fbm(x[far_], z[far_], max(26, min(ra, rb) * .9), 3, .55, 410) * 2 + 3.0 * n3[far_]
        ring = (r0 > 0) & (r0 < 60); g = float(np.median(h[far_][ring])) if ring.any() else float(np.median(h[far_])); top = g + tall; low = tall * (1 - share)
        k = np.minimum(1 - r0 / (low * 1.75), 1); apron = g + low * np.where(k > 0, np.maximum(k, 0) ** 1.3, k * 3)
        block = top - 3 * np.clip(r0 / 30 + 1, 0, 1) + 2.0 * n2[far_] - np.clip(r0 / 9, 0, 1) * tall * share
        ledge = np.where((r0 > -6) & (r0 < 3), -.16 * tall, 0)      # one bed gives way first
        h[far_] = np.maximum(h[far_], np.where(r0 < 9, np.maximum(block + ledge * (r0 > -4), apron), apron))
    # A side canyon, a dozen steps wide at the bottom, that he can walk up from
    # the river to the flats.
    if scale < 10:
        S = curve([(a, b, 0) for a, b in SLOT], 2.0); ds, ks = cKDTree(S[:, :2]).query(np.stack([x.ravel(), z.ravel()], 1), workers=2, distance_upper_bound=150); ds = np.minimum(ds, 150).reshape(x.shape); t = np.minimum(ks, len(S) - 1).reshape(x.shape) / len(S)
        floor_ = 742 + (296 - 742) * ss(.02, 1, t); w = 7.5 + 3 * ss(-.2, .4, n3) + 5 * ss(.9, 1, t); up = np.maximum(ds - w, 0); h = np.minimum(h, np.maximum(floor_, bed + 1.5) + up * (3.4 + 1.5 * n2) + 14 * ss(4, 9, up) * (.5 + n3) + 9999 * (ds > 146))
    # A level field of sand on the bar.
    b = np.hypot(x - BAR[0], z - BAR[1]); hb = float(nearest(np.array([[BAR[0]]]), np.array([[BAR[1]]]))[1][0, 0]) + 3.2; k = (1 - ss(BAR[2], BAR[2] + 55, b)) * ss(8, 22, d); h = h + (hb - h) * k
    # The river's own bed.
    half = 5.5 + 3.5 * ss(-1500, -4000, rz); h = np.minimum(h, bed + .4 + np.maximum(d - half, 0) * .35 + 4000 * ss(40, 60, d - half)); h = h - 1.3 * (1 - ss(half * .5, half * 1.1, d))
    return h, d, bed
def shape():
    q = np.load(T + 'alpine_stage2.npz'); h, far = q['h'].astype(np.float64), q['far'].astype(np.float64)
    x, z = np.meshgrid(X0 + (np.arange(N) + .5) * cell, Z0 + (np.arange(N) + .5) * cell); w = redland(x, z)
    old = gaussian_filter(h, 16); i0 = int(np.argmax(w.max(0) > 0)); j0, j1 = np.where(w.max(1) > 0)[0][[0, -1]]; box = np.s_[j0:j1 + 1, i0:]
    r, d, bed = country(x[box], z[box], old[box], cell); r = gaussian_filter(r, .75)
    g = h.copy(); k = ss(0, 1, w[box]); g[box] = h[box] + (r - h[box]) * k; log('canyon', r.min(), r.max())
    # The outer map, and one shared edge.
    X, Z = np.meshgrid(fx0 + (np.arange(N) + .5) * fc, fz0 + (np.arange(N) + .5) * fc); W = redland(X, Z); i0 = int(np.argmax(W.max(0) > 0)); i1 = N - int(np.argmax(W.max(0)[::-1] > 0)); j0, j1 = np.where(W.max(1) > 0)[0][[0, -1]]; box = np.s_[j0:j1 + 1, i0:i1]
    rf, _, _ = country(X[box], Z[box], gaussian_filter(far, 4)[box], fc); f = far.copy(); f[box] = far[box] + (rf - far[box]) * ss(0, 1, W[box])
    e = np.minimum(np.minimum(x - X0, X0 + SPAN - x), np.minimum(z - Z0, Z0 + SPAN - z)); up = cv2.remap(f.astype(np.float32), ((x - fx0) / fc - .5).astype(np.float32), ((z - fz0) / fc - .5).astype(np.float32), cv2.INTER_LINEAR).astype(np.float64)
    g = np.where(w > 0, up + (g - up) * ss(0, 150, e), g)
    np.savez(T + 'stage2.npz', h=g.astype(np.float32), far=f.astype(np.float32)); log('shape')
    return g, f
col = lambda r, g, b: np.array([r, g, b], np.float32)
def lay(img, c, a): img += (c - img) * np.clip(a, 0, 1)[..., None].astype(np.float32)
def srgb(img): img = np.clip(img, .004, .95); return (np.where(img < .0031308, img * 12.92, 1.055 * img ** (1 / 2.4) - .055) * 255 + .5).astype(np.uint8)
def sandstone(y, wob):
    """Colour of the beds by height. strata() in src/ground.js draws the same rock up close."""
    q = (y + 9 * wob).ravel(); z0 = np.zeros((1, q.size)); n = lambda w, sd: fbm(q.reshape(1, -1), z0, w, 3, .6, sd)[0].reshape(y.shape)
    a, b, c = n(150, 501), n(44, 502), n(15, 503); img = np.empty(y.shape + (3,), np.float32); img[:] = col(.300, .112, .052)
    lay(img, col(.385, .175, .088), ss(-.05, .35, a + .4 * b)); lay(img, col(.450, .285, .170), .85 * ss(.22, .42, b + .3 * c)); lay(img, col(.175, .058, .034), .8 * ss(.12, .40, -b + .35 * c)); return img * (1 + .30 * c)[..., None]
def paint():
    q = np.load(T + 'stage2.npz'); h, far = q['h'].astype(np.float64), q['far'].astype(np.float64); m = {k: v.astype(np.float64) for k, v in np.load(T + 'alpine_maps.npz').items()}
    x, z = np.meshgrid(X0 + (np.arange(N) + .5) * cell, Z0 + (np.arange(N) + .5) * cell); f1, f2, f3 = (fbm(x, z, w, 4, .55, 510 + i) for i, w in enumerate((420, 95, 27)))
    red = np.clip(ss(.30, .70, redland(x, z) + .30 * f1 + .16 * f2), 0, 1) * (redland(x, z) > .02); gy, gx = np.gradient(h, cell); slope = np.hypot(gx, gy); gyb, gxb = np.gradient(gaussian_filter(h, 2.5), cell); sb = np.hypot(gxb, gyb)
    d, bed, _, _ = nearest(x, z); d = np.where(redland(x, z) > 0, d, 999)
    rock = gaussian_filter(ss(.80, 1.15, slope + .22 * f3 + .10 * f2), .8); rubble = gaussian_filter(np.maximum(ss(.34, .50, sb + .16 * f2) * (1 - ss(.9, 1.2, sb)), .9 * (1 - ss(7, 17, d + 7 * f3))), 1)
    grove = ss(.02, .30, f2 + .55 * f1 + .1) * ss(7, 12, d) * (1 - ss(16, 34, d + 8 * f3)) * (1 - ss(.25, .5, slope)) * (np.hypot(x - BAR[0], z - BAR[1]) > BAR[2] + 14) * (h > 3)
    for k, v in dict(rock=rock, scree=rubble, snow=0 * h, wood=.62 * grove, farm=0 * h, bed=0 * h, f2=f2, f3=f3).items(): m[k] = m[k] + (v - m[k]) * red
    m['slope'] = slope; m['snow'] *= 1 - ss(.02, .3, redland(x, z))
    for k in ('trail', 'lane', 'pad', 'road'): m[k] = np.where(redland(x, z) > 0, 99, m[k])
    wood = m['wood']; canopy = gaussian_filter(wood, .8) * (7 + 15 * ss(1300, 500, h)) * (1 - .4 * red); S = np.array(SUN) / np.linalg.norm(SUN); near_ = redland(x, z) > 0
    near_ = cv2.dilate(near_.astype(np.uint8), np.ones((3, 3)), iterations=130) > 0          # the mesas throw shade beyond the edge
    sun = sunlight(h, h + canopy, cell, S, far, fc, 2 * SPAN); osun = sunlight(h + 6, h, cell, S, far, fc, 2 * SPAN); sky = skylight(np.maximum(h, 0), cell); sky = gaussian_filter(sky, .7) * (1 - .30 * gaussian_filter(wood, 1))
    for k, v in dict(sun=sun, open_sun=osun, sky=sky).items(): m[k] = np.where(near_, v, m[k])
    fsun, fsky = sunlight(far, far, fc, S, far, fc, 0.), skylight(np.maximum(far, 0), fc); m['far_sun'], m['far_sky'] = fsun, fsky; log('light')
    np.savez(T + 'maps.npz', **{k: v.astype(np.float32) for k, v in m.items()})
    # The ground photograph.
    M = 4096; ground = np.load(T + 'alpine_ground.npy'); src = {k: v.astype(np.float32) for k, v in dict(h=h, sl=slope, sb=sb, rock=rock, rubble=rubble, grove=grove, d=np.minimum(d, 300), f1=f1, f2=f2, red=red).items()}; i0 = int(np.argmax(red.max(0) > 0)) * 2
    for top in range(0, M, 512):
        X, Zz = np.meshgrid(X0 + (np.arange(i0, M) + .5) * SPAN / M, Z0 + (np.arange(top, top + 512) + .5) * SPAN / M)
        mx, mz = np.meshgrid(((np.arange(i0, M) + .5) * N / M - .5).astype(np.float32), ((np.arange(top, top + 512) + .5) * N / M - .5).astype(np.float32)); U = {k: cv2.remap(v, mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) for k, v in src.items()}
        if U['red'].max() < .01: continue
        e1, e2, e3, e4 = (fbm(X, Zz, w, o, g, sd).astype(np.float32) for w, o, g, sd in ((38, 4, .6, 521), (11, 2, .7, 522), (170, 4, .55, 523), (620, 4, .5, 524)))
        img = np.empty(X.shape + (3,), np.float32); img[:] = col(.335, .150, .072)
        lay(img, col(.410, .215, .115), ss(-.05, .45, e4 + .5 * e3)); lay(img, col(.235, .092, .045), .7 * ss(.05, .5, -e4 + .6 * e3 + .3 * e1))
        # Sage and dry grass gather in drifts; washes run pale between them.
        lay(img, col(.165, .150, .075), .62 * ss(.05, .42, e3 + .45 * e1 + .25 * U['f1']) * (1 - ss(.25, .55, U['sb'])))
        wash = np.abs(fbm(X + 60 * e3, Zz + 60 * e3, 520, 3, .5, 525)); lay(img, col(.455, .285, .175), .8 * (1 - ss(.012, .050, wash + .012 * e1)) * (1 - ss(.2, .45, U['sb'])))
        img *= (1 + .17 * e2 + .16 * e1)[..., None]; beds_ = sandstone(U['h'].astype(np.float64), e1)
        lay(img, beds_ * .55 + col(.19, .082, .042) * .45 * (1 + .5 * e2)[..., None], ss(.30, .55, U['sb'] + .10 * e1))
        lay(img, beds_, ss(.40, .58, U['rock'] + .25 * e2))
        # By the water: willows and grass, damp sand, a pale bar.
        lay(img, col(.105, .150, .042) * (1 + .4 * e2)[..., None], .85 * ss(.12, .5, U['grove'] + .2 * e1)); lay(img, col(.400, .265, .165) * (1 + .1 * e2)[..., None], (1 - ss(8, 15, U['d'] + 5 * e1)) * .85)
        lay(img, col(.445, .275, .160) * (1 + .06 * e2)[..., None], 1 - ss(BAR[2] - 8, BAR[2] + 26, np.hypot(X - BAR[0], Zz - BAR[1]) + 12 * e1)); lay(img, col(.10, .085, .060), 1 - ss(-22, 0, U['h']))
        a = ss(.38, .62, U['red'] + .22 * e1 + .10 * e2)[..., None].astype(np.float32) * (U['red'] > .02)[..., None]; g = ground[top:top + 512, i0:].astype(np.float32); ground[top:top + 512, i0:] = np.clip(g + (srgb(img).astype(np.float32) - g) * a + .5, 0, 255).astype(np.uint8)
    np.save(T + 'ground.npy', ground); log('ground')
    X, Zz = np.meshgrid(fx0 + (np.arange(N) + .5) * fc, fz0 + (np.arange(N) + .5) * fc); e3, e4 = fbm(X, Zz, 420, 4, .55, 523), fbm(X, Zz, 1500, 4, .5, 524); R_ = ss(.35, .65, redland(X, Zz) + .3 * e3 * (redland(X, Zz) > .02)); gy, gx = np.gradient(far, fc); sl = np.hypot(gx, gy)
    img = np.empty(X.shape + (3,), np.float32); img[:] = col(.320, .142, .068); lay(img, col(.395, .205, .110), ss(-.05, .45, e4 + .5 * e3)); lay(img, col(.170, .140, .072), .5 * ss(.1, .4, e3)); lay(img, sandstone(far, e3), ss(.30, .60, sl))
    g = np.load(T + 'alpine_fargound.npy').astype(np.float32); np.save(T + 'fargound.npy', np.clip(g + (srgb(img) - g) * R_[..., None] + .5, 0, 255).astype(np.uint8)); w = np.load(T + 'alpine_farwoods.npy'); np.save(T + 'farwoods.npy', (w * (1 - R_)).astype(np.float32)); log('far')
def plant():
    m = np.load(T + 'maps.npz'); h = np.load(T + 'stage2.npz')['h']; rng = np.random.default_rng(78)
    def at(a, x, z):
        u, v = (x - X0) / cell - .5, (z - Z0) / cell - .5; i, j = np.clip(u.astype(int), 0, N - 2), np.clip(v.astype(int), 0, N - 2); u, v = u - i, v - j; return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
    def scatter(step, x0, x1, z0, z1):
        x, z = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step)); return (x + rng.uniform(-.48, .48, x.shape) * step).ravel(), (z + rng.uniform(-.48, .48, z.shape) * step).ravel()
    noise = lambda x, z, w, s: fbm(x.reshape(1, -1), z.reshape(1, -1), w, 3, seed=s)[0]
    old = np.load(T + 'alpine_trees.npy'); edge = redland(old[:, 0], old[:, 1]) + .25 * noise(old[:, 0], old[:, 1], 140, 531); keep = edge < rng.uniform(.18, .55, len(old)); old = old[keep & (redland(old[:, 0], old[:, 1]) < .9)]
    # Cottonwoods by the river, piñon and juniper on the benches, tall pines on the rim.
    x, z = scatter(6.2, 1900, 5080, -4680, 1500); d = nearest(x, z)[0]; w = at(m['wood'], x, z); inside = redland(x, z) > .8; ok = inside & (rng.random(x.size) < 1.25 * w); a = np.stack([x, z, 9.5 * np.exp(rng.normal(0, .28, x.size)), np.full(x.size, 3), at(m['open_sun'], x, z)], 1)[ok]
    x, z = scatter(15, 1900, 5080, -4680, 2300); y = at(h, x, z); sl = at(m['slope'], x, z); d = nearest(x, z)[0]; p = .34 * ss(-.05, .45, noise(x, z, 210, 532) + .5 * noise(x, z, 60, 533)) * (1 - ss(.45, .75, sl)) * (redland(x, z) > .7) * (d > 60) * ss(.1, .45, sl + .28) + .05 * (redland(x, z) > .7) * (sl < .6) * (d > 60)
    ok = (rng.random(x.size) < p) & (y > 20) & (np.hypot(x - BAR[0], z - BAR[1]) > BAR[2] + 60); b = np.stack([x, z, np.clip(3.0 * np.exp(rng.normal(0, .34, x.size)), 1.3, 6.5), np.full(x.size, 2), at(m['open_sun'], x, z)], 1)[ok]; tall = (at(h, b[:, 0], b[:, 1]) > 1880) & (rng.random(len(b)) < .55); b[tall, 2] *= 3.2
    trees = pack(np.vstack([old, a, b]), T + 'trees.bin', rng); np.save(T + 'trees.npy', trees); print('trees', len(old), len(a), len(b))
    S = np.array(SUN) / np.linalg.norm(SUN); flat = np.hypot(S[0], S[2]); np.save(T + 'treeshade.npy', np.exp(-1.5 * shade(trees[:, :4].astype(np.float64), cell, S[0] / flat, S[2] / flat, S[1] / flat)) * .85 + .15)
    old = np.load(T + 'alpine_rocks.npy'); old = old[redland(old[:, 0], old[:, 1]) < .5]; x, z = scatter(11, 2100, 5080, -4680, 1450); sl = at(m['slope'], x, z); d = nearest(x, z)[0]
    p = .20 * at(m['scree'], x, z) * (sl < 1.1) + .012 + .22 * np.exp(-(np.maximum(d - 7, 0) / 7) ** 2) * (d > 5); ok = (rng.random(x.size) < p * (redland(x, z) > .7)) & (at(h, x, z) > 1) & (np.hypot(x - BAR[0], z - BAR[1]) > BAR[2] + 6); x, z = x[ok], z[ok]
    new = np.stack([x, z, np.clip(np.exp(rng.normal(.25, .85, x.size)), .35, 11), rng.integers(0, 6, x.size), at(m['sun'], x, z)], 1); rocks = pack(np.vstack([old, new]), T + 'rocks.bin', rng); np.save(T + 'rocks.npy', rocks); print('rocks', len(old), len(new))
    P = json.load(open('public/world/places.json')); head = [(3185, 1420), (3160, 1230), (3168, 1090), (3150, 980), (3140, 900), (3128, 800), (3140, 690), (3128, 580), (3120, 480)]
    c = np.vstack([curve([(a, b, 0) for a, b in head], 6.0), curve(RIVER, 6.0)]); hw = np.interp(c[:, 1], [-4800, -4000, -1500, 460, 900, 1420], [16, 8.5, 6.5, 5.0, 3.2, 2.2]); P['river'] = [[round(float(a), 1), round(float(b), 1), round(float(w), 1)] for (a, b, _), w in zip(c, hw) if b > -4560]; json.dump(P, open('public/world/places.json', 'w'), separators=(',', ':'))
if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('shape', 'all'): shape()
    if what in ('paint', 'all'): paint()
    if what in ('plant', 'paint', 'all'): plant()
