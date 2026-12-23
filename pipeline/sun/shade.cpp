// How much of the sun's disc is free at many places at once, on the processor. Used by bake_places.py.   g++ -O3 -march=native -ffast-math -fopenmp -shared -fPIC shade.cpp -o shade.so
//
// The disc of the sun is a set of directions. For every direction the wood is drawn once as the sun sees it from there (parallel projection, the depth nearest to the sun wins); a place is lit when nothing in this picture lies in front of it.
// The mean over all directions is the share of the disc that is free. Pictures and places are shifted by a random part of a texel each time, so the mean is smooth and nothing smaller than a texel gets lost on average.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>
#include <omp.h>

struct Map { double r0, v0, t; int w, h; std::vector<float> z; };
static inline uint32_t mix(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
static inline float unit(uint32_t x) { return (x >> 8) * (1.0f / 16777216.0f); }

/** One triangle, corners in texels (x, y) and metres towards the sun (z). A texel counts when its middle is inside. */
static inline void tri(Map& m, const float* a, const float* b, const float* c) {
  float x0 = std::min(a[0], std::min(b[0], c[0])), x1 = std::max(a[0], std::max(b[0], c[0])), y0 = std::min(a[1], std::min(b[1], c[1])), y1 = std::max(a[1], std::max(b[1], c[1]));
  int i0 = std::max(0, (int)std::ceil(x0 - .5f)), i1 = std::min(m.w - 1, (int)std::floor(x1 - .5f)), j0 = std::max(0, (int)std::ceil(y0 - .5f)), j1 = std::min(m.h - 1, (int)std::floor(y1 - .5f)); if (i0 > i1 || j0 > j1) return;
  float ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1], area = ux * vy - uy * vx; if (std::fabs(area) < 1e-9f) return; float k = 1 / area;
  float sx = vy * k, sy = -vx * k, tx = -uy * k, ty = ux * k, dz1 = b[2] - a[2], dz2 = c[2] - a[2], zx = sx * dz1 + tx * dz2, zy = sy * dz1 + ty * dz2;
  for (int j = j0; j <= j1; j++) {
    float py = j + .5f - a[1], px = i0 + .5f - a[0], s = px * sx + py * sy, t = px * tx + py * ty, z = a[2] + px * zx + py * zy; float* row = &m.z[(size_t)j * m.w];
    for (int i = i0; i <= i1; i++, s += sx, t += tx, z += zx) if (s >= 0 && t >= 0 && s + t <= 1 && z > row[i]) row[i] = z;
  }
}

extern "C" {
/** Highest place of triangles over a grid: out[ia * nu + iu] at (u0 + iu du, a0 + ia da); places without any stay as they are. right, ahead: axes of u and a. */
void height(const float* V, const int* I, long nt, const double* right, const double* ahead, double u0, double a0, double du, double da, int nu, int na, float* out) {
  Map m{u0, a0, 1, nu, na, {}}; m.z.assign((size_t)nu * na, -1e9f);
  for (long k = 0; k < nt; k++) { float p[3][3]; for (int c = 0; c < 3; c++) { const float* v = V + 3L * I[3 * k + c]; p[c][0] = (float)((v[0] * right[0] + v[1] * right[1] - u0) / du + .5); p[c][1] = (float)((v[0] * ahead[0] + v[1] * ahead[1] - a0) / da + .5); p[c][2] = v[2]; } tri(m, p[0], p[1], p[2]); }
  for (size_t i = 0; i < m.z.size(); i++) if (m.z[i] > -1e8f) out[i] = m.z[i];
}

/** mesh: V, I (corners count from the first vertex of the mesh), tr = first triangle and number, vr = first vertex and number, ball = middle and radius. inst: x, y, z, cos, sin, scale, tilt x, tilt y. solid, land = triangles in the world; land only counts farther than `bias` metres away.
    Places: ng grids at once, each with at = corner u, a and size of a cell, dim = cells along u, along a, layers. Height z[ia * nu + iu] + e^(step k) - 1 for layer k, with a random step of up to half a layer, not below top + .03 for low layers; one layer: exactly z. hits = number of directions that see it. */
void shade(const float* V, const int* I, const long* tr, const long* vr, const float* ball, const float* inst, const int* im, long ni, const float* SV, long nsv, const int* SI, long nst, const float* LV, long nlv, const int* LI, long nlt,
           const double* dirs, int nd, const double* right, const double* ahead, int ng, const double* at, const int* dim, const float* const* zs, const float* const* tops, double step, double texel, double bias, uint32_t seed, uint16_t* const* hits, long* drawn) {
  std::vector<float> zlo(ng, 1e9f), zhi(ng, -1e9f); std::vector<size_t> from(ng + 1, 0); for (int g = 0; g < ng; g++) { const int* D = dim + 3 * g; for (long i = 0; i < (long)D[0] * D[1]; i++) { zlo[g] = std::min(zlo[g], zs[g][i]); zhi[g] = std::max(zhi[g], zs[g][i]); } zhi[g] += (float)(D[2] > 1 ? std::exp(step * (D[2] - .5)) - 1 : 0) + .1f; from[g + 1] = from[g] + (size_t)D[0] * D[1] * D[2]; } long all = 0; long big = 0; for (long i = 0; i < ni; i++) big = std::max(big, vr[2 * im[i] + 1]);
#pragma omp parallel reduction(+ : all)
  {
    Map M, L; std::vector<float> P(3 * std::max(big, std::max(nsv, nlv)) + 3); std::vector<uint16_t> own(from[ng], 0);
#pragma omp for schedule(dynamic, 1)
    for (int q = 0; q < nd; q++) {
      const double* d = dirs + 3 * q; double n = std::hypot(d[0], d[1]), r[3] = {d[1] / n, -d[0] / n, 0}, v[3] = {r[1] * d[2], -r[0] * d[2], r[0] * d[1] - r[1] * d[0]}; uint32_t s0 = mix(seed + 977u * q);
      double lo[3] = {1e9, 1e9, 1e9}, hi[3] = {-1e9, -1e9, -1e9};
      for (int g = 0; g < ng; g++) for (int c = 0; c < 8; c++) { double u = at[4 * g] + (c & 1) * at[4 * g + 2] * dim[3 * g], a = at[4 * g + 1] + (c >> 1 & 1) * at[4 * g + 3] * dim[3 * g + 1], x = u * right[0] + a * ahead[0], y = u * right[1] + a * ahead[1], h = c & 4 ? zhi[g] : zlo[g], e[3] = {x * r[0] + y * r[1], x * v[0] + y * v[1] + h * v[2], x * d[0] + y * d[1] + h * d[2]}; for (int k = 0; k < 3; k++) { lo[k] = std::min(lo[k], e[k]); hi[k] = std::max(hi[k], e[k]); } }
      M.t = texel; M.r0 = lo[0] - texel * (1 + unit(mix(s0 + 1))); M.v0 = lo[1] - texel * (1 + unit(mix(s0 + 2))); M.w = (int)((hi[0] - M.r0) / texel) + 3; M.h = (int)((hi[1] - M.v0) / texel) + 3; M.z.assign((size_t)M.w * M.h, -1e9f); L = Map{M.r0, M.v0, texel * 2, M.w / 2 + 2, M.h / 2 + 2, {}}; L.z.assign((size_t)L.w * L.h, -1e9f);
      auto flat = [&](const float* W, long nv, const int* T, long nt, Map& m) { double k = 1 / m.t; for (long i = 0; i < nv; i++) { double x = W[3 * i], y = W[3 * i + 1], h = W[3 * i + 2]; P[3 * i] = (float)((x * r[0] + y * r[1] - m.r0) * k); P[3 * i + 1] = (float)((x * v[0] + y * v[1] + h * v[2] - m.v0) * k); P[3 * i + 2] = (float)(x * d[0] + y * d[1] + h * d[2]); } for (long i = 0; i < nt; i++) tri(m, &P[3L * T[3 * i]], &P[3L * T[3 * i + 1]], &P[3L * T[3 * i + 2]]); };
      flat(LV, nlv, LI, nlt, L); flat(SV, nsv, SI, nst, M);
      for (long i = 0; i < ni; i++) {
        const float* o = inst + 8 * i; const float* b = ball + 4L * im[i]; float cs = o[3], sn = o[4], S = o[5], cx = std::cos(o[6]), sx = std::sin(o[6]), cy = std::cos(o[7]), sy = std::sin(o[7]); double R = b[3] * S + .05;
        // the matrix of the plant: tilt about x, tilt about y, turn, as in scatter.wgsl
        float m0[3] = {cy, sy * sx, sy * cx}, m1[3] = {0, cx, -sx}, m2[3] = {-sy, cy * sx, cy * cx}, A[3][3]; for (int k = 0; k < 3; k++) { A[0][k] = (m0[k] * cs - m1[k] * sn) * S; A[1][k] = (m0[k] * sn + m1[k] * cs) * S; A[2][k] = m2[k] * S; }
        double e[3]; for (int k = 0; k < 3; k++) e[k] = o[k] + A[k][0] * b[0] + A[k][1] * b[1] + A[k][2] * b[2]; double er = e[0] * r[0] + e[1] * r[1], ev = e[0] * v[0] + e[1] * v[1] + e[2] * v[2], ew = e[0] * d[0] + e[1] * d[1] + e[2] * d[2];
        if (er + R < lo[0] || er - R > hi[0] || ev + R < lo[1] || ev - R > hi[1] || ew + R < lo[2]) continue;
        double k = 1 / M.t; float B[3][4]; const double* ax[3] = {r, v, d}; double go[3] = {(o[0] * r[0] + o[1] * r[1] - M.r0) * k, (o[0] * v[0] + o[1] * v[1] + o[2] * v[2] - M.v0) * k, o[0] * d[0] + o[1] * d[1] + o[2] * d[2]};
        for (int g = 0; g < 3; g++) { double f = g < 2 ? k : 1; for (int c = 0; c < 3; c++) B[g][c] = (float)((ax[g][0] * A[0][c] + ax[g][1] * A[1][c] + ax[g][2] * A[2][c]) * f); B[g][3] = (float)go[g]; }
        const float* W = V + 3 * vr[2 * im[i]]; long nv = vr[2 * im[i] + 1]; for (long g = 0; g < nv; g++) { float x = W[3 * g], y = W[3 * g + 1], h = W[3 * g + 2]; for (int c = 0; c < 3; c++) P[3 * g + c] = B[c][0] * x + B[c][1] * y + B[c][2] * h + B[c][3]; }
        const int* T = I + 3 * tr[2 * im[i]]; long nt = tr[2 * im[i] + 1]; all += nt; for (long g = 0; g < nt; g++) tri(M, &P[3L * T[3 * g]], &P[3L * T[3 * g + 1]], &P[3L * T[3 * g + 2]]);
      }
      for (int f = 0; f < ng; f++) for (int l = 0; l < dim[3 * f + 2]; l++) for (int ia = 0; ia < dim[3 * f + 1]; ia++) {
        int nu = dim[3 * f], na = dim[3 * f + 1], nlay = dim[3 * f + 2]; double u0 = at[4 * f], a0 = at[4 * f + 1], du = at[4 * f + 2], da = at[4 * f + 3]; uint32_t h = mix(s0 + 7919u * l + 104729u * ia + 1299709u * f); const float *zr = zs[f] + (size_t)ia * nu, *tp = tops[f] ? tops[f] + (size_t)ia * nu : nullptr; uint16_t* w = &own[from[f] + ((size_t)l * na + ia) * nu];
        for (int iu = 0; iu < nu; iu++) {
          h = h * 1664525u + 1013904223u; uint32_t g = mix(h); double u = u0 + (iu + unit(g)) * du, a = a0 + (ia + unit(g * 2654435761u)) * da, y = zr[iu]; if (nlay > 1) { double e = std::exp(step * std::max(0.0, l + (double)unit(mix(g + 5)) - .5)) - 1; y += e; if (tp && e < 1.6) y = std::max(y, tp[iu] + .03); }
          double X = u * right[0] + a * ahead[0], Y = u * right[1] + a * ahead[1], pr = X * r[0] + Y * r[1] - M.r0, pv = X * v[0] + Y * v[1] + y * v[2] - M.v0, pw = X * d[0] + Y * d[1] + y * d[2]; int i = (int)(pr / M.t), j = (int)(pv / M.t);
          if (i < 0 || j < 0 || i >= M.w || j >= M.h || M.z[(size_t)j * M.w + i] <= pw + .01) if (L.z[std::min((size_t)std::max(0, (int)(pv / L.t)), (size_t)L.h - 1) * L.w + std::min(std::max(0, (int)(pr / L.t)), L.w - 1)] <= pw + bias) w[iu]++;
        }
      }
    }
#pragma omp critical
    for (int g = 0; g < ng; g++) for (size_t i = from[g]; i < from[g + 1]; i++) hits[g][i - from[g]] += own[i];
  }
  *drawn = all;
}
}
