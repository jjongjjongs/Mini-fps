// city.js — lays out the city: a river with bridges and riverside expressways, arterial roads, local streets, and districts
// filled the way a Korean city is (apartment complexes, office towers downtown, shopping streets, brick villas, a market,
// parks, schools, a hospital, subway stations). One tile is 5 m; the map is 256 x 256 tiles (1.28 km a side).
'use strict';
(function () {
  /* the capital region, squeezed: a 3 x 3 grid of 256-tile cells (768 tiles, 3.84 km a side). Seoul fills the middle cell;
     around it, satellite towns where they lie on a real map - Ilsan (Goyang) north-west, Suwon south, Bundang (Seongnam)
     south-east - and green belt (개발제한구역): wooded hills and paddy fields. Two lines of trunk road each way run along the
     cell borders, the ring round Seoul included; the Han runs right across. */
  var TN = 256, GN = 768, T = { GRASS: 0, ROAD: 1, WALK: 2, WATER: 3, LOT: 4, BLD: 5, PATH: 6, BRIDGE: 7, BANK: 8, FOREST: 9, FIELD: 10 };
  MT.T = T; MT.N = GN; MT.TN = TN;
  // traffic drives on the right. Arterial roads have two lanes each way, local streets one.
  var AX = [24, 88, 152, 216], AY = [24, 88, 128, 168, 216], RIVER = [140, 156];   // Seoul's arterial centre lines; the river's rows (in its cell)
  var SEOUL = { name: '서울', cx: 1, cy: 1, river: true, hill: true, AX: AX, AY: AY,
    bandsX: [[0, 20], [28, 83], [92, 147], [156, 211], [220, 255]], bandsY: [[20, 19], [28, 83], [92, 123], [132, 163], [172, 211], [220, 255]],
    /* laid out the way Seoul is, west to east and north to south (squeezed): north of the Han - Sinchon and Hongdae,
       Gyeongbokgung with the Bugaksan ridge behind it, Jongno's offices, City Hall and Seoul Station along Sejong-daero,
       Namsan with its tower; in the river, Yeouido; south of it - Banpo's apartments, Gangnam's office towers along
       Teheran-ro, Samseong (COEX), Jamsil (Lotte World Tower, Seokchon Lake), Olympic Park. 'none' blocks are built by hand. */
    plan: { 1: ['villa', 'shops', 'none', 'downtown', 'villa'], 2: ['villa', 'campus', 'none', 'none', 'apt'], 4: ['apt', 'apt', 'office', 'office', 'none'], 5: ['villa', 'school', 'apt', 'apt', 'park'] } };
  var SAT_AY = [24, 88, 152, 216], SAT_BY = [[0, 19], [28, 83], [92, 147], [156, 211], [220, 255]];
  var TOWNS = [SEOUL,
    { name: '일산', cx: 0, cy: 0, AX: AX, AY: SAT_AY, bandsX: SEOUL.bandsX, bandsY: SAT_BY, apt: ['후곡', '강촌', '문촌', '백마', '호수'],
      plan: { 1: ['villa', 'apt', 'apt', 'park', 'apt'], 2: ['apt', 'shops', 'office', 'park', 'apt'], 3: ['apt', 'apt', 'shops', 'apt', 'villa'] },
      hall: '일산동구청', stations: [[88, 88, '정발산역', '#ef7c1c'], [152, 152, '주엽역', '#ef7c1c']] },
    { name: '수원', cx: 1, cy: 2, AX: AX, AY: SAT_AY, bandsX: SEOUL.bandsX, bandsY: SAT_BY, apt: ['매탄', '영통', '화서', '권선', '팔달'],
      plan: { 1: ['villa', 'market', 'downtown', 'villa', 'villa'], 2: ['apt', 'shops', 'downtown', 'market', 'apt'], 3: ['apt', 'school', 'apt', 'villa', 'apt'] },
      hall: '수원시청', stations: [[88, 88, '수원역', '#0052a4'], [152, 152, '수원시청역', '#f5a200']] },
    { name: '분당', cx: 2, cy: 2, AX: AX, AY: SAT_AY, bandsX: SEOUL.bandsX, bandsY: SAT_BY, apt: ['시범', '느티', '상록', '파크뷰', '정든'],
      plan: { 1: ['apt', 'apt', 'office', 'apt', 'apt'], 2: ['apt', 'shops', 'office', 'shops', 'apt'], 3: ['villa', 'apt', 'school', 'apt', 'apt'] },
      hall: '분당구청', stations: [[88, 88, '서현역', '#f5a200'], [152, 88, '정자역', '#d4003b']] }];
  MT.towns = TOWNS;
  var ZONES = { villa: 1, market: 2, downtown: 3, campus: 4, shops: 5, park: 6, apt: 7, office: 8, school: 9 };

  /* one town, laid out in its own 256-tile cell (the code below is the old one-city map, unchanged but for what each town
     sets: its roads, its districts, the river and hill for Seoul, its stations) */
  function makeTown(seed, TW) {
    var N = TN, OX = TW.cx * TN, AX = TW.AX, AY = TW.AY;
    var R = MT.rng(seed || 7), t = new Uint8Array(N * N), hdir = new Int8Array(N * N), vdir = new Int8Array(N * N), mark = new Uint8Array(N * N), zone = new Uint8Array(N * N);
    var C = { N: N, t: t, hdir: hdir, vdir: vdir, mark: mark, zone: zone, roads: [], blds: [], props: [], places: [], stations: [], lights: [], R: R, parked: [] };
    var at = function (x, y) { return x < 0 || y < 0 || x >= N || y >= N ? -1 : t[y * N + x]; };
    var set = function (x, y, v) { if (x >= 0 && y >= 0 && x < N && y < N) t[y * N + x] = v; };
    var rect = function (x0, y0, x1, y1, v) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) set(x, y, v); };
    C.at = at; C.set = set;

    // ground: grass; a wooded hill along the north edge
    rect(0, 0, N - 1, N - 1, T.GRASS);
    var y, x; if (TW.hill) for (y = 0; y < 20; y++) for (x = 0; x < N; x++) if (y < 14 + Math.sin(x * .07) * 4 + Math.sin(x * .19) * 2) set(x, y, T.FOREST);
    // the river, its concrete banks and the riverside park strips
    /* the Han: in the west it widens round Yeouido (an island between the main stream and the narrow Saetgang) */
    var widen = function (x) { var a = Math.min(1, Math.max(0, (x - 8) / 12)), b = Math.min(1, Math.max(0, (110 - x) / 14)); return Math.round(7 * Math.min(a, b)); };
    C.riverY = function (x) { var w = Math.round(Math.sin((x + OX) * .02) * 2), e = widen(x); return [RIVER[0] + w - e, RIVER[1] + w + e]; };
    if (TW.river) for (x = 0; x < N; x++) { var rv = C.riverY(x); for (y = rv[0] - 3; y <= rv[1] + 3; y++) set(x, y, y < rv[0] || y > rv[1] ? T.GRASS : T.WATER); set(x, rv[0] - 1, T.BANK); set(x, rv[1] + 1, T.BANK); }
    if (TW.river) { for (y = 138; y <= 158; y++) for (x = 28; x <= 86; x++) set(x, y, y === 138 || y === 158 || x === 28 || x === 86 ? T.BANK : T.GRASS); }   // Yeouido

    // ---- roads ----
    function road(axis, c, a, b, L, sw, kind) {   // axis 'h': along x at row c (rows c-L .. c+L-1); 'v': along y at column c
      var rd = { axis: axis, c: c, a: a, b: b, L: L, sw: sw, kind: kind }; C.roads.push(rd);
      for (var s = a; s <= b; s++) for (var k = -L - sw; k < L + sw; k++) {
        var x = axis === 'h' ? s : c + k, y = axis === 'h' ? c + k : s, cur = at(x, y); if (cur < 0) continue;
        var isRoad = k >= -L && k < L, i = y * N + x;
        if (cur === T.WATER || cur === T.BANK || cur === T.BRIDGE) { if (isRoad || cur !== T.BRIDGE) t[i] = T.BRIDGE; }   // a bridge: road and its footways on a deck
        else if (isRoad) t[i] = T.ROAD; else if (cur !== T.ROAD) t[i] = T.WALK;
        if (isRoad) { if (axis === 'h') hdir[i] = k >= 0 ? 1 : -1; else vdir[i] = k >= 0 ? -1 : 1; }   // right-hand traffic: eastbound on the south half, northbound on the east half
      }
      return rd;
    }
    AY.forEach(function (c) { road('h', c, 0, N - 1, 2, 2, 'art'); });
    AX.forEach(function (c) { road('v', c, 0, N - 1, 2, 2, 'art'); });
    // the river cuts the roads that are not bridges: only three avenues cross it
    var bridges = [88, 152, 216];
    if (TW.river) AX.forEach(function (c) { if (bridges.indexOf(c) >= 0) return; for (var yy = 128 + 4; yy < 168 - 4; yy++) for (var k = -4; k < 4; k++) { var i = yy * N + c + k; vdir[i] = 0; var rv = C.riverY(c + k); t[i] = yy >= rv[0] && yy <= rv[1] ? T.WATER : yy === rv[0] - 1 || yy === rv[1] + 1 ? T.BANK : T.GRASS; } });
    if (TW.river) { road('v', 56, 124, 171, 2, 2, 'art'); road('h', 148, 29, 85, 1, 1, 'loc'); }   // Mapo Bridge onto Yeouido, and Yeouido's main street
    // the north edge road stops at the hill
    for (y = 0; y < 20; y++) for (x = 0; x < N; x++) { var i0 = y * N + x; if (y < 20 && (vdir[i0]) && y < 20 - 0) { /* avenues climb into the hill: keep them as roads */ } }

    // ---- districts: each superblock between arterials gets a character ----
    var bandsX = TW.bandsX, bandsY = TW.bandsY, plan = TW.plan;   // row of superblocks (by y band) -> district per x band
    C.zoneName = ['', 'villa', 'market', 'downtown', 'campus', 'shops', 'park', 'apt', 'office', 'school'];
    var blocks = [];
    Object.keys(plan).forEach(function (byk) { var by = bandsY[byk]; plan[byk].forEach(function (d, bx) { var bxr = bandsX[bx]; blocks.push({ x0: bxr[0], x1: bxr[1], y0: by[0], y1: by[1], d: d }); }); });

    // local streets inside a superblock, then the lots between them
    function locals(b, sx, sy) {
      var xs = [], ys = [];
      if (sx) for (var x = b.x0 + sx; x <= b.x1 - sx + 2; x += sx) xs.push(x);
      if (sy) for (var y = b.y0 + sy; y <= b.y1 - sy + 2; y += sy) ys.push(y);
      var hit = function (axis, c, s0) { return axis === 'v' ? (hdir[s0 * N + c] && !vdir[s0 * N + c]) : (vdir[c * N + s0] && !hdir[c * N + s0]); };   /* reaches an avenue's lanes */
      xs.forEach(function (c) { var a0 = b.y0 - 2, a1 = b.y1 + 2; if (hit('v', c, b.y0 - 6)) a0 = b.y0 - 6; if (hit('v', c, b.y1 + 6)) a1 = b.y1 + 6; road('v', c, a0, a1, 1, 1, 'loc'); }); ys.forEach(function (c) { var a0 = b.x0 - 2, a1 = b.x1 + 2; if (hit('h', c, b.x0 - 6)) a0 = b.x0 - 6; if (hit('h', c, b.x1 + 6)) a1 = b.x1 + 6; road('h', c, a0, a1, 1, 1, 'loc'); });   /* streets run on across the avenue's lanes, so where they meet is a real junction */
      var cx = [b.x0].concat(xs.map(function (c) { return c + 2; })), ex = xs.map(function (c) { return c - 3; }).concat([b.x1]), cy = [b.y0].concat(ys.map(function (c) { return c + 2; })), ey = ys.map(function (c) { return c - 3; }).concat([b.y1]);
      var lots = []; for (var i = 0; i < cx.length; i++) for (var j = 0; j < cy.length; j++) if (ex[i] - cx[i] >= 3 && ey[j] - cy[j] >= 3) lots.push({ x0: cx[i], y0: cy[j], x1: ex[i], y1: ey[j] });
      return lots;
    }
    var names = { apt: TW.apt || ['한빛', '푸른숲', '은하', '새솔', '하늘채', '도담', '미래', '해오름'], villa: ['장미', '은행나무', '대림', '삼성', '청솔'], office: ['중앙', '대한', '한강', '미래', '세종'] }, nameI = {};
    function nextName(k) { nameI[k] = (nameI[k] || 0) + 1; return names[k][(nameI[k] - 1) % names[k].length]; }

    function bld(x, y, w, d, h, kind, o) {   // a building on footprint (x, y)-(x+w-1, y+d-1), h pixels tall
      for (var yy = y; yy < y + d; yy++) for (var xx = x; xx < x + w; xx++) { var c = at(xx, yy); if (c !== T.GRASS && c !== T.LOT && c !== T.FIELD) return null; }
      rect(x, y, x + w - 1, y + d - 1, T.BLD); var b = { x: x, y: y, w: w, d: d, h: h, kind: kind, seed: R.int(1, 1e9) }; for (var k in o || {}) b[k] = o[k]; C.blds.push(b); return b;
    }
    function place(name, b, kind) { var p = { name: name, b: b, kind: kind, x: b.x + b.w / 2, y: b.y + b.d }; C.places.push(p); b.place = p; return p; }
    var SHOPS = ['편의점', '치킨', '카페', '분식', 'PC방', '노래방', '약국', '빵집', '꽃집', '미용실', '세탁소', '부동산', '안경', '피자', '국밥', '마트', '휴대폰', '은행', '병원', '학원', '고깃집', '호프'];

    blocks.forEach(function (b, bi) {
      var lots, d = b.d; rect(b.x0, b.y0, b.x1, b.y1, T.GRASS);
      for (var yy = b.y0; yy <= b.y1; yy++) for (var xx = b.x0; xx <= b.x1; xx++) zone[yy * N + xx] = ZONES[d] || 0; if (d === 'none') return;
      if (d === 'villa') lots = locals(b, 14, 11);
      else if (d === 'market' || d === 'shops') lots = locals(b, 14, 14);
      else if (d === 'downtown' || d === 'office') lots = locals(b, 28, 28);
      else lots = [{ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }];
      lots.forEach(function (L) {
        var w = L.x1 - L.x0 + 1, h = L.y1 - L.y0 + 1, x, y, k;
        if (d === 'villa') {   // brick villas of four floors, a car or two parked in front
          for (y = L.y0; y + 4 <= L.y1 + 1; y += 5) for (x = L.x0; x + 4 <= L.x1 + 1; x += R.int(5, 6)) { var vb = bld(x, y, 4, 3, R.int(26, 34), 'villa', { col: R.pick(['#a5574a', '#b9694f', '#c9b38f', '#d8cdb5', '#9c5b47']) }); if (vb && R.chance(.25)) place(nextName('villa') + '빌라', vb, 'home'); if (R.chance(.5)) rect(x, y + 3, x + 3, y + 3, T.LOT); }
        } else if (d === 'market' || d === 'shops') {   // two- to five-storey shop buildings, a sign over every ground floor
          for (y = L.y1 - 3; y >= L.y0; y -= 5) for (x = L.x0; x <= L.x1 - 2; ) { var bw = Math.min(R.int(3, 5), L.x1 - x + 1); if (bw < 3) break; var sb = bld(x, y, bw, 4, R.int(22, 48), 'shop', { col: R.pick(['#d9d4c7', '#c7c0b0', '#b8b5ad', '#e2dccd', '#a9a39a', '#c9b79c']), sign: R.pick(SHOPS), signC: R.pick(['#d84a3a', '#2f7fd0', '#2e9a58', '#e8a630', '#8a4cc2', '#1f9aa8', '#e0663a']) }); if (sb && R.chance(.35)) place(sb.sign, sb, 'shop'); x += bw + (R.chance(.2) ? 1 : 0); }
          if (d === 'market') { rect(L.x0, L.y0, L.x1, Math.min(L.y0 + 1, L.y1), T.PATH); }
        } else if (d === 'downtown' || d === 'office') {   // towers on podiums with plazas
          for (y = L.y0 + 1; y + 7 <= L.y1; y += 12) for (x = L.x0 + 1; x + 7 <= L.x1; x += 13) { var ow = R.int(7, 10), od = R.int(6, 8); var ob = bld(x, y, Math.min(ow, L.x1 - x), Math.min(od, L.y1 - y), R.int(60, 110), 'office', { col: R.pick(['#5d7690', '#6c8197', '#7d8b99', '#4f6a7f', '#8a96a3', '#5a6d7c']) }); if (ob) { rect(ob.x - 1, ob.y + ob.d, ob.x + ob.w, Math.min(ob.y + ob.d + 1, L.y1), T.PATH); place(nextName('office') + '빌딩', ob, 'office'); } }
        } else if (d === 'apt') {   // a complex: long slabs in rows, parking between them, a playground and trees
          var cname = nextName('apt'), no = 101; rect(L.x0, L.y0, L.x1, L.y1, T.LOT);
          for (y = L.y0 + 2; y + 3 <= L.y1 - 2; y += 9) for (x = L.x0 + 2; x + 12 <= L.x1 - 1; x += 16) { var ab = bld(x, y, R.int(12, 14), 3, R.int(78, 104), 'apt', { col: R.pick(['#e8e3d6', '#ece8de', '#dfe2e3']), band: R.pick(['#5b8cc2', '#6aa36f', '#c27b4f', '#8a7cc2']), no: no++ }); if (ab) { var pl = place(cname + ' ' + ab.no + '동', ab, 'apt'); for (k = 0; k < 3; k++) C.props.push({ k: 'tree', x: x + 1 + k * 5 + R(), y: y + 5 + R() }); } }
          for (y = L.y0; y <= L.y1; y++) for (x = L.x0; x <= L.x1; x++) if (at(x, y) === T.LOT && (x === L.x0 || x === L.x1 || y === L.y0 || y === L.y1)) { set(x, y, T.GRASS); if ((x + y) % 3 === 0) C.props.push({ k: 'tree', x: x + .5, y: y + .5 }); }
          C.props.push({ k: 'aptSign', x: L.x0 + 3, y: L.y1, text: cname + '아파트' });
        } else if (d === 'park') {   // lawns, paths crossing them, a pond and many trees
          for (y = L.y0; y <= L.y1; y++) for (x = L.x0; x <= L.x1; x++) { var cxp = (L.x0 + L.x1) / 2, cyp = (L.y0 + L.y1) / 2; if (Math.abs(x - cxp) < 1 || Math.abs(y - cyp) < 1 || Math.abs((x - L.x0) - (y - L.y0)) < 1) set(x, y, T.PATH); else if (Math.hypot((x - cxp) / 9, (y - cyp - 9) / 5) < 1 && y > cyp) set(x, y, T.WATER); else if (R.chance(.09)) C.props.push({ k: 'tree', x: x + .5, y: y + .5 }); }
          var pk = { x: Math.round((L.x0 + L.x1) / 2) - 1, y: Math.round((L.y0 + L.y1) / 2) - 1, w: 2, d: 2, h: 0, kind: 'none' }; place('시민공원', pk, 'park');
        } else if (d === 'campus' || d === 'school') {   // a school: a sand field and a long building; the campus has several
          var sx0 = L.x0 + 2, sy0 = L.y0 + 2; rect(sx0, sy0 + 10, Math.min(sx0 + 24, L.x1 - 2), Math.min(sy0 + 26, L.y1 - 2), T.FIELD);
          var sc = bld(sx0, sy0, Math.min(22, L.x1 - sx0 - 1), 4, 40, 'school', { col: '#e9e1cf' }); if (sc) place(d === 'campus' ? '한빛대학교' : '솔밭초등학교', sc, 'school');
          if (d === 'campus') for (x = sx0 + 28; x + 8 < L.x1; x += 11) for (y = L.y0 + 3; y + 6 < L.y1; y += 12) bld(x, y, 8, 5, R.int(36, 56), 'school', { col: R.pick(['#c9a68a', '#b98c74', '#d4c3a8']) });
        }
      });
    });

    // ---- special places ----
    function clearArea(x0, y0, x1, y1) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { var c = at(x, y); if (c === T.GRASS || c === T.LOT || c === T.PATH) set(x, y, T.GRASS); } C.blds = C.blds.filter(function (b) { var out = b.x + b.w <= x0 || b.x > x1 || b.y + b.d <= y0 || b.y > y1; if (!out) rect(b.x, b.y, b.x + b.w - 1, b.y + b.d - 1, T.GRASS); return out; }); C.places = C.places.filter(function (p) { return C.blds.indexOf(p.b) >= 0 || p.kind === 'park'; }); }
    if (TW !== SEOUL) {   // a satellite town: its city hall on a plaza downtown, its stations
      [[96, 96], [160, 96], [96, 160], [160, 160], [96, 32], [32, 96]].some(function (q) { var hx = q[0], hy = q[1];
        var ok = true; for (var yy = hy; yy <= hy + 20 && ok; yy++) for (var xx = hx; xx <= hx + 22; xx++) if (t[yy * N + xx] === T.ROAD || t[yy * N + xx] === T.WALK) { ok = false; break; } if (!ok) return false;
        clearArea(hx, hy, hx + 22, hy + 20); var th = bld(hx + 3, hy + 1, 16, 8, 58, 'cityhall', { col: '#dcd6c8' }); if (!th) return false; place(TW.hall, th, 'hall'); rect(hx + 3, hy + 10, hx + 18, hy + 19, T.PATH); return true; });
      TW.stations.forEach(function (s) { var st = { x: s[0] + 4.5, y: s[1] + 4.5, name: s[2], col: s[3] }; C.stations.push(st); C.props.push({ k: 'station', x: st.x, y: st.y, name: s[2], col: s[3] });
        place(s[2], { x: Math.floor(st.x), y: Math.floor(st.y) - 1, w: 1, d: 1, h: 0, kind: 'none' }, 'station'); });
      C.places.forEach(function (p) { if (p.kind === 'park' || p.kind === 'school') p.name = TW.name + ' ' + p.name; });
      return C;
    }
    var trees = function (x0, y0, x1, y1, step) { for (var yy = y0; yy <= y1; yy += step) for (var xx = x0; xx <= x1; xx += step) if (at(xx, yy) === T.GRASS) C.props.push({ k: 'tree', x: xx + .3 + R() * .4, y: yy + .3 + R() * .4 }); };
    // Gyeongbokgung: walls with Gwanghwamun in the south one, halls on a granite court, Gyeonghoeru on its pond
    rect(92, 28, 147, 83, T.GRASS);
    [[93, 29, 54, 1], [93, 30, 1, 53], [146, 30, 1, 53], [93, 82, 22, 1], [125, 82, 22, 1]].forEach(function (w) { bld(w[0], w[1], w[2], w[3], 7, 'pwall', { col: '#c9bfae' }); });
    var gwm = bld(115, 79, 10, 4, 30, 'gate', { col: '#b9b0a0', tiers: 2 }); if (gwm) place('광화문', gwm, 'landmark');
    rect(136, 42, 145, 54, T.WATER); var gyr = bld(138, 45, 5, 5, 16, 'palace', { col: '#8b2e24' });
    var gj = bld(111, 52, 18, 10, 32, 'palace', { col: '#8b2e24', tiers: 2 }); if (gj) place('경복궁', gj, 'landmark');
    bld(113, 38, 14, 7, 22, 'palace', { col: '#8b2e24' }); bld(99, 40, 9, 6, 18, 'palace', { col: '#8b2e24' }); bld(99, 60, 9, 6, 18, 'palace', { col: '#8b2e24' }); bld(132, 62, 9, 6, 18, 'palace', { col: '#8b2e24' });
    for (y = 35; y <= 76; y++) for (x = 106; x <= 134; x++) if (at(x, y) === T.GRASS) set(x, y, T.PATH);
    trees(95, 31, 144, 80, 4);
    // Sejong-daero runs south from Gwanghwamun past City Hall; Seoul Station and Sungnyemun east of it; then Namsan
    road('v', 120, 84, 131, 2, 2, 'art');
    var ch = bld(96, 93, 15, 7, 60, 'cityhall', { col: '#9fb4c2' }); if (ch) place('서울시청', ch, 'hall');
    for (y = 102; y <= 113; y++) for (x = 96; x <= 114; x++) if (Math.hypot((x - 105) / 9.5, (y - 107.5) / 6) < 1) set(x, y, T.PATH); else if (at(x, y) === T.GRASS && (x + y) % 5 === 0) C.props.push({ k: 'tree', x: x + .5, y: y + .5 });
    for (y = 103; y <= 112; y++) for (x = 98; x <= 112; x++) if (Math.hypot((x - 105) / 6.5, (y - 107.5) / 4) < 1) set(x, y, T.GRASS);   // Seoul Plaza's lawn
    var sst = bld(127, 93, 18, 8, 34, 'oldstation', { col: '#a5573f' }); if (sst) place('서울역', sst, 'landmark');
    var snm = bld(131, 110, 9, 5, 26, 'gate', { col: '#b9b0a0', tiers: 2 }); if (snm) place('숭례문', snm, 'landmark');
    trees(126, 104, 146, 122, 5);
    // Namsan: a wooded hill, N Seoul Tower on the top
    for (y = 92; y <= 123; y++) for (x = 156; x <= 211; x++) set(x, y, Math.hypot((x - 183.5) / 28, (y - 107.5) / 16) < 1 ? T.FOREST : T.GRASS);
    C.props.push({ k: 'ntower', x: 183.5, y: 107.5 }); place('N서울타워', { x: 182, y: 121, w: 3, d: 1, h: 0, kind: 'none' }, 'landmark'); trees(156, 92, 211, 123, 4);
    // Yeouido: the National Assembly, office towers, the 63 Building, Yeouido Park
    for (y = 139; y <= 157; y++) for (x = 29; x <= 85; x++) zone[y * N + x] = ZONES.office;
    var na = bld(30, 150, 13, 7, 30, 'dome', { col: '#e6e2da' }); if (na) place('국회의사당', na, 'landmark');
    for (x = 31; x + 7 <= 84; x += 10) { if (x > 50 && x < 60) continue; bld(x, 139, 7, 6, R.int(80, 120), 'office', { col: R.pick(['#8fa6b8', '#9aa3ab', '#7f97a8', '#b3bcc4']) }); }
    var g63 = bld(77, 150, 7, 6, 150, 'gold63', { col: '#d9a93a' }); if (g63) place('63빌딩', g63, 'landmark');
    trees(45, 150, 74, 157, 3); place('여의도공원', { x: 60, y: 151, w: 2, d: 2, h: 0, kind: 'none' }, 'park');
    // Jamsil: Lotte World Tower and Lotte World on Seokchon Lake
    rect(220, 172, 255, 211, T.GRASS); for (y = 172; y <= 211; y++) for (x = 220; x <= 255; x++) zone[y * N + x] = ZONES.shops;
    for (y = 190; y <= 210; y++) for (x = 222; x <= 254; x++) if (Math.hypot((x - 238) / 14, (y - 201) / 7.5) < 1) set(x, y, T.WATER);
    var lwt = bld(244, 175, 8, 8, 280, 'lotte', { col: '#c9d3dc' }); if (lwt) place('롯데월드타워', lwt, 'landmark');
    var lw = bld(222, 175, 18, 9, 44, 'mart', { col: '#e5e1d6', sign: '롯데월드', signC: '#c8302a' }); if (lw) place('롯데월드', lw, 'shop');
    place('석촌호수', { x: 237, y: 210, w: 2, d: 1, h: 0, kind: 'none' }, 'park'); trees(221, 186, 254, 211, 3);
    // Jongno: a hospital; Gangnam: the company's garage and an LPG station; Samseong: COEX
    clearArea(160, 60, 182, 74); var hs = bld(162, 61, 14, 7, 70, 'hospital', { col: '#f1f1ee' }); place('서울대병원', hs, 'hospital');
    clearArea(96, 176, 116, 190); var gar = bld(98, 177, 10, 5, 22, 'garage', { col: '#c9cdd2' }); rect(98, 182, 115, 189, T.LOT); rect(116, 184, 118, 186, T.LOT);   /* the driveway out to the street east of the lot, across the footway */
    place('미니택시 차고지', gar, 'garage'); C.garage = { x: 106, y: 185, a: Math.PI / 2 };   // parked facing the way out
    var lpg = bld(110, 177, 5, 3, 16, 'lpg', { col: '#e8e8e8' }); if (lpg) place('LPG 충전소', lpg, 'lpg');
    clearArea(158, 174, 210, 190); var coex = bld(160, 176, 26, 10, 40, 'coex', { col: '#9fb3c4' }); if (coex) place('코엑스', coex, 'landmark');
    var mart = bld(190, 177, 15, 7, 34, 'mart', { col: '#e5e1d6', sign: '대형마트', signC: '#e0663a' }); if (mart) place('대형마트', mart, 'shop');

    // subway stations at the busiest corners: an entrance on the footway, line-coloured
    /* real line colours: 1 #0052a4, 2 #00a84d, 3 #ef7c1c, 4 #00a5de, 5 #996cac, 9 #bdb092 */
    [[152, 88, '광화문역', '#996cac'], [88, 88, '시청역', '#0052a4'], [152, 128, '서울역', '#00a5de'], [24, 88, '홍대입구역', '#00a84d'], [88, 24, '신촌역', '#00a84d'], [88, 168, '고속터미널역', '#ef7c1c'], [152, 168, '강남역', '#00a84d'], [216, 168, '삼성역', '#00a84d'], [216, 216, '잠실역', '#00a84d'], [152, 216, '선릉역', '#00a84d']].forEach(function (s) {
      var st = { x: s[0] + 4.5, y: s[1] + 4.5, name: s[2], col: s[3] }; C.stations.push(st); C.props.push({ k: 'station', x: st.x, y: st.y, name: s[2], col: s[3] });
      var pb = { x: Math.floor(st.x), y: Math.floor(st.y) - 1, w: 1, d: 1, h: 0, kind: 'none' }; place(s[2], pb, 'station');
    });
    return C;
  }

  MT.makeCity = function (seed) {
    var N = GN, R = MT.rng(seed || 7), t = new Uint8Array(N * N), hdir = new Int8Array(N * N), vdir = new Int8Array(N * N), mark = new Uint8Array(N * N), zone = new Uint8Array(N * N), town = new Int8Array(N * N).fill(-1);
    var C = { N: N, t: t, hdir: hdir, vdir: vdir, mark: mark, zone: zone, town: town, roads: [], blds: [], props: [], places: [], stations: [], lights: [], R: R, parked: [] };
    var at = function (x, y) { return x < 0 || y < 0 || x >= N || y >= N ? -1 : t[y * N + x]; };
    var set = function (x, y, v) { if (x >= 0 && y >= 0 && x < N && y < N) t[y * N + x] = v; };
    C.at = at; C.set = set; var x, y;
    // green belt: wooded hills (the higher ground, by a smooth noise) and paddy fields on the flats
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) { var hgt = Math.sin(x * .031) * Math.cos(y * .027) + Math.sin((x + y) * .013) * .8 + Math.sin(x * .09 + y * .05) * .25; t[y * N + x] = hgt > .45 ? T.FOREST : hgt < -.55 ? T.FIELD : T.GRASS; }
    // the Han, right across the map (in Seoul's cell the town draws it, with its banks and parks)
    var RV0 = RIVER[0] + TN, RV1 = RIVER[1] + TN;
    C.riverY = function (x) { var w = Math.round(Math.sin(x * .02) * 2); return [RV0 + w, RV1 + w]; };
    for (x = 0; x < N; x++) { var ry = C.riverY(x); for (y = ry[0] - 3; y <= ry[1] + 3; y++) set(x, y, y < ry[0] || y > ry[1] ? T.GRASS : T.WATER); set(x, ry[0] - 1, T.BANK); set(x, ry[1] + 1, T.BANK); }
    // the towns, each stamped into its cell
    TOWNS.forEach(function (TW, ti) {
      var L = makeTown((seed || 7) + ti * 101, TW), ox = TW.cx * TN, oy = TW.cy * TN; TW.x0 = ox; TW.y0 = oy; TW.x1 = ox + TN; TW.y1 = oy + TN;
      for (var yy = 0; yy < TN; yy++) for (var xx = 0; xx < TN; xx++) { var li = yy * TN + xx, gi = (yy + oy) * N + xx + ox; t[gi] = L.t[li]; hdir[gi] = L.hdir[li]; vdir[gi] = L.vdir[li]; zone[gi] = L.zone[li]; town[gi] = ti; }
      var mv = function (o) { o.x += ox; o.y += oy; o.town = ti; return o; };
      L.blds.forEach(function (b) { mv(b); C.blds.push(b); }); L.props.forEach(function (p) { mv(p); C.props.push(p); });
      L.places.forEach(function (p) { p.x += ox; p.y += oy; p.town = ti; if (p.b && L.blds.indexOf(p.b) < 0) mv(p.b); C.places.push(p); });
      L.stations.forEach(function (s) { mv(s); C.stations.push(s); });
      L.roads.forEach(function (rd) { rd.c += rd.axis === 'h' ? oy : ox; rd.a += rd.axis === 'h' ? ox : oy; rd.b += rd.axis === 'h' ? ox : oy; C.roads.push(rd); });
      if (L.garage) { C.garage = { x: L.garage.x + ox, y: L.garage.y + oy, a: L.garage.a }; }
    });
    // trunk roads along the cell borders, three lanes' worth of tarmac (two each way) with wide footways; they cross the
    // river on bridges of their own
    function road(axis, c, a, b, L, sw, kind) {
      var rd = { axis: axis, c: c, a: a, b: b, L: L, sw: sw, kind: kind }; C.roads.push(rd);
      for (var s = a; s <= b; s++) for (var k = -L - sw; k < L + sw; k++) {
        var x = axis === 'h' ? s : c + k, y = axis === 'h' ? c + k : s, cur = at(x, y); if (cur < 0) continue;
        var isRoad = k >= -L && k < L, i = y * N + x;
        if (cur === T.WATER || cur === T.BANK || cur === T.BRIDGE) { if (isRoad || cur !== T.BRIDGE) t[i] = T.BRIDGE; }
        else if (isRoad) t[i] = T.ROAD; else if (cur !== T.ROAD) t[i] = T.WALK;
        if (isRoad) { if (axis === 'h') hdir[i] = k >= 0 ? 1 : -1; else vdir[i] = k >= 0 ? -1 : 1; }
      }
      return rd;
    }
    [TN, TN * 2].forEach(function (c) { road('v', c, 0, N - 1, 2, 2, 'art'); road('h', c, 0, N - 1, 2, 2, 'art'); });
    // a town's avenues that end at its cell edge run on to the trunk road
    C.roads.slice().forEach(function (rd) { if (rd.kind !== 'art' || rd.c % TN === 0) return; var lo = Math.floor(rd.a / TN) * TN, hi = lo + TN;
      if (rd.a <= lo + 1 && lo > 0) road(rd.axis, rd.c, lo - 3, lo + 1, rd.L, rd.sw, 'link'); if (rd.b >= hi - 2 && hi < N) road(rd.axis, rd.c, hi - 2, hi + 3, rd.L, rd.sw, 'link'); });
    /* the expressways (highway.js): the streets Jayu-ro comes down onto, and no building or wood under a deck */
    if (MT.hw) { MT.hw.layout(TN).forEach(function (r) { road(r[0], r[1], r[2], r[3], 2, 2, 'art'); }); MT.hw.footprint(N).forEach(function (i) { if (t[i] === T.BLD || t[i] === T.FOREST) t[i] = T.GRASS; }); }
    // buildings and things the new roads ran over go
    var onRoad = function (x, y) { var c = at(x, y); return c === T.ROAD || c === T.WALK || c === T.BRIDGE; };
    C.blds = C.blds.filter(function (b) { for (var yy = b.y; yy < b.y + b.d; yy++) for (var xx = b.x; xx < b.x + b.w; xx++) if (t[yy * N + xx] !== T.BLD) { for (yy = b.y; yy < b.y + b.d; yy++) for (xx = b.x; xx < b.x + b.w; xx++) if (t[yy * N + xx] === T.BLD) t[yy * N + xx] = T.GRASS; return false; } return true; });
    C.places = C.places.filter(function (p) { return p.b.kind === 'none' || C.blds.indexOf(p.b) >= 0; });
    C.props = C.props.filter(function (p) { var c = at(Math.floor(p.x), Math.floor(p.y)); return c !== T.ROAD && c !== T.BRIDGE; });
    /* hills: wooded ground rises with the distance from its edge (a two-pass chamfer distance), terraced like voxels -
       Bugaksan behind the palace, Namsan, the green belt's ridges. C.hill: metres at each tile */
    var hill = C.hill = new Float32Array(N * N), dd = new Float32Array(N * N), BIG = 1e6;
    for (var i2 = 0; i2 < N * N; i2++) dd[i2] = t[i2] === T.FOREST ? BIG : 0;
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) { var q2 = y * N + x; if (!dd[q2]) continue; var m2 = dd[q2]; if (x > 0) m2 = Math.min(m2, dd[q2 - 1] + 1); if (y > 0) m2 = Math.min(m2, dd[q2 - N] + 1); if (x > 0 && y > 0) m2 = Math.min(m2, dd[q2 - N - 1] + 1.4); if (x < N - 1 && y > 0) m2 = Math.min(m2, dd[q2 - N + 1] + 1.4); dd[q2] = m2; }
    for (y = N - 1; y >= 0; y--) for (x = N - 1; x >= 0; x--) { q2 = y * N + x; if (!dd[q2]) continue; m2 = dd[q2]; if (x < N - 1) m2 = Math.min(m2, dd[q2 + 1] + 1); if (y < N - 1) m2 = Math.min(m2, dd[q2 + N] + 1); if (x < N - 1 && y < N - 1) m2 = Math.min(m2, dd[q2 + N + 1] + 1.4); if (x > 0 && y < N - 1) m2 = Math.min(m2, dd[q2 + N - 1] + 1.4); dd[q2] = m2; }
    for (i2 = 0; i2 < N * N; i2++) if (dd[i2]) { var hx2 = i2 % N, hy2 = (i2 / N) | 0; hill[i2] = Math.min(70, dd[i2] * 3.2) + (Math.sin(hx2 * .21) + Math.cos(hy2 * .17)) * 1.2;   /* about twice true slope, so Namsan (262 m) reads as a mountain */ }
    C.hillAt = function (x, y) { x = Math.floor(x); y = Math.floor(y); return x < 0 || y < 0 || x >= N || y >= N ? 0 : hill[y * N + x]; };
    C.zoneName = ['', 'villa', 'market', 'downtown', 'campus', 'shops', 'park', 'apt', 'office', 'school'];
    C.townOf = function (x, y) { if (x < 0 || y < 0 || x >= N || y >= N) return -1; return town[Math.floor(y) * N + Math.floor(x)]; };
    C.inSeoul = function (x, y) { return C.townOf(x, y) === 0; };
    C.townName = function (x, y) { var k = C.townOf(x, y); return k >= 0 ? TOWNS[k].name : '경기'; };

    // ---- intersections: traffic lights on avenues, crosswalks and stop lines on the approaches ----
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) { var ii = y * N + x; if (hdir[ii] && vdir[ii]) mark[ii] = 1; }   // 1: inside a junction
    // junctions: each block of junction tiles, its arms, its crosswalks, and how it is controlled. Where an avenue meets an
    // avenue: a four-colour signal (red, amber, green left arrow, green) run straight-then-left, as police signal plans have
    // been since 2010; where an avenue meets a street: two phases, left turns on the green; street meets street: no signal.
    var jid = C.jid = new Int16Array(N * N).fill(-1); C.junc = [];
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) { if (!mark[y * N + x] || jid[y * N + x] >= 0) continue;
      var x1 = x, y1 = y; while (x1 + 1 < N && mark[y * N + x1 + 1]) x1++; while (y1 + 1 < N && mark[(y1 + 1) * N + x]) y1++;
      var J = { id: C.junc.length, x0: x, y0: y, x1: x1, y1: y1, cx: (x + x1 + 1) / 2, cy: (y + y1 + 1) / 2 };
      for (var yy2 = y; yy2 <= y1; yy2++) for (var xx2 = x; xx2 <= x1; xx2++) jid[yy2 * N + xx2] = J.id;
      var isRd = function (q) { return q === T.ROAD || q === T.BRIDGE; };
      /* a road leaves on that side if any tile along that edge of the box is road (not just the corner one) */
      var rowRd = function (yy, xa, xb) { for (var q = xa; q <= xb; q++) if (isRd(at(q, yy))) return true; return false; }, colRd = function (xx, ya, yb) { for (var q = ya; q <= yb; q++) if (isRd(at(xx, q))) return true; return false; };
      J.arm = { n: rowRd(y - 1, x, x1), s: rowRd(y1 + 1, x, x1), w: colRd(x - 1, y, y1), e: colRd(x1 + 1, y, y1) };
      var hArt = y1 - y + 1 >= 4, vArt = x1 - x + 1 >= 4; J.kind = hArt && vArt ? 'AA' : hArt || vArt ? 'AL' : 'LL'; J.hArt = hArt; J.vArt = vArt;
      if ((J.arm.n || J.arm.s) && (J.arm.e || J.arm.w)) C.junc.push(J); else { for (yy2 = y; yy2 <= y1; yy2++) for (xx2 = x; xx2 <= x1; xx2++) jid[yy2 * N + xx2] = -1; continue; }
      // crosswalks: the strip of road just outside the box on each arm, from footway to footway
      J.cw = [];
      var cw = function (arm, ax, ay, bx, by, cross) { if (at(ax, ay) === T.WALK && at(bx, by) === T.WALK) J.cw.push({ arm: arm, a: [ax + .5, ay + .5], b: [bx + .5, by + .5], len: Math.hypot(bx - ax, by - ay) - 1, cross: cross }); };
      if (J.arm.n) cw('n', x - 1, y - 1, x1 + 1, y - 1, 'ew'); if (J.arm.s) cw('s', x - 1, y1 + 1, x1 + 1, y1 + 1, 'ew');   /* walking east-west across the north-south road: with the east-west traffic */
      if (J.arm.w) cw('w', x - 1, y - 1, x - 1, y1 + 1, 'ns'); if (J.arm.e) cw('e', x1 + 1, y - 1, x1 + 1, y1 + 1, 'ns');
    }
    C.junc = C.junc.filter(function (J) { return J; }); C.junc.forEach(function (J, i) { if (J.id !== i) { for (var yy3 = J.y0; yy3 <= J.y1; yy3++) for (var xx3 = J.x0; xx3 <= J.x1; xx3++) jid[yy3 * N + xx3] = i; J.id = i; } });
    // the signal plan of each junction, in seconds: walk time = 7 s to step off + 1 s a metre of crosswalk (Seoul's rule)
    C.junc.forEach(function (J) {
      if (J.kind === 'LL') { J.sig = false; return; } J.sig = true;
      var walk = function (axis) { var m = 0; J.cw.forEach(function (c) { if (c.cross === axis) m = Math.max(m, c.len * 5); }); return m ? 7 + m : 0; };
      /* avenue crossings: straight first, then a protected left arrow (the police's "선직진 후좌회전" order); the arrow was 6 s,
         two or three cars - now 12 s. Avenue x side street: no arrow, so a 비보호 좌회전 sign - left on the green, giving way */
      J.unprot = J.kind === 'AL';
      if (J.kind === 'AA') { var gNS = Math.max(15, walk('ns')), gEW = Math.max(15, walk('ew'));
        J.ph = [[gNS, 'G', 'R'], [3, 'Y', 'R'], [12, 'L', 'R'], [2, 'LY', 'R'], [2, 'R', 'R'], [gEW, 'R', 'G'], [3, 'R', 'Y'], [12, 'R', 'L'], [2, 'R', 'LY'], [2, 'R', 'R']]; }
      else { var main = J.hArt ? 'ew' : 'ns', gMain = Math.max(18, walk(main)), gMin = Math.max(10, walk(main === 'ns' ? 'ew' : 'ns'));
        var a1 = main === 'ns' ? [gMain, 'G', 'R'] : [gMain, 'R', 'G'], a2 = main === 'ns' ? [3, 'Y', 'R'] : [3, 'R', 'Y'], b1 = main === 'ns' ? [gMin, 'R', 'G'] : [gMin, 'G', 'R'], b2 = main === 'ns' ? [3, 'R', 'Y'] : [3, 'Y', 'R'];
        J.ph = [a1, a2, [2, 'R', 'R'], b1, b2, [2, 'R', 'R']]; }
      J.cycle = J.ph.reduce(function (s2, q) { return s2 + q[0]; }, 0); J.off = R() * J.cycle;
    });
    C.lights = C.junc.filter(function (J) { return J.sig; }).map(function (J) { return { x: Math.floor(J.cx), y: Math.floor(J.cy), r: Math.ceil((J.x1 - J.x0 + 1) / 2), J: J }; });
    // street furniture: trees and lamps along avenue footways, bus stops
    C.roads.forEach(function (rd) {
      if (rd.kind !== 'art') return;
      for (var s = rd.a; s <= rd.b; s += 6) [-1, 1].forEach(function (side) {
        var k = side < 0 ? -rd.L - 2 : rd.L + 1, x = rd.axis === 'h' ? s : rd.c + k, y = rd.axis === 'h' ? rd.c + k : s; if (at(x, y) !== T.WALK) return;
        var nx = rd.axis === 'h' ? x : x + (side < 0 ? 0 : 1), ny = rd.axis === 'h' ? y + (side < 0 ? 0 : 1) : y;
        if (hdir[y * N + x + 1] && vdir[y * N + x + 1]) return; C.props.push({ k: (s / 6) % 4 === 0 ? 'lamp' : 'tree', x: x + .5, y: y + .5 });
      });
    });
    // bus stops on the avenues, every 40 m or so of footway, away from junctions: a shelter with its back to the buildings
    var nearJ = function (x, y) { for (var dy = -8; dy <= 8; dy += 2) for (var dx = -8; dx <= 8; dx += 2) { var X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < N && Y < N && C.jid[Y * N + X] >= 0) return true; } return false; };
    C.roads.forEach(function (rd, ri) {
      if (rd.kind !== 'art') return;
      for (var s = rd.a + 14 + (ri * 5) % 11; s <= rd.b - 4; s += 38) [-1, 1].forEach(function (side, si) {
        var k = side < 0 ? -rd.L - 2 : rd.L + 1, x = rd.axis === 'h' ? s + si * 7 : rd.c + k, y = rd.axis === 'h' ? rd.c + k : s + si * 7; if (at(x, y) !== T.WALK || nearJ(x, y)) return;
        var dir = rd.axis === 'h' ? (side < 0 ? 's' : 'n') : (side < 0 ? 'e' : 'w');
        C.props = C.props.filter(function (p) { return !(Math.abs(p.x - x - .5) < 2.5 && Math.abs(p.y - y - .5) < 2.5); });
        C.props.push({ k: 'busstop', x: x + .5, y: y + .5, dir: dir, axis: rd.axis, name: '' });
      });
    });
    // in front of shops: bins, vending machines, parked scooters, sandwich boards, potted plants; in the market, stalls
    var faceOf = function (b) { var o = []; for (var k2 = 0; k2 < b.w; k2++) { if (at(b.x + k2, b.y + b.d) === T.WALK) o.push([b.x + k2, b.y + b.d, 's']); if (at(b.x + k2, b.y - 1) === T.WALK) o.push([b.x + k2, b.y - 1, 'n']); } for (k2 = 0; k2 < b.d; k2++) { if (at(b.x + b.w, b.y + k2) === T.WALK) o.push([b.x + b.w, b.y + k2, 'e']); if (at(b.x - 1, b.y + k2) === T.WALK) o.push([b.x - 1, b.y + k2, 'w']); } return o; };
    var SHOPITEMS = ['bin', 'vending', 'scooter', 'board', 'plant', 'bin', 'scooter', 'chairs'];
    C.blds.forEach(function (b) { if (b.kind !== 'shop' && b.kind !== 'mart' && b.kind !== 'villa') return; var f = faceOf(b); if (!f.length) return;
      var n = b.kind === 'villa' ? (R.chance(.25) ? 1 : 0) : R.int(1, 2);
      for (var q = 0; q < n; q++) { var t = R.pick(f), kind = b.kind === 'villa' ? R.pick(['bin', 'scooter', 'plant']) : R.pick(SHOPITEMS);
        if (b.sign === '편의점' && q === 0) kind = 'chairs'; if (b.sign === '치킨' || b.sign === '피자') kind = 'scooter';
        C.props.push({ k: kind, x: t[0] + .2 + R() * .6, y: t[1] + .2 + R() * .6, dir: t[2], seed: R.int(1, 1e6) }); } });
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) if (t[y * N + x] === T.PATH && zone[y * N + x] === ZONES.market && (x + y * 3) % 4 === 0 && R.chance(.7)) C.props.push({ k: 'stall', x: x + .5, y: y + .5, seed: R.int(1, 1e6) });
    // parked cars: in the apartment lots, nose in, between the painted bays; and a few in the shop and villa lanes' lots
    C.parked = [];
    var PCOL = ['#eceae4', '#eceae4', '#1f2226', '#1f2226', '#a9adb2', '#7b8087', '#c9ccd0', '#2f5f9e', '#6a2a2a', '#eceae4'];
    for (y = 1; y < N - 1; y++) for (x = 1; x < N - 1; x++) { var ti = y * N + x; if (t[ti] !== T.LOT) continue; var z = zone[ti];
      if (z === ZONES.apt && (x + y) % 3 === 1 && t[ti - N] === T.LOT && t[ti + N] === T.LOT && R.chance(.65)) C.parked.push({ x: x + .5, y: y + .5, a: R.chance(.5) ? 0 : Math.PI, col: R.pick(PCOL) });
      else if ((z === ZONES.villa || z === ZONES.shops || z === ZONES.market) && x % 2 === 0 && R.chance(.5)) C.parked.push({ x: x + .5, y: y + .5, a: Math.PI / 2 * (R.chance(.5) ? 1 : -1), col: R.pick(PCOL) }); }
    // tile markings for drawing
    C.edge = function (x, y) { return at(x, y); };
    return C;
  };
})();
