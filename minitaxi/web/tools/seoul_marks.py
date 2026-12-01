#!/usr/bin/env python3
"""Seoul's road arrows (OA-15536, A055_P, 2026) and painted lines (OA-15537, A058_L, 2021) - 서울 열린데이터광장, 공공누리
제1유형 (출처표시) - added to the Seoul tiles seoul_tiles.py wrote, in the same metres: each tile gets 'arrows' [{x, y, k,
drn, len}] and 'lines' [{i, k, k2, y, p}] (a line crossing tiles is in each, with the same i). The shapefiles are in
EPSG:5186 (Korea 2000 / Central Belt 2010), turned back into latitude and longitude as in seoul_arrows.py.

    python3 -I minitaxi/web/tools/seoul_marks.py A055_P.shp A055_P.dbf A058_L.shp A058_L.dbf minitaxi/src/main/assets/seoul
"""
import sys, struct, json, math, os
ash, adb, lsh, ldb, tdir = sys.argv[1:6]
a = 6378137.0; f = 1 / 298.257222101; e2 = f * (2 - f); ep2 = e2 / (1 - e2); k0 = 1.0; lat0 = math.radians(38); lon0 = math.radians(127); FE, FN = 200000.0, 600000.0
def M(phi): return a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * phi) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * phi) - (35 * e2 ** 3 / 3072) * math.sin(6 * phi))
M0 = M(lat0)
def inv(x, y):
    m = M0 + (y - FN) / k0; mu = m / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256)); e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu) + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu)
    C1 = ep2 * math.cos(p1) ** 2; T1 = math.tan(p1) ** 2; N1 = a / math.sqrt(1 - e2 * math.sin(p1) ** 2); R1 = a * (1 - e2) / (1 - e2 * math.sin(p1) ** 2) ** 1.5; D = (x - FE) / (N1 * k0)
    lat = p1 - (N1 * math.tan(p1) / R1) * (D ** 2 / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6 / 720)
    lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5 / 120) / math.cos(p1)
    return math.degrees(lat), math.degrees(lon)
idx = json.load(open(os.path.join(tdir, 'index.json'))); W, N, KX, KY, T = idx['W'], idx['N'], idx['kx'], idx['ky'], idx['T']
have = {(t[0], t[1]) for t in idx['tiles']}
def xy(lon, lat): return [round((lon - W) * KX, 1), round((N - lat) * KY, 1)]
def shp(path, kind):
    d = open(path, 'rb').read(); out = []; i = 100
    while i < len(d):
        n, ln = struct.unpack('>ii', d[i:i + 8]); st = struct.unpack('<i', d[i + 8:i + 12])[0]; o = i + 12
        if st == 1 and kind == 1: out.append(struct.unpack('<dd', d[o:o + 16]))
        elif st == 3 and kind == 3:
            np_, nq = struct.unpack('<ii', d[o + 32:o + 40]); parts = list(struct.unpack('<%di' % np_, d[o + 40:o + 40 + 4 * np_])) + [nq]; po = o + 40 + 4 * np_
            q2 = [struct.unpack('<dd', d[po + 16 * k:po + 16 * k + 16]) for k in range(nq)]; out.append([q2[parts[k]:parts[k + 1]] for k in range(np_)])
        else: out.append(None)
        i += 8 + ln * 2
    return out
def dbf(path):
    b = open(path, 'rb').read(); nrec, hlen, rlen = struct.unpack('<IHH', b[4:12]); fields = []; o = 32
    while b[o] != 0x0D: fields.append((b[o:o + 11].split(b'\0')[0].decode(), b[o + 16])); o += 32
    def rec(r):
        s = hlen + r * rlen + 1; out = {}
        for name, w in fields: out[name] = b[s:s + w].decode('cp949', 'replace').strip(); s += w
        return out
    return nrec, rec
tiles = {}
def tile(k):
    if k not in tiles: tiles[k] = {'arrows': [], 'lines': []}
    return tiles[k]
pts = shp(ash, 1); n, rec = dbf(adb); na = 0
for r in range(n):
    p = pts[r] if r < len(pts) else None
    if not p: continue
    q = rec(r)
    if q.get('VIEW_CDE') == '001' or q.get('EVE_CDE') in ('002', '003'): continue
    lat, lon = inv(p[0], p[1]); x, y = xy(lon, lat); k = (int(x // T), int(y // T))
    if k not in have: continue
    tile(k)['arrows'].append({'x': x, 'y': y, 'k': q.get('A055_KND_C') or q.get('A055_KND_CDE'), 'drn': int(q['DRN']) if q.get('DRN', '').isdigit() else None, 'len': int(q['LENX']) if q.get('LENX', '').isdigit() else 5}); na += 1
KEEP = {'001', '002', '003', '004', '005', '006', '007', '008', '009', '010', '012', '014', '017'}
ls = shp(lsh, 3); n, rec = dbf(ldb); nl = 0
for r in range(n):
    L = ls[r] if r < len(ls) else None
    if not L: continue
    q = rec(r)
    if q.get('STAT_CDE') not in ('001', '') or q.get('EVE_CDE') in ('002', '003') or q.get('A058_KND_C') not in KEEP: continue
    for part in L:
        P = []
        for x0, y0 in part: lat, lon = inv(x0, y0); P.append(xy(lon, lat))
        keys = {(int(p[0] // T), int(p[1] // T)) for p in P} & have
        if not keys: continue
        rr = {'i': nl, 'k': q.get('A058_KND_C'), 'k2': q.get('A058_KND2_'), 'y': (q.get('ESB_YMD') or q.get('CAE_YMD') or '')[:4], 'p': P}; nl += 1
        for k in keys: tile(k)['lines'].append(rr)
for (ix, iy), add in tiles.items():
    fn = os.path.join(tdir, '%d_%d.json' % (ix, iy)); d = json.load(open(fn, encoding='utf-8')); d.update(add)
    open(fn, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
print('arrows', na, 'lines', nl, 'tiles', len(tiles))
