#!/usr/bin/env python3
"""The buildings OpenStreetMap is missing, from Seoul's own register: 서울시 건물 태양에너지 등급도(2018년) (OA-15944,
서울 열린데이터광장, 공공누리 제1유형 출처표시) lists every building in Seoul (1,029,872 rows) with its floors, its footprint
area and a point inside it, in EPSG:5179 (Korea 2000 / Unified CS). OSM maps some quarters building by building and
others hardly at all (in Sindang-dong's alleys 50 buildings where the register has about 500). Each register building
whose point is not inside an OSM building is written into the tile it falls in as 'gb': [x, y, area m2, floors], in the
tiles' metres; the game raises it as a block of that area and height, turned square to its nearest road.

    python3 -I minitaxi/web/tools/seoul_fill.py <the OA-15944 zip> <tiles dir>
"""
import sys, os, io, csv, json, math, zipfile
zpath, tdir = sys.argv[1:3]
a = 6378137.0; fl = 1 / 298.257222101; e2 = fl * (2 - fl); ep2 = e2 / (1 - e2); k0 = .9996; lat0 = math.radians(38); lon0 = math.radians(127.5); FE, FN = 1e6, 2e6
def M(p): return a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * p) - (35 * e2 ** 3 / 3072) * math.sin(6 * p))
M0 = M(lat0)
def inv(x, y):   # EPSG:5179 (transverse Mercator, GRS80) to latitude and longitude
    m = M0 + (y - FN) / k0; mu = m / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256)); e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu) + (151 * e1 ** 3 / 96) * math.sin(6 * mu)
    C1 = ep2 * math.cos(p1) ** 2; T1 = math.tan(p1) ** 2; N1 = a / math.sqrt(1 - e2 * math.sin(p1) ** 2); R1 = a * (1 - e2) / (1 - e2 * math.sin(p1) ** 2) ** 1.5; D = (x - FE) / (N1 * k0)
    lat = p1 - (N1 * math.tan(p1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24)
    lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / math.cos(p1)
    return math.degrees(lat), math.degrees(lon)
ix = json.load(open(os.path.join(tdir, 'index.json'))); W, N, KX, KY, T = ix['W'], ix['N'], ix['kx'], ix['ky'], ix['T']
have = {(t[0], t[1]) for t in ix['tiles']}
# the register's points, by tile
pts = {}
z = zipfile.ZipFile(zpath); f = io.TextIOWrapper(z.open(z.infolist()[0]), encoding='cp949', errors='replace'); r = csv.reader(f, delimiter=';'); next(r)
n = 0
for row in r:
    try: x5, y5, floors, area = float(row[23]), float(row[24]), int(float(row[2] or 0)), float(row[4] or 0)
    except ValueError: continue
    if area < 12: continue   # a shed, a kiosk
    la, lo = inv(x5, y5); X = (lo - W) * KX; Y = (N - la) * KY; k = (int(X // T), int(Y // T))
    if k not in have: continue
    pts.setdefault(k, []).append((X, Y, area, max(1, floors))); n += 1
print('register buildings in the tiles', n)
# OSM's footprints of a tile and its neighbours, on a 20 m grid, and the register's points not inside one
def inside(x, y, P):
    o = False; j = len(P) - 1
    for i in range(len(P)):
        a1, b1 = P[i], P[j]
        if (a1[1] > y) != (b1[1] > y) and x < (b1[0] - a1[0]) * (y - a1[1]) / (b1[1] - a1[1]) + a1[0]: o = not o
        j = i
    return o
cache = {}
def blds(k):
    if k not in cache:
        fn = os.path.join(tdir, '%d_%d.json' % k); cache[k] = json.load(open(fn, encoding='utf-8')).get('blds', []) if os.path.exists(fn) else []
    return cache[k]
added = 0
for k, P in sorted(pts.items()):
    G = {}
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for b in blds((k[0] + dx, k[1] + dy)):
                p = b['p']; xs = [q[0] for q in p]; ys = [q[1] for q in p]
                for gx in range(int(min(xs) // 20), int(max(xs) // 20) + 1):
                    for gy in range(int(min(ys) // 20), int(max(ys) // 20) + 1): G.setdefault((gx, gy), []).append(p)
    out = []
    for X, Y, area, fl2 in P:
        if any(inside(X, Y, p) for p in G.get((int(X // 20), int(Y // 20)), [])): continue
        out.append([round(X, 1), round(Y, 1), round(area), fl2])
    fn = os.path.join(tdir, '%d_%d.json' % k); d = json.load(open(fn, encoding='utf-8')); d['gb'] = out; added += len(out)
    open(fn, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    cache.pop(k, None)
print('added', added)
