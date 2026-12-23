"""Step 4 of the game data: the pictures of the outside. python game_bake.py hoshi [what=all|look|light] [rays=192]   (plain Python: numpy, scipy, embreex, Pillow)

mesh.npz -> <car>/exterior_base, _nrm, _orm, _emit, _prt0..7 (npy), formats in docs/ASSETS.md. Everything is worked out per texel: place and normal from the reduced mesh, the fine normal from the full one, paint from the livery,
dirt from height, wheels and noise, the look of the lamps by looking through their covers, light by rays: irradiance / pi for the 24 lobes of docs/ARCHITECTURE.md with two bounces, over an endless grey ground (albedo .12).
Tyres, brakes and links bring the pictures of the VARG R4 along."""
import sys, os, json, time
import numpy as np
from multiprocessing import get_context
from PIL import Image
from scipy import ndimage as ndi
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
Image.MAX_IMAGE_PIXELS = None
car = sys.argv[1]; o_ = dict(what="all", rays="192"); o_.update(q.split("=", 1) for q in sys.argv[2:]); HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(os.environ["BUILD_DIR"], "cars"); D = os.path.join(WORK, car); ASSETS = os.path.join(HERE, "..", "..", "public", "assets", "car"); T0 = time.time(); log = lambda *a: print(f"[{time.time() - T0:5.1f}s]", *a, flush=True)
z = np.load(D + "/mesh.npz"); P, N, A, UV, X, T, G = (z[k] for k in ("P", "N", "A", "UV", "X", "T", "G")); J = json.load(open(D + "/groups.json")); GR = J["groups"]; MATS = dict(json.load(open(D + "/mats.json")), INNER=dict(base=[.028, .029, .032], rough=.62, metal=0, coat=0)); CPUS = os.cpu_count() or 4
lin = lambda s: np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4); srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055); ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-20)

DIRT, SPLASH = dict(kobold=(.68, .22)).get(car, (.80, .45))                      # how dirty at most, and how much of it in splashes: white shows every one of them

def scene_of(tris): s = rtcs.EmbreeScene(); TriangleMesh(s, np.ascontiguousarray(tris, np.float32)); return s


def hit(scene, O, Dr, far=None):
    r = scene.run(np.ascontiguousarray(O, np.float32), np.ascontiguousarray(Dr, np.float32), dists=None if far is None else np.full(len(O), far, np.float32), output=1); return np.array(r["primID"]), np.array(r["u"]), np.array(r["v"]), np.array(r["tfar"])


def spread(f, n, chunk):
    """f(first, last) over 0 .. n in several processes (they share the memory of this one)."""
    global _job; _job = f; cuts = list(range(0, n, chunk)) + [n]; L = list(zip(cuts[:-1], cuts[1:]))
    with get_context("fork").Pool(CPUS) as p: return np.concatenate(p.map(_run, L, chunksize=1))
def _run(q): return _job(*q)


def texels(S):
    """For every texel of a picture of S x S: number of the triangle (-1 = none) and the place on it."""
    q = np.concatenate([UV * [S, S], np.zeros((len(UV), 1))], 1)[T]; s = scene_of(q)
    def f(a, b): y, x = np.divmod(np.arange(a * S, b * S), S); O = np.stack([x + .5, y + .5, np.full(len(x), -1.0)], 1); p, u, v, _ = hit(s, O, np.broadcast_to([0, 0, 1.0], O.shape)); return np.stack([p.astype(np.float64), u, v], 1)
    r = spread(f, S, 64); return r[:, 0].astype(np.int64), r[:, 1:]


def at(tri, bc, W): t = T[tri]; return W[t[:, 0]] * (1 - bc[:, :1] - bc[:, 1:2]) + W[t[:, 1]] * bc[:, :1] + W[t[:, 2]] * bc[:, 1:2]


def bilinear(im, u, v):
    """Picture (h, w, c) at u, v = 0 .. 1, v down."""
    h, w = im.shape[:2]; x, y = np.clip(u * w - .5, 0, w - 1.001), np.clip(v * h - .5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); a, b = (x - i)[:, None], (y - j)[:, None]; i2, j2 = np.minimum(i + 1, w - 1), np.minimum(j + 1, h - 1); return (im[j, i] * (1 - a) + im[j, i2] * a) * (1 - b) + (im[j2, i] * (1 - a) + im[j2, i2] * a) * b


def noise(p, scale, octaves=5, gain=.6, seed=0):
    """Value noise 0 .. 1 in space."""
    out = np.zeros(len(p), np.float32); s = 0; amp = 1.0; q = p.astype(np.float32) * scale
    for o in range(octaves):
        i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); acc = np.zeros(len(p), np.float32)
        for c in range(8): d = np.array([c & 1, c >> 1 & 1, c >> 2]); k = i + d; h = (k[:, 0] * 73856093 ^ k[:, 1] * 19349663 ^ k[:, 2] * 83492791 ^ (seed + o) * 2654435761) & 0xffffffff; h = (h ^ h >> 15) * 2246822519 & 0xffffffff; h = (h ^ h >> 13) & 0xffff; w = np.where(d, f, 1 - f).prod(1); acc += (h / 65535).astype(np.float32) * w
        out += acc * amp; s += amp; amp *= gain; q = q * 2.03 + 11.7
    return out / s


def grow(im, have, n=8):
    """Texels beside the charts take the value of the nearest one inside."""
    d, (y, x) = ndi.distance_transform_edt(~have, return_indices=True); k = (d > 0) & (d < n); im[k] = im[y[k], x[k]]; return im


own = np.array([g["own"] for g in GR]); mat = np.array([g["mat"] for g in GR]); name = np.array([g["name"] for g in GR]); is_lamp = np.char.startswith(mat, "LENS") & (np.char.find(name, "LENS") >= 0)
load = lambda k: np.asarray(Image.open(os.path.join(ASSETS, f"exterior_{k}.avif")).convert("RGB")).astype(np.float32) / 255


def lamps(p, n, who):
    """Look through the covers: colour of what stands behind (with the bulbs off) and how much of a burning bulb is seen there."""
    q = np.load(D + "/parts.npz"); names = [str(x) for x in q["names"]]; ms = [str(x) for x in q["mats"]]; keep = np.array([x.split(".")[0].startswith(("HEAD_", "IND_", "TAIL_", "PROJ", "DRL")) and not x.endswith(("LENS_R", "LENS_L")) for x in names])[q["O"]]; tri, M, O = q["P"][keep], q["M"][keep], q["O"][keep]; s = scene_of(tri); gn = unit(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])); col = np.array([MATS[m]["base"] for m in ms]); shiny = np.array([m in ("CHROME", "LAMP_RING", "LAMP_SILVER") for m in ms]); glow = np.array([1.0 if m in ("BULB", "TAIL_ON") else .8 if m == "LED" else 0 for m in ms]); drl = np.array([x.startswith("DRL") for x in names]); led = np.array([x.startswith("TAIL_LED") for x in names]); dome = np.array([m == "LENS" for m in ms])
    ahead = np.where(p[:, 1:2] > 0, 1.0, -1.0) * [0, 1, 0]; C, E = np.zeros((len(p), 3), np.float32), np.zeros(len(p), np.float32); r = np.random.default_rng(5); K = 6
    for k in range(K):
        d = -unit(n * .55 + ahead * .55 + r.normal(size=p.shape) * .035); o = p + d * .004; k1, u, v, t = hit(s, o, d); weight = np.ones((len(p), 3)); done = k1 < 0
        for b in range(3):
            i = np.nonzero(~done)[0]
            if not len(i): break
            m, ob = M[k1[i]], O[k1[i]]; nn = gn[k1[i]]; nn = nn * np.where((nn * d[i]).sum(1, keepdims=True) > 0, -1, 1); g = glow[m] * np.where(drl[ob], .012, np.where(led[ob], .8, 1)); E[i] += g * weight[i].mean(1) / K; sh = shiny[m] | dome[m]; at_ = o[i] + d[i] * t[i][:, None]
            lit = .30 + .55 * np.maximum(nn[:, 2], 0) + .25 * np.maximum((nn * ahead[i]).sum(1), 0); C[i] += np.where(sh[:, None], 0, np.where(g[:, None] > 0, .55, col[m] * lit[:, None])) * weight[i] / K; done[i[~sh]] = True
            j = i[sh]; dd = d[j]; nr = nn[sh]; clear = dome[m[sh]]; new = np.where(clear[:, None], dd, dd - 2 * (dd * nr).sum(1, keepdims=True) * nr); weight[j] *= np.where(clear[:, None], .94, np.maximum(col[m[sh]], .6) * .92); o[j] = at_[sh] + new * 6e-4; d[j] = new; h, _, _, tt = hit(s, o[j], new); k1[j] = h; t[j] = tt; out = h < 0; q2 = j[out]; up = d[q2]; sky = .10 + .75 * ss(-.15, .75, up[:, 2]) + .12 * ss(.2, 1, np.abs(up[:, 0])); C[q2] += sky[:, None] * weight[q2] * .75 / K; done[q2] = True
    tint = np.array([dict(LENS=(1, 1, 1), LENS_RED=(.62, .012, .010), LENS_AMBER=(.80, .20, .012), LENS_SMOKE=(.4, .4, .4)).get(m, (1, 1, 1)) for m in mat[who]]); red = (tint[:, 1] < .5); C = np.where(red[:, None], tint * (.35 + .9 * C.mean(1, keepdims=True)), C * .92 + .012)
    # a lamp without a bulb of its own in the model glows evenly
    E = np.maximum(E, np.where(np.char.startswith(name[who], "IND"), .55, np.where(np.char.find(name[who], "MID") >= 0, .5, np.where(np.char.startswith(name[who], "TAIL"), .30, 0)))); return C, np.clip(E, 0, 1)


def look():
    S = 4096; tri, bc = texels(S); have = tri >= 0; I = np.nonzero(have)[0]; tri, bc = tri[I], bc[I]; who = G[tri]; p, n, a = at(tri, bc, P), unit(at(tri, bc, N)), at(tri, bc, A); log("texels", len(I), "of", S * S); m = mat[who]; mine = own[who]
    base, orm, nrm, emit = np.zeros((len(I), 3), np.float32), np.zeros((len(I), 3), np.float32), np.full((len(I), 3), 1.0, np.float32), np.zeros(len(I), np.float32)
    for k, q in MATS.items(): i = m == k; base[i] = q["base"]; orm[i] = (q["coat"], q["rough"], q["metal"])
    # paint
    im = Image.open(os.path.join(WORK, "tex", car + "_livery.png")).convert("RGB").resize((4096, 4096), Image.BOX); L = lin(np.asarray(im).astype(np.float32) / 255); i = np.nonzero(m == "PAINT")[0]; base[i] = bilinear(L, a[i, 0], 1 - a[i, 1])
    if car == "hoshi": blue = base[i]; orm[i, 2] = .45 * (1 - ss(.10, .30, blue[:, 1]))                # flakes only in the blue
    else: orm[i, 2] = 0
    orm[i, 0], orm[i, 1] = 1, .36; i = np.nonzero(m == "DECAL")[0]; W = np.asarray(Image.open(os.path.join(WORK, "tex", "names.png")).convert("RGBA")).astype(np.float32) / 255
    if len(i): c = bilinear(W, a[i, 0], 1 - a[i, 1]); base[i] = .82; orm[i] = np.stack([c[:, 3], c[:, 3] * 0 + .4, c[:, 3] * 0], 1)
    # wire mesh in the openings: bars of 2.5 mm, holes in rows
    i = np.nonzero(m == "MESH")[0]; q = p[i]; w = .0135; a_, b_ = q[:, 0] / w, q[:, 2] / (w * .866); r = np.round(b_); u = a_ - .5 * (r % 2); d = np.hypot((u - np.round(u)) * w, (b_ - r) * w * .866); bar = ss(.0046, .0056, d) * np.char.startswith(name[who[i]], "MESH_") + ~np.char.startswith(name[who[i]], "MESH_"); base[i] = np.array([.045, .045, .047]) * bar[:, None] + .0015; hole = np.zeros(len(I), np.float32); hole[i] = 1 - np.clip(bar, 0, 1)
    log("paint")
    # normals: those of the full mesh, seen from the reduced one
    t = T[tri]; e1, e2 = P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]; d1, d2 = UV[t[:, 1]] - UV[t[:, 0]], UV[t[:, 2]] - UV[t[:, 0]]; det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; tan = e1 * d2[:, 1:2] - e2 * d1[:, 1:2]; tan *= np.sign(det)[:, None]
    TA = np.load(D + "/tangent.npy"); vt = at(tri, bc, TA[:, :3]); hand = np.sign(TA[t[:, 0], 3])[:, None]; tx = unit(vt - n * (vt * n).sum(1, keepdims=True)); ty = np.cross(n, tx) * hand; fine = n.copy(); i = np.nonzero(mine & ~np.isin(m, ("GLASS", "DECAL", "VOID")))[0]; F, FA, FT = z["FP"], z["FA"], z["FT"].astype(np.int64); s = scene_of(F[FT]); wheel = np.array([g["node"].startswith("wheel") for g in GR])[who]; i = i[~wheel[i]]
    def f(a_, b_):
        k = i[a_:b_]; best = np.zeros((len(k), 3), np.float32)
        for sg in (1, -1):
            h, u, v, tf = hit(s, p[k] + n[k] * .0016 * sg, -n[k] * sg, .0032); ok = (h >= 0) & (tf < .0032); q = FT[np.maximum(h, 0)]; hn = unit(FA[q[:, 0], :3] * (1 - u - v)[:, None] + FA[q[:, 1], :3] * u[:, None] + FA[q[:, 2], :3] * v[:, None]); hn = hn * np.where((hn * n[k]).sum(1, keepdims=True) < 0, -1, 1); ok &= (hn * n[k]).sum(1) > .55; best = np.where((ok & (best == 0).all(1))[:, None], hn, best)
        return np.where((best == 0).all(1)[:, None], n[k], best)
    fine[i] = spread(f, len(i), 400_000); log("normals of the full mesh")
    # tyres, brakes and links: the pictures of the VARG R4, normals turned from its frame into ours
    i = np.nonzero(~mine)[0]; u, v = a[i, 0], a[i, 1]; base[i] = lin(bilinear(load("base"), u, v)); orm[i] = bilinear(load("orm"), u, v); q = bilinear(load("nrm"), u, v); x4 = at(tri[i], bc[i], X); ot = unit(x4[:, :3] - n[i] * (x4[:, :3] * n[i]).sum(1, keepdims=True)); ob = np.cross(n[i], ot) * np.sign(X[t[i, 0], 3])[:, None]; w = q[:, :2] * 2 - 1; fine[i] = unit(ot * w[:, :1] + ob * w[:, 1:2] + n[i] * np.sqrt(np.maximum(1 - (w ** 2).sum(1, keepdims=True), 0))); nrm[i, 2] = q[:, 2]; log("tyres and brakes")
    # lamps
    i = np.nonzero(is_lamp[who])[0]
    if len(i): c, e = lamps(p[i], n[i], who[i]); base[i] = c; emit[i] = e; orm[i] = (1, .12, 0); log("lamps", len(i))
    # dirt: from below, behind the wheels, in splashes
    dirty = mine & ~np.isin(m, ("MIRROR", "VOID", "DECAL", "CAGE", "DASH", "INNER")) & ~wheel; i = np.nonzero(dirty)[0]; q = p[i]; w = np.zeros(len(i), np.float32)
    def dirt(a_, b_):
        r = q[a_:b_]; low = ss(.80, .22, r[:, 2]) ** 1.7; big = ss(.36, .66, noise(r, 7, 5, .66, 1)); small = ss(.52, .66, noise(r, 90, 4, .7, 2)); f = low * (.35 + .65 * big)
        for ax in (1.23, -1.23): dy = ax - .38 - r[:, 1]; f = f + ss(-.10, .02, dy) * ss(.80, .02, dy) * ss(1.0, .28, r[:, 2]) * .85 * (.25 + .75 * big) * (np.abs(r[:, 0]) > .55)
        return np.minimum(f + small * ss(1.15, .35, r[:, 2]) * SPLASH, 1)
    k = spread(dirt, len(i), 200_000); c = m[i]; k = k * (1 - hole[i]) * np.where(np.isin(c, ("GLASS",)), .30, np.where(is_lamp[who[i]], .35, DIRT)); tone = noise(q, 24, 3, .6, 4)[:, None]; brown = np.array([.105, .076, .049]) * tone + np.array([.060, .043, .028]) * (1 - tone); pane = c == "GLASS"
    base[i] = np.where(pane[:, None], [.115, .088, .062], base[i] * (1 - k[:, None]) + brown * k[:, None]); keep = 1 - k; orm[i] = np.where(pane[:, None], np.stack([.035 + k, k * 0 + .1, k * 0], 1), np.stack([orm[i, 0] * keep ** 2, orm[i, 1] * keep + k * .62, orm[i, 2] * keep], 1)); emit[i] *= keep; log("dirt")
    # fine unevenness: grit where it is dirty, orange peel in the paint
    def slope(a_, b_): e = .0006; r = q[a_:b_]; b0 = noise(r, 420, 3, .7, 7); return np.stack([(noise(r + np.eye(3)[c_] * e, 420, 3, .7, 7) - b0) / e for c_ in range(3)], 1)
    g = spread(slope, len(i), 200_000)
    fine[i] = unit(fine[i] - (g - fine[i] * (g * fine[i]).sum(1, keepdims=True)) * (.00004 + .00030 * ss(.15, .8, k))[:, None]); log("grit")
    nrm[:, 0] = (fine * tx).sum(1) * .5 + .5; nrm[:, 1] = (fine * ty).sum(1) * .5 + .5
    # narrow gaps and folds
    s = scene_of(P[T][~np.isin(mat[G], ("GLASS", "DECAL"))]); i = np.nonzero(mine)[0]
    def near(a_, b_):
        k_ = i[a_:b_]; r = np.random.default_rng(a_); K = 20; d = unit(np.repeat(n[k_], K, 0) + unit(r.normal(size=(len(k_) * K, 3)))); h, _, _, tf = hit(s, np.repeat(p[k_] + n[k_] * 8e-4, K, 0), d, .028); return 1 - np.where(h >= 0, 1 - tf / .028, 0).reshape(-1, K).clip(0, 1).mean(1)
    cav = np.ones(S * S, np.float32); cav[I[i]] = spread(near, len(i), 100_000); cav = cav.reshape(S, S); cav = grow(cav, have.reshape(S, S), 6); w = ndi.uniform_filter(cav, 3); nrm[i, 2] = np.clip(w.ravel()[I[i]] * 1.05, 0, 1); log("gaps")
    for k_, v, fill in (("base", srgb(np.clip(base, 0, 1)), 0), ("nrm", nrm, .5), ("orm", np.clip(orm, 0, 1), 0)): im = np.full((S * S, 3), fill, np.float32); im[I] = v; im = grow(im.reshape(S, S, 3), have.reshape(S, S)); np.save(D + f"/exterior_{k_}.npy", np.round(im * 255).astype(np.uint8))
    im = np.zeros((S * S, 3), np.float32); tint = np.zeros((len(GR), 3)); tint[mat == "LENS"] = (1, .895, .745); tint[mat == "LENS_RED"] = (1, .055, .03); tint[mat == "LENS_AMBER"] = (1, .45, .10); im[I] = srgb(emit[:, None] * tint[who]) * (emit[:, None] > 0); im = grow(im.reshape(S, S, 3), have.reshape(S, S)); np.save(D + "/exterior_emit.npy", np.round(im.reshape(S // 2, 2, S // 2, 2, 3).mean((1, 3)) * 255).astype(np.uint8)); log("saved the look")


# ================================================================ light
def lobes(d):
    """The 24 lobes for directions (n, 3): (n, 24)."""
    az = np.arctan2(d[:, 0], d[:, 1]) / (np.pi / 4); el = np.degrees(np.arcsin(np.clip(d[:, 2], -1, 1))); j = np.floor(az).astype(int); t = az - j; A0, A1 = np.cos(np.pi / 2 * t) ** 2, np.sin(np.pi / 2 * t) ** 2; t0, t1 = np.clip((el + 25) / 33, 0, 1), np.clip((el - 8) / 37, 0, 1); B = np.stack([np.cos(np.pi / 2 * t0) ** 2, np.where(el < 8, np.sin(np.pi / 2 * t0) ** 2, np.cos(np.pi / 2 * t1) ** 2), np.sin(np.pi / 2 * t1) ** 2], 1); return j % 8, (j + 1) % 8, A0, A1, B


def light():
    S = 2048; K = int(o_["rays"]); tri, bc = texels(S); have = tri >= 0; I = np.nonzero(have)[0]; tri, bc = tri[I], bc[I]; who = G[tri]; p, n = at(tri, bc, P), unit(at(tri, bc, N)); g = P[T[tri]]; gn = unit(np.cross(g[:, 1] - g[:, 0], g[:, 2] - g[:, 0])); gn = gn * np.where((gn * n).sum(1, keepdims=True) < 0, -1, 1); mine = np.nonzero(own[who])[0]; log("texels", len(I), "own", len(mine))
    # what stands in the way: the car without its panes, its driver and seats (dark). In it every triangle knows its place in the atlas
    solid = ~np.isin(mat[G], ("GLASS", "DECAL")); tris = [P[T][solid]]; ids = np.nonzero(solid)[0]
    for s_ in ("driver", "wheel"):
        q = os.path.join(WORK, "unpack", s_); m_ = json.load(open(q + "/meta.json")); v = np.fromfile(q + "/pos.f32", np.float32).reshape(-1, 3); t = np.fromfile(q + "/ib.u32", "<u4").reshape(-1, 3); tris.append(np.concatenate([v[t[x["first"] // 3:(x["first"] + x["count"]) // 3]] for w in m_["nodes"] for x in w["draws"] if x["name"].endswith("_far")]))
    for y in (-1.23, 1.23): k = np.nonzero(np.char.startswith([g_["node"] for g_ in GR], "wheel_f"))[0]; tris.append(P[T][np.isin(G, k)] + [0, y - 1.23, 0])                          # both axles
    n0 = len(ids); s = scene_of(np.concatenate(tris)); lum = np.load(D + "/exterior_base.npy"); lum = lin(lum[::2, ::2].astype(np.float32) / 255) @ np.array([.2126, .7152, .0722], np.float32); lum[lum.shape[0] - 1] = 0
    # the ground: light on a grid round the car, further away the open plane
    gx, gy = np.meshgrid(np.arange(-5, 5.01, .125), np.arange(-7, 7.01, .125)); F = np.stack([gx.ravel(), gy.ravel(), gx.ravel() * 0], 1)
    def gather(o, nn, K, seed, T1=None, ground=None, eps=1.2e-3, side=None):
        """Mean light of the lobes on places o with normals nn; T1: light on the car (picture), ground: on the grid."""
        r = np.random.default_rng(seed); m_ = len(o); a = (np.arange(K)[None] + r.random((m_, K))) / K; b = (r.random((m_, 1)) + np.arange(K)[None] * .6180339887) % 1; rr, ph = np.sqrt(a), 2 * np.pi * b; up = np.where(np.abs(nn[:, 2:3]) < .9, [[0, 0, 1.0]], [[1.0, 0, 0]]); tx = unit(np.cross(up, nn)); ty = np.cross(nn, tx); d = (tx[:, None] * (rr * np.cos(ph))[..., None] + ty[:, None] * (rr * np.sin(ph))[..., None] + nn[:, None] * np.sqrt(np.maximum(1 - a, 0))[..., None]).reshape(-1, 3); f = side if side is not None else nn; O = np.repeat(o + f * eps, K, 0); h, u, v, tf = hit(s, O, d); row = np.repeat(np.arange(m_), K); out = np.zeros((m_, 24), np.float32); free = h < 0
        sky = free & (d[:, 2] > 0); i = np.nonzero(sky)[0]; j0, j1, A0, A1, B = lobes(d[i])
        for w in range(3):
            for j, A_ in ((j0, A0), (j1, A1)): out += np.bincount(row[i] * 24 + w * 8 + j, A_ * B[:, w], m_ * 24).reshape(m_, 24).astype(np.float32)
        if ground is not None:
            i = np.nonzero(free & (d[:, 2] <= 0))[0]; t_ = O[i, 2] / np.maximum(-d[i, 2], 1e-4); x, y = O[i, 0] + d[i, 0] * t_, O[i, 1] + d[i, 1] * t_; cx, cy = np.clip(np.round((x + 5) / .125), 0, gx.shape[1] - 1).astype(int), np.clip(np.round((y + 7) / .125), 0, gx.shape[0] - 1).astype(int); q = ground[cy, cx] * .12; np.add.at(out, row[i], q)
        if T1 is not None:
            i = np.nonzero((h >= 0) & (h < n0))[0]; t_ = T[ids[h[i]]]; uv = UV[t_[:, 0]] * (1 - u[i] - v[i])[:, None] + UV[t_[:, 1]] * u[i][:, None] + UV[t_[:, 2]] * v[i][:, None]; Q = T1.shape[0]; x, y = np.clip((uv * Q).astype(int), 0, Q - 1).T; k = S // Q; c = T1[y, x] * lum[np.clip(y * k, 0, S - 1), np.clip(x * k, 0, S - 1)][:, None]; np.add.at(out, row[i], c)
        return out / K
    up = np.broadcast_to([0, 0, 1.0], F.shape); ground = spread(lambda a, b: gather(F[a:b], up[a:b], 512, a), len(F), 400).reshape(gx.shape + (24,)); log("ground, open:", float(ground[0, 0].sum()), "under the car:", float(ground[56, 40].sum()))
    # first a rough picture of the direct light, from which the bounces are taken, then the real one
    first = mine[::1]; rough = np.zeros((S * S, 24), np.float32); rough[I[first]] = spread(lambda a, b: gather(p[first[a:b]], n[first[a:b]], 20, a, None, ground, side=gn[first[a:b]]), len(first), 60_000); q = rough.reshape(S // 4, 4, S // 4, 4, 24).sum((1, 3)); c = np.zeros(S * S, np.float32); c[I[first]] = 1; c = c.reshape(S // 4, 4, S // 4, 4).sum((1, 3))[..., None]; T1 = q / np.maximum(c, 1); T1 = grow(T1, c[..., 0] > 0, 3); del rough, q; log("first light")
    R = np.zeros((S * S, 24), np.float32); R[I[mine]] = spread(lambda a, b: gather(p[mine[a:b]], n[mine[a:b]], K, 7 + a, T1, ground, side=gn[mine[a:b]]), len(mine), 24_000); log("light"); i = np.nonzero(~own[who])[0]; a = at(tri[i], bc[i], A); M_ = json.load(open(os.path.join(WORK, "unpack", "exterior", "meta.json")))["prtScale"]
    for k in range(8): q = bilinear(load(f"prt{k}"), a[:, 0], a[:, 1]); R[I[i], k * 3:k * 3 + 3] = q ** 2 * np.array(M_[k * 3:k * 3 + 3])
    R = R.reshape(S, S, 24); H = have.reshape(S, S); R = grow(R, H, 6)
    # less grain: a small blur that stays on its chart (same triangle fan = similar normal and place)
    NN, PP = np.zeros((S, S, 3), np.float32), np.zeros((S, S, 3), np.float32); NN.reshape(-1, 3)[I], PP.reshape(-1, 3)[I] = n, p; acc, w = R.copy(), np.ones((S, S, 1), np.float32); own_ = np.zeros(S * S, bool); own_[I[mine]] = True; own_ = own_.reshape(S, S)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if dx or dy: q = np.roll(NN, (dy, dx), (0, 1)); r = np.roll(PP, (dy, dx), (0, 1)); k = np.clip((q * NN).sum(-1, keepdims=True) * 8 - 7, 0, 1) * (np.linalg.norm(r - PP, axis=-1, keepdims=True) < .02) * np.exp(-(dx * dx + dy * dy) / 4) * own_[..., None]; acc += np.roll(R, (dy, dx), (0, 1)) * k; w += k
    R = acc / w; R = grow(R, H, 6); scale = [float(max(np.percentile(R[..., k][H], 99.97), 1e-4)) for k in range(24)]; print("sum of the lobes: mean", R.sum(-1)[H].mean().round(3), "roof", R.sum(-1)[H][(p[:, 2] > 1.35) & (n[:, 2] > .9)].mean().round(3)); np.save(D + "/exterior_prt.npy", np.round(np.sqrt(np.clip(R / np.array(scale, np.float32), 0, 1)) * 255).astype(np.uint8)); json.dump(scale, open(D + "/prt.json", "w")); log("saved the light")


def tangents():
    """Along u, one per vertex, and on which side v lies."""
    e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]; d1, d2 = UV[T[:, 1]] - UV[T[:, 0]], UV[T[:, 2]] - UV[T[:, 0]]; det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; s = np.sign(det)[:, None]; tu, tv = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) * s, (e2 * d1[:, :1] - e1 * d2[:, :1]) * s; a, b = np.zeros_like(P, np.float64), np.zeros_like(P, np.float64)
    for k in range(3): np.add.at(a, T[:, k], tu); np.add.at(b, T[:, k], tv)
    a = a - N * (a * N).sum(1, keepdims=True); bad = np.linalg.norm(a, axis=1) < 1e-12; a[bad] = np.cross(N[bad], [.3, .5, .8]); a = unit(a); np.save(D + "/tangent.npy", np.concatenate([a, np.where((np.cross(N, a) * b).sum(1, keepdims=True) < 0, -1, 1)], 1).astype(np.float32))


tangents()
if o_["what"] in ("all", "look"): look()
if o_["what"] in ("all", "light"): light()
