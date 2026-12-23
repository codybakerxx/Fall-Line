"""Ranges out to the horizon: a 51 km square around the mountain at 50 m."""
import numpy as np, cv2, sys
sys.path.insert(0, 'tools/mountain')
from shape import *
n = 1024; F = SPAN * 5; fx, fz = X0 - 2 * SPAN, Z0 - 2 * SPAN; cell = F / n
near_h = np.load('/tmp/mt/stage1.npz')['h'].astype(np.float64)
gx, gz = np.meshgrid(fx + (np.arange(n) + .5) * cell, fz + (np.arange(n) + .5) * cell)
m = int(SPAN / cell * 1.0001) + 1                       # 204.8 cells across
inside = (gx > X0 + 60) & (gx < X0 + SPAN - 60) & (gz > Z0 + 60) & (gz < Z0 + SPAN - 60)
small = cv2.GaussianBlur(near_h, (0, 0), 4)
def sample(a, x, z, c=SPAN / N, ox=X0, oz=Z0):
    return cv2.remap(a.astype(np.float32), ((x - ox) / c - .5).astype(np.float32), ((z - oz) / c - .5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float64)
core = sample(cv2.GaussianBlur(near_h, (0, 0), 30), np.clip(gx, X0 + 10, X0 + SPAN - 10), np.clip(gz, Z0 + 10, Z0 + SPAN - 10)); exact = sample(small, np.clip(gx, X0 + 10, X0 + SPAN - 10), np.clip(gz, Z0 + 10, Z0 + SPAN - 10))
out = np.maximum(np.maximum(X0 - gx, gx - X0 - SPAN), np.maximum(Z0 - gz, gz - Z0 - SPAN)); out = np.maximum(out, 0)
wx, wz = gx + 900 * fbm(gx, gz, 5200, 4, seed=1), gz + 900 * fbm(gx, gz, 5200, 4, seed=2)
ridge = fbm(wx, wz, 7600, 7, .52, 5, True)
dist = np.hypot(gx, gz + 2000)
peak = 1500 + 620 * ss(6000, 15000, dist) + 260 * fbm(gx, gz, 9000, 3, seed=7)
h = peak * (0.62 + 0.62 * ridge); h = 170 + np.logaddexp(0, (h - 170) / 160) * 160
# Fjord arms: the main one runs east and west, two branches lead north.
def arm(pts, half):
    d = dist_to(pts)[0]
    return d - half
from scipy.spatial import cKDTree
def dist_to(pts):
    c = curve([(x, z, 0) for x, z in pts], 40); d, k = cKDTree(c[:, :2]).query(np.stack([gx, gz], -1).reshape(-1, 2), workers=2)
    return d.reshape(n, n), None, None
wob = 420 * fbm(gx, gz, 2600, 4, seed=9)
arms = [([(-26000, -9500), (-17000, -7200), (-10500, -5000), (-5120, -5400), (0, -5380), (5120, -5500), (11000, -6400), (17500, -4200), (26000, -5200)], 620),
        ([(-7500, -5400), (-8800, -10500), (-6400, -16000), (-8200, -27400)], 420), ([(8800, -6000), (10200, -11500), (15500, -17500), (17000, -27400)], 460),
        ([(-10500, -5200), (-13800, 900), (-12200, 8000)], 260)]
coast = np.full((n, n), 1e9)
for pts, half in arms: coast = np.minimum(coast, dist_to(pts)[0] - half + wob * .5)
rise = ss(0, 2300, coast) ** .8
h = np.where(coast > 0, 4 + (h - 4) * rise + 90 * rise * fbm(gx, gz, 900, 4, seed=10), -150 * ss(0, 260, -coast))
near_k = ss(0, 500, out); core = exact + (core - exact) * near_k
blend = ss(0, 2300, out)
h = core + (h - core) * blend
h[inside] = core[inside]
hard = 1 - blend
for it in range(26):
    rec, order, f = flow_order(h)
    e = h.copy(); stream_power(e, rec, order, cell, np.full_like(h, 1.0) * .10, .42, 1.0, np.full_like(h, -400.0))
    e += (gaussian_filter(h, 5) - gaussian_filter(e, 5)) * .25
    talus(e, np.where(e > 0, .95, .4) * np.ones_like(h), .1, 2, cell)
    h = h + (e - h) * ss(0, 500, out)
h += ss(200, 1500, out) * ss(20, 200, h) * 40 * fbm(gx, gz, 260, 3, seed=14)
# Keep sea level honest where the two maps meet.
np.save('/tmp/mt/far.npy', h.astype(np.float32))
# Ease the last 150 m of the detailed map onto the coarse one.
c = SPAN / N; X, Z = np.meshgrid(X0 + (np.arange(N) + .5) * c, Z0 + (np.arange(N) + .5) * c)
e = np.minimum(np.minimum(X - X0, X0 + SPAN - X), np.minimum(Z - Z0, Z0 + SPAN - Z))
fh = sample(h, X, Z, cell, fx, fz); w = 1 - ss(0, 160, e)
hh = near_h + (fh - near_h) * w
np.savez('/tmp/mt/stage2.npz', h=hh.astype(np.float32), far=h.astype(np.float32))
print('far', h.min(), h.max())
im = np.clip((h + 200) / 2700, 0, 1); gy, gxx = np.gradient(h, cell); l = np.clip((-gxx * SUN[0] + SUN[1] - gy * SUN[2]) / np.sqrt(gxx**2 + gy**2 + 1), 0, 1)
o = np.stack([l, l, l], -1) * 255; o[h <= 0] = (120, 70, 20); cv2.imwrite('/tmp/mt/far.jpg', o)
