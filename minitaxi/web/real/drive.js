// drive.js — the drive mode's map of the whole country and its way-finding. The map is South Korea's main roads
// (motorway to tertiary, and the car ferries to 제주, 울릉도 and the islands, tools/korea_net.py: junctions and the roads between them, in the tiles' metres). Drag to move it,
// pinch (or the wheel, or + and -) to zoom, tap a place to go there: the way is found over the main roads (A*, by the
// time at each road's usual speed) and shown on the map; while driving, the next stretch of it is handed to the game's
// own route-finding (biz.js) as the place to make for, a few hundred metres ahead inside the region, so the lanes and
// turns are guided as in the taxi game. Map data © OpenStreetMap contributors (ODbL).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var RR = window.RR = window.RR || {};
  var NET = null, loading = null;
  /* the usual speed on each class of road (km/h): 고속도로 100, 국도·자동차전용 80, 큰길 60, 중간 길 50, 작은 큰길 40 */
  var KMH = [100, 80, 60, 50, 40, 30], MPS = KMH.map(function (k) { return k / 3.6; });
  /* a car ferry (class 5, tools/korea_net.py) costs its minutes at sea (OSM's duration) and half an hour to board */
  var cost = function (e) { return e[2] === 5 ? (e[7] || 60) * 60 + 1800 : e[4] / MPS[e[2]]; };
  function load() { if (NET) return Promise.resolve(NET); if (loading) return loading;
    loading = REGION.text('seoul/net.json').then(function (t) { var d = JSON.parse(t); prep(d); NET = d; return d; }); return loading; }
  /* the network made ready: each node's edges out (both ways but one-way roads), each edge's line, and grids to find
     the edges in view and the junction nearest a point */
  function prep(d) { var n = d.n.length / 2, E = d.e, deg = new Int32Array(n + 1);
    E.forEach(function (e) { deg[e[0]]++; if (!e[3]) deg[e[1]]++; });
    var st = new Int32Array(n + 1); for (var i = 0; i < n; i++) st[i + 1] = st[i] + deg[i]; var fill = st.slice(0, n), to = new Int32Array(st[n]), eid = new Int32Array(st[n]);
    E.forEach(function (e, k) { to[fill[e[0]]] = e[1]; eid[fill[e[0]]++] = k; if (!e[3]) { to[fill[e[1]]] = e[0]; eid[fill[e[1]]++] = k; } });
    d.N = n; d.st = st; d.to = to; d.eid = eid; d.G = {}; d.NG = {}; d.F = []; E.forEach(function (e, k) { if (e[2] === 5) d.F.push(k); });
    E.forEach(function (e, k) { var a = e[0], b = e[1], xs = [d.n[2 * a], d.n[2 * b]], ys = [d.n[2 * a + 1], d.n[2 * b + 1]]; for (var j = 0; j < e[5].length; j += 2) { xs.push(e[5][j]); ys.push(e[5][j + 1]); }
      var x0 = Math.floor(Math.min.apply(null, xs) / 10000), x1 = Math.floor(Math.max.apply(null, xs) / 10000), y0 = Math.floor(Math.min.apply(null, ys) / 10000), y1 = Math.floor(Math.max.apply(null, ys) / 10000);
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) (d.G[x + ',' + y] = d.G[x + ',' + y] || []).push(k); });
    for (i = 0; i < n; i++) { var key = Math.floor(d.n[2 * i] / 2000) + ',' + Math.floor(d.n[2 * i + 1] / 2000); (d.NG[key] = d.NG[key] || []).push(i); } }
  function nearestNode(x, y, maxR) { var d = NET, best = -1, bd = (maxR || 3000) * (maxR || 3000), cx = Math.floor(x / 2000), cy = Math.floor(y / 2000), R = Math.ceil((maxR || 3000) / 2000);
    for (var i = -R; i <= R; i++) for (var j = -R; j <= R; j++) (d.NG[(cx + i) + ',' + (cy + j)] || []).forEach(function (k) { var dx = d.n[2 * k] - x, dy = d.n[2 * k + 1] - y, q = dx * dx + dy * dy; if (q < bd) { bd = q; best = k; } }); return best; }
  /* A*: time on each road at its class's speed; the straight line at 100 km/h as the estimate */
  function findWay(a, b) { var d = NET, n = d.N, g = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), fe = new Int32Array(n).fill(-1), done = new Uint8Array(n), H = [], bx = d.n[2 * b], by = d.n[2 * b + 1];
    var h = function (k) { return Math.hypot(d.n[2 * k] - bx, d.n[2 * k + 1] - by) / MPS[0]; };
    var push = function (k, f) { H.push([f, k]); var i = H.length - 1; while (i > 0) { var p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; var t = H[p]; H[p] = H[i]; H[i] = t; i = p; } };
    var pop = function () { var top = H[0], last = H.pop(); if (H.length) { H[0] = last; var i = 0; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < H.length && H[l][0] < H[m][0]) m = l; if (r < H.length && H[r][0] < H[m][0]) m = r; if (m === i) break; var t = H[m]; H[m] = H[i]; H[i] = t; i = m; } } return top; };
    g[a] = 0; push(a, h(a)); var seen = 0;
    while (H.length) { var k = pop()[1]; if (done[k]) continue; done[k] = 1; if (k === b) break; if (++seen > 400000) return null;
      for (var q = d.st[k]; q < d.st[k + 1]; q++) { var m = d.to[q], e = d.e[d.eid[q]], c = g[k] + cost(e); if (c < g[m]) { g[m] = c; from[m] = k; fe[m] = d.eid[q]; push(m, c + h(m)); } } }
    if (!isFinite(g[b])) return null;
    var pts = [], fer = [], k2 = b; while (k2 !== a) { var e2 = d.e[fe[k2]], p = from[k2], seg = [[d.n[2 * e2[0]], d.n[2 * e2[0] + 1]]];
      if (e2[2] === 5) fer.unshift({ a: [d.n[2 * p], d.n[2 * p + 1]], b: [d.n[2 * k2], d.n[2 * k2 + 1]], nm: e2[6] || '배', min: e2[7] || 60 }); for (var j = 0; j < e2[5].length; j += 2) seg.push([e2[5][j], e2[5][j + 1]]); seg.push([d.n[2 * e2[1]], d.n[2 * e2[1] + 1]]);
      if (e2[0] !== p) seg.reverse(); seg.pop(); pts = seg.concat(pts); k2 = p; }
    pts.push([d.n[2 * b], d.n[2 * b + 1]]); var cum = [0]; for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    /* each ferry's place on the way: where it sails from, and the first point past where it lands (on the road again) */
    fer.forEach(function (f) { var bi = 0, bd = 1e18, ei = 0, ed = 1e18; pts.forEach(function (q, i) { var da = (q[0] - f.a[0]) * (q[0] - f.a[0]) + (q[1] - f.a[1]) * (q[1] - f.a[1]), db = (q[0] - f.b[0]) * (q[0] - f.b[0]) + (q[1] - f.b[1]) * (q[1] - f.b[1]); if (da < bd) { bd = da; bi = i; } if (db < ed) { ed = db; ei = i; } }); f.ia = bi; f.ib = Math.min(pts.length - 1, ei + 1); });
    return { pts: pts, cum: cum, len: cum[cum.length - 1], secs: g[b], fer: fer }; }

  // ---------- the way being driven ----------
  var W = null;   // { pts, cum, len, secs, nm, dest: [x, y], at, goalAbs, goalObj, gen }
  function absTaxi() { var t = RR.taxi; return [t.x + REGION.X0, t.y + REGION.Y0]; }
  var START = null;   // a start the player picked on the map ({ p: [x, y], nm }), else the taxi's own place
  function setWay(dest, nm) { return load().then(function () { var p = START ? START.p : absTaxi(), a = nearestNode(p[0], p[1], 5000), b = nearestNode(dest[0], dest[1], 5000);
    if (a < 0 || b < 0) { RR.toast && RR.toast('그 근처에 큰길이 없어요'); return null; } var w = a === b ? null : findWay(a, b); if (!w) { RR.toast && RR.toast('길을 찾지 못했어요'); return null; }
    w.nm = nm; w.dest = dest; w.at = 0; w.from = START; W = w; return w; }); }
  /* the way set from a picked start: once the map is shut the taxi is carried there, on the road at the way's first junction, facing along it */
  function toStart() { if (!W || !W.from) return; var p = absTaxi(), q = W.pts[0], n = W.pts[Math.min(W.pts.length - 1, 2)]; W.from = null; START = null;
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 200) return; W.at = 0; W.goalObj = null; RR.toast && RR.toast('출발지로 옮겼어요 · 길안내를 시작해요');
    var keep = RR.keepState ? RR.keepState() : null; REGION.carry(q[0] - REGION.X0, q[1] - REGION.Y0, Math.atan2(n[0] - q[0], -(n[1] - q[1])), 0, keep); }
  /* on board: the taxi is carried to where the ferry lands, on the road by the pier there, facing on along the way */
  function cross(F) { F.done = true; var L = W.pts[F.ib], N2 = W.pts[Math.min(W.pts.length - 1, F.ib + 1)], a = Math.atan2(N2[0] - L[0], -(N2[1] - L[1]));
    W.at = F.ib; W.goalObj = null; RR.toast && RR.toast('⛴ ' + F.nm + ' · 배에 차를 싣고 건너요 (약 ' + hm(F.min * 60) + ')');
    var keep = RR.keepState ? RR.keepState() : null; REGION.carry(L[0] - REGION.X0, L[1] - REGION.Y0, a, 0, keep); }
  RR.drive = {
    active: function () { return !!W && RR.mode === 'drive'; },
    clear: function () { W = null; },
    /* where the game's own route-finding should make for now: a point of the way 700 m on (or the end), pulled back to lie
       inside the region; the same object while it moves under 80 m, so the route is not found again every second */
    goal: function () { if (!W || RR.mode !== 'drive' || !RR.taxi) return null; var p = absTaxi(), best = W.at, bd = 1e18;
      for (var i = Math.max(0, W.at - 20); i < Math.min(W.pts.length, W.at + 400); i++) { var dx = W.pts[i][0] - p[0], dy = W.pts[i][1] - p[1], q = dx * dx + dy * dy; if (q < bd) { bd = q; best = i; } }
      W.at = best; W.off = Math.sqrt(bd);
      var F = (W.fer || []).filter(function (f) { return !f.done && f.ib > best; })[0];
      if (F && (F.ia <= best + 1 || Math.hypot(p[0] - F.a[0], p[1] - F.a[1]) < 150)) { cross(F); return null; }   /* at the pier: on board */
      var want = Math.min(W.len, W.cum[best] + 700, F ? W.cum[F.ia] : 1e18), j = best; while (j < W.pts.length - 1 && W.cum[j] < want) j++;
      var Wr = REGION.n * REGION.T, inR = function (q) { var x = q[0] - REGION.X0, y = q[1] - REGION.Y0; return x > 60 && y > 60 && x < Wr - 60 && y < Wr - 60; };
      while (j > best && !inR(W.pts[j])) j--;
      var tg = W.pts[j]; if (!W.goalObj || W.gen !== RR.gen || Math.hypot(tg[0] - W.goalAbs[0], tg[1] - W.goalAbs[1]) > 80) { W.goalAbs = tg; W.gen = RR.gen; W.goalObj = { x: tg[0] - REGION.X0, y: tg[1] - REGION.Y0, nm: W.nm }; }
      return W.goalObj; },
    left: function () { return W ? Math.max(0, W.len - W.cum[W.at]) : 0; },
    name: function () { return W ? W.nm : ''; },
    arrived: function () { if (!W) return false; var p = absTaxi(); return Math.hypot(p[0] - W.dest[0], p[1] - W.dest[1]) < 60 || (W.len - W.cum[W.at] < 40); },
    off: function () { return W ? W.off || 0 : 0; },
    reroute: function () { if (W) return setWay(W.dest, W.nm); },
    open: openMap,
    start: function (x, y, nm) { START = x == null ? null : { p: [x, y], nm: nm || '출발지' }; },   // (tests) a start in absolute metres
    shut: closeMap,   // (tests)
    go: function (x, y, nm) { return setWay([x, y], nm || '목적지').then(function (w) { info(); draw(); return w; }); },   // (tests) a destination in absolute metres
    way: function () { return W; },   // (tests)
    look: function (x, y, s) { view.x = x; view.y = y; if (s) view.s = s; draw(); } };

  // ---------- the map ----------
  var view = { x: 0, y: 0, s: 20 }, cv = null, ctx = null, pend = null;
  var sched = function () { if (!pend) pend = requestAnimationFrame(function () { pend = null; draw(); }); };
  /* the coast (tools/korea_coast.py: OSM's coastline joined into rings, simplified to 120 m for the whole country and
     12 m for a closer look) and the big rivers and lakes, each line with its box so only those in view are drawn */
  var COAST = null;
  function loadCoast() { if (COAST !== null) return; COAST = false; REGION.text('seoul/coast.json').then(function (t) { var d = JSON.parse(t), o = {};
      ['lo', 'hi', 'wa'].forEach(function (k) { o[k] = (d[k] || []).map(function (e) { var x = e[1], y = e[2], P = [x, y], b = [x, y, x, y]; for (var i = 3; i + 1 < e.length; i += 2) { x += e[i]; y += e[i + 1]; P.push(x, y); if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } return { c: e[0], p: P, b: b }; }); });
      COAST = o; sched(); }).catch(function () {}); }
  /* a close look (100 px under about 1 km): each 1 km tile's own roads, water, parks, buildings and the names of its
     stations and such, from the map's tiles (REGION.tile), cut down to what the map draws and kept */
  var RCL = { motorway: 0, motorway_link: 1, trunk: 1, trunk_link: 2, primary: 2, primary_link: 3, secondary: 3, secondary_link: 4, tertiary: 4, tertiary_link: 4, residential: 5, unclassified: 5, living_street: 6, service: 6 };
  var RW = [26, 20, 16, 13, 10, 7, 4.5], RC = ['#e8913a', '#f2c230', '#fffdf6', '#fffdf6', '#fffdf6', '#ffffff', '#f4f1ea'];
  var LABK = { station: 1, townhall: 1, hospital: 2, attraction: 2, museum: 2, police: 3, hotel: 3, university: 2, school: 3, college: 3, theatre: 3, supermarket: 4, bank: 4 };
  var DT = {}, DTo = [], BIGW = {};
  function reduce(t) { var nd = t.nodes || {}, o = { roads: [], water: [], parks: [], blds: [], lab: [], isl: [] };
    (t.ways || []).forEach(function (w) { var c = RCL[w.k]; if (c == null) return; var P = []; w.n.forEach(function (id) { var q = nd[id]; if (q) P.push(q[0], q[1]); }); if (P.length > 3) o.roads.push({ c: c, p: P, nm: w.nm || '' }); });
    (t.water || []).forEach(function (it) { if (it.f) { var id = it.id; if (BIGW[id] === undefined) { BIGW[id] = null; REGION.text('seoul/w/' + id + '.json').then(function (x) { BIGW[id] = JSON.parse(x); sched(); }).catch(function () {}); } o.water.push(id); } else o.water.push(it.p || it); });
    (t.islands || []).forEach(function (it) { if (!it.f) o.isl.push(it.p || it); });   /* the islands in a river (밤섬, 노들섬) */
    (t.parks || []).concat(t.woods || []).forEach(function (r) { o.parks.push(r); });
    (t.blds || []).forEach(function (b) { o.blds.push(b.p); });
    (t.gp || []).forEach(function (q) { var x = q[2], y = q[3], P = [[x / 2, y / 2]]; for (var i = 4; i + 1 < q.length; i += 2) { x += q[i]; y += q[i + 1]; P.push([x / 2, y / 2]); } o.blds.push(P); });
    (t.pois || []).forEach(function (p) { if (LABK[p.k] && p.nm) o.lab.push({ x: p.x, y: p.y, nm: p.nm, r: LABK[p.k] }); }); return o; }
  function tileD(ix, iy) { var k = ix + '_' + iy; if (k in DT) return DT[k]; if (!REGION.have || !REGION.have[k]) { DT[k] = false; return false; }
    DT[k] = null; DTo.push(k); if (DTo.length > 120) delete DT[DTo.shift()]; REGION.tile(ix, iy).then(function (t) { DT[k] = t ? reduce(t) : false; sched(); }).catch(function () { DT[k] = false; }); return null; }
  function poly(P, close) { if (!P.length) return; var q = toScr(P[0][0], P[0][1]); ctx.moveTo(q[0], q[1]); for (var i = 1; i < P.length; i++) { q = toScr(P[i][0], P[i][1]); ctx.lineTo(q[0], q[1]); } if (close) ctx.closePath(); }
  function flat(P, close) { var q = toScr(P[0], P[1]); ctx.moveTo(q[0], q[1]); for (var i = 2; i + 1 < P.length; i += 2) { q = toScr(P[i], P[i + 1]); ctx.lineTo(q[0], q[1]); } if (close) ctx.closePath(); }
  var COL = ['#e8913a', '#f2c230', '#ffffff', '#ffffff', '#fbf8f1'], WID = [3.2, 2.6, 2, 1.6, 1.2];
  function build() { if ($('dmap')) return;
    document.body.insertAdjacentHTML('beforeend', '<section id="dmap" hidden style="position:fixed;inset:0;z-index:6;background:#d9d4c7"><canvas id="dmc" style="position:absolute;inset:0;width:100%;height:100%;touch-action:none"></canvas>' +
      '<div style="position:absolute;left:8px;top:8px;right:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button id="dm-x" class="mbtn" style="width:auto;margin:0;padding:6px 12px">닫기</button><button id="dm-in" class="mbtn alt" style="width:auto;margin:0;padding:6px 14px">+</button><button id="dm-out" class="mbtn alt" style="width:auto;margin:0;padding:6px 14px">−</button><button id="dm-me" class="mbtn alt" style="width:auto;margin:0;padding:6px 12px">내 위치</button><button id="dm-st" class="mbtn alt" style="width:auto;margin:0;padding:6px 12px">출발지</button><button id="dm-ds" class="mbtn" style="width:auto;margin:0;padding:6px 12px">도착지</button><button id="dm-clr" class="mbtn alt" style="width:auto;margin:0;padding:6px 12px">지우기</button>' +
      '<div id="dm-info" class="chip" style="position:static;font-size:13px">지도를 눌러 목적지를 고르세요</div></div><div class="chip" style="right:8px;bottom:6px;font-size:10px;position:absolute">지도 © OpenStreetMap 기여자</div></section>');
    cv = $('dmc'); ctx = cv.getContext('2d');
    $('dm-x').onclick = closeMap; $('dm-in').onclick = function () { zoom(.5); }; $('dm-out').onclick = function () { zoom(2); }; $('dm-me').onclick = function () { var p = absTaxi(); view.x = p[0]; view.y = p[1]; draw(); }; $('dm-clr').onclick = function () { W = null; START = null; info(); draw(); };
    $('dm-st').onclick = function () { setPick('start'); }; $('dm-ds').onclick = function () { setPick('dest'); };
    var pts = {}, start = null, moved = 0, pinch = null;
    cv.addEventListener('pointerdown', function (e) { cv.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY]; moved = 0; start = { t: performance.now(), x: e.clientX, y: e.clientY }; var ks = Object.keys(pts); if (ks.length === 2) { var a = pts[ks[0]], b = pts[ks[1]]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: view.s }; } });
    cv.addEventListener('pointermove', function (e) { if (!pts[e.pointerId]) return; var o = pts[e.pointerId], ks = Object.keys(pts); pts[e.pointerId] = [e.clientX, e.clientY];
      if (ks.length === 2 && pinch) { var a = pts[ks[0]], b = pts[ks[1]], dd = Math.hypot(a[0] - b[0], a[1] - b[1]); view.s = Math.max(1.5, Math.min(2500, pinch.s * pinch.d / Math.max(10, dd))); moved += 99; }
      else { view.x -= (e.clientX - o[0]) * view.s; view.y -= (e.clientY - o[1]) * view.s; moved += Math.abs(e.clientX - o[0]) + Math.abs(e.clientY - o[1]); }
      if (!pend) pend = requestAnimationFrame(function () { pend = null; draw(); }); });
    var up = function (e) { if (!pts[e.pointerId]) return; delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch = null;
      if (moved < 10 && start && performance.now() - start.t < 400 && !Object.keys(pts).length) tap(e.clientX, e.clientY); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', function (e) { delete pts[e.pointerId]; pinch = null; });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); zoom(e.deltaY > 0 ? 1.25 : .8); }, { passive: false });
    addEventListener('resize', function () { if (!$('dmap').hidden) draw(); }); }
  /* which point a tap sets: the destination (as before), or the start (then back to the destination) */
  var PICK = 'dest';
  function setPick(k) { PICK = k; $('dm-st').className = 'mbtn' + (k === 'start' ? '' : ' alt'); $('dm-ds').className = 'mbtn' + (k === 'dest' ? '' : ' alt'); info(); }
  function zoom(k) { view.s = Math.max(1.5, Math.min(2500, view.s * k)); draw(); }
  function openMap() { build(); $('dmap').hidden = false; RR.paused = true; var p = absTaxi(); if (!W) { view.x = p[0]; view.y = p[1]; } loadCoast(); info('큰길 지도를 불러오는 중…'); load().then(function () { info(); draw(); }); draw(); }
  function closeMap() { $('dmap').hidden = true; RR.paused = false; toStart(); }
  function info(t) { var el = $('dm-info'); if (!el) return; if (t) { el.textContent = t; return; }
    if (PICK === 'start') { el.textContent = '출발할 곳을 누르세요' + (START ? ' · 지금: ' + START.nm : ''); return; }
    if (!W && START) { el.textContent = '출발: ' + START.nm + ' · 이제 도착지를 누르세요'; return; }
    el.textContent = W ? ((W.from ? W.from.nm + ' → ' : '') + W.nm + ' · ' + (W.len / 1000).toFixed(W.len < 10000 ? 1 : 0) + ' km · 약 ' + hm(W.secs) + (W.fer && W.fer.length ? ' · 배 ' + W.fer.map(function (f) { return f.nm.split(' / ')[0]; }).join(', ') : '')) : '지도를 눌러 목적지를 고르세요'; }
  function hm(s) { var m = Math.round(s / 60); return m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60) + '분' : m + '분'; }
  function toScr(x, y) { return [(x - view.x) / view.s + cv.width / 2 / devicePixelRatio, (y - view.y) / view.s + cv.height / 2 / devicePixelRatio]; }
  /* what a tapped place is called: a station or such within 150 m, else the nearest named road within 60 m (when the close look is in) */
  function nearName(x, y) { var bl = null, bd = 150, br = null, brd = 60, t = DT[Math.floor(x / 1000) + '_' + Math.floor(y / 1000)];
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) { var td = DT[(Math.floor(x / 1000) + i) + '_' + (Math.floor(y / 1000) + j)]; if (!td) continue;
      td.lab.forEach(function (l) { var d = Math.hypot(l.x - x, l.y - y) + l.r * 20; if (d < bd) { bd = d; bl = l.nm; } });
      td.roads.forEach(function (r) { if (!r.nm) return; for (var k = 0; k + 1 < r.p.length; k += 2) { var d = Math.hypot(r.p[k] - x, r.p[k + 1] - y); if (d < brd) { brd = d; br = r.nm; } } }); }
    return bl ? bl + ' 근처' : br ? br + ' 근처' : null; }
  function tap(cx, cy) { if (!NET) return; var r = cv.getBoundingClientRect(), x = view.x + (cx - r.left - r.width / 2) * view.s, y = view.y + (cy - r.top - r.height / 2) * view.s;
    var A = REGION.areasAtAbs ? REGION.areasAtAbs(x, y) : [], city = A.filter(function (a) { return a.lv === 6; })[0] || A[0], nm = (city ? city.nm + ' ' : '') + '목적지', near = nearName(x, y);
    if (near) nm = (city ? city.nm + ' ' : '') + near;
    if (PICK === 'start') { START = { p: [x, y], nm: nm.replace(/ 목적지$/, '') }; var dk = W && W.dest, dn = W && W.nm; W = null; setPick('dest'); if (!dk) { info(); draw(); return; } x = dk[0]; y = dk[1]; nm = dn; }   /* a start: then the way again to the same destination, if there was one */
    info('길을 찾는 중…'); setTimeout(function () { setWay([x, y], nm).then(function (w) { info(); draw(); if (w) RR.toast && RR.toast('길안내를 시작해요 · ' + (w.len / 1000).toFixed(1) + ' km'); }); }, 30); }
  function draw() { if (!cv || $('dmap').hidden) return; var dpr = devicePixelRatio || 1, Wd = cv.clientWidth, Hd = cv.clientHeight; if (cv.width !== Wd * dpr) { cv.width = Wd * dpr; cv.height = Hd * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); var x0 = view.x - Wd / 2 * view.s, x1 = view.x + Wd / 2 * view.s, y0 = view.y - Hd / 2 * view.s, y1 = view.y + Hd / 2 * view.s;
    /* the sea, and the land on it (the coast); until the coast is in, all land */
    var C = COAST && COAST[view.s > 25 ? 'lo' : 'hi'], inV = function (b, m) { return b[2] >= x0 - m && b[0] <= x1 + m && b[3] >= y0 - m && b[1] <= y1 + m; };
    ctx.fillStyle = C ? '#b9d3e2' : '#e7e1d3'; ctx.fillRect(0, 0, Wd, Hd);
    var land = function () { ctx.beginPath(); C.forEach(function (L) { if (L.c && inV(L.b, 0)) flat(L.p, true); }); };
    if (C) { land(); ctx.fillStyle = '#e7e1d3'; ctx.fill(); ctx.strokeStyle = '#8fb3c9'; ctx.lineWidth = 1; ctx.stroke(); }
    if (C && view.s <= 250) { ctx.fillStyle = '#9fc4dc'; ctx.beginPath(); COAST.wa.forEach(function (L) { if (inV(L.b, 0)) flat(L.p, true); }); ctx.fill(); }   /* the big rivers and lakes (한강, 낙동강, 소양호...) */
    /* close: each tile's water, parks, buildings and every road, with their names */
    var close = view.s <= 10, tiles = [], miss = 0;
    if (close) { for (var tx = Math.floor(x0 / 1000); tx <= Math.floor(x1 / 1000); tx++) for (var ty = Math.floor(y0 / 1000); ty <= Math.floor(y1 / 1000); ty++) { var td = tileD(tx, ty); if (td) tiles.push(td); else if (td === null) miss++; }
      ctx.fillStyle = '#c9dfb4'; ctx.beginPath(); tiles.forEach(function (t) { t.parks.forEach(function (r) { poly(r, true); }); }); ctx.fill();
      ctx.fillStyle = '#9fc4dc'; ctx.beginPath(); var bw = {}; tiles.forEach(function (t) { t.water.forEach(function (w) { if (typeof w === 'number' || typeof w === 'string') { if (!bw[w] && BIGW[w]) { bw[w] = 1; poly(BIGW[w], true); } } else poly(w, true); }); }); ctx.fill();
      ctx.fillStyle = '#e7e1d3'; ctx.beginPath(); tiles.forEach(function (t) { t.isl.forEach(function (r) { poly(r, true); }); }); ctx.fill();
      if (view.s <= 3.5) { ctx.fillStyle = '#d6cfc0'; ctx.strokeStyle = '#c2b9a7'; ctx.lineWidth = .7; ctx.beginPath(); tiles.forEach(function (t) { t.blds.forEach(function (b) { poly(b, true); }); }); ctx.fill(); ctx.stroke(); } }
    /* the provinces' outlines (only over the land: OSM's run out to sea) and, near enough, the cities' names (the index's outlines) */
    var IX = REGION.index; if (IX && IX.areas) { ctx.save(); if (C) { land(); ctx.clip(); } ctx.strokeStyle = 'rgba(90,80,60,.45)'; ctx.lineWidth = view.s < 60 ? 1.5 : 1; ctx.setLineDash(view.s < 60 ? [6, 4] : []); IX.areas.forEach(function (A) { if (A.lv !== 4 && !(A.lv === 6 && view.s < 60)) return; A.rings.forEach(function (r) { ctx.beginPath(); poly(r, true); ctx.stroke(); }); }); ctx.restore(); }
    if (close && tiles.length) { ctx.lineCap = ctx.lineJoin = 'round';
      for (var pass = 0; pass < 2; pass++) for (var c2 = 6; c2 >= 0; c2--) { var wpx = Math.max(c2 < 5 ? 2.2 : 1.2, RW[c2] / view.s); ctx.lineWidth = pass ? wpx : wpx + 2; ctx.strokeStyle = pass ? RC[c2] : (c2 < 2 ? '#b8712a' : '#bdb5a5'); ctx.beginPath(); tiles.forEach(function (t) { t.roads.forEach(function (r) { if (r.c === c2) flat(r.p); }); }); ctx.stroke(); } }
    if (NET) { ctx.strokeStyle = '#3d7fb8'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.beginPath(); NET.F.forEach(function (k) { var e = NET.e[k], p = toScr(NET.n[2 * e[0]], NET.n[2 * e[0] + 1]); ctx.moveTo(p[0], p[1]); for (var j = 0; j < e[5].length; j += 2) { p = toScr(e[5][j], e[5][j + 1]); ctx.lineTo(p[0], p[1]); } p = toScr(NET.n[2 * e[1]], NET.n[2 * e[1] + 1]); ctx.lineTo(p[0], p[1]); }); ctx.stroke(); ctx.setLineDash([]); }   /* the car ferries, dashed */
    if ((!close || miss || !tiles.length) && NET) { var maxC = view.s > 600 ? 1 : view.s > 300 ? 2 : view.s > 40 ? 3 : 4, seen = new Set();   /* 제주's main roads are secondaries: shown from 100 px = 30 km */
      for (var c0 = 2 * maxC + 1; c0 >= 0; c0--) { var c = c0 >> 1, cas = !(c0 & 1) ? 0 : 1; if (cas && c < 2) continue; ctx.strokeStyle = cas ? '#aaa290' : COL[c]; ctx.lineWidth = WID[c] * (view.s < 8 ? 2 : 1) + (cas ? 1.6 : 0); seen = new Set();   /* the white roads with a darker edge (on the pale land they did not show: 제주's were all but gone) */ ctx.beginPath();
        for (var gx = Math.floor(x0 / 10000); gx <= Math.floor(x1 / 10000); gx++) for (var gy = Math.floor(y0 / 10000); gy <= Math.floor(y1 / 10000); gy++) (NET.G[gx + ',' + gy] || []).forEach(function (k) { var e = NET.e[k]; if (e[2] !== c || seen.has(k)) return; seen.add(k);
          var p = toScr(NET.n[2 * e[0]], NET.n[2 * e[0] + 1]); ctx.moveTo(p[0], p[1]); for (var j = 0; j < e[5].length; j += 2) { p = toScr(e[5][j], e[5][j + 1]); ctx.lineTo(p[0], p[1]); } p = toScr(NET.n[2 * e[1]], NET.n[2 * e[1] + 1]); ctx.lineTo(p[0], p[1]); });
        ctx.stroke(); } }
    if (close && tiles.length) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.9)'; var drawn = [], free = function (x, y, r) { for (var i = 0; i < drawn.length; i++) if (Math.abs(drawn[i][0] - x) < r && Math.abs(drawn[i][1] - y) < 22) return false; drawn.push([x, y]); return true; }, byNm = {};
      /* the roads' names along their longest stretch in view, one of each name to about 300 px */
      if (view.s <= 6) { ctx.font = '11px Galmuri11, sans-serif'; ctx.fillStyle = '#4a4232'; tiles.forEach(function (t) { t.roads.forEach(function (r) { if (!r.nm || r.c > 5) return; var best = 0, bi = -1; for (var i = 2; i + 1 < r.p.length; i += 2) { var L = Math.hypot(r.p[i] - r.p[i - 2], r.p[i + 1] - r.p[i - 1]); if (L > best) { best = L; bi = i; } }
          var wTxt = ctx.measureText(r.nm).width; if (bi < 0 || best / view.s < wTxt + 16) return; var a = toScr(r.p[bi - 2], r.p[bi - 1]), b = toScr(r.p[bi], r.p[bi + 1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (mx < 0 || my < 0 || mx > Wd || my > Hd) return;
          var pr = byNm[r.nm]; if (pr && Math.hypot(pr[0] - mx, pr[1] - my) < 300) return; if (!free(mx, my, wTxt * .6)) return; byNm[r.nm] = [mx, my]; var ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
          ctx.save(); ctx.translate(mx, my); ctx.rotate(ang); ctx.strokeText(r.nm, 0, 0); ctx.fillText(r.nm, 0, 0); ctx.restore(); }); }); }
      /* stations, town halls, hospitals and such: the more important first */
      var labs = []; tiles.forEach(function (t) { t.lab.forEach(function (l) { if (l.r <= (view.s <= 2 ? 4 : view.s <= 4 ? 3 : 2)) labs.push(l); }); }); labs.sort(function (a, b) { return a.r - b.r; });
      labs.forEach(function (l) { var q = toScr(l.x, l.y); if (q[0] < 0 || q[1] < 0 || q[0] > Wd || q[1] > Hd) return; ctx.font = (l.r === 1 ? 'bold 13px' : '11px') + ' Galmuri11, sans-serif'; if (!free(q[0], q[1] - 10, ctx.measureText(l.nm).width * .6 + 6)) return;
        ctx.fillStyle = l.r === 1 ? '#2d5fa8' : '#7a3b2e'; ctx.beginPath(); ctx.arc(q[0], q[1], 3.5, 0, 6.283); ctx.fill(); ctx.strokeText(l.nm, q[0], q[1] - 11); ctx.fillText(l.nm, q[0], q[1] - 11); }); ctx.textBaseline = 'alphabetic'; }
    if (IX && IX.areas && view.s < 60 && !(close && view.s <= 4)) { ctx.fillStyle = '#3b3326'; ctx.font = '12px Galmuri11, sans-serif'; ctx.textAlign = 'center'; IX.areas.forEach(function (A) { if (A.lv !== 6 || !A.rings[0]) return; var r = A.rings[0], sx = 0, sy = 0; r.forEach(function (p) { sx += p[0]; sy += p[1]; }); var q = toScr(sx / r.length, sy / r.length); if (q[0] > -50 && q[0] < Wd + 50 && q[1] > -20 && q[1] < Hd + 20) ctx.fillText(A.nm, q[0], q[1]); }); }
    if (W) { ctx.strokeStyle = '#ff5a1f'; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.beginPath(); W.pts.forEach(function (p, i) { var q = toScr(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
      var dq = toScr(W.dest[0], W.dest[1]); ctx.fillStyle = '#d8342c'; ctx.beginPath(); ctx.arc(dq[0], dq[1] - 10, 7, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.moveTo(dq[0] - 5, dq[1] - 7); ctx.lineTo(dq[0], dq[1]); ctx.lineTo(dq[0] + 5, dq[1] - 7); ctx.fill(); }
    var SP = (W && W.from) || START; if (SP) { var sq = toScr(SP.p[0], SP.p[1]); ctx.fillStyle = '#2f9e4f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sq[0], sq[1] - 10, 7, 0, 6.283); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(sq[0] - 5, sq[1] - 7); ctx.lineTo(sq[0], sq[1]); ctx.lineTo(sq[0] + 5, sq[1] - 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 9px Galmuri11, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('출', sq[0], sq[1] - 7); }   /* the start picked, green */
    if (RR.taxi) { var p = absTaxi(), q = toScr(p[0], p[1]), a = RR.taxi.a; ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(a); ctx.fillStyle = '#1f6fd6'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    var km = view.s * 100; ctx.fillStyle = 'rgba(20,22,28,.7)'; ctx.fillRect(10, Hd - 26, 110, 18); ctx.fillStyle = '#fff'; ctx.font = '11px Galmuri11, sans-serif'; ctx.textAlign = 'left'; ctx.fillText('100px = ' + (km >= 1000 ? (km / 1000).toFixed(km < 10000 ? 1 : 0) + ' km' : Math.round(km) + ' m'), 16, Hd - 13); }
})();
