"""Step 3 of the game data: the outside of a car as few triangles with one atlas. python game_mesh.py hoshi   (plain Python: numpy, scipy, embreex, xatlas; node for game_reduce.mjs)

parts.npz (game_parts.py) -> mesh.npz. Parts of the car itself are welded, reduced, turned the right way round and freed of what nobody can see. Tyres, brakes and links are those of the VARG R4: their triangles come from
its finished pack (node pipeline/car/in_unpack.mjs public/assets/car/exterior.pack BUILD_DIR/cars/unpack/exterior) and keep their old uv, from which game_bake.py takes their pictures."""
import sys, os, json, re, subprocess, time
import numpy as np
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
car = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(os.environ["BUILD_DIR"], "cars"); D = os.path.join(WORK, car); T0 = time.time(); log = lambda *a: print(f"[{time.time() - T0:5.1f}s]", *a, flush=True)
z = np.load(D + "/parts.npz"); names, mats = [str(n) for n in z["names"]], [str(n) for n in z["mats"]]
sys.path.insert(0, HERE); SHAPE = __import__(car + "_shape"); COWL = dict(hoshi=1.0, kobold=1.17)[car]                      # y where the bonnet begins behind the cowl
HUB = {"wheel_fl": (-.78, 1.23, .325), "wheel_fr": (.78, 1.23, .325), "wheel_rl": (-.78, -1.23, .325), "wheel_rr": (.78, -1.23, .325)}


def rays(scene, O, Dr, far=None, n=2_000_000):
    """Number of the triangle that each ray meets (-1 = none), its place on it and the distance."""
    out = dict(primID=[], u=[], v=[], tfar=[])
    for i in range(0, len(O), n):
        r = scene.run(np.ascontiguousarray(O[i:i + n], np.float32), np.ascontiguousarray(Dr[i:i + n], np.float32), dists=None if far is None else np.full(len(O[i:i + n]), far, np.float32), output=1)
        for k in out: out[k].append(np.array(r[k]))
    return {k: np.concatenate(v) for k, v in out.items()}


def scene_of(P, T):
    s = rtcs.EmbreeScene(); TriangleMesh(s, np.ascontiguousarray(P[T], np.float32)); return s


# ---------------------------------------------------------------- weld and reduce the parts of the car
def rule(n, m):
    """Error in metres, weights of normal and uv, texels against those of the paint, seen from the seat."""
    k = n.split(".")[0]
    if k.startswith("CORE"): return .002 if k == "CORE_CURTAIN" else .006, 1, 1, .22, int(k != "CORE")
    if k.startswith(("CAGE", "FLOOR", "TUNNEL", "BULK", "SHELF", "DASH")): return .0015, 2, 1, .22, 0
    if k.startswith("@"): return .0004, 2.5, 5, 1.0, 0
    hero = k.startswith(("BONNET", "COWL", "WING_R", "WING_L", "MIRROR", "PIN", "LOUVRE")) and not k.startswith("WING_BLADE")
    if m == "PAINT": return .00035, 5, 400, 1.0, int(hero)
    if m == "GLASS": return .0006, 3, 1, .32, 0
    if m in ("VOID", "FRIT"): return .003, 1, 1, .20, int(hero)
    if k.startswith(("SEAL", "GAP", "DITCH")): return .0007, 1.6, 1, .42, 0
    if m.startswith("LENS") or m in ("CHROME", "LAMP_SILVER", "LAMP_BLACK", "LAMP_RING", "BULB", "LED", "TAIL_ON"): return .0004, 2.5, 1, 1.2, 0
    return .0005, 2.0, 1, .60, int(hero)


INSIDE = re.compile(r"^(HEAD_(?!LENS)|IND_(?!LENS)|TAIL_(IN|MID|OUT)_HOUSE|TAIL_HOUSE|TAIL_B|TAIL_LED|PROJ|DRL)")                     # behind the covers of the lamps
P, N, U, O, M = z["P"], z["N"], z["U"], z["O"], z["M"]; key = O.astype(np.int64) * 64 + M; order = np.argsort(key, kind="stable"); P, N, U, O, M, key = P[order], N[order], U[order], O[order], M[order], key[order]; cuts = np.concatenate([[0], np.nonzero(np.diff(key))[0] + 1, [len(key)]])
V, A, I, J, at = [], [], [], [], 0; nv = 0
for a, b in zip(cuts[:-1], cuts[1:]):
    n, m = names[O[a]], mats[M[a]]
    if INSIDE.match(n): continue
    p, nn, u = P[a:b].reshape(-1, 3), N[a:b].reshape(-1, 3), U[a:b].reshape(-1, 2); u = u if m in ("PAINT", "DECAL") else u * 0; q = np.round(np.hstack([p / 2e-5, nn * 40, u * 8192])).astype(np.int64); h = (q * np.array([1000003, 998244353, 1500450271, 3267000013, 5915587277, 2860486313, 7368787, 9576890767], np.int64)).sum(1); h ^= h >> 31; _, f, inv = np.unique(h, return_index=True, return_inverse=True); t = inv.reshape(-1, 3); t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    if m == "GLASS" or m.startswith("LENS") and "LENS" in n:
        q = p[f]; c = q[t].mean(1); g = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]); g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-20; F = lambda r: SHAPE.F_body(*r.T); away = c - np.stack([0 * c[:, 0], np.clip(c[:, 1], -.9, .9), 0 * c[:, 0] + .75], 1)
        t = t[np.where(np.abs(F(c)) < .03, (F(c + g * .001) - F(c - g * .001)) / .002, (g * away).sum(1) / np.linalg.norm(away, axis=1)) > .3]          # only the outer sheet, the one that looks out of the shape of the car
    if not len(t): continue
    base = nv; V.append(p[f]); A.append(np.hstack([nn[f], u[f]])); nv += len(f); front = p[f][t].mean(1)[:, 1] > COWL
    for n, t in ((("CORE_FRONT", t[front]), ("CORE", t[~front])) if n == "CORE" else ((n, t),)):                      # from the seat only what lies under the bonnet: the rest would stand behind the windscreen
        e, wn, wu, dens, hero = rule(n, m); I.append(t + base); J.append(dict(name=n, mat=m, first=at, count=len(t) * 3, error=e, wn=wn, wu=wu, dens=dens, hero=hero)); at += len(t) * 3
# a dark curtain below the rear edge of the bonnet and the wings: from the seat one would look under them onto the road
q = P[np.isin(O, [i for i, n in enumerate(names) if n.split(".")[0] in ("BONNET", "WING_L", "WING_R")])].reshape(-1, 3); X = np.arange(-.78, .781, .02); edge = []
for x in X: r = q[np.abs(q[:, 0] - x) < .012]; r = r[r[:, 2] > r[:, 2].max() - .12]; y = r[:, 1].min() + .03; edge.append((x, y, r[r[:, 1] < y, 2].max() - .014))
edge = np.array(edge); k = np.arange(len(X) - 1); m = len(X); t = np.concatenate([np.stack([k, k + m, k + 1], 1), np.stack([k + 1, k + m, k + 1 + m], 1)]); e, wn, wu, dens, hero = rule("CORE_CURTAIN", "VOID")
V.append(np.vstack([edge, edge + [0, .08, -.40]])); A.append(np.tile([0, -1.0, 0, 0, 0], (2 * m, 1))); I.append(t + nv); nv += 2 * m; J.append(dict(name="CORE_CURTAIN", mat="VOID", first=at, count=len(t) * 3, error=e, wn=wn, wu=wu, dens=dens, hero=hero)); at += len(t) * 3
V, A, I = np.vstack(V).astype(np.float32), np.vstack(A).astype(np.float32), np.vstack(I).astype(np.uint32); full = (V, A, I)


def reduce(tag, V, A, I, J):
    f = lambda k: os.path.join(D, k); V.astype("<f4").tofile(f(tag + "_pos.f32")); A.astype("<f4").tofile(f(tag + "_att.f32")); I.astype("<u4").tofile(f(tag + "_ib.u32")); json.dump(J, open(f(tag + ".json"), "w")); print(subprocess.run(["node", os.path.join(HERE, "game_reduce.mjs"), D, tag, tag + "_out"], check=True, capture_output=True, text=True).stdout.strip())
    return np.fromfile(f(tag + "_out_ib.u32"), "<u4").reshape(-1, 3).astype(np.int64), json.load(open(f(tag + "_out.json")))


log("welded", len(V), "vertices", len(I), "triangles"); T, J = reduce("l0", V, A, I, J); ob = np.repeat(np.arange(len(J)), [j["count"] // 3 for j in J]); log("reduced")

# ---------------------------------------------------------------- which triangles can be seen, and from which side
clear = np.array([j["mat"] in ("GLASS", "DECAL") or j["mat"].startswith("LENS") for j in J]); rim = np.array([j["name"].startswith("@") for j in J]); dirs = np.random.default_rng(2).normal(size=(4096, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); body = ~rim[ob]
def open_sides(T, solid):
    """Share of the directions in front of and behind every triangle that leave the car."""
    s = scene_of(V, solid); c = V[T]; n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-20; K = 90; r = np.random.default_rng(3); w = r.dirichlet((1.2, 1.2, 1.2), (len(T), K)); at = np.einsum("tki,tij->tkj", w, c); d = dirs[r.integers(0, len(dirs), (len(T), K))]; d = d * np.where((d * n[:, None]).sum(-1, keepdims=True) < 0, -1, 1); out = []
    for sg in (1, -1): h = rays(s, (at + n[:, None] * 2e-4 * sg).reshape(-1, 3), (d * sg).reshape(-1, 3))["primID"].reshape(len(T), K); out.append((h < 0).mean(1))
    return out
f, b = open_sides(T, T[body & ~clear[ob]]); f[rim[ob]], b[rim[ob]] = open_sides(T[rim[ob]], T[rim[ob]]); vn = A[T, :3].mean(1); c = V[T]; gn = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); wrong = (b > .02) & (f < .25 * b); shell = np.array([j["mat"] == "PAINT" and j["name"].startswith(("ROOF", "SIDE", "DOOR", "HATCH", "BOOT")) and "SCOOP" not in j["name"] for j in J]); thin = (b > np.where(shell[ob], .002, .06)) & (f > np.where(shell[ob], .002, .06)) & ~clear[ob]; inside = np.array([j["name"].startswith(("CORE_CURTAIN", "CAGE", "FLOOR", "TUNNEL", "BULK", "SHELF", "DASH")) for j in J]); lost = (f < .001) & (b < .001) & ~rim[ob] & ~clear[ob] & ~inside[ob]
high = shell[ob] & (c[:, :, 2].mean(1) > .80); thin |= high; lost &= ~high                                      # through the windows one sees the inside of everything round them
curtain = np.array([j["name"] == "CORE_CURTAIN" for j in J])[ob]; wrong &= ~curtain; thin &= ~curtain
print("turned round", int(wrong[body].sum()), "both sides", int(thin.sum()), "never seen", int(lost.sum()), "of", len(T)); T[wrong] = T[wrong][:, ::-1]; keep = ~lost; T, ob, thin = T[keep], ob[keep], thin[keep]
# vertices follow the side that is seen
def split(V, A, T, ob):
    """Own vertices for every object; normals look to the side of their triangle."""
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); s = np.where((A[T, :3].mean(1) * n).sum(1) < 0, 1, 0); k = T * 2 + s[:, None]; u, inv = np.unique(ob[:, None].astype(np.int64) * (len(V) * 2) + k, return_inverse=True); v = (u % (len(V) * 2)) // 2; A2 = A[v].copy(); A2[(u % 2) == 1, :3] *= -1; return V[v], A2, inv.reshape(-1, 3)
inner = {j: len(J) + i for i, j in enumerate(np.unique(ob[thin]))}; J += [dict(J[j], mat="INNER" if J[j]["mat"] == "PAINT" else J[j]["mat"], dens=.2, hero=0) for j in inner]; rim = np.append(rim, [rim[j] for j in inner])
back = T[thin][:, ::-1]; T2 = np.vstack([T, back]); ob2 = np.append(ob, [inner[j] for j in ob[thin]]).astype(int); o = np.argsort(ob2, kind="stable"); V, A, T = split(V, A, T2[o], ob2[o]); ob = ob2[o]; log("sorted", len(V), len(T))

# ---------------------------------------------------------------- tyres, brakes and links of the VARG R4
src = os.path.join(WORK, "unpack", "exterior"); meta = json.load(open(src + "/meta.json")); vb = np.fromfile(src + "/vb.u8", np.uint8).reshape(-1, 20); pos = np.fromfile(src + "/pos.f32", np.float32).reshape(-1, 3); ib = np.fromfile(src + "/ib.u32", "<u4").reshape(-1, 3).astype(np.int64)
def unoct(e): n = np.concatenate([e, 1 - np.abs(e).sum(1, keepdims=True)], 1); d = np.maximum(-n[:, 2:], 0); n[:, :2] -= np.where(n[:, :2] >= 0, d, -d); return n / np.linalg.norm(n, axis=1, keepdims=True)
vn = unoct(vb[:, 8:12].copy().view("<i2") / 32767.0); vuv = vb[:, 16:20].copy().view("<u2") / 65535.0; vtan = np.concatenate([unoct(vb[:, 12:14].copy().view("i1") / 127.0), np.sign(vb[:, 14:15].copy().view("i1"))], 1); old = dict(P=[], N=[], U=[], G=[], T=[], node=[], lod=[]); nb = 0
for n in meta["nodes"]:
    k = n["name"]
    if k.startswith(("body", "flap")) or k in ("wheel_rl", "wheel_rr"): continue
    for x in n["draws"]:
        t = ib[x["first"] // 3:(x["first"] + x["count"]) // 3]
        if k.startswith("wheel"): q = pos[t].mean(1) - HUB[k]; t = t[np.hypot(q[:, 1], q[:, 2]) > .1955]                      # only the tyre, the rims are our own
        u, inv = np.unique(t, return_inverse=True); old["P"].append(pos[u]); old["N"].append(vn[u]); old["U"].append(vuv[u]); old["G"].append(vtan[u]); old["T"].append(inv.reshape(-1, 3) + nb); nb += len(u); old["node"] += [k] * len(t); old["lod"] += [x["lod"]] * len(t)
OP, ON, OU, OG, OT = (np.vstack(old[k]) for k in "PNUGT"); onode, olod = np.array(old["node"]), np.array(old["lod"]); log("of the VARG R4", len(OT), "triangles")

# ---------------------------------------------------------------- one atlas
import xatlas
area = lambda P, T: np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1).sum() / 2
jobs = []                                                                          # vertices, triangles, normals, density
for j in np.unique(ob):
    k = ob == j; u, inv = np.unique(T[k], return_inverse=True)
    if not rim[j]: jobs.append((("own", j, ""), u, inv.reshape(-1, 3), V[u], A[u, :3], J[j]["dens"])); continue
    for side, s in (("wheel_fr", 1), ("wheel_fl", -1)): q = np.array([s, s, 1.0]); jobs.append((("own", j, side), u, inv.reshape(-1, 3), V[u] * q + HUB[side], A[u, :3] * q, J[j]["dens"]))
DENS = dict(wheel=.85, hub=.55, arm=.40)
for n in np.unique(onode):
    for l in (0, 1): k = (onode == n) & (olod == l); u, inv = np.unique(OT[k], return_inverse=True); jobs.append((("old", n, l), u, inv.reshape(-1, 3), OP[u], ON[u], DENS[n.split("_")[0]] * (1 if l == 0 else .45)))
SIZE = 4096; need = sum(area(p, t) * d * d for _, _, t, p, _, d in jobs); tpu = (SIZE * SIZE * .70 / need) ** .5; top = {}
for w, _, t, p, _, d in jobs: k = re.split(r"[._0-9]", J[w[1]]["name"])[0] if w[0] == "own" else w[1].split("_")[0]; q = top.setdefault(k, [0, 0, 0]); q[0] += area(p, t); q[1] += area(p, t) * d * d; q[2] += len(t)
print("largest", {k: (round(v[0], 1), round(v[1] / need, 3), v[2]) for k, v in sorted(top.items(), key=lambda q: -q[1][1])[:26]})
print("square metres", round(sum(area(p, t) for _, _, t, p, _, _ in jobs), 1), "weighted", round(need, 1), "texels per metre", round(tpu))
co = xatlas.ChartOptions(); co.max_iterations = 2; co.normal_deviation_weight = 1.6; co.max_cost = 3.0
for turn in range(9):
    at_ = xatlas.Atlas(); [at_.add_mesh((p * d).astype(np.float32), t.astype(np.uint32), n.astype(np.float32)) for _, _, t, p, n, d in jobs]; po = xatlas.PackOptions(); po.resolution = SIZE; po.texels_per_unit = tpu; po.padding = 3; po.bilinear = True; po.create_image = False; po.max_chart_size = SIZE; at_.generate(co, po); log("atlas", at_.width, at_.height, "pages", at_.atlas_count, "charts", at_.chart_count, "filled", [round(at_.get_utilization(i), 3) for i in range(at_.atlas_count)])
    if at_.atlas_count == 1 and max(at_.width, at_.height) <= SIZE: break
    tpu *= .93
R = dict(P=[], N=[], A=[], UV=[], T=[], X=[]); nv = 0; groups = []
for i, (w, u, t, p, n, d) in enumerate(jobs):
    vm, idx, uv = at_[i]; uv = uv * [at_.width / SIZE, at_.height / SIZE]; own = w[0] == "own"; g = u[vm]; R["P"].append(p[vm]); R["N"].append(n[vm]); R["X"].append(np.zeros((len(vm), 4)) if own else OG[g]); R["A"].append(A[g, 3:5] if own else OU[g]); R["UV"].append(uv); R["T"].append(idx.astype(np.int64) + nv); nv += len(vm); groups.append(dict(own=own, node=(w[2] or ("flap_" + ("f" if p[:, 1].mean() > 0 else "r") + ("r" if p[:, 0].mean() > 0 else "l") if J[w[1]]["name"].startswith("FLAP") else "body")) if own else str(w[1]), name=J[w[1]]["name"] if own else str(w[1]), mat=J[w[1]]["mat"] if own else "OLD", hero=J[w[1]]["hero"] if own else 0, lod=0 if own else int(w[2]), count=len(idx)))
P, N, A2, UV, T, X = (np.vstack(R[k]) for k in ("P", "N", "A", "UV", "T", "X")); G = np.repeat(np.arange(len(groups)), [g["count"] for g in groups])
# ---------------------------------------------------------------- the same with much fewer triangles for the distance
far = [i for i, g in enumerate(groups) if g["own"] and g["mat"] not in ("DECAL",)]; k = np.isin(G, far); K = []; at = 0
def coarse(g):
    n, m = g["name"], g["mat"]; return .012 if n.startswith("CORE") else .0035 if m == "PAINT" else .006 if n.startswith(("CAGE", "DASH", "FLOOR")) else .004
for i in far: c = int((G == i).sum()); K.append(dict(name=groups[i]["name"], g=i, first=at, count=c * 3, error=coarse(groups[i]), wn=2.5, wu=500 if groups[i]["mat"] == "PAINT" else 60)); at += c * 3
T1, K = reduce("l1", P, np.hstack([N, UV]).astype(np.float32), T[k][np.argsort(G[k], kind="stable")], K); G1 = np.repeat([q["g"] for q in K], [q["count"] // 3 for q in K]); log("far", len(T1))
np.savez(D + "/mesh.npz", P=P.astype(np.float32), N=N.astype(np.float32), A=A2.astype(np.float32), UV=UV.astype(np.float32), X=X.astype(np.float32), T=T, G=G, T1=T1, G1=G1, FP=full[0], FA=full[1], FT=full[2]); json.dump(dict(groups=groups, texels=float(tpu)), open(D + "/groups.json", "w")); log("done: near", len(T), "far", len(T1), "vertices", len(P))
