"""Quaking aspen, drawn instead of scanned: round leaves on long stalks, and white bark with black eyes.
paint() writes the leaf and the bark; spray() is one bough, a unit long on +X, for foliage.py."""
import numpy as np, cv2
LEAF, WOOD, STRIP = '/tmp/fr/aspen-leaf.png', '/tmp/fr/aspen-wood.png', '/tmp/fr/aspen-bark.png'
def soft(shape, cell, g, stretch=(1, 1)):
    """Smooth noise around 0, features of about `cell` dots."""
    h, w = shape; s = g.normal(0, 1, (max(2, int(h / cell / stretch[0]) + 2), max(2, int(w / cell / stretch[1]) + 2))).astype(np.float32); return cv2.resize(s, (w, h), interpolation=cv2.INTER_CUBIC)
def paint():
    g = np.random.default_rng(5); n = 256; sheet = np.zeros((2 * n, 2 * n, 3), np.float32)
    # Four leaves: fresh, darker, yellowish, and the pale side that shows when it trembles.
    for i, c in enumerate(((112, 134, 55), (94, 118, 47), (136, 143, 56), (148, 160, 104))):
        y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n; v = np.abs(y - .5); im = np.ones((n, n, 3), np.float32) * np.array(c, np.float32)
        im *= (1 + .05 * soft((n, n), 60, g) + .03 * soft((n, n), 9, g))[..., None]
        ribs = np.zeros((n, n), np.float32); cv2.line(ribs, (0, n // 2), (int(n * .97), n // 2), 1., 4, cv2.LINE_AA)
        for k in range(6):
            a = .10 + .14 * k
            for s in (-1, 1): cv2.line(ribs, (int(a * n), n // 2), (int((a + .24) * n), int(n / 2 + s * n * (.42 - .045 * k))), .55, 2, cv2.LINE_AA)
        ribs = cv2.GaussianBlur(ribs, (0, 0), 1.2)[..., None]; im = im * (1 - ribs * .5) + ribs * .5 * np.array((176, 190, 110)); im *= (1.04 - .18 * np.clip(v / .5, 0, 1) ** 3)[..., None]
        sheet[i // 2 * n:i // 2 * n + n, i % 2 * n:i % 2 * n + n] = im
    cv2.imwrite(LEAF, np.clip(sheet, 0, 255).astype(np.uint8)[..., ::-1])
    cv2.imwrite(STRIP, bark(4096, 128, g, True)); cv2.imwrite(WOOD, cv2.rotate(bark(1024, 512, g, False), cv2.ROTATE_90_COUNTERCLOCKWISE))
def bark(W, H, g, foot):
    """Along the trunk to the right, round it downwards. One dot is about four millimetres."""
    S = 2; w, h = W * S, H * S; base = np.array((190, 187, 167), np.float32); im = np.ones((h, w, 3), np.float32) * base
    im *= (1 + .045 * soft((h, w), 90, g) + .035 * soft((h, w), 14, g, (3, 1)) + .02 * soft((h, w), 4, g, (4, 1)))[..., None]
    tint = np.clip(soft((h, w), 130, g) * .5 + .2, 0, 1)[..., None]; im = im * (1 - tint * .35) + im * np.array((.96, 1.0, .88), np.float32) * tint * .35
    dark = np.zeros((h, w), np.float32)
    for _ in range(int(W * H / 420)):                                 # lenticels: short dashes round the trunk
        x, y, L = g.integers(w), g.integers(h), g.integers(3, 16) * S; cv2.line(dark, (int(x), int(y)), (int(x + g.integers(-2, 3)), int(y + L)), float(g.uniform(.15, .5)), int(g.integers(1, 3)), cv2.LINE_AA)
    n = int(W * H / 9000) + 4
    for i in range(n):                                                # eyes, where branches have dropped off
        x, y = (g.uniform(.06, .9) if foot else g.uniform(0, 1)) * w, g.uniform(.1, .9) * h; r = g.uniform(6, 13) * S; q = g.uniform(.36, .6); lay = np.zeros((h, w), np.float32)
        c = (int(x), int(y)); cv2.ellipse(lay, c, (int(r * q), int(r)), float(g.normal(0, 8)), 0, 360, 1., -1, cv2.LINE_AA)
        # The brow: a dark fold that droops on both sides.
        p = np.array([[x + r * (.55 - 1.5 * abs(t) ** 1.4), y + t * r * 1.9] for t in np.linspace(-1, 1, 15)]); cv2.polylines(lay, [p.astype(np.int32)], False, .85, int(max(2, r * .20)), cv2.LINE_AA)
        dark = np.maximum(dark, cv2.GaussianBlur(lay, (0, 0), 1.1 * S)); cv2.ellipse(dark, c, (int(max(1, r * q * .4)), int(r * .42)), 0, 0, 360, .62, -1, cv2.LINE_AA)
    if foot:                                                          # the foot of an old trunk is furrowed and nearly black
        x = np.arange(w, dtype=np.float32) / w; fall = np.clip(1 - x / .085, 0, 1) ** .8 + .3 * np.clip(1 - x / .16, 0, 1); crack = np.clip(soft((h, w), 7, g, (1, 7)) * .8 + soft((h, w), 22, g, (1, 5)) * .5 + .1, 0, 1); dark = np.maximum(dark, np.clip(fall[None] * (.25 + crack), 0, .92))
    im = im * (1 - dark[..., None] * .93) + np.array((38, 36, 32), np.float32) * dark[..., None] * .93
    return cv2.resize(np.clip(im, 0, 255).astype(np.uint8), (W, H), interpolation=cv2.INTER_AREA)[..., ::-1]
def spray(seed=3):
    """Triangles, texture places and which are leaves, in game axes."""
    g = np.random.default_rng(seed); P, U, L = [], [], []; sag = lambda x: -.10 * x * x
    def stick(a, b, r):
        d = np.subtract(b, a); d = d / np.linalg.norm(d); e = np.cross(d, (.3, .9, .2)); e /= np.linalg.norm(e); f = np.cross(d, e)
        for q in range(3):
            u, v = (np.cos(q * 2.094) * e + np.sin(q * 2.094) * f) * r, (np.cos(q * 2.094 + 2.094) * e + np.sin(q * 2.094 + 2.094) * f) * r
            P.append([a + u, a + v, b + u * .6]); P.append([a + v, b + v * .6, b + u * .6]); U.extend([[(.5, .5)] * 3] * 2); L.extend([False] * 2)
    shape = [(0, 0), (.06, .26), (.24, .46), (.48, .50), (.72, .37), (.88, .17), (1, 0)]     # half of the outline, stalk to tip
    def leaf(at, way, face, size):
        way = way / np.linalg.norm(way); face = face - way * face.dot(way); face /= np.linalg.norm(face); side = np.cross(way, face); k = int(g.choice(4, p=(.42, .30, .14, .14))); o = np.array([k % 2, 1 - k // 2]) * .5; fold = g.uniform(.05, .22); curl = g.uniform(-.18, .10)
        p = lambda x, y: at + size * (way * x + side * y + face * (fold * abs(y) + curl * x * x)); t = lambda x, y: tuple(o + np.array([.02 + .96 * x, .5 + .94 * y]) * .5)
        for s in (-1, 1):
            for (a, b), (c, d) in zip(shape[:-1], shape[1:]):
                if b: P.append([p(a, 0), p(a, s * b), p(c, s * d)]); U.append([t(a, 0), t(a, s * b), t(c, s * d)]); L.append(True)
                if a != c and c < 1: P.append([p(a, 0), p(c, s * d), p(c, 0)]); U.append([t(a, 0), t(c, s * d), t(c, 0)]); L.append(True)
                elif c == 1 and b: P.append([p(a, 0), p(c, 0), p(a, s * b)]); U.append([t(a, 0), t(c, 0), t(a, s * b)]); L.append(True)
    def tuft(at, along, m):
        for _ in range(m):
            out = along * g.uniform(0, .8) + g.normal(0, 1, 3) * (1, .8, 1); out[1] -= .35; out /= np.linalg.norm(out); stalk = g.uniform(.018, .042); q = at + out * stalk; stick(at, q, .0009)
            face = g.normal(0, 1, 3) * (1, .8, 1); leaf(q, out * .6 + (0, -.55, 0) + g.normal(0, .25, 3), face, g.uniform(.040, .060))
    x = np.linspace(.13, .92, 9)
    for a, b in zip(x[:-1], x[1:]): stick(np.array([a, sag(a), 0]), np.array([b, sag(b), 0]), .0036 * (1.08 - a))
    n = 13
    for i in range(n):
        t = .10 + .80 * (i + g.uniform(.1, .9)) / n; yaw = (-1) ** i * g.uniform(.5, 1.15); lift = float(np.clip(g.normal(.10, .38), -.6, .8)); size = min(g.uniform(.15, .30) * (1.10 - .62 * t), .205 / np.sin(abs(yaw))); a = np.array([t, sag(t), 0]); d = np.array([np.cos(yaw) * np.cos(lift), np.sin(lift), -np.sin(yaw) * np.cos(lift)]); b = a + d * size; stick(a, b, .0017)
        for u in np.linspace(.28, 1, max(3, int(size / .055))): tuft(a + (b - a) * u, d, int(g.integers(4, 7)))
    for u in np.linspace(.42, .93, 9): tuft(np.array([u, sag(u), 0]), np.array([1., 0, 0]), int(g.integers(2, 5)))
    return np.array(P, np.float32), np.array(U, np.float32), np.array(L)
if __name__ == '__main__': paint(); P, U, L = spray(); print(len(P), int(L.sum()), P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0))
