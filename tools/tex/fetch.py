"""Download the CC0 source scans named in layers.json into .cache/raw/tex/src/<layer>/ (2K JPG maps only).
.cache/venv/bin/python tools/tex/fetch.py [layer ...]"""

import http.client, io, json, os, re, sys, time, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '../../.cache/raw/tex/src')
UA = {'User-Agent': 'Mozilla/5.0 (compatible; asset-fetch/1.0)'}
L = {k: v for k, v in json.load(open(f'{HERE}/layers.json')).items() if k[0] != '_'}
# our map name -> names used by the two libraries
PH = {
    'color': ('Diffuse', 'diff'),
    'normal': ('nor_dx',),
    'rough': ('Rough',),
    'ao': ('AO',),
    'height': ('Displacement',),
}
ACG = {'color': 'Color', 'normal': 'NormalDX', 'rough': 'Roughness', 'ao': 'AmbientOcclusion', 'height': 'Displacement'}


def get(u):
    for i in range(6):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read()
        except (OSError, http.client.HTTPException):
            time.sleep(3 + 5 * i)
    raise SystemExit('cannot download ' + u)


def fetch(name):
    kind, asset = L[name]['src'].split(':')
    d = f'{SRC}/{name}'
    if kind == 'gen' or os.path.exists(f'{d}/ok'):
        return name, 'have'
    os.makedirs(d, exist_ok=True)
    n = 0
    if kind == 'ph':
        files = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
        info = json.loads(get(f'https://api.polyhaven.com/info/{asset}'))
        for m, keys in PH.items():
            k = next((k for k in keys if k in files), None)
            if k:
                b = get(files[k]['2k']['jpg']['url'])
                n += len(b)
                open(f'{d}/{m}.jpg', 'wb').write(b)
        meta = {
            'title': info['name'],
            'by': ', '.join(info['authors']),
            'url': f'https://polyhaven.com/a/{asset}',
            'lib': 'Poly Haven',
        }
    else:
        b = get(f'https://ambientcg.com/get?file={asset}_2K-JPG.zip')
        n = len(b)
        z = zipfile.ZipFile(io.BytesIO(b))
        for m, k in ACG.items():
            f = next((f for f in z.namelist() if re.search(rf'_{k}\.jpg$', f)), None)
            if f:
                open(f'{d}/{m}.jpg', 'wb').write(z.read(f))
        meta = {'title': asset, 'by': 'Lennart Demes', 'url': f'https://ambientcg.com/a/{asset}', 'lib': 'ambientCG'}
    json.dump(meta, open(f'{d}/ok', 'w'))
    return name, f'{n / 1e6:.1f} MB ' + ' '.join(sorted(f[:-4] for f in os.listdir(d) if f.endswith('.jpg')))


if __name__ == '__main__':
    with ThreadPoolExecutor(6) as ex:
        for f in as_completed([ex.submit(fetch, n) for n in sys.argv[1:] or L]):
            print(*f.result(), flush=True)
