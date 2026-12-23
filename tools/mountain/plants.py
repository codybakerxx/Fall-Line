"""Plant trees and boulders. Writes compact lists the game reads directly."""
import numpy as np, sys, json
sys.path.insert(0, 'tools/mountain')
from shape import *
m = np.load('/tmp/mt/maps.npz'); h = np.load('/tmp/mt/stage2.npz')['h']; cell = SPAN / N
rng = np.random.default_rng(77)
def at(a, x, z):
    u, v = (x - X0) / cell - .5, (z - Z0) / cell - .5; i, j = np.clip(u.astype(int), 0, N - 2), np.clip(v.astype(int), 0, N - 2); u, v = u - i, v - j
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
def scatter(step, x0, x1, z0, z1):
    x, z = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step)); k = np.arange(x.shape[0])[:, None] % 2 * .5 * step
    return (x + k + rng.uniform(-.46, .46, x.shape) * step).ravel(), (z + rng.uniform(-.46, .46, z.shape) * step).ravel()
def grove(x, z, w, s): return fbm(x.reshape(1, -1), z.reshape(1, -1), w, 3, seed=s)[0]
# Dense where people fly, thinner on the outlying slopes.
sets = []
for step, box in ((6.4, (-1500, 1500, -4900, -900)), (10.5, (-5000, 5000, -6800, 3200))):
    x, z = scatter(step, *box)
    if step > 8:
        keep = ~((x > -1500) & (x < 1500) & (z > -4900) & (z < -900)); x, z = x[keep], z[keep]
    w = at(m['wood'], x, z); y = at(h, x, z); t = at(m['trail'], x, z)
    lone = (1 - ss(1180, 1560, y)) * ss(40, 120, y) * .035 * (1 - ss(.7, 1.0, at(m['slope'], x, z)))
    farm = at(m['farm'], x, z); lone = np.maximum(lone, farm * .035) * ss(6, 12, t) * ss(8, 16, at(m['lane'], x, z)) * ss(4, 12, at(m['pad'], x, z)) * ss(6, 10, at(m['road'], x, z))
    bare = ss(.45, .8, at(m['rock'], x, z)) * ss(.75, 1.05, at(m['slope'], x, z)); scrub = ss(1180, 1420, y) * (1 - ss(1850, 2080, y)) * ss(.10, .42, grove(x, z, 95, 96) + .35 * grove(x, z, 28, 97)) * (1 - ss(.9, 1.15, at(m['slope'], x, z))) * ss(4, 8, t) * ss(4, 12, at(m['pad'], x, z)) * (1 - ss(.4, .7, at(m['snow'], x, z))) * (step < 8)
    p = np.maximum(np.maximum(ss(.12, .75, w) * .93, lone) * (1 - bare), .55 * scrub)
    ok = (rng.random(x.size) < p) & (y > 3); x, z, y, w = x[ok], z[ok], y[ok], w[ok]
    top = ss(620, 1420, y); k = grove(x, z, 300, 91); q = rng.random(x.size); edge = 1 - ss(.35, .8, w)
    # 0 spruce, 1 fir, 2 pine, 3 birch, 4 dead snag, 5 larch
    kind = np.where(q < .60 + .2 * k, 0, 1)
    kind = np.where(rng.random(x.size) < .22 * top + .25 * ss(.15, .5, grove(x, z, 210, 92)), 5, kind)
    kind = np.where(rng.random(x.size) < .20 * ss(.1, .5, grove(x, z, 260, 93)), 2, kind)
    wet = np.exp(-at(m['dg'], x, z) / 40)
    kind = np.where(rng.random(x.size) < (1 - ss(380, 820, y)) * (.10 + .55 * edge + .4 * ss(.1, .4, grove(x, z, 170, 94)) + .4 * wet), 3, kind)
    kind = np.where(rng.random(x.size) < .012 + .02 * top, 4, kind)
    size = (23 - 12.5 * top) * np.exp(rng.normal(0, .24, x.size)) * (1 + .22 * grove(x, z, 130, 95)) * (1 - .22 * edge)
    young = rng.random(x.size) < .16 + .22 * edge; size = np.where(young, size * rng.uniform(.18, .55, x.size), size)
    size = np.where(kind == 3, size * .66, size); size = np.where(kind == 5, size * .92, size); size = np.where(kind == 4, size * .7, size)
    low = scrub[ok] * .55 > np.maximum(ss(.12, .75, w) * .93, lone[ok]); size = np.where(low, rng.uniform(.8, 2.3, x.size) * (1 - .3 * top), size); kind = np.where(low, np.where(rng.random(x.size) < .7, 2, 0), kind)
    sets.append(np.stack([x, z, np.clip(size, .8, 38), kind, at(m['open_sun'], x, z)], 1))
trees = np.vstack(sets)
trees = trees[(at(m['trail'], trees[:, 0], trees[:, 1]) > 2.4 + .19 * trees[:, 2]) & (at(m['lane'], trees[:, 0], trees[:, 1]) > 6 + .20 * trees[:, 2])]        # boughs keep off the trails and the ropes
# Keep the holes in the rock open, front and back, and the houses clear.
for name, X, Y, Z, yaw, sc, _, flip in json.load(open('public/world/stone.json'))['formations']:
    wide, long = dict(grand=(24, 62), twin=(36, 62), mid=(17, 48), eye=(15, 44), gate=(26, 80), bridge=(30, 60), spire=(9, 12), fin=(13, 13))[name]; dx, dz = trees[:, 0] - X, trees[:, 1] - Z
    a, b = dx * np.cos(yaw) - dz * np.sin(yaw), dx * np.sin(yaw) + dz * np.cos(yaw); trees = trees[~((np.abs(a) < wide * sc + .14 * np.abs(b)) & (b > -2.6 * long * sc) & (b < long * sc))]
from scipy.spatial import cKDTree
B = json.load(open('public/world/places.json'))['buildings']; d, _ = cKDTree([[b[1], b[2]] for b in B]).query(trees[:, :2]); trees = trees[d > 11]
# Never plant in the launch window or on top of the landing field.
print('trees', len(trees), np.bincount(trees[:, 3].astype(int)))
def pack(a, path):
    """x, z in 1/6 m, size and spin, kind and light: 8 bytes each, sorted by 160 m cell and shuffled inside it."""
    c = (np.floor((a[:, 0] - X0) / 160) + 64 * np.floor((a[:, 1] - Z0) / 160)).astype(int)
    a = a[np.lexsort((rng.random(len(a)), c))]
    o = np.zeros(len(a), dtype=[('x', '<u2'), ('z', '<u2'), ('s', '<u2'), ('k', 'u1'), ('l', 'u1')])
    o['x'] = np.round((a[:, 0] - X0) * 6); o['z'] = np.round((a[:, 1] - Z0) * 6); o['s'] = np.round(a[:, 2] * 256); o['k'] = a[:, 3]; o['l'] = np.round(np.clip(a[:, 4], 0, 1) * 255)
    # Planar layout compresses far better than records.
    d = lambda v: np.diff(v.astype(np.int32), prepend=0).astype(np.uint16)
    b = b''.join(np.frombuffer(q.tobytes(), np.uint8).reshape(-1, 2).T.tobytes() for q in (d(o['x']), d(o['z']), o['s'])) + o['k'].tobytes() + o['l'].tobytes()
    open(path, 'wb').write(b); return a
trees = pack(trees, '/tmp/mt/trees.bin'); np.save('/tmp/mt/trees.npy', trees)
# Far from the camera there are no live shadows. Lay each tree's shade on the map.
@nb.njit(fastmath=True, cache=True)
def shade(T, cell, sx, sz, tan):
    out = np.zeros((N, N), np.float32)
    for q in range(T.shape[0]):
        x, z, s, wide = T[q, 0] - X0, T[q, 1] - Z0, T[q, 2], .17 if T[q, 3] != 3 else .24; L = .92 * s / tan
        for k in range(9):
            t = (k + .5) / 9; r = max(1.2, wide * s * (1 - .8 * t)); sig = max(r * .75, .55 * cell); cx, cz = (x - sx * L * t) / cell - .5, (z - sz * L * t) / cell - .5; g = sig / cell; a = r * (L / 9) * 2 / (6.2832 * sig * sig) * .9
            for j in range(max(0, int(cz - 2.5 * g)), min(N, int(cz + 2.5 * g) + 2)):
                for i in range(max(0, int(cx - 2.5 * g)), min(N, int(cx + 2.5 * g) + 2)): out[j, i] += a * np.exp(-((i - cx) ** 2 + (j - cz) ** 2) / (2 * g * g))
    return out
S = np.array(SUN) / np.linalg.norm(SUN); flat = np.hypot(S[0], S[2]); np.save('/tmp/mt/treeshade.npy', np.exp(-1.5 * shade(trees[:, :4].astype(np.float64), cell, S[0] / flat, S[2] / flat, S[1] / flat)) * .85 + .15)
x, z = scatter(6.5, -1700, 1700, -4900, 500)
sl = at(m['slope'], x, z); y = at(h, x, z)
from scipy.spatial import cKDTree as KD; GX, GZ = np.meshgrid(X0 + (np.arange(N) + .5) * cell, Z0 + (np.arange(N) + .5) * cell); DW = KD(np.load('/tmp/mt/stream.npz')['s']).query(np.stack([GX.ravel(), GZ.ravel()], 1), workers=2, distance_upper_bound=60)[0].reshape(N, N); DW = np.minimum(DW, 60)
p = .16 * at(m['scree'], x, z) + .05 * at(m['rock'], x, z) * (sl < 1.0) + .012 * ss(1000, 1500, y) + .004 + .34 * np.exp(-(np.maximum(at(DW, x, z) - 2, 0) / 5) ** 2) * (at(DW, x, z) > 1.6)
p *= ss(3, 7, at(m['trail'], x, z)) * ss(3, 10, at(m['pad'], x, z)) * (sl < 1.15) * (y > 4) * (1 - at(m['farm'], x, z)) * ss(4, 8, at(m['road'], x, z)) * ss(20, 34, np.hypot(x, z))
ok = rng.random(x.size) < p; x, z = x[ok], z[ok]
size = np.clip(np.exp(rng.normal(-.15, .80, x.size)), .30, 9)
# Frost-shattered blocks around the exit, clear of the walk to the edge.
a, r = rng.uniform(0, 2 * np.pi, 260), 3.2 + 34 * rng.random(260) ** .7; ex, ez = r * np.cos(a), 12 + r * np.sin(a)
ok = (np.abs(ex) > 2.4 + .05 * np.abs(ez)) & (at(h, ex, ez) > 2370); ex, ez = ex[ok], ez[ok]; es = np.clip(np.exp(rng.normal(-.75, .62, ex.size)), .14, 2.4) * np.where(np.abs(ex) < 5, .6, 1)
x, z, size = np.r_[x, ex], np.r_[z, ez], np.r_[size, es]
rocks = pack(np.stack([x, z, size, rng.integers(0, 6, x.size), at(m['sun'], x, z)], 1), '/tmp/mt/rocks.bin'); np.save('/tmp/mt/rocks.npy', rocks)
print('rocks', len(rocks), 'over 3 m', (rocks[:, 2] > 3).sum())
