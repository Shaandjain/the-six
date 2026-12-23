"""Blender side of the clothing: drape garments over a body with the cloth solver.  Blender -b -P sim.py -- in.npz [in2.npz ...]
Each input holds V, Q (garment quads), R (rest positions: longer fabric makes folds), pin (0..1), CV, CT (collider triangles) and `opt` as JSON. Writes X (draped positions) next to it as <name>.out.npz."""

import bpy, json, sys, time
import numpy as np


def b(P):
    return np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)  # engine axes -> Blender (z up)


def ub(P):
    return np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)


def mesh(name, V, F):
    m = bpy.data.meshes.new(name)
    m.from_pydata(b(V).tolist(), [], F.tolist())
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def run(path):
    t0 = time.time()
    D = np.load(path, allow_pickle=False)
    o = json.loads(str(D['opt']))
    sc = bpy.context.scene
    for x in list(bpy.data.objects):
        bpy.data.objects.remove(x)
    body = mesh('body', D['CV'], D['CT'])
    body.modifiers.new('c', 'COLLISION')
    c = body.collision
    c.thickness_outer = o.get('gap', 0.004)
    c.thickness_inner = 0.012
    c.cloth_friction = o.get('friction', 12)
    c.damping = 0.4
    c.use_culling = True
    g = mesh('g', D['V'], D['Q'])
    g.shape_key_add(name='Basis')
    k = g.shape_key_add(name='rest')
    k.data.foreach_set('co', b(D['R']).astype(np.float32).ravel())
    k.value = 0
    pg = g.vertex_groups.new(name='pin')
    pin = D['pin']
    for w in np.unique(pin[pin > 0]):
        pg.add(np.where(pin == w)[0].tolist(), float(w), 'REPLACE')
    m = g.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.rest_shape_key = k
    s.vertex_group_mass = 'pin'
    s.quality = o.get('quality', 7)
    s.mass = o.get('mass', 0.25)
    s.air_damping = o.get('air', 2.0)
    s.tension_stiffness = s.compression_stiffness = o.get('stiff', 15)
    s.shear_stiffness = o.get('shear', 6)
    s.bending_stiffness = o.get('bend', 0.5)
    s.tension_damping = s.compression_damping = o.get('damp', 8)
    s.shear_damping = o.get('damp', 8)
    s.bending_damping = o.get('bdamp', 0.5)
    s.pin_stiffness = o.get('pin', 1.0)
    s.bending_model = 'ANGULAR'
    if o.get('pressure'):
        s.use_pressure = True
        s.uniform_pressure_force = o['pressure']
    q = m.collision_settings
    q.collision_quality = o.get('cq', 3)
    q.distance_min = o.get('gap', 0.004)
    q.use_self_collision = o.get('self', True)
    q.self_distance_min = o.get('selfgap', 0.004)
    q.self_friction = 5
    q.damping = 0.0
    n = o.get('frames', 45)
    m.point_cache.frame_start = 1
    m.point_cache.frame_end = n
    sc.frame_start = 1
    sc.frame_end = n
    sc.render.fps = 24
    for f in range(1, n + 1):
        sc.frame_set(f)
    e = g.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    X = np.empty(len(e.vertices) * 3, np.float32)
    e.vertices.foreach_get('co', X)
    X = ub(X.reshape(-1, 3))
    np.savez(path.replace('.npz', '.out.npz'), X=X)
    print(
        f'SIM {path.split("/")[-1]} verts {len(X)} moved {np.linalg.norm(X - D["V"], axis=1).mean() * 1000:.1f} mm  {time.time() - t0:.1f}s',
        flush=True,
    )


for p in sys.argv[sys.argv.index('--') + 1 :]:
    run(p)
