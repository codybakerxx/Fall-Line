"""The Fourteeners: the high Rockies on the south side of the mountain.

One high block with valleys that ice has cut into it. Between them stand sharp
ridges and a dozen summits, the highest 4,393 m. The middle valley comes down
in steps: a turquoise lake under the headwall, a basin full of flowers, falls,
spruce, aspens, and a meadow with a lake in which it all stands on its head.

Works on what winter.py and ice.py left in /tmp/mt and changes only the ground
south of `highland()` in layout.py. It also makes the detailed map longer, from
2048 to 3072 rows:
    python3 tools/mountain/highland.py base shape join paint stones plant places
"""
import sys, os, shutil, heapq, json
sys.path.insert(0, 'tools/mountain')
from shape import *
from layout import *
from bake import sunlight, skylight, shade, pack
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d, distance_transform_edt, label, median_filter
T = '/tmp/mt/'; C5 = SPAN / N; F = SPAN * 5; fc = F / N; fx0, fz0 = X0 - 2 * SPAN, Z0 - 2 * SPAN
def lattice(x0, z0, nx, nz, cell): return np.meshgrid(x0 + (np.arange(nx) + .5) * cell, z0 + (np.arange(nz) + .5) * cell)
def lerp(v, pts): p = np.array(pts, float); o = np.argsort(p[:, 0]); return np.interp(v, p[o, 0], p[o, 1])
def course(P, step=8.):
    """A line with everything it carries, evenly sampled, and how far along."""
    c = curve([(p[0], p[1], 0) for p in P], step)[:, :2]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; at_ = [L[np.argmin(np.hypot(c[:, 0] - p[0], c[:, 1] - p[1]))] for p in P]
    return c, L, [np.interp(L, at_, [p[k] for p in P]) for k in range(2, len(P[0]))]
def reach(c, x, z, most=np.inf):
    d, k = cKDTree(c).query(np.stack([x.ravel(), z.ravel()], 1), workers=2, distance_upper_bound=most); return d.reshape(x.shape), np.minimum(k, len(c) - 1).reshape(x.shape)
def soft(a, b, k): """The lower of two, with a rounded edge."""; h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def flank(t):
    """How high the wall of a valley stands, t metres from its floor: a green apron, then steeper and steeper."""
    t = np.maximum(t, 0); return .36 * t + np.where(t < 900, .00066 * t * t, .00066 * 900 ** 2 + 1.19 * (t - 900))
def block(x, z):
    """The land before the ice came. It tilts to the south, and stands lower towards the older crests in the north."""
    n = fbm(x, z, 2600, 4, .5, 701); u = 4010 + 230 * n - .36 * np.maximum(z - 2900, 0) - .10 * np.minimum(np.maximum(z - 2900, 0), 700) + 170 * fbm(x, z, 900, 4, .5, 702, True)
    u = np.maximum(u, 1420 + 900 * (.5 + n)); zz = z + 260 * fbm(x, z, 1500, 4, .5, 703) + 110 * fbm(x, z, 420, 4, .5, 704, True); return u - .92 * np.maximum(1960 - zz, 0) - 190 * ss(3300, 5200, np.abs(x))
def pyramid(x, z, p):
    """Four faces, the edges between them a little rounded."""
    sx, sz, H, e, s, w, n, turn = p; c, q = np.cos(turn), np.sin(turn); u, v = (x - sx) * c + (z - sz) * q, -(x - sx) * q + (z - sz) * c
    f = [u * e, v * s, -u * w, -v * n]; k = 22.; m = np.maximum.reduce(f); return H + 1.1 * k - m - k * np.log(sum(np.exp((a - m) / k) for a in f))
def design(x, z):
    """Valleys, ridges and summits, all of it except what weather does."""
    n1, n2, n3, n4 = fbm(x, z, 1100, 4, .5, 711), fbm(x, z, 1100, 4, .5, 712), fbm(x, z, 300, 4, .52, 713), fbm(x, z, 300, 4, .52, 714); X, Z = x + 105 * n1 + 34 * n3, z + 105 * n2 + 34 * n4
    h = block(x, z); low = np.full(x.shape, 9e3); floor_ = np.full(x.shape, 9e3); own = np.zeros(x.shape)
    for p in summits.values(): h = np.maximum(h, pyramid(x + 14 * n3, z + 14 * n4, p))
    for P, s in aretes:
        c, L, (y,) = course(P); tooth = 24 * fbm(L, L * 0, 90, 3, .6, 721) + 13 * fbm(L, L * 0, 31, 2, .6, 722); d, k = reach(c, x + 12 * n3, z + 12 * n4); h = np.maximum(h, (y + tooth * ss(0, 60, np.minimum(L, L[-1] - L)))[k] - s * d)
    spur = fbm(x, z, 640, 4, .55, 715, True); ragged = 15 * fbm(x, z, 210, 4, .55, 717)          # steps across a valley are not straight
    for i, (name, P) in enumerate(vales.items()):
        c, L, (y, w, s) = course(P); d, k = reach(c, X, Z); f, s = y[np.clip(k + ragged, 0, len(y) - 1).astype(int)], s[k] * (1 + .26 * (spur + .1)); e = d - w[k] * (1 + .25 * n3); hang = f + .10 * np.minimum(d, w[k]) ** 1.5 / np.sqrt(w[k] + 1) + flank(e * s)
        near_ = hang < low; low = np.where(near_, hang, low); floor_ = np.where(near_, e, floor_); own = np.where(near_, i, own)
    h = soft(low, h, 60.); c, L, (y, drop) = course(SHIELD); d, k = reach(c, x + 7 * n3, z + 7 * n4); q = np.gradient(c, axis=0); side = np.where((x - c[k, 0]) * q[k, 1] - (z - c[k, 1]) * q[k, 0] > 0, d, -d); ribs_ = 22 * fbm(x + z * .2, z, 120, 3, .55, 716, True)
    top = y[k] - .42 * np.maximum(-side, 0) - .00045 * np.maximum(-side, 0) ** 2; wall = y[k] - drop[k] * ss(0, 105, side + ribs_) - .95 * np.maximum(side - 70, 0); face = np.where(side < 0, top, wall); near_ = ss(330, 120, d) * ss(0, 60, np.minimum(k * 8., (len(c) - 1 - k) * 8.)); return h + (np.maximum(h, face) - h) * np.maximum(near_, side < -60) * (d < 420), floor_, own
def weather(h, hold, still, cell, grid, rounds=40, k=.05, steep=1.3):
    """Rain, frost and rockfall: gullies that lead down to the valley floors, spurs between them, scree at the angle where it lies still."""
    h = np.ascontiguousarray(h.copy()); K = np.ascontiguousarray(k * hold * (.30 + .70 * ss(2500, 3300, h))); s = 170 / cell; guide = gaussian_filter(h, s); hard = fbm(*grid, 520, 4, .5, 731); lim = np.ascontiguousarray(np.clip(steep + .75 * hard, .85, 2.4) + 3 * still)
    for it in range(rounds):
        rec, order, f = flow_order(h); stream_power(h, rec, order, cell, K, .46, 1., np.full_like(h, -400.)); h += (guide - gaussian_filter(h, s)) * .16 * (hold > .02); talus(h, lim, .11, 2, cell)
    return h
def peaks(x, z):
    """1 on the summits and the ridges between them, whose height is meant."""
    m = np.zeros(x.shape)
    for p in summits.values(): m = np.maximum(m, 1 - ss(30, 190, np.hypot(x - p[0], z - p[1])))
    for P, s in aretes: m = np.maximum(m, .9 * (1 - ss(15, 110, reach(course(P)[0], x, z)[0])))
    return m
RED = lambda x, z: 1 - ss(760, 1250, np.hypot((x + 90) / 1.2, z - 2160) + 160 * fbm(x, z, 500, 3, .5, 741))          # the maroon beds of the twins; air.js repeats the middle of it
def segment(x, z, a, b): t = np.clip(((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), 0, 1); return np.hypot(x - a[0] - t * (b[0] - a[0]), z - a[1] - t * (b[1] - a[1]))
GRANITE = lambda x, z: np.maximum(1 - ss(430, 760, np.hypot(x + 960, z - 3930)), 1 - ss(330, 620, segment(x, z, (860, 2520), (1290, 3720))))
def beds(h, x, z, cell):
    """Hard layers stand out as cliffs with ledges between: level ones on the twins, tilted ones elsewhere, none in the granite."""
    gy, gx_ = np.gradient(gaussian_filter(h, 11 / cell), cell); slope = np.hypot(gx_, gy); bare = ss(.62, .98, slope); red, gran = RED(x, z), GRANITE(x, z)
    m = h + 10 * fbm(x, z, 420, 3, .5, 751) + .03 * x; out = h.copy()
    for thick, sd in ((58, 5), (31, 8)):
        q = m / thick; k = np.floor(q); fr = q - k; on = .55 + .45 * np.sin(k * 12.9898 + sd); out += red * bare * on * thick * .62 * (ss(.30, .74, fr) - fr)
    for thick, amp, sd in ((92, .72, 31), (41, .55, 32)):
        q = (h + .26 * x - .17 * z + 34 * fbm(x, z, 460, 4, .5, sd) + thick * .5 * fbm(x, z, 95, 4, .5, sd + 5)) / thick; k = np.floor(q); fr = q - k; on = np.clip(.2 + 1.5 * fbm(x, z, 430, 4, .5, 40), 0, 1) * (.5 + .45 * np.sin(k * 12.9898 + sd)); out += (1 - red) * (1 - gran) * bare * on * amp * thick * (ss(.32, .68, fr) - fr)
    # Palisades: joints that split the volcanic rock into columns, and the leaning ribs of the granite.
    pal = np.clip(1.3 * fbm(x, z, 700, 3, .5, 752) + .35, 0, 1) * (1 - red); out += bare * pal * (1 - gran) * (15 * fbm(x, z, 62, 3, .55, 753, True) + 5 * fbm(x, z, 24, 2, .5, 754)); out += bare * gran * (6 * fbm(x + .8 * h, z * .4, 74, 3, .5, 755, True) + 4 * fbm(x, z, 26, 2, .5, 756)); return out + bare * red * 6 * fbm(x, z, 48, 3, .55, 757, True)
def ledges(h, x, z, cell):
    """The staircase of the Bells: risers and treads cut into what the weather has left, broken off along the strike, so that light and snow draw the beds."""
    gy, gx_ = np.gradient(gaussian_filter(h, 9 / cell), cell); slope = np.hypot(gx_, gy); bare = ss(.58, .92, slope) * (1 - .55 * ss(1.9, 2.8, slope)); red, gran = RED(x, z), GRANITE(x, z); out = h.copy(); tilt = .03 * red + .26 * (1 - red); m = h + tilt * x - .17 * (1 - red) * z + 9 * fbm(x, z, 380, 3, .5, 761)
    bare *= 1 - .88 * ss(1.5, 7, gaussian_filter(h, 34 / cell) - gaussian_filter(h, 7 / cell))          # a couloir runs straight down through them
    for thick, amp, sd in ((44, .92, 3), (23, .80, 9)):
        q = m / thick; k = np.floor(q); fr = q - k; on = np.clip(.50 + .42 * np.sin(k * 12.9898 + sd) + 1.5 * fbm(x + 37 * k, z - 23 * k, 150, 3, .5, 762 + sd), .04, 1); out += bare * (1 - gran) * (.42 + .58 * red) * on * amp * thick * (ss(.38, .66, fr) - fr)
    return out
def facets(h, x, z, still, cell, seed=91):
    """Rock breaks along joints. Steep ground is cut into blocks, each moved a little as one piece: buttresses, corners and clefts with sharp edges, where erosion alone leaves smooth cones."""
    rng = np.random.default_rng(seed); gy, gx_ = np.gradient(gaussian_filter(h, 14 / cell), cell); steep = ss(.72, 1.15, np.hypot(gx_, gy)); red = RED(x, z); amp = steep * (1 - .72 * red) * (1 - .22 * ss(.5, 1., still)); q = np.stack([x.ravel(), z.ravel()], 1)
    for size, most in ((150, 36), (62, 17), (27, 6.5)):
        # The joints lean: the corners of the blocks wander with height, and no two blocks are alike.
        a = np.arange(x.min() - size, x.max() + size, size); b = np.arange(z.min() - size, z.max() + size, size); px, pz = np.meshgrid(a, b); P = np.stack([(px + rng.uniform(-.46, .46, px.shape) * size).ravel(), (pz + rng.uniform(-.46, .46, pz.shape) * size).ravel()], 1); push = rng.normal(0, .55, (len(P), 2)).clip(-1, 1) * most
        w = np.stack([fbm(x, z, size * .9, 3, .5, seed + 1), fbm(x, z, size * .9, 3, .5, seed + 2)], -1).reshape(-1, 2) * size * .30; k = cKDTree(P).query(q + w, workers=2)[1]; dx, dz = (push[k, i].reshape(x.shape) * amp for i in (0, 1)); lift = rng.normal(0, .35, len(P))[k].reshape(x.shape) * most * amp * .5
        h = sample(h, (x + dx).ravel(), (z + dz).ravel(), x[0, 0] - cell / 2, z[0, 0] - cell / 2, cell).reshape(x.shape) + lift; seed += 7
    return h
def basin(h, x, z, lake):
    """A bowl with water in it and a rim that holds it."""
    lx, lz, level, rx, rz, deep, turn = lake; c, s = np.cos(turn), np.sin(turn); m = np.hypot(x - lx, z - lz) < 3.2 * max(rx, rz); X, Z = x[m] - lx, z[m] - lz; u, v = X * c + Z * s, -X * s + Z * c
    wob = fbm(x[m][None], z[m][None], 1.1 * min(rx, rz), 4, .55, 761)[0]; r = np.hypot(u / rx, v / rz) * (1 + .30 * wob); size = min(rx, rz); y = h[m]
    bed = level - deep * np.clip(1 - r ** 2, 0, 1) ** .75 - .25; shore = level + .35 + np.maximum(r - 1, 0) * size * (.07 + .05 * wob); far_ = ss(1.05, 2.4, r); up = np.maximum(y, shore); up = np.where(up > shore + 3, shore + 3 + (up - shore - 3) * (.28 + .72 * ss(1., 1.55, r)), up)
    h[m] = np.where(r < 1, bed, up * (1 - far_) + np.maximum(y, np.minimum(shore, level + .8 - (r - 1.6) * size * .35)) * far_); return h
@nb.njit(cache=True)
def gathered(rec, order):
    """How many cells drain through each."""
    size = np.ones(len(rec))
    for q in range(len(order) - 1, -1, -1):
        k = order[q]
        if rec[k] != k: size[rec[k]] += size[k]
    return size
@nb.njit(cache=True)
def downstream(rec, k, most):
    out = [k]
    while len(out) < most and rec[k] != k: k = rec[k]; out.append(k)
    return np.array(out)
@nb.njit(cache=True)
def walk(h, block_, cell, a, b, most):
    """The way from cell a to cell b that a walker would take: he goes round what is steeper than `most` and crosses slopes at an angle."""
    H, W = h.shape; n = H * W; best = np.full(n, 1e18); back = np.full(n, -1, np.int64); done = np.zeros(n, np.uint8); q = [(0., a)]; best[a] = 0.
    st = [(0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1), (1, 2), (2, 1), (-1, 2), (2, -1), (1, -2), (-2, 1), (-1, -2), (-2, -1), (1, 3), (3, 1), (-1, 3), (3, -1), (1, -3), (-3, 1), (-1, -3), (-3, -1)]; bj, bi = b // W, b % W
    while q:
        f, k = heapq.heappop(q)
        if done[k]: continue
        done[k] = 1
        if k == b: break
        j, i = k // W, k % W
        for dj, di in st:
            jj, ii = j + dj, i + di
            if ii < 2 or jj < 2 or ii >= W - 2 or jj >= H - 2: continue
            m = jj * W + ii
            if done[m]: continue
            L = (di * di + dj * dj) ** .5 * cell; g = abs(h[jj, ii] - h[j, i]) / L; side = (abs(h[jj, ii + 1] - h[jj, ii - 1]) + abs(h[jj + 1, ii] - h[jj - 1, ii])) / (2 * cell)
            c = best[k] + L * (1 + (g / most) ** 2 + 30 * max(0., g - most * 1.35) ** 1.0 + 1.6 * max(0., side - .75) ** 2 + block_[jj, ii])
            if c < best[m]: best[m] = c; back[m] = k; heapq.heappush(q, (c + .98 * ((ii - bi) ** 2 + (jj - bj) ** 2) ** .5 * cell, m))
    out = [b]; k = b
    while back[k] >= 0: k = back[k]; out.append(k)
    return np.array(out[::-1])
Z1 = 600.; J0 = int((Z1 - Z0) / C5)          # the detailed map from here to its south end is worked on
def sample(a, x, z, x0, z0, cell):
    """Read a map at places, linearly."""
    x, z = np.asarray(x, float), np.asarray(z, float); u, v = np.clip((x - x0) / cell - .5, 0, a.shape[1] - 1.001), np.clip((z - z0) / cell - .5, 0, a.shape[0] - 1.001); i, j = u.astype(int), v.astype(int); u, v = u - i, v - j
    return ((a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v).astype(np.float64)
def smooth_path(c, step=4., s=2.2):
    c = np.stack([gaussian_filter1d(c[:, i].astype(float), s, mode='nearest') for i in (0, 1)], 1); L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; t = np.arange(0, L[-1], step); return np.stack([np.interp(t, L, c[:, i]) for i in (0, 1)], 1)
def bench(h, x, z, c, y, half, soft_, box=60):
    """Lay the ground along a line to its height."""
    i0, i1 = [int(np.clip((v - x[0, 0]) / C5 + s_, 0, x.shape[1])) for v, s_ in ((c[:, 0].min(), -8), (c[:, 0].max(), 9))]; j0, j1 = [int(np.clip((v - z[0, 0]) / C5 + s_, 0, x.shape[0])) for v, s_ in ((c[:, 1].min(), -8), (c[:, 1].max(), 9))]; b = np.s_[j0:j1, i0:i1]
    d, k = reach(c, x[b], z[b], 40.); w = np.where(np.isfinite(d), 1 - ss(half, soft_, np.minimum(d, 99)), 0); h[b] += (y[k] - h[b]) * w; return h
# Creeks by where they rise: x, z, half width at the spring and at the end, how tall their falls may be, and where they stop (z) if not in the main creek.
CREEKS = [('monarch', (-30, 2925), 2.6, 13., 24), ('silver', (-1080, 2935), 1.5, 4.6, 46), ('columbine', (930, 3470), 1.6, 5.2, 60), ('shield', (-1350, 4520), 1.4, 4.2, 46), ('needle', (1250, 4960), 1.3, 4.4, 46), ('hollow', (-860, 6010), 1.1, 3.2, 40), ('osprey', (930, 6560), 1.1, 3.4, 40), ('westfork', (-2430, 2900), 1.8, 9., 20), ('eastfork', (2380, 2900), 1.8, 9., 20), ('snow3', (180, 3700), .9, 2.0, 20), ('snow4', (-620, 4300), .9, 2.2, 30), ('storm', (120, 1420), 1.4, 4., 24)]
# Where the river is pressed between rocks: z, how much of its width is left there, over how many metres.
NARROW = [(3880, .62, 60), (4890, .62, 55), (5450, .60, 55), (6670, .62, 60), (6850, .55, 70)]
def stairs(L, y, tall, rng):
    """The bed of a mountain river: pools with a lip, and falls between them, the steeper the taller.
    Each fall drops into a hollow it has cut for itself, so most of it lies in the ground and a little of it on top."""
    out = y.copy(); wide = np.ones(len(y)); n = len(y); a = 0
    while a < n - 1:
        far = min(n - 1, a + 30); slope = max((y[a] - y[far]) / max(L[far] - L[a], 1), 0.); long = float(np.clip((30 + 34 * rng.random()) * (1.15 - .35 * min(slope, 1)), 18, 80)); b = a
        while b < n - 1 and L[b] - L[a] < long and y[a] - y[b] < tall[a]: b += 1
        drop = y[a] - y[b]
        if drop > 1.1:
            # Some fall free, most tumble down a ramp of rubble. Then level all the way to the lip.
            run = L[b] - L[a]; chute = 0. if rng.random() < .30 + .25 * (drop > 9) else min(drop * rng.uniform(.5, 1.9), .55 * run); t = L[a:b + 1] - L[a]; pool = y[b] + .02 * (run - t); out[a:b + 1] = np.minimum(np.where(t < chute, pool + (y[a] - pool) * np.maximum(1 - t / max(chute, 1e-6), 0) ** 1.25, pool), y[a]); wide[a:b + 1] = .74 + .62 * np.sin(np.pi * np.clip((t - .3 * chute) / max(run - .3 * chute, 1), 0, 1)) ** .8
        a = max(b, a + 1)
    return np.minimum.accumulate(out), wide          # narrow at the lip, wide in the pool
# The narrow-gauge line: out of a hole in the west wall, round the valley on a ledge, over the falls on a trestle and into the rock again. Stations (x, z), and how high the rails lie at both ends.
RAIL = [(-735, 7700), (-650, 7600), (-612, 7440), (-610, 7300), (-560, 7150), (-480, 7010), (-400, 6900), (-290, 6838), (-165, 6818), (-40, 6818), (100, 6815), (230, 6850), (330, 6860), (420, 6920), (490, 7080), (520, 7200), (600, 7290), (715, 7335)]
RAIL_LEVEL = (1617., 1607.); TRESTLE = (-300, 0)              # between these x it does not follow the hill
def railway(h, x, z):
    """Where the track runs: it follows the contour, but never in a sharp bend."""
    c = curve([(a, b, 0) for a, b in RAIL], 4.)[:, :2]; hs = gaussian_filter(h, 2.); gz_, gx_ = np.gradient(hs, C5); at_ = lambda a: sample(a, c[:, 0], c[:, 1], x[0, 0] - C5 / 2, z[0, 0] - C5 / 2, C5)
    for it in range(90):
        t = np.linspace(0, 1, len(c)); y = RAIL_LEVEL[0] + (RAIL_LEVEL[1] - RAIL_LEVEL[0]) * t; over = at_(hs) - y - 1.; gx, gz = at_(gx_), at_(gz_); g2 = np.maximum(gx * gx + gz * gz, .05); free = (1 - (np.abs(c[:, 0] - np.mean(TRESTLE)) < (TRESTLE[1] - TRESTLE[0]) / 2) * (c[:, 1] < 6900)) * ss(0, 30, np.minimum(np.arange(len(c)), len(c) - 1 - np.arange(len(c))) - 12.)
        step = np.clip(over / g2, -40, 40) * free * .25; c = c - np.stack([step * gx, step * gz], 1); keep = c[[0, -1]].copy(); c = gaussian_filter1d(c, 7, axis=0, mode='nearest'); c[[0, -1]] = keep; L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; n = int(L[-1] / 4) + 1; q = np.linspace(0, L[-1], n); c = np.stack([np.interp(q, L, c[:, i]) for i in (0, 1)], 1)
    t = np.linspace(0, 1, len(c)); y = RAIL_LEVEL[0] + (RAIL_LEVEL[1] - RAIL_LEVEL[0]) * t; ground = at_(h); gap = cv2.dilate(cv2.erode((ground < y - 3.2).astype(np.uint8), np.ones((3, 1), np.uint8)), np.ones((5, 1), np.uint8)).ravel() > 0; return c, y, gap, ground
def spans(h, c, x, z):
    """Where a hanging bridge can cross the gorge: both ends equally high, far over the water, nothing in the way."""
    at_ = lambda p, q, a=h: sample(a, np.asarray(p), np.asarray(q), x[0, 0] - C5 / 2, z[0, 0] - C5 / 2, C5); out = []; k = np.linspace(.08, .92, 11); steep = np.hypot(*np.gradient(gaussian_filter(h, 1.2), C5))
    for z0, z1 in ((4480, 4680), (6240, 6420)):
        best = (-1e9,)
        for i in np.flatnonzero((c[:, 1] > z0) & (c[:, 1] < z1)):
            t = c[i + 3, :2] - c[i - 3, :2]; t /= np.hypot(*t)
            for a in np.linspace(-.5, .5, 5):
                n = np.array([-t[1] * np.cos(a) - t[0] * np.sin(a), t[0] * np.cos(a) - t[1] * np.sin(a)])
                for l in range(14, 56, 3):
                    for r in range(14, 56, 3):
                        p, s = c[i, :2] + n * r, c[i, :2] - n * l; a1, a2 = (float(v) for v in at_([p[0], s[0]], [p[1], s[1]])); m = min(a1, a2) - c[i, 3]
                        if abs(a1 - a2) > 2.5 or m < 14 or not 50 <= l + r <= 92: continue
                        if (at_(s[0] + (p - s)[0] * k, s[1] + (p - s)[1] * k) > min(a1, a2) - .06 * (l + r) * 4 * k * (1 - k) - 1.5).any(): continue
                        e = at_([p[0], s[0]], [p[1], s[1]], steep); v = min(m, 45) - .15 * (l + r) - 22 * np.maximum(e - .55, 0).sum()          # and level enough to stand there
                        if v > best[0]: best = (v, *s, a2, *p, a1)
        out.append(best[1:]); log('bridge', np.round(best[1:], 1), 'long', round(float(np.hypot(best[1] - best[4], best[2] - best[5]))))
    return np.array(out)
def landings(h, hang, x, z):
    """A shelf at both ends of a bridge, wide enough to stand on."""
    for a in hang:
        for p, o in ((a[:3], a[3:]), (a[3:], a[:3])):
            w = np.array([p[0] - o[0], p[1] - o[1]]); w /= np.hypot(*w); d = np.hypot(x - p[0] - 4.5 * w[0], z - p[1] - 4.5 * w[1]); m = d < 40; h[m] = np.clip(h[m], p[2] - np.maximum(d[m] - 6.5, 0) * 1.3, p[2] + .1 + np.maximum(d[m] - 6.5, 0) * 2.2)
    return h
def shape():
    x, z = lattice(X0, Z0 + J0 * C5, N, ROWS - J0, C5); c = 2 * C5; x2, z2 = x[::2, ::2] + C5 / 2, z[::2, ::2] + C5 / 2; h, e, own = design(x2, z2); log('design', h.min(), h.max())
    still = peaks(x2, z2); hold = (ss(-30, 60, e) * .94 + .06) * (1 - .93 * still); h = weather(h, hold, still, c, (x2, z2), 40, .046, 1.2); log('weather', h.min(), h.max())
    up = lambda a: cv2.resize(a, (x.shape[1], x.shape[0]), interpolation=cv2.INTER_CUBIC)
    h, e, still = up(h), up(e), up(still); h = h + 5 * fbm(x, z, 70, 4, .55, 771) * ss(-20, 40, e); floor_ = ss(-10, -60, e); h = beds(h, x, z, C5); h = weather(h, (ss(-30, 60, e) * .97 + .03) * (1 - .85 * still), still + .55 * GRANITE(x, z), C5, (x, z), 7, .03, 1.75); h = facets(h, x, z, still, C5); log('beds', h.min(), h.max())
    slope = np.hypot(*np.gradient(gaussian_filter(h, 5), C5)); turf = np.clip((1 - ss(.80, 1.12, slope)) * (.55 + .45 * ss(3500, 2700, h)), 0, 1) * (1 - still); h += turf * (.6 * gaussian_filter(h, 4) + .4 * gaussian_filter(h, 10) - h); h += turf * ss(-20, 60, e) * (9 * fbm(x, z, 210, 3, .5, 774) + 5 * np.abs(fbm(x, z, 84, 3, .5, 775)))
    sed = droplets(h, int(h.size * .14), 9, np.clip(.75 - .4 * still, .15, 1), C5); h = np.ascontiguousarray(ledges(h, x, z, C5)); talus(h, np.where(ss(.7, 1.1, np.hypot(*np.gradient(gaussian_filter(h, 2), C5))) > .5, 4., .86), .1, 3, C5)
    h += (gaussian_filter(h, 5) - h) * .8 * floor_ + 3.4 * floor_ * fbm(x, z, 90, 3, .5, 772) + 2.2 * (1 - floor_) * (1 - ss(.7, 1., np.hypot(*np.gradient(gaussian_filter(h, 3), C5)))) * fbm(x, z, 46, 3, .5, 773)
    for p in summits.values():                                   # a summit is as high as it says on the sign
        d = np.hypot(x - p[0], z - p[1]); m = d < 90; h += (p[2] - h[m].max()) * np.exp(-(np.maximum(d - 30, 0) / 150) ** 2)
    for l in LAKES.values(): h = basin(h, x, z, l)
    # A lake lies in a hollow and not in a pit: no bank higher than its distance from the water allows. Here and there a headland stays.
    from scipy.ndimage import distance_transform_edt, binary_closing
    for lx, lz, level, rx, rz, deep, turn in LAKES.values():
        r = 2.6 * max(rx, rz); i0, i1, j0, j1 = [int(v / C5) for v in (lx - r - x[0, 0], lx + r - x[0, 0], lz - r - z[0, 0], lz + r - z[0, 0])]; b = np.s_[max(j0, 0):j1, i0:i1]; hh = h[b]; pool, _ = label(binary_closing(np.pad(hh < level, 12), iterations=9)[12:-12, 12:-12]); own = (pool == pool[int((lz - z[b][0, 0]) / C5), int((lx - x[b][0, 0]) / C5)]) & (np.hypot((x[b] - lx) / rx, (z[b] - lz) / rz) < 1.42)          # lower land beyond the outlet is not lake
        d = gaussian_filter(distance_transform_edt(~own) * C5, 1.0) * (1 + 1.6 * np.clip(fbm(x[b], z[b], 95, 3, .5, 777) - .10, 0, 1) * 3); cap = level + .25 + .09 * d + .0105 * d * d; over = hh - cap
        # The bed falls away slowly at first, so the shallows are pale, and then to the depth of the lake.
        din = gaussian_filter(distance_transform_edt(own) * C5, 1.0); fall = .05 * din + .0042 * din * din; bed = level - .1 - deep * (1 - np.exp(-fall / deep)) * (1 + .22 * fbm(x[b], z[b], 60, 3, .5, 778)); keep = ss(.62 * r, .97 * r, np.maximum(np.abs(x[b] - lx), np.abs(z[b] - lz)) + 34 * fbm(x[b], z[b], 120, 3, .5, 779)); h[b] = np.where(own, bed, cap + np.where(over > 0, np.minimum(over, 3 * np.tanh(over / 40)), over) * (1 - keep) + np.maximum(over, 0) * keep + np.minimum(over, 0) * keep)
    a, b_, top = TAILINGS[0], TAILINGS[1], TAILINGS[0][2]; heap = top - .72 * np.maximum(segment(x, z, a, b_) - 7 + 2.5 * fbm(x, z, 26, 3, .5, 776), 0); h = np.maximum(h, np.where(segment(x, z, a, b_) < 60, heap, -9e3))
    for lx, lz, lr, soft_ in [(*LOT, 22)] + [(*p, 9) for p in PADS]: d = np.hypot(x - lx, z - lz); lvl = float(np.median(h[d < lr])); h += (lvl - h) * (1 - ss(lr, lr + soft_, d))
    mx, mz, mr = MEADOW; d = np.hypot(x - mx, z - mz); lvl = float(np.median(h[d < mr])); h += (lvl - h) * (1 - ss(mr, mr + 120, d)); log('lakes; field at', round(lvl, 1))
    np.savez(T + 'high_dry.npz', h=h, e=e.astype(np.float32), sed=sed.astype(np.float32)); water()
def water():
    q = np.load(T + 'high_dry.npz'); h, e, sed = q['h'].astype(np.float64), q['e'], q['sed']; x, z = lattice(X0, Z0 + J0 * C5, N, ROWS - J0, C5)
    # Water: from every spring down to the edge or into a lake.
    wet = np.zeros(x.shape, bool); full = np.full(x.shape, -9e3)          # `full`: how high the water stands, so that an outlet starts there and not at the bottom of the lake
    for lx, lz, level, rx, rz, deep, turn in LAKES.values(): w_ = (np.hypot(x - lx, z - lz) < 1.5 * max(rx, rz)) & (h < level - .02); wet |= w_; full[w_] = level - .05
    dam = h.copy() + 40 * (1 - ss(30, 75, np.hypot(x - 165, z - 7994)))          # not through the car park
    rec, order, f = flow_order(dam); W = x.shape[1]; creeks, taken = {}, np.zeros(h.size, bool)
    rng = np.random.default_rng(83)
    def dig(name, p, w0, w1, tall):
        """The channel of one creek, its falls and its banks."""
        nonlocal h; rng = np.random.default_rng([83, *name.encode()])
        q = smooth_path(np.stack([x.ravel()[p], z.ravel()[p]], 1), 4., 4.5); L = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        # Water never runs straight for long: it swings from side to side, the wider the flatter the ground, and less where it leaves and reaches a lake.
        read = lambda a: sample(a, q[:, 0], q[:, 1], x[0, 0] - C5 / 2, z[0, 0] - C5 / 2, C5); ramp = np.abs(np.gradient(gaussian_filter1d(read(np.maximum(h, full)), 12), 4.)); calm = gaussian_filter1d((read(wet * 1.) > .2) * 1., 9); w_ = w0 + (w1 - w0) * (L / L[-1]) ** .7; swing = (3 + 2.1 * w_) / (1 + 2.6 * ramp) * np.clip(1 - 2.5 * calm, 0, 1) * ss(0, 60, np.minimum(L, L[-1] - L)); tx, tz = np.gradient(q, axis=0).T; tl = np.hypot(tx, tz) + 1e-9; off = swing * (np.where(q[:, 1] < 6980, 4.2, 1.7) * ss(70, 190, np.hypot(q[:, 0] - LOT[0], q[:, 1] - LOT[1])) if name == 'monarch' else 2.4) * (fbm(L[None], L[None] * 0, 15 * w_.mean() + 45, 3, .45, 790 + len(name))[0]); q = q + np.stack([-tz / tl * off, tx / tl * off], 1); L = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; n_ = int(L[-1] / 4); q = np.stack([np.interp(np.linspace(0, L[-1], n_), L, q[:, i]) for i in (0, 1)], 1); L = np.linspace(0, L[-1], n_)
        y = np.minimum.accumulate(sample(np.maximum(h, full), q[:, 0], q[:, 1], x[0, 0] - C5 / 2, z[0, 0] - C5 / 2, C5)); t = L / L[-1]; half = w0 + (w1 - w0) * t ** .7; lake_ = sample(wet * 1., q[:, 0], q[:, 1], x[0, 0] - C5 / 2, z[0, 0] - C5 / 2, C5) > .3
        if name == 'monarch':
            for nz, k, r in NARROW: half = half * (1 - (1 - k) * np.exp(-((q[:, 1] - nz) / r) ** 2))
        half = half * (1 + .46 * fbm(L[None], L[None] * 0, 58, 3, .5, 780 + len(name))[0]); ys = y.copy(); a = 0
        while a < len(y):                        # one flight of stairs from lake to lake
            if lake_[a]: a += 1; continue
            b = a
            while b < len(y) and not lake_[b]: b += 1
            # Below Mirror Lake the steps are low enough for a raft.
            ys[a:b], room = stairs(L[a:b], y[a:b], np.where((q[a:b, 1] > 7560) & (name == 'monarch'), 1.9, tall), rng); half[a:b] *= gaussian_filter1d(room, .8); a = b
        ys = np.minimum.accumulate(ys) - .35; creeks[name] = np.column_stack([q, half, ys])
        # The bed is flat, a bank of rubble runs along it, and beyond that the rock stands as steep as it can.
        d, k = reach(q, x, z, 130.); m = np.isfinite(d) & ~wet; s_ = ys[np.clip(np.round(k + 1.9 * fbm(x, z, 15, 3, .6, 783)), 0, len(q) - 1).astype(int)]; s_ = np.where(d < half[k] + 9, s_, ys[k]); w = half[k]; out = np.maximum(d - w - 1.5, 0); firm = 1.15 + .75 * fbm(x, z, 60, 3, .5, 782); wall = s_ + .7 + firm * out + .012 * out ** 2; inner = ss(w + 2.2, w - .4, d); bed = s_ - (.40 + .09 * w) * inner + .5 * (1 - inner)
        h = np.where(m & (d < w + 3.5), np.minimum(h, bed), np.where(m, np.minimum(h, wall), h)); low = np.where(d < w + 2.5, bed, s_ + .55 - .55 * np.maximum(d - w - 6, 0)); h = np.where(m & (d < w + 26), np.maximum(h, low), h)
    def claim(p):
        cut = np.flatnonzero(taken[p]); p = p[:cut[0] + 6] if len(cut) else p; taken[p] = True
        for dk in (1, -1, W, -W): taken[np.clip(p + dk, 0, h.size - 1)] = True
        return p
    for name, (sx, sz), w0, w1, tall in CREEKS: dig(name, claim(downstream(rec, int((sz - z[0, 0]) / C5) * W + int((sx - x[0, 0]) / C5), 4000)), w0, w1, tall)
    # Rills: every deep gully in the walls of the valley has its white thread, some way apart from the next.
    size = gathered(rec, order)
    ok = (size > 260) & (size < 900) & (np.abs(x.ravel()) < 1050) & (z.ravel() > 2700) & (z.ravel() < 6800) & ~taken & ~wet.ravel(); made = []; cand = np.flatnonzero(ok); rng.shuffle(cand); band = lambda v: int(np.searchsorted((3700, 4700, 5700), v)); held = [0] * 4
    for k in cand:
        sx, sz = x.ravel()[k], z.ravel()[k]
        if held[band(sz)] >= 5: continue
        if any((sx - a) ** 2 + (sz - b) ** 2 < 270 ** 2 for a, b in made) or taken[k]: continue
        p = downstream(rec, k, 700); cut = np.flatnonzero(taken[p]); 
        if not len(cut): continue
        n = cut[0]; run = n * C5 * 1.15; drop = h.ravel()[k] - h.ravel()[p[n]]
        if not 34 < n < 260 or drop < .42 * run or drop < 130: continue
        made.append((sx, sz)); held[band(sz)] += 1; dig('rill%d' % len(made), claim(p), .8, float(rng.uniform(1.5, 2.6)), 44)
    log('rills', [(round(a), round(b)) for a, b in made])
    line = np.vstack([v[:, :3] for v in creeks.values()]); dl_, kl = reach(line[:, :2], x, z, 30.); bed_ = dl_ < line[kl, 2] + 2.5          # but the way out stays open
    for lx, lz, level, rx, rz, deep, turn in LAKES.values():                 # nothing beside a lake lies lower than its water, except its outlet, and that only farther on
        r = max(rx, rz); d = np.hypot(x - lx, z - lz); b = d < 1.8 * r; pool, _ = label(b & (h < level)); own = pool[int((lz - z[0, 0]) / C5), int((lx - x[0, 0]) / C5)]; lift = level + .12 - np.maximum(d - 1.42 * r, 0) * .5; h = np.where(b & ~bed_ & ((pool != own) | (d > 1.16 * r)), np.maximum(h, lift), h); dh = h - level; h = np.where(b & ~bed_ & (d < 1.42 * r) & (np.abs(dh) < .6), level + np.sign(dh) * np.minimum(np.abs(dh) * 2.6, .6), h)
    log('creeks', {k: len(v) * 4 for k, v in creeks.items()})
    # The railway: a ledge blasted out of the slope, and nothing where it stands on trestles.
    c, y, gap, ground = railway(h, x, z); d, k = reach(c, x, z, 60.); m = np.isfinite(d) & ~gap[k]; deep_ = ground[k] - y[k]; hole_ = deep_ > 13          # so far in it is a tunnel
    lie = y[k] - .35; m &= ~hole_; cut = lie + np.maximum(d - 3.6, 0) * (1.7 + .5 * fbm(x, z, 30, 2, .5, 784)); fill = lie - np.maximum(d - 4., 0) * .75; h = np.where(m, np.clip(h, fill, np.maximum(cut, fill)), h); rails = np.column_stack([c, y, gap, ground - y > 13]); bends = np.abs(np.gradient(np.unwrap(np.arctan2(*np.gradient(c, axis=0).T)), 4.)); log('railway %d m, trestles %d m up to %d m high, under ground %d m, tightest bend %d m' % (len(c) * 4, gap.sum() * 4, (y - ground)[gap].max(), rails[:, 4].sum() * 4, 1 / bends[3:-3].max()))
    # The old mill stands on the bank where the river is about to fall again, with its wheel in the water.
    c = creeks['monarch']; best = (-1e9,)
    for i in np.flatnonzero((c[:, 1] > 6862) & (c[:, 1] < 6925)):
        t = c[min(i + 2, len(c) - 1), :2] - c[max(i - 2, 0), :2]; t /= np.hypot(*t); fall_ = c[i, 3] - c[min(i + 7, len(c) - 1), 3]; still_ = c[max(i - 3, 0), 3] - c[min(i + 1, len(c) - 1), 3]
        for side in (-1, 1):
            nx, nz = -t[1] * side, t[0] * side; r_ = c[i, 2] + 6.6; px, pz = c[i, 0] + nx * r_, c[i, 1] + nz * r_; g_ = float(sample(h, [px], [pz], x[0, 0] - C5 / 2, z[0, 0] - C5 / 2, C5)[0]) - c[i, 3]; dr = reach(rails[:, :2], np.array([[px]]), np.array([[pz]]))[0][0, 0]; v = min(fall_, 16) - 6 * still_ - 1.4 * abs(g_ - 2.0) - 3 * max(0, 17 - dr)
            if v > best[0]: best = (v, px, pz, float(np.arctan2(nz, -nx)), c[i, 3], g_, fall_)
    mill = np.array(best[1:5]); log('mill at %.1f %.1f, bank %.1f m over the water, fall %.1f m' % (*best[1:3], *best[5:]))
    hang = spans(h, creeks['monarch'], x, z); h = landings(h, hang, x, z)
    # Footpaths. Lakes, creeks and each other's company are to be avoided or paid for.
    block_ = np.where(wet, 60., 0.); water_ = np.vstack([v[:, :2] for v in creeks.values()]); broad = np.concatenate([v[:, 2] for v in creeks.values()]); dw, kw = reach(water_, x, z, 60.); dw = dw - broad[kw]; block_ += np.where(dw < 7, 4., 0.) + np.where(dw < 1, 5., 0.); walks = {}; soft_h = gaussian_filter(h, 1.5); at_ = lambda p: int((p[1] - z[0, 0]) / C5) * W + int((p[0] - x[0, 0]) / C5)
    for name, P in paths_high.items():
        parts = []
        for a, b in zip(P, P[1:]): parts.append(walk(soft_h, block_, C5, at_(a), at_(b), .15 if a[1] > 3300 else .22)[:-1])
        p = np.concatenate(parts); c = smooth_path(np.stack([x.ravel()[p], z.ravel()[p]], 1), 3., 1.6); y = gaussian_filter1d(sample(h, c[:, 0], c[:, 1], x[0, 0] - C5 / 2, z[0, 0] - C5 / 2, C5), 7, mode='nearest'); walks[name] = np.column_stack([c, y]); g = np.abs(np.gradient(y, 3)); log('  path %-10s %5d m, steepest %.2f, mean %.2f' % (name, len(c) * 3, np.percentile(g, 98), g.mean())); h = bench(h, x, z, c, y, *((4.5, 14.) if name == 'road' else (2.6, 8.)))
    np.savez(T + 'high.npz', h=h.astype(np.float32), e=e.astype(np.float32), wet=wet, sed=sed.astype(np.float32), rail=rails, mill=mill, spans=hang, **{'creek_' + k: v for k, v in creeks.items()}, **{'walk_' + k: v for k, v in walks.items()}); log('shape', h.min(), h.max()); return h
def ranges():
    """The land out to the horizon: more of the same high ridges, and the wide valley to the south that all the water runs to.
    The rock is pushed up while rivers cut into it, until both keep pace. That is what makes valleys branch and ridges meet in peaks."""
    q = np.load(T + 'winter_stage2.npz'); far = q['far'].astype(np.float64); m = None
    # The wide valley to the south closes again farther on, so that there are mountains at the end of it.
    for size, rounds, k in ((4, 130, .30), (2, 26, .30), (1, 8, .26)):
        c = fc * size; j0 = int((-600 - fz0) / fc) // 4 * 4 // size; x, z = lattice(fx0, fz0 + j0 * c, N // size, N // size - j0, c); out = np.maximum(np.maximum(np.abs(x) - 5000, z - 8300), 0)
        n1, n2 = fbm(x, z, 7000, 3, .5, 781), fbm(x, z, 7000, 3, .5, 782); main = course(vales['monarch'], 60.); d, i = reach(main[0], x + 700 * n1, z + 700 * n2); plain = main[2][0][i] + .008 * d
        wide = lerp(z, [(8000, 150), (11000, 650), (13500, 1500), (16500, 2100), (19000, 1500), (21500, 420), (24500, 150)]); land = ss(0, 2600, d - wide + 900 * n2); rim = np.minimum(np.minimum(x - fx0, fx0 + F - x), fz0 + F - z) - c; home = design(x, z)[0]; hold = ss(0, 1300, out)
        if m is None: m = plain + land * (500 + 500 * fbm(x, z, 3000, 4, .55, 783)) + 40 * fbm(x, z, 700, 3, .5, 786)
        else: m = cv2.resize(m, (x.shape[1], x.shape[0]), interpolation=cv2.INTER_CUBIC) + land * hold * (60, 26)[size == 1] * fbm(x, z, (900, 380)[size == 1], 4, .55, 785)
        push = land * hold * (27 + 17 * fbm(x, z, 8000, 3, .5, 787) + 7 * n1) * ss(0, 1200, rim); lim = np.ascontiguousarray(.80 + .35 * fbm(x, z, 2600, 3, .5, 788) + (.0, .06, .14)[(4, 2, 1).index(size)]); K = np.ascontiguousarray(k * (.12 + .88 * land)); m = np.ascontiguousarray(m)
        for it in range(rounds):
            m += push; rec, order, f = flow_order(m); stream_power(m, rec, order, c, K, .46, 1., np.ascontiguousarray(np.minimum(plain - 12, m))); talus(m, lim, .12, 3, c); m = home + (m - home) * np.maximum(hold, ss(0, 400, out)); m = np.where(rim < c, 1500., m)
        log('ranges', m.shape, m.min(), m.max())
    # Ice has been here too: the bottoms of the valleys are wide and round.
    low = -cv2.dilate(-m.astype(np.float32), np.ones((9, 9))).astype(np.float64); rise = m - gaussian_filter(low, 5); m = m - hold * 70 * np.exp(-((rise - 140) / 110) ** 2)
    w = ss(-300, 2300, z - 900 - 880 * ss(700, 2500, np.abs(x))) * (z > 700); f = far.copy(); f[j0:] = far[j0:] + (np.maximum(m, 40) - far[j0:]) * w
    return f, np.load(T + 'high.npz')['h'].astype(np.float64)
def join():
    """One detailed map of 3072 rows, and the outer one around it, with one shared edge."""
    f, new = ranges(); old = np.load(T + 'winter_stage2.npz')['h'].astype(np.float64); x, z = lattice(X0, Z0, N, ROWS, C5); g = np.empty((ROWS, N)); g[:N] = old; g[N:] = new[N - J0:]; b = np.s_[J0:N]; k = ss(-130, 560, z[b] - 900 - 880 * ss(700, 2500, np.abs(x[b])) - 70 * np.sin(x[b] / 430 + .6) - 40 * np.sin(x[b] / 171)); g[b] = old[J0:] + (new[:N - J0] - old[J0:]) * k
    # Towards its edges the detailed map turns into the outer one. In the west and the east, where that is still the older, lower land, it takes its time.
    e = np.minimum(np.minimum(x - X0, X0 + SPAN - x), Z0 + ROWS * C5 - z); up = cv2.remap(f.astype(np.float32), ((x - fx0) / fc - .5).astype(np.float32), ((z - fz0) / fc - .5).astype(np.float32), cv2.INTER_CUBIC).astype(np.float64); side = np.minimum(x - X0, X0 + SPAN - x); wide = 320 + 1500 * ss(1200, 1700, z) * (1 - ss(3200, 4600, z)); w = np.minimum(ss(0, wide, side), ss(0, 320, Z0 + ROWS * C5 - z)); w = w * (1 - ss(60, 25, e)) ; g = np.where(z > 1500, up + (g - up) * w, g + (up - g) * (1 - w) * ss(1100, 1500, z))
    fx, fz = lattice(fx0, fz0, N, N, fc); rim = np.where(fz > 1500, 20, 300); inner = (np.abs(fx - (X0 + SPAN / 2)) < SPAN / 2 - rim) & (fz > Z0 + J0 * C5) & (fz < Z0 + ROWS * C5 - 20); s = cv2.remap(cv2.GaussianBlur(g.astype(np.float32), (0, 0), 2.2), ((fx - X0) / C5 - .5).astype(np.float32), ((fz - Z0) / C5 - .5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); f = np.where(inner, s, f)
    np.savez(T + 'stage3.npz', h=g.astype(np.float32), far=f.astype(np.float32)); log('joined', g.shape, g.min(), g.max(), 'far', f.min(), f.max())
col = lambda r, g, b: np.array([r, g, b], np.float32)
def lay(img, c, a): img += (c - img) * np.clip(a, 0, 1)[..., None].astype(np.float32)
def srgb(img): img = np.clip(img, .004, .95); return (np.where(img < .0031308, img * 12.92, 1.055 * img ** (1 / 2.4) - .055) * 255 + .5).astype(np.uint8)
def rusty(x, z): """Where iron stains the rock: orange and ochre fans, most of all round the old mine and on Ruby."""; return np.clip(ss(-.02, .32, fbm(x, z, 760, 4, .55, 791)) * .75 + 1.1 * (1 - ss(260, 700, np.hypot(x + 1330, z - 2860))) + .9 * (1 - ss(300, 800, np.hypot(x - 1900, z - 3700))), 0, 1)
def rockface(x, y, z, e):
    """Bare rock by place and height, as strata() in src/ground.js draws it up close."""
    img = np.empty(x.shape + (3,), np.float32); img[:] = col(.158, .140, .124); q = (y + .26 * x - .17 * z + 30 * e).ravel()[None]; band = (1.1 * fbm(q, q * 0, 44, 3, .6, 841) * ss(-.2, .3, fbm(x, z, 330, 3, .5, 842)).ravel()[None]).reshape(x.shape); img *= (1 + .30 * band)[..., None]; lay(img, col(.235, .148, .092), .75 * rusty(x, z) * ss(-.3, .5, e + .5 * band))
    red = RED(x, z); q = (y + 9 * e).ravel()[None]; b = 1.6 * fbm(q, q * 0, 52, 4, .62, 843).reshape(x.shape); m = np.empty_like(img); m[:] = col(.170, .092, .072); lay(m, col(.205, .172, .150), ss(.15, .75, b)); lay(m, col(.115, .066, .058), ss(-.2, -.8, b)); lay(img, m, red)
    g = np.empty_like(img); g[:] = col(.285, .268, .245); lay(g, col(.200, .188, .176), ss(-.05, .45, e)); lay(g, col(.330, .290, .225), .5 * ss(.1, .5, -e)); lay(img, g, GRANITE(x, z)); return img
def paint():
    q = np.load(T + 'stage3.npz'); H, far = q['h'].astype(np.float64), q['far'].astype(np.float64); m0 = np.load(T + 'winter_maps.npz'); hi = np.load(T + 'high.npz'); x, z = lattice(X0, Z0 + J0 * C5, N, ROWS - J0, C5); h = H[J0:]; land = highland(x, z)
    f1, f2, f3 = (fbm(x, z, w, 4, .55, 810 + i) for i, w in enumerate((420, 95, 27))); f = np.clip(ss(.28, .70, land + .30 * f1 + .16 * f2), 0, 1) * (land > .02); gy, gx_ = np.gradient(h, C5); slope = np.hypot(gx_, gy); hs = gaussian_filter(h, 2.5); gyb, gxb = np.gradient(hs, C5); sb = np.hypot(gxb, gyb); hb = gaussian_filter(h, 9); hollow = gaussian_filter(h, 7) - gaussian_filter(h, 1.4); wide_hollow = gaussian_filter(h, 24) - gaussian_filter(h, 5)
    creeks = {k[6:]: hi[k] for k in hi.files if k.startswith('creek_')}; walks = {k[5:]: hi[k] for k in sorted(hi.files) if k.startswith('walk_')}; water = np.vstack([v[:, :2] for v in creeks.values()]); broad = np.concatenate([v[:, 2] for v in creeks.values()]); drop_ = np.concatenate([gaussian_filter1d(-np.gradient(v[:, 3]) / 4., 2.) for v in creeks.values()]); d, kd = reach(water, x, z, 200.); inside = np.where(np.isfinite(d), np.clip(broad[kd] - d + .5, -9, 9), -9.); falls_ = np.where(inside > -3, drop_[kd], 0.); d = np.minimum(np.maximum(d - broad[kd], 0), 200)          # from the bank
    P = np.vstack([v[:, :2] for v in walks.values()]); dp = np.minimum(reach(P, x, z, 60.)[0], 60); wet = hi['wet'][:, :] & (z > 1500); lake = np.minimum(distance_transform_edt(~wet) * C5, 400); field = np.hypot(x - MEADOW[0], z - MEADOW[1])
    shade_ = np.clip(-(-gxb * SUN[0] - gyb * SUN[2]) / np.maximum(sb, .1), -1, 1)                    # 1 on slopes that face away from the sun
    rock = gaussian_filter(ss(1.02, 1.30, .6 * slope + .4 * sb + .20 * f3 + .14 * f2 - .02 * hollow + .16 * GRANITE(x, z) + .10 * ss(3700, 4100, h)), .7) * (1 - wet)
    # Loose rock: under every face, in fans that spread out downhill, and all over the high shoulders where nothing grows.
    fed = np.zeros(x.shape); ux, uz = gxb / np.maximum(sb, .05), gyb / np.maximum(sb, .05); jj, ii = np.mgrid[0:x.shape[0], 0:N].astype(np.float32)
    for L in (6, 14, 24, 38, 56): fed = np.maximum(fed, cv2.remap(rock.astype(np.float32), (ii + ux * L).astype(np.float32), (jj + uz * L).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) * (1 - L / 80))
    high = ss(3480, 3900, h + 150 * f1 + 60 * f2); scree = np.clip(ss(.30, .62, fed + .30 * f2 + .12 * f3) * ss(.42, .66, sb + .10 * f2) * ss(2050, 2700, h + 200 * f1) + high * (.62 + .5 * f2) + .35 * ss(3300, 3700, h) * ss(.1, .4, f2 + .4 * f3), 0, 1); scree = np.maximum(scree, (1 - ss(1., 7, d + 5 * f3)) * .9); scree = gaussian_filter(np.maximum(scree, (lake < 5) * .85), .8) * (1 - rock) * ss(60, 150, field)
    # Snow lies late in the couloirs, on ledges, under the headwalls and on the shoulders of the summits.
    ledge = ss(.08, .32, sb - slope); cap = (h - 3650) / 420 + .5 * ledge; snow = cap + .085 * hollow + .035 * wide_hollow + .42 * shade_ * ss(.25, .6, sb) + .62 * f1 + .46 * f2 + .34 * f3 - 1.15 * ss(.80, 1.45, slope) - .55 * ss(-.5, 3., -hollow) - .34 * (1 - ss(.22, .52, sb)) * ss(3820, 3600, h) - .20 * ss(3500, 3300, h); snow = np.maximum(ss(.30, .52, snow), ss(.62, .80, snow + .55 * ss(2.2, 5, hollow) * ss(3000, 3400, h))) * (1 - wet) * ss(6, 14, lake) * ss(.2, 1.6, d) * np.maximum(ss(2.2, 5, dp + 2 * f3 + 4 * ss(4050, 4200, h)), ss(3120, 3300, h)); snow = gaussian_filter(snow, .55)
    lab, many = label(snow > .4); size_ = np.bincount(lab.ravel(), minlength=many + 1); small = (size_ < np.where(np.bincount(lab.ravel(), h.ravel(), many + 1) / np.maximum(size_, 1) > 3700, 6, 45)); small[0] = False; snow = np.where(cv2.dilate(small[lab].astype(np.uint8), np.ones((3, 3), np.uint8)) > 0, np.minimum(snow, .05), snow)          # no lonely blobs on the grass
    # Trees: spruce up to 2,950 m, thinning out in groves; aspen on the lower slopes. Avalanches keep some strips clear.
    chute = ss(.35, .75, gaussian_filter(ss(1.5, 4, hollow) * ss(2100, 2500, h), 3) * 2.4); line = ss(3120, 2850, h + 130 * f1 + 60 * f2); wood = np.clip(ss(-.26, .10, 1.05 * f2 + .95 * f1 + .19 + .18 * ss(2600, 2100, h) - .55 * ss(330, 60, field - 130) - .30 * ss(1.0, .3, sb) * ss(1760, 1560, h)), 0, 1) * line * (1 - ss(1.02, 1.34, slope)) * (1 - .92 * chute) * ss(1.5, 7, d) * ss(4, 16, lake) * ss(150, 260, field) * (1 - .8 * scree) * (1 - snow)
    track = hi['rail']; dt_ = np.minimum(reach(track[track[:, 4] < 1, :2], x, z, 40.)[0], 40); wood = wood * ss(5, 9, dt_ + 2 * f3)
    lot = 1 - ss(LOT[2] - 1, LOT[2] + 4, np.hypot(x - LOT[0], z - LOT[1]) + 3 * f3); lane = reach(walks['road'][:, :2], x, z, 30.)[0]; lane = 1 - ss(3.2, 5.5, np.minimum(lane, 30)); heap = 1 - ss(20, 30, segment(x, z, *TAILINGS) + 6 * f3 + .35 * (3716 - h)); scree = np.maximum.reduce([scree, lot, heap * (1 - rock), .95 * (1 - ss(3.4, 6., dt_ + f3))]); snow *= 1 - heap; to_ = np.hypot(x - PADS[0][0], z - PADS[0][1]) + 16 * f3 + 12 * f2; yard = 1 - ss(12, 30, to_); scree = np.maximum(scree, yard * (1 - rock)); snow *= ss(26, 60, to_)
    for px, pz, _ in PADS[1:]: snow *= ss(16, 32, np.hypot(x - px, z - pz) + 14 * f2)          # nobody camps on the snow
    for cx, cz, r in CLEAR + [(hi['mill'][0], hi['mill'][1], 15)]: wood = wood * ss(r - 3, r + 5, np.hypot(x - cx, z - cz) + 3 * f3)
    aspen = np.clip(ss(.02, .20, fbm(x, z, 430, 4, .5, 821) + .02 + .16 * ss(2150, 1800, h) - .5 * ss(2250, 2520, h + 160 * f1) - .22 * ss(1300, 1900, np.abs(x))), 0, 1)
    # Where flowers stand thick: damp, not steep, out in the open.
    lush = np.clip(.42 + .55 * f2 + .40 * f1 + .05 * hollow + .35 * np.exp(-(d / 38) ** 2) - .8 * ss(.62, .95, sb) - .5 * high, 0, 1) * (1 - lot) * (1 - lane) * (1 - ss(.2, .6, wood)) * (1 - rock) * (1 - scree) * (1 - snow) * ss(3750, 3450, h)
    # One number for src/alpine.js: 0 nothing grows, to .36 stones, .455 forest floor, .53 that of an aspen grove, from .56 meadow, the higher the more flowers.
    clear = (1 - ss(.45, .6, yard)) * (1 - lot) * (1 - lane) * (1 - wet) * (1 - ss(.3, .6, snow)) * (1 - ss(.35, .6, rock)); grow = np.where(clear < .5, 0, np.where(scree > .42, .10 + .26 * scree, np.where(wood > .30, np.where(aspen > .42, .53, .455), .56 + .44 * lush)))
    big = lambda k: np.vstack([m0[k].astype(np.float64), np.zeros((ROWS - N, N))]); m = {}
    for k, v in dict(rock=rock, scree=scree, snow=snow, wood=.84 * wood, lush=grow, bed=0 * h).items(): b = big(k); b[J0:] = b[J0:] + (v - b[J0:]) * np.where(z > Z0 + SPAN - 1, 1, f); m[k] = b
    S = np.array(SUN) / np.linalg.norm(SUN); canopy = np.zeros(H.shape); canopy[J0:] = gaussian_filter(m['wood'][J0:], .8) * (9 + 9 * ss(2700, 1700, h)); a0 = J0 - 260; sub = np.ascontiguousarray(H[a0 - 700:]); subtop = np.ascontiguousarray((H + canopy)[a0 - 700:]); off = 2 * SPAN
    # sunlight() reads the outer map where the detailed one ends, so it gets the whole one.
    sun = sunlight(H, H + canopy, C5, S, far, fc, off); osun = sunlight(H + 6, H, C5, S, far, fc, off); sky = skylight(np.maximum(H, 0), C5); sky = gaussian_filter(sky, .7) * (1 - .30 * gaussian_filter(m['wood'], 1))
    for k, v in dict(sun=sun, open_sun=osun, sky=sky).items(): b = big(k); b[a0:] = v[a0:]; m[k] = b
    m['far_sun'], m['far_sky'] = sunlight(far, far, fc, S, far, fc, 0.), skylight(np.maximum(far, 0), fc); log('light')
    np.savez(T + 'high_maps.npz', **{k: v.astype(np.float32) for k, v in m.items()}, aspen=aspen.astype(np.float32), hslope=slope.astype(np.float32), dcreek=d.astype(np.float32), dpath=dp.astype(np.float32), dlake=lake.astype(np.float32), field=field.astype(np.float32))
    # Offsets to the nearest path, as paint.py stores them.
    w = np.load(T + 'winter_ways.npz'); c1 = np.vstack([np.stack([np.interp(np.arange(0, L[-1], 1.), L, v[:, i]) for i in (0, 1)], 1) for v in walks.values() for L in [np.r_[0, np.cumsum(np.hypot(*np.diff(v[:, :2], axis=0).T))]]]); dd, k = reach(c1, x, z, 26.); vec = np.full(x.shape + (2,), 24.); ok = np.isfinite(dd); vec[ok] = np.stack([c1[k, 0] - x, c1[k, 1] - z], -1)[ok]; way = np.full((ROWS, N, 2), 24.); way[:N] = w['way']; road = np.zeros((ROWS, N), bool); road[:N] = w['road']; keep = land > .5; way[J0:][keep] = vec[keep]; first = sum(len(np.arange(0, np.hypot(*np.diff(v[:, :2], axis=0).T).sum(), 1.)) for n, v in walks.items() if n < 'road'); m_ = len(np.arange(0, np.hypot(*np.diff(walks['road'][:, :2], axis=0).T).sum(), 1.)); road[J0:][keep] = (ok & (k >= first) & (k < first + m_))[keep]; np.savez(T + 'high_ways.npz', way=way.astype(np.float32), road=road)
    # The ground photograph, 2.5 m a dot.
    M = 4096; R2 = 2 * ROWS; ground = np.zeros((R2, M, 3), np.uint8); ground[:M] = np.load(T + 'winter_ground.npy'); src = {k: v.astype(np.float32) for k, v in dict(h=h, sb=sb, rock=m['rock'][J0:], scree=m['scree'][J0:], snow=m['snow'][J0:], wood=wood, lush=lush, d=d, dp=dp, lake=np.where(wet, 0, lake), wet=wet * 1., f=np.where(z > Z0 + SPAN - 1, 1, f), aspen=aspen, melt=gaussian_filter(m['snow'][J0:], 1.7), hollow=hollow, field=np.minimum(field, 900), high=high, inside=inside, falls=falls_).items()}
    for top in range(2 * J0, R2, 512):
        n = min(512, R2 - top); X, Zz = np.meshgrid(X0 + (np.arange(M) + .5) * SPAN / M, Z0 + (np.arange(top, top + n) + .5) * SPAN / M); mx, mz = np.meshgrid(((np.arange(M) + .5) * N / M - .5).astype(np.float32), ((np.arange(top, top + n) + .5) * N / M - .5 - J0).astype(np.float32)); U = {k: cv2.remap(v, mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) for k, v in src.items()}
        e1, e2, e3, e4 = (fbm(X, Zz, w, o, g, sd).astype(np.float32) for w, o, g, sd in ((38, 4, .6, 831), (11, 2, .7, 832), (170, 4, .55, 833), (620, 4, .5, 834)))
        # Turf: sap green in the hollows, straw and moss on the humps, dark mats of willow along the water, brown sedge high up.
        img = np.empty(X.shape + (3,), np.float32); img[:] = col(.098, .132, .034); lay(img, col(.160, .165, .052), ss(-.05, .42, e3 + .4 * e1 - .05 * U['hollow'])); lay(img, col(.058, .094, .024), .75 * ss(.05, .45, -e3 + .5 * e1 + .5 * U['lush'] - .2)); lay(img, col(.175, .150, .078), .75 * ss(3050, 3550, U['h'] + 260 * e3) * ss(-.3, .3, e1 + .4 * e2)); lay(img, col(.045, .068, .026), .85 * ss(.10, .34, e1 + .5 * e3 + .6 * np.exp(-(U['d'] / 30) ** 2) - .38) * ss(.25, .6, U['lush']) * ss(3500, 3200, U['h']))
        img *= (1 + .20 * e2 + .14 * e1)[..., None]; lay(img, col(.215, .195, .130) * (1 + .2 * e2)[..., None], .5 * ss(.26, .50, e2 + .5 * e1) * ss(2500, 3200, U['h']))          # stones that look through
        under = np.empty_like(img); under[:] = col(.046, .050, .024); lay(under, col(.092, .118, .034), U['aspen']); lay(img, under * (1 + .4 * e2)[..., None], ss(.35, .75, U['wood'] + .15 * e1)); rust = np.maximum(rusty(X, Zz), 1.3 * np.maximum(1 - ss(22, 34, segment(X, Zz, *TAILINGS)), .8 * (1 - ss(14, 30, np.hypot(X - PADS[0][0], Zz - PADS[0][1]))))).astype(np.float32); red = RED(X, Zz).astype(np.float32); gran = GRANITE(X, Zz).astype(np.float32)
        sc = np.empty_like(img); sc[:] = col(.205, .187, .162); lay(sc, col(.285, .262, .225), ss(0, .4, e1 + .4 * e3)); lay(sc, col(.140, .126, .112), .7 * ss(.05, .4, -e1 - .3 * e3)); lay(sc, col(.262, .148, .080), .85 * rust * ss(-.35, .25, e3 + .5 * e1)); lay(sc, col(.310, .222, .118), .6 * rust * ss(.1, .4, e1 - .3 * e3)); lay(sc, col(.178, .108, .088), .85 * red * ss(-.4, .2, e3 + .4 * e1)); lay(sc, col(.305, .290, .265), .7 * gran); sc *= (1 + .26 * e2)[..., None]; lay(img, sc, ss(.36, .64, U['scree'] + .26 * e2 + .10 * e1))
        lay(img, rockface(X, U['h'].astype(np.float64), Zz, e1.astype(np.float64)) * (1 + .3 * e2)[..., None], ss(.40, .60, U['rock'] + .25 * e2)); melt = ss(.03, .20, U['melt'] + .10 * e2 + .05 * e1) * (1 - ss(.5, .7, U['rock'])); lay(img, np.where((e2 + .6 * e1 > .02)[..., None], col(.150, .122, .070), col(.112, .098, .074)) * (1 + .3 * e2)[..., None], .80 * melt); sn = np.empty_like(img); sn[:] = col(.60, .635, .69); lay(sn, col(.52, .50, .49), .55 * ss(.0, .35, e1 + .5 * e2)); lay(img, sn, ss(.47, .60, U['snow'] + .10 * e2))
        # Shores: pale flat stones, darker under water, green where it is deep.
        lay(img, col(.270, .248, .205) * (1 + .3 * e2)[..., None], (1 - ss(.5, 6, U['lake'] - 9 * ss(-.22, .42, e3 + .7 * e1) + 3 * e2)) * .85); lay(img, col(.185, .170, .130) * (1 + .3 * e2)[..., None], ss(.35, .65, U['wet'])); lay(img, col(.215, .165, .118) * (1 + .1 * e2)[..., None], .55 * (1 - ss(.4, 1.9, U['dp'] + .6 * e2)) * (1 - .75 * ss(.45, .7, U['snow']))); lay(img, col(.105, .150, .042) * (1 + .1 * e2)[..., None], .8 * (1 - ss(MEADOW[2] - 10, MEADOW[2] + 40, U['field'] + 14 * e1)))
        img *= 1 - .50 * (1 - ss(1.2, 5.5, U['d'] + 2.5 * e2))[..., None] * (1 - ss(.4, .6, U['snow']))[..., None]          # wet along the water
        lay(img, col(.052, .105, .098) * (1 + .3 * e2)[..., None], .92 * ss(-.4, 1.2, U['inside'])); lay(img, col(.50, .56, .57) * (1 + .25 * e2)[..., None], ss(-.2, 1., U['inside']) * np.clip(.16 + 1.1 * U['falls'] + .5 * e2, 0, .9))          # as it looks from far off: teal, and white where it falls
        a = ss(.38, .62, U['f'] + .24 * e1 + .12 * e2)[..., None].astype(np.float32) * (U['f'] > .02)[..., None]; a = np.where((Zz > Z0 + SPAN - 6)[..., None], 1, a); g = ground[top:top + n].astype(np.float32); ground[top:top + n] = np.clip(g + (srgb(img).astype(np.float32) - g) * a + .5, 0, 255).astype(np.uint8)
    np.save(T + 'high_ground.npy', ground); log('ground')
    X, Zz = lattice(fx0, fz0, N, N, fc); W = highland(X, Zz); e3, e4 = fbm(X, Zz, 420, 4, .55, 833), fbm(X, Zz, 1500, 4, .5, 834); R_ = ss(.35, .65, W + .3 * e3 * (W > .02)); gy, gx_ = np.gradient(far, fc); sl = np.hypot(gx_, gy); sh = np.clip((gx_ * SUN[0] + gy * SUN[2]) / np.maximum(sl, .1), -1, 1); hol = gaussian_filter(far, 5) - gaussian_filter(far, 1.2)
    img = np.empty(X.shape + (3,), np.float32); img[:] = col(.100, .128, .038); lay(img, col(.150, .150, .058), ss(-.1, .4, e4 + .5 * e3)); lay(img, col(.180, .164, .146), ss(3000, 3350, far + 260 * e3)); lay(img, col(.150, .137, .126), ss(.70, .92, sl)); crest = far - gaussian_filter(far, 2.5); trees_ = ss(-.20, .20, .75 * e3 + .35 * e4 + .55 * sh * ss(.12, .4, sl) + .02 + .30 * ss(2500, 1900, far)) * ss(2950, 2650, far + 200 * e4) * (1 - ss(1.0, 1.35, sl + .5 * e3)) * (1 - ss(3, 20, crest)) * ss(1330, 1620, far + 160 * e4); lay(img, col(.034, .044, .022), .92 * trees_); s_ = ss(.22, .52, (far - 3130) / 420 + .5 * sh + .012 * hol + .6 * e3 - .8 * ss(.8, 1.3, sl)); lay(img, col(.60, .635, .69), s_)
    # The wide valley: hay meadows and sage, cottonwoods along a river that winds.
    flat = ss(.14, .05, gaussian_filter(sl, 1.5)) * ss(1700, 1500, far); e5 = fbm(X, Zz, 230, 4, .6, 835); lay(img, col(.205, .172, .088), flat * .8 * ss(-.12, .28, e4 + .7 * e3)); lay(img, col(.128, .150, .046), flat * .7 * ss(.10, .30, e3 - .5 * e4))
    main = course(vales['monarch'], 40.)[0]; dr = reach(main, X + 420 * fbm(X, Zz, 1700, 3, .5, 836) + 90 * e3, Zz + 420 * fbm(X, Zz, 1700, 3, .5, 837))[0]; lay(img, col(.036, .050, .020), flat * .9 * ss(.05, .30, e5 + .9 * np.exp(-(dr / 170) ** 2) - .35)); lay(img, col(.300, .275, .225), flat * .85 * (1 - ss(40, 95, dr + 60 * e5)) * (Zz > Z0 + ROWS * C5)); lay(img, col(.085, .135, .165), flat * (1 - ss(22, 46, dr)) * (Zz > Z0 + ROWS * C5))
    g = np.load(T + 'winter_fargound.npy').astype(np.float32); np.save(T + 'high_fargound.npy', np.clip(g + (srgb(img) - g) * R_[..., None] + .5, 0, 255).astype(np.uint8)); w = np.load(T + 'winter_farwoods.npy'); np.save(T + 'high_farwoods.npy', (w * (1 - R_) + R_ * .85 * trees_).astype(np.float32)); log('far')
def plant():
    q = np.load(T + 'stage3.npz')['h'].astype(np.float64); m = dict(np.load(T + 'high_maps.npz')); hi = np.load(T + 'high.npz'); rng = np.random.default_rng(79); z0 = Z0 + J0 * C5
    whole = lambda k, x, z: sample(m[k], x, z, X0, Z0, C5); part = lambda k, x, z: sample(m[k], x, z, X0, z0, C5); noise = lambda x, z, w, s: fbm(x.reshape(1, -1), z.reshape(1, -1), w, 3, seed=s)[0]
    def scatter(step, x0, x1, za, zb):
        """A place for every square of a net. The net itself is drawn out of shape, or a wood seen from above would stand in rows."""
        x, z = np.meshgrid(np.arange(x0, x1, step), np.arange(za, zb, step)); x = x + (np.arange(x.shape[0])[:, None] % 2) * step / 2; u, v = (1.7 * step * fbm(x, z, 6.5 * step, 2, .5, 868 + i) for i in (0, 1)); return (x + u + rng.uniform(-.8, .8, x.shape) * step).ravel(), (z + v + rng.uniform(-.8, .8, z.shape) * step).ravel()
    old = np.load(T + 'winter_trees.npy'); edge = highland(old[:, 0], old[:, 1]) + .25 * noise(old[:, 0], old[:, 1], 140, 861); sets = [old[(edge < rng.uniform(.2, .55, len(old))) & (highland(old[:, 0], old[:, 1]) < .9)]]
    core = lambda x, z: (np.abs(x) < 1250) & (z > 3700); end = Z0 + ROWS * C5 - 20
    # The last pass fills up the aspen groves, where the trunks stand close together.
    from stone import CORE
    line_ = cKDTree(hi['rail'][hi['rail'][:, 4] < 1, :2])
    ways_ = [q for q in json.load(open('public/world/stone.json'))['formations'] if q[0] in CORE and q[3] > 2300]          # no trees in the air a pilot needs before a hole in the rock
    def lane(x, z, q): dx, dz = x - q[1], z - q[3]; u, v = dx * np.cos(q[4]) - dz * np.sin(q[4]) - CORE[q[0]][0] * q[5] * q[7], dx * np.sin(q[4]) + dz * np.cos(q[4]); return (np.abs(u) < 17 + .06 * np.maximum(-v, 0)) & (v > -170) & (v < 75)
    free = lambda x, z: np.logical_and.reduce([np.hypot(x - a, z - b) > r for a, b, r in CLEAR + [(hi['mill'][0], hi['mill'][1], 13)] + [(p[0] + (p[3] - p[0]) * k, p[1] + (p[4] - p[1]) * k, 8) for p in hi['spans'] for k in np.linspace(-.1, 1.1, 13)]] + [~lane(x, z, q) for q in ways_])
    for step, box, inside in ((6.7, (-1250, 1250, 3700, end), True), (13.2, (X0 + 20, X0 + SPAN - 20, 950, end), False), (6.8, (-1100, 1100, 5700, 7700), None)):
        x, z = scatter(step, *box); ok = part('aspen', x, z) > .6 if inside is None else core(x, z) == inside; x, z = x[ok], z[ok];
        w = whole('wood', x, z) / .84 * (1 - ss(.35, .6, whole('rock', x, z))); y = sample(q, x, z, X0, Z0, C5); sl = part('hslope', x, z); land = highland(x, z); asp = part('aspen', x, z); dp, dc, dl = part('dpath', x, z), part('dcreek', x, z), part('dlake', x, z); dt_ = np.minimum(line_.query(np.stack([x, z], 1), distance_upper_bound=30)[0], 30); top = ss(2350, 3000, y); g = noise(x, z, 95, 862); g2 = noise(x, z, 30, 863)
        # At the upper edge of the forest: islands of low, wind-pruned firs in the lee of each other.
        scrub = ss(2760, 2900, y) * (1 - ss(3130, 3260, y)) * ss(.12, .38, g + .5 * g2) * (1 - ss(.8, 1.05, sl)) * (1 - ss(.4, .7, whole('snow', x, z))) * (1 - ss(.5, .8, whole('rock', x, z))); lone = .012 * (1 - ss(2500, 2900, y)) * (1 - ss(.6, .9, sl)) * (1 - ss(.3, .5, whole('rock', x, z))); p = np.maximum(np.maximum(ss(.18, .72, w) * .92, lone), .5 * scrub)
        ok = (rng.random(x.size) < p) & (land > .8) & (y > 60) & free(x, z) & (dl > 5) & (dt_ > 7) & (dc > 1.8) & (np.hypot(x - MEADOW[0], z - MEADOW[1]) > MEADOW[2] + 55); x, z, w, y, sl, asp, dp, top, g, scrub, p = (v[ok] for v in (x, z, w, y, sl, asp, dp, top, g, scrub, p)); u, v = rng.random(x.size), rng.random(x.size); border = 1 - ss(.35, .8, w)
        kind = np.where(u < .66 + .25 * g, 0, 1); kind = np.where(v < .10 * ss(.1, .4, noise(x, z, 240, 864)) * (1 - top), 2, kind); kind = np.where((rng.random(x.size) < asp * .97) & (w > .30), 6, kind); kind = np.where((kind != 6) & (rng.random(x.size) < .035 + .05 * top), 4, kind)
        size = (27 - 14 * top) * np.exp(rng.normal(0, .22, x.size)) * (1 + .25 * noise(x, z, 130, 865)) * (1 - .22 * border); young = rng.random(x.size) < .14 + .22 * border; size = np.where(young & (kind != 6), size * rng.uniform(.16, .5, x.size), size); size = np.where(kind == 6, (15.5 - 4 * ss(1900, 2500, y)) * np.exp(rng.normal(0, .16, x.size)) * (1 - .25 * border), size); size = np.where(kind == 4, size * .72, size)
        low = .5 * scrub >= p - 1e-9; size = np.where(low, rng.uniform(.9, 3.2, x.size), size); kind = np.where(low, np.where(rng.random(x.size) < .85, 1, 4), kind); keep = dp > 1.9 + .14 * size; sets.append(np.stack([x, z, np.clip(size, .8, 38), kind, whole('open_sun', x, z)], 1)[keep]); log('trees', step, keep.sum(), np.bincount(kind[keep].astype(int), minlength=7))
    # Willows: thickets waist to head high along the upper creeks and on wet ground. Kind 3 is a birch, and as small as this it passes for one.
    x, z = scatter(2.5, -2600, 2600, 2300, 7600); dc = part('dcreek', x, z); near_ = dc < 26; x, z, dc = x[near_], z[near_], dc[near_]; y = sample(q, x, z, X0, Z0, C5); g = noise(x, z, 34, 866); p = ss(.3, 1.8, dc) * (1 - ss(6, 24, dc + 16 * noise(x, z, 60, 867))) * ss(-.12, .16, g) * ss(2050, 2350, y) * (1 - ss(3440, 3600, y)) * (1 - ss(.75, 1., part('hslope', x, z))) * (1 - ss(.2, .5, whole('snow', x, z))) * (1 - ss(.3, .6, whole('rock', x, z)))
    ok = (rng.random(x.size) < .85 * p) & free(x, z) & (part('dlake', x, z) > 4) & (part('dpath', x, z) > 2.6); x, z, g = x[ok], z[ok], g[ok]; sets.append(np.stack([x, z, np.clip(1.9 * np.exp(rng.normal(0, .3, x.size)) * (1 + .8 * g), 1., 3.6), np.full(x.size, 3), whole('open_sun', x, z)], 1)); log('willows', len(x))
    trees = np.vstack(sets); trees = pack(trees, T + 'high_trees.bin', rng); np.save(T + 'high_trees.npy', trees); S = np.array(SUN) / np.linalg.norm(SUN); flat = np.hypot(S[0], S[2]); np.save(T + 'high_treeshade.npy', np.exp(-1.5 * shade(trees[:, :4].astype(np.float64), C5, S[0] / flat, S[2] / flat, S[1] / flat, ROWS)) * .85 + .15)
    # Boulders: at the feet of the talus fans, on the moraines round the lakes, and erratics out in the meadows.
    old = np.load(T + 'winter_rocks.npy'); old = old[highland(old[:, 0], old[:, 1]) < .5]; x, z = scatter(6.2, -1500, 1500, 1900, 8300); y, sl = sample(q, x, z, X0, Z0, C5), part('hslope', x, z); dl, dc, dp = part('dlake', x, z), part('dcreek', x, z), part('dpath', x, z); g = noise(x, z, 60, 871); sc = whole('scree', x, z)
    p = .17 * sc * (sl < .95) + .022 * ss(2600, 3100, y) * (1 - ss(.7, 1., sl)) + .0065 + .15 * np.exp(-((dl - 5) / 5) ** 2) + .22 * np.exp(-(dc / 4.5) ** 2) + .035 * np.exp(-(dp / 12) ** 2) * ss(2700, 3300, y); p *= ss(-.3, .3, g) * (np.minimum(line_.query(np.stack([x, z], 1), distance_upper_bound=30)[0], 30) > 7) * np.all([np.hypot(x - a, z - b) > r + 13 for a, b, r in PADS], axis=0) * (sl < 1.1) * (dl > 1) * (dp > 1.6) * (np.hypot(x - MEADOW[0], z - MEADOW[1]) > MEADOW[2] + 30) * (1 - .7 * ss(.4, .7, whole('snow', x, z))); ok = rng.random(x.size) < p; x, z, sc = x[ok], z[ok], sc[ok]; size = np.clip(np.exp(rng.normal(.20, .76, x.size)) * (1 + .5 * sc), .4, 11); size = np.where(np.hypot(x + 1260, z - 2830) < 85, np.minimum(size, 1.7), size)          # nobody digs a mine under a rock as big as a house
    # And in the rivers: at the lips, where they part the water, and here and there on the way.
    seen = hi['wet'].astype(np.float32); mid = []
    for k in hi.files:
        if not k.startswith('creek_'): continue
        c = hi[k]; c = c[(np.abs(c[:, 0]) < 1500) & (c[:, 1] < 8300) & (c[:, 1] > 1900) & (sample(seen, c[:, 0], c[:, 1], X0, z0, C5) < .2)]
        if len(c) < 9: continue
        t = np.gradient(c[:, :2], axis=0); t /= np.hypot(*t.T)[:, None] + 1e-9; quick = ss(.2, 1.2, np.r_[c[:-1, 3] - c[1:, 3], 0])
        for r_ in range(3):
            on = rng.random(len(c)) < (.11 + .25 * quick) * ss(1.0, 5., c[:, 2]) ** .6; u = rng.uniform(-.95, .95, len(c)) * c[:, 2]; u = np.where((c[:, 1] > 7540) & (k == 'creek_monarch'), np.sign(u) * np.maximum(np.abs(u), .62 * c[:, 2]), u); w_ = np.clip(np.exp(rng.normal(.70, .45, len(c))) * (.55 + .07 * c[:, 2]), .8 + 1.9 * (.42 + .09 * c[:, 2]), .62 * c[:, 2] + 1.6); mid.append(np.stack([c[:, 0] - t[:, 1] * u, c[:, 1] + t[:, 0] * u, w_], 1)[on])          # tall enough to stand well out of the water
    mid = np.vstack(mid); log('in the water', len(mid)); kinds_ = np.r_[rng.integers(0, 6, x.size), np.array([0, 1, 3, 4])[rng.integers(0, 4, len(mid))]]; x, z, size = np.r_[x, mid[:, 0]], np.r_[z, mid[:, 1]], np.r_[size, mid[:, 2]]
    rocks = pack(np.vstack([old, np.stack([x, z, size, kinds_, whole('sun', x, z)], 1)]), T + 'high_rocks.bin', rng); log('trees', len(trees), 'rocks', len(rocks), 'new', len(x))
def places():
    """Creeks, footpaths and lakes for the game to draw: src/highland.js reads them."""
    q = np.load(T + 'stage3.npz')['h'].astype(np.float64); hi = np.load(T + 'high.npz'); at_ = lambda x, z: sample(q, x, z, X0, Z0, C5); creeks = []
    wet = hi['wet'].astype(np.float32); under = lambda x, z: sample(wet, x, z, X0, Z0 + J0 * C5, C5)          # 1 out on a lake
    for k in hi.files:
        if not k.startswith('creek_'): continue
        c = hi[k]; ok = (np.abs(c[:, 0]) < SPAN / 2 - 60) & (c[:, 1] < Z0 + ROWS * C5 - 70) & (under(c[:, 0], c[:, 1]) < .5)
        # Beyond the crest the land is another's: no water hangs in the air over it.
        over = c[:, 3] - at_(c[:, 0], c[:, 1]); ok &= median_filter(over, 21, mode='nearest') < 9.
        # Where it has run into a wider one it is that one's water.
        for o in hi.files:
            if o.startswith('creek_') and o != k and hi[o][:, 2].mean() > c[:, 2].mean():
                far, j = cKDTree(hi[o][:, :2]).query(c[:, :2]); inside = np.flatnonzero(far < .55 * hi[o][j, 2]); ok[inside[inside > inside[0] + 1] if len(inside) else inside] = False
        a = 0
        while a < len(c):                        # a creek ends where it runs into a lake, and goes on at its outlet
            if not ok[a]: a += 1; continue
            b = a
            while b < len(c) and ok[b]: b += 1
            if b - a > 8:
                p = c[a:b]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]; t = np.arange(0, L[-1], 1.); x, z, w, y = (np.interp(t, L, p[:, i]) for i in range(4)); w = w * np.clip(1. + .55 * fbm(t[None], t[None] * 0, 17, 3, .55, 851)[0], .72, 1.3); steep = np.abs(np.gradient(gaussian_filter1d(y, 2))); near_ = cv2.dilate((steep > .55).astype(np.uint8), np.ones((25, 1), np.uint8)).ravel(); keep, last = [], -99
                for i in range(len(t)):
                    if t[i] - last >= (4. if near_[i] else 8.): keep.append(i); last = t[i]
                creeks.append([[round(float(v), 1) for v in r] for r in zip(x[keep], z[keep], w[keep], y[keep])])
            a = b
    walks = {k[5:]: [[round(float(v), 1) for v in r[:2]] for r in hi[k][::3]] for k in hi.files if k.startswith('walk_')}
    P = json.load(open('public/world/places.json')); P['high'] = dict(mill=[round(float(v), 2) for v in hi['mill']], spans=[[round(float(v), 2) for v in r] for r in hi['spans']], rail=[[round(float(v), 2) for v in r[:3]] + [int(r[3]), int(r[4])] for r in hi['rail']], creeks=creeks, walks=walks, lakes=[[k] + [round(float(v), 2) for v in l] for k, l in LAKES.items()]); json.dump(P, open('public/world/places.json', 'w'), separators=(',', ':')); log('places', len(creeks), {k: len(v) for k, v in walks.items()})
def stones():
    """Rocks from the pack of stone.py: some with a hole to fly through, teeth along the ridges, scanned crags on the walls."""
    from stone import CORE
    S = json.load(open('public/world/stone.json')); half = {m['name']: m['half'] for m in S['shapes']}; far_ = lambda q, i, j: highland(np.float64(q[i]), np.float64(q[j])) < .5; out = [q for q in S['formations'] if far_(q, 1, 3)]; clad = [q for q in S['crags'] if far_(q, 1, 3)]; n0 = len(out), len(clad)
    H = np.load(T + 'stage3.npz')['h'].astype(np.float64); at_ = lambda x, z: sample(H, x, z, X0, Z0, C5); G2 = gaussian_filter(H, 6); hi = np.load(T + 'high.npz'); W = cKDTree(np.vstack([hi[k][:, :2] for k in hi.files if k.startswith('walk_')])); B = cKDTree(np.vstack([hi[k][:, :2] for k in hi.files if k.startswith('creek_')])); R = cKDTree(hi['rail'][:, :2])
    lakes = lambda x, z: min(np.hypot(x - l[0], z - l[1]) - max(l[3], l[4]) for l in LAKES.values())
    def stand(n, x, z, yaw, sc, sink):
        flip = 1 - 2 * (sum(q[0] == n for q in out) % 2); out.append([n, round(float(x), 2), round(float(at_(x, z)) - sink * sc, 2), round(float(z), 2), round(float(yaw), 4), round(float(sc), 3), 0, flip])
    for n, x, z, a, sc in HOLES:
        # Move it a little, so that a pilot can dive in from above and pull out below.
        cx, cy, rx, ry, _ = CORE[n]; cx *= 1 - 2 * (sum(q[0] == n for q in out) % 2); best = (-1e9,); w = half[n][0] * sc * .55
        for ox in range(-140, 141, 10):
            for oz in range(-170, 171, 10):
                X, Z = x + ox, z + oz; c, s = np.cos(a), np.sin(a)
                for yaw in (a - .35, a, a + .35):
                    c, s = np.cos(yaw), np.sin(yaw); hx, hz = X + c * cx * sc, Z - s * cx * sc; g0 = at_(hx, hz); base = float(at_(X, Z)) * .5 + min(at_(X + c * w * k, Z - s * w * k) for k in (-1, 0, 1)) * .5 - 3 * sc; eye = max(base + cy * sc, g0 + 6); d1, d2 = np.array([12, 24, 36, 50, 70, 95, 130.]), np.array([12, 24, 40, 60, 85, 120, 155, 200, 260.])
                    gone, come = (eye - d1 / 2.6 - at_(hx + s * d1, hz + c * d1)).min(), (eye + d2 / 1.6 - np.maximum(at_(hx - s * d2 - c * 7, hz - c * d2 + s * 7), at_(hx - s * d2 + c * 7, hz - c * d2 - s * 7))).min(); room = base + (cy + ry * .8) * sc - max(g0, base + (cy - ry) * sc); dw, db = W.query([X, Z])[0], B.query([hx, hz])[0]
                    v = 1.4 * min(gone, 20) + min(come, 22) + 1.2 * min(room, 1.6 * ry * sc) - .05 * np.hypot(ox, oz) - 2 * max(0, 9 - dw) - 60 * (lakes(X, Z) < w + 12)
                    # Not with a corner out over a drop, where it would look like a slab set down on the ridge.
                    v -= 1.5 * max(0, base - 2 - min(at_(X + c * u * w * 1.3 + s * t * half[n][2] * sc * .6, Z - s * u * w * 1.3 + c * t * half[n][2] * sc * .6) for u in (-1, 1) for t in (-1, 1)))
                    if v > best[0]: best = (v, X, Z, yaw, gone, come, room)
        print('  %-8s at %5.0f %5.0f  way out %5.1f in %5.1f opening %5.1f' % (n, *best[1:3], *best[4:])); stand(n, *best[1:4], sc, 3)
    rng = np.random.default_rng(41); holes_ = [q for q in out[n0[0]:]]
    def shut(x, z, r):
        for q in holes_:
            dx, dz = x - q[1], z - q[3]; u, v = dx * np.cos(q[4]) - dz * np.sin(q[4]), dx * np.sin(q[4]) + dz * np.cos(q[4]); u -= CORE[q[0]][0] * q[5] * q[7]
            if abs(u) < 24 + r and -230 < v < 150: return True
        return False
    def drawn(x, z):
        """The ridge as it is drawn from far off, on a grid of 40 m: a sharp crest is cut off, and a rock on it would hang in the sky."""
        return min(float(sample(H[p::8, q::8], x, z, X0 + (q - 3.5) * C5, Z0 + (p - 3.5) * C5, 40.)) for p in (0, 4) for q in (0, 4))
    for (ax, az), (bx, bz), n, size in TEETH:
        L = np.hypot(bx - ax, bz - az); nx, nz = (bz - az) / L, -(bx - ax) / L
        for i in range(n):
            t = (i + rng.uniform(.15, .85)) / n; o = np.arange(-120, 121, 6.); x, z = ax + (bx - ax) * t + nx * o, az + (bz - az) * t + nz * o; k = int(np.argmax(sample(G2, x, z, X0, Z0, C5))); x, z = x[k] + rng.normal(0, 4), z[k] + rng.normal(0, 4); m = ('spire', 'fin', 'blade', 'spire', 'spire')[rng.integers(5)]; sc = rng.uniform(*size) * (.75 if m == 'blade' else 1)
            if W.query([x, z])[0] < 9 + half[m][0] * sc or shut(x, z, 14) or float(at_(x, z)) - drawn(x, z) > 11: continue
            # Its foot goes down to the lowest ground it covers, or it would hang over both sides of the ridge.
            yaw = np.arctan2(bx - ax, bz - az) + rng.normal(0, .15) + (1.57 if m in ('fin', 'blade') else 0); c, s = np.cos(yaw), np.sin(yaw); w, d = half[m][0] * sc * .62, half[m][2] * sc * .62; foot = min(float(at_(x + c * u + s * v, z - s * u + c * v)) for u in (-w, 0, w) for v in (-d, 0, d)); stand(m, x, z, yaw, sc, (float(at_(x, z)) - foot) / sc + 5)
    print('  teeth', len(out) - n0[0] - len(HOLES))
    # Crags on the steep ground along the valley and round the Shield.
    gy, gx = np.gradient(H, C5); sl = np.hypot(gx, gy); bulge = H - gaussian_filter(H, 5); x, z = lattice(X0, Z0, N, ROWS, C5); mid = np.minimum(segment(x, z, (-40, 2500), (60, 4700)), segment(x, z, (60, 4700), (-100, 6900))); mid = np.minimum(mid, segment(x, z, (-860, 3560), (-860, 4300)) * 2); want = np.clip((sl - 1.22) / .5, 0, 1) * (mid < 640) * (z > 2300) * (highland(x, z) > .95) * (bulge < 1.5); a_, b_ = np.where(rng.random(want.shape) < want * .045); order = rng.permutation(len(a_)); new = []
    for q in order:
        a, b = a_[q], b_[q]; X, Z = x[a, b], z[a, b]
        if len(new) >= 430 or GRANITE(np.array([[X]]), np.array([[Z]]))[0, 0] > .4 or W.query([X, Z])[0] < 13 or B.query([X, Z])[0] < 17 or R.query([X, Z])[0] < 21 or shut(X, Z, 6) or any((X - c[1]) ** 2 + (Z - c[3]) ** 2 < (9 + 3.2 * c[5]) ** 2 for c in new): continue
        yaw = np.arctan2(-gx[a, b], -gy[a, b]) + rng.normal(0, .22); n = ('crag', 'ledge', 'face')[rng.choice(3, p=[.08, .52, .4])]; sc = min(float(np.exp(rng.normal(0, .35)) * dict(crag=.85, ledge=.75, face=.85)[n] * np.clip(sl[a, b] / 1.5, .7, 1.5)), 1.25); lean = -float(np.clip(1.57 - np.arctan(sl[a, b]), 0, .75)) * .8; back = half[n][2] * sc * .55; X, Z = X - np.sin(yaw) * back, Z - np.cos(yaw) * back
        new.append([n, round(float(X), 2), round(float(at_(X, Z)) - half[n][1] * sc * .42, 2), round(float(Z), 2), round(float(yaw), 3), round(sc, 3), round(lean, 3)])
    json.dump(dict(shapes=S['shapes'], formations=out, crags=clad + new), open('public/world/stone.json', 'w'), separators=(',', ':')); log('stones', len(out), n0[0], 'crags', len(new))
def base():
    for f in ('stage2.npz', 'maps.npz', 'ground.npy', 'fargound.npy', 'farwoods.npy', 'trees.npy', 'rocks.npy', 'treeshade.npy', 'ways.npz'): shutil.copy(T + f, T + 'winter_' + f)
if __name__ == '__main__':
    for step in sys.argv[1:]: {'base': base, 'shape': shape, 'water': water, 'join': join, 'paint': paint, 'plant': plant, 'places': places, 'stones': stones}[step]()
