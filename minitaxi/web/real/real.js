// real.js — the real-roads mode (a test): a piece of Seoul drawn from OpenStreetMap at its true size (1 unit = 1 m), with
// cars that keep to their lanes, turn through junctions on curves and stop at the signals, and the taxi to drive in it.
// Map data (c) OpenStreetMap contributors, ODbL (shown on screen).
//   Roads: ways are chained through their plain bends into segments between junctions; junction nodes joined by short
//   segments (a dual carriageway's crossing is four nodes) are one junction. Each segment is cut back to the junction's
//   edge and split into lanes, driving on the right. Inside a junction every allowed move is a curve from an incoming lane
//   to an outgoing one: straight from any lane, right turns from the outermost lane, left turns from the innermost, a
//   U-turn only at a dead end (도로교통법 제25조: left from by the centre line, right from the kerb side).
//   Junctions: a car commits to a move only when no move crossing it is taken (each move reserved until the car is
//   through), the lane it goes into has room, and at a signal its light is green - two phases by direction.
'use strict';
(function () {
  var THR = window.THREE, D = window.OSMDATA, LW = 3.2, $ = function (id) { return document.getElementById(id); };
  var P = D.pts, RR = window.RR = {};

  // ---------- the road graph ----------
  function len2(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }
  function cumOf(pts) { var c = [0]; for (var i = 1; i < pts.length; i++) c.push(c[i - 1] + len2(pts[i - 1], pts[i])); return c; }
  function cut(pts, a, b) {   // the part of a polyline from distance a to distance b
    var c = cumOf(pts), out = [], L = c[c.length - 1]; b = Math.min(b, L);
    var at = function (s) { var i = 1; while (i < c.length - 1 && c[i] < s) i++; var t = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
    out.push(at(a)); for (var i = 1; i < pts.length - 1; i++) if (c[i] > a && c[i] < b) out.push(pts[i]); out.push(at(b)); return out; }
  function offset(pts, off) { return pts.map(function (p, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [p[0] - dy / l * off, p[1] + dx / l * off]; }); }
  function dirAt(pts, end) { var a = end ? pts[pts.length - 2] : pts[0], b = end ? pts[pts.length - 1] : pts[1], l = len2(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
  var SPEED = { primary: 14, secondary: 13, tertiary: 11, trunk: 16, motorway: 20, residential: 8, unclassified: 9, living_street: 5, service: 6 };

  // node-level edges, each way's consecutive pairs
  var adj = {}; D.roads.forEach(function (r, ri) { for (var i = 0; i < r.n.length - 1; i++) { var a = r.n[i], b = r.n[i + 1]; if (a === b) continue; (adj[a] = adj[a] || []).push({ to: b, r: ri, fw: 1 }); (adj[b] = adj[b] || []).push({ to: a, r: ri, fw: 0 }); } });
  var sigSet = new Set(D.sig);
  var key = function (n) { var e = adj[n]; if (!e || e.length !== 2) return true; var r0 = D.roads[e[0].r], r1 = D.roads[e[1].r]; return r0.k !== r1.k || r0.l !== r1.l || r0.o !== r1.o || (r0.o && e[0].fw === e[1].fw) || sigSet.has(n); };
  // chains between key nodes: a segment keeps the attributes of its first way, and runs the way that way's traffic goes
  var segs = [], seen = new Set();
  Object.keys(adj).forEach(function (k) { var n = +k; if (!key(n)) return; adj[n].forEach(function (e0) { var id = n + '>' + e0.to + '@' + e0.r; if (seen.has(id)) return;
    var nodes = [n], cur = n, e = e0; while (true) { seen.add(cur + '>' + e.to + '@' + e.r); seen.add(e.to + '>' + cur + '@' + e.r); nodes.push(e.to); var nx = e.to; if (key(nx)) break; var nxt = adj[nx].filter(function (q) { return q.to !== cur; })[0]; if (!nxt) break; cur = nx; e = nxt; if (nodes.length > 4000) break; }
    var r = D.roads[e0.r], back = r.o && !e0.fw; if (back) nodes.reverse(); segs.push({ n: nodes, r: r, a: nodes[0], b: nodes[nodes.length - 1], pts: nodes.map(function (q) { return P[q]; }) }); }); });
  segs.forEach(function (s) { s.len = cumOf(s.pts).pop(); s.lw = LW; });
  /* a divided road is two one-way ways, one down each carriageway's middle, and slip roads run beside main ones; where two
     ways run closer than their lanes need (Sejong-daero's median is narrower than ten lanes of 3.2 m) both are given
     narrower lanes (down to 2.5 m) so they do not overlap */
  var half = function (s) { return (s.r.o ? s.r.l : Math.max(1, Math.floor(s.r.l / 2)) * 2) * LW / 2; }, sh = {};
  segs.forEach(function (s) { var c = cumOf(s.pts), L = c[c.length - 1]; s.smp = []; for (var d = Math.min(10, L / 2); d < L - Math.min(10, L / 2) + .01; d += 4) { var p = cut(s.pts, d, d + .01)[0]; s.smp.push(p); var k = Math.floor(p[0] / 20) + ',' + Math.floor(p[1] / 20); (sh[k] = sh[k] || []).push([p, s]); } });
  segs.forEach(function (s) { s.smp.forEach(function (p) { for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (sh[(Math.floor(p[0] / 20) + i) + ',' + (Math.floor(p[1] / 20) + j)] || []).forEach(function (q) { var o = q[1]; if (o === s) return;
    var d = len2(p, q[0]), need = half(s) + half(o); if (d < need) { var k = Math.max(2.5 / LW, (d - .3) / need); s.lw = Math.min(s.lw, LW * k); o.lw = Math.min(o.lw, LW * k); } }); }); });
  segs.forEach(function (s) { s.w = s.r.o ? s.r.l * s.lw : Math.max(1, Math.floor(s.r.l / 2)) * 2 * s.lw + .4; });
  // junctions: key nodes, with those joined by a short segment between two real junctions made one
  var deg = {}; segs.forEach(function (s) { deg[s.a] = (deg[s.a] || 0) + 1; deg[s.b] = (deg[s.b] || 0) + 1; });
  var par = {}; var find = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  Object.keys(deg).forEach(function (k) { par[k] = +k; });
  segs.forEach(function (s) { if (s.len < 26 && deg[s.a] >= 3 && deg[s.b] >= 3 && s.r.k !== 'service') { var ra = find(s.a), rb = find(s.b); if (ra !== rb) par[ra] = rb; } });
  var JS = {}, junctions = [];
  Object.keys(deg).forEach(function (k) { var root = find(+k); var J = JS[root]; if (!J) { J = JS[root] = { id: junctions.length, nodes: [], in: [], out: [], links: [] }; junctions.push(J); } J.nodes.push(+k); });
  var JOf = function (n) { return JS[find(n)]; };
  junctions.forEach(function (J) { var x = 0, y = 0; J.nodes.forEach(function (n) { x += P[n][0]; y += P[n][1]; }); J.c = [x / J.nodes.length, y / J.nodes.length]; J.r = 0; J.nodes.forEach(function (n) { J.r = Math.max(J.r, len2(J.c, P[n])); }); J.dead = J.nodes.length === 1 && deg[J.nodes[0]] === 1; });
  segs = segs.filter(function (s) { s.A = JOf(s.a); s.B = JOf(s.b); return s.A !== s.B; });
  segs.forEach(function (s, i) { s.id = i; });
  segs.forEach(function (s) { [s.A, s.B].forEach(function (J) { J.wmax = Math.max(J.wmax || 0, s.w); }); });
  junctions.forEach(function (J) { J.r = J.dead ? 0 : J.r + (J.wmax || 6) * .55 + 1; });
  /* two junctions whose road between them would be under 8 m once both are cut back are one junction (a car waiting on
     such a stub would stand inside the box) */
  var again = false; segs.forEach(function (s) { if (s.A !== s.B && !s.A.dead && !s.B.dead && s.len < s.A.r + s.B.r + 8) { var ra = find(s.A.nodes[0]), rb = find(s.B.nodes[0]); if (ra !== rb) { par[ra] = rb; again = true; } } });
  if (again) { var JS2 = {}, js2 = []; junctions.forEach(function (J) { var root = find(J.nodes[0]), K = JS2[root]; if (!K) { K = JS2[root] = { id: js2.length, nodes: [], in: [], out: [], links: [] }; js2.push(K); } K.nodes = K.nodes.concat(J.nodes); });
    junctions = js2; JS = JS2; junctions.forEach(function (J) { var x = 0, y = 0; J.nodes.forEach(function (n) { x += P[n][0]; y += P[n][1]; }); J.c = [x / J.nodes.length, y / J.nodes.length]; J.r = 0; J.nodes.forEach(function (n) { J.r = Math.max(J.r, len2(J.c, P[n])); }); J.dead = J.nodes.length === 1 && deg[J.nodes[0]] === 1; });
    segs = segs.filter(function (s) { s.A = JOf(s.a); s.B = JOf(s.b); return s.A !== s.B; }); segs.forEach(function (s, i) { s.id = i; [s.A, s.B].forEach(function (J) { J.wmax = Math.max(J.wmax || 0, s.w); }); });
    junctions.forEach(function (J) { J.r = J.dead ? 0 : J.r + (J.wmax || 6) * .55 + 1; }); }
  junctions.forEach(function (J) { J.sig = D.sig.some(function (n) { return len2(P[n], J.c) < J.r + 14; }) && !J.dead && J.nodes.length + 0 >= 1; });
  // lanes
  var lanes = [];
  segs.forEach(function (s) { var t0 = Math.min(s.A.r, s.len * .4), t1 = Math.min(s.B.r, s.len * .4), core = cut(s.pts, t0, s.len - t1); s.core = core;
    var mk = function (line, A, B, n, i, rev) { var L = { kind: 'lane', pts: line, cum: cumOf(line), A: A, B: B, i: i, n: n, seg: s, rev: rev, cars: [], links: [], max: SPEED[s.r.k] || 10 }; L.len = L.cum[L.cum.length - 1]; L.hS = dirAt(line, false); L.hE = dirAt(line, true); lanes.push(L); A.out.push(L); B.in.push(L); return L; };
    if (s.r.o) for (var i = 0; i < s.r.l; i++) mk(offset(core, (i - (s.r.l - 1) / 2) * s.lw), s.A, s.B, s.r.l, i, false);
    else { var n = Math.max(1, Math.floor(s.r.l / 2)), back = core.slice().reverse(); for (var j = 0; j < n; j++) { mk(offset(core, (j + .5) * s.lw + .2), s.A, s.B, n, j, false); mk(offset(back, (j + .5) * s.lw + .2), s.B, s.A, n, j, true); } } });
  // moves through each junction
  function bez(p0, d0, p3, d3) { var k = Math.max(2, len2(p0, p3) * .42), c1 = [p0[0] + d0[0] * k, p0[1] + d0[1] * k], c2 = [p3[0] - d3[0] * k, p3[1] - d3[1] * k], out = [], n = Math.max(3, Math.ceil(len2(p0, p3) / 1.2));
    for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; out.push([u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1]]); } return out; }
  var links = [];
  junctions.forEach(function (J) {
    J.in.forEach(function (L) { var made = 0;
      var addLink = function (M, turn) { var pts = bez(L.pts[L.pts.length - 1], L.hE, M.pts[0], M.hS), K = { kind: 'link', pts: pts, cum: cumOf(pts), from: L, to: M, J: J, turn: turn, cars: [], res: 0, conf: [], max: turn === 0 ? Math.min(L.max, M.max) : turn === 2 ? 4 : 6.5 }; K.len = K.cum[K.cum.length - 1]; L.links.push(K); J.links.push(K); links.push(K); made++; };
      var outs = J.out.map(function (M) { var cr = L.hE[0] * M.hS[1] - L.hE[1] * M.hS[0], dt = L.hE[0] * M.hS[0] + L.hE[1] * M.hS[1], a = Math.atan2(cr, dt); return { M: M, a: a, uturn: M.seg === L.seg }; });
      outs.forEach(function (o) { var M = o.M; if (o.uturn) return; var a = o.a, turn = Math.abs(a) < .6 ? 0 : Math.abs(a) > 2.6 ? 2 : a > 0 ? 1 : -1; if (turn === 2) return;
        if (turn === 0 && M.i === Math.min(L.i, M.n - 1)) addLink(M, 0);
        else if (turn === 1 && L.i === L.n - 1 && M.i === M.n - 1) addLink(M, 1);
        else if (turn === -1 && L.i === 0 && M.i === 0) addLink(M, -1); });
      if (!made) { var cand = outs.filter(function (o) { return !o.uturn; }).sort(function (a, b) { return Math.abs(a.a) - Math.abs(b.a); })[0] || outs[0]; if (cand) addLink(cand.M, cand.uturn ? 2 : 0); } });
    // which moves cross or merge: any two points closer than 2 m, unless both leave the same lane
    for (var i = 0; i < J.links.length; i++) for (var j = i + 1; j < J.links.length; j++) { var a = J.links[i], b = J.links[j]; if (a.from === b.from) continue; var hit = a.to === b.to;
      for (var p = 0; p < a.pts.length && !hit; p += 1) for (var q = 0; q < b.pts.length; q += 1) if (Math.abs(a.pts[p][0] - b.pts[q][0]) < 2.7 && Math.abs(a.pts[p][1] - b.pts[q][1]) < 2.7) { hit = true; break; }
      if (hit) { a.conf.push(b); b.conf.push(a); } }
    // two signal phases, by the direction traffic comes in
    if (J.sig) { var ref = J.in[0] ? J.in[0].hE : [1, 0]; J.in.forEach(function (L) { L.ph = Math.abs(L.hE[0] * ref[0] + L.hE[1] * ref[1]) > .7 ? 0 : 1; }); J.t0 = (J.id * 7.3) % 58; }
  });
  var G = 24, Y = 3, AR = 2, CYC = 2 * (G + Y + AR);
  function light(L, T) { var J = L.B; if (!J.sig) return 'G'; var t = (T + J.t0) % CYC, h = G + Y + AR; if (L.ph === 1) t = (t + h) % CYC; return t < G ? 'G' : t < G + Y ? 'Y' : 'R'; }
  RR.light = light;

  // ---------- the ground: what is solid, what is road (a 1 m raster for the taxi) ----------
  var GW = D.w, GH = D.h, cv = document.createElement('canvas'); cv.width = GW; cv.height = GH; var cx = cv.getContext('2d');
  cx.fillStyle = 'rgb(255,0,0)'; cx.fillRect(0, 0, GW, GH); cx.lineCap = 'round'; cx.lineJoin = 'round';
  segs.forEach(function (s) { cx.strokeStyle = 'rgb(128,0,0)'; cx.lineWidth = s.w + .6; cx.beginPath(); s.pts.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.stroke(); });
  junctions.forEach(function (J) { if (J.r > 0) { cx.fillStyle = 'rgb(128,0,0)'; cx.beginPath(); cx.arc(J.c[0], J.c[1], J.r, 0, 7); cx.fill(); } });
  cx.fillStyle = 'rgb(0,0,0)'; D.blds.forEach(function (b) { cx.beginPath(); b.p.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.closePath(); cx.fill(); });
  var ras = cx.getImageData(0, 0, GW, GH).data; cv = null;
  function ground(x, y) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= GW || y >= GH) return 0; return ras[(y * GW + x) * 4]; }   // 0 building / outside, 128 road, 255 open ground
  // nearest road name (spatial hash of segment points every 6 m)
  var hash = {}; segs.forEach(function (s) { var c = cumOf(s.pts), L = c[c.length - 1]; for (var d = 0; d <= L; d += 6) { var p = cut(s.pts, d, d + .01)[0], k = Math.floor(p[0] / 25) + ',' + Math.floor(p[1] / 25); (hash[k] = hash[k] || []).push([p, s]); } });
  function roadAt(x, y) { var best = null, bd = 400; for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (hash[(Math.floor(x / 25) + i) + ',' + (Math.floor(y / 25) + j)] || []).forEach(function (q) { var d = (q[0][0] - x) * (q[0][0] - x) + (q[0][1] - y) * (q[0][1] - y); if (d < bd) { bd = d; best = q[1]; } }); return best; }

  // ---------- traffic ----------
  var cars = [], taxi = { x: 0, y: 0, a: 0, v: 0, steer: 0, gas: 0, brake: 0, hp: 1, knocks: 0 }, T = 0, CL = 4.5;
  function posOn(pc, s) { var c = pc.cum, i = 1; s = Math.max(0, Math.min(pc.len, s)); while (i < c.length - 1 && c[i] < s) i++; var a = pc.pts[i - 1], b = pc.pts[i], t = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return { x: a[0] + dx * t, y: a[1] + dy * t, hx: dx / l, hy: dy / l }; }
  function pickNext(L) { if (!L.links.length) return null; var w = L.links.map(function (k) { return k.turn === 0 ? 3 : k.turn === 2 ? .3 : 1; }), tot = w.reduce(function (a, b) { return a + b; }, 0), r = Math.random() * tot; for (var i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return L.links[i]; } return L.links[0]; }
  function enter(c, pc, s) { if (c.p) { var i = c.p.cars.indexOf(c); if (i >= 0) c.p.cars.splice(i, 1); } c.p = pc; c.s = s; pc.cars.push(c); if (pc.kind === 'lane') { c.next = pickNext(pc); c.go = false; } }
  function spawn(c, near) { for (var t = 0; t < 60; t++) { var L = lanes[(Math.random() * lanes.length) | 0]; if (L.len < 12 || L.seg.r.k === 'service') continue; var s = Math.random() * (L.len - 8) + 4, q = posOn(L, s);
      var d = Math.hypot(q.x - taxi.x, q.y - taxi.y); if (near ? d < 60 || d > 380 : d < 25) continue; if (L.cars.some(function (o) { return Math.abs(o.s - s) < 10; })) continue; c.v = 0; enter(c, L, s); return true; } return false; }
  function canEnter(c, K, rem) {
    var L = c.p, st = light(L, T); if (st === 'R') return false; if (st === 'Y' && !(rem < 4 && c.v > 5)) return false;
    for (var i = 0; i < K.conf.length; i++) if (K.conf[i].res > 0) return false;
    if (K.to.cars.some(function (o) { return o.s < CL + 3 && o.v < 3; })) return false;
    var mid = K.pts[Math.floor(K.pts.length / 2)]; if (Math.hypot(taxi.x - mid[0], taxi.y - mid[1]) < K.len / 2 + 3 && taxi.v < 3) return false;   // the taxi standing in the way
    return true; }
  function carStep(c, dt) {
    var p = c.p, ahead = 1e9, rem = p.len - c.s;
    for (var i = 0; i < p.cars.length; i++) { var o = p.cars[i]; if (o !== c && o.s > c.s) ahead = Math.min(ahead, o.s - c.s - CL - 2); }
    if (p.kind === 'lane') {
      if (c.next && !c.go && rem < 16) { if (canEnter(c, c.next, rem)) { c.go = true; c.next.res++; } }
      if (!c.go) ahead = Math.min(ahead, rem - 3.6);   // behind the stop line
      else if (c.next) c.next.cars.forEach(function (o) { ahead = Math.min(ahead, rem + o.s - CL - 2); });
      if (!c.next) ahead = Math.min(ahead, rem - 1);
    } else c.next = null, p.to.cars.forEach(function (o) { if (o.s < 20) ahead = Math.min(ahead, rem + o.s - CL - 2); });
    /* any car in front, on whatever lane or move it is (a slip road merging, ways drawn close together): keep clear; two
       that see each other across an angle settle it by number */
    var q0 = c.q || posOn(p, c.s), gx = Math.floor(q0.x / 12), gy = Math.floor(q0.y / 12);
    for (var a1 = -1; a1 <= 1; a1++) for (var b1 = -1; b1 <= 1; b1++) (cgrid[(gx + a1) + ',' + (gy + b1)] || []).forEach(function (o) { if (o === c || !o.q || o.p === p) return;
      var ex2 = o.q.x - q0.x, ey2 = o.q.y - q0.y, al2 = ex2 * q0.hx + ey2 * q0.hy, lat2 = Math.abs(ex2 * q0.hy - ey2 * q0.hx); if (al2 <= 0 || al2 > 10 || lat2 > 1.5) return;
      var dot = o.q.hx * q0.hx + o.q.hy * q0.hy; if (dot < .7) { var bx = -ex2, by = -ey2, al3 = bx * o.q.hx + by * o.q.hy, lat3 = Math.abs(bx * o.q.hy - by * o.q.hx); if (al3 > 0 && al3 < 10 && lat3 < 1.5 && c.id < o.id) return; }
      ahead = Math.min(ahead, al2 - CL - 1); });
    // the taxi in front
    var q = posOn(p, c.s), ex = taxi.x - q.x, ey = taxi.y - q.y, al = ex * q.hx + ey * q.hy, lat = Math.abs(ex * q.hy - ey * q.hx); if (al > 0 && al < 30 && lat < 2.2) ahead = Math.min(ahead, al - CL - 1.5);
    var want = ahead < .5 ? 0 : Math.min(p.max * c.k, Math.sqrt(Math.max(0, ahead) * 2 * 4)); c.v += Math.max(-7 * dt, Math.min(2.5 * dt, want - c.v)); if (c.v < 0) c.v = 0;
    c.s += c.v * dt; c.wait = c.v < .2 ? (c.wait || 0) + dt : 0;
    while (c.s >= c.p.len) { var pc = c.p, over = c.s - pc.len;
      if (pc.kind === 'lane') { if (!c.next || !c.go) { c.s = pc.len; if (!c.next) spawn(c, true); break; } enter(c, c.next, over); }
      else { pc.res = Math.max(0, pc.res - 1); enter(c, pc.to, over); } }
    if (c.wait > 90) { if (c.p.kind === 'lane' && c.go && c.next) c.next.res = Math.max(0, c.next.res - 1); if (c.p.kind === 'link') c.p.res = Math.max(0, c.p.res - 1); spawn(c, true); c.wait = 0; RR.jams = (RR.jams || 0) + 1; }
    if (Math.hypot(q.x - taxi.x, q.y - taxi.y) > 450) { if (c.p.kind === 'lane' && c.go && c.next) c.next.res = Math.max(0, c.next.res - 1); if (c.p.kind === 'link') c.p.res = Math.max(0, c.p.res - 1); spawn(c, true); }
  }

  // ---------- the taxi ----------
  var TL = 4.8, TW = 1.85;
  function taxiStep(dt) {
    var g = ground(taxi.x, taxi.y), max = g === 128 ? 22 : 6;   // 80 km/h on the road, slowly off it
    if (taxi.gas) taxi.v += 3.4 * taxi.gas * dt * (taxi.v < 0 ? 3 : 1);
    if (taxi.brake) { if (taxi.v > .1) taxi.v -= 8 * taxi.brake * dt; else taxi.v = Math.max(-4, taxi.v - 2.5 * dt); }
    if (!taxi.gas && !taxi.brake) taxi.v -= taxi.v * .08 * dt + Math.sign(taxi.v) * Math.min(Math.abs(taxi.v), .5 * dt);
    if (taxi.v > max) taxi.v -= Math.min(taxi.v - max, 6 * dt);
    var yaw = taxi.v * Math.tan(taxi.steer * .55) / 2.8; taxi.a += yaw * dt;   // a bicycle model: 2.8 m between the axles, 0.55 rad of lock
    var hx = Math.sin(taxi.a), hy = -Math.cos(taxi.a), nx = taxi.x + hx * taxi.v * dt, ny = taxi.y + hy * taxi.v * dt, hit = false;
    var corners = function (x, y) { var o = []; [[-TW / 2, -TL / 2], [TW / 2, -TL / 2], [-TW / 2, TL / 2], [TW / 2, TL / 2], [0, -TL / 2]].forEach(function (q) { o.push([x + q[0] * Math.cos(taxi.a) - q[1] * hx, y + q[0] * Math.sin(taxi.a) - q[1] * hy]); }); return o; };
    var solid = function (x, y) { return corners(x, y).some(function (q) { return ground(q[0], q[1]) === 0; }); };
    if (solid(nx, ny)) { hit = true; if (!solid(nx, taxi.y)) ny = taxi.y; else if (!solid(taxi.x, ny)) nx = taxi.x; else { nx = taxi.x; ny = taxi.y; } }
    // other cars: boxes their size, the taxi pushed out (separating axes)
    var tu = [hx, hy], tv = [-hy, hx];
    cars.forEach(function (c) { var q = c.q; if (!q) return; var ex = nx - q.x, ey = ny - q.y; if (ex * ex + ey * ey > 64) return; var nu = [q.hx, q.hy], nv = [-q.hy, q.hx], axes = [tu, tv, nu, nv], best = 1e9, ax = null;
      for (var k = 0; k < 4; k++) { var A = axes[k], rA = TL / 2 * Math.abs(tu[0] * A[0] + tu[1] * A[1]) + TW / 2 * Math.abs(tv[0] * A[0] + tv[1] * A[1]), rB = CL / 2 * Math.abs(nu[0] * A[0] + nu[1] * A[1]) + .9 * Math.abs(nv[0] * A[0] + nv[1] * A[1]), d = ex * A[0] + ey * A[1], ov = rA + rB - Math.abs(d); if (ov <= 0) { ax = null; break; } if (ov < best) { best = ov; ax = [A[0] * (d < 0 ? -1 : 1), A[1] * (d < 0 ? -1 : 1)]; } }
      if (ax) { hit = true; nx += ax[0] * best; ny += ax[1] * best; } });
    if (hit && Math.abs(taxi.v) > 3) { taxi.knocks++; RR.toast('쿵! 조심히 운전하세요'); }
    if (hit) taxi.v *= .5;
    taxi.x = nx; taxi.y = ny;
  }

  // ---------- the world ----------
  var scene, cam, ren, carMesh, taxiMesh, lightMs = [], sun;
  function rgb(h) { var c = new THR.Color(h); return [c.r, c.g, c.b]; }
  function GB() { this.p = []; this.c = []; this.n = []; this.u = []; }
  GB.prototype.tri = function (a, b, c, col, n, uv) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (var i = 0; i < 3; i++) { this.c.push(col[0], col[1], col[2]); this.n.push(n[0], n[1], n[2]); } if (uv) this.u.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]); else this.u.push(0, 0, 0, 0, 0, 0); };
  GB.prototype.quad = function (a, b, c, d, col, n, uv) { this.tri(a, b, c, col, n, uv && [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3]]); this.tri(a, c, d, col, n, uv && [uv[0], uv[1], uv[2], uv[3], uv[0], uv[3]]); };
  GB.prototype.geo = function () { var g = new THR.BufferGeometry(); g.setAttribute('position', new THR.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THR.Float32BufferAttribute(this.c, 3)); g.setAttribute('normal', new THR.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THR.Float32BufferAttribute(this.u, 2)); return g; };
  var UP = [0, 1, 0];
  function poly(g, pts, y, col) { var c = pts.map(function (p) { return new THR.Vector2(p[0], p[1]); }); if (THR.ShapeUtils.isClockWise(c)) c.reverse(); THR.ShapeUtils.triangulateShape(c, []).forEach(function (t) { g.tri([c[t[0]].x, y, c[t[0]].y], [c[t[2]].x, y, c[t[2]].y], [c[t[1]].x, y, c[t[1]].y], col, UP); }); return c; }
  function disc(g, x, z, r, y, col, n) { n = n || 14; for (var k = 0; k < n; k++) { var a = k / n * 6.283, b = (k + 1) / n * 6.283; g.tri([x, y, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], col, UP); } }
  function ribbon(g, pts, w, y, col) { for (var i = 0; i < pts.length - 1; i++) { var a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2;
    g.quad([a[0] - nx, y, a[1] - nz], [a[0] + nx, y, a[1] + nz], [b[0] + nx, y, b[1] + nz], [b[0] - nx, y, b[1] - nz], col, UP); } }
  function dashes(g, pts, y, col, on, gap, w) { var c = cumOf(pts), L = c[c.length - 1]; for (var s = 0; s < L; s += on + gap) { var seg = cut(pts, s, Math.min(L, s + on)); if (seg.length > 1) ribbon(g, seg, w || .15, y, col); } }
  function windowTex() { var c = document.createElement('canvas'); c.width = 32; c.height = 32; var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#5d6e80'; x.fillRect(5, 9, 22, 13); x.fillStyle = '#8ea2b6'; x.fillRect(5, 9, 22, 3); x.fillStyle = '#d7d7d2'; x.fillRect(0, 28, 32, 4);
    var t = new THR.CanvasTexture(c); t.wrapS = t.wrapT = THR.RepeatWrapping; t.magFilter = THR.NearestFilter; t.anisotropy = 4; return t; }
  function build() {
    scene = new THR.Scene(); scene.background = new THR.Color(0x9cc4e4); scene.fog = new THR.Fog(0x9cc4e4, 260, 760);
    cam = new THR.PerspectiveCamera(60, innerWidth / innerHeight, .3, 1500); ren = new THR.WebGLRenderer({ antialias: true }); ren.setPixelRatio(Math.min(2, devicePixelRatio || 1)); ren.setSize(innerWidth, innerHeight); document.body.insertBefore(ren.domElement, document.body.firstChild);
    scene.add(new THR.HemisphereLight(0xe4f0ff, 0x6a7258, .8)); sun = new THR.DirectionalLight(0xffffff, .7); sun.position.set(-300, 500, 250); scene.add(sun);
    var g = new GB(), grass = rgb('#93ad6e'), walk = rgb('#cfc8b8'), asph = rgb('#4a4d53'), yel = rgb('#f2c230'), wht = rgb('#eeeeee');
    g.quad([0, 0, 0], [0, 0, GH], [GW, 0, GH], [GW, 0, 0], grass, UP);
    D.parks.forEach(function (pp) { poly(g, pp, .02, rgb('#6fa152')); }); D.water.forEach(function (pp) { poly(g, pp, .03, rgb('#4f8fd0')); });
    segs.forEach(function (s) { ribbon(g, s.pts, s.w + 6, .05, walk); s.pts.forEach(function (p) { disc(g, p[0], p[1], (s.w + 6) / 2, .05, walk, 8); }); });
    junctions.forEach(function (J) { if (J.r > 0) disc(g, J.c[0], J.c[1], J.r + 3, .05, walk, 20); });
    segs.forEach(function (s) { ribbon(g, s.pts, s.w, .08, asph); s.pts.forEach(function (p, i) { if (i && i < s.pts.length - 1) disc(g, p[0], p[1], s.w / 2, .08, asph, 10); }); });
    junctions.forEach(function (J) { if (J.r > 0) disc(g, J.c[0], J.c[1], J.r, .08, asph, 24); });
    segs.forEach(function (s) { if (s.r.k === 'service' || s.core.length < 2) return;
      if (!s.r.o) { ribbon(g, offset(s.core, .12), .12, .1, yel); ribbon(g, offset(s.core, -.12), .12, .1, yel); var n = Math.max(1, Math.floor(s.r.l / 2)); for (var i = 1; i < n; i++) { dashes(g, offset(s.core, i * s.lw + .2), .1, wht, 3, 5); dashes(g, offset(s.core, -i * s.lw - .2), .1, wht, 3, 5); } }
      else for (var j = 1; j < s.r.l; j++) dashes(g, offset(s.core, (j - s.r.l / 2) * s.lw), .1, wht, 3, 5); });
    // at a signal: a stop line across the lanes coming in, a crosswalk across the whole road just beyond it
    lanes.forEach(function (L) { if (!L.B.sig) return; var e = L.pts[L.pts.length - 1], h = L.hE, r = [-h[1], h[0]], a = [e[0] - h[0] * 3.2, e[1] - h[1] * 3.2];
      g.quad([a[0] - r[0] * LW / 2, .11, a[1] - r[1] * LW / 2], [a[0] + r[0] * LW / 2, .11, a[1] + r[1] * LW / 2], [a[0] + r[0] * LW / 2 + h[0] * .45, .11, a[1] + r[1] * LW / 2 + h[1] * .45], [a[0] - r[0] * LW / 2 + h[0] * .45, .11, a[1] - r[1] * LW / 2 + h[1] * .45], wht, UP);
      for (var k = -LW / 2 + .3; k < LW / 2; k += 1) { var b0 = [e[0] - h[0] * 2.4 + r[0] * k, e[1] - h[1] * 2.4 + r[1] * k]; g.quad([b0[0], .11, b0[1]], [b0[0] + r[0] * .5, .11, b0[1] + r[1] * .5], [b0[0] + r[0] * .5 + h[0] * 2.6, .11, b0[1] + r[1] * .5 + h[1] * 2.6], [b0[0] + h[0] * 2.6, .11, b0[1] + h[1] * 2.6], wht, UP); } });
    var gm = new THR.Mesh(g.geo(), new THR.MeshLambertMaterial({ vertexColors: true })); scene.add(gm);
    // buildings: the real footprints raised to the tagged height (or a guess by size and kind), windows on the walls
    var bg = new GB(), rf = new GB(), BC = ['#d8d2c4', '#c9c2b2', '#b9c2c9', '#e2ddd3', '#a9b4bd', '#cfc7b6', '#b9a48c'];
    D.blds.forEach(function (b, k) { var c = b.p.map(function (p) { return new THR.Vector2(p[0], p[1]); }); if (THR.ShapeUtils.isClockWise(c)) c.reverse(); var area = Math.abs(THR.ShapeUtils.area(c));
      var h = b.h || (b.k === 'house' || b.k === 'hut' ? 6 : area > 3000 ? 32 + (k % 5) * 9 : area > 900 ? 18 + (k % 4) * 5 : area > 200 ? 10 + (k % 3) * 3 : 6), col = rgb(BC[k % BC.length]); b.H = h;
      poly(rf, c.map(function (v) { return [v.x, v.y]; }), h, rgb('#a4a9ad'));
      for (var i = 0; i < c.length; i++) { var a = c[i], d = c[(i + 1) % c.length], wl = Math.hypot(d.x - a.x, d.y - a.y), nx = d.y - a.y, nz = -(d.x - a.x), nl = wl || 1, u1 = Math.max(1, Math.round(wl / 3.6));
        bg.quad([a.x, 0, a.y], [d.x, 0, d.y], [d.x, h, d.y], [a.x, h, a.y], col, [nx / nl, 0, nz / nl], [0, 0, u1, h / 3.3]); } });
    var bm = new THR.Mesh(bg.geo(), new THR.MeshLambertMaterial({ vertexColors: true, map: windowTex(), side: THR.DoubleSide })); scene.add(bm); scene.add(new THR.Mesh(rf.geo(), new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide })));
    // signal heads: one per road coming into a signal, over the outermost lane, lit by its phase
    var mats = { G: new THR.MeshBasicMaterial({ color: 0x3cff78 }), Y: new THR.MeshBasicMaterial({ color: 0xffc21a }), R: new THR.MeshBasicMaterial({ color: 0xff3a2a }) }, pole = new THR.MeshLambertMaterial({ color: 0x4a5058 }), done = new Set();
    lanes.forEach(function (L) { if (!L.B.sig || L.i !== L.n - 1) return; var k2 = L.seg.id + (L.rev ? 'r' : 'f'); if (done.has(k2)) return; done.add(k2);
      var e = L.pts[L.pts.length - 1], h = L.hE, r = [-h[1], h[0]], px = e[0] + r[0] * 2.5 + h[0] * 1, pz = e[1] + r[1] * 2.5 + h[1] * 1;
      var m = new THR.Mesh(new THR.BoxGeometry(.25, 6, .25), pole); m.position.set(px, 3, pz); scene.add(m);
      var arm = new THR.Mesh(new THR.BoxGeometry(.18, .18, L.n * LW + 1), pole); arm.position.set(px - r[0] * (L.n * LW + 1) / 2, 5.9, pz - r[1] * (L.n * LW + 1) / 2); arm.rotation.y = Math.atan2(r[0], r[1]); scene.add(arm);
      var head = new THR.Mesh(new THR.BoxGeometry(.9, .9, .4), mats.G); head.position.set(px - r[0] * (L.n * LW) * .6, 5.4, pz - r[1] * (L.n * LW) * .6); head.rotation.y = Math.atan2(-h[0], -h[1]); scene.add(head); lightMs.push({ m: head, L: L }); });
    RR.lightMats = mats;
    // cars: one instanced mesh (body and cabin); the taxi on its own
    var cg = new GB(); var box = function (x0, y0, z0, x1, y1, z1, col) { [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]]].forEach(function (f) { cg.quad(f[0], f[1], f[2], f[3], col, f[4]); }); };
    box(-.9, .3, -2.25, .9, 1.0, 2.25, [1, 1, 1]); box(-.8, 1.0, -1.1, .8, 1.5, 1.2, [.55, .6, .66]); box(-.92, 0, -1.7, .92, .4, -1.1, [.1, .1, .1]); box(-.92, 0, 1.1, .92, .4, 1.7, [.1, .1, .1]);
    var cgeo = cg.geo(); carMesh = new THR.InstancedMesh(cgeo, new THR.MeshLambertMaterial({ vertexColors: true }), 260); carMesh.instanceMatrix.setUsage(THR.DynamicDrawUsage); scene.add(carMesh);
    var CC = ['#eceae4', '#eceae4', '#1f2226', '#1f2226', '#a9adb2', '#7b8087', '#2f5f9e', '#6a2a2a', '#d9dde0', '#e8762c'];
    for (var i = 0; i < 160; i++) { var c = { k: .8 + Math.random() * .35, id: i }; if (spawn(c, false)) { cars.push(c); carMesh.setColorAt(cars.length - 1, new THR.Color(CC[i % CC.length])); } }
    taxiMesh = new THR.Mesh(cgeo, new THR.MeshLambertMaterial({ vertexColors: true, color: 0xf08a2a })); var sign = new THR.Mesh(new THR.BoxGeometry(.7, .3, .3), new THR.MeshBasicMaterial({ color: 0xffffff })); sign.position.set(0, 1.65, .1); taxiMesh.add(sign); scene.add(taxiMesh);
  }
  RR.cars = cars; RR.lanes = lanes; RR.links = links; RR.junctions = junctions; RR.segs = segs; RR.taxi = taxi; RR.ground = ground; RR.roadAt = roadAt;

  // ---------- loop ----------
  var mt = new THR.Matrix4(), qt = new THR.Quaternion(), up = new THR.Vector3(0, 1, 0), one = new THR.Vector3(1, 1, 1), camMode = 'chase', last = 0, hudT = 0, toastT = 0;
  RR.toast = function (t) { if (toastT > 0) return; var e = $('toast'); e.textContent = t; e.style.opacity = 1; toastT = 1.5; };
  var cgrid = {};
  RR.step = function (dt) { T += dt; taxiStep(dt); cgrid = {}; cars.forEach(function (c) { if (!c.q) return; var k = Math.floor(c.q.x / 12) + ',' + Math.floor(c.q.y / 12); (cgrid[k] = cgrid[k] || []).push(c); }); for (var i = 0; i < cars.length; i++) carStep(cars[i], dt); cars.forEach(function (c) { c.q = posOn(c.p, c.s); }); };
  RR.sim = function (sec) { for (var i = 0; i < sec * 60; i++) RR.step(1 / 60); };
  function frame(now) { requestAnimationFrame(frame); var dt = Math.min(.05, (now - (last || now)) / 1000); last = now; if (!RR.paused) RR.step(dt);
    cars.forEach(function (c, k) { var q = c.q || posOn(c.p, c.s); qt.setFromAxisAngle(up, Math.atan2(q.hx, q.hy)); mt.compose(new THR.Vector3(q.x, 0, q.y), qt, one); carMesh.setMatrixAt(k, mt); }); carMesh.count = cars.length; carMesh.instanceMatrix.needsUpdate = true;
    taxiMesh.visible = camMode === 'chase'; taxiMesh.position.set(taxi.x, 0, taxi.y); taxiMesh.rotation.y = Math.atan2(Math.sin(taxi.a), -Math.cos(taxi.a));
    lightMs.forEach(function (l) { l.m.material = RR.lightMats[light(l.L, T)]; });
    var hx = Math.sin(taxi.a), hy = -Math.cos(taxi.a);
    if (camMode === 'chase') { var cpx = taxi.x - hx * 10, cpz = taxi.y - hy * 10; cam.position.lerp(new THR.Vector3(cpx, 4.4, cpz), Math.min(1, dt * 6)); cam.lookAt(taxi.x + hx * 6, 1.4, taxi.y + hy * 6); }
    else { cam.position.set(taxi.x + hx * .2 - hy * .35, 1.25, taxi.y + hy * .2 + hx * .35); cam.lookAt(taxi.x + hx * 30, 1, taxi.y + hy * 30); }
    ren.render(scene, cam);
    hudT -= dt; if (hudT <= 0) { hudT = .25; var rd = roadAt(taxi.x, taxi.y); $('spd').textContent = Math.round(Math.abs(taxi.v) * 3.6) + ' km/h'; $('road').textContent = rd ? (rd.r.nm || '이름 없는 길') : '도로 밖'; }
    toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0;
  }
  function start() { build();
    var s0 = segs.filter(function (s) { return s.r.nm === '세종대로' && s.len > 60; }).sort(function (a, b) { return b.len - a.len; })[0] || segs[0], L0 = lanes.filter(function (L) { return L.seg === s0; })[0], q = posOn(L0, L0.len * .3);
    taxi.x = q.x; taxi.y = q.y; taxi.a = Math.atan2(q.hx, -q.hy);
    cam.position.set(taxi.x, 5, taxi.y + 10); requestAnimationFrame(frame); RR.ready = true; }
  RR.setCam = function (m) { camMode = m; };
  addEventListener('resize', function () { if (!ren) return; ren.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
  start();
})();

/* ---------- controls: a steering wheel (drag round, springs back), pedals by finger height, the keyboard ---------- */
(function () {
  var $ = function (id) { return document.getElementById(id); }, t = RR.taxi, rot = 0, wid = null, wl = 0, keys = {}, pd = { gas: 0, brake: 0 };
  var wEl = $('wheel'), ang = function (e) { var r = wEl.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
  wEl.addEventListener('pointerdown', function (e) { e.preventDefault(); wid = e.pointerId; wl = ang(e); try { wEl.setPointerCapture(wid); } catch (x) {} });
  wEl.addEventListener('pointermove', function (e) { if (e.pointerId !== wid) return; var a = ang(e), d = a - wl; if (d > 180) d -= 360; if (d < -180) d += 360; wl = a; rot = Math.max(-360, Math.min(360, rot + d)); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { wEl.addEventListener(ev, function (e) { if (e.pointerId === wid) wid = null; }); });
  ['gas', 'brake'].forEach(function (k) { var el = $(k), id = null, set = function (e) { if (e.pointerId !== id) return; var r = el.getBoundingClientRect(); pd[k] = Math.max(.35, Math.min(1, .35 + .65 * (1 - (e.clientY - r.top) / r.height) / .85)); };
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch (x) {} set(e); }); el.addEventListener('pointermove', set);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { el.addEventListener(ev, function (e) { if (e.pointerId === id) { id = null; pd[k] = 0; } }); }); });
  addEventListener('keydown', function (e) { keys[e.key] = true; }); addEventListener('keyup', function (e) { keys[e.key] = false; });
  (function tick() { requestAnimationFrame(tick); if (wid == null && rot) rot -= Math.sign(rot) * Math.min(Math.abs(rot), 8 + Math.abs(t.v) * .6);
    var kb = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0); t.steer = rot ? Math.sign(rot) * Math.pow(Math.abs(rot) / 360, 1.6) : kb * .6;
    t.gas = keys.ArrowUp ? 1 : pd.gas; t.brake = keys.ArrowDown ? 1 : pd.brake; $('wg').setAttribute('transform', 'rotate(' + rot.toFixed(1) + ')'); })();
  var cm = 'chase'; $('cam').addEventListener('click', function () { cm = cm === 'chase' ? 'cab' : 'chase'; RR.setCam(cm); $('cam').textContent = cm === 'chase' ? '운전석' : '뒤에서'; });
  window.SV = { back: function () { location.href = 'index.html'; return true; } }; $('back').addEventListener('click', function () { SV.back(); });
})();
