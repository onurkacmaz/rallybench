"""Livery atlas: five straight views of the car in one 8192 px square. Units of the drawing are millimetres."""
import numpy as np
A = 8192.0; SS, ST, SF = 1.5, 1.25, 1.0                                          # px per mm: sides, top, ends
U0, U1, ZT, ZB, X1 = -2300.0, 2250.0, 1640.0, 150.0, 1000.0
ROW = dict(R=10.0, L=2260.0, T=4510.0); COLF, ROWF, ROWB = 6860.0, 10.0, 2050.0; ZF = 1330.0; SW, ROWW = 1.4, 7040.0         # wing parts lie in the strip at the bottom; # the ends show z up to 1.48 m, turned by 90 degrees


def px(chart, x, y, z):
    x, y, z = x * 1000, y * 1000, z * 1000
    if chart == "R": return 10 + (y - U0) * SS, ROW["R"] + (ZT - z) * SS
    if chart == "L": return 10 + (-y + U1) * SS, ROW["L"] + (ZT - z) * SS
    if chart == "T": return 10 + (y - U0) * ST, ROW["T"] + (x + X1) * ST
    if chart in "WV": return (10 + (y + 2300) * SW, ROWW + (1650 - z) * SW) if chart == "W" else (1510 + (-y - 1250) * SW, ROWW + (1650 - z) * SW)       # end plates seen from the right, from the left
    if chart == "P": return 3010 + (x + 720) * SW, ROWW + (-y - 1380) * SW                                                              # blade from above, read from behind
    if chart == "S": return 5200 + 0 * x, ROWW + 100 + 0 * x                                                                           # plain field
    return COLF + (z - ZB) * SF, (ROWF if chart == "F" else ROWB) + ((-x if chart == "F" else x) + X1) * SF


def choose(P, N, name=""):
    """Chart per face from its centre and normal."""
    k = np.argmax(np.abs(N) * [1.0, 1.0, 1.05], 1); out = np.where(P[:, 0] > 0, 0, 1); out[k == 2] = 2; e = (k == 1) & ((P[:, 1] > 1.45) | (P[:, 1] < -1.35)); out[e] = np.where(P[e, 1] > 0, 3, 4)
    under = (k == 2) & (P[:, 2] < 0.55); out[under] = np.where(P[under, 0] > 0, 0, 1)
    sh = (k == 2) & (np.abs(P[:, 0]) > 0.60) & (P[:, 1] < 0.95); out[sh] = np.where(P[sh, 0] > 0, 0, 1)
    if name.startswith(("BONNET", "ROOF")) and "SCOOP" not in name: out[:] = 2
    if name.startswith("BUMPER_F"): out[(k == 2) & (P[:, 1] > 1.45) & (P[:, 2] > 0.55)] = 3                                     # its upper edges do not take the stripes of the bonnet
    if name.startswith(("DOOR", "SKIRT")): out[:] = np.where(P[:, 0] > 0, 0, 1)
    if name.startswith("WS_BANNER"): out[:] = 3
    if name.startswith(("BOOT", "HATCH")): out[(k == 1)] = 4
    if name.startswith("FOG"): out[:] = 3
    if name.startswith("WING_END"): out[:] = np.where(N[:, 0] > 0, 5, 6)
    if name.startswith("WING_BLADE"): out[:] = np.where(N[:, 2] > 0, 7, 8)
    if name.startswith(("WING_STAND", "WING_LOW", "LOUVRE")): out[:] = 8
    return out


def uv(P, chart):
    U = np.zeros((len(P), 2))
    for i, c in enumerate("RLTFBWVPS"):
        k = chart == i
        if k.any(): a, b = px(c, P[k, 0], P[k, 1], P[k, 2]); U[k] = np.stack([a / A, 1 - b / A], 1)
    return U


def groups():
    """SVG transforms that map each view (mm, x to the right, y down as the viewer sees it) into the atlas."""
    return dict(R=f"translate({10 - U0 * SS},{ROW['R'] + ZT * SS}) scale({SS})", L=f"translate({10 + U1 * SS},{ROW['L'] + ZT * SS}) scale({SS})", T=f"translate({10 - U0 * ST},{ROW['T'] + X1 * ST}) scale({ST})",
                F=f"translate({COLF - ZB * SF},{ROWF + X1 * SF}) rotate(90) scale({SF})".replace("rotate(90)", "matrix(0,1,-1,0,0,0)"), B=f"translate({COLF - ZB * SF},{ROWB + X1 * SF}) matrix(0,1,-1,0,0,0) scale({SF})",
                W=f"translate({10 + 2300 * SW},{ROWW + 1650 * SW}) scale({SW})", V=f"translate({1510 - 1250 * SW},{ROWW + 1650 * SW}) scale({SW})", P=f"translate({3010 + 720 * SW},{ROWW - 1380 * SW}) scale({SW})", S=f"translate(5000,{ROWW})")
