"""Extract BABOK Guide v3 PDF into structured JSON (book.js) + figure images.
Usage: python -I extract.py <pdf> <outdir>
"""
import sys, re, json, os
import fitz

pdf, out = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(out, 'fig'), exist_ok=True)
doc = fitz.open(pdf)
toc = doc.get_toc()

# chapters = level-1 TOC entries we keep
KEEP_END = 'Appendix B'
chapters = []
for lvl, title, page in toc:
    if lvl != 1: continue
    title = title.replace('\ufffd', '®')
    if title in ('Table of Contents',): continue
    if title.startswith(KEEP_END): break
    chapters.append({'title': title, 'start': page - 1})
for i, c in enumerate(chapters):
    c['end'] = chapters[i + 1]['start'] if i + 1 < len(chapters) else next(
        p - 1 for l, t, p in toc if l == 1 and t.startswith(KEEP_END))

BODY_FONTS = ('FrutigerLTStd-Light', 'FrutigerLTStd-Bold', 'FrutigerLTStd-LightItali', 'FrutigerLTStd-BoldCn', 'FrutigerLTStd-BoldItalic')


def clean(s):
    s = s.replace('\u00ad', '').replace('\ufb01', 'fi').replace('\ufb02', 'fl')
    return re.sub(r'\s+', ' ', s).strip()


def page_lines(p):
    lines = []
    for b in p.get_text('dict')['blocks']:
        if b['type'] != 0: continue
        for l in b['lines']:
            spans = [s for s in l['spans'] if s['text'].strip()]
            if not spans: continue
            txt = ''.join(s['text'] for s in l['spans'])
            x0, y0, x1, y1 = l['bbox']
            if y0 < 40 or y0 > 750: continue
            if 'Complimentary IIBA' in txt or 'Not for Distribution' in txt: continue
            if l['dir'][0] < 0.9: continue  # rotated
            f = spans[0]
            bold = any('Bold' in s['font'] for s in spans[:1])
            lines.append({'x': round(x0), 'y': round(y0), 'y1': round(y1), 'x1': round(x1), 't': txt,
                          'font': f['font'], 'size': round(f['size'], 1), 'bold': bold,
                          'spans': [(s['text'], s['font']) for s in l['spans']]})
    lines.sort(key=lambda l: (l['y'], l['x']))
    return lines


fig_count = 0


def is_flow(l):
    """main text flow line (not a figure label)"""
    if l['size'] >= 13.5 and 'BoldCn' in l['font']: return True
    return l['size'] in (11.5,) and l['font'] in BODY_FONTS and l['x'] >= 150


def figures_on_page(pn, p, lines):
    """Find Figure captions, crop region below caption until next flow text."""
    global fig_count
    figs = []
    caps = [l for l in lines if re.match(r'^Figure \d', l['t'].strip())]
    for c in caps:
        top = c['y1'] + 2
        nxt = [l for l in lines if l['y'] > top + 8 and is_flow(l) and not l['t'].strip().startswith('Figure')
               and l['x'] in range(150, 200)]
        # skip labels inside drawing: use drawings to determine bottom
        draws = [d['rect'] for d in p.get_drawings() if d['rect'].y0 >= top - 2]
        bottom = None
        if draws:
            # union drawings that start before next flow line
            limit = nxt[0]['y'] if nxt else 755
            rs = [r for r in draws if r.y0 < limit]
            if rs:
                bottom = max(r.y1 for r in rs)
                # labels below drawings? extend to include non-flow lines just under
        if bottom is None:
            bottom = (nxt[0]['y'] - 4) if nxt else 750
        # figure text labels between top and bottom that are not flow get swallowed
        bottom = min(max(bottom, top + 20), 752)
        # ensure no flow line inside except labels: if a flow line is inside, cut there
        inside_flow = [l for l in lines if top < l['y'] < bottom and is_flow(l) and l['size'] == 11.5
                       and l['x'] in (162, 180) and len(l['t']) > 60]
        if inside_flow:
            bottom = inside_flow[0]['y'] - 4
        rect = fitz.Rect(40, top, 572, bottom + 4)
        fig_count += 1
        name = f'fig/f{fig_count:03d}.png'
        pix = p.get_pixmap(clip=rect, dpi=130)
        pix.save(os.path.join(out, name))
        figs.append({'cap': c, 'top': top, 'bottom': bottom + 4, 'src': name, 'w': pix.width, 'h': pix.height})
    return figs


def classify(l):
    t = l['t'].strip()
    if l['size'] >= 30: return 'skip'
    if l['size'] >= 22: return 'h1'
    if 17 <= l['size'] < 22: return 'h2'
    if 13.5 <= l['size'] < 17 and 'Bold' in l['font']: return 'h3'
    if re.match(r'^Figure \d', t) and 'Bold' in l['font']: return 'cap'
    if re.match(r'^Table \d', t) and 'Bold' in l['font']: return 'cap'
    if re.match(r'^\.\d+ ', t) and 'BoldCn' in l['font'] and l['size'] >= 11: return 'h4'
    return 'txt'


SENT_END = re.compile(r'[.:;?!)"”’]\s*$')

blocks_by_ch = []
gid = 0
for ci, ch in enumerate(chapters):
    blocks = []
    pending_num = None
    last_txt = None  # last txt block for continuation
    for pn in range(ch['start'], ch['end']):
        p = doc[pn]
        lines = page_lines(p)
        figs = figures_on_page(pn, p, lines)
        # remove lines inside figure regions
        def in_fig(l):
            return any(f['top'] <= l['y'] <= f['bottom'] and l is not f['cap'] for f in figs)
        events = []
        for f in figs:
            events.append((f['top'] - 0.5, 'fig', f))
        for l in lines:
            if in_fig(l): continue
            events.append((l['y'], 'line', l))
        events.sort(key=lambda e: (e[0], e[2]['x'] if e[1] == 'line' else 0))
        prev_line = None
        first_on_page = True
        notes = []
        for _, kind, obj in events:
            if kind == 'fig':
                blocks.append({'t': 'fig', 'src': obj['src'], 'w': obj['w'], 'h': obj['h'], 'pg': pn + 1})
                last_txt = None; prev_line = None
                continue
            l = obj
            c = classify(l)
            t = l['t'].strip()
            if c == 'skip': continue
            if c in ('h1', 'h2', 'h3'):
                if re.fullmatch(r'\d+(\.\d+)*', t):
                    if blocks and blocks[-1]['t'] == c and not blocks[-1].get('num') and blocks[-1]['pg'] == pn + 1 \
                            and abs(blocks[-1].get('_y', -99) - l['y']) < 8:
                        blocks[-1]['num'] = t
                    else:
                        pending_num = t
                    continue
                num = pending_num; pending_num = None
                if blocks and blocks[-1]['t'] == c and num is None and blocks[-1]['pg'] == pn + 1 \
                        and 0 <= l['y'] - blocks[-1].get('_y', -99) < 30:
                    blocks[-1]['en'] += ' ' + t; blocks[-1]['_y'] = l['y']; continue
                if c == 'h1' and blocks and blocks[-1]['t'] == 'h1' and blocks[-1]['pg'] == pn + 1:
                    blocks[-1]['en'] += ' ' + t; continue
                blocks.append({'t': c, 'num': num, 'en': t, 'pg': pn + 1, '_y': l['y']})
                last_txt = None; prev_line = None
                continue
            if c in ('cap', 'h4'):
                blocks.append({'t': c, 'en': t, 'pg': pn + 1})
                last_txt = None; prev_line = None
                continue
            # margin note
            if l['x'] <= 60 and l['font'] == 'FrutigerLTStd-Light' and l['size'] == 11.5:
                notes.append(t); continue
            # body text
            bullet = t.startswith('\u2022') or t.startswith('-\t')
            newpara = True
            if prev_line is not None and not bullet:
                gap = l['y'] - prev_line['y']
                same_col = abs(l['x'] - prev_line['x']) <= 30 or (prev_line['_bul'] and l['x'] > prev_line['x'])
                if 0 < gap <= 17 and same_col:
                    newpara = False
                elif gap == 0 or (gap < 4):
                    newpara = False  # same row (table cells) -> join
            if newpara and first_on_page and last_txt is not None and not bullet \
                    and not SENT_END.search(last_txt['en']) and l['x'] >= 150:
                newpara = False  # continuation across page break
            if newpara:
                txt = t.lstrip('\u2022').strip() if bullet else t
                # glossary style "term: definition"
                last_txt = {'t': 'li' if bullet else 'p', 'en': txt, 'pg': pn + 1, 'x': l['x']}
                if not bullet and l['bold'] and not any('Light' in f for _, f in l['spans']) and len(t) < 90:
                    last_txt['t'] = 'h5'
                blocks.append(last_txt)
            else:
                sep = ' | ' if prev_line is not None and l['y'] - prev_line['y'] < 4 else ' '
                last_txt['en'] = last_txt['en'].rstrip() + sep + t
                if last_txt['t'] == 'h5' and not l['bold']:
                    last_txt['t'] = 'p'
            prev_line = dict(l, _bul=bullet or (prev_line is not None and prev_line['_bul'] and not newpara))
            first_on_page = False
        if notes:
            blocks.append({'t': 'note', 'en': ' '.join(notes), 'pg': pn + 1})
    out_blocks = []
    for b in blocks:
        b.pop('_y', None); b.pop('x', None)
        if 'en' in b:
            b['en'] = clean(b['en'])
            if not b['en']: continue
        gid += 1
        b['id'] = gid
        out_blocks.append(b)
    blocks_by_ch.append({'title': ch['title'], 'pg': ch['start'] + 1, 'blocks': out_blocks})

with open(os.path.join(out, 'book.js'), 'w', encoding='utf-8') as f:
    f.write('window.BOOK=')
    json.dump(blocks_by_ch, f, ensure_ascii=False, separators=(',', ':'))
    f.write(';')
print('chapters', len(blocks_by_ch), 'blocks', gid, 'figs', fig_count)
