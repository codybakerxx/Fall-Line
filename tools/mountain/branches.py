"""Cut single branches out of the scanned Poly Haven trees (CC0).

Each branch is stored with its base at the origin and its length along +X, so
trees.py can grow new trees from real twigs and needles.
Sources: fir_sapling_medium, pine_sapling_medium, tree_small_02.
"""
import bpy, glob, sys, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
SRC = '/tmp/as/a/%s/1k/*.gltf'

def load(name, part):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glob.glob(SRC % name)[0])
    o = [o for o in bpy.context.scene.objects if o.type == 'MESH' and part in o.name][0]; m = o.data
    m.calc_loop_triangles(); g = lambda c, a, n, t: (lambda b: (c.foreach_get(a, b), b)[1])(np.empty(len(c) * n, t))
    V = g(m.vertices, 'co', 3, np.float32).reshape(-1, 3); T = g(m.loop_triangles, 'vertices', 3, np.int32).reshape(-1, 3)
    L = g(m.loop_triangles, 'loops', 3, np.int32).reshape(-1, 3); mat = g(m.loop_triangles, 'material_index', 1, np.int32)
    uv = g(m.uv_layers[0].data, 'uv', 2, np.float32).reshape(-1, 2)
    _, w = np.unique(np.round(V * 2e4).astype(np.int64), axis=0, return_inverse=True)
    k = w.max() + 1; e = np.vstack([T[:, :2], T[:, 1:]]); _, l = connected_components(coo_matrix((np.ones(len(e)), (w[e[:, 0]], w[e[:, 1]])), shape=(k, k)), directed=False)
    return V, T, uv[L], mat, l[w][T[:, 0]], l[w], [x.name for x in m.materials]

def extract(name, part, wood, leaf, want, prefix, min_len, skip_trunk=True):
    V, T, UV, mat, fl, vl, names = load(name, part)
    wi = [i for i, n in enumerate(names) if n.endswith(wood)][0]; li = [i for i, n in enumerate(names) if n.endswith(leaf)][0]
    tubes = np.unique(fl[mat == wi]); order = sorted(tubes, key=lambda t: -np.ptp(V[vl == t][:, 2])); trunk = order[0]
    tubes = [t for t in tubes if t != trunk]
    axis = V[vl == trunk]; az = np.linspace(axis[:, 2].min(), axis[:, 2].max(), 40)
    ax = np.array([axis[np.abs(axis[:, 2] - z) < .3][:, :2].mean(0) if (np.abs(axis[:, 2] - z) < .3).any() else [0, 0] for z in az])
    cen = lambda z: np.array([np.interp(z, az, ax[:, 0]), np.interp(z, az, ax[:, 1])])
    P, own = [], []
    for i, t in enumerate(tubes):
        v = V[vl == t]; P.append(v); own += [i] * len(v)
    own = np.array(own); tree = cKDTree(np.vstack(P))
    lt = np.where(mat == li)[0]; comp, inv = np.unique(fl[lt], return_inverse=True)
    c = V[T[lt]].mean(1); cc = np.stack([np.bincount(inv, c[:, k]) for k in range(3)], 1) / np.bincount(inv)[:, None]
    d, j = tree.query(cc); mine = own[j][inv]; good = (d < .75)[inv]
    res = []
    for i, t in enumerate(tubes):
        v = P[i]; r = np.hypot(*(v[:, :2] - np.array([cen(z) for z in v[:, 2]])).T); base = v[r.argmin()]; tip = v[r.argmax()]
        length = np.linalg.norm(tip - base); f = np.concatenate([np.where((fl == t) & (mat == wi))[0], lt[(mine == i) & good]])
        if length < min_len or len(f) < 400: continue
        o = tip - base; a = np.arctan2(o[1], o[0]); R = np.array([[np.cos(a), np.sin(a), 0], [-np.sin(a), np.cos(a), 0], [0, 0, 1]])
        p = (V[T[f]] - base) @ R.T; reach = np.percentile(p[..., 0], 99.5)
        res.append((len(f) / reach, reach, p.astype(np.float32), UV[f], (mat[f] == li)))
    res.sort(key=lambda r: -r[0]); print(name, part, 'branches', len(res), [(round(r[1], 2), len(r[2])) for r in res[:want]])
    for k, r in enumerate(res[:want]): np.savez('/tmp/fr/%s%d.npz' % (prefix, k), p=r[2], uv=r[3], leaf=r[4], reach=r[1])

if __name__ == '__main__':
    extract('fir_sapling_medium', '_a_', 'branches', 'twigs', 7, 'firA', 1.3)
    extract('fir_sapling_medium', '_b_', 'branches', 'twigs', 5, 'firB', 1.3)
    extract('pine_sapling_medium', '_a_', 'bark', 'twig', 6, 'pine', .9)
    extract('tree_small_02', '_', 'branches', 'leaves', 8, 'leaf', .25)
