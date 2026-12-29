"""Draws the Splitbox logo in 3D: one bill torn in two, each half a friend with the same gold total.

Blender as a Python package draws it, about a minute each on a laptop:
  python3 -m venv /tmp/logo && /tmp/logo/bin/pip install bpy
  /tmp/logo/bin/python scripts/logo/render.py scripts/logo/logo.png
  /tmp/logo/bin/python scripts/logo/render.py scripts/logo/logo-maskable.png 2.6
The number is how much is in view: bigger leaves more room around it, for Android's round icons.
Then make the app's icons from them: node scripts/make-icons.cjs
"""
import bpy, bmesh, math, sys
from mathutils import Vector
def reset(res, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=samples; s.cycles.use_denoising=True
    s.render.resolution_x=s.render.resolution_y=res; s.view_settings.view_transform='Khronos PBR Neutral'
    s.cycles.max_bounces=8
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; n=w.node_tree.nodes; l=w.node_tree.links
    tc=n.new('ShaderNodeTexCoord'); sep=n.new('ShaderNodeSeparateXYZ'); r=n.new('ShaderNodeValToRGB'); m=n.new('ShaderNodeMapRange')
    l.new(tc.outputs['Generated'],sep.inputs[0]); l.new(sep.outputs['Y'],m.inputs[0]); m.inputs[1].default_value=-1; m.inputs[2].default_value=1
    l.new(m.outputs[0],r.inputs[0]); e=r.color_ramp.elements; e[0].position=.25; e[0].color=(.42,.36,.26,1); e[1].position=.8; e[1].color=(1,1,1,1)
    l.new(r.outputs[0],n['Background'].inputs[0]); n['Background'].inputs[1].default_value=.55
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=2; o=bpy.data.objects.new('c',c); o.location=(0,0,10); s.collection.objects.link(o); s.camera=o
    area((-2.0,3.0,4.6),2.2,210); area((3.2,.6,2.6),1.6,60); area((-.5,-3.6,2.4),2.4,40,(.8,1,.92))
def area(p,size,power,col=(1,1,1)):
    d=bpy.data.lights.new('a','AREA'); d.shape='DISK'; d.size=size; d.energy=power; d.color=col
    o=bpy.data.objects.new('a',d); o.location=p; o.rotation_euler=(Vector((0,0,.2))-Vector(p)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o)
def lin(h):
    f=lambda c:(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4)
    return tuple(f(int(h[i:i+2],16)/255) for i in (1,3,5))+(1,)
def mat(col,rough=.35,metal=0,coat=0,sub=0):
    m=bpy.data.materials.new('m'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=lin(col); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.12
    return m
def backdrop(c1,c2):
    bpy.ops.mesh.primitive_plane_add(size=6); o=bpy.context.object; m=mat(c1,.55); o.data.materials.append(m); n=m.node_tree.nodes; l=m.node_tree.links
    g=n.new('ShaderNodeNewGeometry'); s=n.new('ShaderNodeSeparateXYZ'); a=n.new('ShaderNodeMath'); r=n.new('ShaderNodeMapRange'); x=n.new('ShaderNodeMix'); x.data_type='RGBA'
    l.new(g.outputs['Position'],s.inputs[0]); a.operation='SUBTRACT'; l.new(s.outputs['Y'],a.inputs[0]); l.new(s.outputs['X'],a.inputs[1]); l.new(a.outputs[0],r.inputs[0]); r.inputs[1].default_value=-1.8; r.inputs[2].default_value=1.8
    l.new(r.outputs[0],x.inputs[0]); x.inputs[6].default_value=lin(c2); x.inputs[7].default_value=lin(c1); l.new(x.outputs[2],n['Principled BSDF'].inputs['Base Color'])
def smooth(o,ang=35):
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(ang)); o.select_set(False)
def rpoly(pts,seg=10):
    out=[]; n=len(pts)
    for i,(x,y,r) in enumerate(pts):
        p=Vector((x,y)); u=(Vector(pts[i-1][:2])-p).normalized(); v=(Vector(pts[(i+1)%n][:2])-p).normalized()
        half=math.acos(max(-1,min(1,u.dot(v))))/2; t=r/math.tan(half); c=p+(u+v).normalized()*(r/math.sin(half)); a=p+u*t-c; b=p+v*t-c
        a0=math.atan2(a.y,a.x); d=(math.atan2(b.y,b.x)-a0+math.pi)%(2*math.pi)-math.pi
        out+=[(c.x+r*math.cos(a0+d*k/seg),c.y+r*math.sin(a0+d*k/seg)) for k in range(seg+1)]
    return out
def slab(pts,h,bev,m,seg=10):
    c=bpy.data.curves.new('s','CURVE'); c.dimensions='2D'; c.fill_mode='BOTH'; sp=c.splines.new('POLY'); P=rpoly(pts,seg); sp.points.add(len(P)-1)
    for q,(x,y) in zip(sp.points,P): q.co=(x,y,0,1)
    sp.use_cyclic_u=True; c.extrude=h/2-bev; c.bevel_depth=bev; c.bevel_resolution=6; c.offset=-bev
    o=bpy.data.objects.new('s',c); bpy.context.scene.collection.objects.link(o); c.materials.append(m)
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o=bpy.context.object; smooth(o,40); bpy.context.view_layer.objects.active=o; w=o.modifiers.new('w','WEIGHTED_NORMAL'); w.keep_sharp=True; w.weight=100; o.select_set(False); return o
def pill(w,t,h,m): return slab([(-w/2,-t/2,t/2-.001),(w/2,-t/2,t/2-.001),(w/2,t/2,t/2-.001),(-w/2,t/2,t/2-.001)],h,min(h,t)*.36,m,24)
def put(o,x=0,y=0,z=.3,rx=0,ry=0,rz=0): o.location=(x,y,z); o.rotation_euler=[math.radians(v) for v in (rx,ry,rz)]; return o
def render(path): bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)

def goldm():
    m=mat('#ffc93a',.25,.78,.35); b=m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value=lin('#ff9d00'); b.inputs['Emission Strength'].default_value=.13; return m

reset(1024, 100)
def group(objs,loc,rot):
    p=bpy.data.objects.new('p',None); bpy.context.scene.collection.objects.link(p)
    for o in objs: o.parent=p
    p.location=loc; p.rotation_euler=[math.radians(v) for v in rot]; return p
white=lambda:mat('#ffffff',.4,0,.2)
def flip(pts,s): return [(s*x,y,r) for x,y,r in pts][::s]
def bar(x0,x1,y,h,z,m,t=.075): return put(pill(abs(x1-x0),t,h,m),(x0+x1)/2,y,z)
backdrop('#13a08a','#073d36'); dark=mat('#04211d',.75); pink=mat('#ff9d8a',.5)
for s in(-1,1):
    body=white() if s<0 else mat('#5eead4',.32,0,.4)
    W=.37; T=.62; Bt=-.56; n=3; st=2*W/n; am=.075
    # drawn as the left half; the torn edge is on the inside and matches the other half
    pts=[(-W,T,.13),(-W,Bt+.02,.05)]
    for i in range(n): pts+=[(-W+st*(i+.5),Bt-.12,.055)]+([(-W+st*(i+1),Bt,.03)] if i<n-1 else [])
    pts+=[(W,Bt+.02,.05)]; m=5; h=(T-Bt-.02)/m; pts+=[(W+(am if k%2 else -am)*(1 if s<0 else -1)*.5,Bt+.02+h*k,.03) for k in range(1,m)]
    pts+=[(W,T,.05)]
    o=[put(slab(flip(pts,-s),.2,.042,body,14),0,0,0)]
    cx=.03 if s<0 else .012  # clear of the torn edge
    for e in(-1,1):
        o.append(put(slab([(-.052,-.082,.051),(.052,-.082,.051),(.052,.082,.051),(-.052,.082,.051)],.05,.02,dark,14),e*.125+cx,.32,.1))
        o.append(put(slab([(-.05,-.028,.027),(.05,-.028,.027),(.05,.028,.027),(-.05,.028,.027)],.03,.01,pink,10),e*.245+cx,.175,.1))
    sm=[(.1*math.cos(math.radians(a)),.1*math.sin(math.radians(a)),.003) for a in range(180,361,12)]
    o.append(put(slab(sm,.05,.012,dark,2),cx,.2,.1))
    ln=mat('#b9d3cc',.5) if s<0 else mat('#0f9a83',.4)
    o.append(bar(cx-.2,cx+.2,-.1,.05,.105,ln,.07)); o.append(bar(cx-.2,cx+.06,-.235,.05,.105,ln,.07))
    o.append(bar(cx-.2,cx+.2,-.4,.07,.11,goldm(),.13))
    group(o,(s*.435,.03 if s<0 else -.02,.42 if s<0 else .44),(-12,-10,s*-7))
bpy.context.scene.camera.data.ortho_scale = float(sys.argv[2]) if len(sys.argv) > 2 else 1.98
import os
render(os.path.abspath(sys.argv[1]))
