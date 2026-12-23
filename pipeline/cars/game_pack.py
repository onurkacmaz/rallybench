"""Step 5 of the game data: exterior.raw.pack and the pictures. python game_pack.py hoshi <folder in public/assets>   then: node pipeline/lib/squeeze.mjs <raw> <folder>/exterior.pack

Formats: docs/ASSETS.md, chapter car/. Also writes names.npz for pipeline/car/hurt.py: for every triangle of the node `body` the name that the same part has on the VARG R4, so that the damage knows what can fall off."""
import sys, os, json, re
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import pack as PK
car, out = sys.argv[1:3]; WORK = os.path.join(os.environ["BUILD_DIR"], "cars"); D = os.path.join(WORK, car); os.makedirs(out, exist_ok=True)
z = np.load(D + "/mesh.npz"); P, N, UV, T, G, T1, G1 = (z[k] for k in ("P", "N", "UV", "T", "G", "T1", "G1")); X = np.load(D + "/tangent.npy"); GR = json.load(open(D + "/groups.json"))["groups"]; old = json.load(open(os.path.join(WORK, "unpack", "exterior", "meta.json")))
side = lambda x: "l" if x < 0 else "r"; STRENGTH = old["lampStrength"]


def draw_of(g, c):
    """Kind and name of the draw for a triangle of group g with its middle c, light of a lamp, name for the damage."""
    n, m, s = g["name"], g["mat"], side(c[0]); k = re.sub(r"\.\d+$", "", n); S = s.upper()
    if m == "GLASS":
        w = "ws" if "_WS" in k else "rear" if "REAR" in k else ("door_" if "DOOR" in k else "quarter_") + s; return "glass", "glass_" + w, None, "GLASS"
    if m == "DECAL": return "glass", "stickers", None, "DECAL_CREW"
    if k.startswith("MIRROR_GLASS"): return "mirror", "mirror_glass_" + s, None, "MIRROR_GLASS_" + S
    if m.startswith("LENS") and "LENS" in k:
        if k.startswith("HEAD"): return "lamp", "head", "head", "HEAD_LENS"
        if k.startswith("IND"): return "lamp", "indicator", "indicator", "CORNER_LENS"
        if "MID" in k: return "lamp", "reverse", "reverse", "TAIL_REVERSE"
        low = "TAIL_IN" in k or k.startswith("TAIL_LENS") and c[2] < .93; return "lamp", "brake" if low else "rear", "brake" if low else "rear", "TAIL_LENS"
    A = [("BUMPER_F", "BUMPER_F_FACE"), ("MESH_", "SHEET_INTAKE_MESH"), ("SPLITTER", "FRONT_LIP"), ("FOG_LID", "BUMPER_F_FACE"), ("DUCT_BLADE", "BUMPER_F_FACE"), ("STAY", "FRONT_LIP"), ("GRILLE", "BUMPER_F_FACE" if car == "kobold" else "GRILLE"), ("BUMPER_R", "BUMPER_R_FACE"), ("TOW", "BUMPER_F_FACE" if c[1] > 0 else "BUMPER_R_FACE"), ("BONNET", "BONNET"), ("LOUVRE", "VENT_LOUVRE"), ("PIN", "PIN_PLATE"),
         ("MIRROR", "MIRROR_SHELL"), ("WING_BLADE", "SPOILER_WING"), ("WING_LOW", "SPOILER_WING"), ("WING_END", "SPOILER_END"), ("WING_STAND", "SPOILER_STAND"), ("ROOF_SCOOP", "ROOF_SCOOP"), ("SKIRT", "SKIRT_" + S), ("SLAT", "BUMPER_F_FACE" if car == "kobold" else "GRILLE"), ("FRIT_GLASS_REAR", "FRIT_REAR"), ("FRIT_GLASS_WS", "WS_FRIT"), ("FRIT_", "FRIT_SIDE")]
    f = next((b for a, b in A if k.startswith(a)), k); return "opaque", "body", None, "fast_" + k if "." in n and k.startswith("fast") else f


NODES = ["body", "wheel_fl", "wheel_rl", "wheel_fr", "wheel_rr", "hub_fl", "hub_fr", "hub_rl", "hub_rr", "arm_fl", "arm_fr", "arm_rl", "arm_rr", "flap_fl", "flap_fr", "flap_rl", "flap_rr"]; rows = {n: [] for n in NODES}
node = np.array([g["node"] for g in GR]); lod = np.array([g["lod"] for g in GR]); own = np.array([g["own"] for g in GR])
def add(T, G, l):
    c = P[T].mean(1)
    for g in np.unique(G):
        k = np.nonzero(G == g)[0]; q = GR[g]
        if not q["own"] and q["lod"] != l: continue
        if q["node"] != "body": rows[q["node"]].append((T[k], "opaque", q["node"], None, "", l, 0)); continue
        kinds = [draw_of(q, x) for x in c[k]]
        for u in sorted(set(kinds), key=str): i = [j for j, x in enumerate(kinds) if x == u]; rows["body"].append((T[k[i]], u[0], u[1], u[2], u[3], l, q["hero"] if u[0] in ("opaque", "mirror") else 0))
add(T, G, 0); add(T1, G1, 1); old_ = ~own[G] & (lod[G] == 1); add(T[old_], G[old_], 1)
ib, nodes, names, seen = [], [], [], {}; first = 0; vert = np.full(len(P), -1); order = []; VN = []; at = 0
def morton(c):
    c = c - c.min(0); q = (c / max(c.max(), 1e-9) * 1023).astype(np.uint64); o = np.zeros(len(c), np.uint64)
    for b in range(10):
        for a in range(3): o |= ((q[:, a] >> np.uint64(b)) & np.uint64(1)) << np.uint64(3 * b + a)
    return o
ORDER = {k: i for i, k in enumerate(("opaque", "mirror", "lamp", "glass"))}; vb = []
for n in NODES:
    if n in ("wheel_rl", "wheel_rr"): f = next(q for q in nodes if q["name"] == n.replace("_r", "_f")); nodes.append(dict(f, name=n, lo=[f["lo"][0], f["lo"][1] - 2.46, f["lo"][2]], pivot=[f["pivot"][0], -1.23, .325], draws=[dict(d, name=d["name"].replace("_f", "_r", 1)) for d in f["draws"]])); continue
    groups = {}
    for t, kind, dn, light, nm, l, hero in rows[n]:
        name = dn if kind != "opaque" else dn + ("" if hero else "_rest"); name = name.replace("_rest", "") + "_far" if l else name; groups.setdefault((l, ORDER[kind], 0 if hero else 1, name, kind, light), []).append((t, nm))
    used = np.unique(np.concatenate([t for v in groups.values() for t, _ in v])); p = P[used]; lo = p.min(0) - 1e-4; size = p.max(0) + 1e-4 - lo; new = np.full(len(P), -1); new[used] = np.arange(len(used)) + at; at += len(used)
    vb.append(PK.interleave(PK.unorm(np.concatenate([(p - lo) / size, np.zeros((len(p), 1))], 1), 16), PK.snorm(PK.oct_encode(N[used]), 16), PK.snorm(np.concatenate([PK.oct_encode(X[used, :3]), X[used, 3:4], np.zeros((len(p), 1))], 1), 8), PK.unorm(UV[used], 16))); draws = []
    for key in sorted(groups, key=lambda k: k[:4]):
        t = np.concatenate([q for q, _ in groups[key]]); w = np.concatenate([[nm] * len(q) for q, nm in groups[key]]); o = np.argsort(morton(P[t].mean(1)), kind="stable"); t, w = t[o], w[o]; d = dict(kind=key[4], first=first, count=len(t) * 3, hero=1 - key[2], lod=key[0], name=key[3])
        if key[4] == "lamp": d.update(light=key[5], strength=STRENGTH[key[5]])
        if key[4] == "glass": d["tint"] = [1, 1, 1] if key[3].startswith("stickers") else [.86, .93, .90]
        draws.append(d); ib.append(new[t]); names += [(first // 3 + i, s) for i, s in enumerate(w)] if n == "body" else []; first += len(t) * 3
    pivot = [0, 0, 0] if n == "body" else [float(x) for x in next(q for q in old["nodes"] if q["name"] == n)["pivot"]] if not n.startswith("flap") else [0, float(p[:, 1].max() - .006), float(p[:, 2].max())]
    nodes.append(dict(name=n, parent=None, lo=[float(x) for x in lo], size=[float(x) for x in size], pivot=pivot, axes=[[1, 0, 0], [0, 1, 0], [0, 0, 1]], draws=draws))
IB, VB = np.concatenate(ib).astype(np.uint32), np.concatenate(vb); keep = {k: old[k] for k in ("normals", "glass", "lamps", "suspension", "wheelRadius", "coatRoughness")}
near = sum(d["count"] for n in nodes for d in n["draws"] if d["lod"] == 0) // 3; meta = dict(set="exterior", car=car, triangles=dict(lod0=near, lod1=sum(d["count"] for n in nodes for d in n["draws"] if d["lod"] == 1) // 3), atlas=4096, prtScale=json.load(open(D + "/prt.json")), lampStrength=STRENGTH, emitScale=1, nodes=nodes, **keep)
PK.write_pack(D + "/exterior.raw.pack", meta, dict(vb=VB, ib=IB.reshape(-1)), dict(vb="vertex", ib="index")); np.savez(D + "/names.npz", tri=np.array([a for a, _ in names]), name=np.array([b for _, b in names]))
if len(sys.argv) < 4:
    for k, q in (("base", 80), ("nrm", 82), ("orm", 72)): Image.fromarray(np.load(D + f"/exterior_{k}.npy")).save(os.path.join(out, f"exterior_{k}.avif"), quality=q, subsampling="4:4:4", speed=6)
    Image.fromarray(np.load(D + "/exterior_emit.npy")).save(os.path.join(out, "exterior_emit.avif"), quality=80, subsampling="4:4:4", speed=6); R = np.load(D + "/exterior_prt.npy")
    for k in range(8): Image.fromarray(R[..., k * 3:k * 3 + 3]).save(os.path.join(out, f"exterior_prt{k}.avif"), quality=72, subsampling="4:4:4", speed=6)
print(car, "vertices", len(VB), "triangles", meta["triangles"], [(d["name"], d["count"] // 3) for d in nodes[0]["draws"] if d["lod"] == 0])
