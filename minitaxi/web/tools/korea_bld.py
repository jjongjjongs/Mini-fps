#!/usr/bin/env python3
"""The buildings OpenStreetMap is missing outside Seoul, from the national building map: GIS건물통합정보 (AL_D010,
국토교통부 공간정보 오픈플랫폼 V-WORLD, 2026-11-09, a zip of shapefiles per province, EPSG:5186). Every building in the
country with its own outline, and (where it is joined to the building register) its use, height and floors above ground.
Its fields are named A0..A28 in the order of the data's spec (V-WORLD 'GIS건물통합정보' 컬럼정의):
  A9 건축물용도명  A12 건축물면적(m2)  A16 높이(m)  A26 지상층수
Each building whose middle is not inside an OSM building, and that has no OSM building's middle inside it, is written
into the tile its middle falls in as 'gp': [floors, use, x0, y0, dx1, dy1, ...] - the outline in half metres, the first
corner in the map's metres (as the tiles' 'p') and the rest as steps (the tiles are gzipped, and small steps pack well). floors is 0
where the register has none (the game then guesses from the use and footprint as it does for OSM's), use a letter:
  h 단독주택  a 공동주택  r 근린생활·판매  o 업무  s 교육연구  i 공장  w 창고  c 종교  f 동식물(축사·온실)  y 그 밖
Seoul's tiles are left alone (seoul_fill.py fills them from Seoul's own register) unless --seoul is given: then only
they are done, the register's boxes taken out.

    python3 -I minitaxi/web/tools/korea_bld.py <tiles dir> <AL_D010_xx.zip> ...
"""
import sys, os, io, json, math, struct, zipfile, collections
SEOUL = '--seoul' in sys.argv; args = [a for a in sys.argv[1:] if a != '--seoul']; tdir, zips = args[0], args[1:]   # --seoul: only Seoul's tiles, the register's boxes ('gb') replaced by the outlines
# EPSG:5186 (Korea 2000 / Central Belt 2010): transverse Mercator, GRS80, lat0 38, lon0 127, k0 1, FE 200000, FN 600000
a = 6378137.0; fl = 1 / 298.257222101; e2 = fl * (2 - fl); ep2 = e2 / (1 - e2); k0 = 1.0; lat0 = math.radians(38); lon0 = math.radians(127); FE, FN = 2e5, 6e5
def M(p): return a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * p) - (35 * e2 ** 3 / 3072) * math.sin(6 * p))
M0 = M(lat0); e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2)); mu0 = a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256)
def inv(x, y):
    mu = (M0 + (y - FN) / k0) / mu0
    p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu) + (151 * e1 ** 3 / 96) * math.sin(6 * mu)
    s, c = math.sin(p1), math.cos(p1); C1 = ep2 * c * c; T1 = (s / c) ** 2; N1 = a / math.sqrt(1 - e2 * s * s); R1 = a * (1 - e2) / (1 - e2 * s * s) ** 1.5; D = (x - FE) / (N1 * k0)
    lat = p1 - (N1 * s / c / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24)
    lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / c
    return math.degrees(lat), math.degrees(lon)
ix = json.load(open(os.path.join(tdir, 'index.json'))); W, N, KX, KY, T = ix['W'], ix['N'], ix['kx'], ix['ky'], ix['T']
# the frame is linear in lon/lat over a few km: fit the TM -> tile metres map once per 2 km so the 10 million corners cost little
cache = {}
def to_xy(x, y):
    k = (int(x // 2000), int(y // 2000))
    if k not in cache:
        x0, y0 = k[0] * 2000, k[1] * 2000; P = []
        for dx, dy in ((0, 0), (2000, 0), (0, 2000)):
            la, lo = inv(x0 + dx, y0 + dy); P.append(((lo - W) * KX, (N - la) * KY))
        cache[k] = (x0, y0, P[0], ((P[1][0] - P[0][0]) / 2000, (P[1][1] - P[0][1]) / 2000), ((P[2][0] - P[0][0]) / 2000, (P[2][1] - P[0][1]) / 2000))
    x0, y0, o, u, v = cache[k]; dx, dy = x - x0, y - y0
    return o[0] + u[0] * dx + v[0] * dy, o[1] + u[1] * dx + v[1] * dy
USE = (('단독주택', 'h'), ('공동주택', 'a'), ('근린생활', 'r'), ('판매', 'r'), ('업무', 'o'), ('교육연구', 's'), ('공장', 'i'), ('창고', 'w'), ('종교', 'c'), ('동물', 'f'), ('식물', 'f'))
def use(s):
    for k, v in USE:
        if k in s: return v
    return 'y'
def simplify(P, tol):   # Douglas-Peucker on a closed ring (the first corner kept)
    if len(P) < 5: return P
    keep = [False] * len(P); keep[0] = True; far = max(range(len(P)), key=lambda i: (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2); keep[far] = True
    st = [(0, far), (far, len(P))]
    while st:
        i, j = st.pop(); A = P[i]; B = P[j % len(P)]; dx, dy = B[0] - A[0], B[1] - A[1]; L = math.hypot(dx, dy) or 1e-9; bd, bk = -1, -1
        for k in range(i + 1, j):
            d = abs((P[k][0] - A[0]) * dy - (P[k][1] - A[1]) * dx) / L
            if d > bd: bd, bk = d, k
        if bd > tol: keep[bk] = True; st += [(i, bk), (bk, j)]
    return [p for p, kk in zip(P, keep) if kk]
def records(zpath):
    """(outer ring in TM metres, use, height m, floors, area m2) for each building of each shapefile in the zip"""
    z = zipfile.ZipFile(zpath)
    for nm in sorted(n for n in z.namelist() if n.endswith('.shp')):
        shp = io.BufferedReader(z.open(nm), 1 << 20); dbf = io.BufferedReader(z.open(nm[:-4] + '.dbf'), 1 << 20)
        h = dbf.read(32); n, hl, rl = struct.unpack('<IHH', h[4:12]); h += dbf.read(hl - 32); flds = []; off = 1
        for i in range(32, hl - 1, 32):
            d = h[i:i + 32]
            if d[0] == 0x0d: break
            flds.append((d[:11].split(b'\0')[0].decode(), off, d[16])); off += d[16]
        F = {f[0]: (f[1], f[1] + f[2]) for f in flds}; assert off == rl, (off, rl)
        shp.read(100)
        for _ in range(n):
            r = dbf.read(rl); rh = shp.read(8); clen = struct.unpack('>i', rh[4:8])[0] * 2; c = shp.read(clen)
            if r[0] == 0x2a or struct.unpack('<i', c[:4])[0] != 5: continue   # deleted, or not a polygon
            npart, npt = struct.unpack('<ii', c[36:44]); parts = struct.unpack('<%di' % npart, c[44:44 + 4 * npart]) + (npt,)
            xy = struct.unpack('<%dd' % (2 * npt), c[44 + 4 * npart:44 + 4 * npart + 16 * npt])
            ring = [(xy[2 * i], xy[2 * i + 1]) for i in range(parts[0], parts[1])]   # the outer ring (a courtyard's hole is not drawn)
            g = lambda k: r[F[k][0]:F[k][1]].decode('euc-kr', 'replace').strip('\0 ')
            try: hgt = float(g('A16') or 0); flo = int(float(g('A26') or 0)); ar = float(g('A12') or 0)
            except ValueError: hgt, flo, ar = 0, 0, 0
            yield ring, use(g('A9')), hgt, flo, ar
def inside(x, y, P):
    o = False; j = len(P) - 1
    for i in range(len(P)):
        a1, b1 = P[i], P[j]
        if (a1[1] > y) != (b1[1] > y) and x < (b1[0] - a1[0]) * (y - a1[1]) / (b1[1] - a1[1]) + a1[0]: o = not o
        j = i
    return o
have = {tuple(t[:2]) for t in ix['tiles']}
got = collections.defaultdict(list); st = collections.Counter()
for zp in zips:
    for ring, u, hgt, flo, ar in records(zp):
        st['all'] += 1
        P = [to_xy(x, y) for x, y in ring]
        if len(P) > 1 and P[0] == P[-1]: P = P[:-1]
        if len(P) < 3: continue
        A = abs(sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P)))) / 2
        if A < 15: st['tiny'] += 1; continue   # a shed, a kiosk, a greenhouse's porch
        mx = sum(p[0] for p in P) / len(P); my = sum(p[1] for p in P) / len(P); k = (int(mx // T), int(my // T))
        if k not in have: st['outside'] += 1; continue
        if not flo and hgt > 0: flo = max(1, round(hgt / 3.3))
        st['floors' if flo else 'nofloors'] += 1
        got[k].append((simplify(P, .3), min(flo, 99), u, mx, my))
    print(zp, dict(st), flush=True)
added = 0; dup = 0; sizes = 0
for k, L in sorted(got.items()):
    fn = os.path.join(tdir, '%d_%d.json' % k); d = json.load(open(fn, encoding='utf-8'))
    if bool(d.get('gb')) != SEOUL: continue   # Seoul is filled from its own register, unless --seoul
    if SEOUL: d.pop('gb')
    G = {}
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            f2 = os.path.join(tdir, '%d_%d.json' % (k[0] + dx, k[1] + dy))
            if not os.path.exists(f2): continue
            for b in (d if (dx, dy) == (0, 0) else json.load(open(f2, encoding='utf-8'))).get('blds', []):
                p = b['p']; xs = [q[0] for q in p]; ys = [q[1] for q in p]; c = (sum(xs) / len(xs), sum(ys) / len(ys))
                for gx in range(int(min(xs) // 20), int(max(xs) // 20) + 1):
                    for gy in range(int(min(ys) // 20), int(max(ys) // 20) + 1): G.setdefault((gx, gy), []).append((p, c))
    out = []
    for P, flo, u, mx, my in L:
        xs = [q[0] for q in P]; ys = [q[1] for q in P]; near = []
        for gx in range(int(min(xs) // 20), int(max(xs) // 20) + 1):
            for gy in range(int(min(ys) // 20), int(max(ys) // 20) + 1): near += G.get((gx, gy), [])
        if any(inside(mx, my, p) or inside(c[0], c[1], P) for p, c in near): dup += 1; continue
        q = [round(v * 2) for p in P for v in p]; e = [flo, u, q[0], q[1]]
        for i in range(2, len(q)): e.append(q[i] - q[i - 2])
        out.append(e)
    d['gp'] = out; added += len(out)
    txt = json.dumps(d, ensure_ascii=False, separators=(',', ':')); sizes += len(txt)
    open(fn, 'w', encoding='utf-8').write(txt)
print('added', added, 'already in OSM', dup, 'tiles', len(got), dict(st))
