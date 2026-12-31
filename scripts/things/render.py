"""Draws the things that float around the home page on computers, in the style of the logo (../logo/render.py).

  python3 -m venv /tmp/logo && /tmp/logo/bin/pip install bpy pillow
  /tmp/logo/bin/python scripts/things/render.py src/images/things [taxi coffee ...]
One file each, about 10 seconds: taxi, suitcase, coffee, coin, pizza, plane, hub (of the taxi's wheels).
"""
import bpy, math, os, sys, tempfile
from mathutils import Vector

YELLOW, CORAL, MINT, TEAL, DARK, WHITE, CREAM = '#ffc53a', '#ff7f66', '#5eead4', '#0f8c78', '#0a2b26', '#ffffff', '#fff3da'


def lin(h):
    f = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(f(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)


def mat(col, rough=.38, metal=0, coat=.25):
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF'].inputs
    b['Base Color'].default_value = lin(col)
    b['Roughness'].default_value = rough
    b['Metallic'].default_value = metal
    b['Coat Weight'].default_value = coat
    b['Coat Roughness'].default_value = .15
    return m


def light(p, size, power, col=(1, 1, 1)):
    d = bpy.data.lights.new('a', 'AREA')
    d.shape, d.size, d.energy, d.color = 'DISK', size, power, col
    o = bpy.data.objects.new('a', d)
    o.location = p
    o.rotation_euler = (-Vector(p)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)


def scene(res):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine, s.cycles.device, s.cycles.samples, s.cycles.use_denoising = 'CYCLES', 'CPU', 90, True
    s.render.resolution_x = s.render.resolution_y = res
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.9, 1, .96, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .62
    c = bpy.data.cameras.new('c')
    c.type, c.ortho_scale = 'ORTHO', 2.3
    o = bpy.data.objects.new('c', c)
    o.location = (0, 0, 10)
    s.collection.objects.link(o)
    s.camera = o
    light((-2.4, 3.2, 4.6), 2.4, 230)
    light((3.4, .4, 3), 1.8, 60)
    light((-.4, -3.6, 2.4), 2.4, 45, (.8, 1, .92))


def done(o, m, loc, rot, bevel, seg=6):
    o.location = loc
    o.rotation_euler = [math.radians(a) for a in rot]
    o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, seg, 'ANGLE', math.radians(40)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.shade_smooth()
    o.select_set(False)
    if bevel:
        o.modifiers.new('n', 'WEIGHTED_NORMAL').keep_sharp = False
    return o


def mesh(verts, faces):
    me = bpy.data.meshes.new('m')
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new('o', me)
    bpy.context.scene.collection.objects.link(o)
    return o


def box(size, m, loc=(0, 0, 0), bevel=.08, rot=(0, 0, 0), top=1):
    """`top` < 1: narrower at the top, along its length."""
    x, y, z = (v / 2 for v in size)
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z)] + [(a * top, b * (.5 + top / 2), z) for a, b in ((-x, -y), (x, -y), (x, y), (-x, y))]
    return done(mesh(v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]), m, loc, rot, bevel)


def flat(pts, h, m, loc=(0, 0, 0), bevel=.04, rot=(0, 0, 0)):
    n = len(pts)
    v = [(x, y, -h / 2) for x, y in pts] + [(x, y, h / 2) for x, y in pts]
    return done(mesh(v, [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]), m, loc, rot, bevel)


def cyl(r, h, m, loc=(0, 0, 0), bevel=.03, rot=(0, 0, 0), r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=96, radius1=r, radius2=r if r2 is None else r2, depth=h)
    return done(bpy.context.object, m, loc, rot, bevel)


def ball(r, m, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=r)
    o = done(bpy.context.object, m, loc, rot, 0)
    o.scale = scale
    return o


def ring(R, r, m, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=96, minor_segments=24)
    return done(bpy.context.object, m, loc, rot, 0)


# Things stand on the ground: x = right, y = away, z = up
def taxi():
    y, d, g = mat(YELLOW), mat(DARK, .5), mat('#17594e', .12, 0, .8)
    box((1.66, .8, .4), y, (0, 0, -.06), .13)
    box((.98, .72, .42), y, (-.06, 0, .28), .12, top=.76)
    for s in (-1, 1):
        box((.32, .04, .22), g, (-.26, s * .335, .27), .05, (s * -6, 0, 0), .8)
        box((.32, .04, .22), g, (.14, s * .335, .27), .05, (s * -6, 0, 0), .8)
        for x in (-.5, .5):
            cyl(.2, .16, d, (x, s * .36, -.25), .05, (90, 0, 0))
        ball(.075, mat(WHITE, .2), (.82, s * .24, -.02), (.5, 1, 1))
        ball(.06, mat(CORAL, .3), (-.82, s * .26, -.02), (.5, 1, 1))
    box((.04, .56, .24), g, (.385, 0, .27), .04, (0, -14, 0), .85)
    box((.07, .34, .07), d, (.82, 0, -.14), .03)
    box((.3, .17, .13), mat(MINT), (-.06, 0, .55), .05)
    return 13, -20


def hub():
    """The turning middle of the taxi's wheels, seen straight on; home.css puts it on them."""
    cyl(.8, .2, mat(CREAM), (0, 0, 0), .06, (90, 0, 0))
    for i in range(5):
        a = math.radians(72 * i)
        cyl(.17, .06, mat('#1d4a42', .6), (.46 * math.sin(a), -.09, .46 * math.cos(a)), .02, (90, 0, 0))
    cyl(.15, .08, mat(YELLOW), (0, -.1, 0), .03, (90, 0, 0))
    return 0, 0

def suitcase():
    c, k, d = mat(CORAL), mat('#e8624a'), mat(DARK, .5)
    box((1.06, .46, 1.18), c, (0, 0, -.1), .15)
    for x in (-.3, 0, .3):
        box((.075, .5, .86), k, (x, 0, -.1), .035)
    for x in (-.2, .2):
        cyl(.03, .3, mat('#d7e6e2', .25, .6), (x, .06, .58), 0)
    box((.52, .1, .1), d, (0, .06, .74), .045)
    for x in (-.36, .36):
        for y in (-.13, .13):
            cyl(.075, .08, d, (x, y, -.74), .02, (0, 90, 0))
    box((.3, .03, .2), mat(MINT), (.15, -.245, .16), .014, (0, 12, 0))
    return 20, 28


def coffee():
    cyl(.36, 1.05, mat(WHITE, .5, 0, .1), (0, 0, -.1), .03, r2=.5)
    cyl(.4, .44, mat(MINT, .45), (0, 0, -.1), .015, r2=.462)
    d = mat(TEAL, .35)
    cyl(.53, .1, d, (0, 0, .45), .035)
    cyl(.47, .13, d, (0, 0, .54), .04, r2=.44)
    box((.15, .06, .03), mat(DARK, .6), (0, -.3, .605), .012)
    return 26, 0


def coin():
    g, k = mat('#ffc93a', .28, .55, .4), mat('#f0a51c', .35, .5, .3)
    r = (90, 0, 0)
    cyl(.8, .2, g, (0, 0, 0), .05, r)
    cyl(.62, .02, k, (0, -.1, 0), .008, r)
    ring(.64, .035, g, (0, -.105, 0), r)
    for z in (-.13, .13):
        box((.62, .1, .14), g, (0, -.12, z), .045)
    return 8, -26


def pizza():
    a = math.radians(27)
    side = lambda r: [(r * math.sin(t * a / 6), -r * math.cos(t * a / 6)) for t in range(-6, 7)]
    flat([(0, .8)] + [(x, y + .8) for x, y in side(1.5)][::1], .13, mat('#ffcf5c', .45), (0, 0, 0), .05)
    crust = mat('#e79a45', .55)
    pts = side(1.52)
    for i in range(48):
        t = -a + 2 * a * i / 47
        ball(.135, crust, (1.52 * math.sin(t), .8 - 1.52 * math.cos(t), .03))
    for x, y in ((-.02, .1), (-.24, -.36), (.26, -.3)):
        cyl(.135, .05, mat('#f0604a', .4), (x, y, .085), .02)
    for x, y, r in ((.08, -.12, 30), (.03, -.52, -40), (-.17, -.08, 70)):
        box((.13, .05, .04), mat('#22a06b', .5), (x, y, .085), .018, (0, 0, r))
    return 'flat', 0


def plane():
    w, m, t = mat(WHITE, .35), mat(MINT), mat(TEAL)
    ball(.3, w, (0, 0, 0), (3, 1, 1))
    for s in (-1, 1):
        flat([(.24, 0), (-.16, 0), (-.42, s * .92), (-.2, s * .92)][::s], .07, m, (0, 0, -.06), .03)
        flat([(-.56, 0), (-.78, 0), (-.94, s * .38), (-.8, s * .38)][::s], .05, m, (0, 0, .06), .02)
        cyl(.095, .26, t, (.05, s * .44, -.15), .035, (0, 90, 0))
        for x in (-.3, -.1, .1, .3):
            ball(.045, t, (x, s * .275 * (1 - .3 * abs(x)), .09), (1, .4, 1))
    flat([(-.5, 0), (-.82, 0), (-.98, .5), (-.82, .5)][::1], .06, mat(CORAL), (0, 0, .14), .025, (90, 0, 0))
    ball(.16, t, (.665, 0, .09), (1.1, 1.1, .55), (0, 20, 0))
    return 42, 36


def draw(name, out, res=480):
    from PIL import Image
    scene(res)
    before = set(bpy.data.objects)
    tilt, turn = globals()[name]()
    parts = [o for o in bpy.data.objects if o not in before]
    a, b = bpy.data.objects.new('a', None), bpy.data.objects.new('b', None)
    for e in (a, b):
        bpy.context.scene.collection.objects.link(e)
    for o in parts:
        o.parent = a
    a.parent = b
    if tilt == 'flat':
        b.rotation_euler = (math.radians(-28), math.radians(18), 0)
    else:
        a.rotation_euler = (0, 0, math.radians(turn))
        b.rotation_euler = (math.radians(tilt - 90), 0, 0)
    if name == 'taxi':  # where the wheels' middles are, for home.css
        bpy.context.view_layer.update()
        spots = [b.matrix_world @ a.matrix_basis @ Vector((x, -.44, -.25)) for x in (-.5, .5)]
    png = os.path.join(tempfile.mkdtemp(), name + '.png')
    bpy.context.scene.render.filepath = png
    bpy.ops.render.render(write_still=True)
    im = Image.open(png)
    whole, crop = im.width, im.getbbox()
    im = im.crop(crop)
    if name == 'taxi':
        for v in spots:
            print('wheel at', [round(100 * ((q * whole) - c) / n, 1) for q, c, n in ((.5 + v.x / 2.3, crop[0], im.width), (.5 - v.y / 2.3, crop[1], im.height))])
    if name not in ('taxi', 'suitcase'):  # those two stand on the ground, so theirs ends where they do
        side = max(im.size)
        sq = Image.new('RGBA', (side, side))
        sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
        im = sq
    size = 72 if name == 'hub' else 340
    k = size / max(im.size)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    im.save(os.path.join(out, 'thing-' + name + '.webp'), quality=84, method=6)
    print(name, im.size)


if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    for n in sys.argv[2:] or ('taxi', 'suitcase', 'coffee', 'coin', 'pizza', 'plane', 'hub'):
        draw(n, os.path.abspath(sys.argv[1]))
