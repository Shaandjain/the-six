/* Planar polygons with holes -> inverse depth + face id, z-buffered. No triangulation needed: 1/z of a plane is affine in the image, so every polygon is an even-odd scanline fill.
   cc -O3 -march=native -shared -fPIC -o .cache/bin/views_raster.dylib tools/views/raster.c   (tools/views/geom.py does this on first use)
   v: world xyz (float), fs: ring starts [nf+1], fh: 1 = hole of the face before it. R: world -> camera rows (right, down, forward), C: camera position. */
#include <math.h>
#include <stdlib.h>
#define MAXP 4096
typedef struct { double x, y, z; } V3;
static int cmpd(const void *a, const void *b) { double d = *(const double *)a - *(const double *)b; return d < 0 ? -1 : d > 0; }

int raster(const float *v, const int *fs, const unsigned char *fh, int nf, const double *R, const double *C, double fx, double fy, double cx, double cy, int W, int H, double near, float *iz, int *id, int idbase, float *plane) {
  int drawn = 0; static __thread V3 P[MAXP], Q[MAXP]; static __thread int rs[512]; static __thread double X[MAXP];
  double l = -cx / fx, r = (W - cx) / fx, t = -cy / fy, b = (H - cy) / fy;
  for (int i = 0; i < nf;) {
    int j = i + 1; while (j < nf && fh[j]) j++;
    int n0 = 0, nr = 0, ok = 1, oN = 1, oL = 1, oR = 1, oT = 1, oB = 1, anyN = 0;
    for (int k = i; k < j && ok; k++) { rs[nr++] = n0; if (nr > 500) { ok = 0; break; }
      for (int q = fs[k]; q < fs[k + 1]; q++) { if (n0 >= MAXP) { ok = 0; break; }
        double x = v[3 * q] - C[0], y = v[3 * q + 1] - C[1], z = v[3 * q + 2] - C[2]; V3 p = { R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z };
        if (p.z > near) oN = 0; else anyN = 1; if (p.x > l * p.z) oL = 0; if (p.x < r * p.z) oR = 0; if (p.y > t * p.z) oT = 0; if (p.y < b * p.z) oB = 0; P[n0++] = p; } }
    rs[nr] = n0; int face = i; i = j; if (!ok || oN || (!anyN && (oL || oR || oT || oB))) continue;
    /* plane by Newell over the outer ring */
    double nx = 0, ny = 0, nz = 0, mx = 0, my = 0, mz = 0; int m = rs[1];
    for (int a = 0; a < m; a++) { V3 p = P[a], q = P[(a + 1) % m]; nx += (p.y - q.y) * (p.z + q.z); ny += (p.z - q.z) * (p.x + q.x); nz += (p.x - q.x) * (p.y + q.y); mx += p.x; my += p.y; mz += p.z; }
    double L = sqrt(nx * nx + ny * ny + nz * nz); if (L < 1e-9) continue; nx /= L; ny /= L; nz /= L; double d = (nx * mx + ny * my + nz * mz) / m; if (fabs(d) < 1e-6) continue;
    double A = nx / d / fx, B = ny / d / fy, D = (nz - nx * cx / fx - ny * cy / fy) / d;        /* 1/z = A u + B v + D */
    if (anyN) { int o = 0, q0[512]; for (int k = 0; k < nr; k++) { q0[k] = o; for (int a = rs[k]; a < rs[k + 1]; a++) { V3 p = P[a], q = P[a + 1 < rs[k + 1] ? a + 1 : rs[k]]; int ip = p.z > near, iq = q.z > near; if (o > MAXP - 3) break; if (ip) Q[o++] = p; if (ip != iq) { double s = (near - p.z) / (q.z - p.z); Q[o].x = p.x + s * (q.x - p.x); Q[o].y = p.y + s * (q.y - p.y); Q[o++].z = near; } } }
      for (int k = 0; k < nr; k++) rs[k] = q0[k]; rs[nr] = o; for (int a = 0; a < o; a++) P[a] = Q[a]; n0 = o; if (o < 3) continue; }
    double y0 = 1e30, y1 = -1e30; for (int a = 0; a < n0; a++) { P[a].x = P[a].x / P[a].z * fx + cx; P[a].y = P[a].y / P[a].z * fy + cy; if (P[a].y < y0) y0 = P[a].y; if (P[a].y > y1) y1 = P[a].y; }
    int ya = (int)ceil(fmax(y0, 0) - .5), yb = (int)floor(fmin(y1, H) - .5); if (ya < 0) ya = 0; if (yb > H - 1) yb = H - 1; int hit = 0;
    if (plane) { plane[3 * (idbase + face)] = (float)A; plane[3 * (idbase + face) + 1] = (float)B; plane[3 * (idbase + face) + 2] = (float)D; }
    for (int y = ya; y <= yb; y++) { double yc = y + .5; int nx_ = 0;
      for (int k = 0; k < nr; k++) for (int a = rs[k]; a < rs[k + 1]; a++) { V3 *p = &P[a], *q = &P[a + 1 < rs[k + 1] ? a + 1 : rs[k]]; if ((p->y <= yc) != (q->y <= yc) && nx_ < MAXP) X[nx_++] = p->x + (yc - p->y) / (q->y - p->y) * (q->x - p->x); }
      if (nx_ < 2) continue; if (nx_ == 2) { if (X[0] > X[1]) { double s = X[0]; X[0] = X[1]; X[1] = s; } } else qsort(X, nx_, sizeof(double), cmpd);
      for (int s = 0; s + 1 < nx_; s += 2) { double xa_ = fmax(X[s], 0), xb_ = fmin(X[s + 1], W); int xa = (int)ceil(xa_ - .5), xb = (int)floor(xb_ - .5); if (xa < 0) xa = 0; if (xb > W - 1) xb = W - 1;
        double w = A * (xa + .5) + B * yc + D; float *zp = iz + (long)y * W; int *ip = id + (long)y * W; for (int x = xa; x <= xb; x++, w += A) if (w > zp[x]) { zp[x] = (float)w; ip[x] = idbase + face; hit = 1; } } }
    drawn += hit;
  }
  return drawn;
}

/* Visible model edges between neighbouring pixels of a z-buffer. out: x, y, 1/z of the nearer side, kind (0 sky, 1 occlusion, 2 crease, 3 wall foot), face it belongs to. Ground faces have b == 0. */
int edges(const float *iz, const int *fid, const float *pl, const float *N, const long long *b, int W, int H, double cc, double gap, float *out, int cap) {
  int n = 0;
  for (int ax = 0; ax < 2; ax++) for (int y = 0; y < H - !ax; y++) for (int x = 0; x < W - ax; x++) {
    long p = (long)y * W + x, q = ax ? p + 1 : p + W; int i = fid[p], j = fid[q]; if (i == j) continue;
    double mx = x + (ax ? 1. : .5), my = y + (ax ? .5 : 1.), a = i < 0 ? 0 : pl[3 * i] * mx + pl[3 * i + 1] * my + pl[3 * i + 2], c = j < 0 ? 0 : pl[3 * j] * mx + pl[3 * j + 1] * my + pl[3 * j + 2], m = fmax(fmax(a, c), 1e-9);
    int sky = i < 0 || j < 0, gi = i >= 0 && !b[i], gj = j >= 0 && !b[j], k; if (m < 1 / 6000. || (gi && gj) || (sky && (gi || gj))) continue;
    if (sky) k = 0; else if (fabs(a - c) / m > gap && fabs(1 / fmax(a, 1e-9) - 1 / fmax(c, 1e-9)) > .8) k = 1; else if (fabs((double)N[3 * i] * N[3 * j] + (double)N[3 * i + 1] * N[3 * j + 1] + (double)N[3 * i + 2] * N[3 * j + 2]) < cc) k = gi || gj ? 3 : 2; else continue;
    if (n == cap) return n; float *o = out + 5 * n++; o[0] = (float)mx; o[1] = (float)my; o[2] = (float)m; o[3] = (float)k; o[4] = (float)(gi || (!gj && c > a) ? j : i); }
  return n;
}

/* Direction of the edge through points uvk [n,3] (pixel x, y, kind): principal axis of the edge pixels of the same kind within r pixels. bits: one bit per kind and pixel. nrm: unit normal x, y and how line-like (0..1). */
void normals(const unsigned char *bits, int W, int H, const int *uvk, int n, int r, float *nrm) {
  for (int i = 0; i < n; i++) { int x0 = uvk[3 * i], y0 = uvk[3 * i + 1], bit = 1 << uvk[3 * i + 2]; double c = 0, sx = 0, sy = 0, xx = 0, xy = 0, yy = 0;
    for (int y = y0 - r < 0 ? 0 : y0 - r; y <= y0 + r && y < H; y++) for (int x = x0 - r < 0 ? 0 : x0 - r; x <= x0 + r && x < W; x++) if (bits[(long)y * W + x] & bit) { double u = x - x0, v = y - y0; c++; sx += u; sy += v; xx += u * u; xy += u * v; yy += v * v; }
    if (c < 1) c = 1; double a = xx / c - sx * sx / c / c, b = xy / c - sx * sy / c / c, d = yy / c - sy * sy / c / c, t = .5 * atan2(2 * b, a - d); nrm[3 * i] = (float)-sin(t); nrm[3 * i + 1] = (float)cos(t); nrm[3 * i + 2] = (float)(sqrt((a - d) * (a - d) + 4 * b * b) / fmax(a + d, 1e-6)); }
}
