"""Cut-outs of a picture, enlarged, on one sheet: crop.py out.png picture x,y,w,h [x,y,w,h …] [--h 700]

Boxes are in thousandths of the picture's width and height, so they can be read off any scaled copy.
"""

import sys
from PIL import Image

args = [a for a in sys.argv[1:]]
high = 700
if '--h' in args:
    i = args.index('--h')
    high = int(args[i + 1])
    del args[i : i + 2]
out, src, *boxes = args
im = Image.open(src).convert('RGB')
W, H = im.size
parts = []
for b in boxes:
    x, y, w, h = (float(v) / 1000 for v in b.split(','))
    c = im.crop((int(x * W), int(y * H), int((x + w) * W), int((y + h) * H)))
    s = high / c.height
    parts.append(c.resize((max(1, int(c.width * s)), high), Image.LANCZOS))
sheet = Image.new('RGB', (sum(p.width for p in parts) + 6 * (len(parts) - 1), high))
x = 0
for p in parts:
    sheet.paste(p, (x, 0))
    x += p.width + 6
sheet.save(out)
print(src, (W, H), '->', sheet.size)
