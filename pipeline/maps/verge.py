"""What the ground beside the old road is made of, as a grid over (s, d), and the water in its ditches: the part of land.pack that a map needs. The shape of the land comes from track.pack and map.pack.

    python pipeline/maps/verge.py <folder with the unpacked land.pack> public/assets/maps/<place>/verge.pack

mask: turf, moss, bare, mud, wet, shoulder (0 .. 255) every .6 m along the road and every .4 m across it, 26 m to both sides. water: triangles in (s, d, depth), sorted by cells of 9.6 m; first = where each cell begins."""
import json, os, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")]
import pack as PK

src, out = sys.argv[1:3]; DT = {"f32": "<f4", "i16": "<i2", "u8": "u1", "u32": "<u4", "u16": "<u2", "i8": "i1"}; j = json.load(open(src + "/meta.json")); A = {k: np.fromfile(f"{src}/{k}.bin", DT[e["dtype"]]).reshape(e["shape"]) for k, e in j["arrays"].items()}
V, C, I = A["vb"], A["chunks"], A["ib"].astype(np.int64); own = np.full(len(V), -1)
for i, c in enumerate(C): own[I[int(c[10]):int(c[10] + c[11])]] = i                                  # finest level only
u = own >= 0; o = own[u]; q = V[u, 16:20].copy(); s = C[o, 16] + q[:, :2].copy().view("<u2")[:, 0] / 65535.0 * (C[o, 17] - C[o, 16]); d = q[:, 2:].copy().view("<i2")[:, 0] / 32767.0 * 160; m = V[u, 10:16].astype(float)
k = np.abs(d) < 30; s, d, m = s[k], d[k], m[k]; gs, gd = np.arange(0, 1604.01, .6), np.arange(-26, 26.01, .4); S, D = np.meshgrid(gs, gd, indexing="ij"); dist, at = cKDTree(np.stack([s, d], 1)).query(np.stack([S.ravel(), D.ravel()], 1), k=5); w = 1 / (dist + .06) ** 2; w /= w.sum(1, keepdims=True); M = (m[at] * w[..., None]).sum(1).reshape(len(gs), len(gd), 6).round().astype("u1")
M[:, np.abs(gd) < 2.8] = 0
far = (np.abs(d) > 14); mean = m[far].mean(0).round(1).tolist()                                      # what lies in the wood, on average
W, T = A["water_vb"].astype(np.float64), A["water_ib"].astype(np.int64).reshape(-1, 3); cell = np.clip((W[T, 4].mean(1) // 9.6).astype(int), 0, 166); z = np.argsort(cell, kind="stable"); T, cell = T[z], cell[z]; first = np.searchsorted(cell, np.arange(168)); tri = np.stack([W[T, 4], W[T, 5], W[T, 3]], -1).reshape(-1, 3).astype("<f4")
size = PK.write_pack(out, dict(ds=.6, d0=-26, dd=.4, ns=len(gs), nd=len(gd), wood=mean, masks=["turf", "moss", "bare", "mud", "wet", "shoulder"], first=[int(x) * 3 for x in first]), dict(mask=M, water=tri), gz=True); print(out, M.shape, "wood", mean, "water triangles", len(T), f"{size / 1e3:.0f} kB")
