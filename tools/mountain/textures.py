"""Detail textures from Poly Haven scans, and the sky from a Poly Haven photograph (all CC0)."""
import numpy as np, cv2, sys, os
sys.path.insert(0, 'tools/mountain')
from layout import SUN
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
A = '/tmp/as/a/'; S = 1024; out = 'public/world/'
os.makedirs(out, exist_ok=True)
# name, resolution, strength of the colour detail, blur radius that hides tiling
LAYERS = [('marble_cliff_01', '2k', .85, 110), ('rock_face_03', '2k', 1.15, 160), ('forrest_ground_01', '2k', .95, 90), ('aerial_grass_rock', '2k', 1.1, 90),
          ('river_small_rocks', '2k', 1.0, 90), ('forrest_ground_03', '1k', 1.0, 90), ('brown_mud_rocks_01', '1k', 1.0, 90), ('snow_02', '1k', .8, 60),
          ('weathered_planks', '1k', .9, 200), ('weathered_plank_siding', '1k', .9, 200), ('roof_slates_03', '1k', 1.0, 200), ('old_stone_wall', '1k', 1.0, 200)]
lin = lambda s: np.where(s < .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
cs, ns = [], []
for n, res, k, r in LAYERS:
    g = lambda m: cv2.resize(cv2.imread(A + '%s/%s/%s_%s_%s.jpg' % (n, res, n, m, res)), (S, S), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    if n == 'roof_slates_03': whole = g; g = lambda m: cv2.resize(whole(m)[70:], (S, S), interpolation=cv2.INTER_AREA)      # leave the ridge capping out of the tile
    c = lin(g('diff')); pad = cv2.copyMakeBorder(c, 512, 512, 512, 512, cv2.BORDER_WRAP); low = cv2.resize(cv2.GaussianBlur(cv2.resize(pad, (256, 256), interpolation=cv2.INTER_AREA), (0, 0), r / 8), pad.shape[:2])[512:-512, 512:-512]
    ratio = c / np.maximum(low, .004); lum = ratio @ np.array([.07, .72, .21], np.float32); ratio = lum[..., None] + (ratio - lum[..., None]) * (.30 if 'cliff' in n or 'face' in n else .75)   # the ground photo owns the hue
    ratio = 1 + (ratio - 1) * k; cs.append(np.clip(np.sqrt(np.clip(ratio, 0, 4) / 4), 0, 1))
    nm, d = g('nor_gl'), g('disp')[..., 1]; d = (d - np.percentile(d, 1)) / max(1e-3, np.percentile(d, 99) - np.percentile(d, 1))
    ns.append(np.stack([np.clip(d, 0, 1), nm[..., 1], nm[..., 2]], -1))      # stored BGR: height, y, x
c, n = np.vstack(cs), np.vstack(ns)
for q, tag in ((1, ''), (2, '-low')):
    f = lambda a: cv2.resize(a, (S // q, S * len(LAYERS) // q), interpolation=cv2.INTER_AREA) if q > 1 else a
    cv2.imwrite(out + 'detail%s.webp' % tag, (f(c) * 255 + .5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 80]); cv2.imwrite(out + 'relief%s.webp' % tag, (f(n) * 255 + .5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 84])

# --- sky -------------------------------------------------------------------
h = cv2.imread(A + 'kloofendal_48d_partly_cloudy_puresky/kloofendal_48d_partly_cloudy_puresky_2k.hdr', cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32)
if h.shape[1] != 2048: h = cv2.resize(h, (2048, 1024))
y, x = np.unravel_index(np.argmax(cv2.GaussianBlur(h.sum(-1), (0, 0), 3)), h.shape[:2]); el = 90 - (y + .5) / 1024 * 180; print('sun at', el, 'deg', h.max(), 'px', x, y)
s = np.array(SUN) / np.linalg.norm(SUN); want = np.degrees(np.arcsin(s[1])); az = np.arctan2(s[2], s[0])
W, H = 4096, 1024; u = (np.arange(W) + .5) / W; v = (np.arange(H) + .5) / H
a = (u - .5) * 2 * np.pi; e = -3 + 93 * (1 - v) ** 1.6                          # more rows near the horizon
src_e = np.where(e < want, e * el / want, el + (e - want) * (90 - el) / (90 - want))
from shape import fbm
AA, EE = np.meshgrid(a, src_e); px = (x + .5 + (AA - az) / (2 * np.pi) * 2048) % 2048; py = (90 - EE) / 180 * 1024
wx = np.cos(AA) * 900 * np.cos(np.radians(EE)); wz = np.sin(AA) * 900 * np.cos(np.radians(EE)); yy = EE * 14
n1 = fbm(wx + yy, wz - yy * .7, 34, 5, .6, 401); n2 = fbm(wx - yy * .6, wz + yy, 30, 5, .6, 402)
big = cv2.copyMakeBorder(h, 0, 0, 64, 64, cv2.BORDER_WRAP); smp = lambda X, Y: cv2.remap(big, (X + 64 - .5).astype(np.float32), (Y - .5).astype(np.float32), cv2.INTER_CUBIC)
base = np.maximum(smp(px, py), 0); lum = base.mean(-1); sat = 1 - base.min(-1) / np.maximum(base.max(-1), 1e-4)
cloud = np.clip((.52 - sat) / .30, 0, 1); cloud = cv2.GaussianBlur(cloud, (0, 0), 5) * np.clip((EE - 1) / 4, 0, 1)
fine = np.maximum(smp((px + 3.4 * n1 * cloud) % 2048, py + 3.4 * n2 * cloud), 0)                      # frayed edges the photo is too small to hold
sharp = fine + .7 * (fine - cv2.GaussianBlur(fine, (0, 0), 2.2)) * cloud[..., None]
sky = np.clip(sharp * (1 + .10 * n1 * cloud)[..., None], 0, None)
ang = np.degrees(np.arccos(np.clip(np.cos(np.radians(e))[:, None] * np.cos(a - az) * np.cos(np.radians(want)) + np.sin(np.radians(e))[:, None] * np.sin(np.radians(want)), -1, 1)))
glow = np.median(sky[(ang > 5) & (ang < 6.5)], 0); w = np.clip((ang - 5) / 6, 0, 1)[..., None]; w = w * w * (3 - 2 * w)
calm = cv2.GaussianBlur(np.minimum(base, glow * 1.5).astype(np.float32), (0, 0), 7); sky = calm + (sky - calm) * w                   # no sharpening halo beside the sun
k = np.clip((6 - ang) / 5, 0, 1)[..., None]; cap = glow * 1.7 * (1 + 1.4 * k ** 2 + .10 * np.maximum(ang[..., None] - 3, 0) ** 2); sky = cap * sky / (cap ** 3 + sky ** 3) ** (1 / 3)
soft = cv2.blur(cv2.copyMakeBorder(sky.astype(np.float32), 0, 0, 500, 500, cv2.BORDER_WRAP), (701, 9))[:, 500:-500]; q = np.clip((6.5 - EE) / 4, 0, 1)[..., None]; sky = sky + (soft - sky) * q
print('zenith', sky[5].mean(0), 'horizon', sky[int(H * .93)].mean(0), 'cloud p99', np.percentile(sky, 99.5))
enc = np.sqrt(np.clip(sky, 0, 4) / 4)
cv2.imwrite(out + 'sky.webp', (enc[..., ::-1] * 255 + .5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 97]); cv2.imwrite(out + 'sky-low.webp', (cv2.resize(enc, (2048, 512), interpolation=cv2.INTER_AREA)[..., ::-1] * 255 + .5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 95])          # any less and the clear blue falls into squares
