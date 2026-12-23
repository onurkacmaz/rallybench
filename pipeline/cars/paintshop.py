"""Materials and the livery (one picture made of five straight views of the car)."""
import os, bpy, numpy as np
import kit as K, rk
from rk import M


def materials(car):
    d = {}; m = lambda n, c, r, metal=0.0, **kw: M(n, c, r, metal, **kw).mat; g = dict(hoshi=(0.010, 0.040, 0.300), kobold=(0.60, 0.60, 0.60))[car]
    d["paint"] = m("PAINT", g, 0.38, 0.25 if car == "hoshi" else 0.0, Coat_Weight=1.0, Coat_Roughness=0.03)
    d["trim"] = m("TRIM", (0.018, 0.018, 0.019), 0.42); d["rubber"] = m("RUBBER", (0.012, 0.012, 0.012), 0.55); d["void"] = m("VOID", (0.008, 0.008, 0.008), 0.9); d["frit"] = m("FRIT", (0.008, 0.008, 0.009), 0.3); d["mesh"] = m("MESH", (0.020, 0.020, 0.021), 0.38, 0.5); d["carbon"] = m("CARBON", (0.022, 0.022, 0.024), 0.32, Coat_Weight=1.0, Coat_Roughness=0.05)
    x = M("GLASS", (0.80, 0.88, 0.86), 0.0, IOR=1.45, Transmission_Weight=1.0); nt = x.nt; lp = nt.nodes.new("ShaderNodeLightPath"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); tr.inputs[0].default_value = (0.72, 0.80, 0.78, 1); mx = nt.nodes.new("ShaderNodeMixShader"); out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"); nt.links.new(lp.outputs["Is Shadow Ray"], mx.inputs[0]); nt.links.new(x.b.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs[0]); d["glass"] = x.mat
    d["lens"] = m("LENS", (0.97, 0.98, 0.98), 0.0, IOR=1.40, Transmission_Weight=1.0); d["lens_red"] = m("LENS_RED", (0.80, 0.012, 0.010), 0.04, IOR=1.45, Transmission_Weight=0.85); d["lens_amber"] = m("LENS_AMBER", (1.0, 0.30, 0.02), 0.04, IOR=1.45, Transmission_Weight=0.8); d["lens_smoke"] = m("LENS_SMOKE", (0.35, 0.36, 0.37), 0.0, IOR=1.40, Transmission_Weight=1.0)
    d["chrome"] = m("CHROME", (0.88, 0.89, 0.90), 0.06, 1.0); d["lamp_black"] = m("LAMP_BLACK", (0.020, 0.020, 0.021), 0.35); d["lamp_silver"] = m("LAMP_SILVER", (0.60, 0.61, 0.62), 0.22, 0.9); d["lamp_ring"] = m("LAMP_RING", (0.55, 0.56, 0.57), 0.18, 1.0); d["bulb"] = rk.emissive("BULB", (1.0, 0.86, 0.66), 14.0); d["led"] = rk.emissive("LED", (0.85, 0.93, 1.0), 9.0); d["tail_on"] = rk.emissive("TAIL_ON", (1.0, 0.03, 0.02), 1.4)
    d["steel"] = m("STEEL", (0.46, 0.46, 0.47), 0.32, 1.0); d["alloy"] = m("ALLOY", (0.60, 0.60, 0.61), 0.30, 1.0); d["red"] = m("RED", (0.55, 0.010, 0.012), 0.35, Coat_Weight=0.6); d["white"] = m("WHITE", (0.72, 0.72, 0.70), 0.35, Coat_Weight=0.6); d["accent"] = m("ACCENT", (0.72, 0.86, 0.01) if car == "hoshi" else (0.20, 0.90, 0.04), 0.35, Coat_Weight=0.8)
    d["black_gloss"] = m("BLACK_GLOSS", (0.010, 0.010, 0.011), 0.25, Coat_Weight=1.0, Coat_Roughness=0.03); d["exhaust"] = m("EXHAUST", (0.42, 0.38, 0.34), 0.28, 1.0); d["cage"] = m("CAGE", (0.50, 0.50, 0.49) if car == "hoshi" else (0.55, 0.55, 0.54), 0.4, Coat_Weight=0.4); d["cloth"] = m("CLOTH", (0.020, 0.020, 0.024), 0.9); d["seat"] = m("SEAT", (0.016, 0.016, 0.018), 0.5); d["dash"] = m("DASH", (0.016, 0.016, 0.017), 0.75); d["strap"] = m("STRAP", (0.45, 0.010, 0.012), 0.7)
    d["flap"] = m("FLAP", (0.010, 0.032, 0.22) if car == "hoshi" else (0.010, 0.010, 0.011), 0.5); d["mirror"] = m("MIRROR", (0.85, 0.87, 0.87), 0.01, 1.0); return d


def mud(x, sides, amount):
    """Dirt film 0..1 from height, the spray of the wheels and noise (object space = car space)."""
    c = x.n("SeparateXYZ", Vector=x.coord()).outputs; low = x.range(c[2], 0.72, 0.24, 0.0, 1.0); n = x.range(x.noise(7, 8, 0.7), 0.36, 0.70, 0.0, 1.0); fine = x.range(x.noise(95, 6, 0.75), 0.50, 0.66, 0.0, 1.0); f = x.math("MULTIPLY", x.math("POWER", low, 1.7), x.math("ADD", 0.35, x.math("MULTIPLY", n, 0.65)))
    for ax in sides:                                                             # fans behind the wheels
        dy = x.math("SUBTRACT", ax - 0.40, c[1]); fan = x.math("MULTIPLY", x.range(dy, -0.10, 0.02, 0.0, 1.0), x.range(dy, 0.75, 0.02, 0.0, 1.0)); f = x.math("ADD", f, x.math("MULTIPLY", x.math("MULTIPLY", fan, x.range(c[2], 0.95, 0.30, 0.0, 0.75)), x.math("ADD", 0.25, x.math("MULTIPLY", n, 0.75))))
    drops = x.math("MULTIPLY", fine, x.range(c[2], 1.05, 0.35, 0.0, 0.55)); return x.math("MULTIPLY", x.math("MINIMUM", x.math("ADD", f, drops), 1.0), amount)


def livery(car, objs, amount=0.62):
    """Every painted face looks at one of the five views of the atlas."""
    import atlas, importlib
    S = importlib.import_module(car + "_shape"); mt = bpy.data.materials["PAINT"]; nt = mt.node_tree; b = nt.nodes["Principled BSDF"]; x = M.__new__(M); x.m, x.nt, x.b, x.last_normal, x._tc = mt, nt, b, None, None
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = rk.tex_image(os.path.join(K.WORK, "tex", car + "_livery.png")); t.interpolation = "Cubic"; u = x.n("UVMap"); u.uv_map = "ATLAS"; nt.links.new(u.outputs[0], t.inputs[0]); col = t.outputs[0]
    if car == "hoshi": q = x.n("SeparateColor", Color=col).outputs; metal = x.range(q[1], 0.06, 0.20, 0.55, 0.0)
    k = mud(x, (S.YF, S.YR), amount); x.base(x.mix(k, col, x.mix(x.noise(24, 5), (0.105, 0.075, 0.048), (0.060, 0.043, 0.028)))); inv = x.math("SUBTRACT", 1.0, k); x.link("Coat Weight", x.math("MULTIPLY", inv, x.math("MULTIPLY", inv, inv))); x.rough(x.range(k, 0.0, 1.0, 0.34, 0.80)); x.link("Metallic", x.math("MULTIPLY", metal, inv) if car == "hoshi" else 0.0); x.link("Coat Roughness", x.range(k, 0.0, 0.5, 0.025, 0.25))
    x.bump(x.math("MULTIPLY", k, x.noise(260, 4, 0.7)), 0.5, 0.0012)
    for o in objs:
        me = o.data; nl, nf = len(me.loops), len(me.polygons); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); W = np.array(o.matrix_world); co = co.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]; vi = np.empty(nl, np.int32); me.loops.foreach_get("vertex_index", vi); tot = np.empty(nf, np.int32); me.polygons.foreach_get("loop_total", tot); c = np.empty(nf * 3, np.float32); me.polygons.foreach_get("center", c); n = np.empty(nf * 3, np.float32); me.polygons.foreach_get("normal", n)
        c = c.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]; n = n.reshape(-1, 3) @ W[:3, :3].T; ch = np.repeat(atlas.choose(c, n, o.name), tot); lay = me.uv_layers.get("ATLAS") or me.uv_layers.new(name="ATLAS"); lay.data.foreach_set("uv", atlas.uv(co[vi].astype(float), ch).astype(np.float32).ravel())
