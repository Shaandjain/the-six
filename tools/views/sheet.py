"""Second half of compare.mjs: python tools/views/sheet.py <run.json>. One sheet per view (photo, render, half and half, table), index pages, stats.json and a summary on the terminal.
The numbers compare the same pixels of both pictures, surface by surface (label maps from masks.py), in linear light. The camera decides exposure and white balance, so both are taken out first
(the median over the picture) and listed separately: what remains is a surface that is too bright, too blue or too red against its surroundings.
Driving lanes (viewpoints.json) have no photo from the same spot: their sheet shows one from nearby and marks where each landmark must stand."""

import json, math, os, sys
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masks import NAMES, read as read_mask

SKY = {1}
FONT = next(
    f
    for f in (
        '/System/Library/Fonts/Helvetica.ttc',
        '/System/Library/Fonts/HelveticaNeue.ttc',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    )
    if os.path.exists(f)
)
INK, DIM, PAPER = (228, 226, 220), (150, 148, 142), (24, 25, 27)


def font(size, bold=False):
    return ImageFont.truetype(FONT, size, index=1 if bold and FONT.endswith('.ttc') else 0)


def linear(im):
    x = im[..., ::-1].astype(np.float32) / 255
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return tuple(int(round(v)) for v in 255 * np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055))


def lum(x):
    return x @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def usable(im):
    """Not leaves and grass, not burnt out, not black."""
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(int)
    return ~((lab[..., 1] < 121) & (lab[..., 2] > 132)) & (im.max(-1) < 252) & (im.max(-1) > 3)


def measure(photo, render, mask):
    """Per surface: share of the picture, mean colour in both, and how far the render is off: stops, blue and red against green in per cent."""
    A, B = linear(photo), linear(render)
    ua, ub = usable(photo), usable(render)
    rows = {}
    for k in NAMES:
        m = mask == k
        if m.mean() < 0.004:
            continue
        a, b = A[m & (ua | (k in SKY))], B[m & (ub | (k in SKY))]
        if min(len(a), len(b)) < 300:
            continue

        def mean(x):
            y = lum(x)
            lo, hi = np.percentile(y, (10, 90))
            return x[(y >= lo) & (y <= hi)].mean(0) + 1e-5  # without lamps, markings and deep gaps

        rows[k] = dict(share=float(m.mean()), photo=mean(a), render=mean(b))
    if not rows:
        return {}, 0.0, (0.0, 0.0)
    w = np.array([math.sqrt(r['share']) for r in rows.values()])
    d = np.array([np.log2(r['render'] / r['photo']) for r in rows.values()])
    mid = lambda x: float(x[np.argsort(x)][np.searchsorted(np.cumsum(w[np.argsort(x)]), w.sum() / 2)])
    light = np.array([math.log2(lum(r['render']) / lum(r['photo'])) for r in rows.values()])
    ev = mid(light)
    wb = (mid(d[:, 2] - d[:, 1]), mid(d[:, 0] - d[:, 1]))
    for r, l, q in zip(rows.values(), light, d):
        r.update(
            light=float(l - ev),
            blue=float(2 ** (q[2] - q[1] - wb[0]) - 1) * 100,
            red=float(2 ** (q[0] - q[1] - wb[1]) - 1) * 100,
        )
    return rows, ev, ((2 ** wb[0] - 1) * 100, (2 ** wb[1] - 1) * 100)


def clock(h):
    m = int(round(h * 60))
    return f'{m // 60 % 24}:{m % 60:02d}'


def wrap(d, text, f, width):
    out, line = [], ''
    for w in text.split():
        if d.textlength(line + ' ' + w, f) > width and line:
            out.append(line)
            line = w
        else:
            line = (line + ' ' + w).strip()
    return out + [line]


def tone(v, good):
    """Green, amber, red: how much a difference matters."""
    a = abs(v) / good
    return (120, 190, 120) if a < 1 else (232, 180, 84) if a < 2.2 else (236, 110, 90)


def head(D, v, photo, x, y, W):
    """Title and facts -> next free line."""
    for l in wrap(D, v['title'], font(24, True), W):
        D.text((x, y), l, INK, font(24, True))
        y += 28
    fov = math.degrees(2 * math.atan(math.tan(v['fovY'] / 2) * v['w'] / v['h']))
    facts = f'{v["id"]}  |  day {v["doy"]}, {clock(v["hour"])}, {v["weather"]}{", wet" if v["wet"] > 0.3 and v["weather"] != "wet" else ""}  |  lens {fov:.0f}° wide, {v["eye"]:.1f} m above the ground at {v["pos"][0]:.0f}, {v["pos"][2]:.0f}  |  {photo}'
    if (v.get('fit') or {}).get('off_pct') is not None:
        facts += f'  |  massing sits on the photo within {v["fit"]["off_pct"]:.2f}% of the width'
    if v.get('game_note'):
        facts += f'  |  {v["game_note"]}'
    for l in wrap(D, facts, font(14), W):
        D.text((x, y), l, DIM, font(14))
        y += 18
    return y


def sheet(v, photo, render, rows, ev, wb, out):
    k = min(960 / photo.shape[1], 800 / photo.shape[0])
    w, h = round(photo.shape[1] * k), round(photo.shape[0] * k)
    w = max(w, 560)
    g = 10
    S = Image.new('RGB', (2 * w + 3 * g, 2 * h + 3 * g + 26), PAPER)
    D = ImageDraw.Draw(S)
    small = lambda im: cv2.resize(im, (round(photo.shape[1] * k), h), interpolation=cv2.INTER_AREA)
    a, b = small(photo), small(render)
    half = a.copy()
    c = a.shape[1] // 2
    half[:, c:] = b[:, c:]
    half[:, c - 1 : c + 1] = (40, 220, 255)
    put = lambda im, x, y: S.paste(Image.fromarray(im[..., ::-1]), (x, y))
    put(a, g, g + 26)
    put(b, 2 * g + w, g + 26)
    put(half, g, 2 * g + h + 26)
    D.text((g, 8), 'Photo', INK, font(16, True))
    D.text(
        (2 * g + w, 8),
        'The Six' + (f'   (exposure {v["ev"]:+.1f} stops to match the photo)' if v.get('ev') else ''),
        INK,
        font(16, True),
    )
    D.text((g + 8, 2 * g + h + 32), 'photo', (255, 255, 255), font(14))
    D.text((g + a.shape[1] - 56, 2 * g + h + 32), 'The Six', (255, 255, 255), font(14))
    x, W = 2 * g + w + 8, w - 16
    y = head(
        D,
        v,
        f'photo {v["credit"]}, {v["licence"]}' + (f'  |  {v["note"]}' if v.get('note') else ''),
        x,
        2 * g + h + 30,
        W,
    )
    y += 10
    col = [0, 0.24, 0.33, 0.42, 0.56, 0.80]
    X = [x + int(q * W) for q in col]
    for q, t in zip(X, ('surface', 'share', 'photo', 'render', 'light', 'colour')):
        D.text((q, y), t, DIM, font(14))
    y += 22
    for k_, r in rows.items():
        D.text((X[0], y), NAMES[k_] if any(j in rows for j in (2, 4, 6)) else NAMES[k_].split(',')[0], INK, font(16))
        D.text((X[1], y), f'{r["share"] * 100:.0f}%', DIM, font(16))
        n = 0.18 / max(
            lum(sum(q['photo'] * q['share'] for q in rows.values()) / sum(q['share'] for q in rows.values())), 1e-3
        )
        for q, key, gain in ((X[2], 'photo', n), (X[3], 'render', n / 2**ev)):
            D.rectangle((q, y, q + int(0.08 * W), y + 17), srgb(r[key] * gain))
        l = r['light']
        D.text(
            (X[4], y),
            f'{l:+.1f} stops' + ('' if abs(l) < 0.3 else '  too bright' if l > 0 else '  too dark'),
            tone(l, 0.3),
            font(15),
        )
        for i, c in enumerate(('blue', 'red')):
            D.text((X[5] + int(i * 0.1 * W), y), f'{c} {r[c]:+.0f}%', tone(r[c], 8), font(15))
        y += 23
    if rows:
        y += 6
        D.text(
            (x, y),
            f'Taken out first: exposure {ev:+.1f} stops, white balance blue {wb[0]:+.0f}%, red {wb[1]:+.0f}%. Green = within 0.3 stops or 8%.',
            DIM,
            font(13),
        )
    S.save(out, quality=88)


def put(S, im, x, y, W, H):
    """A picture in the middle of a box, as large as it fits."""
    k = min(W / im.shape[1], H / im.shape[0])
    t = cv2.resize(im, (round(im.shape[1] * k), round(im.shape[0] * k)), interpolation=cv2.INTER_AREA)
    S.paste(Image.fromarray(t[..., ::-1]), (x + (W - t.shape[1]) // 2, y + (H - t.shape[0]) // 2))


def marked(v, im):
    """The render with a line where each landmark must stand and a bar at the height of its top -> picture, landmarks outside the frame."""
    S = Image.fromarray(im[..., ::-1].copy())
    D = ImageDraw.Draw(S)
    h, w = im.shape[:2]
    f, p = h / 2 / math.tan(v['fovY'] / 2), v['pitch']
    t, GOLD, level = font(13), (255, 210, 60), h / 2 + f * math.tan(p)
    ends, tags, far = [], [], []
    for name, az, *top in sorted(v.get('marks', []), key=lambda m: m[1]):
        a, e = math.radians(az), math.radians(top[0] if top else 0)
        r, u, z = math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)
        z, u = z * math.cos(p) + u * math.sin(p), u * math.cos(p) - z * math.sin(p)
        x, y = (w / 2 + f * r / z, h / 2 - f * u / z) if z > 0.1 else (-1, 0)
        if not 0 <= x < w:
            far.append(f'{name} {abs(az):.0f}° {"left" if az < 0 else "right"}')
            continue
        n = D.textlength(name, t)
        x0 = min(x + 4, w - n - 4)
        i = next(i for i in range(len(ends) + 1) if i == len(ends) or ends[i] < x0 - 8)
        ends[i : i + 1] = [x0 + n]
        q = 4 + 17 * i
        tags.append((name, x0, q, n))  # names that would overlap go one row down
        if top and y > q:
            D.line((x - 9, y, x + 9, y), GOLD, 2)
        D.line((x, q, x, y if top and y > q else level), GOLD)
    for name, x, q, n in tags:
        D.rectangle((x - 3, q, x + n + 3, q + 15), PAPER)
        D.text((x, q), name, GOLD, t)
    return np.array(S)[..., ::-1], far


def near(v, photos, render, out):
    """Sheet of a driving lane."""
    w = 960
    h = round(w * render.shape[0] / render.shape[1])
    g = 10
    S = Image.new('RGB', (2 * w + 3 * g, 2 * h + 3 * g + 26), PAPER)
    D = ImageDraw.Draw(S)
    a = cv2.resize(render, (w, h), interpolation=cv2.INTER_AREA)
    b, far = marked(v, a)
    x, y = 2 * g + w + 8, 2 * g + h + 30
    D.text((g, 8), 'Photo from nearby, not the same spot', INK, font(16, True))
    D.text((2 * g + w, 8), 'The Six', INK, font(16, True))
    put(S, a, 2 * g + w, g + 26, w, h)
    put(S, b, g, 2 * g + h + 26, w, h)
    if photos:
        put(S, photos[0], g, g + 26, w, h)
    y = head(D, v, f'photos: {v["credit"]}', x, y, w - 16) + 8
    for l in wrap(
        D, 'Must be visible: ' + v['note'] + (f' Outside the frame: {", ".join(far)}.' if far else ''), font(17), w - 16
    ):
        D.text((x, y), l, INK, font(17))
        y += 23
    if len(photos) > 1 and S.height - g - y > 130:
        put(S, photos[1], x, y + 6, w - 16, S.height - g - y - 6)
    S.save(out, quality=88)


def index(items, out):
    """Pages of twelve pairs."""
    names = []
    W, g = 430, 8
    for p in range(0, len(items), 12):
        part = items[p : p + 12]
        H = 287
        S = Image.new('RGB', (3 * (2 * W + 2 * g) + g, ((len(part) + 2) // 3) * (H + 44) + g), PAPER)
        D = ImageDraw.Draw(S)
        for i, (v, photo, render, rows) in enumerate(part):
            x, y = g + i % 3 * (2 * W + 2 * g), g + i // 3 * (H + 44)
            put(S, photo, x, y, W, H)
            put(S, render, x + W, y, W, H)
            D.text((x, y + H + 3), v['id'], INK, font(17, True))
            D.text(
                (x, y + H + 22),
                '   '.join(
                    f'{NAMES[k].replace("facades", "walls").replace("sidewalk", "walk")} {r["light"]:+.1f}'
                    for k, r in rows.items()
                ),
                DIM,
                font(13),
            )
        f = f'{out}/index{"" if not p else p // 12 + 1}.jpg'
        S.save(f, quality=86)
        names.append(f)
    return names


if __name__ == '__main__':
    run = json.load(open(sys.argv[1]))
    out = os.path.dirname(os.path.abspath(sys.argv[1]))
    items, stats = [], []
    small = lambda im: cv2.resize(im, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    for v in run:
        v['game_note'] = v.pop('gameNote', '')
        render = cv2.imread(v['render'])
        h, w = render.shape[:2]
        f = f'{out}/{v["id"]}.jpg'
        if v.get('exact') is False:
            photos = [im for im in map(cv2.imread, v['photos']) if im is not None]
            near(v, photos, render, f)
            items.append((v, small(photos[0] if photos else render * 0), small(render), {}))
            stats.append(dict(id=v['id'], page=v['page'], tags=v['tags'], hour=v['hour'], weather=v['weather']))
            continue
        photo = cv2.resize(cv2.imread(v['file']), (w, h), interpolation=cv2.INTER_AREA)
        mask = read_mask(v['masks']) if v.get('masks') and os.path.exists(v['masks']) else None
        rows, ev, wb = (
            measure(photo, render, cv2.resize(mask, (w, h), interpolation=cv2.INTER_NEAREST))
            if mask is not None
            else ({}, 0.0, (0.0, 0.0))
        )
        if v.get('frame'):
            x, y, a, b = (round(q * w / v['w']) for q in v['frame'])
            photo, render = (
                photo[y : y + b, x : x + a],
                render[y : y + b, x : x + a],
            )  # without the empty band of a straightened photo
        sheet(v, photo, render, rows, ev, wb, f)
        items.append((v, small(photo), small(render), rows))
        stats.append(
            dict(
                id=v['id'],
                page=v['page'],
                tags=v['tags'],
                hour=v['hour'],
                weather=v['weather'],
                exposure=v['ev'] or v['off'],
                white_balance=dict(blue=round(wb[0], 1), red=round(wb[1], 1)),
                surfaces={
                    NAMES[k]: dict(
                        share=round(r['share'], 3),
                        light=round(r['light'], 2),
                        blue=round(r['blue'], 1),
                        red=round(r['red'], 1),
                        photo=[round(float(x), 4) for x in r['photo']],
                        render=[round(float(x), 4) for x in r['render']],
                    )
                    for k, r in rows.items()
                },
            )
        )
    json.dump(stats, open(f'{out}/stats.json', 'w'), indent=1)
    names = index(items, out)
    print(
        f'\n{"surface":18s} views   light (stops)    blue        red        average over all views, render against photo'
    )
    for k, n in NAMES.items():
        q = [r[k] for *_, r in items if k in r]
        if q:
            a = lambda f, u: f'{np.mean([x[f] for x in q]):+5.{u}f} ± {np.std([x[f] for x in q]):.{u}f}'
            print(f'{n:18s} {len(q):4d}   {a("light", 2):15s}  {a("blue", 0) + "%":11s} {a("red", 0) + "%":11s}')
    print('sheets: ' + os.path.relpath(out) + '/<id>.jpg, ' + ', '.join(os.path.basename(f) for f in names))
