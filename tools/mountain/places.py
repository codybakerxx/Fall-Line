"""Where people have built: houses, barns, lift towers, trail features."""
import numpy as np, json, sys
sys.path.insert(0, 'tools/mountain')
from layout import *
from shape import curve
H = np.load('/tmp/mt/stage2.npz')['h']; M = np.load('/tmp/mt/maps.npz'); cell = SPAN / N; rng = np.random.default_rng(21)
def at(a, x, z):
    u, v = (x - X0) / cell - .5, (z - Z0) / cell - .5; i, j = int(np.clip(u, 0, N - 2)), int(np.clip(v, 0, N - 2)); u -= i; v -= j
    return float((a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v)
r1 = lambda v: round(float(v), 2)
# --- lift: two spans of rope with towers that clear the ground and the trees
lift = [pads['top'][:2], pads['mid'][:2], pads['valley'][:2]]; spans = []
for a, b in zip(lift, lift[1:]):
    a, b = np.array(a, float), np.array(b, float); L = np.hypot(*(b - a)); n = int(round(L / 205)); s = np.linspace(0, 1, 400); g = np.array([at(H, *(a + (b - a) * t)) for t in s])
    # Prefer towers on local rises, where a real surveyor would put them.
    ts = [0.]
    for k in range(1, n):
        c = np.arange((k - .32) / n, (k + .32) / n, .004); score = [np.interp(t, s, g) - .5 * (np.interp(t - .05, s, g) + np.interp(t + .05, s, g)) for t in c]; ts.append(float(c[int(np.argmax(score))]))
    # A mast just outside each hall tips the ropes over the edge of its terrace.
    ts = [0., 40 / L] + [t for t in ts[1:] if 95 / L < t < 1 - 95 / L] + [1 - 40 / L, 1.]; towers = []
    for t in ts:
        x, z = a + (b - a) * t; towers.append([r1(x), r1(np.interp(t, s, g)), r1(z), 7.5 if t in (0., 1.) else 9.0 if min(t, 1 - t) * L < 50 else 15.0])
    for _ in range(120):                                            # raise towers until every rope clears 9 m
        for i in range(len(towers) - 1):
            p, q = towers[i], towers[i + 1]; d = np.hypot(q[0] - p[0], q[2] - p[2])
            for w in np.linspace(.008, .992, 60):
                x, z = p[0] + (q[0] - p[0]) * w, p[2] + (q[2] - p[2]) * w; y = (p[1] + p[3]) * (1 - w) + (q[1] + q[3]) * w - .022 * d * 4 * w * (1 - w)
                if y - at(H, x, z) < 9.5:
                    if p[3] > 7.5 and p[3] < 44: p[3] += .5 * (1 - w)
                    if q[3] > 7.5 and q[3] < 44: q[3] += .5 * w
    spans.append([[r1(v) for v in t] for t in towers])
print('towers', [len(s) for s in spans], 'tallest', max(t[3] for s in spans for t in s))
q = np.load('/tmp/mt/stream.npz'); stream, half = q['s'], q['half']
# --- trails with jumps on the straights and berms in the bends
paths = []
for t in trails:
    c = curve([(x, z, 0) for x, z in t], 3.0)[:, :2]; y = np.array([at(H, *p) for p in c]); d = np.gradient(c, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); a = np.unwrap(np.arctan2(d[:, 0], d[:, 1])); k = np.gradient(a) / 3; feats = []; last = -99
    for i in range(12, len(c) - 14):
        drop = (y[i - 3] - y[i + 6]) / 27
        if np.abs(k[i - 5:i + 8]).max() < .016 and drop > .10 and i - last > 19: feats.append(['jump', i, r1(rng.uniform(.9, 1.7))]); last = i
        elif abs(k[i]) > .019 and abs(k[i]) == np.abs(k[max(0, i - 7):i + 8]).max() and i - last > 6: feats.append(['berm', i, float(np.sign(k[i]))]); last = i
    paths.append(dict(points=[[r1(p[0]), r1(p[1])] for p in c], features=feats)); print('trail', len(c) * 3, 'm', sum(f[0] == 'jump' for f in feats), 'jumps', sum(f[0] == 'berm' for f in feats), 'berms')
# --- buildings
road = curve([(x, z, 0) for x, z in [(-900, -4800), (-600, -4790), (-300, -4745), (-60, -4690), (150, -4735), (330, -4730), (470, -4600), (520, -4560)]], 4)[:, :2]; built = []
fx, fz = pads['field'][:2]
def free(x, z, r): return all((x - b[1]) ** 2 + (z - b[2]) ** 2 > (r + b[4]) ** 2 for b in built) and np.hypot(x - fx, z - fz) > 66 + r and np.hypot(x - lift[2][0], z - lift[2][1]) > 26 + r
for i in range(6, len(road) - 4, 3):
    for side in (-1, 1):
        d = road[i + 2] - road[i - 2]; d /= np.linalg.norm(d); off = rng.uniform(13, 21) if rng.random() < .8 else rng.uniform(30, 46); x, z = road[i] + np.array([-d[1], d[0]]) * off * side
        if at(H, x, z) < 2.6 or not free(x, z, 10.5) or rng.random() < .22: continue
        built.append(['house', r1(x), r1(z), r1(np.arctan2(d[0], d[1]) + (np.pi / 2 if side > 0 else -np.pi / 2) + rng.normal(0, .12)), 8.5, int(rng.integers(0, 1000))])
built.append(['church', -150., -4655., .3, 12, 1])
n = 0
for _ in range(9000):
    x, z = rng.uniform(-900, 800), rng.uniform(-4640, -1250); y = at(H, x, z)
    if at(M['wood'], x, z) > .12 or at(M['rock'], x, z) > .1 or at(M['slope'], x, z) > .52 or at(M['trail'], x, z) < 16 or at(M['lane'], x, z) < 20 or not 60 < y < 1650 or at(M['dg'], x, z) < 40: continue
    if at(M['dp'], x, z) < 26 or not free(x, z, 60 if n % 4 else 16): continue
    gx = at(H, x + 6, z) - at(H, x - 6, z); gz = at(H, x, z + 6) - at(H, x, z - 6); built.append(['barn' if rng.random() < .62 else 'house', r1(x), r1(z), r1(np.arctan2(-gx, -gz) + rng.normal(0, .2)), 7, int(rng.integers(0, 1000))]); n += 1
    if n > 34: break
print('buildings', len(built))
json.dump(dict(stream=[[r1(p[0]), r1(p[1]), r1(w)] for p, w in zip(stream, half)], lift=spans, trails=paths, buildings=[b[:4] + [b[5]] for b in built], road=[[r1(p[0]), r1(p[1])] for p in road], hut=list(pads['hut'][:2]), field=list(pads['field'][:2])), open('public/world/places.json', 'w'), separators=(',', ':'))
