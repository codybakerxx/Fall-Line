"""Grow the forest from scanned boughs.

grow() returns a list of boughs for a tree one unit tall. The same list builds
the full-detail tree that is photographed from 64 directions for the distance,
and the two card meshes used up close, so every level has the same silhouette.
"""
import numpy as np, json
# name: photographed parts (npz, yaw, scale, roll, drop). Real spruce boughs are denser than one scan.
BOUGHS = dict(
    s0=[('firA1', 0, 1, 0, 0), ('firA4', 24, .82, .3, .02), ('firB2', -25, .84, -.3, .02), ('firA3', 9, .72, .9, -.05)],
    s1=[('firB0', 0, 1, 0, 0), ('firA0', -21, .84, .2, .02), ('firA5', 23, .86, -.2, 0), ('firB1', -6, .70, -.9, -.05)],
    s2=[('firB2', 0, 1, 0, 0), ('firA2', 19, .9, .3, 0), ('firA6', -20, .9, -.3, 0), ('firA4', 2, .66, .8, -.06)],
    f0=[('firA0', 0, 1, 0, 0), ('firA1', 21, .8, .2, 0), ('firB1', -22, .78, -.2, 0)],
    p0=None, p1=None, l0=None, l1=None,
    q0=None,                        # aspen, drawn by aspen.py
)
def spray(parts, seed, n, near, far, spread, first):
    """A long bough carrying many small twigs, so needles and leaves keep their true size."""
    g = np.random.default_rng(seed); out = list(first)
    for i in range(n):
        t = near + (far - near) * (i + .5) / n; side = (-1) ** i; sc = g.uniform(.75, 1.15) * spread * (1.15 - .55 * t)
        out.append((parts[int(g.integers(len(parts)))], side * g.uniform(18, 62) * (1.1 - .5 * t), sc, g.uniform(-3, 3), g.normal(0, .05), t))
    return out
BOUGHS['p0'] = spray(['pine1', 'pine4', 'pine2', 'pine5'], 1, 13, .16, .78, .40, [('pine1', 0, .44, 0, 0, .58)])
BOUGHS['p1'] = spray(['pine5', 'pine2', 'pine1', 'pine4'], 2, 12, .20, .78, .42, [('pine4', 0, .44, 0, 0, .58)])
TWIGS = {}
def leafy(name, seed, n):
    """A leafy spray: uneven side twigs with small bunches of leaves and air between them."""
    g = np.random.default_rng(seed); parts = ['leaf%d' % i for i in range(8)]; out, tw = [], [(0, 0, .93)]
    for i in range(n):
        t = .08 + .76 * ((i + g.uniform(.1, .9)) / n) ** .9; yaw = g.uniform(.45, 1.1); tw.append((t, (-1) ** i * yaw, min(g.uniform(.12, .30) * (1.12 - .72 * t), g.uniform(.11, .17) / np.sin(yaw))))
    for t, yaw, L in tw:
        m = 5 if t == 0 else max(2, int(round(L / .062)))
        for j in range(m):
            u = (j + 1) / m if t else .5 + .43 * (j + 1) / m; c, s = np.cos(yaw), np.sin(yaw); x, z = t + L * u * c, -L * u * s; tip = j == m - 1
            out.append((parts[int(g.integers(8))], np.degrees(yaw) + (g.normal(0, 14) if tip else (-1) ** j * g.uniform(25, 70)), g.uniform(.070, .115), g.uniform(-3, 3), g.normal(0, .04), x - .03 * c, z + .03 * s))
    TWIGS[name] = tw; return out
BOUGHS['l0'] = leafy('l0', 3, 13)
BOUGHS['l1'] = leafy('l1', 4, 15)
#        boughs        crown  radius shape droop   per m, tint
KINDS = [
    dict(name='spruce-spire', b=['s0', 's1', 's2'], base=.05, r=.118, pw=.70, lift=(-.42, .55), n=250, seed=1, trunk=.0115),
    dict(name='spruce', b=['s0', 's1', 's2'], base=.045, r=.165, pw=.80, lift=(-.36, .5), n=270, seed=2, trunk=.0125),
    dict(name='spruce-broad', b=['s1', 's2', 's0'], base=.03, r=.215, pw=.88, lift=(-.26, .55), n=280, seed=3, trunk=.014),
    dict(name='fir', b=['f0', 's0', 's2'], base=.24, r=.175, pw=.62, lift=(-.26, .5), n=170, seed=4, trunk=.012, patchy=.5),
    dict(name='fir-tall', b=['f0', 's1'], base=.45, r=.15, pw=.5, lift=(-.3, .5), n=120, seed=5, trunk=.0115, patchy=.6),
    dict(name='pine', b=['p0', 'p1'], base=.42, r=.21, pw=.38, lift=(-.12, .75), n=74, seed=6, trunk=.0135, patchy=.7, round=1),
    dict(name='pine-broad', b=['p1', 'p0'], base=.26, r=.26, pw=.45, lift=(-.05, .8), n=88, seed=7, trunk=.016, patchy=.6, round=1),
    dict(name='larch', b=['f0', 's2'], base=.14, r=.185, pw=.85, lift=(-.22, .35), n=130, seed=8, trunk=.0125, patchy=.25),
    dict(name='birch', b=['l0', 'l1'], base=.17, r=.20, pw=.45, seed=9, trunk=.0088, round=1, limbs=30, rise=(.92, .60), droop=.62, bend=.014, crown=.93),
    dict(name='birch-broad', b=['l1', 'l0'], base=.12, r=.25, pw=.42, seed=12, trunk=.0112, round=1, limbs=27, rise=(.80, .62), droop=.20, bend=.018, crown=.84),
    dict(name='snag', b=['s0', 's1'], base=.16, r=.085, pw=.55, lift=(-.45, .2), n=60, seed=11, trunk=.0125, patchy=.6, bare=1),
    # Quaking aspen: a pale pole, bare for almost half its height, under a narrow, airy crown.
    dict(name='aspen', b=['q0'], base=.30, r=.178, pw=.45, seed=23, trunk=.0098, round=1, limbs=56, rise=(.95, .30), droop=.12, bend=.010, crown=.95, oval=1, tumble=.42),
]
pale = lambda k: k['name'].startswith(('birch', 'aspen'))
def stem(k, t):
    """Where the trunk stands at height t: broadleaved trees never grow quite straight."""
    b, s = k.get('bend', 0), k['seed']; return np.array([b * np.sin(5.1 * t + s) - b * np.sin(s), b * np.sin(4.3 * t + 2.1 * s) - b * np.sin(2.1 * s)])
def limbs(k):
    """Main limbs of a broadleaved tree: rising, arching out, uneven. Points and radii."""
    g = np.random.default_rng(k['seed']); out = []; n = k['limbs']; az = g.uniform(0, 6.28); side = g.uniform(0, 6.28)
    for i in range(n):
        t = (i + .5) / n; z = k['base'] + (k['crown'] - k['base']) * t ** .92 + g.normal(0, .008); az += 2.399963 + g.normal(0, .42)
        L = k['r'] * (1.42 * (1 - t) ** .66 * (.66 + .34 * min(1, t / .3)) + .10) * g.uniform(.66, 1.16) * (1 + .18 * np.cos(az - side))
        if k.get('oval'):          # lopsided, in clumps with sky between them: turned each its own way, no two trees of a grove look alike
            clump = 1 + .46 * np.sin(2 * az + 11 * z + side) + .30 * np.sin(3 * az - 19 * z + 2.1 * side) + .16 * np.sin(23 * z + side)
            L = k['r'] * (.24 + .82 * np.sin(np.pi * (.16 + .74 * t)) ** .8) * np.clip(clump, .30, 1.62) * g.uniform(.72, 1.12) * (1 + .22 * np.cos(az - side - 2.2 * z))
        if g.random() < .16: L *= g.uniform(.35, .6)
        up = k['rise'][0] + .25 * t + g.normal(0, .12); p = np.array([*stem(k, z)[:1], z, *stem(k, z)[1:]]); pts = [p]; a = az
        for j in range(6): e = up * (1 - k['rise'][1] * (j / 5) ** 1.2); a += g.normal(0, .13); p = p + L / 6 * np.array([np.cos(e) * np.cos(a), np.sin(e), np.cos(e) * np.sin(a)]); pts.append(p)
        pts = np.array(pts); pts[:, 1] = np.minimum(pts[:, 1], .985); out.append((pts, k['trunk'] * (.12 + .28 * L / k['r']) * (1 - .5 * t), L))
    top = [k['crown'] - .02, .985]; z = np.linspace(*top, 7); q = stem(k, k['crown'] - .02); out.append((np.stack([q[0] + .012 * np.sin(z * 30), z, q[1] + .010 * np.cos(z * 23)], 1), k['trunk'] * .22, .09))
    return out
def grow_leafy(k):
    """Sprays of twigs along every limb, looser and hanging towards the ends."""
    g = np.random.default_rng(k['seed'] + 77); out = []
    for pts, _, L in limbs(k):
        m = int(np.clip(round(3 + 17 * L), 4, 9)); s = np.linspace(.22 if k.get('oval') else .36, 1, m) + g.normal(0, .03, m)
        for j, t in enumerate(np.clip(s, .2, 1)):
            u = t * 6; i = min(5, int(u)); f = u - i; p = pts[i] * (1 - f) + pts[i + 1] * f; d = pts[i + 1] - pts[i]; a = np.arctan2(d[2], d[0]); e = np.arctan2(d[1], np.hypot(d[0], d[2]))
            tip = j == m - 1; yaw = 0 if tip else (-1) ** j * g.uniform(.35, 1.45); pitch = e * (.75 if tip else .35) - k['droop'] * g.uniform(.2, 1.5) * t + g.normal(.12, .22)
            pitch += g.normal(0, k.get('tumble', 0)); size = k['r'] * g.uniform(.40, .66) * (1.05 - .25 * t) * (1.05 if tip else 1)
            out.append((float(p[1]), float((a + yaw) % 6.2832), float(size), float(np.clip(pitch, -1.25, 1.2)), float(g.normal(0, .5 + 1.6 * k.get('tumble', 0))), int(g.integers(len(k['b']))), float(p[0]), float(p[2])))
    return out, np.zeros(2)
def grow(k):
    """Boughs as (height, azimuth, length, pitch, roll, bough index[, x, z of the foot]), for height 1."""
    if 'limbs' in k: return grow_leafy(k)
    g = np.random.default_rng(k['seed']); out = []; n = k['n']; az = g.uniform(0, 6.28)
    lump = g.uniform(0, 6.28, 6)
    for i in range(n):
        t = ((i + .5) / n) ** 1.12                      # denser towards the tip
        z = k['base'] + (.985 - k['base']) * t
        az += 2.399963 + g.normal(0, .28)
        prof = (1 - t) ** k['pw']
        if k.get('round'): prof = (np.sin(np.pi * np.clip(.16 + .84 * t, 0, 1) ** 1.0) ** .75) * .95 + .10 * (1 - t)
        lobes = 1 + k.get('patchy', .18) * .45 * (np.sin(az * 2 + lump[0] + z * 9) + np.sin(az * 3 + lump[1] - z * 17) * .7)
        L = k['r'] * prof * lobes * g.uniform(.70, 1.14)
        if g.random() < k.get('patchy', .1) * .35: L *= g.uniform(.3, .6)
        L = max(L, .030 + .02 * (1 - t))
        pitch = k['lift'][0] + (k['lift'][1] - k['lift'][0]) * t ** 1.7 + g.normal(0, .10)
        out.append((z, az % 6.2832, L, pitch, g.normal(0, .3), int(g.integers(len(k['b'])))))
    if not k.get('bare'):
        for j in range(4): out.append((.955 + .012 * j, j * 1.7, .030 - .004 * j, 1.05 + .1 * j, 0, 0))
    lean = g.normal(0, .010, 2)
    return out, lean
