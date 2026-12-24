"""Photograph the cut branches: colour, normal and alpha for the near trees."""
import bpy, glob, sys, math, os, numpy as np
from mathutils import Vector
SRC = '/tmp/as/a/%s/1k/textures/%s'
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.use_denoising = False; s.cycles.transparent_max_bounces = 24; s.cycles.max_bounces = 0; s.render.film_transparent = True
    s.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'; s.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; s.render.image_settings.color_depth = '16'
    v = s.view_layers[0]; v.use_pass_diffuse_color = v.use_pass_normal = v.use_pass_ambient_occlusion = v.use_pass_position = True
    w = bpy.data.worlds.new('w'); s.world = w; return s
_im = {}
def material(name, tex, alpha=None, two=True, tint=None, sat=1.0, val=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
    out, d, t = N('ShaderNodeOutputMaterial'), N('ShaderNodeBsdfDiffuse'), N('ShaderNodeTexImage'); t.image = bpy.data.images.load(tex, check_existing=True)
    h = N('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = sat; h.inputs['Value'].default_value = val
    L(t.outputs[0], h.inputs['Color']); c = h.outputs[0]
    if tint:
        x = N('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; L(c, x.inputs[6]); x.inputs[7].default_value = (*tint, 1); c = x.outputs[2]
    L(c, d.inputs[0]); L(d.outputs[0], out.inputs[0]); return m
def mesh(name, npz, mats):
    q = np.load(npz); p = q['p'].reshape(-1, 3); n = len(p) // 3; m = bpy.data.meshes.new(name)
    m.from_pydata([], [], []) if False else None
    m.vertices.add(len(p)); m.vertices.foreach_set('co', p.ravel()); m.loops.add(len(p)); m.loops.foreach_set('vertex_index', np.arange(len(p), dtype=np.int32))
    m.polygons.add(n); m.polygons.foreach_set('loop_start', np.arange(0, len(p), 3, dtype=np.int32)); 
    m.uv_layers.new(); m.uv_layers[0].data.foreach_set('uv', q['uv'].reshape(-1, 2).ravel())
    for x in mats: m.materials.append(x)
    m.polygons.foreach_set('material_index', q['leaf'].astype(np.int32)); m.update(); m.validate(); return m, float(q['reach'])
def camera(s, eye, look, up, width, w, h):
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(c); s.camera = c; c.data.type = 'ORTHO'; c.data.ortho_scale = width; c.data.clip_end = 500
    f = (Vector(look) - Vector(eye)).normalized(); r = f.cross(Vector(up)).normalized(); u = r.cross(f)
    from mathutils import Matrix
    c.matrix_world = Matrix(((r.x, u.x, -f.x, eye[0]), (r.y, u.y, -f.y, eye[1]), (r.z, u.z, -f.z, eye[2]), (0, 0, 0, 1))); s.render.resolution_x = w; s.render.resolution_y = h; return c
def read(path):
    import OpenEXR
    with OpenEXR.File(path, separate_channels=True) as f: ch = {k: v.pixels for q in f.parts for k, v in q.channels.items()}
    g = lambda s: np.stack([ch['ViewLayer.%s' % x] for x in s], -1).astype(np.float32)
    return dict(rgb=g(['Diffuse Color.R', 'Diffuse Color.G', 'Diffuse Color.B']), n=g(['Normal.X', 'Normal.Y', 'Normal.Z']), a=ch['ViewLayer.Combined.A'].astype(np.float32), ao=ch['ViewLayer.Ambient Occlusion.R'].astype(np.float32), pos=g(['Position.X', 'Position.Y', 'Position.Z']))
FIR = 'fir_sapling_medium', 'fir_sapling_medium_%s_diff_1k.jpg'; PINE = 'pine_sapling_medium', 'pine_sapling_medium_%s_diff_1k.jpg'
def sets():
    tx = lambda p, k: SRC % (p[0], p[1] % k)
    return dict(fir=[material('fb', tx(FIR, 'branches')), material('ft', tx(FIR, 'twigs'))], pine=[material('pb', tx(PINE, 'bark')), material('pt', tx(PINE, 'twig'))])
if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1:]
    for nm in names:
        s = reset(); s.cycles.samples = 48; mt = sets(); m, reach = mesh(nm, '/tmp/fr/%s.npz' % nm, mt['pine' if nm.startswith('pine') else 'fir'])
        o = bpy.data.objects.new(nm, m); s.collection.objects.link(o)
        p = np.load('/tmp/fr/%s.npz' % nm)['p']; zc = float(np.median(p[..., 2]))
        for view, eye, up in (('top', (reach / 2, 0, 9), (0, 1, 0)), ('side', (reach / 2, -9, zc), (0, 0, 1))):
            look = (reach / 2, 0, 0) if view == 'top' else (reach / 2, 0, zc)
            camera(s, eye, look, up, reach * 1.06, 1024, 448); s.render.filepath = '/tmp/fr/%s_%s.exr' % (nm, view); bpy.ops.render.render(write_still=True)
