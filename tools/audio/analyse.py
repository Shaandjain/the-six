"""Our ears: spectrograms, loudness and order tables for the WAV files written by tools/audio/*.mjs.

  analyse.py spec out.png a.wav [b.wav ...] [--max 8000] [--log] [--nfft 4096] [--dyn 80] [--ch 0] [--t 0,8] [--cols 2] [--w 760] [--h 320] [--orders sweep.json]
  analyse.py wave out.png a.wav [...] --t 1.0,1.05       waveform zoom
  analyse.py stats a.wav [...]                           LUFS (BS.1770-4), true peak, crest, centroid, band levels, clicks
  analyse.py orders a.wav rpm.json [--ch 0]              level of each engine order against rpm
rpm.json: [[t, rpm], ...]"""

import argparse, json, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import signal
from scipy.io import wavfile


def load(f):
    sr, x = wavfile.read(f)
    x = x.astype(np.float64) if x.dtype.kind == 'f' else x / 32768.0
    return sr, x[:, None] if x.ndim == 1 else x


LUT = (
    lambda p: np.stack([np.interp(np.linspace(0, 1, 256), p[:, 0], p[:, i]) for i in (1, 2, 3)], 1).astype(np.uint8)
)(
    np.array(
        [
            [0, 0, 0, 4],
            [0.15, 28, 16, 68],
            [0.3, 79, 18, 123],
            [0.45, 129, 37, 129],
            [0.6, 181, 54, 122],
            [0.72, 229, 80, 100],
            [0.84, 251, 135, 97],
            [0.93, 254, 194, 135],
            [1, 252, 253, 191],
        ]
    )
)


def stft(x, sr, nfft, hop):
    w = signal.get_window('hann', nfft)
    n = max(1, 1 + (len(x) - nfft) // hop)
    x = np.pad(x, (0, max(0, nfft - len(x))))
    F = np.lib.stride_tricks.sliding_window_view(x, nfft)[::hop][:n] * w
    return 20 * np.log10(np.abs(np.fft.rfft(F, axis=1)) * 2 / w.sum() + 1e-9)  # dBFS of a sine, time x freq


def panel(f, a, title=None):
    sr, X = load(f)
    x = X[:, min(a.ch, X.shape[1] - 1)] if a.ch >= 0 else X.mean(1)
    t0, t1 = 0, len(x) / sr
    if a.t:
        t0, t1 = map(float, a.t.split(','))
        x = x[int(t0 * sr) : int(t1 * sr)]
        t1 = min(t1, t0 + len(x) / sr)
    W, H, L, B = a.w, a.h, 44, 18
    hop = max(16, int(len(x) / (W * 1.0)))
    S = stft(x, sr, a.nfft, hop)
    T, K = S.shape
    top = a.ref if a.ref is not None else np.percentile(S, 99.95)
    fr = np.geomspace(a.min, a.max, H) if a.log else np.linspace(0, a.max, H)
    k = fr / (sr / a.nfft)
    k0 = np.clip(k.astype(int), 0, K - 2)
    G = S[:, k0] * (1 - (k - k0)) + S[:, k0 + 1] * (k - k0)
    if a.log:  # wide bins at the top: show the peak inside each pixel
        e = np.append(k, k[-1] * (k[-1] / k[-2]))
        for i in range(H):
            lo, hi = int(e[i]), int(np.ceil(e[i + 1]))
            if hi - lo > 2:
                G[:, i] = S[:, lo : min(hi, K)].max(1)
    I = np.clip((G - (top - a.dyn)) / a.dyn, 0, 1)
    im = Image.fromarray(LUT[(I.T[::-1] * 255).astype(np.uint8)]).resize((W, H), Image.BILINEAR)
    P = Image.new('RGB', (W + L + 6, H + B + 16), (18, 18, 20))
    P.paste(im, (L, 16))
    d = ImageDraw.Draw(P)
    d.text((L, 2), (title or f.split('/')[-1]) + f'   top {top:.0f} dB, range {a.dyn:.0f}', fill=(230, 230, 230))
    marks = (
        [30, 60, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
        if a.log
        else np.arange(0, a.max + 1, max(100, round(a.max / 8 / 100) * 100))
    )
    for m in marks:
        if a.log and not a.min <= m <= a.max:
            continue
        y = 16 + H - 1 - (np.log(m / a.min) / np.log(a.max / a.min) if a.log else m / a.max) * (H - 1)
        d.line((L - 4, y, L, y), fill=(200, 200, 200))
        d.text((2, y - 6), f'{m / 1000:g}k' if m >= 1000 else f'{m:g}', fill=(200, 200, 200))
    dt = t1 - t0
    st = 10 ** np.floor(np.log10(dt / 5))
    st *= 5 if dt / st > 25 else 2 if dt / st > 10 else 1
    for t in np.arange(np.ceil(t0 / st) * st, t1, st):
        px = L + (t - t0) / dt * W
        d.line((px, 16 + H, px, 20 + H), fill=(200, 200, 200))
        d.text((px + 2, H + 18), f'{t:g}s', fill=(200, 200, 200))
    if a.orders:
        R = np.array(json.load(open(a.orders)))
        tt = np.linspace(t0, t1, 60)
        r = np.interp(tt, R[:, 0], R[:, 1])
        for o in (1.5, 3, 4.5, 6, 9, 12):
            fo = r / 60 * o
            for i in range(0, 59, 6):
                if fo[i] < a.max:
                    d.line(
                        (
                            L + W * i / 60,
                            16 + H - fo[i] / a.max * H,
                            L + W * (i + 1.4) / 60,
                            16 + H - np.interp(i + 1.4, range(60), fo) / a.max * H,
                        ),
                        fill=(90, 255, 170),
                    )
            if fo[-1] < a.max:
                d.text((L + W - 22, 10 + H - fo[-1] / a.max * H), f'{o:g}', fill=(90, 255, 170))
    return P


def sheet(ps, cols):
    rows = [ps[i : i + cols] for i in range(0, len(ps), cols)]
    w = max(sum(p.width for p in r) for r in rows)
    S = Image.new('RGB', (w, sum(max(p.height for p in r) for r in rows)), (18, 18, 20))
    y = 0
    for r in rows:
        x = 0
        for p in r:
            S.paste(p, (x, y))
            x += p.width
        y += max(p.height for p in r)
    return S


def wavep(f, a):
    sr, X = load(f)
    t0, t1 = map(float, a.t.split(',')) if a.t else (0, len(X) / sr)
    x = X[int(t0 * sr) : int(t1 * sr)]
    P = Image.new('RGB', (a.w + 50, a.h + 20), (18, 18, 20))
    d = ImageDraw.Draw(P)
    m = np.abs(x).max() or 1
    d.text((50, 2), f'{f.split("/")[-1]}  +-{m:.3f}  {t0:g}..{t1:g}s', fill=(230, 230, 230))
    n = len(x)
    for c, col in zip(
        range(x.shape[1]) if a.ch < 0 else [a.ch], [(120, 200, 255), (255, 170, 90), (130, 230, 130)] * 4
    ):
        if n > a.w * 2:
            e = np.linspace(0, n, a.w + 1).astype(int)
            for i in range(a.w):
                s = x[e[i] : e[i + 1], c]
                d.line(
                    (50 + i, 16 + a.h / 2 - s.max() / m * a.h / 2.1, 50 + i, 16 + a.h / 2 - s.min() / m * a.h / 2.1),
                    fill=col,
                )
        else:
            d.line([(50 + i / n * a.w, 16 + a.h / 2 - v / m * a.h / 2.1) for i, v in enumerate(x[:, c])], fill=col)
    return P


def kweight(x, sr):
    # BS.1770-4 filters, designed for the actual rate
    G, Q, f = 3.999843853973347, 0.7071752369554196, 1681.974450955533
    K = np.tan(np.pi * f / sr)
    Vh = 10 ** (G / 20)
    Vb = Vh**0.4996667741545416
    a0 = 1 + K / Q + K * K
    b1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0]
    a1 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    Q, f = 0.5003270373238773, 38.13547087602444
    K = np.tan(np.pi * f / sr)
    a0 = 1 + K / Q + K * K
    a2 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]
    return signal.lfilter([1, -2, 1], a2, signal.lfilter(b1, a1, x, axis=0), axis=0)


def lufs(X, sr):
    y = kweight(X, sr)
    n, h = int(0.4 * sr), int(0.1 * sr)
    if len(y) < n:
        y = np.pad(y, ((0, n - len(y)), (0, 0)))
    c = np.cumsum(np.vstack([np.zeros((1, y.shape[1])), y**2]), 0)
    z = ((c[n::h] - c[:-n:h][: len(c[n::h])]) / n).sum(1)
    l = -0.691 + 10 * np.log10(z + 1e-12)
    g = z[l > -70]
    if not len(g):
        return -99.0, l
    r = -0.691 + 10 * np.log10(g.mean()) - 10
    g = z[(l > -70) & (l > r)]
    return -0.691 + 10 * np.log10(g.mean()), l


def truepeak(X):
    return max(np.abs(signal.resample_poly(X[:, c], 4, 1)).max() for c in range(X.shape[1]))


def clicks(X, sr):
    """isolated jumps: high-passed at 9 kHz, peak against the local 20 ms level. Above about 25 dB something snapped."""
    s = signal.butter(4, 9000 / (sr / 2), 'high', output='sos')
    y = np.abs(signal.sosfilt(s, X.sum(1)))
    n = int(0.02 * sr)
    r = np.sqrt(signal.fftconvolve(y**2, np.ones(n) / n, 'same').clip(1e-14))
    q = 20 * np.log10(y / r)
    i = int(np.argmax(np.where(y > 1e-3, q, -99)))
    return q[i] if y[i] > 1e-3 else 0.0, i / sr


def stats(files):
    print(
        f'{"file":28} {"sec":>6} {"LUFS":>6} {"max M":>6} {"TP dB":>6} {"rms":>6} {"crest":>5} {"centr":>6}   20-80 80-250  -800  -2.5k   -8k   -20k (dB)   sharpest snap'
    )
    for f in files:
        sr, X = load(f)
        L, l = lufs(X, sr)
        rms = np.sqrt((X**2).mean()) + 1e-9
        F, P = signal.welch(X.mean(1), sr, nperseg=min(8192, len(X)))
        E = lambda a, b: 10 * np.log10(P[(F >= a) & (F < b)].sum() * (F[1]) + 1e-12)
        print(
            f'{f.split("/")[-1]:28} {len(X) / sr:6.1f} {L:6.1f} {l.max():6.1f} {20 * np.log10(truepeak(X) + 1e-9):6.1f} {20 * np.log10(rms):6.1f} {20 * np.log10(np.abs(X).max() / rms + 1e-9):5.1f} {(F * P).sum() / P.sum():6.0f}  '
            + ' '.join(
                f'{E(a, b):6.1f}'
                for a, b in ((20, 80), (80, 250), (250, 800), (800, 2500), (2500, 8000), (8000, 20000))
            )
            + '   %4.1f dB at %.3f s' % clicks(X, sr)
        )


def orders(f, rj, ch):
    """resample to constant crank angle, then the FFT bins are engine orders"""
    sr, X = load(f)
    x = X[:, ch]
    R = np.array(json.load(open(rj)))
    t = np.arange(len(x)) / sr
    rpm = np.interp(t, R[:, 0], R[:, 1])
    rev = np.cumsum(rpm / 60) / sr
    spr = 512
    ang = np.arange(0, rev[-1], 1 / spr)
    y = np.interp(ang, rev, x)
    ra = np.interp(ang, rev, rpm)
    N = spr * 16
    O = (0.5, 1, 1.5, 2, 3, 4.5, 6, 7.5, 9, 12, 15, 18)
    print('   rpm ' + ''.join(f'{o:>7g}' for o in O) + '   noise between orders')
    edges = np.arange(np.floor(rpm.min() / 1000) * 1000, rpm.max() + 1, 1000)
    for lo in edges:
        A = []
        for s in range(0, len(y) - N, N // 2):
            if lo <= ra[s + N // 2] < lo + 1000:
                A.append(np.abs(np.fft.rfft(y[s : s + N] * np.hanning(N))) * 4 / N)
        if not A:
            continue
        A = np.sqrt((np.array(A) ** 2).mean(0))
        pick = lambda o: A[int(o * 16) - 2 : int(o * 16) + 3].max()
        mid = np.sqrt(
            np.mean([A[int((o + 0.25) * 16) - 1 : int((o + 0.25) * 16) + 2].mean() ** 2 for o in np.arange(2, 12, 0.5)])
        )
        ref = max(pick(o) for o in O)
        print(
            f'{lo:6.0f} '
            + ''.join(f'{20 * np.log10(pick(o) / ref + 1e-9):7.1f}' for o in O)
            + f'   {20 * np.log10(mid / ref + 1e-9):6.1f}      (0 dB = {20 * np.log10(ref):.1f} dBFS)'
        )


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('cmd')
    p.add_argument('args', nargs='+')
    p.add_argument('--max', type=float, default=8000)
    p.add_argument('--min', type=float, default=30)
    p.add_argument('--log', action='store_true')
    p.add_argument('--nfft', type=int, default=4096)
    p.add_argument('--dyn', type=float, default=80)
    p.add_argument('--ref', type=float)
    p.add_argument('--ch', type=int, default=0)
    p.add_argument('--t', default='')
    p.add_argument('--cols', type=int, default=2)
    p.add_argument('--w', type=int, default=760)
    p.add_argument('--h', type=int, default=320)
    p.add_argument('--orders', default='')
    a = p.parse_args()
    if a.cmd == 'spec':
        S = sheet([panel(f, a) for f in a.args[1:]], a.cols)
        S.save(a.args[0])
        print(a.args[0], S.size)
    elif a.cmd == 'wave':
        S = sheet([wavep(f, a) for f in a.args[1:]], a.cols)
        S.save(a.args[0])
        print(a.args[0], S.size)
    elif a.cmd == 'stats':
        stats(a.args)
    elif a.cmd == 'orders':
        orders(a.args[0], a.args[1], a.ch)
    else:
        sys.exit(__doc__)
