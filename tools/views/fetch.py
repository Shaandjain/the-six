"""Collect candidate photos with position, lens and time from open sources. Metadata first (one JSON line per photo), pictures only for the ones picked.
  fetch.py panoramax                 street-level 360 frames (CC BY-SA 4.0), whole play area   -> .cache/refs/views/api/panoramax.jsonl
  fetch.py kartaview                 dashcam frames (CC BY-SA 4.0) at points along the main streets -> .../kartaview.jsonl
  fetch.py commons                   Wikimedia Commons files with a camera position, by map tile  -> .../commons.jsonl
  fetch.py at x,z,radius ...         the same around single points (game coordinates, metres)      -> .../commons.jsonl
  fetch.py cat "Category:X" ...      Commons files of a category                                  -> .../commons.jsonl
  fetch.py file "File:X.jpg" ...     single Commons files, also those without a camera position   -> .../commons.jsonl
  fetch.py get <url> <file>          one picture, polite
Generic user agent, no personal details, one request at a time, long back-off when a server says 429. Every step resumes where it stopped."""

import gzip, http.client, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

sys.path.insert(0, 'tools/city')
from proj import ll2w, w2ll

API, UA = '.cache/refs/views/api', {'User-Agent': 'reference-photo-fetch/0.1', 'Accept-Encoding': 'gzip'}
os.makedirs(API, exist_ok=True)
X0, X1, Z0, Z1 = -4090, 2790, -3540, 2040  # bounds of config.REGION


def get(url, timeout=90, tries=40, data=None):
    for k in range(tries):
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers=UA, data=data), timeout=timeout).read()
            return gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504):
                raise
            w = min(240, max(int(e.headers.get('Retry-After') or 0) + 5, 20 + 12 * k))
            print(f'  {e.code}, waiting {w}s', flush=True)
            time.sleep(w)
        except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException) as e:
            print('  ', repr(e)[:90], flush=True)
            time.sleep(8 + 6 * k)
    raise RuntimeError('gave up on ' + url[:120])


def seen(f, key='id'):
    return {json.loads(l)[key] for l in open(f)} if os.path.exists(f) else set()


def done(f, tag=None):
    """Finished work units, so an interrupted run resumes."""
    p = f + '.done'
    s = set(open(p).read().split('\n')) if os.path.exists(p) else set()
    if tag:
        open(p, 'a').write(tag + '\n')
    return s


def panoramax():
    f = f'{API}/panoramax.jsonl'
    have, fin = seen(f), done(f)
    out = open(f, 'a')

    def box(a, b, c, d, depth=0):
        tag = f'{a:.5f},{b:.5f},{c:.5f},{d:.5f}'
        if tag in fin:
            return
        F = json.loads(get(f'https://api.panoramax.xyz/api/search?bbox={tag}&limit=250', 240))['features']
        if len(F) >= 250 and depth < 6:
            m, n = (a + c) / 2, (b + d) / 2
            for q in ((a, b, m, n), (m, b, c, n), (a, n, m, d), (m, n, c, d)):
                box(*q, depth + 1)
        else:
            for e in F:
                if e['id'] in have:
                    continue
                have.add(e['id'])
                p, g = e['properties'], e['geometry']['coordinates']
                io, x = p.get('pers:interior_orientation', {}), p.get('exif', {})
                out.write(
                    json.dumps(
                        dict(
                            id=e['id'],
                            seq=e['collection'],
                            lat=g[1],
                            lon=g[0],
                            alt=x.get('Exif.GPSInfo.GPSAltitude'),
                            t=p['datetime'],
                            tz=p.get('datetimetz'),
                            az=p.get('view:azimuth'),
                            pitch=p.get('pers:pitch'),
                            roll=p.get('pers:roll'),
                            fov=io.get('field_of_view'),
                            dim=io.get('sensor_array_dimensions'),
                            cam=f'{io.get("camera_manufacturer")} {io.get("camera_model")}',
                            focal=io.get('focal_length'),
                            who=p.get('geovisio:producer'),
                            lic=p.get('license'),
                            hacc=p.get('quality:horizontal_accuracy'),
                            hd=e['assets']['hd']['href'],
                            sd=e['assets']['sd']['href'],
                            th=e['assets']['thumb']['href'],
                        )
                    )
                    + '\n'
                )
            out.flush()
            print(tag, len(F), 'total', len(have), flush=True)
        done(f, tag)

    lo, la = -79.440, 43.622
    while la < 43.686:
        while lo < -79.345:
            box(lo, la, lo + 0.012, la + 0.008)
            lo += 0.012
        lo = -79.440
        la += 0.008


def kartaview():
    """Nearest frames around points every ~250 m on the main streets."""
    f = f'{API}/kartaview.jsonl'
    have, fin = seen(f), done(f)
    out = open(f, 'a')
    P = [(x, z) for z in (-2150, -1700, -1180, -700, 0, 430, 760, 1050, 1350) for x in range(-3900, 2600, 260)] + [
        (x, z) for x in (-2650, -2150, -1490, -780, -390, -12, 184, 700, 1200) for z in range(-2000, 1300, 300)
    ]
    for x, z in P:
        tag = f'{x},{z}'
        if tag in fin:
            continue
        la, lo = w2ll(x, z)
        try:
            D = (
                json.loads(
                    get(
                        f'https://api.kartaview.org/2.0/photo/?lat={float(la):.6f}&lng={float(lo):.6f}&radius=90&itemsPerPage=150&page=1',
                        60,
                        5,
                    )
                )['result'].get('data')
                or []
            )
        except Exception as e:
            print(tag, repr(e)[:90], flush=True)
            continue
        n = 0
        for d in D:
            if d['id'] in have:
                continue
            have.add(d['id'])
            n += 1
            out.write(
                json.dumps(
                    {
                        k: d.get(k)
                        for k in (
                            'id',
                            'lat',
                            'lng',
                            'heading',
                            'shotDate',
                            'dateAdded',
                            'width',
                            'height',
                            'fileurlProc',
                            'fileurlLTh',
                            'fileurlTh',
                            'sequenceId',
                            'sequenceIndex',
                            'gpsAccuracy',
                            'projection',
                            'fieldOfView',
                            'cameraParameters',
                            'username',
                        )
                    }
                    | {
                        'seq': (d.get('sequence') or {}).get('id')
                        if isinstance(d.get('sequence'), dict)
                        else d.get('sequenceId')
                    }
                )
                + '\n'
            )
        out.flush()
        done(f, tag)
        print(tag, len(D), n, 'total', len(have), flush=True)
        time.sleep(1.2)


EXIF = (
    'Make',
    'Model',
    'FocalLength',
    'FocalLengthIn35mmFilm',
    'DateTimeOriginal',
    'DateTimeDigitized',
    'OffsetTimeOriginal',
    'GPSLatitude',
    'GPSLongitude',
    'GPSAltitude',
    'GPSImgDirection',
    'GPSImgDirectionRef',
    'GPSTimeStamp',
    'ExposureTime',
    'FNumber',
    'ISOSpeedRatings',
    'LensModel',
    'PixelXDimension',
    'PixelYDimension',
    'Software',
    'DigitalZoomRatio',
    'FocalPlaneXResolution',
    'FocalPlaneResolutionUnit',
)
IMG = dict(
    prop='imageinfo|coordinates',
    iiprop='timestamp|user|url|size|extmetadata|metadata',
    iiextmetadatafilter='DateTimeOriginal|LicenseShortName|Artist|Categories|ImageDescription|GPSLatitude|GPSLongitude|LicenseUrl',
    coprop='type|name|dim|globe',
    colimit='500',
)


def commons_query(f, have, **q):
    """Runs one API query with continuation, appends the photos, returns how many were new."""
    out = open(f, 'a')
    n, cont = 0, {}
    while True:
        d = json.loads(
            get(
                'https://commons.wikimedia.org/w/api.php?'
                + urllib.parse.urlencode(dict(action='query', format='json', **IMG, **q, **cont)),
                120,
            )
        )
        for p in (d.get('query', {}).get('pages') or {}).values():
            if 'imageinfo' not in p or p['title'] in have:
                continue
            have.add(p['title'])
            n += 1
            i = p['imageinfo'][0]
            m = {
                a['name']: a['value']
                for a in (i.get('metadata') or [])
                if a['name'] in EXIF and not isinstance(a['value'], (list, dict))
            }
            x = {k: v['value'] for k, v in i.get('extmetadata', {}).items()}
            out.write(
                json.dumps(
                    dict(
                        id=p['title'],
                        w=i['width'],
                        h=i['height'],
                        url=i['url'],
                        user=i.get('user'),
                        coord=(p.get('coordinates') or [None])[0],
                        lat=x.get('GPSLatitude'),
                        lon=x.get('GPSLongitude'),
                        date=x.get('DateTimeOriginal'),
                        lic=x.get('LicenseShortName'),
                        artist=re.sub('<[^>]+>', '', str(x.get('Artist', '')))[:120],
                        cats=x.get('Categories'),
                        desc=re.sub('<[^>]+>', '', str(x.get('ImageDescription', '')))[:300],
                        exif=m,
                    )
                )
                + '\n'
            )
        out.flush()
        time.sleep(6)
        if 'continue' not in d:
            return n
        cont = d['continue']


def commons():
    f = f'{API}/commons.jsonl'
    have, fin = seen(f), done(f)
    T = []
    for x in range(-3900, 2700, 420):
        for z in range(-2300, 1600, 420):
            T.append((abs(x + 300) + abs(z - 200), x, z))
    for _, x, z in sorted(T):
        tag = f'{x},{z}'
        if tag in fin:
            continue
        la, lo = w2ll(x, z)
        n = commons_query(
            f,
            have,
            generator='geosearch',
            ggscoord=f'{float(la):.6f}|{float(lo):.6f}',
            ggsradius=300,
            ggslimit=500,
            ggsnamespace=6,
        )
        done(f, tag)
        print(tag, n, 'total', len(have), flush=True)


def at(points):
    f = f'{API}/commons.jsonl'
    have = seen(f)
    for p in points:
        x, z, r = map(float, p.split(','))
        la, lo = w2ll(x, z)
        print(
            p,
            commons_query(
                f,
                have,
                generator='geosearch',
                ggscoord=f'{float(la):.6f}|{float(lo):.6f}',
                ggsradius=int(r),
                ggslimit=500,
                ggsnamespace=6,
            ),
            'total',
            len(have),
            flush=True,
        )


def cat(names):
    f = f'{API}/commons.jsonl'
    have = seen(f)
    for c in names:
        print(
            c,
            commons_query(f, have, generator='categorymembers', gcmtitle=c, gcmtype='file', gcmlimit=50),
            'total',
            len(have),
            flush=True,
        )


def files(names):
    f = f'{API}/commons.jsonl'
    have = seen(f)
    names = [n for n in names if n not in have]
    for i in range(0, len(names), 40):
        print(commons_query(f, have, titles='|'.join(names[i : i + 40])), 'new of', len(names[i : i + 40]), flush=True)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'get':
        b = get(a[1], 240)
        os.makedirs(os.path.dirname(a[2]) or '.', exist_ok=True)
        open(a[2], 'wb').write(b)
        print(a[2], len(b))
    elif a[0] == 'at':
        at(a[1:])
    elif a[0] == 'cat':
        cat(a[1:])
    elif a[0] == 'file':
        files(a[1:])
    else:
        {'panoramax': panoramax, 'kartaview': kartaview, 'commons': commons}[a[0]]()
