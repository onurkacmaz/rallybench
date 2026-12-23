"""Step 1 of the game data: every object of a built car as triangles in car space. python game_parts.py hoshi -> BUILD_DIR/cars/<car>/parts.npz

Triangles keep the normals of their corners and the place in the livery (uv ATLAS). The rim is kept in the space of the wheel, the brakes, tyres and links come from the VARG R4 later (game_bake.py)."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
import kit as K

car = sys.argv[1]; out = os.path.join(K.WORK, car); os.makedirs(out, exist_ok=True); bpy.ops.wm.open_mainfile(filepath=os.path.join(K.WORK, car + ".blend")); bpy.context.view_layer.update()
names, mats, P, N, U, O, M = [], {}, [], [], [], [], []


def look(m):
    """Flat numbers of a material: colour (linear), roughness, metal, coat, light that it gives."""
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if b is None: return dict(base=[.5] * 3, rough=.5, metal=0, coat=0, glow=0)
    v = lambda k: b.inputs[k].default_value; e = b.inputs["Emission Color"]; col = [n for n in m.node_tree.nodes if n.type == "EMISSION"]
    return dict(base=[float(x) for x in v("Base Color")][:3], rough=float(v("Roughness")), metal=float(v("Metallic")), coat=float(v("Coat Weight")), glow=float(v("Emission Strength")), glowColor=[float(x) for x in e.default_value][:3], clear=float(v("Transmission Weight")))


def take(o, W, name):
    me = o.data; me.calc_loop_triangles(); nt, nl = len(me.loop_triangles), len(me.loops)
    if not nt: return
    a = lambda n, t: np.empty(n, t); tl, mi, vi, co, nr = a(nt * 3, np.int32), a(nt, np.int32), a(nl, np.int32), a(len(me.vertices) * 3, np.float32), a(nl * 3, np.float32)
    me.loop_triangles.foreach_get("loops", tl); me.loop_triangles.foreach_get("material_index", mi); me.loops.foreach_get("vertex_index", vi); me.vertices.foreach_get("co", co); me.corner_normals.foreach_get("vector", nr); lay = me.uv_layers.get("ATLAS") or (me.uv_layers[0] if len(me.uv_layers) else None); uv = np.zeros(nl * 2, np.float32); lay and lay.data.foreach_get("uv", uv)
    W = np.array(W); R = W[:3, :3]; p = (co.reshape(-1, 3) @ R.T + W[:3, 3])[vi[tl]].reshape(-1, 3, 3); n = nr.reshape(-1, 3)[tl] @ np.linalg.inv(R); n = (n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)).reshape(-1, 3, 3); u = uv.reshape(-1, 2)[tl].reshape(-1, 3, 2)
    if np.linalg.det(R) < 0: p, n, u = p[:, ::-1], n[:, ::-1], u[:, ::-1]
    if name not in names: names.append(name)
    for i, m in enumerate(me.materials): mats.setdefault(m.name, look(m))
    ids = list(mats); P.append(p); N.append(n); U.append(u); O.append(np.full(len(p), names.index(name), np.int32)); M.append(np.array([ids.index(me.materials[k].name) for k in range(len(me.materials))], np.int32)[mi])


for o in sorted(bpy.data.objects, key=lambda o: o.name):
    if o.type != "MESH" or o.name.startswith(("IN_", "AERIAL_ROD")): continue
    q = o.parent
    if q and q.name.startswith("HUB_"):
        if q.name == "HUB_FR_SPIN" and o.name.startswith("RIM"): take(o, o.matrix_basis, "@" + o.name.split("_FR")[0])
        continue
    take(o, o.matrix_world, o.name)
np.savez(os.path.join(out, "parts.npz"), P=np.concatenate(P).astype(np.float32), N=np.concatenate(N).astype(np.float32), U=np.concatenate(U).astype(np.float32), O=np.concatenate(O), M=np.concatenate(M), names=np.array(names), mats=np.array(list(mats)))
json.dump(mats, open(os.path.join(out, "mats.json"), "w"), indent=1); print(car, "objects", len(names), "triangles", sum(map(len, P)), "materials", list(mats))
