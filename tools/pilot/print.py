"""Prints the wings and the parachute: public/pilot/{wings,canopy}*.webp.

    python3 tools/pilot/print.py

The pattern is a contour map of the mountain in the game, summit at the
shoulders and fjord at the feet. Outside the light blue blades the lines are
blue on black, inside them black on blue. The wing print is painted once, flat,
in metres, then cut to the three panels, so lines run across the seams.
"""
import json, os, subprocess, sys, tempfile
import cv2
import numpy as np
from scipy.ndimage import map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build import lettering, webp

OUT = os.path.join(HERE, '..', '..', 'public', 'pilot')
INK = np.array([9, 11, 15], np.float32)          # sRGB
ICE = np.array([104, 190, 242], np.float32)
PALE = np.array([188, 226, 250], np.float32)
WHITE = np.array([236, 245, 252], np.float32)

tmp = tempfile.mkdtemp()
subprocess.check_call(['node', os.path.join(HERE, 'flat.mjs'), tmp])
meta = json.load(open(tmp + '/panels.json'))
N, AREA = meta['n'], meta['area']
HEIGHTS = np.fromfile(tmp + '/heights.bin', np.float32).reshape(N, N)
HEIGHTS = cv2.GaussianBlur(np.maximum(HEIGHTS, -40), (0, 0), 5.5)


def step(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def terrain(w, h, box):
    """Heights over box = (x left, z top, x right, z bottom), w by h pixels."""
    ax, az = AREA['x0'], AREA['z0']
    sx, sz = (N - 1) / (AREA['x1'] - ax), (N - 1) / (AREA['z1'] - az)
    m = np.float32([[(box[2] - box[0]) / w * sx, 0, (box[0] - ax) * sx], [0, (box[3] - box[1]) / h * sz, (box[1] - az) * sz]])
    return cv2.warpAffine(HEIGHTS, m, (w, h), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)


def contours(height, gap, thin, bold):
    """Lines of constant width in pixels, every fifth one bold."""
    gx, gy = cv2.Sobel(height, cv2.CV_32F, 1, 0, scale=1 / 8), cv2.Sobel(height, cv2.CV_32F, 0, 1, scale=1 / 8)
    slope = np.sqrt(gx * gx + gy * gy) + 1e-6
    k = np.round(height / gap)
    d = np.abs(height - k * gap) / slope
    half = np.where(k % 5 == 0, bold, thin) / 2
    flat = step(gap / (thin * 26), gap / (thin * 9), slope)  # no blots on level ground
    return np.clip(half + .5 - d, 0, 1) * flat * (height > -20)


def lay(img, mask, color):
    img += (color - img) * mask[..., None]


def side(xs, ys, ax, ay, bx, by):
    """Signed distance to the line from a to b, positive on its left."""
    dx, dy = bx - ax, by - ay
    return ((xs - ax) * -dy + (ys - ay) * dx) / np.hypot(dx, dy)


def stamp(mask, x, y, w, word, flip=False):
    """Set the word into mask, centred at x, y, w pixels wide."""
    h = int(round(w * word.shape[0] / word.shape[1]))
    t = cv2.resize(word, (int(w), h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    if flip: t = t[::-1]
    j, i = int(y - h / 2), int(x - w / 2)
    mask[j:j + h, i:i + t.shape[1]] = np.maximum(mask[j:j + h, i:i + t.shape[1]], t)
    return h


def suit():
    k = 2000                                  # pixels per metre
    x0, x1, y0, y1 = -.98, .98, .62, -.98     # y up, towards the helmet
    w, h = int((x1 - x0) * k), int((y0 - y1) * k)
    xs, ys = np.meshgrid(np.linspace(x0, x1, w, dtype=np.float32), np.linspace(y0, y1, h, dtype=np.float32))
    a = np.abs(xs)
    px = lambda d: np.clip(d * k + .5, 0, 1)
    # Blades: a swept wedge down each trailing edge that meets across the tail.
    blade = np.maximum.reduce([
        np.minimum(side(a, ys, .665, .33, .375, -.40), 9),
        np.minimum(side(a, ys, .375, -.40, .0, -.735), 9)])
    blade = np.where(ys > -.40, side(a, ys, .665, .33, .375, -.40), side(a, ys, .375, -.40, .0, -.715))
    ground = terrain(w, h, (-3000, 250, 3000, -5150))
    line = contours(ground, 105, .0052 * k, .0098 * k)
    print_ = np.empty((h, w, 3), np.float32)
    print_[:] = INK
    # A little life in the black: lighter towards the head.
    print_ += (np.array([7, 9, 12], np.float32) * step(-.9, .5, ys)[..., None])
    fade = .35 + .65 * step(-.02, .30, -blade)
    lay(print_, line * fade * .92, ICE)
    lay(print_, px(blade), ICE)
    lay(print_, px(blade) * line * .9, INK + 4)
    # Pinstripe that shadows the blade.
    lay(print_, px(.0032 - np.abs(blade + .024)), PALE)
    plain = print_.copy()
    # The name, on a clear patch above the tail.
    word = lettering(300)
    text = np.zeros((h, w), np.float32)
    cx, cy, wide = .5 * w, (y0 + .530) * k, .165 * k
    tall = stamp(text, cx, cy, wide, word)
    patch = np.maximum(np.abs(xs) - wide / k * .5 - .012, np.abs(ys + .530) - tall / k * .5 - .014)
    lay(print_, np.clip(-patch * k * .5 + .5, 0, 1) * (1 - px(blade)), INK + 2)
    lay(print_, text, WHITE)
    # Cut out the panels.
    size = 2048
    cw, ch = size // 3 * 2, size
    atlas = np.zeros((size * 2, size * 2, 3), np.float32)
    ribs = (8, 8, 12)
    for n, panel in enumerate(meta['panels']):
        c, r = panel['cols'], panel['rows']
        grid = np.array(panel['grid'], np.float32).reshape(r + 1, c + 1, 2)
        left = int(round(n * size * 2 / 3))
        right = int(round((n + 1) * size * 2 / 3))
        cw = right - left
        # Undo the small margin src/pilot.js leaves round every cell.
        u = np.clip(((np.arange(cw) + .5) / cw - .004) / .992, 0, 1).astype(np.float32)
        v = np.clip(((np.arange(size) + .5) / size - .004) / .992, 0, 1).astype(np.float32)
        U, W = np.meshgrid(u, v)
        # Not cv2.remap: it rounds to 1/32 of a cell, which shows as hatching.
        at = np.stack([map_coordinates(grid[..., i], (W * r, U * c), order=1, mode='nearest') for i in (0, 1)], 2)
        mx, my = (at[..., 0] - x0) * k, (y0 - at[..., 1]) * k
        for row, art in enumerate((print_, plain)):
            cell = cv2.remap(art, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            if row: cell *= .86
            # Metres per unit of u and v, for sewing of an even width.
            du = np.linalg.norm(at[:, -1] - at[:, 0], axis=1)[:, None] + .02
            dv = np.linalg.norm(at[-1] - at[0], axis=1)[None] + .02
            rib = np.abs(U * ribs[n] - np.round(U * ribs[n])) / ribs[n] * du
            inner = (U > .02) & (U < .98)
            cell *= (1 - .42 * np.clip(1.6 - rib / .0026, 0, 1) * inner)[..., None]
            thread = (np.abs(rib - .0062) < .0010) & (np.sin(W * dv * 2 * np.pi / .011) > -.1) & inner
            lay(cell, thread * .30, ICE)
            free = np.minimum((1 - U) * du, (1 - W) * dv) if n < 2 else (1 - W) * dv
            lay(cell, np.clip(1.5 - free / .011, 0, 1), PALE)
            lay(cell, np.clip(1.5 - np.abs(free - .017) / .0022, 0, 1), INK)
            atlas[row * size:(row + 1) * size, left:right] = cell
    return np.clip(atlas, 0, 255).astype(np.uint8)


def canopy():
    size = 4096
    out = np.zeros((size, size, 3), np.float32)
    out[:] = INK
    word = lettering(300)
    h = int(.476 * size)
    u = ((np.arange(size) + .5) / size - .5) / .498
    t = (np.arange(h) + .5) / h
    U, V = np.meshgrid(u.astype(np.float32), t.astype(np.float32))
    a = np.abs(U)
    x, y = a * 4.25, V * 3.0                      # metres from the middle, and aft
    pxx = size * .498 / 4.25                      # pixels per metre across
    pyy = h / 3.0
    px = lambda d: np.clip(d * (pxx + pyy) / 2 + .5, 0, 1)
    for row in range(2):
        ground = terrain(size, h, (-3500, 420, 3500, -2650) if row == 0 else (-3400, -1100, 3400, -4300))
        line = contours(ground, 120, 10, 19)
        art = np.empty((h, size, 3), np.float32)
        art[:] = INK + 3
        # Swept tips, and a slim arrow over the middle cells.
        blade = side(x, y, 2.45, 0, 3.35, 3.0) * -1
        arrow = np.minimum(side(x, y, 0, .62, 2.05, 2.02), -side(x, y, 0, .98, 2.05, 2.16))
        fade = .5 + .5 * step(.0, 1.1, -blade)
        lay(art, line * fade * .85, ICE)
        lay(art, px(blade), ICE)
        lay(art, px(blade) * line * .85, INK + 4)
        lay(art, px(.022 - np.abs(blade + .13)), PALE)
        lay(art, px(np.minimum(arrow, 2.0 - x)), ICE)
        # Nose and hem.
        lay(art, px(.115 - y), ICE)
        lay(art, px(.012 - np.abs(y - .16)), PALE)
        lay(art, px(y - 2.955), PALE)
        if row:
            text = np.zeros((h, size), np.float32)
            wide = 1.15 * pxx
            tall = stamp(text, size / 2, 2.36 * pyy, wide, word, flip=True)
            text = cv2.resize(text, (size, h))
            clear = np.maximum(x - .66, np.abs(y - 2.36) - tall / pyy * .5 - .07)
            lay(art, np.clip(.5 - clear * pxx * .3, 0, 1), INK + 3)
            lay(art, text, WHITE)
        # Seams at every rib, loaded ones doubled.
        cell = (U + 1) * 9
        rib = np.abs(cell - np.round(cell)) / 9 * 4.25
        loaded = np.round(cell) % 2 == 0
        art *= (1 - .40 * np.clip(1.5 - rib / .008, 0, 1))[..., None]
        lay(art, (np.abs(rib - .021) < .0035) * loaded * .22, ICE)
        # Crossports and chordwise panel seams show through as faint lines.
        for s in (.9, 1.8, 2.5): art *= (1 - .18 * np.clip(1.5 - np.abs(y - s) / .006, 0, 1))[..., None]
        if row: art *= .94
        top = int(round((.002 + .48 * row) * size))
        out[top:top + h] = art
        if row == 0: out[top + h:int(.482 * size)] = art[-1]
        else: out[top + h:int(.97 * size)] = art[-1]
    out[int(.972 * size):] = 255
    return np.clip(out, 0, 255).astype(np.uint8)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, art in (('wings', suit()), ('canopy', canopy())):
        for tail, size, q in (('', 2048, 86), ('-low', 1024, 78)):
            data = webp(art, size, q)
            open(os.path.join(OUT, name + tail + '.webp'), 'wb').write(data)
            print('%s%s.webp %.0f kB' % (name, tail, len(data) / 1e3))
        cv2.imwrite('/tmp/%s.png' % name, cv2.resize(art, (1400, 1400), interpolation=cv2.INTER_AREA)[..., ::-1])
