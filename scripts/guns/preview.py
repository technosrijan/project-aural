"""
Pictures of a gun, lit like the game (Cycles): python scripts/guns/preview.py quill out.png [views] [finish]
views: any of left right rear top hip ads three, comma separated.
"""
import math, sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix, Vector, Euler
sys.path.insert(0, str(Path(__file__).parent))
import palette, studio

G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # game axes to blender's


def material(slot, look, glass=False):
    m = bpy.data.materials.new(f's{slot}')
    m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value = look['rough']; p.inputs['Metallic'].default_value = look['metal']
    c = palette.lin(look['color'])
    if look['glow'] > 0:
        p.inputs['Base Color'].default_value = (*c, 1)
        p.inputs['Emission Color'].default_value = (*c, 1); p.inputs['Emission Strength'].default_value = 1.6
        return m
    at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'k'   # r shade/2, g edge, b occlusion
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(at.outputs[0], sep.inputs[0])
    def math_(op, a, b):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    k = math_('MULTIPLY', math_('MULTIPLY', sep.outputs[0], 2.0), math_('ADD', math_('MULTIPLY', sep.outputs[2], 0.75), 0.25))
    mix = nt.nodes.new('ShaderNodeVectorMath'); mix.operation = 'SCALE'; mix.inputs[0].default_value = c; nt.links.new(k, mix.inputs['Scale'])
    e = nt.nodes.new('ShaderNodeMix'); e.data_type = 'RGBA'
    nt.links.new(math_('MULTIPLY', sep.outputs[1], 0.35), e.inputs[0]); nt.links.new(mix.outputs[0], e.inputs[6])
    e.inputs[7].default_value = (*[min(1, x * 1.5 + 0.10) for x in c], 1)
    nt.links.new(e.outputs[2], p.inputs['Base Color'])
    return m


def decal_material(slot, look):
    m = material(slot, look); nt = m.node_tree
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(str(palette.ROOT / 'public/guns/decals.webp'))
    nt.links.new(tx.outputs['Alpha'], nt.nodes['Principled BSDF'].inputs['Alpha'])
    return m


def build(parts, table):
    for b, g in parts.items():
        if b == 'lens': continue
        me = bpy.data.meshes.new(b)
        pos = g['pos'].astype(float); v = np.stack([pos[:, 0], -pos[:, 2], pos[:, 1]], 1)
        me.from_pydata(v.tolist(), [], g['idx'].tolist())
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        col = me.color_attributes.new('k', 'FLOAT_COLOR', 'POINT')
        col.data.foreach_set('color', np.stack([g['shade'] / 2, g['edge'], g['ao'], np.ones(len(pos))], 1).astype(np.float32).ravel())
        used = sorted(set(g['slot'].tolist())); at = {}
        for s in used: at[s] = len(me.materials); me.materials.append((decal_material if b == 'decal' else material)(s, table[s]))
        me.polygons.foreach_set('material_index', [at[s] for s in g['slot'][g['idx'][:, 0]]])
        n = np.stack([g['nor'][:, 0], -g['nor'][:, 2], g['nor'][:, 1]], 1)
        me.normals_split_custom_set_from_vertices(n.tolist())
        if b == 'decal':
            lay = me.uv_layers.new(name='uv'); uv = g['uv'][g['idx'].ravel()].astype(float); uv[:, 1] = 1 - uv[:, 1]
            lay.data.foreach_set('uv', uv.astype(np.float32).ravel())
        ob = bpy.data.objects.new(b, me); bpy.context.scene.collection.objects.link(ob)


def world(rot=None, bg=None):
    w, h = 512, 256
    img = bpy.data.images.new('env', w, h, float_buffer=True)
    az = (np.arange(w) + 0.5) / w * 2 * np.pi - np.pi; el = (np.arange(h) + 0.5) / h * np.pi - np.pi / 2
    A, E = np.meshgrid(az, el)
    # blender's equirect: centre looks along +x... build blender direction, then to game space
    dx, dy, dz = np.cos(E) * np.cos(-A + 0), np.cos(E) * np.sin(-A), np.sin(E)
    d = np.stack([dx, dz, -dy], -1)
    c = studio.radiance(d)
    px = np.ones((h, w, 4), np.float32); px[..., :3] = c
    img.pixels.foreach_set(px.ravel())
    wd = bpy.data.worlds.new('w'); bpy.context.scene.world = wd; wd.use_nodes = True
    nt = wd.node_tree
    tex = nt.nodes.new('ShaderNodeTexEnvironment'); tex.image = img
    bgn = nt.nodes['Background']; nt.links.new(tex.outputs[0], bgn.inputs[0]); bgn.inputs[1].default_value = 0.75
    return wd


def sun(dirn, strength, color):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = strength; l.color = color; l.angle = 0.05
    ob = bpy.data.objects.new('sun', l); bpy.context.scene.collection.objects.link(ob)
    d = Vector((dirn[0], -dirn[2], dirn[1]))
    ob.rotation_mode = 'QUATERNION'; ob.rotation_quaternion = d.to_track_quat('Z', 'Y')


def camera(mat, vfov=None, ortho=None):
    c = bpy.data.cameras.new('c'); ob = bpy.data.objects.new('c', c); bpy.context.scene.collection.objects.link(ob)
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    else: c.sensor_fit = 'VERTICAL'; c.angle_y = vfov
    c.clip_start = 0.005; ob.matrix_world = mat; bpy.context.scene.camera = ob


def shot(parts, key, view, path, size=(1100, 500), finish=0, spp=48, sightY=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    build(parts, palette.looks(key, finish)); world()
    sc.render.engine = 'CYCLES'; sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = size; sc.render.film_transparent = True
    allp = np.concatenate([g['pos'] for b, g in parts.items() if b != 'lens'])
    lo, hi = allp.min(0), allp.max(0); mid = (lo + hi) / 2; L = (hi - lo)[2]; H = (hi - lo)[1]
    look = lambda eye, at: (lambda e, a: Matrix.Translation(e) @ (a - e).to_track_quat('-Z', 'Y').to_matrix().to_4x4())(Vector((eye[0], -eye[2], eye[1])), Vector((at[0], -at[2], at[1])))
    sdir = (-0.45, 1, 0.6)
    asp = size[0] / size[1]
    if view in ('left', 'right'):
        s = -1 if view == 'left' else 1
        camera(look((mid[0] + s * 2, mid[1] + 0.25, mid[2]), mid), ortho=max(L * 1.08, H * asp * 1.1)); sdir = (s * 0.6, 1, 0.6)
    elif view == 'shop':
        camera(look((mid[0] + 2, mid[1] + 0.35, mid[2]), mid), ortho=max(L * 1.04, H * asp * 1.06)); sdir = (0.6, 1, 0.5)
    elif view == 'three': camera(look((mid[0] - 0.75, mid[1] + 0.42, mid[2] + 0.75), mid), vfov=math.radians(max(L * 38, H * 62)))
    elif view == 'top': camera(look((mid[0], 2, mid[2] + 0.4), mid), ortho=L * 1.1)
    elif view == 'optic': camera(look((-0.16, 0.2, 0.26), (0, 0.075, -0.0)), vfov=math.radians(34))
    else:
        ps = palette.pose(key)
        if view == 'hip': P, R = ps['hipP'], ps['hipR']
        else: P, R = [0, -sightY + ps['adsDy'], ps['adsZ']], [0, 0, 0]
        M = Matrix.Translation(P) @ (Matrix.Rotation(R[1], 4, 'Y') @ Matrix.Rotation(R[0], 4, 'X') @ Matrix.Rotation(R[2], 4, 'Z'))
        # the gun stays put and the eye moves: camera = inverse(gun pose), in blender axes
        camera(G2B @ M.inverted(), vfov=math.radians(54))
        size = (1400, 646)
        sc.render.resolution_x, sc.render.resolution_y = size
    sun(sdir, 1.7 * math.pi * 0.6, (1, 0.94, 0.85))
    sc.render.filepath = str(path); bpy.ops.render.render(write_still=True)


def over(path, rgb=(150, 140, 122)):
    from PIL import Image
    im = Image.open(path).convert('RGBA'); bg = Image.new('RGBA', im.size, (*rgb, 255)); bg.alpha_composite(im); bg.convert('RGB').save(path)


if __name__ == '__main__':
    key, out = sys.argv[1], Path(sys.argv[2])
    views = (sys.argv[3] if len(sys.argv) > 3 else 'left,hip').split(',')
    finish = int(sys.argv[4]) if len(sys.argv) > 4 else 0
    import importlib, armory
    g = armory.GUNS[key]()
    parts = g.finish()
    n = {b: len(p['idx']) for b, p in parts.items()}
    print('TRIS', key, sum(n.values()), n, 'verts', sum(len(p['pos']) for p in parts.values()))
    from PIL import Image
    ims = []
    for v in views:
        f = out.with_name(out.stem + '-' + v + '.png')
        shot(parts, key, v, f, finish=finish, sightY=g.meta['sightY'])
        over(f); ims.append(Image.open(f))
    W = max(i.width for i in ims); ims = [i.resize((W, round(i.height * W / i.width))) for i in ims]
    s = Image.new('RGB', (W, sum(i.height for i in ims))); y = 0
    for i in ims: s.paste(i, (0, y)); y += i.height
    s.save(out, quality=92)
