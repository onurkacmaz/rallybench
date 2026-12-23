"""All data of a new place out of the unpacked data of the stage (lay.py, places.py).    BUILD_DIR=... python make.py vidda [out=folder] [only=track,road,land,scatter,props,light]

Writes raw packs to BUILD_DIR/places/<place>; make.sh squeezes them into public/assets/places/<place>. Formats: docs/ASSETS.md, the same as in public/assets/stage."""
import json, os, sys, time
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import pack as PK
from lay import BLEND, CUTS, Lay, load, step
from places import PLACES

name = sys.argv[1]; opt = dict(a.split("=", 1) for a in sys.argv[2:]); OUT = opt.get("out", os.path.join(os.environ["BUILD_DIR"], "places", name)); only = opt.get("only"); T0 = time.time(); say = lambda *a: print(f"[{time.time() - T0:5.1f}s]", *a, flush=True); os.makedirs(OUT, exist_ok=True)
want = lambda k: not only or k in only.split(","); C = PLACES[name]; L = Lay(C["order"]); TM, TA = L.meta, L.a; END = L.L; REACH = 300.0; rng = np.random.default_rng(C.get("seed", 7))
unoct = lambda e: (lambda n: n / np.linalg.norm(n, axis=1, keepdims=True))((lambda e, z: np.stack([e[:, 0] - np.where(e[:, 0] >= 0, 1, -1) * np.maximum(-z, 0), e[:, 1] - np.where(e[:, 1] >= 0, 1, -1) * np.maximum(-z, 0), z], 1))(e, 1 - np.abs(e).sum(1)))

# ---------------------------------------------------------------- the ground across the road, and what is added on both sides of a joint so that two pieces meet
LAND, LA = load("land"); LV = LA["vb"]; LC = LA["chunks"]; LI = LA["ib"].astype(np.int64)
own = np.full(len(LV), -1)
for i, c in enumerate(LC):
    for k in (10, 12, 14): own[LI[int(c[k]):int(c[k] + c[k + 1])]] = i
used = own >= 0; oc = np.maximum(own, 0); lpos = LC[oc, :3].astype(np.float64) + LV[:, :6].copy().view("<i2").astype(np.float64) / 32767 * LC[oc, 3:4]; q = LV[:, 16:20].copy(); ls = LC[oc, 16] + q[:, :2].copy().view("<u2")[:, 0] / 65535.0 * (LC[oc, 17] - LC[oc, 16]); ld = q[:, 2:].copy().view("<i2")[:, 0] / 32767.0 * 160
zc = TA["z"].astype(np.float64); zmid = lambda s: np.interp(s, np.arange(len(zc)) * TM["ds"], zc); lrel = lpos[:, 2] - zmid(ls); G = np.arange(-140, 140.01, .25); say("land", int(used.sum()), "vertices")


def across(s, side):
    """Height of the ground over the middle of the road, over G, at the old place s, seen from the piece on this side of it (-1 = before, 1 = behind)."""
    R, D = TM["road"], TM["land"]; r = TA["h_road"][round(s / R["ds"])] * R["unit"]; l = TA["h_land"][round(s / D["ds"])] * D["unit"]; road = np.interp(G, R["d0"] + np.arange(R["nd"]) * R["dd"], r); land = np.interp(G, D["d0"] + np.arange(D["nd"]) * D["dd"], l)
    k = used & (np.abs(ls - (s + 2 * side)) < 2.2); o = np.argsort(ld[k]); d, z = ld[k][o], lrel[k][o]; b = np.round(d / 2).astype(int); u = np.unique(b); far = np.interp(G, u * 2.0, [np.median(z[b == x]) for x in u]); a = np.abs(G)
    return road * (1 - step((a - 3.4) / .55)) + step((a - 3.4) / .55) * (land * (1 - step((a - 19) / 4)) + far * step((a - 19) / 4))


GAP = []
for j in range(1, len(L.at)):
    p, n = L.at[j - 1], L.at[j]; A = across(p["s0"] if p["back"] else p["s1"], 1 if p["back"] else -1); B = across(n["s1"] if n["back"] else n["s0"], -1 if n["back"] else 1); GAP.append((B[::-1] if n["back"] else B) - (A[::-1] if p["back"] else A))
GAP = np.array(GAP); say("steps at the joints, m: road", np.abs(GAP[:, np.abs(G) < 3]).max(1).round(2).tolist(), "land", np.abs(GAP).max(1).round(1).tolist())


def meet(s, d, part):
    """Added to the height of the ground at new places (s, d) that belong to a part of the road."""
    s, d, part = np.broadcast_arrays(np.asarray(s, float), np.asarray(d, float), part); out = np.zeros(s.shape); f = np.clip((d + 140) / .25, 0, len(G) - 1.001); i = f.astype(int); u = f - i
    for j, J in enumerate(L.joints):
        t = np.abs(s - J); a, b = (part == j) & (t < BLEND), (part == j + 1) & (t < BLEND); w = 1 - step(t / BLEND); v = (GAP[j][i] * (1 - u) + GAP[j][i + 1] * u) / 2 * w; out = np.where(a, out + v, np.where(b, out - v, out))
    return out


def lifted(s1, d1, part): return L.rise(s1, part) + meet(s1, d1, part)
def image(P, end):
    """Mirror image of places behind the start (1) or the finish (2)."""
    P = np.array(P, float); e = L.end
    if end == 1: P[:, 1] *= -1
    else: k = (P[:, 0] - e["x"]) * e["tx"] + (P[:, 1] - e["y"]) * e["ty"]; P[:, 0] -= 2 * k * e["tx"]; P[:, 1] -= 2 * k * e["ty"]
    return P
def frame(s):
    """Middle and heading of the new road, also behind its ends."""
    s = np.asarray(s, float); f = np.where(s < 0, -s, np.where(s > END, 2 * END - s, s)); P = np.stack([np.interp(f, L.s, L.x), np.interp(f, L.s, L.y)], 1); h = np.interp(f, L.s, L.head); e = np.where(s < 0, 1, np.where(s > END, 2, 0))
    for k in (1, 2): P[e == k] = image(P[e == k], k)
    return P, np.where(e == 1, 2 * L.head[0] - h, np.where(e == 2, 2 * L.head[-1] - h, h))
def ground(s, d):
    """Height of the finished ground (after track() has run)."""
    R, D = TM["road"], TM["land"]; s = np.clip(s, 0, END); a = np.abs(d)
    def tap(A, m): f = np.clip(s / m["ds"], 0, m["ns"] - 1.001); i = f.astype(int); u = f - i; e = np.clip((d - m["d0"]) / m["dd"], 0, m["nd"] - 1.001); j = e.astype(int); v = e - j; return ((A[i, j] * (1 - v) + A[i, j + 1] * v) * (1 - u) + (A[i + 1, j] * (1 - v) + A[i + 1, j + 1] * v) * u) * m["unit"]
    k = np.clip((a - 3.4) / .55, 0, 1); return np.interp(s, L.s, L.z) + tap(NEW["h_road"], R) * (1 - k) + tap(NEW["h_land"], D) * k


# ---------------------------------------------------------------- what grows here: decided once, for the plants and for the trunks that a car hits
SM, SA = load("scatter"); w_ = SA["inst"].copy().view("<u4").reshape(-1, 4); word_ = w_[:, 3]; names_ = [c["name"] for c in SM["classes"]]; cls_ = np.zeros(len(w_), int); real_ = np.zeros(len(w_), bool)
for i, c in enumerate(SM["classes"]): cls_[c["first"]:c["first"] + c["count"]] = i; real_[c["cell"][-SM["firstCell"]]:c["cell"][-SM["firstCell"] + 161]] = True
K = np.nonzero(real_)[0]; FOOT = w_[K, :3].copy().view("<f4").astype(np.float64); SD = SA["sd"][K].astype(np.float64) * [SM["sUnit"], SM["dUnit"]]
GROW = C["plants"](names_, SM["variants"], cls_[K], (word_[K] >> 24).astype(int), SD[:, 0], SD[:, 1], (word_[K] >> 8 & 255).astype(int), rng); WAS = np.array(names_)[cls_[K]]; TALL = np.isin(WAS, SM["big"] + ["young_spruce", "small_birch", "rowan", "shrub", "sapling"])


# ---------------------------------------------------------------- track.pack
NEW = {}; PIECE_OF_SOLID = {}
def track():
    src, sign = L.src, L.sign; a = TA; N = NEW; N["x"], N["y"], N["z"], N["head"] = (v.astype("<f4") for v in (L.x, L.y, L.z, L.head)); N["k"] = (a["k"][src] * sign).astype("<f4"); N["bank"] = (a["bank"][src] * sign).astype("<f4"); N["open"] = (np.ones(len(src)) if C.get("bare") else a["open"][src]).astype("<f4"); N["line_v"] = a["line_v"][src].astype("<f4")
    N["edgeL"], N["edgeR"] = np.where(sign > 0, a["edgeL"][src], a["edgeR"][src]).astype("<f4"), np.where(sign > 0, a["edgeR"][src], a["edgeL"][src]).astype("<f4"); line = a["line_d"][src] * sign
    for J in L.joints:                                                           # the racing line changes sides over 60 m
        i, w = round(J / L.ds), 120; n = np.arange(max(i - w, 0), min(i + w, len(line) - 1) + 1); line[n] = np.interp(n, [n[0], n[-1]], [line[n[0]], line[n[-1]]]) * 1.0
    N["line_d"] = line.astype("<f4"); part = lambda s: np.clip(np.searchsorted(L.start, s + 1e-6, "right") - 1, 0, len(L.at) - 1)
    for key, m in (("h_road", TM["road"]), ("h_land", TM["land"]), ("surf", TM["surf"])):
        s1 = np.arange(m["ns"]) * m["ds"]; j = part(s1); g = lambda k: np.array([q[k] for q in L.at])[j]; back = g("back"); s = np.where(back, g("s1") - (s1 - g("S")), g("s0") + s1 - g("S")); A = a[key][np.round(s / m["ds"]).astype(int)].copy(); A[back] = A[back][:, ::-1]
        if key != "surf": d = m["d0"] + np.arange(m["nd"]) * m["dd"]; A = np.round(A + meet(s1[:, None], d[None], j[:, None]) / m["unit"]); assert np.abs(A).max() < 32767, key; A = A.astype("<i2")
        N[key] = A
    # which place is where: nearest point of the road on a grid of 2 m
    g = TM["sdmap"]; lo, hi = L.new.min(0) - 170, L.new.max(0) + 170; w, h = np.ceil((hi - lo) / g["step"]).astype(int) + 1; xx, yy = np.meshgrid(lo[0] + np.arange(w) * g["step"], lo[1] + np.arange(h) * g["step"]); s, d = L.nearest(np.stack([xx.ravel(), yy.ravel()], 1)); H = np.interp(s, L.s, L.head); cx, cy = np.interp(s, L.s, L.x), np.interp(s, L.s, L.y); side = np.sign((xx.ravel() - cx) * np.cos(H) - (yy.ravel() - cy) * np.sin(H))
    N["sdmap"] = np.stack([np.round(s * 20), np.clip(np.round(d * side * 200), -32767, 32767)], 1).astype("<i2").reshape(h, w, 2); sdmap = dict(g, x0=float(lo[0]), y0=float(lo[1]), w=int(w), h=int(h))
    # things that a car can hit
    S = a["solids"][:10121].astype(np.float64); ty = [TM["solidTypes"][int(t)] for t in S[:, 4]]; _, i = L.oldtree.query(S[:, :2]); s = i * L.ds; hd = a["head"][i]; d = (S[:, 0] - a["x"][i]) * np.cos(hd) - (S[:, 1] - a["y"][i]) * np.sin(hd); trunk = np.isin(ty, ["tree", "bush"]); far_, at = cKDTree(FOOT[TALL][:, :2]).query(S[:, :2]); same = trunk & (far_ < .6)
    s[same], d[same] = SD[TALL][at][same].T                                      # a trunk goes with its tree: into the same piece ...
    j = L.split(s); s1, d1 = L.sd(s, d, j); P = L.move(S, j); P[:, 3] += lifted(s1, d1, j); keep = ~np.isin(ty, C["no_solids"]); keep &= ~same | GROW["keep"][TALL][at]; P[same, 2] *= GROW.get("thick", np.ones(len(K)))[TALL][at][same]                  # ... and away with it, and as thick
    near, _ = L.nearest(P); keep &= (np.abs(near - s1) < 6) | (np.abs(d1) < 14); keep &= (L.beyond(P) < -.2) | (np.abs(s1 - END / 2) > END / 2 - 6); out = [P[keep]]; index = np.full(len(S), -1); index[keep] = np.arange(keep.sum()); n = int(keep.sum()); types = np.array(ty)[keep]; sk = s1[keep]
    for end in (1, 2):                                                           # behind the ends: trees and stones for 130 m, posts and poles for 230 m
        t = sk if end == 1 else END - sk; m = (np.isin(types, ["tree", "boulder", "stump", "log", "bush"]) & (t < 130)) | (np.isin(types, ["post", "pole", "culvert"]) & (t < 230)); m &= t > .3; Q = P[keep][m]; Q[:, :2] = image(Q[:, :2], end); out.append(Q); PIECE_OF_SOLID.update({(int(k), end): n + r for r, k in enumerate(np.nonzero(m)[0])}); n += len(Q)
    N["solids"] = np.concatenate(out).astype("<f4"); N["index"] = index; jump = TM["jump"]; J = L.split(np.array([float(jump)])); jump = float(L.sd(np.array([float(jump)]), np.zeros(1), J)[0][0])
    meta = {k: v for k, v in TM.items() if k not in ("pools", "wash", "patches", "segments", "zones", "sdmap", "note", "rough")}; meta.update(sdmap=sdmap, jump=round(jump, 1), end=L.end, order=C["order"], place=name)
    PK.write_pack(OUT + "/track.pack", meta, {k: v for k, v in N.items() if k != "index"}, gz=True); say("track", len(N["solids"]), "solids, jump at", jump, "heights", L.z.min().round(1), L.z.max().round(1))


# ---------------------------------------------------------------- road.pack
def road():
    M, A = load("road"); rows, cols = M["rows"], M["cols"]; V = A["vb"].reshape(-1, rows, cols, 36); Ch = A["chunks"].astype(np.float64); out = np.zeros_like(V); ch = np.zeros_like(A["chunks"]); n = 0; last = None
    for at_, j in zip(L.at, range(len(L.at))):
        idx = [i for i in range(len(Ch)) if Ch[i, 3] >= at_["s0"] - .01 and Ch[i, 4] <= at_["s1"] + .01]
        for i in (idx[::-1] if at_["back"] else idx):
            v = V[i].copy(); v = v[::-1, ::-1] if at_["back"] else v; v = np.ascontiguousarray(v); f = v.reshape(-1, 36); p = Ch[i, :3] + f[:, :6].copy().view("<i2") / 32767.0 * M["scale"]; ds = f[:, 12:20].copy().view("<f4").astype(np.float64); jj = np.full(len(p), j); s1, d1 = L.sd(ds[:, 1], ds[:, 0], jj); p = L.move(p, jj); p[:, 2] += lifted(s1, d1, jj); nr = L.direct(unoct(f[:, 8:12].copy().view("<i2") / 32767.0), jj)
            if last is not None: p[:cols], nr[:cols], d1[:cols] = last[0], last[1], last[2]                  # the same row twice: no crack between two chunks
            f = f.copy()
            if at_["back"]: w = f[:, 20:28].copy().view("<i2"); w[:, 3] = -w[:, 3]; f[:, 20:28] = w.view(np.uint8).reshape(-1, 8); 
            if last is not None: f[:cols, 20:34] = last[3]
            c = (p.min(0) + p.max(0)) / 2; e = (p - c) / M["scale"]; assert np.abs(e).max() <= 1.0001, np.abs(e).max(); f[:, :6] = PK.snorm(e, 16).view(np.uint8).reshape(-1, 6); f[:, 8:12] = PK.snorm(PK.oct_encode(nr), 16).view(np.uint8).reshape(-1, 4); f[:, 12:20] = np.stack([d1, s1], 1).astype("<f4").view(np.uint8).reshape(-1, 8)
            h = np.interp(s1, L.s, L.head); h = (h + np.pi) % (2 * np.pi) - np.pi; f[:, 34:36] = PK.snorm(h / np.pi, 16).view(np.uint8).reshape(-1, 2); out[n] = f.reshape(rows, cols, 36); ch[n] = [*c, s1.min(), s1.max(), np.linalg.norm(p - c, axis=1).max(), 0, 0]; last = (p[-cols:], nr[-cols:], d1[-cols:], f[-cols:, 20:34].copy()); n += 1
    assert n == len(Ch); PK.write_pack(OUT + "/road.pack", M, dict(vb=out.reshape(-1, 36), ib=A["ib"], chunks=ch.astype("<f4")), hints=dict(vb="vertex", ib="index")); say("road", n, "chunks")


# ---------------------------------------------------------------- land.pack
def clip(P, tri, s, s0, s1):
    """Triangles over attributes P (n, k) cut at two values of s (n): new attributes and triangles."""
    for lim, sg in ((s0, 1), (s1, -1)):
        f = (s - lim) * sg; t = f[tri]; inn = (t >= -1e-6).sum(1); keep = [tri[inn == 3]]; new = []; base = len(P); ex = []
        for T, F in zip(tri[(inn > 0) & (inn < 3)], t[(inn > 0) & (inn < 3)]):
            poly = []
            for a in range(3):
                b = (a + 1) % 3
                if F[a] >= -1e-6: poly.append(T[a])
                if (F[a] >= -1e-6) != (F[b] >= -1e-6): u = F[a] / (F[a] - F[b]); ex.append(P[T[a]] * (1 - u) + P[T[b]] * u); poly.append(base + len(ex) - 1)
            new += [(poly[0], poly[k], poly[k + 1]) for k in range(1, len(poly) - 1)]
        if ex: P = np.concatenate([P, np.array(ex)]); s = np.concatenate([s, np.full(len(ex), lim)])
        tri = np.concatenate(keep + ([np.array(new, np.int64)] if new else []))
    return P, tri, s


def land():
    # attributes: x y z, normal, six masks, s, d
    N = unoct(np.clip(LV[:, 8:10].copy().view("i1") / 127.0, -1, 1)); A = np.concatenate([lpos, N, LV[:, 10:16] / 255.0, ls[:, None], ld[:, None]], 1); verts, tris, chunks = [], [], []; nv = 0; ni = 0; dropped = 0; allp = []
    for i, c in enumerate(LC):
        for j, at_ in enumerate(L.at):
            if c[17] < at_["s0"] + .02 or c[16] > at_["s1"] - .02: continue
            parts = []; P = np.zeros((0, 14))
            whole = c[16] >= at_["s0"] - .02 and c[17] <= at_["s1"] + .02
            if whole: v0 = np.nonzero(own == i)[0]; P = A[v0]
            for k in (10, 12, 14):
                t = LI[int(c[k]):int(c[k] + c[k + 1])].reshape(-1, 3); q = ls[t]; t = t[(q.max(1) - q.min(1) < 40)]; q = ls[t]; t = t[(q.max(1) > at_["s0"] + 1e-3) & (q.min(1) < at_["s1"] - 1e-3)]
                if not len(t): parts.append(np.zeros((0, 3), np.int64)); continue
                if whole: parts.append(np.searchsorted(v0, t)); continue                       # nothing to cut: the levels of detail share their vertices as before
                u, inv = np.unique(t, return_inverse=True); p, r, s = clip(A[u], inv.reshape(-1, 3), ls[u], at_["s0"], at_["s1"]); parts.append(r + len(P)); P = np.concatenate([P, p])
            if not len(P): continue
            jj = np.full(len(P), j); s1, d1 = L.sd(P[:, 12], P[:, 13], jj); W = L.move(P[:, :3], jj); W[:, 2] += lifted(s1, d1, jj); nr = L.direct(P[:, 3:6], jj); near, _ = L.nearest(W); good = (np.abs(near - s1) < 8) | (np.abs(d1) < 30); good &= (L.beyond(W) < .05) | (np.abs(s1 - END / 2) > END / 2 - 45)
            lods = []
            for r in parts: g = good[r].any(1); dropped += int((~g).sum()); lods.append(r[g])
            if not any(len(r) for r in lods): continue
            u, inv = np.unique(np.concatenate([r.ravel() for r in lods]), return_inverse=True); W, nr, m, s1, d1 = W[u], nr[u], P[u, 6:12], s1[u], d1[u]; lo, hi = W.min(0), W.max(0); mid = (lo + hi) / 2; sc = float(np.abs(W - mid).max()) * 1.0001 + 1e-3; a, b = s1.min(), s1.max() + 1e-3
            verts.append(row(W, mid, sc, nr, m, s1, a, b, d1)); rec = [*mid, sc, *lo, *hi]; at = 0
            for r in lods: rec += [ni, r.size]; tris.append(inv[at:at + r.size] + nv); at += r.size; ni += r.size
            chunks.append(rec + [a, b, c[18], 0]); nv += len(W); allp.append(np.concatenate([W, m, s1[:, None], d1[:, None]], 1))
    allp = np.concatenate(allp); say("land", len(chunks), "chunks,", nv, "vertices,", dropped, "triangles left out")
    # a sheet below everything, wherever pieces leave a hole, and hills out to the horizon
    for W, nr, m, s1, d1, lods, band in under(allp):
        lo, hi = W.min(0), W.max(0); mid = (lo + hi) / 2; sc = float(np.abs(W - mid).max()) * 1.0001; a, b = s1.min(), s1.max() + 1e-3; verts.append(row(W, mid, sc, nr, m, s1, a, b, d1)); rec = [*mid, sc, *lo, *hi]
        for r in lods: rec += [ni, r.size]; tris.append(r.ravel() + nv); ni += r.size
        chunks.append(rec + [a, b, band, 0]); nv += len(W)
    # ditches
    wv, wi = LA["water_vb"].astype(np.float64), LA["water_ib"].astype(np.int64).reshape(-1, 3); q = wv[:, 4][wi]; jt = L.split(q.mean(1)); ok = np.ones(len(wi), bool)
    for e in range(3): ok &= L.split(q[:, e]) == jt
    wi, jt = wi[ok], jt[ok]; F = wv[wi].reshape(-1, 6); j3 = np.repeat(jt, 3); s1, d1 = L.sd(F[:, 4], F[:, 5], j3); F = L.move(F, j3); F[:, 2] += lifted(s1, d1, j3); F[:, 4], F[:, 5] = s1, d1; cell = LAND["water"]["cell"]; n = len(LAND["water"]["first"]) - 1; own_ = np.clip((s1.reshape(-1, 3).mean(1) // cell).astype(int), 0, n - 1); o = np.argsort(own_, kind="stable"); F = F.reshape(-1, 3, 6)[o].reshape(-1, 6); first = np.concatenate([[0], np.cumsum(np.bincount(own_, minlength=n)) * 3]); f32 = F.astype("<f4"); u, inv = np.unique(f32, axis=0, return_inverse=True)
    M = dict(LAND, water=dict(cell=cell, first=[int(x) for x in first])); M.pop("stats", None); PK.write_pack(OUT + "/land.pack", M, dict(vb=np.concatenate(verts), ib=np.concatenate(tris).astype("<u4"), chunks=np.array(chunks, "<f4"), water_vb=u, water_ib=inv.ravel().astype("<u4")), hints=dict(vb="vertex", ib="index")); say("land written,", ni // 3, "triangles")


def row(W, mid, sc, nr, m, s1, a, b, d1):
    n = len(W); p = np.concatenate([PK.snorm((W - mid) / sc, 16), np.zeros((n, 1), "<i2")], 1); return PK.interleave(p, PK.snorm(PK.oct_encode(nr), 8), PK.unorm(m, 8), PK.unorm((s1 - a) / (b - a), 16)[:, None], PK.snorm(np.clip(d1 / 160, -1, 1), 16)[:, None])


def under(have):
    """Chunks of a coarse sheet: 4 m wide near the road, wherever nothing lies; further out hills that rise to the horizon (only where no wood hides it)."""
    from scipy.interpolate import NearestNDInterpolator
    out = []; far = C.get("hills"); reach = far["reach"] if far else 165.0; tree = cKDTree(have[:, :2]); pick = np.random.default_rng(1).permutation(len(have))[:60000]; soft = cKDTree(have[pick, :2])
    for step_, r0, r1 in ((5.0, 0.0, 175.0),) + (((16.0, 160.0, reach),) if far else ()):
        lo, hi = L.new.min(0) - r1, L.new.max(0) + r1; nx, ny = np.ceil((hi - lo) / step_).astype(int) + 1; xx, yy = np.meshgrid(lo[0] + np.arange(nx) * step_, lo[1] + np.arange(ny) * step_); P = np.stack([xx.ravel(), yy.ravel()], 1); s, d = L.nearest(P); H = np.interp(s, L.s, L.head); cx, cy = np.interp(s, L.s, L.x), np.interp(s, L.s, L.y); side = np.sign((P[:, 0] - cx) * np.cos(H) - (P[:, 1] - cy) * np.sin(H)); d1 = d * np.where(side == 0, 1, side)
        dn, k = soft.query(P, k=6); w = 1 / (dn + 1.0) ** 2; w /= w.sum(1, keepdims=True); z = (have[pick][k, 2] * w).sum(1); m = (have[pick][k, 3:9] * w[..., None]).sum(1); near = tree.query(P)[0]
        if far:
            q = np.clip((d - 95) / 220, 0, 1); n1, n2 = waves(P, far["seed"], 340), waves(P, far["seed"] + 9, 110); rise = far["height"] * q ** 1.5 * (.45 + .9 * n1) + 7 * q * (n2 - .5); z = z + rise; m[:, 0] = np.where(d > 110, .5 + .4 * (n2 - .5), m[:, 0]); m[:, 1] = np.where(d > 110, .35, m[:, 1]); m[:, 2] = np.where(d > 110, .55 * step((n1 * n2 - .28) * 6), m[:, 2])
        z = z - np.where(near < 6, .9, .12); Z = z.reshape(ny, nx); gx, gy = np.gradient(Z, step_, axis=1), np.gradient(Z, step_, axis=0); nr = np.stack([-gx, -gy, np.ones_like(Z)], 2).reshape(-1, 3); nr /= np.linalg.norm(nr, axis=1, keepdims=True); W = np.concatenate([P, z[:, None]], 1); hide = L.beyond(W) > step_ * .02; inside = (d <= r1) & (d >= r0) if r0 else (d <= r1) & ((near > 1.6) | (d > 45)) & (d > 9)
        J, I = np.meshgrid(np.arange(ny - 1), np.arange(nx - 1), indexing="ij"); a = (J * nx + I).ravel(); quads = np.stack([a, a + 1, a + nx, a + nx + 1], 1); ok = inside[quads].any(1) & ~hide[quads].any(1); quads = quads[ok]; big = 16 if step_ < 10 else 14; cell = (quads[:, 0] // nx // big) * 10000 + quads[:, 0] % nx // big
        for c in np.unique(cell):
            q = quads[cell == c]; t = np.concatenate([q[:, [0, 1, 3]], q[:, [0, 3, 2]]]); u, inv = np.unique(t, return_inverse=True); t = inv.reshape(-1, 3); ss = s[u]
            out.append((W[u], nr[u], np.clip(m[u], 0, 1), ss, np.clip(d1[u], -159, 159), [t, t, t], 2))
    say("sheet below:", len(out), "chunks"); return out


def waves(P, seed, size):
    """Smooth noise 0..1 (value noise, two octaves) over places in metres."""
    out = 0
    for o, (sz, w) in enumerate(((size, .7), (size / 2.3, .3))):
        g = np.random.default_rng(seed * 31 + o).random((64, 64)); f = P / sz + 1000; i = np.floor(f).astype(int); u = f - i; u = u * u * (3 - 2 * u); a = lambda x, y: g[(i[:, 0] + x) % 64, (i[:, 1] + y) % 64]; out = out + w * ((a(0, 0) * (1 - u[:, 0]) + a(1, 0) * u[:, 0]) * (1 - u[:, 1]) + (a(0, 1) * (1 - u[:, 0]) + a(1, 1) * u[:, 0]) * u[:, 1])
    return out


# ---------------------------------------------------------------- scatter.pack
def scatter():
    M = SM; names = names_; k = K; u = word_; P, s, d, tr, tx, ty = FOOT, SD[:, 0], SD[:, 1], (u[k] & 255) / 256 * 2 * np.pi, u[k] >> 16 & 15, u[k] >> 20 & 15; cls, var, sc, keep = GROW["cls"], GROW["var"], GROW["sc"], GROW["keep"].copy(); j = L.split(s); s1, d1 = L.sd(s, d, j); Q = L.move(P, j); Q[:, 2] += lifted(s1, d1, j); tr = tr - np.array([q["turn"] for q in L.at])[j]
    near, _ = L.nearest(Q); keep &= (np.abs(near - s1) < 6) | (np.abs(d1) < 14); keep &= L.beyond(Q) < -.02; Q, s1, d1, var, cls, tr, sc, tx, ty = (v[keep] for v in (Q, s1, d1, var, cls, tr, sc, tx, ty)); say("plants", len(k), "->", len(Q))
    # behind the ends: small things as far as anybody sees them, trees to the end of the world
    big = np.isin(np.array(names)[cls], M["big"] + ["young_spruce", "small_birch"]); tiny = np.array([n.startswith("litter") or n in ("leaf", "moss", "stick") for n in names])[cls]; out = [(Q, s1, d1, s1, var, cls, tr, sc, tx, ty)]
    for end in (1, 2): t = s1 if end == 1 else END - s1; m = (t > .1) & (t < np.where(big, REACH - 2, np.where(tiny, 150, 195))); R = image(Q[m], end); a = 2 * np.arctan2(*((-1.0, 0.0) if end == 1 else (L.end["ty"], L.end["tx"]))) + np.pi - tr[m]; out.append((R, s1[m], d1[m], -s1[m] if end == 1 else 2 * END - s1[m], var[m], cls[m], a, sc[m], (16 - tx[m]).clip(0, 15), ty[m]))
    Q, s1, d1, at, var, cls, tr, sc, tx, ty = (np.concatenate(v) for v in zip(*out)); first, cs = M["firstCell"], M["cellSize"]; cells = len(M["classes"][0]["cell"]) - 1; cell = np.clip(np.floor(at / cs).astype(int) - first, 0, cells - 1); o = np.lexsort((at, cell, cls)); Q, s1, d1, var, cls, tr, sc, tx, ty, cell = (v[o] for v in (Q, s1, d1, var, cls, tr, sc, tx, ty, cell))
    word = (np.round(tr / (2 * np.pi) * 256).astype(np.int64) & 255) | (sc.astype(np.int64) << 8) | (tx.astype(np.int64) << 16) | (ty.astype(np.int64) << 20) | (var.astype(np.int64) << 24); inst = PK.interleave(Q.astype("<f4"), word.astype("<u4")[:, None]); classes = []
    for i, c in enumerate(M["classes"]): a, b = np.searchsorted(cls, i), np.searchsorted(cls, i, "right"); classes.append(dict(c, first=int(a), count=int(b - a), cell=[int(a + x) for x in np.searchsorted(cell[a:b], np.arange(cells + 1))]))
    PK.write_pack(OUT + "/scatter.pack", dict(M, classes=classes), dict(inst=inst, sd=np.stack([np.round(s1 / M["sUnit"]), np.round(d1 / M["dUnit"])], 1).clip(-32767, 32767).astype("<i2")), gz=True); say("scatter", len(Q))


# ---------------------------------------------------------------- props.pack
def props():
    M, A = load("props"); vb, wh, ib, pc = A["vb"], A["wh"].astype(np.float64), A["ib"].astype(np.int64), A["pieces"].astype(np.float64); W = np.zeros((len(vb), 3)); tri = {}
    for n in M["nodes"]:
        for q in n["draws"]: t = ib[q["first"]:q["first"] + q["count"]]; tri.setdefault((q["kind"], q["lod"]), []).append(t.reshape(-1, 3)); W[t] = np.array(n["lo"]) + vb[t, :6].copy().view("<u2") / 65535.0 * n["size"]
    word = vb[:, 6:8].copy().view("<u2")[:, 0]; piece = word >> 6; N = unoct(vb[:, 8:12].copy().view("<i2") / 32767.0); T = unoct(np.clip(vb[:, 12:14].copy().view("i1") / 127.0, -1, 1)); s, d = wh[:, 0] / 20, wh[:, 1] / 200; stage = (s >= 0) & (s <= END) & (np.arange(len(vb)) >= 0)
    ps, pd = np.zeros(len(pc)), np.zeros(len(pc)); real = pc[:, 3] < 10121; old = np.zeros(len(vb), bool)
    # the images behind the ends are made anew: a vertex is one when its place in the world is
    e = (float(TA["x"][-1]), float(TA["y"][-1])); hd = float(TA["head"][-1]); far = np.maximum(-W[:, 1], (W[:, 0] - e[0]) * np.sin(hd) + (W[:, 1] - e[1]) * np.cos(hd)); vert_ok = far < .6
    j = L.split(np.clip(s, 0, END - .01)); s1, d1 = L.sd(np.clip(s, 0, END), d, j)
    # a thing that stands on a joint goes with one part as a whole
    P = L.move(W, j); P[:, 2] += lifted(s1, d1, j); Nn, Tn = L.direct(N, j), L.direct(T, j); types = [M["pieceTypes"][int(t)] for t in pc[:, 4]]; fj = L.split(np.clip(L.oldtree.query(pc[:, :2])[1] * L.ds, 0, END - .01)); fp = L.move(pc[:, :2], fj); sf = L.oldtree.query(pc[:, :2])[1] * L.ds; hf = TA["head"][np.round(sf / L.ds).astype(int)]; df = (pc[:, 0] - np.interp(sf, np.arange(len(TA["x"])) * L.ds, TA["x"])) * np.cos(hf) - (pc[:, 1] - np.interp(sf, np.arange(len(TA["y"])) * L.ds, TA["y"])) * np.sin(hf); sf1, df1 = L.sd(sf, df, fj); index = NEW["index"]
    newp = pc.copy(); newp[:, :2] = fp; newp[:, 2] += lifted(sf1, df1, fj); newp[:, 6:9] = L.direct(pc[:, 6:9], fj); newp[:, 9:12] = L.direct(pc[:, 9:12], fj); alive = real.copy(); alive[real] = index[pc[real, 3].astype(int)] >= 0; row_ = np.full(len(pc), -1); row_[alive] = np.arange(alive.sum()); rows = [newp[alive]]; rows[0][:, 3] = index[pc[alive, 3].astype(int)]; np_ = len(rows[0]); ok = vert_ok & ((piece == 0) | alive[np.maximum(piece.astype(int) - 1, 0)])
    near, _ = L.nearest(P); ok &= (np.abs(near - s1) < 8) | (np.abs(d1) < 14)
    sets = [dict(P=P, N=Nn, T=Tn, s=s1, at=s1, d=d1, piece=np.where(piece > 0, row_[np.maximum(piece.astype(int) - 1, 0)] + 1, 0), ok=ok)]
    # behind the ends stand posts and poles, turned and not mirrored, so that the reflectors look at the driver
    for end in (1, 2):
        t = lambda x: x if end == 1 else END - x; pick = alive & np.isin(types, ["post", "pole"]) & (t(sf1) < 230) & (t(sf1) > .3); r2 = np.full(len(pc), -1); r2[pick] = np_ + np.arange(pick.sum()); s2 = -sf1 if end == 1 else 2 * END - sf1; A0, h0 = frame(sf1); A1, h1 = frame(s2); turn = h1 - h0; c, q = np.cos(turn), np.sin(turn); R = newp.copy(); R[:, :2] = A1 + np.stack([df1 * np.cos(h1), -df1 * np.sin(h1)], 1)
        def spin(V, k, c=c, q=q): V = V.copy(); x, y = V[:, 0].copy(), V[:, 1].copy(); V[:, 0], V[:, 1] = x * c[k] + y * q[k], -x * q[k] + y * c[k]; return V
        every = np.arange(len(pc)); R[:, 6:9] = spin(newp[:, 6:9], every); R[:, 9:12] = spin(newp[:, 9:12], every); keepers = np.nonzero(NEW["index"] >= 0)[0]; R[pick, 3] = [PIECE_OF_SOLID[(int(index[int(x)]), end)] for x in pc[pick, 3]]; rows.append(R[pick]); np_ += int(pick.sum())
        k = np.maximum(piece.astype(int) - 1, 0); m = ok & (piece > 0) & pick[k] & ~np.isin(np.array(types)[k], ["fence", "tape"]); Pe = P - newp[k, :3] * [1, 1, 1]; Pe = spin(Pe, k) + R[k, :3]; sets.append(dict(P=Pe, N=spin(Nn, k), T=spin(Tn, k), s=s1, at=np.where(end == 1, -s1, 2 * END - s1), d=d1, piece=np.where(piece > 0, r2[k] + 1, 0), ok=m))
    nodes, OV, OW, OI, nv, ni = [], [], [], [], 0, 0; step_ = 50; cells = {}
    for si, S in enumerate(sets):
        for (kind, lod), ts in tri.items():
            t = np.concatenate(ts); t = t[S["ok"][t].all(1)]
            if si and kind in ("wire", "tape"): continue
            c = np.floor(S["at"][t].mean(1) / step_).astype(int)
            for x in np.unique(c): cells.setdefault(int(x), []).append((si, kind, lod, t[c == x]))
    order = ["opaque", "thin", "tape", "wire"]
    for x in sorted(cells):
        L_ = sorted(cells[x], key=lambda q: (order.index(q[1]), q[2], q[0])); key = np.concatenate([q[3].ravel() + q[0] * len(vb) for q in L_]); u, inv = np.unique(key, return_inverse=True); si, vi = u // len(vb), u % len(vb); g = lambda k: np.stack([S[k] for S in sets])[si, vi]; p = g("P"); lo, hi = p.min(0), p.max(0); size = np.maximum(hi - lo, 1e-3); v = vb[vi].copy(); v[:, :6] = PK.unorm((p - lo) / size, 16).view(np.uint8).reshape(-1, 6); v[:, 6:8] = ((g("piece").astype(np.uint16) << 6) | (word[vi] & 63)).astype("<u2").view(np.uint8).reshape(-1, 2); v[:, 8:12] = PK.snorm(PK.oct_encode(g("N")), 16).view(np.uint8).reshape(-1, 4); v[:, 12:14] = PK.snorm(PK.oct_encode(g("T")), 8).view(np.uint8); hh = A["wh"][vi].copy(); hh[:, 0], hh[:, 1] = np.round(g("s") * 20), np.round(g("d") * 200)
        draws, at = [], 0; merged = {}
        for q in L_: merged.setdefault((q[1], q[2]), []).append(inv[at:at + q[3].size]); at += q[3].size
        for (kind, lod), t in merged.items(): t = np.concatenate(t) + nv; draws.append(dict(kind=kind, lod=lod, first=ni, count=int(t.size))); OI.append(t); ni += t.size
        nodes.append(dict(name=f"s{x * step_:04d}", parent=None, lo=lo.round(5).tolist(), size=size.round(5).tolist(), draws=draws)); OV.append(v); OW.append(hh); nv += len(v)
    PK.write_pack(OUT + "/props.pack", dict(M, nodes=nodes), dict(vb=np.concatenate(OV), wh=np.concatenate(OW), ib=np.concatenate(OI).astype("<u4"), pieces=np.concatenate(rows).astype("<f4")), hints=dict(vb="vertex", ib="index")); say("props", len(nodes), "nodes", nv, "vertices", np_, "pieces")


# ---------------------------------------------------------------- light.pack, ground_light.avif
def unpack9(w): e = (w >> 27).astype(int); return np.stack([w & 511, w >> 9 & 511, w >> 18 & 511], -1) * 2.0 ** (e - 24)[..., None]
def pack9(c): m = np.maximum(c.max(-1), 2.0 ** -16); e = np.clip(np.floor(np.log2(m)).astype(int) + 16, 0, 31); k = 2.0 ** (24 - e); up = np.round(m * k) > 511; e = e + up; k = np.where(up, k / 2, k); q = np.round(np.maximum(c, 0) * k[..., None]).astype(np.uint32).clip(0, 511); return (e.astype(np.uint32) << 27 | q[..., 2] << 18 | q[..., 1] << 9 | q[..., 0]).astype("<u4")


def light():
    M, A = load("light"); EM, EA = load("evening"); O = M["open"]; m = M["amb"]; H1 = m["H"] + 1; V = unpack9(A["amb"]).reshape(6, H1, m["D"], m["S"], 3); S = m["S"]; s1 = np.minimum(np.arange(S) * m["ds"], END - 1e-3); j = np.clip(np.searchsorted(L.start, s1 + 1e-6, "right") - 1, 0, len(L.at) - 1); g = lambda k: np.array([q[k] for q in L.at])[j]; back = g("back"); s = np.where(back, g("s1") - (s1 - g("S")), g("s0") + s1 - g("S")); f = np.clip(s / m["ds"], 0, S - 1.001); i = f.astype(int); u = (f - i)[:, None]
    N = V[:, :, :, i] * (1 - u) + V[:, :, :, i + 1] * u; N[:, :, :, back] = N[:, :, ::-1][:, :, :, back]; t = g("turn"); out = N.copy()                                          # sides of the world: a piece that is turned gets its light from other ones
    for k, (nx, ny) in enumerate(((1, 0), (-1, 0), (0, 1), (0, -1))):
        ox, oy = nx * np.cos(t) - ny * np.sin(t), nx * np.sin(t) + ny * np.cos(t); a = np.where((ox > 0)[:, None], N[0, :7], N[1, :7]); b = np.where((oy > 0)[:, None], N[2, :7], N[3, :7]); out[k, :7] = a * (ox ** 2)[:, None] + b * (oy ** 2)[:, None]
    for J in L.joints: k = int(round(J / m["ds"])); w = 5; n = np.arange(k - w, k + w + 1); out[:, :, :, n] = out[:, :, :, [k - w]] * (1 - (n - n[0]) / (2 * w))[:, None] + out[:, :, :, [k + w]] * ((n - n[0]) / (2 * w))[:, None]
    if C.get("bare"):                                                            # no wood: the light of the open sky everywhere, a little less close to the ground
        op = TA["open"][np.minimum((np.arange(S) * m["ds"] / TM["ds"]).astype(int), len(TA["open"]) - 1)] > .985; mid = np.abs(np.array(m["d"])) < 12; q = np.percentile(V[:, :, mid][:, :, :, op], 97, axis=(2, 3)); up = np.array(M["ground"]["up"]); q[4, :7] = np.maximum(q[4, :7], up * np.array([.90, .95, .98, 1, 1, 1, 1])[:, None]); out[:] = q[:, :, None, None]; out[5, 7] = up * .90
    if C.get("lighter"):                                                         # thinner crowns than those of the wood that was baked: part of the open sky comes through
        op = TA["open"][np.minimum((np.arange(S) * m["ds"] / TM["ds"]).astype(int), len(TA["open"]) - 1)] > .985; mid = np.abs(np.array(m["d"])) < 12; q = np.percentile(V[:, :, mid][:, :, :, op], 90, axis=(2, 3)); out = out + np.maximum(q[:, :, None, None] - out, 0) * C["lighter"]
    amb = pack9(out).reshape(6 * H1, m["D"], S)
    # openness and banks of mist over the new world
    lo, hi = L.new.min(0) - 160, L.new.max(0) + 160; st = O["step"]; w, h = np.ceil((hi - lo) / st).astype(int) + 1; xx, yy = np.meshgrid(lo[0] + (np.arange(w) + .5) * st, lo[1] + (np.arange(h) + .5) * st); P = np.stack([xx.ravel(), yy.ravel()], 1); sn, _ = L.nearest(P); jj = np.clip(np.searchsorted(L.start, sn + 1e-6, "right") - 1, 0, len(L.at) - 1); gg = lambda k: np.array([q[k] for q in L.at])[jj]; dx, dy = P[:, 0] - gg("x"), P[:, 1] - gg("y"); c, q = gg("c"), gg("q"); ox, oy = gg("x0") + dx * c - dy * q, gg("y0") + dx * q + dy * c
    a, b = np.clip((ox - O["x0"]) / st - .5, 0, O["w"] - 1).round().astype(int), np.clip((oy - O["y0"]) / st - .5, 0, O["h"] - 1).round().astype(int); op, mist = A["open"][b, a].reshape(h, w), EA["banks"][b, a].reshape(h, w)
    if C.get("lighter"): op = np.round(op + (255.0 - op) * C["lighter"]).astype(np.uint8)
    if C.get("bare"): op = np.full((h, w), 255, np.uint8); mist = (waves(P, 5, 90).reshape(h, w) ** 2 * 150 + 20).astype(np.uint8)
    open_ = dict(O, x0=float(lo[0]), y0=float(lo[1]), w=int(w), h=int(h)); par = list(M["params"]); par[16:20] = [float(lo[0]), float(lo[1]), 1 / (w * st), 1 / (h * st)]; PK.write_pack(OUT + "/light.pack", dict(M, open=open_, params=par), dict(amb=amb, open=op.astype("u1"), banks=mist.astype("u1")), gz=True)
    # light on the ground: strips of the (s, d) plane, the last one belongs to the evening
    gr = M["ground"]; im = np.asarray(Image.open(opt.get("stage", os.path.join(HERE, "../../public/assets/stage")) + "/ground_light.avif").convert("RGB")); rows, tx, pad, ln = gr["rows"], gr["texel"], gr["pad"], gr["length"]; n = im.shape[0] // rows; res = np.zeros_like(im)
    def strip(k): col = np.arange(im.shape[1]); return (ln * k if k < 4 else EM["ground"]["s0"]) + (col - pad + .5) * tx
    for k in range(n):
        s1 = np.abs(strip(k)); s1 = np.clip(np.where(s1 > END, 2 * END - s1, s1), 0, END - 1e-3); j = np.clip(np.searchsorted(L.start, s1 + 1e-6, "right") - 1, 0, len(L.at) - 1); g = lambda x: np.array([q[x] for q in L.at])[j]; back = g("back"); s = np.where(back, g("s1") - (s1 - g("S")), g("s0") + s1 - g("S")); src = np.clip((s // ln).astype(int), 0, 3); col = np.clip(np.round((s - src * ln) / tx + pad - .5).astype(int), 0, im.shape[1] - 1); r = np.arange(rows)[:, None]; res[k * rows:(k + 1) * rows] = im[src[None] * rows + np.where(back[None], rows - 1 - r, r), col[None]]
    if C.get("bare"): q = 243 + 8 * (np.random.default_rng(3).random(res.shape[:2]) - .5); res = np.repeat(q[..., None], 3, 2).astype(np.uint8)
    if C.get("lighter"): v = res / 255.0; res = np.round(255 * np.sqrt(v ** 2 + np.maximum(.88 - v ** 2, 0) * C["lighter"])).astype(np.uint8)
    Image.fromarray(res).save(OUT + "/ground_light.avif", quality=opt.get("q", 72) and int(opt.get("q", 72)), subsampling="4:4:4"); say("light", amb.shape, "open", op.shape)


track()
for k, f in (("road", road), ("land", land), ("scatter", scatter), ("props", props), ("light", light)):
    if want(k): f()
json.dump(dict(end=L.end, order=C["order"], length=END), open(OUT + "/place.json", "w"))


# ---------------------------------------------------------------- do picture and physics agree? every vertex of road and land against the height that the wheels feel
def check():
    m, a = PK.read_pack(OUT + "/road.pack"); v = a["vb"]; n = m["rows"] * m["cols"]; c = np.repeat(a["chunks"][:, :3].astype(np.float64), n, 0); p = c + v[:, :6].copy().view("<i2") / 32767.0 * m["scale"]; ds = v[:, 12:20].copy().view("<f4").astype(np.float64); k = np.abs(ds[:, 0]) < 3.2; e = np.abs(p[k, 2] - ground(ds[k, 1], ds[k, 0]))
    m, a = PK.read_pack(OUT + "/land.pack"); C_ = a["chunks"]; own_ = np.full(len(a["vb"]), -1); ib = a["ib"].astype(np.int64)
    for i, c in enumerate(C_): own_[ib[int(c[10]):int(c[10] + c[11])]] = i
    u = own_ >= 0; o = own_[u]; v = a["vb"][u]; p = C_[o, :3].astype(np.float64) + v[:, :6].copy().view("<i2") / 32767.0 * C_[o, 3:4]; s = C_[o, 16] + v[:, 16:18].copy().view("<u2")[:, 0] / 65535.0 * (C_[o, 17] - C_[o, 16]); d = v[:, 18:20].copy().view("<i2")[:, 0] / 32767.0 * 160; q = (np.abs(d) > 4.5) & (np.abs(d) < 22); f = p[q, 2] - ground(s[q], d[q]); near = np.zeros(q.sum(), bool)
    for J in L.joints: near |= np.abs(s[q] - J) < 1
    say(f"picture against physics: road worst {e.max() * 100:.1f} cm, land 99.9 % within {np.percentile(np.abs(f), 99.9):.2f} m, worst {np.abs(f).max():.2f} m, at the joints {np.abs(f[near]).max():.2f} m"); assert e.max() < .12 and np.abs(f[near]).max() < 1.2


if want("road") and want("land"): check()
