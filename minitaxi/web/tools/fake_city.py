#!/usr/bin/env python3
"""한빛시: a made-up Korean city of 3 x 3 km for Mini-Taxi, written as the same 1 km tiles the real map used
(tools/seoul_tiles.py's format: nodes, ways, buildings, parks, water, heights ...), so the game's roads, lanes, traffic,
signals, fares and directions all work on it unchanged.

It is laid out from what the real map taught (Seoul's statistics, as the game used them), not from any one place:
  - a river 300 m wide across the south third (the Han is about 1 km; scaled to the city), parks on both banks
    (한강공원) and the roads along them (강변북로/강변남로 as 6-lane avenues), four bridges over it;
  - a wooded hill in the north-west (남산-like: 150 m over the city) with a loop road round its foot and a 600 m road
    tunnel through it - portals cut level, the hill rising steeply over them;
  - a grid of avenues (6 lanes, every ~550 m - Seoul's 대로 spacing downtown is 500-700 m), streets between them (4
    lanes), and local streets (2 lanes) and alleys at 50-130 m by district, all bent gently (no two blocks alike);
  - districts: 도심 (towers 12-40 floors: Seoul's CBD offices), 상가 (4-8 floors, shops on the ground floor),
    주택가 (빌라 3-5 floors, Seoul's commonest housing by count), 아파트 단지 (slabs 15-25 floors facing south, 101동
    ...), schools, a city hall with its plaza, a market;
  - a ring road round the whole city, so every road leads somewhere - there is no edge to fall off.
Signals stand where two avenues or streets cross. Shops, clinics, cafés, banks ... are named from made-up words, as
the places passengers ask for; bus stops along the avenues; subway entrances by the stations.

    python3 minitaxi/web/tools/fake_city.py <out dir: minitaxi/web/city>
"""
import sys, os, json, math, random, gzip

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'city')
R = random.Random(20261207)
S = 3000.0            # the city's box, metres (x east, y south)
T = 1000              # tile size

# ---------------------------------------------------------------- the plan (straight lines) and its gentle bend
def warp(x, y):
    """plan -> map: every road and building is placed on the straight plan and then bent by this smooth field (up to
    about 25 m), so the streets curve a little and no two blocks are the same, while crossings stay crossings. Held
    still near the box's edge so the ring road keeps inside it."""
    k = min(1.0, min(x, y, S - x, S - y) / 200.0) if 0 <= x <= S and 0 <= y <= S else 0.0
    dx = 16 * math.sin(y / 430 + .7) + 9 * math.sin((x + y) / 310 + 2.1)
    dy = 16 * math.sin(x / 520 + 1.3) + 9 * math.sin((x - y) / 370 + .4)
    return (round(x + dx * k, 1), round(y + dy * k, 1))

# the hill (plan): its middle and the loop road round its foot
HX, HY, HR = 600.0, 560.0, 420.0
# the river (plan): its water between these, the banks' avenues just outside
RV0, RV1 = 1950.0, 2250.0
NB, SB = 1880.0, 2320.0

# ---------------------------------------------------------------- the land's heights (50 m grid, metres above sea)
TUN_Y = 520.0         # the avenue through the hill (plan y)
TUNR = 305.0          # its portals: this far from the hill's middle (on the land's 50 m grid, so the land there is the road's)
def height(x, y):
    """the lie of the land at a plan point: the city at 18-26 m, down to the river (a 5 m bank over the water), up at
    the box's edge (the hills round a Korean city), and the hill: 150 m, rising from its foot at the loop road; along
    the tunnel's avenue the land is cut level up to the portals (TUNR from the hill's middle)"""
    h = 20 + 3 * math.sin(x / 700 + .5) * math.cos(y / 600) + 2 * math.sin((x + 2 * y) / 450)
    d = abs(y - (RV0 + RV1) / 2)
    if d < 450: h -= (450 - d) / 450 * 12        # the valley
    e = min(x, y, S - x, S - y)
    if e < 120: h += (120 - e) / 120 * 10        # the rim
    r = math.hypot(x - HX, y - HY)
    if r < HR:
        t = min(1.0, (HR - r) / 300.0); s = t * t * (3 - 2 * t); hm = 150 * s ** 1.25
        if abs(y - TUN_Y) <= 35 and r > TUNR - 5: hm = 0   # the cutting to the portals
        h += hm
    return h

# ---------------------------------------------------------------- the roads, on the plan
ROADS = []   # dicts: pts (plan polyline), k, l, nm, br/tn spans later
def road(pts, k, l, nm, **kw):
    r = dict(pts=pts, k=k, l=l, nm=nm); r.update(kw); ROADS.append(r); return r

RING = 70.0
AX = [RING, 620.0, 1150.0, 1700.0, 2250.0, S - RING]                     # avenues running north-south
AY = [RING, TUN_Y, 1000.0, 1500.0, NB, SB, 2620.0, S - RING]             # and east-west
SX = [(AX[i] + AX[i + 1]) / 2 for i in range(len(AX) - 1)]
SY = [295.0, 760.0, 1250.0, 1690.0, 2470.0, 2775.0]
NM_AX = {620.0: '솔내로', 1150.0: '한빛대로', 1700.0: '중앙로', 2250.0: '남강대로'}
NM_AY = {TUN_Y: '솔뫼로', 1000.0: '시청로', 1500.0: '새빛로', NB: '강변북로', SB: '강변남로', 2620.0: '남부대로'}
SNAMES = ['가람로', '다솜로', '누리로', '온새로', '미르로', '바름로', '아라로', '하늘로', '별빛로', '단비로', '마루로', '너울로']
BRIDGE_NM = {RING: '서빛대교', 1150.0: '한빛대교', 2250.0: '남강대교', S - RING: '동빛대교'}

# the ring road (4 lanes) round the city
road([(RING, RING), (S - RING, RING), (S - RING, S - RING), (RING, S - RING), (RING, RING)], 'secondary', 4, '한빛순환로', ring=1)
for x in AX[1:-1]: road([(x, RING), (x, S - RING)], 'primary', 6, NM_AX[x])
for y in AY[1:-1]: road([(RING, y), (S - RING, y)], 'primary', 6, NM_AY[y])
for i, x in enumerate(SX): road([(x, RING), (x, S - RING)], 'secondary', 4, SNAMES[i])
for i, y in enumerate(SY): road([(RING, y), (S - RING, y)], 'secondary', 4, SNAMES[len(SX) + i])
# the loop round the hill's foot
loop = [(HX + HR * math.cos(a * math.pi / 24), HY + HR * math.sin(a * math.pi / 24)) for a in range(49)]
road(loop, 'tertiary', 2, '솔뫼산길', loopr=1)

# ---------------------------------------------------------------- districts (plan rectangles), the local streets
def zone(x, y):
    if math.hypot(x - HX, y - HY) < HR + 5: return 'hill'
    if RV0 - 75 < y < RV1 + 75: return 'river'
    if 1150 <= x <= 2250 and 520 <= y <= 1500: return 'cbd'
    if 1500 <= y <= NB and x >= 620: return 'apt'
    if y >= SB and x >= 1700: return 'apt'
    if y >= SB: return 'mid'           # south-west: offices and shops, middling
    if (620 <= x <= 1150 or x >= 2250) and 520 <= y <= 1500: return 'shop'
    return 'villa'
SPACING = {'cbd': 135, 'shop': 70, 'villa': 55, 'mid': 90, 'apt': 0}
majX = sorted(set(AX + SX)); majY = sorted(set(AY + SY))
LOCAL = []   # (orient, c, a, b, superblock zone)
for i in range(len(majX) - 1):
    for j in range(len(majY) - 1):
        x0, x1, y0, y1 = majX[i], majX[i + 1], majY[j], majY[j + 1]
        z = zone((x0 + x1) / 2, (y0 + y1) / 2)
        if z in ('hill', 'river'): continue
        if z == 'apt':   # one street through the complex, gate to gate
            LOCAL.append(('v', (x0 + x1) / 2 + R.uniform(-30, 30), y0, y1, z)); continue
        sp = SPACING[z]
        n = max(0, int(round((x1 - x0) / sp)) - 1)
        for k in range(n): LOCAL.append(('v', x0 + (x1 - x0) * (k + 1) / (n + 1) + R.uniform(-6, 6), y0, y1, z))
        n = max(0, int(round((y1 - y0) / sp)) - 1)
        for k in range(n): LOCAL.append(('h', y0 + (y1 - y0) * (k + 1) / (n + 1) + R.uniform(-6, 6), x0, x1, z))
for o, c, a, b, z in LOCAL:
    pts = [(c, a), (c, b)] if o == 'v' else [(a, c), (b, c)]
    ROADS.append(dict(pts=pts, k='residential' if z != 'villa' or R.random() < .6 else 'service', l=2, nm='', loc=o, z=z))

# ---------------------------------------------------------------- crossings: every two roads that meet share a node
def dens(pts, step=30.0):
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(1, int(math.ceil(L / step)))
        for i in range(1, n + 1): out.append((a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n))
    return out
for r in ROADS: r['pts'] = dens(r['pts'])
def seg_x(p, q, r, s):
    d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
    if abs(d) < 1e-9: return None
    t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d
    u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d
    if -1e-9 <= t <= 1 + 1e-9 and -1e-9 <= u <= 1 + 1e-9: return t, u
    return None
# put each crossing into both polylines as a vertex (a 'cut' list of (seg index, t) per road)
cuts = [[] for _ in ROADS]
G = {}
for ri, r in enumerate(ROADS):
    for si, (a, b) in enumerate(zip(r['pts'], r['pts'][1:])):
        for gx in range(int(min(a[0], b[0]) // 60), int(max(a[0], b[0]) // 60) + 1):
            for gy in range(int(min(a[1], b[1]) // 60), int(max(a[1], b[1]) // 60) + 1):
                G.setdefault((gx, gy), []).append((ri, si))
seen = set()
for cell in G.values():
    for i in range(len(cell)):
        for j in range(i + 1, len(cell)):
            (ra, sa), (rb, sb) = cell[i], cell[j]
            if ra == rb or (ra, sa, rb, sb) in seen: continue
            seen.add((ra, sa, rb, sb))
            A = ROADS[ra]['pts']; B = ROADS[rb]['pts']
            x = seg_x(A[sa], A[sa + 1], B[sb], B[sb + 1])
            if x: cuts[ra].append((sa, x[0])); cuts[rb].append((sb, x[1]))
for ri, r in enumerate(ROADS):
    P = r['pts']; extra = {}
    for si, t in cuts[ri]:
        pt = (P[si][0] + (P[si + 1][0] - P[si][0]) * t, P[si][1] + (P[si + 1][1] - P[si][1]) * t)
        extra.setdefault(si, []).append((t, pt))
    out = []
    for si in range(len(P) - 1):
        out.append(P[si])
        for t, pt in sorted(extra.get(si, [])):
            if 1e-6 < t < 1 - 1e-6: out.append(pt)
    out.append(P[-1])
    r['pts'] = out

def isbr(x): return any(abs(x - b) < .5 for b in BRIDGE_NM)
def brname(x): return [v for b, v in BRIDGE_NM.items() if abs(x - b) < .5][0]
def tdist(p): return math.hypot(p[0] - HX, p[1] - HY)
def cutat(P, f, level, ok=lambda a, b: True):
    out = [P[0]]
    for a, b in zip(P, P[1:]):
        fa, fb = f(a), f(b)
        if ok(a, b) and (fa - level) * (fb - level) < 0:
            t = (level - fa) / (fb - fa); out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        out.append(b)
    return out
vert = lambda a, b: abs(a[0] - b[0]) < .5 and isbr(a[0])
for r in ROADS:
    if r.get('loc') is None and r['k'] in ('primary', 'secondary'):
        for lv in (RV0 - 15, RV1 + 15): r['pts'] = cutat(r['pts'], lambda p: p[1], lv, vert)
    if r['nm'] == '솔뫼로': r['pts'] = cutat(r['pts'], tdist, TUNR)

# snap to shared nodes (0.3 m)
NODES = {}; NID = [1000]; NIX = {}
def node(p):
    key = (round(p[0] / .3), round(p[1] / .3))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            k = (key[0] + dx, key[1] + dy)
            if k in NIX: return NIX[k]
    NID[0] += 1; NIX[key] = NID[0]; NODES[NID[0]] = p; return NID[0]
for r in ROADS:
    ids = []
    for p in r['pts']:
        n = node(p)
        if not ids or ids[-1] != n: ids.append(n)
    r['ids'] = ids

# ---------------------------------------------------------------- pieces: each stretch's kind (land, bridge, tunnel; none over the river or up the hill)
WAYS = []; WID = [5000]
def addway(r, ids, kind):
    if len(ids) < 2: return
    nm = brname(NODES[ids[0]][0]) if kind == 'br' else '솔뫼터널' if kind == 'tn' else r['nm']
    WID[0] += 1; WAYS.append(dict(id=str(WID[0]), k=r['k'], l=r['l'], o=0, n=ids, nm=nm, br=kind == 'br', tn=kind == 'tn', ly=1 if kind == 'br' else (-1 if kind == 'tn' else 0), loc=r.get('loc'), z=r.get('z')))
for r in ROADS:
    ids = r['ids']; cur = [ids[0]]; ck = ''
    for a, b in zip(ids, ids[1:]):
        A, B = NODES[a], NODES[b]; m = ((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
        mainr = r.get('loc') is None and r['k'] in ('primary', 'secondary')
        if mainr and vert(A, B) and RV0 - 15 < m[1] < RV1 + 15: k = 'br'
        elif r['nm'] == '솔뫼로' and tdist(m) < TUNR: k = 'tn'
        elif tdist(m) < HR - 2 and r['nm'] != '솔뫼로': k = None
        elif NB + 2 < m[1] < SB - 2 and not (mainr and vert(A, B)): k = None
        else: k = ''
        if k != ck:
            if ck is not None: addway(r, cur, ck)
            cur = [a]; ck = k
        cur.append(b)
    if ck is not None: addway(r, cur, ck)

# no dead ends: a local street or a stub that ends in nothing is dropped (repeatedly)
while True:
    used = {}
    for w in WAYS:
        for n in w['n']: used[n] = used.get(n, 0) + 1
        used[w['n'][0]] += 0
    ends = {}
    for w in WAYS:
        for n in (w['n'][0], w['n'][-1]): ends[n] = ends.get(n, 0) + 1
    drop = [w for w in WAYS if w['k'] in ('residential', 'service', 'tertiary', 'secondary', 'primary') and not w['br'] and not w['tn'] and (used[w['n'][0]] == 1 or used[w['n'][-1]] == 1)]
    if not drop: break
    for w in drop: WAYS.remove(w)

# local streets' names: after the avenue they leave from, numbered as Seoul's are (…로12길)
majors = [w for w in WAYS if w['k'] in ('primary', 'secondary') and w['nm']]
cnt = {}
for w in WAYS:
    if w['nm']: continue
    a = w['n'][0]; nm = None
    for m in majors:
        if a in m['n']: nm = m['nm']; break
    if not nm: nm = '한빛'
    base = nm.replace('대교', '로').replace('터널', '로')
    cnt[base] = cnt.get(base, 0) + 1
    w['nm'] = '%s%d길' % (base if base.endswith('로') else base + '로', cnt[base] * 2 + (1 if w['loc'] == 'h' else 0))

# signals: where avenues and streets meet (three arms of them or more; not at the hill's loop)
arms = {}
for w in WAYS:
    if w['k'] not in ('primary', 'secondary'): continue
    for i, n in enumerate(w['n']): arms[n] = arms.get(n, 0) + (1 if i in (0, len(w['n']) - 1) else 2)
for w in WAYS:   # a bridge or tunnel and its road go on through their joint: not a crossing
    if w['br'] or w['tn']:
        for n in (w['n'][0], w['n'][-1]): arms[n] = arms.get(n, 0) - 2 if any(o is not w and not o['br'] and not o['tn'] and n in (o['n'][0], o['n'][-1]) and o['k'] in ('primary', 'secondary') for o in WAYS) else arms.get(n, 0)
SIG = set(n for n, c in arms.items() if c >= 3)

# ---------------------------------------------------------------- blocks and buildings
rwid = lambda k, l: l * 1.7 + (4.5 if k != 'service' else 2.0)   # half the road (3.2 m lanes, kerb) and the footway
BLDS = []; POIS = []; PARKS = []; PLAZAS = []; TREES = []; WOODS = []; MONU = []
WORD = ['한빛', '솔내', '다온', '새봄', '미소', '온누리', '푸른', '하나', '늘봄', '가온', '청솔', '은하', '소망', '해든', '나래', '라온', '별빛', '보람', '미르', '아라', '마루', '단비', '고운', '새길', '바다', '참', '빛고을', '꿈나무', '한마음', '들꽃']
SHOP = [('약국', 'pharmacy'), ('커피', 'cafe'), ('분식', 'restaurant'), ('치킨', 'restaurant'), ('내과', 'doctors'), ('치과', 'dentist'), ('마트', 'supermarket'),
        ('편의점', 'convenience'), ('베이커리', 'bakery'), ('미용실', 'hairdresser'), ('안경', 'optician'), ('서점', 'books'), ('꽃집', 'florist'), ('부동산', 'estate_agent'),
        ('학원', 'school'), ('피트니스', 'fitness_centre'), ('국밥', 'restaurant'), ('반점', 'restaurant'), ('정육점', 'butcher'), ('세탁소', 'laundry'), ('한의원', 'doctors'), ('소아과', 'doctors'), ('김밥', 'restaurant'), ('카페', 'cafe')]
usednm = set()
def shopname():
    for _ in range(20):
        w, (t, k) = R.choice(WORD), R.choice(SHOP)
        nm = w + t
        if nm not in usednm: usednm.add(nm); return nm, k
    return '%s%s %d호점' % (w, t, R.randint(2, 9)), k
def rect(x0, y0, x1, y1): return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
def W(poly): return [list(warp(x, y)) for x, y in poly]
def bld(poly, lv, k, nm='', **kw):
    b = dict(p=W(poly), h=round(lv * 3.3, 1), k=k, nm=nm, lv=str(lv)); b.update(kw); BLDS.append(b); return b
def poi(x, y, nm, k):
    X, Y = warp(x, y); POIS.append(dict(x=X, y=Y, nm=nm, k=k, sh=0))

# the lines that bound blocks: every way's plan line (axis-aligned) with its half width
VL, HL = [], []
for w in WAYS:
    A, B = NODES[w['n'][0]], NODES[w['n'][-1]]
    if w['tn'] or w['br']: continue
    if abs(A[0] - B[0]) < .5: VL.append((A[0], min(A[1], B[1]), max(A[1], B[1]), rwid(w['k'], w['l'])))
    elif abs(A[1] - B[1]) < .5: HL.append((A[1], min(A[0], B[0]), max(A[0], B[0]), rwid(w['k'], w['l'])))
def halfw_v(x, y):
    best = 0
    for v in VL:
        if abs(v[0] - x) < .2 and v[1] - 1 <= y <= v[2] + 1: best = max(best, v[3])
    return best
def halfw_h(y, x):
    best = 0
    for h in HL:
        if abs(h[0] - y) < .2 and h[1] - 1 <= x <= h[2] + 1: best = max(best, h[3])
    return best

apt_names = ['솔내마을', '한빛그린', '새빛타운', '남강리버', '다온파크', '푸른숲', '은하수', '청솔', '라온힐스', '해든뜰', '가온누리', '하늘채움']
apt_i = [0]; school_left = ['솔내초등학교', '한빛중학교', '새빛초등학교', '남강고등학교', '다온초등학교']
hall_done = [False]; park_done = [False]; market_done = [False]

CELLS = []   # each block: the roads round it, within its avenues' superblock
for i in range(len(majX) - 1):
    for j in range(len(majY) - 1):
        X0, X1, Y0, Y1 = majX[i], majX[i + 1], majY[j], majY[j + 1]
        if Y0 >= NB - 1 and Y1 <= SB + 1:   # the river's superblocks: parks along both banks
            PARKS.append(W(rect(X0 + 12, NB + 16, X1 - 12, RV0 - 6))); PARKS.append(W(rect(X0 + 12, RV1 + 6, X1 - 12, SB - 16)))
            for k in range(int((X1 - X0) // 25)): TREES.append(list(warp(X0 + 15 + k * 25 + R.uniform(-4, 4), NB + 22))); TREES.append(list(warp(X0 + 15 + k * 25 + R.uniform(-4, 4), SB - 22)))
            continue
        lx = sorted(c for o, c, a, b, z in LOCAL if o == 'v' and a == Y0 and b == Y1 and X0 < c < X1)
        ly = sorted(c for o, c, a, b, z in LOCAL if o == 'h' and a == X0 and b == X1 and Y0 < c < Y1)
        gx = [X0] + lx + [X1]; gy = [Y0] + ly + [Y1]
        for u in range(len(gx) - 1):
            for v in range(len(gy) - 1): CELLS.append((gx[u], gx[u + 1], gy[v], gy[v + 1]))
for (x0, x1, y0, y1) in CELLS:
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        z = zone(cx, cy)
        if z in ('hill', 'river'): continue
        if min(math.hypot(px - HX, py - HY) for px in (x0, x1, cx) for py in (y0, y1, cy)) < HR + 12:   # the hill's foot: grass and trees
            if math.hypot(cx - HX, cy - HY) > HR + 8:
                PARKS.append(W(rect(x0 + 10, y0 + 10, x1 - 10, y1 - 10)))
                for k in range(int((x1 - x0) * (y1 - y0) / 900)): TREES.append(list(warp(R.uniform(x0 + 14, x1 - 14), R.uniform(y0 + 14, y1 - 14))))
            continue
        hw = lambda h: h or 2.0   # a side whose street was dropped (it led nowhere): the next block's yard
        hl, hr = hw(halfw_v(x0, cy)), hw(halfw_v(x1, cy)); ht, hb = hw(halfw_h(y0, cx)), hw(halfw_h(y1, cx))
        bx0, bx1, by0, by1 = x0 + hl, x1 - hr, y0 + ht, y1 - hb
        if bx1 - bx0 < 12 or by1 - by0 < 12: continue
        # the city hall and its plaza: the middle of downtown
        if z == 'cbd' and not hall_done[0] and abs(cx - 1700) < 150 and abs(cy - 1000) < 160:
            hall_done[0] = True; PLAZAS.append(W(rect(bx0 + 2, by0 + 2, bx1 - 2, (by0 + by1) / 2)))
            bld(rect(bx0 + 15, (by0 + by1) / 2 + 6, bx1 - 15, by1 - 6), 13, 'public', '한빛시청', rc='#7f8f99')
            poi((bx0 + bx1) / 2, by1 - 3, '한빛시청', 'townhall'); MONU.append(dict(nm='한빛 시민상', **dict(zip(('x', 'y'), warp((bx0 + bx1) / 2, (by0 + by1) / 2 - 20)))))
            for k in range(8): TREES.append(list(warp(bx0 + 8 + (bx1 - bx0 - 16) * k / 7, by0 + 6)))
            continue
        if z == 'shop' and not park_done[0] and cx > 2250 and abs(cy - 760) < 200:
            park_done[0] = True; PARKS.append(W(rect(bx0 + 1, by0 + 1, bx1 - 1, by1 - 1)))
            for k in range(40): TREES.append(list(warp(R.uniform(bx0 + 4, bx1 - 4), R.uniform(by0 + 4, by1 - 4))))
            poi((bx0 + bx1) / 2, by0 + 2, '동빛공원', 'park'); continue
        if z == 'shop' and not market_done[0] and cx < 1150 and cy > 1000:
            market_done[0] = True
            for k in range(int((bx1 - bx0) // 9)):
                for row in range(int((by1 - by0) // 14)):
                    bld(rect(bx0 + k * 9 + .5, by0 + row * 14 + 1, bx0 + k * 9 + 8.5, by0 + row * 14 + 12), 2, 'retail')
            poi((bx0 + bx1) / 2, by0 + 1, '한빛시장', 'marketplace'); continue
        if z == 'apt':
            nm = apt_names[apt_i[0] % len(apt_names)]; apt_i[0] += 1; num = 101
            if school_left and apt_i[0] % 3 == 1 and by1 - by0 > 110:
                sn = school_left.pop(0)
                bld(rect(bx0 + 10, by0 + 8, min(bx1 - 10, bx0 + 80), by0 + 24), 4, 'school', sn, bc='#c9b79a')
                PLAZAS.append(W(rect(bx0 + 10, by0 + 32, min(bx1 - 10, bx0 + 80), min(by1 - 10, by0 + 85))))
                poi(bx0 + 40, by0 + 4, sn, 'school'); bx0 = min(bx1 - 10, bx0 + 90)
            PARKS.append(W(rect(bx0 + 2, by0 + 2, bx1 - 2, by1 - 2)))
            y = by0 + 14
            while y + 14 < by1 - 10:
                x = bx0 + 12
                while x + 40 < bx1 - 8:
                    L = min(R.choice([48, 56, 64]), bx1 - 8 - x)
                    bld(rect(x, y, x + L, y + 14), R.randint(15, 25), 'apartments', '%s %d동' % (nm, num)); num += 1
                    x += L + 18
                for k in range(6): TREES.append(list(warp(R.uniform(bx0 + 6, bx1 - 6), y + 22 + R.uniform(-3, 3))))
                y += 50
            poi((bx0 + bx1) / 2, by1 - 2, nm + '아파트', 'apartments'); continue
        # lots along the four sides, the middle a yard
        if z == 'cbd': fr, dp, lv = (34, 52), (26, 40), lambda: R.choice([12, 15, 18, 20, 24, 28, 32, 40])
        elif z == 'shop': fr, dp, lv = (11, 18), (14, 20), lambda: R.randint(4, 8)
        elif z == 'mid': fr, dp, lv = (16, 26), (16, 24), lambda: R.randint(5, 12)
        else: fr, dp, lv = (10, 14), (12, 16), lambda: R.randint(3, 5)
        W0, H0 = bx1 - bx0, by1 - by0
        d = min(R.uniform(*dp), H0 / 2, W0 / 2)
        if d < 8: continue
        # north and south rows across the whole width, then west and east between them
        sides = [('n', bx0, bx1, by0, by0 + d), ('s', bx0, bx1, by1 - d, by1)]
        if H0 - 2 * d > 10: sides += [('w', by0 + d, by1 - d, bx0, bx0 + d), ('e', by0 + d, by1 - d, bx1 - d, bx1)]
        for sd, a, b, c0, c1 in sides:
            t = a
            while t < b - 6:
                f = min(R.uniform(*fr), b - t)
                if b - (t + f) < 6: f = b - t
                gap = 1.0 if z != 'cbd' else 6.0
                set0 = R.uniform(0, 1.5) if z != 'cbd' else R.uniform(2, 6)
                if sd in ('n', 's'):
                    yy0, yy1 = (c0 + set0, c1) if sd == 'n' else (c0, c1 - set0)
                    poly = rect(t + gap / 2, yy0, t + f - gap / 2, yy1); fx, fy = t + f / 2, (yy0 - 1.5 if sd == 'n' else yy1 + 1.5)
                else:
                    xx0, xx1 = (c0 + set0, c1) if sd == 'w' else (c0, c1 - set0)
                    poly = rect(xx0, t + gap / 2, xx1, t + f - gap / 2); fx, fy = (xx0 - 1.5 if sd == 'w' else xx1 + 1.5), t + f / 2
                if f - gap > 4:
                    L = lv(); k = {'cbd': 'office', 'shop': 'retail', 'mid': R.choice(['office', 'retail', 'commercial'])}.get(z, R.choice(['house', 'apartments', 'residential']))
                    nm = ''
                    if z == 'cbd' and L >= 18: nm = R.choice(WORD) + R.choice(['타워', '빌딩', '센터', '스퀘어', '파이낸스', '플라자'])
                    bld(poly, L, k, nm)
                    if (z in ('shop', 'mid') and R.random() < .55) or (z == 'cbd' and R.random() < .3) or (z == 'villa' and R.random() < .08):   # a shop on the ground floor (not every one: the signs are many)
                        sn, sk = shopname(); poi(fx, fy, sn, sk)
                    if nm: poi(fx, fy, nm, 'office')
                t += f
        if z in ('shop', 'villa', 'mid') and W0 > 2 * d + 14 and H0 > 2 * d + 14 and R.random() < .5:
            PLAZAS.append(W(rect(bx0 + d + 3, by0 + d + 3, bx1 - d - 3, by1 - d - 3)))   # a car park / yard behind

# the hill: grass inside its loop road, its wood, and the edge's green belt (outside the ring road)
PARKS.append([list(warp(HX + (HR - 14) * math.cos(a * math.pi / 30), HY + (HR - 14) * math.sin(a * math.pi / 30))) for a in range(60)])
WOODS.append([list(warp(HX + (HR - 55) * math.cos(a * math.pi / 30), HY + (HR - 25) * math.sin(a * math.pi / 30))) for a in range(60)])
for k in range(160):
    a = R.uniform(0, 2 * math.pi); rr = (HR - 60) * math.sqrt(R.random()); TREES.append(list(warp(HX + rr * math.cos(a), HY + rr * math.sin(a))))
for e0, e1 in (((0, 0), (S, RING - 14)), ((0, S - RING + 14), (S, S)), ((0, 0), (RING - 14, S)), ((S - RING + 14, 0), (S, S))):
    WOODS.append([list(p) for p in rect(e0[0], e0[1], e1[0], e1[1])])
poi(HX, HY + HR + 15, '솔뫼산', 'attraction')

# the river: one shape across the box (and a little beyond: the region clips it)
riv = [(x, RV0 + 6 * math.sin(x / 300)) for x in range(-60, int(S) + 61, 60)] + [(x, RV1 + 6 * math.sin(x / 260 + 1)) for x in range(int(S) + 60, -61, -60)]
WATER = [list(warp(x, y)) if 0 <= x <= S else [x, warp(min(max(x, 0), S), y)[1]] for x, y in riv]
poi(1150, NB + 30, '한빛강공원', 'park'); poi(2250, SB - 30, '남강공원', 'park')

# subway: three stations, their entrances at the corners of the crossing (2호선-like line along 시청로, a cross line on 한빛대로)
STOPS = []; EXITS = []
for nm, (x, y) in (('시청역', (1700, 1000)), ('한빛역', (1150, 1000)), ('중앙역', (1700, 1500)), ('강변역', (1150, NB)), ('새빛역', (2250, 1500))):
    poi(x + 14, y + 14, nm, 'station')
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        X, Y = warp(x + sx * 16, y + sy * 14); EXITS.append(dict(x=X, y=Y, nm='', ref=str(k + 1)))
# some places passengers ask for, besides the shops
for nm, k, (x, y) in (('한빛중앙병원', 'hospital', (1425, 1250)), ('한빛경찰서', 'police', (885, 760)), ('한빛소방서', 'fire_station', (2590, 1250)), ('한빛우체국', 'post_office', (1975, 760)),
                      ('한빛아트센터', 'theatre', (1975, 1250)), ('한빛도서관', 'library', (345, 1250)), ('남강터미널', 'bus_station', (1425, 2620)), ('한빛호텔', 'hotel', (1425, 760))):
    poi(x + 20, y + 20, nm, k)
# bus stops along the avenues, every ~350 m, named after the nearest place
named = [p for p in POIS if p['k'] in ('townhall', 'station', 'hospital', 'police', 'fire_station', 'post_office', 'theatre', 'library', 'bus_station', 'hotel', 'school', 'marketplace', 'park', 'apartments')]
for w in WAYS:
    if w['k'] != 'primary' or w['br'] or w['tn']: continue
    P = [NODES[n] for n in w['n']]; L = 0
    for a, b in zip(P, P[1:]):
        seg = math.hypot(b[0] - a[0], b[1] - a[1]); L += seg
        if L > 350:
            L = 0; ux, uy = (b[0] - a[0]) / seg, (b[1] - a[1]) / seg; e = w['l'] * 1.7 + 2.5
            for sg in (1, -1):
                X, Y = warp((a[0] + b[0]) / 2 - uy * e * sg, (a[1] + b[1]) / 2 + ux * e * sg)
                near = min(named, key=lambda p: (p['x'] - X) ** 2 + (p['y'] - Y) ** 2)
                STOPS.append(dict(x=X, y=Y, nm=near['nm'] if (near['x'] - X) ** 2 + (near['y'] - Y) ** 2 < 300 ** 2 else w['nm'] + '입구'))

# ---------------------------------------------------------------- write the tiles
tiles = {}
def tile_of(x, y): return (min(2, max(0, int(x // T))), min(2, max(0, int(y // T))))
def T_(k): return tiles.setdefault(k, dict(nodes={}, ways=[], blds=[], parks=[], plazas=[], water=[], islands=[], woods=[], trees=[], sig=[], restr=[], pois=[], stops=[], exits=[], monu=[], walls=[], arrows=[], lines=[], gp=[]))
for i in range(3):
    for j in range(3): T_((i, j))
WNODES = {n: warp(*NODES[n]) for w in WAYS for n in w['n']}
for w in WAYS:
    ts = set(tile_of(*WNODES[n]) for n in w['n'])
    for t in ts:
        tt = T_(t); tt['ways'].append(dict(id=w['id'], k=w['k'], l=w['l'], o=0, n=w['n'], nm=w['nm'], br=int(w['br']), tn=int(w['tn']), ly=w['ly']))
        for n in w['n']: tt['nodes'][str(n)] = list(WNODES[n])
for n in SIG:
    if n in WNODES: T_(tile_of(*WNODES[n]))['sig'].append(n)
cen = lambda P: (sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P))
for b in BLDS: T_(tile_of(*cen(b['p'])))['blds'].append(b)
for k, L in (('parks', PARKS), ('plazas', PLAZAS), ('woods', WOODS)):
    for P in L: T_(tile_of(*cen(P)))[k].append(P)
for p in TREES: T_(tile_of(*p))['trees'].append(p)
for k, L in (('pois', POIS), ('stops', STOPS), ('exits', EXITS), ('monu', MONU)):
    for q in L: T_(tile_of(q['x'], q['y']))[k].append(q)
for t in tiles.values(): t['water'].append(dict(id=1, p=WATER))
# heights: 21 x 21 a tile (every 50 m, both edges), decimetres as steps; at the map points (the plan's height there)
for (i, j), t in tiles.items():
    vals = []
    for gy in range(21):
        for gx in range(21):
            x, y = i * T + gx * 50, j * T + gy * 50
            vals.append(int(round(height(x, y) * 10)))
    z = [21, vals[0]] + [vals[k] - vals[k - 1] for k in range(1, len(vals))]
    t['z'] = z
os.makedirs(OUT, exist_ok=True)
for (i, j), t in tiles.items():
    with gzip.open(os.path.join(OUT, '%d_%d.json.gz' % (i, j)), 'wt', encoding='utf-8') as f: json.dump(t, f, ensure_ascii=False, separators=(',', ':'))
ring = lambda x0, y0, x1, y1: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
areas = [dict(id=1, lv=4, nm='한빛시', rings=[ring(-500, -500, S + 500, S + 500)]),
         dict(id=11, lv=6, nm='솔뫼구', rings=[ring(-500, -500, 1150, 1500)]), dict(id=12, lv=6, nm='중앙구', rings=[ring(1150, -500, S + 500, 1500)]),
         dict(id=13, lv=6, nm='강북구', rings=[ring(-500, 1500, S + 500, (RV0 + RV1) / 2)]), dict(id=14, lv=6, nm='남강구', rings=[ring(-500, (RV0 + RV1) / 2, S + 500, S + 500)])]
areas[3]['nm'] = '새빛구'
IX = dict(W=126.95, N=37.58, kx=88239.14452632681, ky=110540, T=1000.0, nx=3, ny=3, tiles=[[i, j, 0, 0] for i in range(3) for j in range(3)], areas=areas,
          credit='가상 도시 한빛시 (Mini-Taxi)', fake=1, start=list(warp(1700, 1000)), name='한빛시')
json.dump(IX, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(WAYS), 'ways', len(WNODES), 'nodes', len(BLDS), 'buildings', len(POIS), 'places', len(STOPS), 'stops', len(SIG), 'signals')
