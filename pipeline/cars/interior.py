"""What one sees through the windows: driver, seats and steering wheel of the game, a cage, dash and floor of our own."""
import json, os, numpy as np, bpy
import kit as K
from kit import *
UNPACK = os.path.join(K.WORK, "unpack")                                          # node pipeline/car/in_unpack.mjs public/assets/car/driver.pack BUILD_DIR/cars/unpack/driver, the same for wheel


def material(s):
    x = rk.M("IN_" + s, (0.5, 0.5, 0.5), 0.5); t = x.nt.nodes.new("ShaderNodeTexImage"); t.image = rk.tex_image(os.path.join(K.WORK, "tex", f"{s}_base.png")); x.base(t.outputs[0]); o = x.nt.nodes.new("ShaderNodeTexImage"); o.image = rk.tex_image(os.path.join(K.WORK, "tex", f"{s}_orm.png"), "Non-Color"); q = x.n("SeparateColor", Color=o.outputs[0]).outputs; x.rough(q[1]); x.link("Metallic", q[2]); x.link("Coat Weight", q[0]); return x.mat


def pack(s, far=False):
    d = os.path.join(UNPACK, s); m = json.load(open(d + "/meta.json")); P = np.fromfile(d + "/pos.f32", np.float32).reshape(-1, 3); vb = np.fromfile(d + "/vb.u8", np.uint8).reshape(-1, 20); I = np.fromfile(d + "/ib.u32", np.uint32).reshape(-1, 3); uv = vb[:, 16:20].copy().view(np.uint16).astype(np.float32) / 65535; uv[:, 1] = 1 - uv[:, 1]; mt = material(s)
    for n in m["nodes"]:
        for w in n["draws"]:
            f = w["name"].endswith("_far")
            if f != far or w["kind"] in ("led",) or "rim_free" in w["name"]: continue
            T = I[w["first"] // 3:(w["first"] + w["count"]) // 3]; u, inv = np.unique(T, return_inverse=True); o = rk.mesh("IN_" + w["name"], P[u], inv.reshape(-1, 3).astype(np.int32), MT["black_gloss"] if w["kind"] in ("visor", "screen") else mt, uv=uv[u], smooth=50); o["inside"] = 1


def make(A):
    S = A.S; c = A.CABIN; dy = c.get("dy", 0.0); pack("driver", K.QUAL["H"] > 0.05); pack("wheel", K.QUAL["H"] > 0.05)
    # dash: a rounded shelf that ends under the windscreen
    y0, z0 = c["dash"]; f = lambda x, y, z: rmax(rmax(z - (z0 - 0.045 * np.clip((y - y0) / 0.3, -1, 1) ** 2 * (y < y0)), (y0 - 0.06 - y) + 0.35 * np.maximum(z0 - 0.02 - z, 0), 0.04), np.maximum(np.maximum(np.abs(x) - (S.side_x(y, np.full_like(y, 0.95)) - 0.055), 0.55 - z), y - (y0 + 0.42)), 0.02)
    implicit("DASH", f, (-0.76, y0 - 0.10, 0.52), (0.76, y0 + 0.45, z0 + 0.03), 0.016, "dash", skin=False)
    rk.box("FLOOR", (1.36, 2.0, 0.02), (0, -0.40, 0.30), m=MT["dash"]); rk.box("TUNNEL", (0.26, 1.5, 0.16), (0, -0.2, 0.37), r=0.05, m=MT["dash"]); rk.box("BULK", (1.25, 0.02, 0.62), (0, -0.98, 0.60), (-0.10, 0, 0), m=MT["dash"])
    # cage follows the roof
    hx = lambda y, z: float(S.side_x(np.array(y), np.array(z))) - 0.062; rz = lambda x, y: float(S.roof_z(np.array(abs(x)), np.array(y))) - 0.052; yb, yf = -0.70, c.get("cage_y", 0.02); b = [(hx(yb, 0.9) - 0.01, yb, 0.30), (hx(yb, 0.92), yb, 0.92), (hx(yb, 1.30) - 0.02, yb, rz(0.50, yb))]
    P = b + [(-q[0], q[1], q[2]) for q in b[::-1]]; rk.tube("CAGE", P, 0.020, MT["cage"], bend=0.09, seg=14); xf = hx(yf, 1.28) - 0.03; w0 = c.get("cage_foot", (0.62, 0.88))
    tube2("CAGE_A", [(w0[1] - 0.24 + 0.02, 0.50, 0.32), (hx(0.55, 0.9) - 0.01, w0[0], w0[1]), (xf, yf, rz(xf, yf)), (b[2][0], yb, b[2][2])], 0.019, "cage", bend=0.07); rk.tube("CAGE_H", [(-xf, yf, rz(xf, yf)), (xf, yf, rz(xf, yf))], 0.018, MT["cage"], seg=14); ys = c.get("stay", -1.30)
    tube2("CAGE_S", [(b[2][0] - 0.03, yb, b[2][2] - 0.02), (0.50, ys, 0.90)], 0.018, "cage"); tube2("CAGE_D", [(b[1][0], yb, 0.80), (hx(0.5, 0.9) - 0.01, 0.50, 0.42)], 0.017, "cage"); tube2("CAGE_D2", [(b[1][0], yb, 0.42), (hx(0.5, 0.9) - 0.01, 0.50, 0.74)], 0.017, "cage"); rk.tube("CAGE_X", [(-b[2][0] + 0.03, yb, b[2][2] - 0.02), (b[1][0] - 0.02, yb, 0.40)], 0.017, MT["cage"], seg=14)
    rk.box("SHELF", (1.10, 0.5, 0.02), (0, ys - 0.12, 0.90), m=MT["dash"])
