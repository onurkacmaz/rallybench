"""Tyres and brakes of the film's car (car_wheels.py), rims of our own."""
import math, glob, numpy as np, bpy
from mathutils import Matrix
import kit as K
from kit import *
import car_mats, car_trim as T, car_wheels as W

FONTS = [f for f in glob.glob("/usr/share/fonts/**/*.ttf", recursive=True)]
pick = lambda *k: next((f for w in k for f in FONTS if w in f), None)
RIMS = dict(hoshi=dict(n=6, w0=0.0190, w1=0.0225, r0=0.080, r1=0.1610, col=(0.46, 0.270, 0.060), metal=0.75, rough=0.30, spine=0.0030, dish=0.012), kobold=dict(n=10, w0=0.0100, w1=0.0125, r0=0.074, r1=0.1590, col=(0.72, 0.73, 0.72), metal=0.0, rough=0.30, spine=0.0045, dish=0.020))


def face(r, a, q):
    s = 2 * math.pi / q["n"]; d = r * np.abs(np.sin(((a / s + 0.5) % 1.0 - 0.5) * s)); h = 0.0500 - (0.010 + q["dish"]) * sstep(0.055, 0.105, r) + (0.016 + q["dish"]) * sstep(0.085, 0.176, r); w = sstep(0.060, 0.092, r) * (1 - sstep(0.142, 0.168, r))
    return h + q["spine"] * w * (1 - sstep(0.0020, 0.0160, d)) + 0.0018 * (1 - sstep(0.0370, 0.0430, r)) - 0.0016 * sstep(0.1655, 0.1690, r)


def rim(q, m):
    n, s = q["n"], 2 * math.pi / q["n"]; PX = Planar((0, 0, 0), (0, 1, 0), (0, 0, 1), 0.20, 0.30); Fx = lambda x, y, z: x - face(np.hypot(y, z) + 1e-9, np.arctan2(y, z), q); ring = np.array(rk.circle(0, 0, 0.1735, 220)); wins = []
    for i in range(n):
        a0 = (i + 0.5) * s; r0, r1, w0, w1 = q["r0"], q["r1"], q["w0"], q["w1"]; h0, h1 = s / 2 - math.asin(min(0.99, w0 / r0)), s / 2 - math.asin(w1 / r1); arc = [(r1, a) for a in np.linspace(-h1, h1, 9)]; pts = [(r0, h0), (r0 * 0.99, 0), (r0, -h0)]; P = [(r * math.sin(a0 + a), r * math.cos(a0 + a)) for r, a in arc + pts]; wins.append(dense(fillet(P, [0.010] + [0] * 7 + [0.010, 0.0065, 0.01, 0.0065], 6), 0.005))
    lugs = [np.array(rk.circle(0.0540 * math.sin(a), 0.0540 * math.cos(a), 0.0128, 28)) for a in (2 * math.pi * k / 5 + 0.31 for k in range(5))]; bore = np.array(rk.circle(0, 0, 0.0300, 48))
    p = panel(Surface(Fx, PX), [ring] + wins + lugs + [bore], r=[0.0] + [0.0036] * n + [0.0022] * 5 + [0.0012], flange=[0.0] + [0.026] * n + [0.012] * 5 + [0.004], tuck=-0.10, H=0.012, hmin=0.002, tol=11, etol=1.4, lmax=0.015, edge_h=0.006, seg=3, px=0.001)
    e = float(face(0.1735, 0.0, q)); o = [build("RIM_FACE", p.V, p.F, p.N, m), W.lathe_x("RIM_BARREL", [(0.1735, e), (0.1752, e + 0.0012), (0.1765, e + 0.0060), (0.1772, 0.0700), (0.1800, 0.0752), (0.1850, 0.0778), (0.1895, 0.0800), (0.1935, 0.0828), (0.1962, 0.0838), (0.1970, 0.0822), (0.1966, 0.0795), (0.1935, 0.0782), (0.1905, 0.0765), (0.1895, 0.0560), (0.1790, 0.0480), (0.1690, 0.0380), (0.1690, 0.0080), (0.1830, -0.0060), (0.1895, -0.0500), (0.1905, -0.0765), (0.1966, -0.0795), (0.1970, -0.0822), (0.1935, -0.0830), (0.1880, -0.0800), (0.1830, -0.0480), (0.1775, -0.0080), (0.1640, 0.0060), (0.1640, 0.0360), (0.1700, 0.0430)], m, 160, smooth=40), W.lathe_x("RIM_PAD", [(0.030, 0.022), (0.078, 0.022), (0.081, 0.026), (0.081, 0.036)], m, 56)]
    for k in range(5): a = 2 * math.pi * k / 5 + 0.31; b = rk.lathe("NUT", [(0, 0.050), (0.0085, 0.050), (0.0108, 0.047), (0.0108, 0.033)], MT["steel"], 6, smooth=20); b.data.transform(Matrix.Translation((0, 0.0540 * math.sin(a), 0.0540 * math.cos(a))) @ W.Z2X); o.append(b)
    o.append(W.lathe_x("CAP", [(0.0296, 0.040), (0.0296, 0.0500), (0.0270, 0.0528), (0.0150, 0.0536), (0, 0.0538)], MT["black_gloss"], 48)); return rk.join(o, "RIM")


def make(car, S, steer=0.0, fast=False):
    q = RIMS[car]; T.MT.clear(); T.MT.update(car_mats.make()); W.FONT, W.FONT2 = pick("Inter-Black", "Inter-ExtraBold", "LiberationSans-Bold", "DejaVuSans-Bold"), pick("LiberationSans-Bold", "DejaVuSans-Bold"); m = rk.M("RIM_" + car, q["col"], q["rough"], q["metal"], Coat_Weight=0.6, Coat_Roughness=0.06).mat
    parts = [W.tyre(), rim(q, m)]; brake = list(W.disc()) + list(W.caliper()); brake = [rk.join(brake, "BRAKE")]
    if car == "kobold":                                                          # coloured edge on the rim
        parts.append(W.lathe_x("RIM_EDGE", [(0.1800, 0.0756), (0.1850, 0.0784), (0.1897, 0.0807), (0.1935, 0.0835)], MT["accent"], 160))
    for y, st, nm in ((S.YF, steer, "F"), (S.YR, 0.0, "R")):
        for sx in (1, -1):
            hub = rk.empty(f"HUB_{nm}{'R' if sx > 0 else 'L'}", (sx * S.TRACK, y, S.TYRE_R), (0, 0, math.radians(-st) + (0 if sx > 0 else math.pi))); spin = rk.empty(hub.name + "_SPIN", rot=(0.7 * sx + y, 0, 0), parent=hub)
            for o in parts + brake: c = bpy.data.objects.new(o.name + "_" + hub.name[4:], o.data); rk.COL.objects.link(c); c.parent = spin if o in parts else hub; o in brake and sx < 0 and setattr(c, "rotation_euler", (0, 0, 0))
    for o in parts + brake: bpy.data.objects.remove(o)
