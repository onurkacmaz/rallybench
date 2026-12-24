"""How much of the sun's disc can be seen from every place of a road, out of the finished data of the game and on the processor: no Blender, no film.
   BUILD_DIR=... python pipeline/sun/bake_places.py birk [n=128]     -> BUILD_DIR/sun/<place>_<sun>_{ground,volume,wide}.npz, the same as from bake.py; then atlas.py place=birk
   place film = the stage itself, to compare with the bake of the film: 1 m wide cells agree to 99 %.

What throws a shadow: every plant of scatter.pack from grass upwards with the leaves of veg.pack, posts and signs, the land. The work is done by shade.cpp (compiled here, needs g++). Packs of the stage: BUILD_DIR/stage/<pack>, of a place: BUILD_DIR/places/<place>, veg.pack: BUILD_DIR/veg
(pipeline/lib/unpack.mjs)."""
import ctypes, json, math, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]; sys.dont_write_bytecode = True
import numpy as np
import pack as PK
from frame import *
B = os.environ["BUILD_DIR"]; T0 = time.time(); say = lambda *a: print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)
TYPE = dict(f32="<f4", u32="<u4", i32="<i4", u16="<u2", i16="<i2", u8="u1", i8="i1", f16="<f2")
# class of plants -> level of detail; the others throw no shadow worth it
LEVEL = dict(spruce_edge=1, spruce_deep=1, pine=1, birch=1, young_spruce=1, small_birch=1, rowan=1, shrub=1, sapling=1, fern=1, bracken=1, berry=2, heather=2, grass_tall=2, sedge=2, grass_short=2, stone=2, stump=1, log=1, root_plate=1, boulder=1)


def unpacked(folder):
    h = json.load(open(folder + "/meta.json")); return h["meta"], {k: np.fromfile(f"{folder}/{k}.bin", TYPE[e["dtype"]]).reshape(e["shape"]) for k, e in h["arrays"].items()}


def library():
    so = B + "/sun/shade.so"; src = HERE + "/shade.cpp"
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src): subprocess.run(["g++", "-O3", "-march=native", "-ffast-math", "-fopenmp", "-shared", "-fPIC", src, "-o", so], check=True)
    return ctypes.CDLL(so)


p_ = lambda a, t=ctypes.c_void_p: a.ctypes.data_as(t) if a is not None else None


class Scene:
    """Everything that stands on a road, in world coordinates."""
    def __init__(o, place):
        get = (lambda k: unpacked(f"{B}/stage/{k}")) if place == "film" else (lambda k: PK.read_pack(f"{B}/places/{place}/{k}.pack")); o.place = place
        # ---- plants
        VM, VA = unpacked(B + "/veg"); M, A = get("scatter"); w = A["inst"].copy().view("<u4").reshape(-1, 4); cls = np.full(len(w), -1); mesh = {}; V, I, vr, tr, ball = [], [], [], [], []; nv = nt = 0; pos = VA["vb"][:, :6].copy().view("<u2").reshape(-1, 3) / 65535.0; ib = VA["ib"].ravel().astype(np.int64); im = np.full(len(w), -1);  names = M["variants"]
        for c in M["classes"]:
            if LEVEL.get(c["name"], -1) < 0: continue
            k = np.arange(c["first"], c["first"] + c["count"]); var = w[k, 3] >> 24
            for q in np.unique(var):
                n = names[q]; v = VM["variants"].get(n)
                if v is None: continue
                l = min(LEVEL[c["name"]], len(v["lods"]) - 1)
                if (n, l) not in mesh:
                    t = np.concatenate([ib[x["first"]:x["first"] + x["count"]] for x in v["lods"][l]["parts"]]); u, i = np.unique(t, return_inverse=True); P = np.array(v["lo"]) + pos[u] * np.array(v["size"]); m = (P.min(0) + P.max(0)) / 2
                    mesh[n, l] = len(vr); V.append(P); I.append(i.reshape(-1, 3)); vr.append((nv, len(P))); tr.append((nt, len(i) // 3)); ball.append((*m, np.linalg.norm(P - m, axis=1).max())); nv += len(P); nt += len(i) // 3
                im[k[var == q]] = mesh[n, l]
        k = np.nonzero(im >= 0)[0]; u = w[k, 3]; a = (u & 255) / 256 * 2 * np.pi; T = np.array(M["tilt"])[u >> 24]; o.inst = np.concatenate([w[k, :3].copy().view("<f4"), np.stack([np.cos(a), np.sin(a), (u >> 8 & 255) * .01, ((u >> 16 & 15) - 8.0) * T, ((u >> 20 & 15) - 8.0) * T], 1)], 1).astype("<f4"); o.im = im[k].astype("<i4")
        o.V, o.I, o.vr, o.tr, o.ball = np.concatenate(V).astype("<f4"), np.concatenate(I).astype("<i4"), np.array(vr, "<i8"), np.array(tr, "<i8"), np.array(ball, "<f4"); o.size = o.tr[o.im, 1]
        # ---- posts, signs, fences
        M, A = get("props"); vb, ib = A["vb"], A["ib"].ravel().astype(np.int64); W = np.zeros((len(vb), 3)); t = []
        for n in M["nodes"]:
            for x in n["draws"]:
                q = ib[x["first"]:x["first"] + x["count"]]; W[q] = np.array(n["lo"]) + vb[q, :6].copy().view("<u2").reshape(-1, 3) / 65535.0 * np.array(n["size"])
                if x["lod"] == 0: t.append(q.reshape(-1, 3))
        o.SV, o.SI = W.astype("<f4"), np.concatenate(t).astype("<i4")
        # ---- land and road
        M, A = get("land"); C, vb, ib = A["chunks"], A["vb"], A["ib"].ravel().astype(np.int64); W = np.zeros((len(vb), 3)); t = []
        for c in C: q = ib[int(c[10]):int(c[10] + c[11])]; u = np.unique(q); W[u] = c[:3].astype(float) + vb[u, :6].copy().view("<i2").reshape(-1, 3) / 32767.0 * c[3]; t.append(q.reshape(-1, 3))
        M, A = get("road"); r, c = M["rows"], M["cols"]; vb = A["vb"]; n = len(A["chunks"]); P = np.repeat(A["chunks"][:, :3].astype(float), r * c, 0) + vb[:, :6].copy().view("<i2").reshape(-1, 3) / 32767.0 * M["scale"]; g = np.arange(n * r * c).reshape(n, r, c)[:, ::4, ::4]; q = [g[:, :-1, :-1], g[:, :-1, 1:], g[:, 1:, 1:], g[:, 1:, :-1]]
        t += [len(W) + np.stack([q[i].ravel() for i in k], 1) for k in ((0, 1, 2), (0, 2, 3))]; o.LV, o.LI = np.concatenate([W, P]).astype("<f4"), np.concatenate(t).astype("<i4"); M, A = get("track"); o.line = np.stack([A["x"].ravel(), A["y"].ravel()], 1).astype(float); o.ds = M["ds"]
        say(place, len(o.inst), "plants,", len(o.vr), "shapes,", len(o.SI), "triangles of posts and signs,", len(o.LI), "of land")


def blur(z, r):
    """Mean over 2 r + 1 texels in both directions."""
    for ax in (0, 1):
        q = np.pad(z, [(r + 1, r) if k == ax else (0, 0) for k in (0, 1)], mode="edge"); c = np.cumsum(q, ax, dtype=np.float64); n = 2 * r + 1; z = (np.take(c, np.arange(n, c.shape[ax]), ax) - np.take(c, np.arange(0, c.shape[ax] - n), ax)) / n
    return z


def highest(z, r):
    out = z.copy(); p = np.pad(z, r, mode="edge")
    for i in range(2 * r + 1):
        for j in range(2 * r + 1): out = np.maximum(out, p[i:i + z.shape[0], j:j + z.shape[1]])
    return out


def tap(z, u, a, step, u0, a0):
    """Bilinear: z has its nodes at u0 + i step."""
    x, y = np.clip((u - u0) / step, 0, z.shape[1] - 1.001), np.clip((a - a0) / step, 0, z.shape[0] - 1.001); i, j = y.astype(int), x.astype(int); v, w = (y - i)[:, None], (x - j)[None]
    return (z[np.ix_(i, j)] * (1 - w) + z[np.ix_(i, j + 1)] * w) * (1 - v) + (z[np.ix_(i + 1, j)] * (1 - w) + z[np.ix_(i + 1, j + 1)] * w) * v


class Bake:
    def __init__(o, scene, sun, n): o.s, o.f, o.n, o.lib = scene, Frame(sun), n, library(); o.right, o.ahead = o.f.right.astype(float), o.f.ahead.astype(float)
    def land(o, u, a, step):
        """Height of the ground on nodes u[0] + i step, metres; outside of the land that of the nearest place that has one."""
        nu, na = int(round((u[1] - u[0]) / step)) + 1, int(round((a[1] - a[0]) / step)) + 1; z = np.full((na, nu), np.nan, np.float32); D = ctypes.c_double
        o.lib.height(p_(o.s.LV), p_(o.s.LI), ctypes.c_long(len(o.s.LI)), p_(o.right), p_(o.ahead), D(u[0]), D(a[0]), D(step), D(step), nu, na, p_(z)); bad = ~np.isfinite(z)
        if bad.any():
            from scipy.ndimage import distance_transform_edt; i = distance_transform_edt(bad, return_distances=False, return_indices=True); z = z[i[0], i[1]]
        return z
    def smooth_land(o):
        """For open land: hills throw the shadows of their shape and not of their triangles. A triangle that turns its back to a low sun would lie in shadow as a whole, with sharp corners; the shader darkens it softly by its normal. Mesh of the land, blurred over 12 m beside the road
        and over 50 m far from it, where the triangles are large, and a little lower. Only what lies `bias` metres away counts."""
        q = o.f.ua(o.s.LV[np.unique(o.s.LI)][:, :2]); step = 4.0; u, a = [(float(np.floor(q[:, k].min())), float(np.floor(q[:, k].min()) + np.ceil(np.ptp(q[:, k]) / step) * step)) for k in (0, 1)]; z = o.land(u, a, step); near, far = blur(blur(z, 1), 1), blur(blur(z, 6), 6); U, A = np.meshgrid(u[0] + np.arange(z.shape[1]) * step, a[0] + np.arange(z.shape[0]) * step)
        from scipy.spatial import cKDTree; W = o.f.xy(U.ravel(), A.ravel()); d = cKDTree(o.s.line).query(W)[0].reshape(z.shape); w = np.clip((d - 90) / 70, 0, 1); z = near * (1 - w) + far * w - .15 - .35 * w; i = np.arange(z.size).reshape(z.shape); c = [i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()]
        o.s.LV, o.s.LI = np.concatenate([W, z.reshape(-1, 1)], 1).astype("<f4"), np.concatenate([np.stack([c[k] for k in t], 1) for t in ((0, 1, 2), (0, 2, 3))]).astype("<i4"); say("smooth land", z.shape, "highest", round(float(z.max()), 1))
    def directions(o):
        """Places on the disc of the sun, evenly spread (sunflower), as unit vectors."""
        k = np.arange(o.n) + .5; r = math.radians(SIZE / 2) * np.sqrt(k / o.n); t = k * 2.399963; d = o.f.dir; R = np.array([o.right[0], o.right[1], 0]); U = np.cross(R, d); v = d + np.outer(r * np.cos(t), R) + np.outer(r * np.sin(t), U); return (v / np.linalg.norm(v, axis=1)[:, None]).astype(np.float64)
    def volume(o, u, a, cell, step, cell_z):
        """A grid of 28 layers: (corner and cell, size, heights at the middles of the cells, highest places nearby, the smooth heights for the game)."""
        l = o.land(u, a, step); r = max(1, int(round(cell_z * .4 / step))); s = blur(blur(l, r), r); U, A = np.arange(u[0] + cell_z / 2, u[1], cell_z), np.arange(a[0] + cell_z / 2, a[1], cell_z); Z = tap(s, U, A, step, u[0], a[0]).astype(np.float32); u1, a1 = np.arange(u[0] + cell[0] / 2, u[1], cell[0]), np.arange(a[0] + cell[1] / 2, a[1], cell[1])
        return (u[0], a[0], *cell), (len(u1), len(a1), LAYERS), tap(Z, u1, a1, cell_z, U[0], A[0]), tap(highest(l, max(1, int(round(.3 / step)))), u1, a1, step, u[0], a[0]), Z
    def ground(o, u, a, cell):
        """One layer just above road and land."""
        l = o.land(u, a, .25); h = l * .5 + highest(l, 1) * .5; u1, a1 = np.arange(u[0] + cell[0] / 2, u[1], cell[0]), np.arange(a[0] + cell[1] / 2, a[1], cell[1]); return (u[0], a[0], *cell), (len(u1), len(a1), 1), tap(h, u1, a1, .25, u[0], a[0]) + .025, None, None
    def run(o, grids, texel, bias=1.5):
        """All grids with the same pictures of the wood. -> share of the disc, (layers, a, u) each"""
        S, D, L, V = o.s, ctypes.c_double, ctypes.c_long, ctypes.c_void_p; at = np.array([g[0] for g in grids], np.float64); dim = np.array([g[1] for g in grids], np.int32); z = [np.ascontiguousarray(g[2], np.float32) for g in grids]; top = [None if g[3] is None else np.ascontiguousarray(g[3], np.float32) for g in grids]; hits = [np.zeros(g[1][::-1], np.uint16) for g in grids]; list_ = lambda q: (V * len(q))(*[None if x is None else x.ctypes.data for x in q]); d = o.directions(); drawn = L(0); t = time.time()
        o.lib.shade(p_(S.V), p_(S.I), p_(S.tr), p_(S.vr), p_(S.ball), p_(S.inst), p_(S.im), L(len(S.im)), p_(S.SV), L(len(S.SV)), p_(S.SI), L(len(S.SI)), p_(S.LV), L(len(S.LV)), p_(S.LI), L(len(S.LI)), p_(d), o.n, p_(o.right), p_(o.ahead), len(grids), p_(at), p_(dim), list_(z), list_(top), D(STEP), D(texel), D(bias), ctypes.c_uint32(1), list_(hits), ctypes.byref(drawn))
        say(f"{o.n} directions, {drawn.value / 1e9:.1f} billion triangles, {sum(h.size for h in hits) / 1e6:.0f} million places in {time.time() - t:.0f} s"); return [h.astype(np.float32) / o.n for h in hits]


def around(line, f, margin, unit):
    """Box (u, a) around a part of the road, sizes are multiples of unit."""
    q = f.ua(line); lo, hi = q.min(0) - margin, q.max(0) + margin; n = np.ceil((hi - lo) / unit) * unit; m = np.round((lo + hi) / 2); return [(float(m[k] - n[k] / 2), float(m[k] + n[k] / 2)) for k in (0, 1)]


if __name__ == "__main__":
    place = sys.argv[1]; opt = dict(a.split("=", 1) for a in sys.argv[2:]); n = int(opt.get("n", 128)); os.makedirs(B + "/sun", exist_ok=True); S = Scene(place); film = place == "film"
    for sun in SUNS if film else [PLACE_SUNS[place]]:
        fine, gnd = (FINE, GROUND) if film else (sun["fine"], sun["ground"]); k = Bake(S, sun, n); u, a = (sun["u"], sun["a"]) if film else around(S.line, k.f, 28, np.array(sun["unit"])); U, A = k.f.wide(S.line); g = [k.ground(u, a, gnd), k.volume(u, a, fine, .25, 1.0), k.volume(U, A, WIDE, 2.0, 4.0)]; say(sun["name"], "fine", (u, a), [x[1] for x in g]); bias = 1.5
        if sun.get("open"): k.smooth_land(); bias = 8.0
        for part, v, x, box in zip(("ground", "volume", "wide"), k.run(g, .04, bias), g, ((u, a), (u, a), (U, A))):
            p = f"{B}/sun/{place}_{sun['name']}_{part}"; np.savez(p + ".tmp.npz", v=np.round(v * 65535).astype(np.uint16), box=np.array(box, float), n=n, z=np.zeros(1) if x[4] is None else x[4]); os.replace(p + ".tmp.npz", p + ".npz"); say("saved", part, v.shape, "mean", [round(float(q), 3) for q in v.reshape(len(v), -1).mean(1)][::3])
