"""Lyshavn, the city: streets, blocks, houses, lamps, signs, parked cars and the way of the stage through them. An invented town, drawn by rules and lots.

    python pipeline/maps/town.py [show=picture.png]        one minute, writes public/assets/maps/havn/town.pack

Streets are the lines of a net that is bent; a river cuts it, the sea ends it in the south. What a street is not is a block: pavement around it, houses in lots along its sides, or a square, a park, a yard. The game makes the walls, windows and
signs out of this (src/world/make/town_maker.ts); in here is only what stands where. Metres, x to the east, y to the north. See docs/city.md."""
import json, os, sys, time
import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import pack as PK
from design import CELL, bends, line, resample, spline, waves

t0 = time.time(); say = lambda *a: print(f"[{time.time() - t0:5.1f}s]", *a, flush=True); rng = np.random.default_rng(12)
# ---------------------------------------------------------------- the net
# half of the carriageway, pavement, parked cars on both sides (width of the bay), lamps: distance and kind, speed limit; the kind also says what lies on the ground
KIND = dict(avenue=dict(w=8.4, walk=5.2, park=0.0, lamp=(26, 0), limit=60, n=0), main=dict(w=6.4, walk=4.2, park=2.1, lamp=(27, 0), limit=50, n=1), side=dict(w=4.9, walk=3.0, park=2.0, lamp=(29, 1), limit=30, n=2), old=dict(w=3.6, walk=1.9, park=0.0, lamp=(21, 2), limit=30, n=3), quay=dict(w=5.2, walk=4.0, park=0.0, lamp=(24, 2), limit=30, n=4), port=dict(w=6.0, walk=2.2, park=0.0, lamp=(34, 0), limit=50, n=5))
KINDS = list(KIND)
U = np.array([-1420, -1300, -1190, -1060, -950, -800, -690, -570, -430, -310, -170, -60, 70, 190, 330, 460, 640, 760, 900, 1040, 1190, 1350], float)      # streets from south to north; the river runs between 15 and 16
V = np.array([-760, -640, -530, -400, -290, -160, -30, 110, 230, 370, 490, 640, 780, 930], float)                                                            # and from west to east; 0 = along the harbour
RIVER = 15
BRIDGES = (0, 2, 4, 6, 9, 12)
kindU = {0: "side", 3: "main", 6: "side", 8: "avenue", 11: "main", 13: "side", 15: "quay", 16: "quay", 18: "main", 21: "side"}
kindV = {0: "quay", 2: "main", 4: "avenue", 6: "main", 9: "avenue", 12: "main"}


def bend(P):
    """The net is not straight: a slow warp, and the old town in the west leans."""
    P = np.asarray(P, float); u, v = P[..., 0], P[..., 1]; x = u + 46 * np.sin(v / 410 + .6) + 24 * np.sin(v / 173 + u / 390) + .045 * v; y = v + 52 * np.sin(u / 505 + .3) + 21 * np.sin(u / 214 - v / 330)
    k = np.exp(-(((u + 1010) / 300) ** 2) - ((v + 150) / 300) ** 2); a = .30 * k; cx, cy = -1010, -150; dx, dy = x - cx, y - cy; x, y = cx + dx * np.cos(a) - dy * np.sin(a) + 13 * k * np.sin(v / 61), cy + dx * np.sin(a) + dy * np.cos(a) + 13 * k * np.sin(u / 57); return np.stack([x, y], -1)


inOld = lambda i, j: 1 <= i <= 6 and 2 <= j <= 7
def quarter(i, j):
    """What a block is: i, j = its south-west corner in the net."""
    if i == RIVER: return "river"
    if (i, j) in ((9, 6), (10, 6)): return "square"
    if (i, j) in ((3, 4),): return "market"
    if 10 <= i <= 12 and 9 <= j <= 11: return "park"
    if (i, j) in ((13, 8), (5, 9), (19, 7)): return "green"
    if i >= 17 and j <= 2: return "port"
    if i >= 16 and j <= 3: return "works"
    if inOld(i, j): return "old"
    if 7 <= i <= 14 and 2 <= j <= 8: return "centre"
    if i <= 3 and j >= 8 or i >= 18 and j >= 8: return "villas"
    return "homes"


nodes, edges = {}, []
gone = set()                                                                 # streets that a park or a square swallows
for i in range(10, 13):
    for j in range(9, 12):
        if i < 12: gone.add(((i + 1, j), (i + 1, j + 1)))
        if j < 11: gone.add(((i, j + 1), (i + 1, j + 1)))
gone.add(((10, 6), (10, 7)))
for a, b in (((14, 3), (14, 4)), ((2, 10), (3, 10)), ((17, 1), (18, 1)), ((19, 1), (20, 1)), ((18, 0), (18, 1)), ((20, 0), (20, 1)), ((5, 11), (6, 11)), ((20, 10), (20, 11)), ((8, 11), (9, 11)), ((1, 5), (2, 5)), ((4, 3), (5, 3)), ((6, 5), (6, 6)), ((12, 7), (13, 7))): gone.add((a, b))
def add(a, b, kind):
    if (a, b) in gone: return
    pa, pb = (U[a[0]], V[a[1]]), (U[b[0]], V[b[1]]); n = 16; t = np.linspace(0, 1, n + 1)[:, None]; L = bend(np.array(pa) * (1 - t) + np.array(pb) * t); edges.append(dict(a=a, b=b, kind=kind, line=L)); nodes.setdefault(a, bend(pa)); nodes.setdefault(b, bend(pb))
for i in range(len(U)):
    for j in range(len(V) - 1):
        k = kindU.get(i, "side"); k = "old" if inOld(i, j) and inOld(i - 1, j) and k == "side" else k; k = "port" if i >= 17 and j < 3 else k; add((i, j), (i, j + 1), k)
for j in range(len(V)):
    for i in range(len(U) - 1):
        k = kindV.get(j, "side"); k = "old" if inOld(i, j) and inOld(i, j - 1) and k == "side" else k; k = "port" if i >= 17 and 0 < j < 3 else k
        if i == RIVER and j not in BRIDGES: continue
        add((i, j), (i + 1, j), k)
# a street that ends nowhere is no street
while True:
    deg = {};
    for e in edges: deg[e["a"]] = deg.get(e["a"], 0) + 1; deg[e["b"]] = deg.get(e["b"], 0) + 1
    keep = [e for e in edges if deg[e["a"]] > 1 and deg[e["b"]] > 1]
    if len(keep) == len(edges): break
    edges = keep
say(len(edges), "streets,", len(deg), "crossings,", round(sum(LineString(e["line"]).length for e in edges) / 1000, 1), "km")

# ---------------------------------------------------------------- the land: a gentle hill in the north-west, flat at the harbour, level crossings
def hills(P):
    x, y = P[..., 0], P[..., 1]; h = 3.2 + 15 * np.exp(-(((x + 700) / 620) ** 2) - ((y - 620) / 430) ** 2) + 9 * np.exp(-(((x - 1080) / 330) ** 2) - ((y - 560) / 330) ** 2) + 4.5 * np.exp(-(((x + 1000) / 240) ** 2) - ((y + 170) / 230) ** 2) + 1.4 * waves(P, 5, 420); s = np.clip((y + 800) / 420, 0, 1); return 2.4 + (h - 2.4) * s * s * (3 - 2 * s)
STEP = 8.0; lo = np.array([-1720.0, -1400.0]); hi = np.array([1720.0, 1240.0]); gw, gh = ((hi - lo) / STEP).astype(int) + 1; gx, gy = np.meshgrid(lo[0] + np.arange(gw) * STEP, lo[1] + np.arange(gh) * STEP); T = hills(np.stack([gx, gy], -1))
for k, p in nodes.items():                                                   # a crossing lies in one plane, nearly level
    d = np.hypot(gx - p[0], gy - p[1]); w = np.clip((46 - d) / 26, 0, 1); w = w * w * (3 - 2 * w); z = hills(p[None])[0]; T = T + (z + (T - z) * .12 - T) * w
T = ndimage.gaussian_filter(T, .7)
def height(P): f = (np.asarray(P, float) - lo) / STEP; return ndimage.map_coordinates(T, [f[..., 1], f[..., 0]], order=1, mode="nearest")

# ---------------------------------------------------------------- blocks: the town without its streets, corners rounded
ground = Polygon(np.concatenate([bend(np.stack([np.linspace(U[0] - 62, U[-1] + 62, 60), np.full(60, V[0] - 7)], 1)), bend(np.stack([np.full(40, U[-1] + 62), np.linspace(V[0] - 7, V[-1] + 58, 40)], 1)), bend(np.stack([np.linspace(U[-1] + 62, U[0] - 62, 60), np.full(60, V[-1] + 58)], 1)), bend(np.stack([np.full(40, U[0] - 62), np.linspace(V[-1] + 58, V[0] - 7, 40)], 1))]))
way = [LineString(e["line"]).buffer(KIND[e["kind"]]["w"], cap_style="square", join_style="mitre") for e in edges]; streets = unary_union(way); rest = ground.difference(streets); blocks = []
for g in (rest.geoms if hasattr(rest, "geoms") else [rest]):
    if g.area < 60: continue
    c = g.representative_point(); best = None
    for i in range(-1, len(U)):
        for j in range(-1, len(V)):
            u = (U[i] + U[i + 1]) / 2 if 0 <= i < len(U) - 1 else (U[0] - 31 if i < 0 else U[-1] + 31); v = (V[j] + V[j + 1]) / 2 if 0 <= j < len(V) - 1 else (V[0] - 4 if j < 0 else V[-1] + 29); p = bend((u, v)); d = 0 if g.contains(Point(p)) else g.distance(Point(p)) + 5
            if best is None or d < best[0]: best = (d, i, j)
    _, i, j = best; q = quarter(i, j) if 0 <= i < len(U) - 1 and 0 <= j < len(V) - 1 else "edge" if j >= 0 else "kai"; r = 2.0 if q == "old" else 5.5; h = g.buffer(-r, join_style="mitre").buffer(r) if q != "edge" else g
    for piece in (h.geoms if hasattr(h, "geoms") else [h]):
        if piece.area > 60: blocks.append(dict(poly=Polygon(piece.exterior), sharp=g, holes=[Polygon(x) for x in piece.interiors], quarter=q, i=i, j=j))
say(len(blocks), "blocks", {q: sum(b["quarter"] == q for b in blocks) for q in sorted({b["quarter"] for b in blocks})})
asphalt = ground.difference(unary_union([b["poly"].difference(unary_union(b["holes"])) if b["holes"] else b["poly"] for b in blocks]))

# ---------------------------------------------------------------- streets as strips between two crossings, and the crossings themselves
def cut(L, a, b): return shapely.ops.substring(L, a, b)
strips = []
for e in edges:
    L = LineString(e["line"]); w = KIND[e["kind"]]["w"]; ends = []
    for end, back in ((e["a"], False), (e["b"], True)):
        reach = 0; d0 = L.interpolate(0 if not back else L.length); p1 = L.interpolate(12 if not back else L.length - 12); h = np.array([p1.x - d0.x, p1.y - d0.y]); h /= np.hypot(*h)
        for o in edges:
            if o is e or end not in (o["a"], o["b"]): continue
            q = o["line"] if o["a"] == end else o["line"][::-1]; g = q[2] - q[0]; g = g / np.hypot(*g); s = abs(h[0] * g[1] - h[1] * g[0])
            if s > .35: reach = max(reach, KIND[o["kind"]]["w"] / s + w * abs(h @ g) / s + (2.2 if "old" in (e["kind"], o["kind"]) else 5.7))
        ends.append(max(reach, 1.0))
    if sum(ends) > L.length - 6: k = (L.length - 6) / sum(ends); ends = [q * k for q in ends]
    e["cut"] = ends; e["len"] = L.length; e["L"] = L; S = cut(L, ends[0], L.length - ends[1]); n = max(2, int(np.ceil(S.length / 4))); e["strip"] = np.array([S.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n + 1)]); strips.append(S.buffer(w + .05, cap_style="flat", join_style="mitre"))
left = asphalt.difference(unary_union(strips)).buffer(-.02).buffer(.02); crossings = [g for g in (left.geoms if hasattr(left, "geoms") else [left]) if g.area > 12]
say(len(crossings), "crossings of", round(sum(c.area for c in crossings) / 1e4, 2), "ha")

# ---------------------------------------------------------------- the stage: a way through the town that uses no street twice
links = {}
for k, e in enumerate(edges): links.setdefault(e["a"], []).append((e["b"], k)); links.setdefault(e["b"], []).append((e["a"], k))
import heapq
def path(a, b, used, last):
    """Cheapest way from a to b over streets that are still free; corners cost a little, and narrow streets less than one would think."""
    Q = [(0, 0, a, last, [])]; seen = {}; n = 0
    while Q:
        c, _, p, h, w = heapq.heappop(Q)
        if p == b and w: return w
        if seen.get((p, h), 1e9) <= c: continue
        seen[(p, h)] = c
        for q, k in links[p]:
            if k in used or k in w: continue
            d = (np.sign(q[0] - p[0]), np.sign(q[1] - p[1])); n += 1
            if h and d == (-h[0], -h[1]): continue
            heapq.heappush(Q, (c + edges[k]["len"] * dict(avenue=.95, main=.95, side=1, old=.9, quay=.8, port=.9)[edges[k]["kind"]] + (0 if d == h else 55) + 200 * sum(k2 in used for _, k2 in links[q]) / 3, n, q, d, w + [k]))
    return None
VIA = [(15, 4), (16, 4), (19, 4), (19, 2), (21, 2), (21, 1), (19, 1), (16, 0), (15, 0), (12, 0), (8, 0), (4, 0), (4, 2), (1, 2), (1, 4), (3, 4), (3, 6), (2, 7), (5, 7), (6, 9), (3, 9), (3, 12), (9, 12), (15, 12), (16, 12), (19, 12), (19, 9), (16, 9), (12, 9), (12, 8), (15, 8), (15, 6), (8, 6), (8, 7), (11, 7), (11, 2), (6, 2), (6, 4), (8, 4)]
start = (8, 4); used, trail, at, last = set(), [], start, None
for g in VIA:
    w = path(at, g, used, last)
    if not w: say("no way from", at, "to", g); continue
    for k in w: e = edges[k]; q = e["b"] if e["a"] == at else e["a"]; last = (np.sign(q[0] - at[0]), np.sign(q[1] - at[1])); trail.append((k, e["a"] == at)); used.add(k); at = q
assert at == start, at
from design import join, length
parts = []; M = len(trail); inn = lambda q: LineString(edges[q[0]]["line"] if q[1] else edges[q[0]]["line"][::-1])
def ends_of(q): c = edges[q[0]]["cut"]; return c if q[1] else c[::-1]
for i, q in enumerate(trail):                                                # along a street, then over the crossing in one smooth bend that begins and ends where the street does
    o = trail[(i + 1) % M]; A, B = inn(q), inn(o); a0, a1 = ends_of(q); b0, _ = ends_of(o); body = cut(A, a0, A.length - a1); parts.append(np.array(body.coords)); p0, p1 = A.interpolate(A.length - a1), B.interpolate(b0); h0, h1 = A.interpolate(A.length - a1 - 1), B.interpolate(b0 + 1); J = join((p0.x, p0.y, np.arctan2(p0.x - h0.x, p0.y - h0.y)), (p1.x, p1.y, np.arctan2(h1.x - p1.x, h1.y - p1.y)), 1.25, 60); parts.append(J[1:-1])
Q = np.vstack(parts); keep = np.r_[True, length(Q) > .05]; Q, total = resample(np.vstack([Q[keep], Q[:1]]), .5); Q = Q[:-1]; Q = np.stack([ndimage.gaussian_filter1d(Q[:, c], 7, mode="wrap") for c in (0, 1)], 1)
# the ring begins in the middle of a straight street and is a whole number of cells long
s0 = int(110 / .5); Q = np.roll(Q, -s0, 0); L0 = np.hypot(*np.diff(np.vstack([Q, Q[:1]]), axis=0).T).sum(); cells = int(round(L0 / CELL)); N = int(round(L0 / 3.0)); R, _ = resample(np.vstack([Q, Q[:1]]), n=N); R = R[:-1]; hh = L0 / N
near = shapely.STRtree([edges[k]["L"] for k in sorted(used)]); order = sorted(used); which = np.array([order[near.nearest(Point(p))] for p in R]); half = np.array([KIND[edges[k]["kind"]]["w"] for k in which]); bay = np.array([KIND[edges[k]["kind"]]["park"] for k in which])
_, kk = bends(R, hh, True); ld = line(R, hh, True, wide=np.maximum(half - bay - 1.7, .8)); z = height(R); z = np.array([z[i] for i in range(N)])
corners = int(((np.abs(kk) > 1 / 25) & (np.roll(np.abs(kk), 1) <= 1 / 25)).sum()); v = np.minimum(np.sqrt(6.1 / np.maximum(np.abs(kk), 1e-5)), 33.6)
for _ in range(3):
    for i in range(N): v[i] = min(v[i], np.sqrt(v[i - 1] ** 2 + 2 * 3.6 * hh))
    for i in range(N - 1, -1, -1): v[i] = min(v[i], np.sqrt(v[(i + 1) % N] ** 2 + 2 * 6.0 * hh))
say(f"stage {L0 / 1000:.2f} km over {len(trail)} streets, {corners} corners, tightest {1 / np.abs(kk).max():.1f} m, about {np.sum(hh / v) / 60:.1f} minutes for the computer, {L0 / 44 / 60:.1f} at 158 km/h")

# ---------------------------------------------------------------- houses: lots along the sides of a block, every one a wall towards its street
lines = shapely.STRtree([e["L"] for e in edges]); unit = lambda v: v / np.maximum(np.hypot(v[..., 0], v[..., 1])[..., None], 1e-9)
def beside(p): k = int(lines.nearest(Point(p))); return edges[k], edges[k]["L"].distance(Point(p))
STYLES = dict(stone=0, brick=1, glass=2, concrete=3, plaster=4, wood=5, shed=6, factory=7); ROOFS = dict(flat=0, pitched=1, saw=2, tower=3)
houses, walls, things = [], [], []                                            # house: 4 corners from the left of its street front clockwise seen from the street..., numbers; wall: x0 y0 x1 y1 height; thing: type, variant, x, y, heading, number
def thing(kind, x, y, yaw=0.0, variant=0, number=0.0): things.append((kind, variant, x, y, yaw, number))
def sides(poly):
    """Sides of a block between its corners, counter-clockwise: (points, direction)."""
    c = np.array(shapely.geometry.polygon.orient(poly.simplify(.8), 1).exterior.coords)[:-1]; d = np.roll(c, -1, 0) - c; h = np.arctan2(d[:, 1], d[:, 0]); turn = np.abs((h - np.roll(h, 1) + np.pi) % (2 * np.pi) - np.pi); k = np.nonzero(turn > .42)[0]
    if len(k) < 3: return []
    s = [np.concatenate([c[a:b + 1] if b > a else np.concatenate([c[a:], c[:b + 1]])]) for a, b in zip(k, np.roll(k, -1))]; long_ = [q for q in s if LineString(q).length > 13]      # small steps, where a street gets wider, are no sides
    return long_ if len(long_) > 2 else s
def offset(P, w):
    d = np.diff(P, axis=0); n = unit(np.stack([-d[:, 1], d[:, 0]], 1)); m = unit(np.concatenate([n[:1], n[:-1] + n[1:], n[-1:]])); return P + m * w
def meet(p, d, q, e): k = d[0] * e[1] - d[1] * e[0]; return (p + q) / 2 if abs(k) < .05 else p + d * (((q - p)[0] * e[1] - (q - p)[1] * e[0]) / k)
RULES = dict(centre=dict(depth=(14, 18), lot=(15, 30), floors=(5, 10), style=("stone", "brick", "glass", "concrete", "stone"), roof="flat", shop=.9), homes=dict(depth=(11, 13), lot=(13, 24), floors=(3, 6), style=("plaster", "brick", "concrete", "plaster", "stone"), roof="flat", shop=.35),
             old=dict(depth=(8.5, 10.5), lot=(6.5, 12), floors=(2, 4), style=("wood", "plaster", "plaster", "brick"), roof="pitched", shop=.5), works=dict(depth=(16, 22), lot=(26, 48), floors=(2, 3), style=("factory", "brick"), roof="saw", shop=0), port=dict(depth=(24, 30), lot=(34, 58), floors=(1, 1), style=("shed",), roof="flat", shop=0),
             kai=dict(depth=(14, 18), lot=(30, 60), floors=(1, 2), style=("shed", "brick"), roof="pitched", shop=.3))
towers = 0
for n_, b in enumerate(blocks):
    q = b["quarter"]; S_ = sides(b["sharp"]); walkway = np.full(len(np.array(b["poly"].exterior.coords)), 3.0); C = np.array(b["poly"].exterior.coords)
    for k, p in enumerate(C): e, _ = beside(p); walkway[k] = KIND[e["kind"]]["walk"]
    b["walk"] = walkway; b["shops"] = 0
    if q in ("square", "market", "park", "green", "river", "edge", "kai") or len(S_) < 3: continue
    if q == "villas": r = dict(depth=(9, 11), lot=(17, 25), floors=(2, 2), style=("wood", "plaster"), roof="pitched", shop=0)
    else: r = RULES[q]
    F, st, W = [], [], []
    for P in S_: mid = P[len(P) // 2] if len(P) > 2 else P.mean(0); e, _ = beside(mid); st.append(e); W.append(KIND[e["kind"]]["walk"] + (4.5 if q == "villas" else 0)); F.append(offset(P, W[-1]))
    m = len(F); K = [meet(F[i - 1][-1], unit(F[i - 1][-1] - F[i - 1][-2]), F[i][0], unit(F[i][1] - F[i][0])) for i in range(m)]; depth = rng.uniform(*r["depth"]); big = min(LineString(np.vstack([K[i], K[(i + 1) % m]])).length for i in range(m)); depth = min(depth, big * .42)
    if big < 14: continue
    for i in range(m):
        A, B = K[i], K[(i + 1) % m]; L = np.vstack([A, F[i][1:-1], B]); G = LineString(L); total_ = G.length; to = total_ - (0 if q == "villas" else depth); t = 0 if q != "villas" else 6; first = True; e = st[i]; grand = e["kind"] in ("avenue", "main"); quay = e["kind"] == "quay"
        while t < to - 5:
            w = rng.uniform(*r["lot"]) * (1.15 if grand else 1); left_ = to - t
            if left_ - w < r["lot"][0] * .75: w = left_ if left_ < w * 1.45 else left_ / 2
            p0, p1 = np.array(G.interpolate(t).coords[0]), np.array(G.interpolate(t + (w if q != "villas" else w * rng.uniform(.55, .7))).coords[0]); d = unit(p1 - p0); nn = np.array([-d[1], d[0]]); u = rng.random(); gap = False
            if q == "homes" and u < .05 or q == "old" and u < .03 or q == "works" and u < .22 or q == "port" and u < .30: gap = True   # a yard, a place to park, containers
            if not gap:
                fl = int(rng.integers(r["floors"][0], r["floors"][1] + 1)); style = r["style"][rng.integers(len(r["style"]))]; roof = r["roof"]; fh = dict(stone=3.7, brick=3.4, glass=3.6, concrete=3.1, plaster=3.1, wood=2.8, shed=9.5, factory=4.4)[style]; dd = depth * (rng.uniform(.9, 1.0) if q != "villas" else 1)
                if q == "centre" and grand and rng.random() < .16 and w > 17: fl = int(rng.integers(14, 27)); style = "glass" if rng.random() < .7 else "concrete"; roof = "tower"; towers += 1
                elif q == "homes" and grand: fl += 1
                if q in ("homes", "centre") and roof == "flat" and rng.random() < (.4 if q == "homes" else .15) and fl < 7: roof = "pitched"
                if style == "factory": roof = "saw"
                elif q == "works": roof = "flat"
                shop = 15 if rng.random() < (1 if grand and q != "works" else r["shop"]) and q not in ("villas", "port", "works") else 0; c = [p0, p1, p1 + nn * dd, p0 + nn * dd]; street = 1 | (8 if first and q != "villas" else 0) | (15 if q == "villas" else 0)
                houses.append((*np.concatenate(c), STYLES[style], fl, fh, ROOFS[roof], int(rng.integers(0, 4096)), street, shop & street, KINDS.index(e["kind"]), ["centre", "homes", "old", "villas", "works", "port", "kai"].index(q))); b["shops"] += shop > 0
            elif q == "port":
                for a_ in range(int(w // 7)):
                    for b_ in range(3):
                        if rng.random() < .7: pp = p0 + d * (4 + a_ * 6.6) + nn * (5 + b_ * 8.5); thing("container", *pp, np.arctan2(nn[0], nn[1]), int(rng.integers(0, 6)), int(rng.integers(1, 4)))
            elif rng.random() < .6:
                for a_ in range(int(w // 2.8)): pp = p0 + d * (1.6 + a_ * 2.8) + nn * 5; thing("car", *pp, np.arctan2(nn[0], nn[1]) + rng.normal(0, .03), int(rng.integers(0, 4)), int(rng.integers(0, 10)))
            first = False; t += w
free_ = asphalt.buffer(-.25); shapely.prepare(free_); bad = [free_.intersects(Polygon(np.array(h[:8]).reshape(4, 2))) for h in houses]; houses = [h for h, x_ in zip(houses, bad) if not x_]; say(sum(bad), "houses stood in a street")
# the yards of the harbour are full of containers, those of the works of vans and some more of them
stand_ = shapely.STRtree([Polygon(np.array(h[:8]).reshape(4, 2)).buffer(4.5) for h in houses])
for b in blocks:
    if b["quarter"] not in ("port", "works"): continue
    S_ = sides(b["sharp"]); yard = b["poly"].buffer(-9.0)
    if yard.is_empty or len(S_) < 3: continue
    P = max(S_, key=lambda q: LineString(q).length); d = unit(P[-1] - P[0]); nn = np.array([-d[1], d[0]]); c = np.array(b["poly"].centroid.coords[0]); port_ = b["quarter"] == "port"
    for v_ in range(-60, 61):
        if v_ % 7 in (5, 6): continue                                         # lanes between the rows
        for u_ in range(-22, 23):
            if u_ % 4 == 3: continue
            p = c + d * (u_ * 6.5) + nn * (v_ * 2.9)
            if rng.random() > (.80 if port_ else .30) or not yard.contains(Point(p).buffer(3.2)) or len(stand_.query(Point(p), predicate="intersects")): continue
            if port_ or rng.random() < .4: thing("container", *p, np.arctan2(d[0], d[1]), int(rng.integers(0, 6)), int(rng.choice([1, 1, 2, 2, 3, 3, 4] if port_ else [1, 1, 2])))
            elif v_ % 2: thing("car", *p, np.arctan2(d[0], d[1]) + (np.pi if rng.random() < .3 else 0), 3 if rng.random() < .6 else int(rng.integers(0, 3)), int(rng.integers(0, 10)))
houses = np.array(houses, float); say(len(houses), "houses,", towers, "of them towers")

# ---------------------------------------------------------------- things in the streets
onroute = set(used); zebra = []
arms = {}
for k, e in enumerate(edges): arms.setdefault(e["a"], []).append((k, 0)); arms.setdefault(e["b"], []).append((k, 1))
grand = lambda e: e["kind"] in ("avenue", "main")
signals = {n for n, a in arms.items() if len(a) >= 3 and sum(grand(edges[k]) for k, _ in a) >= 2 and any(edges[k]["kind"] != "old" for k, _ in a)}
def on(e, t, d):
    """Place beside a street: t metres from its beginning, d to the right of its middle; and its heading there."""
    a, b = np.array(e["L"].interpolate(max(t - .5, 0)).coords[0]), np.array(e["L"].interpolate(min(t + .5, e["len"])).coords[0]); h = np.arctan2(*(b - a)); return (a + b) / 2 + d * np.array([np.cos(h), -np.sin(h)]), h
BRIDGE = lambda e: e["a"][0] == RIVER and e["b"][0] == RIVER + 1
for k, e in enumerate(edges):
    Kd = KIND[e["kind"]]; w, c0, c1, ln = Kd["w"], *e["cut"], e["len"]; run = ln - c0 - c1; gap, lk = Kd["lamp"]; both = e["kind"] in ("avenue", "main", "port"); quarters = [b["quarter"] for b in blocks if b["poly"].distance(e["L"]) < 14]; bridge = BRIDGE(e); green = any(q in ("park", "green", "villas") for q in quarters); shopping = "centre" in quarters or grand(e); m = max(1, int(round(run / gap))); step_ = run / m; e["flags"] = (1 if k in onroute else 0) | (2 if e["kind"] == "avenue" else 0) | (4 if bridge else 0) | (8 if e["a"] in signals else 0) | (16 if e["b"] in signals else 0)
    for a_ in range(m + 1):
        t = c0 + a_ * step_
        for sd in ((-1, 1) if both else ((1,) if a_ % 2 else (-1,))): p, h = on(e, t, sd * (w + .6)); thing("lamp", *p, h - sd * np.pi / 2, lk)
    if bridge:
        for sd in (-1, 1):
            for t in np.arange(c0 + 1, ln - c1 - 1, 24.0): p, h = on(e, t, sd * (w + Kd["walk"] - .3)); q_, _ = on(e, min(t + 24, ln - c1), sd * (w + Kd["walk"] - .3)); walls.append((*p, *q_, 1.05, 1))
        continue
    trees = e["kind"] == "avenue" or (e["kind"] in ("main", "side") and (green or rng.random() < .22)) or (e["kind"] == "quay" and rng.random() < .5)
    if trees:
        for a_ in range(m):
            for sd in (-1, 1):
                for f_ in ((.33, .67) if step_ > 22 else (.5,)):
                    p, h = on(e, c0 + (a_ + f_) * step_, sd * (w + 1.55));
                    if rng.random() < .93: thing("tree", *p, rng.uniform(0, 6.28), int(rng.integers(0, 6)), rng.uniform(.62, 1.0))
    if Kd["park"]:
        share = .30 if k in onroute else rng.uniform(.5, .85)
        for sd in (-1, 1):
            t = c0 + 7 + 2.7
            while t < ln - c1 - 9:
                if rng.random() < share: p, h = on(e, t + rng.normal(0, .15), sd * (w - Kd["park"] / 2 + rng.normal(0, .04))); thing("car", *p, h + (0 if sd > 0 else np.pi) + rng.normal(0, .012), int(rng.integers(0, 4)), int(rng.integers(0, 10)))
                t += 5.6
    for sd in (-1, 1):                                                       # small things on the pavement
        t = c0 + rng.uniform(5, 14)
        while t < ln - c1 - 4:
            r_ = rng.random(); d_ = sd * (w + .7); p, h = on(e, t, d_); face = h + (np.pi / 2 if sd < 0 else -np.pi / 2)
            if r_ < .22: thing("bin", *p, face)
            elif r_ < .34: thing("hydrant", *p, face)
            elif r_ < .46: thing("box", *on(e, t, sd * (w + Kd["walk"] - .35))[0], face, int(rng.integers(0, 3)))
            elif r_ < .60 and (green or shopping or e["kind"] == "quay"): thing("bench", *on(e, t, sd * (w + min(1.5, Kd["walk"] - 1)))[0], face)
            elif r_ < .72 and shopping: thing("planter", *on(e, t, sd * (w + .9))[0], face, int(rng.integers(0, 2)))
            elif r_ < .80: thing("mail", *p, face)
            elif r_ < .92 and e["kind"] in ("main", "side"): thing("sign", *p, h + (0 if sd < 0 else np.pi), 6)
            elif e["kind"] in ("old", "main", "avenue"): thing("bikes", *on(e, t, sd * (w + 1.1))[0], face)
            t += rng.uniform(9, 24)
    if grand(e) and run > 60 and rng.random() < .42:
        for sd in (-1, 1): p, h = on(e, c0 + run * (.35 if sd > 0 else .65), sd * (w + Kd["walk"] - 1.3)); thing("shelter", *p, h + (np.pi / 2 if sd < 0 else -np.pi / 2), 0, int(rng.integers(0, 12)))
    if grand(e) and rng.random() < .35: p, h = on(e, c0 + run * rng.uniform(.3, .7), (w + 1.6) * rng.choice([-1, 1])); thing("column", *p, 0, 0, int(rng.integers(0, 12)))
    if e["kind"] == "old" and rng.random() < .55:
        for t in np.arange(c0 + 6, ln - c1 - 4, 11.0): p, h = on(e, t, 0); thing("string", *p, h, 0, w + Kd["walk"])
    if e["kind"] == "avenue" and run > 90: p, h = on(e, c0 + run * .5, 0); thing("gantry", *p, h if rng.random() < .5 else h + np.pi, int(rng.integers(0, 6)), w + 1.0)
    # what the end of a street needs: lights or signs, its name
    for end in (0, 1):
        node = e["b"] if end else e["a"]; t = ln - c1 if end else c0; back = 0 if end else np.pi; side = 1 if end else -1
        if node in signals: p, h = on(e, t - 1.0 if end else t + 1.0, side * (w + .5)); thing("signal", *p, h + back + np.pi, 1 if grand(e) and w > 6 else 0, (abs(e["b"][0] - e["a"][0]) > 0) * 1.0 + 2 * ((node[0] * 7 + node[1] * 3) % 5))
        elif grand(e): p, h = on(e, t - 1.2 if end else t + 1.2, side * (w + .5)); thing("sign", *p, h + back + np.pi, 3)
        elif any(grand(edges[o]) for o, _ in arms[node]): p, h = on(e, t - 1.2 if end else t + 1.2, side * (w + .5)); thing("sign", *p, h + back + np.pi, int(rng.choice([1, 2])))
        if end == 0 or rng.random() < .4: p, h = on(e, t - .4 if end else t + .4, -side * (w + .5)); thing("name", *p, h, 0, k)
        if grand(e) and rng.random() < .5: p, h = on(e, t - 16 if end else t + 16, -side * (w + .5)); thing("sign", *p, h + back, 0 if Kd["limit"] == 50 else 7)
# squares, parks, the river, the harbour front
for b in blocks:
    q, P_ = b["quarter"], b["poly"]; x0, y0, x1, y1 = P_.bounds; c = P_.centroid
    if q in ("square", "market"):
        thing("fountain" if q == "square" else "statue", c.x, c.y); inner_ = P_.buffer(-7)
        for _ in range(90 if q == "square" else 34):
            p = np.array([rng.uniform(x0, x1), rng.uniform(y0, y1)])
            if inner_.contains(Point(p)) and np.hypot(p[0] - c.x, p[1] - c.y) > 13: thing(rng.choice(["table", "table", "stall", "bench", "planter", "flag"] if q == "market" else ["table", "bench", "planter", "flag", "bin", "lamp"]), *p, rng.uniform(0, 6.28), 2, 0)
        ring_ = np.array(P_.buffer(-3).exterior.segmentize(9).coords)[:-1]; [thing("tree", *p, rng.uniform(0, 6), int(rng.integers(0, 6)), rng.uniform(.7, 1)) for p in ring_[::1]]
        if q == "square": thing("clock", c.x + 34, c.y - 4); thing("wheel", x0 + (x1 - x0) * .76, c.y + 10) if False else None
    elif q in ("park", "green"):
        inner_ = P_.buffer(-5)
        for _ in range(int(P_.area / (95 if q == "park" else 70))):
            p = np.array([rng.uniform(x0, x1), rng.uniform(y0, y1)])
            if inner_.contains(Point(p)) and abs(np.sin(p[0] / 37 + np.sin(p[1] / 53) * 1.3)) > .22: thing("tree", *p, rng.uniform(0, 6.28), int(rng.integers(0, 6)), rng.uniform(.75, 1.25))
        for t in np.arange(0, P_.exterior.length, 16): p = P_.buffer(-4.2).exterior.interpolate(t); thing("bench" if rng.random() < .6 else "lamp", p.x, p.y, rng.uniform(0, 6.28), 2)
        if q == "park": thing("wheel", c.x + 60, c.y - 40); thing("pond", c.x - 70, c.y + 60)
    elif q == "river":
        bank = P_.buffer(-5.2); C_ = np.array(bank.exterior.segmentize(6).coords); [walls.append((*p, *r_, .95, 2)) for p, r_ in zip(C_[:-1], C_[1:])]
        for p in C_[::4]: thing("lamp", *p, 0, 2)
        for _ in range(3): p = bank.buffer(-9).representative_point(); y_ = rng.uniform(y0 + 25, y1 - 25); thing("boat", p.x + rng.uniform(-14, 14), y_, rng.normal(0, .2), int(rng.integers(0, 3)))
    elif q == "villas":
        C_ = np.array(P_.buffer(-3.4).exterior.segmentize(3).coords); [walls.append((*p, *r_, 1.1, 3)) for p, r_ in zip(C_[:-1], C_[1:]) if rng.random() < .82]
        for _ in range(int(P_.area / 210)):
            p = np.array([rng.uniform(x0, x1), rng.uniform(y0, y1)])
            if P_.buffer(-6).contains(Point(p)): thing("tree", *p, rng.uniform(0, 6.28), int(rng.integers(0, 6)), rng.uniform(.5, 1.0))
# the quay wall, bollards, cranes, moored ships
sea = bend(np.stack([np.linspace(U[0] - 62, U[-1] + 62, 240), np.full(240, V[0] - 5.2 - KIND["quay"]["w"] - 4.4)], 1)); [walls.append((*p, *r_, .75, 4)) for p, r_ in zip(sea[:-1], sea[1:])]
for i_, p in enumerate(sea[::3]): thing("bollard", *p, 0, 1)
for u_ in (700, 830, 980, 1130, 1280): p = bend((u_, V[0] - 13)); thing("crane", *p, 0, int(rng.integers(0, 2)))
for u_ in np.arange(-1250, 1300, 118): p = bend((u_ + rng.uniform(-20, 20), V[0] - 27 - (12 if u_ > 600 else 0))); thing("ship" if u_ > 600 else "boat", *p, np.pi / 2 + rng.normal(0, .04), int(rng.integers(0, 3)))
# houses must not stand in things and the other way round
H4 = [Polygon(h[:8].reshape(4, 2)).buffer(.2) for h in houses]; tree_ = shapely.STRtree(H4); keep_ = []
for t in things:
    if t[0] in ("string", "gantry", "ship", "boat", "crane", "container"): keep_.append(t); continue
    r_ = dict(car=1.1, shelter=.9, tree=.5).get(t[0], .15); keep_.append(t) if not len(tree_.query(Point(t[2], t[3]).buffer(r_), predicate="intersects")) else None
things = [t for t in keep_ if t[0] not in ("container", "table", "stall", "bench", "planter", "bikes", "box") or not free_.intersects(Point(t[2], t[3]).buffer(3.4 if t[0] == "container" else .5))]
walls = [w for w in walls if not free_.intersects(LineString([w[:2], w[2:4]]))]
# ---- the stage: streets that do not belong to it are closed, arrows stand outside of its corners
stage_things = []
for i, q in enumerate(trail):
    o = trail[(i + 1) % M]; e, f = edges[q[0]], edges[o[0]]; node = e["b"] if q[1] else e["a"]; A, B = inn(q), inn(o); a1 = ends_of(q)[1]; p = np.array(A.interpolate(A.length).coords[0]); h0 = np.array(A.interpolate(A.length - a1).coords[0]); d = unit(p - h0); g_ = np.array(B.interpolate(8).coords[0]) - p; g_ = unit(g_); turn = d[0] * g_[1] - d[1] * g_[0]
    for k, end in arms[node]:
        if k in onroute: continue
        x_ = edges[k]; w = KIND[x_["kind"]]["w"]; t = x_["len"] - x_["cut"][1] - .8 if end else x_["cut"][0] + .8; m = int(np.ceil(2 * w / 2.05))
        for a_ in range(m): pp, h = on(x_, t, -w + (a_ + .5) * 2 * w / m); stage_things.append(("barrier", int(a_ % 2), *pp, h + (np.pi if not end else 0) + np.pi, 0))
    if abs(turn) > .5:
        out_ = p + d * (max(KIND[edges[k]["kind"]]["w"] for k, _ in arms[node]) + 1.1); s_ = np.array([d[1], -d[0]]); [stage_things.append(("chevron", 0 if turn > 0 else 1, *(out_ + s_ * x_), np.arctan2(-d[0], -d[1]), 0)) for x_ in (-3.2, -1.1, 1.1, 3.2)]
for s_, v_ in ((13.0, 0), (cells * CELL - 104, 1)):                            # the gates over start and finish
    i_ = int(round(s_ / (cells * CELL) * N)) % N; a_, b_ = R[(i_ - 2) % N], R[(i_ + 2) % N]; stage_things.append(("arch", v_, *R[i_], np.arctan2(*(b_ - a_)) + np.pi, half[i_] + .9))
seen_ = set(); stage_things = [t for t in stage_things if (key := (t[0], round(t[2]), round(t[3]))) not in seen_ and not seen_.add(key)]
TYPES = ["lamp", "signal", "sign", "name", "bin", "hydrant", "box", "bench", "planter", "mail", "bikes", "shelter", "column", "string", "gantry", "tree", "car", "container", "fountain", "statue", "table", "stall", "flag", "clock", "wheel", "pond", "boat", "ship", "crane", "bollard", "barrier", "chevron", "arch"]
say(len(things), "things,", len(stage_things), "for the stage,", len(walls), "low walls", {k: sum(t[0] == k for t in things) for k in TYPES if any(t[0] == k for t in things)})

# ---------------------------------------------------------------- distance to the kerb on a grid of one metre: > 0 on the pavement
x0, y0, x1, y1 = ground.bounds; KX, KY = np.floor(x0) - 4, np.floor(y0) - 4; kw, kh = int(np.ceil(x1 - KX)) + 4, int(np.ceil(y1 - KY)) + 4; kerb = np.full((kh, kw), -3.0); zone = np.zeros((kh, kw), "u1")
Z = dict(centre=1, homes=2, old=3, villas=4, works=5, port=6, square=7, market=8, park=9, green=10, river=11, kai=12, edge=13)
for b in blocks:
    p = b["poly"].difference(unary_union(b["holes"])) if b["holes"] else b["poly"]; a0, b0, a1, b1 = p.bounds; i0, i1, j0, j1 = max(int(a0 - KX) - 4, 0), min(int(a1 - KX) + 5, kw), max(int(b0 - KY) - 4, 0), min(int(b1 - KY) + 5, kh); xx, yy = np.meshgrid(KX + np.arange(i0, i1), KY + np.arange(j0, j1)); shapely.prepare(p); hit = shapely.contains_xy(p, xx, yy); band = p.boundary.buffer(3.3); shapely.prepare(band); by = shapely.contains_xy(band, xx, yy); d = np.full(xx.shape, 3.0); d[by] = np.minimum(shapely.distance(p.boundary, shapely.points(xx[by], yy[by])), 3); v = np.where(hit, d, -d); kerb[j0:j1, i0:i1] = np.maximum(kerb[j0:j1, i0:i1], v); zone[j0:j1, i0:i1] = np.where(hit, Z[b["quarter"]], zone[j0:j1, i0:i1])
cob = unary_union([LineString(e["line"]).buffer(KIND[e["kind"]]["w"] + .2) for e in edges if e["kind"] in ("old", "quay")]); shapely.prepare(cob); xx, yy = np.meshgrid(KX + np.arange(kw), KY + np.arange(kh)); zone = np.where((zone == 0) & shapely.contains_xy(cob, xx, yy), 14, zone).astype("u1")      # 14 = setts instead of tarmac
for b in blocks:                                                              # 15 = water: behind the wall of the river and beyond the quay
    if b["quarter"] == "river": w_ = b["poly"].buffer(-5.4); shapely.prepare(w_); zone[(zone == Z["river"]) & shapely.contains_xy(w_, xx, yy)] = 15
wet_ = Polygon(np.vstack([sea + [0, -.5], [[sea[-1][0] + 60, sea[-1][1] - 400], [sea[0][0] - 60, sea[0][1] - 400]]])); shapely.prepare(wet_); zone[shapely.contains_xy(wet_, xx, yy)] = 15
say("kerbs on a grid of", kerb.shape)

# ---------------------------------------------------------------- triangles of the crossings and of the tops of the blocks
from scipy.spatial import Delaunay
gv, gi, gfirst, gkind = [], [], [0], []; nv = 0
def mesh(P, tri, kind):
    global nv
    gv.append(P); gi.append(np.asarray(tri, int).reshape(-1, 3) + nv); nv += len(P); gfirst.append(gfirst[-1] + len(tri)); gkind.append(kind)
def fill(poly, step_, kind, holes=()):
    B = np.array(poly.exterior.segmentize(3.2).coords)[:-1]; a0, b0, a1, b1 = poly.bounds; P = B
    for h_ in holes: P = np.vstack([P, np.array(h_.exterior.segmentize(3.2).coords)[:-1]])
    if step_: xx, yy = np.meshgrid(np.arange(a0 + step_ / 2, a1, step_), np.arange(b0 + step_ / 2, b1, step_)); G = np.stack([xx.ravel(), yy.ravel()], 1); inner_ = poly.buffer(-step_ * .35); G = G[shapely.contains_xy(inner_, G[:, 0], G[:, 1])] if not inner_.is_empty else G[:0]; P = np.vstack([P, G])
    t = Delaunay(P).simplices; c = P[t].mean(1); region = poly.buffer(.01) if not holes else poly.buffer(.01).difference(unary_union(holes)); t = t[shapely.contains_xy(region, c[:, 0], c[:, 1])]; q = P[t]; area = (q[:, 1, 0] - q[:, 0, 0]) * (q[:, 2, 1] - q[:, 0, 1]) - (q[:, 1, 1] - q[:, 0, 1]) * (q[:, 2, 0] - q[:, 0, 0]); t = t[np.abs(area) > 1e-3]; area = area[np.abs(area) > 1e-3]; t = np.where((area < 0)[:, None], t[:, [0, 2, 1]], t); mesh(P, t, kind)
for c in crossings: fill(Polygon(c.exterior), 7, 0, [Polygon(h_) for h_ in c.interiors])
for b in blocks:
    p = b["poly"]
    if b["quarter"] == "river": fill(p, 0, Z["river"], [p.buffer(-5.0)])
    else: fill(p, 11, Z[b["quarter"]], b["holes"])
say(nv, "vertices of the ground,", gfirst[-1], "triangles")

# ---------------------------------------------------------------- the file
def flat(list_): f = np.cumsum([0] + [len(a) for a in list_]); return np.vstack(list_).astype("<f4"), f.astype("<u4")
road = []; [road.append(np.array([e["L"].interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, max(5, int(np.ceil(e["len"] / 4)) + 1))])) for e in edges]; road_xy, road_first = flat(road); border, border_first = flat([np.column_stack([np.array(b["poly"].exterior.segmentize(3.2).coords)[:-1]]) for b in blocks]); bwalk = np.concatenate([np.array([KIND[beside(p)[0]["kind"]]["walk"] for p in np.array(b["poly"].exterior.segmentize(3.2).coords)[:-1]]) for b in blocks])
ctrl = spline(np.column_stack([R, height(R)]), True); node_id = {n: i for i, n in enumerate(nodes)}; names = "Storgata Havnegata Kongsveien Bakkegata Møllergata Skippergata Torvgata Kirkegata Jernbanegata Bryggen Fiskergata Parkveien Nordre\\u00a0gate Søndre\\u00a0gate Smiegata Tollbugata Strandgata Verkstedgata Elvegata Lysgata Sjøgata Skolegata Teatergata Hagegata Furuveien Lindeveien Ringveien Slottsgata Repslagergata Seilergata".split()
def street_name(e): i, j = e["a"]; along = e["b"][0] != i; return (j * 5 + 3) % len(names) if along else (i * 7 + 11) % len(names)
arrays = dict(ctrl=ctrl.astype("<f4"), half=np.round(half * 20).astype("u1"), line=np.round(ld * 100).astype("<i2"), road=road_xy, road_first=road_first, street=np.array([[KINDS.index(e["kind"]), e["flags"], node_id[e["a"]], node_id[e["b"]], street_name(e)] for e in edges], "<u2"), cut=np.array([[*e["cut"], e["len"]] for e in edges], "<f4"), node=np.array([nodes[n] for n in nodes], "<f4"),
              border=border, border_first=border_first, border_walk=np.round(bwalk * 20).astype("u1"), block=np.array([Z[b["quarter"]] for b in blocks], "u1"), ground=np.vstack(gv).astype("<f4"), ground_ib=np.vstack(gi).astype("<u4"), ground_first=np.array(gfirst, "<u4"), ground_kind=np.array(gkind, "u1"),
              house=houses[:, :8].astype("<f4"), house_n=np.column_stack([houses[:, 8], houses[:, 9], np.round(houses[:, 10] * 10), houses[:, 11:]]).astype("<u2"), wall=np.array(walls, "<f4"), thing=np.array([(TYPES.index(t[0]), t[1], *t[2:]) for t in things], "<f4"), stage_thing=np.array([(TYPES.index(t[0]), t[1], *t[2:]) for t in stage_things], "<f4"),
              land=np.round((T - T.min()) / .002).astype("<u2"), kerb=np.round(kerb / 3 * 127).astype("i1"), zone=zone, sea=sea.astype("<f4"))
meta = dict(place="havn", length=cells * CELL, land=dict(x0=float(lo[0]), y0=float(lo[1]), step=STEP, w=int(gw), h=int(gh), unit=.002, z0=float(T.min())), kerb=dict(x0=float(KX), y0=float(KY), step=1.0, w=int(kw), h=int(kh), unit=3 / 127, rise=.12), kinds=KINDS, widths=[KIND[k]["w"] for k in KINDS], walks=[KIND[k]["walk"] for k in KINDS], parks=[KIND[k]["park"] for k in KINDS], limits=[KIND[k]["limit"] for k in KINDS], types=TYPES, styles=list(STYLES), roofs=list(ROOFS), zones=Z, names=names, water=.35,
            note="house: x y of four corners, street front first (left end, right end seen from the yard, then the two at the back); house_n: style, floors, height of a floor * 10, roof, lot number, sides on a street (bits 1 front, 2 right, 4 back, 8 left), shops (same bits), kind of street, quarter. thing: type, variant, x, y, heading of its face, number. wall: x0 y0 x1 y1 height kind (1 railing, 2 parapet of the river, 3 fence, 4 quay). kerb: distance to the kerb, > 0 on the pavement")
repo = os.path.join(HERE, "..", "..")
# ---------------------------------------------------------------- trees, shrubs and fallen leaves, in the format of stage/scatter.pack (src/render/scatter.ts); the shapes come from veg.pack
def head(path):
    with open(os.path.join(repo, "public/assets", path), "rb") as f: b = f.read(8); return json.loads(f.read(int.from_bytes(b[4:8], "little")))["meta"]
VAR = ["birch_b", "birch_d", "rowan_a", "birch_a", "rowan_b", "birch_c", "spruce_edge_b", "pine_b", "shrub_a", "shrub_b", "shrub_c", "leaves_a", "leaves_b", "leaves_c", "leaves_d"] + [f"leaf_{k:02d}" for k in range(16)]; CLASS = [("birch", [0, 1, 3, 5]), ("rowan", [2, 4]), ("spruce_edge", [6]), ("pine", [7]), ("shrub", [8, 9, 10]), ("leaf", [11, 12, 13, 14]), ("litter_leaf", list(range(15, 31)))]; class_of = {v: c for c, (_, l) in enumerate(CLASS) for v in l}; old = head("stage/scatter.pack"); tilt = dict(zip(old["variants"], old.get("tilt", [.04] * len(old["variants"]))))
P_ = []; trees_ = [t for t in things if t[0] == "tree"]
for t in trees_:
    x, y = t[2], t[3]; q = zone[int(round(y - KY)), int(round(x - KX))]; v = int(t[1]) % 6
    if q in (Z["park"], Z["green"], Z["villas"]) and rng.random() < .16: v = 6 if rng.random() < .6 else 7
    P_.append((x, y, 0, v, t[5] * (1.0 if v in (1, 2, 4) else .85), t[4]))
    for k in range(9):
        a, r_ = rng.uniform(0, 6.28), 3.4 * np.sqrt(rng.random()); xx_, yy_ = x + r_ * np.cos(a), y + r_ * np.sin(a); P_.append((xx_, yy_, 0, (11 + rng.integers(0, 4)) if k == 0 else 15 + rng.integers(0, 16), rng.uniform(.8, 1.2), rng.uniform(0, 6.28)))
house_tree = shapely.STRtree([Polygon(h[:8].reshape(4, 2)).buffer(.9) for h in houses])
for b in blocks:                                                             # shrubs in parks and gardens, at the foot of the houses there
    if b["quarter"] not in ("park", "green", "villas"): continue
    x0_, y0_, x1_, y1_ = b["poly"].bounds; inner_ = b["poly"].buffer(-4.6)
    for _ in range(int(b["poly"].area / 60)):
        x, y = rng.uniform(x0_, x1_), rng.uniform(y0_, y1_)
        if inner_.contains(Point(x, y)) and not len(house_tree.query(Point(x, y), predicate="intersects")) and abs(np.sin(x / 37 + np.sin(y / 53) * 1.3)) > .2: P_.append((x, y, 0, 8 + rng.integers(0, 3), rng.uniform(.55, 1.0), rng.uniform(0, 6.28)))
A_ = np.array(P_, float); A_[:, 2] = height(A_[:, :2]) + .12 * (kerb[np.clip(np.round(A_[:, 1] - KY).astype(int), 0, kh - 1), np.clip(np.round(A_[:, 0] - KX).astype(int), 0, kw - 1)] > 0); cls_ = np.array([class_of[int(v)] for v in A_[:, 3]]); TILE_ = 64.0; tx_, ty_ = np.floor((A_[:, 0] + 2000) / TILE_).astype(int), np.floor((A_[:, 1] + 2000) / TILE_).astype(int); tile_ = ty_ * 100 + tx_; order_ = np.lexsort((tile_, cls_)); A_, cls_, tile_, tx_, ty_ = A_[order_], cls_[order_], tile_[order_], tx_[order_], ty_[order_]
word = (A_[:, 3].astype("u4") << 24) | (rng.integers(5, 11, len(A_)).astype("u4") << 16) | (rng.integers(5, 11, len(A_)).astype("u4") << 20) | (np.clip(np.round(A_[:, 4] * 100), 1, 255).astype("u4") << 8) | (np.round(A_[:, 5] / (2 * np.pi) * 256).astype("i4") % 256).astype("u4"); inst = np.zeros((len(A_), 4), "<f4"); inst[:, :3] = A_[:, :3]; inst.view("<u4")[:, 3] = word
classes_ = []
for c, (name_, _) in enumerate(CLASS): i_ = np.nonzero(cls_ == c)[0]; f_ = int(i_[0]); t_ = tile_[i_]; classes_.append(dict(name=name_, first=f_, count=len(i_), cell=[int(f_ + k) for k in np.r_[0, np.nonzero(np.diff(t_))[0] + 1, len(i_)]]))
near_ = []
for v in range(len(VAR)):
    m_ = A_[:, 3].astype(int) == v; g_ = np.zeros((70, 70)); np.add.at(g_, (ty_[m_], tx_[m_]), 1); r_ = 6 if v < 11 else 2; near_.append(int(ndimage.convolve(g_, np.ones((2 * r_ + 1, 2 * r_ + 1)), mode="constant").max()))
size = PK.write_pack(os.path.join(repo, "public/assets/maps/havn/scatter.pack"), dict(variants=VAR, tilt=[tilt.get(k, .04) for k in VAR], classes=classes_, big=[], near=near_), dict(inst=inst), gz=True); say(len(A_), f"plants, scatter.pack {size / 1e6:.2f} MB", dict(zip(VAR[:12], near_)))
meta["light"] = head("stage/light.pack")["params"]
size = PK.write_pack(os.path.join(repo, "public/assets/maps/havn/town.pack"), meta, arrays, gz=True); say(f"town.pack {size / 1e6:.2f} MB")
