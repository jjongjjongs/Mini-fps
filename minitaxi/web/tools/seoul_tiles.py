#!/usr/bin/env python3
"""Seoul's OpenStreetMap data (a .osm.pbf that covers the city, e.g. BBBike's Seoul extract) -> 1 km tiles the real-roads
mode loads round the taxi: minitaxi/src/main/assets/seoul/<ix>_<iy>.json, and an index.json.

    python3 -I minitaxi/web/tools/seoul_tiles.py Seoul.osm.pbf minitaxi/src/main/assets/seoul
    python3 -I minitaxi/web/tools/seoul_tiles.py sudo.pbf out/ --frame web/seoul/index.json --areas 2297418,2409166,...

--areas: the administrative relations whose tiles are written (default Seoul's alone): Seoul and the cities round it
(고양 2409166, 성남 2409180, 의정부 2409183, 하남 2409172, 안양 2409161, 부천 2409162, 광명 2409171, 과천 2409169, 구리
2409168), from a box cut out of South Korea's file (osm_bbox.py). --frame: keep an earlier index's origin and scale, so
the tiles go on from the same grid (x east and y south of Seoul's north-west corner; tiles west or north of it have
negative numbers).

Coordinates are metres from the north-west corner of Seoul's boundary box (x east, y south), the same for every tile,
so tiles put side by side meet. A tile holds:
  ways   the roads cars use that touch it, whole (so a road crossing tiles is the same road in each), with their nodes
  nodes  {osm node id: [x, y]} for those ways; sig: the ids of traffic signals among them; restr: turn restrictions
  blds   buildings whose middle is in it (rings, height, kind, name, roof and colour tags, building:part pieces)
  rails   railway lines above ground (rail, subway, light rail), whole, with bridges (viaducts) marked
  woods   forest and wood areas (also in parks), clipped like them
  parks, plazas   areas clipped to the tile's square (a forest spans many tiles); water, islands: whole, with an id
  walls, trees, monu, pois, stops, exits
Only tiles that touch Seoul's boundary (relation 2297418, 서울특별시) are written. Map data (c) OpenStreetMap contributors,
under the ODbL; the mode shows the credit on screen.
"""
import sys, os, json, math, collections, re
import osmium

src, outdir = sys.argv[1], sys.argv[2]
opt = dict(zip([a for a in sys.argv[3:] if a != '--all'][0::2], [a for a in sys.argv[3:] if a != '--all'][1::2]))
AREAS = [int(v) for v in opt.get('--areas', '2297418').split(',')]
ALL = '--all' in opt or '--all' in sys.argv   # every tile with something in it (South Korea's whole file), not only those touching AREAS
NAMES = [v for v in opt.get('--names', '').split(',') if v]   # also keep the outlines of the administrative areas of these levels (4 도·광역시, 6 시·군·구) for names
T = 1000.0
LANES = {'motorway': 3, 'trunk': 3, 'primary': 4, 'secondary': 3, 'tertiary': 2, 'unclassified': 2, 'residential': 2, 'living_street': 1, 'service': 1,
         'motorway_link': 1, 'trunk_link': 1, 'primary_link': 1, 'secondary_link': 1, 'tertiary_link': 1}

# ---- pass 1: the areas' boundaries (each one's outer rings) ----
class Bnd(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.rings = {}; s.names = {}; s.lv = {}
    def area(s, a):
        if a.from_way(): return
        if a.orig_id() not in AREAS and not (a.tags.get('boundary') == 'administrative' and a.tags.get('admin_level') in NAMES): return
        s.names[a.orig_id()] = a.tags.get('name', ''); s.lv[a.orig_id()] = int(a.tags.get('admin_level', '0') or 0) if (a.tags.get('admin_level', '0') or '0').isdigit() else 0
        for o in a.outer_rings(): s.rings.setdefault(a.orig_id(), []).append([(n.lon, n.lat) for n in o])
b = Bnd(); b.apply_file(src, locations=True)
missing = [r for r in AREAS if r not in b.rings]
if missing: sys.exit('no boundary for %s' % missing)
ring = max(b.rings[AREAS[0]], key=len)
if '--frame' in opt:
    fr = json.load(open(opt['--frame'])); W, S, E, N, kx, ky = fr['W'], fr['S'], fr['E'], fr['N'], fr['kx'], fr['ky']
else:
    lons = [p[0] for p in ring]; lats = [p[1] for p in ring]
    W, E, S, N = min(lons), max(lons), min(lats), max(lats)
    kx = 111320 * math.cos(math.radians((S + N) / 2)); ky = 110540
def xy(lon, lat): return [round((lon - W) * kx, 1), round((N - lat) * ky, 1)]
bring = [xy(*p) for p in ring]
arings = [] if ALL else [[xy(*p) for p in r] for rid in AREAS for r in b.rings[rid]]
def inpoly(x, y, pg):
    o = False; j = len(pg) - 1
    for i in range(len(pg)):
        a, c = pg[i], pg[j]
        if (a[1] > y) != (c[1] > y) and x < (c[0] - a[0]) * (y - a[1]) / ((c[1] - a[1]) or 1e-9) + a[0]: o = not o
        j = i
    return o
NX, NY = int((E - W) * kx // T) + 1, int((N - S) * ky // T) + 1
# the tiles that touch the areas: a corner or the middle inside, or a boundary crossing them
class Every:
    def __contains__(s, k): return True
    def add(s, k): pass
    def __len__(s): return 0
seoul = Every() if ALL else set()
for rr in arings:
    xs = [p[0] for p in rr]; ys = [p[1] for p in rr]
    for ix in range(int(min(xs) // T), int(max(xs) // T) + 1):
        for iy in range(int(min(ys) // T), int(max(ys) // T) + 1):
            if (ix, iy) in seoul: continue
            pts = [(ix * T + dx, iy * T + dy) for dx in (0, T / 2, T) for dy in (0, T / 2, T)]
            if any(inpoly(x, y, rr) for x, y in pts): seoul.add((ix, iy))
    for x, y in rr: seoul.add((int(x // T), int(y // T)))
print('Seoul box', W, S, E, N, 'tiles', NX, 'x', NY, 'in Seoul', len(seoul), flush=True)
tiles = collections.defaultdict(lambda: collections.defaultdict(list))
def tkey(x, y): return (int(x // T), int(y // T))

# ---- pass 1b: big water (the Han and its arms) as multipolygon relations, which run on past the extract and so do not
# assemble as areas: their member ways are joined by hand into rings, an open chain closed straight across its ends ----
class WRel(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.rel = {}
    def relation(s, r):
        t = r.tags
        if t.get('type') == 'multipolygon' and (t.get('natural') == 'water' or t.get('waterway') == 'riverbank' or t.get('water') in ('river', 'stream')):
            s.rel[r.id] = [(m.ref, m.role) for m in r.members if m.type == 'w']
wr = WRel(); wr.apply_file(src)
wmem = {}
for rid, mem in wr.rel.items():
    for ref, role in mem: wmem.setdefault(ref, []).append((rid, role))
wgeo = {}
# ---- pass 2: nodes, ways, areas, relations ----
def clip(r, x0, y0, x1, y1):
    out = r
    for E2 in ((1, 0, x0), (-1, 0, -x1), (0, 1, y0), (0, -1, -y1)):
        inp, out = out, []
        for i in range(len(inp)):
            A, B = inp[i], inp[(i + 1) % len(inp)]; da = A[0] * E2[0] + A[1] * E2[1] - E2[2]; db = B[0] * E2[0] + B[1] * E2[1] - E2[2]
            if da >= 0: out.append(A)
            if (da >= 0) != (db >= 0): t = da / (da - db); out.append([round(A[0] + (B[0] - A[0]) * t, 1), round(A[1] + (B[1] - A[1]) * t, 1)])
        if not out: break
    return out
WID = [0]; BIG = {}
def put_whole(kind, rr):
    """water and its islands go whole (with an id) into every tile they touch, not cut at the tiles' edges: the mode sinks
    rivers below the street and walls their banks, and a cut would put a wall across the river at each tile's edge"""
    xs = [p[0] for p in rr]; ys = [p[1] for p in rr]; WID[0] += 1; item = {'id': WID[0], 'p': rr}
    if len(rr) > 150: BIG[WID[0]] = rr; item = {'id': WID[0], 'f': 1}   # a big river goes once into w/<id>.json, not into every tile
    for ix in range(int(min(xs) // T), int(max(xs) // T) + 1):
        for iy in range(int(min(ys) // T), int(max(ys) // T) + 1):
            if (ix, iy) in seoul: tiles[(ix, iy)][kind].append(item)
def simplify(rr, tol):
    """Douglas-Peucker on a ring: bends under tol metres taken out (a mountain's wood is mapped every metre or two; the game
    draws it flat, and the detail only filled the files)"""
    if len(rr) < 8: return rr
    keep = [False] * len(rr); keep[0] = keep[-1] = True; st = [(0, len(rr) - 1)]
    while st:
        i, j = st.pop(); a, b = rr[i], rr[j]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1e-9; best, bi = 0, -1
        for k in range(i + 1, j):
            d = abs((rr[k][0] - a[0]) * dy - (rr[k][1] - a[1]) * dx) / L
            if d > best: best, bi = d, k
        if best > tol: keep[bi] = True; st.append((i, bi)); st.append((bi, j))
    out = [p for p, k in zip(rr, keep) if k]
    return out if len(out) >= 3 else rr
def put_area(kind, rr):
    if kind in ('parks', 'woods'): rr = simplify(rr, 2.5)
    xs = [p[0] for p in rr]; ys = [p[1] for p in rr]
    for ix in range(int(min(xs) // T), int(max(xs) // T) + 1):
        for iy in range(int(min(ys) // T), int(max(ys) // T) + 1):
            if (ix, iy) not in seoul: continue
            c = clip(rr, ix * T, iy * T, ix * T + T, iy * T + T)
            if len(c) >= 3: tiles[(ix, iy)][kind].append(c)
def height(t):
    ht, lv = t.get('height'), t.get('building:levels')
    try: return float(ht.split()[0].replace('m', '')) if ht else (float(lv) * 3.3 if lv else 0)
    except ValueError: return 0
class H(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.restr = []; s.n = 0; s.done = set()
    def node(s, n):
        t = n.tags
        if not t: return
        p = xy(n.location.lon, n.location.lat); k = tkey(*p)
        if k not in seoul: return
        tl = tiles[k]
        if t.get('highway') == 'traffic_signals': tl['sig'].append(n.id)
        if t.get('natural') == 'tree': tl['trees'].append(p)
        nm = t.get('name')
        if nm and (t.get('tourism') == 'artwork' or t.get('historic') in ('memorial', 'monument')): tl['monu'].append({'x': p[0], 'y': p[1], 'nm': nm})
        if nm and (t.get('amenity') or t.get('shop') or t.get('tourism') or t.get('railway') == 'station' or t.get('public_transport') == 'station'):
            kk = t.get('amenity') or t.get('shop') or t.get('tourism') or 'station'
            if kk in ('station', 'museum', 'attraction', 'hotel', 'hospital', 'townhall', 'police', 'cinema', 'theatre', 'bank', 'cafe', 'restaurant', 'convenience') or t.get('shop'):
                tl['pois'].append({'x': p[0], 'y': p[1], 'nm': nm, 'k': kk, 'sh': 1 if t.get('shop') else 0})
        if t.get('highway') == 'bus_stop' or (t.get('public_transport') == 'platform' and t.get('bus') == 'yes'): tl['stops'].append({'x': p[0], 'y': p[1], 'nm': t.get('name', '')})
        if t.get('railway') == 'subway_entrance': tl['exits'].append({'x': p[0], 'y': p[1], 'nm': t.get('name', ''), 'ref': t.get('ref', '')})
    def way(s, w):
        if w.id in wmem:
            try: wgeo[w.id] = [xy(n.lon, n.lat) for n in w.nodes]
            except osmium.InvalidLocationError: pass
        t = w.tags; h = t.get('highway')
        if h in LANES and t.get('area') != 'yes' and t.get('access') not in ('no', 'private'):
            try: pts = [(n.ref, xy(n.lon, n.lat)) for n in w.nodes]
            except osmium.InvalidLocationError: return
            if len(pts) < 2: return
            ln = t.get('lanes'); ln = int(ln) if ln and ln.isdigit() else LANES[h]
            one = 1 if t.get('oneway') in ('yes', '1') or (h.endswith('_link') and t.get('oneway') != 'no') or h == 'motorway' else -1 if t.get('oneway') == '-1' else 0
            if one == -1: pts = pts[::-1]; one = 1
            way = {'id': str(w.id), 'k': h, 'l': max(1, min(ln, 10)), 'o': one, 'n': [p[0] for p in pts], 'nm': t.get('name', ''), 'br': 1 if t.get('bridge') == 'yes' else 0, 'tn': 1 if t.get('tunnel') in ('yes', 'building_passage') or t.get('covered') == 'yes' else 0}
            ly = t.get('layer');
            if ly and ly.lstrip('-').isdigit() and ly != '0': way['ly'] = int(ly)
            # each tile gets only its own stretch of the way - the nodes in it and one either side, from index 'of' (the
            # region puts the stretches back together); whole in every tile, a long road filled two thirds of the map
            idx = collections.defaultdict(set)
            for i, (_, p) in enumerate(pts): idx[tkey(*p)].add(i)
            for i in range(1, len(pts)):   # the tiles between two nodes far apart (a long bridge)
                a, c = pts[i - 1][1], pts[i][1]; L = math.hypot(c[0] - a[0], c[1] - a[1])
                for j in range(1, int(L // 200) + 1): idx[tkey(a[0] + (c[0] - a[0]) * j * 200 / L, a[1] + (c[1] - a[1]) * j * 200 / L)].update((i - 1, i))
            for k, ii in idx.items():
                if k not in seoul: continue
                keep = sorted({j for i in ii for j in (i - 1, i, i + 1) if 0 <= j < len(pts)})
                tl = tiles[k]; nd = tl.setdefault('nodes', {}); run = [keep[0]]
                for j in keep[1:] + [None]:
                    if j is not None and j == run[-1] + 1: run.append(j); continue
                    part = dict(way); part['n'] = [pts[q][0] for q in run]; part['of'] = run[0]; tl['ways'].append(part)
                    for q in run: nd[pts[q][0]] = pts[q][1]
                    if j is not None: run = [j]
        rw = t.get('railway')
        if rw in ('rail', 'subway', 'light_rail', 'narrow_gauge', 'monorail') and t.get('tunnel') not in ('yes', 'building_passage') and not (t.get('layer', '0').lstrip('-').isdigit() and int(t.get('layer', '0')) < 0) and t.get('location') != 'underground':
            try: pts = [xy(n.lon, n.lat) for n in w.nodes]
            except osmium.InvalidLocationError: return
            if len(pts) > 1:   # whole, in every tile it touches, as the roads (the region cuts it)
                rr = {'id': w.id, 'k': rw, 'p': pts, 'br': 1 if t.get('bridge') in ('yes', 'viaduct') else 0, 'sv': t.get('service', '')}
                ks = {tkey(*p) for p in pts}
                for i in range(1, len(pts)):
                    a, c = pts[i - 1], pts[i]; L = math.hypot(c[0] - a[0], c[1] - a[1])
                    for j in range(1, int(L // 200) + 1): ks.add(tkey(a[0] + (c[0] - a[0]) * j * 200 / L, a[1] + (c[1] - a[1]) * j * 200 / L))
                for k in [k for k in ks if k in seoul]: tiles[k]['rails'].append(rr)
        if t.get('barrier') in ('wall', 'city_wall'):
            try: pts = [xy(n.lon, n.lat) for n in w.nodes]
            except osmium.InvalidLocationError: return
            if len(pts) > 1 and tkey(*pts[len(pts) // 2]) in seoul: tiles[tkey(*pts[len(pts) // 2])]['walls'].append(pts)
    def area(s, a):
        if not a.from_way(): s.done.add(a.orig_id())
        t = a.tags
        try: outers = [[xy(n.lon, n.lat) for n in o] for o in a.outer_rings()]
        except osmium.InvalidLocationError: return
        outers = [o[:-1] for o in outers if len(o) > 3]
        if not outers: return
        if ('building' in t or 'building:part' in t) and (t.get('location') == 'underground' or t.get('building') == 'underground' or re.search('지하(쇼핑|상가|도시|광장)', t.get('name', ''))
                or t.get('layer', '0').strip() in ('-2', '-3', '-4') or t.get('level', '0').strip().startswith('-')): return   # underground arcades (강남역지하쇼핑센터...) are not drawn on the street
        if 'building' in t or 'building:part' in t:
            part = 'building:part' in t and 'building' not in t
            for o in outers:
                mx = sum(p[0] for p in o) / len(o); my = sum(p[1] for p in o) / len(o); k = tkey(mx, my)
                if k not in seoul: continue
                bd = {'p': o, 'h': round(height(t), 1), 'k': t.get('building') or t.get('building:part'), 'nm': t.get('name', '')}
                if part: bd['part'] = 1
                mh = t.get('min_height')
                try:
                    if mh: bd['mh'] = round(float(mh.split()[0].replace('m', '')), 1)
                except ValueError: pass
                if 'historic' in t or t.get('building:architecture') or t.get('heritage'): bd['hi'] = 1
                for k2, k3 in (('roof:shape', 'rs'), ('roof:colour', 'rc'), ('building:colour', 'bc'), ('building:material', 'bm'), ('roof:height', 'rh')):
                    if t.get(k2): bd[k3] = t[k2]
                if t.get('building:levels'): bd['lv'] = t['building:levels']
                tiles[k]['blds'].append(bd)
            return
        if t.get('leisure') in ('park', 'garden', 'pitch') or t.get('landuse') in ('grass', 'park', 'forest', 'recreation_ground', 'meadow') or t.get('natural') in ('wood', 'scrub', 'grassland'):
            for o in outers: put_area('parks', o)
            if t.get('landuse') == 'forest' or t.get('natural') in ('wood', 'scrub'):
                for o in outers: put_area('woods', o)   # woods get trees (Namsan, Inwangsan, the parks' groves)
        elif t.get('natural') == 'water' or t.get('waterway') == 'riverbank' or t.get('landuse') in ('reservoir', 'basin'):
            for o in outers: put_whole('water', o)
            try:
                for o in a.outer_rings():
                    for inn in a.inner_rings(o):
                        r = [xy(n.lon, n.lat) for n in inn][:-1]
                        if len(r) > 2: put_whole('islands', r)
            except osmium.InvalidLocationError: pass
        elif (t.get('highway') == 'pedestrian' and t.get('area') == 'yes') or t.get('place') == 'square' or t.get('area:highway') == 'pedestrian':
            for o in outers: put_area('plazas', o)
    def relation(s, r):
        t = r.tags
        if t.get('type') == 'restriction' and t.get('restriction'):
            mem = {m.role: (m.type, m.ref) for m in r.members}
            if 'from' in mem and 'to' in mem and 'via' in mem and mem['via'][0] == 'n': s.restr.append({'t': t['restriction'], 'f': str(mem['from'][1]), 'v': mem['via'][1], 'to': str(mem['to'][1])})
h = H(); h.apply_file(src, locations=True, idx='flex_mem')
def chain(ways):
    segs = [list(w) for w in ways if w and len(w) > 1]; out = []
    while segs:
        ring = segs.pop(0)
        while True:
            if ring[0] == ring[-1] and len(ring) > 3: break
            for i, sg in enumerate(segs):
                if sg[0] == ring[-1]: ring += sg[1:]; segs.pop(i); break
                if sg[-1] == ring[-1]: ring += sg[::-1][1:]; segs.pop(i); break
                if sg[-1] == ring[0]: ring = sg[:-1] + ring; segs.pop(i); break
                if sg[0] == ring[0]: ring = sg[::-1][:-1] + ring; segs.pop(i); break
            else: break
        if len(ring) > 3: out.append(ring)
    # open chains (a river's two banks, cut where the extract ends): each joined end to end with the open chain whose
    # start is nearest its end, until they make rings - not each closed on itself, which would lay water over the land
    # inside a bend
    closed = [r[:-1] for r in out if r[0] == r[-1]]; opn = [r for r in out if r[0] != r[-1]]
    while opn:
        r = opn.pop(0)
        while opn:
            e = r[-1]; best = None
            for i, c in enumerate(opn):
                for rev in (False, True):
                    st = c[-1] if rev else c[0]; d = math.hypot(st[0] - e[0], st[1] - e[1])
                    if best is None or d < best[0]: best = (d, i, rev)
            if best[0] > math.hypot(r[0][0] - e[0], r[0][1] - e[1]): break   # its own start is nearer: close it
            c = opn.pop(best[1]); r = r + (c[::-1] if best[2] else c)
        closed.append(r)
    return closed
nw = 0
for rid, mem in wr.rel.items():
    if rid in h.done: continue
    for o in chain([wgeo.get(ref) for ref, role in mem if role in ('outer', '')]): put_whole('water', o); nw += 1
    for o in chain([wgeo.get(ref) for ref, role in mem if role == 'inner']): put_whole('islands', o)
print('water rings joined by hand', nw, flush=True)
# restrictions go to the tile(s) holding their via node
for k, tl in tiles.items():
    nd = tl.get('nodes', {})
    if nd: tl['restr'] = [r for r in h.restr if r['v'] in nd]
os.makedirs(outdir, exist_ok=True); tot = 0; index = []
for (ix, iy), tl in sorted(tiles.items()):
    d = dict(tl); d['nodes'] = {str(k): v for k, v in tl.get('nodes', {}).items()}
    for kk in ('ways',):
        seen = set(); d[kk] = [w for w in d.get(kk, []) if not ((w['id'], w.get('of')) in seen or seen.add((w['id'], w.get('of'))))]
    txt = json.dumps(d, ensure_ascii=False, separators=(',', ':')); tot += len(txt.encode())
    open(os.path.join(outdir, '%d_%d.json' % (ix, iy)), 'w', encoding='utf-8').write(txt); index.append([ix, iy, len(d.get('blds', [])), len(d.get('ways', []))])
os.makedirs(os.path.join(outdir, 'w'), exist_ok=True)
for i, rr in BIG.items():
    txt = json.dumps(rr, separators=(',', ':')); tot += len(txt); open(os.path.join(outdir, 'w', '%d.json' % i), 'w').write(txt)
json.dump({'W': W, 'S': S, 'E': E, 'N': N, 'kx': kx, 'ky': ky, 'T': T, 'nx': NX, 'ny': NY, 'tiles': index, 'boundary': bring[::max(1, len(bring) // 600)],
           'areas': [{'id': rid, 'lv': b.lv.get(rid, 0), 'nm': re.sub(r'(특별자치시|특별자치도|특별시|광역시|시|군)$', '', b.names.get(rid, '')) if b.lv.get(rid, 0) >= 5 else b.names.get(rid, ''), 'rings': [[xy(*p) for p in r][::max(1, len(r) // 400)] for r in b.rings[rid] if len(r) > 3]} for rid in sorted(b.rings, key=lambda r: (b.lv.get(r, 0), r))],   # each city's outline (a point in 400): the name on screen, and the fare's city limits
           'credit': '© OpenStreetMap contributors (ODbL)'}, open(os.path.join(outdir, 'index.json'), 'w'), separators=(',', ':'))
print('tiles', len(tiles), 'MB', round(tot / 1e6, 1))
