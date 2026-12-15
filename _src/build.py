# Rising Light UK — page builder (22 Oct 2026).
# Assembles the site's pages from _src/partials + _src/pages and writes the finished .html files
# to the repo root (they are committed; GitHub Pages serves them as they are, so the GDACS bot,
# "Deploy from a branch" and every local tool keep working unchanged).
#
#   py _src/build.py           build every page, sitemap.xml included
#   py _src/build.py --check   exit 1 if any committed page differs from a fresh build
#
# Edit the partials, the page fragments in _src/pages, or assets/ — never the built root .html files.
import gzip, hashlib, html, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import csspage   # one stylesheet per page, filtered from assets/css/site.css (A+ rebuild, upgrade 10)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '_src')
# The site's own domain (9 Dec 2026, Joe: "BOUGHT THIS DOMAIN ... LINK TO SITE"). It used to live at
# https://77mediaofficial.github.io/RISINGLIGHTUK/, which GitHub Pages now forwards here. SITE is the only place the
# address is written: head.html and org.jsonld use {{SITE}}, the sitemap and canonicals use page_url(), and the
# build writes the CNAME file GitHub Pages reads the custom domain from.
SITE = 'https://risinglightuk.org/'
BASE_PATH = '/'   # 404.html is served at any depth, so it resolves links from the site root
BRAND = 'Rising Light UK'
# The one contact address (A+ rebuild, 4 Dec 2026, upgrade 5; design pack 12.3.3). Written ONLY here: the build fills
# {{RL_EMAIL}} (the address), {{RL_INBOX}} (its label) and {{RL_INBOX_LINK}} (the mailto link) in every partial, page
# fragment and JSON-LD block, and writes <meta name="rl-inbox"> into every head for assets/js/forms.js. When Joe's
# Rising Light alias exists on the same Outlook inbox, change RL_EMAIL and rebuild: nothing else names the address.
RL_EMAIL = 'RisingLightUK@outlook.com'
RL_INBOX = 'Rising Light UK inbox'
# The date the Quiet Battles crisis numbers were last checked on each service's own website (fix pass, finding 50).
# Change it ONLY at a re-verification (memory quiet-battles-qb.md); the page prints it under the numbers.
CRISIS_CHECKED = '4 December 2026'

# The pages. 'parts' are fragments in _src/pages, joined in order inside <main>.
PAGES = [
    dict(file='index.html', key='home', title=BRAND + ' — Compassion Has No Borders',
         desc='Rising Light UK — Compassion Has No Borders. A volunteer-run community initiative in London and Surrey, in three '
              'divisions: Quiet Battles (mental health: we listen, and make sure no one has to find help alone), The Foundry '
              '(community work in London and Surrey) and International (past work in Guatemala and Arizona, USA). Volunteer, '
              'partner, or follow our work.',
         og_desc='A volunteer-run community initiative in London and Surrey, in three divisions: Quiet Battles, The Foundry and International (past work in Guatemala and Arizona).',
         tw_desc='A volunteer-run community initiative in London and Surrey, in three divisions: Quiet Battles, The Foundry and International.',
         # the Instagram strip (_ig) is off Home until Joe picks which posts show (fix pass, findings 5 and 40: the three
         # it showed were crime-awareness posters). Put '_ig' back after '_hero' once he has chosen.
         parts=['_hero'], jsonld=True),
    dict(file='about.html', key='about', title='About — ' + BRAND,
         desc='Who Rising Light UK is: a volunteer-run community initiative in London and Surrey, what it has done so far and how its work is funded.',
         # _story: the timeline; _partners: hidden until partners agree; _faq-about: the three orientation questions
         # (moved from Get Involved, A+ rebuild upgrade 11)
         parts=['about-intro', '_story', '_partners', '_impact', '_faq-about']),
    # International (26 Nov 2026): the file keeps its name (old links, the GDACS globe); its words say the work abroad is past
    dict(file='work.html', key='work', title='International — ' + BRAND,
         desc='Where Rising Light UK has worked abroad: Guatemala (February to April 2026) and one week in Arizona, USA (April 2026). '
              'Our work now is in London and Surrey. Also the world’s current Orange and Red disaster alerts from the Global Disaster '
              'Awareness and Coordination System (GDACS).',
         parts=['_reach', '_globe'], scripts=['globe']),
    dict(file='events.html', key='events', title='Events — ' + BRAND,
         desc='Rising Light UK’s next event, the events it has run so far and its goal.',
         parts=['_events', '_momentum']),   # the list first: the page's heading is "Events"
    dict(file='quiet-battles.html', key='qb', title='Quiet Battles — ' + BRAND,
         desc='Quiet Battles: Rising Light UK’s mental health work. We listen, and we make sure no one has to find help alone. UK crisis numbers on the page.',
         parts=['_qb']),
    # The Foundry (26 Nov 2026, SITE-SPEC.md): division 03, the local work; The Clothes Run moved in from Initiatives
    dict(file='foundry.html', key='foundry', title='The Foundry — ' + BRAND,
         desc='The Foundry, Rising Light UK’s new community initiative: neighbour-to-neighbour support in London and Surrey. '
              'Aid, Share and Resilience; The Clothes Run; and how to start The Foundry where you live.',
         parts=['foundry']),
    # Initiatives (29 Oct 2026) became a forwarder to The Foundry (26 Nov 2026): noindex, out of the sitemap
    dict(file='initiatives.html', key='initiatives', title='Initiatives are now part of The Foundry — ' + BRAND,
         desc='The Clothes Run and Rising Light UK’s other local work are now on The Foundry page.',
         parts=['initiatives'], robots='noindex,follow', sitemap=False, canonical='foundry.html', forward='foundry.html#clothes-run'),
    dict(file='get-involved.html', key='join', title='Get Involved — ' + BRAND,
         desc='Volunteer, partner with or contact Rising Light UK, and answers to common questions.',
         parts=['_give', '_faq']),
    dict(file='privacy.html', key='privacy', title='Privacy — ' + BRAND,
         desc='How Rising Light UK handles the details you send through its forms and Clothes Run bookings.',
         parts=['privacy']),
    dict(file='safeguarding.html', key='safeguarding', title='Safeguarding — ' + BRAND,
         desc='How Rising Light UK keeps people safe at its events, on its projects and through Quiet Battles, and who to contact with a concern.',
         parts=['safeguarding']),
    dict(file='accessibility.html', key='accessibility', title='Accessibility — ' + BRAND,
         desc='How accessible the Rising Light UK website is, what does not work yet, and how to report a problem.',
         parts=['accessibility']),
    dict(file='404.html', key='404', title='Page not found — ' + BRAND, desc='This page could not be found.',
         parts=['404'], robots='noindex,follow', sitemap=False, base=True),
    dict(file='admin.html', key='admin', title='Admin — ' + BRAND, desc='Admin sign-in for Rising Light UK.',
         parts=['admin'], robots='noindex,nofollow', sitemap=False),
]

# Navigation (A+ rebuild, Joe's decisions of 4 Dec 2026; design pack 12.3.2). The Cinzel wordmark is the one mark and
# the way home, so Home is in no bar. Masthead (900px and up): the three divisions as <ul aria-label="Divisions">, a
# hairline, then <ul aria-label="More"> with About and one "Get involved" (left out on get-involved.html itself).
# Events is in the footer and the Menu only. Phone bar (below 900px): the three divisions, Get involved and a Menu
# button; the Menu dialog lists every page. No numbers in either (they live on the division title cards).
# (page key, href, masthead label, phone-bar label): the bar's International may break at its soft hyphen at 320px.
DIVISIONS = [
    ('qb', 'quiet-battles.html', 'Quiet Battles', 'Quiet Battles'),
    ('work', 'work.html', 'International', 'Inter&shy;national'),
    ('foundry', 'foundry.html', 'The Foundry', 'The Foundry'),
]
MORE = [('about', 'about.html', 'About')]
JOIN = ('join', 'get-involved.html', 'Get involved')
# the Menu dialog: every page, large, then the three policies, smaller
MENU = [('home', './', 'Home'), ('qb', 'quiet-battles.html', 'Quiet Battles'), ('work', 'work.html', 'International'),
        ('foundry', 'foundry.html', 'The Foundry'), ('about', 'about.html', 'About'), ('events', 'events.html', 'Events'),
        ('join', 'get-involved.html', 'Get involved')]
MENU_SMALL = [('privacy', 'privacy.html', 'Privacy'), ('safeguarding', 'safeguarding.html', 'Safeguarding'),
              ('accessibility', 'accessibility.html', 'Accessibility')]
# the footer's three link columns (A+ rebuild, upgrade 12; design pack 12.3.7): each page once. The Contact link went
# with the old footer: the inbox row beside the columns is the contact.
FOOTER_NAV = [('Divisions', [('qb', 'quiet-battles.html', 'Quiet Battles'), ('work', 'work.html', 'International'),
                             ('foundry', 'foundry.html', 'The Foundry')]),
              ('Organisation', [('home', './', 'Home'), ('about', 'about.html', 'About'), ('events', 'events.html', 'Events'),
                                ('join', 'get-involved.html', 'Get involved')]),
              ('Policies', [('privacy', 'privacy.html', 'Privacy'), ('safeguarding', 'safeguarding.html', 'Safeguarding'),
                            ('accessibility', 'accessibility.html', 'Accessibility')])]

# Shared scripts, in the order the old single page ran them; each is its own classic <script>
# so a throw in one cannot stop the next. 'motion' (the scroll reveal, 29 Oct 2026) runs first, so no other
# script's failure can leave revealed content hidden. A+ rebuild (upgrade 10, design pack 12.3.7): a script loads
# only where it has something to do (SCRIPT_WHERE: the markup it needs), and kit.js (the retired search spotlight)
# is gone. 'globe' only loads where its chapter is (the page's own 'scripts' list).
# Fix pass (Dec 2026, finding 24; design pack 12.3.8): base.js (theme, toasts, progress bar, back-to-top, the Menu
# dialog, the database address) on every page; main.js and v7.js only where the events list, the numbers, the map or
# admin is; v5.js (the owner's Daily Brief, quick capture, shortcuts) only on admin.html. Every script is deferred.
# The chrome partial is split the same way: chrome-main.html (sign-in, numbers editor, PDF viewer) goes only where
# main.js does, chrome-admin.html only where v5.js does.
SCRIPTS = ['motion', 'base', 'forms', 'main', 'map', 'globe', 'v7', 'ig', 'v5']   # map: the Reach map's dots (International)
MAIN_MARKS = ('id="events-grid"', 'id="cal-grid"', 'id="mom-grid"', 'id="map-stage"', 'class="stats-section"', 'id="admin"')
SCRIPT_WHERE = {'forms': ('class="give-card',), 'ig': ('id="rl-instagram"',), 'main': MAIN_MARKS, 'v7': MAIN_MARKS,
                'map': ('id="map-stage"',),
                'v5': ('id="admin"',)}

# An HTML comment plus the rest of its line: editor notes, kept in _src/ and left out of the built pages.
COMMENT = r'<!--.*?-->[ \t]*\n?'

# Section ids the old single page was linked by; index.html forwards each to its new page.
LEGACY = ['reach', 'impact', 'momentum', 'events', 'globe', 'quiet-battles', 'faq', 'get-involved', 'privacy']


def read(*p):
    with open(os.path.join(*p), encoding='utf-8') as f:
        return f.read()


CRLF, LF = bytes([13, 10]), bytes([10])


def ver(rel):
    # line endings normalised, so a Windows checkout (CRLF) stamps the same version as the repository (LF)
    return hashlib.sha256(open(os.path.join(ROOT, rel), 'rb').read().replace(CRLF, LF)).hexdigest()[:10]


def fragment(name):
    # HTML comments in fragments are notes for editors; they stay in _src/ and are not published
    text = re.sub(r'<!--.*?-->[ \t]*\n?', '', read(SRC, 'pages', name + '.html'), flags=re.S)
    return text.strip('\n')


def page_url(p):
    return SITE if p['file'] == 'index.html' else SITE + p['file']


def nav_html(cur):
    """The masthead lists, the phone bar items, the footer links and the Menu dialog's lists (design pack 12.3.2)."""
    def at(key):
        return ' aria-current="page"' if key == cur else ''
    li = lambda key, href, label, cls='': '        <li%s><a href="%s"%s>%s</a></li>' % (cls, href, at(key), label)
    mast = ['      <ul class="mast-list" aria-label="Divisions">']
    mast += [li(k, h, label) for k, h, label, _ in DIVISIONS]
    mast += ['      </ul>', '      <span class="mast-sep" aria-hidden="true"></span>', '      <ul class="mast-list mast-more" aria-label="More">']
    mast += [li(k, h, label, ' class="mast-about"') for k, h, label in MORE]
    # on its own page it stays, marked current (fix pass, finding 11), so the divisions never move between pages
    mast.append('        <li><a class="mast-join" href="%s"%s>%s</a></li>' % (JOIN[1], at(JOIN[0]), JOIN[2]))
    mast.append('      </ul>')
    # a label with a soft hyphen carries its plain name (fix pass, finding 34: speech input matches "International")
    phone = ['    <li><a href="%s"%s%s><span>%s</span></a></li>' % (h, at(k), '' if short == label else ' aria-label="%s"' % label, short)
             for k, h, label, short in DIVISIONS]
    phone.append('    <li><a href="%s"%s><span>%s</span></a></li>' % (JOIN[1], at(JOIN[0]), JOIN[2]))
    menu = ['        <li><a href="%s"%s>%s</a></li>' % (h, at(k), label) for k, h, label in MENU]
    small = ['        <li><a href="%s"%s>%s</a></li>' % (h, at(k), label) for k, h, label in MENU_SMALL]
    foot = []
    for n, (title, links) in enumerate(FOOTER_NAV):
        hid = 'foot-h%d' % (n + 1)
        foot.append('      <div class="foot-col">\n        <p class="foot-h" id="%s">%s</p>\n'
                    '        <ul class="foot-list" role="list" aria-labelledby="%s">' % (hid, title, hid))
        foot += ['          <li><a href="%s"%s>%s</a></li>' % (href, at(key), label) for key, href, label in links]
        foot.append('        </ul>\n      </div>')
    return '\n'.join(mast), '\n'.join(phone), '\n'.join(foot), '\n'.join(menu), '\n'.join(small)


def fill_inbox(text):
    """The one address (RL_EMAIL) and its label, wherever a partial, fragment or JSON-LD block names them."""
    if RL_EMAIL in text:   # typed into a source file: it would not follow a change of RL_EMAIL
        sys.exit('build: the address is written out in a source file; use {{RL_EMAIL}} or {{RL_INBOX_LINK}}')
    link = '<a href="mailto:%s">%s</a>' % (RL_EMAIL, RL_EMAIL)
    for k, v in (('{{RL_INBOX_LINK}}', link), ('{{RL_INBOX}}', RL_INBOX), ('{{RL_EMAIL}}', RL_EMAIL)):
        text = text.replace(k, v)
    if '{{RL_' in text:
        sys.exit('build: unknown inbox token %s' % re.search(r'\{\{RL_\w*\}\}', text).group(0))
    return text


def headings(body):
    """Chapter titles become real headings: the page's first is its <h1> (unless the page has one)."""
    first = '<h1' not in body
    def rep(m):
        nonlocal first
        tag = 'h1' if first else 'h2'
        first = False
        return '<%s class="sect-title%s"%s>%s</%s>' % (tag, m.group(1), m.group(2), m.group(3), tag)
    return re.sub(r'<div class="sect-title([^"]*)"([^>]*)>(.*?)</div>', rep, body)


def impact_figures():
    """The Home impact row's figures, read from the SAME places as About's (29 Oct 2026, UI upgrade surface A), so
    the two pages can never disagree: the three counters from RL_IMPACT in assets/js/v7.js, and the funds figure
    and both dates from About's own markup in _src/pages/_impact.html. Countries and total events must stay pinned
    in RL_IMPACT: Home loads no events list, so a null would put v7.js's placeholder (RL_*_FALLBACK) on Home while
    About shows the real count, and the build stops instead. A null lives_touched falls back to RL_LIVES_FALLBACK,
    which both pages show. Change a figure THERE, never on Home.
    The figures are written into the page as <data value>, so they show without JavaScript; v7.js keeps them in
    step with rlEffectiveStats() and counts them up. A source that no longer parses stops the build.
    The £ cell's own source line (29 Oct 2026, Joe's picks W1 + W4) says "Estimated · self-funded", as About's
    "Estimated total", and adds the funds month only when it differs from the month in the shared "Figures as of"
    line under the row ({{IMPACT_FUNDS_SRC}}); both forms are escaped here."""
    js = re.sub(r'/\*.*?\*/', '', read(ROOT, 'assets', 'js', 'v7.js'), flags=re.S)
    block = re.search(r'const RL_IMPACT=\{(.*?)\};', js, re.S)
    if not block:
        sys.exit('build: RL_IMPACT not found in assets/js/v7.js (the Home impact row reads it)')
    pinned = dict(re.findall(r'(\w+)\s*:\s*(null|\d+)', block.group(1)))
    vals = {}
    for key, fb in (('countries', 'RL_COUNTRIES_FALLBACK'), ('total_events', 'RL_EVENTS_FALLBACK'),
                    ('lives_touched', 'RL_LIVES_FALLBACK')):
        v = pinned.get(key)
        if v in (None, 'null') and key != 'lives_touched':
            sys.exit('build: RL_IMPACT.%s is null, but Home cannot count events, so it would show the placeholder '
                     'while About shows the real count; pin the figure in RL_IMPACT (assets/js/v7.js)' % key)
        if v in (None, 'null'):
            m = re.search(r'const %s=(\d+);' % fb, js)
            if not m:
                sys.exit('build: %s is not pinned in RL_IMPACT and %s is missing (assets/js/v7.js)' % (key, fb))
            v = m.group(1)
        vals[key] = int(v)
    about = read(SRC, 'pages', '_impact.html')
    funds = re.search(r'<div class="funds-amount">£([\d,]+)</div>', about)
    asof = re.search(r'<p class="stats-asof">([^<]+)</p>', about)
    note = re.search(r'<div class="funds-note">[^<]*·\s*([^<]+?)\s*</div>', about)
    if not (funds and asof and note):
        sys.exit('build: the funds figure, "Figures as of" line or funds note moved in _src/pages/_impact.html '
                 '(the Home impact row reads them)')
    gbp = int(funds.group(1).replace(',', ''))
    # the source text is HTML: unescape it before it is escaped again below, so an entity (&amp;, &nbsp;) shows as
    # its character on Home, not as literal text, and a &nbsp; between month and year still matches (\s takes U+00A0)
    asof_text, funds_month = html.unescape(asof.group(1)).strip(), html.unescape(note.group(1)).strip()
    if not funds_month:
        sys.exit('build: the funds note in _src/pages/_impact.html names no month after the ·')
    month_re = (r'\b(January|February|March|April|May|June|July|August|September|October|November|December)'
                r'\s+(\d{4})\b')
    def month(s):   # ('october', '2026'), or None when the text names no month
        m = re.search(month_re, s, re.I)
        return (m.group(1).lower(), m.group(2)) if m else None
    same = month(asof_text) is not None and month(asof_text) == month(funds_month)   # no month found: show it
    # a non-breaking hyphen (U+2011): at the 12px data size (A+ rebuild) the line otherwise breaks inside "self-funded"
    funds_src = 'Estimated · self‑funded' + ('' if same else ' · ' + funds_month)
    # Home's numbers line (A+ rebuild, upgrade 2): "Figures as of <month>", then the spending clause, which names the
    # funds month only when it differs from the shared one (About's own two dates; one date needs Joe's word)
    asof_month = re.sub(r'^\s*Figures as of\s+', '', asof_text, flags=re.I)
    if asof_month == asof_text:
        sys.exit('build: About\'s .stats-asof line no longer starts "Figures as of" (Home\'s numbers line reads it)')
    funds_clause = '; spending is an estimate' + ('' if same else ', as of ' + funds_month)
    t = {'{{IMPACT_ASOF}}': html.escape(asof_text), '{{IMPACT_FUNDS_MONTH}}': html.escape(funds_month),
         '{{IMPACT_ASOF_MONTH}}': html.escape(asof_month), '{{IMPACT_FUNDS_CLAUSE}}': html.escape(funds_clause),
         '{{IMPACT_FUNDS_SRC}}': html.escape(funds_src),
         '{{IMPACT_FUNDS}}': str(gbp), '{{IMPACT_FUNDS_TEXT}}': '£{:,}'.format(gbp)}
    for key, tok in (('countries', 'COUNTRIES'), ('total_events', 'EVENTS'), ('lives_touched', 'LIVES')):
        t['{{IMPACT_%s}}' % tok] = str(vals[key])
        t['{{IMPACT_%s_TEXT}}' % tok] = '{:,}'.format(vals[key])   # the same grouping as Intl.NumberFormat('en-GB')
    # the goal on Events (fix pass, findings 8, 9 and 48): printed here from RL_GOAL in v7.js and the same people
    # figure, so it shows without JavaScript and never counts up from 0
    goal = re.search(r'const RL_GOAL=(\d+);', js)
    if not goal:
        sys.exit('build: RL_GOAL is missing from assets/js/v7.js (the goal on Events reads it)')
    g = int(goal.group(1))
    t['{{GOAL}}'], t['{{GOAL_TEXT}}'] = str(g), '{:,}'.format(g)
    t['{{GOAL_PCT}}'] = str(min(100, (vals['lives_touched'] * 100 + g // 2) // g))   # as Math.round
    return t


def fill_impact(text, figures):
    for k, v in figures.items():
        text = text.replace(k, v)
    if '{{IMPACT_' in text:
        sys.exit('build: unknown impact token %s' % re.search(r'\{\{IMPACT_\w*\}\}', text).group(0))
    return text


def reach_places():
    """International's (work.html) list of places under the Reach map (29 Oct 2026, UI upgrade surface C), written from the SAME data
    as the map's node buttons and card, so the two can never disagree: each place's name from LOCATIONS (label) and
    its card text from MAP_INFO (body) in assets/js/main.js, in that order. Change a place THERE, then build. Plain
    text only (escaped here). A source that no longer parses stops the build. No coordinates (A+ rebuild, upgrade 9:
    MAP_INFO's co strings are kept as data, shown nowhere)."""
    js = read(ROOT, 'assets', 'js', 'main.js')
    locs = re.search(r'const LOCATIONS=\[(.*?)\];', js, re.S)
    info = re.search(r'const MAP_INFO=\[(.*?)\];', js, re.S)
    labels = re.findall(r"label:'([^'\\]*)'", locs.group(1)) if locs else []
    rows = re.findall(r"\{co:'([^'\\]*)',\s*tag:'[^'\\]*',\s*body:'([^'\\]*)'\}", info.group(1)) if info else []
    if not labels or len(labels) != len(rows):
        sys.exit('build: LOCATIONS / MAP_INFO in assets/js/main.js no longer parse into matching places '
                 '(the International place list reads them)')
    items = []
    for label, (co, body) in zip(labels, rows):
        items.append('      <li class="rl-place rl-sr">\n'
                     '        <h3 class="rl-place-name"><span class="rl-place-mark" aria-hidden="true"></span>%s</h3>\n'
                     '        <p class="rl-place-text">%s</p>\n'
                     '      </li>' % (html.escape(label), html.escape(body)))
    return '\n' + '\n'.join(items) + '\n    '


# ── One source for dated items (A+ rebuild, upgrade 3, 4 Dec 2026; design pack 12.3.6) ─────────────────────────────
# _src/timeline.json is read once; every page that names a date is written from it, so About, Home, The Foundry,
# Events and Get Involved can never disagree. Facts are Joe's only; the planned item ("next": true) moves to the past
# only on his word: once its date has gone the build prints a reminder and changes nothing.
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
          'November', 'December']
DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']


def _tl_date(s):
    m = re.fullmatch(r'(\d{4})-(\d{2})(?:-(\d{2}))?', s or '')
    if not m:
        sys.exit('build: _src/timeline.json: bad date %r (YYYY-MM or YYYY-MM-DD)' % s)
    return int(m.group(1)), int(m.group(2)), int(m.group(3)) if m.group(3) else None


def _tl_text(y, mo, d, year=True):
    return ('%d ' % d if d else '') + MONTHS[mo - 1] + (' %d' % y if year else '')


def _tl_when(it):
    """A date line: one <time>, or a range read "February to April 2026" by a screen reader. Always in the one date
    style, .rl-date (fix pass, finding 1; design pack 12.3.8: Mono 500 14, sentence case, no tracking)."""
    y, mo, d = _tl_date(it['date'])
    if it.get('to'):
        y2, mo2, d2 = _tl_date(it['to'])
        return ('<span class="rl-date"><time datetime="%s">%s</time><span aria-hidden="true"> – </span><span class="rl-vh"> to </span>'
                '<time datetime="%s">%s</time></span>' % (it['date'], _tl_text(y, mo, d, year=y != y2), it['to'], _tl_text(y2, mo2, d2)))
    return '<time class="rl-date" datetime="%s">%s</time>' % (it['date'], _tl_text(y, mo, d))


def timeline_tokens():
    import datetime
    data = json.loads(read(SRC, 'timeline.json'))
    items = data.get('items') or []
    nxt = [it for it in items if it.get('next')]
    if len(nxt) > 1:
        sys.exit('build: _src/timeline.json has more than one "next" item')
    nxt = nxt[0] if nxt else None
    # Fix pass (finding 42): every block about the next item carries data-until; once its day has ended in London the
    # head's boot script (the build's {{TL_GONE}}) sets html.rl-next-gone before first paint and site.css hides them and
    # shows the [data-from] lines instead. Nothing moves to the past without Joe's word.
    until = ' data-until="%s"' % nxt['date'] if nxt else ''
    li = []
    for it in items:
        if not it.get('what'):
            sys.exit('build: _src/timeline.json: an item has no "what"')
        when = _tl_when(it) + (' <span class="rl-tl-tag">Coming up</span>' if it is nxt else '')
        li.append('    <li class="rl-tl%s"%s><span class="rl-tl-dot" aria-hidden="true"></span>\n'
                  '      <div class="rl-tl-body rl-sr">\n'
                  '        <p class="rl-tl-when">%s</p>\n'
                  '        <p class="rl-tl-what">%s</p>\n'
                  '      </div>\n'
                  '    </li>' % (' rl-tl-next' if it is nxt else '', until if it is nxt else '', when, it['what']))
    past = sorted((it for it in items if it.get('event') and not it.get('next')), key=lambda it: it['date'], reverse=True)
    rows = ['    <li class="rl-ev-row"><p class="rl-ev-date">%s</p><p class="rl-ev-what">%s</p></li>' % (_tl_when(it), it['what'])
            for it in past]
    t = {'{{TL_ABOUT}}': '\n' + '\n'.join(li) + '\n  ',
         # Past is a real section head (fix pass, findings 2 and 3): eyebrow + H2, hanging in columns 1-4
         '{{TL_EVENTS_PAST}}': ('<section class="chapter rl-sec rl-ev-past" aria-labelledby="ev-past-h">\n'
                                '  <div class="sect-head">\n    <span class="sect-eyebrow">Since November 2025</span>\n'
                                '    <div class="sect-title" id="ev-past-h">Past</div>\n  </div>\n'
                                '  <ol class="rl-ev-list" role="list">\n' + '\n'.join(rows) + '\n  </ol>\n</section>') if rows else ''}
    insta = ('<a href="https://www.instagram.com/risinglightuk/" target="_blank" rel="noopener noreferrer">@risinglightuk'
             '<span class="rl-vh"> (opens Instagram in a new tab)</span></a>')
    contexts = {
        'foundry': {'t': 'Volunteer with The Foundry', 'c': 'skill'},
        'start-a-foundry': {'t': 'Start The Foundry where you live', 'c': 'start'},
        'quiet-battles': {'t': 'Volunteer with Quiet Battles', 'c': 'events'},
        'international': {'t': 'Volunteer in London and Surrey', 'c': 'events', 'n': 'Our work abroad was in 2026. Our work now is in London and Surrey.'},
    }
    if nxt:
        y, mo, d = _tl_date(nxt['date'])
        if not d or not nxt.get('time') or not re.fullmatch(r'\d{2}:\d{2}', nxt['time']):
            sys.exit('build: _src/timeline.json: the "next" item needs a full date and a time (HH:MM)')
        for k in ('title', 'summary', 'where', 'place'):
            if not nxt.get(k):
                sys.exit('build: _src/timeline.json: the "next" item has no %r' % k)
        day = datetime.date(y, mo, d)
        if day < datetime.date.today():
            print('build: REMINDER: the "next" item in _src/timeline.json (%s) has passed; it moves to the past only '
                  'when Joe confirms it happened' % nxt['date'])
        wd = DAYS[day.weekday()]
        iso = '%sT%s' % (nxt['date'], nxt['time'])
        long_ = '%s %d %s %d' % (wd, d, MONTHS[mo - 1], y)          # Wednesday 9 December 2026
        short = '%s %d %s, %s' % (wd[:3], d, MONTHS[mo - 1][:3], nxt['time'])   # Wed 9 Dec, 18:30
        choice = 'Volunteer on %s %d %s' % (wd, d, MONTHS[mo - 1])  # Volunteer on Wednesday 9 December
        contexts['next-up'] = {'t': 'Volunteer on %d %s' % (d, MONTHS[mo - 1]), 'c': 'next'}
        # the line shown in place of a next-up block once its day has ended (the Events page's own empty line)
        gone = 'No more events listed right now. Follow %s for what we’re doing next.' % insta
        t['{{TL_HOME_NEXT}}'] = (
            '<li%s><a class="rl-row" href="get-involved.html?for=next-up">\n'
            '            <span class="rl-row-k">Next up · <time class="rl-date" datetime="%s">%s</time></span>\n'
            '            <span class="rl-row-t">%s</span>\n'
            '            <span class="rl-row-go" aria-hidden="true">Volunteer &rarr;</span>\n'
            '          </a></li>' % (until, iso, short, nxt['summary']))
        t['{{TL_FOUNDRY_NEXT}}'] = (
            '<div%s><p class="rl-fdy-when"><time class="rl-date" datetime="%s">%s, from %s</time></p>\n'
            '        <p class="rl-fdy-what">%s</p></div>\n'
            '        <p class="rl-fdy-what" data-from>%s</p>\n'
            '        <p class="rl-fdy-link"><a href="events.html">See our events</a></p>' % (until, iso, long_, nxt['time'], nxt['summary'], gone))
        t['{{TL_EVENTS_NEXT}}'] = (
            '<div class="rl-ev-next"%s>\n'
            '  <p class="rl-ev-when"><time class="rl-date" datetime="%s">%s · from %s</time></p>\n'
            '  <h3 class="rl-ev-title">%s</h3>\n'
            '  <p class="rl-ev-text">%s</p>\n'
            '  <p class="rl-ev-where">%s</p>\n'
            '  <a class="rl-act rl-ev-go" href="get-involved.html?for=next-up">%s <span aria-hidden="true">&rarr;</span></a>\n'
            '</div>\n'
            '<p class="rl-ev-none" data-from>%s</p>' % (until, iso, long_, nxt['time'], nxt['title'], nxt['summary'], nxt['where'],
                                                      contexts['next-up']['t'], gone))
        t['{{TL_VOL_NEXT}}'] = ('<div class="rl-vol-row"%s><dt>Next date</dt><dd><time class="rl-date" datetime="%s">%s, from %s</time>, at %s.</dd></div>'
                                % (until, iso, long_, nxt['time'], nxt['place']))
        t['{{TL_GIVE_CHOICE}}'] = ('<label class="give-choice"%s><input type="checkbox" name="help" value="%s" data-c="next">'
                                   '<span>%s</span></label>' % (until, choice, choice))
        # the head's boot script: after the day (Europe/London), html.rl-next-gone, before first paint
        t['{{TL_GONE}}'] = ('<script>try{if(new Intl.DateTimeFormat(\'en-CA\',{timeZone:\'Europe/London\'}).format(new Date())>%s)'
                            'document.documentElement.classList.add(\'rl-next-gone\');}catch(e){}</script>\n' % json.dumps(nxt['date']))
    else:
        none = 'No date is set yet. Follow %s for what we’re doing next.' % insta
        # Home's first column keeps a "Next up" row with the same line as Events and The Foundry, so its heading
        # "Next up and running now" stays true (review, 15 Dec 2026): the row look, no link, no hover (site.css).
        t['{{TL_HOME_NEXT}}'] = (
            '<li><div class="rl-row rl-row-none">\n'
            '            <span class="rl-row-k">Next up</span>\n'
            '            <span class="rl-row-t">%s</span>\n'
            '          </div></li>' % none)
        t['{{TL_FOUNDRY_NEXT}}'] = '<p class="rl-fdy-what">%s</p>' % none
        t['{{TL_EVENTS_NEXT}}'] = '<p class="rl-ev-none">%s</p>' % none
        t['{{TL_VOL_NEXT}}'] = ''
        t['{{TL_GIVE_CHOICE}}'] = ''
        t['{{TL_GONE}}'] = ''
    t['{{TL_GIVE_FOR}}'] = html.escape(json.dumps(contexts, ensure_ascii=False, separators=(',', ':')), quote=True)
    return t


def fill_timeline(text, tokens):
    for k, v in tokens.items():
        text = text.replace(k, v)
    if '{{TL_' in text:
        sys.exit('build: unknown timeline token %s' % re.search(r'\{\{TL_\w*\}\}', text).group(0))
    return text


# The three divisions in their 01 → 02 → 03 order; each division page ends with a pager to its neighbours (A+ rebuild,
# upgrade 9; design pack 12.3.6). It wraps round (fix pass, finding 17): The Foundry leads on to Quiet Battles, so every
# division page has a previous and a next row.
DIV_ORDER = [('qb', 'quiet-battles.html', 'Quiet Battles'), ('work', 'work.html', 'International'),
             ('foundry', 'foundry.html', 'The Foundry')]


def div_pager(key):
    keys = [k for k, _, _ in DIV_ORDER]
    if key not in keys:
        return ''
    i, rows = keys.index(key), []
    if True:
        _, h, n = DIV_ORDER[(i - 1) % len(keys)]
        rows.append('  <a class="rl-pager-a rl-pager-prev" href="%s"><span class="rl-pager-ar" aria-hidden="true">&larr;</span>'
                    '<span class="rl-pager-in"><span class="rl-pager-k">Previous division</span><span class="rl-pager-t">%s</span></span></a>' % (h, n))
    if True:
        _, h, n = DIV_ORDER[(i + 1) % len(keys)]
        rows.append('  <a class="rl-pager-a rl-pager-next" href="%s"><span class="rl-pager-in"><span class="rl-pager-k">Next division</span>'
                    '<span class="rl-pager-t">%s</span></span><span class="rl-pager-ar" aria-hidden="true">&rarr;</span></a>' % (h, n))
    return '\n<nav class="rl-pager" aria-label="More divisions">\n' + '\n'.join(rows) + '\n</nav>'


def build():
    head_t, top_t = read(SRC, 'partials', 'head.html'), read(SRC, 'partials', 'top.html')
    foot_t, chrome_pub = read(SRC, 'partials', 'footer.html'), read(SRC, 'partials', 'chrome.html')
    chrome_main, chrome_admin = read(SRC, 'partials', 'chrome-main.html'), read(SRC, 'partials', 'chrome-admin.html')
    og_v = ver('og-cover.jpg')

    bodies = {}
    figures = impact_figures()
    places = reach_places()
    tl = timeline_tokens()
    for p in PAGES:
        b = fill_impact('\n'.join(fragment(n) for n in p['parts']), figures).replace('{{REACH_PLACES}}', places)
        b = fill_timeline(b, tl).replace('{{CRISIS_CHECKED}}', CRISIS_CHECKED) + div_pager(p['key'])
        b = re.sub(r'(<span class="sect-eyebrow">)CH\. \d\d — ', r'\1', b)   # chapter numbers meant one long page
        bodies[p['file']] = headings(b)

    # where each id lives, so "#section" links can point at the right page
    home_of, first_id = {}, {}
    for p in PAGES:
        ids = re.findall(r'\sid="([^"]+)"', bodies[p['file']])
        for i in ids:
            home_of.setdefault(i, p['file'])
        if ids:
            first_id[p['file']] = ids[0]

    def relink(text, fname):
        local = set(re.findall(r'\sid="([^"]+)"', text))
        def rep(m):
            i = m.group(1)
            if i in local or i == 'main' or i not in home_of:
                return m.group(0)
            target = home_of[i]
            href = target if first_id.get(target) == i else '%s#%s' % (target, i)
            return 'href="%s"' % ('./' if href == 'index.html' else href.replace('index.html#', './#'))
        return re.sub(r'href="#([A-Za-z][\w-]*)"', rep, text)

    css_tree = csspage.parse(read(ROOT, 'assets', 'css', 'site.css'))
    out = {}
    for p in PAGES:
        f = p['file']
        mast, phone, footnav, menu, menu_small = nav_html(p['key'])
        head = head_t
        for k, v in (('{{TITLE}}', p['title']), ('{{OG_TITLE}}', p['title']),
                     ('{{OG_DESC}}', p.get('og_desc', p['desc'])), ('{{TW_DESC}}', p.get('tw_desc', p['desc'])), ('{{DESC}}', p['desc']),
                     ('{{ROBOTS}}', p.get('robots', 'index,follow')),
                     ('{{URL}}', SITE + p['canonical'] if p.get('canonical') else page_url(p))):
            head = head.replace(k, html.escape(v, quote=True))
        jsonld = ''
        if p.get('jsonld'):
            jsonld = ('<!-- Organization (schema.org) -->\n<script type="application/ld+json">\n'
                      + read(SRC, 'partials', 'org.jsonld').strip() + '\n</script>\n')
        head = head.replace('{{JSONLD}}', jsonld).replace('{{TL_GONE}}', tl['{{TL_GONE}}']).replace('{{OG_V}}', og_v)
        head = head.replace('{{SITE}}', SITE)
        assert '{{SITE}}' not in head
        head = head.replace('<!--SITE_CSS-->', '@@SITE_CSS@@')
        if p.get('base'):
            head = head.replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n<base href="%s">' % BASE_PATH, 1)
        anchor = '<link rel="preload" href="assets/fonts/inter-latin.woff2"'
        if p.get('forward'):
            # A moved page (initiatives.html -> foundry.html#clothes-run, 26 Nov 2026): forward before any stylesheet,
            # keeping the address's own #section when it has one; location.replace adds no back-button step, and
            # without JavaScript the <noscript> refresh does it (the page's own link is the last fallback).
            to, _, frag = p['forward'].partition('#')
            fwd = ('<script>location.replace(%s+(location.hash.length>1?location.hash:%s));</script>\n'
                   '<noscript><meta http-equiv="refresh" content="0; url=%s"></noscript>\n'
                   % (json.dumps(to), json.dumps('#' + frag if frag else ''), html.escape(p['forward'], quote=True)))
            assert head.count(anchor) == 1
            head = head.replace(anchor, fwd + anchor)
            # it paints nothing when it works, so it loads no web fonts (a font request cut off by the forward is a
            # failed request); the no-script fallback text uses the stylesheet's fallback families
            fonts = re.search(r'<link rel="preload" href="assets/fonts/inter-latin\.woff2".*?\n<link rel="preload" href="assets/fonts/jetbrains-mono-latin\.woff2"[^\n]*\n', head, re.S)
            assert fonts and fonts.group(0).count('<link') == 3
            head = head.replace(fonts.group(0), '')
        if f == 'index.html':
            # Old single-page links (/#events, /#get-involved, shared posts, the Instagram bio) land on
            # the page that now holds that section. Runs before any stylesheet, so nothing flashes,
            # and location.replace adds no extra back-button step.
            m = {}
            for i in LEGACY:
                t = home_of[i]
                m[i] = t if first_id.get(t) == i else '%s#%s' % (t, i)
            redirect = ('<!-- Old single-page links: send /#section to the page that now holds it -->\n'
                        '<script>(function(){var m=%s;var h=location.hash.slice(1);if(m.hasOwnProperty(h))location.replace(m[h]);})();</script>\n'
                        % json.dumps(m, separators=(',', ':')))
            assert head.count(anchor) == 1
            head = head.replace(anchor, redirect + anchor)
        top = (top_t.replace('<!--MAST_NAV-->', mast).replace('<!--PHONE_NAV-->', phone)
               .replace('<!--MENU_NAV-->', menu).replace('<!--MENU_SMALL-->', menu_small))
        if p['key'] == 'home':
            top = top.replace('<a class="mast-brand" href="./"', '<a class="mast-brand" href="./" aria-current="page"', 1)
        foot = foot_t.replace('<!--FOOTER_NAV-->', footnav)
        body = bodies[f]
        # a forwarder (p['forward']) loads no scripts: with JavaScript it has already moved on (a script still loading
        # is cut off by the forward, a failed request), and without JavaScript none would run. Otherwise a script loads
        # only where the page's own markup needs it (SCRIPT_WHERE), and the chrome markup only with its script.
        names = [] if p.get('forward') else [s for s in SCRIPTS if (s != 'globe' or 'globe' in p.get('scripts', []))
                                             and (s not in SCRIPT_WHERE or any(m in body for m in SCRIPT_WHERE[s]))]
        chrome = (chrome_main if 'main' in names else '') + (chrome_admin if 'v5' in names else '') + chrome_pub
        doc_body = top + '\n\n<div class="container">\n<main id="main" tabindex="-1">\n' + body + '\n</main>\n' + foot + '\n</div>\n' + chrome
        doc_body = relink(doc_body, f)
        if p.get('base'):
            doc_body = doc_body.replace('<a class="skip-link" href="#main">Skip to content</a>',
                '<a class="skip-link" href="#main" onclick="var m=document.getElementById(\'main\');if(m){m.focus();m.scrollIntoView();}return false;">Skip to content</a>', 1)
        scripts = ''.join('<script src="assets/js/%s.js?v=%s" defer></script>\n' % (s, ver('assets/js/%s.js' % s)) for s in names)
        # editor notes in the partials stay in _src/ too: the published page carries only the build banner
        head = re.sub(COMMENT, '', head, flags=re.S)
        doc_body = re.sub(COMMENT, '', doc_body, flags=re.S)
        doc = ('<!DOCTYPE html>\n<html lang="en">\n<!-- Built by _src/build.py from _src/ and assets/. Do not edit this file; '
               'edit the source and run: py _src/build.py -->\n') + head.split('<html lang="en">\n', 1)[1] + '\n' + doc_body + '\n' + scripts + '</body>\n</html>\n'
        doc = fill_inbox(doc)
        # the page's own stylesheet: site.css filtered to the rules this page's HTML and scripts could use, in
        # site.css order (csspage.py). Its name is the page's; ?v= is its own content hash.
        corpus = csspage.Corpus([doc] + [csspage.js_strings(read(ROOT, 'assets', 'js', s + '.js')) for s in names])
        sheet, _, _ = csspage.emit(css_tree, corpus)
        # site.css's relative urls (the fonts, url(../fonts/...)) are written for assets/css/; the sheet is one folder deeper
        sheet = re.sub(r"url\((['\"]?)\.\./", r'url(\g<1>../../', sheet)
        sheet = ('/* Built by _src/build.py from assets/css/site.css for %s: the rules this page can use, in site.css '
                 'order. Do not edit; edit site.css and run: py _src/build.py */\n' % f) + sheet
        rel = 'assets/css/pages/%s.css' % f[:-5]
        out[rel] = sheet
        v = hashlib.sha256(sheet.encode('utf-8')).hexdigest()[:10]
        assert doc.count('@@SITE_CSS@@') == 1
        out[f] = doc.replace('@@SITE_CSS@@', '<link rel="stylesheet" href="%s?v=%s">' % (rel, v))

    urls = ''.join('  <url><loc>%s</loc></url>\n' % page_url(p) for p in PAGES if p.get('sitemap', True))
    out['sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '</urlset>\n'
    # GitHub Pages (deployed from the main branch) takes the custom domain from this file
    out['CNAME'] = SITE.split('//', 1)[1].rstrip('/') + '\n'
    return out


# The page-weight budget (fix pass, findings 22 and 23; design pack 12.3.8), checked by --check on every public text
# page: the page as GitHub Pages sends it (gzip: the HTML, its stylesheet and its scripts, plus the fonts it preloads,
# which are already compressed) at most PAGE_BUDGET bytes, held (--check fails over it). Its own stylesheet's raw size
# is reported against the council's CSS_BUDGET target with a * and listed, but not yet held: the policy, 404 and
# forwarder pages meet it; Home, the division pages, Get Involved, About and Events do not yet (5 Dec 2026).
# International carries the alerts globe (globe.js) and the admin page the owner's tools: both are reported, not held.
CSS_BUDGET, PAGE_BUDGET = 30 * 1024, 120 * 1024
BUDGET_SKIP = ('work.html', 'admin.html')


def budget(out):
    rows, bad, css_over = [], [], []
    for name, text in out.items():
        if not name.endswith('.html'):
            continue
        css = out['assets/css/pages/%s.css' % name[:-5]]
        gz = lambda s: len(gzip.compress(s if isinstance(s, bytes) else s.encode('utf-8'), 9))
        js = sum(gz(open(os.path.join(ROOT, s), 'rb').read()) for s in re.findall(r'<script src="(assets/js/[\w-]+\.js)', text))
        fonts = sum(os.path.getsize(os.path.join(ROOT, s)) for s in re.findall(r'<link rel="preload" href="(assets/fonts/[^"]+)"', text))
        css_raw = len(css.encode('utf-8'))
        total = gz(text) + gz(css) + js + fonts
        rows.append('  %-20s css %6d raw%s  page %6d gz (html %d, css %d, js %d, fonts %d)'
                    % (name, css_raw, ' *' if css_raw > CSS_BUDGET else '  ', total, gz(text), gz(css), js, fonts))
        if name not in BUDGET_SKIP and total > PAGE_BUDGET:
            bad.append(name)
        if name not in BUDGET_SKIP and css_raw > CSS_BUDGET:
            css_over.append(name)
    return rows, bad, css_over


def main():
    out = build()
    check = '--check' in sys.argv
    bad = []
    for name, text in out.items():
        path = os.path.join(ROOT, name)
        old = open(path, encoding='utf-8').read().replace('\r\n', '\n') if os.path.exists(path) else None
        if check:
            if old != text:
                bad.append(name)
        elif old != text:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, 'w', encoding='utf-8', newline='\n') as f:
                f.write(text)
            print('wrote', name, len(text.encode('utf-8')))
    if check:
        rows, over, css_over = budget(out)
        print('budget (page <= %d gzip incl. preloaded fonts, held; css target %d raw, * = over, reported):' % (PAGE_BUDGET, CSS_BUDGET))
        print('\n'.join(rows))
        if css_over:
            print('css over the target (not yet held; design pack 12.3.8): ' + ', '.join(css_over))
        if over:
            print('over budget: ' + ', '.join(over))
        print('stale: ' + ', '.join(bad) if bad else 'all pages match the source')
        sys.exit(1 if bad or over else 0)


if __name__ == '__main__':
    main()
