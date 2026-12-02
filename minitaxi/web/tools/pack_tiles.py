#!/usr/bin/env python3
"""The 1 km tiles (seoul_tiles.py, then seoul_marks.py and seoul_fill.py) packed for the app: B x B tiles to a file,
b/<bx>_<by>.txt.gz, a line a tile ("ix_iy<TAB>its JSON"), so the whole country is some thousands of files, not a hundred
thousand. region.js reads the block and parses only the tiles it wants. A big river's whole shape stays in w/<id>.json.gz;
index.json gets 'blk' (B).

    python3 -I minitaxi/web/tools/pack_tiles.py <tiles dir> minitaxi/web/seoul [B=4]
"""
import sys, os, json, gzip, shutil, collections
src, dst = sys.argv[1], sys.argv[2]; B = int(sys.argv[3]) if len(sys.argv) > 3 else 4
def gz(path, data):
    with open(path, 'wb') as f:
        g = gzip.GzipFile(fileobj=f, mode='wb', compresslevel=9, mtime=0, filename=''); g.write(data); g.close()
    return os.path.getsize(path)
if os.path.exists(dst): shutil.rmtree(dst)
os.makedirs(os.path.join(dst, 'b')); os.makedirs(os.path.join(dst, 'w'))
blocks = collections.defaultdict(list)
for fn in os.listdir(src):
    if not fn.endswith('.json') or fn in ('index.json', 'net.json', 'coast.json', 'coastg.json'): continue
    ix, iy = map(int, fn[:-5].split('_')); blocks[(ix // B, iy // B)].append(fn)
tot = 0
for (bx, by), fns in sorted(blocks.items()):
    lines = []
    for fn in sorted(fns):
        txt = open(os.path.join(src, fn), encoding='utf-8').read()
        assert '\n' not in txt; lines.append(fn[:-5] + '\t' + txt)
    tot += gz(os.path.join(dst, 'b', '%d_%d.txt.gz' % (bx, by)), ('\n'.join(lines) + '\n').encode('utf-8'))
for fn in os.listdir(os.path.join(src, 'w')):
    tot += gz(os.path.join(dst, 'w', fn + '.gz'), open(os.path.join(src, 'w', fn), 'rb').read())
for fn in ('net.json', 'coast.json', 'coastg.json'):   # the main roads' network (korea_net.py) and the coast (korea_coast.py), for the drive mode's map
    if os.path.exists(os.path.join(src, fn)): tot += gz(os.path.join(dst, fn + '.gz'), open(os.path.join(src, fn), 'rb').read())
ix = json.load(open(os.path.join(src, 'index.json'))); ix['blk'] = B
json.dump(ix, open(os.path.join(dst, 'index.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print('blocks', len(blocks), 'water', len(os.listdir(os.path.join(src, 'w'))), 'MB', round(tot / 1e6, 1), 'index MB', round(os.path.getsize(os.path.join(dst, 'index.json')) / 1e6, 1))
