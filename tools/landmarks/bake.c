// Ray-cast baker for landmark meshes: ambient occlusion and floodlight irradiance at points. Built and called by tools/landmarks/common.py.
// cc -O3 -shared -fPIC bake.c -o liblmbake.dylib
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <float.h>
#include <dispatch/dispatch.h>
typedef struct { float x, y, z; } V;
static inline V sub(V a, V b) { return (V){a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V cross(V a, V b) { return (V){a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float ax(V a, int k) { return k == 0 ? a.x : k == 1 ? a.y : a.z; }
typedef struct { V mn, mx; int left, count; } Node;            // count > 0: leaf holding tris [left, left+count)
typedef struct { V a, e1, e2; } Tri;
typedef struct { Node *n; Tri *t; int *id; int nn; } Bvh;       // id: triangle number before sorting

static V vmin(V a, V b) { return (V){fminf(a.x, b.x), fminf(a.y, b.y), fminf(a.z, b.z)}; }
static V vmax(V a, V b) { return (V){fmaxf(a.x, b.x), fmaxf(a.y, b.y), fmaxf(a.z, b.z)}; }
static float area(V mn, V mx) { V d = sub(mx, mn); return d.x < 0 ? 0 : d.x * d.y + d.y * d.z + d.z * d.x; }
#define BINS 16
static void build(Bvh *b, int ni, int *id, const V *c, const V *lo, const V *hi, int first, int count) {
  Node *N = &b->n[ni]; V mn = {FLT_MAX, FLT_MAX, FLT_MAX}, mx = {-FLT_MAX, -FLT_MAX, -FLT_MAX}, cm = mn, cx = mx;
  for (int i = first; i < first + count; i++) { int k = id[i]; mn = vmin(mn, lo[k]); mx = vmax(mx, hi[k]); cm = vmin(cm, c[k]); cx = vmax(cx, c[k]); }
  N->mn = mn; N->mx = mx; N->left = first; N->count = count; if (count <= 4) return;
  float best = FLT_MAX; int ba = -1, bs = 0;
  for (int a = 0; a < 3; a++) { float l = ax(cm, a), h = ax(cx, a); if (h - l < 1e-6f) continue; float s = BINS / (h - l) * .9999f;
    V bmn[BINS], bmx[BINS]; int bc[BINS] = {0}; for (int i = 0; i < BINS; i++) { bmn[i] = (V){FLT_MAX, FLT_MAX, FLT_MAX}; bmx[i] = (V){-FLT_MAX, -FLT_MAX, -FLT_MAX}; }
    for (int i = first; i < first + count; i++) { int k = id[i], q = (int)((ax(c[k], a) - l) * s); bc[q]++; bmn[q] = vmin(bmn[q], lo[k]); bmx[q] = vmax(bmx[q], hi[k]); }
    float ra[BINS]; int rc[BINS]; V m = {FLT_MAX, FLT_MAX, FLT_MAX}, x = {-FLT_MAX, -FLT_MAX, -FLT_MAX}; int n = 0; for (int i = BINS - 1; i > 0; i--) { m = vmin(m, bmn[i]); x = vmax(x, bmx[i]); n += bc[i]; ra[i] = area(m, x); rc[i] = n; }
    m = (V){FLT_MAX, FLT_MAX, FLT_MAX}; x = (V){-FLT_MAX, -FLT_MAX, -FLT_MAX}; n = 0; for (int i = 0; i < BINS - 1; i++) { m = vmin(m, bmn[i]); x = vmax(x, bmx[i]); n += bc[i]; if (!n || !rc[i + 1]) continue; float co = area(m, x) * n + ra[i + 1] * rc[i + 1]; if (co < best) { best = co; ba = a; bs = i + 1; } } }
  if (ba < 0) { if (count <= 64) return; ba = 0; bs = BINS; }
  int i = first, j = first + count - 1; if (bs < BINS) { float l = ax(cm, ba), s = BINS / (ax(cx, ba) - l) * .9999f; while (i <= j) { if ((int)((ax(c[id[i]], ba) - l) * s) < bs) i++; else { int t = id[i]; id[i] = id[j]; id[j--] = t; } } }
  int nl = i - first; if (nl == 0 || nl == count) nl = count / 2;
  int L = b->nn; b->nn += 2; N->left = L; N->count = 0; build(b, L, id, c, lo, hi, first, nl); build(b, L + 1, id, c, lo, hi, first + nl, count - nl);
}
void *lm_open(const float *v, int nt) {
  Bvh *b = calloc(1, sizeof(Bvh)); b->n = malloc(sizeof(Node) * (2 * nt + 2)); b->t = malloc(sizeof(Tri) * (nt + 1)); int *id = malloc(sizeof(int) * (nt + 1)); V *c = malloc(sizeof(V) * (nt + 1)), *lo = malloc(sizeof(V) * (nt + 1)), *hi = malloc(sizeof(V) * (nt + 1));
  const V *p = (const V *)v; for (int i = 0; i < nt; i++) { id[i] = i; lo[i] = vmin(p[i * 3], vmin(p[i * 3 + 1], p[i * 3 + 2])); hi[i] = vmax(p[i * 3], vmax(p[i * 3 + 1], p[i * 3 + 2])); c[i] = (V){(lo[i].x + hi[i].x) / 2, (lo[i].y + hi[i].y) / 2, (lo[i].z + hi[i].z) / 2}; }
  b->nn = 1; build(b, 0, id, c, lo, hi, 0, nt); for (int i = 0; i < nt; i++) { const V *q = p + id[i] * 3; b->t[i] = (Tri){q[0], sub(q[1], q[0]), sub(q[2], q[0])}; }
  b->id = id; free(c); free(lo); free(hi); return b;
}
void lm_close(void *h) { Bvh *b = h; free(b->n); free(b->t); free(b->id); free(b); }
static float slab(const Node *n, V o, V inv, float tm) { float x0 = (n->mn.x - o.x) * inv.x, x1 = (n->mx.x - o.x) * inv.x, y0 = (n->mn.y - o.y) * inv.y, y1 = (n->mx.y - o.y) * inv.y, z0 = (n->mn.z - o.z) * inv.z, z1 = (n->mx.z - o.z) * inv.z;
  float a = fmaxf(fmaxf(fminf(x0, x1), fminf(y0, y1)), fmaxf(fminf(z0, z1), 0)), b = fminf(fminf(fmaxf(x0, x1), fmaxf(y0, y1)), fminf(fmaxf(z0, z1), tm)); return a <= b ? a : FLT_MAX; }
// nearest hit distance along d (tmax if none); any = stop at the first hit
static inline float trace_(const Bvh *b, V o, V d, float tmax, int any, int *hit) {
  V inv = {1 / (fabsf(d.x) < 1e-9f ? 1e-9f : d.x), 1 / (fabsf(d.y) < 1e-9f ? 1e-9f : d.y), 1 / (fabsf(d.z) < 1e-9f ? 1e-9f : d.z)}; int st[64], sp = 0, i = 0; if (slab(&b->n[0], o, inv, tmax) == FLT_MAX) return tmax;
  for (;;) { const Node *n = &b->n[i];
    if (n->count) { for (int k = n->left; k < n->left + n->count; k++) { const Tri *t = &b->t[k]; V p = cross(d, t->e2); float det = dot(t->e1, p); if (fabsf(det) < 1e-12f) continue; float id = 1 / det; V s = sub(o, t->a); float u = dot(s, p) * id; if (u < 0 || u > 1) continue; V q = cross(s, t->e1); float v = dot(d, q) * id; if (v < 0 || u + v > 1) continue; float h = dot(t->e2, q) * id; if (h > 1e-4f && h < tmax) { tmax = h; if (hit) *hit = k; if (any) return h; } }
      if (!sp) return tmax; i = st[--sp]; continue; }
    float a = slab(&b->n[n->left], o, inv, tmax), c = slab(&b->n[n->left + 1], o, inv, tmax);
    if (a == FLT_MAX && c == FLT_MAX) { if (!sp) return tmax; i = st[--sp]; } else if (a <= c) { if (c != FLT_MAX) st[sp++] = n->left + 1; i = n->left; } else { if (a != FLT_MAX) st[sp++] = n->left; i = n->left + 1; } }
}
static float trace(const Bvh *b, V o, V d, float tmax, int any) { return trace_(b, o, d, tmax, any, 0); }
// rays: origin, direction. out[i] = distance (tmax = nothing hit), tri[i] = triangle number or -1
void lm_hit(void *h, const float *od, int n, float tmax, float *out, int *tri) { const Bvh *b = h; dispatch_apply((n + 255) / 256, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^(size_t k) { for (int i = (int)k * 256; i < n && i < (int)(k + 1) * 256; i++) { const V *r = (const V *)(od + i * 6); int q = -1; out[i] = trace_(b, r[0], r[1], tmax, 0, &q); tri[i] = q < 0 ? -1 : b->id[q]; } }); }
void lm_ray(void *h, const float *od, int n, float tmax, float *out) { const Bvh *b = h; dispatch_apply((n + 255) / 256, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^(size_t k) { for (int i = (int)k * 256; i < n && i < (int)(k + 1) * 256; i++) { const V *r = (const V *)(od + i * 6); out[i] = trace(b, r[0], r[1], tmax, 0); } }); }
// pts: position, normal. ao[i] = 1 open .. 0 closed; occluders fade out toward maxd. ground: y of an infinite plane that also occludes (NAN = none)
void lm_ao(void *h, const float *pts, int n, int rays, float maxd, float ground, float *ao) {
  const Bvh *b = h; dispatch_apply((n + 127) / 128, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^(size_t k) {
    for (int i = (int)k * 128; i < n && i < (int)(k + 1) * 128; i++) { V p = ((const V *)pts)[i * 2], N = ((const V *)pts)[i * 2 + 1]; V o = {p.x + N.x * .02f, p.y + N.y * .02f, p.z + N.z * .02f};
      float s = N.z >= 0 ? 1 : -1, a = -1 / (s + N.z), c = N.x * N.y * a; V T = {1 + s * N.x * N.x * a, s * c, -s * N.x}, B = {c, s + N.y * N.y * a, -N.y}; float rot = fmodf(i * .61803399f, 1), sum = 0;
      for (int r = 0; r < rays; r++) { float u = (r + .5f) / rays, ph = 6.2831853f * fmodf(r * .61803399f + rot, 1), q = sqrtf(u), x = q * cosf(ph), y = q * sinf(ph), z = sqrtf(1 - u); V d = {T.x * x + B.x * y + N.x * z, T.y * x + B.y * y + N.y * z, T.z * x + B.z * y + N.z * z};
        float tm = maxd; if (ground == ground && d.y < -1e-3f) tm = fminf(tm, fmaxf(0, (ground - o.y) / d.y)); float t = trace(b, o, d, tm, 0); float w = t / maxd; sum += w >= 1 ? 1 : w * w * .85f + (ground == ground && t == tm && tm < maxd ? .8f * (1 - w * w) : 0); }   // the ground reflects light back and the GI knows it: it only counts as slightly closed
      ao[i] = sum / rays; } });
}
// lights: x y z range | dx dy dz cosOuter | cosInner intensity halfLength channelMask(unused). Point light with a cone; halfLength > 0 = tube along d (no cone). out = irradiance (intensity / d^2 * NoL),
// the mean over a small disc of radius foot in the tangent plane of each point: shadow and cone edges finer than the mesh would otherwise show as jagged triangles
void lm_flood2(void *h, const float *pts, int n, const float *L, int nl, float foot, float *out) {
  const Bvh *b = h; dispatch_apply((n + 63) / 64, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^(size_t k) {
    for (int i = (int)k * 64; i < n && i < (int)(k + 1) * 64; i++) { V p = ((const V *)pts)[i * 2], N = ((const V *)pts)[i * 2 + 1]; V o[7] = {{p.x + N.x * .03f, p.y + N.y * .03f, p.z + N.z * .03f}}; int m = 0; float sum = 0;
      for (int j = 0; j < nl; j++) { const float *l = L + j * 12; V c = {l[0], l[1], l[2]}, D = {l[4], l[5], l[6]}; V e = sub(c, o[0]); if (dot(e, e) > (l[3] + l[10] + foot) * (l[3] + l[10] + foot) || dot(e, N) + l[10] <= 0) continue;
        if (!m) { m = 1; float s = N.z >= 0 ? 1 : -1, a = -1 / (s + N.z), g = N.x * N.y * a; V T = {1 + s * N.x * N.x * a, s * g, -s * N.x}, B = {g, s + N.y * N.y * a, -N.y};      // sample points that nothing separates from the middle
          for (int q = 0; q < 6 && foot > 0; q++) { float ph = 1.0471976f * q + .3f, r = foot * (q & 1 ? .95f : .6f), x = cosf(ph), y = sinf(ph); V d = {T.x * x + B.x * y, T.y * x + B.y * y, T.z * x + B.z * y}; if (trace(b, o[0], d, r + .03f, 1) >= r + .03f) o[m++] = (V){o[0].x + d.x * r, o[0].y + d.y * r, o[0].z + d.z * r}; } }
        int tube = l[10] > 0, ns = tube ? 8 : m;
        for (int q = 0; q < ns; q++) { V lp = c, at = o[q % m]; if (tube) { float t = ((q + .5f) / ns * 2 - 1) * l[10]; lp = (V){c.x + D.x * t, c.y + D.y * t, c.z + D.z * t}; }
          V d = sub(lp, at); float d2 = dot(d, d), r = sqrtf(d2); if (r > l[3] || r < 1e-3f) continue; d = (V){d.x / r, d.y / r, d.z / r}; float nl_ = dot(N, d); if (nl_ <= 0) continue;
          float w = 1; if (!tube) { float ca = -dot(d, D); if (ca <= l[7]) continue; w = l[8] > l[7] ? (ca - l[7]) / (l[8] - l[7]) : 1; w = w > 1 ? 1 : w; w = w * w * (3 - 2 * w); }
          float x = r / l[3], f = 1 - x * x * x * x; w *= f * f; if (trace(b, at, d, r - .05f, 1) < r - .06f) continue; sum += w * nl_ * l[9] / fmaxf(d2, .04f) / ns; } }
      out[i] = sum; } });
}
void lm_flood(void *h, const float *pts, int n, const float *L, int nl, float *out) { lm_flood2(h, pts, n, L, nl, 0, out); }
