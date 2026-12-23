"""Small vocabulary for the implicit bodies: smooth curves, soft edges, blisters. No Blender in here."""
import numpy as np
from scipy.interpolate import CubicSpline


def curve(*pts):
    """C2 curve through (t, value) points, straight beyond both ends."""
    P = np.array(sorted(pts), float); s = CubicSpline(P[:, 0], P[:, 1], bc_type="natural"); a, b = P[0, 0], P[-1, 0]; fa, fb, da, db = float(s(a)), float(s(b)), float(s(a, 1)), float(s(b, 1))

    def f(t):
        t = np.asarray(t, float); q = np.clip(t, a, b)
        return s(q) + np.where(t < a, (t - a) * da, 0) + np.where(t > b, (t - b) * db, 0)
    f.pts = P; return f


def rmax(a, b, r, p=2.35):
    """Convex edge of radius r between two surfaces (p > 2: curvature starts at zero, no break in the highlights)."""
    if np.isscalar(r) and r <= 0: return np.maximum(a, b)
    u, v = np.maximum(a + r, 0.0), np.maximum(b + r, 0.0)
    return np.minimum(np.maximum(a, b), -r) + (u ** p + v ** p) ** (1.0 / p)


def rmin(a, b, r, p=2.35): return -rmax(-a, -b, r, p)


def spos(t, w):
    """Smooth max(0, t) with a transition of +-w."""
    q = np.clip((t + w) / (2 * w), 0.0, 1.0); return np.where(t >= w, t, 2 * w * (q ** 3 - 0.5 * q ** 4))


def sstep(a, b, x):
    q = np.clip((np.asarray(x, float) - a) / (b - a), 0.0, 1.0); return q * q * q * (q * (6 * q - 15) + 10)


def arch(ax, zc, rx, rz, n=2.2, m=110, z_end=None):
    """Upper half of a wheel opening in (y, z), front to rear, with straight legs down to z_end."""
    a = np.linspace(0, np.pi, m); c, s = np.cos(a), np.sin(a); P = np.stack([ax + rx * np.sign(c) * np.abs(c) ** (2 / n), zc + rz * np.abs(s) ** (2 / n)], 1)
    return P if z_end is None else np.vstack([[(ax + rx, z_end)], P, [(ax - rx, z_end)]])
