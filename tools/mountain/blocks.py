"""Boulders of granite and old lava for the Fourteeners: broken along flat joints,
corners a little rounded, some split in two. They are added to the pack that
stone.py made, under the names g0 to g5.
    python3 tools/mountain/blocks.py
"""
import sys, json, gzip, numpy as np
sys.path.insert(0, 'tools/mountain')
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from stone import decimate, value3, vertex_normals
smax = lambda a, b, k: np.maximum(a, b) + np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
# How wide, tall and deep, how many faces, how round its corners are, and where it is split.
SHAPES = dict(g0=((1.5, 1.1, 1.2), 13, .05, None), g1=((1.2, 1.35, 1.05), 11, .04, None), g2=((1.75, .8, 1.3), 12, .05, (.35, .2)), g3=((1.25, 1.0, 1.3), 16, .10, None), g4=((1.1, 1.3, .95), 11, .04, (-.2, .9)), g5=((1.6, .65, 1.5), 10, .04, None))
def field(name, v=.045):
    (a, b, c), many, soft, split = SHAPES[name]; seed = 7 + int(name[1:]) * 31; rng = np.random.default_rng(seed); ax = [np.arange(-s - .22, s + .22 + v, v, dtype=np.float32) for s in (a * 1.25, b * 1.25, c * 1.25)]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3).astype(np.float32); Q = P + .05 * np.stack([value3(P, 1.3, seed + i, 2) for i in range(3)], 1); r = np.array([a, b, c], np.float32)
    # Joints come in sets that cross at steep angles: three main directions, wobbling, then odd faces that cut corners.
    base = np.linalg.qr(np.eye(3) + rng.normal(0, .22, (3, 3)))[0]; N = [s * base[i] + rng.normal(0, .10, 3) for i in range(3) for s in (1, -1)]; N += [n for n in rng.normal(0, 1, (many - 6, 3))]
    d = np.full(len(P), -9., np.float32)
    for i, n in enumerate(N):
        n = n / np.linalg.norm(n); far = float(np.linalg.norm(n * r)); lie = far * (rng.uniform(.80, .97) if i < 6 else rng.uniform(.74, .93)); step = 0
        # A face is not one plane: along a crack it steps back a hand's breadth.
        t = np.cross(n, rng.normal(0, 1, 3)); t /= np.linalg.norm(t); s = Q @ t.astype(np.float32); step = .055 * far * np.sign(np.sin(s * rng.uniform(1.6, 3.2) + rng.uniform(0, 6)) + .25)
        d = smax(d, Q @ n.astype(np.float32) - lie + step, soft)
    if split:
        n = np.array([1, split[0], split[1]]); n /= np.linalg.norm(n); e = np.abs(Q @ n.astype(np.float32) - .12 * a + .06 * value3(P, .8, seed + 9, 2)); d = smax(d, .045 - e, .03)
    d = d + .035 * value3(P, .62, seed + 5, 3) + .012 * value3(P, .16, seed + 6, 2)
    return d.reshape([len(q) for q in ax]), ax, v
def main():
    J = json.load(open('public/world/stone.json')); B = gzip.decompress(open('public/world/stone.bin', 'rb').read()); old = [s for s in J['shapes'] if s['name'] in SHAPES]
    if old: B = B[:min(l['v'] for s in old for l in s['lods'])]
    J['shapes'] = [s for s in J['shapes'] if s['name'] not in SHAPES]; at = len(B); blob = []
    for name in SHAPES:
        d, ax, v = field(name); V, F, _, _ = marching_cubes(d, 0); V = (V * v + [a[0] for a in ax]).astype(np.float32); F = F[:, ::-1].astype(np.int64); nor = vertex_normals(V, F)
        o = np.array([a[0] for a in ax]); look = lambda p: map_coordinates(d, ((p - o) / v).T, order=1, mode='nearest')
        if look(V + nor * .06).mean() < look(V - nor * .06).mean(): F = F[:, ::-1].copy(); nor = -nor
        ao = sum(np.clip(look(V + nor * t) / t + .1, 0, 1) for t in (.08, .2, .45)) / 3; V[:, 1] -= V[:, 1].min(); half = np.abs(V).max(0) * 1.001; lods = []; tree = cKDTree(V)
        for t in (2600, 420, 90):
            a, f = decimate(V, F, t); k = tree.query(a)[1]; q = np.zeros(len(a), dtype=[('p', '<i2', 4), ('n', 'i1', 4)]); q['p'][:, :3] = np.round(np.clip(a / half, -1, 1) * 32767); q['n'][:, :3] = np.round(vertex_normals(a, f) * 127); q['n'][:, 3] = np.round(np.clip(.35 + .65 * ao[k], 0, 1) * 127)
            vb, ib = q.tobytes(), f.astype('<u2').tobytes(); ib += b'\0' * (-len(ib) % 4); lods.append(dict(v=at, nv=len(a), i=at + len(vb), ni=len(f) * 3)); blob += [vb, ib]; at += len(vb) + len(ib)
        g = 28; hi = np.full((g, g), -9.); i = np.clip(((V[:, 0] - V[:, 0].min()) / np.ptp(V[:, 0]) * g).astype(int), 0, g - 1); j = np.clip(((V[:, 2] - V[:, 2].min()) / np.ptp(V[:, 2]) * g).astype(int), 0, g - 1); np.maximum.at(hi, (j, i), V[:, 1]); big = float(V[:, 1].max())
        J['shapes'].append(dict(name=name, half=[round(float(q), 4) for q in half], lods=lods, front=0, relief=[int(q) for q in np.clip(np.round(hi.ravel() / big * 100), -99, 100)], low=[float(V[:, 0].min()), float(V[:, 2].min())], span=[float(np.ptp(V[:, 0])), float(np.ptp(V[:, 2]))], deep=big)); print(name, [(l['nv'], l['ni'] // 3) for l in lods], [round(float(q), 2) for q in half])
    open('public/world/stone.bin', 'wb').write(gzip.compress(B + b''.join(blob), 9, mtime=0)); json.dump(J, open('public/world/stone.json', 'w'), separators=(',', ':'))
if __name__ == '__main__': main()
