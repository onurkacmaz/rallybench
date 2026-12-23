"""HOSHI 22R: shut lines, panels, lamps and everything bolted on."""
import math
import numpy as np
import kit as K, hoshi_shape as S
from kit import *

F = S.F_body; SK = Skin(F)
WINGP, BONP, WSP = along((0.72, 0.20, 0.66), 1.85, 1.35, (0, 1, 0)), along((0, 0.42, 0.90), 2.15, 1.30), along((0, 0.50, 0.86), 1.75, 1.30)
BOOTP, RGP, ROOFP = along((0, -0.55, 0.83), 2.10, 1.30), along((0, -0.50, 0.86), 1.95, 1.30), TOP
MONOP, NF, RF = Fan(-0.60, 0.80, 1, 2.0, 1.75), Fan(1.10, 0.80, 1, 1.45, 1.15), Fan(-1.10, 0.80, -1, 1.45, 1.15)
CUTS = {}; CABIN = dict(dash=(0.50, 0.905), roof=-0.02)


def ws_low(x):
    z = np.full_like(np.asarray(x, float), 0.95)
    for _ in range(30): z = 0.5 * z + 0.5 * S.top(np.abs(x), S.ws_y(np.abs(x), z))
    return z + 0.020


def rg_low(x):
    z = np.full_like(np.asarray(x, float), 1.02)
    for _ in range(30): z = 0.5 * z + 0.5 * S.top(np.abs(x), S.rg_y(np.abs(x), z))
    return z + 0.022


def x_bonnet(y): return curve((0.80, 0.692), (1.15, 0.684), (1.50, 0.664), (1.80, 0.632), (1.98, 0.600))(y)
def x_ditch(y): return curve((0.15, 0.500), (-0.35, 0.520), (-0.80, 0.505), (-1.10, 0.478))(y)
def bonnet_rear(x): return S.ws_y(np.abs(x), ws_low(x)) + 0.060


Z_BF, Z_BR, Z_NOSE, Z_SILL = 0.600, 0.605, 0.742, 0.232
WX, RX = (0.668, 0.522), (0.612, 0.470)                                       # half widths of the front and rear glass: bottom, top
WZ, RZ = 1.350, 1.338
DOOR = [(0.800, 0.300), (0.800, 0.930), (0.735, 0.946), (0.120, 1.340), (-0.405, 1.374), (-0.455, 0.962), (-0.500, 0.300)]
QUARTER = [(-0.540, 0.984), (-0.512, 1.362), (-0.860, 1.336), (-1.240, 1.072), (-1.205, 1.004)]


def curves():
    c = {}; e = lambda P, i: P[i:i + 1]
    # glass outlines, right half, going up
    zb = float(ws_low(np.array([WX[0]]))[0]); xs = np.linspace(0, WX[0] - 0.02, 26); c["ws_bot"] = SK.front(np.stack([xs, ws_low(xs)], 1)); c["ws_side"] = SK.front(np.array(rk.round_poly([(WX[0] - 0.02, zb, 0), (WX[0], zb, 0), (WX[1], WZ - 0.012, 0), (WX[1] - 0.06, WZ - 0.002, 0)], [0, 0.03, 0.045, 0], 8, closed=False))[:, :2])
    c["ws_top"] = SK.front([(WX[1] - 0.06, WZ - 0.002), (0.25, WZ + 0.007), (0, WZ + 0.010)])
    zr = float(rg_low(np.array([RX[0]]))[0]); xs = np.linspace(0, RX[0] - 0.02, 26); c["rg_bot"] = SK.rear(np.stack([xs, rg_low(xs)], 1)); c["rg_side"] = SK.rear(np.array(rk.round_poly([(RX[0] - 0.02, zr, 0), (RX[0], zr + 0.004, 0), (RX[1], RZ - 0.008, 0), (RX[1] - 0.06, RZ, 0)], [0, 0.03, 0.045, 0], 8, closed=False))[:, :2]); c["rg_top"] = SK.rear([(RX[1] - 0.06, RZ), (0.2, RZ + 0.006), (0, RZ + 0.008)])
    wc, rc = c["ws_side"], c["rg_side"]
    # door opening, side view
    d = fillet(DOOR, [0.012, 0.020, 0.060, 0.070, 0.045, 0.050, 0.035], 9); c["door"] = SK.side(np.vstack([d, d[:1]]))[:-1]
    # A pillar foot
    a0 = SK.side([(0.800, 0.930), (0.800, 0.931)])[0]; c["foot"] = SK.on(WINGP, WINGP.uv(np.array([a0, wc[6]])), 0.006)
    # bonnet
    y0 = float(bonnet_rear(np.array([0.69]))[0]); yb = np.linspace(y0, 1.90, 60); xb = x_bonnet(yb); c["bon_side"] = SK.top(np.stack([xb, yb], 1)); q = c["bon_side"]; q = q[q[:, 2] > Z_NOSE + 0.002]; xf = float(q[-1, 0]) - 0.004; c["bon_front"] = SK.front([(0, Z_NOSE), (xf, Z_NOSE)]); c["bon_side"] = np.vstack([q, c["bon_front"][-1:]])
    xr = np.linspace(0, c["bon_side"][0, 0], 40); c["bon_rear"] = SK.top(np.stack([xr, bonnet_rear(xr)], 1)); c["bon_side"][0] = c["bon_rear"][-1]
    # lamp in the nose projection
    un = lambda x, z: NF.uv(SK.front([(x, z), (x + 1e-4, z)])[0]); us = lambda y, z: NF.uv(SK.side([(y, z), (y + 1e-4, z)])[0])
    L = [un(0.372, Z_BF + 0.006), un(0.372, Z_NOSE), un(xf, Z_NOSE), us(1.800, 0.712), us(1.835, Z_BF + 0.006)]; c["lamp_uv"] = np.array(L); P = lambda *q: SK.on(NF, np.array(q)); c["lamp"] = np.vstack([P(L[0], L[1]), P(L[1], L[2]), P(L[2], L[3]), P(L[3], L[4]), P(L[4], (L[4] + L[0]) / 2, L[0])])
    c["lamp_top_out"], c["lamp_back"] = P(L[2], L[3]), P(L[3], L[4])
    # bumpers
    AF, AR = arch(**S.ARCH_F, z_end=0.12), arch(**S.ARCH_R, z_end=0.12); ff = AF[:len(AF) // 2]; af = np.array([np.interp(Z_BF, ff[:, 1], ff[:, 0])]); rr = AR[len(AR) // 2:][::-1]; ar = float(np.interp(Z_BR, rr[:, 1], rr[:, 0])); c["AF"], c["AR"], c["af"], c["ar"] = AF, AR, float(af[0]), ar
    ue = us(c["af"], Z_BF)[0]; c["bf_top"] = P((0, Z_BF), (ue, Z_BF)); ul = L[4][0]; c["bf_top_out"] = P((ul, Z_BF + 0.006), (ue, Z_BF)); c["ue"] = ue
    vs = lambda y, z: RF.uv(SK.side([(y, z), (y + 1e-4, z)])[0]); c["ve"] = vs(ar, Z_BR)[0]; c["br_top"] = SK.on(RF, [(0, Z_BR), (c["ve"], Z_BR)])
    # boot
    XB = 0.405; c["boot_side"] = np.vstack([SK.near([rc[1], (0.640, -1.66, 1.00), (0.648, -1.85, 0.985), (0.640, -2.02, 0.965)], 0.008), SK.rear(np.array(rk.round_poly([(0.636, 0.940, 0), (0.625, 0.905, 0), (XB, 0.905, 0), (XB, Z_BR, 0)], [0, 0.02, 0.018, 0], 6, closed=False))[:, :2])]); c["XB"] = XB
    c["ditch"] = None; w = np.vstack([c["ws_side"], c["ws_top"]]); yd = np.linspace(0.30, -1.25, 200); D = Surface(F, TOP).P(np.stack([x_ditch(yd), yd], 1)); iw = np.argmin(np.linalg.norm(w[:, None] - D[None], axis=2).min(1)); r = np.vstack([c["rg_side"], c["rg_top"]]); ir = np.argmin(np.linalg.norm(r[:, None] - D[None], axis=2).min(1))
    a, b = np.argmin(np.linalg.norm(D - w[iw], axis=1)), np.argmin(np.linalg.norm(D - r[ir], axis=1)); c["ditch"] = np.vstack([w[iw:iw + 1], D[a + 1:b], r[ir:ir + 1]]); c["w_low"], c["w_in"], c["r_low"], c["r_in"] = w[:iw + 1], w[iw:], r[:ir + 1], r[ir:]
    return c


def mir(P): return np.asarray(P)[::-1] * (-1, 1, 1)
def sym(*paths): h = np.vstack(paths); return np.vstack([h, mir(h)])


def body():
    c = curves(); door = c["door"]; belt = lambda y: S.BELT(y); D2 = fillet(DOOR, [0.012, 0.020, 0.060, 0.070, 0.045, 0.050, 0.035], 9)
    # ---- bonnet with two louvre openings
    vent = [np.array(fillet([(s * 0.255, 1.500), (s * 0.455, 1.500), (s * 0.470, 1.350), (s * 0.255, 1.330)], 0.016, 6)) for s in (1, -1)]; vl = [SK.top(np.vstack([v, v[:1]]))[:-1] for v in vent]
    put("BONNET", cut(F, BONP, [sym(c["bon_rear"], c["bon_side"], c["bon_front"][::-1])] + vl, flange=[0.014, 0.030, 0.030], corner=[0.008, 0.004, 0.004]), "paint"); put("BONNET_VOID", cut(F, BONP, [np.vstack([v, v[:1]])[:-1] for v in vl[:1]], off=-0.034, gap=-0.02, r=0, flange=0), "void"); put("BONNET_VOID2", cut(F, BONP, vl[1:], off=-0.034, gap=-0.02, r=0, flange=0), "void")
    louvres(S.top, [(0.255, 0.462), (0.255, 0.470)], 1.345, 1.490, 4)
    # ---- roof
    put("ROOF", cut(F, TOP, [sym(c["w_in"][::-1], c["ditch"], c["r_in"])], corner=0.012), "paint")
    P, N = C.snap_to(F, c["ditch"], 4); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); Bn = np.cross(T, N); V, Fq = C.ribbon([P + Bn * a + N * b for a, b in ((-0.0075, -0.006), (-0.0070, 0.0004), (-0.004, 0.0022), (0.004, 0.0022), (0.0070, 0.0004), (0.0075, -0.006))], closed=False); mesh2("DITCH", V, Fq, "rubber", smooth=50, fix=False)
    # ---- front wing
    AF, AR = c["AF"], c["AR"]; af = AF[(AF[:, 1] >= Z_BF - 1e-6) | (AF[:, 0] < S.YF)]; af = np.vstack([[(c["af"], Z_BF)], af[af[:, 1] > Z_SILL], [(af[-1, 0], Z_SILL)]]); iA = np.argmin(np.linalg.norm(door - (0.8, 0.80, 0.93), axis=1))
    front_door = SK.side([(0.800, Z_SILL), (0.800, 0.930)])
    foot = np.vstack([front_door[-1:], c["foot"][1:]]); wcorner = c["foot"][-1]
    put("WING", cut(F, WINGP, [np.vstack([front_door, foot[1:], SK.near([wcorner, c["bon_side"][0]], smooth=False), c["bon_side"], c["lamp_top_out"][1:], c["lamp_back"][1:], c["bf_top_out"][1:], SK.side(af), SK.side([(af[-1, 0], Z_SILL), (0.800, Z_SILL)])])]), "paint", True)
    # ---- side with pillars, quarter and tail corner
    i0 = np.argmin(np.hypot(*(D2 - (0.800, 0.300)).T)); d = np.roll(D2, -i0, 0); jt = np.argmin(np.hypot(*(d - (0.800, 0.915)).T));
    up = d[jt:]                                                                                                           # from the top front corner over the roof side down to the rear bottom corner and along the sill
    ar = AR[(AR[:, 1] >= Z_BR - 1e-6) | (AR[:, 0] > S.YR)]; ar = np.vstack([[(ar[0, 0], Z_SILL)], ar[ar[:, 1] > Z_SILL], [(c["ar"], Z_BR)]])
    rear_low = SK.on(RF, [(c["ve"], Z_BR), RF.uv(c["boot_side"][-1])])
    tl = fillet([RF.uv(SK.rear([(x, z), (x + 1e-4, z)])[0]) if q == "r" else RF.uv(SK.side([(x, z), (x + 1e-4, z)])[0]) for q, x, z in (("r", 0.425, 0.728), ("r", 0.425, 0.882), ("s", -1.925, 0.872), ("s", -1.965, 0.728))], 0.016, 7); tail = SK.on(RF, np.vstack([tl, tl[:1]]))[:-1]
    q = fillet(QUARTER, [0.035, 0.040, 0.060, 0.035, 0.035], 9); quarter = SK.side(np.vstack([q, q[:1]]))[:-1]
    loop = np.vstack([SK.side(up), SK.side([(0.800, 0.300), (0.800, Z_SILL)]), SK.side(np.vstack([[(0.800, Z_SILL)], ar])), rear_low[1:], c["boot_side"][::-1][1:], c["r_low"][2:], c["ditch"][::-1][1:], c["w_low"][::-1][1:-2], foot[::-1]])
    put("SIDE", cut(F, MONOP, [loop, quarter, tail], flange=[0.012, 0.010, 0.012], corner=[0.005, 0.0, 0.0]), "paint", True)
    # ---- door below the window, window above
    yb = np.linspace(0.735, -0.4545, 40); low = np.vstack([[(0.800, 0.300), (0.800, 0.922)], np.stack([yb, belt(yb) - 0.004], 1), [(-0.4552, 0.945), (-0.500, 0.300)]]);
    put("DOOR", cut(F, SIDE, [SK.side(np.vstack([low, low[:1]]))[:-1]], corner=0.012), "paint", True)
    upw = fillet([(0.724, 0.956), (0.120, 1.334), (-0.399, 1.368), (-0.448, 0.966)], [0.012, 0.062, 0.040, 0.012], 8); yb = np.linspace(-0.44, 0.712, 30)
    wl = np.vstack([upw[:-9 + 4], np.stack([yb, belt(yb) + 0.004], 1)[1:-1]]); pane("GLASS_DOOR", F, SIDE, SK.side(np.vstack([wl, wl[:1]]))[:-1], 0.012, both=True, seal=0.021); g = SK.side(np.vstack([D2, D2[:1]]))[:-1]; N = SK.normal(g); rim_strip(g, N, [(-0.034, -0.0095), (0.026, -0.0095), (0.026, -0.0125), (-0.034, -0.0125)], 'GAP_DOOR', 'rubber')
    pane("GLASS_QUARTER", F, SIDE, quarter, 0.004, both=True, seal=0.015)
    # ---- front and rear glass
    wsl = sym(c["ws_bot"], c["ws_side"][1:], c["ws_top"][1:]); pane("GLASS_WS", F, WSP, wsl, 0.004, seal=0.016, inner=0.035); pane("GLASS_REAR", F, RGP, sym(c["rg_bot"], c["rg_side"][1:], c["rg_top"][1:]), 0.004, seal=0.016, inner=0.030)
    # ---- cowl
    xx = np.linspace(-0.70, 0.70, 60); a = np.stack([xx, S.ws_y(np.abs(xx), ws_low(xx)) + 0.004, ws_low(xx) - 0.016], 1); b = np.stack([xx, bonnet_rear(xx) + 0.030, S.top(np.abs(xx), bonnet_rear(xx)) - 0.016], 1); V, Fq = C.ribbon([a, (a + b) / 2 - (0, 0, 0.004), b], closed=False); build("COWL", V, Fq[:, ::-1] if np.cross(b[1] - a[1], a[0] - a[1])[2] < 0 else Fq, None, MT["trim"])
    # ---- boot
    put("BOOT", cut(F, BOOTP, [sym(c["rg_bot"], c["boot_side"], SK.on(RF, [RF.uv(c["boot_side"][-1]), (0, Z_BR)])[1:])], corner=0.008), "paint")
    # ---- bumpers
    ff = AF[:len(AF) // 2]; ef = np.stack([np.interp(np.linspace(Z_BF, 0.185, 40), ff[:, 1], ff[:, 0]), np.linspace(Z_BF, 0.185, 40)], 1); ef = SK.side(ef); fr = lambda P: SK.front(np.vstack([P, P[:1]]))[:-1]
    mouth = np.array(fillet([(-0.400, 0.295), (0.400, 0.295), (0.432, 0.478), (-0.432, 0.478)], 0.022, 7)); slot = np.array(fillet([(-0.300, 0.522), (0.300, 0.522), (0.310, 0.562), (-0.310, 0.562)], 0.010, 5)); duct = np.array(fillet([(0.655, 0.285), (0.745, 0.300), (0.760, 0.430), (0.660, 0.440)], 0.018, 6)); ind = np.array(fillet([(0.505, 0.505), (0.742, 0.505), (0.755, 0.552), (0.515, 0.556)], 0.012, 6))
    bl = [fr(mouth), fr(slot), fr(duct), fr(duct * (-1, 1)), fr(ind), fr(ind * (-1, 1))]
    put("BUMPER_F", cut(F, NF, [sym(c["bf_top"], ef[1:], SK.on(NF, [NF.uv(ef[-1]), (0, 0.185)])[1:])] + bl, flange=[0.020, 0.060, 0.030, 0.060, 0.060, 0.012, 0.012], r=[RAD, 0.006, 0.004, 0.006, 0.006, 0.002, 0.002], corner=[0.006] + [0.0] * 6), "paint")
    rr = AR[len(AR) // 2:]; er = np.linspace(Z_BR, 0.290, 30); er = SK.side(np.stack([np.interp(er[::-1], rr[::-1][:, 1], rr[::-1][:, 0])[::-1], er], 1)); put("BUMPER_R", cut(F, RF, [sym(c["br_top"], er[1:], SK.on(RF, [RF.uv(er[-1]), (0, 0.290)])[1:])], flange=0.024, corner=0.006), "paint")
    c.update(tail=tail, quarter=quarter, ind=ind, mouth=mouth, slot=slot, duct=duct); CUTS.update(c)


def core():
    """Dark inside: wheel housings, floor, engine bay; the cabin and the lamps stay hollow."""
    def f(x, y, z):
        a = np.abs(x); d = F(x, y, z) + 0.030
        for A in (S.ARCH_F, S.ARCH_R): d = rmax(d, -np.maximum(np.hypot(y - A["ax"], z - A["zc"]) - 0.412, 0.560 - a), 0.012)
        cab = np.maximum(np.maximum(a - np.where(y > -0.80, 0.70, 0.53), y - 0.72), np.maximum(-1.45 - y, 0.30 - z)); d = np.maximum(d, -cab);
        for lo, hi in (((0.34, 1.62, 0.590), (0.95, 2.3, 0.765)), ((0.40, -2.4, 0.71), (0.95, -1.88, 0.90)), ((0.0, 1.93, 0.28), (0.45, 2.3, 0.57)), ((0.62, 1.70, 0.27), (0.80, 2.1, 0.45)), ((0.22, 1.28, 0.70), (0.50, 1.55, 1.0)), ((0.0, 1.00, 0.44), (0.50, 1.88, 1.0))): d = np.maximum(d, -np.maximum.reduce([lo[0] - a, a - hi[0], lo[1] - y, y - hi[1], lo[2] - z, z - hi[2]]))
        return np.maximum(d, 0.215 - z)
    implicit("CORE", f, (-0.95, S.TAIL, 0.19), (0.95, S.NOSE, 1.10), 0.016, "void", skin=False)


def details():
    c = CUTS; lp = c["lamp_uv"]; nose = lambda x, z: float(S.nose_y(np.array(x), np.array(z)))
    # headlamps: main reflector, inner bowl, corner lamp behind one glass
    lamp("HEAD", F, NF, c["lamp"], depth=0.085, corner=[0.010, 0.012, 0.030, 0.030, 0.012][0], house="lamp_silver", squeeze=0.86)
    bowl("HEAD_A", (0.448, nose(0.448, 0.672) - 0.030, 0.672), (0.06, 1, 0.02), 0.050, depth=0.060); bowl("HEAD_B", (0.572, nose(0.572, 0.668) - 0.030, 0.668), (0.12, 1, 0.02), 0.050, depth=0.060); bowl("HEAD_C", (0.700, nose(0.700, 0.660) - 0.030, 0.660), (0.55, 1, 0.0), 0.034, depth=0.040, bulb=False)
    # grille
    x1 = 0.372; g = SK.front([(-x1 - 0.01, Z_BF - 0.02), (x1 + 0.01, Z_BF - 0.02), (x1 + 0.01, Z_NOSE + 0.012), (-x1 - 0.01, Z_NOSE + 0.012), (-x1 - 0.01, Z_BF - 0.02)])[:-1]; put("GRILLE_BACK", cut(F, NF, [g], off=-0.042, gap=0, r=0, flange=0, corner=0.002), "void")
    for z in np.linspace(0.622, 0.722, 5): x = np.linspace(-x1, x1, 70); y = S.nose_y(np.abs(x), np.full(70, z)); rows = [np.stack([x, y - a, np.full(70, z + b)], 1) for a, b in ((0.016, -0.0035), (0.012, 0.0), (0.016, 0.0035), (0.040, 0.0045), (0.040, -0.0045))]; V, Fq = C.ribbon(rows + rows[:1], closed=False); build("SLAT", V, C.fix_flip(V, Fq), None, MT["mesh"], smooth=35)
    b = rk.lathe("BADGE", [(0.0, 0.003), (0.028, 0.003), (0.031, 0.006), (0.036, 0.006), (0.038, 0.0), (0.038, -0.01)], MT["black_gloss"], 48); b.data.transform(Matrix.Scale(1.5, 4, (1, 0, 0)) @ Matrix.Scale(0.95, 4, (0, 1, 0))); b.matrix_world = rk.frame_matrix((0, nose(0, 0.672) - 0.010, 0.672), (0, 1, 0.12)); st = [(r * math.sin(a), r * math.cos(a)) for i in range(8) for r, a in ((0.026 if i % 2 == 0 else 0.0085, i * math.pi / 4),)]; o = rk.plate("BADGE_STAR", [st], 0.004, 0.0006, MT["chrome"]); o.matrix_world = rk.frame_matrix((0, nose(0, 0.672) - 0.005, 0.672), (0, 1, 0.12))
    # bumper: mesh behind the openings, fog lamp lids, indicators, splitter
    for nm, h, d in (("MOUTH", c["mouth"], 0.075), ("SLOT", c["slot"], 0.055)): q = h * 1.0; ctr = q.mean(0); q = ctr + (q - ctr) * 1.03; put("MESH_" + nm, cut(F, NF, [SK.front(np.vstack([q, q[:1]]))[:-1]], off=-d, gap=0, r=0, flange=0, corner=0.0), "mesh")
    uf = NF.uv(SK.front([(0.545, 0.385), (0.546, 0.385)])[0]); disc_on(F, NF, uf, 0.0635, 0.010, "paint", "FOG_LID", squash=1.18, round_=0.007)
    for k in range(3): a = 2.1 * k + 0.5; p = SK.on(NF, [uf + (0.052 * math.cos(a), 0.062 * math.sin(a)), uf + (0.0521 * math.cos(a), 0.062 * math.sin(a))])[0]; n = SK.normal(p)[0]; [rk.fastener("button", 0.010, tuple((p + n * 0.0105) * (s, 1, 1)), tuple(n * (s, 1, 1)), MT["steel"]) for s in (1, -1)]
    q = SK.front(np.vstack([c["ind"], c["ind"][:1]]))[:-1]; lamp("IND", F, NF, q, depth=0.030, corner=0.002, lens="lens_amber", house="chrome", off=-0.004)
    lip = lambda x, y, z: rmax(rmax(S.F_lower(np.abs(x), y, np.full_like(z, 0.245)) - 0.026, z - 0.198, 0.004), np.maximum(0.180 - z, 1.665 - y), 0.004); implicit("SPLITTER", lip, (-0.93, 1.64, 0.17), (0.93, 2.20, 0.205), 0.0060, "carbon")
    # skirts between the wheels
    ya, yb = S.YR + 0.402, S.YF - 0.404; put("SKIRT", cut(F, SIDE, [SK.side([(yb, 0.200), (yb, 0.268), (ya, 0.268), (ya, 0.200), (yb, 0.200)])[:-1]], off=0.011, gap=0, r=0.004, flange=0.03, corner=0.012), "paint", True)
    # bonnet and roof
    scoop("BONNET_SCOOP", S.top, 1.330, 0.985, 0.200, 0.040, 0.035); scoop("ROOF_SCOOP", S.roof_z, -0.020, -0.360, 0.155, 0.050, 0.030)
    p = SK.top([(0.545, 1.80), (0.546, 1.80)])[0]; pin(p, SK.normal(p)[0], "steel")
    mirror_shell((0.905, 0.640, 1.005), arm=(0.745, 0.690, 0.955)); wiper(S, (-0.30, 0.948), (-0.12, 1.040), 0.27, 0.10); wiper(S, (0.22, 0.948), (0.36, 1.020), 0.22, 0.02, "WIPER2"); aerial(S, 0.0, -0.78, 0.30)
    # door handles, side repeaters
    h = np.array(fillet([(-0.280, 0.812), (-0.425, 0.812), (-0.425, 0.850), (-0.280, 0.850)], 0.012, 5)); put("HANDLE", cut(F, SIDE, [SK.side(np.vstack([h, h[:1]]))[:-1]], off=0.0045, gap=0, r=0.004, flange=0.008, corner=0.0), "trim", True)
    uv = SIDE.uv(SK.side([(0.893, 0.610), (0.894, 0.610)])[0]); disc_on(F, SIDE, uv, 0.017, 0.004, "lens_amber", "REPEATER", round_=0.003, flange=0.006)
    # tail lamps: red, clear band, amber
    tl = c["tail"]; U = RF.uv(tl); u0, u1 = U[:, 0].min(), U[:, 0].max(); z0, z1 = U[:, 1].min(), U[:, 1].max(); inner = abs(u0) < abs(u1); f = lambda t: u0 + (u1 - u0) * (t if inner else 1 - t)
    for nm, a, b, mt in (("TAIL_IN", 0.0, 0.40, "lens_red"), ("TAIL_MID", 0.405, 0.56, "lens"), ("TAIL_OUT", 0.565, 1.0, "lens_red")): r = SK.on(RF, [(f(a), z0), (f(b), z0), (f(b), z1), (f(a), z1), (f(a), z0)])[:-1]; lamp(nm, F, RF, r, depth=0.050, corner=0.010, lens=mt, house="lamp_silver", off=-0.002, squeeze=0.92)
    for t, m in ((0.20, "tail_on"), (0.78, "tail_on")): q = RF.uv(tl)[0]; P = SK.on(RF, [(f(t), (z0 + z1) / 2), (f(t) + 1e-4, (z0 + z1) / 2)])[0]; n = SK.normal(P)[0]; bowl("TAIL_B", P - n * 0.014, n, 0.044, depth=0.026, bulb=False, m="chrome")
    # rear wing: blade on two uprights, end plates
    zw = 1.255; sec = airfoil(-1.850, -2.130, zw, zw + 0.052, 0.016, -0.020); wing("WING_BLADE", sec, np.linspace(-0.665, 0.665, 41), lambda x: (0.0, 0.012 * (1 - (x / 0.665) ** 2), 1.0)); s2 = airfoil(-1.905, -2.045, zw - 0.105, zw - 0.090, 0.009, -0.006); wing("WING_LOW", s2, np.linspace(-0.665, 0.665, 21))
    ep = fillet([(-1.800, zw + 0.020), (-1.870, zw - 0.170), (-2.060, zw - 0.190), (-2.165, zw - 0.060), (-2.175, zw + 0.085), (-1.960, zw + 0.075)], [0.05, 0.05, 0.05, 0.04, 0.02, 0.05], 7); plate_x("WING_END", ep, 0.670, 0.014, "paint", bev=0.004)
    zd = lambda y: float(S.top(np.array(0.46), np.array(y))) - 0.004; up = fillet([(-1.740, zd(-1.74)), (-1.990, zd(-1.99)), (-2.060, zw + 0.010), (-1.900, zw + 0.008)], [0.004, 0.004, 0.02, 0.02], 5); plate_x("WING_STAND", up, 0.460, 0.018, "paint", bev=0.005)
    flaps(S); tube2("EXHAUST", [(0.43, -1.85, 0.285), (0.43, -2.235, 0.290)], 0.045, "exhaust", both=False, seg=32); rk.cyl("EXHAUST_IN", 0.040, 0.004, (0.43, -2.234, 0.290), (math.pi / 2, 0, 0), MT["void"], 32)
    for y, z, s in ((nose(0.300, 0.265) - 0.004, 0.262, 1), (float(S.tail_y(np.array(0.3), np.array(0.33))) + 0.004, 0.330, -1)): o = rk.sweep("TOW", [(-0.30 + 0.0, y + s * (0.006 + 0.030 * math.sin(a)), z + 0.030 * math.cos(a)) for a in np.linspace(0, 2 * math.pi, 28)[:-1]], prof=rk.rrect(0.012, 0.022, 0.004, 3), closed=True, m=MT["red"])
    banner(F, WSP, SK, 1.258, 1.336, 0.545, 0.500); names(F, SK, -1.040, -0.600, 1.105, 1.225)
