"""Original pond creatures. Run in background Blender from learning-playground.
Authoring coordinates are glTF (Y up, nose +Z). COLOR_0.r indexes the
runtime palette so every skin can share the same meshes and draw calls.
"""
import bpy
from math import sin, cos, pi, tau
from mathutils import Vector, Matrix
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
verts, faces, colors = [], [], []
HIDE, LIGHT, DARK, BELLY, GOLD, WHITE, INK, IRIS, PINK, AMBER = range(10)


def add(v, color):
    verts.append((v[0], -v[2], v[1]))
    colors.append((color / 16, 0.0, 0.0, 1.0))
    return len(verts) - 1


def loft(rings, color):
    prev = None
    for ring in rings:
        row = [add(v, color) for v in ring]
        if prev:
            for i in range(len(row)):
                faces.append((prev[i-1], prev[i], row[i], row[i-1]))
        prev = row


def oval(p, r, color, rot=(0,0,0), n=16):
    from mathutils import Euler
    mat = Euler(rot).to_matrix() @ Matrix.Diagonal(Vector(r))
    rows = []
    for j in range(n//2+1):
        a = pi * (j/n*2-.5)
        rows.append([Vector(p)+mat @ Vector((cos(a)*cos(b),sin(a),-cos(a)*sin(b)))
                     for b in (tau*i/n for i in range(n))])
    loft(rows, color)


def spike(color, *path, n=10):
    rows = []
    d = (Vector(path[-1][:3])-Vector(path[0][:3])).normalized()
    u = d.orthogonal().normalized()
    v = d.cross(u)
    for x,y,z,r in path:
        rows.append([Vector((x,y,z))+r*(u*cos(tau*i/n)+v*sin(tau*i/n)) for i in range(n)])
    loft(rows, color)


def finish(name, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    attr = mesh.color_attributes.new(name='COLOR_0',type='FLOAT_COLOR',domain='POINT')
    for item, c in zip(attr.data,colors):
        item.color=c
    for poly in mesh.polygons:
        poly.use_smooth=smooth
    obj=bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    verts.clear()
    faces.clear()
    colors.clear()


def head(dragon=False):
    oval((0,0,0), (1.04,.91,1.02), HIDE,n=28)
    oval((0,-.37,.39),(.91,.55,.84),BELLY,n=24)
    oval((0,-.20,.69),(.77,.34,.67),INK,n=24)
    oval((0,-.31,.70),(.765,.315,.665),BELLY,n=24)
    oval((0,-.045,.73),(.81,.34,.68),HIDE,n=24)
    for s in (-1,1):
        # Wide eyes and two catchlights
        oval((s*.62,.32,.54),(.40,.45,.36),WHITE,n=20)
        oval((s*.64,.34,.635),(.343,.402,.31),IRIS,n=20)
        oval((s*.63,.374,.697),(.296,.353,.277),INK,n=20)
        oval((s*.63-.085,.543,.902),(.098,.108,.082),WHITE,n=12)
        oval((s*.63+.10,.328,.954),(.043,.044,.038),WHITE,n=10)
        oval((s*.236,.177,1.178),(.069,.044,.105),DARK,(.67,0,s*.15),12)
        oval((s*.862,-.043,.636),(.173,.078,.045),PINK,(0,.77*s,0),12)
        # Swept fins and paired amber horns
        for j in range(2):
            spike(GOLD if dragon else LIGHT,(s*.66,.14-j*.28,-.25,.26),
                  (s*1.01,.32-j*.31,-.5,.20),(s*1.28,.53-j*.43,-.94,.005))
        spike(GOLD,(s*.54,.51,-.28,.242),(s*.62,.94,-.43,.174),
              (s*.68,1.19,-.66,.092),(s*.78,1.29,-.97,.003))
        if dragon:
            oval((s*.69,.68,.58),(.61,.15,.23),AMBER,(0,s*.15,s*.47))
            spike(WHITE,(s*.52,-.16,1.15,.107),(s*.55,-.54,1.22,.005))
            for j in range(3):
                spike(AMBER if j%2 else GOLD,(s*.71,.28-j*.23,-.03,.23),
                      (s*1.32,.76-j*.39,-.43,.27),(s*(1.9-.1*j),1.45-j*.65,-1.14,.004))
            spike(GOLD,(s*.65,.61,-.2,.21),(s*1,.99,-.67,.18),
                  (s*1.32,1.54,-1.21,.115),(s*1.24,1.98,-1.68,.002))
    for i in range(3):
        oval((0,.776+.114*sin(i*1.55),.52-i*.44),(.15+.034*i,.078,.22),LIGHT,(.56-i*.52,0,0),12)
    if dragon:
        spike(AMBER,(0,.75,-.05,.23),(0,1.34,-.37,.14),(0,1.7,-.93,.001))
    finish('Dragon' if dragon else 'Head')


head()
head(True)
oval((0,-.11,0),(.97,.85,1.01),BELLY,n=12)
oval((0,.094,0),(1,.92,1.03),HIDE,n=16)
for s in (-1,1):
    oval((s*.72,.55,.075),(.365,.118,.64),LIGHT,(.09,s*.62,-s*.85),10)
    oval((s*.915,.31,.28),(.10,.13,.15),GOLD,n=8)
oval((0,.941,.01),(.38,.105,.5),LIGHT,n=10)
spike(GOLD,(0,.83,-.27,.218),(0,1.145,-.42,.134),(0,1.32,-.77,.004),n=7)
finish('Scale')
# Smaller rival bodies share a lower detail mesh.
oval((0,0,0),(1,.94,1),HIDE,n=10)
oval((0,.81,0),(.46,.22,.46),LIGHT,n=8)
finish('Bead')
oval((0,0,0),(1,.98,1),HIDE,n=10)
finish('Pearl',False)
for i in range(9):
    a=tau*i/9
    oval((.47*sin(a),.18,.47*cos(a)),(.20,.095,.48),PINK,(-.35,a,0),10)
    oval((.275*sin(a),.25,.275*cos(a)),(.145,.094,.34),WHITE,(-.72,a,0),10)
oval((0,.37,0),(.246,.20,.246),GOLD,n=12)
finish('Lotus')
for i in range(5):
    a=i*2.4
    oval((.44*sin(a),.36,.44*cos(a)),(.235,.125,.77),LIGHT if i%2 else HIDE,(-.58,a,0),10)
finish('Plant')
out=Path(__file__).resolve().parents[2]/'prototype'/'pond.glb'
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB',
    export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True,
    export_materials='NONE', export_animations=False, export_yup=True)
print('Exported',out,out.stat().st_size)
