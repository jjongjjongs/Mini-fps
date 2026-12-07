// real.js — the game's world: a piece of Seoul drawn from OpenStreetMap at its true size (1 unit = 1 m), with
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
/* the world is made once per region: realWorld() builds it from window.OSMDATA (region.js), and is called again for the next
   region without reloading the page - the renderer, its canvas, the controls and the game's state are kept; the old
   world's frame loop stops (its generation is no longer current) and its scene is freed */
/* realWorld(): the world made at once, as on the first region. realWorld(bg): made a little at a time while the last
   region is still driven in - bg holds the next region's data; the steps run until bg.dead (a time each frame, set by
   region.js) and then wait; when all is made bg.ready is set, and the world takes over once region.js sets bg.go. Until
   then it touches nothing of the running game: what it would set on RR it sets on a stand-in that reads through to RR */
window.realWorld = function (bg) { var it = worldGen(bg || null); if (bg) return it; while (!it.next().done) {} };
/* the listeners made once for the page (on the kept canvas and the window): out here, so they hold no region's world -
   inside worldGen they would keep the first region's whole world alive for good, as a closure's scope is shared */
function attachOnce(cv) { var RR = window.RR; if (RR._orbitOn) return; RR._orbitOn = true; var id = null, lx = 0, ly = 0, orbit = RR.orbit;
  cv.addEventListener('pointerdown', function (e) { if (id != null || RR.camMode() !== 'chase') return; id = e.pointerId; lx = e.clientX; ly = e.clientY; orbit.held = true; try { cv.setPointerCapture(id); } catch (x) {} });
  cv.addEventListener('pointermove', function (e) { if (e.pointerId !== id) return; orbit.yaw += (e.clientX - lx) * .008;   /* the finger to the left, the view to the left (the player found the other way round awkward) */ orbit.tilt = Math.max(-2.5, Math.min(8, orbit.tilt + (e.clientY - ly) * .03)); lx = e.clientX; ly = e.clientY; });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { cv.addEventListener(ev, function (e) { if (e.pointerId !== id) return; id = null; orbit.held = false; orbit.upAt = performance.now(); }); });
  addEventListener('resize', function () { if (RR._onResize) RR._onResize(); }); }
function* worldGen(bg) {
  var late = function () { if (!bg) return false; var n = performance.now();
    if (bg.dbg) { var at = new Error().stack.split('\n')[2]; if (n - bg.lastL > 12) bg.gaps.push([Math.round(n - bg.lastL), bg.lastAt, at]); bg.lastL = n; bg.lastAt = at; }   /* tests: where the long stretches without a break are */
    return n > bg.dead; };
(window.TM = window.TM || []).push(['real.js start', performance.now()]);   var THR = window.THREE, D = bg ? bg.D : window.OSMDATA, LW = 3.2, $ = function (id) { return document.getElementById(id); };
  var LINES0 = (bg ? bg.lines : window.SEOULLINES) || [], ARROWS0 = (bg ? bg.arrows : window.SEOULARROWS) || [], START0 = bg ? bg.start : (window.REGION && REGION.start);
  var LIVE = window.RR = window.RR || {}, RR = bg ? Object.create(LIVE) : LIVE, P = D.pts, GEN = bg ? -1 : (RR.gen = (RR.gen || 0) + 1); RR.ready = false; RR.carried = false;

  // ---------- the road graph ----------
  function len2(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1]); }
  function cumOf(pts) { var c = [0]; for (var i = 1; i < pts.length; i++) c.push(c[i - 1] + len2(pts[i - 1], pts[i])); return c; }
  function cut(pts, a, b) {   // the part of a polyline from distance a to distance b
    var c = cumOf(pts), out = [], L = c[c.length - 1]; b = Math.min(b, L);
    var at = function (s) { var i = 1; while (i < c.length - 1 && c[i] < s) i++; var t = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
    out.push(at(a)); for (var i = 1; i < pts.length - 1; i++) if (c[i] > a && c[i] < b) out.push(pts[i]); out.push(at(b)); return out; }
  function offset(pts, off) { return pts.map(function (p, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [p[0] - dy / l * off, p[1] + dx / l * off]; }); }
  function dense(pts, st) { var out = [pts[0]]; for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(len2(a, b) / st)); for (var k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return out; }
  /* a polyline moved sideways by an amount that changes along it: f(distance along) -> offset, + to the right */
  function offsetF(pts, f) { var d = dense(pts, 2), c = cumOf(d); return d.map(function (p, i) { var a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, off = f(c[i]); return [p[0] - dy / l * off, p[1] + dx / l * off]; }); }
  function dirAt(pts, end) { var a = end ? pts[pts.length - 2] : pts[0], b = end ? pts[pts.length - 1] : pts[1], l = len2(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
  var SPEED = { primary: 14, secondary: 13, tertiary: 11, trunk: 16, motorway: 20, residential: 8, unclassified: 9, living_street: 5, service: 6 };

  // node-level edges, each way's consecutive pairs
  /* roads in tunnels (Gwanghwamun's underpass) run under the junctions above: left out, so they make no false crossings */
  /* how near a road keeps to an entry of 국토교통부's tables (a tunnel's or a bridge's ends): a score, or null for not it.
     (an entry's line curves away by up to a quarter of its length; an entry with one point for both ends is its middle; a
     road longer than the entry - two of them and the gap between as one way - has both its ends on it) */
  function dSegG(p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); }
  function recScore(t, r, pts, L, tol0, minLv) { var tl = len2(t.a, t.b) || 1, tol = tol0 + .25 * Math.min(Math.max(t.len, tl), Math.max(L, 40));   /* (the allowance for a long entry's curve only as long as the road itself is: a short road by a long viaduct's line is not it - 정릉천고가도로 took the streets crossing the stream) */ if (L < minLv) return null; var A = pts[0], B = pts[pts.length - 1], ux = B[0] - A[0], uy = B[1] - A[1], ul = Math.hypot(ux, uy) || 1;   /* (a tunnel curves away from its portal-to-portal line by up to a quarter of its length; a short piece of one is still it, but not a short service way - a passage through a building) */
        var sc;
        if (tl < .3 * t.len) {   /* an entry with one point for both ends (the table has some): the tunnel's middle - the road passing near it */
          var dp = 1e9; for (var i = 0; i < pts.length - 1; i++) dp = Math.min(dp, dSegG(t.a, pts[i], pts[i + 1])); if (dp > tol0 * 1.7 + .1 * t.len) return null;
          var far = 0; for (var i = 0; i < pts.length; i++) far = Math.max(far, len2(pts[i], t.a)); sc = dp + (far > t.len / 2 + tol ? 30 : 0); }
        else { var worst = 0; for (var i = 0; i < pts.length; i++) worst = Math.max(worst, dSegG(pts[i], t.a, t.b));
          if (worst <= tol && !(L > t.len * 1.5 + 80)) { if (ul > 20 && tl > 20 && Math.abs((ux * (t.b[0] - t.a[0]) + uy * (t.b[1] - t.a[1])) / ul / tl) < .6) return null; sc = worst; }
          else { var da = 1e9, db = 1e9; for (var i = 0; i < pts.length - 1; i++) { da = Math.min(da, dSegG(t.a, pts[i], pts[i + 1])); db = Math.min(db, dSegG(t.b, pts[i], pts[i + 1])); }   /* a road longer than the tunnel (two tunnels and the gap between them as one way in the map): both its portals on it */
            if (da > tol0 + 5 + .05 * t.len || db > tol0 + 5 + .05 * t.len) return null; sc = Math.max(da, db) + 50; } }
        sc += t.dir && r.o && ux * (t.b[0] - t.a[0]) + uy * (t.b[1] - t.a[1]) < 0 ? 100 : 0;   /* of a pair of bores (상행, 하행), the one its traffic runs along */
    return sc; }
  /* bridges the map's roads do not mark (a small one over a stream is often just the road in OSM): a bridge in
     국토교통부's table with no bridge road near it, where an ordinary road runs through both its ends (within 15 m and 5%
     of its length) - or, an entry with one point, passes within 25 m of it - is cut out of that road and made a bridge,
     with the entry's size, kind and name. A road may carry several such bridges one after another */
  (function () { var TR = D.bridges || []; if (!TR.length) return; var R = D.roads, CS = 100, GR = {}, KB = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$/;
    R.forEach(function (r, ri) { for (var i = 0; i < r.n.length; i++) { var p = P[r.n[i]], q = P[r.n[Math.min(i + 1, r.n.length - 1)]]; if (!p || !q) continue; var l = len2(p, q), k = Math.max(1, Math.ceil(l / 50)); for (var j = 0; j <= k; j++) { var key = Math.floor((p[0] + (q[0] - p[0]) * j / k) / CS) + ',' + Math.floor((p[1] + (q[1] - p[1]) * j / k) / CS), c = GR[key] = GR[key] || []; if (c[c.length - 1] !== ri) c.push(ri); } } });
    var near = function (ps) { var o = new Set(); ps.forEach(function (p) { for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (GR[(Math.floor(p[0] / CS) + i) + ',' + (Math.floor(p[1] / CS) + j)] || []).forEach(function (ri) { o.add(ri); }); }); return o; };
    var info = {}, inf = function (ri) { if (info[ri]) return info[ri]; var r = R[ri], pts = r.n.map(function (n) { return P[n]; }); if (pts.some(function (p) { return !p; })) return info[ri] = null; var L = 0; for (var i = 0; i < pts.length - 1; i++) L += len2(pts[i], pts[i + 1]); return info[ri] = { pts: pts, L: L }; };
    var proj = function (pts, q) { var bd = 1e18, bs = 0, run = 0; for (var i = 0; i < pts.length - 1; i++) { var a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-9, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (l * l))), d = Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); if (d < bd) { bd = d; bs = run + t * l; } run += l; } return [bd, bs, run]; };
    var cuts = {}, nV = 0;
    TR.forEach(function (t) { var one = len2(t.a, t.b) < .3 * t.len, mid = [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2], C = near(one ? [t.a] : [t.a, t.b, mid]), tagged = false, best = null;
      C.forEach(function (ri) { var r = R[ri]; if (tagged || !r.br || r.tn) return; var I = inf(ri); if (I && recScore(t, r, I.pts, I.L, 20, 4) != null) tagged = true; }); if (tagged) return;   /* (a bridge road the table's entry is matched to below) */
      C.forEach(function (ri) { var r = R[ri]; if (r.br || r.tn || !KB.test(r.k || '')) return; var I = inf(ri); if (!I || I.pts.length < 2) return; var s0, s1, sc;
        if (one) { var m = proj(I.pts, t.a); if (m[0] > 25) return; var hl = Math.max(3, t.len / 2); s0 = Math.max(0, m[1] - hl); s1 = Math.min(m[2], m[1] + hl); sc = m[0]; }
        else { var pa = proj(I.pts, t.a), pb = proj(I.pts, t.b), tp = 15 + .05 * t.len; if (pa[0] > tp || pb[0] > tp) return; s0 = Math.min(pa[1], pb[1]); s1 = Math.max(pa[1], pb[1]); if (s1 - s0 < .5 * t.len - 10 || s1 - s0 > 1.5 * t.len + 30) return; sc = pa[0] + pb[0];
          if (t.dir && r.o) { var A = I.pts[0], B = I.pts[I.pts.length - 1]; if ((B[0] - A[0]) * (t.b[0] - t.a[0]) + (B[1] - A[1]) * (t.b[1] - t.a[1]) < 0) sc += 100; } }
        if (s1 - s0 < 2) return; if (!best || sc < best.sc) best = { ri: ri, s0: s0, s1: s1, sc: sc }; });
      if (!best) {   /* the table's place a little off the road (10-60 m - a bridge's coordinates taken at its name board, or the map's road drawn off): the nearest road running the same way past it, the bridge's length of it there */
        var mid2 = one ? t.a : mid, ux3 = one ? 0 : (t.b[0] - t.a[0]) / len2(t.a, t.b), uy3 = one ? 0 : (t.b[1] - t.a[1]) / len2(t.a, t.b), alt = null;
        near([mid2]).forEach(function (ri) { var r = R[ri]; if (r.br || r.tn || !KB.test(r.k || '')) return; var I = inf(ri); if (!I || I.pts.length < 2) return; var m = proj(I.pts, mid2); if (m[0] > 60) return;
          if (!one) { var run = 0, ok = false; for (var i = 0; i < I.pts.length - 1; i++) { var a = I.pts[i], b = I.pts[i + 1], l = len2(a, b); if (run + l >= m[1]) { ok = Math.abs(((b[0] - a[0]) * ux3 + (b[1] - a[1]) * uy3) / (l || 1)) > .85; break; } run += l; } if (!ok) return; }
          var hl = Math.max(3, t.len / 2), s0 = Math.max(0, m[1] - hl), s1 = Math.min(m[2], m[1] + hl); if (s1 - s0 < Math.min(t.len, 20) * .5) return; if (!alt || m[0] < alt.sc) alt = { ri: ri, s0: s0, s1: s1, sc: m[0] }; });
        best = alt; }
      if (!best && !one && t.len >= 500) {   /* a long viaduct the map has as an ordinary road, in pieces, bowing far off its two ends' line (내부순환로 along 홍제천: 540 m off it): the big road's pieces of one name lying along that line (within 15% of its length to the side), together reaching both its ends (300 m), cut where their line runs between the ends */
        var tl4 = len2(t.a, t.b), ux4 = (t.b[0] - t.a[0]) / tl4, uy4 = (t.b[1] - t.a[1]) / tl4, side = .15 * t.len, grp = {};
        near([t.a, t.b, mid]).forEach(function () {}); var C4 = new Set(); for (var f4 = 0; f4 <= 1; f4 += .1) near([[t.a[0] + (t.b[0] - t.a[0]) * f4, t.a[1] + (t.b[1] - t.a[1]) * f4]]).forEach(function (ri) { C4.add(ri); });
        for (var f5 = 0; f5 <= 1; f5 += .05) { var c5 = [t.a[0] + (t.b[0] - t.a[0]) * f5, t.a[1] + (t.b[1] - t.a[1]) * f5]; for (var o5 = -side; o5 <= side; o5 += 90) near([[c5[0] - uy4 * o5, c5[1] + ux4 * o5]]).forEach(function (ri) { C4.add(ri); }); }
        C4.forEach(function (ri) { var r = R[ri]; if (r.br || r.tn || !/^(motorway|trunk|primary)$/.test(r.k || '') || !r.nm) return; var I = inf(ri); if (!I || I.L < 150) return; var A = I.pts[0], Z = I.pts[I.pts.length - 1], l = len2(A, Z) || 1; if (Math.abs(((Z[0] - A[0]) * ux4 + (Z[1] - A[1]) * uy4) / l) < .6) return;
          var ok = I.pts.every(function (p) { var tt = (p[0] - t.a[0]) * ux4 + (p[1] - t.a[1]) * uy4, pp = Math.abs(-(p[0] - t.a[0]) * uy4 + (p[1] - t.a[1]) * ux4); return pp <= side && tt >= -300 && tt <= tl4 + 300; }); if (!ok) return; (grp[r.nm] = grp[r.nm] || []).push(ri); });
        var bestG = null, bestL = 0; Object.keys(grp).forEach(function (nm) { var L5 = grp[nm].reduce(function (a5, ri) { return a5 + inf(ri).L; }, 0), dA = 1e9, dB = 1e9; grp[nm].forEach(function (ri) { inf(ri).pts.forEach(function (p) { dA = Math.min(dA, len2(p, t.a)); dB = Math.min(dB, len2(p, t.b)); }); }); var inR = function (p) { return p[0] > 0 && p[1] > 0 && p[0] < D.w && p[1] < D.h; }; if ((dA <= 300 || !inR(t.a)) && (dB <= 300 || !inR(t.b)) && L5 >= Math.min(.3 * t.len, 600) && L5 > bestL) { bestL = L5; bestG = grp[nm]; } });   /* (an end beyond the region: the road need only run on out of it) */
        if (bestG) bestG.forEach(function (ri) { var I = inf(ri), run = 0, s0 = null, s1 = null; for (var i = 0; i < I.pts.length - 1; i++) { var a = I.pts[i], b = I.pts[i + 1], l = len2(a, b); for (var d = 0; d <= l; d += 5) { var q = [a[0] + (b[0] - a[0]) * d / (l || 1), a[1] + (b[1] - a[1]) * d / (l || 1)], tt = (q[0] - t.a[0]) * ux4 + (q[1] - t.a[1]) * uy4; if (tt >= 0 && tt <= tl4) { if (s0 == null) s0 = run + d; s1 = run + d; } } run += l; }
          if (s0 != null && s1 - s0 >= 20 && !(cuts[ri] || []).some(function (c) { return c[0] < s1 && c[1] > s0; })) { (cuts[ri] = cuts[ri] || []).push([s0, s1, t]); nV++; } });
        return; }
      if (best) { (cuts[best.ri] = cuts[best.ri] || []).push([best.s0, best.s1, t]); nV++; } });
    /* a divided road's other carriageway the map left off a viaduct (내부순환로 by 정릉천: one way's road a bridge, the
       other way's beside it on the ground): an untagged one-way road of the same kind and name, running the other way
       within 40 m of a one-way bridge's road at least 100 m long, is a bridge for as far as it runs beside it */
    R.forEach(function (B, bi) { if (!B.br || B.tn || !B.o || !KB.test(B.k || '') || /service/.test(B.k)) return; var IB = inf(bi); if (!IB || IB.L < 100) return; var bA = IB.pts[0], bB = IB.pts[IB.pts.length - 1], bl = len2(bA, bB) || 1, bu = [(bB[0] - bA[0]) / bl, (bB[1] - bA[1]) / bl];
      var C = new Set(); for (var i = 0; i < IB.pts.length; i += Math.max(1, IB.pts.length >> 3)) near([IB.pts[i]]).forEach(function (ri) { C.add(ri); });
      C.forEach(function (ri) { var r = R[ri]; if (ri === bi || r.br || r.tn || !r.o || r.k !== B.k || (r.nm || '') !== (B.nm || '')) return; var I = inf(ri); if (!I || I.pts.length < 2) return; var A = I.pts[0], Z = I.pts[I.pts.length - 1], l = len2(A, Z) || 1; if (((Z[0] - A[0]) * bu[0] + (Z[1] - A[1]) * bu[1]) / l > -.8) return;
        var run = 0, s0 = null, s1 = null; for (var i = 0; i < I.pts.length - 1; i++) { var a = I.pts[i], b = I.pts[i + 1], l2 = len2(a, b); for (var d = 0; d <= l2; d += 4) { var q = [a[0] + (b[0] - a[0]) * d / (l2 || 1), a[1] + (b[1] - a[1]) * d / (l2 || 1)], dd = 1e9; for (var j = 0; j < IB.pts.length - 1; j++) dd = Math.min(dd, dSegG(q, IB.pts[j], IB.pts[j + 1])); if (dd <= 40) { if (s0 == null) s0 = run + d; s1 = run + d; } } run += l2; }
        if (s0 != null && s1 - s0 >= 60 && !(cuts[ri] || []).some(function (c) { return c[0] < s1 && c[1] > s0; })) { (cuts[ri] = cuts[ri] || []).push([s0, s1, null]); nV++; } }); });
    Object.keys(cuts).forEach(function (ri) { var r = R[ri], cs = cuts[ri].sort(function (x, y) { return x[0] - y[0]; }), keep = []; cs.forEach(function (c) { var l = keep[keep.length - 1]; if (l && c[0] < l[1]) { if (c[1] > l[1]) l[1] = c[1]; } else keep.push(c.slice()); });   /* (overlapping ones: one bridge) */
      var at = function (s) { var run = 0; for (var i = 0; i < r.n.length - 1; i++) { var a = P[r.n[i]], b = P[r.n[i + 1]], l = len2(a, b); if (run + l >= s - 1e-6) { var f = (s - run) / (l || 1); if (f * l < 1) return; if ((1 - f) * l < 1) return; P.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); r.n.splice(i + 1, 0, P.length - 1); return; } run += l; } };
      keep.forEach(function (c) { at(c[0]); at(c[1]); });
      var cum = [0]; for (var i = 1; i < r.n.length; i++) cum.push(cum[i - 1] + len2(P[r.n[i - 1]], P[r.n[i]])); var idx = function (s) { var bi = 0; for (var i = 0; i < cum.length; i++) if (Math.abs(cum[i] - s) < Math.abs(cum[bi] - s)) bi = i; return bi; };
      var mk = function (n, t, isB) { var o = {}; for (var k in r) o[k] = r[k]; o.n = n; o.c0 = o.c1 = 0; if (isB) { o.br = 1; o.vb = 1; if (t) o.bw = t; } return o; }, parts = [], last = 0;
      keep.forEach(function (c) { var i0 = idx(c[0]), i1 = idx(c[1]); if (i1 <= i0 || i0 < last) return; if (i0 > last) parts.push(mk(r.n.slice(last, i0 + 1), null, false)); parts.push(mk(r.n.slice(i0, i1 + 1), c[2], true)); last = i1; });
      if (!parts.length) return; if (last < r.n.length - 1) parts.push(mk(r.n.slice(last), null, false)); parts[0].c0 = r.c0; parts[parts.length - 1].c1 = r.c1; R[ri] = parts[0]; for (var k = 1; k < parts.length; k++) R.push(parts[k]); });
    RR.bridgesAdded = nV; })();
  /* a bridge's road given a node every 20 m or so (the map often has none between its two ends): its deck can then rise
     and fall along it - up from its abutments to its real height over the water (below) - and not only run straight */
  D.roads.forEach(function (r) { if (!r.br || r.tn) return; for (var i = r.n.length - 2; i >= 0; i--) { var a = P[r.n[i]], b = P[r.n[i + 1]]; if (!a || !b) continue; var l = len2(a, b), k = Math.ceil(l / 20); if (l < 30) continue; var add = []; for (var j = 1; j < k; j++) { P.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); add.push(P.length - 1); } Array.prototype.splice.apply(r.n, [i + 1, 0].concat(add)); } });
  /* tunnels the map's roads do not mark: a tunnel in 국토교통부's table (D.tunnels) with no tunnel road along it, where
     an ordinary road runs through both its portals (OSM has many a tunnel untagged - 문경새재터널, 김천3터널): the road is
     cut at the portals (a node put in at each) and the part between made a tunnel, with that entry's size and name. An
     entry with one point for both ends: the road's stretch of the tunnel's length round the nearest place to it. */
  (function () { var TR = D.tunnels || []; if (!TR.length) return; var R = D.roads, used = {}, MAINK = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$/;   /* (a service way only for a tunnel of 100 m and more: an airport's underpass; not a passage through a building) */
    var dSeg = function (p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); };
    var proj = function (pts, q) { var bd = 1e18, bs = 0, run = 0; for (var i = 0; i < pts.length - 1; i++) { var a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-9, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (l * l))), d = Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); if (d < bd) { bd = d; bs = run + t * l; } run += l; } return [bd, bs, run]; };
    var add = [];
    TR.forEach(function (t) { var one = len2(t.a, t.b) < .3 * t.len, best = null; if (R.some(function (r) { if (!r.tn) return false; var pts = r.n.map(function (n) { return P[n]; }); if (pts.some(function (p) { return !p; })) return false; var L = 0; for (var i = 0; i < pts.length - 1; i++) L += len2(pts[i], pts[i + 1]); if (recScore(t, r, pts, L, 35, 15) != null) return true; var d = 1e9; for (var i = 0; i < pts.length - 1; i++) d = Math.min(d, dSegG(t.a, pts[i], pts[i + 1]), dSegG(t.b, pts[i], pts[i + 1])); return (Math.abs(L - t.len) <= Math.max(15, .05 * t.len) && d <= Math.max(1000, t.len)) || (Math.abs(L - t.len) <= Math.max(20, .3 * t.len) && d <= 60); })) return;   /* (or one as long, matched below by its length) */   /* a tunnel road the entry is matched to below */
      R.forEach(function (r, ri) { if (r.tn || r.br || used[ri] || !MAINK.test(r.k) || (r.k === 'service' && t.len < 100) || r.n.length < 2) return;   /* (not a bridge's road) */ var pts = r.n.map(function (n) { return P[n]; }); if (pts.some(function (p) { return !p; })) return; var s0, s1, sc;
        if (one) { var m = proj(pts, t.a); if (m[0] > 30) return; s0 = Math.max(0, m[1] - t.len / 2); s1 = Math.min(m[2], m[1] + t.len / 2); sc = m[0]; if (s1 - s0 < Math.min(t.len, 40) * .5) return; }
        else { var pa = proj(pts, t.a), pb = proj(pts, t.b), L = pa[2], inA = pa[0] < 30, inB = pb[0] < 30;
          if (inA && inB) { s0 = Math.min(pa[1], pb[1]); s1 = Math.max(pa[1], pb[1]); if (s1 - s0 < .5 * t.len || s1 - s0 > 1.5 * t.len + 60) return; sc = pa[0] + pb[0]; }
          else if ((inA || inB) && (r.c0 || r.c1)) { var pin = inA ? pa : pb, out = inA ? t.b : t.a, toEnd = len2(pts[pts.length - 1], out) < len2(pts[0], out);   /* one portal in the region, the road going on out of it towards the other */
            if (toEnd ? !r.c1 : !r.c0) return; s0 = toEnd ? pin[1] : 0; s1 = toEnd ? L : pin[1]; if (s1 - s0 < 20) return; sc = pin[0] + 40; }
          else return;
          if (t.dir && r.o) { var ux = pts[pts.length - 1][0] - pts[0][0], uy = pts[pts.length - 1][1] - pts[0][1]; if (ux * (t.b[0] - t.a[0]) + uy * (t.b[1] - t.a[1]) < 0) sc += 100; } }   /* of a pair of bores, the one its traffic runs along */
        if (!best || sc < best.sc) best = { ri: ri, s0: s0, s1: s1, sc: sc }; });
      if (best && best.sc < 100 + 60) { used[best.ri] = 1; add.push([best, t]); return; }
      /* an entry with one point that lies on a bridge (a tunnel's point put at its portal, where the bridge before it
         ends - 고령2터널, 대관령6터널): the road going on from either end of that bridge, the tunnel's length of it - on
         the side where the hill stands over the road's line */
      if (one) { TER = D.ter || null; var ends = []; R.forEach(function (r) { if (!r.br || r.tn) return; var pts = r.n.map(function (n) { return P[n]; }); if (pts.some(function (p) { return !p; })) return; if (proj(pts, t.a)[0] <= 40) ends.push(r.n[0], r.n[r.n.length - 1]); }); if (!ends.length) return;   /* (each bridge there: a pair of decks, one for each bore) */
        var pick = null;
        R.forEach(function (r, ri) { if (r.tn || r.br || used[ri] || !MAINK.test(r.k) || r.n.length < 2) return; var at0 = ends.indexOf(r.n[0]) >= 0, at1 = ends.indexOf(r.n[r.n.length - 1]) >= 0; if (!at0 && !at1) return; var pts = r.n.map(function (n) { return P[n]; }); if (pts.some(function (p) { return !p; })) return;
          var L = 0; for (var i = 0; i < pts.length - 1; i++) L += len2(pts[i], pts[i + 1]); var s0 = at0 ? 0 : Math.max(0, L - t.len), s1 = at0 ? Math.min(L, t.len) : L; if (s1 - s0 < Math.min(40, .5 * t.len)) return;
          var at = function (sv) { var run = 0; for (var i = 0; i < pts.length - 1; i++) { var l = len2(pts[i], pts[i + 1]); if (run + l >= sv) { var f2 = (sv - run) / (l || 1); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f2, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f2]; } run += l; } return pts[pts.length - 1]; };
          var A = at(s0), B = at(s1), hA = TH(A[0], A[1]), hB = TH(B[0], B[1]), rise = 0, k = 0; for (var sv = s0; sv <= s1; sv += 20) { var q = at(sv), f3 = (sv - s0) / ((s1 - s0) || 1); rise += TH(q[0], q[1]) - (hA + (hB - hA) * f3); k++; } rise /= Math.max(1, k);
          if (rise > 5 && (!pick || rise > pick.rise)) pick = { ri: ri, s0: s0, s1: s1, sc: 0, rise: rise }; });
        if (pick) { used[pick.ri] = 1; add.push([pick, t]); } return; }
      /* no one road through both portals (the map has the tunnel's road in pieces - 아름지하차도): every piece of road
         running within 12 m of the portal-to-portal line and along it (the main road's, not a slip road or a street beside it), cut where it leaves that line's span; taken if
         together they cover at least 40% of the tunnel */
      if (one) return; var tl = len2(t.a, t.b), ux2 = (t.b[0] - t.a[0]) / tl, uy2 = (t.b[1] - t.a[1]) / tl, got = [], cov = 0;
      R.forEach(function (r, ri) { if (r.tn || r.br || used[ri] || !MAINK.test(r.k) || /_link$/.test(r.k) || (r.k === 'service' && t.len < 100) || r.n.length < 2) return; var pts = r.n.map(function (n) { return P[n]; }); if (pts.some(function (p) { return !p; })) return;
        var run = 0, cur = null, bestI = null; for (var i = 0; i < pts.length - 1; i++) { var a = pts[i], b = pts[i + 1], l = len2(a, b), ca = Math.abs(((b[0] - a[0]) * ux2 + (b[1] - a[1]) * uy2) / (l || 1)); for (var d = 0; d <= l; d += 2) { var x = a[0] + (b[0] - a[0]) * d / (l || 1), y = a[1] + (b[1] - a[1]) * d / (l || 1), tt = (x - t.a[0]) * ux2 + (y - t.a[1]) * uy2, inn = ca > .8 && tt >= -5 && tt <= tl + 5 && dSegG([x, y], t.a, t.b) <= 12;
            if (inn) { if (!cur) cur = [run + d, run + d]; else cur[1] = run + d; } else if (cur) { if (!bestI || cur[1] - cur[0] > bestI[1] - bestI[0]) bestI = cur; cur = null; } } run += l; }
        if (cur && (!bestI || cur[1] - cur[0] > bestI[1] - bestI[0])) bestI = cur; if (bestI && bestI[1] - bestI[0] >= 15) { got.push({ ri: ri, s0: bestI[0], s1: bestI[1], sc: 0 }); cov += bestI[1] - bestI[0]; } });
      var RANK = ['service', 'living_street', 'residential', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'], top = Math.max.apply(null, got.map(function (g) { return RANK.indexOf(R[g.ri].k); }).concat([-1])); got = got.filter(function (g) { return RANK.indexOf(R[g.ri].k) === top; }); cov = got.reduce(function (a2, g) { return a2 + g.s1 - g.s0; }, 0);   /* the main road's carriageways, not a frontage road or a side street beside them */
      if (got.length && cov >= .4 * t.len * (got.length > 1 && got.some(function (g) { return R[g.ri].o; }) ? 2 : 1) * .5 + .2 * t.len) got.forEach(function (g) { used[g.ri] = 1; add.push([g, t]); }); });
    var cutAt = function (r, s) { var run = 0; for (var i = 0; i < r.n.length - 1; i++) { var a = P[r.n[i]], b = P[r.n[i + 1]], l = len2(a, b); if (run + l >= s - 1e-6) { var f = (s - run) / (l || 1); if (f * l < 3) return i; if ((1 - f) * l < 3) return i + 1; P.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); r.n.splice(i + 1, 0, P.length - 1); return i + 1; } run += l; } return r.n.length - 1; };
    var made = 0; add.forEach(function (it) { var b = it[0], t = it[1], r = R[b.ri], i1 = cutAt(r, b.s1), i0 = cutAt(r, b.s0); i1 = cutAt(r, b.s1); if (i1 - i0 < 1) return;
      var mk = function (n, tun) { var o = {}; for (var k in r) o[k] = r[k]; o.n = n; if (tun) { o.tn = 1; o.tw = t; o.vt = 1; } return o; };
      var parts = []; if (i0 > 0) parts.push(mk(r.n.slice(0, i0 + 1), 0)); parts.push(mk(r.n.slice(i0, i1 + 1), 1)); if (i1 < r.n.length - 1) parts.push(mk(r.n.slice(i1), 0));
      parts.forEach(function (p, k) { p.c0 = k === 0 ? r.c0 : 0; p.c1 = k === parts.length - 1 ? r.c1 : 0; }); R[b.ri] = parts[0]; for (var k = 1; k < parts.length; k++) R.push(parts[k]); made++; });
    RR.tunnelsAdded = made; })();
  var adj = {}; D.roads.forEach(function (r, ri) { for (var i = 0; i < r.n.length - 1; i++) { var a = r.n[i], b = r.n[i + 1]; if (a === b) continue; (adj[a] = adj[a] || []).push({ to: b, r: ri, fw: 1 }); (adj[b] = adj[b] || []).push({ to: a, r: ri, fw: 0 }); } });
  var sigSet = new Set(D.sig);
  var key = function (n) { var e = adj[n]; if (!e || e.length !== 2) return true; var r0 = D.roads[e[0].r], r1 = D.roads[e[1].r]; return r0.k !== r1.k || r0.l !== r1.l || r0.o !== r1.o || (r0.o && e[0].fw === e[1].fw) || !r0.br !== !r1.br || !r0.tn !== !r1.tn || sigSet.has(n); };   /* a bridge or a tunnel is its own segment, though it goes on as the same road (한빛시's bridges ran on from their avenues and were drawn as the avenue, on the water) */
  // chains between key nodes: a segment keeps the attributes of its first way, and runs the way that way's traffic goes
  var segs = [], seen = new Set();
  Object.keys(adj).forEach(function (k) { var n = +k; if (!key(n)) return; adj[n].forEach(function (e0) { var id = n + '>' + e0.to + '@' + e0.r; if (seen.has(id)) return;
    var nodes = [n], cur = n, e = e0; while (true) { seen.add(cur + '>' + e.to + '@' + e.r); seen.add(e.to + '>' + cur + '@' + e.r); nodes.push(e.to); var nx = e.to; if (key(nx)) break; var nxt = adj[nx].filter(function (q) { return q.to !== cur; })[0]; if (!nxt) break; cur = nx; e = nxt; if (nodes.length > 4000) break; }
    var r = D.roads[e0.r], back = r.o && !e0.fw; if (back) nodes.reverse(); segs.push({ n: nodes, r: r, a: nodes[0], b: nodes[nodes.length - 1], pts: nodes.map(function (q) { return P[q]; }) }); }); });
  for (var _f0 = 0, _a0 = segs, _a0n = _a0.length; _f0 < _a0n; _f0++) { if (late()) yield; (function (s) { s.len = cumOf(s.pts).pop(); s.lw = LW; })(_a0[_f0], _f0); }
  /* elevated roads (고가도로, 고가차도, the decks of an interchange): OSM marks a road carried over another as bridge=yes
     with a layer (1, 2, ... - 광안대로's upper deck is layer 2 over its lower deck's 1). Such a road is raised where it
     crosses something below it - another road or a railway on a lower layer - and so is every piece of the same deck
     joined to it, and a bridge of over 150 m (a viaduct over a valley, a river's bridge). A stream's short bridge, which
     crosses nothing, stays at street level as before. Each layer is 6.5 m up: a road's clearance under a structure is
     4.5 m (도로의 구조·시설 기준에 관한 규칙 제18조, 차도의 시설한계), and the deck about 1.5-2 m deep. The road climbs to it
     at 7 percent, a ramp's steepest (같은 규칙 제24조: 연결로 최대 종단경사 5-8%), starting from the junction where it
     leaves the street; a road joining the deck up there climbs with it */
  /* the lie of the land (region.js D.ter: heights above sea level every 50 m, from the Copernicus DEM - tools/korea_dem.py),
     read between its points; beyond the region, its edge carried on */
  var TER = D.ter || null;
  function TH(x, y) { if (!TER) return 0; var st = TER.st, n = TER.n, z = TER.z, fx = Math.max(0, Math.min(n - 1.0001, x / st)), fy = Math.max(0, Math.min(n - 1.0001, y / st)), i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * n + i;
    return tx + ty <= 1 ? z[k] + (z[k + 1] - z[k]) * tx + (z[k + n] - z[k]) * ty : z[k + n + 1] + (z[k + n] - z[k + n + 1]) * (1 - tx) + (z[k + 1] - z[k + n + 1]) * (1 - ty); }   /* flat on each half of a 50 m cell (cut corner to corner), so whatever is drawn on the land, cut along the same lines, lies exactly on it */
  RR.TH = TH;
  /* each road node's height from the land under it: on the street, the land's (a road drawn on the ground follows the
     land at every point, as the ground does, so the two never part); on a bridge, a straight run from one end of the bridge to
     the other - its abutments, where the bridge meets the road on the ground - however deep the valley or the river under
     it (each node of a bridge takes its ends' heights weighted by how near each is along the bridge: between two ends, the
     straight line) */
  /* the bridges' structure by kind (bw.kind: tools/korea_bridges.py KINDS): the span between piers and the girders'
     depth. Spans as such bridges are usually built: a slab or a rigid frame (라멘) under about 20 m, PSC I girders 25-35 m
     (koreascience JAKO201721241152565, JAKO200930265651736), steel and PSC box girders 50 m and more; girders about a
     span/18 deep, slabs about span/25. Steel ones painted (a grey-blue), concrete ones the concrete's grey */
  var BK = [[30, 0], [15, 0], [30, 0], [12, 0], [50, 1], [35, 1], [60, 0], [15, 0], [20, 0], [35, 1], [18, 0], [30, 0], [35, 1], [40, 1], [60, 1], [22, 0], [60, 0], [50, 1], [60, 1]];
  var bkSpan = function (bw) { return bw ? BK[bw.kind || 0][0] : 0; }, bkDepth = function (bw) { var sp = bkSpan(bw), k = bw.kind; return Math.max(.6, Math.min(3.5, k === 3 || k === 8 || k === 10 || k === 15 || k === 1 ? sp / 25 : sp / 18)); }, bkSteel = function (bw) { return bw && BK[bw.kind || 0][1]; };
  var bwWide = function (bw, r) { return bw && bw.w && (!r.o || bw.sep || bw.dir) ? bw.w / 2 : 0; };   /* a bridge's own half width: its deck for this road alone (a road both ways, or one of two separate decks) */
  /* a viaduct's deck over the land, from 국토교통부's table: '교량높이' is defined as from the lowest underside of the span
     to the top of the deck (data.go.kr 15081953's column notes), and the agencies fill it in two ways - the deck's height
     over the ground or water (한강's bridges 18-20 m, 내부순환로's 홍제천고가교 22 m) or only the structure's own depth
     (고가차도 2-5 m). A value from 7.5 m up is taken as the deck's height; a smaller one, as the girders' depth over the
     height the road under it is signed for (하부통과제한높이; none given, the 4.7 m a 고가차도 is built for: 도로의 구조·시설
     기준에 관한 규칙 제18조 4.5 m plus room for resurfacing) */
  function deckH(bw) { if (!bw) return 0; var h = bw.h || 0; if (h >= 7.5) return Math.min(h, 40); var dep = h >= 1 && h <= 4 ? h : bkDepth(bw), cl = bw.cl >= 3 ? bw.cl : 4.7; return cl + dep; }
  var CAPW = {};   /* a bridge's deck over the water: no higher than its real height (the clearances raise it only over the land) */
  var BASE = {}, BRI = {};   /* BRI: nodes inside a bridge (off the land) */
  var TNI = {};   /* TNI: nodes inside a tunnel */
  /* td: a real tunnel - through a hill, or an underpass (지하차도). The data's tunnel flag also covers a way through a
     building (tunnel=building_passage) and a roofed-over lane (covered=yes): short, and on the level, they stay on the
     ground. A tunnel is one named as one (…터널, …지하차도, …굴), or any but a service road at least 60 m long */
  D.roads.forEach(function (r) { if (!r.tn) return; var L = 0; for (var i = 0; i < r.n.length - 1; i++) if (P[r.n[i]] && P[r.n[i + 1]]) L += len2(P[r.n[i]], P[r.n[i + 1]]);
    r.td = r.tw || /터널|지하차도|지하보차도|굴$|tunnel|underpass/i.test(r.nm || '') || (r.k !== 'service' && L >= 60) ? 1 : 0; });
  /* each tunnel road matched to its entry in 국토교통부's table of road tunnels (D.tunnels, region.js): the one whose
     portal-to-portal line the road keeps nearest to (within 35 m and a quarter of its length - a long tunnel curves away from
     that line), running the same way, and not much shorter or longer. It gives the tunnel its real width, footways
     and height (tw), and its name; a road matched is a tunnel whatever its length */
  function matchRecs(TR, isIt, key, minL, tol0) { if (!TR.length) return;
    var dSeg = function (p, a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); };
    D.roads.forEach(function (r) { if (!isIt(r)) return; var pts = r.n.map(function (n) { return P[n]; }).filter(Boolean); if (pts.length < 2) return; var L = 0; for (var i = 0; i < pts.length - 1; i++) L += len2(pts[i], pts[i + 1]);
      var A = pts[0], B = pts[pts.length - 1], ux = B[0] - A[0], uy = B[1] - A[1], ul = Math.hypot(ux, uy) || 1, best = null, bs = 1e9;
      TR.forEach(function (t) { var sc = recScore(t, r, pts, L, tol0, minL(r, t)); if (sc == null) return;
        if (sc < bs) { bs = sc; best = t; } });
      if (best && !r.vt && !r.vb) r[key] = best; });   /* (a road cut into a tunnel above keeps the entry it was cut for) */
    /* a pair of bores both nearest the same entry (the table gives some pairs one point each): the other bore's entry to one of them */
    var base = function (n) { return n.replace(/\(.*?\)\s*$/, '').trim(); }, byT = new Map();
    D.roads.forEach(function (r) { if (r[key]) { if (!byT.has(r[key])) byT.set(r[key], []); byT.get(r[key]).push(r); } });
    var usedT = new Set(byT.keys()); byT.forEach(function (rs, t) { var ws = rs.filter(function (r) { return r.o; }); if (ws.length < 2) return; var twin = TR.filter(function (u) { return u !== t && !usedT.has(u) && base(u.nm) === base(t.nm); })[0]; if (!twin) return; usedT.add(twin);
      var d0 = ws[0].n, ux = P[d0[d0.length - 1]][0] - P[d0[0]][0], uy = P[d0[d0.length - 1]][1] - P[d0[0]][1]; ws.forEach(function (r) { var dn = r.n, vx = P[dn[dn.length - 1]][0] - P[dn[0]][0], vy = P[dn[dn.length - 1]][1] - P[dn[0]][1]; if (ux * vx + uy * vy < 0) r[key] = twin; }); });   /* the bore running the other way */ }
  matchRecs(D.tunnels || [], function (r) { return r.tn; }, 'tw', function (r, t) { return r.k === 'service' ? Math.min(40, .3 * t.len) : 15; }, 35);
  /* a tunnel whose entry is placed away from it (수리터널: the table's point is at 산본IC, 900 m off its east portal):
     a tunnel road no entry took, whole in the region, that is as long as an entry no road took (within 5%) and within
     the entry's length (at least 1 km) of it - the nearest in length first, so a pair of bores each gets its own */
  (function () { var TR = D.tunnels || []; if (!TR.length) return; var taken = new Set(); D.roads.forEach(function (r) { if (r.tw) taken.add(r.tw); });
    var cand = []; D.roads.forEach(function (r) { if (!r.tn || r.tw) return; var cut = r.c0 || r.c1;   /* (one going on out of the region: no longer than the entry) */ var pts = r.n.map(function (n) { return P[n]; }); if (pts.some(function (p) { return !p; })) return; var L = 0; for (var i = 0; i < pts.length - 1; i++) L += len2(pts[i], pts[i + 1]); if (L < 100) return;
      TR.forEach(function (t) { if (taken.has(t)) return; var d = 1e9; for (var i = 0; i < pts.length - 1; i++) d = Math.min(d, dSegG(t.a, pts[i], pts[i + 1]), dSegG(t.b, pts[i], pts[i + 1]));
        if (!cut && Math.abs(L - t.len) <= Math.max(20, .3 * t.len) && d <= 60) { cand.push([100 + Math.abs(L - t.len) + d, r, t]); return; }   /* (or right by it, not quite as long: the map's tunnel taken a little longer or shorter - 해인사터널 288 m for 320) */
        if (cut ? L > t.len + Math.max(15, .05 * t.len) || L < .3 * t.len : Math.abs(L - t.len) > Math.max(15, .05 * t.len)) return; if (d > Math.max(1000, t.len)) return; cand.push([(cut ? 50 : Math.abs(L - t.len)) + d / 100, r, t]); }); });
    cand.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (c) { if (c[1].tw || taken.has(c[2])) return; c[1].tw = c[2]; taken.add(c[2]); }); })();
  D.roads.forEach(function (r) { if (r.tw) r.td = 1; });
  RR.tunnelsMatched = D.roads.filter(function (r) { return r.tw; }).map(function (r) { return r.tw.nm; });
  /* each bridge road likewise to its entry in 국토교통부's table of road bridges (D.bridges): its real width, footways,
     height, its kind of structure (girders, a box girder, an arch, cable-stayed, a suspension bridge ...) and its name */
  matchRecs(D.bridges || [], function (r) { return r.br && !r.tn; }, 'bw', function () { return 4; }, 20);
  /* and an entry no bridge road took (one road may carry several of the table's bridges one after another): to the
     bridge road it lies along best, each of that road's pieces then the entry nearest it */
  (function () { var TR = D.bridges || []; if (!TR.length) return; var taken = new Set(); D.roads.forEach(function (r) { if (r.bw) taken.add(r.bw); }); var BR = D.roads.filter(function (r) { return r.br && !r.tn; }).map(function (r) { var pts = r.n.map(function (n) { return P[n]; }).filter(Boolean), L = 0; for (var i = 0; i < pts.length - 1; i++) L += len2(pts[i], pts[i + 1]); var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; }); return { r: r, pts: pts, L: L, bb: [Math.min.apply(null, xs) - 80, Math.min.apply(null, ys) - 80, Math.max.apply(null, xs) + 80, Math.max.apply(null, ys) + 80] }; });
    TR.forEach(function (t) { if (taken.has(t)) return; var best = null, bs = 1e9; BR.forEach(function (I) { if (I.pts.length < 2 || Math.max(t.a[0], t.b[0]) < I.bb[0] || Math.min(t.a[0], t.b[0]) > I.bb[2] || Math.max(t.a[1], t.b[1]) < I.bb[1] || Math.min(t.a[1], t.b[1]) > I.bb[3]) return; var sc = recScore(t, I.r, I.pts, I.L, 20, 4); if (sc != null && sc < bs) { bs = sc; best = I.r; } });
      if (best) { if (!best.bw) best.bw = t; else (best.bws = best.bws || []).push(t); taken.add(t); } });
    /* a long viaduct the map bends far off its two ends' straight line (내부순환로 round 정릉천: 600-700 m off it), in
       pieces: the bridge road nearest its middle running its way, and the bridge roads joined on to it end to end, up to
       the viaduct's length */
    var endsOf = {}; BR.forEach(function (I) { var r = I.r; [r.n[0], r.n[r.n.length - 1]].forEach(function (n) { (endsOf[n] = endsOf[n] || []).push(I); }); });
    var takenNV = new Set(); D.roads.forEach(function (r) { if (r.bw && !r.vb) takenNV.add(r.bw); (r.bws || []).forEach(function (u) { takenNV.add(u); }); });   /* (taken by a road of the map's own bridges: one only cut out of a plain road above may still have its bridge road beside it) */
    TR.forEach(function (t) { if (takenNV.has(t) || t.len < 200) return; var tl = len2(t.a, t.b), one = tl < .3 * t.len, m = [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2], ux = one ? 0 : (t.b[0] - t.a[0]) / tl, uy = one ? 0 : (t.b[1] - t.a[1]) / tl, reach = Math.max(60, .45 * t.len), seed = null, sd = 1e9;
      BR.forEach(function (I) { if (I.pts.length < 2 || I.r.bw || I.L < Math.min(100, .2 * t.len) || /service|_link/.test(I.r.k)) return; var A = I.pts[0], B = I.pts[I.pts.length - 1], l = len2(A, B) || 1; if (!one && Math.abs(((B[0] - A[0]) * ux + (B[1] - A[1]) * uy) / l) < .5) return; var d = 1e9; for (var i = 0; i < I.pts.length - 1; i++) d = Math.min(d, dSegG(m, I.pts[i], I.pts[i + 1])); if (d <= reach && d < sd) { sd = d; seed = I; } });
      if (!seed) return; var got = [seed], seen = new Set([seed]), tot = seed.L, Q = [seed]; while (Q.length && tot < 1.2 * t.len) { var I = Q.shift(); [I.r.n[0], I.r.n[I.r.n.length - 1]].forEach(function (n) { (endsOf[n] || []).forEach(function (J) { if (seen.has(J) || J.r.bw || tot >= 1.2 * t.len) return; seen.add(J); if (J.r.o !== seed.r.o) return; got.push(J); tot += J.L; Q.push(J); }); }); }
      if (tot < Math.min(.3 * t.len, 250)) return;
      BR.forEach(function (J) { if (seen.has(J) || J.r.bw || !J.r.o || J.r.k !== seed.r.k || J.pts.length < 2) return; var mJ = J.pts[J.pts.length >> 1]; if (got.some(function (I) { for (var i = 0; i < I.pts.length - 1; i++) if (dSegG(mJ, I.pts[i], I.pts[i + 1]) <= 40) return true; return false; })) got.push(J); });   /* (the other way's deck beside it) */
      got.forEach(function (I) { I.r.bw = t; }); taken.add(t); takenNV.add(t); }); })();
  RR.bridgesMatched = D.roads.filter(function (r) { return r.bw; }).length; RR.recScore = recScore;
  (function () { var R = D.roads; Object.keys(adj).forEach(function (k) { BASE[k] = TH(P[k][0], P[k][1]); });
    var run = function (isIt) { var onX = {}, inner = {}; R.forEach(function (r) { if (isIt(r)) r.n.forEach(function (n) { onX[n] = 1; }); });
      Object.keys(adj).forEach(function (k) { if (onX[k] && adj[k].every(function (e) { return isIt(R[e.r]); }) && adj[k].length > 1) inner[k] = 1; });
      var cutEnd = {}; R.forEach(function (r) { if (!isIt(r)) return; if (r.c0) cutEnd[r.n[0]] = 1; if (r.c1) cutEnd[r.n[r.n.length - 1]] = 1; });
      var edgeN = function (k) { return adj[k].length === 1 && cutEnd[k]; };   /* a road cut off by the region's edge: not one of its real ends (the land there is no portal's - over a tunnel, the hill on top of it) */
      var cutOff = {}; Object.keys(adj).forEach(function (k) { if (onX[k] && !inner[k] && edgeN(k)) cutOff[k] = 1; }); Object.keys(cutOff).forEach(function (k) { inner[k] = 1; });   /* (taking its height from the real end, as a node inside does) */
      var W1 = {}, H1 = {}; Object.keys(adj).forEach(function (k) { if (!onX[k] || inner[k]) return; var e0 = +k, d = {}, q = [[0, e0]]; d[e0] = 0;
        while (q.length) { q.sort(function (a, b) { return a[0] - b[0]; }); var it2 = q.shift(), n = it2[1]; if (it2[0] > d[n]) continue; (adj[n] || []).forEach(function (e) { if (!isIt(R[e.r]) || !(n === e0 || inner[n])) return; var d2 = d[n] + len2(P[n], P[e.to]); if (d[e.to] == null || d2 < d[e.to]) { d[e.to] = d2; if (inner[e.to]) q.push([d2, e.to]); } }); }
        Object.keys(d).forEach(function (n) { if (!inner[n]) return; var w = 1 / Math.max(.5, d[n]); W1[n] = (W1[n] || 0) + w; H1[n] = (H1[n] || 0) + w * BASE[e0]; }); });
      Object.keys(inner).forEach(function (n) { if (W1[n]) BASE[n] = H1[n] / W1[n]; }); return inner; };
    BRI = run(function (r) { return r.br && !r.tn; });
    TNI = run(function (r) { return !!r.td; });   /* a tunnel: likewise a straight run from portal to portal (under a mountain, its own line through it) */
    /* a bridge on land with no dip under it (a short one over a culvert or a subway - 난계로's, or one the table gave a
       road with no stream in the land's heights): its straight line would leave the land standing up through it in the
       middle, so where the land is not below that line it keeps to the land, as the road on either side does */
    Object.keys(BRI).forEach(function (n) { if (TNI[n] || !P[n]) return; var g = TH(P[n][0], P[n][1]); if (g >= BASE[n] - .3) { BASE[n] = g; delete BRI[n]; } });
    Object.keys(TNI).forEach(function (n) { BRI[n] = 1; });
  })();
  /* a bridge over a river or the sea at its real height (국토교통부's table, bw.h: its deck that far over the water): the
     deck climbs from each abutment at 4% (도로의 구조·시설 기준에 관한 규칙 제31조: 설계속도 80 km/h의 최대 종단경사 4%)
     until it is that high, and stays so across the water; the water stands as real.js draws it (sunk below the land by
     its depth: a big river 7 m, a smaller 4 m, the sea 3 m, its surface 1.2 m up from that) */
  (function () { var WS = []; (D.water || []).forEach(function (w) { var per = 0; for (var i = 0; i < w.length; i++) per += len2(w[i], w[(i + 1) % w.length]); if (per < 300 && !w.sea) return; var A = Math.abs(ringArea(w)), wid = 2 * A / per; if (wid < 30) return; var xs = w.map(function (q) { return q[0]; }), ys = w.map(function (q) { return q[1]; }); WS.push({ r: w, deep: w.sea ? 3 : wid > 150 ? 7 : 4, bb: [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)] }); });
    if (!WS.length) return; var wAt = function (x, y) { for (var i = 0; i < WS.length; i++) { var b = WS[i].bb; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inPoly(x, y, WS[i].r)) return WS[i]; } return null; };
    var R = D.roads, tB = new Map(); R.forEach(function (r) { if (!r.bw || !(r.bw.h > 0) || r.tn) return; r.n.forEach(function (n) { if (!BRI[n]) return; var p = P[n], w = wAt(p[0], p[1]); if (!w) return; var wz = TH(p[0], p[1]) - w.deep + 1.2; tB.set(r.bw, Math.min(tB.has(r.bw) ? tB.get(r.bw) : 1e9, wz)); }); });   /* each bridge's water: its lowest surface under it */
    if (!tB.size) return; var cap = {}, H = [], push = function (v, n) { H.push([v, n]); }, isB = function (r) { return r.br && !r.tn; };
    Object.keys(adj).forEach(function (k) { if (BRI[k]) return; if (adj[k].some(function (e) { return isB(R[e.r]) && BRI[e.to]; })) { cap[k] = BASE[k]; push(BASE[k], +k); } });   /* the abutments */
    while (H.length) { var bi = 0; for (var i = 1; i < H.length; i++) if (H[i][0] < H[bi][0]) bi = i; var it = H[bi]; H[bi] = H[H.length - 1]; H.pop(); var v = it[0], n = it[1]; if (v > cap[n]) continue; (adj[n] || []).forEach(function (e) { if (!isB(R[e.r]) || !BRI[e.to]) return; var v2 = v + .04 * len2(P[n], P[e.to]); if (cap[e.to] == null || v2 < cap[e.to]) { cap[e.to] = v2; push(v2, e.to); } }); }
    var nUp = 0, up2 = []; R.forEach(function (r) { if (!tB.has(r.bw)) return; var T = tB.get(r.bw) + Math.min(r.bw.h, 90); r.bwW = 1; r.n.forEach(function (n) { if (BRI[n] && P[n] && wAt(P[n][0], P[n][1])) CAPW[n] = Math.min(CAPW[n] == null ? 1e9 : CAPW[n], T); if (!BRI[n] || TNI[n] || cap[n] == null) return; var z = Math.min(T, cap[n]); if (z > BASE[n] + .05) { BASE[n] = z; nUp++; up2.push(+n); } }); });
    /* a ramp off the raised deck (its own bridge road, not in the table): down from the deck at 5% until it meets its own line */
    var Q = up2.slice(); while (Q.length) { var n = Q.pop(); (adj[n] || []).forEach(function (e) { if (!isB(R[e.r]) || !BRI[e.to] || TNI[e.to]) return; var v2 = BASE[n] - .05 * len2(P[n], P[e.to]); if (v2 > BASE[e.to] + .05) { BASE[e.to] = v2; Q.push(e.to); } }); }
    RR.bridgesRaised = nUp; })();
  var NH = {}, LVH = 6.5, GRD = .07, RAILN = [];   /* RAILN: [x, y, height] where a railway viaduct must pass over a raised road (drawn with the railways, below) */
  (function () { var R = D.roads, cand = R.map(function (r) { return !r.tn && (!!r.br || (r.ly || 0) > 0); }), lvl = function (ri) { return cand[ri] ? Math.max(1, R[ri].ly || 0) : 0; };
    var G = {}, CS = 40, put = function (a, b, tag) { for (var gx = Math.floor(Math.min(a[0], b[0]) / CS); gx <= Math.floor(Math.max(a[0], b[0]) / CS); gx++) for (var gy = Math.floor(Math.min(a[1], b[1]) / CS); gy <= Math.floor(Math.max(a[1], b[1]) / CS); gy++) (G[gx + ',' + gy] = G[gx + ',' + gy] || []).push([a, b, tag]); };
    R.forEach(function (r, ri) { if (r.tn) return; for (var i = 0; i < r.n.length - 1; i++) put(P[r.n[i]], P[r.n[i + 1]], { ri: ri, a: r.n[i], b: r.n[i + 1] }); });
    (D.rails || []).forEach(function (r) { for (var i = 0; i < r.p.length - 1; i++) put(r.p[i], r.p[i + 1], { rail: 1, br: !!r.br }); });
    var X = function (p, q, a, b) { var d1x = q[0] - p[0], d1y = q[1] - p[1], d2x = b[0] - a[0], d2y = b[1] - a[1], den = d1x * d2y - d1y * d2x; if (Math.abs(den) < 1e-9) return false; var t = ((a[0] - p[0]) * d2y - (a[1] - p[1]) * d2x) / den, u = ((a[0] - p[0]) * d1y - (a[1] - p[1]) * d1x) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1; };   /* (the bridge's own node may stand right over the road below, or the road's node right under the bridge) */
    var acc = R.map(function () { return false; }), CLR0 = 5.9, clearW = {};
    R.forEach(function (r, ri) { if (!cand[ri]) return; var L = 0, me = lvl(ri);
      for (var i = 0; i < r.n.length - 1 && !acc[ri]; i++) { var p = P[r.n[i]], q = P[r.n[i + 1]]; L += len2(p, q); var seen2 = new Set();
        for (var gx = Math.floor(Math.min(p[0], q[0]) / CS); gx <= Math.floor(Math.max(p[0], q[0]) / CS) && !acc[ri]; gx++) for (var gy = Math.floor(Math.min(p[1], q[1]) / CS); gy <= Math.floor(Math.max(p[1], q[1]) / CS) && !acc[ri]; gy++) (G[gx + ',' + gy] || []).forEach(function (e) { if (acc[ri] || seen2.has(e)) return; seen2.add(e); var t = e[2];
          if (t.rail ? !t.br : (t.ri !== ri && lvl(t.ri) < me && t.a !== r.n[i] && t.a !== r.n[i + 1] && t.b !== r.n[i] && t.b !== r.n[i + 1])) { if (X(p, q, e[0], e[1])) acc[ri] = true; } }); }
      if (L > 150) acc[ri] = true;
      /* a bridge whose straight run from end to end already clears the land under it by the headroom (over a valley, a
         river, a dip) is not raised further: its own ends set its height */
      if (acc[ri] && TER) { var lo = 1e9; for (var i2 = 0; i2 < r.n.length - 1; i2++) for (var t3 = .25; t3 < 1; t3 += .25) { var pa = P[r.n[i2]], pb = P[r.n[i2 + 1]], hx2 = (BASE[r.n[i2]] || 0) * (1 - t3) + (BASE[r.n[i2 + 1]] || 0) * t3; lo = Math.min(lo, hx2 - TH(pa[0] + (pb[0] - pa[0]) * t3, pa[1] + (pb[1] - pa[1]) * t3)); } if (lo >= CLR0) { acc[ri] = false; clearW[ri] = 1; } } });
    /* a viaduct the table gives a real height for (from 7.5 m: 내부순환로's 정릉천고가도로 over the stream, 21 m) stands up
       there whether or not a road passes under it */
    R.forEach(function (r, ri) { if (cand[ri] && !acc[ri] && r.bw && !r.bwW && r.bw.h >= 7.5) { acc[ri] = true; clearW[ri] = 0; } });
    /* the rest of a deck: candidates joined to a raised one, end to end */
    var wOf = {}; R.forEach(function (r, ri) { if (cand[ri]) r.n.forEach(function (n) { (wOf[n] = wOf[n] || []).push(ri); }); });
    var st = []; acc.forEach(function (v, ri) { if (v) st.push(ri); }); while (st.length) { var ri = st.pop(); R[ri].n.forEach(function (n) { (wOf[n] || []).forEach(function (rj) { if (!acc[rj] && !clearW[rj]) { acc[rj] = true; st.push(rj); } }); }); }
    /* where a ramp must be back on the street: a junction of streets (three ways that are not raised, or two where a raised
       one joins them - a slip road landing on a street), or a street's signal */
    var tgt = {}, nA = 0, anc = {}; R.forEach(function (r, ri) { if (acc[ri]) { nA++; var hR = r.bw && !r.bwW ? deckH(r.bw) : 0; r.n.forEach(function (n) { var t0 = Math.max(LVH * lvl(ri), lvl(ri) > 1 ? hR : Math.min(hR, 25)) - Math.max(0, (BASE[n] || 0) - TH(P[n][0], P[n][1])); tgt[n] = Math.max(tgt[n] || 0, t0, 0); }); } });   /* (less what its own line already stands over the land: a bridge already up over the water) */   /* (a viaduct the table gives a height for: that high over the land, 국토교통부 교량높이) */
    RR.elevWays = nA; if (!nA) return;
    Object.keys(adj).forEach(function (k) { var ng = 0, na = 0, ns = 0; adj[k].forEach(function (e) { if (acc[e.r]) na++; else if (R[e.r].k !== 'service') ng++; else ns++; }); if (ng >= 3 || (ng >= 2 && (na >= 1 || ns >= 1)) || (ng >= 1 && sigSet.has(+k))) anc[k] = 1; });   /* (and where a service way joins a street: a car park's ramp is down by then - it lifted 난계로 with it) */
    /* a small heap for the two searches over the road graph */
    var heap = function () { var h = []; return { push: function (v, n) { h.push([v, n]); var i = h.length - 1; while (i) { var j = (i - 1) >> 1; if (h[j][0] >= h[i][0]) break; var t = h[i]; h[i] = h[j]; h[j] = t; i = j; } },
      pop: function () { var top = h[0], last = h.pop(); if (h.length) { h[0] = last; var i = 0; for (;;) { var l = 2 * i + 1, r2 = l + 1, m = i; if (l < h.length && h[l][0] > h[m][0]) m = l; if (r2 < h.length && h[r2][0] > h[m][0]) m = r2; if (m === i) break; var t = h[i]; h[i] = h[m]; h[m] = t; i = m; } } return top; }, get n() { return h.length; } }; };
    /* how high each node may be: the deck's height less the climb back to it, spreading out from the deck but not past a junction of streets */
    var up = {}, H1 = heap(); Object.keys(tgt).forEach(function (k) { up[k] = tgt[k]; H1.push(tgt[k], +k); });
    while (H1.n) { var it = H1.pop(), v = it[0], n = it[1]; if (v < up[n] || anc[n]) continue; (adj[n] || []).forEach(function (e) { var v2 = v - GRD * len2(P[n], P[e.to]); if (v2 > 0 && v2 > (up[e.to] || 0)) { up[e.to] = v2; H1.push(v2, e.to); } }); }
    /* and how high it can be got to: the climb from the nearest junction of streets */
    var MAXD = 4 * LVH / GRD, dist = {}, H2 = heap(); Object.keys(anc).forEach(function (k) { if (up[k]) { dist[k] = 0; H2.push(0, +k); } });
    Object.keys(up).forEach(function (k) { if (!anc[k]) (adj[k] || []).forEach(function (e) { if (anc[e.to] && !(e.to in dist)) { dist[e.to] = 0; H2.push(0, e.to); } }); });
    while (H2.n) { var it2 = H2.pop(), d0 = -it2[0], n2 = it2[1]; if (d0 > dist[n2]) continue; (adj[n2] || []).forEach(function (e) { var d2 = d0 + len2(P[n2], P[e.to]); if (d2 < MAXD && (!(e.to in dist) || d2 < dist[e.to])) { dist[e.to] = d2; H2.push(-d2, e.to); } }); }
    Object.keys(up).forEach(function (k) { var h = Math.min(up[k], k in dist ? dist[k] * GRD : 1e9); if (h > .05) NH[k] = h; });
    /* and the clearance kept wherever a raised road passes over another: at least 5.9 m between them there (4.5 m of
       headroom - 같은 규칙 제18조 - under a deck 1.4 m deep). Where OSM's bridge begins too near a junction of streets
       for the 7 percent climb to give that (a short overpass whose approach is on fill, or a street below in a dip the
       game has no ground for), the climb is begun further back, as steep as 10 percent, raising that junction too if it
       must; the road below is kept where it is */
    var I2 = function (p, q, a, b) { var d1x = q[0] - p[0], d1y = q[1] - p[1], d2x = b[0] - a[0], d2y = b[1] - a[1], den = d1x * d2y - d1y * d2x; if (Math.abs(den) < 1e-9) return null; var t = ((a[0] - p[0]) * d2y - (a[1] - p[1]) * d2x) / den, u = ((a[0] - p[0]) * d1y - (a[1] - p[1]) * d1x) / den; return t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 ? [Math.max(0, Math.min(1, t)), Math.max(0, Math.min(1, u))] : null; };   /* a crossing at a node counts too */
    var nh = function (n) { return (BASE[n] || 0) + (NH[n] || 0); }, CLR = 5.9, GR2 = .1, raised = 0;   /* (heights above sea level: the land's and the structure's) */
    var railN = {}; for (var pass = 0; pass < 6; pass++) { var need = [], keep = {}; railN = {}; var upW = R.map(function (r, ri) { return !r.tn && (acc[ri] || clearW[ri] || r.n.some(function (n) { return (NH[n] || 0) > .3; })); });   /* (a bridge high over its valley still keeps clear of a road under its ends) */   /* every road off the ground now: decks and their ramps */
    R.forEach(function (r, ri) { if (!upW[ri]) return; for (var i = 0; i < r.n.length - 1; i++) { var a = r.n[i], b = r.n[i + 1], p = P[a], q = P[b], seen3 = new Set();
      for (var gx = Math.floor(Math.min(p[0], q[0]) / CS); gx <= Math.floor(Math.max(p[0], q[0]) / CS); gx++) for (var gy = Math.floor(Math.min(p[1], q[1]) / CS); gy <= Math.floor(Math.max(p[1], q[1]) / CS); gy++) (G[gx + ',' + gy] || []).forEach(function (e) { var t = e[2]; if (seen3.has(e)) return;
          if (t.rail) { seen3.add(e); var xr = I2(p, q, e[0], e[1]); if (!xr) return; var hr0 = nh(a) + (nh(b) - nh(a)) * xr[0], cR = [p[0] + (q[0] - p[0]) * xr[0], p[1] + (q[1] - p[1]) * xr[0]], hrl = (t.br ? 9 : .3) + TH(cR[0], cR[1]); if (!t.br && !cand[ri] && hr0 - TH(cR[0], cR[1]) < 1.5) return;   /* a ramp's foot over track on the ground: a level crossing */
            /* a railway: on the ground, the road goes over it; a viaduct (9 m) goes over a road of the first layer, under one higher */
            if (!t.br || (cand[ri] && lvl(ri) >= 2) || hr0 - TH(cR[0], cR[1]) >= 12) { if (hr0 - hrl < CLR) [a, b].forEach(function (n) { need.push([hrl + CLR + .05, n]); }); }
            else if (hrl - hr0 < CLR) railN[Math.round(cR[0]) + ',' + Math.round(cR[1])] = [cR[0], cR[1], hr0 + CLR + .1 - TH(cR[0], cR[1])];   /* (above the land there) */
            return; }
          if (t.ri === ri || (upW[t.ri] && t.ri < ri)) return; seen3.add(e); if (t.a === a || t.a === b || t.b === a || t.b === b) return;
        var x = I2(p, q, e[0], e[1]); if (!x) return; var h1 = nh(a) + (nh(b) - nh(a)) * x[0], h2 = nh(t.a) + (nh(t.b) - nh(t.a)) * x[1]; if (Math.abs(h1 - h2) >= CLR) return;
        /* which goes over: the higher layer (a ramp OSM gives no layer: as high as it already is); on one layer, the one already higher; a service road (a works track on the deck) never over a road */
        var gX = TH(p[0] + (q[0] - p[0]) * x[0], p[1] + (q[1] - p[1]) * x[0]), l1 = cand[ri] ? lvl(ri) : Math.round((h1 - gX) / LVH), l2 = cand[t.ri] ? lvl(t.ri) : Math.round((h2 - gX) / LVH),   /* (heights above the land there) */ s1 = r.k === 'service', s2 = R[t.ri].k === 'service', mine = s1 !== s2 && upW[t.ri] ? s2 : l1 !== l2 ? l1 > l2 : h1 >= h2;   /* (a service road's own bridge - a park's, a link between buildings - does go over a street) */
        if (!mine && !upW[t.ri]) return;   /* a street over a deck: not so (a layer read wrongly); left */
        var c = [p[0] + (q[0] - p[0]) * x[0], p[1] + (q[1] - p[1]) * x[0]], U = mine ? [a, b] : [t.a, t.b], L2 = mine ? [t.a, t.b] : [a, b], hl = mine ? h2 : h1;
        var lw = R[mine ? t.ri : ri].n, uw = R[mine ? ri : t.ri].n; lw.forEach(function (n) { if (uw.indexOf(n) < 0) keep[n] = 1; }); keep[L2[0]] = keep[L2[1]] = 1;   /* the road below stays down all along (not drawn up after the one raised over it) */ U.forEach(function (n) { need.push([hl + CLR + .05, n]); });   /* both ends of the piece over it at that height, the road falling away beyond at 10 percent */ }); } });
    if (!need.length) break; raised += need.length / 2;
    var H3 = heap(), up3 = {}; need.forEach(function (q) { if (!(up3[q[1]] >= q[0]))   /* (a node both over one road and under another goes up; the next round sees to the other) */ { up3[q[1]] = q[0]; H3.push(q[0], q[1]); } });
    while (H3.n) { var it3 = H3.pop(), v3 = it3[0], n3 = it3[1]; if (v3 < up3[n3]) continue; if (v3 > nh(n3)) NH[n3] = v3 - (BASE[n3] || 0); (adj[n3] || []).forEach(function (e) { if (keep[e.to]) return; var v4 = v3 - GR2 * len2(P[n3], P[e.to]); if (v4 > .05 && !(up3[e.to] >= v4)) { up3[e.to] = v4; H3.push(v4, e.to); } }); } }
    RR.elevRaised = raised; Object.keys(railN).forEach(function (k) { RAILN.push(railN[k]); });
    RR._elev = { anc: anc, up: up, dist: dist, acc: acc };   /* (for tests) */
  })();
  /* tunnels: a road in a tunnel keeps under the land with room over it - the clearance (4.8 m in a road tunnel) and its
     roof and some earth, 7 m in all below the land - where its straight run from portal to portal would come nearer the
     surface (an underpass, 지하차도, under a flat street; the ends of a tunnel through a low hill). Down to it the road
     falls at 7 percent at most from the junction of streets where it leaves them, as the raised roads climb (the
     approach in its cutting, U형 옹벽 구간, before the covered part) */
  (function () { var any = false; Object.keys(CAPW).forEach(function (n) { if (NH[n] > 0) { NH[n] = Math.min(NH[n], Math.max(0, CAPW[n] - BASE[n])); any = true; } }); if (!any) return;
    /* and where that leaves a step down from a deck held up over the bank (over a riverside road), the deck eases down at 6% */
    var Q = Object.keys(adj).filter(function (k) { return !CAPW[k] && adj[k].some(function (e) { return CAPW[e.to] != null; }); }).map(Number), zz = function (n) { return (BASE[n] != null ? BASE[n] : TH(P[n][0], P[n][1])) + (NH[n] || 0); };
    while (Q.length) { var n = Q.pop(); (adj[n] || []).forEach(function (e) { if (CAPW[e.to] == null) return; var need = zz(n) - .06 * len2(P[n], P[e.to]) - BASE[e.to]; if (need > (NH[e.to] || 0) + .05) { NH[e.to] = need; Q.push(e.to); } }); }
  })();
  var COVER = 7;
  (function () { var R = D.roads, want = {}, anc2 = {}; Object.keys(TNI).forEach(function (n) { var d = (BASE[n] || 0) - (TH(P[n][0], P[n][1]) - COVER); if (d > .05) want[n] = d; });
    /* a portal: where a tunnel leaves the open road. Under a hill the road goes in at the foot of its slope, on the land;
       under flat ground (a city's underpass, 지하차도) it must already be down a whole box's depth there - 4.5 m of
       headroom for cars (도로의 구조·시설 기준에 관한 규칙 제18조: 4.5 m 이상, 지하차도 시설기준 4.7 m) and the roof slab
       with a little earth over it, 6.5 m in all - so each portal is sunk by that, less however much the land over the
       tunnel's first 60 m rises above the portal (the hill already giving that cover) */
    var PORT = 6.5;
    R.forEach(function (r) { if (!r.td || r.n.length < 2) return; var PORTr = r.tw && r.tw.h ? r.tw.h + 1.3 : PORT; [0, 1].forEach(function (e) { var ns = e ? r.n.slice().reverse() : r.n, n0 = ns[0]; if (TNI[n0] || !P[n0]) return;
      var g0 = TH(P[n0][0], P[n0][1]), rise = 0, L = 0; for (var i = 0; i < ns.length - 1 && L < 60; i++) { var p = P[ns[i]], q = P[ns[i + 1]], l = len2(p, q); for (var t = 5; t <= l && L + t <= 60; t += 5) rise = Math.max(rise, TH(p[0] + (q[0] - p[0]) * t / l, p[1] + (q[1] - p[1]) * t / l) - g0); L += l; }
      var d = Math.max(0, PORTr - rise); if (d > .05) want[n0] = Math.max(want[n0] || 0, d); }); });
    if (!Object.keys(want).length) return;
    Object.keys(adj).forEach(function (k) { var ng = 0, nt = 0; adj[k].forEach(function (e) { if (R[e.r].td) nt++; else if (R[e.r].k !== 'service') ng++; }); if (!TNI[k] && (ng >= 3 || (ng >= 2 && nt >= 1) || (ng >= 1 && sigSet.has(+k)))) anc2[k] = 1; });
    var hp = function () { var h = []; return { push: function (v, n) { h.push([v, n]); h.sort(function (a, b) { return b[0] - a[0]; }); }, pop: function () { return h.shift(); }, get n() { return h.length; } }; };
    var down = {}, H1 = hp(); Object.keys(want).forEach(function (k) { down[k] = want[k]; H1.push(want[k], +k); });
    while (H1.n) { var it = H1.pop(), v = it[0], n = it[1]; if (v < down[n] || anc2[n]) continue; (adj[n] || []).forEach(function (e) { var v2 = v - GRD * len2(P[n], P[e.to]); if (v2 > .05 && v2 > (down[e.to] || 0)) { down[e.to] = v2; H1.push(v2, e.to); } }); }
    var dist = {}, H2 = hp(); Object.keys(anc2).forEach(function (k) { if (down[k] != null || (adj[k] || []).some(function (e) { return down[e.to] != null; })) { dist[k] = 0; H2.push(0, +k); } });
    while (H2.n) { var it2 = H2.pop(), d0 = -it2[0], n2 = it2[1]; if (d0 > dist[n2]) continue; (adj[n2] || []).forEach(function (e) { var d2 = d0 + len2(P[n2], P[e.to]); if (d2 < 400 && (dist[e.to] == null || d2 < dist[e.to])) { dist[e.to] = d2; H2.push(-d2, e.to); } }); }
    Object.keys(down).forEach(function (k) { var d = Math.min(down[k], dist[k] != null ? dist[k] * GRD : 1e9); if (d > .05) NH[k] = (NH[k] || 0) - d; });
    RR.tunnelNodes = Object.keys(down).length; })();
  var BRE = {}; D.roads.forEach(function (r) { if (!r.bw) return; var all = r.bws ? [r.bw].concat(r.bws) : null;
    for (var i = 0; i < r.n.length - 1; i++) { var o = r; if (all) { var a = P[r.n[i]], b = P[r.n[i + 1]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bt = r.bw, bd = 1e9; all.forEach(function (t) { var d = len2(t.a, t.b) < .3 * t.len ? Math.max(0, len2(m, t.a) - t.len / 2) : dSegG(m, t.a, t.b); if (d < bd) { bd = d; bt = t; } }); if (bt !== r.bw) o = { bw: bt, o: r.o, br: 1, n: r.n }; }   /* (this piece's own entry, where the road carries several) */
      BRE[Math.min(r.n[i], r.n[i + 1]) + ',' + Math.max(r.n[i], r.n[i + 1])] = o; } });
  var brRoadAt = function (s, x, y) { var bd = 1e18, bi = -1; for (var i = 0; i < s.pts.length - 1; i++) { var a = s.pts[i], b = s.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)), ex = a[0] + dx * t - x, ey = a[1] + dy * t - y; if (ex * ex + ey * ey < bd) { bd = ex * ex + ey * ey; bi = i; } } return bi < 0 ? null : BRE[Math.min(s.n[bi], s.n[bi + 1]) + ',' + Math.max(s.n[bi], s.n[bi + 1])] || null; };   /* the bridge road under a place on a stretch */
  var TNE = {}, tunPieceAt = function () { return null; }; D.roads.forEach(function (r) { if (r.td) for (var i = 0; i < r.n.length - 1; i++) TNE[Math.min(r.n[i], r.n[i + 1]) + ',' + Math.max(r.n[i], r.n[i + 1])] = r; });   /* (the tunnel's road, for its size and name) */
  /* the height of a road along it, from its nodes' (segments keep their nodes, in order, as their points) */
  for (var _fE = 0; _fE < segs.length; _fE++) { var sE = segs[_fE], hzE = sE.n.map(function (n) { return NH[n] || 0; }); sE.hz = hzE; sE.hmax = Math.max.apply(null, hzE); sE.hmin = Math.min.apply(null, hzE); sE.bz = sE.n.map(function (n) { return BASE[n] != null ? BASE[n] : TH(P[n][0], P[n][1]); }); sE.gn = sE.n.map(function (n) { return !BRI[n]; }); sE.tp = sE.n.slice(1).map(function (n, i) { return TNE[Math.min(n, sE.n[i]) + ',' + Math.max(n, sE.n[i])] || null; }); sE.tun = sE.tp.some(Boolean); }   /* tp: the pieces in a tunnel - a straight line from portal to portal, whatever the land over it does */   /* hz: how far up from the land the road is carried (a deck); bz: the land's height for the road there */
  /* 남산: the roads up to N서울타워 - 남산공원길 and the 남측 and 북측 순환로, and the service roads round the tower - are
     closed to ordinary cars (서울시 남산 순환로 일반차량 통행제한: only the circular buses and vehicles with a permit go up;
     the 북측순환로 is for walkers). In the taxi mode a barrier stands across each of them where it leaves the open roads,
     no car goes past it, and a passenger bound for the tower is let off at the barrier; in the drive mode the barriers are
     up and the way is open */
  var NSX = 19747 - (D.region ? D.region.X0 : 0), NSY = 16612 - (D.region ? D.region.Y0 : 0); RR.namsan = [NSX, NSY];
  D.roads.forEach(function (r) { if (/^남산(공원길|남측순환로|북측순환로)$/.test(r.nm || '') || (r.k === 'service' && r.n.some(function (n) { return P[n] && len2(P[n], [NSX, NSY]) < 300; }))) r.ban = 1; });
  /* a point's height on a road: its nearest place along the road's line (a 10 m grid of the line's pieces kept on the road) */
  /* a point's height on a road above sea level (rel: only how far up it is carried above its land) */
  function hSeg(s, x, y, rel) { if (rel && !(s.hmax > 0) && !(s.hmin < 0) && !s.tun) return 0; var P2 = s.pts, H = s.hz, Bz = s.bz || H;
    if (!s._hg) { s._hg = {}; for (var i = 0; i < P2.length - 1; i++) { var a = P2[i], b = P2[i + 1]; for (var gx = Math.floor(Math.min(a[0], b[0]) / 10); gx <= Math.floor(Math.max(a[0], b[0]) / 10); gx++) for (var gy = Math.floor(Math.min(a[1], b[1]) / 10); gy <= Math.floor(Math.max(a[1], b[1]) / 10); gy++) (s._hg[gx + ',' + gy] = s._hg[gx + ',' + gy] || []).push(i); } }
    var bd = 1e18, bh = 0, tryI = function (i) { var a = P2[i], b = P2[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)), ex = a[0] + dx * t - x, ey = a[1] + dy * t - y, d = ex * ex + ey * ey; if (d < bd) { bd = d; var tpI = s.tp && s.tp[i]; bh = H[i] + (H[i + 1] - H[i]) * t + (rel ? (tpI ? Bz[i] + (Bz[i + 1] - Bz[i]) * t - TH(x, y) : 0) : s.gn && s.gn[i] && s.gn[i + 1] && !tpI ? TH(x, y) : Bz[i] + (Bz[i + 1] - Bz[i]) * t); } };   /* on the ground the land itself; on a bridge its straight run */
    var cx = Math.floor(x / 10), cy = Math.floor(y / 10); for (var r = 1; r <= 3 && bd > 1e17; r++) for (var i2 = -r; i2 <= r; i2++) for (var j2 = -r; j2 <= r; j2++) (s._hg[(cx + i2) + ',' + (cy + j2)] || []).forEach(tryI);
    if (bd > 1e17) for (var k = 0; k < P2.length - 1; k++) tryI(k); return bh; }
  /* the parts of a road's line on the ground (under 0.4 m up) */
  function lowParts(s) { var d = dense(s.pts, 2), out = [], cur = []; d.forEach(function (p) { if (Math.abs(hSeg(s, p[0], p[1], 1)) < .4) cur.push(p); else { if (cur.length > 1) out.push(cur); cur = []; } }); if (cur.length > 1) out.push(cur); return out; }
  /* a junction's height: its nodes' mean */
  function jh(J) { if (J.h == null) { var t = 0; J.nodes.forEach(function (n) { t += (NH[n] || 0) + (BASE[n] != null ? BASE[n] : TH(P[n][0], P[n][1])); }); J.h = t / J.nodes.length; J.hr = 0; J.nodes.forEach(function (n) { J.hr += (NH[n] || 0) / J.nodes.length; }); } return J.h; }   /* h above sea level, hr carried above the land */
  function jhr(J) { jh(J); return J.hr; }
  var jLift = function (J) { var h = jh(J), r = jhr(J); return Math.abs(r) > .4 ? function () { return h; } : function (x, z) { return TH(x, z) + r; }; };   /* a junction on the land lies on its slope; one up on a deck is level */
  var segLift = function (s) { return function (x, z) { return hSeg(s, x, z); }; };   /* every road: its own heights (the land under it, eased, and a deck's) */
  /* a divided road is two one-way ways, one down each carriageway's middle, and slip roads run beside main ones; where two
     ways run closer than their lanes need (Sejong-daero's median is narrower than ten lanes of 3.2 m) both are given
     narrower lanes (down to 2.5 m) so they do not overlap */
  var half = function (s) { return (s.r.o ? s.r.l : Math.max(1, Math.floor(s.r.l / 2)) * 2) * LW / 2; }, sh = {};
  for (var _f1 = 0, _a1 = segs, _a1n = _a1.length; _f1 < _a1n; _f1++) { if (late()) yield; (function (s) { var c = cumOf(s.pts), L = c[c.length - 1]; s.smp = []; for (var d = Math.min(10, L / 2); d < L - Math.min(10, L / 2) + .01; d += 4) { var p = cut(s.pts, d, d + .01)[0]; s.smp.push(p); var k = Math.floor(p[0] / 20) + ',' + Math.floor(p[1] / 20); (sh[k] = sh[k] || []).push([p, s]); } })(_a1[_f1], _f1); }
  for (var _f2 = 0, _a2 = segs, _a2n = _a2.length; _f2 < _a2n; _f2++) { if (late()) yield; (function (s) { s.smp.forEach(function (p) { for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (sh[(Math.floor(p[0] / 20) + i) + ',' + (Math.floor(p[1] / 20) + j)] || []).forEach(function (q) { var o = q[1]; if (o === s) return;
    var d = len2(p, q[0]), need = half(s) + half(o); if (d < need) { var k = Math.max(2.5 / LW, (d - .3) / need); s.lw = Math.min(s.lw, LW * k); o.lw = Math.min(o.lw, LW * k); } }); }); })(_a2[_f2], _f2); }
  /* ---------- Seoul's painted lines (서울 열린데이터광장 OA-15537 '차선', 2021, 공공누리 제1유형) ----------
     Each road is cut across every 4 m and the lines painted on it read off: the yellow centre line, the white lane lines
     either side, an edge line. Where that holds along most of the road it gives the road its real lanes - how many each
     way, how wide, and where the centre line is (OSM's line is often a few metres off it). The lines are from 2021; where
     the 2026 arrows do not sit in the lanes they give (Gwanghwamun, rebuilt in 2022-23) they are not used, and the road
     keeps the lanes worked out from OSM. */
  function* measureLanes(segs, LINES, ARROWS) {
    var PAINT = { '001': 'c', '002': 'c', '006': 'l', '008': 'l', '005': 'l', '017': 'l', '007': 'e', '009': 'e', '010': 'e' };   // 009 / 010: the yellow no-parking lines along the kerb, so the road's edge
    var grid = {}; LINES.forEach(function (l) { var t = PAINT[l.k]; if (!t) return; for (var i = 1; i < l.p.length; i++) { var a = l.p[i - 1], b = l.p[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .2) continue; var sg = { a: a, b: b, ux: (b[0] - a[0]) / L, uy: (b[1] - a[1]) / L, L: L, t: t, k2: l.k2 };
      var x0 = Math.floor(Math.min(a[0], b[0]) / 20), x1 = Math.floor(Math.max(a[0], b[0]) / 20), y0 = Math.floor(Math.min(a[1], b[1]) / 20), y1 = Math.floor(Math.max(a[1], b[1]) / 20);
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) (grid[x + ',' + y] = grid[x + ',' + y] || []).push(sg); } });
    function hits(p, d, R) { var nx = -d[1], ny = d[0], out = [], seen = new Set();   // normal: + to the right (y runs south)
      for (var i = -2; i <= 2; i++) for (var j = -2; j <= 2; j++) (grid[(Math.floor(p[0] / 20) + i) + ',' + (Math.floor(p[1] / 20) + j)] || []).forEach(function (sg) { if (seen.has(sg)) return; seen.add(sg);
        if (Math.abs(sg.ux * d[0] + sg.uy * d[1]) < .9) return;
        // p + t n = a + u s
        var den = nx * sg.uy - ny * sg.ux; if (Math.abs(den) < 1e-6) return; var ax = sg.a[0] - p[0], ay = sg.a[1] - p[1], t = (ax * sg.uy - ay * sg.ux) / den, s2 = (ax * ny - ay * nx) / den;
        if (s2 < -.01 || s2 > sg.L + .01 || Math.abs(t) > R) return; out.push({ t: t, k: sg.t }); });
      return out.sort(function (a, b) { return a.t - b.t; }); }
    // walk out from a boundary: lane lines 2.3-4.6 m apart; stop at a gap too wide; an edge line closes it
    function walk(list, start, dir) { var b = [start], closed = false, gaps = []; for (var i = 0; i < list.length; i++) { var h = list[i], g = (h.t - b[b.length - 1]) * dir;
      if (h.k === 'e' || h.k === 'c') { if (g < .8) continue; if (g <= 7) { if (g >= 1.8) { b.push(h.t); if (g <= 4.6) gaps.push(g); } closed = true; } break; }   // an edge line closes the road: a lane up to it, or none if it hugs the last lane line
      if (g < 1.6) continue; if (g > 4.6) break; if (g < 2.3) continue; b.push(h.t); gaps.push(g); }
      return { lanes: closed ? b.length - 1 : b.length, gaps: gaps, closed: closed }; }
    var res = {};
    for (var _f0 = 0, _a0 = segs, _a0n = _a0.length; _f0 < _a0n; _f0++) { if (late()) yield; (function (s) { if (s.r.k === 'service') return; var c = [0]; for (var i = 1; i < s.pts.length; i++) c.push(c[i - 1] + Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1])); var L = c[c.length - 1]; if (L < 20) return;
      var at = function (d) { var i = 1; while (i < c.length - 1 && c[i] < d) i++; var a = s.pts[i - 1], b = s.pts[i], t = (d - c[i - 1]) / ((c[i] - c[i - 1]) || 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; };
      var st = [], tried = 0, R = Math.max(14, s.w / 2 + 8);
      for (var d = 8; d < L - 8; d += 4) { tried++; var q = at(d), h = hits(q.p, q.d, R);
        if (!s.r.o) { var cs = h.filter(function (x) { return x.k === 'c'; }); if (!cs.length) continue; var ce = cs.reduce(function (a, b) { return Math.abs(b.t) < Math.abs(a.t) ? b : a; }).t;
          var rgt = walk(h.filter(function (x) { return x.t > ce + .3; }), ce, 1), lft = walk(h.filter(function (x) { return x.t < ce - .3; }).reverse(), ce, -1);
          st.push({ ec: ce, n: [lft.lanes, rgt.lanes], gaps: lft.gaps.concat(rgt.gaps) }); }
        else { var ls = h.filter(function (x) { return x.k === 'l' && Math.abs(x.t) < R; }); if (!ls.length) { continue; }
          // the run of lane lines nearest the line, 2.3-4.6 m apart
          var best = null; for (var a = 0; a < ls.length; a++) { var run = [ls[a]]; for (var b = a + 1; b < ls.length; b++) { var g = ls[b].t - run[run.length - 1].t; if (g < 2.3) continue; if (g > 4.6) break; run.push(ls[b]); } var mid = (run[0].t + run[run.length - 1].t) / 2; if (!best || Math.abs(mid) < Math.abs(best.mid) - 1 || (Math.abs(mid) < Math.abs(best.mid) + 1 && run.length > best.run.length)) best = { run: run, mid: mid }; }
          var gaps = []; for (var k = 1; k < best.run.length; k++) gaps.push(best.run[k].t - best.run[k - 1].t);
          st.push({ ec: best.mid, n: [0, best.run.length + 1], gaps: gaps }); } }
      if (!tried) return; var r = { tried: tried, got: st.length };
      if (st.length < 3 || st.length < tried * .4) { r.ok = false; r.why = 'few'; res[s.id] = r; return; }
      var mode = {}; st.forEach(function (x) { var k = x.n.join(','); mode[k] = (mode[k] || 0) + 1; }); var mk = Object.keys(mode).sort(function (a, b) { return mode[b] - mode[a]; })[0];
      var agree = st.filter(function (x) { return x.n.join(',') === mk; }); var med = function (a) { a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
      var gaps = [].concat.apply([], agree.map(function (x) { return x.gaps; }));
      r.n = mk.split(',').map(Number); r.ec = med(agree.map(function (x) { return x.ec; })); r.lw = gaps.length ? med(gaps) : 3.1; r.share = agree.length / st.length;
      r.ok = r.share >= .5 && Math.abs(r.ec) < 7; if (!r.ok) r.why = r.share < .5 ? 'mixed' : 'far';
      /* the 2021 lines against the 2026 arrows: arrows on this road (pointing either way along it) must lie in the lanes
         measured; where they do not, the street has been rebuilt since (Gwanghwamun) and the lines are not used */
      if (r.ok) { var lo = r.ec - r.n[0] * r.lw - 1.2, hi = r.ec + (s.r.o ? r.n[1] * r.lw / 2 : r.n[1] * r.lw) + 1.2; if (s.r.o) lo = r.ec - r.n[1] * r.lw / 2 - 1.2;
        var inA = 0, outA = 0; (ARROWS || []).forEach(function (a) { if (a.hx == null) return; for (var i = 1; i < s.pts.length; i++) { var p = s.pts[i - 1], q = s.pts[i], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy, l = Math.sqrt(l2) || 1, t = ((a.x - p[0]) * dx + (a.y - p[1]) * dy) / (l2 || 1); if (t < 0 || t > 1) continue;
          if (Math.abs(dx * a.hx + dy * a.hy) / l < .85) continue; var e = ((a.x - p[0]) * -dy + (a.y - p[1]) * dx) / l; if (Math.abs(e) > 20) continue; if (e >= lo && e <= hi) inA++; else if (Math.abs(e) < Math.max(Math.abs(lo), Math.abs(hi)) + 6) outA++; break; } });
        r.arrIn = inA; r.arrOut = outA; if (outA > 1 && outA > inA * .25) { r.ok = false; r.why = 'arrows'; } }
      res[s.id] = r; })(_a0[_f0], _f0); }
    return res; }
  var ARH = ARROWS0.filter(function (a) { return a.drn != null; }).map(function (a) { var b = (90 - a.drn) * Math.PI / 180; return { x: a.x, y: a.y, hx: Math.sin(b), hy: -Math.cos(b) }; });
if (late()) yield;
(window.TM = window.TM || []).push(['measureLanes', performance.now()]);   var MEAS = yield* measureLanes(segs.map(function (s, i) { s.id = i; return s; }), LINES0, ARH);
  function shiftPts(s, sh) { var cum = cumOf(s.pts), tot = cum[cum.length - 1], src = s.pts; s.pts = src.map(function (p, k) { if (k === 0 || k === src.length - 1) return p; var t = Math.min(1, Math.min(cum[k], tot - cum[k]) / 12), a = src[k - 1], b = src[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [p[0] - dy / l * sh * t, p[1] + dx / l * sh * t]; }); s.len = cumOf(s.pts).pop(); }
  for (var _f3 = 0, _a3 = segs, _a3n = _a3.length; _f3 < _a3n; _f3++) { if (late()) yield; (function (s) { s.nf = s.r.o ? s.r.l : Math.max(1, Math.floor(s.r.l / 2)); s.nb = s.r.o ? 0 : s.nf; s.yc = 0; var m = MEAS[s.id]; if (!m || !m.ok) return;
    s.meas = m; s.lw = Math.max(2.6, Math.min(3.8, m.lw)); s.nf = Math.max(1, m.n[1]); if (!s.r.o) s.nb = Math.max(1, m.n[0]);
    var ax = s.r.o ? 0 : (s.nf - s.nb) * s.lw / 2; s.yc = -ax; if (Math.abs(m.ec + ax) > .1 && s.pts.length > 2) shiftPts(s, m.ec + ax); })(_a3[_f3], _f3); }   // s.pts now runs down the middle of the asphalt; the centre line is s.yc off it
if (late()) yield;
(window.TM = window.TM || []).push(['measured', performance.now()]);
  RR.meas = MEAS;
  /* the register's lines along the roads, on a 20 m grid, and what crosses a line drawn across the road at a point */
  var LG = {}, ALONG = { '001': 'c', '002': 'c', '003': 'l', '005': 'l', '006': 'l', '008': 'l', '017': 'l', '007': 'e', '009': 'e', '010': 'e' };
  for (var _f4 = 0, _a4 = LINES0, _a4n = _a4.length; _f4 < _a4n; _f4++) { if (late()) yield; (function (l) { var t = ALONG[l.k]; if (!t) return; for (var i = 1; i < l.p.length; i++) { var a = l.p[i - 1], b = l.p[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .2) continue; var sg = { a: a, b: b, ux: (b[0] - a[0]) / L, uy: (b[1] - a[1]) / L, L: L, t: t, k: l.k, k2: l.k2 };
    for (var x = Math.floor(Math.min(a[0], b[0]) / 20); x <= Math.floor(Math.max(a[0], b[0]) / 20); x++) for (var y = Math.floor(Math.min(a[1], b[1]) / 20); y <= Math.floor(Math.max(a[1], b[1]) / 20); y++) (LG[x + ',' + y] = LG[x + ',' + y] || []).push(sg); } })(_a4[_f4], _f4); }
  var across = function (p, d, R) { var nx = -d[1], ny = d[0], out = [], seen = new Set();
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (LG[(Math.floor(p[0] / 20) + i) + ',' + (Math.floor(p[1] / 20) + j)] || []).forEach(function (sg) { if (seen.has(sg)) return; seen.add(sg); if (Math.abs(sg.ux * d[0] + sg.uy * d[1]) < .9) return;
      var den = nx * sg.uy - ny * sg.ux; if (Math.abs(den) < 1e-6) return; var ax = sg.a[0] - p[0], ay = sg.a[1] - p[1], t = (ax * sg.uy - ay * sg.ux) / den, s2 = (ax * ny - ay * nx) / den; if (s2 < -.01 || s2 > sg.L + .01 || Math.abs(t) > R) return; out.push({ t: t, sg: sg }); });
    return out.sort(function (a, b) { return a.t - b.t; }); };
  /* a turning lane added before a junction (부가차로: the approach widens by a lane for the left turn, 도로의 구조·시설
     기준에 관한 규칙 제2조 and the 평면교차로 설계지침's 좌회전 차로): where the register shows one lane more on a side of a
     measured road for the last stretch before the junction - at least 25 m of it, most of the way - that side gets a
     pocket: the road widens outward by a lane over 15 m, the through lanes move out with it, and the new lane keeps the
     inner place by the centre line, for turning left. The lines, the lanes, the asphalt and the kerb all follow it */
  var PKT = 15;
  for (var _f5 = 0, _a5 = segs, _a5n = _a5.length; _f5 < _a5n; _f5++) { if (late()) yield; (function (s) { s.pk = {}; if (!s.meas || s.r.o || s.r.k === 'service') return; var c = cumOf(s.pts), L = c[c.length - 1];
    [[1, 'f'], [-1, 'b']].forEach(function (q) { var side = q[0], n0 = side > 0 ? s.nf : s.nb, res = [];
      for (var x = 8; x < Math.min(130, L - 12); x += 3) { var d = side > 0 ? L - x : x, sg2 = cut(s.pts, Math.max(0, d - 1), Math.min(L, d + 1)), p = cut(s.pts, d, d + .01)[0], h = across(p, dirAt(sg2, false), s.w / 2 + s.lw + 4), ce = null;
        h.forEach(function (o) { if (o.sg.t === 'c' && Math.abs(o.t - s.yc) < 3 && (!ce || Math.abs(o.t - s.yc) < Math.abs(ce.t - s.yc))) ce = o; }); if (!ce) { res.push(null); continue; }
        var list = h.filter(function (o) { return (o.t - ce.t) * side > .3; }); if (side < 0) list.reverse();
        var b = [ce.t], closed = false; for (var i = 0; i < list.length; i++) { var o = list[i], g = (o.t - b[b.length - 1]) * side;
          if (o.sg.t !== 'l') { if (g < .8) continue; if (g <= 7) { if (g >= 1.8) b.push(o.t); closed = true; } break; } if (g < 1.6) continue; if (g > 4.6) break; if (g < 2.3) continue; b.push(o.t); }
        res.push({ x: x, n: closed ? b.length - 1 : b.length }); }
      var best = 0; for (var k = 0; k < res.length; k++) { if (!res[k] || res[k].n !== n0 + 1) continue; var yes = 0, all = 0; for (var m = 0; m <= k; m++) if (res[m]) { all++; if (res[m].n === n0 + 1) yes++; } if (all >= 5 && yes >= all * .75) best = res[k].x; }
      if (best < 25 || best + 3 > L - 30 - PKT) return;
      var beyond = res.filter(function (o) { return o && o.x > best + 6; }), same = beyond.filter(function (o) { return o.n === n0; }).length; if (beyond.length && same < beyond.length * .5) return;   // a road wider all along, not a pocket
      s.pk[q[1]] = { len: best + 3 }; }); })(_a5[_f5], _f5); }
  var clamp01 = function (v) { return Math.max(0, Math.min(1, v)); };
  for (var _f6 = 0, _a6 = segs, _a6n = _a6.length; _f6 < _a6n; _f6++) { if (late()) yield; (function (s) { s.pk = s.pk || {}; s.t0 = 0;
    /* how far the pocket has opened at distance d along the road (0 to 1), on the side going on (1) or coming back (-1) */
    s.ramp = function (side, d) { var q = side > 0 ? s.pk.f : s.pk.b; if (!q) return 0; return side > 0 ? clamp01((d - (s.len - q.len - PKT)) / PKT) : clamp01((q.len + PKT - d) / PKT); };
    s.half = function (side, d) { return s.w / 2 + s.lw * s.ramp(side, d); }; })(_a6[_f6], _f6); }
if (late()) yield;
(window.TM = window.TM || []).push(['pockets', performance.now()]);
  RR.pockets = segs.filter(function (s) { return s.pk && (s.pk.f || s.pk.b); }).map(function (s) { return [s.id, s.r.nm, s.pk.f && s.pk.f.len, s.pk.b && s.pk.b.len]; });
  /* the lanes of an alley fit between its buildings: the clear width either side is measured on a building map and the
     lanes narrowed (to 2.3 m at least) - in Seochon's alleys the mapped lane counts were wider than the street */
  var bcv = document.createElement('canvas'); bcv.width = D.w; bcv.height = D.h; var bx = bcv.getContext('2d'); bx.fillStyle = '#000'; D.blds.forEach(function (b) { bx.beginPath(); b.p.forEach(function (p, i) { if (i) bx.lineTo(p[0], p[1]); else bx.moveTo(p[0], p[1]); }); bx.closePath(); bx.fill(); });
  if (late()) yield;
  var bdat = bx.getImageData(0, 0, D.w, D.h).data; bcv = null; var isB = function (x, y) { x = Math.floor(x); y = Math.floor(y); return x >= 0 && y >= 0 && x < D.w && y < D.h && bdat[(y * D.w + x) * 4 + 3] > 128; };
  /* each side measured on its own: OSM's line is often not in the middle of the street, so the road is moved over (up to
     2 m, eased in from its ends so its junctions stay put) to sit midway between its buildings, then its lanes narrowed
     to what is left - to 2.5 m on main roads (a little under Seoul's 2.75 m least), 1.9 m in alleys, where a car passes
     another at a crawl, and a one-lane alley to the street it has */
  var ALLEY = { service: 1, residential: 1, living_street: 1, unclassified: 1, track: 1 };
  for (var _f7 = 0, _a7 = segs, _a7n = _a7.length; _f7 < _a7n; _f7++) { if (late()) yield; (function (s) { var nl = s.r.o ? s.r.l : Math.max(1, Math.floor(s.r.l / 2)) * 2, c = cumOf(s.pts), L = c[c.length - 1], cl = [], cr = [], END = Math.min(6, L / 2);
    for (var d = END; d < L - END + .01; d += 2) { var p = cut(s.pts, d, d + .01)[0], dd = dirAt(cut(s.pts, Math.max(0, d - 1), Math.min(L, d + 1)), false);
      [[1, cr], [-1, cl]].forEach(function (q) { var sg = q[0], e = .5; for (; e < 16; e += .5) if (isB(p[0] - dd[1] * e * sg, p[1] + dd[0] * e * sg)) break; q[1].push(e); }); }
    var low = function (a) { if (!a.length) return 16; a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length * .05)]; }, R = low(cr), Lf = low(cl);   // the nearest building each side, a stray sample or two aside
    s.clear = Math.min(R, Lf); if (s.meas) return;   // painted lanes stand as they are
    if (R >= 16 && Lf >= 16) return;
    var want = nl * s.lw / 2 + .3, shift = 0;
    if (R < want && Lf > want) shift = -Math.min(2, want - R, Lf - want); else if (Lf < want && R > want) shift = Math.min(2, want - Lf, R - want);   // + moves it right (offset's sign)
    if (Math.abs(shift) > .2 && s.pts.length > 2) { var cum = cumOf(s.pts), tot = cum[cum.length - 1]; s.pts = s.pts.map(function (p, k) { if (k === 0 || k === s.pts.length - 1) return p; var t = Math.min(1, Math.min(cum[k], tot - cum[k]) / 12), a = s.pts[k - 1], b = s.pts[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [p[0] - dy / l * shift * t, p[1] + dx / l * shift * t]; }); s.len = cumOf(s.pts).pop(); R -= shift; Lf += shift; }
    var room = 2 * Math.min(R, Lf) - .6, minW = ALLEY[s.r.k] ? 1.9 : 2.5;
    if (room < nl * s.lw) s.lw = Math.max(minW, room / nl);
    if (s.r.k === 'service' && s.r.l <= 1 && room < nl * s.lw) s.narrow = Math.max(2.6, room); })(_a7[_f7], _f7); }
  for (var _f8 = 0, _a8 = segs, _a8n = _a8.length; _f8 < _a8n; _f8++) { if (late()) yield; (function (s) { s.w = s.narrow || (s.r.o ? s.nf * s.lw : (s.nf + s.nb) * s.lw + .4); })(_a8[_f8], _f8); }
if (late()) yield;
(window.TM = window.TM || []).push(['alleys', performance.now()]);
  // junctions: key nodes, with those joined by a short segment between two real junctions made one
  var deg = {}; segs.forEach(function (s) { deg[s.a] = (deg[s.a] || 0) + 1; deg[s.b] = (deg[s.b] || 0) + 1; });
  var par = {}; var find = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  Object.keys(deg).forEach(function (k) { par[k] = +k; });
  /* joining stops before a junction grows wider than a real crossing (a chain of joins once made Gwanghwamun's crossing
     a 90 m disc that swallowed the roads round it) */
  var mem = {}; Object.keys(par).forEach(function (k) { mem[k] = [+k]; });
  var join = function (a, b, lim) { var ra = find(a), rb = find(b); if (ra === rb) return false; var all = mem[ra].concat(mem[rb]), cx0 = 0, cy0 = 0; all.forEach(function (n) { cx0 += P[n][0]; cy0 += P[n][1]; }); cx0 /= all.length; cy0 /= all.length;
    for (var i = 0; i < all.length; i++) if (Math.hypot(P[all[i]][0] - cx0, P[all[i]][1] - cy0) > lim) return false; par[ra] = rb; mem[rb] = all; return true; };
  for (var _f9 = 0, _a9 = segs, _a9n = _a9.length; _f9 < _a9n; _f9++) { if (late()) yield; (function (s) { if (s.len < 26 && deg[s.a] >= 3 && deg[s.b] >= 3 && s.r.k !== 'service') join(s.a, s.b, 20); })(_a9[_f9], _f9); }
  var JS = {}, junctions = [];
  Object.keys(deg).forEach(function (k) { var root = find(+k); var J = JS[root]; if (!J) { J = JS[root] = { id: junctions.length, nodes: [], in: [], out: [], links: [] }; junctions.push(J); } J.nodes.push(+k); });
  var JOf = function (n) { return JS[find(n)]; };
  for (var _f10 = 0, _a10 = junctions, _a10n = _a10.length; _f10 < _a10n; _f10++) { if (late()) yield; (function (J) { var x = 0, y = 0; J.nodes.forEach(function (n) { x += P[n][0]; y += P[n][1]; }); J.c = [x / J.nodes.length, y / J.nodes.length]; J.r = 0; J.nodes.forEach(function (n) { J.r = Math.max(J.r, len2(J.c, P[n])); }); J.dead = J.nodes.length === 1 && deg[J.nodes[0]] === 1; })(_a10[_f10], _f10); }
  var innerSegs = []; segs = segs.filter(function (s) { s.A = JOf(s.a); s.B = JOf(s.b); if (s.A === s.B) innerSegs.push(s); return s.A !== s.B; });
  for (var _f11 = 0, _a11 = segs, _a11n = _a11.length; _f11 < _a11n; _f11++) { if (late()) yield; (function (s, i) { s.id = i; })(_a11[_f11], _f11); }
  for (var _f12 = 0, _a12 = segs, _a12n = _a12.length; _f12 < _a12n; _f12++) { if (late()) yield; (function (s) { [s.A, s.B].forEach(function (J) { J.wmax = Math.max(J.wmax || 0, s.w); }); })(_a12[_f12], _f12); }
  for (var _f13 = 0, _a13 = junctions, _a13n = _a13.length; _f13 < _a13n; _f13++) { if (late()) yield; (function (J) { J.r = J.dead ? 0 : J.r + (J.wmax || 6) * .55 + 1; })(_a13[_f13], _f13); }
  /* two junctions whose road between them would be under 8 m once both are cut back are one junction (a car waiting on
     such a stub would stand inside the box) */
  var again = false; segs.forEach(function (s) { if (s.A !== s.B && !s.A.dead && !s.B.dead && s.len < s.A.r + s.B.r + 8) { if (join(s.A.nodes[0], s.B.nodes[0], 24)) again = true; } });
  if (again) { var JS2 = {}, js2 = []; junctions.forEach(function (J) { var root = find(J.nodes[0]), K = JS2[root]; if (!K) { K = JS2[root] = { id: js2.length, nodes: [], in: [], out: [], links: [] }; js2.push(K); } K.nodes = K.nodes.concat(J.nodes); });
    junctions = js2; JS = JS2; junctions.forEach(function (J) { var x = 0, y = 0; J.nodes.forEach(function (n) { x += P[n][0]; y += P[n][1]; }); J.c = [x / J.nodes.length, y / J.nodes.length]; J.r = 0; J.nodes.forEach(function (n) { J.r = Math.max(J.r, len2(J.c, P[n])); }); J.dead = J.nodes.length === 1 && deg[J.nodes[0]] === 1; });
    segs = segs.filter(function (s) { s.A = JOf(s.a); s.B = JOf(s.b); if (s.A === s.B) innerSegs.push(s); return s.A !== s.B; }); segs.forEach(function (s, i) { s.id = i; [s.A, s.B].forEach(function (J) { J.wmax = Math.max(J.wmax || 0, s.w); }); });
    junctions.forEach(function (J) { J.r = J.dead ? 0 : J.r + (J.wmax || 6) * .55 + 1; }); }
  for (var _f14 = 0, _a14 = junctions, _a14n = _a14.length; _f14 < _a14n; _f14++) { if (late()) yield; (function (J) { J.sig = D.sig.some(function (n) { return len2(P[n], J.c) < J.r + 14; }) && !J.dead && J.nodes.length + 0 >= 1; })(_a14[_f14], _f14); }
  /* how far back from a junction a road's lanes stop: until both its edges are clear of every road crossing it there
     (that road's half width and a metre), so the stop line sits at the crossing road's kerb as it does on the street -
     not a fixed radius from the junction's middle, which on a junction made of several close nodes cut the lanes short
     tens of metres before it. Only the road carrying straight on across the junction does not count (a road
     merging at a slant does, or the two would overlap). Never past the old radius, never under 3 m, never over 40% of the road */
  var nearJ = {}; segs.concat(innerSegs).forEach(function (o) { [JOf(o.a), JOf(o.b)].forEach(function (J) { if (J && (nearJ[J.id] = nearJ[J.id] || []).indexOf(o) < 0) nearJ[J.id].push(o); }); });
  function distLine(x, y, pts) { var b = 1e9; for (var i = 1; i < pts.length; i++) { var p = pts[i - 1], q = pts[i], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / l2)), ex = p[0] + dx * t - x, ey = p[1] + dy * t - y; b = Math.min(b, ex * ex + ey * ey); } return Math.sqrt(b); }
  function trimAt(s, J, atEnd) { if (J.dead) return 0; var line = atEnd ? s.pts.slice().reverse() : s.pts, d0 = dirAt(line, false), max = Math.min(J.r, s.len * .4);
    var obs = (nearJ[J.id] || []).filter(function (o) { if (o === s) return false; var oe = JOf(o.a) === J ? dirAt(o.pts, false) : dirAt(o.pts, true).map(function (v) { return -v; }); return oe[0] * d0[0] + oe[1] * d0[1] > -.85 || o.A === o.B; })
      .map(function (o) { return { w: o.w / 2 + 1, pts: o.pts.filter(function (p) { return len2(p, J.c) < J.r + 60; }) }; }).filter(function (o) { return o.pts.length > 1; });
    if (!obs.length) return Math.min(3, max); var c = cumOf(line);
    for (var d = 0; d < max; d += .5) { var p = cut(line, d, d + .01), q = p[0], dd = dirAt(p.length > 1 ? p : line, false), nx = -dd[1] * s.w / 2, ny = dd[0] * s.w / 2;
      if (obs.every(function (o) { return distLine(q[0] + nx, q[1] + ny, o.pts) > o.w && distLine(q[0] - nx, q[1] - ny, o.pts) > o.w && distLine(q[0], q[1], o.pts) > o.w; })) return Math.min(max, Math.max(3, d)); }
    return max; }
if (late()) yield;
(window.TM = window.TM || []).push(['junctions', performance.now()]);
  // lanes
  var lanes = [];
  for (var _f15 = 0, _a15 = segs, _a15n = _a15.length; _f15 < _a15n; _f15++) { if (late()) yield; (function (s) { if (s.r.k === 'service') { s.core = s.pts; return; } var t0 = trimAt(s, s.A, false), t1 = trimAt(s, s.B, true), core = cut(s.pts, t0, s.len - t1); s.core = core; s.t0 = t0;
    var mk = function (line, A, B, n, i, rev) { var L = { kind: 'lane', pts: line, cum: cumOf(line), A: A, B: B, i: i, n: n, seg: s, rev: rev, cars: [], links: [], max: SPEED[s.r.k] || 10 }; L.len = L.cum[L.cum.length - 1]; L.hS = dirAt(line, false); L.hE = dirAt(line, true); lanes.push(L); A.out.push(L); B.in.push(L); return L; };
    if (s.r.o) for (var i = 0; i < s.nf; i++) mk(offset(core, (i - (s.nf - 1) / 2) * s.lw), s.A, s.B, s.nf, i, false);
    else { var back = core.slice().reverse(), Lc = cumOf(core).pop();
      /* a pocket opens only where the road is long enough to hold it short of the junction behind (its taper starting 4 m in at least) */
      if (s.pk.f && s.len - s.pk.f.len - PKT - t0 < 4) s.pk.f = null; if (s.pk.b && Lc - (s.pk.b.len + PKT - t0) < 4) s.pk.b = null;
      var pf = !!s.pk.f, pb = !!s.pk.b, nF = s.nf + (pf ? 1 : 0), nB = s.nb + (pb ? 1 : 0), Pf = null, Pb = null;
      /* the pocket lane: by the centre line, where the inner through lane was; entered from that lane where the pocket opens
         (it is no lane a junction's moves lead into), so it is not in its junction's lanes going out */
      if (pf) { Pf = mk(offsetF(core, function () { return s.yc + .5 * s.lw + .2; }), s.A, s.B, nF, 0, false); s.A.out.pop(); Pf.pocket = true; Pf.split = s.len - s.pk.f.len - PKT - t0; }
      for (var j = 0; j < s.nf; j++) { var Lf = mk(pf ? offsetF(core, (function (j) { return function (dc) { return s.yc + (j + .5) * s.lw + .2 + s.lw * s.ramp(1, dc + t0); }; })(j)) : offset(core, s.yc + (j + .5) * s.lw + .2), s.A, s.B, nF, j + (pf ? 1 : 0), false); if (pf && j === 0) Lf.pk = Pf; }
      if (pb) { Pb = mk(offsetF(back, function () { return -s.yc + .5 * s.lw + .2; }), s.B, s.A, nB, 0, true); s.B.out.pop(); Pb.pocket = true; Pb.split = Lc - (s.pk.b.len + PKT - t0); }
      for (j = 0; j < s.nb; j++) { var Lb = mk(pb ? offsetF(back, (function (j) { return function (db) { return -s.yc + (j + .5) * s.lw + .2 + s.lw * s.ramp(-1, Lc - db + t0); }; })(j)) : offset(back, -s.yc + (j + .5) * s.lw + .2), s.B, s.A, nB, j + (pb ? 1 : 0), true); if (pb && j === 0) Lb.pk = Pb; } } })(_a15[_f15], _f15); }
  /* the lanes as a junction's moves lead into them: a pocket's through lanes counted without it */
  for (var _f16 = 0, _a16 = lanes, _a16n = _a16.length; _f16 < _a16n; _f16++) { if (late()) yield; (function (L) { var p = L.rev ? L.seg.pk.b : L.seg.pk.f; L.ei = p && !L.pocket ? L.i - 1 : L.i; L.en = p ? L.n - 1 : L.n; if (L.pocket) L.ei = 0; })(_a16[_f16], _f16); }
  /* the widened asphalt of each pocket, as quads from the road's own edge out to where it has opened to (and, for the
     rule that no building stands on a road, 0.8 m more) */
  for (var _f17 = 0, _a17 = segs, _a17n = _a17.length; _f17 < _a17n; _f17++) { if (late()) yield; (function (s) { s.bands = []; [[1, s.pk.f], [-1, s.pk.b]].forEach(function (q) { var side = q[0], pk = q[1]; if (!pk) return; var a = side > 0 ? s.len - pk.len - PKT : 0, b = side > 0 ? s.len : pk.len + PKT, part = dense(cut(s.pts, a, b), 2), c = cumOf(part);
    var band = function (extra) { var inn = offsetF(part, function () { return side * (s.w / 2 - .1); }), out = offsetF(part, function (d) { return side * (s.half(side, d + a) + extra); }), qs = []; for (var i = 1; i < Math.min(inn.length, out.length); i++) qs.push([inn[i - 1], inn[i], out[i], out[i - 1]]); return qs; };
    s.bands.push({ side: side, road: band(0), clip: band(.8), walk: band(Math.max(1.5, Math.min(3, (s.clear || 16) - s.w / 2))) }); }); })(_a17[_f17], _f17); }
  /* a measured road's lanes end at its painted stop line (004 일시정지선), 3.2 m short of the lane's end as everywhere
     here: each lane coming into a junction is cut back or run on to put its stop line where the paint is */
  var STOPS = LINES0.filter(function (l) { return l.k === '004'; });
  for (var _f18 = 0, _a18 = lanes, _a18n = _a18.length; _f18 < _a18n; _f18++) { if (late()) yield; (function (L) { if (!L.seg.meas) return; var e = L.pts[L.pts.length - 1], h = L.hE, best = null;
    STOPS.forEach(function (l) { for (var i = 1; i < l.p.length; i++) { var a = l.p[i - 1], b = l.p[i], ux = b[0] - a[0], uy = b[1] - a[1], ll = Math.hypot(ux, uy); if (ll < .3) continue; ux /= ll; uy /= ll;
      if (Math.abs(ux * h[0] + uy * h[1]) > .5) continue;   // across the lane
      var den = h[0] * uy - h[1] * ux; if (Math.abs(den) < 1e-6) continue; var ax = a[0] - e[0], ay = a[1] - e[1], t = (ax * uy - ay * ux) / den, s2 = (ax * h[1] - ay * h[0]) / den;
      if (s2 < -.6 || s2 > ll + .6 || t < -30 || t > 3) continue;   /* run on at most 6 m into the junction, where it would cross other moves */ if (!best || Math.abs(t) < Math.abs(best)) best = t; } });
    if (best != null) L.sd = best + 3.2; })(_a18[_f18], _f18); }
  /* one stop line straight across an approach: all its lanes end at the same place, the middle of where the paint puts
     each (the register's line can lie askew, which left the lanes' ends - and their stop lines - stepped) */
  var apSD = {}; lanes.forEach(function (L) { if (L.sd != null) (apSD[L.seg.id + (L.rev ? 'r' : 'f')] = apSD[L.seg.id + (L.rev ? 'r' : 'f')] || []).push(L.sd); });
  lanes.forEach(function (L) { var ds = apSD[L.seg.id + (L.rev ? 'r' : 'f')]; delete L.sd; if (!ds) return; ds = ds.slice().sort(function (x, y) { return x - y; }); var d = ds[ds.length >> 1], e = L.pts[L.pts.length - 1], h = L.hE;
    if (Math.abs(d) >= .2) { if (d < 0) { if (L.len + d < 6) return; L.pts = cut(L.pts, 0, L.len + d); } else L.pts = L.pts.concat([[e[0] + h[0] * d, e[1] + h[1] * d]]); L.cum = cumOf(L.pts); L.len = L.cum[L.cum.length - 1]; L.hE = dirAt(L.pts, true); }
    L.stopReal = true; });
  /* the paved area of each junction: the hull of where its roads' edges reach it (not a disc, which spilt over the
     corners onto the footways and, at a big crossing, over the roads round it) */
  function hull(pts) { pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); if (pts.length < 3) return pts; var cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }, lo = [], up = [];
    pts.forEach(function (p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }); for (var i = pts.length - 1; i >= 0; i--) { var p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop(); return lo.concat(up); }
  for (var _f19 = 0, _a19 = junctions, _a19n = _a19.length; _f19 < _a19n; _f19++) { if (late()) yield; (function (J) { J.edge = []; J.nodes.forEach(function (n) { J.edge.push(P[n]); }); })(_a19[_f19], _f19); }
  for (var _f20 = 0, _a20 = segs, _a20n = _a20.length; _f20 < _a20n; _f20++) { if (late()) yield; (function (s) { [[s.A, s.core[0], dirAt(s.core, false)], [s.B, s.core[s.core.length - 1], dirAt(s.core, true)]].forEach(function (q) { var J = q[0], p = q[1], d = q[2], wr = s.w / 2 + (J === s.B && s.pk.f ? s.lw : 0), wl = s.w / 2 + (J === s.A && s.pk.b ? s.lw : 0); J.edge.push([p[0] - d[1] * wr, p[1] + d[0] * wr], [p[0] + d[1] * wl, p[1] - d[0] * wl]); }); })(_a20[_f20], _f20); }
  for (var _f21 = 0, _a21 = junctions, _a21n = _a21.length; _f21 < _a21n; _f21++) { if (late()) yield; (function (J) { J.hull = J.r > 0 ? hull(J.edge) : []; })(_a21[_f21], _f21); }
  // moves through each junction
  function bez(p0, d0, p3, d3) { var k = Math.max(d0[0] * d3[0] + d0[1] * d3[1] < -.8 ? 6 : 2, len2(p0, p3) * .42), c1 = [p0[0] + d0[0] * k, p0[1] + d0[1] * k], c2 = [p3[0] - d3[0] * k, p3[1] - d3[1] * k], out = [], n = Math.max(3, Math.ceil(len2(p0, p3) / 1.2));
    for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; out.push([u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1]]); } return out; }
if (late()) yield;
(window.TM = window.TM || []).push(['lanes', performance.now()]);
  var links = [];
  /* turn restrictions mapped in OpenStreetMap (no left turn here, straight only there...): by the junction they are at */
  var restrAt = {}; (D.restr || []).forEach(function (r) { var J = JOf(r.v); if (J) (restrAt[J.id] = restrAt[J.id] || []).push(r); });
  /* which way each lane may go (지정차로 and the road arrows; OSM has no lane arrows for this area, so the police's usual
     marking is used): at a four-phase crossing the first lane turns left only (and may U-turn on the left arrow, the
     common "좌회전 시 유턴" sign), the middle lanes go straight, the kerb lane straight or right; elsewhere the first lane
     goes straight or left (직좌), the kerb lane straight or right; a one-lane approach any way */
  for (var _f22 = 0, _a22 = junctions, _a22n = _a22.length; _f22 < _a22n; _f22++) { if (late()) yield; (function (J) { if (!J.sig || !J.in.length) return; var ref = J.in.reduce(function (a, L) { return !a || L.n > a.n ? L : a; }, null).hE, big = [0, 0];
    J.in.forEach(function (L) { var ax = Math.abs(L.hE[0] * ref[0] + L.hE[1] * ref[1]) > .7 ? 0 : 1; if (L.n >= 2) big[ax] = 1; }); J.sig4 = !!(big[0] && big[1]); })(_a22[_f22], _f22); }
  /* ---------- the real road arrows ----------
     Seoul's own register of road arrows (서울 열린데이터광장 OA-15536 '방향표시', 공공누리 제1유형): each arrow's place, its
     direction (DRN: degrees counter-clockwise from east, as checked against the lanes it lies in) and its kind. An arrow
     is given to the lane it lies in (within 2.2 m of the lane's line, pointing the lane's way); the one nearest the stop
     line says where that lane may go. Arrows that forbid (no left, no U-turn...) apply to the whole approach. */
  var ARW = { '005': 'L', '006': 'R', '007': 'S', '008': 'SL', '009': 'SR', '010': 'U', '011': 'LU', '013': 'LR', '014': 'SLR', '015': 'SU' };
  var BAN = { '001': 'R', '002': 'S', '003': 'LR', '004': 'U', '012': 'L', '016': 'SU', '017': 'SR', '018': 'SL', '024': 'LU' };
  var ARROWS = ARROWS0.filter(function (a) { return a.drn != null; });
  /* matched by approach, not by lane line: OSM gives a road's centre line, not where its lanes are painted. An arrow
     belongs to an approach when it lies within the road's width of the road's line and points its way; the row of arrows
     nearest the stop line is read across, centre line to kerb, as the lanes from the first to the last */
  for (var _f23 = 0, _a23 = ARROWS, _a23n = _a23.length; _f23 < _a23n; _f23++) { if (late()) yield; (function (a) { var b = (90 - a.drn) * Math.PI / 180; a.hx = Math.sin(b); a.hy = -Math.cos(b); })(_a23[_f23], _f23); }
  var appr = {}; lanes.forEach(function (L) { var k = L.seg.id + (L.rev ? 'r' : 'f'); (appr[k] = appr[k] || []).push(L); });
  var akeys = Object.keys(appr);
  for (var _f0 = 0, _a0 = akeys, _a0n = _a0.length; _f0 < _a0n; _f0++) { if (late()) yield; (function (k) { var Ls = appr[k].sort(function (x, y) { return x.i - y.i; }), L0 = Ls[0], seg = L0.seg, line = L0.rev ? seg.pts.slice().reverse() : seg.pts, cum = cumOf(line), Ltot = cum[cum.length - 1], half = seg.w / 2 + 3, mine = [];
    ARROWS.forEach(function (a) { if (a.lane) return; for (var i = 1; i < line.length; i++) { var p = line[i - 1], q = line[i], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1, l = Math.sqrt(l2), t = ((a.x - p[0]) * dx + (a.y - p[1]) * dy) / l2; if (t < 0 || t > 1) continue;
      var e = ((a.x - p[0]) * -dy + (a.y - p[1]) * dx) / l;   // + to the right of travel (y runs south), as the lanes' offsets
      if (Math.abs(e) > half || (dx * a.hx + dy * a.hy) / l < .82) continue; if (!seg.r.o && e - (L0.rev ? -seg.yc : seg.yc) < -1) continue;   // a two-way road: its right half only (of its centre line)
      mine.push({ a: a, s: cum[i - 1] + t * l, e: e }); break; } });
    mine.forEach(function (m) { m.a.lane = L0; m.a.e = m.e; m.a.s = m.s; }); })(_a0[_f0], _f0); }
  /* a row of arrows laid into the lanes, left to right. OSM's line can be metres off the painted lanes (more near a
     junction, where it bends), so an arrow's place across the road is a poor guide; its place in the row is a good one.
     A row with as many arrows as the road has lanes goes one to a lane. One with more (OSM counts fewer lanes than are
     painted) loses one of its longest run of alike arrows until it fits. One with fewer is laid from the centre line
     when it holds the lefts and U-turns, its right-turn-only arrows from the kerb; with neither, by its place across */
  var kinds = function (k) { return ARW[k] || BAN[k] || ''; };
  function layRow(row, n, lat) { var r = row.slice(), idx = row.map(function () { return null; });
    while (r.length > n) { var bi = -1, bl = 0; for (var i = 0; i < r.length;) { var j = i; while (j < r.length && r[j].a.k === r[i].a.k) j++; if (j - i > bl) { bl = j - i; bi = i; } i = j; } r.splice(bl > 1 ? bi + (bl >> 1) : r.length >> 1, 1); }
    if (r.length === n) r.forEach(function (m, i) { idx[row.indexOf(m)] = i; });
    else { var cut2 = r.length; while (cut2 > 0 && /^R$/.test(kinds(r[cut2 - 1].a.k))) cut2--; var left = r.slice(0, cut2), right = r.slice(cut2);
      if (left.length && /[LU]/.test(kinds(left[0].a.k))) left.forEach(function (m, i) { idx[row.indexOf(m)] = i; }); else left.forEach(function (m) { idx[row.indexOf(m)] = lat(m.e); });
      right.forEach(function (m, j) { idx[row.indexOf(m)] = n - right.length + j; }); }
    var used = {}; return idx.map(function (v) { if (v == null) return null; v = Math.max(0, Math.min(n - 1, v)); if (used[v]) return null; used[v] = 1; return v; }); }
  function rowsOf(list) { var out = [], left = list.slice().sort(function (x, y) { return y.s - x.s; }); while (left.length) { var a = left[0], row = left.filter(function (b) { return Math.abs(b.s - a.s) < 4; }); left = left.filter(function (b) { return row.indexOf(b) < 0; }); out.push(row.sort(function (x, y) { return x.e - y.e; })); } return out; }   // nearest the stop line first
  var akeys = Object.keys(appr);
  for (var _f1 = 0, _a1 = akeys, _a1n = _a1.length; _f1 < _a1n; _f1++) { if (late()) yield; (function (k) { var Ls = appr[k].slice().sort(function (x, y) { return x.i - y.i; }), seg = Ls[0].seg, n = Ls.length, Ltot = cumOf(seg.pts).pop();
    var ce = Ls[0].rev ? -seg.yc : seg.yc, lat = function (e) { return seg.r.o ? Math.round(e / seg.lw + (n - 1) / 2) : Math.floor((e - ce - .2) / seg.lw); };
    var mine = ARROWS.filter(function (a) { return a.lane === Ls[0] && kinds(a.k); }).map(function (a) { return { a: a, s: a.s, e: a.e }; }), rows = rowsOf(mine);
    rows.forEach(function (row) { layRow(row, n, lat).forEach(function (v, i) { if (v == null) return; var a = row[i].a; a.L = Ls[v]; if (BAN[a.k]) Ls[v].ban = (Ls[v].ban || '') + BAN[a.k]; }); });
    /* where each lane may go: the row nearest the stop line, within 130 m of it, of the arrows that say where to go */
    var dirRows = rowsOf(mine.filter(function (m) { return ARW[m.a.k] && Ltot - m.s < 130; })); if (!dirRows.length) return;
    var row = dirRows[0]; layRow(row, n, lat).forEach(function (v, i) { if (v != null && !Ls[v].arw) Ls[v].arw = { s: row[i].s, set: ARW[row[i].a.k] }; }); })(_a1[_f1], _f1); }
  RR.arrows = ARROWS;
  function allowed(L, J) {
    var marked = lanes.some(function (M) { return M.seg === L.seg && M.rev === L.rev && M.arw; }), o = {};
    if (L.arw) L.arw.set.split('').forEach(function (k) { o[k] = 1; });
    else if (marked) o.S = 1;   // an unmarked lane where the others are marked: straight on
    else o = allowedRule(L, J);
    (L.ban || '').split('').forEach(function (k) { delete o[k]; }); return o; }
  function allowedRule(L, J) { if (L.n === 1) return { S: 1, L: 1, R: 1 }; var o = {}; if (L.i === L.n - 1) { o.S = 1; o.R = 1; } else if (L.i === 0) { if (J.sig4) { o.L = 1; o.U = 1; } else { o.S = 1; o.L = 1; } } else o.S = 1; return o; }
  for (var _f24 = 0, _a24 = junctions, _a24n = _a24.length; _f24 < _a24n; _f24++) { if (late()) yield; (function (J) {
    J.in.forEach(function (L) { var made = 0, al = allowed(L, J), rs = restrAt[J.id] || [], rid = L.seg.r.id;
      var banned = function (M, turn) { var to = M.seg.r.id, only = rs.filter(function (r) { return r.f === rid && /^only_/.test(r.t) && J.out.some(function (M) { return M.seg.r.id === r.to; }); });   // an 'only' whose road is not at this junction as drawn says nothing here
        if (rs.some(function (r) { return r.f === rid && r.to === to && /^no_/.test(r.t); })) return true;
        if (only.length && !only.some(function (r) { return r.to === to; })) return true;
        if (turn === 2 && rs.some(function (r) { return r.f === rid && r.t === 'no_u_turn'; })) return true; return false; };
      var addLink = function (M, turn) { if (banned(M, turn)) return; var pts = bez(L.pts[L.pts.length - 1], L.hE, M.pts[0], M.hS), K = { kind: 'link', pts: pts, cum: cumOf(pts), from: L, to: M, J: J, turn: turn, cars: [], res: 0, conf: [], max: turn === 0 ? Math.min(L.max, M.max) : turn === 2 ? 4 : 6.5 }; K.len = K.cum[K.cum.length - 1]; L.links.push(K); J.links.push(K); links.push(K); made++; };
      var outs = J.out.map(function (M) { var cr = L.hE[0] * M.hS[1] - L.hE[1] * M.hS[0], dt = L.hE[0] * M.hS[0] + L.hE[1] * M.hS[1], a = Math.atan2(cr, dt); return { M: M, a: a, uturn: M.seg === L.seg }; });
      var hasL = outs.some(function (o) { return !o.uturn && o.a < -.6 && o.a > -2.6; }), hasR = outs.some(function (o) { return o.a > .6 && o.a < 2.6; }), hasS = outs.some(function (o) { return Math.abs(o.a) < .6; });
      if (al.L && !hasL && !al.S && !al.U) { al = { S: 1 }; }   // a left-only lane where no road goes left: it goes straight
      /* the register's arrows can leave out a way the junction offers - its right-turn lane painted on a slip road that OSM
         folds into the main road, so the row read across holds only the lefts. A way no lane of the approach may take and
         no arrow forbids goes to the lane nearest it: the outermost for right (in place of a left, if other lanes still
         turn left), the first for left */
      var sib = J.in.filter(function (M) { return M.seg === L.seg && M.rev === L.rev; }), un = {}, bans = L.ban || '';
      if (sib.some(function (M) { return M.arw; })) { sib.forEach(function (M) { var q = allowed(M, J); for (var k in q) un[k] = 1; });
        if (hasR && !un.R && bans.indexOf('R') < 0 && L.i === L.n - 1) { if (al.L && sib.filter(function (M) { return allowed(M, J).L; }).length > 1) al = { R: 1 }; else al.R = 1; }
        if (hasL && !un.L && bans.indexOf('L') < 0 && L.i === 0) al.L = 1;
        if (hasS && !un.S && bans.indexOf('S') < 0 && L.i === L.n - 1 && !(hasR && !un.R)) al.S = 1; }
      outs.forEach(function (o) { var M = o.M, a = o.a, turn = Math.abs(a) < .6 ? 0 : Math.abs(a) > 2.6 ? 2 : a > 0 ? 1 : -1;
        if (turn === 2) { if (al.U && L.arw && M.ei === 0 && len2(L.pts[L.pts.length - 1], M.pts[0]) < 40) addLink(M, 2); return; }   // only where a U-turn arrow is painted
        if (o.uturn) return;
        if (turn === 0 && al.S && M.ei === Math.min(Math.max(0, L.ei - (J.sig4 && L.en >= 3 ? 1 : 0)), M.en - 1)) addLink(M, 0);
        else if (turn === 1 && al.R && M.ei === M.en - 1) addLink(M, 1);
        else if (turn === -1 && al.L && M.ei === 0) addLink(M, -1); });
      L.allow = al;
      if (!made) { var cand = outs.filter(function (o) { return !o.uturn; }).sort(function (a, b) { return Math.abs(a.a) - Math.abs(b.a); })[0] || outs[0]; if (cand) addLink(cand.M, cand.uturn ? 2 : 0); } });
    /* a car waiting at a lane's end must not stand in another move's way: its body there (front 1.35 m short of the end,
       4.9 m long) is tried against every other move through the junction, and where one passes over it the lane is cut
       back until it is clear (OSM's lines, and the guessed junctions round Gwanghwamun, can put the end of one road's
       lane across another's path) - the moves out of that lane are then drawn again from its new end */
    J.in.forEach(function (L) { var others = J.links.filter(function (k) { return k.from !== L; }); if (!others.length || !L.links.length) return;
      var busy = function (len) { var e = posOn(L, len - 1.35 - 2.45), B = obb(e, 4.9 + .4, 1.86 + 2 * (.93 + .25)); return others.some(function (k) { return k.pts.some(function (p) { return hits(B, { x: p[0], y: p[1], ux: 1, uy: 0, l: .01, w: .01 }); }); }); };
      var len = L.len; while (len > 10 && busy(len) && L.len - len < 12) len -= .5; if (len === L.len || busy(len)) return;
      L.pts = cut(L.pts, 0, len); L.cum = cumOf(L.pts); L.len = L.cum[L.cum.length - 1]; L.hE = dirAt(L.pts, true); L.cutBack = true;
      L.links.forEach(function (k) { k.pts = bez(L.pts[L.pts.length - 1], L.hE, k.to.pts[0], k.to.hS); k.cum = cumOf(k.pts); k.len = k.cum[k.cum.length - 1]; }); });
    // which moves cross or merge: any two points closer than 2 m, unless both leave the same lane
    for (var i = 0; i < J.links.length; i++) for (var j = i + 1; j < J.links.length; j++) { var a = J.links[i], b = J.links[j]; if (a.from === b.from) continue; var hit = a.to === b.to;
      for (var p = 0; p < a.pts.length && !hit; p += 1) for (var q = 0; q < b.pts.length; q += 1) if (Math.abs(a.pts[p][0] - b.pts[q][0]) < 3.4 && Math.abs(a.pts[p][1] - b.pts[q][1]) < 3.4 && Math.hypot(a.pts[p][0] - b.pts[q][0], a.pts[p][1] - b.pts[q][1]) < 3.4) { hit = true; break; }   /* paths closer than two car widths and a margin (a turning car sweeps wider than its path) */
      if (hit) { a.conf.push(b); b.conf.push(a); } }
    // two signal phases, by the direction traffic comes in
  })(_a24[_f24], _f24); }
  /* ---------- signal plans ----------
     Seoul's signals have no open timing data (the city opened signal states to navigation firms only), so each junction
     gets the plan the police's rules give it, as in the main game:
       - an avenue crossing (two axes, an approach of two or more lanes each way): four phases, straight first then a
         protected left arrow ("선직진 후좌회전"): axis A straight+right, A left arrow, axis B straight+right, B left arrow;
       - otherwise two phases, a left turn on the green giving way to traffic coming the other way (비보호 좌회전).
     Green: long enough to cross on foot - 7 s to step off and 1 s a metre of crosswalk (Seoul's rule), 15 s at least;
     the left arrow 12 s; amber 3 s; all red 2 s. Offsets: junctions along an axis are staggered by distance at 50 km/h,
     so a car let through one green meets the next. */
  var Y = 3, AR = 2, ARROW = 12;
  for (var _f25 = 0, _a25 = junctions, _a25n = _a25.length; _f25 < _a25n; _f25++) { if (late()) yield; (function (J) { if (!J.sig || !J.in.length) { J.sig = false; return; }
    var ref = null; J.in.forEach(function (L) { if (!ref || L.n > ref.n) ref = L; }); ref = ref.hE;
    J.in.forEach(function (L) { L.ph = Math.abs(L.hE[0] * ref[0] + L.hE[1] * ref[1]) > .7 ? 0 : 1; });
    var w = [0, 0], big = [0, 0]; J.in.forEach(function (L) { w[L.ph] += L.seg.lw; if (L.n >= 2) big[L.ph] = 1; });
    J.four = big[0] && big[1] && J.in.some(function (L) { return L.links.some(function (k) { return k.turn === -1; }); });
    var gA = Math.max(15, 7 + w[1]), gB = Math.max(15, 7 + w[0]);   // axis A's green: people cross axis B's roads
    J.plan = J.four ? [['A', gA], ['Ya', Y], ['AL', ARROW], ['YaL', Y], ['R', AR], ['B', gB], ['Yb', Y], ['BL', ARROW], ['YbL', Y], ['R', AR]] : [['A', gA], ['Ya', Y], ['R', AR], ['B', gB], ['Yb', Y], ['R', AR]];
    J.cyc = J.plan.reduce(function (a, q) { return a + q[1]; }, 0); J.t0 = ((J.c[0] * ref[0] + J.c[1] * ref[1]) / 14 % J.cyc + J.cyc) % J.cyc; })(_a25[_f25], _f25); }
  for (var _f26 = 0, _a26 = lanes, _a26n = _a26.length; _f26 < _a26n; _f26++) { if (late()) yield; (function (L) { var J = L.B; L.noOpp = !J.in.some(function (M) { return M !== L && M.ph === L.ph && M.hE[0] * L.hE[0] + M.hE[1] * L.hE[1] < -.7; }); })(_a26[_f26], _f26); }
  function phaseOf(J, T) { var t = (T + J.t0) % J.cyc; for (var i = 0; i < J.plan.length; i++) { if (t < J.plan[i][1]) return [J.plan[i][0], J.plan[i][1] - t]; t -= J.plan[i][1]; } return ['R', 1]; }
  /* the light a move sees: straight and right on its axis' green; left on its arrow at a four-phase junction, on the green
     (giving way) elsewhere. 'G' / 'Y' / 'R' */
  function lightFor(L, turn, T) { var J = L.B; if (!J.sig) return 'G'; var ph = phaseOf(J, T)[0], ax = L.ph === 0 ? 'A' : 'B', y = L.ph === 0 ? 'Ya' : 'Yb';
    /* the stem of a T (no road facing it) turns left on its own green as well as the arrow: nothing comes the other way */
    if ((turn === -1 || (turn === 2 && L.arw && /L/.test(L.arw.set))) && J.four) { if (L.noOpp && turn === -1) return ph === ax || ph === ax + 'L' ? 'G' : ph === y || ph === y + 'L' ? 'Y' : 'R'; return ph === ax + 'L' ? 'G' : ph === y + 'L' ? 'Y' : 'R'; }
    return ph === ax ? 'G' : ph === y ? 'Y' : 'R'; }
  function light(L, T) { return lightFor(L, 0, T); }
  RR.light = light; RR.lightFor = lightFor; RR.phaseOf = phaseOf;

  /* a junction's paving: the hull of its road ends where the paths through it fill that; where they leave much of it
     bare (a grass island between two roads meeting at a slant) or it would run over a building, only the paths themselves, a lane and a half wide */
  function inPoly(x, y, pg) { var o = false; for (var i = 0, j = pg.length - 1; i < pg.length; j = i++) { var a = pg[i], b = pg[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) o = !o; } return o; }
  function nearLine(x, y, pts, r) { for (var i = 1; i < pts.length; i++) { var p = pts[i - 1], q = pts[i], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / l2)), ex = p[0] + dx * t - x, ey = p[1] + dy * t - y; if (ex * ex + ey * ey < r * r) return true; } return false; }
  for (var _f27 = 0, _a27 = junctions, _a27n = _a27.length; _f27 < _a27n; _f27++) { if (late()) yield; (function (J) { J.ribs = null; if (J.hull.length < 3) return; var mn = [1e9, 1e9], mx = [-1e9, -1e9]; J.hull.forEach(function (p) { mn[0] = Math.min(mn[0], p[0]); mn[1] = Math.min(mn[1], p[1]); mx[0] = Math.max(mx[0], p[0]); mx[1] = Math.max(mx[1], p[1]); });
    var mySegs = segs.filter(function (s) { return s.A === J || s.B === J; }), tot = 0, cov = 0;
    var inB = 0; for (var x = mn[0] + 1; x < mx[0]; x += 2) for (var y = mn[1] + 1; y < mx[1]; y += 2) { if (!inPoly(x, y, J.hull)) continue; tot++; if (isB(x, y)) inB++;
      if (J.links.some(function (k) { return nearLine(x, y, k.pts, LW * .9 + .5); }) || mySegs.some(function (s) { return nearLine(x, y, s.pts, s.w / 2 + .5); })) cov++; }
    if ((tot > 20 && cov / tot < .85) || inB > 1) J.ribs = J.links.map(function (k) { return k.pts; }); })(_a27[_f27], _f27); }
  RR.ribJs = function () { return junctions.filter(function (J) { return J.ribs; }).map(function (J) { return J.c; }); };
  var paved = function (J) { return J.hull.length > 2 && !J.ribs; };

  /* ---------- the buildings OSM is missing ----------
     Seoul's register (서울시 건물 태양에너지 등급도 2018, OA-15944: every building's place, floors and footprint area) fills
     the quarters OSM left bare (tools/seoul_fill.py keeps only those not inside an OSM footprint). Each is raised as a
     block of its own area - a rectangle 1 to 1.6 times as deep as wide, square to its nearest road - its floors at 3.3 m.
     Its outline is not in the register, so where its corner would fall inside a neighbour it is made smaller (to 60 %),
     else left out; the rule below then keeps it off the roads like any other building. */
  (function () { var gb = D.gb || []; if (!gb.length) return; var CELL = 20, G = {}, put = function (P, n) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; P.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
      for (var i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (var j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) (G[i + ',' + j] = G[i + ',' + j] || []).push(P); };
    D.blds.forEach(function (b) { put(b.p); });
    var hit = function (x, y) { var l = G[Math.floor(x / CELL) + ',' + Math.floor(y / CELL)] || []; for (var i = 0; i < l.length; i++) if (inPoly(x, y, l[i])) return true; return false; };
    var SG = {}; segs.forEach(function (s) { for (var i = 1; i < s.pts.length; i++) { var a = s.pts[i - 1], b = s.pts[i], L = len2(a, b); for (var d = 0; d <= L; d += 8) { var x = a[0] + (b[0] - a[0]) * d / (L || 1), y = a[1] + (b[1] - a[1]) * d / (L || 1); (SG[Math.floor(x / 40) + ',' + Math.floor(y / 40)] = SG[Math.floor(x / 40) + ',' + Math.floor(y / 40)] || []).push([x, y, (b[0] - a[0]) / (L || 1), (b[1] - a[1]) / (L || 1)]); } } });
    var dirAtP = function (x, y) { var best = null, bd = 1e9, cx0 = Math.floor(x / 40), cy0 = Math.floor(y / 40); for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (SG[(cx0 + i) + ',' + (cy0 + j)] || []).forEach(function (q) { var d = (q[0] - x) * (q[0] - x) + (q[1] - y) * (q[1] - y); if (d < bd) { bd = d; best = q; } }); return best ? [best[2], best[3]] : [1, 0]; };
    var added = 0; gb.sort(function (a, b) { return b[2] - a[2]; }).forEach(function (q, k) {   /* the big ones first: a small one gives way */
      var u = dirAtP(q[0], q[1]), v = [-u[1], u[0]], asp = 1 + ((k * 2654435761 >>> 0) % 60) / 100, w = Math.sqrt(q[2] / asp), dpt = w * asp;
      for (var sc = 1; sc >= .6; sc -= .2) { var hw = w * sc / 2, hd = dpt * sc / 2, P = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(function (c) { return [q[0] + u[0] * c[0] + v[0] * c[1], q[1] + u[1] * c[0] + v[1] * c[1]]; });
        if (P.some(function (p) { return hit(p[0], p[1]); }) || hit(q[0], q[1])) continue;
        var b = { p: P, h: q[3] * 3.3, k: q[3] <= 5 ? 'residential' : 'yes', nm: '', reg: 1 }; D.blds.push(b); put(P); added++; return; } });
    RR.regAdded = added; })();

if (late()) yield;
(window.TM = window.TM || []).push(['moves+signals', performance.now()]);
  /* ---------- a building never stands on a road ----------
     OSM's footprints and its road lines are drawn by different people from different photographs, and in the old streets
     (Jongno's alleys, Euljiro, Seochon) a footprint often reaches over the asphalt as the game lays it out, though the
     lanes were already narrowed to the buildings above. So the rule is kept by cutting: no part of a building may lie on
     a road's carriageway (and 0.8 m beyond its edge) or on a paved junction. Each footprint that does loses exactly that
     part - the carriageway is taken a stretch at a time as a rectangle (the junction as its hull), and the footprint minus
     a convex shape is the pieces outside each of its edges in turn, so a building across a road keeps both sides. Roads
     in a tunnel or through a building (building_passage) are left alone. */
  yield* (function* () {
    var M = .8, CELL = 30, H = {}, shapes = [];   /* 0.8 m: the kerb and a strip of footway at least */
    var clipHP = function (P, nx, ny, c) { var out = []; for (var i = 0; i < P.length; i++) { var A = P[i], B = P[(i + 1) % P.length], da = A[0] * nx + A[1] * ny - c, db = B[0] * nx + B[1] * ny - c; if (da >= 0) out.push(A); if ((da >= 0) !== (db >= 0)) { var t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } return out; };
    var area = function (P) { return P.length < 3 ? 0 : Math.abs(ringArea(P)); };
    var thinW = function (P) { var d = 0; for (var i = 0; i < P.length; i++) for (var j = i + 1; j < P.length; j++) d = Math.max(d, len2(P[i], P[j])); return d ? area(P) / d : 0; };   /* about how wide it is across its length: area over its longest span (a w x L strip: nearly w) */
    /* a convex shape: its corners and, for each edge, the inward normal and offset */
    var convex = function (C) { var cx0 = 0, cy0 = 0; C.forEach(function (p) { cx0 += p[0]; cy0 += p[1]; }); cx0 /= C.length; cy0 /= C.length; var E = [], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (var i = 0; i < C.length; i++) { var A = C[i], B = C[(i + 1) % C.length], l = len2(A, B); if (l < .01) continue; var nx = -(B[1] - A[1]) / l, ny = (B[0] - A[0]) / l; if ((cx0 - A[0]) * nx + (cy0 - A[1]) * ny < 0) { nx = -nx; ny = -ny; } E.push([nx, ny, A[0] * nx + A[1] * ny]); }
      C.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }); return { E: E, bb: [x0, y0, x1, y1] }; };
    var add = function (C) { var c = convex(C); if (c.E.length < 3) return; var n = shapes.length; shapes.push(c); for (var i = Math.floor(c.bb[0] / CELL); i <= Math.floor(c.bb[2] / CELL); i++) for (var j = Math.floor(c.bb[1] / CELL); j <= Math.floor(c.bb[3] / CELL); j++) (H[i + ',' + j] = H[i + ',' + j] || []).push(n); };
    var strip = function (pts, hw) { for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], L = len2(a, b); if (L < .05) continue; var ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux, ex = Math.min(hw, 2);   /* each stretch a little longer, so the stretches overlap at a bend */
        add([[a[0] - ux * ex + nx * hw, a[1] - uy * ex + ny * hw], [b[0] + ux * ex + nx * hw, b[1] + uy * ex + ny * hw], [b[0] + ux * ex - nx * hw, b[1] + uy * ex - ny * hw], [a[0] - ux * ex - nx * hw, a[1] - uy * ex - ny * hw]]); } };
    segs.forEach(function (s) { if (!s.r.tn) { strip(s.pts, s.w / 2 + M); s.bands.forEach(function (b) { b.clip.forEach(add); }); } });
    junctions.forEach(function (J) { if (J.ribs) J.ribs.forEach(function (pts) { strip(pts, LW * .8 + M); }); else if (paved(J)) { var hh = hull(J.hull.map(function (p) { return [p[0], p[1]]; })), mx = 0, my = 0; hh.forEach(function (p) { mx += p[0]; my += p[1]; }); mx /= hh.length; my /= hh.length; add(hh.map(function (p) { var l = Math.hypot(p[0] - mx, p[1] - my) || 1; return [p[0] + (p[0] - mx) / l * M, p[1] + (p[1] - my) / l * M]; })); } });   /* the hull and M round it */
    var minus = function (P, c) { var inside = P; for (var k = 0; k < c.E.length && inside.length > 2; k++) inside = clipHP(inside, c.E[k][0], c.E[k][1], c.E[k][2]); if (area(inside) < .3) return null;   /* it does not reach in */
      var out = [], rest = P; c.E.forEach(function (e) { if (rest.length < 3) return; var o = clipHP(rest, -e[0], -e[1], -e[2]); if (area(o) >= 1) out.push(o); rest = clipHP(rest, e[0], e[1], e[2]); }); return out; };
    var nb = [], cut = 0, lost = 0;
    for (var _f3 = 0, _a3 = D.blds, _a3n = _a3.length; _f3 < _a3n; _f3++) { if (late()) yield; (function (b) { if (b.k === 'roof' && !(b.h > 9)) { nb.push(b); return; }   // a canopy stands over the road on posts
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; b.p.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
      var seen = {}, cand = []; for (var i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (var j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) (H[i + ',' + j] || []).forEach(function (n) { if (seen[n]) return; seen[n] = 1; var c = shapes[n]; if (c.bb[0] < x1 && c.bb[2] > x0 && c.bb[1] < y1 && c.bb[3] > y0) cand.push(c); });
      var polys = [b.p.map(function (p) { return [p[0], p[1]]; })], changed = false, a0 = area(polys[0]);
      cand.forEach(function (c) { var next = []; polys.forEach(function (P) { var r = minus(P, c); if (r === null) next.push(P); else { changed = true; r.forEach(function (q) { next.push(q); }); } }); polys = next; });
      var hb = b.h || (parseFloat(b.lv) || 0) * 3.3; if (!changed) { if (thinW(b.p) >= (hb > 8 ? 2.5 : 1.2)) nb.push(b); else lost++; return; } cut++;   /* a footprint under 1.2 m across is no building (a sliver where two registers' outlines overlap, a wall drawn as one), nor one under 2.5 m that stands three floors and more */
      polys = polys.filter(function (P) { return area(P) >= 4 && thinW(P) >= 2.5; }); if (!polys.length) { lost++; return; }   /* nor what the road leaves of one under 2.5 m across: a strip 1 m wide and 10-30 m tall stood at the kerb, grey across the view and a trap the taxi could not back out of (난계로17길) */
      var big = polys.reduce(function (m, P) { return area(P) > area(m) ? P : m; }, polys[0]);
      polys.forEach(function (P) { var c2 = {}; for (var k in b) c2[k] = b[k]; c2.p = P; c2.cut = 1; if (P !== big) c2.nm = ''; nb.push(c2); }); })(_a3[_f3], _f3); }
    D.blds = nb; RR.bldCut = { cut: cut, gone: lost };
    /* walls (OSM barrier=wall, often drawn straight across a street's mouth) keep the same rule: a wall stops where the
       road begins - each wall is cut into the runs that lie off every road and junction (sampled every 0.5 m) */
    var inShape = function (x, y) { var l = H[Math.floor(x / CELL) + ',' + Math.floor(y / CELL)] || []; for (var i = 0; i < l.length; i++) { var c = shapes[l[i]], ok = true; for (var k = 0; k < c.E.length; k++) if (x * c.E[k][0] + y * c.E[k][1] - c.E[k][2] < 0) { ok = false; break; } if (ok) return true; } return false; };
    var nw = [], wcut = 0, wcutAt = []; (D.walls || []).forEach(function (w) { var run = [], cutw = false, flush = function () { if (run.length > 1) nw.push(run); run = []; };
      for (var i = 1; i < w.length; i++) { var a = w[i - 1], b = w[i], L = len2(a, b), n = Math.max(1, Math.ceil(L / .5)); for (var j = (i === 1 ? 0 : 1); j <= n; j++) { var p = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]; if (inShape(p[0], p[1])) { cutw = true; flush(); } else if (!run.length || j === n || j === 0) run.push(p); else if (j % 4 === 0) run.push(p); } }
      flush(); if (cutw) { wcut++; wcutAt.push(w[0]); } }); D.walls = nw; RR.wallCut = wcut; RR.wallCutAt = wcutAt;
  })();

if (late()) yield;
(window.TM = window.TM || []).push(['roads+lanes+junctions+clip', performance.now()]);   // ---------- the ground: what is solid, what is road (a 1 m raster for the taxi) ----------
  var GW = D.w, GH = D.h, cv = document.createElement('canvas'); cv.width = GW; cv.height = GH; var cx = cv.getContext('2d');
  cx.fillStyle = 'rgb(255,0,0)'; cx.fillRect(0, 0, GW, GH); cx.lineCap = 'round'; cx.lineJoin = 'round';
  /* buildings first, the roads over them: whatever is left, a road is always open to drive */
  cx.fillStyle = 'rgb(0,0,0)'; D.blds.forEach(function (b) { if (b.k === 'roof' && !(b.h > 9)) return; cx.beginPath(); b.p.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.closePath(); cx.fill(); });
  for (var _f28 = 0, _a28 = segs, _a28n = _a28.length; _f28 < _a28n; _f28++) { if (late()) yield; (function (s) { cx.strokeStyle = 'rgb(128,0,0)'; cx.lineWidth = s.w + .6; cx.beginPath(); s.pts.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.stroke();
    cx.fillStyle = 'rgb(128,0,0)'; s.bands.forEach(function (b) { b.road.forEach(function (Q) { cx.beginPath(); Q.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.closePath(); cx.fill(); }); }); })(_a28[_f28], _f28); }
  for (var _f29 = 0, _a29 = junctions, _a29n = _a29.length; _f29 < _a29n; _f29++) { if (late()) yield; (function (J) { if (J.ribs) J.ribs.forEach(function (pts) { cx.strokeStyle = 'rgb(128,0,0)'; cx.lineWidth = LW * 1.6; cx.beginPath(); pts.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.stroke(); }); if (paved(J)) { cx.fillStyle = 'rgb(128,0,0)'; cx.beginPath(); J.hull.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.closePath(); cx.fill(); } })(_a29[_f29], _f29); }
  cx.strokeStyle = 'rgb(0,0,0)'; cx.lineWidth = 1; (D.walls || []).forEach(function (w) { cx.beginPath(); w.forEach(function (p, i) { if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.stroke(); });   /* a wall is solid to the taxi */
  if (late()) yield;
  var ras = cx.getImageData(0, 0, GW, GH).data; cv = null;
  function ground(x, y) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= GW || y >= GH) return 0; return ras[(y * GW + x) * 4]; }   // 0 building / outside, 128 road, 255 open ground
  // nearest road name (spatial hash of segment points every 6 m)
  if (late()) yield;
  var hash = {}; segs.forEach(function (s) { var c = cumOf(s.pts), L = c[c.length - 1]; for (var d = 0; d <= L; d += 6) { var p = cut(s.pts, d, d + .01)[0], k = Math.floor(p[0] / 25) + ',' + Math.floor(p[1] / 25); (hash[k] = hash[k] || []).push([p, s]); } });
  /* the raised road surfaces over a point: [height, road or junction] for each deck there (the street below is not listed) */
  var EJ = null;
  function decksAt(x, y, pad) { pad = pad || 0; var out = [], seen = new Set(); for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (hash[(Math.floor(x / 25) + i) + ',' + (Math.floor(y / 25) + j)] || []).forEach(function (q) { var o = q[1]; if (seen.has(o)) return; seen.add(o); if (distLine(x, y, o.pts) < o.w / 2 + pad) out.push([hSeg(o, x, y), o]); });
    if (!EJ) EJ = junctions.filter(function (J) { return !J.dead; }); EJ.forEach(function (J) { if (len2(J.c, [x, y]) < J.r + pad && (!J.hull || J.hull.length < 3 || inPoly(x, y, J.hull) || len2(J.c, [x, y]) < LW + pad)) out.push([Math.abs(jhr(J)) > .4 ? J.h : TH(x, y) + jhr(J), J]); }); return out; }   /* (a junction on the land: the land's slope, as it is drawn - not its nodes' mean, which tipped the taxi in and out of it) */
  RR.decksAt = decksAt;
  function roadAt(x, y) { var best = null, bd = 400; for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (hash[(Math.floor(x / 25) + i) + ',' + (Math.floor(y / 25) + j)] || []).forEach(function (q) { var d = (q[0][0] - x) * (q[0][0] - x) + (q[0][1] - y) * (q[0][1] - y); if (d < bd) { bd = d; best = q[1]; } }); return best; }

  /* ---------- Cheonggyecheon: a stream sunk below the street ----------
     Seoul's figures for the restored stream (서울시설공단): the high revetment 3-7 m, the low one 1-3.7 m, a walkway on the
     berm along it, the walk surfaced with hardened yellow earth; about 40 cm of water. Here: the street-level edge, a
     granite wall down 4.2 m to the walkway, the walkway as wide as the room to the road allows (2-8 m), a 0.8 m low wall
     to the water, the water 0.4 m deep. OSM maps only the water; the channel is cut round it. Long thin water (over 300 m
     round) is taken for the stream; ponds stay ponds */
  var DEEP = 4.2, LOW = .8, chans = [];
  function ringArea(r) { var a = 0; for (var i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; }
  function clipBox(r) { var edges = [[0, 1, 0], [0, -1, -GH], [1, 0, 0], [-1, 0, -GW]], out = r; edges.forEach(function (E) { var inp = out; out = []; for (var i = 0; i < inp.length; i++) { var A = inp[i], B = inp[(i + 1) % inp.length], da = A[0] * E[0] + A[1] * E[1] - E[2], db = B[0] * E[0] + B[1] * E[1] - E[2];
      if (da >= 0) out.push(A); if ((da >= 0) !== (db >= 0)) { var t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } }); return out; }
  (D.water || []).forEach(function (w0) { var per = 0; for (var i = 0; i < w0.length; i++) per += len2(w0[i], w0[(i + 1) % w0.length]); if (per < 300 || w0.length < 6) return;
    var w = clipBox(w0); if (w.length < 4) return; var per2 = 0; for (var i4 = 0; i4 < w.length; i4++) per2 += len2(w[i4], w[(i4 + 1) % w.length]); if (4 * Math.PI * Math.abs(ringArea(w)) / (per2 * per2) > .15 || 2 * Math.abs(ringArea(w)) / per2 > 30) return;   /* nor a river: a stream is under 30 m across (twice its area over its perimeter) */   /* a stream is long and thin; a pond (Gyeonghoeru's) is not */
    var sg = ringArea(w) > 0 ? 1 : -1, n = w.length;
    var nrm = w.map(function (p, i) { var a = w[(i - 1 + n) % n], b = w[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l * sg, -dx / l * sg]; });
    // which way is out: the side away from the polygon's middle
    var cxm = 0, cym = 0; w.forEach(function (p) { cxm += p[0]; cym += p[1]; }); cxm /= n; cym /= n;
    var test = w[0], tn = nrm[0]; if (Math.hypot(test[0] + tn[0] - cxm, test[1] + tn[1] - cym) < Math.hypot(test[0] - tn[0] - cxm, test[1] - tn[1] - cym)) nrm = nrm.map(function (v) { return [-v[0], -v[1]]; });
    var gap = w.map(function (p, i) { var e = .5; for (; e < 14; e += .5) { var x = Math.floor(p[0] + nrm[i][0] * e), y = Math.floor(p[1] + nrm[i][1] * e); if (x < 0 || y < 0 || x >= GW || y >= GH) break; var v = ras[(y * GW + x) * 4]; if (v !== 255) break; } return e; });
    var walk = gap.map(function (g2) { return Math.max(2, Math.min(8, g2 - 3.4 - .5)); }); for (var it = 0; it < 3; it++) walk = walk.map(function (v, i) { return (walk[(i - 1 + n) % n] + v * 2 + walk[(i + 1) % n]) / 4; });
    var lowR = w.map(function (p, i) { return [p[0] + nrm[i][0] * .5, p[1] + nrm[i][1] * .5]; }), topR = w.map(function (p, i) { var d = .5 + walk[i]; return [p[0] + nrm[i][0] * d, p[1] + nrm[i][1] * d]; });
    chans.push({ water: w, low: lowR, top: topR, src: w0 });
    // the taxi cannot drive into it: the channel is solid in the ground map, but for the roads that bridge it
    var xs = topR.map(function (p) { return p[0]; }), ys = topR.map(function (p) { return p[1]; });
    for (var y = Math.max(0, Math.floor(Math.min.apply(null, ys))); y < Math.min(GH, Math.max.apply(null, ys)); y++) for (var x = Math.max(0, Math.floor(Math.min.apply(null, xs))); x < Math.min(GW, Math.max.apply(null, xs)); x++) { var k = (y * GW + x) * 4; if (ras[k] === 255 && inPoly(x + .5, y + .5, topR)) ras[k] = 0; } });
  RR.chans = chans;
  /* ---------- rivers: the Han and the wide streams sunk below the street ----------
     The Han's normal water level is about EL. 2.5 m at the Hangang bridge gauge, the riverside roads and parks stand
     about EL. 8-12 m (한강홍수통제소; 한강사업본부), so the water here is 7 m under the street; a stream wider than 30 m
     (Jungnangcheon, Anyangcheon, Tancheon...) 4 m. The banks are stone revetments sloping 1 in 1.5 to the water. Water
     is a river when it is over 30 m across (twice its area over its perimeter) and over 300 m round; a channel is taken
     above. Its islands keep their ground, with banks of their own. Roads over a river stand on bridges (drawn below). */
  if (late()) yield;
  var rivers = [], rmask = null;
  (D.water || []).forEach(function (w) { if (chans.some(function (c) { return c.src === w; })) return; var per = 0; for (var i = 0; i < w.length; i++) per += len2(w[i], w[(i + 1) % w.length]); if (per < 300 || w.length < 6) return;
    var A = Math.abs(ringArea(w)), wid = 2 * A / per; if (wid < 30) return; rivers.push({ ring: w, deep: w.sea ? 3 : wid > 150 ? 7 : 4, sea: !!w.sea }); });   /* the sea (region.js, from the coast): a sea wall about 3 m over the water, as along 해운대·광안리·부두 */
  var risl = [];
  if (rivers.length) { var mcv = document.createElement('canvas'); mcv.width = GW; mcv.height = GH; var mx2 = mcv.getContext('2d'); mx2.fillStyle = '#000'; mx2.fillRect(0, 0, GW, GH);
    var fillR = function (r, c) { mx2.fillStyle = c; mx2.beginPath(); r.forEach(function (p, i) { if (i) mx2.lineTo(p[0], p[1]); else mx2.moveTo(p[0], p[1]); }); mx2.closePath(); mx2.fill(); };
    rivers.forEach(function (R, i) { fillR(R.ring, 'rgb(' + (i + 1) + ',0,0)'); });
    (D.islands || []).forEach(function (r) { if (r.coast) { var sr = rivers.filter(function (R) { return R.sea; })[0]; if (sr) risl.push({ ring: r, deep: sr.deep, coast: 1 }); return; }   /* the land off the sea: an island of the sea (its first corner may lie on the region's edge) */
      var c = r[0], k = (Math.floor(c[1]) * GW + Math.floor(c[0])), md = mx2.getImageData(Math.max(0, Math.min(GW - 1, Math.floor(c[0]))), Math.max(0, Math.min(GH - 1, Math.floor(c[1]))), 1, 1).data[0]; if (md) risl.push({ ring: r, deep: rivers[md - 1].deep }); });
    risl.forEach(function (I) { fillR(I.ring, '#000'); });
    if (late()) yield; var md2 = mx2.getImageData(0, 0, GW, GH).data; rmask = new Uint8Array(GW * GH); for (var q = 0; q < GW * GH; q++) { if ((q & 262143) === 0 && late()) yield; rmask[q] = md2[q * 4]; }
    // the taxi cannot drive into the river: solid but for the roads (the bridges)
    /* but a junction on a bridge is all road (its paving is drawn as ribs, with open ground between) */
    mx2.fillStyle = '#000'; mx2.fillRect(0, 0, GW, GH); mx2.fillStyle = '#fff'; junctions.forEach(function (J) { if (J.hull.length > 2) { mx2.beginPath(); J.hull.forEach(function (p, i) { if (i) mx2.lineTo(p[0], p[1]); else mx2.moveTo(p[0], p[1]); }); mx2.closePath(); mx2.fill(); } });
    var jd = mx2.getImageData(0, 0, GW, GH).data; mcv = null; RR.bridgeJ = [];
    if (late()) yield; for (var q2 = 0; q2 < GW * GH; q2++) if (((q2 & 262143) !== 0 || !late() || (yield, true)) && rmask[q2] && ras[q2 * 4] === 255) ras[q2 * 4] = jd[q2 * 4] ? 128 : 0;
    junctions.forEach(function (J) { if (J.hull.length > 2 && riverAt(J.c[0], J.c[1])) RR.bridgeJ.push(J); }); }
  function riverAt(x, y) { x = Math.floor(x); y = Math.floor(y); if (!rmask || x < 0 || y < 0 || x >= GW || y >= GH) return null; var v = rmask[y * GW + x]; return v ? rivers[v - 1] : null; }
  RR.rivers = rivers; RR.riverAt = riverAt; RR.ground = ground;
  /* a park or a wood round a lake (일산호수공원 is mapped as one park over its lake): the grass is laid only off the water -
     the lake, sunk below the street as a river is, would otherwise be covered by it. Each of the area's triangles that
     reaches the water is cut in four, down to a few metres, and the pieces on the water left out */
  function polyDry(g, pts, y, col) { if (!rivers.length) return poly(g, pts, y, col); var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
    if (!rivers.some(function (R) { var b = R.bb || (R.bb = (function () { var a = R.ring.map(function (q) { return q[0]; }), c = R.ring.map(function (q) { return q[1]; }); return [Math.min.apply(null, a), Math.min.apply(null, c), Math.max.apply(null, a), Math.max.apply(null, c)]; })()); return b[0] < Math.max.apply(null, xs) && b[2] > Math.min.apply(null, xs) && b[1] < Math.max.apply(null, ys) && b[3] > Math.min.apply(null, ys); })) return poly(g, pts, y, col);
    var c = pts.map(function (p) { return new THR.Vector2(p[0], p[1]); }); if (THR.ShapeUtils.isClockWise(c)) c.reverse();
    var wet = function (x, z) { return !!riverAt(x, z); };
    var put = function (a, b, d, n) { var mx = (a[0] + b[0] + d[0]) / 3, mz = (a[1] + b[1] + d[1]) / 3, w = [wet(a[0], a[1]), wet(b[0], b[1]), wet(d[0], d[1]), wet(mx, mz)], k = w.filter(Boolean).length;
      var big = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - d[0], b[1] - d[1]), Math.hypot(d[0] - a[0], d[1] - a[1]));
      if (k === 0 && (big < 40 || n >= 6)) { g.tri([a[0], y, a[1]], [d[0], y, d[1]], [b[0], y, b[1]], col, UP); return; }
      if (k === 4 && (big < 40 || n >= 6)) return;
      if (n >= 7 || big < 2) { if (!w[3]) g.tri([a[0], y, a[1]], [d[0], y, d[1]], [b[0], y, b[1]], col, UP); return; }
      var ab = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bd = [(b[0] + d[0]) / 2, (b[1] + d[1]) / 2], da = [(d[0] + a[0]) / 2, (d[1] + a[1]) / 2];
      put(a, ab, da, n + 1); put(ab, b, bd, n + 1); put(da, bd, d, n + 1); put(ab, bd, da, n + 1); };
    THR.ShapeUtils.triangulateShape(c, []).forEach(function (t) { put([c[t[0]].x, c[t[0]].y], [c[t[1]].x, c[t[1]].y], [c[t[2]].x, c[t[2]].y], 0); }); }

if (late()) yield;
var gates = []; segs.forEach(function (s) { if (!s.r.ban) return; [[s.A, false], [s.B, true]].forEach(function (e) { var J = e[0]; if (J.dead || !segs.some(function (o) { return o !== s && !o.r.ban && (o.A === J || o.B === J); })) return;
    var line = e[1] ? s.pts.slice().reverse() : s.pts, d0 = Math.min(s.len * .5, (J.r || 6) + 4), q = cut(line, d0, d0 + .5), a = q[0], b = q[q.length - 1], l = len2(a, b) || 1; gates.push({ x: a[0], y: a[1], hx: (b[0] - a[0]) / l, hy: (b[1] - a[1]) / l, w: s.w + 1, s: s }); }); });
  RR.gates = gates;   /* the barriers into 남산's closed roads (above): where, which way is in, how wide */
(window.TM = window.TM || []).push(['ground+rivers', performance.now()]);   // ---------- traffic ----------
  var cars = [], taxi = { x: 0, y: 0, z: 0, gr: 0, a: 0, v: 0, steer: 0, gas: 0, brake: 0, hp: 1, knocks: 0 }, T = 0, CL = 4.9;
  /* spacing: stopped, 2.5 m bumper to bumper; moving, that plus 1.5 s of travel (about the "two-second" headway drivers
     are taught, 도로교통법 제19조's safe distance); braking 3 m/s2 as a rule, up to 7 in an emergency */
  var GAP0 = 2.5, HEAD = 1.5, DEC = 3;
  var lenOf = function (c) { return c.len || CL; };
  var room = function (c, o) { return (lenOf(c) + lenOf(o)) / 2 + GAP0; };
  function posOn(pc, s) { var c = pc.cum, i = 1; s = Math.max(0, Math.min(pc.len, s)); while (i < c.length - 1 && c[i] < s) i++; var a = pc.pts[i - 1], b = pc.pts[i], t = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return { x: a[0] + dx * t, y: a[1] + dy * t, hx: dx / l, hy: dy / l, z: pathZ(pc, s) }; }
  /* how high a lane or a move through a junction is at a distance along it (a raised road's; 0 on the street) */
  function laneZ(L, d) { if (!L.seg) return 0; if (L._hp !== L.pts) { L._hp = L.pts; L.hz = L.pts.map(function (p) { return hSeg(L.seg, p[0], p[1]); }); } var c = L.cum, i = 1; d = Math.max(0, Math.min(L.len, d)); while (i < c.length - 1 && c[i] < d) i++; var t = (d - c[i - 1]) / ((c[i] - c[i - 1]) || 1), a = L.pts[i - 1], b = L.pts[i]; if ((c[i] - c[i - 1]) > 6) return hSeg(L.seg, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); return L.hz[i - 1] + (L.hz[i] - L.hz[i - 1]) * t; }   /* (along a long straight piece the land's own height there: the land is not straight between a lane's points) */
  function pathZ(pc, d) { if (pc.kind === 'link') { var a = laneZ(pc.from, pc.from.len), b = laneZ(pc.to, 0); return a === b ? a : a + (b - a) * Math.max(0, Math.min(1, d / (pc.len || 1))); } return pc.seg ? laneZ(pc, d) : 0; }
  var zOff = function (a, b) { return Math.abs((a || 0) - (b || 0)) > 3; };   /* one on a deck, the other under it: not in each other's way */
  function pickNext(L) { if (!L.links.length) return null; var w = L.links.map(function (k) { return (k.to.seg.r.ban && !L.seg.r.ban ? .0001 : 1) * (k.turn === 0 ? 3 : k.turn === 2 ? .15 : 1); }), tot = w.reduce(function (a, b) { return a + b; }, 0), r = Math.random() * tot; for (var i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return L.links[i]; } return L.links[0]; }
  /* a car turned into a lane painted for U-turns only (left turns all land in the first lane) moves over a lane at once,
     as a driver would ahead of the junction, when the next lane has room there - out of the taxi's sight */
  function laneOver(c, pc, s) { if (pc.kind !== 'lane' || !pc.links.length || pc.links.some(function (k) { return k.turn !== 2; }) || Math.random() < .15) return pc;
    var M = lanes.filter(function (o) { return o.seg === pc.seg && o.rev === pc.rev && o.i === pc.i + 1; })[0], q = posOn(pc, s);
    if (!M || Math.hypot(q.x - taxi.x, q.y - taxi.y) < 70 || M.cars.some(function (o) { return Math.abs(o.s - s) < 9; })) return pc; return M; }
  function enter(c, pc, s) { if (c.p) { var i = c.p.cars.indexOf(c); if (i >= 0) c.p.cars.splice(i, 1); } pc = laneOver(c, pc, s); c.p = pc; c.s = s; pc.cars.push(c); c.pkt = null; if (pc.kind === 'lane') { c.next = pickNext(pc.pk && s < pc.pk.split - 2 ? { links: pc.links.concat(pc.pk.links) } : pc); c.go = false; if (pc.pk && c.next && c.next.from === pc.pk) c.pkt = pc.pk; } }   /* a car meaning to take a move from the pocket beside its lane moves into it where it opens */
  /* where a car is put: on a lane within 240 m of the taxi, main roads more often than side streets (as traffic is), clear
     of every car there; a car put back during play (one that wandered off or stood stuck) goes only where the player
     cannot see it appear - behind the camera, or with a building between - and no nearer than 40 m */
  var KW = { primary: 4, secondary: 3, tertiary: 2, primary_link: 1.5, secondary_link: 1.5, tertiary_link: 1, residential: .6, unclassified: .6, living_street: .3 };
  function hidden(q) { if (!cam) return true; var cx = cam.position.x, cz = cam.position.z, fx = q.x - cx, fz = q.y - cz, d = Math.hypot(fx, fz) || 1, dir = new THR.Vector3(); cam.getWorldDirection(dir);
    if ((fx * dir.x + fz * dir.z) / (d * (Math.hypot(dir.x, dir.z) || 1)) < .2) return true;   // behind, or well off to the side of, the view
    for (var t = 3; t < d - 3; t += 2) if (ground(cx + fx / d * t, cz + fz / d * t) === 0) return true; return false; }   // a building in between
  /* every 6 m of lane, a main road's counted more: the places a car may be put, worked out once and kept on a 100 m grid;
     the ring round the taxi is taken from the grid when the taxi has moved 50 m (it was worked out afresh, over every lane
     of the region, each time a car was put back - tens of milliseconds, felt as a stutter) */
  var spGrid = null, spPool = null;
  function spawnPool(R) { var key = Math.round(taxi.x / 50) + ',' + Math.round(taxi.y / 50); if (spPool && spPool.key === key) return spPool;
    if (!spGrid) { spGrid = {}; lanes.forEach(function (L) { if (L.len < 12 || L.seg.r.k === 'service' || L.seg.r.ban) return; var w = KW[L.seg.r.k] || .5;
      for (var s0 = 4; s0 < L.len - 4; s0 += 6) { if (L.pocket && s0 < L.split + 6) continue; var q0 = posOn(L, s0), gk = Math.floor(q0.x / 100) + ',' + Math.floor(q0.y / 100); (spGrid[gk] = spGrid[gk] || []).push([L, s0, q0.x, q0.y, w]); } }); }
    var pool = [], tot = 0, gx = Math.floor(taxi.x / 100), gy = Math.floor(taxi.y / 100), n = Math.ceil(R / 100);
    for (var i = -n; i <= n; i++) for (var j = -n; j <= n; j++) (spGrid[(gx + i) + ',' + (gy + j)] || []).forEach(function (p) { if (Math.hypot(p[2] - taxi.x, p[3] - taxi.y) > R) return; tot += p[4]; pool.push([p[0], tot, p[1]]); });
    spPool = { key: key, pool: pool, tot: tot }; return spPool; }
  function spawn(c, near) { var R = 450, SP = spawnPool(R), pool = SP.pool, tot = SP.tot;
    for (var t = 0; t < 240 && pool.length; t++) { var r = Math.random() * tot, k = 0; if (t >= 120) k = (Math.random() * pool.length) | 0; else while (pool[k][1] < r) k++; var L = pool[k][0], s = Math.max(4, Math.min(L.len - 4, pool[k][2] + Math.random() * 6 - 3)), q = posOn(L, s);   /* the second half of the tries any place alike: the main roads may be full */
      var d = Math.hypot(q.x - taxi.x, q.y - taxi.y); if (d > R || d < (near ? 40 : 25)) continue; if (near && t % 120 < 90 && !hidden(q)) continue; if (near && t % 120 >= 90 && d < 150) continue;   // seen from here only far off, if nowhere hidden will do
      if (L.cars.some(function (o) { return Math.abs(o.s - s) < (lenOf(o) + lenOf(c)) / 2 + 4 || (near && o.v < 1); }) || (near && L.len - s < 35)) continue;   /* not into a queue, nor just behind a stop line: a car put there would only lengthen a jam */ var me = obb(q, lenOf(c) + 4, (c.wd || 1.86) + 1); if (cars.some(function (o) { return o !== c && o.q && !zOff(o.q.z, q.z) && hits(me, obb(o.q, lenOf(o), o.wd || 1.86)); })) continue;
      c.v = 0; enter(c, L, s); c.q = posOn(L, s); return true; }
    return false; }
  /* is any car standing on this move's path right now? (checked before a car takes a move another holds: only a path
     that is physically clear may be shared) */
  /* is any car's body on the way through a junction this car would take - its own body tried at every metre of the move,
     against each car near, rectangle against rectangle (stillOnly: only those standing, the ones that will not clear) */
  /* the cars that could be in the way are found first, from the grid cells round the move's box; only then is the car's
     body tried along the move, at each of its points (about every 1.2 m). Worked out afresh at every metre for every
     car near, as it was, a car waiting at a junction cost up to tens of milliseconds a frame - felt as a stutter */
  function pathBusy(K, self, stillOnly) { var L = lenOf(self), W = (self.wd || 1.86) + .3, P = K.pts;
    if (!K.bb) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; P.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }); K.bb = [Math.floor((x0 - 6) / 12), Math.floor((y0 - 6) / 12), Math.floor((x1 + 6) / 12), Math.floor((y1 + 6) / 12)]; }
    var near = []; for (var gx = K.bb[0]; gx <= K.bb[2]; gx++) for (var gy = K.bb[1]; gy <= K.bb[3]; gy++) { var l = cgrid[gx + ',' + gy]; if (l) for (var j = 0; j < l.length; j++) { var o = l[j]; if (o === self || !o.q || (stillOnly && o.v > 1)) continue; if (K.zm == null) K.zm = pathZ(K, K.len / 2); if (zOff(o.q.z, K.zm)) continue; if ((o.p === self.p && o.s > self.s) || o.p === K || o.p === K.to) continue;   /* the queue ahead in its own lane, and cars ahead on the same way, are not in the way */
      near.push(obb(o.q, lenOf(o), o.wd || 1.86)); } }
    if (!near.length) return false;
    for (var i = 0; i < P.length; i++) { var a2 = P[Math.max(0, i - 1)], b2 = P[Math.min(P.length - 1, i + 1)], dx = b2[0] - a2[0], dy = b2[1] - a2[1], ll = Math.hypot(dx, dy) || 1, B = obb({ x: P[i][0], y: P[i][1], hx: dx / ll, hy: dy / ll }, L, W);
      for (var k = 0; k < near.length; k++) if (hits(B, near[k])) return true; }
    return false; }
  /* a left turn on a plain green gives way to whatever comes the other way, straight or right, within 40 m */
  function oncoming(c, K) { var L = c.p, J = L.B; return J.in.some(function (M) { if (M === L || M.ph !== L.ph || M.hE[0] * L.hE[0] + M.hE[1] * L.hE[1] > -.7) return false;
      return M.cars.some(function (o) { return (M.len - o.s) < 40 && o.v > 1 && !(o.next && o.next.turn === -1); }) || M.links.some(function (k) { return k.turn !== -1 && k.cars.length; }); }); }
  function canEnter(c, K, rem) {
    var L = c.p, st = lightFor(L, K.turn, T); if (st === 'R') return false; if (st === 'Y' && !(rem < 4 && c.v > 5)) return false;
    if (K.turn === -1 && L.B.sig && !L.B.four && oncoming(c, K)) return false;
    /* a car kept at a green light for long by moves or a lane that are themselves stuck (a ring of short slip roads can
       lock up) goes anyway, as drivers do */
    var patient = (c.wait || 0) > 18;
    for (var i = 0; i < K.conf.length; i++) { var Kc = K.conf[i]; if (!(Kc.res > 0)) continue;
      if (Kc.cars.length) { if (!(patient && Kc.cars.every(function (o) { return (o.wait || 0) > 10; }) && !pathBusy(K, c))) return false; continue; }
      /* reserved only by cars still at their stop lines: block unless they are themselves stuck waiting (a ring of such
         waits is a deadlock: the one that has waited longest goes) */
      var holders = Kc.wait4 || []; if (!RR._hold) RR._hold = 0; var stuckHold = cars.some(function (o) { return o.go && o.next === Kc && o.p.kind === 'lane' && o.v < .3 && (o.wait || 0) > 6 && (o.wait || 0) < (c.wait || 0); });
      if (!stuckHold || pathBusy(K, c)) return false; }
    if (K.to.cars.some(function (o) { return o.s < room(c, o) + 1 && o.v < 3; })) return false;   // no entering a junction you cannot get out of (꼬리물기)
    var mid = K.pts[Math.floor(K.pts.length / 2)]; if (Math.hypot(taxi.x - mid[0], taxi.y - mid[1]) < K.len / 2 + 3 && taxi.v < 3 && !zOff(taxi.z, pathZ(K, K.len / 2))) return false;   // the taxi standing in the way
    if (pathBusy(K, c, true)) return false;   /* a car standing anywhere on the way through (one stuck in the junction, one waiting at another road's stop line that the move passes over): wait for it, as a driver would, rather than drive in and be stuck behind it */
    return true; }
  /* how far ahead (from this car's front bumper) another car's body first comes into the strip this car will drive
     through: its corners and edge midpoints are tried against a rectangle as wide as this car and 0.35 m either side;
     negative when it is already alongside; null when it is not in the way */
  var GAPB = 1.2;
  function inWay(c, q, o, oq, look) { var hw = (c.wd || 1.85) / 2 + .35, hl = lenOf(c) / 2, ol = lenOf(o) / 2, ow = (o.wd || 1.85) / 2, best = null;
    for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b += 2) { var px = oq.x + oq.hx * ol * a - oq.hy * ow * b, py = oq.y + oq.hy * ol * a + oq.hx * ow * b, ex = px - q.x, ey = py - q.y, u = ex * q.hx + ey * q.hy, v = ex * q.hy - ey * q.hx;
      if (Math.abs(v) > hw || u < -hl + .5 || u > hl + look) continue; var g = u - hl; if (best == null || g < best) best = g; }
    return best; }
  /* bodies: a car is a rectangle the length and width of its model (cars.js: a sedan 4.9 x 1.86 m, a bus 11 x 2.5 m);
     two overlap when no axis of either separates them */
  function obb(q, L, W) { return { x: q.x, y: q.y, ux: q.hx, uy: q.hy, l: L / 2, w: W / 2 }; }
  function hits(a, b) { var ax = [[a.ux, a.uy], [-a.uy, a.ux], [b.ux, b.uy], [-b.uy, b.ux]], dx = b.x - a.x, dy = b.y - a.y;
    for (var i = 0; i < 4; i++) { var A = ax[i], ra = a.l * Math.abs(a.ux * A[0] + a.uy * A[1]) + a.w * Math.abs(-a.uy * A[0] + a.ux * A[1]), rb = b.l * Math.abs(b.ux * A[0] + b.uy * A[1]) + b.w * Math.abs(-b.uy * A[0] + b.ux * A[1]);
      if (Math.abs(dx * A[0] + dy * A[1]) >= ra + rb) return false; } return true; }
  function blocked(c, q0, q1) { var L = lenOf(c), W = c.wd || 1.86, B1 = obb(q1, L, W), B0 = obb(q0, L, W), gx = Math.floor(q1.x / 12), gy = Math.floor(q1.y / 12), bad = false;
    var test = function (O) { if (!hits(B1, O)) return; if (!hits(B0, O)) { bad = true; return; } if (Math.hypot(O.x - q1.x, O.y - q1.y) < Math.hypot(O.x - q0.x, O.y - q0.y)) bad = true; };   // already touching: only moving apart
    for (var a = -1; a <= 1 && !bad; a++) for (var b = -1; b <= 1 && !bad; b++) (cgrid[(gx + a) + ',' + (gy + b)] || []).forEach(function (o) { if (o !== c && o.q && !bad && !zOff(o.q.z, q1.z)) test(obb(o.q, lenOf(o), o.wd || 1.86)); });
    if (!bad && !RR.ghost && !zOff(taxi.z, q1.z)) test({ x: taxi.x, y: taxi.y, ux: Math.sin(taxi.a), uy: -Math.cos(taxi.a), l: TL / 2, w: TW / 2 });
    return bad; }
  /* (for tests) why a car is standing: what each of the rules above says about it right now */
  RR.why = function (c) { var p = c.p, rem = p.len - c.s, q0 = c.q || posOn(p, c.s), o = { id: c.id, at: [Math.round(q0.x), Math.round(q0.y)], on: p.kind, wait: Math.round(c.wait || 0), go: !!c.go, rem: +rem.toFixed(1) };
    var qa = p.cars.filter(function (x) { return x !== c && x.s > c.s; }).sort(function (a, b) { return a.s - b.s; })[0]; if (qa) o.queue = { id: qa.id, gap: +(qa.s - c.s - room(c, qa)).toFixed(1) };
    if (p.kind === 'lane' && c.next) { var K = c.next; o.turn = K.turn; o.light = p.B.sig ? lightFor(p, K.turn, T) : '-';
      o.confBusy = K.conf.filter(function (k) { return k.res > 0; }).map(function (k) { return { cars: k.cars.map(function (x) { return x.id; }), turn: k.turn }; });
      o.exitFull = K.to.cars.some(function (x) { return x.s < room(c, x) + 1 && x.v < 3; }); if (K.turn === -1 && p.B.sig && !p.B.four) o.oncoming = oncoming(c, K); }
    var look = Math.min(32, 5 + c.v * HEAD + c.v * c.v / (2 * DEC)), gx = Math.floor(q0.x / 12), gy = Math.floor(q0.y / 12); o.body = [];
    for (var a1 = -2; a1 <= 2; a1++) for (var b1 = -2; b1 <= 2; b1++) (cgrid[(gx + a1) + ',' + (gy + b1)] || []).forEach(function (x) { if (x === c || !x.q || x.p === p) return; var g = inWay(c, q0, x, x.q, look); if (g != null) o.body.push({ id: x.id, g: +g.toFixed(1), on: x.p.kind, wait: Math.round(x.wait || 0) }); });
    var q1 = rem > .3 ? posOn(p, c.s + .3) : (p.kind === 'lane' ? (c.next && c.go ? posOn(c.next, .3) : null) : posOn(p.to, .3)); o.hard = q1 ? blocked(c, q0, q1) : null; return o; };
  function carStep(c, dt) {
    var p = c.p, ahead = 1e9, rem = p.len - c.s;
    for (var i = 0; i < p.cars.length; i++) { var o = p.cars[i]; if (o !== c && o.s > c.s) ahead = Math.min(ahead, o.s - c.s - room(c, o)); }
    if (p.kind === 'lane') {
      if (c.next && !c.go && rem < 16 && (c.ceT = (c.ceT || 0) - dt) <= 0) { c.ceT = .12; if (canEnter(c, c.next, rem)) {   /* a waiting car looks again every 0.12 s, not every frame */ c.go = true; c.next.res++; if (c.p.B.sig) { var gs = RR.goStats || (RR.goStats = {}), k3 = (c.next.turn === -1 ? 'L' : c.next.turn === 1 ? 'R' : 'S') + (c.p.B.four ? '4' : '2') + lightFor(c.p, c.next.turn, T); gs[k3] = (gs[k3] || 0) + 1; } } }   /* (RR.goStats: for tests) */
      if (c.go && c.next && rem > 2 && rem < 16 && pathBusy(c.next, c, true)) { c.go = false; c.next.res = Math.max(0, c.next.res - 1); }
      var atLine = rem - 3.6 - lenOf(c) / 2 + 2.25; if (c.go && c.next && atLine > -.3 && atLine < 12 && pathBusy(c.next, c, false)) ahead = Math.min(ahead, atLine);   /* free to go, but a car is crossing its way through just now: hold at the line until it has passed, rather than nose into it */
      if (!c.go) ahead = Math.min(ahead, rem - 3.6 - lenOf(c) / 2 + 2.25);   // the front bumper behind the stop line
      else if (c.next) { c.next.cars.forEach(function (o) { ahead = Math.min(ahead, rem + o.s - room(c, o)); }); c.next.to.cars.forEach(function (o) { ahead = Math.min(ahead, rem + c.next.len + o.s - room(c, o)); }); }
      if (!c.next) ahead = Math.min(ahead, rem - 1);
    } else c.next = null, p.to.cars.forEach(function (o) { if (o.s < 40) ahead = Math.min(ahead, rem + o.s - room(c, o)); });
    /* every other car's body, on whatever lane or move it is, as a driver sees it: the strip ahead as wide as this car
       (and a little), as long as it needs to stop in, is kept clear of any part of another car. Two that each have the
       other in their way (crossing at an angle, or side by side where two roads' lanes run close) settle it as drivers
       do: the one nearer the meeting point goes, a tie by number; a car already alongside and ahead is let go first */
    var q0 = c.q || posOn(p, c.s), gx = Math.floor(q0.x / 12), gy = Math.floor(q0.y / 12), look = Math.min(32, 5 + c.v * HEAD + c.v * c.v / (2 * DEC));
    for (var a1 = -2; a1 <= 2; a1++) for (var b1 = -2; b1 <= 2; b1++) (cgrid[(gx + a1) + ',' + (gy + b1)] || []).forEach(function (o) { if (o === c || !o.q || o.p === p || zOff(o.q.z, q0.z)) return; if (p.kind === 'link' && o.p === p.from) return;   /* the car following out of the lane this move began in: behind, though a sharp turn points this car at it */
      var dx0 = o.q.x - q0.x, dy0 = o.q.y - q0.y; if (dx0 * dx0 + dy0 * dy0 > (look + 8) * (look + 8)) return;
      var g1 = inWay(c, q0, o, o.q, look); if (g1 == null) return;
      var g2 = inWay(o, o.q, c, q0, Math.min(32, 5 + o.v * HEAD + o.v * o.v / (2 * DEC)));
      if (g2 != null) { if (g1 < -.5 && g2 < -.5) { if ((dx0 * q0.hx + dy0 * q0.hy) < 0) return; } else if (g2 < g1 - .8 || (Math.abs(g2 - g1) <= .8 && o.id < c.id)) {} else return; }   // the other yields
      ahead = Math.min(ahead, g1 - GAPB); });
    // the taxi in front
    var q = posOn(p, c.s), ex = taxi.x - q.x, ey = taxi.y - q.y, al = ex * q.hx + ey * q.hy, lat = Math.abs(ex * q.hy - ey * q.hx); if (!RR.ghost && !zOff(taxi.z, q.z) && al > 0 && al < 40 && lat < 2.2) ahead = Math.min(ahead, al - (lenOf(c) + 4.8) / 2 - GAP0);
    /* the speed that still stops in time: ahead >= v x HEAD + v^2 / (2 DEC) */
    var a2 = Math.max(0, ahead), want = ahead < .3 ? 0 : Math.min(p.max * c.k, -DEC * HEAD + Math.sqrt(DEC * DEC * HEAD * HEAD + 2 * DEC * a2)); c.v += Math.max(-7 * dt, Math.min(2.2 * dt, want - c.v)); if (c.v < 0) c.v = 0;
    /* the last word, whatever the rules above decided: a car never moves its body into another's (or the taxi's). Its
       pose after this step is worked out first and tried against every car near, rectangle against rectangle, each the
       size of its model; if it would overlap one it was clear of, or close on one it already touches, it stays put */
    if (c.v > 0) { var s1 = c.s + c.v * dt, q1 = null;
      if (s1 <= p.len) q1 = posOn(p, s1); else if (p.kind === 'lane') { if (c.next && c.go) q1 = posOn(c.next, Math.min(c.next.len, s1 - p.len)); } else q1 = posOn(p.to, Math.min(p.to.len, s1 - p.len));
      if (q1 && blocked(c, q0, q1)) { c.v = 0; } }
    c.s += c.v * dt; c.wait = c.v < .2 ? (c.wait || 0) + dt : 0;
    if (c.pkt && c.p.pk === c.pkt && c.s >= c.pkt.split) { var ix = c.p.cars.indexOf(c); if (ix >= 0) c.p.cars.splice(ix, 1); c.p = c.pkt; c.p.cars.push(c); c.pkt = null; }   // into the pocket: the two lanes are one line up to here
    var atRed = c.p.kind === 'lane' && c.p.B.sig && c.next && lightFor(c.p, c.next.turn, T) !== 'G'; c.stuck = c.v < .2 && !atRed ? (c.stuck || 0) + dt : 0;   /* standing for no reason a light gives: what counts as stuck (a red can last a 100 s cycle) */
    while (c.s >= c.p.len) { var pc = c.p, over = c.s - pc.len;
      if (pc.kind === 'lane') { if (!c.next || !c.go) { c.s = pc.len; if (!c.next) spawn(c, true); break; } enter(c, c.next, over); }
      else { pc.res = Math.max(0, pc.res - 1); enter(c, pc.to, over); } }
    if (c.stuck > 90) { if (c.p.kind === 'lane' && c.go && c.next) c.next.res = Math.max(0, c.next.res - 1); if (c.p.kind === 'link') c.p.res = Math.max(0, c.p.res - 1); spawn(c, true); c.wait = 0; c.stuck = 0; RR.jams = (RR.jams || 0) + 1; }
    if (Math.hypot(q.x - taxi.x, q.y - taxi.y) > 470) {   /* wandered beyond the ring round the taxi: put back near it */ if (c.p.kind === 'lane' && c.go && c.next) c.next.res = Math.max(0, c.next.res - 1); if (c.p.kind === 'link') c.p.res = Math.max(0, c.p.res - 1); spawn(c, true); }
  }

  // ---------- the taxi ----------
  var TL = MT.carSize('car', 'sedan').L, TW = MT.carSize('car', 'sedan').W, sigJs = junctions.filter(function (J) { return J.sig; });
  function taxiStep(dt) { if (RR.ghost) { taxi.v = 0; return; }   /* the boss's room (biz.js): no taxi on the road - only its place, where the camera looks, so the traffic keeps round there */
    /* the garage's parts (career.js): pull, brakes, top speed; on a wet road the brakes lose a third, worn tyres more */
    var pf = RR.perf || {}, wet = 1 - (RR.rain || 0) * .35 * (pf.wet != null ? pf.wet : 1);
    var g = ground(taxi.x, taxi.y), max = g === 128 || taxi.onRoad ? 22 * (pf.top || 1) : 6;   /* (on a road the map of the land does not show: in a tunnel, up on a deck) */   // 80 km/h on the road, slowly off it
    if (taxi.gas) taxi.v += 3.4 * (pf.acc || 1) * taxi.gas * dt * (taxi.v < 0 ? 3 : 1);
    if (taxi.brake) { if (taxi.v > .1) taxi.v -= 8 * (pf.brake || 1) * wet * taxi.brake * dt; else taxi.v = Math.max(-4, taxi.v - 2.5 * dt); }
    if (!taxi.gas && !taxi.brake) taxi.v -= taxi.v * .08 * dt + Math.sign(taxi.v) * Math.min(Math.abs(taxi.v), .5 * dt);
    if (taxi.v > max) taxi.v -= Math.min(taxi.v - max, 6 * dt);
    /* steering as a real car's: taxi.steer is the share of full lock; the road wheels turn 35.3 deg at full lock (the
       Sonata DN8, the usual Seoul taxi: overall steering ratio 13.27, 2.6 turns lock to lock - Hyundai's spec sheet), on
       a 2.84 m wheelbase. The yaw is a bicycle model's with understeer: stability factor 0.0018 s2/m2, so the car's
       characteristic speed is about 85 km/h (passenger cars' are 65-100 km/h); and the tyres cannot hold more than
       about 0.85 g sideways on dry asphalt (friction 0.7-0.9), less in the rain - past that the car runs wide instead
       of turning harder. Before, the wheels took 31 deg at one turn of the wheel and the yaw had no limit: a flick
       of the thumb at 60 km/h swung the car round */
    var mu = 9.8 * .85 * (1 - (RR.rain || 0) * .3), del = taxi.steer * .616, yaw = taxi.v * Math.tan(del) / (2.84 * (1 + .0018 * taxi.v * taxi.v));
    if (Math.abs(yaw * taxi.v) > mu) yaw = Math.sign(yaw) * mu / Math.max(.1, Math.abs(taxi.v)); taxi.a += yaw * dt;
    var hx = Math.sin(taxi.a), hy = -Math.cos(taxi.a), nx = taxi.x + hx * taxi.v * dt, ny = taxi.y + hy * taxi.v * dt, hit = false;
    var corners = function (x, y) { var o = []; [[-TW / 2, -TL / 2], [TW / 2, -TL / 2], [-TW / 2, TL / 2], [TW / 2, TL / 2], [0, -TL / 2]].forEach(function (q) { o.push([x + q[0] * Math.cos(taxi.a) - q[1] * hx, y + q[0] * Math.sin(taxi.a) - q[1] * hy]); }); return o; };
    /* up on a raised road: the taxi keeps to the deck it is on (the surface nearest its height, within a step of 1.2 m);
       a deck's edge is a wall (its parapet), and the buildings below do not stop it */
    var z0 = taxi.z || 0, surf = function (x, y) { var best = null; decksAt(x, y, -TW / 2 + .15).forEach(function (q) { if (Math.abs(q[0] - z0) < 1.2 && (best == null || Math.abs(q[0] - z0) < Math.abs(best - z0))) best = q[0]; }); if (best != null) return best; var gx0 = TH(x, y); decksAt(x, y, .4).forEach(function (q) { if (q[0] < gx0 - .4 && Math.abs(q[0] - z0) < 1.2 && (best == null || Math.abs(q[0] - z0) < Math.abs(best - z0))) best = q[0]; }); if (best != null) return best;   /* down in a cutting or a tunnel the road reaches to its walls (a lane may run nearer the edge than on a deck) */ if (TRENCH.some(function (T) { return x >= T.bb[0] && x <= T.bb[2] && y >= T.bb[1] && y <= T.bb[3] && inRingT(x, y, T.ring); })) return null;   /* the edge of an open cutting: its parapet */ var gz = TH(x, y); return z0 - gz < .6 && gz - z0 < 1.5 ? gz : null; };   /* off the roads: the land (a step of up to 1.5 m up, none off a deck) */   /* on a deck's footprint and near its height: on it (a ramp leaves the street at the street's level) */
    if (gates.length && RR.mode !== 'drive') gates.forEach(function (G) { var mv = (nx - taxi.x) * G.hx + (ny - taxi.y) * G.hy; if (mv <= 0) return;   /* only going in: one already inside may leave */
      var f0x = taxi.x + hx * TL / 2, f0y = taxi.y + hy * TL / 2, f1x = nx + hx * TL / 2, f1y = ny + hy * TL / 2, s0 = (f0x - G.x) * G.hx + (f0y - G.y) * G.hy, s1 = (f1x - G.x) * G.hx + (f1y - G.y) * G.hy, side = Math.abs(-(f1x - G.x) * G.hy + (f1y - G.y) * G.hx);
      if (s0 <= 0 && s1 > 0 && side < G.w / 2 + 1) { nx = taxi.x; ny = taxi.y; hit = true; if (!RR._gateT || performance.now() - RR._gateT > 4000) { RR._gateT = performance.now(); RR.toast('남산 순환로는 일반 차량 통행제한 구간이에요'); } } });
    var zN = surf(nx, ny); if (zN == null) { hit = true; zN = z0; if (surf(nx, taxi.y) != null) { ny = taxi.y; zN = surf(nx, ny); } else if (surf(taxi.x, ny) != null) { nx = taxi.x; zN = surf(nx, ny); } else { nx = taxi.x; ny = taxi.y; } }
    var inB = function (x, y) { if (!(zN - TH(x, y) < 2.5 && zN - TH(x, y) > -2.5)) return []; var r = []; corners(x, y).forEach(function (q, i) { if (ground(q[0], q[1]) === 0) r.push(i); }); return r; }, now0 = inB(taxi.x, taxi.y);   /* the corners in a building (0, 1, 4 the front; 2, 3 the back) */
    var solid = function (x, y) { var r = inB(x, y); if (!r.length) return false; if (now0.length) { if (r.length < now0.length) return false; var fr = r.every(function (i) { return i === 0 || i === 1 || i === 4; }), bk = r.every(function (i) { return i === 2 || i === 3; }); if ((fr && taxi.v < 0) || (bk && taxi.v > 0)) return false; } return true; };   /* already in one (turned into it, or put down there): it may still back out the way it came, or pull away from it - before, every move stood blocked and the taxi was stuck against the wall */
    if (solid(nx, ny)) { hit = true; if (!solid(nx, taxi.y)) ny = taxi.y; else if (!solid(taxi.x, ny)) nx = taxi.x; else { nx = taxi.x; ny = taxi.y; } }
    // other cars: boxes their size, the taxi pushed out (separating axes)
    var tu = [hx, hy], tv = [-hy, hx];
    cars.forEach(function (c) { var q = c.q; if (!q || zOff(q.z, taxi.z)) return; var ex = nx - q.x, ey = ny - q.y; var rr = lenOf(c) / 2 + TL / 2 + 1; if (ex * ex + ey * ey > rr * rr) return; var nu = [q.hx, q.hy], nv = [-q.hy, q.hx], axes = [tu, tv, nu, nv], best = 1e9, ax = null;
      for (var k = 0; k < 4; k++) { var A = axes[k], rA = TL / 2 * Math.abs(tu[0] * A[0] + tu[1] * A[1]) + TW / 2 * Math.abs(tv[0] * A[0] + tv[1] * A[1]), rB = lenOf(c) / 2 * Math.abs(nu[0] * A[0] + nu[1] * A[1]) + (c.wd || 1.86) / 2 * Math.abs(nv[0] * A[0] + nv[1] * A[1]), d = ex * A[0] + ey * A[1], ov = rA + rB - Math.abs(d); if (ov <= 0) { ax = null; break; } if (ov < best) { best = ov; ax = [A[0] * (d < 0 ? -1 : 1), A[1] * (d < 0 ? -1 : 1)]; } }
      if (ax) { hit = true; nx += ax[0] * best; ny += ax[1] * best; } });
    if (hit && Math.abs(taxi.v) > 3) { taxi.knocks++; RR.toast('쿵! 조심히 운전하세요'); }
    /* no signal camera and no fines: the game does not charge for red lights, U-turns or lanes */
    if (hit) taxi.v *= .5;
    taxi.x = nx; taxi.y = ny; var sp = Math.hypot(nx - (taxi.px || nx), ny - (taxi.py || ny)); var hAt = function (x, y) { var b = null; decksAt(x, y, 0).forEach(function (q) { if (Math.abs(q[0] - zN) < 1.2 && (b == null || Math.abs(q[0] - zN) < Math.abs(b - zN))) b = q[0]; }); if (b != null) return b; var g = TH(x, y); return Math.abs(g - zN) < 1.5 ? g : zN; };
    var WB = 2.84 / 2, zf = hAt(nx + hx * WB, ny + hy * WB), zr = hAt(nx - hx * WB, ny - hy * WB), grT = Math.max(-.25, Math.min(.25, (zf - zr) / (2 * WB)));   /* the body's pitch: from the road under its front and back wheels (the Sonata's 2.84 m wheelbase), not from how it climbed - stopped, or put down somewhere new, it kept the last slope and stood nose up */
    taxi.gr = (taxi.gr || 0) + (grT - (taxi.gr || 0)) * Math.min(1, dt * 10); taxi.z = Math.max(zN, (zf + zr) / 2); taxi.px = nx; taxi.py = ny; taxi.onRoad = decksAt(nx, ny, 0).some(function (q) { return Math.abs(q[0] - zN) < .6; });   /* gr: the slope it is on, to tilt the car */
  }

  // ---------- the world ----------
  var scene, cam, ren, carMesh, taxiMesh, lightMs = [], sun, hemi, nightMats = [], NM = {};
  function rgb(h) { var c = new THR.Color(h); return [c.r, c.g, c.b]; }
  function GB() { this.p = []; this.c = []; this.n = []; this.u = []; }
  /* L: the height under each corner (the land's for the ground, a road's own for a road) - a big triangle is first cut
     along its longest side where the land bends under it, so it lies on the slope rather than through it; GBLIFT: one height
     for all of a building (the lowest land under it) */
  var GBLIFT = 0, TRENCH = [];   /* TRENCH: the open cuttings down to the tunnels (rings, with their boxes), where nothing lies on the land */
  var inRingT = function (x, y, p) { var o = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) { var a = p[i], c = p[j]; if ((a[1] > y) !== (c[1] > y) && x < (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1]) + a[0]) o = !o; } return o; };
  GB.prototype.tri = function (a, b, c, col, n, uv, dd) { var f = this.L;
    if (f && TER) { var st = TER.st, cutL = null, minx = Math.min(a[0], b[0], c[0]), maxx = Math.max(a[0], b[0], c[0]), minz = Math.min(a[2], b[2], c[2]), maxz = Math.max(a[2], b[2], c[2]), mins = Math.min(a[0] + a[2], b[0] + b[2], c[0] + c[2]), maxs = Math.max(a[0] + a[2], b[0] + b[2], c[0] + c[2]), e = 1e-6;
      var kx = Math.floor(minx / st) + 1, kz = Math.floor(minz / st) + 1, ks = Math.floor(mins / st) + 1;
      if (kx * st < maxx - e && kx * st > minx + e) cutL = [1, 0, kx * st]; else if (kz * st < maxz - e && kz * st > minz + e) cutL = [0, 1, kz * st]; else if (ks * st < maxs - e && ks * st > mins + e) cutL = [1, 1, ks * st];
      if (cutL && (dd || 0) < 400 && (maxx - minx > 3 || maxz - minz > 3)) {   /* (a piece under 3 m - a dash, a kerb's stone - is left whole: off the land by 2 cm at most, under the 3 cm between the footway and the road over it. Up to 6 m left whole stood up to 10 cm off it where the land bends, and the footway 3 cm under the road came up through it - 난계로) */   /* the triangle crosses one of the land's lines (x, y or x + y a multiple of 50 m): cut along it, each side on its own */
        var V = [[a, uv ? [uv[0], uv[1]] : null], [b, uv ? [uv[2], uv[3]] : null], [c, uv ? [uv[4], uv[5]] : null]], sd = V.map(function (v) { return v[0][0] * cutL[0] + v[0][2] * cutL[1] - cutL[2]; }), S1 = [], S2 = [];
        for (var q = 0; q < 3; q++) { var A = V[q], B = V[(q + 1) % 3], da = Math.abs(sd[q]) < 1e-6 ? 0 : sd[q], db = Math.abs(sd[(q + 1) % 3]) < 1e-6 ? 0 : sd[(q + 1) % 3]; if (da <= 0) S1.push(A); if (da >= 0) S2.push(A);   /* (a corner right on the line: in both halves - left out of one, that half lost a piece, a hole in the ground or the water) */ if ((da < 0 && db > 0) || (da > 0 && db < 0)) { var t = da / (da - db), P = [A[0][0] + (B[0][0] - A[0][0]) * t, A[0][1] + (B[0][1] - A[0][1]) * t, A[0][2] + (B[0][2] - A[0][2]) * t], U = uv ? [A[1][0] + (B[1][0] - A[1][0]) * t, A[1][1] + (B[1][1] - A[1][1]) * t] : null; S1.push([P, U]); S2.push([P, U]); } }
        var self = this, fan = function (Sv) { for (var r = 1; r + 1 < Sv.length; r++) self.tri(Sv[0][0], Sv[r][0], Sv[r + 1][0], col, n, uv ? [Sv[0][1][0], Sv[0][1][1], Sv[r][1][0], Sv[r][1][1], Sv[r + 1][1][0], Sv[r + 1][1][1]] : null, (dd || 0) + 1); };
        fan(S1); fan(S2); return; } }
    if (f && TRENCH.length) { var tx0 = Math.min(a[0], b[0], c[0]), tx1 = Math.max(a[0], b[0], c[0]), tz0 = Math.min(a[2], b[2], c[2]), tz1 = Math.max(a[2], b[2], c[2]), hitT = null;
      for (var tq = 0; tq < TRENCH.length; tq++) { var TB = TRENCH[tq].bb; if (tx1 >= TB[0] && tx0 <= TB[2] && tz1 >= TB[1] && tz0 <= TB[3]) { hitT = TRENCH[tq]; break; } }
      if (hitT) { var mxT = Math.max(tx1 - tx0, tz1 - tz0);
        if (mxT > 1.5 && (dd || 0) < 500) { var e1 = (a[0] - b[0]) * (a[0] - b[0]) + (a[2] - b[2]) * (a[2] - b[2]), e2 = (b[0] - c[0]) * (b[0] - c[0]) + (b[2] - c[2]) * (b[2] - c[2]), e3 = (c[0] - a[0]) * (c[0] - a[0]) + (c[2] - a[2]) * (c[2] - a[2]), mm = function (p, q) { return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]; }, um = function (i, j) { return uv ? [(uv[i] + uv[j]) / 2, (uv[i + 1] + uv[j + 1]) / 2] : null; }, d3 = (dd || 0) + 1;   /* near a cutting: cut small, by the longest side */
          if (e1 >= e2 && e1 >= e3) { var M1 = mm(a, b), U1 = um(0, 2); this.tri(a, M1, c, col, n, uv && [uv[0], uv[1], U1[0], U1[1], uv[4], uv[5]], d3); this.tri(M1, b, c, col, n, uv && [U1[0], U1[1], uv[2], uv[3], uv[4], uv[5]], d3); }
          else if (e2 >= e3) { var M2 = mm(b, c), U2 = um(2, 4); this.tri(a, b, M2, col, n, uv && [uv[0], uv[1], uv[2], uv[3], U2[0], U2[1]], d3); this.tri(a, M2, c, col, n, uv && [uv[0], uv[1], U2[0], U2[1], uv[4], uv[5]], d3); }
          else { var M3 = mm(c, a), U3 = um(4, 0); this.tri(a, b, M3, col, n, uv && [uv[0], uv[1], uv[2], uv[3], U3[0], U3[1]], d3); this.tri(M3, b, c, col, n, uv && [U3[0], U3[1], uv[2], uv[3], uv[4], uv[5]], d3); }
          return; }
        var gx = (a[0] + b[0] + c[0]) / 3, gz = (a[2] + b[2] + c[2]) / 3; if (Math.abs(f(gx, gz) - TH(gx, gz)) < .6 && TRENCH.some(function (T) { return gx >= T.bb[0] && gx <= T.bb[2] && gz >= T.bb[1] && gz <= T.bb[3] && inRingT(gx, gz, T.ring); })) return; } }   /* on the land, over the open cutting: not drawn */
    if (f) {
      a = [a[0], a[1] + f(a[0], a[2]), a[2]]; b = [b[0], b[1] + f(b[0], b[2]), b[2]]; c = [c[0], c[1] + f(c[0], c[2]), c[2]]; }
    else if (GBLIFT) { a = [a[0], a[1] + GBLIFT, a[2]]; b = [b[0], b[1] + GBLIFT, b[2]]; c = [c[0], c[1] + GBLIFT, c[2]]; }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); var r = col[0], g = col[1], bl = col[2], x = n[0], y = n[1], z = n[2]; this.c.push(r, g, bl, r, g, bl, r, g, bl); this.n.push(x, y, z, x, y, z, x, y, z); if (uv) this.u.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]); else this.u.push(0, 0, 0, 0, 0, 0); };   /* one push per array: called millions of times while a region is built */
  GB.prototype.quad = function (a, b, c, d, col, n, uv) { this.tri(a, b, c, col, n, uv && [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3]]); this.tri(a, c, d, col, n, uv && [uv[0], uv[1], uv[2], uv[3], uv[0], uv[3]]); };
  GB.prototype.geo = function () { var g = new THR.BufferGeometry(); g.setAttribute('position', new THR.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THR.Float32BufferAttribute(this.c, 3)); g.setAttribute('normal', new THR.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THR.Float32BufferAttribute(this.u, 2)); return g; };
  var UP = [0, 1, 0];
  function polyH(g, pts, holes, y, col) { var c = pts.map(function (p) { return new THR.Vector2(p[0], p[1]); }), hs = holes.map(function (h) { return h.map(function (p) { return new THR.Vector2(p[0], p[1]); }); }), all = c.concat.apply(c, hs); THR.ShapeUtils.triangulateShape(c, hs).forEach(function (t) { var A = all[t[0]], B = all[t[1]], C = all[t[2]], cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x); if (cr > 0) { var T = B; B = C; C = T; } g.tri([A.x, y, A.y], [B.x, y, B.y], [C.x, y, C.y], col, UP); }); }
  function poly(g, pts, y, col) { var c = pts.map(function (p) { return new THR.Vector2(p[0], p[1]); }); if (THR.ShapeUtils.isClockWise(c)) c.reverse(); THR.ShapeUtils.triangulateShape(c, []).forEach(function (t) { g.tri([c[t[0]].x, y, c[t[0]].y], [c[t[2]].x, y, c[t[2]].y], [c[t[1]].x, y, c[t[1]].y], col, UP); }); return c; }
  /* a joint of a ribbon needs a round patch only where it bends (or at its ends); on a straight run it would only add
     triangles (a region's roads have tens of thousands of points) */
  function bends(pts, i) { if (i === 0 || i === pts.length - 1) return true; var a = pts[i - 1], b = pts[i], c = pts[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], l = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1; return (ux * vx + uy * vy) / l < .9976; }   // over 4 degrees
  function disc(g, x, z, r, y, col, n) { n = n || 14; for (var k = 0; k < n; k++) { var a = k / n * 6.283, b = (k + 1) / n * 6.283; g.tri([x, y, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], col, UP); } }
  function ribbon(g, pts, w, y, col) { for (var i = 0; i < pts.length - 1; i++) { var a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2;
    g.quad([a[0] - nx, y, a[1] - nz], [a[0] + nx, y, a[1] + nz], [b[0] + nx, y, b[1] + nz], [b[0] - nx, y, b[1] - nz], col, UP); } }
  /* a painted line only where it is on its own road: a kerb or lane line of one road is not drawn across another road's
     asphalt where two roads run into each other (a slip road joining, a junction's paving) */
  function onOther(x, y, s) { for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) { var cell = hash[(Math.floor(x / 25) + i) + ',' + (Math.floor(y / 25) + j)] || []; for (var k = 0; k < cell.length; k++) { var o = cell[k][1]; if (o !== s && distLine(x, y, o.pts) < o.w / 2 - .2) return true; } }
    if (!jGrid) { jGrid = {}; junctions.forEach(function (J) { var R = J.r + 30; for (var a = Math.floor((J.c[0] - R) / 25); a <= Math.floor((J.c[0] + R) / 25); a++) for (var b = Math.floor((J.c[1] - R) / 25); b <= Math.floor((J.c[1] + R) / 25); b++) (jGrid[a + ',' + b] = jGrid[a + ',' + b] || []).push(J); }); }   /* the junctions near each 25 m cell, made once */
    return (jGrid[Math.floor(x / 25) + ',' + Math.floor(y / 25)] || []).some(function (J) { var dx = J.c[0] - x, dy = J.c[1] - y; return dx * dx + dy * dy < (J.r + 30) * (J.r + 30) && (paved(J) ? inPoly(x, y, J.hull) : (J.ribs || []).some(function (r) { return nearLine(x, y, r, LW * .8 - .2); })); }); }
  var jGrid = null;
  function ownRuns(pts, s) { var c = cumOf(pts), L = c[c.length - 1], out = [], cur = []; for (var d = 0; d <= L + .01; d += 1.5) { var q = cut(pts, Math.min(d, L - .01), Math.min(d, L - .01) + .01)[0]; if (onOther(q[0], q[1], s)) { if (cur.length > 1) out.push(cur); cur = []; } else cur.push(q); } if (cur.length > 1) out.push(cur); return out; }
  function dashes(g, pts, y, col, on, gap, w) { var c = cumOf(pts), L = c[c.length - 1]; for (var s = 0; s < L; s += on + gap) { var seg = cut(pts, s, Math.min(L, s + on)); if (seg.length > 1) ribbon(g, seg, w || .15, y, col); } }
  /* ---------- buildings, as they are ----------
     Facades are drawn per bay (3.6 m) and floor (3.3 m) from small painted tiles: office windows, curtain-wall glass,
     apartment balconies, a shop front for the ground floor of low commercial buildings, a stone colonnade for the Sejong
     Center. Height: the tagged height or levels x 3.3 m; when neither is tagged, a guess by footprint and kind.
     The palace: the halls of Gyeongbokgung (tagged historic) are built as Joseon timber halls - a granite platform, red
     columns round pale lattice walls, the painted (dancheong) band under the eaves, a dark tiled hipped-and-gabled roof
     with deep eaves; Geunjeongjeon on a two-tier terrace with two roofs, Gyeonghoeru raised on 48 stone pillars over its
     pond, the gates on stone with their arches - Gwanghwamun on a granite base with three arched gateways (홍예) and a
     two-storey gate tower (Encyclopedia of Korean Culture; restored 2010 to its 1865 form). */
  /* facade tiles, one bay (3.6 m) by one storey (3.3 m) each, 64 px: frames, the shadow under each lintel, sills, mullions,
     the floor slab's line, a pale streak of sky in the glass - drawn white so the building's own colour tints the wall */
  /* facades for night: a 4 x 4 block of bays drawn from the tile (shop signs varying), and beside it the same block with
     only the windows that have a light on - about two in five, more in shops - for the material's emissive map. As the
     sun goes down the lit ones glow (light(), below) */
  var WIN = { office: [9, 17, 46, 27, .4], glass: [2, 2, 60, 46, .3], apt: [6, 12, 52, 30, .45], brick: [16, 18, 32, 24, .4], shop: [3, 19, 58, 42, .9], stone: [22, 8, 20, 52, .25] };
  /* a building with no height or floors in OSM (three in four in Seoul): its floors are guessed from the ones that do
     have them - for its kind and footprint, between the lower quartile and the median (or upper quartile) of the 44,000
     Seoul buildings with heights (tools: the tile data, 2026-11-28); for plain 'yes' lower still, as the ones mappers gave heights to are mostly the notable tall ones. Before, a big footprint alone made a 32-68 m tower */
  var FLR = { apartments: [[0, 3, 7], [100, 4.5, 12], [200, 10.6, 17], [400, 12, 18], [900, 12, 17], [2000, 14, 23]], commercial: [[0, 2, 4], [100, 2.4, 5], [200, 3, 7.4], [400, 4.8, 15], [900, 10, 20], [2000, 13, 25]],
    house: [[0, 1, 3], [100, 2, 4], [200, 3, 5]], residential: [[0, 2, 3], [100, 2, 4], [200, 3, 5]], office: [[0, 3, 7], [200, 6, 12], [400, 8.6, 17], [900, 12, 24], [2000, 14.6, 25]], retail: [[0, 2, 4], [200, 2, 5], [400, 2, 6]],
    school: [[0, 3, 5], [900, 4, 5], [2000, 4.8, 6]], university: [[0, 3.6, 7], [900, 5, 7]], yes: [[0, 1, 3], [100, 2, 4], [200, 3, 6], [400, 4, 9], [900, 5, 11], [5000, 3, 8]], other: [[0, 1, 2.4], [100, 2, 5], [200, 2, 4.8], [400, 3, 6], [900, 4, 12], [2000, 4.9, 12]] };
  function guessH(kk, nm, area, k) { var t = FLR[/\d+동$|아파트/.test(nm) ? 'apartments' : kk] || (kk === 'hut' || kk === 'garage' || kk === 'kiosk' ? [[0, 1, 1]] : FLR.other), row = t[0]; t.forEach(function (r) { if (area >= r[0]) row = r; });
    var f = row[1] + (row[2] - row[1]) * (((k * 2654435761) >>> 0) % 100) / 100; return Math.max(1, Math.round(f)) * 3.3; }
  function facadeSet(kind) { var a = document.createElement('canvas'), e = document.createElement('canvas'); a.width = a.height = e.width = e.height = 256; var ax = a.getContext('2d'), ex = e.getContext('2d'), one = document.createElement('canvas'); one.width = one.height = 64;
    ex.fillStyle = '#000'; ex.fillRect(0, 0, 256, 256); var w = WIN[kind] || WIN.office;
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var ox = one.getContext('2d'); ox.clearRect(0, 0, 64, 64); TEX[kind](ox); ax.drawImage(one, i * 64, j * 64);
      if (Math.random() < w[4]) { var warm = ['#ffd58a', '#ffe7b0', '#fff3d8', '#cfe3ff'][(Math.random() * 4) | 0]; ex.fillStyle = warm; ex.fillRect(i * 64 + w[0], j * 64 + w[1], w[2], w[3]); ex.fillStyle = 'rgba(0,0,0,.45)'; if (Math.random() < .4) ex.fillRect(i * 64 + w[0], j * 64 + w[1], w[2], w[3] * .45); } }
    var mk = function (c) { var t = new THR.CanvasTexture(c); t.wrapS = t.wrapT = THR.RepeatWrapping; t.magFilter = THR.NearestFilter; t.anisotropy = 8; t.repeat.set(.25, .25); return t; }; return { map: mk(a), em: mk(e) }; }
  function tile(paint) { var c = document.createElement('canvas'); c.width = 64; c.height = 64; var x = c.getContext('2d'); paint(x); var t = new THR.CanvasTexture(c); t.wrapS = t.wrapT = THR.RepeatWrapping; t.magFilter = THR.NearestFilter; t.anisotropy = 8; return t; }
  var pane = function (x, X, Y, W, H, top, bot) { var gr = x.createLinearGradient(X, Y, X + W * .4, Y + H); gr.addColorStop(0, top); gr.addColorStop(1, bot); x.fillStyle = gr; x.fillRect(X, Y, W, H); x.fillStyle = 'rgba(255,255,255,.18)'; x.beginPath(); x.moveTo(X + W * .15, Y + H); x.lineTo(X + W * .35, Y); x.lineTo(X + W * .45, Y); x.lineTo(X + W * .25, Y + H); x.fill(); };
  var TEX = {
    office: function (x) { x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = 'rgba(0,0,0,.07)'; x.fillRect(0, 56, 64, 8); x.fillStyle = 'rgba(0,0,0,.1)'; x.fillRect(0, 55, 64, 1);
      x.fillStyle = '#dcdcd8'; x.fillRect(7, 15, 50, 31); pane(x, 9, 17, 46, 27, '#7f93a6', '#3d4c5b'); x.fillStyle = '#e4e4e0'; x.fillRect(31, 17, 2, 27); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(9, 17, 46, 3); x.fillStyle = '#f6f6f3'; x.fillRect(6, 46, 52, 3); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(6, 49, 52, 2); },
    glass: function (x) { var gr = x.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#aac0d2'); gr.addColorStop(.75, '#6c869c'); gr.addColorStop(1, '#4d6275'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      x.fillStyle = '#3b4d5c'; x.fillRect(0, 50, 64, 14); x.fillStyle = 'rgba(255,255,255,.16)'; x.beginPath(); x.moveTo(6, 50); x.lineTo(22, 0); x.lineTo(30, 0); x.lineTo(14, 50); x.fill(); x.fillStyle = '#c9d3dc'; x.fillRect(0, 0, 2, 64); x.fillRect(31, 0, 2, 64); x.fillRect(0, 49, 64, 2); },
    apt: function (x) { x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, 64, 5); pane(x, 6, 12, 52, 30, '#8797a5', '#4c5966'); x.fillStyle = '#efefec'; x.fillRect(31, 12, 2, 30);
      x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(6, 12, 52, 3); x.fillStyle = '#f2f1ed'; x.fillRect(3, 42, 58, 12); x.fillStyle = 'rgba(0,0,0,.12)'; for (var i = 6; i < 60; i += 5) x.fillRect(i, 43, 1, 10); x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(3, 54, 58, 2); },
    shop: function (x) { x.fillStyle = '#2b2f34'; x.fillRect(0, 0, 64, 64); var sc = ['#c8462f', '#2f6db3', '#e0a12a', '#3c8f5a'][(Math.random() * 4) | 0]; x.fillStyle = sc; x.fillRect(0, 2, 64, 13); x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(10, 6, 9, 5); x.fillRect(22, 6, 14, 5); x.fillRect(39, 6, 8, 5);
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 15, 64, 3); pane(x, 3, 19, 58, 42, '#a9c1d2', '#5d6f7e'); x.fillStyle = 'rgba(40,30,20,.45)'; x.fillRect(8, 40, 16, 21); x.fillRect(36, 36, 20, 25); x.fillStyle = '#d7d7d3'; x.fillRect(31, 19, 2, 45); x.fillRect(0, 61, 64, 3); },
    stone: function (x) { x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#9b958a'; x.fillRect(18, 0, 28, 64); x.fillStyle = '#5f5a52'; x.fillRect(22, 8, 20, 52); x.fillStyle = 'rgba(0,0,0,.15)'; x.fillRect(46, 0, 3, 64); },
    brick: function (x) { x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = 'rgba(0,0,0,.13)'; for (var y = 0; y < 64; y += 5) { x.fillRect(0, y, 64, 1); for (var b = (y / 5 % 2) * 6; b < 64; b += 12) x.fillRect(b, y, 1, 5); }
      x.fillStyle = '#efe9df'; x.fillRect(14, 16, 36, 28); pane(x, 16, 18, 32, 24, '#7b8c9b', '#3f4b57'); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(16, 18, 32, 3); x.fillStyle = '#f1ede6'; x.fillRect(12, 44, 40, 3); }
  };
  function windowTex() { return tile(TEX.office); }
  function rect(c) {   // the smallest rectangle round a footprint: centre, long axis u, half lengths
    var best = null; for (var i = 0; i < c.length; i++) { var a = c[i], b = c[(i + 1) % c.length], th = Math.atan2(b.y - a.y, b.x - a.x), ux = Math.cos(th), uy = Math.sin(th), mn = [1e9, 1e9], mx = [-1e9, -1e9];
      c.forEach(function (p) { var su = p.x * ux + p.y * uy, sv = -p.x * uy + p.y * ux; mn[0] = Math.min(mn[0], su); mx[0] = Math.max(mx[0], su); mn[1] = Math.min(mn[1], sv); mx[1] = Math.max(mx[1], sv); });
      var area = (mx[0] - mn[0]) * (mx[1] - mn[1]); if (!best || area < best.area) best = { area: area, ux: ux, uy: uy, cu: (mn[0] + mx[0]) / 2, cv: (mn[1] + mx[1]) / 2, hu: (mx[0] - mn[0]) / 2, hv: (mx[1] - mn[1]) / 2 }; }
    if (best.hv > best.hu) { var t = best.hu; best.hu = best.hv; best.hv = t; var ux2 = -best.uy, uy2 = best.ux, cu = best.cu, cv = best.cv; best.ux = ux2; best.uy = uy2; best.cu = cv; best.cv = -cu; }   // u the long side
    best.cx = best.cu * best.ux - best.cv * best.uy; best.cy = best.cu * best.uy + best.cv * best.ux; return best; }
  // a box in a rectangle's frame: u along, v across, from the centre
  function rbox(g, R, u0, u1, v0, v1, y0, y1, col) { var P2 = function (u, v) { return [R.cx + R.ux * u - R.uy * v, R.cy + R.uy * u + R.ux * v]; }, a = P2(u0, v0), b = P2(u1, v0), c = P2(u1, v1), d = P2(u0, v1);
    var side = function (p, q) { var nx = q[1] - p[1], nz = -(q[0] - p[0]), l = Math.hypot(nx, nz) || 1; g.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], col, [-nx / l, 0, -nz / l]); };
    side(a, b); side(b, c); side(c, d); side(d, a); g.quad([a[0], y1, a[1]], [d[0], y1, d[1]], [c[0], y1, c[1]], [b[0], y1, b[1]], col, UP); }
  /* a hipped-and-gabled roof over a rectangle: eaves at y, ridge along u, rise h, a ridge beam with its end ornaments.
     The eaves are not straight: in elevation they sweep up towards the corners (앙곡) and in plan they bow in at the middle
     and reach out at the corners (안허리곡), the two curves that make a Korean roof (the 추녀 at each corner lifts them) */
  function hipRoof(g, R, hu, hv, y, h, col, ridgeCol) { var P2 = function (u, v) { return [R.cx + R.ux * u - R.uy * v, R.cy + R.uy * u + R.ux * v]; }, ri = Math.max(.3, hu - hv * .75), Y = y + h;
    var lift = Math.min(1.4, hv * .1), bow = Math.min(.9, hv * .06), N = 8;
    var eave = function (u, v, t) { var e = Math.pow(2 * t - 1, 2), k = 1 - bow * (1 - e) / Math.max(hu, hv); return { p: P2(u * (Math.abs(v) > hv - .01 ? k : 1), v * (Math.abs(u) > hu - .01 ? k : 1)), y: y + lift * e }; };
    var side = function (ua, va, ub, vb, ra, rb) { for (var i = 0; i < N; i++) { var t0 = i / N, t1 = (i + 1) / N, e0 = eave(ua + (ub - ua) * t0, va + (vb - va) * t0, t0), e1 = eave(ua + (ub - ua) * t1, va + (vb - va) * t1, t1);
      var r0 = P2(ra + (rb - ra) * t0, 0), r1 = P2(ra + (rb - ra) * t1, 0), V = function (p, yy) { return [p[0], yy, p[1]]; };
      g.quad(V(e0.p, e0.y), V(r0, Y), V(r1, Y), V(e1.p, e1.y), col, UP); g.quad(V(e1.p, e1.y - .35), V(e0.p, e0.y - .35), V(e0.p, e0.y), V(e1.p, e1.y), col, UP); } };
    side(-hu, -hv, hu, -hv, -ri, ri); side(hu, hv, -hu, hv, ri, -ri); side(hu, -hv, hu, hv, ri, ri); side(-hu, hv, -hu, -hv, -ri, -ri);
    rbox(g, R, -ri - .3, ri + .3, -.35, .35, Y - .1, Y + .55, ridgeCol); [-1, 1].forEach(function (sg) { rbox(g, R, sg * (ri + .3) - .35, sg * (ri + .3) + .35, -.3, .3, Y, Y + 1.1, ridgeCol); }); return Y; }
  // a timber hall: red columns round pale lattice walls, the painted band, then its roof
  function hall(g, R, hu, hv, y0, wh, opts) { opts = opts || {}; var red = rgb('#8e2b22'), wall = rgb(opts.wall || '#e3d5b8'), band = rgb('#3c8f7c'), roofC = rgb(opts.roof || '#43484e'), ridge = rgb('#2c3034');
    if (!opts.open) rbox(g, R, -hu + .3, hu - .3, -hv + .3, hv - .3, y0, y0 + wh, wall);
    var nu = opts.bays ? opts.bays[0] : Math.max(1, Math.round(hu * 2 / 3.2)), nv = opts.bays ? opts.bays[1] : Math.max(1, Math.round(hv * 2 / 3.2));   /* bays: [front, side] where the count is known */
    for (var i = 0; i <= nu; i++) { var u = -hu + i * 2 * hu / nu; [-hv, hv].forEach(function (v) { rbox(g, R, u - .28, u + .28, v - .28, v + .28, y0, y0 + wh, red); }); }
    for (var j = 1; j < nv; j++) { var v2 = -hv + j * 2 * hv / nv; [-hu, hu].forEach(function (u2) { rbox(g, R, u2 - .28, u2 + .28, v2 - .28, v2 + .28, y0, y0 + wh, red); }); }
    rbox(g, R, -hu - .1, hu + .1, -hv - .1, hv + .1, y0 + wh, y0 + wh + .9, band);
    var o = opts.eave || 1.9; return hipRoof(g, R, hu + o, hv + o, y0 + wh + .9, (hv + o) * (opts.pitch || .62), roofC, ridge); }
  RR.rectOf = function (pts) { return rect(pts.map(function (p) { return new THR.Vector2(p[0], p[1]); })); };
  function* buildPlaces() {
    var gs = {}; Object.keys(TEX).forEach(function (k) { gs[k] = new GB(); }); var rf = new GB(), trad = new GB(); var aog = new GB();   /* the ground shadow round each building's foot */
    var PAL = { glass: ['#b9c6d2', '#a9b9c8', '#c4ccd3', '#98aab9'], office: ['#e6e1d6', '#d8d2c4', '#cfc7b6', '#e2ddd3', '#c9c2b2', '#bfb6a5'], apt: ['#efece4', '#e6e2d8', '#ece6da'], brick: ['#a5574a', '#b9694f', '#8e4a3d'] };
    var tradAt = [];
    var wallq = function (gb, a, d, y0, y1, col, bay, fl) { var wl = Math.hypot(d.x - a.x, d.y - a.y), nx = d.y - a.y, nz = -(d.x - a.x), nl = wl || 1, u1 = Math.max(1, Math.round(wl / bay)); gb.quad([a.x, y0, a.y], [d.x, y0, d.y], [d.x, y1, d.y], [a.x, y1, a.y], col, [nx / nl, 0, nz / nl], [0, y0 / fl, u1, y1 / fl]); };
    /* a name ending like a hall's (…전, …각, …당) makes a traditional hall only among historic buildings: on a shopping
       street '…식당' or '…정' is a restaurant, not a pavilion (an alley's walls became palace walls beside one) */
    var histAt = D.blds.filter(function (b) { return b.hi; }).map(function (b) { return b.p[0]; }), nearHist = function (c) { var x = c[0].x, y = c[0].y; return histAt.some(function (h) { return Math.abs(h[0] - x) < 200 && Math.abs(h[1] - y) < 200; }); };
    /* the buildings are raised near the taxi first (within 220 m, and every historic hall, which the palace walls below
       look for), so the region opens at once; the rest are raised a few at a time in the frames after, nearest first,
       and added to the scene a batch at a time (RR.bldStep, called from the frame loop) */
    /* ---------- OSM's 3-D buildings (Simple 3D Buildings) and the landmarks ----------
       OSM draws its landmarks in parts (building:part) with their own heights, a min_height where a part starts off the
       ground, roof shapes and colours: 국회의사당's dome (min 43 m, 18 m high, #95B5AE), N서울타워's shaft, observatory and
       mast (236.7 m), 63빌딩's gold glass and sloping wings, 롯데월드타워's tiers. These were drawn as boxes from the ground,
       the outline round the parts drawn too, and colour names ('gold') not read. Now: a part starts at its min_height;
       dome, onion, pyramidal and skillion roofs are shaped; an outline whose parts fill it is left out; a slender part
       of few corners (a colonnade's) is a round column; colours by name */
    var NAMEDC = { gold: '#d6b25c', blue: '#8fadc9', white: '#f1f0ec', brown: '#8a5a3c', red: '#b0342a', grey: '#9a9a9a', gray: '#9a9a9a', black: '#2c2c2c', green: '#5f8f62', silver: '#c5c9cd', yellow: '#e3c94f', beige: '#ddd3bd', orange: '#d9822b' };
    var colOf = function (s0) { return !s0 ? null : /^#[0-9a-f]{6}$/i.test(s0) ? s0 : /^#[0-9a-f]{3}$/i.test(s0) ? s0 : NAMEDC[String(s0).toLowerCase()] || null; };
    /* a quad with its normal worked out and turned outward (away from (ox, oz) at the height oy) */
    var qn = function (g, A, B, C, D, col, ox, oy, oz, uv) { var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      var mx = (A[0] + C[0]) / 2 - ox, my = (A[1] + C[1]) / 2 - oy, mz = (A[2] + C[2]) / 2 - oz; if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; } g.quad(A, B, C, D, col, [nx / l, ny / l, nz / l], uv); };
    /* a roof shaped over a footprint (c, counter-clockwise), its eaves at y, rH high: a dome (a quarter circle in
       section), an onion (swelling out a third, then drawn to a point), a pyramid, or a skillion (one slope, rising
       towards (dx, dz)) */
    var shapeRoof = function (g, c, y, rH, rs, col, dir) { var cx = 0, cz = 0; c.forEach(function (v) { cx += v.x; cz += v.y; }); cx /= c.length; cz /= c.length;
      if (rs === 'skillion') { var d = dir || [1, 0], pr = c.map(function (v) { return v.x * d[0] + v.y * d[1]; }), lo = Math.min.apply(null, pr), hi = Math.max.apply(null, pr), Y = function (i) { return y + rH * (pr[i] - lo) / ((hi - lo) || 1); };
        for (var i = 0; i < c.length; i++) { var j = (i + 1) % c.length; if (Y(i) - y < .05 && Y(j) - y < .05) continue; qn(g, [c[i].x, y, c[i].y], [c[j].x, y, c[j].y], [c[j].x, Y(j), c[j].y], [c[i].x, Y(i), c[i].y], col, cx, y, cz); }
        THR.ShapeUtils.triangulateShape(c, []).forEach(function (t) { var a = c[t[0]], b = c[t[1]], e = c[t[2]]; g.tri([a.x, Y(t[0]), a.y], [b.x, Y(t[1]), b.y], [e.x, Y(t[2]), e.y], col, UP); }); return; }
      var N = rs === 'pyramidal' || rs === 'cone' ? 1 : 8, prof = function (t) { if (rs === 'dome') return [Math.cos(t * Math.PI / 2), Math.sin(t * Math.PI / 2)]; if (rs === 'onion') return [t < .55 ? 1 + .35 * Math.sin(t / .55 * Math.PI * .5) * (1 - t / .55 * .3) : 1.25 * (1 - (t - .55) / .45), t]; return [1 - t, t]; };
      for (var k = 0; k < N; k++) { var p0 = prof(k / N), p1 = prof((k + 1) / N);
        for (var i2 = 0; i2 < c.length; i2++) { var a2 = c[i2], b2 = c[(i2 + 1) % c.length], P = function (v, p) { return [cx + (v.x - cx) * p[0], y + rH * p[1], cz + (v.y - cz) * p[0]]; };
          qn(g, P(a2, p0), P(b2, p0), P(b2, p1), P(a2, p1), col, cx, y - rH, cz); } } };
    var cyl = function (g, cx, cz, r, y0, y1, col, n) { n = n || 14; for (var i = 0; i < n; i++) { var a = i / n * 6.2832, b = (i + 1) / n * 6.2832; qn(g, [cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r], [cx + Math.cos(b) * r, y0, cz + Math.sin(b) * r], [cx + Math.cos(b) * r, y1, cz + Math.sin(b) * r], [cx + Math.cos(a) * r, y1, cz + Math.sin(a) * r], col, cx, (y0 + y1) / 2, cz); } };
    /* 롯데월드타워 (555 m, 123 floors; KPF): a slender cone with gently convex sides, a rounded square in plan, narrowing
       from about 85 x 78 m at the foot to 23 m at 520 m (the widths of OSM's tiers: 64 m at 260 m, 36 m at 389 m), the
       glass parting at the top into the open lantern (to 554.5 m), a pale seam up the middle of each face. The tiers'
       boxes and their wedge-shaped roof pieces are left out for this */
    var lotte = function (b, c) { var R = rect(c), Z = 520, top = 11.5, hu0 = R.hu, hv0 = R.hv, g = gs.glass, col = rgb('#a9bfd3'), seam = rgb('#e8e4d8'), N = 36, rings = [];
      var half = function (z) { var t = Math.min(1, z / Z), k2 = 1 - Math.pow(t, 1.4); return [top + (hu0 - top) * k2, top + (hv0 - top) * k2]; };
      var ring = function (z) { var h2 = half(Math.min(z, Z)), hu = h2[0], hv = h2[1], rr = Math.min(hu, hv) * .3, pts = [], corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
        if (z > Z) { var sh = 1 - (z - Z) / (554.5 - Z) * .25; hu *= sh; hv *= sh; rr *= sh; }
        corners.forEach(function (cn, ci) { var cu = cn[0] * (hu - rr), cv = cn[1] * (hv - rr), a0 = ci * Math.PI / 2; for (var j = 0; j < N / 4; j++) { var a = a0 + j / (N / 4 - 1) * Math.PI / 2, u = cu + Math.cos(a) * rr, v = cv + Math.sin(a) * rr; pts.push([R.cx + R.ux * u - R.uy * v, R.cy + R.uy * u + R.ux * v]); } }); return pts; };
      var zs = []; for (var z = 0; z < 554.5; z += z < 60 ? 15 : 20) zs.push(z); zs.push(Z); zs.push(554.5); zs = zs.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b2) { return a - b2; });
      zs.forEach(function (z) { rings.push(ring(z)); });
      for (var i = 0; i + 1 < zs.length; i++) { var A = rings[i], B = rings[i + 1], U = 0; for (var j = 0; j < A.length; j++) { var j2 = (j + 1) % A.length, L = Math.hypot(A[j2][0] - A[j][0], A[j2][1] - A[j][1]);
          qn(g, [A[j][0], zs[i], A[j][1]], [A[j2][0], zs[i], A[j2][1]], [B[j2][0], zs[i + 1], B[j2][1]], [B[j][0], zs[i + 1], B[j][1]], zs[i] >= Z ? rgb('#c6d6e2') : col, R.cx, zs[i], R.cy, [U / 3.6, zs[i] / 4.2, (U + L) / 3.6, zs[i + 1] / 4.2]); U += L; }
        if (zs[i] < Z) [0, 1, 2, 3].forEach(function (f) { var i8 = f * N / 4 + N / 4 - 1, i9 = (i8 + 1) % N, a = [(A[i8][0] + A[i9][0]) / 2, (A[i8][1] + A[i9][1]) / 2], bq = [(B[i8][0] + B[i9][0]) / 2, (B[i8][1] + B[i9][1]) / 2], o = .35;   /* the seam up the middle of each face */
          rbox(rf, { cx: (a[0] + bq[0]) / 2, cy: (a[1] + bq[1]) / 2, ux: 1, uy: 0 }, -o, o, -o, o, zs[i], zs[i + 1], seam); }); }
      var tr = rings[zs.indexOf(Z)]; THR.ShapeUtils.triangulateShape(tr.map(function (p) { return new THR.Vector2(p[0], p[1]); }), []).forEach(function (t) { rf.tri([tr[t[0]][0], Z, tr[t[0]][1]], [tr[t[1]][0], Z, tr[t[1]][1]], [tr[t[2]][0], Z, tr[t[2]][1]], rgb('#8c9aa6'), UP); });   /* the lantern is open: its floor at 520 m */
      b.H = 554.5; };
    /* a square tube from P to Q (3-D points), w half its width: a cable, a hanger, a strut */
    var beam = function (g, P, Q, w, col) { var dx = Q[0] - P[0], dy = Q[1] - P[1], dz = Q[2] - P[2], l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      var ax = dz, ay = 0, az = -dx, al = Math.hypot(ax, az); if (al < .1) { ax = 1; az = 0; al = 1; } ax /= al; az /= al; var bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
      var C = function (p, s1, s2) { return [p[0] + (ax * s1 + bx * s2) * w, p[1] + (ay * s1 + by * s2) * w, p[2] + (az * s1 + bz * s2) * w]; }, sq = [[1, 1], [-1, 1], [-1, -1], [1, -1]], mx = (P[0] + Q[0]) / 2, my = (P[1] + Q[1]) / 2, mz = (P[2] + Q[2]) / 2;
      for (var i = 0; i < 4; i++) { var a = sq[i], b = sq[(i + 1) % 4], A = C(P, a[0], a[1]), B = C(P, b[0], b[1]), C2 = C(Q, b[0], b[1]), D2 = C(Q, a[0], a[1]), nx = (A[0] + C2[0]) / 2 - mx, ny = (A[1] + C2[1]) / 2 - my, nz = (A[2] + C2[2]) / 2 - mz; g.quad(A, B, C2, D2, col, [nx / w, ny / w, nz / w]); } };
    /* 광안대교 (Busan, 2003): a suspension bridge of 200 + 500 + 200 m (Structurae), its two steel pylons 105 m tall
       (OSM) - each an H of two legs and cross-beams - and on each side a main cable sagging between their tops nearly to
       the deck and running down to the deck at the side spans' ends, hangers every 15 m. Where OSM has the pylons
       (bridge:support=pylon) and the suspended span's ends (bridge:structure=suspension), in the map's metres */
    var GW_P = [[208757, 282329], [208455, 282721]], GW_E = [[208866, 282156], [208320, 282866]], GW_TOP = 105, gwDone = false;
    var gwangan = function (b, c) { var X0 = D.region ? D.region.X0 : 0, Y0 = D.region ? D.region.Y0 : 0, Rp = rect(c), steel = rgb('#d9dcdf'), cab = rgb('#c9ccd1');
      var bx = GW_P[1][0] - GW_P[0][0], by = GW_P[1][1] - GW_P[0][1], bl = Math.hypot(bx, by); bx /= bl; by /= bl; var ux = -by, uy = bx, half = Math.max(10, Rp.hu - 1.2);   /* across the deck: the legs and the cables' planes */
      var leg = function (cx, cy) { rbox(rf, { cx: cx, cy: cy, ux: bx, uy: by }, -2.2, 2.2, -1.6, 1.6, -3, GW_TOP, steel); };
      leg(Rp.cx + ux * half, Rp.cy + uy * half); leg(Rp.cx - ux * half, Rp.cy - uy * half);
      [GW_TOP - 2, 62, LVH * 2 - 1.6, LVH - 1.6].forEach(function (yb) { rbox(rf, { cx: Rp.cx, cy: Rp.cy, ux: ux, uy: uy }, -half, half, -1.5, 1.5, yb - 3.2, yb, steel); });   /* the cross-beams: at the top, mid-way, under each of the two decks (upper 13 m, lower 6.5 m: layers 2 and 1) */
      if (gwDone) return; gwDone = true;
      var Pl = GW_P.map(function (p) { return [p[0] - X0, p[1] - Y0]; }), El = GW_E.map(function (p) { return [p[0] - X0, p[1] - Y0]; }), lowY = LVH * 2 + 4;   /* the cables come down to just over the upper deck */
      [-1, 1].forEach(function (sd) { var off = function (p) { return [p[0] + ux * half * sd, p[1] + uy * half * sd]; }, A = off(Pl[0]), B = off(Pl[1]), N = 40, prev = null;
        for (var i = 0; i <= N; i++) { var t = i / N, x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t, y = lowY + (GW_TOP - lowY) * Math.pow(2 * t - 1, 2), P = [x, y, z];   /* the main span: a parabola, as a cable carrying a deck hangs */
          if (prev) beam(rf, prev, P, .45, cab); prev = P; }
        for (var d = 15; d < bl - 10; d += 15) { var t2 = d / bl, x2 = A[0] + (B[0] - A[0]) * t2, z2 = A[1] + (B[1] - A[1]) * t2, y2 = lowY + (GW_TOP - lowY) * Math.pow(2 * t2 - 1, 2); beam(rf, [x2, y2, z2], [x2, LVH * 2 + 1.1, z2], .12, cab); }
        [[0, 0], [1, 1]].forEach(function (pe) { var T = pe[0] ? B : A, Ea = off(El[pe[1]]), prv = [T[0], GW_TOP, T[1]], M = 12;   /* the side spans: from the pylon's top down to the deck at the span's end */
          for (var j = 1; j <= M; j++) { var s2 = j / M, P2 = [T[0] + (Ea[0] - T[0]) * s2, LVH * 2 + 2 + (GW_TOP - LVH * 2 - 2) * Math.pow(1 - s2, 1.6), T[1] + (Ea[1] - T[1]) * s2]; beam(rf, prv, P2, .45, cab); prv = P2;
            if (j < M) beam(rf, P2, [P2[0], 1.2, P2[2]], .12, cab); } }); }); };
    var oneB0 = function (b, k) { if (b.skip) return; if (b.lmk === 'gwangan') { var cG = b.p.map(function (p) { return new THR.Vector2(p[0], p[1]); }); if (THR.ShapeUtils.isClockWise(cG)) cG.reverse(); gwangan(b, cG); b.H = GW_TOP; return; } if (b.lmk === 'lotte') { var cL = b.p.map(function (p) { return new THR.Vector2(p[0], p[1]); }); if (THR.ShapeUtils.isClockWise(cL)) cL.reverse(); lotte(b, cL); return; }
      var c = b.p.map(function (p) { return new THR.Vector2(p[0], p[1]); }); if (c.length < 3) return; if (THR.ShapeUtils.isClockWise(c)) c.reverse(); var area = Math.abs(THR.ShapeUtils.area(c)), nm = b.nm || '';
      /* building=roof: a canopy (a filling station's, a car park's) - a slab 5 m up on posts at its corners, open below */
      if (b.k === 'roof' && !(b.h > 9)) { b.H = 5; poly(trad, c.map(function (v) { return [v.x, v.y]; }), 5.4, rgb('#e9e9e6')); poly(trad, c.map(function (v) { return [v.x, v.y]; }).reverse(), 4.8, rgb('#d6d6d2')); for (var e0 = 0; e0 < c.length; e0++) { var A0 = c[e0], B0 = c[(e0 + 1) % c.length], L0 = Math.hypot(B0.x - A0.x, B0.y - A0.y); if (L0 < .3) continue; rbox(trad, { cx: (A0.x + B0.x) / 2, cy: (A0.y + B0.y) / 2, ux: (B0.x - A0.x) / L0, uy: (B0.y - A0.y) / L0 }, -L0 / 2, L0 / 2, -.05, .05, 4.8, 5.4, rgb('#9aa0a6')); if (L0 > 3) rbox(trad, { cx: A0.x, cy: A0.y, ux: 1, uy: 0 }, -.2, .2, -.2, .2, 0, 4.8, rgb('#d8d8d4')); } return; }
      var isTrad = (b.hi || /(문|전|각|루|당|재|헌|정|궁)$/.test(nm) && !(b.h > 25) && nearHist(c)) && !/(박물관|미술관|빌딩|센터|회관|청사)/.test(nm);
      if (isTrad || b.k === 'gatehouse') { var R = rect(c); tradAt.push([R.cx, R.cy]); var hu = R.hu, hv = R.hv;
        /* a ring or an L (the roofed corridors, 행각, round a courtyard): a narrow hall along each side instead of one roof */
        var GATE = nm === '광화문' || nm === '숭례문' || nm === '흥인지문';
        if (area / (4 * hu * hv) < .62 && !GATE) { var mx = 0, my = 0; c.forEach(function (v) { mx += v.x; my += v.y; }); mx /= c.length; my /= c.length;
          for (var e = 0; e < c.length; e++) { var A = c[e], B = c[(e + 1) % c.length], L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 5) continue; var ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, nx = -uy, ny = ux; if ((mx - A.x) * nx + (my - A.y) * ny < 0) { nx = -nx; ny = -ny; }
            var dpt = Math.min(5.5, Math.max(2.5, hv * .5)), Rc = { cx: (A.x + B.x) / 2 + nx * dpt / 2, cy: (A.y + B.y) / 2 + ny * dpt / 2, ux: ux, uy: uy };
            rbox(trad, Rc, -L / 2, L / 2, -dpt / 2 - .3, dpt / 2 + .3, 0, .6, rgb('#c3bcae')); hall(trad, Rc, L / 2 - .2, dpt / 2 - .2, .6, 3.4, { eave: 1.2, pitch: .7 }); } return; }
        if (GATE) {   /* the granite base with its arches (광화문 three; 숭례문 and 흥인지문 one, 홍예), then two storeys of gate tower: 숭례문 a two-storey hipped (우진각) pavilion of 5 x 2 bays (정면 5칸 측면 2칸; Encyclopedia of Korean Culture) */
          /* 흥인지문: OSM draws its granite base (육축) and its half-ring outer wall (옹성, the one gate of Seoul's walls that
             has it, open to the south) as one outline. The two are told apart: the base is the strip along the outline's
             longest side, within 18 m of it (here about 52 x 15 m); the rest is the 옹성, a C of wall about 6 m thick, 23 m
             out. The arch (홍예) runs through the base at the 옹성's middle, the two-storey 5 x 2 bay pavilion over it */
          if (nm === '흥인지문' && c.length > 20) { var LP = c.map(function (v) { return [v.x, v.y]; }), NL = LP.length, lb = 0, E0 = null, E1 = null;
            /* the base's face: the longest nearly straight run of the outline (its edges turning under 10 degrees) */
            for (var e1 = 0; e1 < NL; e1++) { var a1 = LP[e1], k2 = e1, L2 = 0; while (k2 - e1 < NL - 1) { var p1 = LP[k2 % NL], p2 = LP[(k2 + 1) % NL], d1x = p2[0] - p1[0], d1y = p2[1] - p1[1], l1 = Math.hypot(d1x, d1y), dx0 = p2[0] - a1[0], dy0 = p2[1] - a1[1], l0 = Math.hypot(dx0, dy0); if (l0 > 1 && L2 > 0 && (d1x * dx0 + d1y * dy0) / (l1 * l0 || 1) < .985) break; L2 += l1; k2++; } if (L2 > lb) { lb = L2; E0 = a1; E1 = LP[k2 % NL]; } }
            var eux = (E1[0] - E0[0]) / (Math.hypot(E1[0] - E0[0], E1[1] - E0[1]) || 1), euy = (E1[1] - E0[1]) / (Math.hypot(E1[0] - E0[0], E1[1] - E0[1]) || 1), dOf = function (p) { return Math.abs(-(p[0] - E0[0]) * euy + (p[1] - E0[1]) * eux); };
            var inB = LP.map(function (p) { return dOf(p) <= 18; }), baseP = LP.filter(function (p, i) { return inB[i]; }), ringP = [];
            for (var s0 = 0; s0 < LP.length; s0++) if (inB[s0] && !inB[(s0 + 1) % LP.length]) { var k1 = s0, run1 = [LP[k1]]; do { k1 = (k1 + 1) % LP.length; run1.push(LP[k1]); } while (!inB[k1] && run1.length <= LP.length); if (run1.length > ringP.length) ringP = run1; }   /* the longest stretch off the base */
            var RB = rect(baseP.map(function (p) { return new THR.Vector2(p[0], p[1]); })), stone = rgb('#ada596'), cap = rgb('#999284'), dark = rgb('#1d1f22'), brick = rgb('#8e8c86'), brickC = rgb('#6f6d68'), earth = rgb('#c7b28c');
            var rc = [0, 0]; ringP.forEach(function (p) { rc[0] += p[0] / ringP.length; rc[1] += p[1] / ringP.length; }); var u0 = Math.max(-RB.hu + 16, Math.min(RB.hu - 16, (rc[0] - RB.cx) * RB.ux + (rc[1] - RB.cy) * RB.uy));
            var sv0 = ((rc[0] - RB.cx) * -RB.uy + (rc[1] - RB.cy) * RB.ux) > 0 ? 1 : -1, cc = [RB.cx + RB.ux * u0 - RB.uy * sv0 * RB.hv, RB.cy + RB.uy * u0 + RB.ux * sv0 * RB.hv], dC = function (p) { return Math.hypot(p[0] - cc[0], p[1] - cc[1]); }, maxD = Math.max.apply(null, ringP.map(dC));
            /* as the photographs show it (Wikimedia Commons: 'Heunginjimun, Seoul', 'Dongdaemun View', 'Heunginjimun Gate,
               side view', scaled by the people beside it): the base about 6 m high and 20 m along its top - shorter than the
               pavilion's lower eaves (about 23 m), which overhang its ends - its two ends stepped down as stairs on the
               city side to about 31 m along the ground; a grey brick wall (about 1.1 m) round its top; the arch about 4.5 m
               high and 3.4 m wide; the ridge about 15 m up. OSM's outline (52 m) takes in the low wall left on either side,
               drawn so. The 옹성: granite about 4.6 m high, a brick parapet with gun slits (여장, about 1.5 m) on its outer
               edge, a low one on the inner; bare earth inside */
            var BH = 6, TOP = 10, BOT = 15.5, RBc = { cx: RB.cx + RB.ux * u0, cy: RB.cy + RB.uy * u0, ux: RB.ux, uy: RB.uy }, hv = RB.hv;
            rbox(trad, RBc, -TOP, TOP, -hv, hv, 0, BH, stone); rbox(trad, RBc, -TOP - .15, TOP + .15, -hv - .15, hv + .15, BH - .35, BH, cap);
            [-1, 1].forEach(function (sg) { var N = 12; for (var k = 0; k < N; k++) { var ua = TOP + (BOT - TOP) * k / N, ub = TOP + (BOT - TOP) * (k + 1) / N, yh = BH * (1 - (k + .5) / N);   /* the stairs down each end */
                rbox(trad, RBc, sg > 0 ? ua : -ub, sg > 0 ? ub : -ua, -hv, hv, 0, Math.max(.3, yh), stone); }
              rbox(trad, RBc, sg > 0 ? BOT : -RB.hu, sg > 0 ? RB.hu : -BOT, -1.6, 1.6, 0, 2.2, stone); rbox(trad, RBc, sg > 0 ? BOT : -RB.hu, sg > 0 ? RB.hu : -BOT, -1.6, 1.6, 2.2, 2.9, brick); });   /* the low wall beyond */
            [[-TOP, TOP, -hv, -hv + .45], [-TOP, TOP, hv - .45, hv], [-TOP, -TOP + .45, -hv, hv], [TOP - .45, TOP, -hv, hv]].forEach(function (w) { rbox(trad, RBc, w[0], w[1], w[2], w[3], BH, BH + 1, brick); rbox(trad, RBc, w[0] - .05, w[1] + .05, w[2] - .05, w[3] + .05, BH + 1, BH + 1.15, brickC); });   /* the brick wall round the top */
            if (ringP.length > 4) { var OH = 4.6; poly(trad, ringP, OH, cap); for (var r1 = 0; r1 < ringP.length - 1; r1++) { var pa = ringP[r1], pb = ringP[r1 + 1], ln = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]); if (ln < .05) continue; var nn = [(pb[1] - pa[1]) / ln, 0, -(pb[0] - pa[0]) / ln];
                trad.quad([pa[0], 0, pa[1]], [pb[0], 0, pb[1]], [pb[0], OH, pb[1]], [pa[0], OH, pa[1]], stone, nn); trad.quad([pa[0], OH, pa[1]], [pb[0], OH, pb[1]], [pb[0], 0, pb[1]], [pa[0], 0, pa[1]], stone, [-nn[0], 0, -nn[2]]);
                var far = dC(pa) > maxD * .84 && dC(pb) > maxD * .84, ends = dOf(pa) <= 19 || dOf(pb) <= 19; if (ln < .5 || ends) continue;
                var Rw = { cx: (pa[0] + pb[0]) / 2, cy: (pa[1] + pb[1]) / 2, ux: (pb[0] - pa[0]) / ln, uy: (pb[1] - pa[1]) / ln }, sg = ((cc[0] - Rw.cx) * -Rw.uy + (cc[1] - Rw.cy) * Rw.ux) > 0 ? 1 : -1, v0 = sg > 0 ? 0 : -.6, v1 = sg > 0 ? .6 : 0;
                if (far) { rbox(trad, Rw, -ln / 2 - .02, ln / 2 + .02, v0, v1, OH, OH + .9, brick); for (var m1 = .2; m1 < ln - .5; m1 += 1.4) rbox(trad, Rw, -ln / 2 + m1, -ln / 2 + m1 + .9, v0, v1, OH + .9, OH + 1.5, brick); rbox(trad, Rw, -ln / 2, ln / 2, v0 - .03, v1 + .03, OH + 1.5, OH + 1.6, brickC); }   /* 여장: merlons 0.9 m, gaps 0.5 m */
                else rbox(trad, Rw, -ln / 2 - .02, ln / 2 + .02, v0, v1, OH, OH + .7, brick); } }   /* the inner edge's low wall */
            var aw = 1.7, ah = 4.5; [-hv - .05, hv + .05].forEach(function (v) { rbox(trad, RBc, -aw, aw, v - .06, v + .06, 0, ah - aw, dark); for (var s4 = 0; s4 < 6; s4++) { var w4 = aw * Math.cos(s4 / 6 * Math.PI / 2); rbox(trad, RBc, -w4, w4, v - .06, v + .06, ah - aw, ah - aw + (s4 + 1) * aw / 6, dark); } });
            /* the pavilion: 5 x 2 bays, its columns about 19.6 x 8 m, the lower eaves 2.5 m out (about 25 m, past the base's top at both ends as in the photographs), the upper storey a little smaller */
            var y4 = hall(trad, RBc, 9.8, Math.min(4.2, hv * .56), BH, 3.4, { eave: 2.5, pitch: .3, wall: '#5e2a22', bays: [5, 2], roof: '#4a4744' }); hall(trad, RBc, 9.0, Math.min(3.6, hv * .48), y4 - 1.7, 3.2, { eave: 2.6, wall: '#6a3a2c', bays: [5, 2], roof: '#4a4744' });   /* dark red woodwork between the columns (the photographs), not plastered walls */ b.H = 16; return; }
          /* 숭례문, as the photographs show it (Wikimedia Commons: 'Sungnyemun Gate, front, 2013' after the 2013 restoration,
             'Korea-Seoul-Namdaemun-Sungnyemun-08', 2007; scaled by the people beside it): the base 6.5 m high (6.67 m above
             today's ground: 문화일보, 2010 복원 보도) and about 22 m along its top, its ends falling away to the ground (OSM's
             outline, about 34 x 21 m, is the base's foot), stairs on the city side; a brick wall about 1.4 m round its top;
             the arch about 4 m wide and 5 m high; the two-storey 5 x 2 bay pavilion's lower eaves about 28 m across,
             overhanging the base's ends; the ridge about 17 m up */
          if (nm === '숭례문') { var stoneS = rgb('#b3ab9c'), capS = rgb('#9d9688'), brickS = rgb('#8e8c86'), brickSC = rgb('#6f6d68'), darkS = rgb('#1d1f22'), BHs = 6.5, TOPs = Math.min(11, hu - 2), hvS = hv;
            rbox(trad, R, -TOPs, TOPs, -hvS, hvS, 0, BHs, stoneS); rbox(trad, R, -TOPs - .15, TOPs + .15, -hvS - .15, hvS + .15, BHs - .35, BHs, capS);
            [-1, 1].forEach(function (sg) { var N = 12; for (var k = 0; k < N; k++) { var ua = TOPs + (hu - TOPs) * k / N, ub = TOPs + (hu - TOPs) * (k + 1) / N, yh = BHs * (1 - (k + .5) / N); rbox(trad, R, sg > 0 ? ua : -ub, sg > 0 ? ub : -ua, -hvS * .92, hvS * .92, 0, Math.max(.3, yh), stoneS); } });   /* the ends: stepped down to the foot */
            [[-TOPs, TOPs, -hvS, -hvS + .45], [-TOPs, TOPs, hvS - .45, hvS], [-TOPs, -TOPs + .45, -hvS, hvS], [TOPs - .45, TOPs, -hvS, hvS]].forEach(function (w) { rbox(trad, R, w[0], w[1], w[2], w[3], BHs, BHs + 1.3, brickS); rbox(trad, R, w[0] - .05, w[1] + .05, w[2] - .05, w[3] + .05, BHs + 1.3, BHs + 1.45, brickSC); });
            var awS = 2, ahS = 5; [-hvS - .05, hvS + .05].forEach(function (v) { rbox(trad, R, -awS, awS, v - .06, v + .06, 0, ahS - awS, darkS); for (var s5 = 0; s5 < 6; s5++) { var w5 = awS * Math.cos(s5 / 6 * Math.PI / 2); rbox(trad, R, -w5, w5, v - .06, v + .06, ahS - awS, ahS - awS + (s5 + 1) * awS / 6, darkS); } });
            var y5 = hall(trad, R, 11.4, Math.min(5, hvS * .5), BHs, 3.6, { eave: 2.6, pitch: .3, wall: '#5e2a22', bays: [5, 2], roof: '#45474a' }); hall(trad, R, 10.4, Math.min(4.3, hvS * .43), y5 - 1.7, 3.4, { eave: 2.7, wall: '#6a3a2c', bays: [5, 2], roof: '#45474a' }); b.H = 17; return; }
          if (nm !== '광화문') { var bh2 = 6.2, aw = Math.min(2.6, hv * .35); rbox(trad, R, -hu, hu, -hv, hv, 0, bh2, rgb('#c9c2b4')); rbox(trad, R, -hu - .2, hu + .2, -hv - .2, hv + .2, bh2 - .5, bh2, rgb('#b5ad9e'));
            [-hv - .05, hv + .05].forEach(function (v) { rbox(trad, R, -aw, aw, v - .06, v + .06, 0, 5.2 - aw * .6, rgb('#1d1f22')); for (var s3 = 0; s3 < 5; s3++) { var w3 = aw * Math.cos(s3 / 5 * Math.PI / 2); rbox(trad, R, -w3, w3, v - .06, v + .06, 5.2 - aw * .6, 5.2 - aw * .6 + (s3 + 1) * aw * .12, rgb('#1d1f22')); } });
            var y3 = hall(trad, R, hu * .7, hv * .62, bh2, 4.4, { eave: 1.7, pitch: .32 }); hall(trad, R, hu * .62, hv * .52, y3 - 1.7, 3.6, { eave: 2 }); return; }
          var bh = 7.2; rbox(trad, R, -hu, hu, -hv, hv, 0, bh, rgb('#c9c2b4')); rbox(trad, R, -hu - .2, hu + .2, -hv - .2, hv + .2, bh - .5, bh, rgb('#b5ad9e'));
          [[-0, 2.9, 5.6], [-hu * .55, 2.3, 5.0], [hu * .55, 2.3, 5.0]].forEach(function (ar) { [-hv - .05, hv + .05].forEach(function (v) { rbox(trad, R, ar[0] - ar[1], ar[0] + ar[1], v - .06, v + .06, 0, ar[2] - ar[1] * .6, rgb('#1d1f22')); for (var s2 = 0; s2 < 5; s2++) { var w2 = ar[1] * Math.cos(s2 / 5 * Math.PI / 2); rbox(trad, R, ar[0] - w2, ar[0] + w2, v - .06, v + .06, ar[2] - ar[1] * .6, ar[2] - ar[1] * .6 + (s2 + 1) * ar[1] * .12, rgb('#1d1f22')); } }); });
          var y1 = hall(trad, R, hu * .62, hv * .62, bh, 4.2, { eave: 1.6, pitch: .35 }); hall(trad, R, hu * .5, hv * .5, y1 - 1.6, 3.4, { eave: 1.8 }); return; }
        if (nm === '경회루') {   // stone pillars over the pond, the upper hall, a broad roof
          /* 7 bays by 5 on 48 stone pillars 4.7 m tall - 24 square ones round the outside, 24 round ones within; 34.4 x
             28.5 m and 21.5 m high (Encyclopedia of Korean Culture; Seoul Metropolitan Government) */
          rbox(trad, R, -hu - 1, hu + 1, -hv - 1, hv + 1, 0, .9, rgb('#b9b3a6')); var pil = rgb('#d2ccbf');
          var ring = function (su, sv, w) { for (var i = 0; i <= 7; i++) [-1, 1].forEach(function (sg) { var u = -su + 2 * su * i / 7; rbox(trad, R, u - w, u + w, sg * sv - w, sg * sv + w, .9, 5.6, pil); }); for (var j = 1; j < 5; j++) [-1, 1].forEach(function (sg) { var v = -sv + 2 * sv * j / 5; rbox(trad, R, sg * su - w, sg * su + w, v - w, v + w, .9, 5.6, pil); }); };
          ring(hu - .5, hv - .5, .5); ring(hu * .66, hv * .58, .42);
          rbox(trad, R, -hu, hu, -hv, hv, 5.6, 6.3, rgb('#7a5a40')); hall(trad, R, hu, hv, 6.3, 4.4, { open: true, eave: 2.6, pitch: .66 }); return; }
        if (nm === '근정전') {   // a two-tier granite terrace with balustrades, two roofs
          rbox(trad, R, -hu - 9, hu + 9, -hv - 8, hv + 8, 0, 1.4, rgb('#c3bcae')); rbox(trad, R, -hu - 5, hu + 5, -hv - 4.5, hv + 4.5, 1.4, 2.8, rgb('#cbc5b8'));
          var y2 = hall(trad, R, hu, hv, 2.8, 6.2, { eave: 2.2, pitch: .3 }); hall(trad, R, hu * .78, hv * .7, y2 - 2.2, 4.6, { eave: 2.4 }); return; }
        var gate = b.k === 'gatehouse' || /문$/.test(nm), two = nm === '흥례문' || nm === '근정문' && false;
        rbox(trad, R, -hu - .9, hu + .9, -hv - .9, hv + .9, 0, gate ? .7 : 1.1, rgb('#c3bcae'));
        var yy = hall(trad, R, Math.max(1.2, hu - .2), Math.max(1.2, hv - .2), gate ? .7 : 1.1, gate ? 5 : 4.4, { roof: b.rc && /^#/.test(b.rc) ? b.rc : null });
        if (two) hall(trad, R, hu * .7, hv * .7, yy - 1.8, 3.2);
        if (gate) [-hv - .02, hv + .02].forEach(function (v) { rbox(trad, R, -1.5, 1.5, v - .05, v + .05, .7, 4.3, rgb('#5b2a20')); }); return; }
      // a modern building
      var lv = parseFloat(b.lv) || 0, h = b.h || (lv ? lv * 3.3 : guessH(b.k, nm, area, k)); b.H = h;
      var y0 = Math.max(0, parseFloat(b.mh) || 0); if (y0 >= h - .3) y0 = 0;   /* a part that starts off the ground (min_height) */
      var rs3 = b.rs, shaped = rs3 === 'dome' || rs3 === 'onion' || rs3 === 'pyramidal' || rs3 === 'cone' || (rs3 === 'skillion' && b.sk), rH = 0;
      if (shaped) { var Rq = rect(c); rH = parseFloat(b.rh) || (rs3 === 'skillion' ? h - y0 : rs3 === 'dome' ? Rq.hv : Rq.hv * 1.3); rH = Math.max(.3, Math.min(rH, h - y0)); }
      var wt = h - rH, rCol = rgb(colOf(b.rc) || colOf(b.bc) || '#9aa0a6');
      var aptN = b.k === 'apartments' || b.k === 'residential' || /\d+동$|아파트/.test(nm), rh9 = (k * 2246822519) >>> 0;
      var kind = /세종문화회관/.test(nm) || b.lmk === 'plain' ? 'stone' : b.bm === 'glass' && !aptN ? 'glass' : aptN ? 'apt' : b.k === 'church' || b.bm === 'brick' ? 'brick' : (h > 45 && rh9 % 10 < 7) || (b.k === 'office' && h > 25 && rh9 % 10 < 6) ? 'glass' : 'office';   /* not every tower is glass: Seoul has as many stone and tile-clad ones */
      var pal = PAL[kind] || PAL.office, col = colOf(b.bc) ? colOf(b.bc) : nm === '교보생명빌딩' ? '#5d4b3d' : /정부서울청사/.test(nm) ? '#eeeeea' : kind === 'stone' ? '#e8e2d4' : pal[k % pal.length]; col = rgb(col);
      if (b.part && area < 40 && h > 8 && c.length <= 6) { var mx5 = 0, mz5 = 0; c.forEach(function (v) { mx5 += v.x; mz5 += v.y; }); cyl(rf, mx5 / c.length, mz5 / c.length, Math.sqrt(area / Math.PI), y0, h, col); return; }   /* a column of a colonnade (국회의사당's 24) */
      if (y0 > 0 || shaped) { if (wt - y0 > .2) for (var s5 = 0; s5 < c.length; s5++) wallq(gs[kind], c[s5], c[(s5 + 1) % c.length], y0, wt, col, 3.6, 3.3);
        if (shaped) shapeRoof(rf, c, wt, rH, rs3, rCol, b.sk); else poly(rf, c.map(function (v) { return [v.x, v.y]; }), wt, rCol);
        if (y0 > 0) poly(rf, c.map(function (v) { return [v.x, v.y]; }).reverse(), y0, col); return; }   /* a part off the ground, or with a shaped roof: its walls, its roof, its underside */
      if (SIMPLE && kind !== 'stone') { for (var s2 = 0; s2 < c.length; s2++) wallq(gs[kind], c[s2], c[(s2 + 1) % c.length], 0, h, col, 3.6, 3.3); var rs = (k * 2654435761) >>> 0; poly(rf, c.map(function (v) { return [v.x, v.y]; }), h, rgb(kind === 'glass' ? '#8c949b' : h < 20 && rs % 10 < 6 ? (rs % 3 ? '#3f8a70' : '#4b967b') : '#a4a9ad')); return; }   /* far away: the walls and the roof only */
      var shopG = (kind === 'office' || kind === 'brick' || (kind === 'apt' && b.k !== 'apartments')) && h >= 6 && h < 60 && area < 4000, gH = shopG ? 4 : 0;   /* shops along the ground floor, as on nearly every street of offices here */
      for (var i2 = 0; i2 < c.length; i2++) { var a = c[i2], d = c[(i2 + 1) % c.length]; if (gH) wallq(gs.shop, a, d, 0, gH, [1, 1, 1], 4, 4); wallq(gs[kind], a, d, gH, h, col, kind === 'stone' ? 2.4 : 3.6, kind === 'stone' ? h : 3.3); }
      var rh2 = (k * 2654435761) >>> 0; poly(rf, c.map(function (v) { return [v.x, v.y]; }), h, rgb(kind === 'glass' ? '#8c949b' : h < 20 && rh2 % 10 < 6 ? (rh2 % 3 ? '#3f8a70' : '#4b967b') : '#a4a9ad'));   // low roofs mostly green waterproofing, as Seoul's are
      /* the roof's edge: a parapet 0.9 m high round it; on top, what Seoul's roofs carry - a stair house, cooling units,
         a water tank - placed by the building's number so each roof differs; at its foot a soft shadow on the ground */
      var parC = rgb(kind === 'glass' ? '#9aa4ad' : '#c9c5bc');
      for (var e2 = 0; e2 < c.length; e2++) { var A2 = c[e2], B2 = c[(e2 + 1) % c.length], L2 = Math.hypot(B2.x - A2.x, B2.y - A2.y); if (L2 < .5) continue; var ux2 = (B2.x - A2.x) / L2, uy2 = (B2.y - A2.y) / L2;
        rbox(rf, { cx: (A2.x + B2.x) / 2 - uy2 * .15, cy: (A2.y + B2.y) / 2 + ux2 * .15, ux: ux2, uy: uy2 }, -L2 / 2, L2 / 2, -.15, .15, h, h + .9, parC);
        aog.quad([A2.x, .07, A2.y], [B2.x, .07, B2.y], [B2.x + uy2 * 1.4, .07, B2.y - ux2 * 1.4], [A2.x + uy2 * 1.4, .07, A2.y - ux2 * 1.4], [0, 0, 0], UP, [1, 0, 1, 1]); }
      if (h > 7 && kind !== 'stone') { var Rr = rect(c), q2 = rh2, ru = Math.max(.5, Rr.hu - 2), rv = Math.max(.5, Rr.hv - 2), unit = rgb('#b7bbbe'), dark = rgb('#7c8288');
        var cp = c.map(function (v) { return [v.x, v.y]; }), onRoof = function (R, u0, u1, v0, v1) { return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].every(function (q) { return inPoly(R.cx + R.ux * q[0] - R.uy * q[1], R.cy + R.uy * q[0] + R.ux * q[1], cp); }); };   /* an L, a U or a courtyard leaves part of the bounding rectangle open air: nothing stands there */
        var put = function (fu, fv, a1, b1, hh, col) { var u = (fu * 2 - 1) * Math.max(0, ru - a1), v = (fv * 2 - 1) * Math.max(0, rv - b1); if (onRoof(Rr, u - a1, u + a1, v - b1, v + b1)) rbox(rf, Rr, u - a1, u + a1, v - b1, v + b1, h, h + hh, col); };
        if (Rr.hu > 3 && Rr.hv > 3) put((q2 % 7) / 6, (q2 % 5) / 4, 1.6, 1.4, 2.8, rgb('#d3d0c8'));
        for (var n2 = 0; n2 < 1 + (q2 % 4); n2++) put(((q2 >> (3 + n2)) % 9) / 8, ((q2 >> (7 + n2)) % 9) / 8, .7, .5, 1.1, n2 % 2 ? unit : dark);
        if (q2 % 3 === 0 && Rr.hu > 4) put(((q2 >> 11) % 5) / 4, ((q2 >> 13) % 5) / 4, 1.1, 1.1, 2.2, rgb('#9fb3c3')); }
      if (kind === 'stone') { var Rs = rect(c); rbox(rf, Rs, -Rs.hu - 2, Rs.hu + 2, -Rs.hv - 2, Rs.hv + 2, h - 1.6, h, rgb('#d8d1c2')); }   // the Sejong Center: thick simplified eaves (추녀) over the colonnade
      if (h > 25 && area > 400) { var R2 = rect(c), cp2 = c.map(function (v) { return [v.x, v.y]; }); if (inPoly(R2.cx, R2.cy, cp2)) rbox(rf, R2, -Math.min(5, R2.hu * .4), Math.min(5, R2.hu * .4), -Math.min(3.5, R2.hv * .4), Math.min(3.5, R2.hv * .4), h, h + 3.2, rgb('#c8ccd0')); }
        };
    var aoTex = (function () { var c = document.createElement('canvas'); c.width = 4; c.height = 64; var x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 64); return new THR.CanvasTexture(c); })();
    var aoMat = new THR.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, side: THR.DoubleSide }), facM = {}, plainM = new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide });
    /* a building on a slope stands as one on a hillside is built: on a level platform. Its floor is at the land on its
       uphill side, less a half-basement there (up to 3 m, and no more than 30% of its height) - so no building is buried
       in the hill; on its downhill side the platform's retaining wall (축대) of granite or concrete makes up the
       difference, down into the land. The land under it is sampled at its corners and every 6 m inside */
    var plinthC = rgb('#a39d90'), plinthT = rgb('#8f897d');
    var inPb = function (x, y, p) { var o = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) { var a = p[i], c = p[j]; if ((a[1] > y) !== (c[1] > y) && x < (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1]) + a[0]) o = !o; } return o; };
    var oneB = function (b, k) { if (b.zb == null) { var lo = 1e9, hi = -1e9, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; b.p.forEach(function (p) { var h = TH(p[0], p[1]); lo = Math.min(lo, h); hi = Math.max(hi, h); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
        if (x1 - x0 < 400 && y1 - y0 < 400) for (var gx = x0 + 3; gx < x1; gx += 6) for (var gy = y0 + 3; gy < y1; gy += 6) if (inPb(gx, gy, b.p)) hi = Math.max(hi, TH(gx, gy));
        var Hb = b.H || b.h || (b.lv ? b.lv * 3.3 : 6.6), allow = Math.min(3, Hb * .3); b.zb = lo < 1e8 ? Math.max(lo, hi - allow) : 0; b.zlo = lo < 1e8 ? lo : 0; }
      GBLIFT = b.zb; try { oneB0(b, k); } finally { GBLIFT = 0; }
      if (b.zb > b.zlo + .3 && !b.skip && b.p.length > 2) for (var i = 0; i < b.p.length; i++) { var A = b.p[i], B = b.p[(i + 1) % b.p.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < .1) continue;   /* the retaining wall round its foot, from below the land up to its floor */
        var ya = TH(A[0], A[1]) - .4, yb = TH(B[0], B[1]) - .4; if (ya >= b.zb && yb >= b.zb) continue; var nx = (B[1] - A[1]) / L, ny = -(B[0] - A[0]) / L;
        trad.quad([A[0], Math.min(ya, b.zb), A[1]], [B[0], Math.min(yb, b.zb), B[1]], [B[0], b.zb, B[1]], [A[0], b.zb, A[1]], plinthC, [nx, 0, ny]); trad.quad([A[0], b.zb, A[1]], [B[0], b.zb, B[1]], [B[0], Math.min(yb, b.zb), B[1]], [A[0], Math.min(ya, b.zb), A[1]], plinthC, [-nx, 0, -ny]); } };
    var setNew = function () { gs = {}; Object.keys(TEX).forEach(function (k) { gs[k] = new GB(); }); rf = new GB(); trad = new GB(); aog = new GB(); }, SIMPLE = false;
    var flush = function (out) { var add = function (m) { scene.add(m); if (out) out.push(m); }; if (aog.p.length) { var aoM = new THR.Mesh(aog.geo(), aoMat); aoM.renderOrder = 1; add(aoM); }
      Object.keys(gs).forEach(function (k) { if (!gs[k].p.length) return; if (!facM[k]) { var fs2 = facadeSet(k); facM[k] = new THR.MeshLambertMaterial({ vertexColors: true, map: fs2.map, emissiveMap: fs2.em, emissive: 0xffffff, emissiveIntensity: nightMats[0] ? nightMats[0].emissiveIntensity : 0, side: THR.DoubleSide }); nightMats.push(facM[k]); } var bm2 = new THR.Mesh(gs[k].geo(), facM[k]); bm2.castShadow = bm2.receiveShadow = true; add(bm2); });
      [rf, trad].forEach(function (gg) { if (!gg.p.length) return; var m5 = new THR.Mesh(gg.geo(), plainM); m5.castShadow = m5.receiveShadow = true; add(m5); }); setNew(); };
    /* Far buildings are drawn simply (4. LOD): in 100 m cells, each cell's buildings as plain walls (the same facade, so
       the windows and their night light match) and a flat roof - no ground-floor shops, parapets, roof plant or ground
       shadow, about a third of the triangles. A cell within 230 m of the taxi gets its full buildings, made a few
       milliseconds a frame, and its simple ones are hidden; one beyond 330 m goes back to simple (the full ones freed). The
       historic halls, canopies and the like are always full. */
    (function () { var X0 = D.region ? D.region.X0 : 0, Y0 = D.region ? D.region.Y0 : 0, cen = function (b) { var x = 0, y = 0; b.p.forEach(function (p) { x += p[0]; y += p[1]; }); return [x / b.p.length, y / b.p.length]; };
      /* an outline whose building:parts fill at least half of it is not drawn: the parts are the building */
      var PG = {}, parts = D.blds.filter(function (b) { return b.part; }); parts.forEach(function (b) { var q = cen(b); b._c = q; b._a = Math.abs(ringArea(b.p)); var key = Math.floor(q[0] / 50) + ',' + Math.floor(q[1] / 50); (PG[key] = PG[key] || []).push(b); });
      if (parts.length) D.blds.forEach(function (b) { if (b.part || b.p.length < 3) return; var xs = b.p.map(function (p) { return p[0]; }), ys = b.p.map(function (p) { return p[1]; }), a = Math.abs(ringArea(b.p)), got = 0;
        for (var gx = Math.floor(Math.min.apply(null, xs) / 50); gx <= Math.floor(Math.max.apply(null, xs) / 50); gx++) for (var gy = Math.floor(Math.min.apply(null, ys) / 50); gy <= Math.floor(Math.max.apply(null, ys) / 50); gy++) (PG[gx + ',' + gy] || []).forEach(function (q) { if (inPoly(q._c[0], q._c[1], b.p)) got = Math.max(got, q._a); });
        if (got >= a * .5) b.skip = 1; });
      /* a skillion with no direction in the data rises towards the tallest part near it (63빌딩's wings lean on the tower) */
      parts.forEach(function (b) { if (b.rs !== 'skillion' || b.k === 'roof') return; var best = null; parts.forEach(function (o) { if (o === b || !(o.h > b.h)) return; var d = Math.hypot(o._c[0] - b._c[0], o._c[1] - b._c[1]); if (d < 80 && (!best || o.h > best.h)) best = o; });
        if (best) { var dx = best._c[0] - b._c[0], dy = best._c[1] - b._c[1], l = Math.hypot(dx, dy) || 1; b.sk = [dx / l, dy / l]; } });
      /* the landmarks: 롯데월드타워 its own lofted tower (its tiers and their wedge roofs left out); DDP's skin, smooth silver
         aluminium panels (Zaha Hadid, 2014), plain */
      D.blds.forEach(function (b) { var q = cen(b); GW_P.forEach(function (p) { if (Math.hypot(q[0] - (p[0] - X0), q[1] - (p[1] - Y0)) < 15) b.lmk = 'gwangan'; }); });   /* 광안대교's pylons */
      /* the city gates are drawn whole from their outline (oneB): OSM's pieces of them - the pavilion as a building of two
         or four levels, its roofs as building=roof - would stand inside as plain blocks with windows (숭례문's did) */
      var gates0 = D.blds.filter(function (b) { return /^(광화문|숭례문|흥인지문)$/.test(b.nm || '') && b.p.length > 3; });
      if (gates0.length) D.blds.forEach(function (b) { if (gates0.indexOf(b) >= 0 || b.nm) return; var x = 0, y = 0; b.p.forEach(function (p) { x += p[0]; y += p[1]; }); x /= b.p.length; y /= b.p.length; if (gates0.some(function (G) { return inPoly(x, y, G.p); })) b.skip = true; });
      var lt = [29845 - X0, 20885 - Y0], lfirst = null; D.blds.forEach(function (b) { if (!b.part) { if (b.nm === '동대문디자인플라자') { b.lmk = 'plain'; b.bc = b.bc || '#c6cacf'; b.rc = b.rc || '#c6cacf'; } return; } var q = b._c; if (Math.hypot(q[0] - lt[0], q[1] - lt[1]) > 64 || !((b.h || 0) >= 130 || b.k === 'roof')) return;
        if (!lfirst && b._a > 4000) { lfirst = b; b.lmk = 'lotte'; } else b.skip = 1; });
      if (lfirst) D.blds.forEach(function (b) { if (b !== lfirst && b.part && Math.hypot(b._c[0] - lt[0], b._c[1] - lt[1]) < 64 && ((b.h || 0) >= 130 || b.k === 'roof')) b.skip = 1; }); })();
    var st0 = START0 ? [START0.x, START0.y] : [D.w / 2, D.h / 2], always = [], CS = 100, cells = {}, cl = [];
    for (var _f30 = 0, _a30 = D.blds, _a30n = _a30.length; _f30 < _a30n; _f30++) { if (late()) yield; (function (b, k) { if (b.H == null) { var lv = parseFloat(b.lv) || 0; b.H = b.k === 'roof' && !(b.h > 9) ? 5 : b.h || (lv ? lv * 3.3 : guessH(b.k, b.nm || '', Math.abs(ringArea(b.p)), k)); }   /* heights now: the signs below go on buildings by height */
      if (b.skip) return; if (b.lmk || (b.h || 0) > 120 || b.hi || /(문|전|각|루|당|재|헌|정|궁)$/.test(b.nm || '') || b.k === 'gatehouse' || b.k === 'roof' || /세종문화회관/.test(b.nm || '')) { always.push(k); return; }   /* the tall ones too: seen from all over the region */
      var p = b.p[0], key = Math.floor(p[0] / CS) + ',' + Math.floor(p[1] / CS), C = cells[key]; if (!C) { C = cells[key] = { cx: (Math.floor(p[0] / CS) + .5) * CS, cy: (Math.floor(p[1] / CS) + .5) * CS, ks: [], simple: [], det: null, prog: -1, part: [] }; cl.push(C); } C.ks.push(k); })(_a30[_f30], _f30); }
    setNew(); for (var ai = 0; ai < always.length; ai++) { if (late()) yield; oneB(D.blds[always[ai]], always[ai]); } if (late()) yield; flush();
    var dist = function (C, x, y) { return Math.max(0, Math.hypot(C.cx - x, C.cy - y) - CS * .7); }, IN = RR.lodOff ? 1e9 : 230, OUT = RR.lodOff ? 2e9 : 330;   /* lodOff: tests, all full */
    SIMPLE = true;
    for (var ci0 = 0; ci0 < cl.length; ci0++) { var C0 = cl[ci0]; if (dist(C0, st0[0], st0[1]) < IN) continue; for (var kk = 0; kk < C0.ks.length; kk++) { if (late()) yield; oneB(D.blds[C0.ks[kk]], C0.ks[kk]); } if (late()) yield; flush(C0.simple); } SIMPLE = false;   /* a building at a time, so the next region is made in small steps */
    for (var ci1 = 0; ci1 < cl.length; ci1++) { var C1 = cl[ci1]; if (dist(C1, st0[0], st0[1]) >= IN) continue; for (var kk1 = 0; kk1 < C1.ks.length; kk1++) { if (late()) yield; oneB(D.blds[C1.ks[kk1]], C1.ks[kk1]); } if (late()) yield; C1.det = []; flush(C1.det); }   /* the cells round the start: full at once */
    var job = null, mgrT = 0;
    var simpleOf = function (C) { if (C.simple.length || !C.ks.length) return; SIMPLE = true; setNew(); C.ks.forEach(function (k) { oneB(D.blds[k], k); }); flush(C.simple); SIMPLE = false; };
    RR.bldStep = function (ms) { var t = RR.taxi; if (!t) return; var t0 = performance.now();
      mgrT -= 1; if (mgrT <= 0 && !job) { mgrT = 20;   /* every 20 frames: what should be full, what simple */
        cl.forEach(function (C) { var d = dist(C, t.x, t.y); if (C.det && d > OUT) { C.det.forEach(function (m) { scene.remove(m); m.geometry.dispose(); }); C.det = null; simpleOf(C); C.simple.forEach(function (m) { m.visible = true; }); } });
        var want = cl.filter(function (C) { return !C.det && dist(C, t.x, t.y) < IN; }).sort(function (a, b) { return dist(a, t.x, t.y) - dist(b, t.x, t.y); }); if (want.length) { job = { C: want[0], i: 0 }; setNew(); } }
      if (!job) return; var C = job.C;
      while (job.i < C.ks.length && performance.now() - t0 < ms) { var k = C.ks[job.i++]; oneB(D.blds[k], k); }
      if (job.i >= C.ks.length) { C.det = []; flush(C.det); C.simple.forEach(function (m) { m.visible = false; }); job = null; mgrT = 0; } };
    RR.bldLeft = function () { return job ? 1 : cl.filter(function (C) { return !C.det && dist(C, RR.taxi.x, RR.taxi.y) < IN; }).length; };
    RR.lodStats = function () { var tri = function (ms) { return ms.reduce(function (a, m) { return a + (m.visible && m.geometry.attributes.position ? m.geometry.attributes.position.count / 3 : 0); }, 0); }; var full = 0, simple = 0, nf = 0; cl.forEach(function (C) { if (C.det) { nf++; full += tri(C.det); } simple += tri(C.simple); }); return { cells: cl.length, fullCells: nf, fullTris: full | 0, simpleTris: simple | 0 }; };
    // walls: the palace's (granite below, ochre plaster, a tiled cap) near its halls, plain ones elsewhere
    var wg = new GB(); wg.L = TH;
    /* by the city gates (숭례문, 흥인지문): a wall that runs from the gate's base is the city wall (한양도성, restored at
       숭례문 in 2013) - granite about 5 m high under a brick parapet with its merlons (the photographs); the others there
       are the low stone walls round the gate's lawn, not a palace's plastered wall */
    var cityG = D.blds.filter(function (b) { return /^(숭례문|흥인지문)$/.test(b.nm || ''); }).map(function (b) { var x = 0, y = 0; b.p.forEach(function (p) { x += p[0]; y += p[1]; }); return { p: b.p, c: [x / b.p.length, y / b.p.length] }; });
    var nearGate = function (p, d) { return cityG.some(function (G) { if (Math.hypot(p[0] - G.c[0], p[1] - G.c[1]) > 90) return false; if (inPoly(p[0], p[1], G.p)) return true; for (var i = 0; i < G.p.length; i++) { var A = G.p[i], B = G.p[(i + 1) % G.p.length], dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / l2)); if (Math.hypot(A[0] + dx * t - p[0], A[1] + dy * t - p[1]) < d) return true; } return false; }); };
    var cwStone = rgb('#c4bdb0'), cwBrick = rgb('#8e8c86'), cwCap = rgb('#6f6d68');
    for (var _f0 = 0, _a0 = D.walls, _a0n = _a0.length; _f0 < _a0n; _f0++) { if (late()) yield; (function (w) { var mid = w[Math.floor(w.length / 2)], byGate = cityG.length && nearGate(mid, 90), cityW = byGate && (nearGate(w[0], 3) || nearGate(w[w.length - 1], 3)), pal2 = !byGate && tradAt.some(function (t) { return Math.hypot(t[0] - mid[0], t[1] - mid[1]) < 70; });
      for (var i = 0; i < w.length - 1; i++) { var a = w[i], b2 = w[i + 1], L = Math.hypot(b2[0] - a[0], b2[1] - a[1]); if (L < .2) continue; var R = { cx: (a[0] + b2[0]) / 2, cy: (a[1] + b2[1]) / 2, ux: (b2[0] - a[0]) / L, uy: (b2[1] - a[1]) / L };
        if (cityW) { rbox(wg, R, -L / 2 - .05, L / 2 + .05, -3, 3, 0, 5, cwStone); rbox(wg, R, -L / 2 - .05, L / 2 + .05, -3, -2.4, 5, 5.9, cwBrick); for (var m2 = .2; m2 < L - .5; m2 += 1.4) rbox(wg, R, -L / 2 + m2, -L / 2 + m2 + .9, -3, -2.4, 5.9, 6.5, cwBrick); rbox(wg, R, -L / 2 - .05, L / 2 + .05, -3.03, -2.37, 6.5, 6.6, cwCap); rbox(wg, R, -L / 2 - .05, L / 2 + .05, 2.5, 3, 5, 5.7, cwBrick); continue; }   /* the city wall: 6 m thick at the top, the parapet on the outer side */
        if (byGate) { rbox(wg, R, -L / 2, L / 2, -.3, .3, 0, 1, cwStone); continue; }
        if (pal2) { rbox(wg, R, -L / 2, L / 2, -.5, .5, 0, 1.6, rgb('#b9b3a6')); rbox(wg, R, -L / 2, L / 2, -.45, .45, 1.6, 3.6, rgb('#c7a77f')); rbox(wg, R, -L / 2 - .1, L / 2 + .1, -.8, .8, 3.6, 4.0, rgb('#43484e')); rbox(wg, R, -L / 2, L / 2, -.2, .2, 4.0, 4.4, rgb('#2c3034')); }
        else rbox(wg, R, -L / 2, L / 2, -.15, .15, 0, 2, rgb('#b8b6ae')); } })(_a0[_f0], _f0); }
    scene.add(new THR.Mesh(wg.geo(), new THR.MeshLambertMaterial({ vertexColors: true })));
    // trees (the mapped ones: the palace's pines, the avenue's ginkgoes)
    var tg = new GB(), tR = { cx: 0, cy: 0, ux: 1, uy: 0 }; rbox(tg, tR, -.18, .18, -.18, .18, 0, 3.2, rgb('#5d4632')); rbox(tg, tR, -1.6, 1.6, -1.6, 1.6, 2.8, 4.6, rgb('#4d8a3a')); rbox(tg, tR, -1.25, 1.25, -1.25, 1.25, 4.6, 6.2, rgb('#5c9a42')); rbox(tg, tR, -.8, .8, -.8, .8, 6.2, 7.4, rgb('#6aa94b')); rbox(tg, tR, -.35, .35, -.35, .35, 7.4, 8.1, rgb('#78b553'));   /* a ginkgo's upright, tapering crown */
    var tm = new THR.InstancedMesh(tg.geo(), new THR.MeshLambertMaterial({ vertexColors: true }), D.trees.length), m4 = new THR.Matrix4(), q4 = new THR.Quaternion(), up4 = new THR.Vector3(0, 1, 0);
    /* and the avenues' street trees (ginkgoes, the commonest in Seoul) every 8 m on both footways - Korean practice is one row 6-8 m apart - with a lamp in every fourth place, where there is room */
    if (late()) yield; var allT = D.trees.slice(), lampsAt = [];
    for (var _f1 = 0, _a1 = segs, _a1n = _a1.length; _f1 < _a1n; _f1++) { if (late()) yield; (function (s) { if (!/primary|secondary|tertiary/.test(s.r.k) || s.len < 30) return; var c = cumOf(s.pts);
      for (var d = 8; d < s.len - 8; d += 8) { var p0 = cut(s.pts, d, d + .01)[0], dd = dirAt(cut(s.pts, Math.max(0, d - 1), Math.min(s.len, d + 1)), false); if (s.r.tn || ((s.hmax > 0 || s.hmin < 0) && Math.abs(hSeg(s, p0[0], p0[1], 1)) > .4)) continue;   /* no footway beside a raised road */ [1, -1].forEach(function (sg) { var pw = Math.max(1.5, Math.min(3, (s.clear || 16) - s.w / 2)), e = s.w / 2 + Math.max(.9, pw * .45), x = p0[0] - dd[1] * e * sg, y = p0[1] + dd[0] * e * sg; if ([[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]].some(function (o) { return ground(x + o[0], y + o[1]) !== 255; })) return;   /* in the footway, a little nearer the kerb than the buildings */   /* on open footway only: not on a road, a junction or in a building */  if ((d / 8 | 0) % 4 === 2) lampsAt.push([x, y, Math.atan2(dd[1] * sg, -dd[0] * sg)]); else allT.push([x, y]); }); } })(_a1[_f1], _f1); }
    /* the crowns sway in the wind, more in the rain; the trunk's foot stays put (as in the game) */
    var treeMat = new THR.MeshLambertMaterial({ vertexColors: true }); NM.wind = { value: 0 }; NM.gust = { value: 0 }; NM.camP = { value: new THR.Vector3(0, -999, 0) }; NM.tgtP = { value: new THR.Vector3(0, -999, 0) }; treeMat.onBeforeCompile = function (sh) { sh.uniforms.uTime = NM.wind; sh.uniforms.uGust = NM.gust;
      sh.vertexShader = 'uniform float uTime; uniform float uGust;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float sw = max(0., position.y - 2.6) * (.03 + .05 * uGust); vec3 ip = vec3(instanceMatrix[3][0], 0., instanceMatrix[3][2]);\n transformed.x += sin(uTime * 1.6 + ip.x * .23 + ip.z * .11) * sw; transformed.z += cos(uTime * 1.2 + ip.z * .19) * sw * .6;').replace('#include <project_vertex>', '#include <project_vertex>\n vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;').replace('void main() {', 'varying vec3 vWp;\nvoid main() {');
      /* a crown between the chase camera and the taxi is cut away (as driving games do), not looked through from inside */
      sh.uniforms.uCam = NM.camP; sh.uniforms.uTgt = NM.tgtP;
      sh.fragmentShader = 'uniform vec3 uCam; uniform vec3 uTgt; varying vec3 vWp;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n vec3 sd = uTgt - uCam; float sl = dot(sd, sd); float st2 = clamp(dot(vWp - uCam, sd) / max(sl, .01), 0., 1.); if ((st2 < .93 && length(vWp - (uCam + sd * st2)) < 1.6 + 1.2 * st2) || length(vWp - uCam) < 7.5) discard;'); };
    var tm = new THR.InstancedMesh(tg.geo(), treeMat, allT.length); tm.castShadow = true;
    var pit = new GB(); pit.L = TH; allT.slice(D.trees.length).forEach(function (t) { var R = { cx: t[0], cy: t[1], ux: 1, uy: 0 }; rbox(pit, R, -.65, .65, -.65, .65, .05, .075, rgb('#4b4740')); rbox(pit, R, -.6, .6, -.6, .6, .075, .08, rgb('#3a3732')); }); scene.add(new THR.Mesh(pit.geo(), new THR.MeshLambertMaterial({ vertexColors: true })));   /* each street tree in its cast-iron grate */
    /* woods (OSM forest / wood: Namsan, Inwangsan, the parks' groves): Seoul's hills are oak (신갈나무) and pine (소나무)
       woods; trees on a jittered grid, at most 9,000 in a region (spaced wider in a big wood), on open ground only */
    var hrn = function (i) { var v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); }, woods = D.woods || [], wArea = 0; woods.forEach(function (w) { wArea += Math.abs(ringArea(w)); });
    if (woods.length) { var sp = Math.max(8, Math.sqrt(wArea / 9000)), WT = [];
      for (var _f0 = 0, _a0 = woods, _a0n = _a0.length; _f0 < _a0n; _f0++) { if (late()) yield; (function (w) { var xs = w.map(function (p) { return p[0]; }), ys = w.map(function (p) { return p[1]; });
        for (var y = Math.floor(Math.min.apply(null, ys) / sp) * sp; y < Math.max.apply(null, ys); y += sp) for (var x = Math.floor(Math.min.apply(null, xs) / sp) * sp; x < Math.max.apply(null, xs); x += sp) { var jx = x + (hrn(x * .13 + y * .7) - .5) * sp * .8, jy = y + (hrn(x * .31 + y * .17) - .5) * sp * .8; if (ground(jx, jy) === 255 && inPoly(jx, jy, w) && !riverAt(jx, jy)) WT.push([jx, jy]); } })(_a0[_f0], _f0); }
      if (late()) yield;
      var wg3 = new GB(), wR = { cx: 0, cy: 0, ux: 1, uy: 0 }; rbox(wg3, wR, -.2, .2, -.2, .2, 0, 3, rgb('#5a4430')); rbox(wg3, wR, -2.2, 2.2, -2.2, 2.2, 2.6, 5.6, rgb('#3f7a35')); rbox(wg3, wR, -1.4, 1.4, -1.4, 1.4, 5.6, 7.4, rgb('#4b8a3c'));
      var wtm = new THR.InstancedMesh(wg3.geo(), treeMat, WT.length); wtm.castShadow = true; WT.forEach(function (t, i) { var sc = .8 + hrn(i * .37) * .6; q4.setFromAxisAngle(up4, i * 1.3); var cw = Math.min(2.6, Math.max(1, sp / 7)); m4.compose(new THR.Vector3(t[0], TH(t[0], t[1]), t[1]), q4, new THR.Vector3(sc * cw, sc * (.8 + hrn(i * .11) * .5) * Math.sqrt(cw), sc * cw)); wtm.setMatrixAt(i, m4); }); scene.add(wtm);   /* the crowns spread to meet: a wood, not trees on a lawn */
      var fl = new GB(); fl.L = TH; woods.forEach(function (w) { if (w.length > 2) polyDry(fl, w, .045, rgb('#4f7a3c')); }); scene.add(new THR.Mesh(fl.geo(), new THR.MeshLambertMaterial({ vertexColors: true }))); RR.woodTrees = WT.length;}
    for (var _f32 = 0, _a32 = allT, _a32n = _a32.length; _f32 < _a32n; _f32++) { if (late()) yield; (function (t, i) { var sc = .8 + ((i * 7) % 5) * .1; q4.setFromAxisAngle(up4, i); m4.compose(new THR.Vector3(t[0], TH(t[0], t[1]), t[1]), q4, new THR.Vector3(sc, sc, sc)); tm.setMatrixAt(i, m4); })(_a32[_f32], _f32); } scene.add(tm);
    var lg = new GB(), lR = { cx: 0, cy: 0, ux: 1, uy: 0 }; rbox(lg, lR, -.1, .1, -.1, .1, 0, 8, rgb('#5a6068')); rbox(lg, lR, -.08, .08, -2, .1, 7.8, 8, rgb('#5a6068')); rbox(lg, lR, -.22, .22, -2.4, -1.6, 7.6, 7.85, rgb('#e8e4d6'));
    var lmI = new THR.InstancedMesh(lg.geo(), new THR.MeshLambertMaterial({ vertexColors: true }), Math.max(1, lampsAt.length)); lampsAt.forEach(function (l, i) { q4.setFromAxisAngle(up4, l[2]); m4.compose(new THR.Vector3(l[0], TH(l[0], l[1]), l[1]), q4, new THR.Vector3(1, 1, 1)); lmI.setMatrixAt(i, m4); }); lmI.count = lampsAt.length; lmI.castShadow = true; scene.add(lmI);
    /* at night the lamp heads glow and each throws a warm pool on the street under it (no real light: dozens would be too
       much for a phone) - brighter on a wet road */
    if (lampsAt.length) { var hg = new GB(); rbox(hg, { cx: 0, cy: 0, ux: 1, uy: 0 }, -.2, .2, -2.35, -1.65, 7.55, 7.62, [1, 1, 1]); NM.head = new THR.MeshBasicMaterial({ color: 0x8a8a80 }); var lhI = new THR.InstancedMesh(hg.geo(), NM.head, lampsAt.length);
      var gc = document.createElement('canvas'); gc.width = gc.height = 64; var gx = gc.getContext('2d'), gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 64, 64);
      var pg3 = new THR.PlaneGeometry(12, 12); pg3.rotateX(-Math.PI / 2); pg3.translate(0, .12, -2);
      NM.pool = new THR.MeshBasicMaterial({ map: new THR.CanvasTexture(gc), color: 0xffd9a0, transparent: true, opacity: 0, blending: THR.AdditiveBlending, depthWrite: false });
      var plI = new THR.InstancedMesh(pg3, NM.pool, lampsAt.length); lampsAt.forEach(function (l, i) { lmI.getMatrixAt(i, m4); lhI.setMatrixAt(i, m4); plI.setMatrixAt(i, m4); }); plI.renderOrder = 2; scene.add(lhI); scene.add(plI); }
    /* ---------- signs and street furniture ----------
       Shop and office signs: each named place OSM has (a cafe, a convenience store, a bank, any shop) puts its name over
       the ground floor of the building it is in or beside, on the side facing it, in the colours its kind (or chain)
       uses; tall named buildings carry their name high on their two longest sides. All on one sheet of labels; they
       glow faintly by day and brightly at night. Bus shelters stand at OSM's bus stops on the footway beside the road
       (glass back, blue roof, bench, the stop's pole and a bin), and subway entrances get their canopy and sign */
    var LB = document.createElement('canvas'); LB.width = LB.height = 2048; var lx = LB.getContext('2d'), lpos = { x: 2, y: 2, row: 0 }, sgn = new GB();
    var label = function (txt, fg, bg) { var t = MT.pixText(txt, 24, fg, true), w = t.width + 12, h = t.height + 8; if (lpos.x + w > 2046) { lpos.x = 2; lpos.y += lpos.row + 2; lpos.row = 0; } if (lpos.y + h > 2046) return null;
      lx.fillStyle = bg; lx.fillRect(lpos.x, lpos.y, w, h); lx.drawImage(t, lpos.x + 6, lpos.y + 4); var r = { u0: lpos.x / 2048, v0: 1 - (lpos.y + h) / 2048, u1: (lpos.x + w) / 2048, v1: 1 - lpos.y / 2048, asp: w / h }; lpos.x += w + 2; lpos.row = Math.max(lpos.row, h); return r; };
    var plate = function (r, cx, cy, ux, uy, nx, ny, y0, hgt, maxW, base) { ux = ny; uy = -nx; y0 += base != null ? base : TH(cx, cy);   /* on the land there (a building's name: on the building's own foot) */   /* run the text to the right of someone facing the wall, so it reads the right way round */ var w = Math.min(maxW, hgt * r.asp), hw = w / 2, x0 = cx - ux * hw + nx * .07, z0 = cy - uy * hw + ny * .07, x1 = cx + ux * hw + nx * .07, z1 = cy + uy * hw + ny * .07;
      sgn.p.push(x0, y0, z0, x1, y0, z1, x1, y0 + hgt, z1, x0, y0, z0, x1, y0 + hgt, z1, x0, y0 + hgt, z0); for (var q = 0; q < 6; q++) { sgn.c.push(1, 1, 1); sgn.n.push(nx, 0, ny); } sgn.u.push(r.u0, r.v0, r.u1, r.v0, r.u1, r.v1, r.u0, r.v0, r.u1, r.v1, r.u0, r.v1); };
    var COLK = { cafe: '#5b3a29', restaurant: '#b8402c', bank: '#1f4e9a', convenience: '#2f9fd8', hotel: '#33363b', hospital: '#2f8a5a', cinema: '#7a2a5a', theatre: '#7a2a5a', police: '#1d3f7a', townhall: '#2b4c6f' };
    var chain = function (nm, k) { if (/GS25/i.test(nm)) return '#2f9fd8'; if (/^CU|씨유/.test(nm)) return '#6a2c91'; if (/세븐일레븐|7-?Eleven/i.test(nm)) return '#0a7a4a'; if (/이마트24|emart24/i.test(nm)) return '#e0a400'; if (/스타벅스|Starbucks/i.test(nm)) return '#0b6b45'; if (/투썸|이디야|커피|카페/.test(nm)) return '#4a2f22'; if (/은행|Bank/i.test(nm)) return '#1f4e9a'; return COLK[k] || ['#c8462f', '#2f6fc0', '#3c8f5a', '#e08a2a', '#5b4a8a'][nm.length % 5]; };
    var outward = function (c, A, B) { var mx = 0, my = 0; c.forEach(function (v) { mx += v.x; my += v.y; }); mx /= c.length; my /= c.length; var ux = (B.x - A.x), uy = (B.y - A.y), L = Math.hypot(ux, uy) || 1, nx = uy / L, ny = -ux / L; if ((A.x + B.x) / 2 * 0 + ((A.x + B.x) / 2 - mx) * nx + ((A.y + B.y) / 2 - my) * ny < 0) { nx = -nx; ny = -ny; } return [ux / L, uy / L, nx, ny, L]; };
    var bldPolys = D.blds.map(function (b) { return b.p.map(function (p) { return new THR.Vector2(p[0], p[1]); }); }), bGrid = {};
    for (var _f33 = 0, _a33 = bldPolys, _a33n = _a33.length; _f33 < _a33n; _f33++) { if (late()) yield; (function (c, bi) { if (!c.length) return; var k = Math.floor(c[0].x / 100) + ',' + Math.floor(c[0].y / 100); (bGrid[k] = bGrid[k] || []).push(bi); })(_a33[_f33], _f33); }
    var bNear = function (x, y) { var o = []; for (var a = -2; a <= 2; a++) for (var b = -2; b <= 2; b++) (bGrid[(Math.floor(x / 100) + a) + ',' + (Math.floor(y / 100) + b)] || []).forEach(function (bi) { o.push(bi); }); return o; };   /* the buildings within about 200 m */
    var poiL = D.pois || [];
    for (var _f2 = 0, _a2 = poiL, _a2n = _a2.length; _f2 < _a2n; _f2++) { if (late()) yield; (function (q) { if (/station|attraction|museum/.test(q.k) || !q.nm) return; var best = null;
      bNear(q.x, q.y).forEach(function (bi) { var c = bldPolys[bi]; if (c.length < 3 || (D.blds[bi].H || 0) < 3.5) return; if (Math.abs(c[0].x - q.x) > 120 || Math.abs(c[0].y - q.y) > 120) return;
        for (var e = 0; e < c.length; e++) { var A = c[e], B = c[(e + 1) % c.length], dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy; if (l2 < 9) continue; var t = Math.max(.15, Math.min(.85, ((q.x - A.x) * dx + (q.y - A.y) * dy) / l2)), px = A.x + dx * t, py = A.y + dy * t, d = Math.hypot(px - q.x, py - q.y); if (d < 25 && (!best || d < best.d)) best = { d: d, c: c, A: A, B: B, x: px, y: py }; } });
      if (!best) return; var o = outward(best.c, best.A, best.B); if (ground(best.x + o[2] * 2, best.y + o[3] * 2) === 0) return;   // a side against another building: no sign
      var r = label(q.nm, '#ffffff', chain(q.nm, q.k)); if (r) plate(r, best.x, best.y, o[0], o[1], o[2], o[3], 3.05, .75, Math.min(o[4] - .6, 7)); })(_a2[_f2], _f2); }
    for (var _f34 = 0, _a34 = D.blds, _a34n = _a34.length; _f34 < _a34n; _f34++) { if (late()) yield; (function (b, bi) { if (!b.nm || !(b.H > 20) || /(문|전|각|루|당|재|헌|정|궁)$/.test(b.nm)) return; var c = bldPolys[bi]; if (c.length < 3) return; var edges = [];
      for (var e = 0; e < c.length; e++) { var A = c[e], B = c[(e + 1) % c.length]; edges.push([A, B, Math.hypot(B.x - A.x, B.y - A.y)]); } edges.sort(function (x, y) { return y[2] - x[2]; });
      var r = label(b.nm.replace(/\s*\(.*\)/, ''), '#ffffff', 'rgba(30,34,40,.85)'); if (!r) return; edges.slice(0, 2).forEach(function (E) { if (E[2] < 12) return; var o = outward(c, E[0], E[1]); plate(r, (E[0].x + E[1].x) / 2, (E[0].y + E[1].y) / 2, o[0], o[1], o[2], o[3], b.H - 3.4, 2.2, E[2] * .7, b.zb != null ? b.zb : Math.min.apply(null, c.map(function (v) { return TH(v.x, v.y); }))); }); })(_a34[_f34], _f34); }
    var ltex = new THR.CanvasTexture(LB); ltex.magFilter = THR.NearestFilter; ltex.anisotropy = 8; NM.sign = new THR.MeshLambertMaterial({ map: ltex, emissiveMap: ltex, emissive: 0xffffff, emissiveIntensity: .15, transparent: true, side: THR.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    if (sgn.p.length) { var sm = new THR.Mesh(sgn.geo(), NM.sign); scene.add(sm); }
    // bus shelters, bins, subway entrances
    var fur = new GB(); fur.L = TH; var glassC = rgb('#a9c3d3'), blueC = rgb('#2f6fc0'), steel = rgb('#5a6068'), wood = rgb('#8a6a4a'), binC = rgb('#3a7a4a'), subC = rgb('#3d434b');
    var onFoot = function (x, y, ang) { var sx = roadAt(x, y); if (!sx) return null; var best = null; for (var i = 1; i < sx.pts.length; i++) { var A = sx.pts[i - 1], B = sx.pts[i], dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / l2)), px = A[0] + dx * t, py = A[1] + dy * t, d = Math.hypot(px - x, py - y); if (!best || d < best.d) best = { d: d, px: px, py: py, ux: dx / Math.sqrt(l2), uy: dy / Math.sqrt(l2) }; }
      var side = (x - best.px) * -best.uy + (y - best.py) * best.ux >= 0 ? 1 : -1, nx = -best.uy * side, ny = best.ux * side, e = sx.w / 2 + 1.5; return { cx: best.px + nx * e, cy: best.py + ny * e, ux: best.ux, uy: best.uy, nx: nx, ny: ny }; };
    (D.stops || []).forEach(function (st) { var f = onFoot(st.x, st.y); if (!f || ground(f.cx, f.cy) !== 255) return; var R = { cx: f.cx, cy: f.cy, ux: f.ux, uy: f.uy }, sv = (f.nx * -f.uy + f.ny * f.ux) > 0 ? 1 : -1;   // v grows away from the road
      rbox(fur, R, -2, 2, sv * .85 - .03, sv * .85 + .03, .1, 2.35, glassC); rbox(fur, R, -2.25, 2.25, -.35, .35, 2.35, 2.5, blueC); rbox(fur, R, -2.25, 2.25, sv * .3 - .75, sv * .3 + .75, 2.35, 2.5, blueC);
      [-2, 2].forEach(function (u) { rbox(fur, R, u - .05, u + .05, sv * .85 - .05, sv * .85 + .05, 0, 2.4, steel); }); rbox(fur, R, -1.3, 1.3, sv * .55 - .18, sv * .55 + .18, .42, .5, wood);
      rbox(fur, R, 2.7, 2.78, -.3, -.22, 0, 2.9, steel); rbox(fur, R, 2.45, 3.05, -.3, -.24, 2.2, 2.85, blueC); rbox(fur, R, -2.9, -2.4, sv * .4 - .25, sv * .4 + .25, 0, .9, binC); });
    (D.exits || []).forEach(function (ex) { var f = onFoot(ex.x, ex.y); if (!f || ground(f.cx, f.cy) !== 255) return; var R = { cx: f.cx + f.nx * .6, cy: f.cy + f.ny * .6, ux: f.ux, uy: f.uy };
      rbox(fur, R, -3, 3, -1.3, -1.15, 0, 1.1, subC); rbox(fur, R, -3, 3, 1.15, 1.3, 0, 1.1, subC); rbox(fur, R, -3.1, 3.1, -1.4, 1.4, 2.6, 2.75, glassC); [-3, 3].forEach(function (u) { [-1.3, 1.3].forEach(function (v) { rbox(fur, R, u - .06, u + .06, v - .06, v + .06, 0, 2.6, subC); }); });
      rbox(fur, R, 3.3, 3.38, -.04, .04, 0, 2.6, steel); rbox(fur, R, 3.05, 3.63, -.06, .06, 2.2, 2.75, rgb('#f2c230')); });
    if (fur.p.length) { var fm2 = new THR.Mesh(fur.geo(), new THR.MeshLambertMaterial({ vertexColors: true })); fm2.castShadow = fm2.receiveShadow = true; scene.add(fm2); }
    // statues: Admiral Yi Sun-sin (17 m with its plinth), King Sejong seated (6.2 m on a 4.2 m base), the Hammering Man (22 m)
    var sg = new GB(); sg.L = TH; D.monu.forEach(function (m) { var R = { cx: m.x, cy: m.y, ux: 1, uy: 0 }, stone = rgb('#d9d4c8'), bronze = rgb('#3d4a3e');
      if (/이순신/.test(m.nm)) { rbox(sg, R, -3, 3, -3, 3, 0, 2, stone); rbox(sg, R, -2, 2, -2, 2, 2, 10.5, stone); rbox(sg, R, -.9, .9, -.7, .7, 10.5, 15, bronze); rbox(sg, R, -.45, .45, -.45, .45, 15, 16.2, bronze); rbox(sg, R, .9, 1.2, -.2, .2, 11, 15.5, rgb('#2a302b')); }
      else if (/세종대왕/.test(m.nm)) {   // seated, 5 x 5 m and 6.2 m tall, on a base 11.5 x 9.2 m and 3.3 m high (Seoul, 2009)
        rbox(sg, R, -5.75, 5.75, -4.6, 4.6, 0, 3.3, stone); rbox(sg, R, -2.5, 2.5, -2.5, 2.5, 3.3, 5.6, rgb('#8d6d34')); rbox(sg, R, -1.6, 1.6, -1.2, 1.2, 5.6, 8.2, rgb('#9a7a3c')); rbox(sg, R, -.7, .7, -.7, .7, 8.2, 9.5, rgb('#9a7a3c')); }
      else if (/Hammering/.test(m.nm)) { rbox(sg, R, -1.2, 1.2, -.4, .4, 0, 19, rgb('#1d1f22')); rbox(sg, R, -.7, .7, -.5, .5, 19, 21, rgb('#1d1f22')); rbox(sg, R, 1.2, 5, -.25, .25, 15, 16, rgb('#1d1f22')); }
      else { rbox(sg, R, -.8, .8, -.8, .8, 0, 1.2, stone); rbox(sg, R, -.4, .4, -.4, .4, 1.2, 2.6, bronze); } });
    scene.add(new THR.Mesh(sg.geo(), new THR.MeshLambertMaterial({ vertexColors: true })));
  }
  function* build() {
    if (RR._scene && !bg) { RR._scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); var ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach(function (m) { ['map', 'emissiveMap'].forEach(function (k) { if (m[k]) m[k].dispose(); }); m.dispose(); }); }); RR._scene = null; }   /* the last region's world, freed */
    scene = new THR.Scene(); RR._scene = scene; scene.background = new THR.Color(0xa9cde8); scene.fog = new THR.Fog(0xc3d6e6, 180, 950);   /* a light haze: the far blocks fade, as they do in a city's air */
    /* a sky dome: deep blue overhead fading to a pale haze at the horizon, as over Seoul on a clear day */
    var sky = new THR.Mesh(new THR.SphereGeometry(2400, 24, 12), new THR.ShaderMaterial({ side: THR.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new THR.Color(0x4f8fd6) }, hz: { value: new THR.Color(0xc9dff0) } },
      vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 top, hz; varying float h; void main() { float k = smoothstep(0., .5, h); gl_FragColor = vec4(mix(hz, top, k), 1.); }' })); sky.renderOrder = -1; RR.sky = sky;   /* the sky: deep overhead, the haze colour at the horizon; both change with the hour (light(), below) */
    cam = new THR.PerspectiveCamera(60, innerWidth / innerHeight, .3, 3000); if (RR._ren) { ren = RR._ren; ren.renderLists.dispose(); } else { ren = RR._ren = new THR.WebGLRenderer({ antialias: true }); ren.setPixelRatio(Math.min(2, devicePixelRatio || 1)); ren.setSize(innerWidth, innerHeight); document.body.insertBefore(ren.domElement, document.body.firstChild); }   /* one renderer for every region: its shaders stay compiled */
    /* the sun and the moon on the sky, drawn larger than their true half a degree (the sun about four times with its glow, the moon about seven), or they would be a few pixels on a phone */
    var discTex = function (draw) { var c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); var t = new THR.CanvasTexture(c); return t; };
    var sunT = discTex(function (x) { var gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(.18, 'rgba(255,250,225,1)'); gr.addColorStop(.24, 'rgba(255,236,180,.55)'); gr.addColorStop(1, 'rgba(255,220,150,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); });
    RR.sunDisc = new THR.Sprite(new THR.SpriteMaterial({ map: sunT, fog: false, depthWrite: false, transparent: true, blending: THR.AdditiveBlending })); RR.sunDisc.scale.set(260, 260, 1); RR.sunDisc.renderOrder = -1; scene.add(RR.sunDisc);
    var moonC = document.createElement('canvas'); moonC.width = moonC.height = 64; RR.moonTex = new THR.CanvasTexture(moonC); RR.moonTex.userData = { c: moonC, illum: -1 };
    RR.moonDisc = new THR.Sprite(new THR.SpriteMaterial({ map: RR.moonTex, fog: false, depthWrite: false, transparent: true })); RR.moonDisc.scale.set(130, 130, 1); RR.moonDisc.renderOrder = -1; scene.add(RR.moonDisc);
    /* the stars (stars.js: to magnitude 5, their colour from B-V), the constellations' figures faint, and their names; made
       once on the celestial sphere (J2000 RA/Dec) and turned each frame to Seoul's sky (placeStars) */
    if (window.SKYDATA) { var SD = SKYDATA, eq = function (ra, de) { ra *= RAD; de *= RAD; return [Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)]; }, RS = 2200;
      var n = SD.s.length / 4, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), siz = new Float32Array(n);
      var bvCol = function (bv) { var t = Math.max(-.4, Math.min(2, bv)); return t < .4 ? [.75 + t * .4, .85 + t * .2, 1] : t < 1 ? [1, 1 - (t - .4) * .3, 1 - (t - .4) * .7] : [1, .8 - (t - 1) * .25, .55 - (t - 1) * .2]; };   /* blue-white hot stars, red cool ones */
      for (var i = 0; i < n; i++) { var v = eq(SD.s[i * 4], SD.s[i * 4 + 1]), m = SD.s[i * 4 + 2], c = bvCol(SD.s[i * 4 + 3]); pos.set([v[0] * RS, v[1] * RS, v[2] * RS], i * 3); col.set(c, i * 3); siz[i] = Math.max(2.2, 9 - m * 1.4);   /* Sirius (-1.5) 11 px, a fifth-magnitude star 2 */ }
      var sg = new THR.BufferGeometry(); sg.setAttribute('position', new THR.BufferAttribute(pos, 3)); sg.setAttribute('color', new THR.BufferAttribute(col, 3)); sg.setAttribute('size', new THR.BufferAttribute(siz, 1));
      var smat = new THR.ShaderMaterial({ uniforms: { op: { value: 0 }, pr: { value: ren ? ren.getPixelRatio() : 1 } }, transparent: true, depthWrite: false, fog: false, blending: THR.AdditiveBlending,
        vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; varying float vS; uniform float pr; void main() { vC = color; vS = size; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = size * pr; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float op; varying vec3 vC; varying float vS; void main() { vec2 d = gl_PointCoord - .5; float r = length(d) * 2.; float a = (smoothstep(1., .0, r) * .55 + smoothstep(.35, .0, r)) * op * min(1., vS / 4.); gl_FragColor = vec4(vC * a, a); }' });
      var stars = new THR.Points(sg, smat); stars.frustumCulled = false; stars.renderOrder = -1; stars.matrixAutoUpdate = false;
      var lp = []; SD.l.forEach(function (L) { for (var k = 0; k + 3 < L.length; k += 2) { var a = eq(L[k], L[k + 1]), b = eq(L[k + 2], L[k + 3]); lp.push(a[0] * RS, a[1] * RS, a[2] * RS, b[0] * RS, b[1] * RS, b[2] * RS); } });
      var lg = new THR.BufferGeometry(); lg.setAttribute('position', new THR.Float32BufferAttribute(lp, 3)); var lmat = new THR.LineBasicMaterial({ color: 0x8fa8d8, transparent: true, opacity: 0, fog: false, depthWrite: false });
      var figs = new THR.LineSegments(lg, lmat); figs.frustumCulled = false; figs.matrixAutoUpdate = false; figs.renderOrder = -1;
      var names = new THR.Group(); names.matrixAutoUpdate = false; SD.n.forEach(function (q) { if (q[3] > 2) return; var c = document.createElement('canvas'), x = c.getContext('2d'); x.font = 'bold 28px Galmuri11, sans-serif'; var w = Math.ceil(x.measureText(q[2]).width) + 8; c.width = w; c.height = 36; x.font = 'bold 28px Galmuri11, sans-serif'; x.fillStyle = 'rgba(190,205,240,1)'; x.fillText(q[2], 4, 29);
        var sp = new THR.Sprite(new THR.SpriteMaterial({ map: new THR.CanvasTexture(c), transparent: true, opacity: 0, fog: false, depthWrite: false })); var v = eq(q[0], q[1]); sp.position.set(v[0] * RS * .98, v[1] * RS * .98, v[2] * RS * .98); sp.scale.set(w * 2.6, 36 * 2.6, 1); names.add(sp); });   /* the main constellations' names (rank 1-2) */
      RR.starSky = { stars: stars, figs: figs, names: names, smat: smat, lmat: lmat }; scene.add(stars); scene.add(figs); scene.add(names); }
    scene.add(sky); hemi = new THR.HemisphereLight(0xdcecff, 0x6f6a58, .72); scene.add(hemi); sun = new THR.DirectionalLight(0xfff2dc, .85); sun.position.set(-120, 200, 90); scene.add(sun); scene.add(sun.target);
    /* sun shadows in a 240 m square round the taxi (moved with it), 2048 texels: buildings on the street, cars on the road */
    ren.shadowMap.enabled = true; ren.shadowMap.type = THR.PCFSoftShadowMap; sun.castShadow = true; var sc2 = sun.shadow.camera; sc2.left = -120; sc2.right = 120; sc2.top = 120; sc2.bottom = -120; sc2.near = 10; sc2.far = 600; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .4;
    /* the open cuttings down to the tunnels: where a road runs below the land but not yet deep enough to be roofed over
       (its roof and earth need 6.5 m), the land is open over it, a strip as wide as the road and half a metre each side */
    TRENCH = []; segs.forEach(function (s) { if (!(s.hmin < -.4)) return; var d = dense(s.pts, 3), run = [], W = s.w / 2 + .5, flush = function () { if (run.length > 1) { var ring = offset(run, W).concat(offset(run, -W).reverse()), xs = ring.map(function (p) { return p[0]; }), ys = ring.map(function (p) { return p[1]; }); TRENCH.push({ ring: ring, bb: [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)], s: s }); } run = []; };
      d.forEach(function (p) { var dep = TH(p[0], p[1]) - hSeg(s, p[0], p[1]); if (dep > .4 && dep < COVER - .5) run.push(p); else flush(); }); flush(); });
    RR.trenches = TRENCH.length;
    var g = new GB(); g.L = TH; var grass = rgb('#93ad6e'), walk = rgb('#b9b8b3'), asph = rgb('#4a4d53'), yel = rgb('#f2c230'), wht = rgb('#eeeeee');
    var pavedC = rgb('#a19d94'); [[-400, -400, GW + 400, -2], [-400, GH + 2, GW + 400, GH + 400], [-400, -2, -2, GH + 2], [GW + 2, -2, GW + 400, GH + 2]].forEach(function (r) { if (!D.farLand) g.quad([r[0], -.05, r[1]], [r[0], -.05, r[3]], [r[2], -.05, r[3]], [r[2], -.05, r[1]], pavedC, UP); });   /* the ground beyond the box, a frame round it */
    (D.farLand || []).forEach(function (r) { poly(g, r, -.05, pavedC); });   /* by the sea: the land beyond the box from the coast, the sea round it (below, with the rivers' water) */
    polyH(g, [[-2, -2], [GW + 2, -2], [GW + 2, GH + 2], [-2, GH + 2]], chans.map(function (c) { return c.top; }).concat(rivers.map(function (c) { return c.ring; })), 0, pavedC);   /* the box's ground, with the stream cut out of it */   /* the ground between buildings: paved, as it is downtown (forecourts, yards, car parks); grass only where OSM maps a park or a lawn */
    var lawn = rgb('#6fa152'); D.parks.forEach(function (pp) { polyDry(g, pp, .02, lawn); }); D.plazas.forEach(function (pp) { poly(g, pp, .04, rgb('#d9d2c4')); }); (D.islands || []).forEach(function (pp) { if (pp.coast) poly(g, pp, 0, pavedC); else poly(g, pp, .035, rgb('#8fae6a')); }); (D.beaches || []).forEach(function (pp) { polyDry(g, pp, .025, rgb('#e3cf9c')); });   /* sand: a beach's dry part (its wet part is the shore below) */   /* a river's island is grass; the land off the sea (region.js) is the ground itself (the box's ground has the sea cut out) */ D.water.forEach(function (pp) { if (!chans.some(function (c) { return c.src === pp; }) && !rivers.some(function (c) { return c.ring === pp; })) poly(g, pp, .03, rgb('#4f8fd0')); });
    if (late()) yield;
    (window.TM = window.TM || []).push(['/* pavements: 3 m', performance.now()]);
    /* pavements: 3 m, less where the buildings stand closer (down to the 1.5 m strip of an old street), none in an alley */
    for (var _f35 = 0, _a35 = segs, _a35n = _a35.length; _f35 < _a35n; _f35++) { if (late()) yield; g.L = segLift(_a35[_f35]); (function (s) { var pw = ALLEY[s.r.k] ? .4 : Math.max(1.5, Math.min(3, (s.clear || 16) - s.w / 2)); if (s.r.tn) return; if (s.hmax > 0 || s.hmin < 0) { lowParts(s).forEach(function (pp) { ribbon(g, pp, s.w + 2 * pw, .02, walk); }); return; }   /* (no footway in a tunnel, nor up on a deck or down in a cutting) */   /* a raised road has no footway up on its deck */ ribbon(g, s.pts, s.w + 2 * pw, .05, walk); s.pts.forEach(function (p, i) { if (bends(s.pts, i)) disc(g, p[0], p[1], s.w / 2 + pw, .05, walk, 8); }); })(_a35[_f35], _f35); g.L = TH; }
    g.L = TH; for (var _f36 = 0, _a36 = junctions, _a36n = _a36.length; _f36 < _a36n; _f36++) { if (late()) yield; g.L = jLift(_a36[_f36]); (function (J) { if (Math.abs(jhr(J)) > .4) return; (J.ribs || []).forEach(function (pts) { ribbon(g, pts, LW * 1.6 + 6, .02, walk); pts.forEach(function (p, i) { if (bends(pts, i)) disc(g, p[0], p[1], LW * .8 + 3, .02, walk, 10); }); }); if (paved(J)) poly(g, J.hull.map(function (p) { var dx = p[0] - J.c[0], dy = p[1] - J.c[1], l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * 3, p[1] + dy / l * 3]; }), .02, walk); })(_a36[_f36], _f36); }
    var quad2 = function (Q, y, col) { var P = Q.map(function (p) { return [p[0], y, p[1]]; }); g.quad(P[0], P[1], P[2], P[3], col, UP); g.quad(P[3], P[2], P[1], P[0], col, UP); };   // both windings: whichever side of the road it is on
    for (var _f37 = 0, _a37 = segs, _a37n = _a37.length; _f37 < _a37n; _f37++) { if (late()) yield; g.L = segLift(_a37[_f37]); (function (s) { s.bands.forEach(function (b) { b.walk.forEach(function (Q) { quad2(Q, .02, walk); }); b.road.forEach(function (Q) { quad2(Q, .08, asph); }); }); })(_a37[_f37], _f37); g.L = TH; }
    for (var _f38 = 0, _a38 = segs, _a38n = _a38.length; _f38 < _a38n; _f38++) { if (late()) yield; g.L = segLift(_a38[_f38]); (function (s) { ribbon(g, s.pts, s.w, .08, asph); s.pts.forEach(function (p, i) { if (i && i < s.pts.length - 1 && bends(s.pts, i)) disc(g, p[0], p[1], s.w / 2, .08, asph, 10); }); })(_a38[_f38], _f38); g.L = TH; }
    for (var _f39 = 0, _a39 = junctions, _a39n = _a39.length; _f39 < _a39n; _f39++) { if (late()) yield; g.L = jLift(_a39[_f39]); (function (J) { (J.ribs || []).forEach(function (pts) { ribbon(g, pts, LW * 1.6, .08, asph); pts.forEach(function (p, i) { if (bends(pts, i)) disc(g, p[0], p[1], LW * .8, .08, asph, 10); }); }); if (paved(J)) poly(g, J.hull, .08, asph); })(_a39[_f39], _f39); g.L = TH; }
    /* the rule for a kerb: it is the edge of the road, so a piece of it stands only where the road is on its inner side
       and no road on its outer side - at both its ends and its middle (on the 1 m ground map, 0.7 m either side of it).
       A kerb would otherwise run on across a side street's mouth, over another road's asphalt where two meet at an
       angle, or out over the footway where the street bends (OSM's line and the drawn asphalt part ways) */
    var isRd = function (x, y) { var v = ground(x, y); return v >= 100 && v < 192; };   /* the ground map's edges are soft (canvas antialiasing): a pixel nearer road grey than open white is road */
    var kerbOK = function (p1, p2, e) { var sg = e > 0 ? 1 : -1, dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * sg, ny = dx / l * sg;   /* (nx, ny): outward, away from the road's middle */
      return [0, .5, 1].every(function (t) { var x = p1[0] + dx * t, y = p1[1] + dy * t; return isRd(x - nx * .9, y - ny * .9) && !isRd(x + nx * .9, y + ny * .9) && !isRd(x + nx * 1.6, y + ny * 1.6); }); };
    /* a kerb drawn as one piece along a run: its straight stretches joined (bends under 3 degrees), and only the faces seen -
       the top and the two sides - so a region's kerbs are some tens of thousands of triangles, not most of a million */
    var kerbC = rgb('#c9c4b8'), kerbChain = function (ch) { var P = [ch[0]]; for (var i = 1; i < ch.length - 1; i++) { var a = P[P.length - 1], b = ch[i], c = ch[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], l = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1; if ((ux * vx + uy * vy) / l < .9986 || Math.hypot(ux, uy) > 30) P.push(b); } P.push(ch[ch.length - 1]);
      for (var k = 0; k < P.length - 1; k++) { var A = P[k], B = P[k + 1], L = len2(A, B); if (L < .05) continue; var hx = (B[0] - A[0]) / L, hy = (B[1] - A[1]) / L, nx = -hy * .12, ny = hx * .12, ex = hx * .02, ey = hy * .02, a0 = [A[0] - ex, A[1] - ey], b0 = [B[0] + ex, B[1] + ey];
        var l1 = [a0[0] + nx, a0[1] + ny], l2 = [b0[0] + nx, b0[1] + ny], r1 = [a0[0] - nx, a0[1] - ny], r2 = [b0[0] - nx, b0[1] - ny], Hk = .16;
        g.quad([l1[0], Hk, l1[1]], [l2[0], Hk, l2[1]], [r2[0], Hk, r2[1]], [r1[0], Hk, r1[1]], kerbC, UP); g.quad([r1[0], Hk, r1[1]], [r2[0], Hk, r2[1]], [l2[0], Hk, l2[1]], [l1[0], Hk, l1[1]], kerbC, UP);
        [[l1, l2, 1], [r1, r2, -1]].forEach(function (S) { var p = S[0], q = S[1], n = [-hy * S[2], 0, hx * S[2]]; g.quad([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], Hk, q[1]], [p[0], Hk, p[1]], kerbC, n); g.quad([p[0], Hk, p[1]], [q[0], Hk, q[1]], [q[0], 0, q[1]], [p[0], 0, p[1]], kerbC, n); }); } };
    for (var _f40 = 0, _a40 = segs, _a40n = _a40.length; _f40 < _a40n; _f40++) { if (late()) yield; g.L = segLift(_a40[_f40]); (function (s) { if (s.r.k !== 'service' && s.core.length > 1) [s.w / 2 + .15, -s.w / 2 - .15].forEach(function (e) { var sd = e > 0 ? 1 : -1, kl = (sd > 0 ? s.pk.f : s.pk.b) ? offsetF(s.core, function (dc) { return sd * (s.half(sd, dc + s.t0) + .15); }) : offset(s.core, e); ownRuns(kl, s).forEach(function (run) { var chain = [], flushK = function () { if (chain.length > 1) kerbChain(chain); chain = []; }; for (var i = 0; i < run.length - 1; i++) { var p1 = run[i], p2 = run[i + 1], L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); if (L < .05) continue; if (s.r.tn || ((s.hmax > 0 || s.hmin < 0) && Math.abs(hSeg(s, p1[0], p1[1], 1)) > .4)) { flushK(); continue; } if (!kerbOK(p1, p2, e)) { RR.kerbDrop = (RR.kerbDrop || 0) + 1; flushK(); continue; } RR.kerbKeep = (RR.kerbKeep || 0) + 1; if (!chain.length) chain.push(p1); chain.push(p2); } flushK(); }); }); })(_a40[_f40], _f40); g.L = TH; }   /* granite kerbs standing 15 cm proud of the road, stopping where the junction starts */   // granite kerbs
    /* the raised roads' structure (고가도로): a concrete parapet 1 m high along each edge of the deck (a road's barrier,
       도로안전시설 설치 및 관리지침: 콘크리트 방호울타리 높이 0.81-1.27 m), not where another deck joins at the same height;
       under it, the deck 1.4 m deep on piers every 30 m (a column for a narrow deck, two under a wide one, with a crosshead);
       where it is still low, a retaining wall down to the ground (an approach on fill). Over a river its bridge is drawn
       with the river's */
    var concD = rgb('#bdb8ae'), pierD = rgb('#a9a49a'), parD = rgb('#d4d0c8'), steelD = rgb('#8d9aa3'), dg = new GB();
    var slab = function (A, B, nx, ny, o0, o1, ya0, ya1, yb0, yb1, col, top) { var g = dg, P0 = function (p, o, y) { return [p[0] + nx * o, y, p[1] + ny * o]; };
      var a0 = P0(A, o0, ya0), a1 = P0(A, o0, ya1), b0 = P0(B, o0, yb0), b1 = P0(B, o0, yb1), c0 = P0(A, o1, ya0), c1 = P0(A, o1, ya1), d0 = P0(B, o1, yb0), d1 = P0(B, o1, yb1), nO = [nx, 0, ny], nI = [-nx, 0, -ny];
      g.quad(a0, b0, b1, a1, col, nI); g.quad(c0, c1, d1, d0, col, nO); if (top) g.quad(a1, b1, d1, c1, col, UP); else g.quad(a0, c0, d0, b0, col, [0, -1, 0]); };   /* one face each (the material is two-sided): the sides, and the top or the underside */
    var elevN = 0; for (var _fD = 0; _fD < segs.length; _fD++) { if (late()) yield; (function (s) { if (!(s.hmax > .4)) return; elevN++; var d = dense(s.pts, 8), hw = s.w / 2, run = 0, nextPier = 15;   /* in pieces of up to 8 m */
      for (var i = 0; i < d.length - 1; i++) { var A = d[i], B = d[i + 1], l = len2(A, B); if (l < .05) continue; var hA = hSeg(s, A[0], A[1]), hB = hSeg(s, B[0], B[1]), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], hm = (hA + hB) / 2, rA = hSeg(s, A[0], A[1], 1), rB = hSeg(s, B[0], B[1], 1), gA = TH(A[0], A[1]), gB = TH(B[0], B[1]), gm = TH(m[0], m[1]); run += l;   /* h: above sea level; r: above the land; g: the land */
        if (Math.max(rA, rB) < .4 || riverAt(m[0], m[1])) continue; var ux = (B[0] - A[0]) / l, uy = (B[1] - A[1]) / l, nx = -uy, ny = ux, ex = ux * .15, ey = uy * .15, A2 = [A[0] - ex, A[1] - ey], B2 = [B[0] + ex, B[1] + ey];
        var br = brRoadAt(s, m[0], m[1]), bw = br && br.bw, hwP = Math.max(hw, bwWide(bw, br)), dep = bw ? bkDepth(bw) : 1.4, span = bw ? bkSpan(bw) : 30, dC = bkSteel(bw) ? steelD : concD;   /* the bridge's own: its width, its girders' depth, its spans */
        var low = hm - gm < 4, bA = low ? gA - .05 : hA - dep, bB = low ? gB - .05 : hB - dep;
        if (bw && bw.sw && hwP - .35 - hw > .3) [1, -1].forEach(function (sg) { slab(A2, B2, nx, ny, sg > 0 ? hw : -hwP + .35, sg > 0 ? hwP - .35 : -hw, hA - .1, hA + .2, hB - .1, hB + .2, parD, true); });   /* the footways (교량보도), a kerb high */
        [1, -1].forEach(function (sg) { var ox = m[0] + nx * sg * (hwP + .7), oy = m[1] + ny * sg * (hwP + .7), joined = decksAt(ox, oy).some(function (q) { return q[1] !== s && Math.abs(q[0] - hm) < 1.6; });
          if (joined) return;   // another deck carries on beside: no wall across it
          var o0 = sg > 0 ? hwP : -hwP - .35, o1 = sg > 0 ? hwP + .35 : -hwP;
          slab(A2, B2, nx, ny, o0, o1, bA, hA + 1, bB, hB + 1, parD, true); });
        if (!low) { slab(A2, B2, nx, ny, -hwP, hwP, hA - dep, hA - .06, hB - dep, hB - .06, dC, false); }
        if (!low && run >= nextPier) { nextPier = run + span; var ww = hwP * 2, cols = ww > 13 ? [-ww / 4, ww / 4] : [0], cw = Math.min(2.4, Math.max(1.4, ww * .18));
          cols.forEach(function (o) { var c0 = [m[0] + nx * o, m[1] + ny * o]; slab([c0[0] - ux * .8, c0[1] - uy * .8], [c0[0] + ux * .8, c0[1] + uy * .8], nx, ny, -cw / 2, cw / 2, TH(c0[0], c0[1]) - .3, hm - dep - 1.2, TH(c0[0], c0[1]) - .3, hm - dep - 1.2, pierD, false);   /* down to the land under it */ });
          slab([m[0] - ux * 1, m[1] - uy * 1], [m[0] + ux * 1, m[1] + uy * 1], nx, ny, -hwP + .6, hwP - .6, hm - dep - 1.3, hm - dep, hm - dep - 1.3, hm - dep, pierD, false); } } })(segs[_fD]); }
    junctions.forEach(function (J) { if (jhr(J) >= 4 && J.hull && J.hull.length > 2) { poly(dg, J.hull, J.h - 1.4, concD); } });   /* a junction up on a deck: its underside, seen from below */
    RR.elevSegs = elevN;
    /* the bridges whose kind stands above the deck (국토교통부's table: 아치교, 사장교, 엑스트라도즈드교, 트러스교, 현수교 -
       광안대교 is drawn as a landmark). The table gives no main span, so it is taken from the bridge's length as such bridges
       go: a cable-stayed one's main span about 0.3 of it (올림픽대교: 1,470 m, its pylon 88 m) (60-600 m) under pylons a fifth of the span over the deck; an
       extradosed one's pylons a tenth (its cables low and flat); a suspension bridge's main span about half (to 1,500 m)
       between towers a ninth of it over the deck, the main cables sagging to just over the deck at mid-span; an arch over a
       short bridge whole, over a long one a 250 m arch in its middle, rising a sixth of its span; a truss 6-12 m deep */
    (function () { var supC = rgb('#c9ccd0'), cabC = rgb('#e8e8e4'), archC = rgb('#b8463c'), UPV = [0, 1, 0];
      var bar = function (p, q, w, col) { var dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz) || 1e-6; dx /= l; dy /= l; dz /= l; var hx = dz, hz = -dx, hl = Math.hypot(hx, hz); if (hl < 1e-3) { hx = 1; hz = 0; hl = 1; } hx /= hl; hz /= hl;
        var vx = -dy * hz, vy = dz * hx - dx * hz, vz = dy * hx, w2 = w / 2; [[hx, 0, hz], [vx, vy, vz]].forEach(function (o) { var a = [p[0] - o[0] * w2, p[1] - o[1] * w2, p[2] - o[2] * w2], b = [q[0] - o[0] * w2, q[1] - o[1] * w2, q[2] - o[2] * w2], c = [q[0] + o[0] * w2, q[1] + o[1] * w2, q[2] + o[2] * w2], d = [p[0] + o[0] * w2, p[1] + o[1] * w2, p[2] + o[2] * w2]; dg.quad(a, b, c, d, col, UPV); }); };   /* a cable or a member: two crossed strips */
      /* every stretch of the bridge (its roads may be several, split at ramps; two decks for the two ways), each place on
         it measured along the bridge's own line from the table's first end, so pylons and arches stand once across all */
      var byB = new Map(); segs.forEach(function (s) { var cur = null; for (var i = 0; i < s.pts.length - 1; i++) { var r = BRE[Math.min(s.n[i], s.n[i + 1]) + ',' + Math.max(s.n[i], s.n[i + 1])], k = r && r.bw ? r.bw.kind : -1;
          if (!(k === 13 || k === 14 || k === 16 || k === 17 || k === 18) || /^광안대교/.test(r.bw.nm)) { cur = null; continue; } if (!cur || cur.bw !== r.bw) { cur = { r: r, bw: r.bw, s: s, pts: [s.pts[i]] }; if (!byB.has(r.bw)) byB.set(r.bw, []); byB.get(r.bw).push(cur); } cur.pts.push(s.pts[i + 1]); } });
      byB.forEach(function (GS, bw) { var k = bw.kind, ax, ox, oy, lg = null; GS.forEach(function (G) { G.c = cumOf(G.pts); G.L = G.c[G.c.length - 1]; if (!lg || G.L > lg.L) lg = G; }); if (lg.L < 20) return;
        var al = len2(bw.a, bw.b); if (al > .3 * bw.len) { ox = bw.a[0]; oy = bw.a[1]; ax = [(bw.b[0] - bw.a[0]) / al, (bw.b[1] - bw.a[1]) / al]; } else { var p0 = lg.pts[0], p1 = lg.pts[lg.pts.length - 1], l1 = len2(p0, p1) || 1; ax = [(p1[0] - p0[0]) / l1, (p1[1] - p0[1]) / l1]; ox = bw.a[0] - ax[0] * bw.len / 2; oy = bw.a[1] - ax[1] * bw.len / 2; }   /* (an entry with one point: the bridge's middle) */
        var Lb = Math.max(bw.len, 20), mid = Lb / 2, prj = function (x, y) { return (x - ox) * ax[0] + (y - oy) * ax[1]; };
        GS.forEach(function (G) { var s = G.s, hw = Math.max(s.w / 2, bwWide(bw, G.r)) + .6;
          var atD = function (d) { d = Math.max(0, Math.min(G.L, d)); var q = cut(G.pts, d, Math.min(G.L, d + .5)), a = q[0], b = q[q.length - 1], l = len2(a, b) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l; return { x: a[0], y: a[1], z: hSeg(s, a[0], a[1]), ux: ux, uy: uy, nx: -uy, ny: ux, t: prj(a[0], a[1]) }; };
          var samp = []; for (var d = 0; d <= G.L + .01; d += 2) samp.push(atD(d)); var tMin = Math.min.apply(null, samp.map(function (P) { return P.t; })), tMax = Math.max.apply(null, samp.map(function (P) { return P.t; }));
          var atT = function (t) { if (t < tMin - 1 || t > tMax + 1) return null; var b = null; samp.forEach(function (P) { if (!b || Math.abs(P.t - t) < Math.abs(b.t - t)) b = P; }); return Math.abs(b.t - t) < 3 ? b : null; };   /* this stretch's place at a distance along the bridge */
          var side = function (P, o, up) { return [P.x + P.nx * o, P.z + up, P.y + P.ny * o]; };
          var pylon = function (P, H) { var R = { cx: P.x, cy: P.y, ux: P.ux, uy: P.uy }; [-1, 1].forEach(function (g) { rbox(dg, R, -1.2, 1.2, g * hw - .9, g * hw + .9, P.z - 2, P.z + H, supC); }); rbox(dg, R, -1, 1, -hw, hw, P.z + H - 2.5, P.z + H - .5, supC); rbox(dg, R, -1, 1, -hw, hw, P.z + H * .45, P.z + H * .45 + 1.5, supC); };
          if (k === 14 || k === 16) { var main = Math.max(60, Math.min(k === 14 ? 600 : 300, Lb * .3)), H = main * (k === 14 ? .2 : .1), two = main > 120 && Lb > main * 1.6, tops = two ? [mid - main / 2, mid + main / 2] : [mid], reach = two ? main / 2 - 6 : Math.min(main, Lb / 2 - 6);
            tops.forEach(function (tp) { var T = atT(tp); if (!T) return; pylon(T, H); for (var e = 12; e <= reach; e += 12) [-1, 1].forEach(function (dir) { var D2 = atT(tp + dir * e); if (!D2 || Math.abs(D2.z - T.z) > 40) return; [-1, 1].forEach(function (g) { var tz = H * (k === 14 ? .65 + .33 * (e / reach) : .9); bar(side(T, g * hw, Math.min(H - 1, tz)), side(D2, g * hw, .3), .25, cabC); }); }); }); }
          else if (k === 18) { var main = Math.max(100, Math.min(1500, Lb * .5)), H = main / 9, d1 = mid - main / 2, d2 = mid + main / 2; [d1, d2].forEach(function (tp) { var T = atT(tp); if (T) pylon(T, H); });
            [-1, 1].forEach(function (g) { var prev = null; samp.forEach(function (P, i) { if (i % 3) return; var d = P.t, y; if (d < d1) y = H * Math.max(0, d / Math.max(1, d1)) * .95 + 1.5; else if (d > d2) y = H * Math.max(0, (Lb - d) / Math.max(1, Lb - d2)) * .95 + 1.5; else { var t = (d - d1) / main * 2 - 1; y = 2.5 + (H - 2.5) * t * t; }
                var q = side(P, g * hw, y); if (prev) bar(prev, q, .7, cabC); prev = q; if (i % 6 === 0 && y > 2) bar(side(P, g * hw, .3), q, .12, cabC); }); }); }
          else if (k === 13) { var sp = Lb <= 200 ? Lb : Math.min(250, Lb * .4), d1 = mid - sp / 2, rise = sp / 6;
            [-1, 1].forEach(function (g) { var prev = null; samp.forEach(function (P, i) { var t = (P.t - d1) / sp * 2 - 1; if (Math.abs(t) > 1) { prev = null; return; } if (i % 2) return; var y = rise * (1 - t * t), q = side(P, g * hw, y); if (prev) bar(prev, q, 1.3, archC); prev = q; if (i % 4 === 0 && y > 1.5) bar(side(P, g * hw, .3), q, .15, cabC); }); }); }
          else if (k === 17) { var Ht = Math.max(6, Math.min(12, Lb / 12));
            [-1, 1].forEach(function (g) { var prevB = null, prevT = null, n = 0; samp.forEach(function (P, i) { if (i % 4) return; var b = side(P, g * hw, .2), t = side(P, g * hw, Ht); bar(b, t, .45, supC); if (prevT) { bar(prevT, t, .6, supC); bar(n % 2 ? prevB : prevT, n % 2 ? t : b, .4, supC); } prevB = b; prevT = t; n++; }); });
            samp.forEach(function (P, i) { if (i % 4 === 0) bar(side(P, -hw, Ht), side(P, hw, Ht), .35, supC); }); } }); }); })();
    /* the tunnels' structure: in the open cutting, retaining walls up from the road to a parapet 0.9 m above the land
       (U형 옹벽); roofed over, the tunnel's walls and its roof slab 5.2 m over the road (a road tunnel's clearance, 4.8 m,
       and its lights and fans), a portal's face up to the land where the roof begins, and a row of lamps along the roof
       every 10 m (도로터널 조명: a continuous line of lights) */
    var tunPiece = tunPieceAt = function (s, x, y) { if (!s.tun) return false; var bd = 1e18, bi = 0; for (var i = 0; i < s.pts.length - 1; i++) { var a = s.pts[i], b = s.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)), ex = a[0] + dx * t - x, ey = a[1] + dy * t - y; if (ex * ex + ey * ey < bd) { bd = ex * ex + ey * ey; bi = i; } } return s.tp[bi] || false; };
    var tunC = rgb('#b9b5ad'), tunW = rgb('#d8d6d0'), lampG = new GB(), lampC = rgb('#fff1c2'), tunN = 0;
    for (var _fT = 0; _fT < segs.length; _fT++) { if (late()) yield; (function (s) { if (!(s.hmin < -.4)) return; tunN++; var d = dense(s.pts, 6), hw = s.w / 2, prevCov = null, nextLamp = 5, run = 0;
      for (var i = 0; i < d.length - 1; i++) { var A = d[i], B = d[i + 1], l = len2(A, B); if (l < .05) continue; run += l; var zA = hSeg(s, A[0], A[1]), zB = hSeg(s, B[0], B[1]), gA = TH(A[0], A[1]), gB = TH(B[0], B[1]), dep = Math.max(gA - zA, gB - zB);
        if (dep < .4) { prevCov = null; continue; } var ux = (B[0] - A[0]) / l, uy = (B[1] - A[1]) / l, nx = -uy, ny = ux, A2 = [A[0] - ux * .1, A[1] - uy * .1], B2 = [B[0] + ux * .1, B[1] + uy * .1], tpc = tunPiece(s, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2), tw = tpc && tpc.tw, TH0 = tw && tw.h ? tw.h : 5.2, hwW = tw && tw.w && !(tw.dir === 0 && tpc.o) ? Math.max(hw + .4, tw.w / 2) : hw + .4, cov = Math.min(gA - zA, gB - zB) >= (tpc ? 3.8 : COVER - .5), rA = Math.min(zA + TH0, gA - .8), rB = Math.min(zB + TH0, gB - .8);   /* tw: the tunnel's real size - its height to the roof, and its width wall to wall (one bore for both ways' roads is walled at each road's outer side) */   /* a tunnel way under flat ground (a 지하차도 under a railway or a crossing street) is roofed as soon as there is room for cars under the slab: 3 m (the height limit signed on the low ones) */
        if (hwW - .4 - hw > .3) [1, -1].forEach(function (sg) { slab(A2, B2, nx, ny, sg > 0 ? hw : -hwW + .4, sg > 0 ? hwW - .4 : -hw, zA - .1, zA + .25, zB - .1, zB + .25, tunW, false); });   /* the footways (터널보도) or the margin, a kerb high */
        [1, -1].forEach(function (sg) { var o0 = sg > 0 ? hwW - .4 : -hwW, o1 = sg > 0 ? hwW : -hwW + .4; slab(A2, B2, nx, ny, o0, o1, zA - .3, cov ? rA : gA + .9, zB - .3, cov ? rB : gB + .9, cov ? tunW : tunC, true); });
        if (cov) { slab(A2, B2, nx, ny, -hwW, hwW, rA, Math.min(rA + .8, gA), rB, Math.min(rB + .8, gB), tunC, false);   /* the roof, seen from under it */
          if (run >= nextLamp) { nextLamp = run + 10; var M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], zm = (zA + zB) / 2, R = { cx: M[0], cy: M[1], ux: ux, uy: uy }; rbox(lampG, R, -1.2, 1.2, -.15, .15, (rA + rB) / 2 - .15, (rA + rB) / 2 - .02, lampC); } }
        if (prevCov !== null && prevCov !== cov) { var P = cov ? A : B, zP = cov ? zA : zB, gP = cov ? gA : gB, Rp = { cx: P[0], cy: P[1], ux: ux, uy: uy }; rbox(dg, Rp, -.3, .3, -hwW, hwW, Math.min(zP + TH0, gP - .8), gP + .9, tunC); }   /* the portal's face */
        prevCov = cov; } })(segs[_fT]); }
    if (lampG.p.length) { var lgm = new THR.Mesh(lampG.geo(), new THR.MeshBasicMaterial({ vertexColors: true })); scene.add(lgm); }
    RR.tunnelSegs = tunN;
    if (dg.p.length) { var dm = new THR.Mesh(dg.geo(), new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide })); dm.castShadow = dm.receiveShadow = true; scene.add(dm); }   /* the decks' shadows fall on the street */
    var oneW = segs.filter(function (o) { return o.r.o && o.r.k !== 'service'; }); oneW.forEach(function (o) { var xs = o.pts.map(function (p) { return p[0]; }), ys = o.pts.map(function (p) { return p[1]; }), m = o.w / 2 + 18; o.bb = [Math.min.apply(null, xs) - m, Math.min.apply(null, ys) - m, Math.max.apply(null, xs) + m, Math.max.apply(null, ys) + m]; });
    var oppLeft = function (s) { if (!s.r.o || s.len < 15) return false; var c = cumOf(s.pts), L = c[c.length - 1], hits = 0, tries = 0;
      for (var d = 5; d < L - 4; d += 10) { tries++; var q = cut(s.pts, d, Math.min(L, d + 1)), a = q[0], b = q[q.length - 1], l = len2(a, b) || 1, hx = (b[0] - a[0]) / l, hy = (b[1] - a[1]) / l, lx = hy, ly = -hx;   /* the driver's left (x east, y south) */
        var found = oneW.some(function (o) { if (o === s || a[0] < o.bb[0] || a[0] > o.bb[2] || a[1] < o.bb[1] || a[1] > o.bb[3]) return false; for (var i = 0; i < o.pts.length - 1; i++) { var A = o.pts[i], B = o.pts[i + 1], ol = len2(A, B) || 1, ox = (B[0] - A[0]) / ol, oy = (B[1] - A[1]) / ol; if (ox * hx + oy * hy > -.8) continue;
            var t = Math.max(0, Math.min(1, ((a[0] - A[0]) * ox + (a[1] - A[1]) * oy) / ol)), px = A[0] + (B[0] - A[0]) * t, py = A[1] + (B[1] - A[1]) * t, side = (px - a[0]) * lx + (py - a[1]) * ly, dd = Math.hypot(px - a[0], py - a[1]);
            if (side > 0 && dd < s.w / 2 + o.w / 2 + 6) return true; } return false; });
        if (found) hits++; } return tries > 0 && hits >= tries * .5; };
    for (var _f41 = 0, _a41 = segs, _a41n = _a41.length; _f41 < _a41n; _f41++) { if (late()) yield; g.L = segLift(_a41[_f41]); (function (s) { if (s.r.k === 'service' || s.core.length < 2 || s.meas) return;   // a measured road gets its real lines, below
      var own = function (pts, f) { ownRuns(pts, s).forEach(f); };
      if (!s.r.o) { own(offset(s.core, s.yc + .12), function (r) { ribbon(g, r, .12, .1, yel); }); own(offset(s.core, s.yc - .12), function (r) { ribbon(g, r, .12, .1, yel); }); for (var i = 1; i < s.nf; i++) own(offset(s.core, s.yc + i * s.lw + .2), function (r) { dashes(g, r, .1, wht, 3, 5); }); for (i = 1; i < s.nb; i++) own(offset(s.core, s.yc - i * s.lw - .2), function (r) { dashes(g, r, .1, wht, 3, 5); }); }
      else { for (var j = 1; j < s.nf; j++) own(offset(s.core, (j - s.nf / 2) * s.lw), function (r) { dashes(g, r, .1, wht, 3, 5); });
        /* one carriageway of a road OSM maps as two one-way ways (Sejong-daero, most of the big avenues): where the other
           direction runs alongside on the left, its edge there is the centre line, painted yellow (도로교통법 시행규칙
           별표 6, 501 중앙선) - the two halves' lines side by side make the double yellow line */
        if (oppLeft(s)) own(offset(s.core, -s.nf / 2 * s.lw + .2), function (r) { ribbon(g, r, .14, .1, yel); }); } })(_a41[_f41], _f41); g.L = TH; }
    if (late()) yield;
    (window.TM = window.TM || []).push(['/* the lines painted o', performance.now()]);
    /* the lines painted on the measured roads, as Seoul's register has them: centre lines single, double or broken,
       white lane lines broken (3 m on, 5 m off as Korea paints them) or solid, the no-change lines before junctions, blue
       bus lanes, yellow no-parking edges, stop lines; and the guide lines through a junction all of whose roads were
       measured. Only the parts on a measured road are drawn: the register is from 2021 and the rest of it is not used */
    var blu = rgb('#2f6fd6'), onMeas = function (x, y) { for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) { var cell = hash[(Math.floor(x / 25) + i) + ',' + (Math.floor(y / 25) + j)] || []; for (var k = 0; k < cell.length; k++) { var o = cell[k][1]; if (o.meas && distLine(x, y, o.pts) < o.w / 2 + 1.2) return true; } } return false; };
    var allMeas = junctions.filter(function (J) { var ss = segs.filter(function (o) { return (o.A === J || o.B === J) && o.r.k !== 'service'; }); return ss.length >= 2 && ss.every(function (o) { return o.meas; }) && paved(J); });
    var inMeasJ = function (x, y) { return allMeas.some(function (J) { return len2(J.c, [x, y]) < J.r + 25 && inPoly(x, y, J.hull); }); };
    var runsOf = function (pts, test) { var c = cumOf(pts), L = c[c.length - 1], out = [], cur = []; for (var d = 0; d <= L + .01; d += 1) { var q = cut(pts, Math.min(d, L - .01), Math.min(d, L - .01) + .01)[0]; if (test(q[0], q[1]) && isRd(q[0], q[1])) cur.push(q);   /* and the rule for paint: only on the asphalt as drawn (the register's 2021 lines can lie off it) */ else { if (cur.length > 1) out.push(cur); cur = []; } } if (cur.length > 1) out.push(cur); return out; };
    var paint = function (r, col, style, w) { w = w || .15; var y = .1;
      if (style === 'solid') ribbon(g, r, w, y, col); else if (style === 'dash') dashes(g, r, y, col, 3, 5, w); else if (style === 'short') dashes(g, r, y, col, 1, 1, w);
      else if (style === 'double') { ribbon(g, offset(r, .15), w, y, col); ribbon(g, offset(r, -.15), w, y, col); }
      else if (style === 'soliddash') { ribbon(g, offset(r, .15), w, y, col); dashes(g, offset(r, -.15), y, col, 3, 5, w); }
      else if (style === 'dashsolid') { dashes(g, offset(r, .15), y, col, 3, 5, w); ribbon(g, offset(r, -.15), w, y, col); }
      else if (style === 'doubledash') { dashes(g, offset(r, .15), y, col, 3, 5, w); dashes(g, offset(r, -.15), y, col, 3, 5, w); } };
    var LOOK = { '001': [yel, { '001': 'solid', '002': 'dash', '003': 'double', '004': 'soliddash', '005': 'dashsolid' }], '002': [yel, { '001': 'double', '002': 'doubledash' }], '003': [wht, { '001': 'dash' }],
      '005': [blu, { '001': 'solid', '002': 'dash', '003': 'double', '004': 'doubledash' }], '017': [blu, { '001': 'solid', '002': 'dash', '003': 'double', '004': 'doubledash' }],
      '006': [wht, { '001': 'solid', '002': 'dash' }], '007': [wht, { '001': 'solid' }], '008': [wht, { '001': 'solid', '002': 'soliddash', '003': 'dashsolid' }], '009': [yel, { '001': 'dash', '002': 'dash' }], '010': [yel, { '001': 'solid', '002': 'double' }], '014': [yel, { '001': 'solid' }] };
    for (var _f42 = 0, _a42 = LINES0, _a42n = _a42.length; _f42 < _a42n; _f42++) { if (late()) yield; (function (l) { if (l.p.length < 2) return;
      if (l.k === '012') { runsOf(l.p, inMeasJ).forEach(function (r) { paint(r, wht, 'short', .12); }); return; }   // 주행유도선: short white dashes through the junction
    })(_a42[_f42], _f42); }   // the lines along the road are drawn below, on the game's own lanes (014, a yellow outline across the junction box, is left out: on its own it ran across the lanes)
    /* the rule for the lines along a measured road: they are drawn where the game's lanes are - the centre line between
       the two directions, a lane line between every two lanes, an edge line at the asphalt's edge - so the paint, the
       lanes the cars keep to, the arrows and the asphalt always agree. The register says only what each line looks like:
       read across the road every 2 m, its centre line, then its lane lines counted out from the centre on each side, give
       the look of the game's centre line and of its lane lines in the same order (solid before a junction, blue for a bus
       lane, broken elsewhere). Its own positions are not used: they are from 2021, are measured on a line OSM puts a metre
       or two off, and its lanes widen and narrow where the game's keep one width (they were drawn as they were, and in
       places the lines, the arrows and the cars' lanes did not match) */
    var lookOf = function (sg) { var lk = LOOK[sg.k]; return lk ? [lk[0], lk[1][sg.k2] || 'solid'] : null; };
    RR.lineStats = { roads: 0, read: 0, guess: 0 };
    for (var _f43 = 0, _a43 = segs, _a43n = _a43.length; _f43 < _a43n; _f43++) { if (late()) yield; g.L = segLift(_a43[_f43]); (function (s) { if (!s.meas || s.r.k === 'service' || s.core.length < 2) return; RR.lineStats.roads++;
      var B = [];   // the lines along this road: offset, and what it is (c centre, l lane line, e edge) with its rank out from the centre
      if (!s.r.o) { B.push({ off: s.yc, c: 1 }); for (var i = 1; i < s.nf; i++) B.push({ off: s.yc + i * s.lw + .2, side: 1, rank: i, n: s.nf }); for (i = 1; i < s.nb; i++) B.push({ off: s.yc - i * s.lw - .2, side: -1, rank: i, n: s.nb }); }
      else { for (var j = 1; j < s.nf; j++) B.push({ off: (j - s.nf / 2) * s.lw, side: 1, rank: j, n: s.nf, one: 1 }); }
      B.push({ off: s.w / 2 - .3, edge: 1 }); B.push({ off: -s.w / 2 + .3, edge: -1 });
      /* with a pocket on a side, that side's lines and edge move out with the through lanes as it opens, and the pocket's own
         line (between it and the through lanes) is drawn once it is half open; the register's lines there count it first */
      [[1, s.pk.f], [-1, s.pk.b]].forEach(function (q) { if (!q[1]) return; var sd = q[0]; B.forEach(function (b) { if (b.side === sd || b.edge === sd) b.ps = sd; }); B.push({ off: s.yc + sd * (s.lw + .2), side: sd, rank: 1, n: 2, pline: sd }); });
      var c = cumOf(s.core), L = c[c.length - 1]; B.forEach(function (b) { b.run = null; b.last = null; b.lastD = -99; });
      var flush = function (b) { if (b.run && b.run.pts.length > 1) paint(b.run.pts, b.run.col, b.run.sty); b.run = null; };
      for (var d = 0; d <= L + .01; d += 2) { var dd = Math.min(d, L - .01), seg2 = cut(s.core, Math.max(0, dd - 1), Math.min(L, dd + 1)), p = cut(s.core, dd, dd + .01)[0], dir = dirAt(seg2, false), h = across(p, dir, s.w / 2 + 3);
        // the register read across here: its centre line nearest the game's, its lane lines out from it on each side, its edge lines
        var ce = null, lines = h.filter(function (x) { return x.sg.t === 'l'; }), edges = h.filter(function (x) { return x.sg.t === 'e'; }), rgt = [], lft = [], ct = s.r.o ? null : s.yc;
        if (!s.r.o) { h.forEach(function (x) { if (x.sg.t === 'c' && Math.abs(x.t - s.yc) < 3 && (!ce || Math.abs(x.t - s.yc) < Math.abs(ce.t - s.yc))) ce = x; }); if (ce) ct = ce.t; }
        if (ct != null) { var prev = ct; lines.forEach(function (x) { if (x.t > ct + 1.2 && x.t - prev > .6) { rgt.push(x); prev = x.t; } }); prev = ct; lines.slice().reverse().forEach(function (x) { if (x.t < ct - 1.2 && prev - x.t > .6) { lft.push(x); prev = x.t; } }); }
        B.forEach(function (b) { var sd = b.ps || b.pline, op = sd ? s.ramp(sd, dd + s.t0) : 0, off = b.off + (b.ps ? b.ps * s.lw * op : 0), pt = [p[0] - dir[1] * off, p[1] + dir[0] * off], look = null, rank = b.rank + (b.ps && op >= .5 ? 1 : 0), nn = b.n + (b.ps && op >= .5 ? 1 : 0);   // as offset() puts it: + to the right
          if (b.pline && op < .5) { flush(b); return; }
          if (b.c) look = ce ? lookOf(ce.sg) : null;
          else if (b.edge) { var e2 = edges.filter(function (x) { return (x.t - (ct || 0)) * b.edge > 1.2; })[0]; look = e2 ? lookOf(e2.sg) : null; if (!look) { flush(b); return; } }
          else if (b.one) { var nr = lines.filter(function (x) { return Math.abs(x.t - b.off) < 1.6; })[0]; look = nr ? lookOf(nr.sg) : null; }
          else { var list = b.side > 0 ? rgt : lft, x0 = list[rank - 1]; if (rank === nn - 1 && !b.pline && list.length > nn - 1 && /^(005|017)$/.test(list[list.length - 1].sg.k)) x0 = list[list.length - 1]; look = x0 ? lookOf(x0.sg) : null; }
          if (look) { b.last = look; b.lastD = d; RR.lineStats.read++; } else if (d - b.lastD <= 12 && b.last) look = b.last; else { look = b.c ? [yel, s.nf + s.nb > 2 ? 'double' : 'solid'] : [wht, 'dash']; RR.lineStats.guess++; }
          if (onOther(pt[0], pt[1], s) || !isRd(pt[0], pt[1])) { flush(b); return; }   // not across another road's asphalt, and only on the asphalt as drawn
          if (b.run && (b.run.col !== look[0] || b.run.sty !== look[1])) { var keep = b.run.pts[b.run.pts.length - 1]; flush(b); b.run = { col: look[0], sty: look[1], pts: [keep] }; }
          if (!b.run) b.run = { col: look[0], sty: look[1], pts: [] }; b.run.pts.push(pt); }); }
      B.forEach(flush);
      if (s.r.o && oppLeft(s)) ownRuns(offset(s.core, -s.nf / 2 * s.lw + .2), s).forEach(function (r) { ribbon(g, r, .14, .1, yel); }); })(_a43[_f43], _f43); g.L = TH; }
    /* road arrows on each lane into a signal junction, 8 m behind the stop line: the ways that lane may go */
    var arrow = function (L) { var e = L.pts[L.pts.length - 1], h = L.hE, r = [h[1], -h[0]], w = L.seg.lw, base = [e[0] - h[0] * 13, e[1] - h[1] * 13];
      var P = function (u, v) { return [base[0] + h[0] * u + r[0] * v, .105, base[1] + h[1] * u + r[1] * v]; }, Q = function (u0, v0, u1, v1, wd) { var du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, nu = -dv / l * wd / 2, nv = du / l * wd / 2; g.quad(P(u0 - nu, v0 - nv), P(u0 + nu, v0 + nv), P(u1 + nu, v1 + nv), P(u1 - nu, v1 - nv), wht, UP); g.quad(P(u1 - nu, v1 - nv), P(u1 + nu, v1 + nv), P(u0 + nu, v0 + nv), P(u0 - nu, v0 - nv), wht, UP); };   // both windings: drawn whichever way the lane runs
      var head = function (u, v, du, dv) { var l = Math.hypot(du, dv); du /= l; dv /= l; var a = P(u + du * 1.6, v + dv * 1.6), b = P(u - dv * .6, v + du * .6), c = P(u + dv * .6, v - du * .6); g.tri(a, c, b, wht, UP); g.tri(a, b, c, wht, UP); };
      var t = {}; L.links.forEach(function (k) { t[k.turn] = 1; }); var sc = Math.min(1, w / 3.2), sw = .3, side = .95 * sc;   // v > 0 is the driver's left
      if (t[0]) { Q(-5, 0, 1.2, 0, sw); head(1.2, 0, 1, 0); }
      if (t[-1]) { Q(-5, 0, -.8, 0, sw); Q(-.95, 0, -.95, side - .2, sw); head(-.95, side - .2, 0, 1); }
      if (t[1]) { Q(-5, 0, -.8, 0, sw); Q(-.95, 0, -.95, -side + .2, sw); head(-.95, -side + .2, 0, -1); }
      if (t[2]) { Q(-5, -.45 * sc, .5, -.45 * sc, sw); Q(.5, -.6 * sc, .5, .6 * sc, sw); Q(.5, .45 * sc, -1.2, .45 * sc, sw); head(-1.2, .45 * sc, -1, 0); } };
    /* the road arrows, painted where Seoul's register puts them, the length the register gives (5 m if none), the kinds
       drawn as the marking manual shows them: a stem with heads for each way; a forbidding arrow crossed out */
    var draw = function (a) { var ln = a.len >= 3 && a.len <= 9 ? a.len : 5, hx = a.hx, hy = a.hy, rx = hy, ry = -hx;   // r: to the driver's left
      var sc = a.sc || 1, P = function (u, v) { v *= sc; return [a.x + hx * u + rx * v, .105, a.y + hy * u + ry * v]; }, sw = .3;
      var Q = function (u0, v0, u1, v1, col) { var du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, nu = -dv / l * sw / 2, nv = du / l * sw / 2; col = col || wht; g.quad(P(u0 - nu, v0 - nv), P(u0 + nu, v0 + nv), P(u1 + nu, v1 + nv), P(u1 - nu, v1 - nv), col, UP); g.quad(P(u1 - nu, v1 - nv), P(u1 + nu, v1 + nv), P(u0 + nu, v0 + nv), P(u0 - nu, v0 - nv), col, UP); };
      var H = function (u, v, du, dv, hl, hw) { hl = hl || 1.4; hw = hw || .55; var l = Math.hypot(du, dv); du /= l; dv /= l; var p1 = P(u + du * hl, v + dv * hl), p2 = P(u - dv * hw, v + du * hw), p3 = P(u + dv * hw, v - du * hw); g.tri(p1, p3, p2, wht, UP); g.tri(p1, p2, p3, wht, UP); };
      var u0 = -ln / 2, u1 = ln / 2 - 1.4, k = ARW[a.k] || BAN[a.k] || '', bend = u0 + ln * .5;
      if (a.k === '021') { var t1 = P(1.2, 0), t2 = P(-1.2, .9), t3 = P(-1.2, -.9); g.tri(t1, t2, t3, wht, UP); g.tri(t1, t3, t2, wht, UP); return; }   // 양보: a triangle pointing back
      if (!k) return;
      if (/S/.test(k)) { Q(u0, 0, u1, 0); H(u1, 0, 1, 0); }
      if (/[LRU]/.test(k) && !/S/.test(k)) Q(u0, 0, bend, 0);
      /* a turning arm and its head reach at most 1.15 m to the side (a 3.2 m lane less 0.15 m each side and the line), as Korea's arrows are painted inside the lane */
      if (/L/.test(k)) { Q(bend, 0, bend, .3); H(bend, .3, 0, 1, .85, .45); }
      if (/R/.test(k)) { Q(bend, 0, bend, -.3); H(bend, -.3, 0, -1, .85, .45); }
      if (/U/.test(k)) { Q(bend, 0, bend + .9, 0); Q(bend + .9, .05, bend + .9, .7); Q(bend + .9, .7, bend - .4, .7); H(bend - .4, .7, -1, 0, 1, .42); }
      if (BAN[a.k]) { var c = bend; Q(c - 1, -1, c + 1, 1); Q(c - 1, 1, c + 1, -1); } };
    /* each arrow into the middle of the lane it was laid in, pointing along it, kept clear of the stop line */
    for (var _f44 = 0, _a44 = ARROWS, _a44n = _a44.length; _f44 < _a44n; _f44++) { if (late()) yield; g.L = _a44[_f44].L ? segLift(_a44[_f44].L.seg) : null; (function (a) { var L = a.L; if (!L) return; var c = L.cum, best = 1e9, at = null;
      for (var i = 1; i < L.pts.length; i++) { var p = L.pts[i - 1], q = L.pts[i], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1, t = ((a.x - p[0]) * dx + (a.y - p[1]) * dy) / l2, tt = Math.max(0, Math.min(1, t)), x = p[0] + dx * tt - a.x, y = p[1] + dy * tt - a.y;
        if (x * x + y * y < best) { best = x * x + y * y; at = c[i - 1] + t * Math.sqrt(l2); } }
      var ln = Math.min(5, a.len >= 3 && a.len <= 9 ? a.len : 5); if (at == null || at < ln / 2 + 1 || L.len < ln + 6) return; at = Math.min(at, L.len - 4.5 - ln / 2);
      /* the rule for a painted arrow: every part of it inside its own lane (0.15 m clear of the lane's lines) - so never
         over the road's edge or into the next lane - and along the lane, not across a bend. Tried where the register puts
         it, then a metre at a time back from the junction (up to 15 m), then a size or two smaller; where none fits, not drawn */
      var sc0 = Math.min(1, (L.seg.lw - .3) / 2.6), lim = L.seg.lw / 2 - .15, fits = function (A) { var pts = [], real = g; g = { quad: function (p1, p2, p3, p4) { pts.push(p1, p2, p3, p4); }, tri: function (p1, p2, p3) { pts.push(p1, p2, p3); } }; draw(A); g = real;
          var AF = RR.arrowFail = RR.arrowFail || { lane: 0, road: 0, none: 0 }; if (!pts.length) { AF.none++; return false; } var okL = pts.every(function (p) { return distLine(p[0], p[2], L.pts) <= lim; }), okR = pts.every(function (p) { return distLine(p[0], p[2], L.seg.pts) <= L.seg.w / 2 + (L.seg.pk.f || L.seg.pk.b ? L.seg.lw : 0) - .15; }); if (!okL) AF.lane++; else if (!okR) AF.road++; return okL && okR; };   /* in the lane, and on the asphalt */
      for (var tries = 0; tries < 48; tries++) { var sc1 = sc0 * [1, .85, .7][Math.floor(tries / 16)], at1 = at - (tries % 16); if (at1 < ln / 2 + 1) continue; var q = posOn(L, at1), A = { x: q.x, y: q.y, hx: q.hx, hy: q.hy, k: a.k, len: ln, sc: sc1 };
        if (fits(A)) { draw(A); return; } } RR.arrowsSkipped = (RR.arrowsSkipped || 0) + 1; })(_a44[_f44], _f44); g.L = TH; } RR.arrowsDrawn = ARROWS.filter(function (a) { return a.L; }).length - (RR.arrowsSkipped || 0);
    /* the rule for a stop line (as for the lines along the road): it is drawn across the game's own lanes, each lane's
       width, 3.2 m short of the lane's end, the first lane's piece reaching the centre line - at a signal, and wherever the
       register paints one (a measured road's lane ends where its painted stop line is: L.stopReal). The register's own
       stop lines are not drawn: from 2021 and off the game's lanes, they ran over the centre line or out past the edge.
       At a signal, a crosswalk across the whole road just beyond it */
    for (var _f45 = 0, _a45 = lanes, _a45n = _a45.length; _f45 < _a45n; _f45++) { if (late()) yield; g.L = segLift(_a45[_f45].seg); (function (L) { if (!L.B.sig && !L.stopReal) return; var LW = L.seg.lw, e = L.pts[L.pts.length - 1], h = L.hE, r = [-h[1], h[0]], a = [e[0] - h[0] * 3.2, e[1] - h[1] * 3.2], wi = LW / 2 + (!L.seg.r.o && L.i === 0 ? .2 : 0), wo = LW / 2;
      g.quad([a[0] - r[0] * wi, .11, a[1] - r[1] * wi], [a[0] + r[0] * wo, .11, a[1] + r[1] * wo], [a[0] + r[0] * wo + h[0] * .45, .11, a[1] + r[1] * wo + h[1] * .45], [a[0] - r[0] * wi + h[0] * .45, .11, a[1] - r[1] * wi + h[1] * .45], wht, UP);
      if (L.B.sig) zebra(e, h, r, L.seg.lw, 2.4); })(_a45[_f45], _f45); g.L = TH; }
    /* on a two-way road the crosswalk runs on across the lanes going out, so it spans the whole road as on the street */
    for (var _f46 = 0, _a46 = lanes, _a46n = _a46.length; _f46 < _a46n; _f46++) { if (late()) yield; g.L = segLift(_a46[_f46].seg); (function (L) { if (!L.A.sig || L.seg.r.o) return; var e = L.pts[0], h = [-L.hS[0], -L.hS[1]], r = [-h[1], h[0]]; zebra(e, h, r, L.seg.lw, 2.4); })(_a46[_f46], _f46); g.L = TH; }
    function zebra(e, h, r, lw, back) { for (var k = -lw / 2 + .3; k < lw / 2 - .2; k += 1) { var b0 = [e[0] - h[0] * back + r[0] * k, e[1] - h[1] * back + r[1] * k]; g.quad([b0[0], .11, b0[1]], [b0[0] + r[0] * .5, .11, b0[1] + r[1] * .5], [b0[0] + r[0] * .5 + h[0] * 2.6, .11, b0[1] + r[1] * .5 + h[1] * 2.6], [b0[0] + h[0] * 2.6, .11, b0[1] + h[1] * 2.6], wht, UP); } }
    if (late()) yield;
    (window.TM = window.TM || []).push(['/* surfaces with their', performance.now()]);
    /* surfaces with their grain, in world metres so it does not stretch: asphalt (fine speckle, every 6 m), the footways'
       grey concrete blocks (30 cm, as Seoul lays them: 보도공사 설계·시공 매뉴얼), the paving between buildings (60 cm
       slabs), and grass. The triangles of each colour are taken out of the ground mesh into a mesh of their own */
    var gone = null, take = function* (cols) { var o = new GB(), n = g.p.length / 9; if (!gone) gone = new Uint8Array(n); var nc = cols.length;   /* the triangles of these colours out of the ground mesh (marked; the rest kept once, below) */
      for (var t = 0; t < n; t++) { if ((t & 8191) === 0 && late()) yield; if (gone[t]) continue; var i = t * 9, r = g.c[i], gg = g.c[i + 1], bb = g.c[i + 2], hit = false; for (var m = 0; m < nc; m++) { var c = cols[m]; if (Math.abs(c[0] - r) < 1e-6 && Math.abs(c[1] - gg) < 1e-6 && Math.abs(c[2] - bb) < 1e-6) { hit = true; break; } } if (!hit) continue;
        gone[t] = 1; for (var j = 0; j < 9; j++) { o.p.push(g.p[i + j]); o.c.push(g.c[i + j]); o.n.push(g.n[i + j]); } } return o; };
    var keepRest = function () { if (!gone) return; var n = 0; for (var t = 0; t < gone.length; t++) if (!gone[t]) n++; var P = new Float32Array(n * 9), C = new Float32Array(n * 9), N = new Float32Array(n * 9), o = 0;   /* typed arrays, filled once */
      for (t = 0; t < gone.length; t++) { if (gone[t]) continue; for (var j = t * 9; j < t * 9 + 9; j++, o++) { P[o] = g.p[j]; C[o] = g.c[j]; N[o] = g.n[j]; } } g.p = P; g.c = C; g.n = N; g.u = new Float32Array(n * 6); };
    var worldMesh = function (part, tex, S) { part.u = []; for (var i = 0; i < part.p.length; i += 3) part.u.push(part.p[i] / S, part.p[i + 2] / S); var m = new THR.Mesh(part.geo(), new THR.MeshLambertMaterial({ vertexColors: true, map: tex })); m.receiveShadow = true; scene.add(m); return m; };
    var grain = function (paint) { var c = document.createElement('canvas'); c.width = c.height = 128; var x = c.getContext('2d'); paint(x); var t = new THR.CanvasTexture(c); t.wrapS = t.wrapT = THR.RepeatWrapping; t.anisotropy = 8; return t; };
    var rnd = function (i) { var v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
    var TX = {
      asphalt: grain(function (x) { x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, 128, 128); for (var i = 0; i < 1400; i++) { var v = 200 + rnd(i) * 55 | 0; x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; x.fillRect(rnd(i + .3) * 128 | 0, rnd(i + .7) * 128 | 0, 1 + (rnd(i + .9) * 2 | 0), 1); } }),
      blocks: grain(function (x) { x.fillStyle = '#a9a9a9'; x.fillRect(0, 0, 128, 128); for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var v = 236 + (rnd(i * 4 + j) * 18 | 0); x.fillStyle = 'rgb(' + v + ',' + v + ',' + (v - 3) + ')'; x.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); } }),
      slabs: grain(function (x) { x.fillStyle = '#b4b2ac'; x.fillRect(0, 0, 128, 128); for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) { var v = 232 + (rnd(i * 2 + j + 9) * 20 | 0); x.fillStyle = 'rgb(' + v + ',' + v + ',' + (v - 4) + ')'; x.fillRect(i * 64 + 1, j * 64 + 1, 62, 62); } }),
      grass: grain(function (x) { x.fillStyle = '#f0f0f0'; x.fillRect(0, 0, 128, 128); for (var i = 0; i < 2200; i++) { var v = 205 + rnd(i + 5) * 50 | 0; x.fillStyle = 'rgb(' + (v - 10) + ',' + v + ',' + (v - 20) + ')'; x.fillRect(rnd(i + .1) * 128 | 0, rnd(i + .2) * 128 | 0, 1, 2); } }) };
    var tk = yield* take([asph]); NM.road = worldMesh(tk, TX.asphalt, 6).material; tk = yield* take([walk]); worldMesh(tk, TX.blocks, 1.2); tk = yield* take([pavedC]); worldMesh(tk, TX.slabs, 1.2); if (late()) yield; tk = yield* take([lawn, rgb('#8fae6a')]); worldMesh(tk, TX.grass, 4); if (late()) yield; keepRest();
    var gm = new THR.Mesh(g.geo(), new THR.MeshLambertMaterial({ vertexColors: true })); gm.receiveShadow = true; scene.add(gm);
    if (late()) yield;
    (window.TM = window.TM || []).push(['/* the streams channe', performance.now()]);
    /* the stream's channel: granite walls down from the street, the yellow-earth walkway, the low wall, the stream bed,
       the water (its ripples drifting downstream, east), stepping stones across every 60 m or so, a railing along the top,
       and where a road crosses, a bridge: a deck under the road and stone parapets */
    if (chans.length) { var cg = new GB(); cg.L = TH; var stoneW = rgb('#a8a296'), earth = rgb('#bfa57c'), bedC = rgb('#4a5a52'), rail = rgb('#4b5157'), parap = rgb('#bdb6a8'), stepC = rgb('#c9c2b4');
      var wallStrip = function (r, y0, y1, col) { var u = 0; for (var i = 0; i < r.length; i++) { var A = r[i], B = r[(i + 1) % r.length], L = len2(A, B); if (L < .05) continue; var nx = B[1] - A[1], nz = -(B[0] - A[0]); cg.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], col, [nx / L, 0, nz / L], [u / 1.2, y0 / .6, (u + L) / 1.2, y1 / .6]); u += L; } };
      chans.forEach(function (ch) { var T = ch.top, Lr = ch.low, n = T.length;
        wallStrip(T, -DEEP, .01, stoneW); wallStrip(Lr, -DEEP - LOW, -DEEP, stoneW);
        for (var i = 0; i < n; i++) { var j = (i + 1) % n, Q = [[T[i][0], -DEEP, T[i][1]], [T[j][0], -DEEP, T[j][1]], [Lr[j][0], -DEEP, Lr[j][1]], [Lr[i][0], -DEEP, Lr[i][1]]], cr = (Q[1][0] - Q[0][0]) * (Q[3][2] - Q[0][2]) - (Q[1][2] - Q[0][2]) * (Q[3][0] - Q[0][0]); if (cr > 0) Q.reverse(); cg.quad(Q[0], Q[1], Q[2], Q[3], earth, UP); }   /* wound to face up, so it is lit from above */
        poly(cg, Lr, -DEEP - LOW, bedC);
        // stepping stones: from a point of one bank straight across, every 60 m along it
        var run = 0; for (var k = 0; k < n; k++) { var A = ch.water[k], B = ch.water[(k + 1) % n], L = len2(A, B); run += L; if (run < 60) continue; run = 0;
          var mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, ux = (B[0] - A[0]) / (L || 1), uy = (B[1] - A[1]) / (L || 1), dirs = [[-uy, ux], [uy, -ux]];
          dirs.forEach(function (d2) { var e = .3; while (e < 16 && inPoly(mx + d2[0] * e, my + d2[1] * e, ch.water)) e += .3; if (e < 2.5 || e >= 16) return; for (var t = .5; t < e - .3; t += .95) rbox(cg, { cx: mx + d2[0] * t, cy: my + d2[1] * t, ux: ux, uy: uy }, -.32, .32, -.3, .3, -DEEP - LOW, -DEEP - LOW + .55, stepC); }); }
        // the railing along the top, not where a road crosses
        for (var q = 0; q < n; q++) { var P1 = T[q], P2 = T[(q + 1) % n], L2 = len2(P1, P2), ux2 = (P2[0] - P1[0]) / (L2 || 1), uy2 = (P2[1] - P1[1]) / (L2 || 1);
          for (var t2 = 0; t2 < L2; t2 += 2) { var x = P1[0] + ux2 * t2, y = P1[1] + uy2 * t2; if (ground(x, y) === 128 || ground(x + uy2, y - ux2) === 128) continue; var R0 = { cx: x, cy: y, ux: ux2, uy: uy2 }; rbox(cg, R0, -.04, .04, -.04, .04, 0, 1.1, rail); rbox(cg, R0, 0, Math.min(2, L2 - t2), -.03, .03, 1.05, 1.12, rail); } } });
      // bridges: a road over the channel stands on a deck with stone parapets
      segs.forEach(function (sx) { var c = cumOf(sx.pts), L = c[c.length - 1], inside = function (p) { return chans.some(function (ch) { return inPoly(p[0], p[1], ch.top); }); };
        for (var d = 0; d < L; d += 1) { var p0 = cut(sx.pts, d, Math.min(L, d + 1)); if (p0.length < 2) continue; var a2 = p0[0], b2 = p0[p0.length - 1]; if (!inside(a2) && !inside(b2)) continue; var l2 = len2(a2, b2) || 1, R1 = { cx: (a2[0] + b2[0]) / 2, cy: (a2[1] + b2[1]) / 2, ux: (b2[0] - a2[0]) / l2, uy: (b2[1] - a2[1]) / l2 };
          rbox(cg, R1, -l2 / 2 - .05, l2 / 2 + .05, -sx.w / 2 - 2.2, sx.w / 2 + 2.2, -1.1, -.01, parap); [-1, 1].forEach(function (sg2) { rbox(cg, R1, -l2 / 2 - .05, l2 / 2 + .05, sg2 * (sx.w / 2 + 2.2) - .25, sg2 * (sx.w / 2 + 2.2) + .25, -.01, 1.05, parap); }); } });
      var cm = new THR.Mesh(cg.geo(), new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide, map: TX.slabs })); cm.receiveShadow = cm.castShadow = true; scene.add(cm);
      // the water, 0.4 m deep, its ripples drifting east with the current
      var wg2 = new GB(); wg2.L = TH; chans.forEach(function (ch) { poly(wg2, ch.low, -DEEP - LOW + .4, rgb('#ffffff')); }); wg2.u = []; for (var i3 = 0; i3 < wg2.p.length; i3 += 3) wg2.u.push(wg2.p[i3] / 6, wg2.p[i3 + 2] / 6);
      var wtex = grain(function (x) { x.fillStyle = '#3e6a6c'; x.fillRect(0, 0, 128, 128); for (var i = 0; i < 260; i++) { x.fillStyle = 'rgba(200,225,225,' + (.1 + rnd(i) * .3) + ')'; x.fillRect(rnd(i + .4) * 128 | 0, rnd(i + .8) * 128 | 0, 4 + (rnd(i + .2) * 10 | 0), 1); } });
      RR.waterTex = wtex; var wm2 = new THR.Mesh(wg2.geo(), new THR.MeshLambertMaterial({ map: wtex, transparent: true, opacity: .88 })); RR.waterMat = wm2.material; wm2.receiveShadow = true; scene.add(wm2); }
    if (late()) yield;
    (window.TM = window.TM || []).push(['/* the rivers: stone', performance.now()]);
    /* the rivers: stone revetments sloping down 1 in 1.5 from the street to the water (not along the region's edge, where
       the river goes on), the water itself, and the bridges: every road over a river stands on a concrete deck 2.2 m
       deep with parapets 1.1 m high (도로안전시설 설치 및 관리지침: 교량용 방호울타리), on piers about every 45 m (the
       Han's bridges span 40-120 m; Mapo Bridge's spans are about 45 m) */
    if (rivers.length) { var rg = new GB(); rg.L = TH; var revC = rgb('#9b958a'), conc = rgb('#bab5ab'), pierC = rgb('#a39e94'), edgeOf = function (A, B) { var e = .6; return (Math.abs(A[0]) < e && Math.abs(B[0]) < e) || (Math.abs(A[0] - GW) < e && Math.abs(B[0] - GW) < e) || (Math.abs(A[1]) < e && Math.abs(B[1]) < e) || (Math.abs(A[1] - GH) < e && Math.abs(B[1] - GH) < e); };
      /* by a beach the sea has no wall: the sand runs down into the water, 1 in 6 (a sand beach's face is about 1 in 5 to
         1 in 15: 해양수산부 연안정비 설계기준), with the surf's foam where it meets the water */
      var sg = new GB(), sandC = rgb('#d9c28c'), wetC = rgb('#b9a272'), fg = new GB(); sg.L = fg.L = TH; var BCH = (D.beaches || []).map(function (p) { var xs = p.map(function (q) { return q[0]; }), ys = p.map(function (q) { return q[1]; }); return { p: p, b: [Math.min.apply(null, xs) - 8, Math.min.apply(null, ys) - 8, Math.max.apply(null, xs) + 8, Math.max.apply(null, ys) + 8] }; });
      var onBeach = function (x, y) { for (var i = 0; i < BCH.length; i++) { var b = BCH[i].b; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inPoly(x, y, BCH[i].p)) return true; } return false; };
      var bank = function (r, deep, coast) { var run = deep * 1.5, u = 0; for (var i = 0; i < r.length; i++) { var A = r[i], B = r[(i + 1) % r.length], L = len2(A, B); if (L < .05 || edgeOf(A, B)) continue;
          var nx = -(B[1] - A[1]) / L, ny = (B[0] - A[0]) / L, mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2; if (!riverAt(mx + nx * 1.5, my + ny * 1.5)) { nx = -nx; ny = -ny; }
          if (coast && BCH.length && (onBeach(mx - nx * 2, my - ny * 2) || onBeach(mx - nx * 6, my - ny * 6) || onBeach(mx + nx * 2, my + ny * 2))) { var sr = deep * 6, wl = (deep - 1.2) / deep * sr, A3 = [A[0] + nx * sr, A[1] + ny * sr], B3 = [B[0] + nx * sr, B[1] + ny * sr], S = [[A[0], .02, A[1]], [B[0], .02, B[1]], [B3[0], -deep, B3[1]], [A3[0], -deep, A3[1]]];
            var cs = (S[1][0] - S[0][0]) * (S[3][2] - S[0][2]) - (S[1][2] - S[0][2]) * (S[3][0] - S[0][0]); if (cs > 0) S.reverse(); sg.quad(S[0], S[1], S[2], S[3], wetC, [nx * .16, .99, ny * .16]);
            var f0 = wl - 1.6, f1 = wl + 2.2, yF = -deep + 1.24, F = [[A[0] + nx * f0, yF, A[1] + ny * f0], [B[0] + nx * f0, yF, B[1] + ny * f0], [B[0] + nx * f1, yF, B[1] + ny * f1], [A[0] + nx * f1, yF, A[1] + ny * f1]];
            var cf = (F[1][0] - F[0][0]) * (F[3][2] - F[0][2]) - (F[1][2] - F[0][2]) * (F[3][0] - F[0][0]); if (cf > 0) F.reverse(); fg.quad(F[0], F[1], F[2], F[3], rgb('#ffffff'), UP); u += L; continue; }
          var A2 = [A[0] + nx * run, A[1] + ny * run], B2 = [B[0] + nx * run, B[1] + ny * run], Q = [[A[0], .01, A[1]], [B[0], .01, B[1]], [B2[0], -deep, B2[1]], [A2[0], -deep, A2[1]]], nrm = [nx * .55, .83, ny * .55];
          var cr = (Q[1][0] - Q[0][0]) * (Q[3][2] - Q[0][2]) - (Q[1][2] - Q[0][2]) * (Q[3][0] - Q[0][0]); if (cr > 0) Q.reverse(); rg.quad(Q[0], Q[1], Q[2], Q[3], revC, nrm, [u / 1.2, 0, (u + L) / 1.2, run * 1.2 / 1.2]); u += L; } };
      rivers.forEach(function (R) { bank(R.ring, R.deep); }); risl.forEach(function (I) { bank(I.ring, I.deep, I.coast); });
      if (sg.p.length) { var sm = new THR.Mesh(sg.geo(), new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide })); sm.receiveShadow = true; scene.add(sm); }
      if (fg.p.length) { var fmat = new THR.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .5, depthWrite: false, side: THR.DoubleSide }), fm = new THR.Mesh(fg.geo(), fmat); fm.renderOrder = 2; fm.onBeforeRender = function () { fmat.opacity = .28 + .27 * Math.max(0, Math.sin(performance.now() / 1000 * 6.283 / 8)); }; scene.add(fm); }   /* the foam comes and goes with each wave, about every 8 s */
      var steelR = rgb('#8d9aa3'); segs.forEach(function (sx) { if (sx.tn || (sx.ly || 0) < 0) return; var c = cumOf(sx.pts), L = c[c.length - 1], over = 0, nextP = 0, rv = null; rg.L = segLift(sx);   /* a raised bridge: its deck, parapets and piers up with it */
        for (var d = 0; d < L; d += 2) { var p0 = cut(sx.pts, d, Math.min(L, d + 2)); if (p0.length < 2) continue; var a2 = p0[0], b2 = p0[p0.length - 1], m2 = [(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2], R = riverAt(m2[0], m2[1]);
          if (!R) { over = 0; nextP = 0; continue; } rv = R; over += 2; var l2 = len2(a2, b2) || 1, R1 = { cx: m2[0], cy: m2[1], ux: (b2[0] - a2[0]) / l2, uy: (b2[1] - a2[1]) / l2 }, br = brRoadAt(sx, m2[0], m2[1]), bw = br && br.bw, hw = Math.max(sx.w / 2 + 1.2, bwWide(bw, br)), dep = bw ? Math.max(1.2, bkDepth(bw)) : 2.2, span = bw ? bkSpan(bw) : 46;   /* the bridge's own width, girders and spans (국토교통부's table), or Mapo Bridge's */
          if (!nextP) nextP = Math.min(span / 2, 24); rbox(rg, R1, -l2 / 2 - .05, l2 / 2 + .05, -hw, hw, -dep, -.02, bkSteel(bw) ? steelR : conc);
          if (bw && bw.sw && hw - .25 - sx.w / 2 > .3) [-1, 1].forEach(function (g2) { rbox(rg, R1, -l2 / 2 - .05, l2 / 2 + .05, g2 > 0 ? sx.w / 2 : -hw + .25, g2 > 0 ? hw - .25 : -sx.w / 2, -.02, .2, conc); });   /* the footways */ [-1, 1].forEach(function (g2) { var px2 = m2[0] - R1.uy * g2 * hw, py2 = m2[1] + R1.ux * g2 * hw; if (ground(px2, py2) === 128) return;   /* no parapet across another road's deck (where ramps join) */ rbox(rg, R1, -l2 / 2 - .05, l2 / 2 + .05, g2 * hw - .25, g2 * hw + .25, -.02, 1.1, conc); });
          if (over >= nextP) { nextP = over + span; var hh = hSeg(sx, m2[0], m2[1]); rbox(rg, R1, -1.1, 1.1, -hw + 1.5, hw - 1.5, TH(m2[0], m2[1]) - R.deep - .5 - hh, -dep, pierC); rbox(rg, R1, -1.6, 1.6, -hw + .6, hw - .6, -dep - .7, -dep, pierC); } } rg.L = TH; });
      rg.L = null; (RR.bridgeJ || []).forEach(function (J) { poly(rg, J.hull, -2.2 + jh(J), conc); }); rg.L = TH;   /* a junction on a bridge: the deck's underside */
      var rm = new THR.Mesh(rg.geo(), new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide, map: TX.slabs })); rm.receiveShadow = rm.castShadow = true; scene.add(rm);
      var rw = new GB(); rw.L = TH; rivers.forEach(function (R) { var hs = risl.filter(function (I) { return R.sea ? I.coast : !I.coast && inPoly(I.ring[0][0], I.ring[0][1], R.ring); }).map(function (I) { return I.ring; }); polyH(rw, R.ring, hs, -R.deep + 1.2, rgb('#ffffff')); if (R.sea && D.farLand) polyH(rw, [[-1500, -1500], [GW + 1500, -1500], [GW + 1500, GH + 1500], [-1500, GH + 1500]], [[[-1, -1], [GW + 1, -1], [GW + 1, GH + 1], [-1, GH + 1]]], -R.deep + 1.2, rgb('#ffffff')); });
      rw.u = []; for (var i5 = 0; i5 < rw.p.length; i5 += 3) rw.u.push(rw.p[i5] / 9, rw.p[i5 + 2] / 9);
      var rtex = grain(function (x) { x.fillStyle = '#41666f'; x.fillRect(0, 0, 128, 128); for (var i = 0; i < 320; i++) { x.fillStyle = 'rgba(205,225,230,' + (.08 + rnd(i + 3) * .25) + ')'; x.fillRect(rnd(i + .5) * 128 | 0, rnd(i + .9) * 128 | 0, 5 + (rnd(i + .3) * 14 | 0), 1); } });
      RR.riverTex = rtex; var rwm = new THR.Mesh(rw.geo(), new THR.MeshLambertMaterial({ map: rtex })); RR.riverMat = rwm.material; rwm.receiveShadow = true; scene.add(rwm); }
    if (late()) yield;
    (window.TM = window.TM || []).push(['/* the railways above ', performance.now()]);
    /* the railways above ground (OSM railway=rail/subway/light_rail, not in tunnels): standard gauge (1,435 mm) on a
       ballast bed with sleepers, catenary masts about every 50 m (Korail's and Seoul Metro's lines are all electrified,
       25 kV and 1,500 V overhead); a viaduct ('bridge') on land stands about 9 m up on piers every 25 m (Line 2's elevated
       stretches, the Gyeongui line's), over a river at street level on piers down to the water; where a viaduct meets track
       on the ground, the ground track climbs to it at 3.5 percent (an embankment) */
    if ((D.rails || []).length) { var rl = new GB(), rc = new GB(); rl.L = rc.L = TH; var ball = rgb('#ffffff'), steelR = rgb('#6d6a66'), concR = rgb('#b2ada3'), mastC = rgb('#7d8288'), runs = [], endH = {}, ek = function (p) { return Math.round(p[0]) + ',' + Math.round(p[1]); };
      D.rails.forEach(function (r) { var c = cumOf(r.p), L = c[c.length - 1]; if (L < 2) return; var S = []; for (var d = 0; d <= L + .01; d += Math.min(4, L / 2)) { var p0 = cut(r.p, Math.min(d, L - .01), Math.min(L, d + .01))[0], rv = riverAt(p0[0], p0[1]); S.push({ p: p0, d: d, h: r.br ? (rv ? .9 : 9) : .3, rv: rv }); }
        runs.push({ r: r, S: S }); [S[0], S[S.length - 1]].forEach(function (q, i2) { var k3 = ek(i2 ? r.p[r.p.length - 1] : r.p[0]); endH[k3] = Math.max(endH[k3] || 0, q.h); }); });
      runs.forEach(function (R) { var S = R.S; if (R.r.br) return; var k0 = ek(R.r.p[0]), k1 = ek(R.r.p[R.r.p.length - 1]); S[0].h = Math.max(S[0].h, endH[k0] || 0); S[S.length - 1].h = Math.max(S[S.length - 1].h, endH[k1] || 0);
        for (var i = 1; i < S.length; i++) S[i].h = Math.max(S[i].h, S[i - 1].h - (S[i].d - S[i - 1].d) * .035); for (var j = S.length - 2; j >= 0; j--) S[j].h = Math.max(S[j].h, S[j + 1].h - (S[j + 1].d - S[j].d) * .035); });
      /* where a viaduct crosses a raised road of the first layer it passes over it, 5.9 m clear (RAILN, worked out with
         the roads' heights), climbing to it at 3.5 percent as the track does elsewhere */
      if (RAILN.length) runs.forEach(function (R) { var S = R.S, hit = false; S.forEach(function (q) { RAILN.forEach(function (n) { if (Math.hypot(q.p[0] - n[0], q.p[1] - n[1]) < 8 && q.h < n[2]) { q.h = n[2]; hit = true; } }); });
        if (hit) { for (var i = 1; i < S.length; i++) S[i].h = Math.max(S[i].h, S[i - 1].h - (S[i].d - S[i - 1].d) * .035); for (var j = S.length - 2; j >= 0; j--) S[j].h = Math.max(S[j].h, S[j + 1].h - (S[j + 1].d - S[j].d) * .035); } });
      var sleeperU = 0; runs.forEach(function (R) { var S = R.S, nextPier = 12, nextMast = 25;
        for (var i = 1; i < S.length; i++) { var a = S[i - 1], b = S[i], l = len2(a.p, b.p); if (l < .05) continue; var ux = (b.p[0] - a.p[0]) / l, uy = (b.p[1] - a.p[1]) / l, nx = -uy, ny = ux, P = function (q, e, y) { return [q.p[0] + nx * e, y, q.p[1] + ny * e]; };
          // the ballast's top, its sleepers drawn on it (the texture: one sleeper every 0.6 m)
          rl.quad(P(a, -1.5, a.h), P(b, -1.5, b.h), P(b, 1.5, b.h), P(a, 1.5, a.h), ball, UP, [a.d / .6, 0, b.d / .6, 1]);
          var low = Math.min(a.h, b.h); if (a.h < 1 && b.h < 1) { [-1, 1].forEach(function (sg) { rl.quad(P(a, sg * 1.5, a.h), P(b, sg * 1.5, b.h), P(b, sg * 2.1, 0), P(a, sg * 2.1, 0), ball, [nx * sg * .5, .85, ny * sg * .5], [a.d / .6, 0, b.d / .6, .2]); }); }
          else { [-1, 1].forEach(function (sg) { rc.quad(P(a, sg * 2.2, a.h - 1.5), P(b, sg * 2.2, b.h - 1.5), P(b, sg * 2.2, b.h + .9), P(a, sg * 2.2, a.h + .9), concR, [nx * sg, 0, ny * sg]); }); rc.quad(P(a, -2.2, a.h - 1.5), P(a, 2.2, a.h - 1.5), P(b, 2.2, b.h - 1.5), P(b, -2.2, b.h - 1.5), concR, [0, -1, 0]); rc.quad(P(a, -2.2, a.h - .02), P(b, -2.2, b.h - .02), P(b, 2.2, b.h - .02), P(a, 2.2, a.h - .02), concR, UP); }
          [-.72, .72].forEach(function (e) { rc.quad(P(a, e - .04, a.h + .17), P(b, e - .04, b.h + .17), P(b, e + .04, b.h + .17), P(a, e + .04, a.h + .17), steelR, UP); rc.quad(P(a, e + .04, a.h), P(b, e + .04, b.h), P(b, e + .04, b.h + .17), P(a, e + .04, a.h + .17), steelR, [nx, 0, ny]); rc.quad(P(b, e - .04, b.h), P(a, e - .04, a.h), P(a, e - .04, a.h + .17), P(b, e - .04, b.h + .17), steelR, [-nx, 0, -ny]); });
          var Rm = { cx: b.p[0], cy: b.p[1], ux: ux, uy: uy };
          if (low > 2 && b.d >= nextPier && (ground(b.p[0], b.p[1]) !== 128 || b.d >= nextPier + 30)) {   /* not in a road's lanes if it can be helped (a span may stretch 30 m more) */
            nextPier = b.d + 25; rbox(rc, Rm, -.5, .5, -.9, .9, b.rv ? -b.rv.deep : 0, b.h - 1.5, concR); rbox(rc, Rm, -.7, .7, -2.2, 2.2, b.h - 2.3, b.h - 1.5, concR); }
          if (b.d >= nextMast && !R.r.sv) { nextMast = b.d + 50; rbox(rc, Rm, -.12, .12, 2.3, 2.55, b.h, b.h + 6.2, mastC); rbox(rc, Rm, -.05, .05, -.2, 2.5, b.h + 5.6, b.h + 5.75, mastC); } }
        // the ground track is a fence to cars (but for the roads that cross it)
        S.forEach(function (q) { if (q.h > 2.5) return; for (var e = -2; e <= 2; e += 1) { var x = Math.floor(q.p[0] + (S.length > 1 ? 0 : 0) + e * .7), y = Math.floor(q.p[1] + e * .7); if (x >= 0 && y >= 0 && x < GW && y < GH && ras[(y * GW + x) * 4] === 255) ras[(y * GW + x) * 4] = 0; } }); });
      var slTex = grain(function (x) { x.fillStyle = '#8f887c'; x.fillRect(0, 0, 128, 128); for (var i = 0; i < 1600; i++) { var v = 110 + rnd(i + 7) * 70 | 0; x.fillStyle = 'rgb(' + v + ',' + (v - 4) + ',' + (v - 12) + ')'; x.fillRect(rnd(i + .3) * 128 | 0, rnd(i + .6) * 128 | 0, 2, 2); } x.fillStyle = '#6b6259'; x.fillRect(40, 10, 48, 108); });
      var rlm = new THR.Mesh(rl.geo(), new THR.MeshLambertMaterial({ vertexColors: true, map: slTex, side: THR.DoubleSide })); rlm.receiveShadow = rlm.castShadow = true; scene.add(rlm); var rcm = new THR.Mesh(rc.geo(), new THR.MeshLambertMaterial({ vertexColors: true, side: THR.DoubleSide })); rcm.receiveShadow = rcm.castShadow = true; scene.add(rcm); RR.railRuns = runs.length; }
    if (late()) yield;
    (window.TM = window.TM || []).push(['buildPlaces();', performance.now()]);
    yield* buildPlaces();
    if (late()) yield;
    (window.TM = window.TM || []).push(['// signal heads:', performance.now()]);
    // signal heads: one per road coming into a signal, over the outermost lane, lit by its phase
    var mats = { G: new THR.MeshBasicMaterial({ color: 0x3cff78 }), Y: new THR.MeshBasicMaterial({ color: 0xffc21a }), R: new THR.MeshBasicMaterial({ color: 0xff3a2a }), A: new THR.MeshBasicMaterial({ color: 0x3cff78 }), off: new THR.MeshBasicMaterial({ color: 0x262626 }) }, pole = new THR.MeshLambertMaterial({ color: 0x4a5058 }), done = new Set();
    var housing = new THR.MeshLambertMaterial({ color: 0x24272b }), lampGeo = new THR.CircleGeometry(.15, 14), arrowTex = (function () { var c = document.createElement('canvas'); c.width = c.height = 32; var x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(5, 16); x.lineTo(15, 7); x.lineTo(15, 12); x.lineTo(27, 12); x.lineTo(27, 20); x.lineTo(15, 20); x.lineTo(15, 25); x.closePath(); x.fill(); var t = new THR.CanvasTexture(c); t.magFilter = THR.NearestFilter; return t; })();
    mats.A = new THR.MeshBasicMaterial({ color: 0x3cff78, map: arrowTex });
    var offM = { R: new THR.MeshBasicMaterial({ color: 0x3a1512 }), Y: new THR.MeshBasicMaterial({ color: 0x3a2e0c }), G: new THR.MeshBasicMaterial({ color: 0x0f3320 }), A: new THR.MeshBasicMaterial({ color: 0x0f3320, map: arrowTex }) }; RR.offMats = offM;
    for (var _f47 = 0, _a47 = lanes, _a47n = _a47.length; _f47 < _a47n; _f47++) { if (late()) yield; (function (L) { if (!L.B.sig || L.i !== L.n - 1) return; var k2 = L.seg.id + (L.rev ? 'r' : 'f'); if (done.has(k2)) return; done.add(k2);
      var e = L.pts[L.pts.length - 1], h = L.hE, r = [-h[1], h[0]], px = e[0] + r[0] * 2.5 + h[0] * 1, pz = e[1] + r[1] * 2.5 + h[1] * 1, gy = pathZ(L, L.len);   /* gy: the road's height at the stop line */
      var m = new THR.Mesh(new THR.BoxGeometry(.25, 6, .25), pole); m.position.set(px, 3 + gy, pz); scene.add(m);
      var arm = new THR.Mesh(new THR.BoxGeometry(.18, .18, L.n * LW + 1), pole); arm.position.set(px - r[0] * (L.n * LW + 1) / 2, 5.9 + gy, pz - r[1] * (L.n * LW + 1) / 2); arm.rotation.y = Math.atan2(r[0], r[1]); scene.add(arm);
      /* the head: Korea's horizontal signal (가로형), lamps left to right red, yellow, (green left arrow,) green, as the
         경찰청 교통신호기 설치·관리 매뉴얼 orders them; 300 mm lamps in a dark housing on the arm */
      var cx0 = px - r[0] * (L.n * LW) * .6, cz0 = pz - r[1] * (L.n * LW) * .6, cols = L.B.four ? ['R', 'Y', 'A', 'G'] : ['R', 'Y', 'G'], nl = cols.length, ry = Math.atan2(-h[0], -h[1]);
      var hous = new THR.Mesh(new THR.BoxGeometry(nl * .42 + .14, .46, .32), housing); hous.position.set(cx0, 5.45 + gy, cz0); hous.rotation.y = ry; scene.add(hous);
      var lamps = {}; cols.forEach(function (c, i) { var o = (i - (nl - 1) / 2) * .42, lm = new THR.Mesh(lampGeo, offM[c]); lm.position.set(cx0 + r[0] * o - h[0] * .17, 5.45 + gy, cz0 + r[1] * o - h[1] * .17); lm.rotation.y = ry; scene.add(lm); lamps[c] = lm; });
      lightMs.push({ lamps: lamps, L: L }); })(_a47[_f47], _f47); }
    /* 남산's barriers: a striped boom on a post at the right of the way in (a car park's or a gate's, 차단기), a sign
       '일반차량 통행제한' beside it; the boom down in the taxi mode, up in the drive mode */
    if (gates.length) { var sc = document.createElement('canvas'); sc.width = 256; sc.height = 96; var sx = sc.getContext('2d'); sx.fillStyle = '#ffffff'; sx.fillRect(0, 0, 256, 96); sx.strokeStyle = '#d0202a'; sx.lineWidth = 10; sx.strokeRect(5, 5, 246, 86); sx.fillStyle = '#d0202a'; sx.font = 'bold 34px sans-serif'; sx.textAlign = 'center'; sx.fillText('통행제한', 128, 44); sx.fillStyle = '#222'; sx.font = 'bold 20px sans-serif'; sx.fillText('일반차량 · 남산 순환로', 128, 76);
      var signM = new THR.MeshLambertMaterial({ map: new THR.CanvasTexture(sc) }), postM = new THR.MeshLambertMaterial({ color: 0xe8c020 }), redM = new THR.MeshLambertMaterial({ color: 0xd0202a }), whtM = new THR.MeshLambertMaterial({ color: 0xf4f4f4 }), grey = new THR.MeshLambertMaterial({ color: 0x777b80 });
      RR.gateArms = gates.map(function (G) { var ax = G.hy, az = -G.hx, rx = G.x - ax * (G.w / 2 + .3), rz = G.y - az * (G.w / 2 + .3), grp = new THR.Group(); grp.position.set(rx, TH(rx, rz), rz); grp.rotation.y = Math.atan2(-az, ax);
        var post = new THR.Mesh(new THR.BoxGeometry(.35, 1.1, .35), postM); post.position.set(0, .55, 0); grp.add(post);
        var piv = new THR.Group(); piv.position.set(0, 1, 0); grp.add(piv); for (var i = 0, n = Math.ceil(G.w / .8); i < n; i++) { var seg = new THR.Mesh(new THR.BoxGeometry(Math.min(.8, G.w - i * .8), .1, .1), i % 2 ? whtM : redM); seg.position.set(.25 + i * .8 + Math.min(.8, G.w - i * .8) / 2, 0, 0); piv.add(seg); }
        var pole = new THR.Mesh(new THR.BoxGeometry(.08, 2.2, .08), grey); pole.position.set(-.6, 1.1, 0); grp.add(pole); var sign = new THR.Mesh(new THR.BoxGeometry(1.3, .5, .04), [grey, grey, grey, grey, signM, signM]); sign.position.set(-.6, 2.2, 0); sign.rotation.y = Math.PI / 2 * 0; grp.add(sign);
        scene.add(grp); return piv; }); }
    RR.lightMats = mats;
    if (late()) yield;
    (window.TM = window.TM || []).push(['// cars: one instanced', performance.now()]);
    // cars: one instanced mesh (body and cabin); the taxi on its own
    var cg = new GB(); var box = function (x0, y0, z0, x1, y1, z1, col) { [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]]].forEach(function (f) { cg.quad(f[0], f[1], f[2], f[3], col, f[4]); }); };
    box(-.9, .3, -2.25, .9, 1.0, 2.25, [1, 1, 1]); box(-.8, 1.0, -1.1, .8, 1.5, 1.2, [.55, .6, .66]); box(-.92, 0, -1.7, .92, .4, -1.1, [.1, .1, .1]); box(-.92, 0, 1.1, .92, .4, 1.7, [.1, .1, .1]);
    var cgeo = cg.geo(); carMesh = new THR.InstancedMesh(cgeo, new THR.MeshLambertMaterial({ vertexColors: true }), 260); carMesh.instanceMatrix.setUsage(THR.DynamicDrawUsage); scene.add(carMesh);
    var CC = ['#eceae4', '#eceae4', '#1f2226', '#1f2226', '#a9adb2', '#7b8087', '#2f5f9e', '#6a2a2a', '#d9dde0', '#e8762c'];
    for (var i = 0; i < (RR.mode === 'drive' ? 0 : 70); i++) { var c = { k: .8 + Math.random() * .35, id: i };   /* none on a drive: the road is the player's own */   /* 70 cars round the taxi: fewer than the 160 before, so the game runs smoothly on a phone */ if (spawn(c, false)) { cars.push(c); carMesh.setColorAt(cars.length - 1, new THR.Color(CC[i % CC.length])); } }
    carMesh.castShadow = true;
    /* the drive mode has no other cars (the player asked: the road is one's own); back in the taxi mode they are put out again */
    RR.clearCars = function () { cars.forEach(function (c) { if (c.m) { scene.remove(c.m); c.m = null; } if (c.p) { var i = c.p.cars.indexOf(c); if (i >= 0) c.p.cars.splice(i, 1); } }); cars.length = 0; lanes.forEach(function (L) { L.res = 0; L.cars.length = 0; }); links.forEach(function (K) { K.res = 0; if (K.cars) K.cars.length = 0; }); };
    RR.fillCars = function () { for (var i = cars.length; i < 70; i++) { var c = { k: .8 + Math.random() * .35, id: i }; if (spawn(c, true)) { cars.push(c); RR._dress(c, cars.length - 1); } } if (carMesh.instanceColor) carMesh.instanceColor.needsUpdate = true; };
    /* near the camera, the game's painted car models (cars.js: Sonata taxis, sedans, SUVs, light cars, buses, trucks) */
    taxiMesh = MT.carModel('taxi', '#e8762c'); taxiMesh.children[taxiMesh.children.length - 1].visible = false; scene.add(taxiMesh);
    /* the taxi as the garage has it (career.js): its body, paint, lamp, wheels, tint */
    RR.setTaxiLook = function (opt) { var vis = taxiMesh.visible; scene.remove(taxiMesh); taxiMesh = MT.carModel('taxi', '#e8762c', null, opt); taxiMesh.children[taxiMesh.children.length - 1].visible = false; taxiMesh.visible = vis; scene.add(taxiMesh); };   // (the head-lamp beam: day)
    function dress(c, i) { var r = (c.id * 2654435761 >>> 0) % 100; c.kind = r < 5 ? 'bus' : r < 12 ? 'truck' : r < 30 ? 'taxi' : 'car'; c.col = c.kind === 'bus' ? (r % 2 ? '#3b9b48' : '#2f6fc0') : c.kind === 'truck' ? '#2f5fae' : c.kind === 'taxi' ? (r % 5 ? '#d9dde0' : '#e8762c') : CC[r % CC.length]; c.body = ['sedan', 'sedan', 'suv', 'suv', 'small'][r % 5]; c.len = MT.carSize(c.kind === 'taxi' ? 'car' : c.kind, c.body).L; c.wd = MT.carSize(c.kind === 'taxi' ? 'car' : c.kind, c.body).W; c.k *= c.kind === 'bus' || c.kind === 'truck' ? .85 : 1; carMesh.setColorAt(i, new THR.Color(c.col)); }   /* each car's kind, colour and size (by its number) */
    for (var _f48 = 0, _a48 = cars, _a48n = _a48.length; _f48 < _a48n; _f48++) { if (late()) yield; dress(_a48[_f48], _f48); }
    RR._dress = dress;
  }
  RR._enter = enter;   // for the checks: put a car on a lane
  RR.cars = cars; RR.lanes = lanes; RR.links = links; RR.junctions = junctions; RR.segs = segs; RR.taxi = taxi; RR.ground = ground; RR.roadAt = roadAt; RR.posOn = posOn; RR.pathZ = pathZ; RR.hSeg = hSeg; RR.D = D; RR.LW = LW; RR.scene = function () { return scene; }; RR.camMode = function () { return camMode; }; RR.camera = function () { return cam; };

  // ---------- loop ----------
  var mt = new THR.Matrix4(), qt = new THR.Quaternion(), up = new THR.Vector3(0, 1, 0), one = new THR.Vector3(1, 1, 1), camMode = RR._camMode || 'chase', last = 0, hudT = 0, toastT = 0;
  RR.toast = function (t) { if (toastT > 0) return; var e = $('toast'); e.textContent = t; e.style.opacity = 1; toastT = 1.5; };
  var cgrid = {};
  RR.step = function (dt) { T += dt; links.forEach(function (k) { k.res = 0; }); cars.forEach(function (c) { if (c.p.kind === 'link') c.p.res++; else if (c.go && c.next) c.next.res++; }); taxiStep(dt); cgrid = {}; cars.forEach(function (c) { if (!c.q) return; var k = Math.floor(c.q.x / 12) + ',' + Math.floor(c.q.y / 12); (cgrid[k] = cgrid[k] || []).push(c); }); for (var i = 0; i < cars.length; i++) { carStep(cars[i], dt); cars[i].q = posOn(cars[i].p, cars[i].s); } cars.forEach(function (c) { c.q = posOn(c.p, c.s); }); };
  RR.sim = function (sec) { for (var i = 0; i < sec * 60; i++) RR.step(1 / 60); };
  /* ---------- the hour and the weather (as the game's world3d.js) ----------
     The clock runs a minute of the day each second, from the phone's own time; the 시간 button holds it at noon, dusk or
     night instead, the 날씨 button brings rain. light() sets sky, haze, sun and fill from the hour; at night the lit
     windows, the lamp pools and the cars' beams fade in; rain greys the sky, brings the haze in, darkens the wet road */
  if (RR.clock == null) { RR.clock = ((Date.now() + 9 * 3600000) % 86400000) / 60000; RR.hold = null; RR.rain = 0; RR.rainTo = 0; }   /* the hour and the weather go on into the next region */
  /* ---------- the sun and the moon where they really are over Seoul (37.566 N, 126.978 E), at the real date and time ----------
     The sun by the U.S. Naval Observatory's approximate formula (Astronomical Applications, 'Approximate Solar
     Coordinates': mean anomaly g, mean longitude q, the equation of centre, the obliquity), good to about 0.01 degree;
     the moon by the Astronomical Almanac's low-precision series (its six largest terms in longitude, four in latitude),
     good to a few tenths of a degree, and its phase from its elongation from the sun. Altitude and azimuth from the hour
     angle at Seoul's longitude (the sidereal time by the same Naval Observatory note). With '시간: 지금' the game's clock
     is the real one; the other times keep today's date. */
  var RAD = Math.PI / 180, LAT = 37.566 * RAD, LON = 126.978;
  /* Seoul's time (UTC+9, no summer time) whatever the phone's own time zone */
  var KST = 9 * 3600000, seoulMidnight = function () { var n = Date.now() + KST; return n - n % 86400000 - KST; };
  function gameDate() { return RR.hold != null ? new Date(seoulMidnight() + RR.hold * 60000) : new Date(); }
  RR.seoulMin = function () { var n = (Date.now() + KST) % 86400000; return n / 60000; };
  function radec2hor(ra, dec, D) { var gmst = (18.697374558 + 24.06570982441908 * D) % 24, H = ((gmst * 15 + LON) * RAD - ra), sa = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H), alt = Math.asin(sa);
    var az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(LAT) - Math.cos(dec) * Math.sin(LAT) * Math.cos(H)); return { alt: alt, az: (az + 2 * Math.PI) % (2 * Math.PI) }; }   // az from north, clockwise
  function sky(date) { var D = date.getTime() / 86400000 + 2440587.5 - 2451545.0, e = (23.439 - .00000036 * D) * RAD;
    var g = (357.529 + .98560028 * D) * RAD, q = 280.459 + .98564736 * D, Ls = (q + 1.915 * Math.sin(g) + .020 * Math.sin(2 * g)) * RAD;
    var sun = radec2hor(Math.atan2(Math.cos(e) * Math.sin(Ls), Math.cos(Ls)), Math.asin(Math.sin(e) * Math.sin(Ls)), D);
    var T = D / 36525, Lp = 218.32 + 481267.881 * T, Mm = (134.9 + 477198.85 * T) * RAD, Ms = (357.5 + 35999.05 * T) * RAD, F = (93.3 + 483202.03 * T) * RAD, Dm = (297.9 + 445267.11 * T) * RAD;
    var lam = (Lp + 6.29 * Math.sin(Mm) - 1.27 * Math.sin(Mm - 2 * Dm) + .66 * Math.sin(2 * Dm) + .21 * Math.sin(2 * Mm) - .19 * Math.sin(Ms) - .11 * Math.sin(2 * F)) * RAD;
    var bet = (5.13 * Math.sin(F) + .28 * Math.sin(Mm + F) - .28 * Math.sin(F - Mm) - .17 * Math.sin(F - 2 * Dm)) * RAD;
    var ra = Math.atan2(Math.sin(lam) * Math.cos(e) - Math.tan(bet) * Math.sin(e), Math.cos(lam)), dec = Math.asin(Math.sin(bet) * Math.cos(e) + Math.cos(bet) * Math.sin(e) * Math.sin(lam));
    var moon = radec2hor(ra, dec, D), el = lam - Ls; moon.illum = (1 - Math.cos(el)) / 2; moon.waxing = Math.sin(el) > 0; return { sun: sun, moon: moon }; }
  function dirOf(h) { return [Math.sin(h.az) * Math.cos(h.alt), Math.sin(h.alt), -Math.cos(h.az) * Math.cos(h.alt)]; }   // x east, y up, z south
  RR.sky0 = function (d) { return sky(d || gameDate()); }; RR.radec2hor = function (ra, de, d) { return radec2hor(ra * RAD, de * RAD, d.getTime() / 86400000 + 2440587.5 - 2451545.0); };
  /* today's sunset and noon (for the time buttons): the minute the sun's altitude crosses -0.8 degree in the evening */
  RR.sunTimes = function () { var d = new Date(seoulMidnight()); var set = null, noon = 720, best = -9; for (var m = 0; m < 1440; m += 2) { var a = sky(new Date(d.getTime() + m * 60000)).sun.alt; if (a > best) { best = a; noon = m; } if (m > 720 && set == null && a < -.8 * RAD) set = m; } return { noon: noon, set: set || 1140 }; };
  /* the moon's face: lit on the side towards the sun (the sprite is turned so on screen), as much of it as is lit */
  function moonFace(illum) { var u = RR.moonTex.userData; if (Math.abs(u.illum - illum) < .01) return; u.illum = illum; var x = u.c.getContext('2d'), im = x.createImageData(64, 64), th = 1 - 2 * illum;
    for (var j = 0; j < 64; j++) for (var i = 0; i < 64; i++) { var X = ((i + .5) / 32 - 1) / .62, Y = ((j + .5) / 32 - 1) / .62, r2 = X * X + Y * Y, o = (j * 64 + i) * 4; if (r2 > 1) { var hal = Math.max(0, 1 - (Math.sqrt(r2) - 1) / .6); im.data[o] = 200; im.data[o + 1] = 210; im.data[o + 2] = 235; im.data[o + 3] = Math.round(hal * hal * 70 * illum); continue; }   /* a faint halo round it */ var lit = X >= th * Math.sqrt(1 - Y * Y), mar = .82 + .18 * Math.sin(i * .9 + j * 1.7) * Math.cos(j * .6);   /* a little mottling: the maria */
      var v = lit ? 236 * mar : 40; im.data[o] = v; im.data[o + 1] = v; im.data[o + 2] = lit ? v * .96 : 52; im.data[o + 3] = lit ? 255 : 70; }
    x.putImageData(im, 0, 0); RR.moonTex.needsUpdate = true; }
  var prj = new THR.Vector3(), prj2 = new THR.Vector3();
  /* the celestial sphere turned to Seoul's sky: by the local sidereal time about the pole, then the pole tipped to
     Seoul's latitude (x east, y up, z south); the stars come out as the sky darkens (sun below -6 degrees) and go in the rain */
  var starM = new THR.Matrix4(), rotA = new THR.Matrix4(), rotZ = new THR.Matrix4(), mTr = new THR.Matrix4();
  function placeStars(date, nk, rn) { var SS = RR.starSky; if (!SS) return; var D = date.getTime() / 86400000 + 2440587.5 - 2451545.0, th = ((18.697374558 + 24.06570982441908 * D) % 24 * 15 + LON) * RAD;
    rotZ.set(Math.cos(th), Math.sin(th), 0, 0, -Math.sin(th), Math.cos(th), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
    rotA.set(0, 1, 0, 0, Math.cos(LAT), 0, Math.sin(LAT), 0, Math.sin(LAT), 0, -Math.cos(LAT), 0, 0, 0, 0, 1);
    var cp = cam.position; mTr.makeTranslation(cp.x, cp.y, cp.z); starM.multiplyMatrices(rotA, rotZ); starM.premultiply(mTr);
    var vis = Math.max(0, (nk - .45) / .55) * (1 - rn); [SS.stars, SS.figs, SS.names].forEach(function (o) { o.matrix.copy(starM); o.matrixWorldNeedsUpdate = true; o.visible = vis > .02; });
    SS.smat.uniforms.pr.value = ren.getPixelRatio(); SS.smat.uniforms.op.value = vis; SS.lmat.opacity = vis * .16; SS.names.children.forEach(function (c) { c.material.opacity = vis * .7; }); }
  function placeBodies(SK, nk, rn) { placeStars(gameDate(), nk, rn); var cp = cam.position, sd = dirOf(SK.sun), md = dirOf(SK.moon), R = 2000;
    RR.sunDisc.position.set(cp.x + sd[0] * R, cp.y + sd[1] * R, cp.z + sd[2] * R); RR.sunDisc.visible = SK.sun.alt > -1.5 * RAD && rn < .6; RR.sunDisc.material.opacity = Math.max(0, Math.min(1, (SK.sun.alt / RAD + 1.5) / 3)) * (1 - rn);
    RR.moonDisc.position.set(cp.x + md[0] * R, cp.y + md[1] * R, cp.z + md[2] * R); RR.moonDisc.visible = SK.moon.alt > -1.5 * RAD && rn < .6 && SK.moon.illum > .02; RR.moonDisc.material.opacity = (.35 + .65 * nk) * (1 - rn);   /* faint by day, as the moon is */
    moonFace(SK.moon.illum);
    prj.copy(RR.moonDisc.position).project(cam); prj2.set(cp.x + sd[0] * R, cp.y + sd[1] * R, cp.z + sd[2] * R).project(cam); if (prj2.z > 1) prj2.set(-prj2.x, -prj2.y, prj2.z);
    RR.moonDisc.material.rotation = Math.atan2((prj2.y - prj.y) * innerHeight, (prj2.x - prj.x) * innerWidth); }
  function nightK(clock) { var h = (clock / 60) % 24; return h < 5 ? 1 : h < 6.5 ? 1 - (h - 5) / 1.5 : h < 18.5 ? 0 : h < 20 ? (h - 18.5) / 1.5 : 1; }
  var skyDay = new THR.Color(0xb9d4ea), skyDusk = new THR.Color(0xe8a070), skyNight = new THR.Color(0x0d1428), tmpC = new THR.Color();
  function light() { var clock = RR.hold != null ? RR.hold : RR.clock, SK = sky(gameDate()), altD = SK.sun.alt / RAD, rn = RR.rain;
    /* day above 6 degrees of sun, night below -6 (civil twilight between); dusk light while the sun is low */
    var nk = Math.max(0, Math.min(1, (6 - altD) / 12)), dusk = Math.max(0, 1 - Math.abs(altD - 1) / 7), h = (clock / 60) % 24; RR.skyNow = SK;
    tmpC.copy(skyDay).lerp(skyNight, nk).lerp(skyDusk, Math.min(.6, dusk * .6)); var grey = new THR.Color(nk > .5 ? 0x101318 : 0x7d8590); if (rn > 0) tmpC.lerp(grey, rn * .65);
    scene.background = tmpC.clone(); scene.fog.color.copy(tmpC); RR.sky.material.uniforms.hz.value.copy(tmpC); RR.sky.material.uniforms.top.value.setRGB(.31, .56, .84).lerp(new THR.Color(0x050914), nk).lerp(grey, rn * .6);
    hemi.intensity = (.72 - nk * .48) * (1 - rn * .2); sun.intensity = (.85 * (1 - nk) + .04) * (1 - rn * .65); sun.color.setHex(dusk > .2 ? 0xffc890 : 0xfff2dc);
    /* the key light from the sun while it is up; at night from the moon, faint and blue, as bright as she is full */
    var sd = dirOf(SK.sun), md = dirOf(SK.moon), byMoon = SK.sun.alt < 0 && SK.moon.alt > 0, kd = byMoon ? md : sd, ky = Math.max(.25, kd[1]);
    RR.sunOff = [kd[0] / Math.hypot(kd[0], ky, kd[2]) * 300, ky / Math.hypot(kd[0], ky, kd[2]) * 300, kd[2] / Math.hypot(kd[0], ky, kd[2]) * 300];
    if (byMoon) { sun.intensity = (.05 + .16 * SK.moon.illum) * (1 - rn * .8); sun.color.setHex(0xb8c8ff); } else if (SK.sun.alt < 0) sun.intensity = .04;
    if (RR.sunDisc) placeBodies(SK, nk, rn);
    scene.fog.near = 180 - rn * 120; scene.fog.far = 950 - rn * 600;
    nightMats.forEach(function (m) { m.emissiveIntensity = nk * .8; }); if (NM.sign) NM.sign.emissiveIntensity = .15 + nk * .8;
    var glow = Math.max(0, (nk - .25) / .75); if (NM.pool) NM.pool.opacity = glow * (.6 + rn * .4); if (NM.head) NM.head.color.setHex(nk > .3 ? 0xfff0b8 : 0x8a8a80);
    /* headlights by themselves (오토라이트): on once it is getting dark or the rain is heavy - 도로교통법 제37조 asks for them
       at night and when fog, rain or snow make it dark - off again only when it is clearly light (so they do not flicker) */
    if (!RR.lightsOn && (nk > .3 || rn > .45)) RR.lightsOn = true; else if (RR.lightsOn && nk < .2 && rn < .25) RR.lightsOn = false;
    var lg = RR.lightsOn ? Math.max(glow, .35 + rn * .2) : 0;
    if (MT.beamMat) { MT.beamMat.opacity = lg * (.5 + rn * .3); MT.glareMat.opacity = lg * .95; MT.tailMat.opacity = lg * .75; }
    if (NM.road) { var wet = 1 - rn * .38; NM.road.color.setRGB(wet, wet, wet * (1 + rn * .06)); }
    if (RR.waterMat) RR.waterMat.color.setRGB(1 - nk * .7, 1 - nk * .7, 1 - nk * .6); if (RR.riverMat) RR.riverMat.color.setRGB(1 - nk * .7, 1 - nk * .7, 1 - nk * .6); }
  var rainL = null, RN = 1600, RB = [60, 30, 60];
  function updRain(dt) { var rn = RR.rain;
    if (!rainL) { var pos = new Float32Array(RN * 6); for (var i = 0; i < RN; i++) { var x = Math.random() * RB[0], y = Math.random() * RB[1], z = Math.random() * RB[2]; pos.set([x, y, z, x - .1, y + .9, z], i * 6); }
      var g = new THR.BufferGeometry(); g.setAttribute('position', new THR.BufferAttribute(pos, 3)); rainL = new THR.LineSegments(g, new THR.LineBasicMaterial({ color: 0xc8d4e0, transparent: true, opacity: 0, fog: false, depthWrite: false })); rainL.frustumCulled = false; scene.add(rainL); }
    rainL.visible = rn > .03; if (!rainL.visible) return; rainL.material.opacity = .25 + rn * .4;
    var a = rainL.geometry.attributes.position.array, fall = 26 * dt, n = Math.floor(RN * rn);
    for (var k = 0; k < RN; k++) { var o = k * 6; if (k >= n) { a[o + 1] = a[o + 4] = -999; continue; } if (a[o + 1] < -50) { a[o + 1] = Math.random() * RB[1]; a[o + 4] = a[o + 1] + .9; }
      a[o + 1] -= fall; a[o + 4] -= fall; a[o] -= fall * .08; a[o + 3] -= fall * .08; if (a[o + 1] < 0) { a[o + 1] += RB[1]; a[o + 4] += RB[1]; } if (a[o] < 0) { a[o] += RB[0]; a[o + 3] += RB[0]; } }
    rainL.geometry.attributes.position.needsUpdate = true; rainL.position.set(cam.position.x - RB[0] / 2, cam.position.y - RB[1] * .6, cam.position.z - RB[2] / 2); }
  RR.setTime = function (m) { RR.hold = m; light(); }; RR.setRain = function (r) { RR.rainTo = r; RR.rain = r; light(); updRain(0); };
  /* dynamic resolution (as the game's world3d.js): if the phone cannot keep about 40 frames a second, draw a little
     smaller - down to 60% of the screen's pixels - and come back up when there is time to spare */
  var ftAvg = 1 / 60, ftT = 0, PRmax = Math.min(2, devicePixelRatio || 1), PR = PRmax;
  function dynRes(rawDt) { if (!(rawDt > 0) || rawDt > .5 || !ren) return; ftAvg += (rawDt - ftAvg) * .05; ftT += rawDt; if (ftT < 2) return; ftT = 0;
    var np = PR; if (ftAvg > 1 / 38) np = Math.max(PRmax * .6, PR * .85); else if (ftAvg < 1 / 52) np = Math.min(PRmax, PR * 1.1); if (Math.abs(np - PR) > .02) { PR = np; ren.setPixelRatio(PR); ren.setSize(innerWidth, innerHeight); } RR.pr = PR; }
  /* where the time goes, frame by frame: each frame's parts (the world's step, the far buildings, the game, the drawing,
     region.js's making of the next region); a frame that comes over 60 ms after the last is kept with the parts of the
     frame before it - what held it up (what is in none of them is the browser's own: clearing memory, the graphics chip) */
  var PF = RR.prof = RR.prof || { long: [], n: 0 };
  function frame(now) { if (GEN !== RR.gen) return; requestAnimationFrame(frame); if (RR.carried) { last = now; return; }
    var f0 = performance.now(), gap = now - (PF.lastNow || now); PF.lastNow = now; PF.n++; if (gap > 60 && PF.prev && !RR.paused) { PF.long.push([Math.round(gap)].concat(PF.prev)); if (PF.long.length > 40) PF.long.shift(); }   /* the next region is being made: this one stands still (the chip says so) */ var dt = Math.min(.05, (now - (last || now)) / 1000); last = now; dynRes((now - (RR._lastRaw || now)) / 1000); RR._lastRaw = now; if (RR.waterTex) RR.waterTex.offset.x -= dt * .05; if (RR.riverTex) RR.riverTex.offset.x -= dt * .02; RR.clock = RR.seoulMin();   /* the real clock, Seoul time */ RR.rain += Math.max(-dt * .2, Math.min(dt * .2, RR.rainTo - RR.rain)); if (NM.wind) { NM.wind.value += dt; NM.gust.value = .3 + RR.rain * .7; } if (scene) { light(); updRain(dt); } if (!RR.paused) RR.step(dt);
    var zero = new THR.Vector3(0, 0, 0), cpos = cam.position;
    cars.forEach(function (c, k) { var q = c.q || posOn(c.p, c.s), near = Math.hypot(q.x - cpos.x, q.y - cpos.z) < 140;
      if (near && !c.m) { c.m = MT.carModel(c.kind, c.col, c.body, c.opt);   /* c.opt: one of the player's company's taxis (career.js) */ if (c.m.children.length > 2) c.m.children[c.m.children.length - 1].visible = false; scene.add(c.m); }
      if (c.m && c.m.children.length > 2) c.m.children[c.m.children.length - 1].visible = !!RR.lightsOn;   /* every car's lamps with the light */
      if (!near && c.m) { scene.remove(c.m); c.m = null; }
      if (c.m) { c.m.position.set(q.x, q.z || 0, q.y); c.m.rotation.y = Math.atan2(-q.hx, -q.hy); mt.compose(zero, qt.identity(), zero); }
      else { qt.setFromAxisAngle(up, Math.atan2(q.hx, q.hy)); mt.compose(new THR.Vector3(q.x, q.z || 0, q.y), qt, new THR.Vector3((c.wd || 1.86) / 1.8, c.kind === 'bus' ? 2 : 1, lenOf(c) / 4.5)); }   /* the far box the car's own size (it is drawn 1.8 x 4.5 m) */ carMesh.setMatrixAt(k, mt); }); carMesh.count = cars.length; carMesh.instanceMatrix.needsUpdate = true;
    /* from the driver's seat the taxi's body is not drawn, but its headlamps' light on the road ahead still is */
    if (RR.gateArms) { var gA = RR.mode === 'drive' ? 1.4 : 0; RR.gateArms.forEach(function (p) { p.rotation.z += (gA - p.rotation.z) * .08; }); }   /* 남산's barriers: up in the drive mode */
    taxiMesh.visible = !RR.ghost && (camMode !== 'free' || !!RR.showTaxi); var tch = taxiMesh.children; for (var ci = 0; ci < tch.length - 1; ci++) tch[ci].visible = camMode === 'chase' || !!RR.showTaxi;   /* showTaxi: tests' pictures */ tch[tch.length - 1].visible = !!RR.lightsOn; taxiMesh.position.set(taxi.x, taxi.z || 0, taxi.y); taxiMesh.rotation.order = 'YXZ'; taxiMesh.rotation.y = Math.atan2(-Math.sin(taxi.a), Math.cos(taxi.a)); taxiMesh.rotation.x = Math.atan(taxi.gr || 0);   /* (the slope under it, nose up when its front is higher, whichever way it moves) */
    var so = RR.sunOff || [-120, 200, 90]; sun.position.set(taxi.x + so[0], so[1] + (taxi.z || 0), taxi.y + so[2]); sun.target.position.set(taxi.x, taxi.z || 0, taxi.y); if (RR.sky) RR.sky.position.set(cpos.x, 0, cpos.z);
    lightMs.forEach(function (l) { var st = lightFor(l.L, 0, T), ar = l.lamps.A ? lightFor(l.L, -1, T) : null; ['R', 'Y', 'G'].forEach(function (c) { var on = st === c || (c === 'Y' && ar === 'Y'); l.lamps[c].material = on ? RR.lightMats[c] : RR.offMats[c]; }); if (l.lamps.A) l.lamps.A.material = ar === 'G' ? RR.lightMats.A : RR.offMats.A; });
    var f1 = performance.now(); if (RR.bldStep) RR.bldStep(5);   /* the far buildings, 5 ms a frame */
    var f2 = performance.now(); if (RR.onFrame) RR.onFrame(dt); var f3 = performance.now();   /* the game (biz.js): fares, the meter, the route, the title's camera */
    var hx = Math.sin(taxi.a), hy = -Math.cos(taxi.a);
    if (camMode === 'free' && freeP) { cam.position.set(freeP[0][0], freeP[0][1], freeP[0][2]); cam.lookAt(freeP[1][0], freeP[1][1], freeP[1][2]); }
    else if (camMode === 'chase') { /* the camera never goes into a building: in a narrow street it comes in closer behind the taxi, and a little higher */
      /* a finger dragged on the view turns the camera round the taxi (and tilts it a little); let go, and after a moment it
         swings back behind (as the old game's camera did) */
      if (!orbit.held && performance.now() - orbit.upAt > 1500) { var od = Math.min(1, (performance.now() - (orbit.lastT || performance.now())) / 1000 * 3); orbit.yaw *= 1 - od; orbit.tilt *= 1 - od; if (Math.abs(orbit.yaw) < .002) orbit.yaw = 0; } orbit.lastT = performance.now();   /* by the clock, not the frame */
      var tx0 = hx, ty0 = hy, oc = Math.cos(orbit.yaw), os = Math.sin(orbit.yaw); hx = tx0 * oc - ty0 * os; hy = tx0 * os + ty0 * oc;
      var cb = 10, tz = taxi.z || 0, trz = tz - TH(taxi.x, taxi.y); for (var cd = 1.5; cd <= 10 && trz < 2.5 && trz > -2.5; cd += .5) { var gx = taxi.x - hx * cd, gy = taxi.y - hy * cd; if (ground(gx, gy) === 0 || ground(gx + hy * 1.2, gy - hx * 1.2) === 0 || ground(gx - hy * 1.2, gy + hx * 1.2) === 0) { cb = Math.max(3, cd - 1.5); break; } }
      camBack += (cb - camBack) * Math.min(1, dt * (cb < camBack ? 12 : 2)); var cpx = taxi.x - hx * camBack, cpz = taxi.y - hy * camBack; if (camSnap) { cam.position.set(cpx, 4.4 + tz, cpz); camSnap = false; } else cam.position.lerp(new THR.Vector3(cpx, 4.4 + tz + (10 - camBack) * .25 + orbit.tilt, cpz), Math.min(1, dt * (orbit.held ? 14 : 6))); cam.lookAt(taxi.x + hx * 6, 1.4 + tz + (taxi.gr || 0) * 6, taxi.y + hy * 6); var gC = TH(cam.position.x, cam.position.z) + 1.2; if (trz > -1.5 && cam.position.y < gC) cam.position.y = gC; if (trz < -3.4) { var cR = Math.min(tz + 4.4, TH(taxi.x, taxi.y) - 1.1, TH(cam.position.x, cam.position.z) - 1.1); if (cam.position.y > cR) cam.position.y = Math.max(tz + 1.6, cR); }   /* (in a tunnel: under its roof) */   /* never into the hillside behind */ hx = tx0; hy = ty0; }
    else { var tz2 = taxi.z || 0; cam.position.set(taxi.x + hx * .2 + hy * .37, 1.25 + tz2, taxi.y + hy * .2 - hx * .37); cam.lookAt(taxi.x + hx * 30 + hy * .37, 1 + tz2 + (taxi.gr || 0) * 30, taxi.y + hy * 30 - hx * .37); }   /* the driver's seat: on the left (Korea drives on the right; the wheel is on the left), looking straight ahead */
    if (NM.camP) { if (camMode === 'chase') { NM.camP.value.copy(cam.position); NM.tgtP.value.set(taxi.x, 1.2 + (taxi.z || 0), taxi.y); } else NM.camP.value.set(0, -999, 0), NM.tgtP.value.set(0, -999, 0); }
    ren.render(scene, cam); var f4 = performance.now();
    PF.prev = [Math.round(f1 - f0), Math.round(f2 - f1), Math.round(f3 - f2), Math.round(f4 - f3), Math.round((window.REGION && REGION.pumpMs) || 0)]; if (window.REGION) REGION.pumpMs = 0; var js = PF.prev[0] + PF.prev[1] + PF.prev[2] + PF.prev[3] + PF.prev[4]; if (js > 20) { (PF.spikes = PF.spikes || []).push([js].concat(PF.prev)); if (PF.spikes.length > 600) PF.spikes.shift(); }
    hudT -= dt; if (hudT <= 0) { hudT = .25; var rd = roadAt(taxi.x, taxi.y); $('spd').textContent = Math.round(Math.abs(taxi.v) * 3.6) + ' km/h'; var rdT = rd && rd.tun ? tunPieceAt(rd, taxi.x, taxi.y) : null, rdB = rd && !(rdT && rdT.tw) ? brRoadAt(rd, taxi.x, taxi.y) : null; $('road').textContent = rdT && rdT.tw ? rdT.tw.nm : rdB ? rdB.bw.nm : rd ? (rd.r.nm || '이름 없는 길') : '도로 밖';   /* in a tunnel or on a bridge: its own name (남산1호터널, 반포대교) */   /* in a tunnel: its own name (남산1호터널) */ var ar = window.REGION && REGION.areaAt ? REGION.areaAt(taxi.x, taxi.y) : null; $('city').textContent = ar && ar.nm ? ' · ' + ar.nm : ''; }
    toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0;
    if (window.REGION && REGION.prefetch && !RR.carried) { pfT -= dt; if (pfT <= 0) { pfT = 2; var mEdge = Math.min(taxi.x, taxi.y, D.w - taxi.x, D.h - taxi.y); if (mEdge < 800) REGION.prefetch(taxi.x, taxi.y, taxi.a); } }   /* near an edge: the next tiles fetched, and the next region made, ahead */
    if (window.REGION && REGION.edgeNear && !RR.carried && !RR.paused && RR.start0 && Math.hypot(taxi.x - RR.start0[0], taxi.y - RR.start0[1]) > 30 && REGION.edgeNear(taxi.x, taxi.y)) { RR.carried = true; REGION.carry(taxi.x, taxi.y, taxi.a, taxi.v, RR.keepState ? RR.keepState() : null); }   /* near the region's edge: on into the next one */
  }
  /* taking over a region made ahead: its cars were put round where the taxi was when it was begun, hundreds of metres
     back, so some stood right where the taxi now is - the old cars vanished and new ones appeared in its way, and it
     hit them. Now the new region's cars near the taxi are sent elsewhere (out of sight), and the old region's cars within
     160 m are carried on: each put on the new region's lane under it, going its way at its speed, if nothing is there */
  function carryCars(OC) { if (RR.mode === 'drive') return;
    var hx = Math.sin(taxi.a), hy = -Math.cos(taxi.a), tb = obb({ x: taxi.x, y: taxi.y, hx: hx, hy: hy }, TL + 3, TW + 1.2);
    cars.forEach(function (c) { if (c.q && (Math.hypot(c.q.x - taxi.x, c.q.y - taxi.y) < 60 || hits(tb, obb(c.q, lenOf(c), c.wd || 1.86)))) spawn(c, true); });
    if (!OC || !OC.cars || !OC.cars.length) return; spawnPool(450);
    var dd = function (c) { return c.q ? Math.hypot(c.q.x - taxi.x, c.q.y - taxi.y) : 1e9; }, pool = cars.slice().sort(function (a, b) { return dd(b) - dd(a); }), moved = 0;
    OC.cars.filter(function (o) { return o.q; }).map(function (o) { return { x: o.q.x - OC.dX, y: o.q.y - OC.dY, hx: o.q.hx, hy: o.q.hy, v: o.v || 0 }; })
      .filter(function (o) { return Math.hypot(o.x - taxi.x, o.y - taxi.y) < 160; }).sort(function (a, b) { return Math.hypot(a.x - taxi.x, a.y - taxi.y) - Math.hypot(b.x - taxi.x, b.y - taxi.y); })
      .forEach(function (o) { var c = pool[0]; if (!c || dd(c) < 160) return; var best = null, bd = 4.5, gx = Math.floor(o.x / 100), gy = Math.floor(o.y / 100);
        for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (spGrid[(gx + i) + ',' + (gy + j)] || []).forEach(function (p) { var d = Math.hypot(p[2] - o.x, p[3] - o.y); if (d >= bd + 3) return; var q0 = posOn(p[0], p[1]); if (q0.hx * o.hx + q0.hy * o.hy < .85) return; var s1 = Math.max(2, Math.min(p[0].len - 2, p[1] + (o.x - q0.x) * q0.hx + (o.y - q0.y) * q0.hy)), q1 = posOn(p[0], s1), d1 = Math.hypot(q1.x - o.x, q1.y - o.y); if (d1 < bd) { bd = d1; best = [p[0], s1, q1]; } });
        if (!best) return; var me = obb(best[2], lenOf(c) + 1, (c.wd || 1.86) + .4); if (hits(tb, me) || cars.some(function (k) { return k !== c && k.q && hits(me, obb(k.q, lenOf(k), k.wd || 1.86)); })) return;
        pool.shift(); enter(c, best[0], best[1]); c.q = best[2]; c.v = Math.min(o.v, 22); c.wait = 0; c.stuck = 0; moved++; });
    RR.carried0 = moved; }
  function start() { attachOrbit();
    /* where the taxi starts: carried over from the last region, at the lane nearest where it was and going its way (the
       speed it had); else on the longest stretch of Sejong-daero (or of the biggest road) in the region */
    var RS = START0, q;
    if (RS && RS.exact) { q = { x: RS.x, y: RS.y, hx: Math.sin(RS.a), hy: -Math.cos(RS.a) }; taxi.v = RS.v || 0; taxi.x = q.x; taxi.y = q.y; taxi.z = RS.z || 0; taxi.a = RS.a; carryCars(RR._oldCars); RR._oldCars = null; }   /* taken over while driving: exactly where it was, and the cars round it carried on */
    else if (RS) { var best = null; lanes.forEach(function (L) { for (var s1 = 0; s1 < L.len; s1 += 2) { var p = posOn(L, s1), d = Math.hypot(p.x - RS.x, p.y - RS.y), al = Math.sin(RS.a) * p.hx - Math.cos(RS.a) * p.hy; if (al < .3) continue; d += (1 - al) * 6; if (!best || d < best.d) best = { d: d, q: p }; } });
      q = best && best.d < 30 ? best.q : null; if (q) { taxi.v = Math.max(0, RS.v || 0); } }
    if (!q) { var big = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2 }, mid = function (sg) { var m = sg.pts[sg.pts.length >> 1]; return Math.hypot(m[0] - D.w / 2, m[1] - D.h / 2); }, s0 = (RS ? null : segs.filter(function (s) { return s.r.nm === '세종대로' && s.len > 60 && mid(s) < D.w * .3; }).sort(function (a, b) { return b.len - a.len; })[0]) || segs.filter(function (s) { return s.len > 40 && s.r.k !== 'service' && lanes.some(function (L) { return L.seg === s; }); }).sort(function (a, b) { return (mid(a) - (big[a.r.k] || 0) * 120) - (mid(b) - (big[b.r.k] || 0) * 120); })[0] || segs[0], L0 = lanes.filter(function (L) { return L.seg === s0; })[0] || lanes[0]; q = L0 ? posOn(L0, L0.len * .3) : { x: D.w / 2, y: D.h / 2, hx: 0, hy: -1, z: 0 }; }   /* (a road with lanes: an airport's apron roads have none) */
    taxi.x = q.x; taxi.y = q.y; if (!(RS && RS.exact)) taxi.z = q.z || 0; taxi.a = Math.atan2(q.hx, -q.hy); RR.start0 = [q.x, q.y]; try { sessionStorage.removeItem('minitaxi.region'); } catch (e) {}   /* a big road near the region's middle, not at its edge */
    if (RS && RS.cam) { cam.position.set(RS.cam[0], RS.cam[1], RS.cam[2]); camSnap = false; } else cam.position.set(taxi.x, 5, taxi.y + 10); requestAnimationFrame(frame); requestAnimationFrame(function () { (window.TM = window.TM || []).push(['first frame', performance.now()]); RR.ready = true; }); }
  RR.setCam = function (m) { if (m === 'chase' && camMode !== 'chase') camSnap = true; camMode = m; if (m !== 'free') RR._camMode = m; };   /* back to the chase view: straight behind the taxi, no glide from the driver's seat */
  var pfT = 0, camSnap = true, camBack = 10, orbit = RR.orbit = RR.orbit || { yaw: 0, tilt: 0, held: false, upAt: 0 };
  function attachOrbit() { attachOnce(ren.domElement); }
  var freeP = null; RR.freeCam = function (pos, look) { freeP = [pos, look]; };   // a fixed camera (for pictures)
  RR._onResize = function () { if (!ren) return; ren.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  /* the cars are put round where the taxi will be (round the middle on a first start; it is placed in start()) */
  if (START0) { taxi.x = START0.x; taxi.y = START0.y; } else { taxi.x = D.w / 2; taxi.y = D.h / 2; }
  (window.TM = window.TM || []).push(['build start', performance.now()]); yield* build(); (window.TM = window.TM || []).push(['build done', performance.now()]);
  /* made in the background: wait to be let in, then take over from the running world - its scene freed, what was set
     on the stand-in put on RR itself, and from here on RR is RR */
  if (bg) { bg.ready = true; while (!bg.go) yield; (window.TM = window.TM || []).push(['swap', performance.now()]);
    if (LIVE._scene) { LIVE._scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); var ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach(function (m) { ['map', 'emissiveMap'].forEach(function (k) { if (m[k]) m[k].dispose(); }); m.dispose(); }); }); }
    var OLDC = LIVE.cars, OLDT = LIVE.taxi; RR._oldCars = OLDC && OLDT && START0 ? { cars: OLDC, dX: OLDT.x - START0.x, dY: OLDT.y - START0.y } : null;   /* the old region's cars, to carry on (start(), carryCars) */
    Object.keys(RR).forEach(function (k) { LIVE[k] = RR[k]; }); RR = LIVE; GEN = RR.gen = (RR.gen || 0) + 1; window.OSMDATA = D; window.SEOULLINES = LINES0; window.SEOULARROWS = ARROWS0; ren.renderLists.dispose(); }
  start();
}
window.realWorld();

/* ---------- controls: a steering wheel (drag round, springs back), pedals by finger height, the keyboard ---------- */
(function () {
  var $ = function (id) { return document.getElementById(id); }, rot = 0, wid = null, wl = 0, keys = {}, pd = { gas: 0, brake: 0 };
  var wEl = $('wheel'), ang = function (e) { var r = wEl.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI; };
  wEl.addEventListener('pointerdown', function (e) { e.preventDefault(); wid = e.pointerId; wl = ang(e); try { wEl.setPointerCapture(wid); } catch (x) {} });
  wEl.addEventListener('pointermove', function (e) { if (e.pointerId !== wid) return; var a = ang(e), d = a - wl; if (d > 180) d -= 360; if (d < -180) d += 360; wl = a; rot = Math.max(-468, Math.min(468, rot + d)); });   /* 1.3 turns each way: 2.6 lock to lock (Sonata DN8) */
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { wEl.addEventListener(ev, function (e) { if (e.pointerId === wid) wid = null; }); });
  ['gas', 'brake'].forEach(function (k) { var el = $(k), id = null, set = function (e) { if (e.pointerId !== id) return; var r = el.getBoundingClientRect(); pd[k] = Math.max(.35, Math.min(1, .35 + .65 * (1 - (e.clientY - r.top) / r.height) / .85)); };
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch (x) {} set(e); }); el.addEventListener('pointermove', set);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { el.addEventListener(ev, function (e) { if (e.pointerId === id) { id = null; pd[k] = 0; } }); }); });
  addEventListener('keydown', function (e) { keys[e.key] = true; }); addEventListener('keyup', function (e) { keys[e.key] = false; });
  var rotA = 0, lastT = 0;
  (function tick(now) { requestAnimationFrame(tick); var t = RR.taxi; if (!t) return; var dt = Math.min(.05, ((now || 0) - (lastT || now || 0)) / 1000); lastT = now || 0;
    if (wid == null && rot) rot -= Math.sign(rot) * Math.min(Math.abs(rot), (300 + Math.abs(t.v) * 25) * dt);   /* let go, the wheel returns (faster the faster the car: the caster's pull) */
    var kb = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0); if (kb) rot = Math.max(-468, Math.min(468, rot + kb * 360 * dt));
    /* the road wheels follow the hand-wheel at most 720 deg/s (a quick driver's hands): a flick of the thumb is not a jerk of the car */
    rotA += Math.max(-720 * dt, Math.min(720 * dt, rot - rotA)); t.steer = rotA / 468;
    RR.wheelDeg = rot; t.gas = keys.ArrowUp ? 1 : pd.gas; t.brake = keys.ArrowDown ? 1 : pd.brake; $('wg').setAttribute('transform', 'rotate(' + rot.toFixed(1) + ')'); })();
  var TODS = [[null, '시간: 지금'], [12 * 60, '시간: 낮'], [19 * 60, '시간: 노을'], [22.5 * 60, '시간: 밤']], todI = 0; $('tod').addEventListener('click', function () { todI = (todI + 1) % TODS.length; var st = RR.sunTimes ? RR.sunTimes() : null; RR.hold = todI === 1 && st ? st.noon : todI === 2 && st ? st.set - 12 : TODS[todI][0]; $('tod').textContent = TODS[todI][1]; });   /* 낮: today's solar noon; 노을: 12 minutes before today's sunset */
  $('wx').addEventListener('click', function () { RR.rainTo = RR.rainTo > .5 ? 0 : 1; $('wx').textContent = RR.rainTo > .5 ? '날씨: 비' : '날씨: 맑음'; });
  var cm = 'chase'; $('cam').addEventListener('click', function () { cm = cm === 'chase' ? 'cab' : 'chase'; RR.setCam(cm); $('cam').textContent = cm === 'chase' ? '운전석' : '뒤에서'; });
})();
