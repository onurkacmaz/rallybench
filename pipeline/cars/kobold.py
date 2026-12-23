"""KOBOLD RX43: shut lines, panels, lamps and everything bolted on."""
import math
import numpy as np
import kit as K, kobold_shape as S
from kit import *

F = S.F_body; SK = Skin(F); CUTS = {}
WINGP, BONP, WSP = along((0.72, 0.16, 0.66), 1.85, 1.40, (0, 1, 0)), along((0, 0.42, 0.90), 2.20, 1.40), along((0, 0.40, 0.92), 1.85, 1.30)
HATCHP, LAMPP = along((0, -0.90, 0.42), 2.45, 1.60), along((0.42, 0.62, 0.66), 2.45, 1.30)
MONOP, NF, RF = Fan(-0.60, 0.80, 1, 2.0, 1.75), Fan(1.00, 0.80, 1, 1.45, 1.15), Fan(-0.95, 0.80, -1, 1.45, 1.15)
CABIN = dict(dash=(0.50, 0.930), cage_y=0.04, stay=-1.25, cage_foot=(0.66, 0.92))


def low_edge(fy, x, z0):
    z = np.full_like(np.asarray(x, float), z0)
    for _ in range(40): z = 0.5 * z + 0.5 * S.top(np.abs(x), fy(np.abs(x), z))
    return z


ws_low = lambda x: low_edge(S.ws_y, x, 1.0) + 0.018
def x_bonnet(y): return curve((0.95, 0.716), (1.25, 0.700), (1.50, 0.664), (1.70, 0.596), (1.84, 0.510), (1.93, 0.430))(y)
def x_ditch(y): return curve((0.15, 0.545), (-0.40, 0.562), (-0.95, 0.553), (-1.45, 0.530))(y)
def y_roof_rear(x): return -1.455 + 0.020 * (np.abs(x) / 0.55) ** 2
def bonnet_rear(x): return S.ws_y(np.abs(x), ws_low(x)) + 0.055


Z_BON, Z_SILL, Z_HAT = 0.800, 0.236, 0.700
WX, WZ = (0.682, 0.556), 1.384
DOOR = [(0.785, 0.310), (0.796, 0.935), (0.735, 0.985), (0.095, 1.374), (-0.402, 1.398), (-0.478, 1.055), (-0.460, 0.310)]; DR = [0.012, 0.030, 0.070, 0.060, 0.040, 0.10, 0.030]
DLO = [(0.610, 0.985), (0.082, 1.341), (-0.374, 1.361), (-0.432, 1.040)]
QUARTER = [(-0.570, 1.058), (-0.522, 1.360), (-0.960, 1.337), (-1.360, 1.205), (-1.330, 1.140)]


def curves():
    c = {}; zb = float(ws_low(np.array([WX[0]]))[0]); xs = np.linspace(0, WX[0] - 0.02, 26); c["ws_bot"] = SK.front(np.stack([xs, ws_low(xs)], 1)); c["ws_side"] = SK.front(np.array(rk.round_poly([(WX[0] - 0.02, zb, 0), (WX[0], zb, 0), (WX[1], WZ - 0.012, 0), (WX[1] - 0.06, WZ, 0)], [0, 0.03, 0.045, 0], 8, closed=False))[:, :2]); c["ws_top"] = SK.front([(WX[1] - 0.06, WZ), (0.25, WZ + 0.008), (0, WZ + 0.010)]); wc = c["ws_side"]
    d = fillet(DOOR, DR, 9); c["door2"] = d; a0 = SK.side([(0.796, 0.935), (0.796, 0.936)])[0]; c["foot"] = SK.on(WINGP, WINGP.uv(np.array([a0, wc[6]])), 0.006)
    # bonnet: side line runs forwards into the inner corner of the lamp
    y0 = float(bonnet_rear(np.array([0.712]))[0]); yb = np.linspace(y0, 1.99, 90); q = SK.top(np.stack([x_bonnet(yb), yb], 1)); q = q[q[:, 2] > Z_BON + 0.002]; xf = float(q[-1, 0]) - 0.003; c["bon_front"] = SK.front([(0, Z_BON), (xf, Z_BON)]); q = np.vstack([q, c["bon_front"][-1:]]); xr = np.linspace(0, q[0, 0], 40); c["bon_rear"] = SK.top(np.stack([xr, bonnet_rear(xr)], 1)); q[0] = c["bon_rear"][-1]; c["bon_side"] = q
    # lamp: top edge = bonnet line, tip far back on the wing
    it = np.argmin(np.abs(q[:, 1] - 1.300)); c["back"], c["lt"] = q[:it + 1], q[it:]; Tp, A0 = q[it], q[-1]; onl = lambda P: SK.on(LAMPP, LAMPP.uv(np.array(P)), 0.006)
    Bp = SK.side([(1.690, 0.752), (1.690, 0.753)])[0]; Cp = SK.front([(xf + 0.022, 0.676), (xf + 0.023, 0.676)])[0]; m1 = C.snap_to(F, np.array([[0.768, 1.500, 0.868]]), 12)[0][0]; m2 = SK.front([(0.640, 0.690), (0.641, 0.690)])[0]
    c["lo"] = onl(rk.smooth_path([Tp, m1, Bp], 14)); c["ll"] = onl(rk.smooth_path([Bp, m2, Cp], 14)); c["li"] = onl([Cp, A0]); c["lamp"] = np.vstack([c["lt"][::-1], c["lo"][1:], c["ll"][1:], c["li"][1:]]); c["B"], c["Cp"], c["A0"], c["T"] = Bp, Cp, A0, Tp
    AF, AR = arch(**S.ARCH_F, z_end=0.12), arch(**S.ARCH_R, z_end=0.12); c["AF"], c["AR"] = AF, AR; zf = 0.610; ff = AF[:len(AF) // 2]; c["af"] = (float(np.interp(zf, ff[:, 1], ff[:, 0])), zf); rr = AR[len(AR) // 2:][::-1]; zr = 0.560; c["ar"] = (float(np.interp(zr, rr[:, 1], rr[:, 0])), zr)
    c["seam_f"] = SK.side([tuple(SIDE.uv(Bp)), c["af"]])
    # roof, hatch
    yd = np.linspace(0.32, -1.60, 260); D = Surface(F, TOP).P(np.stack([x_ditch(yd), yd], 1)); w = np.vstack([c["ws_side"], c["ws_top"]]); iw = np.argmin(np.linalg.norm(w[:, None] - D[None], axis=2).min(1)); a = np.argmin(np.linalg.norm(D - w[iw], axis=1)); xx = np.linspace(0, 0.56, 90); rrl = SK.top(np.stack([xx, y_roof_rear(xx)], 1)); ir = np.argmin(np.linalg.norm(rrl[:, None] - D[None], axis=2).min(1)); b = np.argmin(np.linalg.norm(D - rrl[ir], axis=1))
    c["ditch"] = np.vstack([w[iw:iw + 1], D[a + 1:b], rrl[ir:ir + 1]]); c["w_low"], c["w_in"], c["rr"] = w[:iw + 1], w[iw:], rrl[:ir + 1]; e = rrl[ir]
    hs = np.array(rk.round_poly([(e[0], e[2], 0), (0.590, 1.180, 0), (0.592, 1.105, 0), (0.528, 1.070, 0), (0.520, Z_HAT, 0)], [0, 0.10, 0.03, 0.03, 0], 8, closed=False))[:, :2]; hs3 = SK.rear(hs[1:], 0.008); c["hatch_side"] = np.vstack([e[None], hs3]); u = lambda P: RF.uv(P)
    c["seam_r"] = SK.on(RF, [u(hs3[-1]), u(SK.rear([(0.66, Z_HAT), (0.661, Z_HAT)])[0]), u(SK.side([c["ar"], (c["ar"][0] - 1e-4, c["ar"][1])])[0])], 0.008); return c


def mir(P): return np.asarray(P)[::-1] * (-1, 1, 1)
def sym(*paths): h = np.vstack(paths); return np.vstack([h, mir(h)])
def close(proj, P): return proj(np.vstack([P, P[:1]]))[:-1]


def body():
    c = curves(); d2 = c["door2"]; AF, AR = c["AF"], c["AR"]
    vent = [np.array(fillet([(s * 0.110, 1.660), (s * 0.375, 1.640), (s * 0.420, 1.440), (s * 0.110, 1.420)], 0.020, 6)) for s in (1, -1)]; vl = [close(SK.top, v) for v in vent]
    put("BONNET", cut(F, BONP, [sym(c["bon_rear"], c["bon_side"], c["bon_front"][::-1])] + vl, flange=[0.014, 0.034, 0.034], corner=[0.008, 0.0, 0.0]), "paint"); [put("BONNET_VOID" + str(i), cut(F, BONP, [vl[i]], off=-0.040, gap=-0.02, r=0, flange=0, corner=0.0), "void") for i in (0, 1)]; louvres(S.top, [(0.112, 0.412), (0.112, 0.378)], 1.436, 1.644, 5)
    put("ROOF", cut(F, TOP, [sym(c["w_in"][::-1], c["ditch"], c["rr"][::-1])], corner=0.012), "paint")
    P, N = C.snap_to(F, c["ditch"], 4); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); Bn = np.cross(T, N); V, Fq = C.ribbon([P + Bn * a + N * b for a, b in ((-0.0075, -0.006), (-0.0070, 0.0004), (-0.004, 0.0022), (0.004, 0.0022), (0.0070, 0.0004), (0.0075, -0.006))], closed=False); mesh2("DITCH", V, Fq, "rubber", smooth=50, fix=False)
    # wing
    af = AF[(AF[:, 1] >= c["af"][1]) | (AF[:, 0] < S.YF)]; af = np.vstack([[c["af"]], af[af[:, 1] > Z_SILL], [(af[-1, 0], Z_SILL)]]); yd = 0.785; fd = SK.side([(yd, Z_SILL), (yd, 0.310), (0.796, 0.935)]); foot = np.vstack([fd[-1:], c["foot"][1:]])
    put("WING", cut(F, WINGP, [np.vstack([fd, foot[1:], SK.on(WINGP, WINGP.uv(np.array([foot[-1], c["bon_side"][0]])), 0.006)[1:], c["back"][1:], c["lo"][1:], c["seam_f"][1:], SK.side(af)[1:], SK.side([(af[-1, 0], Z_SILL), (yd, Z_SILL)])[1:]])]), "paint", True)
    # side
    i0 = np.argmin(np.hypot(*(d2 - (0.785, 0.310)).T)); d = np.roll(d2, -i0, 0); jt = np.argmin(np.hypot(*(d - (0.792, 0.940)).T)); up = d[jt + 1:]
    ar = AR[(AR[:, 1] >= c["ar"][1]) | (AR[:, 0] > S.YR)]; ar = np.vstack([[(ar[0, 0], Z_SILL)], ar[ar[:, 1] > Z_SILL], [c["ar"]]]); quarter = close(SK.side, fillet(QUARTER, [0.035, 0.045, 0.10, 0.035, 0.030], 9))
    ur = lambda x, z: RF.uv(SK.rear([(x, z), (x + 1e-4, z)])[0]); us = lambda y, z: RF.uv(SK.side([(y, z), (y + 1e-4, z)])[0]); tl = fillet([ur(0.552, 0.800), ur(0.552, 1.050), us(-1.500, 1.072), us(-1.520, 0.985), us(-1.640, 0.905), ur(0.715, 0.800)], [0.018, 0.018, 0.018, 0.04, 0.06, 0.04], 7); tail = SK.on(RF, np.vstack([tl, tl[:1]]))[:-1]
    loop = np.vstack([SK.side(up), SK.side([(yd, 0.310), (yd, Z_SILL)])[1:], SK.side(np.vstack([[(yd, Z_SILL)], ar]))[1:], c["seam_r"][::-1][1:], c["hatch_side"][::-1][1:], c["ditch"][::-1][1:], c["w_low"][::-1][1:-7], foot[::-1][1:]])
    put("SIDE", cut(F, MONOP, [loop, quarter, tail], flange=[0.012, 0.010, 0.012], corner=[0.005, 0.0, 0.0]), "paint", True)
    dlo = close(SK.side, fillet(DLO, [0.045, 0.060, 0.035, 0.040], 9)); put("DOOR", cut(F, SIDE, [close(SK.side, d2), dlo], flange=[0.012, 0.010], corner=0.0), "paint", True); pane("GLASS_DOOR", F, SIDE, dlo, 0.0, both=True, seal=0.015); pane("GLASS_QUARTER", F, SIDE, quarter, 0.0, both=True, seal=0.015)
    pane("GLASS_WS", F, WSP, sym(c["ws_bot"], c["ws_side"][1:], c["ws_top"][1:]), 0.004, seal=0.016, inner=0.035)
    rg = close(SK.rear, fillet([(-0.535, 1.115), (0.535, 1.115), (0.485, 1.338), (-0.485, 1.338)], [0.05, 0.05, 0.04, 0.04], 9)); pane("GLASS_REAR", F, HATCHP, rg, 0.0, seal=0.015, inner=0.030)
    put("HATCH", cut(F, HATCHP, [sym(c["rr"], c["hatch_side"][1:], SK.on(RF, [RF.uv(c["hatch_side"][-1]), (0, Z_HAT)])[1:]), rg], flange=[0.012, 0.010], corner=[0.008, 0.0]), "paint")
    xx = np.linspace(-0.72, 0.72, 60); a = np.stack([xx, S.ws_y(np.abs(xx), ws_low(xx)) + 0.004, ws_low(xx) - 0.014], 1); b = np.stack([xx, bonnet_rear(xx) + 0.030, S.top(np.abs(xx), bonnet_rear(xx)) - 0.016], 1); V, Fq = C.ribbon([a, (a + b) / 2 - (0, 0, 0.004), b], closed=False); build("COWL", V, Fq[:, ::-1] if np.cross(b[1] - a[1], a[0] - a[1])[2] < 0 else Fq, None, MT["trim"])
    # front bumper
    ff = AF[:len(AF) // 2]; zz = np.linspace(c["af"][1], 0.190, 40); ef = SK.side(np.stack([np.interp(zz, ff[:, 1], ff[:, 0]), zz], 1)); fr = lambda P: close(SK.front, P)
    grille = np.array(fillet([(-0.290, 0.690), (0.290, 0.690), (0.392, 0.610), (0.318, 0.432), (-0.318, 0.432), (-0.392, 0.610)], [0.030, 0.030, 0.035, 0.030, 0.030, 0.035], 7)); slot = np.array(fillet([(-0.345, 0.268), (0.345, 0.268), (0.385, 0.372), (-0.385, 0.372)], 0.020, 6)); duct = np.array(fillet([(0.515, 0.300), (0.700, 0.318), (0.735, 0.545), (0.655, 0.575), (0.500, 0.440)], 0.024, 6))
    put("BUMPER_F", cut(F, NF, [sym(c["bon_front"], c["li"][::-1][1:], c["ll"][::-1][1:], c["seam_f"][1:], ef[1:], SK.on(NF, [NF.uv(ef[-1]), (0, 0.190)])[1:]), fr(grille), fr(slot), fr(duct), fr(duct * (-1, 1))], flange=[0.018, 0.060, 0.060, 0.070, 0.070], r=[RAD, 0.007, 0.006, 0.007, 0.007], corner=[0.006] + [0.0] * 4), "paint")
    # rear bumper with diffuser opening
    rr = AR[len(AR) // 2:]; zz = np.linspace(c["ar"][1], 0.300, 30); er = SK.side(np.stack([np.interp(zz, rr[::-1][:, 1], rr[::-1][:, 0]), zz], 1)); dif = [(0.475, 0.300), (0.440, 0.455), (0.0, 0.455)]
    low = np.vstack([SK.on(RF, [RF.uv(er[-1]), RF.uv(SK.rear([dif[0], (0.4749, 0.3001)])[0])])[1:], SK.rear(np.array(rk.round_poly([(a, b, 0) for a, b in dif], [0, 0.03, 0], 6, closed=False))[:, :2])[1:]]); hc = SK.on(RF, [(0, Z_HAT), RF.uv(c["seam_r"][0])]); put("BUMPER_R", cut(F, RF, [sym(hc, c["seam_r"][1:], er[1:], low)], flange=0.030, corner=0.006), "paint")
    c.update(tail=tail, quarter=quarter, grille=grille, slot=slot, duct=duct); CUTS.update(c)


def core():
    def f(x, y, z):
        a = np.abs(x); d = F(x, y, z) + 0.032
        for A in (S.ARCH_F, S.ARCH_R): d = rmax(d, -np.maximum(np.hypot(y - A["ax"], z - A["zc"]) - 0.424, 0.560 - a), 0.012)
        d = np.maximum(d, -np.maximum(np.maximum(a - np.where(y > -0.80, 0.71, 0.53), y - 0.74), np.maximum(-1.60 - y, 0.30 - z)))
        lamp = np.maximum.reduce([0.34 - a, a - 0.95, 1.24 - y, y - 2.3, 0.620 - z, z - 1.02, 0.458 - np.hypot(y - S.ARCH_F["ax"], z - S.ARCH_F["zc"])]); d = np.maximum(d, -lamp)          # room for the lamps, the roof of the wheel arch stays
        for lo, hi in (((0.48, -2.4, 0.75), (0.95, -1.44, 1.12)), ((0.0, 1.88, 0.24), (0.46, 2.3, 0.72)), ((0.46, 1.68, 0.27), (0.80, 2.2, 0.62)), ((0.08, 1.36, 0.70), (0.46, 1.70, 1.0)), ((0.0, -2.2, 0.20), (0.50, -1.58, 0.50)), ((0.0, 1.00, 0.44), (0.50, 1.84, 1.02))): d = np.maximum(d, -np.maximum.reduce([lo[0] - a, a - hi[0], lo[1] - y, y - hi[1], lo[2] - z, z - hi[2]]))
        return np.maximum(np.maximum(d, 0.215 - z), z - 1.02)
    implicit("CORE", f, (-0.96, S.TAIL - 0.02, 0.19), (0.96, S.NOSE + 0.02, 1.06), 0.016, "void", skin=False)


def details():
    c = CUTS; nose = lambda x, z: float(S.nose_y(np.array(x), np.array(z)))
    lamp("HEAD", F, LAMPP, c["lamp"], depth=0.090, corner=0.006, house="lamp_black", squeeze=0.80)
    for i, (t, R) in enumerate(((0.16, 0.040), (0.44, 0.040))):                                                   # two projectors along the lamp
        a = c["lt"][::-1]; b = np.vstack([c["ll"][::-1], c["lo"][::-1]]); P = 0.5 * a[int(t * len(a))] + 0.5 * b[int((t + 0.02) * len(b))]; n = np.array([0.10, 1.0, 0.06]); bowl("PROJ%d" % i, P - np.array([0.0, 0.040, 0.0]) , n, R, depth=0.034, bulb=False, glass="lens")
        bowl("PROJB%d" % i, P - np.array([0.0, 0.052, 0.0]), n, 0.012, m="led", depth=0.004, bulb=False, ring=0.001)
    b = np.vstack([c["ll"][::-1], c["lo"][::-1]]); N = SK.normal(b); k = slice(int(0.05 * len(b)), int(0.90 * len(b)), 3); m = 0.5 * (c["lt"].mean(0) + b.mean(0)); q = b[k] + (m - b[k]) * 0.11 - N[k] * 0.022; rk.sweep("DRL_R", q, r=0.0048, m=MT["led"], seg=10); rk.sweep("DRL_L", q * (-1, 1, 1), r=0.0048, m=MT["led"], seg=10)
    # grille, mesh and frames
    for nm, h, d in (("GRILLE", c["grille"], 0.060), ("SLOT", c["slot"], 0.070)): ctr = h.mean(0); q = ctr + (h - ctr) * 1.04; put("MESH_" + nm, cut(F, NF, [close(SK.front, q)], off=-d, gap=0, r=0, flange=0, corner=0.0), "mesh")
    for z in np.linspace(0.470, 0.660, 6): w = float(np.interp(z, [0.432, 0.610, 0.690], [0.318, 0.392, 0.290])) + 0.006; x = np.linspace(-w, w, 60); y = S.nose_y(np.abs(x), np.full(60, z)); rows = [np.stack([x, y - a, np.full(60, z + b)], 1) for a, b in ((0.030, -0.0040), (0.024, 0.0), (0.030, 0.0040), (0.058, 0.0050), (0.058, -0.0050))]; V, Fq = C.ribbon(rows + rows[:1], closed=False); build("SLAT", V, C.fix_flip(V, Fq), None, MT["black_gloss"], smooth=35)
    P = dense(NF.uv(close(SK.front, c["grille"])), 0.01); Pf, Nf = Surface(F, NF).lift(P); rim_strip(Pf, Nf, rk.rrect(0.016, 0.012, 0.004, 4, -0.004, 0.000), "GRILLE_FRAME", "black_gloss", both=False)
    for z in (0.375, 0.425, 0.475): x = np.linspace(0.500, 0.715, 24); y = S.nose_y(x, np.full(24, z)); rows = [np.stack([x, y - a, np.full(24, z + b)], 1) for a, b in ((0.030, -0.003), (0.026, 0), (0.030, 0.003), (0.075, 0.018), (0.075, 0.012))]; V, Fq = C.ribbon(rows + rows[:1], closed=False); mesh2("DUCT_BLADE", V, Fq, "trim", smooth=35)
    lip = lambda x, y, z: rmax(rmax(S.F_lower(np.abs(x), y, np.full_like(z, 0.250)) - 0.050 * sstep(1.55, 1.75, y), z - 0.200, 0.003), np.maximum(0.186 - z, 1.640 - y), 0.003); implicit("SPLITTER", lip, (-0.95, 1.60, 0.176), (0.95, S.NOSE + 0.08, 0.210), 0.0055, "carbon"); tube2("STAY", [(0.30, nose(0.30, 0.33) - 0.02, 0.33), (0.31, nose(0.31, 0.24) + 0.030, 0.197)], 0.0045, "steel", seg=10)
    # arches: bolts along the edge, skirts
    for ax, A in ((S.YF, S.ARCH_F), (S.YR, S.ARCH_R)):
        for a in np.linspace(0.30, math.pi - 0.30, 9): y, z = A["ax"] + 0.445 * math.cos(a), A["zc"] + 0.445 * math.sin(a); P = SK.side([(y, z), (y + 1e-4, z)])[0]; n = SK.normal(P)[0]; [rk.fastener("button", 0.011, tuple(P * (s, 1, 1)), tuple(n * (s, 1, 1)), MT["steel"]) for s in (1, -1)]
    ya, yb = S.YR + 0.420, S.YF - 0.420; put("SKIRT", cut(F, SIDE, [SK.side([(yb, 0.200), (yb, 0.272), (ya, 0.272), (ya, 0.200), (yb, 0.200)])[:-1]], off=0.018, gap=0, r=0.004, flange=0.036, corner=0.012), "carbon", True, skin=False)
    scoop("ROOF_SCOOP", S.roof_z, 0.020, -0.360, 0.190, 0.056, 0.040); mirror_shell((0.950, 0.690, 1.060), (0.090, 0.046, 0.056), arm=(0.765, 0.735, 0.985), m="black_gloss"); p = SK.top([(0.460, 1.800), (0.461, 1.800)])[0]; pin(p, SK.normal(p)[0], "steel")
    wiper(S, (-0.34, 1.006), (-0.10, 1.090), 0.30, 0.10); aerial(S, 0.0, -0.95, 0.24)
    h = np.array(fillet([(-0.270, 0.865), (-0.430, 0.875), (-0.430, 0.912), (-0.270, 0.902)], 0.014, 5)); put("HANDLE", cut(F, SIDE, [close(SK.side, h)], off=0.0050, gap=0, r=0.004, flange=0.008, corner=0.0), "trim", True)
    # tail lamps
    lamp("TAIL", F, RF, c["tail"], depth=0.050, corner=0.004, lens="lens_red", house="lamp_silver", off=-0.002, squeeze=0.88); t = c["tail"]; ctr = t.mean(0); n = SK.normal(C.snap_to(F, ctr[None], 8)[0])[0]; N = SK.normal(t); L = t + (ctr - t) * 0.30 - N * 0.016; L = np.vstack([L, L[:1]])[::2]; [rk.sweep("TAIL_LED", L * (s, 1, 1), r=0.0045, m=MT["tail_on"], seg=8) for s in (1, -1)]
    # roof wing: two blades between tall end plates
    zw = 1.500; wing("WING_BLADE", airfoil(-1.420, -1.800, zw - 0.018, zw + 0.052, 0.020, -0.020), np.linspace(-0.612, 0.612, 41), lambda x: (0.0, -0.010 * (x / 0.612) ** 2, 1.0)); wing("WING_LOW", airfoil(-1.560, -1.760, zw - 0.150, zw - 0.108, 0.011, -0.010), np.linspace(-0.612, 0.612, 31), m="black_gloss")
    ep = fillet([(-1.350, zw - 0.090), (-1.420, zw + 0.045), (-1.830, zw + 0.092), (-1.868, zw + 0.010), (-1.800, zw - 0.250), (-1.660, zw - 0.270), (-1.560, zw - 0.140)], [0.05, 0.05, 0.02, 0.04, 0.06, 0.05, 0.08], 7); plate_x("WING_END", ep, 0.618, 0.012, "paint", bev=0.003)
    for x in (0.250,): st = fillet([(-1.330, float(S.roof_z(np.array(x), np.array(-1.330))) - 0.003), (-1.440, float(S.roof_z(np.array(x), np.array(-1.440))) - 0.004), (-1.640, zw + 0.004), (-1.500, zw - 0.004)], [0.004, 0.004, 0.01, 0.02], 5); plate_x("WING_STAND", st, x, 0.010, "black_gloss")
    # diffuser and exhausts
    x = np.linspace(-0.47, 0.47, 40); rows = [np.stack([x, np.full(40, y), np.full(40, z)], 1) for y, z in ((-1.795, 0.450), (-1.790, 0.440), (-1.560, 0.235), (-1.560, 0.225))]; V, Fq = C.ribbon(rows, closed=False); build("DIFFUSER", V, Fq, None, MT["trim"], smooth=30); build("DIFFUSER2", V, Fq[:, ::-1], None, MT["trim"], smooth=30)
    for x in (0.33, 0.20): plate_x("FIN", fillet([(-1.560, 0.200), (-1.850, 0.215), (-1.835, 0.420), (-1.700, 0.360)], 0.012, 4), x, 0.006, "carbon")
    for s in (1, -1): rk.tube("EXHAUST", [(s * 0.062, -1.60, 0.370), (s * 0.062, -1.880, 0.374)], 0.046, MT["exhaust"], seg=32); rk.cyl("EXHAUST_IN", 0.041, 0.004, (s * 0.062, -1.8795, 0.374), (math.pi / 2, 0, 0), MT["void"], 32)
    flaps(S, x=(0.690, 0.905), dy=0.470); y = nose(0.20, 0.30); rk.strap("TOW", [(0.215, y - 0.03, 0.300), (0.215, y + 0.030, 0.290), (0.215, y + 0.034, 0.245), (0.215, y - 0.01, 0.225)], 0.036, 0.004, MT["accent"], normals=(0, 1, 0)); y = float(S.tail_y(np.array(0.32), np.array(0.5))); rk.strap("TOW_R", [(-0.36, y + 0.03, 0.500), (-0.36, y - 0.030, 0.495), (-0.36, y - 0.034, 0.445), (-0.36, y + 0.01, 0.430)], 0.036, 0.004, MT["accent"], normals=(0, -1, 0))
    banner(F, WSP, SK, 1.292, 1.371, 0.572, 0.530); names(F, SK, -1.060, -0.620, 1.165, 1.285)
