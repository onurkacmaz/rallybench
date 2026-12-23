"""Pictures of a saved car: python shoot.py hoshi.blend hero:180,rear:120 stage=forest|studio w= h= spp= look= ev= rot="""
import sys, os, math, time, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); os.chdir(os.path.join(os.environ["BUILD_DIR"], "cars"))
import bpy, numpy as np, kit as K
from kit import *
from rk import M
t0 = time.time(); blend, views = sys.argv[1], sys.argv[2].split(","); opt = dict(q.split("=", 1) for q in sys.argv[3:]); bpy.ops.wm.open_mainfile(filepath=os.path.abspath(blend)); car = os.path.basename(blend).split(".")[0]; sc = bpy.context.scene; rk.COL = sc.collection
HDR = os.path.abspath(os.path.join("hdri", opt.get("hdr", "muddy") + "_8k.hdr")); ROT = math.radians(float(opt.get("rot", "0"))); HC = 1.65
V = {"hero": ((3.55, 5.35, 0.98), (0.02, 0.28, 0.60), 37), "rear": ((3.30, -5.45, 1.25), (0.02, -0.25, 0.68), 37), "side": ((8.4, 0.05, 0.95), (0, 0.05, 0.66), 33), "low": ((1.75, 4.95, 0.42), (0.05, 0.45, 0.62), 44), "left": ((-3.45, 5.10, 1.45), (-0.02, 0.25, 0.60), 38), "top": ((3.2, 4.6, 4.2), (0, 0.0, 0.45), 40),
     "nose": ((1.5, 4.1, 0.95), (0.25, 1.7, 0.60), 34), "tail": ((1.7, -4.2, 1.15), (0.25, -1.7, 0.72), 36), "pillar": ((2.4, 2.2, 1.45), (0.55, 0.35, 1.15), 24), "wheel": ((2.7, 2.9, 0.62), (0.70, 1.10, 0.45), 26), "arch": ((2.6, -0.2, 0.7), (0.80, 1.05, 0.45), 26), "corner": ((2.2, 3.7, 0.6), (0.75, 1.75, 0.45), 20), "wing": ((1.9, -3.4, 1.75), (0.2, -1.75, 1.25), 34)}


def forest():
    w = bpy.data.worlds.new("F"); sc.world = w; w.use_nodes = True; nt = w.node_tree; tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (0, 0, ROT); e = nt.nodes.new("ShaderNodeTexEnvironment"); im = bpy.data.images.load(HDR); e.image = im; nt.links.new(tc.outputs["Generated"], mp.inputs[0]); nt.links.new(mp.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], nt.nodes["Background"].inputs[0])
    fn = os.path.join("hdri", opt.get("hdr", "muddy") + "_e.json")
    if os.path.exists(fn): E = json.load(open(fn))
    else:
        W, H = im.size; p = np.empty(W * H * 4, np.float32); im.pixels.foreach_get(p); p = p.reshape(H, W, 4)[::8, ::8, :3]; th = (np.arange(p.shape[0]) + 0.5) / p.shape[0] * math.pi - math.pi / 2; wgt = np.maximum(np.sin(th), 0) * np.cos(th); E = [float((p[..., i] * wgt[:, None]).sum() * (math.pi / p.shape[0]) * (2 * math.pi / p.shape[1]) / math.pi) for i in range(3)]; json.dump(E, open(fn, "w"))
    print("irradiance / pi", E); x = M("GROUND", (0.1, 0.1, 0.1), 0.9); n = x.nt; pos = x.coord()
    v = x.n("VectorMath", Vector=pos); v.operation = "SUBTRACT"; v.inputs[1].default_value = (0, 0, HC); r = x.n("Mapping", Vector=v.outputs[0]); r.inputs["Rotation"].default_value = (0, 0, ROT); q = n.nodes.new("ShaderNodeTexEnvironment"); q.image = im; n.links.new(r.outputs[0], q.inputs[0]); m = x.n("VectorMath", Vector=q.outputs[0]); m.operation = "DIVIDE"; m.inputs[1].default_value = tuple(max(1e-3, a * 1.05) for a in E); far = m.outputs[0]
    c = x.n("SeparateXYZ", Vector=pos).outputs; ax = x.math("ABSOLUTE", c[0]); wob = x.math("ADD", x.math("MULTIPLY", x.noise(0.9, 5, 0.6), 0.55), x.math("MULTIPLY", x.noise(9, 5, 0.7), 0.25)); edge = x.range(x.math("ADD", ax, wob), 2.95, 3.10, 1.0, 0.0)                         # 1 on the road
    def tex(f, tile, space="sRGB"): t = n.nodes.new("ShaderNodeTexImage"); t.image = rk.tex_image(os.path.abspath("tex/" + f), space); s = x.n("Mapping", Vector=pos); s.inputs["Scale"].default_value = (1 / tile[0], 1 / tile[1], 1); n.links.new(s.outputs[0], t.inputs[0]); return t.outputs[0]
    ag, hh, cr = tex("road_c.png", (1.5, 1.5)), tex("road_h.png", (1.5, 1.5), "Non-Color"), tex("road_crack.png", (5.6, 22.4), "Non-Color"); wet = x.range(x.math("ADD", x.noise(0.55, 4, 0.55), x.math("MULTIPLY", x.noise(5, 4), 0.10)), 0.53, 0.60, 0.0, 1.0); crk = x.range(cr, 0.0, 0.07, 1.0, 0.0)
    dry = x.n("VectorMath", Vector=ag); dry.operation = "SCALE"; dry.inputs["Scale"].default_value = 0.72; road = x.mix(x.math("MULTIPLY", wet, 0.55), dry.outputs[0], (0.012, 0.011, 0.010)); road = x.mix(crk, road, (0.006, 0.006, 0.005)); lit = tex("litter_c.png", (1.3, 1.3)); lk = x.math("MULTIPLY", x.range(x.math("ADD", ax, x.math("MULTIPLY", wob, 1.6)), 2.35, 3.05, 0.0, 1.0), x.range(x.noise(30, 5, 0.7), 0.46, 0.56, 0.0, 1.0)); road = x.mix(lk, road, lit); x.base(x.mix(edge, far, road)); x.rough(x.mix(edge, (0.9, 0.9, 0.9), x.mix(x.math("MULTIPLY", wet, x.math("SUBTRACT", 1.0, lk)), (0.42, 0.42, 0.42), (0.035, 0.035, 0.035))))
    x.link("Specular IOR Level", x.math("MULTIPLY", edge, 0.5)); rad = x.n("VectorMath", Vector=pos); rad.operation = "LENGTH"; fade = x.math("MULTIPLY", x.range(x.math("ADD", rad.outputs["Value"], x.math("MULTIPLY", x.noise(0.5, 4), 5.0)), 10.0, 16.0, 1.0, 0.0), 1.0); x.link("Alpha", x.math("MAXIMUM", fade, x.math("MULTIPLY", edge, x.range(rad.outputs["Value"], 16.0, 26.0, 1.0, 0.0)))); x.bump(x.math("MULTIPLY", x.math("MULTIPLY", hh, edge), x.math("SUBTRACT", 1.0, x.math("MULTIPLY", wet, 0.93))), 0.8, 0.006); rk.mesh("GROUND", [(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [(0, 1, 2, 3)], x.mat, smooth=None)
    # loose leaves on the tarmac
    rng = np.random.default_rng(7); vs, fs, uv = [], [], []
    for i in range(230):
        px, py = rng.uniform(-2.7, 2.7), rng.uniform(-9, 9); s = rng.uniform(0.018, 0.040); a = rng.uniform(0, 6.28); up = rng.uniform(0.001, 0.010); k = len(vs); L = [(0, -1), (0.55, -0.35), (0.5, 0.35), (0, 1), (-0.5, 0.35), (-0.55, -0.35)]; vs += [(px + s * (u * math.cos(a) - w_ * math.sin(a)), py + s * (u * math.sin(a) + w_ * math.cos(a)), 0.003 + up * abs(u) * 2) for u, w_ in L]; fs.append(tuple(range(k, k + 6)))
    lf = M("LEAF", (0.45, 0.24, 0.03), 0.45); lf.base(lf.mix(lf.n("NewGeometry").outputs["Random Per Island"], (0.55, 0.33, 0.03), (0.22, 0.07, 0.012))); rk.mesh("LEAVES", vs, fs, lf.mat, smooth=None); nt.nodes["Background"].inputs[1].default_value = float(opt.get("sky", 1.0))
    if opt.get("key", "1") == "1": l = rk.area("KEY", (4.5, 6.5, 5.0), (0, 0.5, 0.6), 3.5, 3.5, float(opt.get("keyw", 420)), (1.0, 0.95, 0.88)); l.visible_glossy = False; b = rk.area("RIM", (-3.5, -5.5, 4.0), (0, 0, 0.8), 4.0, 1.4, 520, (1.0, 0.97, 0.92)); b.visible_camera = False; b.visible_glossy = False


def studio():
    x = M("G", (0.035, 0.036, 0.038), 0.28); x.rough(x.range(x.noise(1.2, 5), 0.3, 0.7, 0.18, 0.34)); rk.box("G", (80, 80, 0.02), (0, 0, -0.01), m=x.mat); w = bpy.data.worlds.new("S"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.035, 0.037, 0.042, 1)
    for nm, l, t, sx, sy, p in (("top", (0.5, 0.2, 4.2), (0, 0, 0), 2.2, 5.6, 330), ("side", (5.5, 1.0, 2.0), (0, 0, 0.7), 5.5, 0.9, 230), ("front", (1.5, 6.5, 1.8), (0, 0, 0.6), 3.4, 0.7, 150), ("back", (-3.5, -6.0, 2.6), (0, 0, 0.7), 4.5, 1.0, 330), ("left", (-5.5, 1.5, 2.2), (0, 0, 0.7), 5.0, 0.9, 200), ("rearr", (3.0, -6.5, 2.0), (0, 0, 0.7), 3.6, 0.8, 200)): rk.area(nm, l, t, sx, sy, p)


dict(forest=forest, studio=studio)[opt.get("stage", "forest")]()
steer = math.radians(float(opt.get("steer", "14")))
for nm in ("HUB_FR", "HUB_FL"): bpy.data.objects[nm].rotation_euler[2] = steer + (math.pi if nm.endswith("L") else 0)
w, h, spp = int(opt.get("w", 800)), int(opt.get("h", 450)), int(opt.get("spp", 24)); sc.cycles.max_bounces = 10; sc.cycles.transmission_bounces = 8; sc.cycles.caustics_refractive = sc.cycles.caustics_reflective = False; sc.cycles.sample_clamp_indirect = 6.0
for v in views:
    if ":" in v:
        v, a = v.split(":"); a = math.radians(float(a)); sc.world.node_tree.nodes["Mapping"].inputs["Rotation"].default_value[2] = a; [setattr(n.inputs["Rotation"], "default_value", (0, 0, a)) for n in bpy.data.materials["GROUND"].node_tree.nodes if n.type == "MAPPING" and n.name.startswith("Mapping") and tuple(n.inputs["Scale"].default_value) == (1, 1, 1)]; opt["tag"] = f"r{int(math.degrees(a) + .5):03d}_"
    l, t, f = V[v]; rk.camera("cam", l, t, hfov=f, fstop=float(opt["f"]) if "f" in opt else None); out = os.path.join(opt.get("out", "out"), f"{opt.get('tag', 'f_')}{car}_{v}.png"); rk.render(out, w, h, spp, exposure=float(opt.get("ev", 0.0)), look=opt.get("look", "AgX - Punchy")); print("shot", v, round(time.time() - t0, 1), flush=True)
