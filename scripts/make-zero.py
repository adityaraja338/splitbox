"""Makes src/fonts/zero.woff2: Plus Jakarta Sans' own "0" with a slash through it, and nothing else.

The font has no slashed zero to switch on. Its licence (SIL OFL) allows changed versions under the
same licence. Run after upgrading the font: pip install fonttools brotli && python3 scripts/make-zero.py
"""
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import _g_l_y_f as glyf
from fontTools.varLib import instancer

SRC = 'node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2'
OUT = 'src/fonts/zero.woff2'
THICK = {200: 36, 400: 54, 800: 78}  # slash thickness per weight, a bit thinner than the zero's own stroke
RISE = 0.27  # the slash ends this far (× the counter's height) below and above the middle


def slash(name, weight):
    font = instancer.instantiateVariableFont(TTFont(SRC), {'wght': weight})
    points, ends, _ = font['glyf'][name].getCoordinates(font['glyf'])
    boxes, start = [], 0
    for end in ends:
        part = points[start:end + 1]
        boxes.append((min(x for x, _ in part), max(x for x, _ in part), min(y for _, y in part), max(y for _, y in part)))
        start = end + 1
    (ol, _, _, _), (left, right, low, high) = sorted(boxes)  # outer outline, then the hole
    tuck = (left - ol) * 0.35  # the ends hide inside the zero's stroke
    a, b, mid, rise = left - tuck, right + tuck, (low + high) / 2, (high - low) * RISE
    half = THICK[weight] / 2 * ((b - a) ** 2 + (2 * rise) ** 2) ** 0.5 / (b - a)
    # clockwise, like the outer outline
    return [(round(x), round(y)) for x, y in [(a, mid - rise - half), (a, mid - rise + half), (b, mid + rise + half), (b, mid + rise - half)]]


font = TTFont(SRC)
for name in ('zero', 'zero.tf'):  # proportional and tabular
    variations = font['gvar'].variations[name]  # read before the outline changes
    g = font['glyf'][name]
    base = slash(name, 400)
    g.coordinates.extend(base)
    g.flags.extend([1] * 4)
    g.flags[0] |= glyf.flagOverlapSimple
    g.endPtsOfContours.append(g.endPtsOfContours[-1] + 4)
    g.numberOfContours += 1
    g.recalcBounds(font['glyf'])
    for v in variations:
        at = slash(name, 200 if v.axes['wght'][1] < 0 else 800)
        v.coordinates[-4:-4] = [(x - bx, y - by) for (x, y), (bx, by) in zip(at, base)]

options = subset.Options(layout_features=['tnum', 'pnum'], flavor='woff2', name_IDs=[0, 1, 2, 13, 14])
sub = subset.Subsetter(options)
sub.populate(unicodes=[0x30])
sub.subset(font)
for r in font['name'].names:
    if r.nameID == 1:
        r.string = 'Splitbox Zero'
font.save(OUT)
