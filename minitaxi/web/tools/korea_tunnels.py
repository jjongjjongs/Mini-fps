#!/usr/bin/env python3
"""Every road tunnel and underpass in the country, with its real size, for the game to match to the map's tunnel roads.

Source: 국토교통부_전국도로터널정보표준데이터 (data.go.kr 15081955, from 교량 및 터널 현황정보시스템; 3,840 tunnels and
지하차도 as of 2025-12-31): each one's name, kind (도로터널 / 지하차도), direction (양방향 / 상행 / 하행: one bore for both
ways, or one of a pair), the latitude and longitude of its two ends, and its length, width (터널폭), footway width,
height (터널높이) and lanes.

Out: tunnels.json, a list of [name, kind (0 a tunnel, 1 an underpass), x0, y0, x1, y1 (the tiles' metres, as index.json
lays them out), length, width, footway, height, lanes, direction (0 both ways, 1 상행, 2 하행)]. A width or height the
table has missing or out of reason (0, or a height of hundreds of metres - typed in the wrong unit) is left 0: the game
then uses the usual size for its kind.

    python3 -I minitaxi/web/tools/korea_tunnels.py <전국도로터널정보표준데이터.csv> <tiles dir (index.json)> <out tunnels.json>
"""
import sys, os, csv, json
src, tdir, out = sys.argv[1:4]
ix = json.load(open(os.path.join(tdir, 'index.json'))); W, N, KX, KY = ix['W'], ix['N'], ix['kx'], ix['ky']
f = lambda s: float(s) if s and s.strip() else 0.0
rows = []
for r in csv.DictReader(open(src, encoding='utf-8-sig')):
    la0, lo0, la1, lo1 = f(r['터널시작점위도']), f(r['터널시작점경도']), f(r['터널종료점위도']), f(r['터널종료점경도'])
    if not (33 < la0 < 39 and 124 < lo0 < 132 and 33 < la1 < 39 and 124 < lo1 < 132): continue
    w, h, sw = f(r['터널폭']), f(r['터널높이']), f(r['터널보도폭'])
    if not 3 <= w <= 70: w = 0
    if not 3.5 <= h <= 15: h = 0
    if not 0 <= sw <= 6: sw = 0
    xy = lambda la, lo: (round((lo - W) * KX, 1), round((N - la) * KY, 1))
    a, b = xy(la0, lo0), xy(la1, lo1)
    rows.append([r['터널명'].strip(), 1 if r['터널종류'].strip() == '지하차도' else 0, a[0], a[1], b[0], b[1], f(r['터널연장']), w, sw, h,
                 int(f(r['차로수'])), {'양방향': 0, '상행': 1, '하행': 2}.get(r['도로노선방향'].strip(), 0)])
json.dump(rows, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'tunnels;', sum(1 for r in rows if r[1]), 'underpasses;', sum(1 for r in rows if not r[7]), 'no width;', sum(1 for r in rows if not r[9]), 'no height')
