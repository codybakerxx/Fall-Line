"""Sculpt the formations as signed distance fields and thin the scanned rocks.
python3 tools/mountain/stone.py -- sculpt | pack"""
import sys, os, json, gzip, glob, numpy as np, numba as nb
sys.path.insert(0, 'tools/mountain')
from layout import *

@nb.njit(cache=True)
def h3(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffffff) / 16777216.
@nb.njit(parallel=True, fastmath=True, cache=True)
def value3(P, wave, seed, octaves):
    out = np.zeros(P.shape[0], np.float32)
    for q in nb.prange(P.shape[0]):
        a = 1.; t = 0.; s = 0.; x, y, z = P[q, 0] / wave, P[q, 1] / wave, P[q, 2] / wave
        for o in range(octaves):
            i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); u, v, w = x - i, y - j, z - k
            u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); c = 0.
            for d in range(8):
                e, f, g = d & 1, (d >> 1) & 1, d >> 2
                c += h3(i + e, j + f, k + g, seed + o) * (u if e else 1 - u) * (v if f else 1 - v) * (w if g else 1 - w)
            s += (c - .5) * a; t += a; a *= .5; x = x * 2.03 + 3.1; y = y * 2.03 + 1.7; z = z * 2.03 + 5.3
        out[q] = s / t * 2
    return out
@nb.njit(parallel=True, fastmath=True, cache=True)
def joints(P, wide, thick, seed):
    """Rock broken along upright joints and beds. Every block has flat faces:
    returns the distance to the nearest crack and the block's own set-back."""
    n = P.shape[0]; a = np.empty(n, np.float32); b = np.empty(n, np.float32)
    for q in nb.prange(n):
        x, y, z = P[q, 0] / wide, P[q, 1] / thick, P[q, 2] / wide; i, k = int(np.floor(x)), int(np.floor(z)); m1 = 99.; ci = ck = 0; cx = cz = 0.
        for di in range(-1, 2):
            for dk in range(-1, 2):
                u, w = i + di, k + dk; dx, dz = u + .08 + .84 * h3(u, 0, w, seed) - x, w + .08 + .84 * h3(u, 1, w, seed) - z; d = dx * dx + dz * dz
                if d < m1: m1 = d; ci, ck, cx, cz = u, w, dx, dz
        gap = 9.                                         # distance to the bisecting plane of each neighbour
        for di in range(-2, 3):
            for dk in range(-2, 3):
                u, w = ci + di, ck + dk
                if di == 0 and dk == 0: continue
                dx, dz = u + .08 + .84 * h3(u, 0, w, seed) - x, w + .08 + .84 * h3(u, 1, w, seed) - z
                ex, ez = dx - cx, dz - cz; L = (ex * ex + ez * ez) ** .5
                if L > 1e-4: gap = min(gap, (.5 * (dx + cx) * ex + .5 * (dz + cz) * ez) / L)
        # Beds run on between columns, slightly offset and of uneven thickness.
        y += .22 * h3(ci, 5, ck, seed); j = int(np.floor(y)); f = y - j; lo = .30 * h3(0, j, 3, seed); hi = 1 + .30 * h3(0, j + 1, 3, seed)
        if f < lo: j -= 1; f += 1; hi = 1 + lo; lo = .30 * h3(0, j, 3, seed)
        bed = min(f - lo, hi - f) * thick / wide
        r = h3(ci, j, ck, seed + 11); tilt = (h3(ci, j, ck, seed + 12) - .5) * -cx + (h3(ci, j, ck, seed + 13) - .5) * -cz + (h3(ci, j, ck, seed + 14) - .5) * (f - .5)
        gone = 1.1 * max(0., (h3(ci, j, ck, seed + 15) - .86) / .14)    # some blocks have fallen out
        a[q] = min(gap, bed) * wide; b[q] = (r - .5) + .75 * tilt + gone
    return a, b
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
smin = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
smax = lambda a, b, k: -smin(-a, -b, k)
def weather(d, P, seed, rough=1.0):
    """Joints and tilted beds with the same 17 degree dip as the mountain, then frost."""
    t = np.array([[1, 0, 0], [.30, 1, .14], [0, 0, 1]], np.float32); t /= np.linalg.norm(t, axis=1, keepdims=True); Q = P @ t.T
    Q = Q + np.stack([value3(P, 15, seed + 40 + i, 2) for i in range(3)], 1) * np.array([1.0, .8, 1.0], np.float32)
    d = d + rough * 2.2 * value3(P, 27, seed + 60, 2)
    for wide, thick, deep, groove in ((8.5, 6.4, 3.3, .6), (3.1, 1.9, 1.05, .28), (1.25, .8, .24, .10)):
        crack, step = joints(Q + wide * 1.7, wide, thick, seed + int(wide * 10)); d = d + rough * (deep * step + groove * (1 - ss(0, .10 * wide ** .5, crack)))
    return d + rough * .16 * value3(P, 1.9, seed + 61, 2)
def slab(P, w, h, t0, t1, lean=0., teeth=0., seed=1):
    """A standing fin: w wide, h tall, t0 thick at the foot and t1 at the top."""
    x, y, z = P.T; top = h * (1 - .30 * (np.abs(x) / w * 2) ** 2.4) + teeth * 2.4 * value3(np.stack([x, x * 0, z * .3], 1), 23, seed + 2, 4) + 5 * value3(np.stack([x, x * 0, x * 0], 1), 11, seed, 3) + .22 * x * (1 if seed % 2 else -1)
    k = np.clip(y / h, 0, 1); th = (t0 + (t1 - t0) * k ** .8) / 2; side = np.abs(x) - (w / 2) * (1 - .16 * k)
    return smax(smax(np.abs(z - lean * y) - th, y - top, 3), side, 5)
def hole(P, cx, cy, rx, ry, flare=.10):
    x, y, z = P.T; g = 1 + flare * np.abs(z) / 6; a = np.where(y < cy, .55, 1.)      # wide at the foot, arched above
    return (np.sqrt(((x - cx) / (rx * g)) ** 2 + ((y - cy) / (ry * g) * a) ** 2) - 1) * min(rx, ry) * .9
def lintel(P, cx, cy, rx, ry, r):
    """A guaranteed band of sound rock around an opening, so frost cannot cut the arch."""
    x, y, z = P.T; a = np.arctan2(np.maximum(y - cy, -ry * .8) / ry, (x - cx) / rx); e = np.sqrt(((x - cx) - rx * np.cos(a)) ** 2 + ((y - cy) - ry * np.sin(a)) ** 2 + (z * .8) ** 2); return (e - r * (1 + .30 * value3(P, 9, 77, 2))) * .8
def wind(d, P, seed, rough=1.0):
    """Sandstone: level beds, hard ones standing out, everything else blown round."""
    y = P[:, 1] + 1.1 * value3(P, 21, seed + 30, 2); Y = np.stack([y, y * 0 + seed, y * 0], 1).astype(np.float32); bed = value3(Y, 4.6, seed + 31, 1) + .8 * value3(Y, 1.7, seed + 32, 2) + .35 * value3(Y, .7, seed + 33, 1)
    crack, step = joints(P, 9.5, 11.0, seed + 5); d = d + rough * (1.5 * value3(P, 15, seed + 34, 2) + .75 * bed + .7 * step + .45 * (1 - ss(0, .35, crack)))
    return d + rough * (.35 * value3(P, 3.1, seed + 35, 2) + .10 * value3(P, 1.0, seed + 36, 1))
def bow(P, rx, ry, thick, foot, z_lean=0.):
    """A free-standing arch: a bent bar that thickens towards its feet."""
    x, y, z = P.T; z = z - z_lean * np.maximum(y, 0); a = np.arctan2(np.maximum(y, 0) / ry, x / rx)
    for _ in range(3): c, q = np.cos(a), np.sin(a); a = np.clip(a + ((x - rx * c) * -rx * q + (y - ry * q) * ry * c) / (rx * rx * q * q + ry * ry * c * c + 1e-3) * .7, 0, np.pi)
    k = 1 - np.sin(a); return np.sqrt((x - rx * np.cos(a)) ** 2 + (np.minimum(y - ry * np.sin(a), np.where(y < 0, 0, 1e9))) ** 2 + (z * 1.15) ** 2) - (thick + (foot - thick) * k ** 1.5)
def post(P, prof, x0=0., z0=0., wob=.0, seed=1):
    """A column with the outline (height, radius)."""
    x, y, z = P.T; h = np.array(prof, float); q = value3(np.stack([y, y * 0 + seed, y * 0], 1).astype(np.float32), 9, seed + 70, 2) * wob
    r = np.interp(y, h[:, 0], h[:, 1]); return np.maximum((np.sqrt((x - x0 - q) ** 2 + (z - z0 + q * .6) ** 2) - r) * .8, y - h[-1, 0])
def cap(P, x0, y0, z0, r, h, seed, k=4.0):
    """A block of harder rock left on top: flat, squarish and worn."""
    x, y, z = (P - np.array([x0, y0, z0], np.float32)).T; w = 1 + .30 * value3(P, r * 1.5, seed + 80, 2); y = y + .12 * x
    return ((np.abs(x) / r) ** k + (np.abs(z) / (r * .84)) ** k + (np.abs(y) / h) ** 2.6 + 1e-6) ** (1 / k) * r * w * .8 - r * .8
def turned(P, c, yaw, lx=0., lz=0.):
    """The same points seen from a block that stands at c, turned and leaning."""
    x, y, z = (P - np.array(c, np.float32)).T; a, b = np.cos(yaw), np.sin(yaw); x, z = a * x - b * z, b * x + a * z; return x - lx * y, y, z - lz * y
def block(P, c, half, yaw=0., lx=0., lz=0., k=2.2):
    x, y, z = turned(P, c, yaw, lx, lz); return smax(smax(np.abs(x) - half[0], np.abs(z) - half[2], k), np.abs(y) - half[1], k)
def thaw(d, P, seed, rough=1.0):
    """Ice: clean breaks, soft edges, layers of old snow and the dimples the wind leaves."""
    y = P[:, 1] + 2.2 * value3(P, 24, seed + 20, 2); bed = value3(np.stack([y, y * 0 + seed, y * 0], 1).astype(np.float32), 2.6, seed + 21, 2); crack, step = joints(P + 3 * np.stack([value3(P, 18, seed + 22 + i, 2) for i in range(3)], 1), 10.5, 13.0, seed + 5)
    return d + rough * (1.7 * value3(P, 17, seed + 25, 2) + .34 * bed + (1.0 * step + .5 * (1 - ss(0, .5, crack))) * rough ** 3 + .55 * np.abs(value3(P, 3.4, seed + 26, 1)) + .16 * np.abs(value3(P, 1.3, seed + 27, 1)))
def drapery(P, seed=3):
    """A waterfall that froze: pillars grown together, some of them down to the ground, some not."""
    x, y, z = P.T; r = np.random.default_rng(seed); d = smax(np.abs(z + 7 - .06 * (y - 20)) - 4.5, y - 55 - 3 * value3(np.stack([x, x * 0, x * 0], 1).astype(np.float32), 12, 9, 2), 3); d = smax(d, np.abs(x) - 25 + .10 * np.maximum(y, 0), 5)
    for i in range(15):
        a = -23 + 3.3 * i + r.normal(0, .8); f = 1 - (a / 27) ** 2; hi = 54 * f ** .35; lo = r.uniform(8, 30) if r.random() < .42 else -12; w = r.uniform(1.7, 3.4); q = np.clip((y - lo) / max(hi - lo, 1), 0, 1); R = w * (.25 + .75 * q ** .5) if lo > 0 else w * (1 + 1.1 * np.exp(-(np.maximum(y, 0) / 7)))
        e = np.sqrt((x - a - .6 * np.sin(y / 9 + i)) ** 2 + (z + 1.5 - r.uniform(0, 2.4) - 2.2 * (1 - np.clip(y / hi, 0, 1))) ** 2) - R; d = smin(d, smax(e, np.maximum(y - hi, lo - y), 1.5), 1.6)
    return smin(d, (np.sqrt((x / 22) ** 2 + (np.minimum(y, 0) / 8) ** 2 + (np.maximum(y, 0) / 7) ** 2 + ((z + 1) / 9) ** 2) - 1) * 6, 3)
def spike(P, x0, z0, h, r, lx=0., lz=0., seed=1, sides=6):
    """A tower of ice with flat sides that runs out to a point, leaning."""
    x, y, z = P.T; u, v = x - x0 - lx * np.maximum(y, 0), z - z0 - lz * np.maximum(y, 0); a = np.arctan2(v, u) + seed; k = 2 * np.pi / sides; R = np.sqrt(u * u + v * v) * (.55 + .45 * np.cos((a % k) - k / 2) / np.cos(0)); t = np.clip(y / h, -.4, 1)
    return np.maximum((R - r * (1 - np.maximum(t, 0)) ** .72 * (1 + .10 * np.sin(y / 7. + seed)) - r * .35 * np.maximum(-t, 0)) * .85, y - h)
def pointed(P, cx, w, h, foot=-2., flare=.04):
    """A gothic opening: straight below, two arcs meeting in a point above."""
    x, y, z = P.T; g = 1 + flare * np.abs(z) / 8; u = np.abs(x - cx); spring = h * .42; R = (w * w + (h - spring) ** 2) / (2 * w); arc = np.sqrt((u + R - w) ** 2 + np.maximum(y - spring, 0) ** 2) - R; return np.maximum(np.where(y < spring, u - w, arc) - (g - 1) * w, foot - y)
def cathedral(P):
    """A wall of ice the size of a church front: one great door, two side doors, towers between them."""
    P = (P + np.stack([value3(P, 23, 81 + i, 2) for i in range(3)], 1) * np.array([4.2, 3.0, 2.4], np.float32)).astype(np.float32); x, y, z = P.T; top = 74 + 9 * value3(np.stack([x, x * 0, x * 0], 1).astype(np.float32), 26, 5, 3) - .26 * np.abs(x); d = smax(np.abs(z - .02 * y) - (12.5 - .075 * np.maximum(y, 0)), y - top, 4); d = smax(d, np.abs(x) - 64 + .10 * np.maximum(y, 0), 5)
    for i, (a, h, r) in enumerate(((-27.5, 112, 9.5), (27.5, 104, 9.5), (-58, 78, 9), (58, 86, 9), (0, 96, 6.5))):
        if a: d = smin(d, spike(P, a, 1.5 * (-1) ** i, h, r, .02 * (-1) ** i, .02, i + 1), 4)
        else: d = smin(d, smax(spike(P, a, 0, h, r + 3, 0, .02, 9), 62 - y, 3), 4)
    # Flutes of old meltwater down the front.
    d = d + 1.1 * np.abs(value3(np.stack([x, y * .12, z], 1).astype(np.float32), 5.2, 31, 2)); d = smax(d, -pointed(P, 0, 17, 56), 3); d = smax(d, -pointed(P, -43, 8.6, 33), 2.4); return smax(d, -pointed(P, 43, 9.4, 37), 2.4)
def breaker(P):
    """A wave that froze as it broke. The barrel under the lip runs right through, open on one side."""
    x, y, z = P.T; s = np.clip(z / 58, -1, 1); q = 1 - .30 * s ** 2; r = 17.5 * (1 + .10 * np.sin(z / 17.)); cy = 15.5; u, v = x, y - cy
    outer = np.sqrt((u + 6) ** 2 + (v / 1.02) ** 2) - (r + 15 * q + 2.5 * value3(P, 24, 61, 2)); back = smax(smax(x + 8, y - (cy + 24) * q - .74 * (x + 14), 6), -70 - x, 6); d = smin(outer, back, 7)
    tube = np.sqrt((u * .96) ** 2 + (v * (1 + .22 * (v < 0))) ** 2) - r; d = smax(d, -tube, 2.2); lip = 7.5 + 4.5 * np.sin(z / 9.5) + 3.5 * value3(P, 8, 62, 2); mouth = smax(-(u - 3 - .30 * np.maximum(v, 0)), v - lip * .9 - 3.0 * (1 - q) * 6, 5); d = smax(d, -mouth, 2.5)
    # Icicles all along the lip.
    for i in range(24):
        a = -52 + 4.5 * i; h = 3.5 + 6 * ((i * 7919) % 13) / 13.; e = np.sqrt((x - 15.5 + .02 * i) ** 2 + (z - a) ** 2); d = smin(d, smax(e - 1.5 * np.clip((y - (cy + 11 - h)) / h, 0, 1), y - cy - 13, .8), .9)
    return smax(d, np.abs(z) - 60 - 3 * value3(P, 14, 63, 2), 5) + .55 * np.abs(value3(np.stack([x * .35, y * .35, z], 1).astype(np.float32), 5.5, 64, 2))
def lattice(P):
    """A sheet of ice the sun has eaten full of holes."""
    x, y, z = P.T; z = z - 7 * np.sin(x / 34); Q = np.stack([x, y, z], 1).astype(np.float32); top = 62 + 12 * value3(np.stack([x, x * 0, x * 0], 1).astype(np.float32), 38, 71, 3) - .002 * x * x; d = smax(smax(np.abs(z) - (10.5 - .085 * np.maximum(y, 0)), y - top, 5), np.abs(x) - 90 + .12 * np.maximum(y, 0), 6)
    for cx, cy, rx, ry in ((-58, 19, 13.4, 15.5), (-24, 36, 9.5, 10), (10, 18, 15, 16.5), (44, 38, 8.2, 9), (66, 15, 9.4, 11.5), (-6, 50, 4.2, 4.6), (-38, 10, 4, 5)): d = smax(d, -hole(Q, cx, cy, rx, ry, .06), 2.6)
    return d
def sail(P):
    """A blade of blue ice, bent by the wind."""
    x, y, z = P.T; t = np.clip(y / 84, -.2, 1); w = 27 * (1 - np.maximum(t, 0)) ** .62; z = z - .011 * (x + 10) ** 2 + 6 * np.maximum(t, 0) ** 2; return smax(smax(np.abs(z) - (5.8 - 4.2 * np.maximum(t, 0)), np.abs(x - 9 * np.maximum(t, 0) ** 1.4) - w, 2), y - 82, 2)
CORE = dict(cathedral=(0, 24, 20.4, 33.5, 3.4), wave=(0, 15.5, 0, 0, 0), lattice=(10, 18, 18, 19.5, 3.2), icearch=(0, 0, 24, 27, 3.8), icering=(0, 17, 14.6, 14.6, 3.2), needle=(0, 33, 7.6, 12.0, 2.9), keyhole=(1, 20, 8.8, 23.6, 3.4), honeycomb=(-34, 15, 15.2, 15.2, 3.6), tunnel=(0, 13, 13.8, 15.0, 3.4), rainbow=(0, 0, 44, 50, 4.4), seaarch=(9, 13, 13.2, 16.4, 3.6), delicate=(0, 0, 9.6, 20.5, 1.7), window=(-3, 17, 16.6, 13.6, 3.6), grand=(1, 14, 18.6, 23.4, 3.6), mid=(2.5, 9, 11.6, 14.6, 2.7), eye=(-2, 8.4, 7.9, 9.3, 2.2), gate=(0, 12, 15.4, 19.6, 3.4), twin=(-17.5, 11.5, 14.4, 18.4, 3.2))
CORE2 = dict(twin=(17, 8.6, 9.6, 12.6, 2.6), honeycomb=(25, 18, 12.0, 11.4, 3.0))
def buttress(P, x0, r, h, z0=0):
    x, y, z = P.T; return (np.sqrt((x - x0) ** 2 + (z - z0) ** 2) - r * np.clip(1.15 - y / h, .05, 1.8)) * .85
def keel(P, d, w, deep):
    """Round off everything below the ground line, so a bluff on a wall has no flat sole."""
    x, y, z = P.T; e = (np.sqrt((x / w) ** 2 + (np.minimum(y - 1, 0) / deep) ** 2 + (z / 7.0) ** 2) - 1) * min(w, deep, 7) * .8
    return smax(d, e - 1.1 * np.maximum(y - 1, 0), 2.5)            # lets go gradually, or it leaves a flat step
SHAPES = dict(
    grand=((-46, 46), (-14, 52), (-17, 17), .42, lambda P: smax(smin(smin(slab(P, 74, 44, 15, 6, .03, 5, 1), buttress(P, -30, 11, 26, 3), 5), buttress(P, 31, 10, 22, -3), 5), -hole(P, 1, 14, 14.5, 18), 3)),
    # Two windows side by side: a wide one and a dare.
    twin=((-52, 52), (-14, 46), (-16, 16), .43, lambda P: smax(smax(smin(smin(smin(slab(P, 86, 36, 13, 6, -.04, 6, 10), buttress(P, -36, 10, 25, 2), 5), buttress(P, 1.5, 9, 30, -1.5), 5), buttress(P, 34, 11, 34, 3), 5), -hole(P, -17.5, 11.5, 10.6, 14), 3), -hole(P, 17, 8.6, 6.6, 9.4), 2.4)),
    mid=((-32, 32), (-12, 36), (-14, 14), .34, lambda P: smax(smin(slab(P, 48, 29, 12, 5, -.05, 4, 2), buttress(P, -20, 8, 17, 2), 4), -hole(P, 2.5, 9, 8.6, 11), 2.2)),
    eye=((-24, 24), (-10, 27), (-12, 12), .28, lambda P: smax(smin(slab(P, 34, 21, 10.5, 5, .06, 3, 3), buttress(P, 13, 7, 14, 2), 4), -hole(P, -2, 8.4, 5.4, 6.2, .14), 1.6)),
    gate=((-42, 42), (-16, 44), (-16, 16), .40, lambda P: smax(smin(smin(slab(P, 62, 37, 14, 7, 0, 6, 4), buttress(P, -24, 10, 24, 2), 5), buttress(P, 25, 11, 27, -2), 5), -hole(P, 0, 12, 11.5, 15), 3)),
    bridge=((-52, 52), (-44, 14), (-17, 17), .42, lambda P: (lambda x, y, z: smax(smax(np.abs(z + 2 * np.sin(x / 19)) - (8.5 + 3.5 * (np.abs(x) / 46) ** 2), y - (3.5 + 2.5 * value3(P, 17, 5, 2)), 3), -(np.sqrt((x / 31) ** 2 + (np.minimum(y + 44, 60) / 37.5) ** 2) - 1) * 26, 4))(*P.T)),
    spire=((-15, 15), (-12, 48), (-15, 15), .32, lambda P: smin(smin(buttress(P - np.array([.0, 0, 0], np.float32), 0, 8.6, 47), buttress(P, 5.5, 5.6, 30, 3.5), 2.5), buttress(P, -5, 5.2, 22, -3.5), 2.5)),
    # Bluffs that break through steep slopes.
    crag=((-15, 15), (-11, 16), (-10, 10), .27, lambda P: keel(P, smin(slab(P, 19, 10.5, 11, 6, .10, 3, 7), buttress(P, -4, 5.4, 12.5, 1.5), 3), 11.5, 8)),
    ledge=((-20, 20), (-9, 14), (-10, 10), .29, lambda P: keel(P, smin(slab(P, 30, 6.2, 12, 7.5, .20, 2, 8), buttress(P, 7, 4.8, 8.5, 1), 3), 17, 6.5)),
    face=((-14, 14), (-13, 25), (-10, 10), .30, lambda P: keel(P, smin(slab(P, 17, 18.5, 11, 6.5, .06, 4, 9), buttress(P, 3.5, 5.4, 21.5, -1), 3), 10.5, 10)),
    # Red Rim, worn by wind instead of frost.
    delicate=((-19, 19), (-10, 27), (-11, 11), .30, lambda P: smin(smin(bow(P, 9.6, 20.5, 2.5, 4.6, .04), post(P, [(-12, 7.5), (0, 5.4), (4, 3.2), (8, .1), (9, .0)], -10.2, 0), 2.5), post(P, [(-12, 7.0), (0, 5.0), (3, 3.0), (6, .1), (7, .0)], 10.0, .5), 2.5)),
    window=((-58, 58), (-14, 50), (-19, 19), .46, lambda P: smax(smin(smin(slab(P, 98, 43, 19, 9, .02, 1.2, 8), buttress(P, -38, 13, 34, 2), 7), buttress(P, 36, 14, 30, -2), 7), -hole(P, -3, 16.0, 14.8, 12.5, .05), 4)),
    hoodoo=((-10, 10), (-9, 30), (-10, 10), .26, lambda P: smin(post(P, [(-9, 8.5), (0, 6.2), (4, 4.9), (5, 4.3), (10, 3.7), (11, 3.1), (16, 2.8), (19, 2.2), (21.4, 1.9), (22, 1.9)], 0, 0, .9, 3), cap(P, .3, 23.8, 0, 4.6, 2.5, 4), .8)),
    trio=((-19, 19), (-9, 29), (-12, 12), .30, lambda P: smin(smin(smin(smin(post(P, [(-9, 8), (0, 6), (6, 3.8), (13, 2.8), (17.5, 2.0), (18.2, 2.0)], -7.5, -1, .8, 4), cap(P, -7.2, 20.2, -1, 4.2, 2.4, 5), .8), smin(post(P, [(-9, 7), (0, 5), (5, 3.4), (10, 2.4), (12.4, 2.1), (12.8, 2.1)], 3.4, 2.5, .7, 5), cap(P, 3.4, 14.5, 2.5, 3.7, 2.1, 6), .8), 2), smin(post(P, [(-9, 6.5), (0, 4.6), (4, 3.1), (7.4, 2.2), (8.6, 2.0), (9, 2.0)], 12, -1.5, .6, 6), cap(P, 12, 10.6, -1.5, 3.3, 2.0, 7), .8), 2), np.maximum(np.sqrt((P[:, 0] / 17) ** 2 + (P[:, 2] / 9.5) ** 2 + (np.minimum(P[:, 1] + 3, 0) / 9) ** 2 + (np.maximum(P[:, 1] + 3, 0) / 5) ** 2) - 1, -9) * 5, 2.5)),
    balanced=((-14, 14), (-10, 34), (-13, 13), .30, lambda P: smin(post(P, [(-10, 12), (0, 9.2), (4, 7.2), (5, 6.2), (10, 4.8), (11, 4.2), (16, 3.1), (18.4, 2.4), (19.6, 2.2)], 0, 0, .6, 7), cap(P, .8, 25.2, 0, 8.2, 6.4, 8, 3.2), .9)),
    blade=((-40, 40), (-12, 36), (-10, 10), .36, lambda P: slab(P, 66, 30, 11, 5.5, .02, 2.2, 12)),
    # A pillar as high as a church tower, one with an eye in it, and walls with a slot, with five holes, with a tunnel.
    tower=((-27, 27), (-22, 114), (-25, 25), .66, lambda P: smin(smin(post(P, [(-22, 21), (0, 17), (16, 14.2), (18, 12.8), (44, 12.4), (46, 10.8), (76, 10.2), (79, 8.6), (99, 7.6), (106, 5), (109, .6)], 0, 0, 2.4, 14), post(P, [(-22, 16), (0, 12), (30, 9), (33, 7.4), (58, 6), (63, 3), (65, .4)], 9, 4, 1.8, 15), 3), post(P, [(-22, 15), (0, 11), (20, 8.4), (23, 6.6), (37, 5), (42, 2), (43, .3)], -9, -5, 1.6, 16), 3)),
    needle=((-22, 22), (-16, 82), (-20, 20), .46, lambda P: smax(post(P, [(-16, 18), (0, 14), (14, 11.8), (30, 12.2), (45, 11), (48, 9), (62, 6.4), (74, 3), (78, .5)], 0, 0, 1.0, 17), -hole(P, 0, 33, 5.6, 10, .03), 2)),
    keyhole=((-38, 38), (-16, 64), (-17, 17), .46, lambda P: smax(smin(smin(slab(P, 60, 58, 17, 8, .02, 2, 14), buttress(P, -21, 11, 46, 2), 6), buttress(P, 22, 10, 40, -2), 6), -hole(P, 1, 20, 7.0, 21, .05), 3)),
    honeycomb=((-72, 72), (-14, 56), (-18, 18), .52, lambda P: smax(smax(smax(smax(smin(smin(slab(P, 128, 49, 18, 9, .02, 1.6, 18), buttress(P, -54, 12, 34, 1), 7), buttress(P, 10, 11, 42, -2), 7), -hole(P, -34, 15, 13, 13, .05), 4), -hole(P, 25, 18, 10, 9.2, .05), 3), -hole(P, 49, 10, 5.4, 7, .06), 2), -hole(P, -6, 32, 4.6, 5.0, .06), 2)),
    tunnel=((-39, 39), (-18, 50), (-34, 34), .52, lambda P: smax((lambda x, y, z: smax(smax(np.abs(x) - 31 + .16 * np.maximum(y, 0) - 3 * value3(P, 26, 91, 2), np.abs(z) - 27 + .14 * np.maximum(y, 0) - 3 * value3(P, 24, 92, 2), 9), y - 41 - 5 * value3(P, 30, 93, 2), 7))(*P.T), -hole(P, 0, 13, 12, 13, .012), 3)),
    rainbow=((-64, 64), (-18, 64), (-17, 17), .56, lambda P: smin(smin(bow(P, 44, 50, 5.4, 12, .02), post(P, [(-18, 20), (0, 15), (8, 11), (16, 5), (22, .3)], -46, 0, .6, 19), 5), post(P, [(-18, 20), (0, 14), (7, 10), (13, 5), (18, .3)], 46, 1, .6, 20), 5)),
    seaarch=((-42, 42), (-20, 47), (-19, 19), .48, lambda P: smax(smin(slab(P, 66, 40, 23, 13, .03, 2, 15), buttress(P, -24, 14, 32, 1), 6), -hole(P, 9, 13, 11, 14, .04), 3)),
    fin=((-26, 26), (-12, 30), (-11, 11), .32, lambda P: smin(slab(P, 40, 22, 9, 2.4, .16, 6, 6), buttress(P, -11, 6, 15, 1), 4)),
)
SHAPES |= dict(
    # The glacier's own: blocks where it breaks, arches and rings the sun has eaten out, frozen falls.
    serac=((-17, 17), (-13, 40), (-15, 15), .34, lambda P: smin(smin(block(P, (0, 9, 0), (7.5, 24, 6.8), .3, .12, -.07), block(P, (8, 1, 4), (5.5, 13, 5.5), -.5, -.16, .1), 1.2), block(P, (-8.5, -2, -2), (4.5, 11, 6.5), .9, .10, .12), 1.2)),
    seracs=((-43, 43), (-13, 36), (-19, 19), .44, lambda P: smin(smin(smin(smin(smin(block(P, (-31, 4, 1), (7.5, 17, 8), .25, .14, .05), block(P, (-15, 6, -4), (6.5, 22, 7), -.35, -.10, .12), 1.1), block(P, (0, 2, 4), (7, 15, 7.5), .7, .13, -.12), 1.1), block(P, (14, 7, -2), (6.4, 25, 7), .15, .05, .10), 1.1), block(P, (28, 1, 3), (8, 14, 8), -.6, -.15, -.05), 1.1), block(P, (-2, -9, 0), (38, 6, 12), .04), 2.5)),
    icearch=((-42, 42), (-15, 42), (-16, 16), .44, lambda P: smin(smin(bow(P, 24, 27, 5.2, 10.5, .03), post(P, [(-15, 16), (0, 12), (8, 8), (15, 4), (20, .3)], -26, 0, .4, 21), 4), post(P, [(-15, 15), (0, 11), (6, 7.6), (12, 4), (16, .3)], 26, 1, .4, 22), 4)),
    icering=((-31, 31), (-14, 46), (-14, 14), .38, lambda P: (lambda x, y, z: smax(smin(smax(np.abs(z - .05 * y) - (7.6 - .09 * np.maximum(y, 0)), np.sqrt((x / 1.06) ** 2 + (y - 17) ** 2) - 23, 4), smax(np.abs(z) - 9.5, np.abs(x) - 24 + .9 * np.maximum(y, 0), 4), 4), -hole(P, 0, 17, 11.8, 11.8, .10), 2.5))(*P.T)),
    curtain=((-31, 31), (-12, 64), (-15, 13), .40, lambda P: drapery(P)),
)
SHAPES |= dict(
    cathedral=((-76, 76), (-16, 122), (-22, 22), .74, cathedral), wave=((-78, 40), (-14, 62), (-66, 66), .74, breaker), lattice=((-102, 102), (-15, 82), (-26, 26), .74, lattice), sail=((-36, 40), (-14, 86), (-16, 30), .56, sail),
    spikes=((-44, 44), (-18, 128), (-34, 34), .72, lambda P: smin(smin(smin(smin(smin(spike(P, 0, 0, 118, 15, .04, -.03, 1), spike(P, -19, 9, 82, 11, -.07, .05, 2), 2), spike(P, 18, -7, 94, 11.5, .06, .03, 3), 2), spike(P, 8, 16, 58, 8.5, .05, .10, 4), 2), spike(P, -10, -15, 66, 9, -.05, -.09, 5), 2), spike(P, 31, 8, 44, 8, .12, .02, 6), 2)),
)
ICES = ('serac', 'seracs', 'icearch', 'icering', 'curtain', 'cathedral', 'wave', 'lattice', 'sail', 'spikes')
RED = ('delicate', 'window', 'hoodoo', 'trio', 'balanced', 'blade', 'tower', 'needle', 'keyhole', 'honeycomb', 'tunnel', 'rainbow', 'seaarch')
def sculpt(name):
    from skimage.measure import marching_cubes; from scipy.ndimage import gaussian_filter
    bx, by, bz, v, fn = SHAPES[name]; ax = [np.arange(a, b + v, v, dtype=np.float32) for a, b in (bx, by, bz)]; sh = tuple(len(a) for a in ax)
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); seed = 11 + ([n for n in SHAPES if n not in RED + ICES] + list(RED + ICES)).index(name) * 17
    d = np.concatenate([(thaw if name in ICES else wind if name in RED else weather)(fn(p).astype(np.float32), p, seed, dict(eye=.8, delicate=.62, hoodoo=.55, trio=.5, balanced=.7, cathedral=.62, wave=.62, lattice=.66, sail=.6, spikes=.6).get(name, 1.0)) for p in np.array_split(P, max(1, len(P) // 700000))]).reshape(sh)
    if name in ('crag', 'ledge', 'face'): d[:, :2] = np.maximum(d[:, :2], .3)
    # Rock that would run past the block it is cut from rounds off just inside, never flat.
    X, Y, Z = (np.abs(q) for q in np.meshgrid(*ax, indexing='ij')); wall = np.minimum(bz[1] - Z, by[1] - np.meshgrid(*ax, indexing='ij')[1])
    if name != 'bridge': wall = np.minimum(wall, bx[1] - X)
    ripple = value3(P, 6.5, seed + 90, 3).reshape(sh); d = smax(d, (1.5 + 1.1 * ripple - wall).astype(np.float32), 1.8)
    if name in CORE and CORE[name][2]:
        x0, y0, rx, ry, r = CORE[name]; c = np.concatenate([lintel(p, *CORE[name]) for p in np.array_split(P, max(1, len(P) // 700000))]).reshape(sh); Y = P[:, 1].reshape(sh)
        c = np.minimum(c, np.concatenate([lintel(p, *CORE2[name]) for p in np.array_split(P, max(1, len(P) // 700000))]).reshape(sh)) if name in CORE2 else c
        c = np.where(Y > y0 - 1, c + .9 * (d - gaussian_filter(d, 1.6 / v)), 9.); d = np.minimum(d, c)
    # Frost takes thin chimneys. Keep only the piece that stands on the ground.
    from scipy.ndimage import label
    thin = gaussian_filter(np.clip(d, -2, 2), 1.5 / v); d = np.where(thin > .35, np.maximum(d, thin * .6), d)
    d = np.maximum(d, gaussian_filter(np.clip(d, -1.2, 1.2), 1.1 * .42 / v * 1.0) - .16)
    lab, m = label(d < 0); 
    if m > 1: big = np.bincount(lab.ravel())[1:].argmax() + 1; d = np.where((d < 0) & (lab != big), .3, d)
    d[:, 0] = np.maximum(d[:, 0], .2); d[0] = d[-1] = .5; d[:, -1] = .5; d[:, :, 0] = d[:, :, -1] = .5
    V, F, _, _ = marching_cubes(d, 0); G = [gaussian_filter(g, .7) for g in np.gradient(gaussian_filter(d, .6))]
    from scipy.ndimage import map_coordinates as mc
    np.savez_compressed('/tmp/fr/stone_%s.npz' % name, V=V * v + [a[0] for a in ax], F=F[:, ::-1], d=d.astype(np.float16), o=[a[0] for a in ax], v=v); print(name, sh, len(F), flush=True)
def decimate(V, F, target):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); m = bpy.data.meshes.new('m'); m.from_pydata(V.tolist(), [], F.tolist()); o = bpy.data.objects.new('o', m); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    k = o.modifiers.new('d', 'DECIMATE'); k.ratio = min(1, target / len(F)); k.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    a = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', a); t = np.empty(len(e.loop_triangles) * 3, np.int32); e.loop_triangles.foreach_get('vertices', t); return a.reshape(-1, 3), t.reshape(-1, 3)
def vertex_normals(V, F):
    n = np.zeros_like(V); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for i in range(3): np.add.at(n, F[:, i], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
SCANS = [  # name, file, part, front faces +Z, triangles per level
    ('b0', 'rock_moss_set_01', 'rock01', 0, (1500, 320, 80)), ('b1', 'rock_moss_set_01', 'rock02', 0, (1500, 320, 80)), ('b2', 'rock_moss_set_01', 'rock04', 0, (1500, 320, 80)), ('b3', 'rock_moss_set_01', 'rock06', 0, (1500, 320, 80)),
    ('b4', 'boulder_01', '', 0, (2200, 420, 90)), ('b5', 'namaqualand_boulder_04', '', 0, (2200, 420, 90)),
]
def scan(file, part):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glob.glob('/tmp/as/a/%s/1k/*.gltf' % file)[0])
    o = [o for o in bpy.context.scene.objects if o.type == 'MESH' and part in o.name][0]; m = o.data; m.calc_loop_triangles()
    a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', a); a = a.reshape(-1, 3); t = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('vertices', t); t = t.reshape(-1, 3)
    _, w, i = np.unique(np.round(a * 1e4).astype(np.int64), axis=0, return_index=True, return_inverse=True); V, F = a[w], i.reshape(-1)[t]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    # Trim the ragged rim of open scans, where photogrammetry smears.
    for _ in range(9 if part == '' and file != 'boulder_01' and 'boulder' not in file else 0):
        e = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); rim = np.zeros(len(V), bool); rim[u[c == 1].ravel()] = True; F = F[~rim[F].any(1)]
    L = np.linalg.norm(V[F[:, 0]] - V[F[:, 1]], axis=1) + np.linalg.norm(V[F[:, 1]] - V[F[:, 2]], axis=1); F = F[L < np.median(L) * 9]
    keep = np.unique(F); m2 = np.full(len(V), -1); m2[keep] = np.arange(len(keep)); V, F = V[keep], m2[F]
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]])), shape=(len(V),) * 2), directed=False); big = np.bincount(lab).argmax(); F = F[lab[F[:, 0]] == big]; keep = np.unique(F); m2 = np.full(len(V), -1); m2[keep] = np.arange(len(keep)); V, F = V[keep], m2[F]
    return np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1), F
def pack():
    from scipy.spatial import cKDTree; from scipy.ndimage import map_coordinates as mc
    H = np.load('/tmp/mt/stage2.npz')['h']; cell = SPAN / N
    def ground(x, z):
        u, v = (x - X0) / cell - .5, (z - Z0) / cell - .5; i, j = int(u), int(v); u -= i; v -= j; return float((H[j, i] * (1 - u) + H[j, i + 1] * u) * (1 - v) + (H[j + 1, i] * (1 - u) + H[j + 1, i + 1] * u) * v)
    blob, meta, at = [], [], 0
    def add(name, V, F, nor, ao, levels, volume=None, front=0):
        nonlocal at
        half = np.abs(V).max(0) * 1.001; lods = []; tree = cKDTree(V)
        for t in levels:
            v, f = decimate(V, F, t); _, k = tree.query(v); n, a = nor[k], ao[k]; q = np.zeros(len(v), dtype=[('p', '<i2', 4), ('n', 'i1', 4)]); q['p'][:, :3] = np.round(np.clip(v / half, -1, 1) * 32767); q['n'][:, :3] = np.round(n * 127); q['n'][:, 3] = np.round(np.clip(a, 0, 1) * 127)
            ib = f.astype('<u2').tobytes(); ib += b'\0' * (-len(ib) % 4); vb = q.tobytes(); lods.append(dict(v=at, nv=len(v), i=at + len(vb), ni=len(f) * 3)); blob.extend([vb, ib]); at += len(vb) + len(ib)
        e = dict(name=name, half=[round(float(x), 4) for x in half], lods=lods)
        if volume is not None: d, o, s = volume; b = d.astype(np.int8).tobytes(); b += b'\0' * (-len(b) % 4); e['volume'] = dict(at=at, size=list(d.shape), origin=[float(x) for x in o], step=float(s)); blob.append(b); at += len(b)
        meta.append(e); print(name, [(l['nv'], l['ni'] // 3) for l in lods], flush=True)
    for name in SHAPES:
        q = np.load('/tmp/fr/stone_%s.npz' % name); V, F, d, o, s = q['V'].astype(np.float32), q['F'], q['d'].astype(np.float32), q['o'], float(q['v']); nor = vertex_normals(V, F)
        side = lambda k: mc(d, ((V + nor * k - o) / s).T, order=1, mode='nearest').mean()
        if side(.6) < side(-.6): F = F[:, ::-1].copy(); nor = -nor
        ao = np.zeros(len(V))
        for t in (.6, 1.4, 3.2, 6.5): p = ((V + nor * t) - o) / s; ao += np.clip(mc(d, p.T, order=1, mode='nearest') / t + .12, 0, 1)
        k = max(1, int(round(.95 / s))); lo = d[::k, ::k, ::k]; vol = np.clip(np.round(lo * 40), -127, 127)
        tris = dict(grand=54000, twin=54000, mid=38000, eye=30000, gate=46000, bridge=40000, spire=13000, fin=13000, crag=9000, ledge=9000, face=10000, delicate=20000, window=44000, hoodoo=10000, trio=16000, balanced=11000, blade=20000, tower=13000, needle=14000, keyhole=26000, honeycomb=44000, tunnel=30000, rainbow=24000, seaarch=24000, serac=12000, seracs=26000, icearch=20000, icering=20000, curtain=26000, cathedral=52000, wave=52000, lattice=48000, sail=12000, spikes=26000)[name]; add(name, V, F, nor, .30 + .70 * ao / 4, (tris, tris // 7, tris // 40), (vol, o, s * k))
    for name, file, part, front, lv in SCANS:
        V, F = scan(file, part); c = np.array([(V[:, 0].min() + V[:, 0].max()) / 2, V[:, 1].min(), V[:, 2].min() if front else (V[:, 2].min() + V[:, 2].max()) / 2]); V = V - c; nor = vertex_normals(V, F)
        # A height field from the front, or from above, is enough to touch.
        g = 28; ax = (0, 1, 2) if front else (0, 2, 1); hi, lo = np.full((g, g), -9.), np.full((g, g), 9.); a0, a1 = V[:, ax[0]], V[:, ax[1]]; i = np.clip(((a0 - a0.min()) / np.ptp(a0) * g).astype(int), 0, g - 1); j = np.clip(((a1 - a1.min()) / np.ptp(a1) * g).astype(int), 0, g - 1); np.maximum.at(hi, (j, i), V[:, ax[2]])
        big = np.abs(V[:, ax[2]]).max(); add(name, V, F, nor, np.ones(len(V)), lv); meta[-1].update(front=front, relief=[int(x) for x in np.clip(np.round(hi.ravel() / big * 100), -99, 100)], low=[float(a0.min()), float(a1.min())], span=[float(np.ptp(a0)), float(np.ptp(a1))], deep=float(big))
    # --- where everything stands ---
    from shape import curve
    L, G, R = curve(curves['line']), curve(curves['gully']), curve(curves['ridge']); out = []
    def along(c, t, side): i = int(np.clip(t, 0, .999) * (len(c) - 1)); d = c[min(i + 6, len(c) - 1), :2] - c[max(i - 6, 0), :2]; d /= np.linalg.norm(d); return c[i, 0] - d[1] * side, c[i, 1] + d[0] * side, np.arctan2(d[0], d[1])
    def stand(name, x, z, yaw, sc, sink, level=None):
        sink = dict(spikes=15, sail=11, serac=8, seracs=9, cathedral=8, lattice=8).get(name, sink)
        half = next(m for m in meta if m['name'] == name)['half']; c, s = np.cos(yaw), np.sin(yaw); w = half[0] * sc * .55; hs = [ground(x + c * w * k, z - s * w * k) for k in (-1, 0, 1)]
        y = (min(hs) * .5 + hs[1] * .5) - sink * sc if level is None else level; lean = .34 if name == 'tunnel' else 0          # a tunnel falls the way he flies
        if name == 'wave':                                 # and a wave lies on the slope it stands on
            g = [ground(x - s * e, z - c * e) for e in (-58, -30, 0, 30, 58)]; lean = round(float(np.arctan(np.polyfit((-58, -30, 0, 30, 58), g, 1)[0])), 3); y = float(np.mean(g)) - sink * sc
        out.append([name, round(x, 2), round(y, 2), round(z, 2), round(float(yaw), 4), sc, lean, 1 - 2 * (sum(q[0] == name for q in out) % 2)])      # every other one is mirrored
    def taken(x, z):
        """Leave air around the hut, the stations and the ropes of the lift."""
        if any(np.hypot(x - pads[k][0], z - pads[k][1]) < 105 for k in ('top', 'mid', 'hut')): return True
        for a, b in (('top', 'mid'), ('mid', 'valley')):
            ax, az, bx, bz = *pads[a][:2], *pads[b][:2]; t = np.clip(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1)
            if np.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t) < 62: return True
        return False
    def fly(n, x, z, a, sc, turns=(0, .5, 1), red=False, reach=120):
        """Move an arch a little so a pilot can dive in from above and pull out below."""
        x0, y0, rx, ry, _ = CORE[n]; x0 *= 1 - 2 * (sum(q[0] == n for q in out) % 2); best = (-1e9,); G2 = cv2.GaussianBlur(H.astype(np.float32), (0, 0), 6); gz2, gx2 = np.gradient(G2, cell)
        for ox in range(-reach, reach + 1, 8):
            for oz in range(-reach, reach + 1, 8):
                X, Z = x + ox, z + oz; i, j = int((X - X0) / cell), int((Z - Z0) / cell); down = np.arctan2(-gx2[j, i], -gz2[j, i])
                if any((X - q[1]) ** 2 + (Z - q[3]) ** 2 < 75 ** 2 for q in out) or taken(X, Z): continue
                for mix_ in turns:
                    yaw = a + mix_ * np.arctan2(np.sin(down - a), np.cos(down - a)); c, s = np.cos(yaw), np.sin(yaw); hx, hz = X + c * x0 * sc, Z - s * x0 * sc; g0 = ground(hx, hz)
                    w = half_w[n] * sc * .55; base = min(ground(X + c * w * k, Z - s * w * k) for k in (-1, 0, 1)) * .5 + ground(X, Z) * .5 - 3 * sc; eye = max(base + y0 * sc, g0 + 6); top = base + (y0 + ry * .8) * sc
                    room = top - max(g0, base + (y0 - ry) * sc)                               # opening left above the turf
                    exit_ = min(eye - d / 3.0 - ground(hx + s * d, hz + c * d) for d in (12, 24, 36, 50, 70)); entry = min(eye + d / 1.7 - ground(hx - s * d, hz - c * d) for d in (12, 24, 40, 60, 85) + ((120, 155, 200) if red else ()))
                    v = min(exit_, 14) + min(entry, 14) + 1.2 * min(room, 2 * ry * sc * .8) - .05 * np.hypot(ox, oz) - .10 * max(0, np.hypot(ox, oz) - 60)
                    if v > best[0]: best = (v, X, Z, yaw, exit_, entry, room)
        print('  %-6s moved %3.0f m  exit %4.1f entry %4.1f opening %4.1f' % (n, np.hypot(best[1] - x, best[2] - z), *best[4:])); return best[1:4]
    import cv2; half_w = {m['name']: m['half'][0] for m in meta}
    for n, t, side, turn, sc, sink in formations:
        x, z, a = along(L, t, side)
        if n in CORE: x, z, a = fly(n, x, z, a, sc); stand(n, x, z, a, sc, min(sink, 3))          # a sink below nought lifts it, where the slope would fill the hole
        else: stand(n, x, z, a + turn, sc, sink)
    # Keep these three feet of rock clear of the Ridge Runner and Fjord
    # Flow descents. The arch still faces the dive from above the ridge.
    out[10][1:4] = [-401.2, 1413.79, -1745.52]
    out[12][1:4] = [-499.26, 1268.49, -2117.36]
    out[17][1:4] = [-256.69, 840.68, -3176.73]
    for t, turn, sc in bridges:
        x, z, a = along(G, t, 0); c, s = np.cos(a), np.sin(a); rim = np.mean([sorted(ground(x + c * w * k, z - s * w * k) for w in (44, 54, 64, 74))[1] for k in (-1, 1)]); stand('bridge', x, z, a + turn, sc, 0, rim - 3)
    x, z, a = along(L, gate[0], 0); best = max(np.arange(-120, 120, 4), key=lambda d: ground(x, z - d + 14) - ground(x, z - d - 22)); x, z, a = fly('gate', x, z - best + 13, 0, gate[2]); stand('gate', x, z, a, gate[2], 3)
    for t, n, turn, sc in comb:
        x, z, a = along(R, t, 0)
        # Windows in the crest face the launch, so a brave line leads through them into the next valley.
        if n in CORE: x, z, a = fly(n, x, z, np.arctan2(x, z), sc, (0,)); stand(n, x, z, a, sc, 3)
        else: stand(n, x, z, a + turn - 1.5708, sc, 9)
    # --- Red Rim ---
    home = len(out); can = np.load('/tmp/mt/canyons.npz'); P = {k: can[k + '_P'] for k in ('narrows', 'fern', 'slot', 'blue')}; cold = np.load('/tmp/mt/winter.npz'); tree = {k: cKDTree(v) for k, v in P.items()}
    def edge(x, z): return min((lambda dk: dk[0] - can[k + '_w'][dk[1]])(t.query([x, z])) for k, t in tree.items())          # metres beyond the floor of the nearest canyon
    def over_river(k, n, z, sc):
        c = P[k]; i0 = int(np.argmin(np.abs(c[:, 1] - z)))
        def across(i): d = c[min(i + 14, len(c) - 1)] - c[max(i - 14, 0)]; d /= np.linalg.norm(d); a = np.arctan2(d[0], d[1]); return *c[i], a, np.cos(a), np.sin(a)
        def rims(i): x, z, a, co, si = across(i); return [max(ground(x + co * w * q * sc, z - si * w * q * sc) for w in (36, 43, 48)) - ground(x, z) for q in (-1, 1)]
        x, z, a, co, si = across(i0)
        if n == 'bridge':                                  # where both rims are about as high
            i = min(range(max(8, i0 - 90), min(len(c) - 8, i0 + 90), 3), key=lambda i: (lambda r: abs(r[0] - r[1]) + 2.5 * max(0, 46 - min(r)) + max(0, min(r) - 105) + .06 * abs(i - i0))(rims(i))); x, z, a, co, si = across(i); r = rims(i); print('  bridge %-8s %5.0f %5.0f' % (k, x, z), [round(v) for v in r]); stand(n, x, z, a, sc, 0, ground(x, z) + min(r) - 2)
        else:                                              # where a straight dive at it clears the bend behind it and the floor beyond
            def room(i):
                x, z, a, co, si = across(i); eye = ground(x, z) + (CORE[n][1] - 3 + (16 if n == 'rainbow' else 0)) * sc
                come = min(eye + d / 1.75 - max(ground(x - si * d + co * w, z - co * d - si * w) for w in (-7, 0, 7)) for d in (25, 50, 80, 115, 150, 185, 220)); go = min(eye - d / 3.0 - ground(x + si * d, z + co * d) for d in (12, 24, 36, 50, 70, 90)); return min(come, 16) + min(go, 12) - .05 * abs(i - i0)
            i = max(range(max(90, i0 - 110), min(len(c) - 50, i0 + 110), 3), key=room); x, z, a, co, si = across(i); print('  over %-8s %-9s %5.0f %5.0f  %4.1f' % (k, n, x, z, room(i) + .05 * abs(i - i0)))
            flip = 1 - 2 * (sum(q[0] == n for q in out) % 2); x0 = CORE[n][0] * flip * sc; stand(n, x - co * x0, z + si * x0, a, sc, 0, ground(x, z) - 3 * sc)
    for q in red_river: over_river(*q)
    for n, x, z, a, sc in red_arches: x, z, a = fly(n, x, z, a, sc, (0, .3, .6), True); stand(n, x, z, a, sc, 3)
    for n, x, z, a, sc, y in red_sea: stand(n, x, z, a, sc, 0, y)
    rng = np.random.default_rng(8)
    def free(x, z, r):
        """Room for a rock of radius r that shuts no way through."""
        if np.hypot(x - 3190, z + 4320) < 190 + r or ground(x, z) < 6: return False
        for q in out[home:]:
            sc = q[5]; dx, dz = x - q[1], z - q[3]; far_ = np.hypot(dx, dz)
            if far_ < half_w[q[0]] * sc * .8 + r + 4: return False
            if (q[0] in CORE or q[0] == 'bridge') and far_ < 190:
                u, v = dx * np.cos(q[4]) - dz * np.sin(q[4]), dx * np.sin(q[4]) + dz * np.cos(q[4]); x0 = CORE[q[0]][0] * sc * q[7] if q[0] in CORE else 0
                if abs(u - x0) < 24 + r and -170 < v < 110: return False
        return True
    def crowd(names, n, box, size, wet, sink=4, most=1.0):
        """Rocks by the dozen: `wet` is how far beyond a canyon's floor they stand."""
        made = 0
        for _ in range(n * 80):
            if made == n: break
            m = names[made % len(names)]; sc = float(np.round(rng.uniform(*size), 2)); x, z = rng.uniform(*box[:2]), rng.uniform(*box[2:]); r = half_w[m] * sc * .7; e = edge(x, z)
            if not wet[0] < e < wet[1] or not free(x, z, r): continue
            g = [ground(x + a, z + b) for a, b in ((-r, 0), (r, 0), (0, -r), (0, r))]
            if max(g) - min(g) > 2 * r * most: continue
            i, j = int((x - X0) / cell), int((z - Z0) / cell); stand(m, x, z, float(np.arctan2(H[j, i - 2] - H[j, i + 2], H[j - 2, i] - H[j + 2, i]) + rng.normal(0, .5)), sc, sink); made += 1
        print('  %-28s %d of %d' % ('/'.join(names), made, n))
    # The Choir: hoodoos on the slope under the rim. Then towers to steer round, and stragglers all the way down.
    crowd(('hoodoo', 'hoodoo', 'trio'), 46, (2460, 3800, 60, 700), (.65, 1.4), (12, 900)); crowd(('tower',), 16, (3700, 4300, -1800, 100), (.6, 1.35), (14, 900), 6, 1.2); crowd(('tower',), 22, (2380, 5000, -3900, 0), (.5, 1.25), (14, 900), 6, 1.2)
    crowd(('tower', 'balanced', 'hoodoo'), 15, (2500, 4500, -3900, -400), (.30, .48), (-24, -4), 3, 1.3); crowd(('hoodoo', 'trio', 'balanced', 'hoodoo'), 64, (2380, 4900, -4050, 0), (.6, 1.7), (8, 900), 4, 1.1); crowd(('blade', 'fin'), 18, (2380, 4900, -3900, -200), (.7, 1.5), (16, 900), 7, 1.1)
    print('red rocks', len(out) - home, 'with a way through', sum(q[0] in CORE or q[0] == 'bridge' for q in out[home:]))
    # --- North Icefall ---
    home = len(out); P |= {k: cold[k + '_P'] for k in ('frost', 'spruce', 'melt')}; dug = np.load('/tmp/mt/ice.npz'); gap = dug['gap']; off, sheet, edge_, broken = cold['off'], cold['ice'], cold['edge'], cold['broken']; W3 = [(cKDTree(cold[k + '_P']), cold[k + '_w']) for k in ('frost', 'spruce', 'melt')]
    cell_ = lambda a, x, z: float(a[int((z - Z0) / cell), int((x - X0) / cell)]); bank = lambda x, z: min((lambda dk: dk[0] - w[dk[1]])(t.query([x, z])) for t, w in W3)
    def snow(x, z, r):
        """Metres to the nearest opening in the ice, at least as far as r."""
        i, j = int(x - ICE['x']), int(z - ICE['z']); q = int(r + 5)
        return not (q < i < ICE['nx'] - q and q < j < ICE['nz'] - q) or gap[j - q:j + q:2, i - q:i + q:2].min() > 1.5
    low = {m['name']: m['half'][1] for m in meta}; cover = np.where((dug['dig'] > 3) & (dug['roof'] < 900), dug['dig'] - dug['roof'], 999.)
    def deep(m, x, z, r, sc):
        """Would its foot come through the roof of a tunnel?"""
        i, j = int(x - ICE['x']), int(z - ICE['z']); q = int(r + 4); need = 7 + sc * (dict(spikes=33, sail=26, serac=21, seracs=22, cathedral=25, lattice=24, icearch=19, icering=18).get(m, 20))
        return q < i < ICE['nx'] - q and q < j < ICE['nz'] - q and cover[j - q:j + q:2, i - q:i + q:2].min() < need
    for q in frost_river: over_river(*q)
    def raise_(n, x, z, a, sc):
        if n != 'wave': x, z, a = fly(n, x, z, a, sc, (0, .3), True, 56)
        else:                                              # on the most even stretch nearby, with a clear run at it from above
            def even(q): g = np.array([ground(q[0] + e, q[1] + w * sc) for e in (-14, 0, 14) for w in (-60, -30, 0, 30, 60, 110, 160)]).reshape(3, 7); t = np.polyfit((-60, -30, 0, 30, 60), g[1, :5], 1); return np.abs(g[:, :5] - np.polyval(t, (-60, -30, 0, 30, 60))).max() + 45 * max(t[0] - .72, 0) + .5 * max((g[:, 5:] - np.polyval(t, (110, 160))).max() - 8, 0) + .012 * np.hypot(q[0] - x, q[1] - z)
            x, z = min(((x + i, z + j) for i in range(-20, 21, 5) for j in range(-90, 91, 6)), key=even); print('  wave at', x, z, round(even((x, z)), 1))
        stand(n, x, z, a, sc, 4)
    for q in giants: raise_(*q)
    for n, x, z, a, sc in frost_arches: x, z, a = fly(n, x, z, a, sc, (0, .3, .6), True); stand(n, x, z, a, sc, 3)
    for q in field_ice: raise_(*q)
    print('  through a roof:', [(q[0], q[1], q[3]) for q in out[home:] if deep(q[0], q[1], q[3], half_w[q[0]] * q[5], q[5])])
    way = [(q[1], q[3], q[4], q[5], CORE[q[0]][0] * q[7] if q[0] in CORE else 0) for q in out[home:]]
    def open_(x, z, r):
        """Is there room here, off the runs and out of the line through any arch?"""
        if abs(cell_(off, x, z)) < 17 + r or np.hypot(x + 3420, z + 4340) < 150 + r or ground(x, z) < 6 or not snow(x, z, r) or any(np.hypot(x - a, z - b) < 30 + r for a, b, _ in cabins): return False
        if any(abs(x - np.interp(z, (a[1], b[1]), (a[0], b[0]))) < 14 + r and a[1] - 40 < z < b[1] + 40 for a, b in lifts) or any(abs(x - a) < p + r and abs(z - b) < q + r for a, b, p, q in yards): return False
        for q in out[home:]:
            if np.hypot(x - q[1], z - q[3]) < half_w[q[0]] * q[5] * .8 + r + 2: return False
        for a, b, yaw, sc, x0 in way:
            dx, dz = x - a, z - b; u, v = dx * np.cos(yaw) - dz * np.sin(yaw), dx * np.sin(yaw) + dz * np.cos(yaw)
            if abs(u - x0 * sc) < 22 + r and -230 < v < 230: return False
        return True
    rng = np.random.default_rng(18)
    def strew(names, n, box, size, fits, sink=4, toward=None):
        made = 0
        for _ in range(n * 120):
            if made == n: break
            m = names[made % len(names)]; sc = float(np.round(rng.uniform(*size), 2)); x, z = rng.uniform(*box[:2]), rng.uniform(*box[2:]); r = half_w[m] * sc * .7
            if not fits(x, z) or not open_(x, z, r) or deep(m, x, z, r, sc): continue
            i, j = int((x - X0) / cell), int((z - Z0) / cell); stand(m, x, z, float(np.arctan2(H[j, i - 2] - H[j, i + 2], H[j - 2, i] - H[j + 2, i]) + rng.normal(0, .35) + (1.57 if m == 'sail' else 0)), sc, sink); made += 1
        print('  %-28s %d of %d' % ('/'.join(names), made, n))
    fall = lambda x, z: cell_(broken, x, z) > .45 and cell_(edge_, x, z) < -14; calm = lambda x, z: cell_(sheet, x, z) > .9 and cell_(broken, x, z) < .3 and cell_(edge_, x, z) < -20
    for a, b in ((-1160, -880), (-2350, -2040)): strew(('spikes', 'seracs', 'serac', 'seracs', 'serac'), 40, (-4200, -3560, a, b), (.55, 1.45), fall, 6)
    strew(('spikes', 'sail', 'serac'), 34, (-4150, -3600, -3080, 860), (.55, 1.2), calm, 6)
    rocky = lambda x, z: cell_(sheet, x, z) < .05 and cell_(edge_, x, z) > 50 and cell_(cold['rib'], x, z) < 12 and bank(x, z) > 14 and frostland(x, z) > .95
    field = lambda x, z: cell_(sheet, x, z) < .05 and cell_(edge_, x, z) > 30 and cell_(cold['rib'], x, z) < 6 and bank(x, z) > 16
    strew(('spikes', 'sail', 'serac', 'spire'), 26, (-3500, -2900, -480, 800), (.5, 1.1), field, 6)
    strew(('spire', 'fin', 'spire', 'spire'), 40, (-5020, -4230, -3900, 500), (.5, 1.5), rocky, 5); strew(('fin', 'spire'), 14, (-3140, -2620, -3500, 100), (.45, 1.0), rocky, 5); strew(('blade', 'balanced'), 10, (-5000, -4250, -3700, 200), (.6, 1.2), rocky, 6)
    # Frozen falls hang on the walls of the gorges: find a steep face, go down to its foot, stand one against it.
    gz3, gx3 = np.gradient(cv2.GaussianBlur(H.astype(np.float32), (0, 0), 1.6), cell); hung = []
    for k, most, step in (('frost', 40, 26), ('spruce', 16, 40), ('melt', 6, 30)):
        c, w_, n0 = P[k], cold[k + '_w'], 0
        for i in rng.permutation(np.arange(40, len(c) - 40, max(1, step // 5))):
            if n0 >= most: break
            d = c[i + 8] - c[i - 8]; d /= np.linalg.norm(d); side = rng.choice((-1, 1)); nx, nz = -d[1] * side, d[0] * side; foot = None
            for s in np.arange(w_[i] - 4, w_[i] + 46, 2.5):          # out from the water until the wall begins
                x, z = c[i, 0] + nx * s, c[i, 1] + nz * s
                if ground(x + nx * 9, z + nz * 9) - ground(x, z) > 11: foot = s; break
            if foot is None: continue
            tall = max(ground(x + nx * e, z + nz * e) for e in (14, 20, 28)) - ground(x, z); sc = float(np.round(np.clip(tall / 50 * rng.uniform(.85, 1.1), .32, 1.25), 2))
            if tall < 15 or np.hypot(x + 3790, z + 3130) < 90 or any(np.hypot(x - a, z - b) < 34 * (sc + e) * .8 for a, b, e in hung) or any(np.hypot(x - q[0], z - q[1]) < 60 for q in way): continue
            hung.append((x, z, sc)); n0 += 1; stand('curtain', x + nx * 5 * sc, z + nz * 5 * sc, float(np.arctan2(-nx, -nz)), sc, 0, ground(x, z) - 5 * sc)
        print('  frozen falls in', k, n0)
    print('winter', len(out) - home, 'with a way through', sum(q[0] in CORE or q[0] == 'bridge' for q in out[home:]))
    # Scanned crags dress the steep ground close to the route.
    rng = np.random.default_rng(3); gy, gx = np.gradient(H, cell); sl = np.hypot(gx, gy); D = np.load('/tmp/mt/maps.npz'); dp, dg = D['dp'], D['dg']; trail = D['trail']
    X, Z = np.meshgrid(X0 + (np.arange(N) + .5) * cell, Z0 + (np.arange(N) + .5) * cell); clad = []
    from scipy.spatial import cKDTree as KD; WET = KD(np.load('/tmp/mt/stream.npz')['s']).query(np.stack([X.ravel(), Z.ravel()], 1), workers=2)[0].reshape(X.shape)
    want = np.clip((sl - 1.05) / .6, 0, 1) * (((dp < 430) | (dg < 90)) & (trail > 14) & (H > 60)) * (np.hypot(X, Z - 10) > 26) * (WET > 15); j, i = np.where(rng.random(want.shape) < want * .21)
    for a, b in zip(j, i):
        x, z = X[a, b], Z[a, b]
        if any((x - q[1]) ** 2 + (z - q[3]) ** 2 < (7 + 3.2 * q[5]) ** 2 for q in clad[-900:]): continue
        def shuts(q):                                         # would it stand in the air a pilot needs?
            if q[0] not in CORE and q[0] != 'bridge': return False
            dx, dz = x - q[1], z - q[3]; u, v = dx * np.cos(q[4]) - dz * np.sin(q[4]), dx * np.sin(q[4]) + dz * np.cos(q[4]); return abs(u) < 26 * q[5] and -95 < v < 62
        if any(shuts(q) for q in out): continue
        yaw = np.arctan2(-gx[a, b], -gy[a, b]) + rng.normal(0, .22); n = ('crag', 'ledge', 'face')[rng.choice(3, p=[.45, .38, .17])]; sc = float(np.exp(rng.normal(0, .35)) * dict(crag=.80, ledge=.72, face=.80)[n] * np.clip(sl[a, b] / 1.5, .7, 1.6))
        sc = min(sc, 1.05 + max(0, sc - 1.05) * .22)            # enlarged further, a crack turns into a doorway
        lean = -float(np.clip(1.57 - np.arctan(sl[a, b]), 0, .75)) * .8; m = next(q for q in meta if q['name'] == n); hgt = m['half'][1] * sc; back = m['half'][2] * sc * .34; x, z = x - np.sin(yaw) * back, z - np.cos(yaw) * back
        clad.append([n, round(float(x), 2), round(ground(x, z) - hgt * .42, 2), round(float(z), 2), round(float(yaw), 3), round(sc, 3), round(lean, 3)])
    print('formations', len(out), 'crags', len(clad))
    open('public/world/stone.bin', 'wb').write(gzip.compress(b''.join(blob), 9, mtime=0)); json.dump(dict(shapes=meta, formations=out, crags=clad), open('public/world/stone.json', 'w'), separators=(',', ':')); print(os.path.getsize('public/world/stone.bin') // 1024, 'KB', os.path.getsize('public/world/stone.json') // 1024, 'KB')
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    if a[0] == 'sculpt':
        for n in a[1:] or SHAPES: sculpt(n)
    if a[0] == 'pack': pack()
