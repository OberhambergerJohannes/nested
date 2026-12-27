#!/usr/bin/env python3
"""Bundle Nested into a single self-contained HTML file: dist/nested.html

    python3 build.py            # write dist/nested.html
    python3 build.py --check    # only check that dist/nested.html is up to date (used by the tests)

The single file runs anywhere (just double-click it) for solo play.
Co-op needs server.py, which serves the normal multi-file version.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'dist', 'nested.html')


def bundle():
    with open(os.path.join(ROOT, 'index.html'), encoding='utf-8') as f:
        html = f.read()
    scripts = re.findall(r'<script src="([^"]+)"></script>', html)
    parts = []
    for src in scripts:
        with open(os.path.join(ROOT, src), encoding='utf-8') as f:
            code = f.read()
        # one shared scope: drop the per-file 'use strict' and keep a single one at the top
        code = re.sub(r"^'use strict';\s*", '', code)
        parts.append('// ---- %s ----\n%s' % (src, code))
    joined = "'use strict';\n" + '\n'.join(parts)
    joined = joined.replace('</script', '<\\/script')
    first = html.index('<script src=')
    last = html.rindex('</script>') + len('</script>')
    out = html[:first] + '<script>\n' + joined + '\n</script>' + html[last:]
    out = re.sub(r'\n<!-- (core|simulation|generated|client)[^>]*-->', '', out)
    return out, scripts


def main():
    out, scripts = bundle()
    if '--check' in sys.argv[1:]:
        try:
            with open(OUT, encoding='utf-8') as f:
                current = f.read()
        except OSError:
            current = None
        if current != out:
            print('dist/nested.html is out of date: run  python3 build.py')
            sys.exit(1)
        print('dist/nested.html is up to date (%d scripts)' % len(scripts))
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(out)
    print('Wrote %s (%d KB, %d scripts bundled)' % (OUT, len(out) // 1024, len(scripts)))


if __name__ == '__main__':
    main()
