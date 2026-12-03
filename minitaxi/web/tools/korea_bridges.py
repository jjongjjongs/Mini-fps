#!/usr/bin/env python3
"""Every road bridge in the country, with its real size and kind, for the game to match to the map's bridge roads.

Source: 국토교통부_전국교량표준데이터 (data.go.kr 15081953, from 교량 및 터널 현황정보시스템; 35,593 bridges as of
2025-12-31): each one's name, direction (01 상행 / 02 하행 / 03 양방향), the latitude and longitude of its two ends, its
length, width (교량폭), footway width, height (교량높이), lanes, whether its two ways are separate decks
(상하행선분리여부), its superstructure (상부구조형식: 라멘교, PSCI거더교, 강박스거더교, 아치교, 사장교, 현수교 ...)
and the height signed for traffic under it (하부통과제한높이).

Out: bridges.json, a list of [name, x0, y0, x1, y1 (the tiles' metres, as index.json lays them out), length, width,
footway, height, lanes, separate decks (0/1), kind (an index into KINDS), clearance under (0: none given), direction
(0 both ways, 1 상행, 2 하행)]. Values the table has missing or out of reason (0; a height of thousands of metres) are 0.

    python3 -I minitaxi/web/tools/korea_bridges.py <전국교량표준데이터.csv> <tiles dir (index.json)> <out bridges.json>
"""
import sys, os, csv, json
KINDS = ['기타', '라멘교', 'PSCI거더교', 'RC슬래브교', '강박스거더교', '프리플렉스거더교', 'PSC박스거더교', 'RCT거더교', 'PSC슬래브교',
         '강플레이트거더교', 'RC중공슬래브교', 'RC박스거더교', '강I거더교', '아치교', '사장교', 'PSC중공슬래브교', '엑스트라도즈드교', '트러스교', '현수교']
src, tdir, out = sys.argv[1:4]
ix = json.load(open(os.path.join(tdir, 'index.json'))); W, N, KX, KY = ix['W'], ix['N'], ix['kx'], ix['ky']
f = lambda s: float(s) if s and s.strip() else 0.0
rows = []
for r in csv.DictReader(open(src, encoding='utf-8-sig')):
    la0, lo0, la1, lo1 = f(r['교량시작점위도']), f(r['교량시작점경도']), f(r['교량종료점위도']), f(r['교량종료점경도'])
    if not (33 < la0 < 39 and 124 < lo0 < 132 and 33 < la1 < 39 and 124 < lo1 < 132): continue
    w, sw, h, cl = f(r['교량폭']), f(r['교량보도폭']), f(r['교량높이']), f(r['하부통과제한높이'])
    if not 2 <= w <= 80: w = 0
    if not 0 <= sw <= 10 or sw >= w: sw = 0
    if not 0 < h <= 120: h = 0
    if not 2 <= cl <= 10: cl = 0
    xy = lambda la, lo: (round((lo - W) * KX, 1), round((N - la) * KY, 1))
    a, b = xy(la0, lo0), xy(la1, lo1)
    k = r['상부구조형식'].strip()
    rows.append([r['교량명'].strip(), a[0], a[1], b[0], b[1], f(r['교량연장']), w, sw, h, int(f(r['차로수'])), 1 if r['상하행선분리여부'].strip() == 'Y' else 0,
                 KINDS.index(k) if k in KINDS else 0, cl, {'01': 1, '02': 2}.get(r['도로노선방향'].strip(), 0)])
json.dump(rows, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'bridges;', sum(1 for r in rows if not r[6]), 'no width;', sum(1 for r in rows if not r[8]), 'no height')
