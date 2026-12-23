"""Spectral reference for the sky module (41 wavelengths, Hillaire-style single + multiple scattering). Not used at run time.
It produced the constants in atmosphere.ts:   .cache/venv/bin/python src/sky/reference.py fit     4 wavelengths and their RGB matrix
                                              .cache/venv/bin/python src/sky/reference.py table   mean clear-sky radiance by sun elevation and haze
Data: ASTM G-173 extraterrestrial spectrum (10 nm bins), Bremen O3 cross sections at 233 K, CIE 1931 fits by Wyman et al. 2013."""
import sys, itertools, numpy as np
lam = np.arange(380, 781, 10).astype(float); NL = len(lam); lt = np.arange(360, 831, 10) + 5.
E0 = np.interp(lam, lt, [1.11776,1.14259,1.01249,1.14716,1.72765,1.73054,1.6887,1.61253,1.91198,2.03474,2.02042,2.02212,1.93377,1.95809,1.91686,1.8298,1.8685,1.8931,1.85149,1.8504,1.8341,1.8345,1.8147,1.78158,1.7533,1.6965,1.68194,1.64654,1.6048,1.52143,1.55622,1.5113,1.474,1.4482,1.41018,1.36775,1.34188,1.31429,1.28303,1.26758,1.2367,1.2082,1.18737,1.14683,1.12362,1.1058,1.07124,1.04992])
O3 = np.interp(lam, lt, 1e-27 * np.array([1.18,.2182,.2818,.6636,1.527,2.763,5.52,8.451,15.82,23.16,36.69,49.24,77.52,90.16,148,160.2,213.9,275.5,309.1,350,426.6,467.2,439.8,470.1,501.9,430.5,374,321.5,266.2,223.8,185.2,147.3,120.9,94.23,74.55,65.66,51.05,41.5,42.28,32.37,24.51,28.01,25.34,16.24,14.65,20.78,13.83,7.105]))
def lobe(m, s1, s2): t = (lam - m) * np.where(lam < m, 1 / s1, 1 / s2); return np.exp(-.5 * t * t)
XYZ = np.stack([1.056 * lobe(599.8, 37.9, 31.) + .362 * lobe(442., 16., 26.7) - .065 * lobe(501.1, 20.4, 26.2), .821 * lobe(568.8, 46.9, 40.5) + .286 * lobe(530.9, 16.3, 31.1), 1.217 * lobe(437., 11.8, 36.) + .681 * lobe(459., 26., 13.8)])
CMF = np.array([[3.2404542, -1.5371385, -.4985314], [-.969266, 1.8760108, .041556], [.0556434, -.2040259, 1.0572252]]) @ XYZ * 683.002 * 10 / 100     # to scene units (100 lx, 100 cd/m2)
LUM = np.array([.2126, .7152, .0722]); Rg, Rt, HR, HM, FWD = 6371e3, 6471e3, 8000., 700., .45
def dens(h): return np.exp(-h / HR), np.exp(-h / HM), np.maximum(0, 1 - np.abs(h - 25e3) / 15e3)
def hg(c, g): return (1 - g * g) / (4 * np.pi * (1 + g * g - 2 * g * c) ** 1.5)
class Model:
    """aod = haze optical depth at 550 nm, Angstrom exponent 1.3, single-scattering albedo 0.94, 320 DU ozone, ground albedo 0.18"""
    def __init__(s, aod, albedo=.18):
        s.bR = 1.24062e-6 * (lam / 1000) ** -4; s.bMe = aod / HM * (lam / 550) ** -1.3; s.bMs = .94 * s.bMe; s.bO = O3 * 320 * 2.687e20 / 15e3; s.albedo = albedo; s.lut(); s.multi()
    def ext(s, h): r, m, o = dens(h); return r[..., None] * s.bR + m[..., None] * s.bMe + o[..., None] * s.bO
    def lut(s, nh=48, nm=192, n=200):
        s.nh, s.nm = nh, nm; h = np.linspace(0, 1, nh) ** 2 * (Rt - Rg); m = np.linspace(-1, 1, nm); m = np.sign(m) * np.abs(m) ** 2.2; H, Mu = np.meshgrid(h, m, indexing='ij'); r = Rg + H; b = r * Mu; d = -b + np.sqrt(np.maximum(b * b - r * r + Rt * Rt, 0)); T = np.zeros(H.shape + (NL,))
        for k in range(n): u = (k + .5) / n; t = d * u * u; T += s.ext(np.maximum(np.sqrt(r * r + t * t + 2 * r * Mu * t) - Rg, 0)) * (d * 2 * u / n)[..., None]
        s.tau = T
    def trans(s, h, mu):
        a = np.sqrt(np.clip(h / (Rt - Rg), 0, 1)) * (s.nh - 1); b = (np.sign(mu) * np.abs(mu) ** (1 / 2.2) + 1) / 2 * (s.nm - 1); i = np.clip(a.astype(int), 0, s.nh - 2); j = np.clip(b.astype(int), 0, s.nm - 2); f = (a - i)[..., None]; g = (b - j)[..., None]
        L = (s.tau[i, j] * (1 - f) + s.tau[i + 1, j] * f) * (1 - g) + (s.tau[i, j + 1] * (1 - f) + s.tau[i + 1, j + 1] * f) * g; v = np.clip((mu + np.sqrt(np.maximum(0, 1 - (Rg / (Rg + h)) ** 2))) / .00934 + .5, 0, 1); return np.exp(-L) * (v * v * (3 - 2 * v))[..., None]
    def march(s, r0, V, S, n, iso=False):
        mu = V[..., 1]; b = r0 * mu; q = b * b - r0 * r0 + Rg * Rg; hit = (mu < 0) & (q > 0); d = np.where(hit, -b - np.sqrt(np.maximum(q, 0)), -b + np.sqrt(np.maximum(b * b - r0 * r0 + Rt * Rt, 0))); c = (V * S).sum(-1)
        PR = np.full_like(c, .25 / np.pi) if iso else 3 / (16 * np.pi) * (1 + c * c); PM = PR if iso else .05 * hg(c, .96) + .87 * hg(c, .7) + .08 * hg(c, -.35); T = np.ones(c.shape + (NL,)); L = np.zeros_like(T); F = np.zeros_like(T)
        for k in range(n):
            t0, t1 = d * (k / n) ** 2, d * ((k + 1) / n) ** 2; P = V * ((t0 + t1) / 2)[..., None]; P[..., 1] += r0; r = np.linalg.norm(P, axis=-1); h = np.maximum(r - Rg, 0); m = (P * S).sum(-1) / r; dr, dm, _ = dens(h); sr = dr[..., None] * s.bR; sm = dm[..., None] * s.bMs; e = s.ext(h) - (0 if iso else FWD) * sm   # light scattered almost straight ahead by haze is not lost to the view ray (delta scaling)
            J = s.trans(h, m) * (sr * PR[..., None] + sm * PM[..., None]);
            if not iso: J = J + (sr + sm) * s.psi(h, m)
            a = np.exp(-e * (t1 - t0)[..., None]); I = (1 - a) / np.maximum(e, 1e-12); L += T * J * I; F += T * (sr + sm) * I; T = T * a
        P = V * d[..., None]; P[..., 1] += r0; m = (P * S).sum(-1) / np.linalg.norm(P, axis=-1); return L, F, np.where(hit[..., None], T * s.trans(np.zeros_like(m), m) * np.maximum(m, 0)[..., None] * s.albedo / np.pi, 0)
    def multi(s, nh=16, nm=40, nd=8):
        s.mh = np.linspace(0, 1, nh) ** 2 * (Rt - Rg) * .999 + 10; m = np.linspace(-1, 1, nm); m = np.sign(m) * np.abs(m) ** 1.8; s.ms = np.zeros((nh, nm, NL)); C, A = np.meshgrid(1 - 2 * (np.arange(nd) + .5) / nd, 2 * np.pi * (np.arange(nd) + .5) / nd, indexing='ij'); q = np.sqrt(1 - C * C); D = np.stack([q * np.cos(A), C, q * np.sin(A)], -1).reshape(-1, 3)
        for i, h in enumerate(s.mh): L, F, G = s.march(Rg + h, np.repeat(D[None], nm, 0), np.stack([np.sqrt(1 - m * m), m, 0 * m], -1)[:, None], 24, True); s.ms[i] = (L + G).mean(1) / (1 - F.mean(1))
    def psi(s, h, mu):
        a = np.sqrt(np.clip((h - 10) / ((Rt - Rg) * .999), 0, 1)) * (len(s.mh) - 1); b = (np.sign(mu) * np.abs(mu) ** (1 / 1.8) + 1) / 2 * (s.ms.shape[1] - 1); i = np.clip(a.astype(int), 0, len(s.mh) - 2); j = np.clip(b.astype(int), 0, s.ms.shape[1] - 2); f = (a - i)[..., None]; g = (b - j)[..., None]
        return (s.ms[i, j] * (1 - f) + s.ms[i + 1, j] * f) * (1 - g) + (s.ms[i, j + 1] * (1 - f) + s.ms[i + 1, j + 1] * f) * g
def rgb(x): return (x * E0) @ CMF.T
def sun(el): e = np.radians(el); return np.array([np.cos(e), np.sin(e), 0.])
def hemi(a, b): Y, P = np.meshgrid((np.arange(a) + .5) / a, np.pi * (np.arange(b) + .5) / b, indexing='ij'); s = np.sqrt(1 - Y * Y); return np.stack([s * np.cos(P), Y, s * np.sin(P)], -1)
def fit():
    X, W = [], []
    for aod in (.05, .1, .18, .3):
        m = Model(aod)
        for el in (68, 50, 35, 22, 14, 8, 5, 3, 1, 0, -1, -2, -3, -4, -5, -6, -8, -10, -12):
            L = m.march(Rg + 100, hemi(7, 5), sun(el), 48)[0].reshape(-1, NL); X.append(L); W.append(np.ones(len(L)))
            for h in (100., 1500., 4000., 9000.):
                T = m.trans(np.array(h), np.array(np.sin(np.radians(el))))
                if T @ (E0 * XYZ[1]) > 1e-4 * (E0 @ XYZ[1]): X.append(T[None] * .03); W.append(np.full(1, 4.))
    X = np.concatenate(X); Y = rgb(X); w = np.concatenate(W) / np.maximum(Y @ LUM, 1e-12); A = X * E0 * w[:, None]; B = Y * w[:, None]; G, H = A.T @ A, A.T @ B; best = (1e9,)
    for c in itertools.combinations(range(2, 32), 4):
        c = np.array(c)
        if min(np.diff(c)) < 2: continue
        g, h = G[np.ix_(c, c)], H[c]; K = np.linalg.solve(g + np.eye(4) * np.trace(g) * 2e-6, h); e = (B ** 2).sum() - 2 * (K * h).sum() + (K * (g @ K)).sum()
        if e < best[0]: best = (e, c, K)
    e, c, K = best; print('wavelengths', lam[c], 'rms relative error', np.sqrt(e / B.size)); print('TO_RGB', np.round(K.T * E0[c], 3).tolist()); print('betaR', 1.24062e-6 * (lam[c] / 1000) ** -4); print('ozone', O3[c] * 320 * 2.687e20 / 15e3); print('haze', (lam[c] / 550) ** -1.3)
ELEV = [-18, -15, -12, -10, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 6, 8, 11, 15, 20, 27, 36, 48, 60, 72]; AODS = [.03, .08, .18, .36]
def table():
    for aod in AODS:
        m = Model(aod); print(f'  // haze optical depth {aod}'); D = hemi(14, 14); out = []
        for el in ELEV: out += [f'{v:.4g}' for v in np.maximum(rgb(m.march(Rg + 100, D, sun(el), 64)[0]).mean((0, 1)), 1e-9)]
        print('  ' + ', '.join(out) + ',')
if __name__ == '__main__': {'fit': fit, 'table': table}[sys.argv[1]]()
