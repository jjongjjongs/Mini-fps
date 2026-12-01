#!/usr/bin/env python3
"""OpenStreetMap XML (an export of /api/0.6/map) -> the compact JSON the real-roads mode reads.

    python3 -I minitaxi/web/tools/osm2game.py area.osm minitaxi/web/real/gwh.json

Coordinates become metres from the box's north-west corner: x east, y south (as on the screen). Kept: roads cars use
(with lanes, one-way and name), traffic signals, building footprints (with height or levels when tagged), parks,
water and named places. Map data (c) OpenStreetMap contributors, under the ODbL; the mode shows the credit on screen.
"""
import sys, json, math, xml.etree.ElementTree as ET
src, out = sys.argv[1], sys.argv[2]
root = ET.parse(src).getroot(); b = root.find('bounds')
S, W, N, E = float(b.get('minlat')), float(b.get('minlon')), float(b.get('maxlat')), float(b.get('maxlon'))
kx = 111320 * math.cos(math.radians((S + N) / 2)); ky = 110540
def xy(lat, lon): return (round((lon - W) * kx, 1), round((N - lat) * ky, 1))
nodes, sigs, pois, trees, monu, restrs, stops, exits = {}, set(), [], [], [], [], [], []
ways = []; wayrefs = {}; rels = []
for e in root:
    if e.tag == 'node':
        p = xy(float(e.get('lat')), float(e.get('lon'))); nodes[e.get('id')] = p
        tags = {t.get('k'): t.get('v') for t in e.findall('tag')}
        if tags.get('highway') == 'traffic_signals': sigs.add(e.get('id'))
        if tags.get('natural') == 'tree': trees.append(p)
        if tags.get('name') and (tags.get('tourism') == 'artwork' or tags.get('historic') in ('memorial', 'monument')): monu.append({'x': p[0], 'y': p[1], 'nm': tags['name']})
        if tags.get('name') and (tags.get('amenity') or tags.get('shop') or tags.get('tourism') or tags.get('railway') == 'station' or tags.get('public_transport') == 'station'):
            pois.append({'x': p[0], 'y': p[1], 'nm': tags['name'], 'k': tags.get('amenity') or tags.get('shop') or tags.get('tourism') or 'station', 'sh': 1 if tags.get('shop') else 0})
        if tags.get('highway') == 'bus_stop' or (tags.get('public_transport') == 'platform' and tags.get('bus') == 'yes'): stops.append({'x': p[0], 'y': p[1], 'nm': tags.get('name', '')})   # bus stops, for their shelters
        if tags.get('railway') == 'subway_entrance': exits.append({'x': p[0], 'y': p[1], 'nm': tags.get('name', ''), 'ref': tags.get('ref', '')})   # subway entrances
    elif e.tag == 'relation':
        rels.append(({t.get('k'): t.get('v') for t in e.findall('tag')}, [(m.get('ref'), m.get('role')) for m in e.findall('member') if m.get('type') == 'way']))
        rt = {t.get('k'): t.get('v') for t in e.findall('tag')}
        if rt.get('type') == 'restriction' and rt.get('restriction'):
            mem = {m.get('role'): (m.get('type'), m.get('ref')) for m in e.findall('member')}
            if 'from' in mem and 'to' in mem and 'via' in mem and mem['via'][0] == 'node': restrs.append({'t': rt['restriction'], 'f': mem['from'][1], 'v': mem['via'][1], 'to': mem['to'][1]})
    elif e.tag == 'way':
        wayrefs[e.get('id')] = [n.get('ref') for n in e.findall('nd')]
        ways.append(({t.get('k'): t.get('v') for t in e.findall('tag')}, [n.get('ref') for n in e.findall('nd')], e.get('id')))
LANES = {'motorway': 3, 'trunk': 3, 'primary': 4, 'secondary': 3, 'tertiary': 2, 'unclassified': 2, 'residential': 2, 'living_street': 1, 'service': 1,
         'motorway_link': 1, 'trunk_link': 1, 'primary_link': 1, 'secondary_link': 1, 'tertiary_link': 1}
roads, blds, parks, water, walls, plazas, islands = [], [], [], [], [], [], []
Wm, Hm = (E - W) * kx, (N - S) * ky
for tags, refs, wid in ways:
    refs = [r for r in refs if r in nodes]
    if len(refs) < 2: continue
    h = tags.get('highway')
    if h in LANES and tags.get('area') != 'yes' and tags.get('access') not in ('no', 'private'):
        ln = tags.get('lanes'); ln = int(ln) if ln and ln.isdigit() else LANES[h]
        one = 1 if tags.get('oneway') in ('yes', '1') or (h.endswith('_link') and tags.get('oneway') != 'no') or h == 'motorway' else -1 if tags.get('oneway') == '-1' else 0
        if one == -1: refs = refs[::-1]; one = 1
        # only the parts inside the box (the API returns whole ways, which run on far beyond it)
        inside = lambda r: -2 <= nodes[r][0] <= Wm + 2 and -2 <= nodes[r][1] <= Hm + 2; run = []
        for r in refs + [None]:
            if r is not None and inside(r): run.append(r); continue
            if len(run) > 1: roads.append({'id': wid, 'k': h, 'l': max(1, min(ln, 10)), 'o': one, 'n': run, 'nm': tags.get('name', ''), 'br': 1 if tags.get('bridge') == 'yes' else 0, 'tn': 1 if tags.get('tunnel') == 'yes' else 0})
            run = []
    elif 'building' in tags and refs[0] == refs[-1] and len(refs) > 3 and any(-5 <= nodes[r][0] <= Wm + 5 and -5 <= nodes[r][1] <= Hm + 5 for r in refs):
        ht, lv = tags.get('height'), tags.get('building:levels')
        try: hh = float(ht.split()[0].replace('m', '')) if ht else (float(lv) * 3.3 if lv else 0)
        except ValueError: hh = 0
        bd = {'p': [nodes[r] for r in refs[:-1]], 'h': round(hh, 1), 'k': tags.get('building'), 'nm': tags.get('name', '')}
        if 'historic' in tags or tags.get('building:architecture') or tags.get('heritage'): bd['hi'] = 1
        for k2, k3 in (('roof:shape', 'rs'), ('roof:colour', 'rc'), ('building:colour', 'bc'), ('building:material', 'bm')):
            if tags.get(k2): bd[k3] = tags[k2]
        if lv: bd['lv'] = lv
        blds.append(bd)
    elif refs[0] == refs[-1] and (tags.get('leisure') in ('park', 'garden', 'pitch') or tags.get('landuse') in ('grass', 'park', 'forest', 'recreation_ground') or tags.get('natural') in ('wood', 'scrub')):
        parks.append([nodes[r] for r in refs[:-1]])
    elif refs[0] == refs[-1] and (tags.get('natural') == 'water' or tags.get('waterway') == 'riverbank'):
        water.append([nodes[r] for r in refs[:-1]])
    elif refs[0] == refs[-1] and ((tags.get('highway') == 'pedestrian' and tags.get('area') == 'yes') or tags.get('place') == 'square' or tags.get('area:highway') == 'pedestrian'):
        plazas.append([nodes[r] for r in refs[:-1]])
    if tags.get('barrier') in ('wall', 'city_wall'): walls.append([nodes[r] for r in refs])
# water and parks drawn as multipolygons (Gyeonghoeru's pond): the outer rings, joined end to end
def rings(members, roles=('outer', '')):
    segs = [list(wayrefs[w]) for w, role in members if role in roles and w in wayrefs]; out = []
    while segs:
        ring = segs.pop(0)
        while ring[0] != ring[-1]:
            for i, sg in enumerate(segs):
                if sg[0] == ring[-1]: ring += sg[1:]; segs.pop(i); break
                if sg[-1] == ring[-1]: ring += sg[::-1][1:]; segs.pop(i); break
            else: break
        if ring[0] == ring[-1] and len(ring) > 3 and all(r in nodes for r in ring): out.append([nodes[r] for r in ring[:-1]])   # whole rings only (one running out of the box would be drawn across it)
    return out
for tags, mem in rels:
    if tags.get('type') != 'multipolygon': continue
    if tags.get('natural') == 'water' or tags.get('water'): water.extend(rings(mem)); islands.extend(rings(mem, ('inner',)))
    elif tags.get('leisure') in ('park', 'garden') or tags.get('landuse') in ('grass', 'park', 'forest') or tags.get('natural') == 'wood': parks.extend(rings(mem))
used = {r for rd in roads for r in rd['n']}
ids = {k: i for i, k in enumerate(sorted(used))}
for rd in roads: rd['n'] = [ids[r] for r in rd['n']]
pts = [None] * len(ids)
for k, i in ids.items(): pts[i] = nodes[k]
data = {'restr': [dict(r, v=ids[r['v']]) for r in restrs if r['v'] in ids], 'name': '광화문~시청', 'w': round((E - W) * kx), 'h': round((N - S) * ky), 'pts': pts, 'sig': sorted(ids[s] for s in sigs if s in ids),
        'roads': roads, 'blds': blds, 'parks': parks, 'water': water, 'pois': [q for q in pois if q['k'] in ('station', 'museum', 'attraction', 'hotel', 'hospital', 'townhall', 'police', 'cinema', 'theatre', 'bank', 'cafe', 'restaurant', 'convenience') or q.get('sh')][:700],
        'stops': [q for q in stops if 0 <= q['x'] <= (E - W) * kx and 0 <= q['y'] <= (N - S) * ky], 'exits': [q for q in exits if 0 <= q['x'] <= (E - W) * kx and 0 <= q['y'] <= (N - S) * ky],
        'walls': walls, 'plazas': plazas, 'islands': islands, 'trees': trees, 'monu': monu, 'credit': '© OpenStreetMap contributors (ODbL)'}
txt = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
open(out, 'w', encoding='utf-8').write(txt)
print('KB', len(txt.encode()) // 1024, 'roads', len(roads), 'blds', len(blds), 'pois', len(pois), 'size m', data['w'], data['h'])
