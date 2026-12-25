"""Write the baked world into public/world."""
import numpy as np, cv2, gzip, json, sys, os, glob
sys.path.insert(0, 'tools/mountain')
from layout import *
from shape import curve, near
os.makedirs('public/world', exist_ok=True); out = 'public/world/'
# What highland.py leaves: maps of 2048 by 3072 cells.
T = '/tmp/mt/high_'; d = np.load('/tmp/mt/stage3.npz'); m = np.load(T + 'maps.npz')
def heights(h, name, q):
    """Predict each sample from its neighbours, then gzip the residual bytes."""
    v = np.round((h + 512) / q).astype(np.int32); p = np.zeros_like(v)
    p[1:, 1:] = v[1:, :-1] + v[:-1, 1:] - v[:-1, :-1]; p[0, 1:] = v[0, :-1]; p[1:, 0] = v[:-1, 0]
    e = (v - p).astype(np.int32); e = ((e << 1) ^ (e >> 31)).astype(np.uint16)
    raw = (e & 255).astype(np.uint8).tobytes() + (e >> 8).astype(np.uint8).tobytes()
    open(out + name, 'wb').write(gzip.compress(raw, 9, mtime=0)); return raw
heights(d['h'], 'near.bin', .08); heights(d['far'], 'far.bin', .4)
u8 = lambda a: np.clip(a * 255 + .5, 0, 255).astype(np.uint8)
def image(rgb, name, q): cv2.imwrite(out + name, rgb[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, q])
g = np.load(T + 'ground.npy'); image(g, 'ground.webp', 84); image(cv2.resize(g, (2048, 3072), interpolation=cv2.INTER_AREA), 'ground-low.webp', 82)
image(np.load(T + 'fargound.npy'), 'far-ground.webp', 84)
# Four plain grey pictures on top of each other. WebP halves the resolution of
# colour, which would leave blocky edges on snow and shade.
def tiles(maps, name, q):
    for part, end in ((np.s_[:N], ''), (np.s_[N:], '-south')):          # two files, because a phone may not unpack a picture that has it all
        if len(maps[0][part]): cv2.imwrite(out + name + end + '.webp', np.vstack([u8(a[part]) for a in maps]), [cv2.IMWRITE_WEBP_QUALITY, q])
tiles([m['rock'], np.maximum(m['scree'], m['bed']), m['snow'], m['lush']], 'cover', 80)          # `lush`: the green parts of the red country
tiles([m['sun'], m['sky'], m['wood'], np.load(T + 'treeshade.npy')], 'light', 86)          # sun, sky, forest, shade of single trees
tiles([m['far_sun'], m['far_sky'], np.load(T + 'farwoods.npy')], 'far-light', 80)
# offset to the nearest trail or road, within 12 m, so its edges stay crisp up close
w = np.load(T + 'ways.npz'); cv2.imwrite(out + 'ways.webp', np.dstack([u8(w['road'] * 1.0), u8(np.clip(w['way'][..., 1] / 24 + .5, 0, 1)), u8(np.clip(w['way'][..., 0] / 24 + .5, 0, 1))]), [cv2.IMWRITE_WEBP_QUALITY, 101])
for n in ('trees', 'rocks'): open(out + n + '.bin', 'wb').write(gzip.compress(open(T + n + '.bin', 'rb').read(), 9, mtime=0))
print({os.path.basename(f): os.path.getsize(f) // 1024 for f in sorted(glob.glob(out + '*'))})
