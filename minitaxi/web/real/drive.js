// drive.js — the drive mode's map of the whole country and its way-finding. The map is South Korea's main roads
// (motorway to tertiary, tools/korea_net.py: junctions and the roads between them, in the tiles' metres). Drag to move it,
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
  var KMH = [100, 80, 60, 50, 40], MPS = KMH.map(function (k) { return k / 3.6; });
  function load() { if (NET) return Promise.resolve(NET); if (loading) return loading;
    loading = REGION.text('seoul/net.json').then(function (t) { var d = JSON.parse(t); prep(d); NET = d; return d; }); return loading; }
  /* the network made ready: each node's edges out (both ways but one-way roads), each edge's line, and grids to find
     the edges in view and the junction nearest a point */
  function prep(d) { var n = d.n.length / 2, E = d.e, deg = new Int32Array(n + 1);
    E.forEach(function (e) { deg[e[0]]++; if (!e[3]) deg[e[1]]++; });
    var st = new Int32Array(n + 1); for (var i = 0; i < n; i++) st[i + 1] = st[i] + deg[i]; var fill = st.slice(0, n), to = new Int32Array(st[n]), eid = new Int32Array(st[n]);
    E.forEach(function (e, k) { to[fill[e[0]]] = e[1]; eid[fill[e[0]]++] = k; if (!e[3]) { to[fill[e[1]]] = e[0]; eid[fill[e[1]]++] = k; } });
    d.N = n; d.st = st; d.to = to; d.eid = eid; d.G = {}; d.NG = {};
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
      for (var q = d.st[k]; q < d.st[k + 1]; q++) { var m = d.to[q], e = d.e[d.eid[q]], c = g[k] + e[4] / MPS[e[2]]; if (c < g[m]) { g[m] = c; from[m] = k; fe[m] = d.eid[q]; push(m, c + h(m)); } } }
    if (!isFinite(g[b])) return null;
    var pts = [], k2 = b; while (k2 !== a) { var e2 = d.e[fe[k2]], p = from[k2], seg = [[d.n[2 * e2[0]], d.n[2 * e2[0] + 1]]]; for (var j = 0; j < e2[5].length; j += 2) seg.push([e2[5][j], e2[5][j + 1]]); seg.push([d.n[2 * e2[1]], d.n[2 * e2[1] + 1]]);
      if (e2[0] !== p) seg.reverse(); seg.pop(); pts = seg.concat(pts); k2 = p; }
    pts.push([d.n[2 * b], d.n[2 * b + 1]]); var cum = [0]; for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts: pts, cum: cum, len: cum[cum.length - 1], secs: g[b] }; }

  // ---------- the way being driven ----------
  var W = null;   // { pts, cum, len, secs, nm, dest: [x, y], at, goalAbs, goalObj, gen }
  function absTaxi() { var t = RR.taxi; return [t.x + REGION.X0, t.y + REGION.Y0]; }
  function setWay(dest, nm) { return load().then(function () { var p = absTaxi(), a = nearestNode(p[0], p[1], 5000), b = nearestNode(dest[0], dest[1], 5000);
    if (a < 0 || b < 0) { RR.toast && RR.toast('그 근처에 큰길이 없어요'); return null; } var w = a === b ? null : findWay(a, b); if (!w) { RR.toast && RR.toast('길을 찾지 못했어요'); return null; }
    w.nm = nm; w.dest = dest; w.at = 0; W = w; return w; }); }
  RR.drive = {
    active: function () { return !!W && RR.mode === 'drive'; },
    clear: function () { W = null; },
    /* where the game's own route-finding should make for now: a point of the way 700 m on (or the end), pulled back to lie
       inside the region; the same object while it moves under 80 m, so the route is not found again every second */
    goal: function () { if (!W || RR.mode !== 'drive' || !RR.taxi) return null; var p = absTaxi(), best = W.at, bd = 1e18;
      for (var i = Math.max(0, W.at - 20); i < Math.min(W.pts.length, W.at + 400); i++) { var dx = W.pts[i][0] - p[0], dy = W.pts[i][1] - p[1], q = dx * dx + dy * dy; if (q < bd) { bd = q; best = i; } }
      W.at = best; W.off = Math.sqrt(bd);
      var want = Math.min(W.len, W.cum[best] + 700), j = best; while (j < W.pts.length - 1 && W.cum[j] < want) j++;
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
    go: function (x, y, nm) { return setWay([x, y], nm || '목적지').then(function (w) { info(); draw(); return w; }); },   // (tests) a destination in absolute metres
    look: function (x, y, s) { view.x = x; view.y = y; if (s) view.s = s; draw(); } };

  // ---------- the map ----------
  var view = { x: 0, y: 0, s: 20 }, cv = null, ctx = null, pend = null;
  var COL = ['#e8913a', '#f2c230', '#ffffff', '#e2ded4', '#cfcac0'], WID = [3.2, 2.6, 2, 1.5, 1.1];
  function build() { if ($('dmap')) return;
    document.body.insertAdjacentHTML('beforeend', '<section id="dmap" hidden style="position:fixed;inset:0;z-index:6;background:#d9d4c7"><canvas id="dmc" style="position:absolute;inset:0;width:100%;height:100%;touch-action:none"></canvas>' +
      '<div style="position:absolute;left:8px;top:8px;right:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button id="dm-x" class="mbtn" style="width:auto;margin:0;padding:6px 12px">닫기</button><button id="dm-in" class="mbtn alt" style="width:auto;margin:0;padding:6px 14px">+</button><button id="dm-out" class="mbtn alt" style="width:auto;margin:0;padding:6px 14px">−</button><button id="dm-me" class="mbtn alt" style="width:auto;margin:0;padding:6px 12px">내 위치</button><button id="dm-clr" class="mbtn alt" style="width:auto;margin:0;padding:6px 12px">목적지 지우기</button>' +
      '<div id="dm-info" class="chip" style="position:static;font-size:13px">지도를 눌러 목적지를 고르세요</div></div><div class="chip" style="right:8px;bottom:6px;font-size:10px;position:absolute">지도 © OpenStreetMap 기여자</div></section>');
    cv = $('dmc'); ctx = cv.getContext('2d');
    $('dm-x').onclick = closeMap; $('dm-in').onclick = function () { zoom(.5); }; $('dm-out').onclick = function () { zoom(2); }; $('dm-me').onclick = function () { var p = absTaxi(); view.x = p[0]; view.y = p[1]; draw(); }; $('dm-clr').onclick = function () { W = null; info(); draw(); };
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
  function zoom(k) { view.s = Math.max(1.5, Math.min(2500, view.s * k)); draw(); }
  function openMap() { build(); $('dmap').hidden = false; RR.paused = true; var p = absTaxi(); if (!W) { view.x = p[0]; view.y = p[1]; } info('큰길 지도를 불러오는 중…'); load().then(function () { info(); draw(); }); draw(); }
  function closeMap() { $('dmap').hidden = true; RR.paused = false; }
  function info(t) { var el = $('dm-info'); if (!el) return; if (t) { el.textContent = t; return; }
    el.textContent = W ? (W.nm + ' · ' + (W.len / 1000).toFixed(W.len < 10000 ? 1 : 0) + ' km · 약 ' + hm(W.secs)) : '지도를 눌러 목적지를 고르세요'; }
  function hm(s) { var m = Math.round(s / 60); return m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60) + '분' : m + '분'; }
  function toScr(x, y) { return [(x - view.x) / view.s + cv.width / 2 / devicePixelRatio, (y - view.y) / view.s + cv.height / 2 / devicePixelRatio]; }
  function tap(cx, cy) { if (!NET) return; var r = cv.getBoundingClientRect(), x = view.x + (cx - r.left - r.width / 2) * view.s, y = view.y + (cy - r.top - r.height / 2) * view.s;
    var A = REGION.areasAtAbs ? REGION.areasAtAbs(x, y) : [], city = A.filter(function (a) { return a.lv === 6; })[0] || A[0], nm = (city ? city.nm + ' ' : '') + '목적지';
    info('길을 찾는 중…'); setTimeout(function () { setWay([x, y], nm).then(function (w) { info(); draw(); if (w) RR.toast && RR.toast('길안내를 시작해요 · ' + (w.len / 1000).toFixed(1) + ' km'); }); }, 30); }
  function draw() { if (!cv || $('dmap').hidden) return; var dpr = devicePixelRatio || 1, Wd = cv.clientWidth, Hd = cv.clientHeight; if (cv.width !== Wd * dpr) { cv.width = Wd * dpr; cv.height = Hd * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#d9d4c7'; ctx.fillRect(0, 0, Wd, Hd);
    var x0 = view.x - Wd / 2 * view.s, x1 = view.x + Wd / 2 * view.s, y0 = view.y - Hd / 2 * view.s, y1 = view.y + Hd / 2 * view.s;
    /* the provinces' outlines and, near enough, the cities' names (the index's outlines) */
    var IX = REGION.index; if (IX && IX.areas) { ctx.strokeStyle = 'rgba(90,80,60,.45)'; ctx.lineWidth = 1; IX.areas.forEach(function (A) { if (A.lv !== 4 && !(A.lv === 6 && view.s < 60)) return; A.rings.forEach(function (r) { ctx.beginPath(); r.forEach(function (p, i) { var q = toScr(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.stroke(); }); }); }
    if (NET) { var maxC = view.s > 300 ? 1 : view.s > 120 ? 2 : view.s > 40 ? 3 : 4, seen = new Set();
      for (var c = maxC; c >= 0; c--) { ctx.strokeStyle = COL[c]; ctx.lineWidth = WID[c] * (view.s < 8 ? 2 : 1); ctx.beginPath();
        for (var gx = Math.floor(x0 / 10000); gx <= Math.floor(x1 / 10000); gx++) for (var gy = Math.floor(y0 / 10000); gy <= Math.floor(y1 / 10000); gy++) (NET.G[gx + ',' + gy] || []).forEach(function (k) { var e = NET.e[k]; if (e[2] !== c || seen.has(k)) return; seen.add(k);
          var p = toScr(NET.n[2 * e[0]], NET.n[2 * e[0] + 1]); ctx.moveTo(p[0], p[1]); for (var j = 0; j < e[5].length; j += 2) { p = toScr(e[5][j], e[5][j + 1]); ctx.lineTo(p[0], p[1]); } p = toScr(NET.n[2 * e[1]], NET.n[2 * e[1] + 1]); ctx.lineTo(p[0], p[1]); });
        ctx.stroke(); } }
    if (IX && IX.areas && view.s < 60) { ctx.fillStyle = '#3b3326'; ctx.font = '12px Galmuri11, sans-serif'; ctx.textAlign = 'center'; IX.areas.forEach(function (A) { if (A.lv !== 6 || !A.rings[0]) return; var r = A.rings[0], sx = 0, sy = 0; r.forEach(function (p) { sx += p[0]; sy += p[1]; }); var q = toScr(sx / r.length, sy / r.length); if (q[0] > -50 && q[0] < Wd + 50 && q[1] > -20 && q[1] < Hd + 20) ctx.fillText(A.nm, q[0], q[1]); }); }
    if (W) { ctx.strokeStyle = '#ff5a1f'; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.beginPath(); W.pts.forEach(function (p, i) { var q = toScr(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
      var dq = toScr(W.dest[0], W.dest[1]); ctx.fillStyle = '#d8342c'; ctx.beginPath(); ctx.arc(dq[0], dq[1] - 10, 7, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.moveTo(dq[0] - 5, dq[1] - 7); ctx.lineTo(dq[0], dq[1]); ctx.lineTo(dq[0] + 5, dq[1] - 7); ctx.fill(); }
    if (RR.taxi) { var p = absTaxi(), q = toScr(p[0], p[1]), a = RR.taxi.a; ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(a); ctx.fillStyle = '#1f6fd6'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    var km = view.s * 100; ctx.fillStyle = 'rgba(20,22,28,.7)'; ctx.fillRect(10, Hd - 26, 110, 18); ctx.fillStyle = '#fff'; ctx.font = '11px Galmuri11, sans-serif'; ctx.textAlign = 'left'; ctx.fillText('100px = ' + (km >= 1000 ? (km / 1000).toFixed(km < 10000 ? 1 : 0) + ' km' : Math.round(km) + ' m'), 16, Hd - 13); }
})();
