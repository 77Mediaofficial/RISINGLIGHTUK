# Rising Light UK — font subsetter (fix pass, 5 Dec 2026; design pack 12.3.8; findings 22 and 28).
# Reads the full latin variable files Google Fonts served (_src/fonts/, kept as the source) and writes the served files
# in assets/fonts/: each family cut to the characters the site uses and to the weights it uses (variable, so one file
# per family still covers every weight in its range). Run after adding text in a new script or symbol:
#
#   py _src/tools/subset_fonts.py
#
# A character outside a subset falls back to the family's metric-matched fallback face (site.css block A+0), so
# nothing breaks; it only looks slightly different. Needs fontTools (pip install fonttools brotli).
import io, os
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC, OUT = os.path.join(ROOT, '_src', 'fonts'), os.path.join(ROOT, 'assets', 'fonts')

def rng(a, b):
    return list(range(a, b + 1))

ASCII = rng(0x20, 0x7E)
LATIN1 = rng(0xA0, 0xFF)
PUNCT = rng(0x2010, 0x2027) + rng(0x2030, 0x203A) + [0x20AC, 0x2122]
ARROWS = [0x2190, 0x2191, 0x2192, 0x2193, 0x2197, 0x00D7, 0x2715]
# Inter: the reading text, which also shows database text (event names), so the whole of Latin-1
# Cinzel: headings and the wordmark
# JetBrains Mono: data only (dates, times, figures, phone numbers, the goal): ASCII and a few marks
# (file, characters, weight range, OpenType features kept: kerning and standard ligatures; tabular figures for Inter)
FAMILIES = [
    ('inter-latin.woff2', ASCII + LATIN1 + PUNCT + ARROWS, (300, 700), ['kern', 'liga', 'tnum']),
    ('cinzel-latin.woff2', ASCII + LATIN1 + PUNCT + ARROWS, (400, 700), ['kern', 'liga']),
    # mono is fixed-width data: no features needed (its coding ligatures would only ever change a date)
    ('jetbrains-mono-latin.woff2', ASCII + [0xA3, 0xB7, 0xA0, 0x2011, 0x2013, 0x2014, 0x2018, 0x2019, 0x2026, 0x2190, 0x2192], (400, 700), []),
]

for name, chars, (lo, hi), feats in FAMILIES:
    font = TTFont(os.path.join(SRC, name))
    font = instancer.instantiateVariableFont(font, {'wght': (lo, hi)})
    buf = io.BytesIO(); font.flavor = None; font.save(buf); buf.seek(0)   # reload: the instancer leaves lazy tables
    font = TTFont(buf)
    opts = subset.Options()
    opts.flavor = 'woff2'
    if feats is not None:
        opts.layout_features = feats
    else:
        opts.layout_features = opts.layout_features + ['tnum']   # tabular figures in the numbers
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    opts.hinting = False   # browsers on every platform render these variable fonts unhinted; hinting was most of the bytes
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=chars)
    sub.subset(font)
    out = os.path.join(OUT, name)
    font.flavor = 'woff2'
    font.save(out)
    print('%-28s %6d -> %6d bytes, wght %d-%d' % (name, os.path.getsize(os.path.join(SRC, name)), os.path.getsize(out), lo, hi))
