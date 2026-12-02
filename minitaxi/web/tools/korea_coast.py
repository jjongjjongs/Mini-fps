#!/usr/bin/env python3
"""The coast of South Korea for the drive mode's map, from OpenStreetMap's natural=coastline ways (land on their left).
The ways are joined end to end into rings (and, where the extract cuts the coast off at its edge, open lines), put in
the tiles' metres (the frame of index.json) and simplified twice: 'lo' for the whole country (120 m), 'hi' for a closer
look (12 m), islands smaller than 0.02 km2 left out of 'lo'. Written as coast.json: {lo: [[closed, x0, y0, dx, dy, ...]],
hi: [...], wa: the big rivers and lakes}, whole metres (the mainland, cut off at the DMZ by the extract, is closed round the north), the rest of each line as steps.

    python3 -I minitaxi/web/tools/korea_coast.py <south_korea.pbf> <tiles dir (its index.json)> <out coast.json>
"""
import sys, json, math, collections
import osmium
pbf, tdir, out = sys.argv[1:4]
ix = json.load(open(tdir + '/index.json')); W, N, KX, KY = ix['W'], ix['N'], ix['kx'], ix['ky']
ways = []
class H(osmium.SimpleHandler):
    def way(s, w):
        if w.tags.get('natural') != 'coastline': return
        try: ways.append([(n.ref, n.lon, n.lat) for n in w.nodes])
        except osmium.InvalidLocationError: pass
H().apply_file(pbf, locations=True)
print('coastline ways', len(ways))
# join: a way's last node is the next one's first
start = collections.defaultdict(list)
for i, w in enumerate(ways): start[w[0][0]].append(i)
used = [False] * len(ways); lines = []
for i, w in enumerate(ways):
    if used[i]: continue
    used[i] = True; L = list(w)
    while True:   # forwards
        nxt = [j for j in start.get(L[-1][0], []) if not used[j]]
        if not nxt or L[-1][0] == L[0][0]: break
        j = nxt[0]; used[j] = True; L += ways[j][1:]
    if L[-1][0] != L[0][0]:   # backwards: the ways that end where this begins
        ends = collections.defaultdict(list)
        for k, w2 in enumerate(ways):
            if not used[k]: ends[w2[-1][0]].append(k)
        while True:
            prv = [j for j in ends.get(L[0][0], []) if not used[j]]
            if not prv: break
            j = prv[0]; used[j] = True; L = ways[j][:-1] + L
    lines.append(L)
def xy(lon, lat): return ((lon - W) * KX, (N - lat) * KY)
def simplify(P, tol):
    if len(P) < 3: return P
    keep = [False] * len(P); keep[0] = keep[-1] = True; st = [(0, len(P) - 1)]
    while st:
        i, j = st.pop(); A, B = P[i], P[j]; dx, dy = B[0] - A[0], B[1] - A[1]; L = math.hypot(dx, dy); bd, bk = -1, -1
        for k in range(i + 1, j):
            d = abs((P[k][0] - A[0]) * dy - (P[k][1] - A[1]) * dx) / L if L > 1e-9 else math.hypot(P[k][0] - A[0], P[k][1] - A[1])
            if d > bd: bd, bk = d, k
        if bd > tol: keep[bk] = True; st += [(i, bk), (bk, j)]
    return [p for p, k in zip(P, keep) if k]
def area(P): return abs(sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P)))) / 2
res = {'lo': [], 'hi': [], 'ga': []}; closed = 0
for L in lines:
    P = [xy(lon, lat) for _, lon, lat in L]; c = L[0][0] == L[-1][0]; closed += c
    if not c and len(P) > 1000:   # the mainland: the extract cuts its coast at the DMZ, so it is closed round the north (beyond the map)
        top = min(p[1] for p in P) - 30000; P = P + [(P[-1][0], top), (P[0][0], top)]; c = True
    A = area(P) if c else 1e12
    if not c: print('open line left open', len(P))
    for key, tol, minA in (('lo', 120, 2e4), ('hi', 12, 300), ('ga', 3, 100)):
        if A < minA: continue
        if c:   # a ring: split at its farthest point so the simplifier keeps both halves
            far = max(range(len(P)), key=lambda i: (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2)
            Q = simplify(P[:far + 1], tol)[:-1] + simplify(P[far:], tol)
        else: Q = simplify(P, tol)
        if len(Q) < (4 if c else 2): continue
        q = [round(v) for p in Q for v in p]; e = [1 if c else 0, q[0], q[1]]
        for i in range(2, len(q)): e.append(q[i] - q[i - 2])
        res[key].append(e)
# the big rivers and lakes (the tiles' w/<id>.json, seoul_tiles.py), simplified to 15 m, as rings in 'wa'
import os
res['wa'] = []
for fn in sorted(os.listdir(tdir + '/w')):
    P = [tuple(p) for p in json.load(open(tdir + '/w/' + fn))]
    if len(P) < 4 or area(P) < 2e5: continue   # under 0.2 km2: the close look draws it from the tiles
    far = max(range(len(P)), key=lambda i: (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2)
    Q = simplify(P[:far + 1], 15)[:-1] + simplify(P[far:], 15)
    q = [round(v) for p in Q for v in p]; e = [1, q[0], q[1]]
    for i in range(2, len(q)): e.append(q[i] - q[i - 2])
    res['wa'].append(e)
print('lines', len(lines), 'closed', closed, {k: (len(v), sum(len(e) for e in v) // 2) for k, v in res.items()})
# the beaches (natural=beach: 해수욕장, 모래·자갈 해변), simplified to 2 m, for the game's sand (region.js, real.js)
be = []
class BH(osmium.SimpleHandler):
    def area(s, a):
        if a.tags.get('natural') != 'beach': return
        try:
            for o in a.outer_rings():
                P = [xy(n.lon, n.lat) for n in o][:-1]
                if len(P) < 3 or area(P) < 200: continue
                far = max(range(len(P)), key=lambda i: (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2)
                Q = simplify(P[:far + 1], 2)[:-1] + simplify(P[far:], 2)
                q = [round(v) for p in Q for v in p]; e = [1, q[0], q[1]]
                for i in range(2, len(q)): e.append(q[i] - q[i - 2])
                be.append(e)
        except osmium.InvalidLocationError: pass
BH().apply_file(pbf, locations=True)
print('beaches', len(be))
ga = res.pop('ga'); json.dump(res, open(out, 'w'), separators=(',', ':'))
json.dump({'ga': ga, 'be': be}, open(out.replace('coast.json', 'coastg.json'), 'w'), separators=(',', ':'))   # 3 m, for the game's sea (region.js)
