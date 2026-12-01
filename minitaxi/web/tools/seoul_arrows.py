#!/usr/bin/env python3
"""Seoul's road arrows (서울 열린데이터광장 OA-15536 '방향표시', table A055_P, 공공누리 제1유형: 출처표시) -> the arrows inside an
OSM box, as JSON for the real-roads mode: [{x, y, k, drn}] in the same metres as osm2game.py (x east, y south from the
box's north-west corner).

    python3 -I minitaxi/web/tools/seoul_arrows.py A055_P.shp A055_P.dbf.dbf area.osm out.json

The shapefile is in EPSG:5186 (Korea 2000 / Central Belt 2010: transverse Mercator on GRS80, origin 38N 127E, false
easting 200 km, northing 600 km); it is turned back into latitude and longitude here (Snyder's inverse series).
"""
import sys, struct, json, math, xml.etree.ElementTree as ET
shp, dbf, osm, out = sys.argv[1:5]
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
# points from the .shp (shape type 1, point)
d = open(shp, 'rb').read(); pts = []; i = 100
while i < len(d):
    n, ln = struct.unpack('>ii', d[i:i + 8]); st = struct.unpack('<i', d[i + 8:i + 12])[0]
    pts.append(struct.unpack('<dd', d[i + 12:i + 28]) if st == 1 else None); i += 8 + ln * 2
# records from the .dbf
b = open(dbf, 'rb').read(); nrec, hlen, rlen = struct.unpack('<IHH', b[4:12]); fields = []; o = 32
while b[o] != 0x0D: name = b[o:o + 11].split(b'\0')[0].decode(); fields.append((name, b[o + 16])); o += 32
def rec(r):
    s = hlen + r * rlen + 1; out = {}
    for name, w in fields: out[name] = b[s:s + w].decode('cp949', 'replace').strip(); s += w
    return out
root = ET.parse(osm).getroot(); bb = root.find('bounds'); S, W, N, E = (float(bb.get(k)) for k in ('minlat', 'minlon', 'maxlat', 'maxlon'))
kx = 111320 * math.cos(math.radians((S + N) / 2)); ky = 110540; res = []
for r in range(nrec):
    p = pts[r]
    if not p: continue
    lat, lon = inv(p[0], p[1])
    if not (S <= lat <= N and W <= lon <= E): continue
    q = rec(r)
    if q.get('VIEW_CDE') == '001' or q.get('EVE_CDE') in ('002', '003'): continue   # hidden, or on a flyover / underground
    res.append({'x': round((lon - W) * kx, 1), 'y': round((N - lat) * ky, 1), 'k': q.get('A055_KND_C') or q.get('A055_KND_CDE'), 'drn': int(q['DRN']) if q.get('DRN', '').isdigit() else None, 'len': int(q['LENX']) if q.get('LENX', '').isdigit() else 5})
json.dump(res, open(out, 'w'), separators=(',', ':'))
import collections; print('arrows in box', len(res), collections.Counter(x['k'] for x in res).most_common())
