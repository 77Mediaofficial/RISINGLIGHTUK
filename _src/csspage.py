# One stylesheet per page, written by _src/build.py from assets/css/site.css (A+ rebuild, upgrade 10, Dec 2026;
# design pack 12.3.7).
#
# site.css stays the ONE source: every rule is written there, in cascade order. The build keeps, for each page, only
# the rules that page could ever use, IN THE SAME ORDER, so the cascade is unchanged: a page sheet is site.css with
# the rules that cannot match on that page left out. It is a filter, never a reorder.
#
# A rule is kept when ANY selector in its list could match: every class and id that selector names (outside a
# functional pseudo-class such as :not() or :is(), whose contents are ignored, which keeps more, never less) appears
# as a whole word in the page's HTML or in a script the page loads, or starts with a prefix a script assembles names
# from ('badge-'+id). A selector that names no class or id (html, body, a, :root, [data-x]) always counts.
# @media / @supports / @container blocks are filtered inside and dropped when empty; @keyframes are kept when a kept
# rule or a loaded script names them; @font-face, @property, @view-transition and @page are always kept.
# Comments are left out; declarations are copied as written. A kept rule keeps only its selectors that could match
# (fix pass, Dec 2026), so a long shared selector list costs a page only its own names.
import re

_WS = re.compile(r'\s+')
NL = chr(10)


def parse(css):
    """site.css as a list of nodes: ('rule', prelude, body, span) | ('at', prelude, children|None, body, span).
    span = (start, end) offsets in css, so a caller can also edit the source by rule."""
    i, n = 0, len(css)

    def skip_comment(j):
        k = css.find('*/', j + 2)
        if k < 0:
            raise ValueError('unclosed comment at %d' % j)
        return k + 2

    def block(j):
        """j points just after '{'; returns the index just after the matching '}'."""
        depth = 1
        while j < n:
            c = css[j]
            if c == '/' and css.startswith('/*', j):
                j = skip_comment(j); continue
            if c in '"\'':
                j = css.index(c, j + 1) + 1; continue
            if c == '\\':
                j += 2; continue
            if c == '{':
                depth += 1
            elif c == '}':
                depth -= 1
                if depth == 0:
                    return j + 1
            j += 1
        raise ValueError('unbalanced braces')

    def nodes(j, end):
        out = []
        while j < end:
            c = css[j]
            if c.isspace():
                j += 1; continue
            if css.startswith('/*', j):
                j = skip_comment(j); continue
            if c == '}':
                raise ValueError('stray } at %d' % j)
            start = j
            # the prelude runs to the first { or ; at depth 0 (outside strings, comments and brackets)
            k, par = j, 0
            while k < end:
                ch = css[k]
                if css.startswith('/*', k):
                    k = skip_comment(k); continue
                if ch in '"\'':
                    k = css.index(ch, k + 1) + 1; continue
                if ch == '\\':
                    k += 2; continue
                if ch in '([':
                    par += 1
                elif ch in ')]':
                    par -= 1
                elif par == 0 and ch in '{;':
                    break
                k += 1
            prelude = re.sub(r'/\*.*?\*/', '', css[j:k], flags=re.S).strip()
            if k >= end or css[k] == ';':          # a statement at-rule (@import, @charset, @layer a,b;)
                out.append(('at', prelude, None, '', (start, min(k + 1, end))))
                j = k + 1
                continue
            close = block(k + 1)
            inner = css[k + 1:close - 1]
            if prelude.startswith('@'):
                name = prelude[1:].split(None, 1)[0].split('(')[0].lower()
                if name in ('media', 'supports', 'container', 'layer', 'document', 'scope'):
                    out.append(('at', prelude, nodes(k + 1, close - 1), inner, (start, close)))
                else:
                    out.append(('at', prelude, None, inner, (start, close)))
            else:
                out.append(('rule', prelude, inner, (start, close)))
            j = close
        return out

    return nodes(i, n)


def split_selectors(prelude):
    out, depth, cur, q = [], 0, '', None
    for ch in prelude:
        if q:
            cur += ch
            if ch == q:
                q = None
            continue
        if ch in '"\'':
            q = ch
        elif ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        elif ch == ',' and depth == 0:
            out.append(cur.strip()); cur = ''; continue
        cur += ch
    out.append(cur.strip())
    return [s for s in out if s]


_FUNC = re.compile(r':{1,2}[a-zA-Z-]+\(')


def tokens(sel, kinds=False):
    """The class and id names a selector requires, outside functional pseudo-classes and attribute brackets
    (with kinds=True, as ('.', name) / ('#', name) pairs)."""
    s = re.sub(r'"[^"]*"|\'[^\']*\'', '', sel)
    s = re.sub(r'\[[^\]]*\]', '', s)
    # remove every :fn( ... ) with its balanced contents
    while True:
        m = _FUNC.search(s)
        if not m:
            break
        j, depth = m.end(), 1
        while j < len(s) and depth:
            depth += {'(': 1, ')': -1}.get(s[j], 0)
            j += 1
        s = s[:m.start()] + s[j:]
    if kinds:
        return re.findall(r'([.#])(-?[_a-zA-Z][\w-]*)', s)
    return re.findall(r'[.#](-?[_a-zA-Z][\w-]*)', s)


def js_strings(src):
    """The contents of a script's string and template literals (a class name in a script is always in one), without
    its comments, identifiers or code. A small lexer: '…', "…", `…${…}…`, // and /* */ comments, and regular
    expression literals (a / where a value cannot end, so it starts one)."""
    out, i, n = [], 0, len(src)
    prev = ''   # the last significant character outside literals and comments

    def string(i, q):
        j, buf = i + 1, []
        while j < n and src[j] != q:
            if src[j] == '\\':
                buf.append(src[j:j + 2]); j += 2; continue
            buf.append(src[j]); j += 1
        return j + 1, ''.join(buf)

    def template(i):
        """i at the opening backtick; returns (end, text). ${…} contents are code: lexed recursively."""
        j, buf = i + 1, []
        while j < n and src[j] != '`':
            if src[j] == '\\':
                buf.append(src[j:j + 2]); j += 2; continue
            if src.startswith('${', j):
                depth, k = 1, j + 2
                while k < n and depth:
                    c = src[k]
                    if c in '\'"':
                        k, s = string(k, c); buf.append(' ' + s + ' '); continue
                    if c == '`':
                        k, s = template(k); buf.append(' ' + s + ' '); continue
                    depth += {'{': 1, '}': -1}.get(c, 0)
                    k += 1
                buf.append(' ')
                j = k; continue
            buf.append(src[j]); j += 1
        return j + 1, ''.join(buf)

    while i < n:
        c = src[i]
        if src.startswith('//', i):
            k = src.find('\n', i); i = n if k < 0 else k; continue
        if src.startswith('/*', i):
            k = src.find('*/', i + 2); i = n if k < 0 else k + 2; continue
        if c in '\'"':
            i, s = string(i, c); out.append(s); prev = 'v'; continue
        if c == '`':
            i, s = template(i); out.append(s); prev = 'v'; continue
        if c == '/' and (prev == '' or prev in '(,=:[!&|?{};+-*%<>~^' or prev == 'k'):
            j, cls = i + 1, False   # a regex literal: skip it
            while j < n and src[j] != '\n':
                if src[j] == '\\':
                    j += 2; continue
                if src[j] == '[':
                    cls = True
                elif src[j] == ']':
                    cls = False
                elif src[j] == '/' and not cls:
                    break
                j += 1
            i = j + 1
            while i < n and src[i].isalpha():
                i += 1
            prev = 'v'; continue
        if not c.isspace():
            if c.isalnum() or c in '_$':
                m = re.match(r'[\w$]+', src[i:])
                w = m.group(0)
                prev = 'k' if w in ('return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do') else 'v'
                i += len(w); continue
            prev = c if c not in ')]' else 'v'
        i += 1
    return '\n'.join(out)


_ATTR = re.compile(r'\s(class|id|on[a-z]+)\s*=\s*("([^"]*)"|\'([^\']*)\')', re.I)
_INLINE = re.compile(r'<script(?![^>]*\bsrc=)(?![^>]*application/ld\+json)[^>]*>(.*?)</script>', re.S | re.I)


class Corpus:
    """The text a page could take class and id names from: its HTML and the scripts it loads. The first text is the
    page's HTML: from it, class names come from class="" attributes, ids from id="" attributes, and both from inline
    handlers (onclick="…") and inline scripts. Every other text (a loaded script's strings) gives both kinds."""

    def __init__(self, texts):
        self.text = '\n'.join(texts)
        self.words = set(re.findall(r'[\w-]+', self.text))
        html, rest = (texts[0], texts[1:]) if texts else ('', [])
        self.classes, self.ids = set(), set()
        code = list(rest) + _INLINE.findall(html)
        for m in _ATTR.finditer(html):
            name, val = m.group(1).lower(), m.group(3) if m.group(3) is not None else m.group(4)
            if name == 'class':
                self.classes.update(val.split())
            elif name == 'id':
                self.ids.add(val.strip())
            else:
                code.append(val)
        # a .name / #name inside a script string is a selector the script queries, not a name it adds
        self.code = set(re.findall(r'[\w-]+', re.sub(r'[.#]-?[_a-zA-Z][\w-]*', ' ', '\n'.join(code))))
        # names assembled in a script: 'badge-'+b.id, "tag-"+x, `glb-${k}`
        self.prefixes = set(re.findall(r'''['"`]([a-zA-Z][\w-]*-)(?:['"]\s*\+|\$\{)''', self.text))
        self.prefixes |= set(re.findall(r'''\s([a-zA-Z][\w-]*-)\$\{''', self.text))

    def has(self, name, kind=None):
        if kind == '.':
            pool = self.classes
        elif kind == '#':
            pool = self.ids
        else:
            pool = self.words
        return name in pool or name in self.code or any(name.startswith(p) for p in self.prefixes)


def selector_live(sel, corpus):
    return all(corpus.has(n, k) for k, n in tokens(sel, kinds=True))


def rule_live(prelude, corpus):
    return any(selector_live(s, corpus) for s in split_selectors(prelude))


def _decls(body):
    body = re.sub(r'/\*.*?\*/', '', body, flags=re.S)
    return _WS.sub(' ', body).strip()


def emit(tree, corpus):
    """The page sheet: kept nodes, in source order. Returns (text, kept_rules, total_rules)."""
    counts = [0, 0]
    anim = set()

    def scan(ns):   # pass 1: which rules stay, and the animation names they use
        for nd in ns:
            if nd[0] == 'rule':
                if rule_live(nd[1], corpus):
                    for v in re.findall(r'animation(?:-name)?\s*:\s*([^;}]+)', _decls(nd[2])):
                        anim.update(re.findall(r'[\w-]+', v))
            elif nd[2] is not None:
                scan(nd[2])

    def walk(ns):   # pass 2: the text
        out = []
        for nd in ns:
            if nd[0] == 'rule':
                counts[1] += 1
                live = [s for s in split_selectors(nd[1]) if selector_live(s, corpus)]
                if live:
                    counts[0] += 1
                    # only the selectors that could match here (fix pass, Dec 2026): the rest cannot, so the page is
                    # unchanged; the rule keeps its place in site.css order
                    out.append('%s{%s}' % (','.join(_WS.sub(' ', s) for s in live), _decls(nd[2])))
                continue
            _, prelude, children, body, _ = nd
            low = prelude.lower()
            if children is not None:
                inner = walk(children)
                if inner:
                    out.append('%s{%s%s%s}' % (_WS.sub(' ', prelude), NL, NL.join(inner), NL))
            elif low.startswith(('@keyframes', '@-webkit-keyframes')):
                name = prelude.split(None, 1)[1].strip()
                if name in anim or name in corpus.words:
                    out.append('%s{%s}' % (_WS.sub(' ', prelude), _decls(body)))
            elif children is None and body == '' and not low.startswith(('@font-face', '@page', '@property', '@view-transition')):
                out.append(prelude + ';')
            else:
                out.append('%s{%s}' % (_WS.sub(' ', prelude), _decls(body)))
        return out

    scan(tree)
    text = NL.join(walk(tree))
    return text + NL, counts[0], counts[1]


def dead_everywhere(tree, corpora):
    """Source spans of rules no page could use (for tidying site.css itself)."""
    spans = []

    def walk(ns):
        for nd in ns:
            if nd[0] == 'rule':
                if not any(rule_live(nd[1], c) for c in corpora):
                    spans.append(nd[3])
            elif nd[2] is not None:
                walk(nd[2])
    walk(tree)
    return spans
