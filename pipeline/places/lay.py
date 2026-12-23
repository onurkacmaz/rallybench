"""A new road out of pieces of the old one.

The stage is cut where the road is straight and level; the pieces are turned, some are driven the other way round, and put behind each other in another order. Every piece stays as it is (nothing is mirrored, so signs can be read and trees stand upright),
therefore light, ground, plants and things to hit still fit together inside of a piece; only over the joints heights are blended. First and last piece stay in front and at the end: there stand the boards of start and finish.

A layout is a list of (s0, s1, back). Lay(...).map(s, d) gives piece, new s and d, and the turn of the piece; Lay.move(P, piece) puts world places of a piece into the new world."""
import json, os
import numpy as np
from scipy.spatial import cKDTree

STAGE = os.path.join(os.environ["BUILD_DIR"], "stage")                       # unpacked packs: node pipeline/lib/unpack.mjs public/assets/stage/track.pack BUILD_DIR/stage/track ...
CHUNK, BLEND, TILT = 9.6, 25.0, 14.0                                         # length of a chunk of the road; metres over which the ground of two pieces is blended on each side of a joint, and the slope of the road
DT = {"f32": "<f4", "i16": "<i2", "u8": "u1", "u32": "<u4", "u16": "<u2", "i8": "i1"}


def load(name):
    """meta and arrays of an unpacked pack."""
    q = os.path.join(STAGE, name); j = json.load(open(q + "/meta.json")); return j["meta"], {k: np.fromfile(f"{q}/{k}.bin", DT[e["dtype"]]).reshape(e["shape"]) for k, e in j["arrays"].items()}


CUTS = [0.0, 38.4, 172.8, 307.2, 547.2, 604.8, 912.0, 1161.6, 1286.4, 1363.2, 1604.0]
step = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


class Lay:
    def __init__(self, order, meta=None, arrays=None):
        """order: numbers of the pieces between the first and the last, negative = driven the other way round, for example [5, -2, 3]."""
        self.meta, self.a = (meta, arrays) if meta else load("track"); a = self.a; n = len(CUTS) - 1; self.pieces = [(0, False)] + [(abs(k), k < 0) for k in order] + [(n - 1, False)]; assert sorted(p for p, _ in self.pieces) == list(range(n)), "every piece once"
        X, Y, Z, H = (a[k].astype(np.float64) for k in ("x", "y", "z", "head")); self.ds = ds = self.meta["ds"]; self.L = CUTS[-1]; self.old = np.stack([X, Y], 1); sl = np.gradient(Z, ds)
        self.at = []; self.start = []; self.piece_of = np.full(len(X), -1); out = {k: np.zeros(len(X)) for k in ("x", "y", "z", "head")}; self.src = np.zeros(len(X), int); self.sign = np.ones(len(X)); S, x, y, h, z = 0.0, X[0], Y[0], H[0], Z[0]
        for j, (p, back) in enumerate(self.pieces):
            s0, s1 = CUTS[p], CUTS[p + 1]; i0, i1 = round(s0 / ds), round(s1 / ds); m = i1 - i0; src = np.arange(i1, i0 - 1, -1) if back else np.arange(i0, i1 + 1); b = src[0]; H0 = H[b] + (np.pi if back else 0); turn = h - H0                       # clockwise, like the heading
            c, q = np.cos(turn), np.sin(turn); self.at.append(dict(piece=p, back=back, s0=s0, s1=s1, S=S, turn=turn, c=c, q=q, x0=X[b], y0=Y[b], x=x, y=y, dz=z - Z[b])); k = round(S / ds); dx, dy = X[src] - X[b], Y[src] - Y[b]
            out["x"][k:k + m + 1] = x + dx * c + dy * q; out["y"][k:k + m + 1] = y - dx * q + dy * c; out["head"][k:k + m + 1] = H[src] + (np.pi if back else 0) + turn; out["z"][k:k + m + 1] = Z[src] + z - Z[b]; self.src[k:k + m + 1] = src; self.sign[k:k + m + 1] = -1 if back else 1; self.piece_of[k:k + m + (j == len(self.pieces) - 1)] = j
            self.start.append(S); S += s1 - s0; x, y, z, h = out["x"][k + m], out["y"][k + m], out["z"][k + m], out["head"][k + m]
        self.s = np.arange(len(X)) * ds; self.start = np.array(self.start); self.joints = self.start[1:]
        # the slopes on both sides of a joint meet in the middle: a smooth hump or dip of the whole land
        self.lift = np.zeros(len(X)); z = out["z"]
        for J in self.joints: i = round(J / ds); kink = (z[i + 8] - z[i]) / (8 * ds) - (z[i] - z[i - 8]) / (8 * ds); u = np.clip(1 - np.abs(self.s - J) / TILT, 0, 1); self.lift += kink / 2 * TILT * (u ** 3 - u ** 2)
        self.x, self.y, self.z, self.head = out["x"], out["y"], z + self.lift, out["head"]; self.new = np.stack([self.x, self.y], 1); self.tree = cKDTree(self.new); self.oldtree = cKDTree(self.old)
        self.end = dict(x=float(self.x[-1]), y=float(self.y[-1]), tx=float(np.sin(self.head[-1])), ty=float(np.cos(self.head[-1])))

    # ---------------------------------------------------------------- places
    def split(self, s):
        """Which part of the new road the old place s belongs to."""
        k = np.clip(np.searchsorted(np.array(CUTS), s, "right") - 1, 0, len(CUTS) - 2); to = np.zeros(len(CUTS) - 1, int); to[[p for p, _ in self.pieces]] = np.arange(len(self.pieces)); return to[k]

    def sd(self, s, d, j):
        """New (s, d) of old ones that belong to the part j."""
        A = self.at; back = np.array([q["back"] for q in A])[j]; s0, s1, S = (np.array([q[k] for q in A])[j] for k in ("s0", "s1", "S")); return np.where(back, S + s1 - s, S + s - s0), np.where(back, -d, d)

    def move(self, P, j):
        """Old world places (n, 2 or more) of the part j in the new world; only x and y change."""
        A = self.at; g = lambda k: np.array([q[k] for q in A])[j]; Q = np.array(P, np.float64); dx, dy = Q[:, 0] - g("x0"), Q[:, 1] - g("y0"); c, q = g("c"), g("q"); Q[:, 0] = g("x") + dx * c + dy * q; Q[:, 1] = g("y") - dx * q + dy * c; return Q

    def direct(self, N, j):
        A = self.at; Q = np.array(N, np.float64); c, q = np.array([k["c"] for k in A])[j], np.array([k["q"] for k in A])[j]; Q[:, 0], Q[:, 1] = N[:, 0] * c + N[:, 1] * q, -N[:, 0] * q + N[:, 1] * c; return Q

    def rise(self, s, j):
        """What is added to the old heights at new places s of the parts j, apart from the blend of the ground. The part counts and not the place alone: on a joint both sides have an own answer."""
        return np.array([q["dz"] for q in self.at])[j] + np.interp(s, self.s, self.lift)

    def nearest(self, P):
        """New (s, distance) of the road next to places of the new world."""
        d, i = self.tree.query(np.asarray(P)[:, :2]); return i * self.ds, d

    def beyond(self, P):
        """Metres behind one of the two planes where the world is mirrored, < 0 = beside the stage."""
        P = np.asarray(P); e = self.end; return np.maximum(-P[:, 1], (P[:, 0] - e["x"]) * e["tx"] + (P[:, 1] - e["y"]) * e["ty"])

    # ---------------------------------------------------------------- is it a road
    def room(self):
        """Smallest distance between parts of the road that are more than 260 m apart along it, and how near it comes to the planes at its ends."""
        i = np.arange(0, len(self.x), 24); P = self.new[i]; D = np.linalg.norm(P[:, None] - P[None], axis=2); D[np.abs(i[:, None] - i[None]) * self.ds < 260] = 1e9; far = self.beyond(P); s = i * self.ds; return D.min(), -far[(s > 170) & (s < self.L - 170)].max()
