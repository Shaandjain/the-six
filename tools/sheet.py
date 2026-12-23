"""Contact sheet / side-by-side for visual checks.  .cache/venv/bin/python tools/sheet.py out.png a.png b.jpg ... [--cols 2] [--w 900] [--crop x,y,w,h] [--labels "ours|reference"]
--crop applies to the first image only unless given as many times as there are images ("-" = no crop)."""

import argparse
from PIL import Image, ImageDraw, ImageOps

p = argparse.ArgumentParser()
p.add_argument('out')
p.add_argument('imgs', nargs='+')
p.add_argument('--cols', type=int, default=2)
p.add_argument('--w', type=int, default=900)
p.add_argument('--crop', action='append', default=[])
p.add_argument('--labels', default='')
a = p.parse_args()
L = a.labels.split('|') if a.labels else []
T = []
for i, f in enumerate(a.imgs):
    im = ImageOps.exif_transpose(Image.open(f)).convert('RGB')
    if i < len(a.crop) and a.crop[i] != '-':
        x, y, w, h = map(int, a.crop[i].split(','))
        im = im.crop((x, y, x + w, y + h))
    im = im.resize((a.w, max(1, round(im.height * a.w / im.width))), Image.LANCZOS)
    t = (L[i] if i < len(L) else f.split('/')[-1])[:90]
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 8 + 6.2 * len(t), 16), fill=(0, 0, 0))
    d.text((4, 2), t, fill=(255, 255, 255))
    T.append(im)
rows = [T[i : i + a.cols] for i in range(0, len(T), a.cols)]
S = Image.new('RGB', (a.cols * a.w, sum(max(t.height for t in r) for r in rows)))
y = 0
for r in rows:
    for j, t in enumerate(r):
        S.paste(t, (j * a.w, y))
    y += max(t.height for t in r)
S.save(a.out)
print(a.out, S.size)
