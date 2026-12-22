"""List untranslated blocks. Usage: python -I tools/todo.py <chapter_no 1..12> [start_id] [max_chars]
   python -I tools/todo.py stats"""
import json, sys, re, glob
sys.stdout.reconfigure(encoding='utf-8')
B = json.loads(open('book.js', encoding='utf-8').read()[len('window.BOOK='):-1])
done = set()
for f in glob.glob('vi/*.js'):
    done |= set(int(k) for k in re.findall(r'^\s*(\d+)\s*:', open(f, encoding='utf-8').read(), re.M))
    done |= set(int(k) for k in re.findall(r'[,{]\s*(\d+)\s*:"', open(f, encoding='utf-8').read()))
tv = open('terms-vi.js', encoding='utf-8').read()
exact = set(re.findall(r'"([^"]+)":"', tv.rsplit('exact:',1)[1]))
def need(b):
    if 'en' not in b or b['id'] in done: return False
    t = re.sub(r'^\.\d+ ', '', b['en'])
    return t not in exact
if sys.argv[1] == 'stats':
    for i, ch in enumerate(B):
        bl = [b for b in ch['blocks'] if 'en' in b]
        n = [b for b in bl if need(b)]
        print(i + 1, ch['title'], f"{len(bl)-len(n)}/{len(bl)}", 'chars left', sum(len(b['en']) for b in n))
    sys.exit()
ch = B[int(sys.argv[1]) - 1]
start = int(sys.argv[2]) if len(sys.argv) > 2 else 0
mx = int(sys.argv[3]) if len(sys.argv) > 3 else 14000
tot = 0
for b in ch['blocks']:
    if b['id'] < start or not need(b): continue
    if tot > mx: print('...NEXT', b['id']); break
    print(b['id'], b['t'], b.get('num') or '', '|', b['en']); tot += len(b['en'])
