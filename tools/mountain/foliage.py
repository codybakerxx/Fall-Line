"""Photograph the boughs and the grown trees, and build the near meshes.
python3 tools/mountain/foliage.py -- boughs | trees [names] | pack"""
import sys, os, numpy as np, cv2
sys.path.insert(0, 'tools/mountain')
from trees import *
CW, CH, GRID = .60, 1.12, 8              # one view covers .60 x 1.12 tree heights
CELL = (128, 256)
FLIP = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], np.float32)      # Blender Z up to game Y up
def rx(a): c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], np.float32)
def ry(a): c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], np.float32)
def rz(a): c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], np.float32)
def bough(name, bare=False):
    """Triangles of a composite bough, base at the origin, one unit long on +X, game axes."""
    if name[0] == 'q': from aspen import spray; return spray()
    P, U, L = [], [], []
    spine = None
    for part, yaw, sc, roll, drop, *at in BOUGHS[name]:
        q = np.load('/tmp/fr/%s.npz' % part); p = (q['p'] / float(q['reach'])).reshape(-1, 3) @ FLIP.T
        p = p @ (ry(np.radians(yaw)) @ rx(roll)).T * sc; p[:, 1] += drop * p[:, 0]
        if at:                                                  # twigs sit on a drooping spine
            p[:, 0] += at[0]; p[:, 1] += -.10 * at[0] ** 2 + drop; p[:, 2] += at[1] if len(at) > 1 else 0; spine = True
        k = np.ones(len(q['leaf']), bool)
        if bare: k = ~q['leaf']
        elif part.startswith('leaf'): k = q['leaf'].copy()         # bare twig ends read as spikes
        P.append(p.reshape(-1, 3, 3)[k]); U.append(q['uv'][k]); L.append(q['leaf'][k])
        if bare:
            for j in range(7):
                x = .25 + .1 * j; s = .42 * (1 - x * .6); b = p.reshape(-1, 3, 3)[k] @ ry((-1) ** j * (.7 + .1 * j)).T * s; b[..., 0] += x * sc; P.append(b); U.append(q['uv'][k]); L.append(q['leaf'][k])
    if spine:
        n, m = 9, 5; t = np.linspace(0, .86, n + 1); ring = [(np.cos(a), np.sin(a)) for a in np.linspace(0, 2 * np.pi, m + 1)]; r = .011 * (1.05 - t)
        q = lambda i, j: (t[i], -.10 * t[i] ** 2 + ring[j][0] * r[i], ring[j][1] * r[i]); tri = [[q(i, j), q(i + 1, j), q(i, j + 1)] for i in range(n) for j in range(m)] + [[q(i, j + 1), q(i + 1, j), q(i + 1, j + 1)] for i in range(n) for j in range(m)]
        P.append(np.array(tri, np.float32)); U.append(np.full((len(tri), 3, 2), .06, np.float32)); L.append(np.zeros(len(tri), bool))
    for t, yaw, L_ in TWIGS.get(name, [])[1:]:                   # thin wood under the side twigs
        a = np.array([t, -.10 * t * t, 0]); b = a + L_ * np.array([np.cos(yaw), -.08, -np.sin(yaw)]); w = np.array([np.sin(yaw), 0, np.cos(yaw)]) * .0035; y = np.array([0, .0035, 0])
        tri = np.array([[a - w, b, a + w], [a - y, b, a + y]], np.float32); P.append(tri); U.append(np.full((2, 3, 2), .06, np.float32)); L.append(np.zeros(2, bool))
    return np.vstack(P), np.vstack(U), np.concatenate(L)
def blend_mesh(bpy, name, P, U, L, mats):
    n = len(P); m = bpy.data.meshes.new(name); m.vertices.add(n * 3); m.vertices.foreach_set('co', P.ravel()); m.loops.add(n * 3); m.loops.foreach_set('vertex_index', np.arange(n * 3, dtype=np.int32))
    m.polygons.add(n); m.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype=np.int32)); m.uv_layers.new(); m.uv_layers[0].data.foreach_set('uv', U.reshape(-1, 2).ravel())
    for x in mats: m.materials.append(x)
    m.polygons.foreach_set('material_index', np.asarray(L).astype(np.int32)); m.update(); m.validate(); return m
def mats_for(name, look=None):
    from cards import material, SRC
    t = lambda a, f: SRC % (a, f); lk = look or {}
    if name[0] == 'p': return [material('pb', t('pine_sapling_medium', 'pine_sapling_medium_bark_diff_1k.jpg')), material('pt', t('pine_sapling_medium', 'pine_sapling_medium_twig_diff_1k.jpg'), val=1.5, sat=1.1)]
    if name[0] == 'l': return [material('lb', t('tree_small_02', 'tree_small_02_branch_diff_1k.jpg')), material('lt', t('tree_small_02', 'tree_small_02_leaves_diff_1k.jpg'), sat=.95, val=1.1)]
    if name[0] == 'q': from aspen import LEAF, WOOD; return [material('qb', WOOD, val=.55, sat=.8), material('qt', LEAF)]
    return [material('fb', t('fir_sapling_medium', 'fir_sapling_medium_branches_diff_1k.jpg')), material('ft', t('fir_sapling_medium', 'fir_sapling_medium_twigs_diff_1k.jpg'))]
def trunk(k, lean, sides=12, rings=14):
    if 'limbs' in k: return wood(k, sides, rings)
    r0 = k['trunk']; v = []; uv = []
    for j in range(rings + 1):
        t = j / rings; y = t * .99 - .012; r = r0 * ((1 - t) ** .9 * .96 + .05) * (1 + .7 * np.exp(-max(y, 0) * 60)); off = lean * t * t * 1.0 + .0012 * np.array([np.sin(9 * t + k['seed']), np.cos(7 * t)])
        for i in range(sides + 1):
            a = i / sides * 2 * np.pi; v.append((np.cos(a) * r + off[0], y, np.sin(a) * r + off[1])); uv.append((i / sides * 1.0, t * 9))
    v, uv = np.array(v, np.float32), np.array(uv, np.float32); T = []
    for j in range(rings):
        for i in range(sides):
            a = j * (sides + 1) + i; b = a + sides + 1; T += [(a, b, a + 1), (a + 1, b, b + 1)]
    return v, uv, np.array(T)
def wood(k, sides, rings):
    """Trunk and limbs of a broadleaved tree as one mesh."""
    V, U, T = [], [], []
    def tube(p, r, sides, u0):
        b = sum(len(x) for x in V); p = np.asarray(p, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); e = np.cross(d, [0.31, .1, .95]); e /= np.linalg.norm(e, axis=1, keepdims=True); f = np.cross(d, e)
        a = np.arange(sides + 1) / sides * 2 * np.pi; ring = p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * e[:, None] + np.sin(a)[None, :, None] * f[:, None]); n = len(p)
        V.append(ring.reshape(-1, 3)); U.append(np.stack([np.tile(a / (2 * np.pi), n), np.repeat((u0 + np.linspace(0, 1, n) * (9 if u0 == 0 else 2)) % 9.001, sides + 1)], 1))
        for j in range(n - 1):
            for i in range(sides): q = b + j * (sides + 1) + i; w = q + sides + 1; T.extend([(q, q + 1, w), (q + 1, w + 1, w)])
    t = np.linspace(0, 1, rings + 1) * k['crown']; c = np.array([stem(k, z) for z in t]); r = k['trunk'] * ((1 - t / k['crown']) ** .8 * .92 + .08) * (1 + .8 * np.exp(-t * 60)); tube(np.stack([c[:, 0], t - .012, c[:, 1]], 1), r, sides, 0)
    small = sides < 6
    for i, (p, r0, L) in enumerate(limbs(k)):
        if small and i % 2: continue
        q = p[::3] if small else p; tube(q, r0 * np.linspace(1, .22, len(q)), 3 if small else max(4, sides // 2), (i * 1.7) % 6 + .1)
    return np.concatenate(V).astype(np.float32), np.concatenate(U).astype(np.float32), np.array(T)
def place(k, b, lean):
    """World matrix columns and origin of one bough."""
    z, az, L, pitch, roll, i, *foot = b; R = ry(-az) @ rz(pitch) @ rx(roll); t = z; x, y = foot or (lean[0] * t * t, lean[1] * t * t)
    return R * L, np.array([x, z, y], np.float32)
def frames():
    out = []
    for j in range(GRID):
        for i in range(GRID):
            e = np.array([i, j]) / (GRID - 1) * 2 - 1; d = np.array([(e[0] + e[1]) * .5, 0, (e[0] - e[1]) * .5]); d[1] = 1 - abs(d[0]) - abs(d[2]); d /= np.linalg.norm(d)
            r = np.cross([0, 1, 0], d) if d[1] < .999 else np.array([1., 0, 0]); r /= np.linalg.norm(r); u = np.cross(d, r); out.append(np.stack([r, u, d]))
    return out
def dilate(rgb, a, keep=.35):
    from scipy.ndimage import distance_transform_edt
    ok = a > keep; idx = distance_transform_edt(~ok, return_distances=False, return_indices=True); return rgb[idx[0], idx[1]]
def render_boughs(only=None):
    import bpy; from cards import reset, camera, read
    S = 1024, 512
    for nm in only or BOUGHS:
        for bare in ((False, True) if nm == 's0' else (False,)):
            s = reset(); s.cycles.samples = 64; s.world.light_settings.distance = .12
            P, U, L = bough(nm, bare); o = bpy.data.objects.new(nm, blend_mesh(bpy, nm, P, U, L, mats_for(nm))); s.collection.objects.link(o)
            for view, eye, up in (('top', (.5, 9, 0), (0, 0, -1)), ('side', (.5, 0, 9), (0, 1, 0))):
                camera(s, eye, (.5, 0, 0), up, 1.04, *S); s.render.filepath = '/tmp/fr/b_%s%s_%s.exr' % (nm, '-bare' if bare else '', view); bpy.ops.render.render(write_still=True)
def render_tree(k):
    import bpy; from cards import reset, camera, read, material, SRC
    s = reset(); s.cycles.samples = 14; s.world.light_settings.distance = .06; s.render.use_persistent_data = True
    boughs, lean = grow(k); col = bpy.data.collections.new('tree'); ms = []
    for nm in k['b']:
        P, U, L = bough(nm, bool(k.get('bare')))
        ms.append(blend_mesh(bpy, nm, P, U, L, mats_for(nm)))
    from mathutils import Matrix
    M = lambda R, t: Matrix([[*map(float, R[i]), float(t[i])] for i in range(3)] + [[0, 0, 0, 1]])
    for b in boughs:
        o = bpy.data.objects.new('b', ms[b[5]]); o.matrix_world = M(*place(k, b, lean)); col.objects.link(o)
    v, uv, T = trunk(k, lean); bark = material('bark', SRC % (('tree_small_02', 'tree_small_02_diff_1k.jpg') if pale(k) else ('pine_sapling_medium', 'pine_sapling_medium_bark_diff_1k.jpg') if 'pine' in k['name'] else ('fir_tree_01', 'fir_tree_01_bark_diff_1k.jpg')), sat=.25 if pale(k) or 'snag' in k['name'] else .9, val=2.3 if pale(k) else 1.5 if 'snag' in k['name'] else 1)
    if k['name'] == 'aspen': from aspen import WOOD; bark = material('aspen', WOOD)
    col.objects.link(bpy.data.objects.new('t', blend_mesh(bpy, 't', v[T], uv[T], np.zeros(len(T)), [bark])))
    F = frames()
    for q, R in enumerate(F):
        i, j = q % GRID, q // GRID; e = bpy.data.objects.new('i', None); e.instance_type = 'COLLECTION'; e.instance_collection = col
        c = np.array([(i + .5) * CW, (j + .5) * CH, 0]); e.matrix_world = M(R, c - R @ np.array([0, .5, 0])); s.collection.objects.link(e)
    W, H = GRID * CELL[0] * 2, GRID * CELL[1] * 2
    camera(s, (GRID * CW / 2, GRID * CH / 2, 20), (GRID * CW / 2, GRID * CH / 2, 0), (0, 1, 0), GRID * CH, W, H)
    s.render.filepath = '/tmp/fr/t_%s.exr' % k['name']; bpy.ops.render.render(write_still=True)
    d = read(s.render.filepath); a = d['a']; rgb, n, ao, pos = d['rgb'], d['n'], d['ao'], d['pos']; N = np.zeros_like(n); A2 = ao.copy()
    rad = max(.05, k['r'])
    for q, R in enumerate(F):
        i, j = q % GRID, q // GRID; sl = np.s_[H - (j + 1) * CELL[1] * 2:H - j * CELL[1] * 2, i * CELL[0] * 2:(i + 1) * CELL[0] * 2]
        c = np.array([(i + .5) * CW, (j + .5) * CH, 0]); p = (pos[sl] - c) @ R + np.array([0, .5, 0]); m = n[sl] @ R
        rr = np.hypot(p[..., 0], p[..., 2]); a[sl] = a[sl] * ((rr < .30) & (p[..., 1] > -.05) & (p[..., 1] < 1.06))      # drop neighbours that lean in
        dome = np.stack([p[..., 0] / (rr + .01), np.full_like(rr, .42) + .6 * np.clip(p[..., 1] - .8, 0, 1), p[..., 2] / (rr + .01)], -1)
        w = np.clip(rr / .03, 0, 1)[..., None]; m = m * .45 + dome * .65 * w; N[sl] = m / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-4)
        env = rad * np.clip(1 - p[..., 1], .03, 1) ** k['pw'] if not k.get('round') else rad * .85
        inner = np.clip(rr / np.maximum(env, .015), 0, 1); A2[sl] = ao[sl] * (.30 + .70 * inner ** 1.1)
    sm = lambda x: cv2.resize(x * (a[..., None] if x.ndim == 3 else a), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    al = cv2.resize(a, (W // 2, H // 2), interpolation=cv2.INTER_AREA); div = np.maximum(al, 1e-3)
    c = dilate(sm(rgb) / div[..., None], al); m = dilate(sm(N) / div[..., None], al); o = dilate(sm(A2) / div, al)
    np.savez_compressed('/tmp/fr/t_%s.npz' % k['name'], c=c.astype(np.float16), n=m.astype(np.float16), o=o.astype(np.float16), a=al.astype(np.float16)); os.remove(s.render.filepath); print(k['name'], 'done', float(al.mean()), flush=True)
# --- how much sky reaches a point inside the crown -------------------------
import numba as nb
BOX = (.42, 96, 128)                     # half width, cells across, cells up
def density(k):
    """Leaf area per cell of a grown tree."""
    half, nx, ny = BOX; grid = np.zeros((nx, ny, nx), np.float32); boughs, lean = grow(k); parts = []
    for nm in k['b']:
        P, _, L = bough(nm, bool(k.get('bare'))); area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) * .5; parts.append((P.mean(1), area * (1 if k.get('bare') else np.where(L, 1, .5))))
    for b in boughs:
        c, w = parts[b[5]]; R, o = place(k, b, lean); q = c @ R.T + o; sc = b[2] ** 2; i = ((q + [half, .02, half]) / [2 * half, 1.08, 2 * half] * [nx, ny, nx]).astype(int); ok = ((i >= 0) & (i < [nx, ny, nx])).all(1); np.add.at(grid, tuple(i[ok].T), w[ok] * sc)
    return grid / ((2 * half / nx) ** 2 * 1.08 / ny)
@nb.njit(parallel=True, fastmath=True, cache=True)
def openness(P, grid, half, k):
    nx, ny = grid.shape[0], grid.shape[1]; out = np.empty(P.shape[0], np.float32); step = .012
    D = np.zeros((22, 4)); D[0, 1] = 1.; D[0, 3] = 1.
    for j in range(21): e = (.24, .62, 1.02)[j // 7]; a = 6.2831853 * ((j % 7) + .33 * (j // 7)) / 7; D[j + 1, 0] = np.cos(e) * np.cos(a); D[j + 1, 1] = np.sin(e); D[j + 1, 2] = np.cos(e) * np.sin(a); D[j + 1, 3] = (.55, .95, 1.0)[j // 7]
    D[:, 3] /= D[:, 3].sum()
    for q in nb.prange(P.shape[0]):
        t = 0.
        for j in range(22):
            x, y, z = P[q, 0] + D[j, 0] * .014, P[q, 1] + D[j, 1] * .014, P[q, 2] + D[j, 2] * .014; s = 0.
            for _ in range(60):
                i, h, l = int((x + half) / (2 * half) * nx), int((y + .02) / 1.08 * ny), int((z + half) / (2 * half) * nx)
                if i < 0 or h < 0 or l < 0 or i >= nx or h >= ny or l >= nx: break
                s += grid[i, h, l]; x += D[j, 0] * step; y += D[j, 1] * step; z += D[j, 2] * step
            t += D[j, 3] * np.exp(-k * s * step)
        out[q] = t
    return out
def depth(k):
    """Grid and extinction, set so the middle of the crown sees about a third of the sky."""
    from scipy.ndimage import gaussian_filter
    g = gaussian_filter(density(k), .6); w = np.argwhere(g > g[g > 0].mean() * .3); half, nx, ny = BOX; p = ((w + .5) / [nx, ny, nx] * [2 * half, 1.08, 2 * half] - [half, .02, half]).astype(np.float32)[::7]; lo, hi = 1e-3, 50.
    for _ in range(18):
        m = (lo * hi) ** .5
        if np.median(openness(p, g, half, m)) > .36: lo = m
        else: hi = m
    return g, m
def light_tree(k):
    """Photograph positions only, then look up from every pixel through the crown."""
    import bpy; from cards import reset, camera, read
    s = reset(); s.cycles.samples = 1; s.view_layers[0].use_pass_ambient_occlusion = True; s.render.use_persistent_data = True; boughs, lean = grow(k); col = bpy.data.collections.new('tree')
    from mathutils import Matrix
    M = lambda R, t: Matrix([[*map(float, R[i]), float(t[i])] for i in range(3)] + [[0, 0, 0, 1]]); ms = [blend_mesh(bpy, nm, *bough(nm, bool(k.get('bare'))), mats_for(nm)) for nm in k['b']]
    for b in boughs: o = bpy.data.objects.new('b', ms[b[5]]); o.matrix_world = M(*place(k, b, lean)); col.objects.link(o)
    v, uv, T = trunk(k, lean); col.objects.link(bpy.data.objects.new('t', blend_mesh(bpy, 't', v[T], uv[T], np.zeros(len(T)), [mats_for('s0')[0]])))
    F = frames()
    for q, R in enumerate(F): i, j = q % GRID, q // GRID; e = bpy.data.objects.new('i', None); e.instance_type = 'COLLECTION'; e.instance_collection = col; c = np.array([(i + .5) * CW, (j + .5) * CH, 0]); e.matrix_world = M(R, c - R @ np.array([0, .5, 0])); s.collection.objects.link(e)
    W, H = GRID * CELL[0] * 2, GRID * CELL[1] * 2; camera(s, (GRID * CW / 2, GRID * CH / 2, 20), (GRID * CW / 2, GRID * CH / 2, 0), (0, 1, 0), GRID * CH, W, H); f = '/tmp/fr/p_%s.exr' % k['name']; s.render.filepath = f; bpy.ops.render.render(write_still=True)
    d = read(f); os.remove(f); a, pos = d['a'] > .5, d['pos']; g, ext = depth(k); sky = np.zeros((H, W), np.float32)
    for q, R in enumerate(F):
        i, j = q % GRID, q // GRID; sl = np.s_[H - (j + 1) * CELL[1] * 2:H - j * CELL[1] * 2, i * CELL[0] * 2:(i + 1) * CELL[0] * 2]; m = a[sl]; p = ((pos[sl][m] - np.array([(i + .5) * CW, (j + .5) * CH, 0])) @ R + np.array([0, .5, 0])).astype(np.float32); t = sky[sl]; t[m] = openness(p, g, BOX[0], ext)
    w = cv2.resize(a.astype(np.float32), (W // 2, H // 2), interpolation=cv2.INTER_AREA); o = cv2.resize(sky, (W // 2, H // 2), interpolation=cv2.INTER_AREA) / np.maximum(w, 1e-3); o = dilate(o, w, .3); np.save('/tmp/fr/sky_%s.npy' % k['name'], o.astype(np.float16)); print(k['name'], 'sky', np.percentile(o[w > .5], [5, 50, 95]).round(2), flush=True)
def polyline(nm, view, segs):
    """Where the bough really hangs, so the card can follow it."""
    P, _, L = bough(nm, False); c = P[L].mean(1) if L.any() else P.mean(1); k = 2 if view == 'side' else 1; x = np.linspace(0, 1, segs + 1); y = [0]
    for t in x[1:]:
        w = np.abs(c[:, 0] - t) < .16; y.append(float(np.median(c[w, 1])) if w.any() else y[-1])
    return x, np.array(y)
def near_mesh(k, level, cells):
    """Folded cards that follow every bough, plus the trunk. Returns packed vertices and indices."""
    boughs, lean = grow(k); V, N, U, F, I = [], [], [], [], []
    keep = 1 if level == 0 else 3; segs = 3 if level == 0 else 1; wide = 1 if level == 0 else 1.62
    lines = {nm: polyline(nm, 'side', segs) for nm in set(k['b'])}
    def quad(rows, uvs, flex, nn):
        b = sum(len(v) for v in V); m = len(rows[0]); V.append(np.concatenate(rows)); U.append(np.concatenate(uvs)); F.append(np.repeat(flex, m)); N.append(np.tile(nn, (len(rows) * m, 1)))
        for r in range(len(rows) - 1):
            for q in range(m - 1): a = b + r * m + q; c = a + m; I.extend([a, c, a + 1, a + 1, c, c + 1])
    leafy = pale(k) and level == 0; rk = np.random.default_rng(k['seed'] + 50); todo = []
    for i, bg in enumerate(boughs):
        if i % keep and bg[0] < .93: continue
        R, o = place(k, bg, lean)
        if not leafy: todo.append((bg, R, o)); continue
        # Leaves are small. Up close a leafy bough is a spray of short twigs, not one broad card.
        for t, yaw, sc in ((.05, .55, .80), (.30, -.6, .74), (.55, .1, .60)):
            todo.append((bg, R @ ry(yaw + rk.normal(0, .15)) @ rz(rk.normal(.04, .24)) @ rx(rk.uniform(-.9, .9)) * sc, o + R @ np.array([t, -.10 * t * t, 0], np.float32)))
    for bg, R, o in todo:
        nm = k['b'][bg[5]]; s = wide if bg[0] < .93 else 1; x, y = lines[nm]; key = nm + ('-bare' if k.get('bare') else '')
        T0, S0 = cells[(key if key in cells else nm, 'top')], cells[(key if key in cells else nm, 'side')] if (key if key in cells else nm, 'side') in cells else None
        half = .26; rows, uvs, fl = [], [], []
        for a, b in zip(x, y):
            fold = .10 * a * (1 - .4 * a)
            p = np.array([[a, b - fold, -half * s], [a, b + .02, 0], [a, b - fold, half * s]]) * [min(s, 1.18), 1, 1]
            rows.append(p @ R.T + o); u, v, w, h = T0; e = (a * 1.0 + .02) / 1.04; uvs.append(np.array([[u + e * w, v + h * (.5 - half / .52)], [u + e * w, v + h * .5], [u + e * w, v + h * (.5 + half / .52)]])); fl.append(a * bg[2] * 2.2)
        out = R @ np.array([1., 0, 0]); out = out / np.linalg.norm(out); nn = out * [1, 0, 1] * .8 + [0, .55 + .5 * bg[0], 0]; nn = nn / np.linalg.norm(nn); quad(rows, uvs, np.array(fl), nn)
        rows, uvs, fl = [], [], []; u, v, w, h = S0; H = .24
        for a, b in zip(x, y):
            p = np.array([[a, b + H, 0], [a, b - H, 0]]) * [min(s, 1.18), 1, 1]; rows.append(p @ R.T + o); e = (a + .02) / 1.04; uvs.append(np.array([[u + e * w, v + h * (.5 - (b + H) / .52)], [u + e * w, v + h * (.5 - (b - H) / .52)]])); fl.append(a * bg[2] * 2.2)
        quad(rows, uvs, np.array(fl), nn)
    v, uv, T = trunk(k, lean, 8 if level == 0 else 4, 8 if level == 0 else 3); b = sum(len(q) for q in V); u0, v0, w0, h0 = cells['bark-aspen' if k['name'] == 'aspen' else 'bark-birch' if pale(k) else 'bark']
    V.append(v); nn = np.stack([v[:, 0], np.zeros(len(v)), v[:, 2]], 1); N.append(nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6)); F.append(np.zeros(len(v))); U.append(np.stack([u0 + (uv[:, 1] / 9) * w0, v0 + (.08 + .84 * np.abs(uv[:, 0] * 2 - 1)) * h0], 1)); I.extend((T + b).ravel())
    V, N, U, F = np.concatenate(V), np.concatenate(N), np.concatenate(U), np.concatenate(F)
    g, ext = depth(k); lo, hi = RANGE[k['name']]; sky = np.clip((openness((V + N * .012).astype(np.float32), g, BOX[0], ext) - lo) / (hi - lo), .02, 1)
    q = np.zeros(len(V), dtype=[('p', '<i2', 4), ('t', '<u2', 2), ('n', 'i1', 4)]); q['p'][:, :3] = np.round(np.clip(V, -1.2, 1.2) / 1.2 * 32767); q['p'][:, 3] = np.round(np.clip(F, 0, 1) * 32767); q['t'] = np.round(np.clip(U, 0, 1) * 65535); q['n'][:, :3] = np.round(N * 127); q['n'][:, 3] = np.round(sky * 127)
    return q.tobytes(), np.array(I, '<u2').tobytes(), len(V), len(I)
GRADE = dict(birch=(1.24, 1.03, .56), aspen=(1, 1, 1), l=(1.24, 1.03, .56), pine=(.80, 1.16, .92), p=(.80, 1.16, .92))      # summer colour, the scans were cut in dull light
def grade(name, c): return c * np.array(next((v for k, v in GRADE.items() if name.startswith(k)), (1, 1, 1)), np.float32)
def graded(k, c):
    """The far picture of a tree in summer colour. White bark stays white."""
    out = grade(k['name'], c)
    if not pale(k): return out
    if k['name'] == 'aspen': return out
    w = np.clip((.42 - (1 - c.min(-1) / np.maximum(c.max(-1), 1e-3))) / .10, 0, 1)[..., None]; g = c.mean(-1, keepdims=True); return out * (1 - w) + (g + (c - g) * .35) * np.array((1.12, 1.10, 1.02), np.float32) * w
def crown(k, micro):
    """Sky light through the crown, stretched to the full range, with a little needle-scale shade."""
    o = np.load('/tmp/fr/sky_%s.npy' % k['name']).astype(np.float32); lo, hi = RANGE[k['name']] = np.percentile(o, 3) * .75, np.percentile(o, 97)
    return np.clip((o - lo) / (hi - lo), .02, 1) * np.clip(.80 + .7 * (micro - np.median(micro)), .6, 1.1)
RANGE = {}
def octa(n):
    """Unit normals folded onto a square: two channels, which leaves the third for shade."""
    v = n.astype(np.float32) / 127.5 - 1; v /= np.maximum(np.abs(v).sum(-1, keepdims=True), 1e-4); xy = v[..., :2]; f = (1 - np.abs(xy[..., ::-1])) * np.where(xy >= 0, 1, -1)
    return np.clip(np.where(v[..., 2:] < 0, f, xy) * 127.5 + 128, 0, 255).astype(np.uint8)
RIM = np.minimum(1, np.minimum.outer(np.minimum(np.arange(512), np.arange(512)[::-1]), np.minimum(np.arange(1024) + 40, np.arange(1024)[::-1])) / 14.)     # nothing leafy ends on a straight cut
def pack():
    import json, gzip; from cards import read
    out = 'public/world/'; q = lambda x: np.clip(x * 255 + .5, 0, 255).astype(np.uint8); srgb = lambda c: np.clip(c, 0, 1) ** (1 / 2.2)
    # Trees: 4 columns, 3 rows; each tree 8 x 8 views.
    col = np.zeros((6144, 4096, 4), np.uint8); nor = np.zeros((6144, 4096, 4), np.uint8); nor[..., :3] = 128
    for i, k in enumerate(KINDS):
        f = '/tmp/fr/t_%s.npz' % k['name']
        if not os.path.exists(f): print('missing', k['name']); continue
        d = {a: b.astype(np.float32) for a, b in np.load(f).items()}; y, x = i // 4 * 2048, i % 4 * 1024
        col[y:y + 2048, x:x + 1024] = np.dstack([q(srgb(graded(k, d['c']))), q(d['a'])]); nor[y:y + 2048, x:x + 1024] = np.dstack([q(d['n'] * .5 + .5), q(crown(k, d['o']))])
    half = lambda im: cv2.resize(im, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
    # Alpha travels in its own grey picture: browsers premultiply, and WebP halves colour resolution.
    cv2.imwrite(out + 'trees.webp', col[..., 2::-1], [cv2.IMWRITE_WEBP_QUALITY, 82]); cv2.imwrite(out + 'trees-n.webp', half(np.dstack([nor[..., 3], octa(nor[..., :3])[..., ::-1]])), [cv2.IMWRITE_WEBP_QUALITY, 88])
    cv2.imwrite(out + 'trees-a.webp', col[..., 3], [cv2.IMWRITE_WEBP_QUALITY, 82])
    cv2.imwrite(out + 'trees-low.webp', half(col[..., :3])[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 80]); cv2.imwrite(out + 'trees-a-low.webp', half(col[..., 3]), [cv2.IMWRITE_WEBP_QUALITY, 84])
    # Boughs: 4 x 5 cells and three bark strips.
    W, H, A = 1024, 512, (4096, 3072); bc = np.zeros((A[1], A[0], 3), np.uint8); ba = np.zeros((A[1], A[0]), np.uint8); cells = {}
    names = [(n, v) for n in list(BOUGHS) + ['s0-bare'] for v in ('top', 'side')]
    for i, (n, v) in enumerate(names):
        d = read('/tmp/fr/b_%s_%s.exr' % (n, v)); x, y = i % 4 * W, i // 4 * H; a = d['a']; c = grade(n, dilate(d['rgb'], a, .5)); a = a * RIM if n[0] in 'lq' else a; bc[y:y + H, x:x + W] = q(srgb(c * (.35 + .65 * dilate(d['ao'][..., None], a, .5)))); ba[y:y + H, x:x + W] = q(a)
        cells[(n, v)] = (x / A[0], y / A[1], W / A[0], H / A[1])
    for n in ('s0-bare',): cells[('s1-bare', 'top')] = cells[(n, 'top')]; cells[('s1-bare', 'side')] = cells[(n, 'side')]
    from cards import SRC
    for j, (n, f, gain, sat) in enumerate((('bark', ('fir_tree_01', 'fir_tree_01_bark_diff_1k.jpg'), 1.0, .9), ('bark-birch', ('tree_small_02', 'tree_small_02_diff_1k.jpg'), 1.9, .25))):
        im = cv2.imread(SRC % f)[..., ::-1].astype(np.float32) / 255; g = im.mean(-1, keepdims=True); im = np.clip((g + (im - g) * sat) * gain ** .45, 0, 1); im = cv2.resize(np.rot90(im)[:512], (1024, 128), interpolation=cv2.INTER_AREA); y = 2688 + j * 128        # a row of nothing above, or bark would bleed into the lowest boughs
        bc[y:y + 128] = q(np.hstack([im] * 4)); ba[y:y + 128] = 255; cells[n] = (0, y / A[1], 1, 128 / A[1])
    from aspen import STRIP
    bc[2944:3072] = cv2.imread(STRIP)[..., ::-1]; ba[2944:3072] = 255; cells['bark-aspen'] = (0, 2944 / A[1], 1, 128 / A[1])
    for n, z in (('', 82), ('-low', 80)):
        f = half if n else (lambda t: t)
        cv2.imwrite(out + 'boughs%s.webp' % n, f(bc)[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, z]); cv2.imwrite(out + 'boughs-a%s.webp' % n, f(ba), [cv2.IMWRITE_WEBP_QUALITY, 86])
    blob, meta, at = [], [], 0
    for k in KINDS:
        m = []
        for level in (0, 1):
            v, i, nv, ni = near_mesh(k, level, cells); v += b''; i += b'\0' * (-len(i) % 4); m.append(dict(v=at, nv=nv, i=at + len(v), ni=ni)); blob += [v, i]; at += len(v) + len(i)
        meta.append(dict(name=k['name'], lods=m, r=k['r'], trunk=k['trunk'], base=k['base']))
    open(out + 'boughs.bin', 'wb').write(gzip.compress(b''.join(blob), 9, mtime=0)); json.dump(meta, open('src/trees.json', 'w'), indent=1)
    print([(m['name'], [(l['nv'], l['ni'] // 3) for l in m['lods']]) for m in meta]); print({f: os.path.getsize(out + f) // 1024 for f in sorted(os.listdir(out)) if f.startswith(('trees', 'boughs'))})
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    if a[0] == 'boughs': render_boughs(a[1:])
    if a[0] == 'pack': pack()
    if a[0] == 'light':
        for k in KINDS:
            if len(a) == 1 or k['name'] in a[1:]: light_tree(k)
    if a[0] == 'trees':
        for k in KINDS:
            if len(a) == 1 or k['name'] in a[1:]: render_tree(k)
