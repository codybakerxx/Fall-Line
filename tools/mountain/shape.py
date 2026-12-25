"""Sculpt the mountain. Guide curves fix the ridges, cliffs, benches and
streams, a harmonic surface joins them, and erosion.py-style passes age it.

Metres. X east, Z south, Y up. The launch looks north, along -Z.
Run from the repository root: python3 tools/mountain/shape.py
"""
import sys, time
import numpy as np, numba as nb, cv2
from scipy.ndimage import gaussian_filter, distance_transform_edt
sys.path.insert(0, 'tools/mountain')
from layout import *

t0 = time.time()
log = lambda *a: print('%6.1f' % (time.time() - t0), *a, flush=True)

def curve(points, step=4.0):
    """Centripetal Catmull-Rom through (x, z, h) points, evenly sampled."""
    p = np.array(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        n = max(2, int(np.hypot(*(p[i + 1] - p[i])[:2]) / step))
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        a, b, c, d = p[i - 1:i + 3]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return np.vstack(out + [p[-2][None]])

def to_px(x, z, n=N): 
    s = SPAN / n
    return (x - X0) / s, (z - Z0) / s

@nb.njit(parallel=True, fastmath=True, cache=True)
def relax(h, fixed, n, w):
    H, W = h.shape
    for it in range(n):
        for c in range(2):
            for j in nb.prange(H):
                ja = j - 1 if j else 1; jb = j + 1 if j < H - 1 else H - 2
                for i in range((j + c) & 1, W, 2):
                    if fixed[j, i]: continue
                    ia = i - 1 if i else 1; ib = i + 1 if i < W - 1 else W - 2
                    h[j, i] += w * ((h[ja, i] + h[jb, i] + h[j, ia] + h[j, ib]) * 0.25 - h[j, i])

def harmonic(curves, n):
    """Coarse to fine Laplace solve with every curve held at its height."""
    size, prev = 32, None
    while size <= n:
        acc = np.zeros((size, size)); cnt = np.zeros((size, size))
        for c in curves:
            x, z = to_px(c[:, 0], c[:, 1], size)
            i, j = np.floor(x).astype(int), np.floor(z).astype(int)
            ok = (i >= 0) & (j >= 0) & (i < size) & (j < size)
            np.add.at(acc, (j[ok], i[ok]), c[ok, 2]); np.add.at(cnt, (j[ok], i[ok]), 1)
        fixed = cnt > 0
        h = np.full((size, size), 900.0) if prev is None else cv2.resize(prev, (size, size), interpolation=cv2.INTER_LINEAR)
        h[fixed] = acc[fixed] / cnt[fixed]
        h = np.ascontiguousarray(h)
        relax(h, fixed, 1500 if size <= 64 else 420, 1.88 if size <= 64 else 1.8)
        prev = h; size *= 2
    return prev

# --- lattice noise -------------------------------------------------------
rng = np.random.default_rng(11)
G = rng.normal(size=(256, 256, 2)); G /= np.linalg.norm(G, axis=2, keepdims=True); G = G.astype(np.float64)

@nb.njit(parallel=True, fastmath=True, cache=True)
def gnoise(x, z, G):
    out = np.empty(x.shape)
    for k in nb.prange(x.size):
        X, Z = x.flat[k], z.flat[k]
        i, j = int(np.floor(X)), int(np.floor(Z)); u, v = X - i, Z - j
        su, sv = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10)
        def g(a, b): 
            q = G[(j + b) & 255, (i + a) & 255]; return q[0] * (u - a) + q[1] * (v - b)
        a = g(0, 0); b = g(1, 0); c = g(0, 1); d = g(1, 1)
        out.flat[k] = 1.5 * ((a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv)
    return out

def fbm(x, z, wave, octaves=5, gain=0.5, seed=0, ridged=False):
    x = x + np.zeros_like(z); out = np.zeros(x.shape); amp, tot = 1.0, 0.0
    c, s = np.cos(0.62), np.sin(0.62); weight = 1.0
    x, z = x / wave + 17.3 * seed, z / wave - 9.1 * seed
    for _ in range(octaves):
        n = gnoise(x, z, G)
        if ridged:
            n = (1 - np.abs(n) * 1.5) ; n = n * n * weight; weight = np.clip(n * 1.6, 0, 1); n = n * 2 - 1
        out += n * amp; tot += amp; amp *= gain
        x, z = (x * c - z * s) * 2.03 + 5.2, (x * s + z * c) * 2.03 + 1.7
    return out / tot

def close(c, reach, n=N):
    """near(), measured cell by cell for narrow things such as a trail. Cells out of reach get reach."""
    from scipy.spatial import cKDTree
    s = SPAN / n; gx, gz = np.meshgrid(X0 + (np.arange(n) + .5) * s, Z0 + (np.arange(n) + .5) * s); d, k = cKDTree(c[:, :2]).query(np.stack([gx.ravel(), gz.ravel()], 1), workers=2, distance_upper_bound=reach)
    k = np.minimum(k, len(c) - 1); return np.minimum(d, reach).reshape(n, n), c[k, 2].reshape(n, n)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def near(c, n=N):
    """Distance to a curve, its height there and position along it (0-1)."""
    from scipy.spatial import cKDTree
    q = 4; m = n // q; s = SPAN / m
    gx, gz = np.meshgrid(X0 + (np.arange(m) + .5) * s, Z0 + (np.arange(m) + .5) * s)
    d, k = cKDTree(c[:, :2]).query(np.stack([gx, gz], -1).reshape(-1, 2), workers=2)
    up = lambda a: cv2.resize(a.reshape(m, m).astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR)
    return up(d), up(c[k, 2]), up(k / len(c))

# --- erosion -------------------------------------------------------------
@nb.njit(cache=True)
def flow_order(h):
    """Priority flood from the borders and the sea. Gives each cell a
    downstream neighbour, so water always reaches an outlet."""
    H, W = h.shape; n = H * W
    rec = np.full(n, -1, np.int32); done = np.zeros(n, np.uint8); order = np.empty(n, np.int32)
    lo = -200.0; Q = 1.0; nb_ = int((max(3200., h.max()) - lo) / Q) + 4
    head = np.full(nb_, -1, np.int32); nxt = np.full(n, -1, np.int32)
    f = h.ravel().copy()
    def bucket(v): return min(nb_ - 1, max(0, int((v - lo) / Q)))
    for k in range(n):
        j, i = k // W, k % W
        if i == 0 or j == 0 or i == W - 1 or j == H - 1 or f[k] <= 0.5:
            b = bucket(f[k]); nxt[k] = head[b]; head[b] = k; done[k] = 1; rec[k] = k
    m = 0
    for b in range(nb_):
        while head[b] >= 0:
            k = head[b]; head[b] = nxt[k]; order[m] = k; m += 1
            j, i = k // W, k % W
            for dj in range(-1, 2):
                for di in range(-1, 2):
                    jj, ii = j + dj, i + di
                    if (di or dj) and 0 <= ii < W and 0 <= jj < H:
                        q = jj * W + ii
                        if not done[q]:
                            done[q] = 1; rec[q] = k
                            if f[q] < f[k] + 0.01: f[q] = f[k] + 0.01
                            c = max(b, bucket(f[q])); nxt[q] = head[c]; head[c] = q
    # Prefer the steepest already-ordered neighbour for realistic angles.
    rank = np.empty(n, np.int32)
    for t in range(m): rank[order[t]] = t
    for t in range(m):
        k = order[t]
        if rec[k] == k: continue
        j, i = k // W, k % W; best = -1e9
        for dj in range(-1, 2):
            for di in range(-1, 2):
                jj, ii = j + dj, i + di
                if (di or dj) and 0 <= ii < W and 0 <= jj < H:
                    q = jj * W + ii
                    if rank[q] < t:
                        s = (f[k] - f[q]) / (1.41421356 if di and dj else 1.0)
                        if s > best: best = s; rec[k] = q
    return rec, order, f

@nb.njit(cache=True)
def stream_power(h, rec, order, cell, K, m, dt, floor):
    n = h.size; f = h.ravel(); W = h.shape[1]; A = np.full(n, cell * cell)
    for t in range(n - 1, -1, -1):
        k = order[t]
        if rec[k] != k: A[rec[k]] += A[k]
    Kr = K.ravel(); fl = floor.ravel()
    for t in range(n):
        k = order[t]; r = rec[k]
        if r == k: continue
        d = cell * (1.41421356 if (abs(k - r) != 1 and abs(k - r) != W) else 1.0)
        c = Kr[k] * dt * A[k]**m / d
        if f[k] > f[r]:
            v = (f[k] + c * f[r]) / (1 + c)
            f[k] = max(v, fl[k])
    return A.reshape(h.shape)

@nb.njit(parallel=True, fastmath=True, cache=True)
def talus(h, limit, rate, n, cell):
    """Loose rock slides until it reaches its angle of repose."""
    H, W = h.shape
    for _ in range(n):
        d = np.zeros_like(h)
        for j in nb.prange(1, H - 1):
            for i in range(1, W - 1):
                a = 0.0
                for dj in range(-1, 2):
                    for di in range(-1, 2):
                        if di or dj:
                            L = cell * (1.41421356 if di and dj else 1.0)
                            s = h[j + dj, i + di] - h[j, i]
                            lim = 0.5 * (limit[j, i] + limit[j + dj, i + di]) * L
                            if s > lim: a += s - lim
                            elif s < -lim: a += s + lim
                d[j, i] = a * rate
        h += d

@nb.njit(cache=True)
def droplets(h, count, seed, hard, cell, life=70, inertia=0.05, cap=3.2, dep=0.28, ero=0.34, evap=0.018, r=2):
    np.random.seed(seed); H, W = h.shape; sed = np.zeros_like(h)
    for _ in range(count):
        x = np.random.random() * (W - 8) + 4; z = np.random.random() * (H - 8) + 4
        dx = dz = 0.0; v = 1.0; w = 1.0; s = 0.0
        for _ in range(life):
            i, j = int(x), int(z); u, t = x - i, z - j
            a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
            gx = (b - a) * (1 - t) + (d - c) * t; gz = (c - a) * (1 - u) + (d - b) * u
            y = a * (1 - u) * (1 - t) + b * u * (1 - t) + c * (1 - u) * t + d * u * t
            if y < 0.5: break
            dx = dx * inertia - gx * (1 - inertia); dz = dz * inertia - gz * (1 - inertia)
            L = (dx * dx + dz * dz) ** 0.5
            if L < 1e-6: break
            dx /= L; dz /= L; x += dx; z += dz
            if x < 4 or z < 4 or x > W - 5 or z > H - 5: break
            i2, j2 = int(x), int(z); u2, t2 = x - i2, z - j2
            y2 = h[j2, i2] * (1 - u2) * (1 - t2) + h[j2, i2 + 1] * u2 * (1 - t2) + h[j2 + 1, i2] * (1 - u2) * t2 + h[j2 + 1, i2 + 1] * u2 * t2
            dh = y2 - y; C = max(-dh / cell, 0.012) * v * w * cap
            if s > C or dh > 0:
                q = min(dh, s) if dh > 0 else (s - C) * dep
                s -= q
                for (jj, ii, ww) in ((j, i, (1-u)*(1-t)), (j, i+1, u*(1-t)), (j+1, i, (1-u)*t), (j+1, i+1, u*t)):
                    h[jj, ii] += q * ww; sed[jj, ii] += q * ww
            else:
                q = min((C - s) * ero * hard[j, i], -dh)
                s += q; tot = 0.0
                for dj in range(-r, r + 1):
                    for di in range(-r, r + 1): tot += max(0.0, r + 0.5 - (di * di + dj * dj) ** 0.5)
                for dj in range(-r, r + 1):
                    for di in range(-r, r + 1):
                        ww = max(0.0, r + 0.5 - (di * di + dj * dj) ** 0.5) / tot
                        h[j + dj, i + di] -= q * ww
            v = max(0.1, (v * v - dh * 0.35)) ** 0.5; v = min(v, 6.0); w *= 1 - evap
    return sed

def author(h, gx, gz, cell, n, dg, tg, dp, tp, C):
    """The places the game depends on, shaped by hand after the weather."""
    rough = fbm(gx, gz, 70, 5, .55, 71)
    # A lower cliff band above the farms. The stream leaves it as a waterfall.
    edge = gz + 3985 + 90 * fbm(gx, gz, 420, 4, seed=72) + 60 * np.sin(gx / 210) + 9 * fbm(gx, gz, 40, 3, seed=75)
    span = ss(-620, -430, gx) * (1 - ss(640, 860, gx))
    below = 1 - ss(-12, 9, edge)                       # 1 past the lip, going north
    fade = ss(-560, -40, edge)                         # the drop is given back by the shore
    lift = np.exp(-(np.maximum(edge, 0) / 300) ** 2)
    h = h + span * (58 * lift * (1 - below) - 46 * below * fade)
    # Swales: shallow draws that curve down the meadows and swallow the pilot.
    for sw, deep in swales:
        d, _, t = near(curve([(x, z, 0) for x, z in sw]), n)
        d = d + 14 * fbm(gx, gz, 130, 3, seed=78)
        h -= deep * np.exp(-(d / (24 + 16 * t)) ** 2) * ss(0, .16, t) * (1 - ss(.82, 1, t))
        h += deep * .28 * np.exp(-((d - 62) / 22) ** 2) * ss(0, .16, t) * (1 - ss(.82, 1, t))
    # Rock steps. Beds surface across part of the slope, so there is always
    # a way over and a way round.
    for x, z, length, turn, high in steps:
        c, q = np.cos(turn), np.sin(turn)
        u = (gx - x) * c + (gz - z) * q; v = -(gx - x) * q + (gz - z) * c
        v = v + 14 * fbm(gx, gz, 120, 4, seed=79) + 5 * fbm(gx, gz, 34, 3, seed=80) + (u / length) ** 2 * 50
        w = (1 - ss(.55, 1, np.abs(u) / length)) * (.75 + .5 * fbm(gx, gz, 90, 2, seed=81))
        up = np.exp(-(np.maximum(v, 0) / 95) ** 2); dn = np.exp(-(np.maximum(-v, 0) / 70) ** 2)
        lip = ss(-6, 5, v)
        h += w * high * (.62 * up * lip - .38 * dn * (1 - lip))
    # Knolls the glacier left: smooth uphill, plucked and steep below.
    rk = np.random.default_rng(5)
    L = C['line']
    for i in range(96):
        t = rk.uniform(.05, .9); q = L[int(t * (len(L) - 1))]; x = q[0] + rk.normal() * 290 + 40; z = q[1] + rk.normal() * 60
        R = rk.uniform(15, 40); H = R * rk.uniform(.28, .5)
        i0, j0 = to_px(x, z, n); m = int(R * 3.2 / cell); sl = np.s_[max(0, int(j0) - m):int(j0) + m, max(0, int(i0) - m):int(i0) + m]
        dx, dz = gx[sl] - x, gz[sl] - z; a = rk.uniform(-.7, .7); u, v = dx * np.cos(a) + dz * np.sin(a), -dx * np.sin(a) + dz * np.cos(a)
        v = np.where(v > 0, v * .55, v * 1.5)
        e = np.hypot(u, v) / R + .42 * rough[sl]
        h[sl] += H * (1 - ss(.35, 1.15, e))
    # The gorge: a slot the stream has sawn through the lower forest.
    slot = ss(.40, .49, tg) * (1 - ss(.795, .84, tg))
    wall = np.abs(dg + 0) + 26 * fbm(gx, gz, 170, 4, seed=73) + 9 * fbm(gx, gz, 34, 3, seed=74)
    h -= slot * ((66 + 26 * fbm(gx, gz, 300, 2, seed=82)) * (1 - ss(22, 50, wall)) + 18 * (1 - ss(46, 150, wall)))
    # Launch prow: a level slab, then nothing for 250 m.
    lx, lz, ly = LAUNCH
    ax = np.abs(gx - lx)
    rim = 1.5 * fbm(gx, gz * 0, 24, 2, seed=76) + 34 * ss(13, 62, ax) + 26 * ss(70, 170, ax) + 16 * fbm(gx, gz * 0 + 5, 58, 3, seed=85) * ss(16, 50, ax)
    slab = ly + .055 * np.clip(gz, 0, 40) + .4 * fbm(gx, gz, 9, 2, seed=77) + 2.0 * rough * ss(16, 60, np.hypot(gx, gz - 20))
    top = np.exp(-(np.maximum(np.hypot(gx, np.maximum(gz - 8, 0)) - 20, 0) / 60) ** 2) * ss(-26, -4, gz - rim)
    h += (slab - h) * top
    base = 2165 - .42 * np.maximum(rim - gz - 34, 0) + 16 * rough + 9 * fbm(gx, gz, 26, 3, seed=86)
    drop = ss(0, 30, rim - gz + 5 * fbm(gx, gz, 18, 2, seed=87))
    reach = np.exp(-(np.maximum(ax - 90, 0) / 80) ** 2) * np.exp(-(np.maximum(rim - gz - 150, 0) / 150) ** 2)
    h += (np.minimum(base, h) - h) * drop * reach
    # Trails: a shallow bench cut across the slope.
    for t in trails:
        c = curve([(x, z, 0) for x, z in t], 1.5); k = to_px(c[:, 0], c[:, 1], n)
        prof = cv2.remap(h.astype(np.float32), k[0].astype(np.float32)[None] - .5, k[1].astype(np.float32)[None] - .5, cv2.INTER_LINEAR)[0]
        c[:, 2] = gaussian_filter(prof, 24)
        d, y = close(c, 16, n); h += (y - h) * (1 - ss(3.5, 13, d)) * .85
    # The stream finds the lowest thread of its gully and cuts itself a bed
    # that only ever falls, so the water drawn in it never runs uphill.
    from scipy.ndimage import gaussian_filter1d
    g = curve(curves['gully'], 4.0)[:, :2]; g = g[int(len(g) * .07):]; q = np.gradient(g, axis=0); q /= np.linalg.norm(q, axis=1, keepdims=True); nn = np.stack([-q[:, 1], q[:, 0]], 1); off = np.arange(-16, 16.1, 2)
    at = lambda p: cv2.remap(h.astype(np.float32), to_px(p[..., 0], p[..., 1], n)[0].astype(np.float32).reshape(1, -1) - .5, to_px(p[..., 0], p[..., 1], n)[1].astype(np.float32).reshape(1, -1) - .5, cv2.INTER_LINEAR).reshape(p.shape[:-1])
    cost = at(g[:, None] + nn[:, None] * off[None, :, None]) + .012 * off ** 2; best = cost[0].copy(); back = []
    for i in range(1, len(g)): step = best[None, :] + 1.6 * np.abs(off[:, None] - off[None, :]); k = step.argmin(1); back.append(k); best = step.min(1) + cost[i]
    k = int(best.argmin()); path = [k]
    for b in back[::-1]: k = int(b[k]); path.append(k)
    s = g + nn * gaussian_filter1d(off[path[::-1]], 3.0)[:, None]; y = at(s); s, y = s[y > -1.5], y[y > -1.5]; bed = np.minimum.accumulate(y - .8 * np.linspace(0, 1, len(y))) - 1.3
    half = 1.2 + 2.9 * np.linspace(0, 1, len(s)) ** .8 * (1 + .18 * np.sin(np.arange(len(s)) * .23)); np.savez('/tmp/mt/stream.npz', s=s, half=half)
    d, y, t = near(np.column_stack([s, bed]), n); from scipy.spatial import cKDTree; m = d < 26; q = np.stack([gx[m], gz[m]], 1); dd, kk = cKDTree(s).query(q); w = half[kk] + 2.4
    h[m] = np.minimum(h[m], bed[kk] + np.maximum(dd - w, 0) * .62 + np.maximum(dd - w - 6, 0) ** 2 * .06)
    # A farmed terrace along the water.
    ds, _, _ = near(C['shore'], n)
    farm = 3.2 + .050 * ds + 1.6 * fbm(gx, gz, 160, 3, seed=83)
    k = (1 - ss(130, 330, ds + 70 * fbm(gx, gz, 260, 3, seed=84))) * ss(-900, -600, gx) * (1 - ss(700, 960, gx)) * ss(.5, 3, h) * (gz > -5350)
    h += (np.minimum(farm, h + 6) - h) * k
    for name, (x, z, rad, blend) in pads.items():
        d = np.hypot(gx - x, gz - z); m = d < rad
        y = max(2.4, np.median(h[m]))
        if name == 'field': y = 13.0
        h += (y - h) * (1 - ss(rad, rad + blend, d))
    # Cabins leave a station low, so the hill is cut back where the ropes run out.
    stops = [pads[k][:2] for k in ('top', 'mid', 'valley')]; floor_ = [float(np.median(h[np.hypot(gx - x, gz - z) < 12])) for x, z in stops]
    for a, b, down in ((0, 1, True), (1, 2, True), (1, 0, False), (2, 1, False)):
        (ax, az), (bx, bz) = stops[a], stops[b]; L = np.hypot(bx - ax, bz - az); ux, uz = (bx - ax) / L, (bz - az) / L; u, v = (gx - ax) * ux + (gz - az) * uz, np.abs(-(gx - ax) * uz + (gz - az) * ux)
        grade = -.03 if down else .62 * (floor_[b] - floor_[a]) / L; top = floor_[a] + .3 + grade * np.maximum(u, 0) + np.maximum(v - 9, 0) * .62 + np.maximum(u - 95, 0) * .5
        k = (u > 0) & (u < 190) & (v < 60); h[k] = np.minimum(h[k], top[k])
    return h

if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else N
    cell = SPAN / n
    gx, gz = np.meshgrid(X0 + (np.arange(n) + .5) * cell, Z0 + (np.arange(n) + .5) * cell)
    C = {k: curve(v) for k, v in curves.items()}
    h = harmonic(list(C.values()), min(n, 1024))
    h = cv2.resize(h, (n, n), interpolation=cv2.INTER_CUBIC)
    log('guide surface', h.min(), h.max())
    dr, hr, tr = near(C['ridge'], n); dg, hg, tg = near(C['gully'], n); dp, hp, tp = near(C['line'], n)
    # Break the guide lines so nothing runs ruler-straight.
    warp = lambda s, a, w: a * fbm(gx, gz, w, 4, seed=s)
    land = ss(-40, 140, h)
    high = ss(900, 2000, h)
    run = np.exp(-(dp / 260) ** 2)            # the flyable slope beside the ridge
    wide = np.exp(-(dp / 560) ** 4) * (1 - .5 * np.exp(-(dg / 90) ** 2))   # meadows between the crest and the stream
    calm = 1 - 0.7 * wide
    big = fbm(gx + warp(1, 190, 900), gz + warp(2, 190, 900), 1500, 4, 0.5, 3, True)
    mid = fbm(gx + warp(4, 40, 260), gz + warp(5, 40, 260), 330, 5, 0.52, 6)
    h = h + land * calm * (110 + 90 * high) * (big - 0.1) + land * (1 - 0.72 * wide) * (24 + 22 * high) * mid
    # Rolls and dips across the run: long whoops the pilot can skim.
    whoop = np.sin(tp * 5000 / 41 + 2.2 * fbm(gx, gz, 420, 2, seed=8)) * ss(0.06, .16, tp) * (1 - ss(.86, .95, tp))
    h += land * run * 5 * whoop + land * wide * (26 * fbm(gx + warp(6, 60, 300), gz, 270, 3, seed=9) + 9 * fbm(gx, gz, 90, 3, seed=10))
    # The crest of the ridge is a comb of leaning teeth.
    crest = np.exp(-(dr / 95) ** 2) * ss(0.05, 0.12, tr) * (1 - ss(0.72, 0.86, tr))
    teeth = np.abs(((tr * 5400 + 40 * fbm(gx, gz, 160, 3, seed=21)) / 148) % 1 * 2 - 1)
    h += crest * (52 * (1 - teeth) ** 1.4 - 12) * (0.6 + 0.8 * fbm(gx, gz, 330, 2, seed=22))
    log('noise')
    hard = fbm(gx, gz, 620, 5, seed=13)
    soften = 1 - 0.74 * wide
    K = np.clip(1.0 + 0.7 * fbm(gx, gz, 760, 4, seed=12), .35, 1.8) * (1 - 0.72 * wide)
    limit = np.where(h > 0, 0.76 + 1.2 * ss(-.1, .36, hard + 0.42 * high - .1) * (1 - .8 * wide), .6)
    # Large forms at 10 m: branching valleys, buttresses and couloirs.
    down = lambda a: np.ascontiguousarray(cv2.resize(a, (n // 2, n // 2), interpolation=cv2.INTER_AREA))
    H, Kc, Lc = down(h), down(K), down(limit); c2 = cell * 2; R0 = 150 / c2
    H += down(land * soften) * 26 * fbm(down(gx), down(gz), 130, 4, .55, 51)
    guide = gaussian_filter(H, R0)
    for it in range(80):
        rec, order, f = flow_order(H)
        A = stream_power(H, rec, order, c2, Kc * 0.062, 0.45, 1.0, np.full_like(H, -400.0))
        H += (guide - gaussian_filter(H, R0)) * 0.12
        talus(H, Lc, 0.11, 3, c2)
    log('streams', H.max())
    h = np.ascontiguousarray(cv2.resize(H, (n, n), interpolation=cv2.INTER_CUBIC))
    h += land * soften * 4 * fbm(gx, gz, 70, 4, .55, 52)
    for it in range(8):
        rec, order, f = flow_order(h)
        A = stream_power(h, rec, order, cell, K * 0.030, 0.42, 1.0, np.full_like(h, -400.0))
        talus(h, limit, 0.11, 2, cell)
    # Turf heals small rills. Only the larger gullies survive in the meadows,
    # the forest and the farmland by the water.
    turf = np.clip(.80 * wide + .8 * (1 - ss(120, 420, h)) + .45 * (1 - ss(1250, 1700, h)) * (1 - ss(.8, 1.1, np.hypot(*np.gradient(gaussian_filter(h, 25 / cell), cell)))), 0, .94) * land
    h += turf * (0.7 * gaussian_filter(h, 26 / cell) + 0.3 * gaussian_filter(h, 62 / cell) - h)
    h += land * wide * (11 * fbm(gx + warp(6, 50, 260), gz, 190, 3, seed=61) + 4.5 * np.abs(fbm(gx, gz, 75, 3, seed=62)) + 1.2 * fbm(gx, gz, 26, 2, seed=63))
    log('fine streams', h.max())
    # Tilted beds: hard layers stand out as cliff bands with ledges between.
    gy, gxx = np.gradient(gaussian_filter(h, 14 / cell), cell); slope = np.hypot(gy, gxx)
    bare = ss(.66, 1.05, slope + .18 * hard) * land * (1 - .62 * wide)
    patch = np.clip(.15 + 1.5 * fbm(gx, gz, 430, 4, seed=40), 0, 1)
    for L, amp, sd in ((84, .85, 31), (37, .55, 32)):
        bed = h + 0.34 * gx + 0.15 * gz + 34 * fbm(gx, gz, 420, 4, seed=sd) + L * .55 * fbm(gx, gz, 95, 4, seed=sd + 5)
        k = np.floor(bed / L); fr = bed / L - k
        thick = .5 + .5 * np.sin(k * 12.9898 + sd) * .9      # some beds are hard, some are not
        h += bare * patch * thick * amp * L * (ss(.32, .68, fr) - fr)
    h += bare * (6.5 * fbm(gx, gz, 58, 4, .55, 41, True) + 3.4 * fbm(gx, gz, 21, 2, .5, 42))
    h += land * (1 - bare) * (1.5 * fbm(gx, gz, 60, 3, seed=43))
    talus(h, np.maximum(limit * 1.9, 1.5 + 2.4 * bare), 0.1, 3, cell)
    log('beds')
    sed = np.zeros_like(h)
    for it in range(2):
        sed += droplets(h, int(n * n * 0.16), 5 + it, np.clip(1.0 - .75 * bare, .15, 1) * (1 - .6 * run), cell)
    talus(h, np.where(bare > .5, 4.0, .85), 0.1, 3, cell)
    log('gullies', h.max())
    h = author(h, gx, gz, cell, n, dg, tg, dp, tp, C)
    log('authored', h.max())
    np.savez('/tmp/mt/stage1.npz', h=h.astype(np.float32), A=A.astype(np.float32), sed=sed.astype(np.float32))
