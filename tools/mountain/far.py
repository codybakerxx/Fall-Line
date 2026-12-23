"""Ranges out to the horizon: a 51 km square around the mountain at 50 m."""
import numpy as np, cv2, sys
sys.path.insert(0, 'tools/mountain')
from shape import *
F = SPAN * 5; fx, fz = X0 - 2 * SPAN, Z0 - 2 * SPAN
near_h = np.load('/tmp/mt/stage1.npz')['h'].astype(np.float64)
def sample(a, x, z, c=SPAN / N, ox=X0, oz=Z0):
    return cv2.remap(a.astype(np.float32), ((x - ox) / c - .5).astype(np.float32), ((z - oz) / c - .5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(np.float64)
def grid(size):
    global n, cell, gx, gz, out, wob
    n = size; cell = F / n; gx, gz = np.meshgrid(fx + (np.arange(n) + .5) * cell, fz + (np.arange(n) + .5) * cell)
    out = np.maximum(np.maximum(np.maximum(X0 - gx, gx - X0 - SPAN), np.maximum(Z0 - gz, gz - Z0 - SPAN)), 0); wob = 420 * fbm(gx, gz, 2600, 4, seed=9)
grid(512)
# Only the big shapes are drawn: massifs a few kilometres apart. Water does the rest.
wx, wz = gx + 1300 * fbm(gx, gz, 7000, 2, seed=1), gz + 1300 * fbm(gx, gz, 7000, 2, seed=2)
massif = fbm(wx, wz, 5400, 4, .50, 5, True); dist = np.hypot(gx, gz + 2000)
h = (1650 + 650 * ss(6000, 16000, dist) + 420 * fbm(gx, gz, 9000, 2, seed=7)) * (.60 + .74 * massif); h = 220 + np.logaddexp(0, (h - 220) / 160) * 160
# Fjord arms: the main one runs east and west, two branches lead north.
def arm(pts, half):
    d = dist_to(pts)[0]
    return d - half
from scipy.spatial import cKDTree
def dist_to(pts):
    c = curve([(x, z, 0) for x, z in pts], 40); d, k = cKDTree(c[:, :2]).query(np.stack([gx, gz], -1).reshape(-1, 2), workers=2)
    return d.reshape(n, n), None, None
arms = [([(-26000, -9500), (-17000, -7200), (-10500, -5000), (-5120, -5400), (0, -5380), (5120, -5500), (11000, -6400), (17500, -4200), (26000, -5200)], 620),
        ([(-7500, -5400), (-8800, -10500), (-6400, -16000), (-8200, -27400)], 420), ([(8800, -6000), (10200, -11500), (15500, -17500), (17000, -27400)], 460),
        ([(-10500, -5200), (-13800, 900), (-12200, 8000)], 260)]
def shoreline():
    coast = np.full((n, n), 1e9)
    for pts, half in arms: coast = np.minimum(coast, dist_to(pts)[0] - half + wob * .5)
    return coast
def edge_of_home():
    """The surveyed square, carried outward so its slopes run on over the crest."""
    ix, iz = np.clip(gx, X0 + 12, X0 + SPAN - 12), np.clip(gz, Z0 + 12, Z0 + SPAN - 12)
    fine = sample(cv2.GaussianBlur(near_h, (0, 0), max(1, cell / 10)), ix, iz); soft = cv2.GaussianBlur(near_h, (0, 0), 40); wide = sample(soft, ix, iz)
    px, pz = np.where(gx < X0, 1, np.where(gx > X0 + SPAN, -1, 0)), np.where(gz < Z0, 1, np.where(gz > Z0 + SPAN, -1, 0)); lean = np.clip((wide - sample(soft, ix + 420 * px, iz + 420 * pz)) / 420, -.6, .75)
    return fine + (wide - fine) * ss(0, 500, out) + lean * 520 * (1 - np.exp(-out / 520))
def across():
    """One on the far side of the fjord, where the outer map takes over early."""
    return 1 - ss(40, 780, gz - Z0)
def carve(h, rounds, k, extra):
    # Soft, wooded flanks low down; bare faces stand steeper the higher they are.
    repose = .60 + extra + .52 * ss(450, 1500, h + 520 * fbm(gx, gz, 2300, 3, seed=77))
    hold = np.maximum(ss(0, 420, out), across()); guide = gaussian_filter(h, 420 / cell)
    for it in range(rounds):
        rec, order, f = flow_order(h); e = h.copy(); stream_power(e, rec, order, cell, k * np.ones_like(h), .45, 1.0, np.full_like(h, -400.0))
        e += (guide - gaussian_filter(e, 420 / cell)) * .10; talus(e, np.where(e > 0, repose, .4), .11, 2, cell); h = h + (e - h) * hold
    return h
def settle(h):
    coast = shoreline(); rise = ss(0, 2100, coast) ** .75; land = 4 + (h - 4) * rise; land = np.where(coast > 0, land, -150 * ss(0, 260, -coast)); home = edge_of_home(); return home + (land - home) * np.maximum(ss(0, 1500, out), across())
h = settle(h + 120 * fbm(gx, gz, 1500, 4, seed=10)); h = carve(h, 70, .055, 0)
for size, amp, wave, rounds, k, repose in ((1024, 46, 520, 26, .046, .03), (2048, 20, 240, 12, .036, .08)):
    old = h; ox, oz, oc = fx, fz, cell; grid(size); h = cv2.resize(old, (size, size), interpolation=cv2.INTER_CUBIC); home = edge_of_home(); h = home + (h - home) * np.maximum(ss(0, 420, out), across())
    hard = ss(500, 1300, h) * np.maximum(ss(100, 700, out), across()); h += hard * amp * fbm(gx, gz, wave, 4, .55, 14); h = carve(h, rounds, k, repose); log('far %d' % size, h.max())
# Beds and buttresses stand out on the steep faces, as they do at home.
gy, gxx = np.gradient(gaussian_filter(h, 2), cell); steep = ss(.55, 1.0, np.hypot(gy, gxx)) * np.maximum(ss(200, 900, out), across()) * ss(30, 200, h)
bed = h + .34 * gx + .15 * gz + 60 * fbm(gx, gz, 1300, 3, seed=31); q = bed / 150; fr = q - np.floor(q); h += steep * (34 * (ss(.3, .7, fr) - fr) + 26 * fbm(gx, gz, 210, 3, .55, 41, True))
tip = h - gaussian_filter(h, 5); h -= np.maximum(tip - 62, 0) * .82 * np.maximum(ss(200, 900, out), across())          # frost wears the needles down
np.save('/tmp/mt/far.npy', h.astype(np.float32))
# Ease the last 150 m of the detailed map onto the coarse one.
c = SPAN / N; X, Z = np.meshgrid(X0 + (np.arange(N) + .5) * c, Z0 + (np.arange(N) + .5) * c)
e = np.minimum(np.minimum(X - X0, X0 + SPAN - X), np.minimum(Z - Z0, Z0 + SPAN - Z))
fh = sample(h, X, Z, cell, fx, fz); w = np.maximum(1 - ss(0, 160, e), 1 - ss(40, 780, Z - Z0)); low = gaussian_filter(near_h, 5)
hh = low + (fh - low) * w + (near_h - low) * ss(20, 170, e)
np.savez('/tmp/mt/stage2.npz', h=hh.astype(np.float32), far=h.astype(np.float32))
print('far', h.min(), h.max())
im = np.clip((h + 200) / 2700, 0, 1); gy, gxx = np.gradient(h, cell); l = np.clip((-gxx * SUN[0] + SUN[1] - gy * SUN[2]) / np.sqrt(gxx**2 + gy**2 + 1), 0, 1)
o = np.stack([l, l, l], -1) * 255; o[h <= 0] = (120, 70, 20); cv2.imwrite('/tmp/mt/far.jpg', o)
