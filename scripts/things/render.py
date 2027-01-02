"""Draws the pictures on the trip bills (components/PicBills.jsx) and the plane that takes off, in the style of the logo (../logo/render.py).

  python3 -m venv /tmp/logo && /tmp/logo/bin/pip install bpy pillow
  /tmp/logo/bin/python scripts/things/render.py src/images/things [house cab ...]
One file each, about 10 seconds: see WORLD below, and coin, pizza, plane, hub (of the taxi's wheels).
src/images/things only has those in use: cloud, coin, hotel_lit, hub, jet, moon and sun were for the small world, which was taken out.
Where the wheels' middles are is printed, for .w-hub in home.css.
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
def cab():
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
    return 9, 0


def hub():
    """The turning middle of the taxi's wheels, seen straight on; home.css puts it on them."""
    cyl(.8, .2, mat(CREAM), (0, 0, 0), .06, (90, 0, 0))
    for i in range(5):
        a = math.radians(72 * i)
        cyl(.17, .06, mat('#1d4a42', .6), (.46 * math.sin(a), -.09, .46 * math.cos(a)), .02, (90, 0, 0))
    cyl(.15, .08, mat(YELLOW), (0, -.1, 0), .03, (90, 0, 0))
    return 0, 0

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


# Everything seen from the side, standing on the ground
def jet():
    plane()
    return 14, 14


def house():
    w, r, d = mat(CREAM, .5), mat(CORAL, .45), mat(TEAL)
    box((1.1, .9, .8), w, (0, 0, -.5), .05)
    flat([(-.55, 0), (.55, 0), (0, .52)], .88, w, (0, 0, -.12), .02, (90, 0, 0))
    for s in (-1, 1):
        box((.95, 1.12, .12), r, (s * .36, 0, .17), .05, (0, s * 42, 0))
    box((.18, .18, .42), r, (.34, .1, .42), .03)
    box((.28, .06, .5), d, (-.2, -.45, -.64), .03)
    ball(.03, mat(YELLOW), (-.11, -.49, -.64))
    box((.3, .05, .28), mat(MINT), (.26, -.45, -.46), .03)
    box((.36, .1, .05), mat(WHITE), (.26, -.47, -.62), .02)
    return 12, -16


def tower():
    w = mat(WHITE, .45)
    cyl(.2, 1.3, w, (0, 0, -.3), .03, r2=.15)
    cyl(.24, .09, mat(CORAL), (0, 0, -.28), .03)
    cyl(.2, .12, mat(TEAL), (0, 0, .34), .03, r2=.38)
    cyl(.35, .28, mat('#17594e', .12, 0, .8), (0, 0, .53), .03, r2=.43)
    cyl(.48, .1, mat(MINT), (0, 0, .72), .04, r2=.4)
    cyl(.02, .25, w, (0, 0, .88), 0)
    ball(.045, mat(CORAL), (0, 0, 1))
    box((.8, .6, .34), w, (.34, .1, -.8), .06)
    for x in (.24, .44, .64):
        box((.13, .04, .14), mat('#17594e', .12, 0, .8), (x, -.2, -.78), .02)
    return 11, -10


def palm():
    b = mat('#c98a4b', .6)
    spot = lambda k: (-.3 + .42 * k * k, 0, -.98 + 1.5 * k)
    for i in range(9):
        k = i / 8
        cyl(.1 - .03 * k, .2, b, spot(k), .03, (0, 18 * k, 0), r2=.115 - .03 * k)
    x, _, z = spot(1)
    g = [mat('#1fa97c', .45), mat('#35c795', .45)]
    for i in range(8):
        a = math.radians(45 * i + 12)
        for j in range(13):
            u = (j + 1) / 13
            ball(.1 * math.sin(math.pi * (.2 + .72 * u)) + .05, g[i % 2], (x + math.cos(a) * u * .74, math.sin(a) * u * .74, z + .16 + .26 * u - .68 * u * u), (1.35, .75, .32), (0, math.degrees(.5 * u), math.degrees(a)))
    for a in (200, 290, 340):
        ball(.085, mat('#8d5a2f', .5), (x + .12 * math.cos(math.radians(a)), .12 * math.sin(math.radians(a)), z + .02))
    return 10, 0


def parasol():
    cyl(.028, 1.55, mat(WHITE), (0, 0, -.2), 0)
    m = [mat(CORAL, .5), mat(CREAM, .5)]
    for i in range(10):
        a, b = math.radians(36 * i), math.radians(36 * i + 36)
        rows = []
        for j in range(9):
            q = math.radians(4 + 68 * j / 8)
            for s in range(5):
                c = a + (b - a) * s / 4
                rows.append((.82 * math.sin(q) * math.cos(c), .82 * math.sin(q) * math.sin(c), .62 * math.cos(q)))
        o = mesh(rows, [(j * 5 + s, j * 5 + s + 1, j * 5 + s + 6, j * 5 + s + 5) for j in range(8) for s in range(4)])
        done(o, m[i % 2], (0, 0, .05), (0, 0, 0), 0).modifiers.new('t', 'SOLIDIFY').thickness = .03
    ball(.05, m[0], (0, 0, .7))
    box((.95, .36, .07), mat(MINT), (.28, .1, -.78), .03)
    box((.5, .36, .07), mat(MINT), (-.3, .1, -.6), .03, (0, 42, 0))
    for x in (-.05, .62):
        box((.05, .3, .2), mat(WHITE), (x, .1, -.9), .015)
    return 12, -12


def stand():
    w = mat(CREAM, .5)
    box((1.3, .6, .62), mat(TEAL), (0, 0, -.67), .05)
    box((1.42, .74, .08), w, (0, 0, -.34), .03)
    for x in (-.58, .58):
        cyl(.035, .85, w, (x, -.2, .05), 0)
    box((1.25, .05, .8), mat('#0a5e50'), (0, .28, .05), .02)
    for i in range(6):
        box((.245, .86, .09), mat((CORAL, WHITE)[i % 2], .5), (-.6125 + .245 * i, -.1, .52), .035, (16, 0, 0))
        cyl(.1225, .05, mat((CORAL, WHITE)[i % 2], .5), (-.6125 + .245 * i, -.52, .36), .01, (90, 0, 0))
    cyl(.3, .07, mat('#e79a45', .55), (-.25, -.06, .8), .03, (78, 0, 0))
    cyl(.25, .07, mat('#ffcf5c', .45), (-.25, -.075, .8), .02, (78, 0, 0))
    for a in range(5):
        cyl(.05, .04, mat('#f0604a', .4), (-.25 + .15 * math.cos(a * 1.257), -.12, .8 + .15 * math.sin(a * 1.257)), .01, (78, 0, 0))
    cyl(.085, .24, mat(WHITE), (.3, -.1, -.18), .02, r2=.11)
    cyl(.115, .04, mat(CORAL), (.3, -.1, -.05), .01)
    return 11, -12


def hotel(lit=False):
    w = mat('#12806d', .5)
    box((.95, .7, 1.7), w, (0, 0, -.13), .07)
    box((1.05, .8, .1), mat(MINT), (0, 0, .75), .035)
    box((.44, .1, .26), mat(CORAL), (0, -.2, .93), .05)
    for x in (-.09, .09):  # an H, for hotel
        box((.045, .03, .16), mat(WHITE), (x, -.26, .93), .01)
    box((.17, .03, .045), mat(WHITE), (0, -.26, .93), .01)
    g = mat('#ffd35a' if lit else '#bfeee2', .3)
    if lit:
        b = g.node_tree.nodes['Principled BSDF'].inputs
        b['Emission Color'].default_value, b['Emission Strength'].default_value = lin('#ffc93a'), .75
    for z in (.46, .08, -.3):
        for x in (-.28, 0, .28):
            box((.17, .05, .22), g, (x, -.35, z), .025)
    box((.3, .06, .36), mat(CREAM), (0, -.35, -.8), .03)
    box((.5, .24, .06), mat(CORAL), (0, -.42, -.56), .025)
    return 11, -12


def hotel_lit():
    return hotel(True)


def tree():
    cyl(.07, .6, mat('#b97a45', .6), (0, 0, -.7), .02)
    g = mat('#1fa97c', .6)
    ball(.5, g, (0, 0, 0), (1, 1, 1.12))
    ball(.3, mat('#35c795', .6), (.3, -.12, -.16))
    return 10, 0


def pine():
    cyl(.07, .4, mat('#b97a45', .6), (0, 0, -.8), .02)
    for z, r in ((-.35, .46), (.02, .37), (.36, .27)):
        cyl(r, .56, mat('#12806d', .6), (0, 0, z), .04, r2=.03)
    return 10, 0


def cloud():
    w = mat(WHITE, .7, 0, 0)
    for x, z, r in ((-.55, -.1, .3), (-.15, .12, .42), (.3, .02, .36), (.64, -.13, .25), (0, -.14, .32)):
        ball(r, w, (x, 0, z), (1, .8, .95))
    return 10, 0


def sun():
    ball(.56, mat('#ffc93a', .4), (0, 0, 0), (1, .5, 1))
    for i in range(10):
        a = math.radians(36 * i)
        box((.1, .1, .22), mat('#ffb52e', .4), (.8 * math.sin(a), 0, .8 * math.cos(a)), .045, (0, math.degrees(a), 0))
    return 0, 0


def moon():
    n, r = 40, .8
    out = [(r * math.cos(t), r * math.sin(t)) for t in (math.radians(50 + 260 * i / n) for i in range(n + 1))]
    x, y = out[0]
    c = x + .22
    q, h = math.hypot(x - c, y), math.atan2(y, x - c)
    inn = [(c + q * math.cos(t), q * math.sin(t)) for t in (-h + (2 * h - 2 * math.pi) * i / n for i in range(n + 1))]
    flat(out + inn[1:-1], .26, mat('#fff1c2', .5), (0, 0, 0), .05, (90, 0, 0))
    return 0, 0


def case(col, dark):
    c, k, d = mat(col, .45), mat(dark, .5), mat(DARK, .5)
    box((.98, .46, 1.18), c, (0, 0, -.1), .15)
    for x in (-.27, 0, .27):
        box((.07, .5, .86), k, (x, 0, -.1), .035)
    for x in (-.19, .19):
        cyl(.03, .3, mat('#d7e6e2', .25, .6), (x, .06, .58), 0)
    box((.5, .1, .1), d, (0, .06, .74), .045)
    for x in (-.33, .33):
        cyl(.085, .08, d, (x, -.1, -.74), .02, (0, 90, 0))
    return 10, 14


def case_white():
    return case('#fffaf0', '#e9dfca')


def case_mint():
    return case('#5eead4', '#3fd0ba')


WORLD = ('cab', 'jet', 'house', 'tower', 'palm', 'parasol', 'stand', 'hotel', 'hotel_lit', 'tree', 'pine', 'cloud', 'sun', 'moon', 'case_white', 'case_mint')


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
    if name == 'cab':  # where the wheels' middles are, for home.css
        bpy.context.view_layer.update()
        spots = [b.matrix_world @ a.matrix_basis @ Vector((x, -.44, -.25)) for x in (-.5, .5)]
    png = os.path.join(tempfile.mkdtemp(), name + '.png')
    bpy.context.scene.render.filepath = png
    bpy.ops.render.render(write_still=True)
    im = Image.open(png)
    whole, crop = im.width, im.getbbox()
    im = im.crop(crop)
    if name == 'cab':
        for v in spots:
            print('wheel at', [round(100 * ((q * whole) - c) / n, 1) for q, c, n in ((.5 + v.x / 2.3, crop[0], im.width), (.5 - v.y / 2.3, crop[1], im.height))])
    if name not in WORLD:  # the world's stand on the ground, so their pictures end where they do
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
    for n in sys.argv[2:] or WORLD + ('coin', 'pizza', 'plane', 'hub'):
        draw(n, os.path.abspath(sys.argv[1]))
