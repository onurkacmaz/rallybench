"""KOBOLD RX43: short modern three-door hatchback on wide box arches. Same conventions as hoshi_shape."""
import numpy as np
from forms import curve, rmax, rmin, spos, sstep, arch

YF, YR, TRACK, TYRE_R = 1.23, -1.23, 0.780, 0.325
NOSE, TAIL = 2.020, -1.830

W = curve((2.1, 0.775), (1.7, 0.815), (1.2, 0.812), (0.4, 0.818), (-0.4, 0.822), (-1.2, 0.812), (-1.7, 0.780), (-2.0, 0.745))
DECK = curve((2.05, 0.730), (1.90, 0.812), (1.65, 0.888), (1.35, 0.948), (1.05, 0.994), (0.70, 1.020), (0.0, 1.030), (-0.8, 1.060), (-1.5, 1.090), (-2.0, 1.105))
CROWN = curve((2.0, 0.085), (1.5, 0.074), (1.0, 0.062), (0.4, 0.074), (-0.5, 0.055), (-1.5, 0.040))
LINE = curve((2.0, 0.775), (1.5, 0.822), (0.8, 0.862), (0.0, 0.900), (-0.8, 0.945), (-1.6, 0.985), (-2.0, 1.000))                      # shoulder line, rising to the rear
LOW = curve((1.2, 0.395), (0.8, 0.400), (0.0, 0.425), (-0.8, 0.470), (-1.2, 0.500))                                              # crease above the sill
PN = curve((0.16, -0.045), (0.24, -0.005), (0.34, 0.004), (0.48, 0.0), (0.60, -0.010), (0.68, -0.026), (0.74, -0.055), (0.80, -0.100), (0.88, -0.190))
PT = curve((0.24, 0.060), (0.36, 0.012), (0.50, 0.0), (0.62, 0.006), (0.70, 0.030), (0.80, 0.048), (0.95, 0.066), (1.05, 0.090), (1.20, 0.160))
ROOF = curve((0.45, 1.330), (0.15, 1.412), (-0.15, 1.448), (-0.50, 1.456), (-0.90, 1.436), (-1.30, 1.392), (-1.70, 1.330))
GX = curve((0.86, 0.800), (0.96, 0.776), (1.08, 0.744), (1.22, 0.700), (1.34, 0.648), (1.45, 0.578))
BELT = curve((1.00, 0.945), (0.6, 0.955), (0.0, 0.985), (-0.6, 1.030), (-1.2, 1.085), (-1.6, 1.125))


def XS(y, z):
    q = z - LINE(y); l = LOW(y); mid = np.clip((LINE(y) - z) / (LINE(y) - l), 0, 1.6)
    s = W(y) - 0.120 * spos(q, 0.010) - 0.55 * np.maximum(q, 0) ** 2 - 0.016 * np.sin(np.pi * np.clip(mid, 0, 1)) ** 2 * sstep(1.25, 0.55, y) * sstep(-1.3, -0.7, y)       # hollow door between two creases
    return s - 0.20 * spos(l - z, 0.014) - 0.04 * spos(0.290 - z, 0.010)


def top(x, y):
    u = x / 0.80; h = DECK(y) - CROWN(y) * (u * u + 0.45 * u ** 6); b = sstep(0.95, 1.20, y)
    e = 0.440 - 0.150 * (y - 1.1); return h + 0.014 * b * (1 - sstep(e - 0.020, e + 0.020, x)) * (1 - 0.7 * sstep(1.75, 1.98, y))                        # two folds that run towards the grille


def nose_y(x, z): u = x / 0.76; return NOSE + PN(z) - 0.085 * u * u - 0.125 * u ** 4
def tail_y(x, z): u = x / 0.76; return TAIL + PT(z) + 0.050 * u * u + 0.080 * u ** 5


def F_lower(x, y, z):
    a = rmax(x - XS(y, z), z - top(x, y), 0.055, 2.2); a = rmax(a, y - nose_y(x, z), 0.060); return rmax(a, tail_y(x, z) - y, 0.055)


def box_flare(x, y, z, ax, face, e_f, e_r, ztop, kf, kr, fall):
    """Bolt-on arch: flat face, folded shoulder, slanted flanks."""
    d = y - ax; f = face - 0.030 * d * d - 0.050 * spos(z - (ztop - 0.075), 0.035) - 0.020 * spos(0.42 - z, 0.05); p1 = x - f
    p2 = (z - (ztop - fall * d * d / 0.25) - 0.42 * (face - x)) * 0.92
    p3 = (kf * (d - e_f + 0.35 * np.maximum(z - 0.45, 0)) + x - face) / np.sqrt(1 + kf ** 2); p4 = (kr * (-d - e_r + 0.35 * np.maximum(z - 0.45, 0)) + x - face) / np.sqrt(1 + kr ** 2)
    return np.maximum(rmax(p1, rmax(p2, np.maximum(p3, p4), 0.060), 0.016), 0.72 - x)


FL_F = dict(ax=YF, face=0.908, e_f=0.430, e_r=0.438, ztop=0.800, kf=0.50, kr=1.7, fall=0.050)
FL_R = dict(ax=YR, face=0.908, e_f=0.505, e_r=0.450, ztop=0.815, kf=1.10, kr=0.90, fall=0.045)


def F_flares(x, y, z):
    return np.minimum(rmax(box_flare(x, y, z, **FL_F), y - nose_y(np.minimum(x, 0.80), z) + 0.004, 0.030), rmax(box_flare(x, y, z, **FL_R), tail_y(np.minimum(x, 0.80), z) - y + 0.004, 0.030))


def ws_y(x, z):
    v = (z - 1.005) / 0.405; return 1.075 - 0.950 * v + 0.034 * 4 * v * (1 - v) - (0.235 - 0.120 * np.clip(v, -0.3, 1.3)) * (x / 0.72) ** 2


def rg_y(x, z):
    v = (z - 1.060) / 0.300; return -1.735 + 0.245 * v - 0.014 * 4 * v * (1 - v) + (0.085 + 0.010 * np.clip(v, -0.3, 1.3)) * (x / 0.62) ** 2 + 0.05 * (x / 0.62) ** 6


def roof_z(x, y): u = x / 0.62; return ROOF(y) - 0.030 * u * u - 0.016 * u ** 6
def side_x(y, z): d = y + 0.10; return GX(z) - 0.030 * np.maximum(d, 0) ** 2 - 0.030 * np.maximum(-d - 0.3, 0) ** 2


def F_green(x, y, z):
    a = rmax((x - side_x(y, z)) * 0.94, (y - ws_y(x, z)) * 0.40, 0.045); a = rmax(a, (z - roof_z(x, y)) * 0.98, 0.045); a = rmax(a, (rg_y(x, z) - y) * 0.78, 0.055)
    return np.maximum(np.maximum(a, 0.90 - z), (tail_y(x, z) - y) + 0.035)


def F_body(x, y, z): x = np.abs(x); return rmin(rmin(F_lower(x, y, z), F_flares(x, y, z), 0.012), F_green(x, y, z), 0.016)


ARCH_F, ARCH_R = dict(ax=YF, zc=0.332, rx=0.402, rz=0.402), dict(ax=YR, zc=0.332, rx=0.398, rz=0.396)
