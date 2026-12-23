"""Camera pose of a photo from the city massing. A rig is one or more pinhole crops that share a position and a base rotation: a normal photo has one, a 360 frame has eight.
Residuals: distance along the edge normal between visible massing edges and image edges of the same direction (robust), hand picks (corner in the massing <-> pixel), and soft priors
(GPS, eye height above the ground, focal length from EXIF). Gauss-Newton with a shrinking Tukey window, the massing is rendered again after every round."""

import math
import cv2, numpy as np
import geom as G

BINS = 12  # edge directions, 15 degrees each


def sky_mask(img, horizon=None, dark=95, warm=False, tol=9):
    """255 where the open sky is. Seeds: smooth, bright, blue to white areas that touch the top border; a colour model (GrabCut) then finds the rest behind wires and between branches.
    horizon = row below which nothing can be sky. dark = lowest sky lightness (0..255), warm = the sky may be orange (dusk)."""
    H, W = img.shape[:2]
    k = min(1.0, 1536 / W)
    im = cv2.resize(img, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA) if k < 1 else img
    h, w = im.shape[:2]
    lab = cv2.cvtColor(cv2.GaussianBlur(im, (0, 0), 1.0), cv2.COLOR_BGR2LAB).astype(np.float32)
    L, a, b = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    mag = np.hypot(cv2.Scharr(L, cv2.CV_32F, 1, 0), cv2.Scharr(L, cv2.CV_32F, 0, 1)) / 32
    col = (L > dark) & (warm | ((b < 9) & (a < 9))) & (a > -14)
    free = cv2.erode(((mag < tol) & col).astype(np.uint8), np.ones((3, 3), np.uint8))
    _, lb, st, _ = cv2.connectedComponentsWithStats(free, connectivity=4)
    seed = np.isin(lb, [t for t in np.unique(lb[: max(2, h // 50)]) if t and st[t, 4] > 0.0015 * h * w])
    if seed.sum() < 0.002 * h * w:
        return np.zeros((H, W), np.uint8)
    g = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    s = cv2.dilate(seed.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    g[s] = cv2.GC_PR_FGD
    g[cv2.erode(seed.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0] = cv2.GC_FGD
    g[int((horizon or H * 0.8) * k) :] = cv2.GC_BGD
    cv2.setRNGSeed(1)
    cv2.grabCut(im, g, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK)
    m = ((g == 1) | (g == 3)).astype(np.uint8)
    # wires are closed over, crumbs (windows, lamps) dropped: sky pieces must reach .05 % of the frame
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    _, lb, st, _ = cv2.connectedComponentsWithStats(m, connectivity=4)
    m = np.isin(lb, [t for t in range(1, len(st)) if st[t, 4] > 0.0005 * h * w]).astype(np.uint8) * 255
    return m if k == 1 else cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR) // 128 * 255


class Edges:
    """Sub-pixel image edges with one nearest-edge map per direction, plus the skyline as its own map."""

    def __init__(s, img, sky=None, ignore=None, sigma=1.2, keep=0.12):
        s.h, s.w = img.shape[:2]
        L = cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (0, 0), sigma)
        L = np.log2(L.astype(np.float32) + 12) * 40
        gx = cv2.Scharr(L, cv2.CV_32F, 1, 0) / 32
        gy = cv2.Scharr(L, cv2.CV_32F, 0, 1) / 32
        m = np.hypot(gx, gy)
        hi = float(np.quantile(m, 1 - keep * 0.5))
        lo = hi * 0.45
        e = (
            cv2.Canny(
                (gx * 64).clip(-32000, 32000).astype(np.int16),
                (gy * 64).clip(-32000, 32000).astype(np.int16),
                lo * 64,
                hi * 64,
                L2gradient=True,
            )
            > 0
        )
        e[:3] = e[-3:] = False
        e[:, :3] = e[:, -3:] = False
        if ignore is not None:
            e &= ignore == 0
        s.q, s.lab, s.exc = [], [], {}
        y, x = np.nonzero(e)
        th = np.arctan2(gy[y, x], gx[y, x]) % math.pi
        P = s._sub(m, gx, gy, x, y)
        b = np.floor(th / math.pi * BINS).astype(int) % BINS
        s.pix, s.th = P, th
        for k in range(BINS):  # each map accepts its own direction and half of the neighbours
            d = np.abs((th - (k + 0.5) * math.pi / BINS + math.pi / 2) % math.pi - math.pi / 2)
            i = d < math.pi / BINS
            s._map(P[i], x[i], y[i])
        s.sky = sky
        if sky is not None:
            f = cv2.GaussianBlur((sky > 0).astype(np.float32), (0, 0), 2)
            sx = cv2.Scharr(f, cv2.CV_32F, 1, 0)
            sy = cv2.Scharr(f, cv2.CV_32F, 0, 1)
            c = cv2.morphologyEx((sky > 0).astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
            c[:3] = c[-3:] = False
            c[:, :3] = c[:, -3:] = False
            if ignore is not None:
                c &= ignore == 0
            y, x = np.nonzero(c)
            n = np.hypot(sx[y, x], sy[y, x]) + 1e-9
            nx, ny = sx[y, x] / n, sy[y, x] / n
            T = np.arange(-6, 7)
            my = np.clip(np.round(y[:, None] + ny[:, None] * T).astype(int), 0, s.h - 1)
            mx = np.clip(np.round(x[:, None] + nx[:, None] * T).astype(int), 0, s.w - 1)
            j = np.argmax(m[my, mx] * np.exp(-((T / 5.0) ** 2)), 1)
            s.skypts = np.c_[x + nx * T[j] + 0.5, y + ny * T[j] + 0.5]
            s._map(s.skypts, x, y)  # last map: skyline, snapped to the strongest gradient nearby

    def _sub(s, m, gx, gy, x, y):
        a = m[y, x]
        nx, ny = gx[y, x] / a, gy[y, x] / a
        f = lambda t: (
            cv2.remap(m, (x + nx * t).astype(np.float32), (y + ny * t).astype(np.float32), cv2.INTER_LINEAR).ravel()
            if len(x) < 32000
            else m[
                np.clip(np.round(y + ny * t).astype(int), 0, s.h - 1),
                np.clip(np.round(x + nx * t).astype(int), 0, s.w - 1),
            ]
        )
        l, r = f(-1.0), f(1.0)
        d = l - 2 * a + r
        o = np.where(np.abs(d) > 1e-6, 0.5 * (l - r) / np.where(np.abs(d) > 1e-6, d, 1), 0).clip(-0.6, 0.6)
        return np.c_[x + nx * o + 0.5, y + ny * o + 0.5]

    def _map(s, P, x, y):
        """Number of the nearest edge point for every 2 x 2 pixels."""
        z = np.full((s.h // 2 + 1, s.w // 2 + 1), 255, np.uint8)
        z[y // 2, x // 2] = 0
        if not len(x):
            s.q.append(np.full((1, 2), -1e4, np.float32))
            s.lab.append(np.zeros(z.shape, np.int32))
            return
        _, l = cv2.distanceTransformWithLabels(z, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        q = np.zeros((l.max() + 1, 2), np.float32)
        q[l[y // 2, x // 2]] = P
        s.q.append(q)
        s.lab.append(l)

    def excess(s, sig):
        """Half-size maps of exp(-d^2 / 2 sig^2) minus its local mean (in 1/120), one per direction: clutter such as trees and wires scores zero on average, only edges that line up count."""
        if sig not in s.exc:
            out = []
            G_ = np.stack(np.meshgrid(np.arange(s.w // 2 + 1) * 2 + 1.0, np.arange(s.h // 2 + 1) * 2 + 1.0), -1).astype(
                np.float32
            )
            for q, l in zip(s.q, s.lab):
                h = np.exp(-((q[l] - G_) ** 2).sum(-1) / (2 * sig * sig))
                out.append(
                    np.round((h - cv2.blur(h, (int(14 * sig) | 1,) * 2, borderType=cv2.BORDER_REFLECT)) * 120).astype(
                        np.int8
                    )
                )
            s.exc[sig] = np.stack(out)
        return s.exc[sig]

    def bins(s, n, sky):
        k = np.floor((np.arctan2(n[:, 1], n[:, 0]) % math.pi) / math.pi * BINS).astype(int) % BINS
        return np.where(sky, BINS, k) if len(s.lab) > BINS else k

    def nearest(s, p, n, sky):
        """Nearest image edge for projected points p [N,2] with unit normals n; sky = use the skyline map. -> q [N,2], inside [N]."""
        x, y = np.floor(p[:, 0]).astype(int), np.floor(p[:, 1]).astype(int)
        ok = (x >= 0) & (y >= 0) & (x < s.w) & (y < s.h)
        x, y = np.clip(x, 0, s.w - 1), np.clip(y, 0, s.h - 1)
        k = s.bins(n, sky)
        out = np.zeros((len(p), 2), np.float32)
        for b in np.unique(k):
            i = k == b
            out[i] = s.q[b][s.lab[b][y[i] // 2, x[i] // 2]]
        return out, ok


NOISE = 0.25  # metres: how far walls of the massing are off from house to house
KIND_W = np.array([3.0, 1.0, 0.8, 0.35])  # skyline, occlusion, crease, wall foot


class Model:
    """Visible edges of the massing for every camera of the rig, thinned to an even density."""

    focus = None  # optional weight per point, so that the part of a panorama that is exported counts most

    def __init__(s, scene, cams, per_cam=5000, seed=1, kinds=(0, 1, 2, 3), min_lin=0.9):
        def one(a):
            c, sd, _ = a
            e = G.ModelEdges(scene, c)
            X, K, U = e.X, e.K, e.U
            rng = np.random.default_rng(sd)
            i = np.flatnonzero(np.isin(K, kinds))
            s.solid[a[2]] = e.iz > 0
            if not len(i):
                return X[:0], K[:0], U[:0], e.B[:0]
            # crowded areas (mullions, far blocks) are thinned harder than lone roof edges
            z = 40 * c.w / (700 if len(cams) > 1 else 1600)
            cell = (U[i, 0] // z).astype(int) * 4096 + (U[i, 1] // z).astype(int)
            _, inv, cnt = np.unique(cell, return_inverse=True, return_counts=True)
            p = 1 / np.maximum(1, cnt[inv] / z) ** 0.75
            p *= min(1, 1.25 * per_cam / max(p.sum(), 1))
            i = i[rng.random(len(p)) < p]
            N, lin = G.edge_normals(U, K, i, c.w, c.h)
            k = lin > min_lin
            return X[i[k]], K[i[k]], N[k], e.B[i[k]]

        s.solid = [None] * len(cams)
        s.parts = G.pmap(one, [(c, seed * 100 + j, j) for j, c in enumerate(cams)])


def exp3(w):
    t = np.linalg.norm(w)
    K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
    return np.eye(3) + (K if t < 1e-9 else math.sin(t) / t * K + (1 - math.cos(t)) / t**2 * K @ K)


def moved(cams, d):
    """Rig after a step d = (dx, dy, dz, rotation vector in camera axes, dlogf, dk1)."""
    c0 = cams[0]
    M = G.rot(c0.yaw, c0.pitch, c0.roll) @ exp3(d[3:6])
    y, p, r = G.angles(M)
    return [c.with_(pos=c.pos + d[:3], yaw=y, pitch=p, roll=r, f=c.f * math.exp(d[6]), k1=c.k1 + d[7]) for c in cams]


def jac(cams, j, X):
    """Pixels, depth and d pixel / d step [N,2,8] of world points in crop j (same parameters as moved())."""
    c = cams[j]
    B = (np.asarray(X, float) - c.pos) @ G.rot(c.yaw, c.pitch, c.roll)
    q = B @ c.rel
    z = -q[:, 2]
    zz = np.where(np.abs(z) < 1e-6, 1e-6, z)
    x, y = q[:, 0] / zz, -q[:, 1] / zz
    s2 = (c.f / (c.w / 2)) ** 2
    r2 = (x * x + y * y) * s2
    d = 1 + c.k1 * r2
    # dq: camera-frame motion of the point for the six pose steps; a turn w of the rig moves it by -w x B
    dq = np.empty((len(q), 3, 6))
    dq[:, :, :3] = -c.M.T
    O = np.zeros(len(q))
    W = np.stack(
        [np.stack([O, B[:, 2], -B[:, 1]], 1), np.stack([-B[:, 2], O, B[:, 0]], 1), np.stack([B[:, 1], -B[:, 0], O], 1)],
        2,
    )
    dq[:, :, 3:] = np.einsum('ia,nib->nab', c.rel, W)
    dx = (dq[:, 0] + x[:, None] * dq[:, 2]) / zz[:, None]
    dy = (-dq[:, 1] + y[:, None] * dq[:, 2]) / zz[:, None]
    k = 2 * c.k1 * s2
    J = np.empty((len(q), 2, 8))
    m = k * (x[:, None] * dx + y[:, None] * dy)
    J[:, 0, :6] = c.f * (d[:, None] * dx + x[:, None] * m)
    J[:, 1, :6] = c.f * (d[:, None] * dy + y[:, None] * m)
    J[:, 0, 6], J[:, 1, 6] = c.f * x * (d + 2 * c.k1 * r2), c.f * y * (d + 2 * c.k1 * r2)
    J[:, 0, 7], J[:, 1, 7] = c.f * x * r2, c.f * y * r2
    return np.c_[x * d * c.f + c.cx, y * d * c.f + c.cy], z, J


DAMP = (
    1 / np.array([2.0, 2.0, 2.0, 0.04, 0.04, 0.04, 0.05, 0.02]) ** 2
)  # every step is expected to be of this size at most (metres, radians, log of the focal length, k1)


def align(cams, model, edges, prior, c0=22.0, c1=3.5, iters=14, picks=(), free=(1, 1, 1, 1, 1, 1, 0, 0), log=False):
    """Iterated closest edge along normals. Each building is one observation: its many edge pixels share the same survey error, so its weight is that of NOISE at its distance plus the pixel error, however large it looks.
    prior(cams) -> (residuals, jacobian rows [m,8]) in sigmas. picks: [(cam, u, v, X, (weight of u, weight of v))], trusted to 1.5 px and NOISE."""
    free = np.array(free, bool)
    ids, inv = np.unique(np.concatenate([p[3] for p in model.parts]), return_inverse=True)
    KW = np.concatenate([KIND_W[p[1]] for p in model.parts])
    D = np.concatenate([np.linalg.norm(p[0] - c.pos, axis=1) for p, c in zip(model.parts, cams)])
    kw = np.maximum(np.bincount(inv, KW), 1e-9)
    u = cams[0].f / 700.0
    info = 1 / (
        (NOISE * cams[0].f * np.bincount(inv, KW / D) / kw) ** 2 + (1.5 * u) ** 2 + 600 * u * u / np.bincount(inv)
    )
    W0 = KW / kw[inv] * info[inv] * 2
    cut = np.cumsum([0] + [len(p[0]) for p in model.parts])
    for it in range(iters):
        c = c1 + (c0 - c1) * (1 - it / max(1, iters - 1)) ** 1.6
        H, g, used = np.zeros((8, 8)), np.zeros(8), 0
        for j, (X, K, N, _) in enumerate(model.parts):
            if not len(X):
                continue
            p, z, J = jac(cams, j, X)
            q, ok = edges[j].nearest(p, N, K == 0)
            d = q - p
            r = (N * d).sum(1)
            tan = np.abs(N[:, 0] * d[:, 1] - N[:, 1] * d[:, 0])
            ci = c * np.minimum(np.sqrt(1 + (NOISE * cams[j].f / np.maximum(z, 1) / c1) ** 2), 2.5)
            ok &= (z > 0.5) & (np.abs(r) < ci) & (tan < 0.6 * ci + 2)
            w = (
                np.where(ok, (1 - (r / ci) ** 2) ** 2, 0)
                * W0[cut[j] : cut[j + 1]]
                * (model.focus[j] if model.focus else 1)
            )
            A = np.einsum('ni,nik->nk', N, J)
            H += (A * w[:, None]).T @ A
            g += A.T @ (w * r)
            used += ok.sum()
        for j, u_, v_, P, w in picks:
            p, z, J = jac(cams, j, np.array([P], float))
            r = (np.array([u_, v_]) - p[0]) * w
            A = J[0] * np.array(w)[:, None]
            s = 1 / (2.25 * u * u + (NOISE * cams[j].f / max(z[0], 1)) ** 2) / (1 + (np.hypot(*r) / 40) ** 2)
            H += s * A.T @ A
            g += s * A.T @ r
        r, A = prior(cams)
        H += A.T @ A
        g -= A.T @ r
        k = np.flatnonzero(free)
        d = np.zeros(8)
        d[k] = np.linalg.solve(H[np.ix_(k, k)] + np.diag(DAMP[k]), g[k])
        cams = moved(
            cams, d / max(1.0, np.abs(d[:3]).max() / 3.0, np.abs(d[3:6]).max() / 0.05)
        )  # a lone wall leaves directions open: never more than 3 m or 3 degrees at once
        if log:
            print(
                f'   it {it} window {c:.1f} used {used}/{cut[-1]} step {np.abs(d[:3]).max():.3f} m {np.degrees(np.abs(d[3:6]).max()):.3f} deg'
            )
    cov = np.linalg.inv(H[np.ix_(k, k)] + 1e-9 * np.eye(len(k)))
    sd = np.zeros(8)
    sd[k] = np.sqrt(np.diag(cov))
    return cams, sd


def make_prior(
    gps=None,
    s_gps=6.0,
    eye=1.6,
    s_eye=0.35,
    f=None,
    s_f=0.02,
    s_roll=3.0,
    pitch=None,
    s_pitch=4.0,
    s_k1=0.02,
    y=None,
    s_y=3.0,
):
    """Soft knowledge as rows in sigmas. gps = (x, z); eye = camera height above the sidewalk, or y = absolute height."""

    def fn(cams):
        c = cams[0]
        r, A = [], []

        def row(v, **k):
            a = np.zeros(8)
            [a.__setitem__(int(i[1:]), x) for i, x in k.items()]
            r.append(v)
            A.append(a)

        if gps is not None:
            row((c.pos[0] - gps[0]) / s_gps, _0=1 / s_gps)
            row((c.pos[2] - gps[1]) / s_gps, _2=1 / s_gps)
        if y is not None:
            row((c.pos[1] - y) / s_y, _1=1 / s_y)
        elif eye is not None:
            row((c.pos[1] - float(G.ground(np.array([c.pos[0]]), np.array([c.pos[2]]))[0]) - eye) / s_eye, _1=1 / s_eye)
        if f:
            row(math.log(c.f / f) / s_f, _6=1 / s_f)
        row(c.roll / math.radians(s_roll), _5=1 / math.radians(s_roll))
        row(c.k1 / s_k1, _7=1 / s_k1)
        if pitch is not None:
            row((c.pitch - pitch) / math.radians(s_pitch), _3=1 / math.radians(s_pitch))
        return np.array(r), np.array(A)

    return fn


# weight of the sky error for a single photo: next to a wall there are few edges to compare, and those agree by chance
SKY = 3.0


def sky_error(model, edges):
    """Share of the picture where the photo shows open sky behind a wall of the massing (always wrong) plus, at less than half weight, where it shows something the massing lacks (often a tree)."""
    a = b = n = 0
    for m, e in zip(model.solid, edges):
        m = m[::2, ::2] if m.shape == e.sky.shape else m
        p = cv2.resize(e.sky, m.shape[::-1], interpolation=cv2.INTER_NEAREST) > 0
        above = np.maximum.accumulate(m[::-1], 0)[::-1]
        a += (p & m).sum()
        b += (~p & ~m & above).sum()
        n += m.size  # above: not the street under the walls
    return float(a + 0.4 * b) / n


def score(cams, model, edges, tol=0.0025):
    """'gain' ranks poses: edge agreement (all round, and again for the exported part) minus the sky error. Also the share of model edges with an image edge of their direction within tol x width, by kind."""
    A = []
    for j, (X, K, N, _) in enumerate(model.parts):
        if len(X):
            p, z = cams[j].project(X)
            q, ok = edges[j].nearest(p, N, K == 0)
            ok &= z > 0.5
            d = q - p
            r = np.abs((N * d).sum(1))
            t = np.abs(N[:, 0] * d[:, 1] - N[:, 1] * d[:, 0])
            A.append(np.c_[r[ok] / cams[j].w, t[ok] / cams[j].w, K[ok]])
    if not A:
        return dict(all=0.0, sky_pct=100.0, gain=-1.0)  # the camera has ended up inside a wall and sees nothing
    A = np.concatenate(A)
    hit = (A[:, 0] < tol) & (A[:, 1] < 4 * tol)
    sig = 3 * cams[0].f / 700
    e = sky_error(model, edges)
    o = {
        'all': float(hit.mean()),
        'sky_pct': e * 100,
        'gain': float(match(cams, model, edges, sig)[0])
        + (0.5 * float(match(cams, model, edges, sig, view=True)[0]) if model.focus else 0)
        - e * (1 if len(cams) > 1 else SKY),
    }
    for k, n in enumerate(('sky', 'occ', 'crease', 'foot')):
        i = A[:, 2] == k
        o[n] = float(hit[i].mean()) if i.sum() > 30 else None
    return o


def lines(cams, imgs, min_len=28):
    """Straight segments of all crops as unit normals of the plane through camera and line, in the rig frame, with their length as weight."""
    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
    N, W = [], []
    for c, im in zip(cams, imgs):
        q = lsd.detect(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))[0]
        if q is None:
            continue
        q = q.reshape(-1, 4) + 0.5
        L = np.hypot(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
        q = q[L > min_len * c.w / 700 if len(cams) > 1 else L > min_len]
        L = np.hypot(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
        ray = lambda u, v: np.c_[(u - c.cx) / c.f, -(v - c.cy) / c.f, -np.ones(len(u))]
        n = np.cross(ray(q[:, 0], q[:, 1]), ray(q[:, 2], q[:, 3]))
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        N.append(n @ c.rel.T)
        W.append(np.minimum(L, 250))
    return np.concatenate(N), np.concatenate(W)


def upright(N, W, pitch0=0.0, roll0=0.0, span=26, sig=1.0):
    """Pitch and roll (radians) from the lines that are vertical in the world: their planes all contain the up direction."""
    s2 = math.radians(sig) ** 2 * 2
    P, R = np.meshgrid(
        np.radians(np.arange(-span, span + 0.1, 1.0)) + pitch0,
        np.radians(np.arange(-14, 14.1, 1.0)) + roll0,
        indexing='ij',
    )
    up = np.stack([G.rot(0, p, r).T @ [0, 1, 0] for p, r in zip(P.ravel(), R.ravel())])
    d = N @ up.T
    sc = (W[:, None] * np.exp(-d * d / s2)).sum(0)
    u = up[np.argmax(sc)]
    for sg in (1.0, 0.7, 0.5, 0.4, 0.3):  # least squares on the plane normals that agree
        w = W * np.exp(-((N @ u) ** 2) / (2 * math.radians(sg) ** 2))
        e, V = np.linalg.eigh((N * w[:, None]).T @ N)
        v = V[:, 0]
        u = v * np.sign(v @ u)
    return math.asin(max(-1, min(1, -u[2]))), math.atan2(u[0], u[1]), float(np.max(sc) / np.median(sc))


def straightened(img, f):
    """Many photographers straighten their verticals afterwards: the camera then looks level, but the optical centre is no longer in the middle of the picture. It lies at the height where the street vanishes.
    f = focal length / width. -> height v and position u of the vanishing point in pixels, how far the verticals lean towards each other across the width (radians), and how far they would lean in a camera that was tilted."""
    h, w = img.shape[:2]
    q = (
        cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
        .detect(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))[0]
        .reshape(-1, 4)
        + 0.5
    )
    d = q[:, 2:] - q[:, :2]
    L = np.hypot(*d.T)
    k = L > w / 64
    q, d, L = q[k], d[k], L[k]
    m = (q[:, :2] + q[:, 2:]) / 2
    a = np.degrees(np.arctan2(np.abs(d[:, 1]), np.abs(d[:, 0])))
    W = np.minimum(L, w / 8)
    i = (a > 4) & (a < 78)
    n = np.c_[-d[i, 1], d[i, 0]] / L[i, None]
    c = (n * m[i]).sum(1)
    best = (0, 0, 0)
    for v in np.arange(
        0.15 * h, h, h / 160
    ):  # every line votes for the points it runs through, with 0.7 degrees of tolerance seen from its middle
        u = np.arange(-0.25 * w, 1.25 * w, w / 160)
        far = np.hypot(m[i, 0, None] - u, m[i, 1, None] - v)
        e = (n[:, 0, None] * u + n[:, 1, None] * v - c[:, None]) / np.maximum(far, w / 30)
        s = (W[i, None] * np.exp(-e * e / (2 * math.radians(0.7) ** 2))).sum(0)
        j = int(np.argmax(s))
        best = max(best, (float(s[j]), float(v), float(u[j])))
    v, u = best[1:]
    z = a > 78
    t = np.arctan(d[z, 0] / np.where(np.abs(d[z, 1]) > 1e-3, d[z, 1], 1e-3))
    x = m[z, 0] / w - 0.5
    lean = 0.0
    ww = W[z].copy()
    for _ in range(12):
        A = np.c_[np.ones(len(x)), x]
        p = np.linalg.lstsq(A * ww[:, None], t * ww, rcond=None)[0]
        r = t - A @ p
        ww = W[z] * np.exp(-((r / math.radians(1.2)) ** 2) / 2)
        lean = float(p[1])
    return v, u, lean, (v - h / 2) / w / f**2


def headings(N, W, pitch, roll, sig=0.8):
    """Headings (radians, modulo 90 degrees) at which horizontal lines run along the street grid, best first."""
    M = G.rot(0, pitch, roll)
    n = N @ M.T
    hor = np.abs(n[:, 1]) < 0.9995
    n, w = n[hor], W[hor]
    A = np.radians(np.arange(0, 90, 0.25))
    out = []
    s2 = 2 * math.radians(sig) ** 2
    vert = np.abs(n @ [0, 1, 0]) < math.radians(1.2)
    w = w * ~vert
    # a world direction a at yaw t lies in the plane of the line: n . (Ry(t)^T a) = 0
    dx = np.stack([np.cos(A), 0 * A, np.sin(A)])
    dz = np.stack([-np.sin(A), 0 * A, np.cos(A)])
    s = (w[:, None] * (np.exp(-((n @ dx) ** 2) / s2) + np.exp(-((n @ dz) ** 2) / s2))).sum(0)
    for i in np.argsort(-s):
        if all(abs((A[i] - a + math.pi / 4) % (math.pi / 2) - math.pi / 4) > math.radians(4) for a, _ in out):
            out.append((float(A[i]), float(s[i] / np.median(s))))
        if len(out) == 3:
            break
    return out


def match(cams, model, edges, sig, shifts=((0, 0, 0),), w=(2.0, 1.2, 1.0, 0.3), view=False):
    """Zero-mean agreement between the model's edges and the image for a list of position shifts (dx, dy, dz) of the rig. Every building has one vote, larger ones up to five times that of a sliver, and only agreement counts:
    a tree in front of a house or one house with a wide roof overhang cannot decide. Close walls get a wider tolerance (NOISE at their distance). 0 = chance. view = only the part of a panorama that is exported."""
    T = np.asarray(shifts, float)
    ids, inv = np.unique(np.concatenate([p[3] for p in model.parts]), return_inverse=True)
    num, den, cnt = np.zeros((len(ids), len(T)), np.float32), np.zeros(len(ids)), np.zeros(len(ids))
    a0 = 0
    for j, (c, (X, K, N, B), e) in enumerate(zip(cams, model.parts, edges)):
        ib = inv[a0 : a0 + len(X)]
        a0 += len(X)
        if view:
            i = model.focus[j] == 1
            X, K, N, ib = X[i], K[i], N[i], ib[i]
        if not len(X):
            continue
        k = e.bins(N, K == 0)
        W = np.asarray(w)[K]
        M = c.M
        q0 = (X - c.pos) @ M
        t = T @ M
        z = -(q0[None, :, 2] - t[:, None, 2])
        ok = z > 0.5
        z = np.maximum(z, 0.5)
        u = ((q0[None, :, 0] - t[:, None, 0]) / z * c.f + c.cx) / 2
        v = (-(q0[None, :, 1] - t[:, None, 1]) / z * c.f + c.cy) / 2
        tol = np.clip(np.ceil(np.log2(np.maximum(NOISE * c.f / np.maximum(-q0[:, 2], 1), 1) / sig)), 0, 2).astype(int)
        iu, iv = u.astype(np.int32), v.astype(np.int32)
        A = np.zeros(u.shape, np.float32)
        for l in range(3):
            i = tol == l
            if i.any():
                E = e.excess(sig * 2**l)
                H, V = E.shape[1:]
                o = ok[:, i] & (iu[:, i] >= 0) & (iv[:, i] >= 0) & (iu[:, i] < V) & (iv[:, i] < H)
                A[:, i] = np.where(o, E[k[i][None, :], np.clip(iv[:, i], 0, H - 1), np.clip(iu[:, i], 0, V - 1)], 0) * (
                    W[i] / 120
                )
        o = np.argsort(ib, kind='stable')
        q, a = np.unique(ib[o], return_index=True)
        num[q] += np.add.reduceat(A[:, o], a, axis=1).T
        den += np.bincount(ib, W, len(ids))
        cnt += np.bincount(ib, None, len(ids))
    g = np.sqrt(np.minimum(cnt, 300)) * (cnt >= 12)
    return (np.maximum(num / np.maximum(den, 1e-9)[:, None], 0) * g[:, None]).sum(0) / max(g.sum(), 1e-9)


BLOCK_W = np.array([2.0, 1.3, 1.0, 0.3])


def blocks(cams, model, edges, sig, step, R, noise=0.3, beta=2.0):
    """Where does every block of the massing (one building, about 230 px wide) fit best in the picture? For all shifts in a window the block's edges are read from the zero-mean edge maps; the score surface becomes
    a probability, its mean and covariance are the measurement. Blocks with a clear outline give a sharp answer, repeated windows or a lone roof line a wide one. -> list of (crop, mean shift [2], covariance [2,2], jacobian [2,8], z of shift 0, best z, points, centre [2], depth)"""
    g = np.arange(-R, R + 1)
    DX, DY = (a.ravel() for a in np.meshgrid(g, g))
    D = np.c_[DX, DY] * float(step)
    out = []

    def one(j):
        X, K, N, B = model.parts[j]
        c, e, u = cams[j], edges[j], cams[j].f / 700.0
        if len(X) < 25:
            return []
        p, z, J = jac(cams, j, X)
        key = B * 4096 + (np.clip(p[:, 0] // (230 * u), 0, 60) * 64 + np.clip(p[:, 1] // (420 * u), 0, 60)).astype(int)
        o = np.argsort(key, kind='stable')
        _, a, n = np.unique(key[o], return_index=True, return_counts=True)
        E = e.excess(sig)
        k = e.bins(N, K == 0)
        w = BLOCK_W[K]
        H, W = E.shape[1:]
        res = []
        for s0, m in zip(a, n):
            if m < 25:
                continue
            i = o[s0 : s0 + m]
            x = ((p[i, 0, None] + D[:, 0]) / 2).astype(np.int32)
            y = ((p[i, 1, None] + D[:, 1]) / 2).astype(np.int32)
            ok = (x >= 0) & (y >= 0) & (x < W) & (y < H)
            S_ = (
                (np.where(ok, E[k[i, None], np.clip(y, 0, H - 1), np.clip(x, 0, W - 1)], 0) * w[i, None]).sum(0)
                / w[i].sum()
                / 120
            )
            zz = (S_ - S_.mean()) / (S_.std() + 0.01)
            L = beta * zz - (D**2).sum(1) / (2 * (0.6 * R * step) ** 2)
            P = np.exp(L - L.max())
            P /= P.sum()
            mu = P @ D
            d = D - mu
            C = (P[:, None] * d).T @ d
            dep = float(np.median(z[i]))
            C = C + np.eye(2) * ((sig / 3) ** 2 + (noise * c.f / dep) ** 2)
            res.append(
                (
                    j,
                    mu,
                    C,
                    J[i].mean(0),
                    float(zz[len(D) // 2]),
                    float(zz.max()),
                    m,
                    p[i].mean(0),
                    dep,
                    float(S_[len(D) // 2]),
                )
            )
        return res

    for r in G.pmap(one, range(len(cams))):
        out += r
    return out
