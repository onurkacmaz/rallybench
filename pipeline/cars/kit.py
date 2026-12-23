"""Curves on the skin, panels between them, glass, lamps and small parts. Needs Blender's Python (bpy) and the scripts of the film (FILM_DIR)."""
import os, sys, math
FILM, WORK = os.environ["FILM_DIR"], os.path.join(os.environ["BUILD_DIR"], "cars"); os.makedirs(os.path.join(WORK, "out"), exist_ok=True); os.makedirs(os.path.join(WORK, "tex"), exist_ok=True); sys.path.insert(1, os.path.join(FILM, "assets")); sys.dont_write_bytecode = True
import bpy; bpy.utils.expose_bundled_modules()
import numpy as np
from mathutils import Matrix, Vector
import rk, car_core as C
from car_core import Planar, Fan, Surface, panel, build, fillet, dense, solid
from forms import rmax, rmin, spos, sstep, arch, curve

SIDE = Planar((0, 0, 0), (0, 1, 0), (0, 0, 1), 1.10, 0.75)
TOP = Planar((0, 0, 0), (1, 0, 0), (0, 1, 0), 1.65, 1.25)
FRONT = Planar((0, 0, 0), (-1, 0, 0), (0, 0, 1), 2.45, 2.55)                      # u = -x
REAR = Planar((0, 0, 0), (1, 0, 0), (0, 0, 1), 2.45, 1.75)
GAP, RAD = 0.0019, 0.0022
MT = {}


def along(d, back, depth, e1=(1, 0, 0)):
    """Planar projection that looks along -d."""
    d = np.asarray(d, float); d = d / np.linalg.norm(d); e1 = np.asarray(e1, float); e1 = e1 - d * e1.dot(d); e1 /= np.linalg.norm(e1); return Planar((0, 0, 0), e1, np.cross(d, e1), back, depth)


def steps(P, h=0.010):
    P = np.asarray(P, float); out = []
    for a, b in zip(P[:-1], P[1:]): n = max(1, int(math.ceil(np.linalg.norm(b - a) / h))); out.append(a + (b - a) * (np.arange(n) / n)[:, None])
    return np.vstack(out + [P[-1:]])


class Skin:
    """Curves on one implicit surface."""

    def __init__(self, F): self.F = F

    def on(self, proj, pts, h=0.010):
        """Polyline in a projection -> dense 3D points."""
        q = Surface(self.F, proj).P(steps(pts, h)); bad = np.isnan(q).any(1)
        if bad.any(): raise ValueError(f"misses the skin near {steps(pts, h)[bad][:3]}")
        return q

    def side(self, pts, h=0.010): return self.on(SIDE, pts, h)
    def top(self, pts, h=0.010): return self.on(TOP, pts, h)
    def front(self, pts, h=0.010): return self.on(FRONT, np.asarray(pts, float) * (-1, 1), h)
    def rear(self, pts, h=0.010): return self.on(REAR, pts, h)

    def near(self, seeds, h=0.010, smooth=True, n=14):
        """Curve through rough 3D seeds, pulled onto the skin."""
        P = np.asarray(seeds, float); P = rk.smooth_path(P, n) if smooth and len(P) > 2 else P; return C.snap_to(self.F, steps(P, h), 10)[0]

    def normal(self, P): return Surface(self.F, SIDE).N(np.atleast_2d(np.asarray(P, float)))


def clean(P, eps=3e-4): return P[np.linalg.norm(P - np.roll(P, 1, 0), axis=1) > eps]


def soften(P, r, ang=25.0, n=6):
    """Small fillets at sharp corners of a dense closed polyline."""
    P = clean(P)
    for _ in range(12):                                                          # take out spikes, where the line turns back on itself
        a, b = P - np.roll(P, 1, 0), np.roll(P, -1, 0) - P; k = (a * b).sum(1) < -0.80 * np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1)
        if not k.any(): break
        P = clean(P[~k])
    if r <= 0: return P
    N = len(P); a = P - np.roll(P, 1, 0); b = np.roll(P, -1, 0) - P; ca = np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1)); idx = [i for i in range(N) if abs(ca[i]) > math.radians(ang)]
    L = np.linalg.norm(b, axis=1); drop = np.zeros(N, bool); ins = {}
    for i in idx:
        t = min(r / math.tan((math.pi - abs(ca[i])) / 2 + 1e-6), 5 * r); ends = []
        for s in (-1, 1):
            d = 0; j = i
            for _ in range(N):
                k = (j + s) % N; l = L[k] if s < 0 else L[j]
                if d + l >= t or (drop[k] and k != i): ends.append(P[j] + (P[k] - P[j]) * min((t - d) / max(l, 1e-9), 0.98)); break
                d += l; j = k; drop[j] = True
        w = np.linspace(0, 1, n + 1)[:, None]; ins[i] = (1 - w) ** 2 * ends[0] + 2 * w * (1 - w) * P[i] + w ** 2 * ends[1]
    out = []
    for i in range(N):
        if i in ins: out.append(ins[i])
        elif not drop[i]: out.append(P[i:i + 1])
    return clean(np.vstack(out))


QUAL = dict(H=0.040, tol=7.0, etol=0.55, hmin=0.0022, lmax=0.045)


def cut(F, proj, loops, off=0.0, gap=GAP, r=RAD, flange=0.012, corner=0.0045, **kw):
    """Panel of the skin inside closed 3D loops (first = outline, others = holes)."""
    uv = [soften(C.orient(proj.uv(np.asarray(l)), i == 0), corner[i] if isinstance(corner, (list, tuple)) else corner) for i, l in enumerate(loops)]
    return panel(Surface(F, proj, off), uv, gap=gap, r=r, flange=flange, **{**QUAL, **kw})


PAINTED = []


def put(name, p, m, both=False, skin=None):
    """Panel -> object(s); both = right side and its mirror image."""
    o = [build(name + ("_R" if both else ""), p.V, p.F, p.N, MT[m])] + ([build(name + "_L", p.V, p.F, p.N, MT[m], mirror=True)] if both else [])
    if m == "paint" if skin is None else skin: PAINTED.extend(o)
    return o


def mesh2(name, V, F, m, both=True, smooth=40, fix=True):
    F = C.fix_flip(V, F) if fix else F; o = [build(name + "_R", V, F, None, MT[m], smooth=smooth)] + ([build(name + "_L", V, F, None, MT[m], mirror=True, smooth=smooth)] if both else []); return o


def implicit(name, F, lo, hi, vox, m, both=False, skin=None, flat=None):
    V, N, Fc = solid(F, lo, hi, vox, 0.0, 4); o = [build(name + ("_R" if both else ""), V, Fc, N, MT[m])] + ([build(name + "_L", V, Fc, N, MT[m], mirror=True)] if both else [])
    if (m == "paint") if skin is None else skin: PAINTED.extend(o)
    return o


def rim_strip(P, N, prof, name, m, both=True):
    """Closed profile [(outwards, up)] swept along a closed 3D loop on the skin: seals and frames."""
    P = np.asarray(P); T = np.roll(P, -1, 0) - np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12; B = np.cross(T, N); c = P.mean(0)
    if ((P - c) * B).sum() < 0: B = -B
    rows = [P + B * a + N * b for a, b in prof]; k, n = len(prof), len(P); V = np.stack(rows, 1).reshape(-1, 3); i = np.arange(n)[:, None]; j = np.arange(k)[None]; i2, j2 = (i + 1) % n, (j + 1) % k
    return mesh2(name, V, np.stack([(i * k + j).ravel(), (i * k + j2).ravel(), (i2 * k + j2).ravel(), (i2 * k + j).ravel()], 1), m, both)


def loop_clean(loop, proj, r):
    """Closed loop resampled evenly with rounded corners, back on 3D through its projection."""
    return dense(soften(C.orient(proj.uv(np.asarray(loop))), r, n=10), 0.008)


def pane(name, F, proj, loop, corner=0.03, m="glass", both=False, off=-0.0030, grow=0.0, seal=0.013, inner=None):
    """Glass pane flush with the skin, rubber around it, black enamel border inside."""
    uv = loop_clean(loop, proj, corner); S = Surface(F, proj, off); p = panel(S, [uv], gap=0.0, r=0.0008, flange=0.0, slab=0.0032, H=0.045, tol=7, etol=0.6, hmin=0.004, lmax=0.06); put(name, p, m, both, skin=True)
    P, N = Surface(F, proj).lift(uv); rim_strip(P, N, rk.rrect(seal, 0.0075, 0.0028, 4, seal * 0.5 - 0.0045, -0.0012), name.replace("GLASS", "SEAL"), "rubber", both)
    rg = p.rings[0]; E = rg.P - rg.N * 0.0036; w = inner or 0.018; V, Fq = C.ribbon([E, E - rg.B * w]); build("FRIT_" + name + "_R", V, Fq, None, MT["frit"]); both and build("FRIT_" + name + "_L", V, Fq, None, MT["frit"], mirror=True); return p


def lamp(name, F, proj, loop, depth=0.075, corner=0.012, both=True, lens="lens", house="lamp_black", slab=0.0030, squeeze=0.80, off=-0.0008):
    """Clear cover flush with the skin in front of a closed housing; returns the cover panel."""
    uv = loop_clean(loop, proj, corner); p = panel(Surface(F, proj, off), [uv], gap=0.0014, r=0.0016, flange=0.0, slab=slab, H=0.020, tol=6, etol=0.5, hmin=0.0025, lmax=0.025); put(name + "_LENS", p, lens, both, skin=False)
    P, N = Surface(F, proj, -0.0055).lift(uv); c = P.mean(0); d = -proj.d if hasattr(proj, "d") else -N.mean(0); rows = [P + (c - P) * (1 - s) + d * t for s, t in ((1.0, 0.0), (0.985, depth * 0.35), (0.93, depth * 0.8), (squeeze, depth), (0.3, depth * 1.04), (0.0, depth * 1.05))]
    V, Fq = C.ribbon(rows); mesh2(name + "_HOUSE", V, Fq, house, both, smooth=35, fix=False); return p


def bowl(name, c, n, R, m="chrome", depth=0.055, ring=0.006, bulb=True, glass=None, both=True):
    """Round reflector with bezel and bulb at c, looking along n."""
    out = []; prof = [(0.008, -depth)] + [(r, -depth + depth * (r / R) ** 2) for r in np.linspace(0.012, R, 14)]
    out.append(rk.lathe(name + "_BOWL", prof, MT[m], 56, smooth=60)); out.append(rk.lathe(name + "_RING", [(R, -0.004), (R, 0.002), (R + ring * 0.4, 0.004), (R + ring, 0.002), (R + ring, -depth * 0.8)], MT["lamp_ring"], 56))
    if bulb: out.append(rk.lathe(name + "_BULB", [(0.0085, -depth), (0.0085, -depth * 0.45), (0.006, -depth * 0.36), (0, -depth * 0.34)], MT["bulb"], 24))
    if glass: out.append(rk.lathe(name + "_DOME", [(R * math.sin(a), R * 0.55 * (math.cos(a) - 0.35)) for a in np.linspace(0, 1.45, 14)], MT[glass], 48, smooth=80))
    M = rk.frame_matrix(tuple(c), tuple(n)); M2 = Matrix.Scale(-1, 4, (1, 0, 0)) @ M
    for o in list(out):
        if both: q = o.copy(); q.data = o.data.copy(); rk.COL.objects.link(q); q.data.transform(M2); q.data.flip_normals()
        o.data.transform(M)
    return out


def tube2(name, pts, r, m, both=True, bend=0.05, seg=16):
    P = np.asarray(pts, float); rk.tube(name + "_R", P, r, MT[m], bend=bend, seg=seg)
    if both: rk.tube(name + "_L", P * (-1, 1, 1), r, MT[m], bend=bend, seg=seg)


def box2(name, size, loc, m, rot=(0, 0, 0), r=0.004, both=True, seg=3):
    rk.box(name + "_R", size, loc, rot, r=r, seg=seg, m=MT[m])
    if both: rk.box(name + "_L", size, (-loc[0], loc[1], loc[2]), (rot[0], -rot[1], -rot[2]), r=r, seg=seg, m=MT[m])


def wing(name, sec, xs, shape=lambda x: (0, 0, 1), m="paint"):
    """Blade across the car: closed section [(y, z)], shape(x) -> dy, dz, scale."""
    rows = []; c = sec.mean(0)
    for x in xs: dy, dz, k = shape(x); rows.append(np.column_stack([np.full(len(sec), x), c + (sec - c) * k + (dy, dz)]))
    n = len(sec); V = np.vstack(rows); F = []; i = np.arange(n); j = (i + 1) % n
    for k in range(len(rows) - 1): F.append(np.stack([i + k * n, j + k * n, j + (k + 1) * n, i + (k + 1) * n], 1))
    F = [tuple(q) for q in np.vstack(F)] + [tuple(range(n))[::-1], tuple(range((len(rows) - 1) * n, len(rows) * n))]; o = rk.mesh(name, V, F, MT[m], smooth=38); vol = sum(Vector(V[f[0]]).dot(Vector(V[f[1]]).cross(Vector(V[f[2]]))) for f in F[:len(F) - 2])
    if vol < 0: o.data.flip_normals()
    if m == "paint": PAINTED.append(o)
    return o


def airfoil(y0, y1, z0, z1, t, camber=0.0, n=26):
    """Closed section from leading edge (y0, z0) to trailing edge (y1, z1)."""
    s = 0.5 * (1 - np.cos(np.linspace(0, math.pi, n))); th = t * 5 * (0.2969 * np.sqrt(s) - 0.126 * s - 0.3516 * s ** 2 + 0.2843 * s ** 3 - 0.1000 * s ** 4) + 0.0012 * s; a, b = np.array([y0, z0]), np.array([y1, z1]); d = b - a; nrm = np.array([d[1], -d[0]]) / np.linalg.norm(d)
    if nrm[1] < 0: nrm = -nrm
    mid = a + d * s[:, None] + nrm * (camber * 4 * s * (1 - s))[:, None]; up = mid + nrm * th[:, None]; lo = mid - nrm * th[:, None]; return np.vstack([up, lo[1:][::-1]])


def plate_x(name, outline, x, t, m, both=True, bev=0.0015):
    """Flat plate in the (y, z) plane at |x|."""
    for s in ((1, -1) if both else (1,)):
        o = rk.plate(name + ("_R" if s > 0 else "_L"), [dense(np.asarray(outline, float), 0.02)], t, bev, MT[m]); o.data.transform(Matrix.Translation((s * x, 0, 0)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); rk.shade(o.data, 40)
        if m == "paint": PAINTED.append(o)


# ================================================================ parts both cars use
def scoop(name, zs, y0, y1, w, h, taper=0.02, m="paint", vox=0.0040, x0=0.0, lip=0.012):
    """Air scoop on a surface zs(x, y): open mouth at y0 (front), runs out at y1."""
    def f(x, y, z):
        a = np.abs(x - x0); t = np.clip((y0 - y) / (y0 - y1), 0, 1); hh = h * (1 - sstep(0.22, 1.0, t)); ww = w - taper * t ** 1.6; zz = z - zs(np.abs(x), y); o = rmax(zz - hh, (a - ww) * 0.93 + 0.30 * zz, 0.016); o = rmax(o, y - y0 - 0.25 * zz, 0.003)
        fl = rmax(rmax(zz - 0.0035, a - ww - lip, 0.002), rmax(y - y0 + 0.006, y1 - 0.02 - y, 0.003), 0.002); o = rmin(o, fl, 0.010); o = np.maximum(o, -0.004 - zz); q = rmax(zz - hh + 0.0065, (a - ww + 0.0075) * 0.93 + 0.30 * zz, 0.012); q = np.maximum(np.maximum(q, 0.004 - zz), y0 - 0.62 * (y0 - y1) - y); return rmax(o, -q, 0.0014)
    z = zs(np.array([0.0, w, 0.0, w]), np.array([y0, y0, y1, y1])); implicit(name, f, (x0 - w - lip - 0.006, y1 - 0.03, float(z.min()) - 0.02), (x0 + w + lip + 0.006, y0 + 0.03, float(z.max()) + h + 0.012), vox, m)
    y = y0 - 0.050; xx = np.linspace(-w, w, 16); V, Fq = C.ribbon([np.stack([xx + x0, 0 * xx + y, zs(np.abs(xx + x0), 0 * xx + y) + b], 1) for b in (0.002, h * 0.92)], closed=False); build(name + "_MESH", V, Fq, None, MT["mesh"], smooth=30)


def mirror_shell(c, size=(0.092, 0.050, 0.060), arm=(0.76, 0.70, 0.955), m="carbon", yaw=0.12):
    a0 = np.array(arm); c = np.array(c); hx, hy, hz = size; ca, sa = math.cos(yaw), math.sin(yaw)

    def f(x, y, z):
        X, Y, Z = x - c[0], y - c[1], z - c[2]; X, Y = X * ca - Y * sa, X * sa + Y * ca; t = np.clip((Y + 0.03) / 0.10, 0, 1); b = rmax(np.sqrt((np.abs(X) / (hx * (1 - 0.35 * t * t))) ** 2.6 + (np.abs(Z) / (hz * (1 - 0.35 * t * t))) ** 2.6) ** 0.9 * hz - hz, rmax(Y - hy, -Y - 0.030, 0.006), 0.020); d = c - a0; k = np.clip(((x - a0[0]) * d[0] + (y - a0[1]) * d[1] + (z - a0[2]) * d[2]) / d.dot(d), 0, 0.8)
        s = np.sqrt((x - a0[0] - k * d[0]) ** 2 + ((y - a0[1] - k * d[1]) * 0.6) ** 2 + ((z - a0[2] - k * d[2]) * 1.2) ** 2) - 0.014; b = rmin(b, s, 0.02); p = rmax(rmax(np.abs(X) - hx + 0.012, np.abs(Z) - hz + 0.010, 0.02), Y + 0.018, 0.003); return rmax(b, -p, 0.002)
    implicit("MIRROR", f, c - (0.20, 0.09, 0.10), c + (0.12, 0.09, 0.09), 0.0040, m, True); g = np.array(rk.rrect(2 * hx - 0.026, 2 * hz - 0.022, 0.028, 6)); o = rk.plate("MIRROR_GLASS_R", [g], 0.002, 0.0003, MT["mirror"]); o.matrix_world = rk.frame_matrix((c[0] - 0.018 * sa, c[1] - 0.0185, c[2]), (-0.16, -1, 0.06)); q = o.copy(); q.name = "MIRROR_GLASS_L"; rk.COL.objects.link(q); q.matrix_world = rk.frame_matrix((-(c[0] - 0.018 * sa), c[1] - 0.0185, c[2]), (0.16, -1, 0.06))


def disc_on(F, proj, c, r, off, m, name, both=True, round_=0.005, flange=0.03, n=40, squash=1.0):
    """Raised round lid that follows the skin; c in the coordinates of proj."""
    uv = np.array(rk.circle(0, 0, r, n)) * (1, squash) + c; p = panel(Surface(F, proj, off), [uv], gap=0.0, r=round_, flange=flange, **{**QUAL, "H": 0.03}); return put(name, p, m, both)


def flaps(S, m="flap", x=(0.655, 0.880), z=(0.075, 0.340), dy=0.455):
    for ax in (S.YF, S.YR):
        for s in (1, -1):
            o = rk.plate("FLAP", [rk.rrect(x[1] - x[0], z[1] - z[0], 0.02, 4)], 0.005, 0.001, MT[m]); o.matrix_world = Matrix.Translation((s * sum(x) / 2, ax - dy, sum(z) / 2)) @ Matrix.Rotation(math.pi / 2 - 0.10, 4, "X")


def wiper(S, piv, tip, half, tilt=0.0, name="WIPER"):
    """Arm and blade on the windscreen; positions as (x, z)."""
    w = lambda x, z, h: np.array([x, float(S.ws_y(np.array(abs(x)), np.array(z))) + h * 0.55, z + h * 0.85]); a, b = w(*piv, 0.012), w(*tip, 0.022); rk.cyl(name + "_HUB", 0.013, 0.030, tuple(a), (-0.6, 0, 0), MT["trim"], 20); rk.sweep(name + "_ARM", rk.smooth_path([a, (a + b) / 2 + (0, 0.006, 0.010), b], 8), r=0.0048, m=MT["trim"], seg=8)
    d = np.array([math.cos(tilt), math.sin(tilt)]); t = np.linspace(-half, half, 24); P = np.array([w(tip[0] + d[0] * q, tip[1] + d[1] * q, 0.0085) for q in t]); rk.sweep(name + "_BLADE", P, r=0.0050, m=MT["rubber"], seg=8)


def pin(P, N, m="trim"):
    for s in (1, -1): o = rk.lathe("PIN", [(0, 0.0075), (0.010, 0.0070), (0.014, 0.0045), (0.024, 0.0025), (0.026, 0.0)], MT[m], 28); o.matrix_world = rk.frame_matrix((s * P[0], P[1], P[2]), (s * N[0], N[1], N[2]))


def aerial(S, x, y, L=0.34):
    z = float(S.roof_z(np.array(abs(x)), np.array(y))); rk.lathe("AERIAL_BASE", [(0, 0.030), (0.006, 0.028), (0.010, 0.016), (0.020, 0.004), (0.022, -0.004)], MT["rubber"], 24, loc=(x, y, z)); s = np.linspace(0, 1, 14); rk.sweep("AERIAL", np.stack([0 * s + x, y - 0.55 * L * s - 0.05 * s * s, z + 0.02 + 0.80 * L * s], 1), r=0.0016, m=MT["trim"], seg=6)


def louvres(zs, xr, y0, y1, n, m="trim", drop=0.030):
    """Slanted blades in a bonnet opening; xr = x range at the rear and at the front edge."""
    for s in (1, -1):
        for k in range(n):
            t = (k + 0.5) / n; y = y0 + (y1 - y0) * t; x0, x1 = (xr[0][i] + (xr[1][i] - xr[0][i]) * (1 - t) for i in (0, 1)); xx = np.linspace(x0, x1, 20) * s; z = zs(np.abs(xx), np.full(20, y)); w = (y1 - y0) / n; rows = [np.stack([xx, np.full(20, y + a), z + b], 1) for a, b in ((-0.34 * w, -0.0010), (0.10 * w, -0.012), (0.42 * w, -drop), (0.36 * w, -drop - 0.002), (0.02 * w, -0.0145), (-0.36 * w, -0.0035))]
            V, Fq = C.ribbon(rows + rows[:1], closed=False); build("LOUVRE", V, C.fix_flip(V, Fq), None, MT[m], smooth=35)


def banner(F, proj, SK, z0, z1, x0, x1):
    """Sun strip: painted sheet on the upper part of the windscreen; x0, x1 = half widths at z0 and z1."""
    q = np.array([(-x0, z0), (x0, z0), (x1, z1), (-x1, z1), (-x0, z0)]); put("WS_BANNER", cut(F, proj, [SK.front(q)[:-1]], off=0.0009, gap=0, r=0, flange=0, corner=0.01), "paint")


def names(F, SK, y0, y1, z0, z1):
    """Crew on the quarter windows, white letters without a background."""
    x = rk.M("DECAL", (0.9, 0.9, 0.9), 0.4); t = x.nt.nodes.new("ShaderNodeTexImage"); t.image = rk.tex_image(os.path.join(WORK, "tex", "names.png")); x.base(t.outputs[0]); x.link("Alpha", t.outputs[1]); MT["decal"] = x.mat; Y, Z = np.meshgrid(np.linspace(y0, y1, 24), np.linspace(z0, z1, 8)); P = Surface(F, SIDE, 0.0012).P(np.stack([Y.ravel(), Z.ravel()], 1)); i, j = np.meshgrid(np.arange(23), np.arange(7)); q = (j * 24 + i).ravel(); f = np.stack([q, q + 1, q + 25, q + 24], 1).astype(np.int32); U = np.stack([(Y.ravel() - y0) / (y1 - y0), (Z.ravel() - z0) / (z1 - z0)], 1)
    rk.mesh("NAMES_R", P, f, x.mat, uv=U); rk.mesh("NAMES_L", P * (-1, 1, 1), f[:, ::-1], x.mat, uv=U * (-1, 1) + (1, 0))
