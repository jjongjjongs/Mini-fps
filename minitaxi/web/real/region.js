/* The real-roads mode's map is all of Seoul, cut into 1 km tiles (tools/seoul_tiles.py, seoul_marks.py; gzipped JSON in
   assets/seoul/). The mode builds a region of 2 x 2 tiles round the taxi - roads, lanes, junctions, buildings, all of
   real.js - and when the taxi comes within 250 m of the region's edge (where Seoul goes on) it carries the taxi over:
   its place, heading and speed are kept and the next region is built round it. Here the tiles are fetched and put
   together into the one block of data real.js reads (window.OSMDATA, SEOULARROWS, SEOULLINES), in the region's own
   metres (x east, y south from its north-west corner); then real.js is run. */
(function () {
  /* the map: 한빛시, a made-up city of 3 x 3 km (tools/fake_city.py, in city/), built once whole - the real Seoul and
     country map (seoul/, tools/seoul_tiles.py ...) is no longer shipped; the code for it is kept for a map of that kind */
  var MAP = 'city/';
  var RG = window.REGION = { T: 1000, n: 2 }; (window.TM = window.TM || []).push(['page', performance.now()]);
  function gunzip(buf) {
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no DecompressionStream'));
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
  /* a file of the map: gzipped in the web build; the Android build un-gzips assets and drops the '.gz' (aapt), so the app
     has the plain .json - try that when the .gz is not there */
  function getJ(path) { return fetch(path + '.gz').then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(gunzip)
    .catch(function () { return fetch(path).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }); }); }
  /* the files' text is kept (16 at most: a block holds up to 16 tiles): the next region shares half its tiles with this one, and a tile fetched ahead
     (RG.prefetch, as the taxi nears an edge) is ready when it is wanted. Each build parses its own copy, as it changes it */
  var CACHE = {}, order = [], cached = function (path) { if (!CACHE[path]) { CACHE[path] = getJ(path).catch(function () { return null; }); order.push(path); if (order.length > 16) delete CACHE[order.shift()]; } return CACHE[path]; };
  var parse = function (t) { try { return t ? JSON.parse(t) : null; } catch (e) { return null; } };
  /* a tile: from its block (pack_tiles.py: B x B tiles a file, a line a tile) when the index says the map is packed, else
     its own file; only the tile's own line is parsed */
  function tilePath(ix, iy) { var B = RG.index && RG.index.blk; return B ? MAP + 'b/' + Math.floor(ix / B) + '_' + Math.floor(iy / B) + '.txt' : MAP + ix + '_' + iy + '.json'; }
  function getTile(ix, iy) { return cached(tilePath(ix, iy)).then(function (t) { if (!t || !(RG.index && RG.index.blk)) return parse(t);
    var key = ix + '_' + iy + '\t', i = t.indexOf(key) === 0 ? 0 : t.indexOf('\n' + key); if (i < 0) return null; if (i > 0) i++; var j = t.indexOf('\n', i); return parse(t.slice(i + key.length, j < 0 ? t.length : j)); }); }
  /* where to build: where the taxi was carried over from (this page reloading itself at a region's edge), else where the
     saved game left it, else by Gwanghwamun */
  var st = null; try { st = JSON.parse(sessionStorage.getItem('minitaxi.region') || 'null'); } catch (e) {} RG.carried = !!st;
  if (!st) try { var sv = JSON.parse(localStorage.getItem('minitaxi.save.v1') || 'null'); if (sv && sv.pos) st = { x: sv.pos.x, y: sv.pos.y, a: sv.pos.a, v: 0 }; } catch (e) {}
  var IXP = fetch(MAP + 'index.json').then(function (r) { return r.json(); }).then(function (IX) { var have = {}; IX.tiles.forEach(function (t) { have[t[0] + '_' + t[1]] = 1; }); RG.index = IX; RG.have = have; if (IX.fake) RG.n = IX.nx; return IX; });
  /* the region's tiles: the 2 x 2 whose middle is nearest (cx, cy) (absolute metres) */
  function regionAt(cx, cy) { if (RG.index && RG.index.fake) { var all = []; RG.index.tiles.forEach(function (t) { all.push([t[0], t[1]]); }); return { tx0: 0, ty0: 0, want: all }; }   /* a made-up city: always the whole of it */
    var T = RG.T, tx0 = Math.round(cx / T) - 1, ty0 = Math.round(cy / T) - 1, want = []; for (var i = 0; i < RG.n; i++) for (var j = 0; j < RG.n; j++) if (RG.have[(tx0 + i) + '_' + (ty0 + j)]) want.push([tx0 + i, ty0 + j]); return { tx0: tx0, ty0: ty0, want: want }; }
  RG.load = function (st) { return IXP.then(function (IX) {
    var T = IX.T, have = RG.have;
    /* where to be: where the taxi was carried over from, else Sejong-daero by Gwanghwamun (37.5720 N, 126.9768 E) */
    if (st && IX.fake && !(st.x > 30 && st.y > 30 && st.x < IX.nx * IX.T - 30 && st.y < IX.ny * IX.T - 30)) st = null;   /* a place saved on the old (real) map: start afresh by the city hall */
    var cx = st ? st.x : IX.start ? IX.start[0] : (126.9768 - IX.W) * IX.kx, cy = st ? st.y : IX.start ? IX.start[1] : (IX.N - 37.5720) * IX.ky;
    var ra = regionAt(cx, cy), tx0 = ra.tx0, ty0 = ra.ty0; if (RG.X0 != null) RG.cameFrom = [-Math.sign(tx0 * T - RG.X0), -Math.sign(ty0 * T - RG.Y0)]; RG.X0 = tx0 * T; RG.Y0 = ty0 * T; RG.tx0 = tx0; RG.ty0 = ty0;
    RG.start = st ? { x: st.x - RG.X0, y: st.y - RG.Y0, a: st.a, v: st.v || 0, keep: st.keep || null } : null;
    return tilesOf(ra).then(function (tl) { var d = build(tl, IX, RG.X0, RG.Y0); window.OSMDATA = d.D; window.SEOULARROWS = d.arrows; window.SEOULLINES = d.lines;
      if (window.realWorld) window.realWorld(); else { var s = document.createElement('script'); s.src = 'real.js'; document.body.appendChild(s); } });
  }).catch(function (e) { document.body.insertAdjacentHTML('beforeend', '<div class="chip" style="left:50%;top:45%;transform:translateX(-50%)">지도를 불러오지 못했어요: ' + e + '</div>'); }); };
  /* a region's tiles, fetched (or from the cache) and parsed, with each big river's whole shape put in */
  /* the coast (tools/korea_coast.py, coastg.json: OSM's coastline as rings of land, to 3 m), for the sea: wanted before the first region */
  var COASTP = null; function coast() { if (!COASTP && RG.index && RG.index.fake) { RG.coast = null; COASTP = Promise.resolve(); } if (!COASTP) COASTP = getJ(MAP + 'coastg.json').then(function (t) { var d = JSON.parse(t); var dec = function (e) { var x = e[1], y = e[2], P = [[x, y]], b = [x, y, x, y]; for (var i = 3; i + 1 < e.length; i += 2) { x += e[i]; y += e[i + 1]; P.push([x, y]); if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } return { p: P, b: b }; }; RG.coast = d.ga.map(dec); RG.beach = (d.be || []).map(dec); }).catch(function () { RG.coast = null; }); return COASTP; }
  /* the country's road tunnels and 지하차도 with their real sizes (tools/korea_tunnels.py, tunnels.json: 국토교통부
     전국도로터널정보표준데이터), matched in real.js to the map's tunnel roads */
  var TUNP = null; function tunnels() { if (!TUNP && RG.index && RG.index.fake) { RG.tunnels = []; TUNP = Promise.resolve(); } if (!TUNP) TUNP = getJ(MAP + 'tunnels.json').then(function (t) { RG.tunnels = JSON.parse(t); }).catch(function () { RG.tunnels = []; }); return TUNP; }
  /* and the road bridges (tools/korea_bridges.py, bridges.json: 국토교통부 전국교량표준데이터) */
  var BRIP = null; function bridges() { if (!BRIP && RG.index && RG.index.fake) { RG.bridges = []; BRIP = Promise.resolve(); } if (!BRIP) BRIP = getJ(MAP + 'bridges.json').then(function (t) { RG.bridges = JSON.parse(t); }).catch(function () { RG.bridges = []; }); return BRIP; }
  function tilesOf(ra) {
    return Promise.all(ra.want.map(function (t) { return getTile(t[0], t[1]); }).concat([coast(), tunnels(), bridges()])).then(function (tl) { tl = tl.slice(0, ra.want.length); tl.forEach(function (t, i) { if (t) t.__t = ra.want[i]; }); tl = tl.filter(Boolean);   /* (each tile knows where it is: its heights go into the region's grid) */ if (!tl.length) throw new Error('구역 데이터 없음');
      /* a big river is kept once, in w/<id>.json.gz; fetch each the region's tiles name */
      var ids = {}; tl.forEach(function (t) { ['water', 'islands'].forEach(function (k) { (t[k] || []).forEach(function (it) { if (it.f) ids[it.id] = 1; }); }); });
      (window.TM = window.TM || []).push(['tiles got', performance.now()]); var ks = Object.keys(ids), big = {};
      return Promise.all(ks.map(function (id) { return cached(MAP + 'w/' + id + '.json').then(parse).then(function (p) { big[id] = p; }).catch(function () {}); }))
        .then(function () { tl.forEach(function (t) { ['water', 'islands'].forEach(function (k) { (t[k] || []).forEach(function (it) { if (it.f) it.p = big[it.id]; }); t[k] = (t[k] || []).filter(function (it) { return !it.f || it.p; }); }); }); return tl; }); }); }
  RG.load(st);
  /* the tiles put together into the one block of data real.js reads, in the region's own metres (its corner at X0, Y0) */
  /* a divided road whose two one-way halves OSM drew too close together (난계로 by 신설동: two 3-lane carriageways 4.5 m
     apart, where Seoul's painted lines have the yellow centre line midway and the lanes either side, 30 m kerb to kerb):
     their lanes overlapped, there was no centre line and cars met head on. Each one-way way's nodes are moved off the other,
     to its right (Korea drives on the right: the other half is on the left), so the two meet at the line midway between
     them, each as wide as its lanes (3.2 m each, a little room at the middle). Only where the other half runs within that
     width, going the other way, beside the node */
  var CLS = { motorway: 1, trunk: 1, primary: 1, secondary: 1, tertiary: 1, motorway_link: 1, trunk_link: 1, primary_link: 1, secondary_link: 1, tertiary_link: 1, unclassified: 1, residential: 1 };
  function apart(D) { var P = D.pts, one = D.roads.filter(function (r) { return r.o && CLS[r.k] && r.n.length > 1; }); if (one.length < 2) return;
    var G = {}, put = function (r, i) { var a = P[r.n[i]], b = P[r.n[i + 1]], x0 = Math.floor(Math.min(a[0], b[0]) / 30), x1 = Math.floor(Math.max(a[0], b[0]) / 30), y0 = Math.floor(Math.min(a[1], b[1]) / 30), y1 = Math.floor(Math.max(a[1], b[1]) / 30); for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) (G[x + ',' + y] = G[x + ',' + y] || []).push([r, i]); };
    one.forEach(function (r) { for (var i = 0; i + 1 < r.n.length; i++) put(r, i); });
    var lanes = function (r) { return Math.max(1, r.l || 1); }, mv = {};
    one.forEach(function (r) { for (var i = 0; i < r.n.length; i++) { var a = P[r.n[Math.max(0, i - 1)]], b = P[r.n[Math.min(r.n.length - 1, i + 1)]], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < .5) continue; dx /= l; dy /= l;
        var p = P[r.n[i]], rx = -dy, ry = dx, best = null, cx = Math.floor(p[0] / 30), cy = Math.floor(p[1] / 30);   /* (rx, ry): to the right of the way */
        for (var u = -1; u <= 1; u++) for (var v = -1; v <= 1; v++) (G[(cx + u) + ',' + (cy + v)] || []).forEach(function (e) { var o = e[0]; if (o === r) return; var A = P[o.n[e[1]]], B = P[o.n[e[1] + 1]], ex = B[0] - A[0], ey = B[1] - A[1], el = Math.hypot(ex, ey); if (el < .5) return; ex /= el; ey /= el; if (ex * dx + ey * dy > -.9) return;   /* the other half: running back the other way */
          var t = Math.max(0, Math.min(el, (p[0] - A[0]) * ex + (p[1] - A[1]) * ey)), qx = A[0] + ex * t, qy = A[1] + ey * t, side = (qx - p[0]) * rx + (qy - p[1]) * ry, along = (qx - p[0]) * dx + (qy - p[1]) * dy; if (Math.abs(along) > 3) return;
          var need = (lanes(r) + lanes(o)) * 3.2 / 2 + .4; if (side > 0 || -side >= need) return; if (!best || -side < -best.side) best = { side: side, need: need }; });
        if (best) { var k = r.n[i], m = (best.need + best.side) / 2, w = mv[k] || (mv[k] = [0, 0, 0]); w[0] += rx * m; w[1] += ry * m; w[2]++; } } });
    var ks = Object.keys(mv); if (!ks.length) return;
    ks.forEach(function (k) { var w = mv[k], p = P[k]; P[k] = [Math.round((p[0] + w[0] / w[2]) * 10) / 10, Math.round((p[1] + w[1] / w[2]) * 10) / 10]; });
    D.apart = ks.length; }
  var GPK = { h: 'house', a: 'apartments', r: 'retail', o: 'office', s: 'school', i: 'industrial', w: 'warehouse', c: 'church', f: 'farm_auxiliary', y: 'yes' };   /* korea_bld.py's use letters, as OSM's building kinds */
  function build(tl, IX, X0, Y0) {
    var Wr = RG.n * RG.T, Hr = RG.n * RG.T, sh = function (p) { return [Math.round((p[0] - X0) * 10) / 10, Math.round((p[1] - Y0) * 10) / 10]; };
    var nodes = {}, ways = {}, D = { name: IX.name || '서울', w: Wr, h: Hr, pts: [], sig: [], roads: [], blds: [], parks: [], water: [], plazas: [], islands: [], walls: [], trees: [], monu: [], pois: [], stops: [], exits: [], restr: [], rails: [], woods: [], gb: [], credit: IX.credit, region: { X0: X0, Y0: Y0 } };
    var arrows = [], lines = {}, rails = {}, sigs = {}, restr = {}, whole = { water: {}, islands: {} };
    tl.forEach(function (t) { var nd = t.nodes || {}; for (var k in nd) nodes[k] = nd[k]; (t.ways || []).forEach(function (w) { if (w.of == null) { ways[w.id] = w; return; } var W2 = ways[w.id]; if (!W2 || W2.of == null && !W2.part) { W2 = ways[w.id] = {}; for (var q in w) W2[q] = w[q]; W2.n = []; W2.part = 1; } for (var i = 0; i < w.n.length; i++) W2.n[w.of + i] = w.n[i]; });   /* a tile holds only its own stretch of a long road (from its index 'of' on); the stretches put back together, gaps left where no tile of the region has it */ (t.sig || []).forEach(function (s) { sigs[s] = 1; }); (t.restr || []).forEach(function (r) { restr[r.f + '>' + r.v + '>' + r.to + r.t] = r; });
      (t.blds || []).forEach(function (b) { b.p = b.p.map(sh); D.blds.push(b); }); ['parks', 'plazas'].forEach(function (k) { (t[k] || []).forEach(function (r) { D[k].push(r.map(sh)); }); });
      ['water', 'islands'].forEach(function (k) { (t[k] || []).forEach(function (it) { if (it.p) whole[k][it.id] = it.p; else D[k].push(it.map(sh)); }); });   /* water comes whole (one river is one shape), cut to the region below */
      (t.rails || []).forEach(function (r) { rails[r.id] = r; }); (t.woods || []).forEach(function (r) { D.woods.push(r.map(sh)); });
      (t.gb || []).forEach(function (q) { var p = sh([q[0], q[1]]); D.gb.push([p[0], p[1], q[2], q[3]]); });   /* the register's buildings OSM lacks (tools/seoul_fill.py) */
      (t.gp || []).forEach(function (q) { var x = q[2], y = q[3], P = [sh([x / 2, y / 2])]; for (var i = 4; i + 1 < q.length; i += 2) { x += q[i]; y += q[i + 1]; P.push(sh([x / 2, y / 2])); }   /* the national building map's outlines OSM lacks (tools/korea_bld.py): floors, use, corners in half metres as steps */
        var b = { p: P, h: 0, k: GPK[q[1]] || 'yes', nm: '', gis: 1 }; if (q[0]) b.lv = q[0]; D.blds.push(b); });
      (t.walls || []).forEach(function (w) { D.walls.push(w.map(sh)); }); (t.trees || []).forEach(function (p) { D.trees.push(sh(p)); });
      ['monu', 'pois', 'stops', 'exits'].forEach(function (k) { (t[k] || []).forEach(function (q) { var p = sh([q.x, q.y]); q.x = p[0]; q.y = p[1]; D[k].push(q); }); });
      (t.arrows || []).forEach(function (a) { var p = sh([a.x, a.y]); a.x = p[0]; a.y = p[1]; arrows.push(a); }); (t.lines || []).forEach(function (l) { if (!lines[l.i]) { l.p = l.p.map(sh); lines[l.i] = l; } }); });
    var clip = function (r) { var out = r; [[1, 0, 0], [-1, 0, -Wr], [0, 1, 0], [0, -1, -Hr]].forEach(function (E) { if (!out.length) return; var inp = out; out = []; for (var i = 0; i < inp.length; i++) { var A = inp[i], B = inp[(i + 1) % inp.length], da = A[0] * E[0] + A[1] * E[1] - E[2], db = B[0] * E[0] + B[1] * E[1] - E[2];
      if (da >= 0) out.push(A); if ((da >= 0) !== (db >= 0)) { var t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } }); return out; };
    ['water', 'islands'].forEach(function (k) { Object.keys(whole[k]).forEach(function (id) { var c = clip(whole[k][id].map(sh)); if (c.length > 2) D[k].push(c); }); });
    /* the sea: where the region is off the coast, the whole region is water and the land on it its islands (real.js sinks
       water wider than 30 m below the street with banks, as the Han: the sea marked to stand 3 m down). Only where some of
       the region is off the coast; a region with no coast in it is sea only if its middle is off the land */
    D.tunnels = (RG.tunnels || []).filter(function (t) { var m = Math.max(300, Math.min(2000, t[6])); return Math.max(t[2], t[4]) > X0 - m && Math.min(t[2], t[4]) < X0 + Wr + m && Math.max(t[3], t[5]) > Y0 - m && Math.min(t[3], t[5]) < Y0 + Hr + m; }).map(function (t) { return { nm: t[0], ud: t[1], a: [t[2] - X0, t[3] - Y0], b: [t[4] - X0, t[5] - Y0], len: t[6], w: t[7], sw: t[8], h: t[9], ln: t[10], dir: t[11] }; });   /* the tunnels near the region, its metres */
    D.bridges = (RG.bridges || []).filter(function (t) { return Math.max(t[1], t[3]) > X0 - 300 && Math.min(t[1], t[3]) < X0 + Wr + 300 && Math.max(t[2], t[4]) > Y0 - 300 && Math.min(t[2], t[4]) < Y0 + Hr + 300; }).map(function (t) { return { nm: t[0], a: [t[1] - X0, t[2] - Y0], b: [t[3] - X0, t[4] - Y0], len: t[5], w: t[6], sw: t[7], h: t[8], ln: t[9], sep: t[10], kind: t[11], cl: t[12], dir: t[13] }; });   /* the bridges near the region (kind: korea_bridges.py's KINDS) */
    if (RG.coast) { var X1 = X0 + Wr, Y1 = Y0 + Hr, landA = 0, isl = [], ra2 = function (r) { var a = 0; for (var i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(a / 2); }, mid = false;
      RG.coast.forEach(function (L) { var b = L.b; if (b[2] < X0 || b[0] > X1 || b[3] < Y0 || b[1] > Y1) return; var c = clip(L.p.map(sh)); if (c.length > 2) { landA += ra2(c); isl.push(c); } if (inRing(X0 + Wr / 2, Y0 + Hr / 2, L.p)) mid = true; });
      if (landA < Wr * Hr * .995 && (isl.length || !mid)) { var sea = [], k5; for (k5 = 0; k5 < 8; k5++) sea.push([Wr * k5 / 8, 0]); for (k5 = 0; k5 < 8; k5++) sea.push([Wr, Hr * k5 / 8]); for (k5 = 8; k5 > 0; k5--) sea.push([Wr * k5 / 8, Hr]); for (k5 = 8; k5 > 0; k5--) sea.push([0, Hr * k5 / 8]); sea.sea = 1;   /* the region's edge, in steps (real.js takes a ring of under 6 corners for a pond) */ D.water.push(sea); isl.forEach(function (c) { c.coast = 1; D.islands.push(c); }); D.sea = 1;
        D.beaches = []; (RG.beach || []).forEach(function (L) { var b = L.b; if (b[2] < X0 || b[0] > X1 || b[3] < Y0 || b[1] > Y1) return; var c = clip(L.p.map(sh)); if (c.length > 2) D.beaches.push(c); });   /* the beaches (natural=beach): sand, and a gentle shore into the water */
        /* and 1.5 km round the region, so the sea runs on to the horizon: the land there, cut to the four strips round the box (real.js lays it over a sea plane) */
        var E = 1500, strips = [[-E, -E, Wr + E, 0], [-E, Hr, Wr + E, Hr + E], [-E, 0, 0, Hr], [Wr, 0, Wr + E, Hr]], clipTo = function (r, bx) { var out = r; [[1, 0, bx[0]], [-1, 0, -bx[2]], [0, 1, bx[1]], [0, -1, -bx[3]]].forEach(function (Q) { if (!out.length) return; var inp = out; out = []; for (var i = 0; i < inp.length; i++) { var A = inp[i], B = inp[(i + 1) % inp.length], da = A[0] * Q[0] + A[1] * Q[1] - Q[2], db = B[0] * Q[0] + B[1] * Q[1] - Q[2]; if (da >= 0) out.push(A); if ((da >= 0) !== (db >= 0)) { var t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } }); return out; };
        D.farLand = []; RG.coast.forEach(function (L) { var b = L.b; if (b[2] < X0 - E || b[0] > X1 + E || b[3] < Y0 - E || b[1] > Y1 + E) return; var P = null; strips.forEach(function (bx) { if (b[2] < X0 + bx[0] || b[0] > X0 + bx[2] || b[3] < Y0 + bx[1] || b[1] > Y0 + bx[3]) return; P = P || L.p.map(sh); var c = clipTo(P, bx); if (c.length > 2) D.farLand.push(c); }); }); } }
    /* the lie of the land (tools/korea_dem.py: each tile's heights above sea level every 50 m, in decimetres, as steps):
       one grid over the region, the tiles' shared edges once; where a tile has none (the sea), 0 */
    var TST = 50, TN = Math.round(RG.T / TST), TG = Math.round(Wr / TST) + 1, TZ = new Float32Array(TG * TG), tHave = 0;
    tl.forEach(function (t) { var z = t.z; if (!z || !t.__t) return; var n = z[0], gx0 = (t.__t[0] * RG.T - X0) / TST, gy0 = (t.__t[1] * RG.T - Y0) / TST, v = z[1];
      for (var k = 0; k < n * n; k++) { if (k) v += z[k + 1]; var gx = gx0 + k % n, gy = gy0 + Math.floor(k / n); if (gx >= 0 && gy >= 0 && gx < TG && gy < TG) TZ[gy * TG + gx] = v / 10; } tHave++; });
    D.ter = tHave ? { st: TST, n: TG, z: TZ } : null;
    // the roads: whole ways from the tiles, cut to the parts inside the region (as osm2game.py cut them to its box)
    var idx = {}, inside = function (p) { return p[0] >= X0 - 2 && p[0] <= X0 + Wr + 2 && p[1] >= Y0 - 2 && p[1] <= Y0 + Hr + 2; }, ix = function (id) { if (idx[id] == null) { idx[id] = D.pts.length; D.pts.push(sh(nodes[id])); } return idx[id]; };
    Object.keys(ways).forEach(function (id) { var w = ways[id], run = [];
      var nn = []; for (var i2 = 0; i2 < w.n.length; i2++) nn.push(w.n[i2] == null ? null : w.n[i2]); nn.push(null);   /* the gaps (undefined) break the road as the region's edge does */
      /* each piece of the way clipped to the region's box, a node put in where it crosses the edge: a long piece with its
         ends either side of the edge (a tunnel's or a bridge's, often only its two ends in the map) is kept up to the edge,
         not lost for having one node inside */
      var bx0 = X0 - 2, bx1 = X0 + Wr + 2, by0 = Y0 - 2, by1 = Y0 + Hr + 2, c0 = 0, flush = function (c1) { if (run.length > 1) D.roads.push({ id: w.id, k: w.k, l: w.l, o: w.o, n: run.map(ix), nm: w.nm, br: w.br, tn: w.tn, ly: w.ly || 0, c0: c0, c1: c1 }); run = []; };
      var edgeN = function (A, B, t) { var x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t, k = 'e' + x.toFixed(2) + ',' + y.toFixed(2); if (!nodes[k]) nodes[k] = [x, y]; return k; };
      for (var j = 0; j < w.n.length - 1; j++) { var a = w.n[j], b = w.n[j + 1], A = a != null && nodes[a], B = b != null && nodes[b]; if (!A || !B) { flush(1); continue; }
        var t0 = 0, t1 = 1, dx = B[0] - A[0], dy = B[1] - A[1], ok = [[-dx, A[0] - bx0], [dx, bx1 - A[0]], [-dy, A[1] - by0], [dy, by1 - A[1]]].every(function (pq) { var p = pq[0], q = pq[1]; if (Math.abs(p) < 1e-12) return q >= 0; var r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; });   /* (Liang-Barsky) */
        if (!ok || t1 - t0 < 1e-9) { flush(1); continue; }
        var s0 = t0 > 1e-9 ? edgeN(A, B, t0) : a, s1 = t1 < 1 - 1e-9 ? edgeN(A, B, t1) : b;
        if (!run.length || run[run.length - 1] !== s0) { flush(1); run = [s0]; c0 = j > 0 || t0 > 1e-9 ? 1 : 0; }
        run.push(s1); if (t1 < 1 - 1e-9) flush(1); }
      flush(0); });   /* c0, c1: the road goes on past this end, out of the region (or a gap): its real end is not here */
    /* the railways, cut to the parts inside the region */
    Object.keys(rails).forEach(function (id) { var r = rails[id], run = []; r.p.concat([null]).forEach(function (p) { if (p && inside(p)) { run.push(sh(p)); return; } if (run.length > 1) D.rails.push({ k: r.k, br: r.br, sv: r.sv, p: run }); run = []; }); });
    Object.keys(sigs).forEach(function (s) { if (idx[s] != null) D.sig.push(idx[s]); });
    Object.keys(restr).forEach(function (k) { var r = restr[k]; if (idx[r.v] != null) D.restr.push({ t: r.t, f: r.f, v: idx[r.v], to: r.to }); });
    apart(D);
    (window.TM = window.TM || []).push(['tiles fetched+merged', performance.now()]); return { D: D, arrows: arrows, lines: Object.keys(lines).map(function (k) { return lines[k]; }) }; }
  /* carrying the taxi over: called by real.js when the taxi nears the edge of the region and Seoul goes on that way */
  /* carrying the taxi over: the next region is built on this page (no reload), the chip shown meanwhile */
  RG.carry = function (x, y, a, v, keep) {
    if (window.RR && RR.mode === 'taxi' && !RG.taxiOK(x, y)) { RR.carried = false; if (RR.toast) RR.toast('택시 운행은 서울·경기까지예요 · 드라이브 모드에서 가 보세요'); return; }   /* the taxi mode's limits: no region past them */ window.TM = [['carry', performance.now()]]; var st2 = { x: x + RG.X0, y: y + RG.Y0, a: a, v: v, keep: keep }, ra = regionAt(st2.x, st2.y);
    if (job && job.it && job.tx0 === ra.tx0 && job.ty0 === ra.ty0) { var j = job; RR.carried = false; j.bg.dead = Infinity; while (!j.bg.ready) j.it.next(); swap(j); return; }   /* the region being made is the one: finish it here */
    job = null; RG.carried = true; RG.t0 = performance.now();
    var chip = document.getElementById('rgchip'); if (!chip) { document.body.insertAdjacentHTML('beforeend', '<div id="rgchip" class="chip" style="left:50%;top:45%;transform:translateX(-50%);font-size:16px;z-index:9">다음 구역 불러오는 중…</div>'); chip = document.getElementById('rgchip'); } chip.hidden = false;
    setTimeout(function () { RG.load(st2).then(function () { (function hide() { if (window.RR && RR.ready) { chip.hidden = true; RG.lastSwap = performance.now() - RG.t0; } else requestAnimationFrame(hide); })(); }); }, 30); };
  /* ahead of an edge: the tiles of the region the taxi would go on into are fetched now (they are kept), so at the edge
     only the building is left to do */
  /* which city a point is in (region metres): the cities' outlines are in the index (seoul_tiles.py --areas) - for the
     name on screen and the fare's city limits; null outside them all */
  var inRing = function (x, y, r) { var o = false; for (var i = 0, j = r.length - 1; i < r.length; j = i++) { var a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / ((b[1] - a[1]) || 1e-9) + a[0]) o = !o; } return o; };
  var bbOf = function (r) { if (!r.bb) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; r.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }); r.bb = [x0, y0, x1, y1]; } return r.bb; };
  RG.text = getJ;   /* a map file's text (drive.js: the main roads' network, the coast) */
  RG.tile = getTile;   /* a tile as parsed (drive.js: the map's close look) */
  RG.areasAtAbs = function (x, y) { return RG.areasAt(x - RG.X0, y - RG.Y0); };
  RG.areasAt = function (x, y) { var IX = RG.index, out = []; if (!IX || !IX.areas) return out; var ax = x + RG.X0, ay = y + RG.Y0;
    IX.areas.forEach(function (A) { if (A.rings.some(function (r) { var b = bbOf(r); return ax >= b[0] && ax <= b[2] && ay >= b[1] && ay <= b[3] && inRing(ax, ay, r); })) out.push(A); }); return out; };
  /* the city (the most local: 시·군, or a 특별시·광역시 itself) and the province (도, or the 특별시·광역시) */
  RG.areaAt = function (x, y) { var as = RG.areasAt(x, y), best = null; as.forEach(function (A) { if (!best || (A.lv || 0) > (best.lv || 0)) best = A; }); var pr = as.filter(function (A) { return A.lv === 4; })[0];
    if (pr && /(특별시|광역시|특별자치시)$/.test(pr.nm)) return { id: pr.id, nm: pr.nm.replace(/(특별자치시|특별시|광역시)$/, ''), lv: 4, sub: best }; return best; };
  RG.provinceAt = function (x, y) { return RG.areasAt(x, y).filter(function (A) { return A.lv === 4; })[0] || null; };
  /* the taxi works in Seoul and Gyeonggi only; everywhere else is for the drive mode (an older index without provinces:
     everywhere) */
  RG.taxiOK = function (x, y) { var IX = RG.index; if (IX && IX.fake) return true; if (!IX || !IX.areas || !IX.areas.some(function (A) { return A.lv === 4; })) return true; var P = RG.provinceAt(x, y); return !!P && /^(서울특별시|경기도)$/.test(P.nm); };
  RG.prefetch = function (x, y, a) { if (!RG.have) return; var ax = x + RG.X0 + Math.sin(a) * 250, ay = y + RG.Y0 - Math.cos(a) * 250, ra = regionAt(ax, ay);
    ra.want.forEach(function (t) { cached(tilePath(t[0], t[1])); });
    /* the region beyond the near edge (or edges, at a corner): 600 m past the taxi toward each edge within 700 m that it is heading for (350 m for the edge it has just come over: only if
       it really turns back) - not along
       its heading, which swings at every turn and kept dropping the half-made region for another */
    var Wr = RG.n * RG.T, hx = Math.sin(a), hy = -Math.cos(a), cf = RG.cameFrom || [0, 0], lim = function (d, c) { return d === c ? 350 : 700; }, ex = x > Wr - lim(1, cf[0]) && hx > .3 ? 1 : x < lim(-1, cf[0]) && hx < -.3 ? -1 : 0, ey = y > Wr - lim(1, cf[1]) && hy > .3 ? 1 : y < lim(-1, cf[1]) && hy < -.3 ? -1 : 0; if (!ex && !ey) return;   /* only an edge it is going toward: just over into a region, the edge behind is near too, and making that region would carry it back */
    var bx = x + RG.X0 + ex * 600, by = y + RG.Y0 + ey * 600; ahead(regionAt(bx, by), bx, by, a); };
  /* ---------- the next region made while this one is driven (as open-world games stream theirs) ----------
     Within 700 m of an edge it is heading for, the region the taxi is heading into is made in the background, BUDGET ms a frame
     (realWorld(bg) runs its steps until the time is up and waits for the next frame). Once it is all made, and the taxi
     is 450 m or more inside it (the edge just left behind then over 350 m away, so the old region is not made again at once -
     a route zigzagging by an edge once carried the taxi back and forth), it takes over at once: the taxi kept exactly where it is, going as it was, the camera
     where it was. Only handing the new world to the graphics chip is left to that moment. If the taxi turns away for
     another region the job is dropped (nothing of it was on the chip); if it reaches the edge before the job is done,
     the rest is done there and then, behind the chip, as before */
  var job = null, BUDGET = 8;
  RG.job = function () { return job; };
  function ahead(ra, ax, ay, a) { if (window.RR && RR.mode === 'taxi' && !RG.taxiOK(ax - RG.X0, ay - RG.Y0)) return; if (!window.RR || RR.carried || !RR.taxi || document.body.classList.contains('intitle')) return;
    if (ra.tx0 === RG.tx0 && ra.ty0 === RG.ty0) return; if (job && job.tx0 === ra.tx0 && job.ty0 === ra.ty0) return;
    var T = RG.T, j = job = { tx0: ra.tx0, ty0: ra.ty0, X0: ra.tx0 * T, Y0: ra.ty0 * T, t0: performance.now(), work: 0, steps: 0, maxStep: 0 };
    tilesOf(ra).then(function (tl) { if (job !== j) return; var t1 = performance.now(), d = build(tl, RG.index, j.X0, j.Y0); j.work += performance.now() - t1;
      j.bg = { D: d.D, lines: d.lines, arrows: d.arrows, start: { x: ax - j.X0, y: ay - j.Y0, a: a, v: 0 }, dead: 0, go: false, ready: false, dbg: !!RG.dbg, gaps: [] };
      j.it = window.realWorld(j.bg); requestAnimationFrame(function () { pump(j); }); }).catch(function () { if (job === j) job = null; }); }
  function pump(j) { if (job !== j || !j.it || j.bg.go) return; requestAnimationFrame(function () { pump(j); });   /* one loop per job: a dropped job's loop ends (each loop once ran the current job, so a few dropped jobs made it several times the time a frame) */
    if (!j.bg.ready) { var t0 = performance.now(), TMn = (window.TM || []).length, lab = TMn ? window.TM[TMn - 1][0] : ''; var W0 = RG.n * RG.T, e0 = Math.min(RR.taxi.x, RR.taxi.y, W0 - RR.taxi.x, W0 - RR.taxi.y); j.bg.dead = t0 + (RG.budget || BUDGET) * (e0 < 380 ? 2 : 1);   /* near the edge, more each frame: it should be made before the edge is reached */ j.bg.lastL = t0; j.bg.lastAt = 'pump'; j.it.next(); var dt = performance.now() - t0; RG.pumpMs = (RG.pumpMs || 0) + dt; j.work += dt; j.steps++; j.maxStep = Math.max(j.maxStep, dt); if (dt > 20) (j.big = j.big || []).push([lab, Math.round(dt)]); if (j.bg.ready) j.readyAt = performance.now(); return; }
    var t = RR.taxi; if (!t || RR.carried || RR.paused) return;
    var lx = t.x + RG.X0 - j.X0, ly = t.y + RG.Y0 - j.Y0, W = RG.n * RG.T, m = 450; if (lx > m && ly > m && lx < W - m && ly < W - m) swap(j); }
  /* the made world takes over: where the taxi and camera are now, in the new region's metres; the passenger and the day's
     takings handed over as at an edge (biz.js reads REGION.start.keep) */
  function swap(j) { var t0 = performance.now(), t = RR.taxi, cam = RR.camera ? RR.camera() : null, dX = j.X0 - RG.X0, dY = j.Y0 - RG.Y0, keep = RR.keepState ? RR.keepState() : null;
    var S = j.bg.start; S.x = t.x - dX; S.y = t.y - dY; S.a = t.a; S.v = t.v; S.z = t.z || 0; S.keep = keep; S.exact = true; S.cam = cam ? [cam.position.x - dX, cam.position.y, cam.position.z - dY] : null;
    RG.cameFrom = [-Math.sign(dX), -Math.sign(dY)]; RG.X0 = j.X0; RG.Y0 = j.Y0; RG.tx0 = j.tx0; RG.ty0 = j.ty0; RG.start = S; job = null;
    window.TM = [['swap begin', t0]]; j.bg.go = true; j.bg.dead = Infinity; while (!j.it.next().done) {}
    RG.lastJob = { work: Math.round(j.work), steps: j.steps, maxStep: Math.round(j.maxStep), wait: Math.round(t0 - (j.readyAt || t0)), made: Math.round((j.readyAt || t0) - j.t0), big: j.big || [], gaps: j.bg.gaps };
    (function done() { if (RR.ready) RG.lastSwap = performance.now() - t0; else requestAnimationFrame(done); })(); }
  RG.edgeNear = function (x, y) { var T = RG.T, m = 250, Wr = RG.n * T; if (x > m && y > m && x < Wr - m && y < Wr - m) return false;
    var tx = Math.floor((x + RG.X0) / T), ty = Math.floor((y + RG.Y0) / T), dx = x < m ? -1 : x > Wr - m ? 1 : 0, dy = y < m ? -1 : y > Wr - m ? 1 : 0;
    return !!(RG.have[(tx + dx) + '_' + (ty + dy)] || RG.have[(tx + dx) + '_' + ty] || RG.have[tx + '_' + (ty + dy)]); };
})();
