"""The road maps of the country places: a closed ring of about 17 km that is the stage, and roads that join parts of the ring, so that nobody ever comes to an end.

    BUILD_DIR=<folder> python pipeline/maps/design.py trollvei [show=1]        half a minute, writes public/assets/maps/<place>/map.pack

The first 1440 m of a ring are the road that the place had before (public/assets/stage or places/<place>, track.pack); behind them it goes on along way points, in bends that are drawn by lot, and comes back to the start. What a road looks like in
detail - ruts, puddles, ditches, plants, posts - is not in here: the game bends pieces of the old road (cells of 9.6 m) along the new one, this file only says which ones. See docs/maps.md."""
import json, os, sys, time
import numpy as np
from scipy import sparse
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(HERE, "..", "lib")]
import pack as PK

CELL, OLD, STEP = 9.6, 150, 4.0                                              # length of a cell; cells of the old road at the beginning; distance of the control points
GAP, NEAR = 150.0, 105.0                                                     # so far apart are two parts of the ring; a joining road and any other one
RAD, SCALE = np.pi / 180, 790.0                                               # metres per unit of the way points
PLACES = {
    # way: where the ring goes after the old road, km; radii: lower, upper, how often; joins: how many roads across; hills: height and size of the hills of the land, m
    "trollvei": dict(folder="stage", seed=8, way=[(-1.35, 1.2), (-2.0, 1.75), (-1.75, 2.55), (-.85, 2.35), (-.1, 2.9), (.85, 2.6), (1.75, 2.75), (2.1, 1.85), (1.25, 1.35), (.75, .75), (1.7, .45), (2.2, -.4), (1.35, -.75), (1.45, -1.6), (.45, -1.35), (-.45, -1.75), (-1.2, -1.15), (-2.0, -.75), (-1.55, .05), (-.75, -.35)],
                     radii=[(44, 62, .20), (62, 100, .32), (100, 180, .28), (180, 420, .20)], straight=(12, 95), long=(140, 300), plong=.10, joins=6, hills=[(26, 900), (9, 330)], waves=1.15, grade=.085, seed_hills=3),
    "birk": dict(folder="places/birk", seed=21, way=[(.35, 1.95), (.15, 2.75), (1.05, 3.0), (1.75, 2.35), (2.6, 2.6), (3.0, 1.75), (2.2, 1.35), (1.35, 1.5), (1.1, .7), (1.95, .35), (2.7, -.2), (2.0, -.85), (1.15, -.45), (.8, -1.25), (-.1, -1.65), (-1.0, -1.3), (-1.25, -.45), (-2.05, -.6), (-2.2, .35), (-1.35, .75), (-.7, .1), (-.55, -.65)],
                 radii=[(46, 70, .14), (70, 120, .34), (120, 220, .32), (220, 500, .20)], straight=(15, 110), long=(150, 340), plong=.13, joins=6, hills=[(34, 1100), (8, 300)], waves=1.0, grade=.08, seed_hills=11),
    "vidda": dict(folder="places/vidda", reach=2700, seed=5, way=[(1.15, 1.35), (1.75, 2.15), (2.75, 2.2), (3.35, 1.4), (2.85, .55), (3.5, -.3), (2.85, -1.15), (1.85, -.75), (1.05, -1.45), (.05, -1.75), (-.95, -1.95), (-1.9, -1.45), (-1.75, -.45), (-2.75, .05), (-2.55, 1.05), (-1.65, 1.35), (-1.0, .65), (-.95, -.3), (-.4, -.85)],
                  radii=[(46, 75, .16), (75, 140, .26), (140, 260, .30), (260, 700, .28)], straight=(25, 160), long=(220, 480), plong=.18, joins=6, hills=[(62, 1500), (16, 420)], waves=1.5, grade=.09, seed_hills=29),
}
wrap = lambda a: (a + np.pi) % (2 * np.pi) - np.pi
smooth = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
t0 = time.time(); say = lambda *a: print(f"[{time.time() - t0:5.1f}s]", *a, flush=True)


def waves(P, seed, size, octaves=3):
    """Smooth noise around 0 over places in metres, about -1 .. 1."""
    out = 0; total = 0
    for o in range(octaves):
        sz, w = size / 2.17 ** o, .5 ** o; r = np.random.default_rng(seed * 131 + o); g = r.random((64, 64)) * 2 - 1; t = r.uniform(0, 6.3); f = np.asarray(P, float) @ np.array([[np.cos(t), np.sin(t)], [-np.sin(t), np.cos(t)]]) / sz + 500; i = np.floor(f).astype(int); u = f - i; u = u ** 3 * (u * (u * 6 - 15) + 10); a = lambda x, y: g[(i[..., 0] + x) % 64, (i[..., 1] + y) % 64]
        out = out + w * ((a(0, 0) * (1 - u[..., 0]) + a(1, 0) * u[..., 0]) * (1 - u[..., 1]) + (a(0, 1) * (1 - u[..., 0]) + a(1, 1) * u[..., 0]) * u[..., 1]); total += w
    return out / total * 1.6


# ---------------------------------------------------------------- the way over the land
def drive(pose, moves, ds=2.0):
    """Points of a list of moves (curvature, ramp, hold), each of them begins and ends straight; a straight one has curvature 0."""
    x, y, h = pose; P = [];
    for k, ramp, hold in moves:
        L = 2 * ramp + hold; n = max(2, int(round(L / ds))); s = (np.arange(n) + .5) * L / n; q = k * np.clip(np.minimum(s, L - s) / max(ramp, 1e-6), 0, 1); d = L / n
        for c in q: h += c * d / 2; x += np.sin(h) * d; y += np.cos(h) * d; h += c * d / 2; P.append((x, y, h, c))
    return P, (x, y, h)


def walk(pose, way, C, rng, keep_off, inside=lambda P: True, reach=230, gap=GAP, own=260):
    """From a pose along the way points. keep_off = tree of places that must not come near."""
    done = []; path = []; states = [(pose, 0)]; at = 0; stuck = 0; total = 0; far = int(own / 2)
    while at < len(way):
        total += 1
        if total > 60000: return None, None
        (x, y, h), at = states[-1]; ok = False
        for _ in range(24):
            tx, ty = way[at]; e = wrap(np.arctan2(tx - x, ty - y) - h); r = rng.random(); w = np.array([q[2] for q in C["radii"]]); lo, hi, _ = C["radii"][rng.choice(len(w), p=w / w.sum())]; R = rng.uniform(lo, hi)
            if abs(e) > .6: side = np.sign(e); ang = np.clip(abs(e) * rng.uniform(.65, 1.25), .25, 2.3)
            else: side = np.sign(e) if rng.random() < .62 else -np.sign(e); ang = rng.uniform(.18, 1.25)
            if R > 180: ang = min(ang, .8)
            ramp = min(rng.uniform(16, 26), ang * R * .6); hold = max(ang * R - ramp, 0); moves = [(side / R, ramp, hold)]
            if r < C["plong"] and abs(e) < .5: moves.append((0, 0, rng.uniform(*C["long"])))
            elif r < .72: moves.append((0, 0, rng.uniform(*C["straight"])))
            new, p1 = drive((x, y, h), moves); Q = np.array(new)[:, :2]
            if keep_off is not None and keep_off.query(Q)[0].min() < gap: continue
            if len(path) > far:
                old = np.array(path)[:, :2]; n = len(old); near = False
                d, i = cKDTree(old[:n - max(far - len(Q), 0)]).query(Q); near = d.min() < gap if len(d) else False
                if near: continue
            if not inside(Q): continue
            ok = True; break
        if not ok:
            stuck += 1; n = int(rng.integers(1, 4 + min(stuck // 3, 14))); states = states[:max(1, len(states) - n)]; done = done[:len(states) - 1]; path = [q for m in done for q in m]; at = states[-1][1]; continue
        done.append(new); path += new; k = at
        if np.hypot(way[at][0] - p1[0], way[at][1] - p1[1]) < reach: k += 1; stuck = max(stuck - 4, 0)
        states.append((p1, k)); at = k
    return np.array(path), states[-1][0]


def join(a, b, alpha, n=400):
    """Smooth way from pose a to pose b (quintic, both ends straight)."""
    a, b = np.asarray(a), np.asarray(b); D = np.hypot(b[0] - a[0], b[1] - a[1]) * alpha; t = np.linspace(0, 1, n)[:, None]; pa, pb = a[:2], b[:2]; va, vb = D * np.array([np.sin(a[2]), np.cos(a[2])]), D * np.array([np.sin(b[2]), np.cos(b[2])])
    h0 = 1 - 10 * t ** 3 + 15 * t ** 4 - 6 * t ** 5; h1 = t - 6 * t ** 3 + 8 * t ** 4 - 3 * t ** 5; h4 = -4 * t ** 3 + 7 * t ** 4 - 3 * t ** 5; return h0 * pa + h1 * va + h4 * vb + (1 - h0) * pb


def length(P, closed=False): d = np.diff(np.vstack([P, P[:1]]) if closed else P, axis=0); return np.hypot(d[:, 0], d[:, 1])
def resample(P, h=None, n=None):
    s = np.concatenate([[0], np.cumsum(length(P))]); n = n or int(round(s[-1] / h)); u = np.linspace(0, s[-1], n + 1); return np.stack([np.interp(u, s, P[:, 0]), np.interp(u, s, P[:, 1])], 1), s[-1]
def bends(P, h, closed): Q = np.vstack([P[-2:], P, P[:2]]) if closed else np.vstack([2 * P[0] - P[2], 2 * P[0] - P[1], P, 2 * P[-1] - P[-2], 2 * P[-1] - P[-3]]); d = Q[2:] - Q[:-2]; hd = np.unwrap(np.arctan2(d[:, 0], d[:, 1])); k = (hd[2:] - hd[:-2]) / (2 * h); return hd[1:-1], k


def spline(P, closed):
    """Control points of the cubic B-spline that goes through P."""
    n = len(P); A = sparse.lil_matrix((n, n)); A.setdiag(4 / 6); A.setdiag(1 / 6, 1); A.setdiag(1 / 6, -1); B = np.array(P, float)
    if closed: A[0, n - 1] = A[n - 1, 0] = 1 / 6
    else: A[0, :2] = [1, 0]; A[n - 1, n - 2:] = [0, 1]                        # the ends lie on their control point: runs out straight
    return spsolve(A.tocsc(), B)


# ---------------------------------------------------------------- one place
def ring(name, C, x, y, h):
    """Centre line of the ring, 1 m apart: the old road and the rest."""
    i = int(OLD * CELL / .25); old = np.stack([x[:i + 1:4], y[:i + 1:4]], 1); pose = (x[i], y[i], h[i]); way = [(a * SCALE, b * SCALE) for a, b in C["way"]]; gate = np.stack([np.zeros(40), -np.arange(40) * 6.0], 1); off = cKDTree(np.vstack([old[:-240:3], gate]))
    for seed in range(C["seed"], C["seed"] + 60):
        rng = np.random.default_rng(seed); path, end = walk(pose, way, C, rng, off)
        if path is None: say("seed", seed, "stuck"); continue
        tree = cKDTree(np.vstack([old[190::3], path[:-160, :2]])); best = None
        for a in np.linspace(.7, 1.9, 49):
            J = join(end, (0, 0, 0), a); k = bends(resample(J, 4)[0], 4, False)[1]; clear = tree.query(J[::6])[0].min()
            if np.abs(k).max() < 1 / 52 and clear > GAP and (best is None or np.abs(k).max() < best[0]): best = (np.abs(k).max(), a)
        if not best: say("seed", seed, "does not close"); continue
        whole = lambda a: np.vstack([old, path[:, :2], join(end, (0, 0, 0), a)[1:-1]]); L = lambda a: length(whole(a), True).sum(); a0 = best[1]; goal = round(L(a0) / CELL) * CELL; lo, hi = a0 - .12, a0 + .12
        if (L(lo) - goal) * (L(hi) - goal) > 0: goal = round(L(lo) / CELL + .5) * CELL
        for _ in range(60): m = (lo + hi) / 2; lo, hi = (m, hi) if L(m) < goal else (lo, m)
        P = whole((lo + hi) / 2); say("seed", seed, f"ring of {goal / 1000:.2f} km, off by {abs(L((lo + hi) / 2) - goal) * 100:.1f} cm"); return P, goal, seed
    raise SystemExit("no ring found")


def across(P, L, C, rng):
    """Roads that join distant parts of the ring: list of (centre line, s at its beginning, side there, s at its end, side there)."""
    n = int(round(L)); Q, _ = resample(np.vstack([P, P[:1]]), n=n); Q = Q[:-1]; hd, k = bends(Q, L / n, True); k = gaussian_filter1d(k, 5, mode="wrap"); flat = np.array([np.abs(np.take(k, np.arange(i - 26, i + 27), mode="wrap")).max() < 1 / 330 for i in range(n)]); s = np.arange(n)
    good = np.nonzero(flat & (s > 130) & (s < n - 260))[0]; good = good[::7]; tree = cKDTree(Q); roads, taken = [], []; pairs = []
    for a in good:
        for b in good:
            arc = min(abs(a - b), n - abs(a - b)); d = np.hypot(*(Q[a] - Q[b]))
            if a < b and arc > 2100 and 400 < d < C.get("reach", 1900): pairs.append((d - .16 * arc + rng.uniform(0, 700), a, b))
    pairs.sort(); say(len(good), "places for a junction,", len(pairs), "pairs")
    for _, a, b in pairs:
        if len(roads) >= C["joins"]: break
        if any(min(abs(q - t), n - abs(q - t)) < 420 for q in (a, b) for t in taken): continue
        va, vb = Q[b] - Q[a], Q[a] - Q[b]; ra, rb = np.array([np.cos(hd[a]), -np.sin(hd[a])]), np.array([np.cos(hd[b]), -np.sin(hd[b])]); sa, sb = np.sign(va @ ra), np.sign(vb @ rb); best = None
        for _ in range(70):
            ha, hb = hd[a] + sa * 90 * RAD + rng.uniform(-14, 14) * RAD, hd[b] - sb * 90 * RAD + rng.uniform(-14, 14) * RAD; pa = Q[a] + 62 * np.array([np.sin(ha), np.cos(ha)]); pb = Q[b] - 62 * np.array([np.sin(hb), np.cos(hb)]); mid = (pa + pb) / 2 + rng.normal(0, 150, 2); hm = np.arctan2(*(pb - pa)) + rng.normal(0, .5)
            J = np.vstack([join((*pa, ha), (*mid, hm), rng.uniform(.9, 1.5), 200)[:-1], join((*mid, hm), (*pb, hb), rng.uniform(.9, 1.5), 200)]); R = np.vstack([Q[a] + (pa - Q[a]) * np.linspace(0, 1, 32)[:, None], J[1:-1], pb + (Q[b] - pb) * np.linspace(0, 1, 32)[:, None]]); R4, l = resample(R, 4); kk = np.abs(gaussian_filter1d(bends(R4, 4, False)[1], 1.5)).max()
            if kk > 1 / 46 or l > C.get("reach", 1900) * 1.5: continue
            i = np.arange(len(R4)) * 4; mids = R4[(i > 128) & (i < l - 128)]
            if len(mids) < 4 or tree.query(mids)[0].min() < NEAR or (roads and cKDTree(np.vstack([r[0] for r in roads])).query(R4)[0].min() < NEAR + 25): continue
            c = l * .0004 + abs(kk - 1 / 75) * 40
            if best is None or c < best[0]: best = (c, R)
        if best is None: continue
        R = best[1]; l = length(R).sum(); m = round(l / CELL) * CELL; R4, _ = resample(R, 1); roads.append((R4, int(a), int(sa), int(b), int(sb), m)); taken += [a, b]; say(f"road across from {a} to {b}: {l:.0f} m")
    return Q, hd, k, roads


def heights(C, Q, L, k, zold, roads):
    """Profile of all roads: the old one, then the hills, smoothed, with short waves; the joining roads begin and end at the height of the ring."""
    hill = lambda P: sum(h * waves(P, C["seed_hills"] + 7 * i, sz) for i, (h, sz) in enumerate(C["hills"])); n = int(round(L / STEP)); h = L / n; i = np.arange(n) * h; at = np.interp(i, np.arange(len(Q)) * L / len(Q), np.arange(len(Q))).round().astype(int) % len(Q); P = Q[at]; no = int(OLD * CELL / h)
    B = hill(P); B0 = hill(Q[:int(OLD * CELL)]).mean() - zold[:int(OLD * CELL)].mean(); base = lambda X: hill(X) - B0; z = gaussian_filter1d(base(P), 60 / h, mode="wrap")
    def bumps(s, seed):                                                      # short waves, and now and then a crest that lifts a car
        g = lambda size, q: (lambda f, j: np.interp(f % len(j), np.arange(len(j) + 1), np.append(j, j[0])))(s / size, np.random.default_rng(seed * 17 + q).uniform(-1, 1, 1024)); return gaussian_filter1d(g(95, 1) * .75 + g(47, 2) * .32, 16 / h, mode="nearest") * 1.55 * C["waves"]
    def solve(goal, fix, closed, most, mu=2.2e4):                            # near the goal, bent softly; wherever it is too steep the slope gets a price
        m = len(goal); D = sparse.diags([1.0, -2.0, 1.0], [0, 1, 2], shape=(m, m)).tolil(); E = sparse.diags([-1.0, 1.0], [0, 1], shape=(m, m)).tolil()
        if closed: D[m - 2, 0] = 1; D[m - 1, 0] = -2; D[m - 1, 1] = 1; E[m - 1, 0] = 1
        else: D = D[:m - 2]; E = E[:m - 1]
        D, E = D.tocsr() / STEP ** 2, E.tocsr() / STEP; W = np.full(m, 1.0); y = goal.copy(); W[fix[0]] = 1e7; y[fix[0]] = fix[1]; A = sparse.diags(W) + mu * (D.T @ D); price = np.zeros(E.shape[0])
        for _ in range(40):
            v = spsolve((A + E.T @ sparse.diags(price) @ E).tocsc(), W * y); g = np.abs(E @ v)
            if g.max() < most * 1.02: break
            price = np.where(g > most * .97, np.maximum(price * 1.7, 120.0) * (g / most) ** 1.5, price)
        return v
    zo = np.interp(np.arange(no + 1) * h, np.arange(len(zold)), zold); w = smooth((i - OLD * CELL) / 260) * smooth((L - i) / 260); zz = solve(z + bumps(i, C["seed_hills"]) * w, (np.arange(no + 1), zo), True, C["grade"])
    out = [zz]
    for R, a, sa, b, sb, m in roads:
        q, _ = resample(R, n=int(round(m / STEP))); s = np.arange(len(q)) * m / (len(q) - 1); za, zb = np.interp([a, b], i, zz); g = gaussian_filter1d(base(q), 50 / STEP, mode="nearest"); e = s / m; g = g + (za - g[0]) * (1 - smooth(e * 1.6)) + (zb - g[-1]) * smooth(e * 1.6 - .6) + bumps(s, 77 + a) * smooth(s / 160) * smooth((m - s) / 160)
        v = solve(g, (np.array([0, 1, 2, len(q) - 3, len(q) - 2, len(q) - 1]), np.array([za, za, za, zb, zb, zb])), False, C["grade"] * 1.1)
        out.append(v)
    return base, out


def land(base, lines, zs, step=8.0, edge=950.0):
    """Height of the land on a grid: the hills, bent so that they meet the roads."""
    A = np.vstack(lines); lo = np.floor((A.min(0) - edge) / step) * step; hi = A.max(0) + edge; w, h = np.ceil((hi - lo) / step).astype(int) + 1; gx, gy = np.meshgrid(lo[0] + np.arange(w) * step, lo[1] + np.arange(h) * step); T = base(np.stack([gx, gy], -1)); z = np.concatenate(zs)
    for size, most in ((190, 5), (80, 5), (34, 7), (16, 9)):
        for _ in range(most):
            f = (A - lo) / step; i = np.floor(f).astype(int); u = f - i; now = (T[i[:, 1], i[:, 0]] * (1 - u[:, 0]) + T[i[:, 1], i[:, 0] + 1] * u[:, 0]) * (1 - u[:, 1]) + (T[i[:, 1] + 1, i[:, 0]] * (1 - u[:, 0]) + T[i[:, 1] + 1, i[:, 0] + 1] * u[:, 0]) * u[:, 1]; miss = z - now; num, den = np.zeros((h, w)), np.zeros((h, w))
            for a, b, q in ((0, 0, (1 - u[:, 0]) * (1 - u[:, 1])), (1, 0, u[:, 0] * (1 - u[:, 1])), (0, 1, (1 - u[:, 0]) * u[:, 1]), (1, 1, u[:, 0] * u[:, 1])): np.add.at(num, (i[:, 1] + b, i[:, 0] + a), miss * q); np.add.at(den, (i[:, 1] + b, i[:, 0] + a), q)
            sg = size / step; num, den = gaussian_filter(num, sg), gaussian_filter(den, sg); T = T + num / (den + 2e-3 / sg)
    f = (A - lo) / step; i = np.round(f).astype(int); say("land", T.shape, f"{T.min():.1f} .. {T.max():.1f} m, misses the roads by {np.abs(z - T[i[:, 1], i[:, 0]]).mean():.2f} m"); return T, lo, step


def pieces(k, n, src, rng, old=0):
    """Which cell of the old road lies in every cell of the new one: runs of 5 to 13 cells, some driven the other way round, whose bends are like those of the new road. k: curvature of the new road per cell, src: of the old one."""
    cell = np.zeros(n, int); back = np.zeros(n, bool); cell[:old] = np.arange(old); last = np.full(len(src), -400.0); last[:old] = np.arange(old); i = old; prev = (old - 1, False) if old else None; lo, hi = 5, 149
    while i < n:
        best = None
        for m in (5, 7, 9, 11, 13):
            m = min(m, n - i)
            for d in (1, -1):
                c0 = np.arange(lo + (0 if d > 0 else m - 1), hi - (m - 1 if d > 0 else 0) + 1)
                if not len(c0): continue
                C = c0[:, None] + d * np.arange(m); miss = np.minimum(np.abs(k[i:i + m] - d * src[C]) * 55, 1.6).mean(1); used = np.exp(-(i - last[C]) / 45).max(1); v = miss + 1.5 * used + rng.uniform(0, .30, len(c0)) - .012 * m
                if prev: v += 3 * (np.abs(C[:, 0] - prev[0]) < 4)
                j = int(np.argmin(v))
                if best is None or v[j] < best[0]: best = (v[j], C[j], d < 0)
        _, C, b = best; cell[i:i + len(C)] = C; back[i:i + len(C)] = b; last[C] = np.arange(i, i + len(C)); i += len(C); prev = (C[-1], b)
    return cell, back


def line(P, h, closed, wide=1.12):
    """Racing line: metres to the right of the middle, so that the way bends as little as possible."""
    n = len(P); hd, _ = bends(P, h, closed); R = np.stack([np.cos(hd), -np.sin(hd)], 1); D = sparse.diags([1.0, -2.0, 1.0], [-1, 0, 1], shape=(n, n)).tolil()
    if closed: D[0, n - 1] = D[n - 1, 0] = 1
    else: D[0], D[n - 1] = 0, 0
    D = D.tocsr() / h ** 2; A = sparse.vstack([D @ sparse.diags(R[:, 0]), D @ sparse.diags(R[:, 1])]); b = -np.concatenate([D @ P[:, 0], D @ P[:, 1]]); H = (A.T @ A + 2.5e-8 * sparse.eye(n)).tocsc(); g = A.T @ b; w = np.zeros(n); goal = np.zeros(n)
    for _ in range(26):                                                      # pulled back softly wherever it leaves the road
        d = spsolve(H + sparse.diags(w), g + w * goal); out = np.abs(d) > wide; w = np.where(out, np.maximum(w * 1.8, 3e-6), w * .8); goal = np.where(out, np.sign(d) * wide, goal)
    return np.clip(gaussian_filter1d(d, 1.2, mode="wrap" if closed else "nearest"), -wide - .05, wide + .05)


def make(name, opt):
    C = PLACES[name]; repo = os.path.join(HERE, "..", ".."); m, a = read(os.path.join(repo, "public/assets", C["folder"], "track.pack")); x, y, z, h = (a[q].astype(float) for q in ("x", "y", "z", "head")); src = np.array([a["k"][int(i * CELL / .25):int((i + 1) * CELL / .25)].mean() for i in range(167)])
    P, L, seed = ring(name, C, x, y, h); rng = np.random.default_rng(seed + 1000); Q, hd, k, roads = across(P, L, C, rng); base, zs = heights(C, Q, L, k, z[::4], roads); n = int(round(L / STEP)); R, _ = resample(np.vstack([Q, Q[:1]]), n=n); lines = [R[:-1]] + [resample(r[0], n=int(round(r[5] / STEP)))[0] for r in roads]
    T, lo, step = land(base, lines, zs); ctrl, cells, back, offs, dl, first = [], [], [], [], [], 0
    for i, (q, zz) in enumerate(zip(lines, zs)):
        closed = i == 0; l = L if closed else roads[i - 1][5]; nc = int(round(l / CELL)); c = spline(np.column_stack([q, zz]), closed); hh = l / (len(q) if closed else len(q) - 1); _, kk = bends(q, hh, closed); kc = np.interp((np.arange(nc) + .5) * CELL, np.arange(len(q)) * hh, kk); ce, ba = pieces(kc, nc, src, np.random.default_rng(seed * 7 + i), OLD if closed else 0)
        d = line(q, hh, closed); ctrl.append(c); cells.append(ce); back.append(ba); dl.append(d); offs.append(dict(first=first, n=len(c), cells=int(sum(len(e) for e in cells[:-1])), count=nc, length=l, closed=closed)); first += len(c)
    if True:                                                                 # the line of the old road stays
        i = int(OLD * CELL / (L / n)); s = np.arange(i) * L / n; f = smooth((i * L / n - s) / 60); dl[0][:i] = np.interp(s, np.arange(len(a["line_d"])) * .25, a["line_d"]) * f + dl[0][:i] * (1 - f)
    joins = [dict(road=i + 1, a=float(r[1] * L / len(Q)), sideA=r[2], b=float(r[3] * L / len(Q)), sideB=r[4]) for i, r in enumerate(roads)]
    meta = dict(place=name, folder=C["folder"], cell=CELL, old=OLD, roads=offs, joins=joins, land=dict(x0=float(lo[0]), y0=float(lo[1]), step=step, w=int(T.shape[1]), h=int(T.shape[0]), unit=.005, z0=float(T.min())), seed=int(seed), note="ctrl: control points x y z of cubic B-splines, one after the other for all roads, about 4 m apart; the ring is closed. cell: number of the cell of the old road (9.6 m), back: 1 = turned round. line: racing line at the control points, metres to the right * 100. land: height of the land = z0 + value * unit, rows from south to north, a cubic B-spline over the grid.")
    out = os.path.join(repo, "public/assets/maps", name); size = PK.write_pack(out + "/map.pack", meta, dict(ctrl=np.vstack(ctrl).astype("<f4"), cell=np.concatenate(cells).astype("u1"), back=np.concatenate(back).astype("u1"), line=np.round(np.concatenate(dl) * 100).astype("i1"), land=np.round((T - T.min()) / .005).astype("<u2")), gz=True)
    K = np.abs(bends(lines[0], L / n, True)[1]); v = np.minimum(np.sqrt(6.1 / np.maximum(K, 1e-5)), 33.6)
    for _ in range(3):
        for i in range(n): v[i] = min(v[i], np.sqrt(v[i - 1] ** 2 + 2 * 3.6 * L / n))
        for i in range(n - 1, -1, -1): v[i] = min(v[i], np.sqrt(v[(i + 1) % n] ** 2 + 2 * 6.0 * L / n))
    hist = np.histogram(1 / np.maximum(K, 1e-5), [0, 45, 60, 90, 150, 300, 700, 1e9])[0] * 100 // n; g = np.abs(np.diff(zs[0])) / (L / n); say(f"{name}: ring {L / 1000:.2f} km + {sum(r[5] for r in roads) / 1000:.2f} km across, about {np.sum(L / n / v) / 60:.1f} minutes for the computer, {L / 44 / 60:.1f} at 158 km/h all the way; radii < 45 60 90 150 300 700 more: {hist.tolist()} %, tightest {1 / K.max():.0f} m, steepest {g.max() * 100:.1f} %, {size / 1e3:.0f} kB")
    if opt.get("show"): show(name, lines, joins, T, lo, step, zs, L, opt["show"])


def read(path):
    """A pack of the game: gzip only."""
    return PK.read_pack(path)


def show(name, lines, joins, T, lo, step, zs, L, out):
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    f, ax = plt.subplots(1, 2, figsize=(19, 9), gridspec_kw=dict(width_ratios=[1.15, 1])); ax[0].imshow(T, origin="lower", extent=(lo[0], lo[0] + T.shape[1] * step, lo[1], lo[1] + T.shape[0] * step), cmap="terrain"); ax[0].contour(lo[0] + np.arange(T.shape[1]) * step, lo[1] + np.arange(T.shape[0]) * step, T, 14, colors="k", linewidths=.3)
    for i, q in enumerate(lines): q = np.vstack([q, q[:1]]) if not i else q; ax[0].plot(q[:, 0], q[:, 1], "r" if not i else "b", lw=1.6)
    for s in range(0, int(L), 1000): p = lines[0][int(s / L * len(lines[0]))]; ax[0].text(*p, str(s // 1000), fontsize=8)
    ax[0].plot(0, 0, "ko"); ax[0].set_aspect("equal"); [ax[1].plot(np.arange(len(z)) * STEP / 1000, z, lw=.8) for z in zs]; ax[1].grid(); f.tight_layout(); f.savefig(out, dpi=60)


if __name__ == "__main__":
    opt = dict(q.split("=", 1) for q in sys.argv[2:]); make(sys.argv[1], opt)
