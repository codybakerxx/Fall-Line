"""Light, shade and compact lists, shared by paint.py, plants.py and redrock.py."""
import numpy as np, numba as nb
from layout import *
@nb.njit(parallel=True, fastmath=True, cache=True)
def sunlight(h, top, cell, s, far, fc, off):
    H, W = h.shape; out = np.empty((H, W)); L = (s[0]**2 + s[2]**2) ** .5; ux, uz, tan = s[0] / L, s[2] / L, s[1] / L
    def smp(a, x, z):
        x = min(max(x, 0.), a.shape[1] - 1.001); z = min(max(z, 0.), a.shape[0] - 1.001); i, j = int(x), int(z); u, v = x - i, z - j
        return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
    for j in nb.prange(H):
        for i in range(W):
            y = max(h[j, i], 0.) + 1.2; vis = 1.; d = 7.
            while d < 9000:
                x, z = i + ux * d / cell, j + uz * d / cell
                g = smp(top, x, z) if (0 <= x < W - 1 and 0 <= z < H - 1) else smp(far, ((x + .5) * cell + off) / fc - .5, ((z + .5) * cell + off) / fc - .5)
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
def pack(a, path, rng):
    """x in 1/6 m, z in 1/4 m, size and spin, kind and light: 8 bytes each, sorted by 160 m cell and shuffled inside it."""
    c = (np.floor((a[:, 0] - X0) / 160) + 64 * np.floor((a[:, 1] - Z0) / 160)).astype(int)
    # The order comes from where each one stands. So a change on one side of the mountain leaves the others as they were.
    mix_ = np.abs(np.modf(np.sin(np.round(a[:, 0] * 6) * 12.9898 + np.round(a[:, 1] * 6) * 78.233) * 43758.5453)[0]); a = a[np.lexsort((mix_, c))]
    o = np.zeros(len(a), dtype=[('x', '<u2'), ('z', '<u2'), ('s', '<u2'), ('k', 'u1'), ('l', 'u1')])
    o['x'] = np.round((a[:, 0] - X0) * 6); o['z'] = np.round((a[:, 1] - Z0) * 4); o['s'] = np.round(a[:, 2] * 256); o['k'] = a[:, 3]; o['l'] = np.round(np.clip(a[:, 4], 0, 1) * 255)
    # Planar layout compresses far better than records.
    d = lambda v: np.diff(v.astype(np.int32), prepend=0).astype(np.uint16)
    b = b''.join(np.frombuffer(q.tobytes(), np.uint8).reshape(-1, 2).T.tobytes() for q in (d(o['x']), d(o['z']), o['s'])) + o['k'].tobytes() + o['l'].tobytes()
    open(path, 'wb').write(b); return a
@nb.njit(fastmath=True, cache=True)
def shade(T, cell, sx, sz, tan, rows=N):
    out = np.zeros((rows, N), np.float32)
    for q in range(T.shape[0]):
        x, z, s, wide = T[q, 0] - X0, T[q, 1] - Z0, T[q, 2], (.24 if T[q, 3] == 3 or T[q, 3] == 6 else .17); L = .92 * s / tan
        for k in range(9):
            t = (k + .5) / 9; r = max(1.2, wide * s * (1 - .8 * t)); sig = max(r * .75, .55 * cell); cx, cz = (x - sx * L * t) / cell - .5, (z - sz * L * t) / cell - .5; g = sig / cell; a = r * (L / 9) * 2 / (6.2832 * sig * sig) * .9
            for j in range(max(0, int(cz - 2.5 * g)), min(rows, int(cz + 2.5 * g) + 2)):
                for i in range(max(0, int(cx - 2.5 * g)), min(N, int(cx + 2.5 * g) + 2)): out[j, i] += a * np.exp(-((i - cx) ** 2 + (j - cz) ** 2) / (2 * g * g))
    return out
