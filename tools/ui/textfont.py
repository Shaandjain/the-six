"""Cuts Jost (SIL OFL 1.1, public/fonts/Jost-OFL.txt) down to the two weights and the characters the interface uses.
Needs fonttools, brotli:   python tools/ui/textfont.py <Jost[wght].ttf from github.com/google/fonts/ofl/jost> public/fonts"""

import sys
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

CHARS = (
    ''.join(map(chr, [*range(32, 127), *range(0xA0, 0x180)]))
    + '\u2018\u2019\u201c\u201d\u2026\u2013\u2014\u00d7\u2212\u2032\u2033'
)
for name, wght in (('text', 470), ('strong', 640)):
    f = instantiateVariableFont(TTFont(sys.argv[1]), {'wght': wght})
    o = Options()
    o.layout_features = ['kern', 'liga', 'tnum', 'ss01', 'mark', 'ccmp', 'locl']
    o.flavor = 'woff2'
    o.hinting = False
    s = Subsetter(o)
    s.populate(unicodes=map(ord, CHARS))
    s.subset(f)
    f.flavor = 'woff2'
    f.save(f'{sys.argv[2]}/jost-{name}.woff2')
    print(name, wght, len(f.getGlyphOrder()))
