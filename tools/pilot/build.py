"""Builds the pilot: mesh, joint weights, baked textures and both GLB files.

    pip install numpy scikit-image fast-simplification xatlas pillow opencv-python
    python3 tools/pilot/build.py          # everything, about four minutes
    python3 tools/pilot/build.py --quick  # rough mesh and small textures

sculpt.c holds the shape and the paint. The joints below are the same fifteen
that the animation, cloth, ragdoll and replay move. src/pilot.js finds them by
name, and test/pilot-rig.test.js pins their positions.
"""
import argparse, ctypes, json, os, struct, subprocess, sys, tempfile, time
import cv2
import numpy as np
import fast_simplification
import xatlas
from PIL import Image, ImageDraw, ImageFont
from skimage import measure

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, '..', '..', 'public')
fp = ctypes.POINTER(ctypes.c_float)
f = ctypes.c_float

# name, parent, rest offset from the parent
S, H = (.176, .365, 0), (.088, -.026, 0)
JOINTS = [('Pelvis', None, (0, 0, 0)), ('Torso', 0, (0, .081, 0)), ('Helmet', 1, (0, .5, -.013)), ('Container', 1, (0, 0, 0))]
for side, x in (('L', -1), ('R', 1)):
    n = len(JOINTS)
    JOINTS += [('Upper' + side, 1, (x * S[0], S[1], 0)), ('Lower' + side, n, (0, -.302, 0)), ('Glove' + side, n + 1, (0, -.267, 0)),
               ('Thigh' + side, 0, (x * H[0], H[1], 0)), ('Shin' + side, n + 3, (0, -.42, 0)), ('Boot' + side, n + 4, (0, -.406, 0))]
ARM, LEG = np.radians(42), np.arcsin(.12187)


def library():
    out = os.path.join(tempfile.gettempdir(), 'fall-line-sculpt.so')
    subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-shared', '-fPIC', os.path.join(HERE, 'sculpt.c'), '-o', out, '-lm'])
    return ctypes.CDLL(out)


L = library()
ptr = lambda a: a.ctypes.data_as(fp)


def lettering(size=240, word='BAKER', gap=.11):
    """The name, slanted and spaced, as a tight mask. Shared by every label."""
    font = None
    for path in ('/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat-Italic[wght].ttf',):
        if os.path.exists(path):
            font = ImageFont.truetype(path, size)
            font.set_variation_by_axes([800])
    font = font or ImageFont.truetype('DejaVuSans-BoldOblique.ttf', size)
    im = Image.new('L', (size * 7, size * 2))
    d, x = ImageDraw.Draw(im), size // 4
    for ch in word:
        d.text((x, size // 4), ch, font=font, fill=255)
        x += d.textlength(ch, font=font) + size * gap
    a = np.array(im)
    ys, xs = np.where(a > 8)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def rot(axis, a):
    c, s = np.cos(a), np.sin(a)
    m = np.eye(4)
    i, j = {'x': (1, 2), 'z': (0, 1)}[axis]
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


def bind_matrices():
    """World matrix of every joint in the pose the body is sculpted in."""
    out = []
    for name, parent, offset in JOINTS:
        m = np.eye(4)
        m[:3, 3] = offset
        s = -1 if name.endswith('L') else 1
        if name.startswith('Upper'): m = m @ rot('z', s * ARM)
        if name.startswith('Thigh'): m = m @ rot('z', s * LEG)
        out.append(m if parent is None else out[parent] @ m)
    return out


def surface(part, lo, hi, h):
    n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
    vol = np.empty(tuple(n), np.float32)
    L.grid(f(lo[0]), f(lo[1]), f(lo[2]), f(h), *map(int, n), part, ptr(vol))
    p, t, _, _ = measure.marching_cubes(vol, 0)
    p = (p * h + lo).astype(np.float32)
    # Keep the skin only: no pockets sealed inside the body.
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([t[:, :2], t[:, 1:]])
    k, label = connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(p),) * 2), directed=False)
    size = np.bincount(label[t[:, 0]], minlength=k)
    t = t[label[t[:, 0]] == size.argmax()]
    used, t = np.unique(t, return_inverse=True)
    return p[used], t.reshape(-1, 3).astype(np.int32)


def settle(p, part, steps=4):
    """Pull vertices exactly onto the sculpt after decimation."""
    p = np.ascontiguousarray(p, np.float32)
    n, d = np.empty_like(p), np.empty(len(p), np.float32)
    for _ in range(steps):
        L.normals(ptr(p), len(p), part, f(.002), ptr(n))
        L.distances(ptr(p), len(p), part, 0, ptr(d))
        p = np.ascontiguousarray(p - n * np.clip(d, -.002, .002)[:, None] * .8, np.float32)
    return p


def lighten(p, t, faces, part):
    q, u = fast_simplification.simplify(p, t, target_count=faces, agg=4)
    q = settle(q, part, 2)
    a, b, c = q[u[:, 0]], q[u[:, 1]], q[u[:, 2]]
    keep = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-10
    return q, u[keep].astype(np.int32)


def smooth_normals(p, part):
    p, n = np.ascontiguousarray(p, np.float32), np.empty((len(p), 3), np.float32)
    L.normals(ptr(p), len(p), part, f(.0035), ptr(n))
    return n


def visor_mesh(across, up, wide=1.36):
    lo, hi = f(), f()
    p, n, uv = [], [], []
    o = np.empty(6, np.float32)
    for i in range(across + 1):
        az = (i / across * 2 - 1) * wide
        L.visorEdge(f(az), ctypes.byref(lo), ctypes.byref(hi))
        for j in range(up + 1):
            L.visor(f(az), f(lo.value + (hi.value - lo.value) * j / up), f(.0011), ptr(o))
            p.append(o[:3].copy()); n.append(o[3:].copy()); uv.append((i / across, j / up))
    t = []
    for i in range(across):
        for j in range(up):
            a, b = i * (up + 1) + j, (i + 1) * (up + 1) + j
            t += [(a, a + 1, b + 1), (a, b + 1, b)]
    p, n, t = np.array(p, np.float32), np.array(n, np.float32), np.array(t, np.int32)
    face = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    if (face * n[t[:, 0]]).sum() < 0: t = t[:, ::-1]
    return p, n, np.array(uv, np.float32), t


def unwrap(parts, size):
    """One atlas for body and helmet. parts: [(positions, normals, faces)]"""
    atlas = xatlas.Atlas()
    for p, n, t in parts: atlas.add_mesh(p, t.astype(np.uint32), n)
    c, k = xatlas.ChartOptions(), xatlas.PackOptions()
    c.max_cost, c.normal_deviation_weight, c.normal_seam_weight = 6.0, 1.4, 1.0
    k.resolution, k.padding, k.bilinear, k.blockAlign, k.bruteForce = size, 6 * size // 2048 + 1, True, False, size >= 2048
    atlas.generate(c, k)
    print('  atlas %dx%d, %d charts, %.0f%% used' % (atlas.width, atlas.height, atlas.chart_count, 100 * atlas.utilization))
    out = []
    side = max(atlas.width, atlas.height)
    for i, (p, n, t) in enumerate(parts):
        back, tri, uv = atlas[i]
        out.append((p[back], n[back], uv * np.array([atlas.width, atlas.height]) / side, tri.astype(np.int32)))
    return out


def bake(parts, size, reach):
    """Ask the sculpt about every texel. Returns colour, normal and ORM maps."""
    acc = np.zeros((size, size, 9), np.float32)
    cover = np.zeros((size, size), np.uint8)
    for part, (p, n, uv, t) in enumerate(parts):
        # Rasterize texel centres, with a small skirt so edges filter cleanly.
        px = uv * size - .5
        idx, bar, tri = [], [], []
        for k, (a, b, c) in enumerate(px[t]):
            x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int)
            x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
            det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(det) < 1e-9: continue
            gx, gy = np.meshgrid(np.arange(max(x0, 0), min(x1, size - 1) + 1), np.arange(max(y0, 0), min(y1, size - 1) + 1))
            wb = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / det
            wc = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / det
            wa = 1 - wb - wc
            slack = .75 * max(np.hypot(*(b - a)), np.hypot(*(c - a)), np.hypot(*(c - b))) / abs(det)
            ok = (wa > -slack) & (wb > -slack) & (wc > -slack)
            if not ok.any(): continue
            idx.append(gy[ok] * size + gx[ok]); bar.append(np.stack([wa[ok], wb[ok], wc[ok]], 1)); tri.append(np.full(ok.sum(), k))
        idx, bar, tri = np.concatenate(idx), np.concatenate(bar), np.concatenate(tri)
        # Where skirts overlap, the triangle that really holds the texel wins.
        order = np.argsort(bar.min(1), kind='stable')
        best = np.full(size * size, -1, np.int64)
        best[idx[order]] = order
        pick = best[best >= 0]
        idx, bar, tri = idx[pick], bar[pick], tri[pick]
        inside = np.clip(bar, 0, 1); inside /= inside.sum(1, keepdims=True)
        v = t[tri]
        pos = np.ascontiguousarray((p[v] * inside[..., None]).sum(1), np.float32)
        nor = (n[v] * inside[..., None]).sum(1)
        nor = np.ascontiguousarray(nor / np.linalg.norm(nor, axis=1, keepdims=True), np.float32)
        out = np.empty((len(pos), 9), np.float32)
        L.shade(ptr(pos), ptr(nor), len(pos), part, f(reach[part]), ptr(out))
        # Tangent frame exactly as three.js derives it in the shader.
        e1, e2 = p[v[:, 1]] - p[v[:, 0]], p[v[:, 2]] - p[v[:, 0]]
        d1, d2 = uv[v[:, 1]] - uv[v[:, 0]], uv[v[:, 2]] - uv[v[:, 0]]
        area = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
        face = np.cross(e1, e2); face /= np.linalg.norm(face, axis=1, keepdims=True) + 1e-20
        gu = (np.cross(e2, face) * d1[:, :1] + np.cross(face, e1) * d2[:, :1])
        gv = (np.cross(e2, face) * d1[:, 1:] + np.cross(face, e1) * d2[:, 1:])
        gu -= nor * (gu * nor).sum(1, keepdims=True); gv -= nor * (gv * nor).sum(1, keepdims=True)
        scale = 1 / np.sqrt(np.maximum((gu * gu).sum(1), (gv * gv).sum(1)) + 1e-30)
        m = np.stack([gu * scale[:, None], gv * scale[:, None], nor], 2)
        bad = np.abs(np.linalg.det(m)) < .05
        m[bad] = np.eye(3)
        local = np.linalg.solve(m, out[:, 5:8, None])[..., 0]
        local[bad] = (0, 0, 1)
        local[:, 2] = np.maximum(local[:, 2], .12)
        local /= np.linalg.norm(local, axis=1, keepdims=True)
        out[:, 5:8] = local
        acc.reshape(-1, 9)[idx] = out
        cover.reshape(-1)[idx] = 255
    # Fill the gaps between charts from the nearest texel.
    _, label = cv2.distanceTransformWithLabels(255 - cover, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    table = np.zeros(label.max() + 1, np.int64)
    table[label[cover > 0]] = np.flatnonzero(cover.reshape(-1))
    acc = acc.reshape(-1, 9)[table[label]]
    srgb = np.where(acc[..., :3] < .0031308, acc[..., :3] * 12.92, 1.055 * np.maximum(acc[..., :3], 1e-6) ** (1 / 2.4) - .055)
    to8 = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8)
    return to8(srgb), to8(acc[..., 5:8] * .5 + .5), to8(np.stack([acc[..., 8], acc[..., 3], acc[..., 4]], 2))


def webp(rgb, size, quality):
    if rgb.shape[0] != size: rgb = cv2.resize(rgb, (size, size), interpolation=cv2.INTER_AREA)
    ok, data = cv2.imencode('.webp', rgb[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, quality])
    return data.tobytes()


def write_glb(path, body, helmet, visor):
    chunks, views, accessors = [], [], []
    offset = 0

    def view(data, target=None):
        nonlocal offset
        data += b'\0' * (-len(data) % 4)
        views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(data), **({'target': target} if target else {})})
        chunks.append(data); offset += len(data)
        return len(views) - 1

    def accessor(a, kind, comp, normalized=False, target=34962, bounds=False):
        stride = a.shape[1] * a.dtype.itemsize if a.ndim > 1 else 0
        if a.ndim > 1 and stride % 4: a = np.pad(a, ((0, 0), (0, (4 - stride % 4) // a.dtype.itemsize)))
        v = view(a.tobytes(), target)
        if a.ndim > 1 and a.shape[1] * a.dtype.itemsize != stride: views[v]['byteStride'] = a.shape[1] * a.dtype.itemsize
        acc = {'bufferView': v, 'componentType': comp, 'count': len(a), 'type': kind}
        if normalized: acc['normalized'] = True
        if bounds: acc.update(min=[float(x) for x in a[:, :3].min(0)], max=[float(x) for x in a[:, :3].max(0)])
        accessors.append(acc)
        return len(accessors) - 1

    def mesh(p, n, uv, t, material, w=None):
        at = {'POSITION': accessor(p.astype(np.float32), 'VEC3', 5126, bounds=True),
              'NORMAL': accessor(np.round(np.clip(n, -1, 1) * 32767).astype(np.int16), 'VEC3', 5122, True),
              'TEXCOORD_0': accessor(np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16), 'VEC2', 5123, True)}
        if w is not None:
            top = np.argsort(-w, 1)[:, :4]
            v = np.take_along_axis(w, top, 1)
            v = v / v.sum(1, keepdims=True)
            q = np.floor(v * 255).astype(int)
            q[:, 0] += 255 - q.sum(1)
            top[q == 0] = 0
            at['JOINTS_0'] = accessor(top.astype(np.uint8), 'VEC4', 5121)
            at['WEIGHTS_0'] = accessor(q.astype(np.uint8), 'VEC4', 5121, True)
        small = len(p) < 65536
        i = accessor(t.reshape(-1).astype(np.uint16 if small else np.uint32), 'SCALAR', 5123 if small else 5125, target=34963)
        return {'primitives': [{'attributes': at, 'indices': i, 'material': material}]}

    meshes = [{'name': 'Suit', **mesh(*body[:4], 0, body[4])}, {'name': 'Shell', **mesh(*helmet, 1)}, {'name': 'Visor', **mesh(*visor, 2)}]
    inverse = np.stack([np.linalg.inv(m).T for m in bind_matrices()]).astype(np.float32).reshape(-1, 16)
    ibm = accessor(inverse, 'MAT4', 5126, target=None)
    nodes = []
    for name, parent, at in JOINTS:
        nodes.append({'name': name, 'translation': list(at)})
        if parent is not None: nodes[parent].setdefault('children', []).append(len(nodes) - 1)
    for name, k in (('Shell', 1), ('Visor', 2)):
        nodes[2].setdefault('children', []).append(len(nodes))
        nodes.append({'name': name, 'mesh': k})
    nodes.append({'name': 'Suit', 'mesh': 0, 'skin': 0})
    doc = {
        'asset': {'version': '2.0', 'generator': 'Fall Line tools/pilot/build.py'},
        'scene': 0, 'scenes': [{'nodes': [0, len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes,
        'skins': [{'joints': list(range(len(JOINTS))), 'inverseBindMatrices': ibm, 'skeleton': 0}],
        'materials': [{'name': n, 'pbrMetallicRoughness': {'baseColorFactor': [.02, .024, .03, 1], 'metallicFactor': 0, 'roughnessFactor': r}}
                      for n, r in (('Suit', .7), ('Helmet shell', .2), ('Visor', .05))],
        'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': offset}],
    }
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    blob = b''.join(chunks)
    with open(path, 'wb') as out:
        out.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(blob)))
        out.write(struct.pack('<II', len(text), 0x4e4f534a) + text + struct.pack('<II', len(blob), 0x004e4942) + blob)
    print('  %s: %d + %d + %d triangles, %.2f MB' % (os.path.basename(path), len(body[3]), len(helmet[3]), len(visor[3]), os.path.getsize(path) / 1e6))


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument('--quick', action='store_true')
    ask.add_argument('--out', default=PUBLIC)
    ask.add_argument('--snow', action='store_true', help='what he wears on skis and on a snowboard: rider*.glb')
    opt = ask.parse_args()
    start = time.time()
    say = lambda s: print('%5.0f s  %s' % (time.time() - start, s), flush=True)
    word = np.ascontiguousarray(lettering().astype(np.float32) / 255)
    L.setText(ptr(word), word.shape[1], word.shape[0])
    h = .005 if opt.quick else .0028
    L.setOutfit(int(opt.snow))
    who, wear, wide = ('rider', 'snow', 1.02) if opt.snow else ('pilot', 'suit', 1.36)
    say('meshing')
    body = surface(0, (-.78, -.99, -.27), (.78, .66, .28), h)
    helm = surface(1, (-.13, .53, -.18), (.13, .85, .20), h * .75)
    say('%d + %d triangles sculpted' % (len(body[1]), len(helm[1])))
    head = np.array([0, .581, -.013], np.float32)
    # The first is for every preset but Low.
    os.makedirs(os.path.join(opt.out, 'pilot'), exist_ok=True)
    for name, tail, faces, shell, size, quality in ((who + '-hi.glb', '', 30000, 7000, 2048, 88), (who + '.glb', '-low', 8200, 1700, 1024, 80)):
        if opt.quick: size //= 2
        parts = []
        for k, (mesh, target) in enumerate(((body, faces), (helm, shell))):
            p, t = lighten(*mesh, target, k)
            parts.append((p, smooth_normals(p, k), t))
        parts = unwrap(parts, size)
        w = np.empty((len(parts[0][0]), 16), np.float32)
        q = np.ascontiguousarray(parts[0][0], np.float32)
        L.weights(ptr(q), len(q), ptr(w))
        say(name + ' baking')
        # Bake at twice the size and average down: that is the antialiasing.
        color, normal, orm = bake(parts, size * (1 if opt.quick else 2), (.006, .005))
        for kind, art, q in (('', color, quality), ('-n', normal, quality), ('-s', orm, quality - 8)):
            data = webp(art, size, q)
            open(os.path.join(opt.out, 'pilot', wear + kind + tail + '.webp'), 'wb').write(data)
            print('  %s%s%s.webp %.0f kB' % (wear, kind, tail, len(data) / 1e3))
        shell_part = (parts[1][0] - head,) + parts[1][1:]
        write_glb(os.path.join(opt.out, name), parts[0] + (w,), shell_part, visor_mesh(*((56, 20) if faces > 9000 else (28, 10)), wide))
    say('done')


if __name__ == '__main__':
    main()
