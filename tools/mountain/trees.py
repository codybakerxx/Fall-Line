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
BOUGHS['l0'] = spray(['leaf%d' % i for i in range(8)], 3, 58, .12, .90, .19, [('leaf1', 0, .18, 0, 0, .82)])
BOUGHS['l1'] = spray(['leaf%d' % i for i in range(8)], 4, 64, .10, .90, .18, [('leaf2', 0, .18, 0, 0, .82)])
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
    dict(name='birch', b=['l0', 'l1'], base=.22, r=.22, pw=.45, lift=(.25, 1.0), n=120, seed=9, trunk=.0105, patchy=.3, round=1),
    dict(name='birch-broad', b=['l1', 'l0'], base=.14, r=.30, pw=.42, lift=(.15, 1.0), n=150, seed=10, trunk=.013, patchy=.25, round=1),
    dict(name='snag', b=['s0', 's1'], base=.16, r=.085, pw=.55, lift=(-.45, .2), n=60, seed=11, trunk=.0125, patchy=.6, bare=1),
]
def grow(k):
    """Boughs as (height, azimuth, length, pitch, roll, bough index), for height 1."""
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
