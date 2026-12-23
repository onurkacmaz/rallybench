"""HOSHI 22R: rounded late-nineties turbo coupe, implicit skin F(x, y, z), metres, negative inside. +X right, +Y forward, Z up, origin between the axles."""
import numpy as np
from forms import curve, rmax, rmin, spos, sstep, arch

YF, YR, TRACK, TYRE_R = 1.23, -1.23, 0.780, 0.325                                      # axles, track and tyres of the VARG R4: physics, tracks and spray stay the same
NOSE, TAIL = 2.125, -2.160

W = curve((2.2, 0.735), (1.75, 0.772), (1.2, 0.795), (0.4, 0.808), (-0.4, 0.812), (-1.2, 0.800), (-1.8, 0.765), (-2.25, 0.715))
SEC = curve((0.18, 0.062), (0.30, 0.030), (0.44, 0.009), (0.60, 0.0), (0.72, 0.004), (0.84, 0.020), (0.95, 0.046), (1.08, 0.095))
DECK = curve((2.15, 0.690), (1.95, 0.752), (1.65, 0.822), (1.30, 0.880), (0.95, 0.926), (0.55, 0.958), (-0.2, 0.978), (-0.9, 0.990), (-1.5, 1.006), (-1.85, 1.008), (-2.2, 0.990))
CROWN = curve((2.1, 0.070), (1.5, 0.062), (0.9, 0.044), (0.0, 0.036), (-1.2, 0.034), (-2.1, 0.040))
PN = curve((0.16, -0.012), (0.235, 0.006), (0.32, 0.004), (0.44, 0.0), (0.545, -0.012), (0.585, -0.040), (0.625, -0.064), (0.70, -0.092), (0.80, -0.150))
PT = curve((0.24, 0.045), (0.34, 0.010), (0.46, 0.0), (0.57, 0.004), (0.625, 0.030), (0.68, 0.046), (0.85, 0.050), (0.96, 0.066), (1.06, 0.100))
ROOF = curve((0.40, 1.300), (0.12, 1.383), (-0.18, 1.424), (-0.50, 1.434), (-0.85, 1.412), (-1.15, 1.362), (-1.45, 1.290))
GX = curve((0.86, 0.776), (0.95, 0.756), (1.08, 0.720), (1.22, 0.668), (1.34, 0.606), (1.44, 0.535))
BELT = curve((0.95, 0.925), (0.2, 0.945), (-0.6, 0.960), (-1.4, 0.978))


def flare(y, z, ax, a, r0, r1, fwd, aft, up):
    """Round blister over a wheel, stretched forwards, backwards and upwards."""
    d = y - ax; d = np.where(d > 0, d / fwd, d / aft); h = np.maximum(z - 0.335, 0) / up; return a * (1 - sstep(r0, r1, np.hypot(d, h)))


def XS(y, z):
    s = W(y) - SEC(z)
    s = s + flare(y, z, YF, 0.080, 0.385, 0.640, 1.05, 1.02, 0.94) + flare(y, z, YR, 0.086, 0.385, 0.700, 1.16, 1.02, 0.98)
    return s - 0.030 * spos(0.300 - z, 0.010)


def top(x, y):
    u = x / 0.78; h = DECK(y) - CROWN(y) * (u * u + 0.35 * u ** 6)
    bonnet = sstep(0.80, 1.05, y); h = h + 0.012 * bonnet * (1 - sstep(0.500, 0.550, x + 0.12 * (y - 1.4))) * (1 - 0.8 * sstep(1.75, 2.05, y))       # raised middle of the bonnet
    return h


def nose_y(x, z): u = x / 0.75; return NOSE + PN(z) - 0.085 * u * u - 0.150 * u ** 4
def tail_y(x, z): u = x / 0.75; return TAIL + PT(z) + 0.050 * u * u + 0.070 * u ** 5


def F_lower(x, y, z):
    a = rmax(x - XS(y, z), z - top(x, y), 0.070, 2.2); a = rmax(a, y - nose_y(x, z), 0.055); return rmax(a, tail_y(x, z) - y, 0.050)


def ws_y(x, z):
    v = (z - 0.940) / 0.445; return 0.905 - 0.790 * v + 0.030 * 4 * v * (1 - v) - (0.190 - 0.090 * np.clip(v, -0.3, 1.3)) * (x / 0.70) ** 2


def rg_y(x, z):
    v = (z - 1.020) / 0.360; return -1.625 + 0.640 * v - 0.030 * 4 * v * (1 - v) + (0.130 - 0.040 * np.clip(v, -0.3, 1.3)) * (x / 0.62) ** 2


def roof_z(x, y): u = x / 0.58; return ROOF(y) - 0.034 * u * u - 0.016 * u ** 6
def side_x(y, z): d = y + 0.30; return GX(z) - 0.030 * np.maximum(d, 0) ** 2 - 0.050 * np.maximum(-d - 0.25, 0) ** 2


def F_green(x, y, z):
    a = rmax((x - side_x(y, z)) * 0.93, (y - ws_y(x, z)) * 0.50, 0.050); a = rmax(a, (z - roof_z(x, y)) * 0.98, 0.050); a = rmax(a, (rg_y(x, z) - y) * 0.47, 0.060)
    return np.maximum(a, 0.80 - z)


def F_body(x, y, z): x = np.abs(x); return rmin(F_lower(x, y, z), F_green(x, y, z), 0.022)


ARCH_F, ARCH_R = dict(ax=YF, zc=0.330, rx=0.390, rz=0.392), dict(ax=YR, zc=0.330, rx=0.388, rz=0.386)
