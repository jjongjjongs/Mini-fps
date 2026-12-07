#!/usr/bin/env python3
"""한빛시: a made-up Korean city of 3 x 3 km for Mini-Taxi, written as the same 1 km tiles the real map used
(tools/seoul_tiles.py's format: nodes, ways, buildings, parks, water, heights ...), so the game's roads, lanes, traffic,
signals, fares and directions all work on it unchanged.

Its shape follows how Seoul grew, not a square (the first 한빛시, 0.70, was a bent grid in a box):
  - a basin: mountains close round it on every side (북한산 to the north, 관악산 to the south, 인왕산/안산 to the west
    are what make Seoul's edge), their feet irregular, with the river's valley the only opening east and west;
  - the river meanders through the south half (the Han's bends), 250-330 m wide, a green island in it (밤섬), parks and
    a 6-lane road along both banks (강변북로/강변남로), four bridges;
  - a wooded hill in the middle of the north half (남산: 262 m over a city at 30 m) with a road round its foot and a
    600 m tunnel under it (남산 1-3호터널);
  - the old town north of the main crossing (사대문 안): small blocks and lanes that wander, T-junctions, alleys;
  - downtown (도심) on the main avenue (세종대로-like, from the city hall to the river) with a diagonal avenue off it;
  - south of the river a planned new town on a grid turned 18 degrees (강남's 1970s grid lies off north as its
    roads follow the river), superblocks of apartments (남향 slabs, 15-25 floors) and an office avenue through it;
  - a ring road along the mountains' foot (내부순환로/북부간선 as one loop) that every road reaches: no dead ends.
Each major road is a smooth curve through hand-set points; the minor streets fill each superblock (the faces of the
major roads' network) by district - a straight grid downtown and south, a grid bent by noise with streets left out in
the old town and on the hills - and the blocks (the faces of all the roads) are filled with lots along their edges, the
buildings' kinds and heights by district (Seoul's statistics, as the real map used them).

    python3 -I minitaxi/web/tools/fake_city.py <out dir: minitaxi/web/city>
"""
import sys, os, json, math, random, gzip

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'city')
R = random.Random(20261208)
S = 3000.0            # the city's box, metres (x east, y south)
T = 1000              # tile size

# ================================================================ geometry
def dist(a, b): return math.hypot(b[0] - a[0], b[1] - a[1])
def lerp(a, b, t): return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
def area(P):
    a = 0
    for i in range(len(P)):
        x0, y0 = P[i]; x1, y1 = P[(i + 1) % len(P)]; a += x0 * y1 - x1 * y0
    return a / 2
def pip(x, y, P):
    o = False; j = len(P) - 1
    for i in range(len(P)):
        a, b = P[i], P[j]
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]: o = not o
        j = i
    return o
def dseg(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; l2 = dx * dx + dy * dy
    t = 0 if l2 < 1e-12 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
    return math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
def dpoly(p, P):   # distance to a ring's edge
    return min(dseg(p, P[i], P[(i + 1) % len(P)]) for i in range(len(P)))
def bbox(P): xs = [p[0] for p in P]; ys = [p[1] for p in P]; return (min(xs), min(ys), max(xs), max(ys))
def dens(pts, step):
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.ceil(dist(a, b) / step)))
        for i in range(1, n + 1): out.append(lerp(a, b, i / n))
    return out
def spline(ctrl, step=12.0, closed=False):
    """Catmull-Rom through the points (closed: back to the first)"""
    P = list(ctrl); n = len(P); out = []
    segs = n if closed else n - 1
    for i in range(segs):
        p0 = P[(i - 1) % n] if closed else P[max(0, i - 1)]; p1 = P[i % n]; p2 = P[(i + 1) % n]; p3 = P[(i + 2) % n] if closed else P[min(n - 1, i + 2)]
        k = max(2, int(dist(p1, p2) / step))
        for j in range(k):
            t = j / k; t2 = t * t; t3 = t2 * t
            out.append(tuple(.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3) for c in (0, 1)))
    out.append(P[0] if closed else P[-1])
    return out
def nz(x, y, s):   # smooth noise, -1..1
    return (math.sin(x / 173 + s) * math.cos(y / 211 + 2 * s) + .6 * math.sin((x + y) / 97 + 3 * s) + .4 * math.cos((x - 2 * y) / 131 + s * 1.7)) / 2.0
def organic(P, amp, s, step=40):
    """a ring's edge made irregular: points every `step`, moved along the edge's normal by smooth noise"""
    Q = dens(P + [P[0]], step)[:-1]; n = len(Q); out = []
    for i in range(n):
        a, b = Q[(i - 1) % n], Q[(i + 1) % n]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1
        m = amp * nz(Q[i][0], Q[i][1], s); out.append((Q[i][0] - dy / l * m, Q[i][1] + dx / l * m))
    return out
def offset(L, d):  # a polyline moved sideways (left of its way by d; y south: left is (dy, -dx)... sign as used)
    out = []
    for i in range(len(L)):
        a, b = L[max(0, i - 1)], L[min(len(L) - 1, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1
        out.append((L[i][0] + dy / l * d, L[i][1] - dx / l * d))
    return out
def seg_x(p, q, r, s):
    d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
    if abs(d) < 1e-9: return None
    t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d
    u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d
    if -1e-9 <= t <= 1 + 1e-9 and -1e-9 <= u <= 1 + 1e-9: return t, u
    return None
def clip_keep(L, keep, step=6.0):
    """the runs of a polyline where keep(p) holds, each end found to 0.1 m"""
    L = dens(L, step); runs = []; cur = []
    def edge(a, b):   # a kept, b not
        for _ in range(16):
            m = lerp(a, b, .5)
            if keep(m): a = m
            else: b = m
        return a
    for i, p in enumerate(L):
        k = keep(p)
        if k:
            if not cur and i > 0: cur = [edge(p, L[i - 1])]
            cur.append(p)
        elif cur:
            cur.append(edge(L[i - 1], p)); runs.append(cur); cur = []
    if len(cur) > 1: runs.append(cur)
    return [r for r in runs if len(r) > 1]
def extend(L, d):
    if len(L) < 2: return L
    a, b = L[0], L[1]; l = dist(a, b) or 1; s = (a[0] - (b[0] - a[0]) / l * d, a[1] - (b[1] - a[1]) / l * d)
    a2, b2 = L[-1], L[-2]; l2 = dist(a2, b2) or 1; e = (a2[0] - (b2[0] - a2[0]) / l2 * d, a2[1] - (b2[1] - a2[1]) / l2 * d)
    return [s] + L + [e]

# ================================================================ the land: mountains round the basin, the hill, the river
HC, HRAD = (950.0, 1300.0), 270.0
HILL = organic([(HC[0] + HRAD * math.cos(a * math.pi / 12), HC[1] + HRAD * .95 * math.sin(a * math.pi / 12)) for a in range(24)], 30, 7.7)
# the river: its middle line, its width along it, an island
RIVC = spline([(-200, 1920), (400, 1850), (900, 1985), (1400, 1880), (1900, 1760), (2400, 1850), (3200, 2060)], step=20)
def rw(i, n): return 290 + 35 * math.sin(i / n * 7.0)
_n = len(RIVC)
_o1 = offset(RIVC, 1.0); _dir = [(_o1[i][0] - RIVC[i][0], _o1[i][1] - RIVC[i][1]) for i in range(_n)]
RIV_N = [(RIVC[i][0] + _dir[i][0] * rw(i, _n) / 2, RIVC[i][1] + _dir[i][1] * rw(i, _n) / 2) for i in range(_n)]      # one bank and the other (which is north: below)
RIV_S = [(RIVC[i][0] - _dir[i][0] * rw(i, _n) / 2, RIVC[i][1] - _dir[i][1] * rw(i, _n) / 2) for i in range(_n)]
if sum(p[1] for p in RIV_N) > sum(p[1] for p in RIV_S): RIV_N, RIV_S = RIV_S, RIV_N
RIVER = RIV_N + RIV_S[::-1]
ISLAND = organic([(1080 + 190 * math.cos(a * math.pi / 10), 1935 + 38 * math.sin(a * math.pi / 10)) for a in range(20)], 8, 3.1, step=25)
def in_water(p): return pip(p[0], p[1], RIVER) and not pip(p[0], p[1], ISLAND)
def bank_line(side, off):   # a line along the river, `off` metres out from its bank on that side
    B = RIV_N if side == 'n' else RIV_S; C = RIVC
    out = []
    for i in range(_n):
        dx, dy = B[i][0] - C[i][0], B[i][1] - C[i][1]; l = math.hypot(dx, dy) or 1
        out.append((B[i][0] + dx / l * off, B[i][1] + dy / l * off))
    return out

def mount_at(p):
    for P, h, nm in MOUNT:
        if pip(p[0], p[1], P): return (P, h)
    return None
def height(x, y):
    """the land: the basin's floor at 18-28 m, lower toward the river (its banks 6-8 m over the water), the mountains
    rising from their feet over 300 m, the hill (cut level along the tunnel's road out to its portals)"""
    h = 22 + 3 * math.sin(x / 650 + .5) * math.cos(y / 580) + 2 * math.sin((x + 2 * y) / 430)
    dr = min(dseg((x, y), RIVC[i], RIVC[i + 1]) for i in range(0, _n - 1, 2))
    if dr < 550: h -= (550 - dr) / 550 * 12
    for P, hm, nm in MOUNT:
        if pip(x, y, P):
            d = dpoly((x, y), P); t = min(1.0, d / 320.0); h += hm * (t * t * (3 - 2 * t))
    if pip(x, y, HILL):
        d = dpoly((x, y), HILL); t = min(1.0, d / 200.0); hm = 140 * (t * t * (3 - 2 * t))
        if abs(x - TUNX(y)) < 40 and d < PORTAL_D + 30: hm = 0   # the cuttings to the portals
        h += hm
    return h
PORTAL_D = 28.0   # the tunnel's portals: this far inside the hill's foot
def TUNX(y): return 950 + 10 * math.sin(y / 300)

# ================================================================ the major roads
MAJ = []
def major(ctrl, k, l, nm, closed=False, raw=False):
    pts = ctrl if raw else spline(ctrl, 12, closed)
    MAJ.append(dict(pts=pts, k=k, l=l, nm=nm)); return MAJ[-1]
LOOP_C = [(420, 700), (700, 560), (950, 640), (1200, 500), (1500, 420), (1800, 480), (2050, 620), (2300, 520), (2600, 600), (2850, 820), (2800, 1100), (2650, 1300), (2780, 1550),
          (2900, 1800), (2880, 2100), (2750, 2350), (2600, 2500), (2450, 2700), (2150, 2650), (1850, 2780), (1500, 2700), (1200, 2800), (900, 2700), (700, 2550), (520, 2600),
          (380, 2400), (330, 2150), (360, 1900), (300, 1650), (420, 1450), (380, 1200), (430, 950)]
LOOP = spline(LOOP_C, 12, True)   # the ring road: along the mountains' foot, in and out with their spurs and valleys
# the mountains: from the ring road out to the box, their foot 70-140 m out from the road (irregular), open where the
# river's valley runs through (east and west); heights by side as round Seoul (north 230 m over the city, south 170 ...)
CEN = (1600, 1580)
def _ang(p): return math.atan2(p[1] - CEN[1], p[0] - CEN[0])
_lo = [LOOP[i] for i in range(0, len(LOOP) - 1, 3)]
_out = []
for i, p in enumerate(_lo):
    a, b = _lo[i - 1], _lo[(i + 1) % len(_lo)]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1; n = (dy / l, -dx / l)
    if pip(p[0] + n[0] * 5, p[1] + n[1] * 5, _lo): n = (-n[0], -n[1])
    d = 95 + 45 * nz(p[0], p[1], 9.3); _out.append((p[0] + n[0] * d, p[1] + n[1] * d))
_near = [min(dseg(q, RIVC[k], RIVC[k + 1]) for k in range(_n - 1)) < 300 for q in _lo]
_runs = []; _cur = []
for i in range(len(_lo)):
    if not _near[i]: _cur.append(i)
    elif _cur: _runs.append(_cur); _cur = []
if _cur:
    if _runs and _runs[0][0] == 0: _runs[0] = _cur + _runs[0]
    else: _runs.append(_cur)
MOUNT = []
BIG = 4000
for run in _runs:
    P = [_out[i] for i in run]
    # out to the box from both ends, round the box the way the run goes
    a0, a1 = _ang(P[0]), _ang(P[-1]); d = (_ang(P[len(P) // 2]) - a0 + 3 * math.pi) % (2 * math.pi) - math.pi   # the run's turning sense
    sgn = 1 if d > 0 else -1
    far = lambda a: (CEN[0] + BIG * math.cos(a), CEN[1] + BIG * math.sin(a))
    span = (a1 - a0) * sgn % (2 * math.pi)
    back = [far(a1 - sgn * (span * k / 120)) for k in range(121)]
    ring_ = P + back
    ring_ = [(max(-80, min(S + 80, x)), max(-80, min(S + 80, y))) for x, y in ring_]
    mid = P[len(P) // 2]
    MOUNT.append((ring_, 230 if mid[1] < 1500 else 170, '한빛산' if mid[1] < 1500 else '남악산'))
major(LOOP, 'secondary', 4, '한빛순환로', raw=True)
major([(1500, 370), (1500, 760), (1520, 1100), (1540, 1450), (1560, 1800), (1585, 2100), (1620, 2450), (1660, 2820)], 'primary', 6, '한빛대로')
major([(360, 960), (900, 905), (1300, 920), (1520, 930), (2000, 980), (2400, 1000), (2900, 1000)], 'primary', 6, '중앙로')
major([(330, 770), (800, 705), (1200, 680), (1500, 700), (1900, 725), (2300, 705), (2850, 790)], 'secondary', 4, '새문로')
major([(1500, 760), (1800, 1000), (2100, 1250), (2400, 1450), (2900, 1660)], 'primary', 6, '새빛로')
major([(TUNX(700), 700), (TUNX(900), 900), (TUNX(1300), 1300), (TUNX(1600), 1600), (TUNX(1900), 1900)], 'secondary', 4, '솔뫼로')
major(organic([(HC[0] + (HRAD + 70) * math.cos(a * math.pi / 12), HC[1] + (HRAD + 70) * .95 * math.sin(a * math.pi / 12)) for a in range(24)], 12, 2.2, step=30) + [None], 'tertiary', 2, '솔뫼산길', raw=True)
MAJ[-1]['pts'] = MAJ[-1]['pts'][:-1] + [MAJ[-1]['pts'][0]]
major([(2250, 460), (2240, 900), (2220, 1250), (2230, 1550), (2250, 1900), (2290, 2250), (2340, 2800)], 'primary', 6, '동빛로')
major(bank_line('n', 70)[::2], 'primary', 6, '강변북로', raw=False)
major(bank_line('s', 70)[::2], 'primary', 6, '강변남로', raw=False)
# the new town south of the river: a grid turned 18 degrees, avenues 520 m apart
TH0 = math.radians(18); U = (math.cos(TH0), math.sin(TH0)); V = (-math.sin(TH0), math.cos(TH0)); GC = (1650, 2420)
SB = bank_line('s', 70)
def south_of_bank(p):   # beyond the south bank's road
    best = min(range(len(SB) - 1), key=lambda i: dseg(p, SB[i], SB[i + 1])); a, b = SB[best], SB[best + 1]
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0
def in_loop(p, m=0): return pip(p[0], p[1], LOOP) and (m == 0 or dpoly(p, LOOP) > m)
SNM_U = ['남강대로', '푸른로', '은하로']; SNM_V = ['새봄로', '다온로', '라온로', '가람로', '누리로']
for i, o in enumerate((-520, 0, 520)):
    c = (GC[0] + V[0] * o, GC[1] + V[1] * o); L = [(c[0] - U[0] * 1800, c[1] - U[1] * 1800), (c[0] + U[0] * 1800, c[1] + U[1] * 1800)]
    for run in clip_keep(L, lambda p: in_loop(p) and south_of_bank(p)): major(extend(run, 8), 'primary' if o == 0 else 'secondary', 6 if o == 0 else 4, SNM_U[i], raw=True)
for i, o in enumerate((-1040, -520, 0, 520, 1040)):
    c = (GC[0] + U[0] * o, GC[1] + U[1] * o); L = [(c[0] - V[0] * 1200, c[1] - V[1] * 1200), (c[0] + V[0] * 1200, c[1] + V[1] * 1200)]
    for run in clip_keep(L, lambda p: in_loop(p) and south_of_bank(p)): major(extend(run, 8), 'secondary', 4, SNM_V[i], raw=True)

# ================================================================ planar graph helpers (crossings, nodes, pruning, faces)
NODES = {}; NIX = {}; NID = [1000]
def node(p):
    key = (round(p[0] / .4), round(p[1] / .4))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            if (key[0] + dx, key[1] + dy) in NIX: return NIX[(key[0] + dx, key[1] + dy)]
    NID[0] += 1; NIX[key] = NID[0]; NODES[NID[0]] = p; return NID[0]
def cross_all(roads):
    """every crossing of two roads put into both as a vertex"""
    G = {}
    for ri, r in enumerate(roads):
        P = r['pts']
        for si in range(len(P) - 1):
            a, b = P[si], P[si + 1]
            for gx in range(int(min(a[0], b[0]) // 50), int(max(a[0], b[0]) // 50) + 1):
                for gy in range(int(min(a[1], b[1]) // 50), int(max(a[1], b[1]) // 50) + 1): G.setdefault((gx, gy), []).append((ri, si))
    cuts = [dict() for _ in roads]; seen = set()
    for cell in G.values():
        for i in range(len(cell)):
            for j in range(i + 1, len(cell)):
                (ra, sa), (rb, sb) = cell[i], cell[j]
                if (ra, sa, rb, sb) in seen: continue
                seen.add((ra, sa, rb, sb))
                if ra == rb and abs(sa - sb) <= 1: continue
                A = roads[ra]['pts']; B = roads[rb]['pts']; x = seg_x(A[sa], A[sa + 1], B[sb], B[sb + 1])
                if x:
                    pt = lerp(A[sa], A[sa + 1], x[0])
                    cuts[ra].setdefault(sa, []).append((x[0], pt)); cuts[rb].setdefault(sb, []).append((x[1], pt))
    for ri, r in enumerate(roads):
        P = r['pts']; out = []
        for si in range(len(P) - 1):
            out.append(P[si])
            for t, pt in sorted(cuts[ri].get(si, [])):
                if 1e-6 < t < 1 - 1e-6: out.append(pt)
        out.append(P[-1]); r['pts'] = out
def to_nodes(roads):
    for r in roads:
        ids = []
        for p in r['pts']:
            n = node(p)
            if not ids or ids[-1] != n: ids.append(n)
        r['ids'] = ids
def edges_of(roads, skip=lambda r, a, b: False):
    E = {}
    for ri, r in enumerate(roads):
        ids = r['ids']
        for a, b in zip(ids, ids[1:]):
            if a == b or skip(r, a, b): continue
            E.setdefault((min(a, b), max(a, b)), ri)
    return E
def prune(E):
    """drop every dead end: edges whose end meets nothing else, until none are left"""
    while True:
        deg = {}
        for (a, b) in E: deg[a] = deg.get(a, 0) + 1; deg[b] = deg.get(b, 0) + 1
        dead = [e for e in E if deg[e[0]] == 1 or deg[e[1]] == 1]
        if not dead: return E
        for e in dead: del E[e]
def faces(E):
    """the faces of the planar graph: rings of nodes, the bounded ones"""
    nb = {}
    for (a, b) in E: nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
    for v in nb: nb[v].sort(key=lambda w: math.atan2(NODES[w][1] - NODES[v][1], NODES[w][0] - NODES[v][0]))
    used = set(); out = []
    for (a, b) in E:
        for u, v in ((a, b), (b, a)):
            if (u, v) in used: continue
            ring = [u]; cu, cv = u, v; ok = True
            while True:
                used.add((cu, cv)); ring.append(cv); L = nb[cv]; i = L.index(cu); w = L[(i - 1) % len(L)]
                cu, cv = cv, w
                if (cu, cv) == (u, v): break
                if len(ring) > 6000: ok = False; break
            if ok: out.append(ring[:-1])
    res = []
    for ring in out:
        P = [NODES[n] for n in ring]; A = area(P)
        res.append((ring, P, A))
    big = max(res, key=lambda f: abs(f[2]))
    sg = -1 if big[2] > 0 else 1
    return [(ring, P) for ring, P, A in res if A * sg > 0 and abs(A) > 50]

# ---- the superblocks: the major roads' faces
cross_all(MAJ); to_nodes(MAJ)
EM = prune(edges_of(MAJ, skip=lambda r, a, b: r['nm'] == '솔뫼로' and pip(*lerp(NODES[a], NODES[b], .5), HILL)))
SUPER = faces(EM)

# ================================================================ districts and the minor streets
def zone_of(p):
    x, y = p
    if not in_loop(p, 0): return 'edge'
    if in_water(p) or pip(x, y, RIVER): return 'river'
    if mount_at(p): return 'edge'
    if dist(p, HC) < HRAD + 40: return 'hill' if not SUPER_MODE[0] else 'villa'
    if south_of_bank(p):
        c = ((x - GC[0]) * V[0] + (y - GC[1]) * V[1])
        if abs(c) < 160: return 'mid'      # along 남강대로: offices and shops
        return 'apt'
    if y > 1500 and x > 1250: return 'apt' if (x > 2100 or y > 1600) else 'cbd'
    if 1250 < x < 2150 and 900 < y < 1500: return 'cbd'
    if y < 930 and 700 < x < 2250: return 'old'
    if x > 2100: return 'villa'
    return 'villa'
SUPER_MODE = [False]
MIN = []
MG = {}   # the major roads' stretches, by 40 m cell: a minor street must not run along one
for r in MAJ:
    P = r['pts']
    for a, b in zip(P, P[1:]):
        for gx in range(int(min(a[0], b[0]) // 40) - 1, int(max(a[0], b[0]) // 40) + 2):
            for gy in range(int(min(a[1], b[1]) // 40) - 1, int(max(a[1], b[1]) // 40) + 2): MG.setdefault((gx, gy), []).append((a, b))
def dmaj(p):
    return min((dseg(p, a, b) for a, b in MG.get((int(p[0] // 40), int(p[1] // 40)), [])), default=1e9)
def hugs(run):   # away from its ends, within 22 m of a major road (it runs along it, not across)
    L = dens(run, 5); tot = sum(dist(a, b) for a, b in zip(L, L[1:])); acc = 0
    for a, b in zip(L, L[1:]):
        acc += dist(a, b)
        if 28 < acc < tot - 28 and dmaj(b) < 22: return True
    return False
def minor_lines(F, z):
    """the minor streets of a superblock (its ring F): two families of lines across it, by district"""
    x0, y0, x1, y1 = bbox(F); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; R2 = max(x1 - x0, y1 - y0) * .8 + 50
    if z == 'cbd': sp, amp, ang, drop = 125, 6, math.radians(3), 0
    elif z == 'old': sp, amp, ang, drop = 62, 26, math.radians(-4), .28
    elif z == 'villa': sp, amp, ang, drop = 58, 30, math.radians(8), .18
    elif z == 'mid': sp, amp, ang, drop = 105, 4, TH0, 0
    elif z == 'apt': sp, amp, ang, drop = 260, 6, TH0 if cy > 2000 else 0, 0
    else: return []
    u = (math.cos(ang), math.sin(ang)); v = (-u[1], u[0]); out = []
    for fam, (d1, d2) in enumerate(((u, v), (v, u))):
        n = int(R2 * 2 / sp) + 1
        for i in range(n):
            o = -R2 + i * sp + R.uniform(-.12, .12) * sp
            base = (cx + d2[0] * o, cy + d2[1] * o)
            L = [(base[0] + d1[0] * s, base[1] + d1[1] * s) for s in range(int(-R2), int(R2) + 1, 15)]
            if amp: L = [(p[0] + d2[0] * amp * nz(p[0], p[1], 5.1 + fam), p[1] + d2[1] * amp * nz(p[0], p[1], 5.1 + fam)) for p in L]
            keep = lambda p: pip(p[0], p[1], F) and dist(p, HC) > HRAD + 55 and not mount_at(p)
            for run in clip_keep(L, keep):
                if dist(run[0], run[-1]) < 25: continue
                run = extend(run, 6); e0, e1 = run[0], run[-1]
                # not alongside a major road: the stretches within 20 m of one (away from the run's two ends, where it
                # meets one) are left out - the rest end at the next crossing (pruned), as the old lanes' T-junctions
                for piece in clip_keep(run, lambda p: dmaj(p) >= 20 or dist(p, e0) < 26 or dist(p, e1) < 26, step=4):
                    if len(piece) > 1 and dist(piece[0], piece[-1]) > 20: out.append(dict(pts=piece[:1] + piece[1:-1][3::4] + piece[-1:], z=z, drop=drop, fam=fam))   # (a point every ~16 m)
    return out
SUPER_MODE[0] = True
for ring, F in SUPER:
    c = (sum(p[0] for p in F) / len(F), sum(p[1] for p in F) / len(F))
    z = zone_of(c)
    for m in minor_lines(F, z):
        k = 'service' if z in ('old', 'villa') and R.random() < .35 else 'residential'
        MIN.append(dict(pts=m['pts'], k=k, l=2 if k == 'residential' else 1, nm='', z=z, drop=m['drop']))

SUPER_MODE[0] = False
# ================================================================ all the roads: crossings, kinds (bridge, tunnel), pruning
ROADS = [dict(r) for r in MAJ] + MIN
for r in ROADS:
    if r['nm'] and r['nm'] != '솔뫼산길': r['pts'] = dens(r['pts'], 15)
def kind_at(r, p):
    if r.get('z') is None and in_water(p): return 'br'
    if r['nm'] == '솔뫼로' and pip(p[0], p[1], HILL) and dpoly(p, HILL) > PORTAL_D: return 'tn'
    return ''
for r in ROADS:   # the bridges' and the tunnel's ends as vertices (bridges reach 15 m past the water)
    if r.get('z') is not None: continue
    P = r['pts']; out = [P[0]]
    def kk(p, r=r): return 'br' if (r['nm'] != '솔뫼로' and (in_water(p) or any(in_water((p[0] + dx, p[1] + dy)) for dx, dy in ((15, 0), (-15, 0), (0, 15), (0, -15))))) else kind_at(r, p)
    for a, b in zip(P, P[1:]):
        ka, kb = kk(a), kk(b)
        if ka != kb:
            lo, hi = a, b
            for _ in range(18):
                m = lerp(lo, hi, .5)
                if kk(m) == ka: lo = m
                else: hi = m
            out.append(lo)
        out.append(b)
    r['pts'] = out; r['kk'] = kk
cross_all(ROADS); to_nodes(ROADS)
# the old town's dropped stretches: a street between two crossings left out, here and there
E = {}
for ri, r in enumerate(ROADS):
    ids = r['ids']; jun = None
    for a, b in zip(ids, ids[1:]):
        if a == b: continue
        E.setdefault((min(a, b), max(a, b)), ri)
cnt = {}
for (a, b) in E: cnt[a] = cnt.get(a, 0) + 1; cnt[b] = cnt.get(b, 0) + 1
for ri, r in enumerate(ROADS):
    if not r.get('drop'): continue
    ids = r['ids']; start = 0
    for i in range(1, len(ids)):
        if cnt.get(ids[i], 0) >= 3 or i == len(ids) - 1:
            if R.random() < r['drop']:
                for a, b in zip(ids[start:i], ids[start + 1:i + 1]): E.pop((min(a, b), max(a, b)), None)
            start = i
E = prune(E)
def ekind(ri, a, b):
    r = ROADS[ri]
    if r.get('z') is not None: return ''
    return r['kk'](lerp(NODES[a], NODES[b], .5))
WAYS = []; WID = [5000]
for ri, r in enumerate(ROADS):
    ids = r['ids']; cur = []; ck = None
    def flush():
        if len(cur) > 1:
            nm = r['nm']
            if ck == 'tn': nm = '솔뫼터널'
            WID[0] += 1; WAYS.append(dict(id=str(WID[0]), k=r['k'], l=r['l'], n=list(cur), nm=nm, br=ck == 'br', tn=ck == 'tn', z=r.get('z'), maj=r.get('z') is None, base=r['nm']))
    for a, b in zip(ids, ids[1:]):
        e = (min(a, b), max(a, b))
        if a == b: continue
        if E.get(e) != ri: flush(); cur = []; ck = None; continue
        k = ekind(ri, a, b)
        if cur and k != ck: flush(); cur = [a]
        if not cur: cur = [a]
        ck = k; cur.append(b)
    flush()
# the bridges' names (by where they cross)
BRN = [('서빛대교', 430), ('한빛대교', 1570), ('동빛대교', 2250), ('남강대교', 2700)]
for w in WAYS:
    if w['br']:
        mx = sum(NODES[n][0] for n in w['n']) / len(w['n'])
        w['nm'] = min(BRN, key=lambda b: abs(b[1] - mx))[0]
# the minor streets' names: after a major road they leave from, numbered (…로12길)
at = {}
for w in WAYS:
    if w['maj'] and not w['br'] and not w['tn']:
        for n in w['n']: at.setdefault(n, w['base'])
num = {}
for w in WAYS:
    if w['maj']: continue
    base = None
    for n in (w['n'][0], w['n'][-1]) + tuple(w['n']):
        if n in at: base = at[n]; break
    if not base:
        m = NODES[w['n'][0]]; base = min((x for x in WAYS if x['maj'] and not x['br'] and not x['tn']), key=lambda x: min(dist(m, NODES[q]) for q in x['n'][::4]))['base']
    base = base if base.endswith('로') else base.replace('길', '') + '로' if not base.endswith('대로') else base
    num[base] = num.get(base, 0) + 1; w['nm'] = '%s%d길' % (base, num[base] * 2 - R.randint(0, 1))
# signals: where three arms of avenues and streets meet or more
arms = {}
for (a, b), ri in E.items():
    r = ROADS[ri]
    if r.get('z') is None and r['k'] in ('primary', 'secondary'): arms[a] = arms.get(a, 0) + 1; arms[b] = arms.get(b, 0) + 1
SIG = set(n for n, c in arms.items() if c >= 3)

# ================================================================ blocks and their buildings
EF = {e: ri for e, ri in E.items() if not (ekind(ri, *e) == 'tn')}
BLOCKS = faces(dict(EF))
def hw_of(ri):
    r = ROADS[ri]; return r['l'] * 1.7 + (4.6 if r['k'] != 'service' else 1.8)
BLDS = []; POIS = []; PARKS = []; PLAZAS = []; TREES = []; WOODS = []; MONU = []; FRONT = []
WORD = ['한빛', '솔내', '다온', '새봄', '미소', '온누리', '푸른', '하나', '늘봄', '가온', '청솔', '은하', '소망', '해든', '나래', '라온', '별빛', '보람', '미르', '아라', '마루', '단비', '고운', '새길', '참', '빛고을', '꿈나무', '한마음', '들꽃', '여울']
SHOP = [('약국', 'pharmacy'), ('커피', 'cafe'), ('분식', 'restaurant'), ('치킨', 'restaurant'), ('내과', 'doctors'), ('치과', 'dentist'), ('마트', 'supermarket'),
        ('편의점', 'convenience'), ('베이커리', 'bakery'), ('미용실', 'hairdresser'), ('안경', 'optician'), ('서점', 'books'), ('꽃집', 'florist'), ('부동산', 'estate_agent'),
        ('학원', 'school'), ('피트니스', 'fitness_centre'), ('국밥', 'restaurant'), ('반점', 'restaurant'), ('정육점', 'butcher'), ('세탁소', 'laundry'), ('한의원', 'doctors'), ('소아과', 'doctors'), ('김밥', 'restaurant'), ('카페', 'cafe')]
usednm = set()
def shopname():
    for _ in range(20):
        w, (t, k) = R.choice(WORD), R.choice(SHOP); nm = w + t
        if nm not in usednm: usednm.add(nm); return nm, k
    return '%s%s %d호점' % (w, t, R.randint(2, 9)), k
def poi(p, nm, k): POIS.append(dict(x=round(p[0], 1), y=round(p[1], 1), nm=nm, k=k, sh=0))
def rect(o, u, v, a0, a1, b0, b1): return [(o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b) for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))]
def overlap(A, B):   # two convex quads
    for P in (A, B):
        for i in range(4):
            a, b = P[i], P[(i + 1) % 4]; nx, ny = b[1] - a[1], a[0] - b[0]
            pa = [nx * q[0] + ny * q[1] for q in A]; pb = [nx * q[0] + ny * q[1] for q in B]
            if max(pa) < min(pb) or max(pb) < min(pa): return False
    return True
apt_names = ['솔내마을', '한빛그린', '새빛타운', '남강리버', '다온파크', '푸른숲', '은하수', '청솔', '라온힐스', '해든뜰', '가온누리', '하늘채움', '여울마을', '별빛마을', '미르힐', '아라뷰']
apt_i = [0]; schools = ['솔내초등학교', '한빛중학교', '새빛초등학교', '남강고등학교', '다온초등학교', '푸른중학교', '은하초등학교']
SPECIAL = {}
def nearest_block(p, zs):
    best = None
    for bi, (ring, F) in enumerate(BLOCKS):
        c = (sum(q[0] for q in F) / len(F), sum(q[1] for q in F) / len(F))
        if zone_of(c) not in zs or bi in SPECIAL or abs(area(F)) < 4000: continue
        d = dist(c, p)
        if not best or d < best[0]: best = (d, bi)
    return best[1] if best else None
for tgt, what, zs in (((1560, 860), 'hall', ('old', 'cbd')), ((1150, 800), 'market', ('old',)), ((1850, 1330), 'park', ('cbd',)), ((2050, 2350), 'park2', ('apt', 'mid'))):
    b = nearest_block(tgt, zs)
    if b is not None: SPECIAL[b] = what
for bi, (ring, F) in enumerate(BLOCKS):
    A = area(F); sgn = 1 if A > 0 else -1; c = (sum(q[0] for q in F) / len(F), sum(q[1] for q in F) / len(F)); z = zone_of(c)
    if z in ('river', 'edge', 'hill'): continue
    # each edge of the ring: its road's half width (and the kerb and footway), its inward normal
    ED = []
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]; ri = E.get((min(a, b), max(a, b)))
        if ri is None: continue
        A_, B_ = NODES[a], NODES[b]; L = dist(A_, B_)
        if L < .5: continue
        u = ((B_[0] - A_[0]) / L, (B_[1] - A_[1]) / L); n = (-u[1] * sgn, u[0] * sgn)
        if not pip(A_[0] + u[0] * L / 2 + n[0] * 2, A_[1] + u[1] * L / 2 + n[1] * 2, F): n = (-n[0], -n[1])
        ED.append((A_, B_, u, n, L, hw_of(ri)))
    def ok(Q, extra=0.6):
        for q in Q + [((Q[0][0] + Q[2][0]) / 2, (Q[0][1] + Q[2][1]) / 2)]:
            if not pip(q[0], q[1], F): return False
        for q in Q:
            for (a, b, u, n, L, hw) in ED:
                if abs(q[0] - a[0]) > 80 + L or abs(q[1] - a[1]) > 80 + L: continue
                if dseg(q, a, b) < hw + extra: return False
        return True
    placed = []
    def put(Q, extra=0.6):
        if not ok(Q, extra): return False
        for P in placed:
            if overlap(P, Q): return False
        placed.append(Q); return True
    sp = SPECIAL.get(bi)
    if sp in ('park', 'park2'):
        PARKS.append(F)
        x0, y0, x1, y1 = bbox(F)
        for k in range(int(abs(A) / 500)):
            p = (R.uniform(x0, x1), R.uniform(y0, y1))
            if pip(p[0], p[1], F) and min(dseg(p, e[0], e[1]) for e in ED) > 12: TREES.append(p)
        poi(c, '한빛중앙공원' if sp == 'park' else '남강근린공원', 'park'); continue
    if sp == 'hall':   # the city hall: back from the longest edge, a plaza before it
        a, b, u, n, L, hw = max(ED, key=lambda e: e[4]); m = lerp(a, b, .5)
        for depth in (45, 35, 25):
            Q = rect(m, u, n, -min(30, L / 2 - 10), min(30, L / 2 - 10), hw + depth, hw + depth + 28)
            if put(Q):
                BLDS.append(dict(p=Q, h=42.9, k='public', nm='한빛시청', lv='13', rc='#7f8f99'))
                PLAZAS.append(rect(m, u, n, -min(34, L / 2 - 6), min(34, L / 2 - 6), hw + 1, hw + depth - 2))
                MONU.append(dict(x=round(m[0] + n[0] * (hw + depth / 2), 1), y=round(m[1] + n[1] * (hw + depth / 2), 1), nm='한빛 시민상'))
                poi((m[0] + n[0] * (hw + 2), m[1] + n[1] * (hw + 2)), '한빛시청', 'townhall'); break
        z = 'cbd'
    if z == 'apt':
        nm = apt_names[apt_i[0] % len(apt_names)]; apt_i[0] += 1; num2 = 101
        PARKS.append(F)
        x0, y0, x1, y1 = bbox(F)
        if schools and apt_i[0] % 3 == 1 and abs(A) > 30000:
            for (a, b, u, n, L, hw) in sorted(ED, key=lambda e: -e[4])[:1]:
                m = lerp(a, b, .5)
                Q = rect(m, u, n, -35, 35, hw + 6, hw + 24); Q2 = rect(m, u, n, -35, 35, hw + 28, hw + 80)
                if put(Q, 2) and put(Q2, 2):
                    sn = schools.pop(0); BLDS.append(dict(p=Q, h=13.2, k='school', nm=sn, lv='4', bc='#c9b79a')); PLAZAS.append(Q2); poi((m[0] + n[0] * (hw + 3), m[1] + n[1] * (hw + 3)), sn, 'school')
        y = y0 + 22
        while y < y1 - 20:
            x = x0 + 14 + R.uniform(0, 10)
            while x < x1 - 30:
                Lb = R.choice([48, 56, 64]); Q = [(x, y), (x + Lb, y), (x + Lb, y + 14), (x, y + 14)]
                if put(Q, 7):
                    BLDS.append(dict(p=Q, h=0, k='apartments', nm='%s %d동' % (nm, num2), lv=str(R.randint(15, 25)))); num2 += 1
                    TREES.append((x + Lb / 2 + R.uniform(-15, 15), y + 28 + R.uniform(-3, 3)))
                    x += Lb + 16
                else: x += 10
            y += 42
        if num2 > 101: poi(c, nm + '아파트', 'apartments')
        continue
    if sp == 'market': fr, dp, lv, gap = (7, 9), (10, 12), lambda: 2, .6
    elif z == 'cbd': fr, dp, lv, gap = (34, 50), (26, 38), lambda: R.choice([12, 15, 18, 20, 24, 28, 32, 40]), 7
    elif z == 'mid': fr, dp, lv, gap = (18, 28), (18, 24), lambda: R.choice([6, 8, 10, 12, 15, 20]), 2
    elif z == 'old': fr, dp, lv, gap = (9, 15), (10, 15), lambda: R.choice([2, 3, 3, 4, 5, 6]), .8
    else: fr, dp, lv, gap = (10, 14), (12, 16), lambda: R.randint(3, 5), 1
    # the ring's edges in runs (one street's side, while it bends less than 25 degrees a step), lots along each run
    RUNS = []
    for e in ED:
        if RUNS and RUNS[-1][-1][5] == e[5] and RUNS[-1][-1][2][0] * e[2][0] + RUNS[-1][-1][2][1] * e[2][1] > .9 and dist(RUNS[-1][-1][1], e[0]) < .5: RUNS[-1].append(e)
        else: RUNS.append([e])
    def at(run, t):   # the point t along the run, its way and its inward normal
        for (a, b, u, n, L, hw) in run:
            if t <= L: return (a[0] + u[0] * t, a[1] + u[1] * t), u, n
            t -= L
        a, b, u, n, L, hw = run[-1]; return b, u, n
    for row in (0, 1):
        for run in RUNS:
            hw = run[0][5]; Lr = sum(e[4] for e in run); t = 0
            while t < Lr - 5:
                f = R.uniform(*fr); d = R.uniform(*dp); s0 = (row and dp[1] + 3) or (R.uniform(0, 1.2) if z != 'cbd' else R.uniform(3, 7))
                m, u, n = at(run, t + f / 2); o = (m[0] - u[0] * f / 2, m[1] - u[1] * f / 2)
                Q = rect(o, u, n, gap / 2, f - gap / 2, hw + .6 + s0, hw + .6 + s0 + d)
                if put(Q):
                    L_ = lv(); k = {'cbd': 'office', 'mid': R.choice(['office', 'retail', 'commercial']), 'old': R.choice(['retail', 'house', 'residential', 'retail'])}.get(z, R.choice(['house', 'apartments', 'residential']))
                    if sp == 'market': k = 'retail'
                    nm = ''
                    if z == 'cbd' and L_ >= 18 and row == 0: nm = R.choice(WORD) + R.choice(['타워', '빌딩', '센터', '스퀘어', '파이낸스', '플라자'])
                    BLDS.append(dict(p=Q, h=0, k=k, nm=nm, lv=str(L_)))
                    fp = (m[0] + n[0] * (hw + .6 + s0 - 1.5), m[1] + n[1] * (hw + .6 + s0 - 1.5))
                    if row == 0:
                        FRONT.append((len(BLDS) - 1, fp))
                        if (z in ('mid', 'old') and R.random() < .45) or (z == 'cbd' and R.random() < .3) or (z == 'villa' and R.random() < .07):
                            sn, sk = shopname(); poi(fp, sn, sk)
                        if nm: poi(fp, nm, 'office')
                    t += f
                else: t += 3
    if sp == 'market': poi(c, '한빛시장', 'marketplace')
    if z in ('old', 'villa', 'mid') and abs(A) > 9000 and R.random() < .5:
        x0, y0, x1, y1 = bbox(F); m = 0
        for k in range(30):   # a yard or car park inside
            p = (R.uniform(x0, x1), R.uniform(y0, y1)); Q = [(p[0] - 9, p[1] - 7), (p[0] + 9, p[1] - 7), (p[0] + 9, p[1] + 7), (p[0] - 9, p[1] + 7)]
            if ok(Q, 3) and not any(overlap(P, Q) for P in placed): PLAZAS.append(Q); placed.append(Q); m += 1
            if m >= 2: break
for b in BLDS: b['h'] = b['h'] or round(int(b['lv']) * 3.3, 1); b['p'] = [[round(p[0], 1), round(p[1], 1)] for p in b['p']]

# ================================================================ green: mountains, the hill, the banks, the land past the ring road
for P, h, nm in MOUNT:
    WOODS.append(P)
    x0, y0, x1, y1 = bbox(P)
    for k in range(int(abs(area(P)) / 6000)):
        p = (R.uniform(max(-40, x0), min(S + 40, x1)), R.uniform(max(-40, y0), min(S + 40, y1)))
        if pip(p[0], p[1], P) and dpoly(p, P) > 8: TREES.append(p)
WOODS.append(HILL)
for k in range(220):
    p = (HC[0] + R.uniform(-HRAD, HRAD), HC[1] + R.uniform(-HRAD, HRAD))
    if pip(p[0], p[1], HILL) and dpoly(p, HILL) > 10: TREES.append(p)
PARKS.append(organic([(HC[0] + (HRAD + 50) * math.cos(a * math.pi / 12), HC[1] + (HRAD + 50) * .95 * math.sin(a * math.pi / 12)) for a in range(24)], 8, 2.2, step=30))
poi((HC[0], HC[1] + HRAD + 60), '솔뫼산', 'attraction')
# the parks along the banks: between the bank's road and the water
for side in ('n', 's'):
    A_ = bank_line(side, 70 - 13); B_ = bank_line(side, 4)
    keep = lambda p: in_loop(p, 30)
    for i0 in range(0, _n - 3, 5):
        seg_a = A_[i0:i0 + 6]; seg_b = B_[i0:i0 + 6]
        if all(keep(p) for p in seg_a): PARKS.append(seg_a + seg_b[::-1])
        for q in seg_a[::3]:
            if keep(q): TREES.append(q)
poi(lerp(bank_line('n', 35)[_n // 3], bank_line('n', 35)[_n // 3], 0), '한빛강공원', 'park'); poi(bank_line('s', 35)[_n // 2], '남강공원', 'park')
ISL = ISLAND
# past the ring road: grass up to the box (a ring cut open to the loop and back: a 'keyhole', one shape with no hole)
LO = offset(LOOP, 0); lo_out = []
for i in range(0, len(LOOP) - 1, 3):
    a, b = LOOP[max(0, i - 1)], LOOP[min(len(LOOP) - 1, i + 1)]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1
    n = (dy / l, -dx / l)
    if pip(LOOP[i][0] + n[0] * 5, LOOP[i][1] + n[1] * 5, LOOP): n = (-n[0], -n[1])
    lo_out.append((LOOP[i][0] + n[0] * 24, LOOP[i][1] + n[1] * 24))
j0 = min(range(len(lo_out)), key=lambda i: lo_out[i][1])
ring2 = lo_out[j0:] + lo_out[:j0 + 1]
if area(ring2) > 0: ring2 = ring2[::-1]
top = ring2[0]
PARKS.append([(top[0], -60), (-60, -60), (-60, S + 60), (S + 60, S + 60), (S + 60, -60), (top[0] + .5, -60)] + [(top[0] + .5, top[1])] + ring2[::-1][:-1] + [(top[0], top[1])])

# ================================================================ places, stations, stops
def near_node(p, need=3):
    deg = {}
    for (a, b) in E: deg[a] = deg.get(a, 0) + 1; deg[b] = deg.get(b, 0) + 1
    return min((n for n in deg if deg[n] >= need), key=lambda n: dist(NODES[n], p))
STOPS = []; EXITS = []
for nm, p in (('시청역', (1500, 700)), ('중앙역', (1520, 930)), ('새빛역', (2220, 1220)), ('강변역', (1555, 1640)), ('남강역', (1620, 2420)), ('솔내역', (950, 905)), ('동빛역', (2245, 1000))):
    q = NODES[near_node(p)]; poi((q[0] + 15, q[1] + 15), nm, 'station')
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))): EXITS.append(dict(x=round(q[0] + sx * 17, 1), y=round(q[1] + sy * 15, 1), nm='', ref=str(k + 1)))
for nm, k, p in (('한빛중앙병원', 'hospital', (1800, 1150)), ('한빛경찰서', 'police', (1200, 760)), ('한빛소방서', 'fire_station', (2400, 800)), ('한빛우체국', 'post_office', (1650, 820)),
                 ('한빛아트센터', 'theatre', (1950, 1400)), ('한빛도서관', 'library', (700, 1000)), ('남강터미널', 'bus_station', (1400, 2500)), ('한빛호텔', 'hotel', (1700, 1050)), ('남강병원', 'hospital', (2000, 2500))):
    if not FRONT: break
    bi, fp = min(FRONT, key=lambda f: dist(f[1], p)); BLDS[bi]['nm'] = nm; poi(fp, nm, k)
named = [q for q in POIS if q['k'] in ('townhall', 'station', 'hospital', 'police', 'fire_station', 'post_office', 'theatre', 'library', 'bus_station', 'hotel', 'school', 'marketplace', 'park', 'apartments')]
for w in WAYS:
    if w['k'] != 'primary' or w['br'] or w['tn']: continue
    P = [NODES[n] for n in w['n']]; Lr = 0
    for a, b in zip(P, P[1:]):
        sl = dist(a, b); Lr += sl
        if Lr > 380 and sl > 5:
            Lr = 0; ux, uy = (b[0] - a[0]) / sl, (b[1] - a[1]) / sl; e = w['l'] * 1.7 + 2.5
            for sg in (1, -1):
                X, Y = (a[0] + b[0]) / 2 - uy * e * sg, (a[1] + b[1]) / 2 + ux * e * sg
                nr = min(named, key=lambda q: (q['x'] - X) ** 2 + (q['y'] - Y) ** 2)
                STOPS.append(dict(x=round(X, 1), y=round(Y, 1), nm=nr['nm'] if (nr['x'] - X) ** 2 + (nr['y'] - Y) ** 2 < 300 ** 2 else w['nm'] + '입구'))

# ================================================================ the water: one shape for the river (beyond the box: the region clips it), its island
WATER = [[round(p[0], 1), round(p[1], 1)] for p in RIVER]
ISLANDS = [[round(p[0], 1), round(p[1], 1)] for p in ISLAND]

# ================================================================ write the tiles
tiles = {}
def tile_of(x, y): return (min(2, max(0, int(x // T))), min(2, max(0, int(y // T))))
def T_(k): return tiles.setdefault(k, dict(nodes={}, ways=[], blds=[], parks=[], plazas=[], water=[], islands=[], woods=[], trees=[], sig=[], restr=[], pois=[], stops=[], exits=[], monu=[], walls=[], arrows=[], lines=[], gp=[]))
for i in range(3):
    for j in range(3): T_((i, j))
R1 = lambda p: [round(p[0], 1), round(p[1], 1)]
for w in WAYS:
    for t in set(tile_of(*NODES[n]) for n in w['n']):
        tt = T_(t); tt['ways'].append(dict(id=w['id'], k=w['k'], l=w['l'], o=0, n=w['n'], nm=w['nm'], br=int(w['br']), tn=int(w['tn']), ly=1 if w['br'] else (-1 if w['tn'] else 0)))
        for n in w['n']: tt['nodes'][str(n)] = R1(NODES[n])
for n in SIG:
    if any(n in w['n'] for w in WAYS): T_(tile_of(*NODES[n]))['sig'].append(n)
cen = lambda P: (sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P))
for b in BLDS: T_(tile_of(*cen(b['p'])))['blds'].append(b)
for k, L in (('parks', PARKS), ('plazas', PLAZAS), ('woods', WOODS)):
    for P in L: T_(tile_of(*cen(P)))[k].append([R1(p) for p in P])
for p in TREES:
    if -30 < p[0] < S + 30 and -30 < p[1] < S + 30: T_(tile_of(*p))['trees'].append(R1(p))
for k, L in (('pois', POIS), ('stops', STOPS), ('exits', EXITS), ('monu', MONU)):
    for q in L: T_(tile_of(q['x'], q['y']))[k].append(q)
for t in tiles.values(): t['water'].append(dict(id=1, p=WATER)); t['islands'].append(dict(id=2, p=ISLANDS))
for (i, j), t in tiles.items():
    vals = [int(round(height(i * T + gx * 50, j * T + gy * 50) * 10)) for gy in range(21) for gx in range(21)]
    t['z'] = [21, vals[0]] + [vals[k] - vals[k - 1] for k in range(1, len(vals))]
os.makedirs(OUT, exist_ok=True)
for (i, j), t in tiles.items():
    with gzip.open(os.path.join(OUT, '%d_%d.json.gz' % (i, j)), 'wt', encoding='utf-8') as f: json.dump(t, f, ensure_ascii=False, separators=(',', ':'))
ring = lambda x0, y0, x1, y1: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
MIDR = 1900
areas = [dict(id=1, lv=4, nm='한빛시', rings=[ring(-500, -500, S + 500, S + 500)]),
         dict(id=11, lv=6, nm='솔뫼구', rings=[ring(-500, -500, 1250, MIDR)]), dict(id=12, lv=6, nm='중앙구', rings=[ring(1250, -500, 2150, MIDR)]),
         dict(id=13, lv=6, nm='새빛구', rings=[ring(2150, -500, S + 500, MIDR)]), dict(id=14, lv=6, nm='남강구', rings=[ring(-500, MIDR, S + 500, S + 500)])]
q = NODES[near_node((1520, 930))]
IX = dict(W=126.95, N=37.58, kx=88239.14452632681, ky=110540, T=1000.0, nx=3, ny=3, tiles=[[i, j, 0, 0] for i in range(3) for j in range(3)], areas=areas,
          credit='가상 도시 한빛시 (Mini-Taxi)', fake=1, start=[round(q[0], 1), round(q[1] + 40, 1)], name='한빛시')
json.dump(IX, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(WAYS), 'ways', len(BLDS), 'buildings', len(POIS), 'places', len(STOPS), 'stops', len(SIG), 'signals', len(SUPER), 'superblocks', len(BLOCKS), 'blocks',
      sum(1 for w in WAYS if w['br']), 'bridge ways', sum(1 for w in WAYS if w['tn']), 'tunnel ways')
