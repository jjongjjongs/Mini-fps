#!/usr/bin/env python3
"""South Korea's main roads (motorway to tertiary and their links) as one network for the drive mode: the whole map to look
at, and the way across the country to find. Ways are split where they meet (and at their ends) into edges; each edge's
line is thinned (Douglas-Peucker, 12 m) and kept in the tiles' metres (seoul_tiles.py's frame). Written as JSON:
  {k: [class names], n: [x0, y0, x1, y1, ...] (int metres, the junctions), e: [[a, b, class, oneway, length m, [x, y, ...]], ...]}
class: 0 motorway, 1 trunk, 2 primary, 3 secondary, 4 tertiary (a link takes its road's class); oneway 1 = only a -> b.

    python3 -I minitaxi/web/tools/korea_net.py south_korea.pbf minitaxi/web/seoul/index.json out.json
"""
import sys, json, math, osmium, collections
src, frame, out = sys.argv[1:4]
fr = json.load(open(frame)); W, N, kx, ky = fr['W'], fr['N'], fr['kx'], fr['ky']
CL = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4}
def cls(h): return CL.get(h[:-5] if h.endswith('_link') else h)
ways = []; use = collections.Counter()
for w in osmium.FileProcessor(src, osmium.osm.WAY).with_filter(osmium.filter.KeyFilter('highway')):
    c = cls(w.tags.get('highway', ''))
    if c is None or len(w.nodes) < 2 or w.tags.get('area') == 'yes': continue
    ns = [n.ref for n in w.nodes]; ow = w.tags.get('oneway') in ('yes', '1', 'true') or (c == 0 and w.tags.get('oneway') != 'no') or w.tags.get('junction') == 'roundabout'
    if w.tags.get('oneway') == '-1': ns.reverse(); ow = True
    ways.append((ns, c, 1 if ow else 0))
    for i, r in enumerate(ns): use[r] += 2 if i in (0, len(ns) - 1) else 1
need = set(use)
loc = {}
for n in osmium.FileProcessor(src, osmium.osm.NODE).with_filter(osmium.filter.IdFilter(need)):
    loc[n.id] = (round((n.location.lon - W) * kx, 1), round((N - n.location.lat) * ky, 1))
def simp(p, tol=12.0):
    if len(p) < 3: return p
    keep = [False] * len(p); keep[0] = keep[-1] = True; st = [(0, len(p) - 1)]
    while st:
        i, j = st.pop(); a, b = p[i], p[j]; dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1e-9; best, bi = 0, -1
        for k in range(i + 1, j):
            d = abs((p[k][0] - a[0]) * dy - (p[k][1] - a[1]) * dx) / L
            if d > best: best, bi = d, k
        if best > tol: keep[bi] = True; st += [(i, bi), (bi, j)]
    return [q for q, k in zip(p, keep) if k]
nid = {}; nodes = []; edges = []
def node(r):
    if r not in nid: nid[r] = len(nodes); nodes.append(loc[r])
    return nid[r]
for ns, c, ow in ways:
    ns = [r for r in ns if r in loc]
    if len(ns) < 2: continue
    start = 0
    for i in range(1, len(ns)):
        if i == len(ns) - 1 or use[ns[i]] > 1:
            pts = [loc[r] for r in ns[start:i + 1]]; L = sum(math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) for k in range(1, len(pts)))
            if L > 0.5:
                mid = simp(pts)[1:-1]; edges.append([node(ns[start]), node(ns[i]), c, ow, round(L), [round(v) for q in mid for v in q]])
            start = i
json.dump({'k': ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], 'n': [round(v) for q in nodes for v in q], 'e': edges}, open(out, 'w'), separators=(',', ':'))
import os; print('ways', len(ways), 'nodes', len(nodes), 'edges', len(edges), 'MB', round(os.path.getsize(out) / 1e6, 1))
