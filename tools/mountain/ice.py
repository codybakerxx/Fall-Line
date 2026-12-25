"""The inside of the glacier: tunnels that split and meet, crevasses from two
metres to twenty wide, snow bridges, columns, holes in the roof.

All of it is one solid with hollows, held as a distance to the nearest wall in
columns that hang from the snow surface (x and z every metre, s metres above
it). From that come the drawn walls (ice.bin), the two maps the game feels its
way with (how deep the floor lies, how high the hollow is) and the outline of
every opening, which src/ground.js cuts out of the snow.
    python3 tools/mountain/ice.py
"""
import json, gzip, sys, numba as nb
sys.path.insert(0, 'tools/mountain')
from winter import *
from layout import ICE, tunnels, mouths, DEEP, columns, moulins, slots
NX, NZ = ICE['nx'], ICE['nz']; LOW, HIGH = -250, 3; S = np.arange(LOW, HIGH + 1); OPEN = 255; SUN_ = np.array([.6545, .6595, -.3697]); SUN_ /= np.linalg.norm(SUN_)
def survey(h, x, z):
    """The drawn surface between the 5 m samples: the same curve as cubic() in src/world.js."""
    u, v = (x - X0) / cell - .5, (z - Z0) / cell - .5; i, j = np.floor(u).astype(int), np.floor(v).astype(int); u, v = u - i, v - j; W = lambda t: (t * (-.5 + t * (1 - .5 * t)), 1 + t * t * (1.5 * t - 2.5), t * (.5 + t * (2 - 1.5 * t)), t * t * (.5 * t - .5))
    a, b = W(u), W(v); return sum(b[q] * sum(a[p] * h[j + q - 1, i + p - 1] for p in range(4)) for q in range(4))
def at(a, c): return cv2.remap(a.astype(np.float32), (c[:, 0] - ICE['x'] - .5).astype(np.float32).reshape(1, -1), (c[:, 1] - ICE['z'] - .5).astype(np.float32).reshape(1, -1), cv2.INTER_LINEAR)[0].astype(np.float64)
def patch(c, r):
    i0, j0 = np.floor(c.min(0) - r - (ICE['x'], ICE['z'])).astype(int); i1, j1 = np.ceil(c.max(0) + r - (ICE['x'], ICE['z'])).astype(int); return np.s_[max(j0, 0):min(j1, NZ), max(i0, 0):min(i1, NX)]
def plan():
    """Everything that can be said from above: where each hollow runs, how wide, how deep."""
    h = np.load(T + 'stage2.npz')['h'].astype(np.float64); x, z = np.meshgrid(ICE['x'] + np.arange(NX) + .5, ICE['z'] + np.arange(NZ) + .5); top = survey(h, x, z); smooth_ = survey(gaussian_filter(np.load(T + 'winter.npz')['lay'].astype(np.float64), (19, 8)), x, z); over = np.maximum(survey((h - np.load(T + 'winter.npz')['lay']).astype(np.float64), x, z), 0)          # the tunnels follow the bed of the glacier, whatever stands on it
    n1, n2 = fbm(x, z, 46, 3, .55, 701), fbm(x, z, 17, 3, .55, 702)
    near_ = np.full(x.shape, 60.); sw = np.full(x.shape, 1e-9); W, H, D = np.zeros(x.shape), np.zeros(x.shape), np.zeros(x.shape)
    for name, P in tunnels.items():
        c, L, (w, tall) = along(P); depth = np.full(len(c), float(DEEP))
        if name in mouths:
            end, run = mouths[name]; to = L if end == 0 else L[-1] - L; last = 0.
            if name == 'tail': last = float(at(smooth_, c[-1:])[0] - at(top, c[-1:])[0]) + .2
            depth = last + (DEEP - last) * np.clip(to / run, 0, 1) ** .9
            if name == 'tail':                                 # straight out through the front of the glacier
                y = at(smooth_, c); i = int(np.searchsorted(-to, -run)); a, b = y[i] - DEEP, y[-1] - last; depth = np.where(to < run, y - (b + (a - b) * to / run), DEEP)
        b = patch(c, 60); d, k = cKDTree(c).query(np.stack([x[b].ravel(), z[b].ravel()], 1), workers=2); d, k = d.reshape(x[b].shape), k.reshape(x[b].shape); e = d - w[k] * (1 + .20 * n1[b] + .10 * n2[b]); q = np.exp(-np.clip(e, -40, 60) / 5.); near_[b] = -5 * np.log(np.exp(-near_[b] / 5) + q); sw[b] += q; W[b] += q * w[k]; H[b] += q * tall[k]; D[b] += q * depth[k]
        fl = gaussian_filter1d(at(smooth_, c) - depth, 6); g = -np.gradient(fl, 2)[8:-8]; log('%-7s %4d m, from %d to %d, slope %.2f (%.2f to %.2f)' % (name, L[-1], fl[0], fl[-1], (fl[0] - fl[-1]) / L[-1], g.min(), g.max()))
    W, H, D = np.where(sw > 1e-6, W / sw, 20), np.where(sw > 1e-6, H / sw, 25), np.where(sw > 1e-6, D / sw, DEEP); near_ = np.where(near_ > 40, 60, near_); floor_ = np.minimum(smooth_ - D - top + .3 * n1, 0) + 2.0 * np.clip((near_ + W) / W, 0, 1.1) ** 5 * ss(4, 14, D)
    thin = np.where(near_ < 4, gaussian_filter(-floor_ - H * (1 + .12 * n1), 4), 99); sky_ = ss(6.0, 5.0, thin) * (near_ < 6)
    # The cracks. d: metres from the middle, a: half width at the lip, D: depth, b: metres from the nearest snow bridge.
    stand = survey(np.load(T + 'winter.npz')['rib'].astype(np.float64), x, z)
    cd, ca, cD, cb = np.full(x.shape, 60.), np.ones(x.shape), np.ones(x.shape), np.full(x.shape, 60.); rng = np.random.default_rng(44)
    def crack(line, a, deep, bridges=None, s=None):
        b = patch(line, 9 + a.max()); d, k = cKDTree(line).query(np.stack([x[b].ravel(), z[b].ravel()], 1)); d, k = d.reshape(x[b].shape), k.reshape(x[b].shape); w = np.maximum(a[k], .05) * (1 + .22 * n1[b] + .22 * n2[b]); d = np.where((k == 0) | (k == len(line) - 1), d + .6, d); use = d - w < cd[b] - ca[b]
        for m, v in ((cd, d), (ca, w), (cD, np.maximum(deep[k], .3))): m[b] = np.where(use, v, m[b])
        if bridges: g = np.min([np.abs(s[k] - m + 5 * n1[b]) - r for m, r in bridges], 0); cb[b] = np.where(use, g, cb[b])
    for P in slots:
        c, L, (w, deep) = along(P); m = rng.uniform(70, 130); br = []
        while m < L[-1] - 70: br.append((m, rng.uniform(5, 12))); m += rng.uniform(90, 210)
        ends = np.minimum(L, L[-1] - L); crack(c, w * 1.25 * np.clip(ends / 60, 0, 1) ** .6, deep, br, L)
    # Close together where the ice bends over a step.
    c, L, (w,) = along(glacier); s = 90.; tang = np.gradient(c, axis=0); tang /= np.linalg.norm(tang, axis=1)[:, None]; count = 0; widths = []
    while s < L[-1] - 60:
        i = int(np.searchsorted(L, s)); zc = c[i, 1]; stress = max(np.exp(-((zc + 960) / 170) ** 2), np.exp(-((zc + 2160) / 170) ** 2), .8 * np.exp(-((zc - 620) / 130) ** 2), .22); side = np.array([-tang[i, 1], tang[i, 0]])
        for _ in range(1 + (stress > .5)):
            half = rng.uniform(26, 60 + 70 * stress); mid = rng.uniform(-1, 1) * max(w[i] - half * .8 - 10, 0); bend = rng.uniform(.0008, .0026); u = np.linspace(-half, half, int(half) + 1); line = c[i] + (mid + u)[:, None] * side - (tang[i] * (bend * u * u)[:, None]); line += np.stack([fbm(line[:, 0], line[:, 1], 22, 2, .5, 731), fbm(line[:, 0], line[:, 1], 22, 2, .5, 732)], 1) * 3.4
            a0 = rng.uniform(1.2, 1.9) if rng.random() < .35 else rng.uniform(1.8, 4.6) * (.7 + .7 * stress); deep = float(np.clip(a0 * rng.uniform(6, 12), 9, 46)); f = np.maximum(1 - (u / half) ** 2, 0)
            if line[:, 0].min() < ICE['x'] + 12 or line[:, 0].max() > ICE['x'] + NX - 12: continue
            clear = 1 - ss(3, 10, at(stand, line))          # none through a ridge of rock
            crack(line, a0 * f ** .55 * clear, deep * f ** .45); count += 1; widths.append(2 * a0)
        s += rng.uniform(26, 58) / (.45 + .9 * stress)
    near_col = np.full(x.shape, 60.)
    for a, b, r in columns: near_col = np.minimum(near_col, np.hypot(x - a, z - b) - r * (1 + .25 * n2))
    shaft = np.full(x.shape, 60.)
    for a, b, r in moulins:
        if over[int(b - ICE['z']), int(a - ICE['x'])] < 16: shaft = np.minimum(shaft, np.hypot(x - a, z - b) - r * (1 + .30 * n2 + .15 * n1))
    log(count, 'cracks,', round(min(widths), 1), 'to', round(max(widths), 1), 'm wide'); ice = survey(np.load(T + 'winter.npz')['ice'].astype(np.float64), x, z)
    return dict(x=x, z=z, top=top, near=near_, W=W, H=H, floor=floor_, sky=sky_, cd=cd, ca=ca, cD=cD, cb=cb, col=near_col, shaft=shaft, ice=ice)
@nb.njit(cache=True)
def hash3(i, j, k):
    h = (i * 374761393 + j * 668265263 + k * 1274126177) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return ((h ^ (h >> 16)) & 0xffff) / 65535. - .5
@nb.njit(cache=True)
def noise3(x, y, z):
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); u, v, w = x - i, y - j, z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); s = 0.
    for a in range(2):
        for b in range(2):
            for c in range(2): s += hash3(i + a, j + b, k + c) * (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w)
    return s
@nb.njit(cache=True, parallel=True, fastmath=True)
def hollow(X, Z, near, W, H, fl, sky, cd, ca, cD, cb, col, shaft, lo, n):
    """Metres to the nearest wall, negative in the air, for every column of a patch."""
    J, I = near.shape; out = np.full((J, I, n), 8., np.float32)
    for j in nb.prange(J):
        for i in range(I):
            e, w = near[j, i], W[j, i]; edge = cd[j, i] - ca[j, i]
            if e > 7 and edge > 7: continue
            for k in range(n):
                s = lo + k; v = 8.; x, z = X[j, i], Z[j, i]; q = 0.
                if e < 7:
                    q = 2.2 * noise3(x / 13, s / 9., z / 13) + 1.0 * noise3(x / 4.7, s / 3.9, z / 4.7); tall = H[j, i]; up = (s - fl[j, i] - .36 * tall) / (.64 * tall); up = max(up, 0.) * (1 - sky[j, i]); l = max(e + w, 0.) / w; r = min(w, .64 * tall); a = (np.sqrt(l * l + up * up) - 1) * r if up > 0 else e
                    a = max(a + q, r * 0 + (col[j, i] * -1 + 2.2 * (2 * (s - fl[j, i]) / tall - 1) ** 4) if col[j, i] < 12 else -99.); g = fl[j, i] - s; m = max(6 - abs(a - g), 0.) / 6; v = max(a, g) + m * m * 1.5 * (1 if g < 3 else 0)
                    if shaft[j, i] < 7 and s > fl[j, i] + .55 * tall: c = shaft[j, i] - 1.6 * np.exp(min(s, 0.) / 2.5) + 1.2 * noise3(x / 5., s / 7., z / 5.); m = max(4 - abs(v - c), 0.) / 4; v = min(v, c) - m * m
                if edge < 7:
                    d, a0, deep = cd[j, i], ca[j, i], cD[j, i]; t = min(max(-s / deep, 0.), 1.); wide = a0 * (1 - t ** 1.7) + .9 * min(a0, 1.5) * np.exp(min(s, 0.) / 1.3) + min(a0 * .5, 1.6) * noise3(x / 8., s / 10., z / 8.) * (1 - t); c = (d - wide) * .93
                    if -s > deep: c = max(d, -s - deep)
                    b = cb[j, i]
                    if b < 8: c = max(c, -max(b + .10 * (s + 6) * -1, -5.5 - s - 1.5 * noise3(x / 6., 0., z / 6.) + 0.))
                    v = min(v, c)
                out[j, i, k] = min(max(v, -8.), 8.)
    return out
@nb.njit(cache=True)
def feel(V, lo):
    """For every column: how deep the floor of its lowest hollow lies, how high that hollow is, and whether it is open to the sky."""
    J, I, n = V.shape; dig, roof = np.zeros((J, I), np.float32), np.zeros((J, I), np.float32); top = -lo
    for j in range(J):
        for i in range(I):
            best = 0.; k = 0
            while k <= top:
                if V[j, i, k] >= 0: k += 1; continue
                a = k; f = lo + a - (V[j, i, a] / (V[j, i, a] - V[j, i, a - 1]) if a else 0.)
                while k <= top and V[j, i, k] < 0: k += 1
                g = 1. if k > top else lo + k - 1 + V[j, i, k - 1] / (V[j, i, k - 1] - V[j, i, k])
                if g - f > best: best = g - f; dig[j, i] = -f; roof[j, i] = 999. if g >= 0 else g - f
                if best > 7: break                             # a crack that ends above a tunnel does not hide it
    return dig, roof
def carve_():
    """Mesh the walls, patch by patch, and thin them out as one skin so that no patch shows."""
    from skimage.measure import marching_cubes; import fast_simplification as fs
    p = plan(); n = len(S); dig, roof, gap = np.zeros((NZ, NX), np.float32), np.zeros((NZ, NX), np.float32), np.full((NZ, NX), 8., np.float32); small = np.full((NZ // 2, NX // 2, n // 2), 8, np.int8); VV, FF, count = [], [], 0; Q = 186
    for j0 in range(0, NZ, Q):
        for i0 in range(0, NX, Q):
            b = np.s_[j0:min(j0 + Q + 1, NZ), i0:min(i0 + Q + 1, NX)]
            if p['near'][b].min() > 7 and (p['cd'] - p['ca'])[b].min() > 7: continue
            V = hollow(*[np.ascontiguousarray(p[k][b]) for k in ('x', 'z', 'near', 'W', 'H', 'floor', 'sky', 'cd', 'ca', 'cD', 'cb', 'col', 'shaft')], LOW, n); dig[b], roof[b] = feel(V, LOW)
            # The opening in the snow: a hand's breadth inside the walls, and right up to where a ramp comes out.
            gap[b] = np.minimum(np.maximum(np.where(p['sky'][b] > .5, p['near'][b] + .45, 8), p['floor'][b] + .05), np.where(p['cb'][b] > 0, p['cd'][b] - p['ca'][b] - .15, V[..., -LOW] + .45)); t = V[1::2, 1::2, 1::2][:(min(j0 + Q, NZ) - j0) // 2, :(min(i0 + Q, NX) - i0) // 2]; small[j0 // 2:j0 // 2 + t.shape[0], i0 // 2:i0 // 2 + t.shape[1]] = np.round(t)
            V = V[..., :-LOW + 3]
            if V.min() >= 0: continue
            v, f, _, _ = marching_cubes(V, 0.); VV.append(np.stack([v[:, 1] + i0, v[:, 2] + LOW, v[:, 0] + j0], 1)); FF.append(f + count); count += len(v)
    V, F = np.concatenate(VV), np.concatenate(FF); _, k, inv = np.unique(np.round(V * 500).astype(np.int64) @ np.array([1, 10 ** 7, 10 ** 12 // 1000 * 10 ** 3]), return_index=True, return_inverse=True); V, F = V[k], inv.reshape(-1)[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]; log('skin', len(V), len(F))
    np.savez(T + 'ice_skin.npz', V=V.astype(np.float32), F=F.astype(np.int32), small=small, dig=dig, roof=roof, gap=gap, top=p['top'].astype(np.float32), ice=p['ice'].astype(np.float32), near=p['near'].astype(np.float32), floor=p['floor'].astype(np.float32))
@nb.njit(cache=True, parallel=True, fastmath=True)
def daylight(P, N_, small, topo, lo, sun, dirs):
    """At every point of the skin: does the sun reach it, and how much of the sky does it see."""
    J, I, K = small.shape; out = np.zeros((len(P), 2), np.float32)
    def_ = len(dirs)
    for a in nb.prange(len(P)):
        x, y, z = P[a, 0] + N_[a, 0] * 2.4, P[a, 1] + N_[a, 1] * 2.4, P[a, 2] + N_[a, 2] * 2.4; total = 0.; got = 0.
        for m in range(def_ + 1):
            dx, dy, dz = (sun[0], sun[1], sun[2]) if m == def_ else (dirs[m, 0], dirs[m, 1], dirs[m, 2]); face = dx * N_[a, 0] + dy * N_[a, 1] + dz * N_[a, 2]
            if m < def_:
                if face < 0: continue
                total += face + .15
            free = 0.; t = 1.
            while t < 190:
                px, py, pz = x + dx * t, y + dy * t, z + dz * t; i, j = int(px), int(pz)
                if i < 0 or j < 0 or i >= 2 * I or j >= 2 * J: free = 1.; break
                s = py - topo[j, i]
                if s > 1.: free = 1.; break
                k = int((s - lo) / 2)
                if k < 0: break
                v = small[j // 2, i // 2, min(k, K - 1)]
                if v >= 0 and s < 0: break
                t += max(1.2, -.8 * v)
            if m == def_: out[a, 0] = 1. if P[a, 1] - topo[min(int(z), 2 * J - 1), min(int(x), 2 * I - 1)] > -3.2 and N_[a, 1] > .6 else free
            else: got += free * (face + .15)
        out[a, 1] = got / max(total, .001)
    return out
def pick(a, u, v):
    """Between four samples, for any number of points."""
    u, v = np.clip(u, 0, a.shape[1] - 1.001), np.clip(v, 0, a.shape[0] - 1.001); i, j = u.astype(np.int64), v.astype(np.int64); u, v = u - i, v - j; return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
def pack():
    """Thin the skin to three levels, light it, cut it into tiles and write everything the game reads."""
    import fast_simplification as fs; from stone import vertex_normals
    q = np.load(T + 'ice_skin.npz'); V, F, small, dig, roof, gap, top, near_ = [q[k] for k in ('V', 'F', 'small', 'dig', 'roof', 'gap', 'top', 'near')]
    y = lambda v: v[:, 1] + pick(top, v[:, 0], v[:, 2])
    P = np.stack([V[:, 0], y(V), V[:, 2]], 1).astype(np.float32); nor = vertex_normals(P.astype(np.float64), F); from scipy.ndimage import map_coordinates as mc
    side = mc(small.astype(np.float32), [(P[:, 2] + nor[:, 2] * 3) / 2, (P[:, 0] + nor[:, 0] * 3) / 2, (V[:, 1] + nor[:, 1] * 3 - LOW) / 2], order=1, mode='nearest').mean() - mc(small.astype(np.float32), [(P[:, 2] - nor[:, 2] * 3) / 2, (P[:, 0] - nor[:, 0] * 3) / 2, (V[:, 1] - nor[:, 1] * 3 - LOW) / 2], order=1, mode='nearest').mean()
    if side > 0: F = F[:, ::-1].copy(); nor = -nor
    # How the day gets along the hollows: from every opening inwards, a little less with every metre.
    hollow_ = (roof > 2) & (dig > 2); is_open = roof > 900; half = lambda a: cv2.resize(a.astype(np.float32), (NX // 2, NZ // 2), interpolation=cv2.INTER_AREA); hh = half(hollow_) > .3; lit = np.where(hh & (half(is_open & hollow_) > .3), np.clip(half(np.minimum(dig, 60)) / 20, .4, 1), 0).astype(np.float32); k3 = np.ones((3, 3), np.uint8)
    for _ in range(260): lit = np.maximum(lit, np.where(hh, cv2.dilate(lit, k3) * .972, 0))
    lit = cv2.GaussianBlur(cv2.dilate(lit, k3, iterations=3), (0, 0), 2.5)
    # First thinning in the frame of the snow surface, where floors lie level.
    v0, f0 = fs.simplify(np.ascontiguousarray(P), np.ascontiguousarray(F), target_count=300000, agg=7); v0 = v0.astype(np.float32); v1, f1 = fs.simplify(v0, np.ascontiguousarray(f0.astype(np.int32)), target_count=80000, agg=5); v2, f2 = fs.simplify(v1.astype(np.float32), np.ascontiguousarray(f1.astype(np.int32)), target_count=22000, agg=6); log('thinned', len(f0), len(f1), len(f2))
    r = np.random.default_rng(2); dirs = r.normal(size=(26, 3)); dirs[:, 1] = np.abs(dirs[:, 1]) + .25; dirs /= np.linalg.norm(dirs, axis=1)[:, None]; tree = cKDTree(P); Y0 = float(P[:, 1].min()) - 2; YS = float(P[:, 1].max()) + 2 - Y0; blob, meta, pos = [], [], 0; TILE = 160
    for level, (v, f) in enumerate(((v0, f0), (v1, f1), (v2, f2))):
        v = np.asarray(v, np.float64); f = np.asarray(f); _, k = tree.query(v, workers=2); n = nor[k].copy()
        for _ in range(1): n = n
        # The edge of the sun is a third of a metre wide for every forty it has come: ask nine times and take the mean.
        d = np.zeros((len(v), 2), np.float32); jit = np.random.default_rng(5).normal(0, .022, (8, 3)); jit[0] = 0
        for u in jit: d += daylight(v, n, small, top, LOW, (SUN_ + u) / np.linalg.norm(SUN_ + u), dirs) / len(jit)
        e_ = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); w_ = np.bincount(e_.ravel(), minlength=len(v)) + 1.
        for _ in range(2 if level == 0 else 1): d = np.stack([(d[:, q] + np.bincount(e_[:, 0], d[e_[:, 1], q], len(v)) + np.bincount(e_[:, 1], d[e_[:, 0], q], len(v))) / w_ for q in (0, 1)], 1)
        topv = pick(top, v[:, 0], v[:, 2]); s = v[:, 1] - topv; g = pick(lit, v[:, 0] / 2 - .25, v[:, 2] / 2 - .25)
        q8 = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8); rec = np.zeros(len(v), dtype=[('p', '<u2', 4), ('n', 'i1', 4), ('l', 'u1', 4)]); rec['p'][:, 0] = np.round(v[:, 0] / NX * 65535); rec['p'][:, 1] = np.round((v[:, 1] - Y0) / YS * 65535); rec['p'][:, 2] = np.round(v[:, 2] / NZ * 65535); rec['n'][:, :3] = np.round(n * 127); rec['l'] = np.stack([q8(d[:, 0]), q8(d[:, 1]), q8(g), q8(-s / 80)], 1)
        c = v[f].mean(1); key = (c[:, 2] // TILE).astype(int) * 100 + (c[:, 0] // TILE).astype(int)
        for t in np.unique(key):
            ff = f[key == t]; u, inv = np.unique(ff, return_inverse=True); ib = inv.reshape(-1).astype('<u2' if len(u) < 65536 else '<u4').tobytes(); assert len(u) < 65536; ib += b'\0' * (-len(ib) % 4); vb = rec[u].tobytes(); lo, hi = v[u].min(0), v[u].max(0); meta.append([level, int(t), pos, len(u), pos + len(vb), ff.size, *[round(float(a), 1) for a in ((lo + hi) / 2 + (ICE['x'] + .5, 0, ICE['z'] + .5))], round(float(np.linalg.norm(hi - lo) / 2), 1)]); blob += [vb, ib]; pos += len(vb) + len(ib)
    maps = [np.clip(np.round(dig * 100), 0, 65535).astype('<u2'), np.where(roof > 900, OPEN, np.clip(np.round(roof * 4), 0, 254)).astype(np.uint8), np.clip(np.round(gap * 16 + 128), 0, 255).astype(np.uint8), np.clip(np.round(lit * 255), 0, 255).astype(np.uint8)]
    out = {}
    for name, a in zip(('dig', 'roof', 'gap', 'glow'), maps):
        if name == 'dig': e = np.diff(a.astype(np.int32), axis=1, prepend=0); e = ((e << 1) ^ (e >> 31)).astype('<u2'); b = (e & 255).astype(np.uint8).tobytes() + (e >> 8).astype(np.uint8).tobytes()
        else: b = a.tobytes()
        b += b'\0' * (-len(b) % 4); out[name] = pos; blob.append(b); pos += len(b)
    c, L, (w,) = along(glacier); sheet = [[int(v), round(float(np.interp(-v, -c[:, 1], c[:, 0])), 1), round(float(np.interp(-v, -c[:, 1], w)) * 1.10 + 4, 1)] for v in range(1000, -3151, -50)]
    open('public/world/ice.bin', 'wb').write(gzip.compress(b''.join(blob), 9, mtime=0)); json.dump(dict(y=[Y0, YS], maps=out, sheet=sheet, tiles=meta), open('public/world/ice.json', 'w'), separators=(',', ':')); log('tiles', len(meta), os.path.getsize('public/world/ice.bin') // 1024, 'KB; whole', pos // 1024, 'KB'); np.savez(T + 'ice.npz', dig=dig, roof=roof, gap=gap, lit=lit, top=top)
    # The course of every tunnel: x, z, height of the floor, half width, height of the roof over it.
    places = json.load(open('public/world/places.json')); lines = {}
    for name, P in tunnels.items():
        c, L, (w, tall) = along(P); k = np.unique(np.r_[np.arange(0, len(c), 10), len(c) - 1]); fl = gaussian_filter1d(at(top, c) - at(dig, c), 4); lines[name] = [[round(float(v), 1) for v in (c[i, 0], c[i, 1], fl[i], w[i], tall[i])] for i in k]
    places['tunnels'] = lines; places['columns'] = [list(q) for q in columns]; json.dump(places, open('public/world/places.json', 'w'), separators=(',', ':'))
if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('carve', 'all'): carve_()
    if what in ('pack', 'all'): pack()
