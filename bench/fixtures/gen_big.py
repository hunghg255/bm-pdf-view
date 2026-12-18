#!/usr/bin/env python3
"""Very long documents for the algorithmic (page-count / annotation-count) benchmarks.

    python3 bench/fixtures/gen_big.py [--pages 10000] [--annots 2] [--outline]

Writes bench/out/fixtures/long-<pages>-a<annots>[-o].pdf: light text pages (every 7th
landscape, so the layout is not uniform), each with <annots> markup annotations
(alternating Square and Highlight, with /Contents). With --outline, a bookmark per
page, in sections of 100 (so 10,000 pages have 10,100 outline items). The pages are cheap to render
on purpose: the point is the cost that grows with the page and annotation count,
not PDFium's raster time.
"""
import argparse
import os
import zlib

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out', 'fixtures')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pages', type=int, default=10000)
    ap.add_argument('--annots', type=int, default=2)
    ap.add_argument('--outline', action='store_true')
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'long-{a.pages}-a{a.annots}{"-o" if a.outline else ""}.pdf')
    objs = {}  # num -> bytes
    nxt = [1]

    def alloc():
        n = nxt[0]
        nxt[0] += 1
        return n

    catalog, pages_id, font = alloc(), alloc(), alloc()
    objs[font] = b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
    kids = []
    for p in range(a.pages):
        land = p % 7 == 6
        w, h = (842, 595) if land else (595, 842)
        lines = [f'BT /F1 18 Tf 50 {h - 60} Td (Record {p + 1} of {a.pages}) Tj ET']
        for i in range(12):
            lines.append(f'BT /F1 9 Tf 50 {h - 90 - i * 14} Td (Line {i + 1}: observation text for page {p + 1}) Tj ET')
        data = zlib.compress('\n'.join(lines).encode())
        cs = alloc()
        objs[cs] = b'<< /Length %d /Filter /FlateDecode >>\nstream\n' % len(data) + data + b'\nendstream'
        annot_ids = []
        for k in range(a.annots):
            an = alloc()
            x, y = 50 + (k % 4) * 120, h - 120 - (k // 4) * 40 - (k % 2) * 200
            rect = f'[{x} {y} {x + 100} {y + 20}]'
            if k % 2 == 0:
                body = f'<< /Type /Annot /Subtype /Square /Rect {rect} /C [1 0 0] /Border [0 0 1] /Contents (note {p + 1}.{k}) /NM (a{p}-{k}) /P {{page}} 0 R >>'
            else:
                q = f'{x} {y + 20} {x + 100} {y + 20} {x} {y} {x + 100} {y}'
                body = f'<< /Type /Annot /Subtype /Highlight /Rect {rect} /QuadPoints [{q}] /C [1 1 0] /Contents (mark {p + 1}.{k}) /NM (a{p}-{k}) /P {{page}} 0 R >>'
            objs[an] = body
            annot_ids.append(an)
        pg = alloc()
        for an in annot_ids:
            objs[an] = objs[an].replace('{page}', str(pg)).encode()
        annots = ' '.join(f'{i} 0 R' for i in annot_ids)
        objs[pg] = (f'<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 {w} {h}] '
                    f'/Resources << /Font << /F1 {font} 0 R >> >> /Contents {cs} 0 R /Annots [{annots}] >>').encode()
        kids.append(pg)
    outline = ''
    if a.outline:
        root = alloc()
        sections = []
        for first in range(0, len(kids), 100):
            sec = alloc()
            children = [(alloc(), p) for p in range(first, min(first + 100, len(kids)))]
            for i, (item, p) in enumerate(children):
                h = 595 if p % 7 == 6 else 842
                links = (f' /Prev {children[i - 1][0]} 0 R' if i else '') + (
                    f' /Next {children[i + 1][0]} 0 R' if i + 1 < len(children) else '')
                objs[item] = (f'<< /Title (Record {p + 1}) /Parent {sec} 0 R{links} '
                              f'/Dest [{kids[p]} 0 R /XYZ 0 {h} null] >>').encode()
            sections.append((sec, first, children))
        for i, (sec, first, children) in enumerate(sections):
            links = (f' /Prev {sections[i - 1][0]} 0 R' if i else '') + (
                f' /Next {sections[i + 1][0]} 0 R' if i + 1 < len(sections) else '')
            objs[sec] = (f'<< /Title (Section {i + 1}) /Parent {root} 0 R{links} /First {children[0][0]} 0 R '
                         f'/Last {children[-1][0]} 0 R /Count -{len(children)} /Dest [{kids[first]} 0 R /Fit] >>').encode()
        objs[root] = (f'<< /Type /Outlines /First {sections[0][0]} 0 R /Last {sections[-1][0]} 0 R '
                      f'/Count {len(sections)} >>').encode()
        outline = f' /Outlines {root} 0 R'
    objs[pages_id] = f'<< /Type /Pages /Count {len(kids)} /Kids [{" ".join(f"{k} 0 R" for k in kids)}] >>'.encode()
    objs[catalog] = f'<< /Type /Catalog /Pages {pages_id} 0 R{outline} >>'.encode()
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')
        offs = {}
        for n in range(1, nxt[0]):
            offs[n] = f.tell()
            f.write(b'%d 0 obj\n' % n + objs[n] + b'\nendobj\n')
        xref = f.tell()
        f.write(b'xref\n0 %d\n0000000000 65535 f \n' % nxt[0])
        for n in range(1, nxt[0]):
            f.write(b'%010d 00000 n \n' % offs[n])
        f.write(b'trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (nxt[0], catalog, xref))
    os.replace(tmp, path)
    print(f'{os.path.basename(path)}: {os.path.getsize(path) / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
