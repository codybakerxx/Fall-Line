"""Paint the ground as a survey aircraft would see it, bake sun and sky light
and plant the forest. Everything here is derived from the shape."""
import numpy as np, cv2, sys, json
sys.path.insert(0, 'tools/mountain')
from shape import *
d = np.load('/tmp/mt/stage2.npz'); h = d['h'].astype(np.float64); far = d['far'].astype(np.float64)
s1 = np.load('/tmp/mt/stage1.npz'); A = s1['A']; sed = s1['sed']
n, cell = N, SPAN / N
gx, gz = np.meshgrid(X0 + (np.arange(n) + .5) * cell, Z0 + (np.arange(n) + .5) * cell)
gy, gxx = np.gradient(h, cell); slope = np.hypot(gxx, gy)
gyb, gxb = np.gradient(gaussian_filter(h, 3), cell); slopeb = np.hypot(gxb, gyb)
curv = gaussian_filter(h, 1.2) - gaussian_filter(h, 6)                 # + on ribs, - in hollows
C = {k: curve(v) for k, v in curves.items()}
dp, _, tp = near(C['line']); dg, _, tg = near(C['gully']); dr, _, tr = near(C['ridge']); ds, _, _ = near(C['shore'])
f1, f2, f3, f4 = (fbm(gx, gz, w, 5, .55, 100 + i) for i, w in enumerate((900, 260, 70, 22)))
trail = np.full((n, n), 1e6)
for t in trails: trail = np.minimum(trail, near(curve([(x, z, 0) for x, z in t]))[0])
trail = np.maximum(trail, 24); trail = np.minimum(trail, np.min([close(curve([(x, z, 0) for x, z in t], 1.0), 24)[0] for t in trails], 0))
def offset(lines):
    """Vector to the nearest point of a path. It is straight across the path, so
    five-metre samples still draw a crisp two-metre trail."""
    from scipy.spatial import cKDTree
    P = np.vstack([curve([(x, z, 0) for x, z in t], 1.0)[:, :2] for t in lines]); q = np.stack([gx.ravel(), gz.ravel()], 1); d, k = cKDTree(P).query(q, distance_upper_bound=26, workers=2)
    out = np.full((q.shape[0], 2), 24.); ok = np.isfinite(d); out[ok] = (P[k[ok]] - q[ok]); return out.reshape(n, n, 2), np.where(ok, d, 99.).reshape(n, n)
ROAD = [(-900, -4800), (-600, -4790), (-300, -4745), (-60, -4690), (150, -4735), (330, -4730), (470, -4600), (520, -4560)]
vt, dt = offset(trails); vr, drd = offset([ROAD]); which = drd - 1.2 < dt; way = np.where(which[..., None], vr, vt); np.savez('/tmp/mt/ways.npz', way=way.astype(np.float32), road=which & (drd < 40)); del vt, vr, dt, drd, which, way
lift = [pads['top'][:2], pads['mid'][:2], pads['valley'][:2]]
def seg(a, b):
    ax, az = a; bx, bz = b; L = np.hypot(bx - ax, bz - az); t = np.clip(((gx - ax) * (bx - ax) + (gz - az) * (bz - az)) / L**2, 0, 1)
    return np.hypot(gx - ax - (bx - ax) * t, gz - az - (bz - az) * t)
lane = np.minimum(seg(lift[0], lift[1]), seg(lift[1], lift[2]))
pad = np.min([np.hypot(gx - x, gz - z) - r for x, z, r, _ in pads.values()], 0)
road = close(curve([(x, z, 0) for x, z in [(-900, -4800), (-600, -4790), (-300, -4745), (-60, -4690), (150, -4735), (330, -4730), (470, -4600), (520, -4560)]], 1.0), 60)[0]
north = gyb / np.maximum(slopeb, .05)                                   # faces away from the sun side

# Cover, from strongest claim to weakest.
rock = ss(.92, 1.22, slope + .30 * f3 + .16 * f4 + .02 * np.clip(curv, -8, 12)) * (h > .3)
rock = np.maximum(rock, ss(2060, 2450, h + 220 * f2) * ss(.36, .74, slope + .4 * f3))
peak = np.hypot(gx, gz - 14); rock = np.maximum(rock, (1 - ss(14, 34, peak + 9 * f4)) * ss(-.5, .1, f4 + .6 * f3 + .28))
rock = np.maximum(rock, .9 * ss(.52, .66, f3 * .45 + f4 * .8 + .05 * curv) * ss(900, 1700, h) * ss(.34, .60, slope + .05 * curv))   # outcrops break through where the turf is steep
rock *= ss(60, 130, h) + (1 - ss(60, 130, h)) * ss(.8, 1.1, slope)
fan = gaussian_filter(np.maximum(sed, 0), 2)
scree = ss(.6, 1.9, fan + .8 * f3 + .5 * f4) * ss(.52, .66, slope) * (1 - ss(.92, 1.08, slope)) * ss(1100, 1700, h + 260 * f2)
near_wall = gaussian_filter(rock * ss(1.35, 1.8, slope), 7)
scree = np.maximum(scree, ss(.10, .28, near_wall + .10 * f3) * (1 - ss(.80, .96, slope)) * ss(.34, .5, slope) * ss(350, 800, h))
stream = ss(2.2e5, 1.6e6, A * cell / cell) * (dg < 60) ; SW = np.load('/tmp/mt/stream.npz'); from scipy.spatial import cKDTree; dw = cKDTree(SW['s']).query(np.stack([gx.ravel(), gz.ravel()], 1), workers=2)[0].reshape(n, n); bed = np.exp(-(np.maximum(dw - 2.5 - 2.5 * f3, 0) / 3.2) ** 2)
snow = ss(2060, 2330, h + 260 * f2 + 130 * f3 - 420 * ss(.55, 1.0, slope) - 9 * np.clip(curv, -12, 16) + 90 * north)
snow = np.maximum(snow, ss(.62, .74, .42 + .42 * f2 + .30 * f3 - .07 * curv + .12 * north) * ss(1780, 2060, h) * (1 - ss(.55, .8, slope)) * .96)
snow *= ss(12, 40, peak + 14 * f4) * .999
path = 1 - ss(1.2, 2.3, trail + .7 * f4)
# Soft masks give smooth outlines. The close-up shader frays them again.
snow, scree, rock = gaussian_filter(snow, 1.5), gaussian_filter(scree, 1.3), gaussian_filter(rock, .9)
# Forest: thick lower down, ragged at the tree line, open along the flying line.
line_w = 30 + 120 * np.clip(.42 + 1.5 * fbm(tp * 5000 + 50 * f2, gx * 0, 380, 3, seed=120), 0, 1) ** 1.3
tree_top = 1390 + 170 * f1 + 130 * f2
wood = (1 - ss(-170, 120, h - tree_top)) * ss(8, 40, h) * (1 - ss(.98, 1.32, slopeb)) * (1 - .8 * ss(.6, .95, rock))
wood *= ss(-.42, .10, f2 + .45 * f1 + .28 + .35 * ss(900, 300, h))
wood *= ss(line_w * .55, line_w, dp + 60 * f3 + 34 * f2)
isle = ss(.36, .52, fbm(gx, gz, 120, 3, seed=121)) * (1 - ss(line_w * .8, line_w, dp)) * ss(18, 30, dp + 16 * f3)
wood = np.maximum(wood, isle * (1 - ss(-120, 60, h - tree_top)) * ss(150, 260, h))
farm = (1 - ss(150, 300, ds + 60 * f2)) * ss(-1000, -760, gx) * (1 - ss(760, 1000, gx)) * (gz > -5300)
meadow2 = ss(.12, .3, fbm(gx, gz, 330, 3, seed=122)) * (1 - ss(300, 700, h))          # hay meadows in the woods
wood *= (1 - .97 * farm) * (1 - .9 * meadow2) * ss(9, 17, lane + 3 * f4) * ss(4.0, 7.5, trail) * ss(5, 16, pad) * ss(5, 10, road)
wood *= ss(6, 20, dg + 4 * f4 + 30 * (1 - ss(.02, .1, tg)))
wood = np.clip(wood, 0, 1)

# --- light ----------------------------------------------------------------
canopy = gaussian_filter(wood, .8) * (7 + 15 * ss(1300, 500, h))
S = np.array(SUN) / np.linalg.norm(SUN)
@nb.njit(parallel=True, fastmath=True, cache=True)
def sunlight(h, top, cell, s, far, fc, off):
    H, W = h.shape; out = np.empty((H, W)); L = (s[0]**2 + s[2]**2) ** .5; ux, uz, tan = s[0] / L, s[2] / L, s[1] / L
    def smp(a, x, z, m):
        x = min(max(x, 0.), m - 1.001); z = min(max(z, 0.), m - 1.001); i, j = int(x), int(z); u, v = x - i, z - j
        return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
    for j in nb.prange(H):
        for i in range(W):
            y = max(h[j, i], 0.) + 1.2; vis = 1.; d = 7.
            while d < 9000:
                x, z = i + ux * d / cell, j + uz * d / cell
                g = smp(top, x, z, W) if (0 <= x < W - 1 and 0 <= z < H - 1) else smp(far, ((x + .5) * cell + off) / fc - .5, ((z + .5) * cell + off) / fc - .5, far.shape[0])
                vis = min(vis, .5 + (y + tan * d - g) / (d * .026 + 1.5))
                if vis <= 0: vis = 0.; break
                d = d * 1.055 + 2.5
            t = min(1., max(0., vis)); out[j, i] = t * t * (3 - 2 * t)
    return out
@nb.njit(parallel=True, fastmath=True, cache=True)
def skylight(h, cell, dirs=16):
    H, W = h.shape; out = np.empty((H, W))
    for j in nb.prange(H):
        for i in range(W):
            tot = 0.; y = h[j, i]
            for k in range(dirs):
                a = 6.2831853 * (k + .5 * (((i * 7 + j * 13) & 3) / 4.)) / dirs; c, q = np.cos(a), np.sin(a); m = 0.; d = 1.5
                while d < 260:
                    ii, jj = int(i + c * d), int(j + q * d)
                    if ii < 0 or jj < 0 or ii >= W or jj >= H: break
                    m = max(m, (h[jj, ii] - y) / (d * cell)); d = d * 1.4 + 1
                tot += 1 - m / (1 + m * m) ** .5
            out[j, i] = tot / dirs
    return out
fc = SPAN * 5 / far.shape[0]
sun = sunlight(h, h + canopy, cell, S, far, fc, 2 * SPAN); open_sun = sunlight(h + 6, h, cell, S, far, fc, 2 * SPAN); sky = skylight(np.maximum(h, 0), cell)
sky = gaussian_filter(sky, .7) * (1 - .30 * gaussian_filter(wood, 1))
far_sun = sunlight(far, far, fc, S, far, fc, 0.); far_sky = skylight(np.maximum(far, 0), fc)
log('light')

# --- the ground photograph at 2.5 m ---------------------------------------
np.savez('/tmp/mt/maps.npz', **{k: v.astype(np.float32) for k, v in dict(rock=rock, scree=scree, snow=snow, wood=wood, sun=sun, open_sun=open_sun, sky=sky, trail=trail, slope=slope, far_sun=far_sun, far_sky=far_sky, dp=dp, tp=tp, dg=dg, tg=tg, dr=dr, lane=lane, pad=pad, road=road, farm=farm, bed=bed, f2=f2, f3=f3, path=path).items()})
M, strip = 4096, 512
src = {k: v.astype(np.float32) for k, v in dict(h=h, sl=slope, rock=rock, scree=scree, snow=snow, wood=wood, farm=farm, f2=f2, f3=f3, curv=curv, trail=trail, road=road, bed=bed, meadow2=meadow2).items()}
del rock, scree, snow, wood, farm, f1, f2, f3, f4, curv, dg, tg, dp, tp, dr, tr, ds, sun, open_sun, sky, lane, pad, isle, line_w, canopy, near_wall, fan, sed, A, gyb, gxb, slopeb, gy, gxx, slope, gx, gz, stream, bed, meadow2, north, tree_top, trail, road, path
import gc; gc.collect()
col = lambda r, g, b: np.array([r, g, b], np.float32)
def lay(img, c, a):
    a = np.clip(a, 0, 1)[..., None].astype(np.float32)
    img += (c - img) * a
ground = np.empty((M, M, 3), np.uint8)
for top in range(0, M, strip):
    X, Z = np.meshgrid(X0 + (np.arange(M) + .5) * SPAN / M, Z0 + (np.arange(top, top + strip) + .5) * SPAN / M)
    e1, e2, e3 = (fbm(X, Z, w, o, g, sd).astype(np.float32) for w, o, g, sd in ((34, 4, .6, 201), (11, 2, .7, 202), (130, 4, .55, 203)))
    e4 = fbm(X, Z, 19, 3, .75, 207).astype(np.float32)
    mx = ((np.arange(M) + .5) * n / M - .5).astype(np.float32); mz = ((np.arange(top, top + strip) + .5) * n / M - .5).astype(np.float32)
    mx, mz = np.meshgrid(mx, mz); U = {k: cv2.remap(v, mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) for k, v in src.items()}
    img = np.empty((X.shape[0], M, 3), np.float32)
    low = ss(900, 250, U['h'])[..., None]
    img[:] = col(.094, .118, .038) * (1 - low) + col(.074, .122, .032) * low
    lay(img, col(.176, .152, .070), .72 * ss(.02, .55, e3 * .7 + .5 * U['f2'] + .3 * ss(1300, 1900, U['h']) - .02 * np.clip(-U['curv'], 0, 9)))   # dry turf
    lay(img, col(.060, .098, .026), .7 * ss(.6, 4, -U['curv'] + 2 * e1) * ss(2100, 1500, U['h']))                                      # lush hollows
    lay(img, col(.120, .070, .040), .38 * ss(.18, .5, e1 * .7 + U['f3'] * .5) * ss(1000, 1500, U['h']))                                 # heath and bilberry
    img *= (1 + .26 * e2 + .24 * e1 + .16 * e4)[..., None]
    # Farmland: plots with their own crop colour, mown in strips.
    fx, fz = X + 40 * U['f2'], Z + 30 * U['f2']; plot = np.floor(fx / 92) * 7.13 + np.floor(fz / 118) * 3.71
    pick = (np.sin(plot * 43.7) * 43758.5) % 1
    crop = np.where(pick[..., None] < .5, col(.090, .148, .034), np.where(pick[..., None] < .78, col(.150, .172, .052), col(.215, .190, .082)))
    mow = .93 + .11 * (np.sin((fx * np.cos(pick * 3) + fz * np.sin(pick * 3)) * 2 * np.pi / 11) > 0)
    lay(img, crop * mow[..., None] * (1 + .12 * e2)[..., None], np.maximum(U['farm'], .75 * U['meadow2'] * (1 - U['wood'])) * (1 - U['rock']))
    # Woodland floor under the trees.
    lay(img, col(.046, .052, .021) * (1 + .35 * e2)[..., None], .92 * ss(.15, .55, U['wood']))
    # Bare rock: tilted beds of pale and dark limestone, streaked by water.
    bed_h = U['h'] + .34 * X + .15 * Z + 30 * fbm(X, Z, 420, 4, seed=31)
    lay_ = np.sin(bed_h / 13.5 + 2.2 * e1) * .5 + np.sin(bed_h / 5.1 + 3 * e1) * .3 + .8 * e1
    stone = col(.205, .198, .186) * (1 + .26 * lay_ + .22 * e2)[..., None]
    lay(stone, col(.262, .212, .146), .55 * ss(.15, .7, U['f2'] + .6 * e1))                                    # iron-stained walls
    lay(stone, col(.088, .088, .087), .62 * ss(.10, .55, fbm(X * 1.0, Z, 26, 3, seed=205) + .06 * np.clip(-U['curv'], 0, 8)) * ss(1.0, 1.5, U['sl']))  # seepage
    lay(stone, col(.150, .160, .085), .45 * ss(.1, .5, e3 + e1 * .5) * ss(1900, 1200, U['h']) * ss(1.6, 1.0, U['sl']))                  # lichen, moss
    lay(img, stone, ss(.40, .56, U['rock'] + .34 * e2 + .30 * e4 + .12 * e1))
    lay(img, col(.196, .186, .170) * (1 + .34 * e2 + .20 * e1)[..., None], ss(.42, .58, U['scree'] + .30 * e2 + .42 * e4 + .14 * e1))
    lay(img, col(.120, .114, .104) * (1 + .5 * e2)[..., None], .8 * U['bed'])                                  # stream gravel
    lay(img, col(.176, .128, .084) * (1 + .22 * e2)[..., None], 1 - ss(1.9, 3.3, U['trail'] + .8 * e2))       # bike trails
    lay(img, col(.150, .135, .065), .5 * (1 - ss(2.5, 6, U['trail'] + 2 * e1)))
    lay(img, col(.215, .205, .186) * (1 + .1 * e2)[..., None], 1 - ss(2.0, 3.2, U['road'] + .3 * e2))
    lay(img, col(.190, .176, .146), .9 * (1 - ss(0, 3.4, U['h'] + 1.3 * e1)) * (U['h'] > -3))                  # shingle
    lay(img, col(.80, .83, .88) * (1 + .03 * e1)[..., None], ss(.42, .54, U['snow'] + .20 * e2 + .26 * e4 + .14 * e1 - .12 * ss(.8, 1.1, U['sl'])))
    under = 1 - ss(-26, 0, U['h']); lay(img, col(.035, .075, .070), under)

    img = np.clip(img, .004, .95)
    ground[top:top + strip] = np.where(img < .0031308, img * 12.92, 1.055 * img ** (1 / 2.4) - .055) * 255 + .5
np.save('/tmp/mt/ground.npy', ground); log('ground'); del ground, src, U, img; gc.collect()

# --- far country at 25 m -------------------------------------------------
m = 2048; F = SPAN * 5; fx0, fz0 = X0 - 2 * SPAN, Z0 - 2 * SPAN; q = F / m
x, z = np.meshgrid(fx0 + (np.arange(m) + .5) * q, fz0 + (np.arange(m) + .5) * q); hf = far
b1, b2, b3 = fbm(x, z, 1500, 5, .55, 301), fbm(x, z, 260, 5, .6, 302), fbm(x, z, 640, 4, .55, 303)
ya, xa = np.gradient(gaussian_filter(hf, 1.6), q); sf = np.hypot(xa, ya); dip = gaussian_filter(hf, 1) - gaussian_filter(hf, 5); warm = (-xa * SUN[0] - ya * SUN[2]) / np.maximum(sf, .05)
woods = (1 - ss(820, 1080, hf + 230 * b1 + 170 * b2 - 60 * warm)) * ss(10, 40, hf) * (1 - ss(.80, .98, sf + .12 * b2)) * ss(-.52, -.22, b3 + .4 * b2 + .5 * ss(.12, .4, sf))
o = np.empty((m, m, 3), np.float32); o[:] = col(.082, .102, .036)
lay(o, col(.152, .134, .066), .8 * ss(900, 1500, hf + 300 * b2 + 90 * warm))                          # alpine turf, browner with height
lay(o, col(.130, .135, .055), .6 * ss(.1, .4, b2) * ss(500, 200, hf))                                 # hay on the valley floors
lay(o, col(.036, .048, .022), .95 * woods)
lay(o, col(.165, .160, .152) * (1 + .28 * b2)[..., None], ss(.70, .92, sf + .12 * b2 + .006 * np.clip(dip, -10, 14)))
lay(o, col(.170, .163, .152), .8 * ss(1500, 1950, hf + 260 * b2))
lay(o, col(.76, .80, .87), ss(1650, 2150, hf + 260 * b1 + 190 * b2 - 210 * warm - 9 * np.clip(dip, -26, 26) - 420 * ss(.75, 1.15, sf)))
lay(o, col(.030, .060, .055), 1 - ss(-20, 0, hf))
o = np.clip(o, .004, .95); np.save('/tmp/mt/fargound.npy', ((np.where(o < .0031308, o * 12.92, 1.055 * o ** (1 / 2.4) - .055)) * 255 + .5).astype(np.uint8)); np.save('/tmp/mt/farwoods.npy', woods.astype(np.float32))
log('maps')
