// highway.js — expressways on a second level, over the grid of city streets: curved centre lines, two lanes each way and
// a concrete median, held up on piers 8 m over the ground roads; interchanges whose ramps curve down to the street; the
// cars that run on them; and what the taxi needs to drive up, along and off them.
//   - the ring round Seoul (squeezed: it rides over the trunk roads on the cell borders, its corners swept round) stands for
//     the Capital Region First Ring Expressway; its interchanges carry the names of real ones on that side
//   - Jayu-ro runs west along the Han's north bank and swings north into Ilsan, as the real one does
// Korean expressway practice followed: a yellow line by the median, white dashes between lanes, a white edge line, green
// direction signs before each exit; limits 100 km/h on the ring, 90 km/h on Jayu-ro (posted limits as published).
'use strict';
(function () {
  var Z = 8, W = 1.9, STEP = .25, LIN = .65, LOUT = 1.45, RW = .45;   // deck height (m); half width, lanes (tiles from the centre line)
  function sm(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // ---- centre lines ----
  // a dense polyline -> points every STEP tiles with tangent (tx, ty), right-hand normal (nx, ny) and distance s
  function resample(raw, closed) {
    var pts = [], acc = 0, segs = []; for (var i = 0; i < raw.length - 1 + (closed ? 1 : 0); i++) { var a = raw[i], b = raw[(i + 1) % raw.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 1e-6) segs.push([a, b, l, acc]); acc += l; }
    var L = acc, n = Math.max(2, Math.round(L / STEP)), k = 0;
    for (var j = 0; j <= n - (closed ? 1 : 0); j++) { var s = L * j / n; while (k < segs.length - 1 && segs[k][3] + segs[k][2] < s) k++; var g = segs[k], t = (s - g[3]) / g[2];
      pts.push({ x: lerp(g[0][0], g[1][0], t), y: lerp(g[0][1], g[1][1], t), s: s }); }
    for (j = 0; j < pts.length; j++) { var p0 = pts[Math.max(0, j - 1)], p1 = pts[Math.min(pts.length - 1, j + 1)]; if (closed) { p0 = pts[(j - 1 + pts.length) % pts.length]; p1 = pts[(j + 1) % pts.length]; }
      var tx = p1.x - p0.x, ty = p1.y - p0.y, tl = Math.hypot(tx, ty) || 1; pts[j].tx = tx / tl; pts[j].ty = ty / tl; pts[j].nx = -pts[j].ty; pts[j].ny = pts[j].tx; }
    return { pts: pts, len: L, closed: !!closed };
  }
  // a rectangle of straights with its corners swept round on arcs of radius R (clockwise on the map: east along the top)
  function roundRect(c, R) {
    var raw = []; for (var i = 0; i < c.length; i++) { var P = c[i], A = c[(i - 1 + c.length) % c.length], B = c[(i + 1) % c.length];
      var di = [P[0] - A[0], P[1] - A[1]], dl = Math.hypot(di[0], di[1]); di = [di[0] / dl, di[1] / dl]; var dout = [B[0] - P[0], B[1] - P[1]], ol = Math.hypot(dout[0], dout[1]); dout = [dout[0] / ol, dout[1] / ol];
      var T1 = [P[0] - di[0] * R, P[1] - di[1] * R], O = [T1[0] + dout[0] * R, T1[1] + dout[1] * R], a0 = Math.atan2(T1[1] - O[1], T1[0] - O[0]), cr = di[0] * dout[1] - di[1] * dout[0];
      for (var k = 0; k <= 24; k++) { var a = a0 + cr * (Math.PI / 2) * k / 24; raw.push([O[0] + Math.cos(a) * R, O[1] + Math.sin(a) * R]); } }
    return raw;
  }
  function catmull(c) {   // a smooth curve through the control points
    var raw = []; for (var i = 0; i < c.length - 1; i++) { var p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)];
      for (var k = 0; k < 20; k++) { var t = k / 20, t2 = t * t, t3 = t2 * t, f = function (a, b, cc, d) { return .5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3); };
        raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); } }
    raw.push(c[c.length - 1]); return raw;
  }
  function reversed(base) { var pts = base.pts.slice().reverse().map(function (p) { return { x: p.x, y: p.y, z: p.z, s: base.len - p.s, tx: -p.tx, ty: -p.ty, nx: -p.nx, ny: -p.ny }; }); return { pts: pts, len: base.len, closed: base.closed }; }
  // a lane: the centre line moved sideways (to the right of travel) by off tiles, at the base's heights
  function lane(base, off) { var pts = base.pts.map(function (p) { return { x: p.x + p.nx * off, y: p.y + p.ny * off, z: p.z, s: p.s, tx: p.tx, ty: p.ty }; }); return { pts: pts, len: base.len, closed: base.closed }; }
  // a ramp along a straight: centre c, travel a, right normal n; u from u0 to u1; offF(u) sideways, zF(u) height
  function ramp(c, a, n, u0, u1, offF, zF) { var raw = [], zs = []; for (var u = u0; u <= u1 + 1e-6; u += .1) { var o = offF(u); raw.push([c[0] + a[0] * u + n[0] * o, c[1] + a[1] * u + n[1] * o]); zs.push([u, zF(u)]); }
    var r = resample(raw, false); r.pts.forEach(function (p) { var u = u0 + (u1 - u0) * p.s / r.len; p.z = zF(u); }); return r; }

  var HW = MT.hw = { Z: Z, W: W, strips: [], paths: [], entries: {}, ics: [], cars: [] };
  var DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  function dirIndex(a) { for (var k = 0; k < 4; k++) if (Math.abs(DIRS[k][0] - a[0]) < .01 && Math.abs(DIRS[k][1] - a[1]) < .01) return k; return 0; }
  function nearestS(path, x, y) { var best = 0, bd = 1e9; path.pts.forEach(function (p) { var d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < bd) { bd = d; best = p.s; } }); return best; }

  /* the layout, once the city's ground is laid: returns the roads to build on the ground for Jayu-ro's two ends */
  HW.layout = function (TN) {
    HW.strips = []; HW.paths = []; HW.entries = {}; HW.ics = [];
    var A0 = TN, A1 = TN * 2;
    // ---- the ring ----
    var base = resample(roundRect([[A0, A0], [A1, A0], [A1, A1], [A0, A1]], 24), true); base.pts.forEach(function (p) { p.z = Z; });
    var ringStrip = { name: '수도권제1순환고속도로', pts: base.pts, len: base.len, closed: true, W: W, median: true, limit: 5.6 }; HW.strips.push(ringStrip);
    var rb = reversed(base), P = { Ain: lane(base, LIN), Aout: lane(base, LOUT), Bin: lane(rb, LIN), Bout: lane(rb, LOUT) };
    Object.keys(P).forEach(function (k) { P[k].id = k; P[k].main = true; P[k].max = 5.2; HW.paths.push(P[k]); });
    P.Aout.lane = 'out'; P.Bout.lane = 'out'; P.Ain.lane = 'in'; P.Bin.lane = 'in';
    // ---- its interchanges, one on each side, between the ground junctions ----
    [['의정부', [376, A0], [1, 0]], ['구리', [A1, 312], [0, 1]], ['판교', [376, A1], [-1, 0]], ['김포', [A0, 312], [0, -1]]].forEach(function (q) {
      var ic = { name: q[0], c: q[1], ramps: [] }; HW.ics.push(ic);
      [[q[2], 'A'], [[-q[2][0], -q[2][1]], 'B']].forEach(function (sd) {
        var a = sd[0], n = [-a[1], a[0]], c = q[1], main = sd[1] === 'A' ? P.Aout : P.Bout;
        var offOff = function (u) { return u < -17 ? lerp(LOUT, 2.5, sm((u + 22) / 5)) : u < 0 ? 2.5 : lerp(2.5, 1.5, sm(u / 4)); }, zOff = function (u) { return u < -17 ? Z : u < 0 ? Z * (1 - sm((u + 17) / 17)) : 0; };
        var offOn = function (u) { return u < 10 ? lerp(1.5, 2.5, sm((u - 6) / 4)) : u < 27 ? 2.5 : lerp(2.5, LOUT, sm((u - 27) / 5)); }, zOn = function (u) { return u < 10 ? 0 : u < 27 ? Z * sm((u - 10) / 17) : Z; };
        var off = ramp(c, a, n, -22, 4, offOff, zOff), on = ramp(c, a, n, 6, 32, offOn, zOn);
        off.id = ic.name + sd[1] + 'off'; on.id = ic.name + sd[1] + 'on'; off.max = on.max = 3.4; HW.paths.push(off, on);
        var dA = c[0] + a[0] * -22 + n[0] * LOUT, dB = c[1] + a[1] * -22 + n[1] * LOUT; off.from = main; off.fromS = nearestS(main, dA, dB);
        var mA = c[0] + a[0] * 32 + n[0] * LOUT, mB = c[1] + a[1] * 32 + n[1] * LOUT; on.to = main; on.toS = nearestS(main, mA, mB);
        var d = dirIndex(a), ex = c[0] + a[0] * 4 + n[0] * 1.5, ey = c[1] + a[1] * 4 + n[1] * 1.5; off.exit = { x: ex, y: ey, d: d };
        var gx = Math.floor(c[0] + a[0] * 6 + n[0] * 1.5), gy = Math.floor(c[1] + a[1] * 6 + n[1] * 1.5); HW.entries[gx + ',' + gy + ',' + d] = { path: on, p: .3 };
        (main.exits = main.exits || []).push(off);
        // the taxi's surfaces: the off ramp down to the footway beside the street, the on ramp up from it
        var so = ramp(c, a, n, -22, 0, offOff, zOff), sn = ramp(c, a, n, 8, 32, offOn, zOn);
        HW.strips.push({ name: ic.name + ' IC', kind: 'off', pts: so.pts, len: so.len, W: RW, main: ringStrip, side: sd[1], limit: 3.6 }, { name: ic.name + ' IC', kind: 'on', pts: sn.pts, len: sn.len, W: RW, main: ringStrip, side: sd[1], limit: 3.6 });
        ic.ramps.push({ a: a, n: n, side: sd[1] });
      });
    });
    // ---- Jayu-ro: from the street on the Han's north bank, west and round into Ilsan ----
    var jb = resample(catmull([[232, 384], [226, 384], [200, 384], [176, 380], [160, 366], [153, 346], [152, 322], [152, 296]]), false);
    jb.pts.forEach(function (p) { p.z = Z * sm(p.s / 18) * sm((jb.len - p.s) / 18); });
    HW.strips.push({ name: '자유로', pts: jb.pts, len: jb.len, W: W, median: true, limit: 5 });
    var JA = lane(jb, 1.5), JB = lane(reversed(jb), 1.5); JA.id = 'JA'; JB.id = 'JB'; JA.max = JB.max = 4.8; JA.main = JB.main = true; HW.paths.push(JA, JB);
    JA.exit = { x: 153.5, y: 296, d: 0 }; JB.exit = { x: 232, y: 385.5, d: 1 };
    [[232, 382], [232, 383]].forEach(function (t) { HW.entries[t[0] + ',' + t[1] + ',3'] = { path: JA, p: 1 }; });
    [[150, 296], [151, 296]].forEach(function (t) { HW.entries[t[0] + ',' + t[1] + ',2'] = { path: JB, p: 1 }; });
    // a spatial index of every surface point, for the taxi
    HW.grid = {}; HW.strips.forEach(function (st, si) { st.id = si; st.pts.forEach(function (p, i) { var k = Math.floor(p.x) + ',' + Math.floor(p.y); (HW.grid[k] = HW.grid[k] || []).push([si, i]); }); });
    return [['h', 384, 229, 259], ['v', 152, 255, 299]];   // the ground streets Jayu-ro comes down onto
  };
  // the tiles under the decks (for clearing buildings and woods)
  HW.footprint = function (N) { var set = new Set(); HW.strips.forEach(function (st) { st.pts.forEach(function (p, i) { if (i % 2) return; for (var e = -st.W - .6; e <= st.W + .6; e += .5) { var x = Math.floor(p.x + p.nx * e), y = Math.floor(p.y + p.ny * e); if (x >= 0 && y >= 0 && x < N && y < N) set.add(y * N + x); } }); }); return set; };

  // ---- where a point stands on a surface: the nearest sample (searched near a guess) and the sideways offset ----
  function project(st, x, y, guess) {
    var n = st.pts.length, best = -1, bd = 1e9, i;
    if (guess != null) { for (var k = -40; k <= 40; k++) { i = guess + k; if (st.closed) i = (i + n) % n; else if (i < 0 || i >= n) continue; var p = st.pts[i], d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < bd) { bd = d; best = i; } } }
    if (best < 0 || bd > 4) { bd = 1e9; for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) (HW.grid[(Math.floor(x) + dx) + ',' + (Math.floor(y) + dy)] || []).forEach(function (q) { if (q[0] !== st.id) return; var p = st.pts[q[1]], d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < bd) { bd = d; best = q[1]; } }); }
    if (best < 0) return null; var p0 = st.pts[best], ex = x - p0.x, ey = y - p0.y, along = ex * p0.tx + ey * p0.ty, e = ex * p0.nx + ey * p0.ny;
    var j = best + (along > 0 ? 1 : -1); if (st.closed) j = (j + n) % n; var p1 = st.pts[j], t = p1 ? Math.min(1, Math.abs(along) / STEP) : 0;
    return { i: best, e: e, along: along, z: p1 ? lerp(p0.z, p1.z, t) : p0.z, p: p0, end: !st.closed && ((best === 0 && along < 0) || (best === n - 1 && along > 0)) };
  }
  HW.project = project;
  function sideRange(st, side) { return !st.median ? [-st.W, st.W] : side === 'A' ? [.2, st.W] : [-st.W, -.2]; }

  /* the taxi: p.hw is the surface it is on (null on the ground), p.hside 'A' or 'B', p.hi the last sample, p.z its height.
     Called with the move it wants to make; returns the position it gets, and whether it hit a barrier. */
  HW.drive = function (p, nx, ny) {
    var st = p.hw;
    if (!st) {   // on the ground: drive onto a surface where one starts at street level, heading its way
      var hit = null; (function () { for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) (HW.grid[(Math.floor(nx) + dx) + ',' + (Math.floor(ny) + dy)] || []).forEach(function (q) { if (hit) return; var s2 = HW.strips[q[0]], pr = project(s2, nx, ny, q[1]); if (!pr || pr.z > .7 || pr.end) return;
        var hd = Math.sin(p.a) * pr.p.tx - Math.cos(p.a) * pr.p.ty, side = !s2.median ? 'A' : pr.e > 0 ? 'A' : 'B', fw = side === 'A' ? 1 : -1, r = sideRange(s2, side);
        if (s2.kind === 'off' || hd * fw < .5 || pr.e < r[0] || pr.e > r[1]) return; if (!s2.closed && ((side === 'A' && pr.i > 16) || (side === 'B' && pr.i < s2.pts.length - 17))) return; hit = [s2, side, pr]; }); })();
      if (hit) { p.hw = hit[0]; p.hside = hit[1]; p.hi = hit[2].i; p.z = hit[2].z; }
      return { x: nx, y: ny, hit: false };
    }
    var pr = project(st, nx, ny, p.hi); if (!pr) { p.hw = null; p.z = 0; return { x: nx, y: ny, hit: false }; }
    if (pr.end && pr.z < .7) { p.hw = null; p.z = 0; return { x: nx, y: ny, hit: false }; }   // off the end, down on the street
    // the last part of an on ramp runs alongside the main road: once inside its lanes, the taxi is on it
    if (st.kind === 'on' && pr.i > st.pts.length * .7) { var mr = st.main, pm = project(mr, nx, ny, p.mainHint), rm = sideRange(mr, st.side);
      if (pm) { p.mainHint = pm.i; if (pm.e >= rm[0] && pm.e <= rm[1] && Math.abs(pm.z - pr.z) < 1.2) { p.hw = mr; p.hside = st.side; p.hi = pm.i; p.z = pm.z; return { x: nx, y: ny, hit: false }; } } }
    var r = sideRange(st, p.hside), x = nx, y = ny, hitW = false;
    if (pr.e < r[0] || pr.e > r[1]) {
      // past the edge: onto a ramp leaving here, or back onto the main road where an on ramp joins it; else the barrier
      var sw = null; (HW.grid[Math.floor(nx) + ',' + Math.floor(ny)] || []).concat(HW.grid[Math.floor(nx + .5) + ',' + Math.floor(ny)] || [], HW.grid[Math.floor(nx) + ',' + Math.floor(ny + .5)] || []).forEach(function (q) {
        if (sw || q[0] === st.id) return; var s2 = HW.strips[q[0]], ok = st.closed ? s2.main === st && s2.kind === 'off' && s2.side === p.hside : st.kind === 'on' && s2 === st.main; if (!ok) return;
        var p2 = project(s2, nx, ny, q[1]), side2 = s2.median ? st.side : 'A', r2 = sideRange(s2, side2); if (p2 && p2.e >= r2[0] && p2.e <= r2[1] && Math.abs(p2.z - pr.z) < 1.2) sw = [s2, side2, p2]; });
      if (sw) { p.hw = sw[0]; p.hside = sw[1]; p.hi = sw[2].i; p.z = sw[2].z; return { x: nx, y: ny, hit: false }; }
      var ce = Math.max(r[0], Math.min(r[1], pr.e)), de = ce - pr.e; x = nx + pr.p.nx * de; y = ny + pr.p.ny * de; hitW = true;
    }
    p.hi = pr.i; p.z = pr.z; return { x: x, y: y, hit: hitW };
  };

  // ---- cars on the expressways: each on a path at distance s; they follow, take exits, merge, come down to the street ----
  function posOf(path, s) { var n = path.pts.length, f = s / path.len * (path.closed ? n : n - 1), i = Math.floor(f), t = f - i, a, b;
    if (path.closed) { i = ((i % n) + n) % n; a = path.pts[i]; b = path.pts[(i + 1) % n]; } else { i = Math.max(0, Math.min(n - 2, i)); a = path.pts[i]; b = path.pts[i + 1]; t = Math.max(0, Math.min(1, f - i)); }
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), tx: a.tx, ty: a.ty }; }
  HW.posOf = posOf;
  function place(n) { var q = posOf(n.hw, n.s); n.x = q.x; n.y = q.y; n.z = q.z; n.ra = Math.atan2(q.tx, -q.ty); n.tx = q.tx; n.ty = q.ty; }
  HW.adopt = function (n, path, s) { n.hw = path; n.s = s || 0; n.exitAt = null; n.max = Math.max(n.max || 3, path.max || 4); place(n); HW.cars.push(n); };
  function gap(a, b) { if (a.hw !== b.hw) return 1e9; var d = b.s - a.s; if (a.hw.closed) d = ((d % a.hw.len) + a.hw.len) % a.hw.len; return d > 0 ? d : 1e9; }
  HW.step = function (dt, G, mk) {
    var out = [], p = G.car, cars = HW.cars;
    cars.forEach(function (n) {
      var ahead = 99; cars.forEach(function (o) { if (o !== n) { var g = gap(n, o); if (g < ahead + (n.len + o.len) / 2) ahead = Math.min(ahead, g - (n.len + o.len) / 2); } });
      if (p.hw && Math.abs(p.z - n.z) < 2.2) { var ex = p.x - n.x, ey = p.y - n.y, al = ex * n.tx + ey * n.ty, lat = Math.abs(ex * n.ty - ey * n.tx); if (al > 0 && al < 4 && lat < .6) ahead = Math.min(ahead, al - (n.len + .98) / 2 - .25); }
      // an on ramp's end: give way to the lane it joins
      if (n.hw.to && n.hw.len - n.s < 5) { var ts = n.hw.toS, blocked = cars.some(function (o) { if (o.hw !== n.hw.to) return false; var d = ts - o.s; if (o.hw.closed) d = ((d + o.hw.len / 2) % o.hw.len + o.hw.len) % o.hw.len - o.hw.len / 2; return d > -2.5 && d < 4.5; }); if (blocked) ahead = Math.min(ahead, n.hw.len - n.s - .6); }
      var want = ahead < .3 ? 0 : Math.min(n.max, ahead * 1.4); n.v += Math.max(-7 * dt, Math.min(2 * dt, want - n.v)); if (n.v < 0) n.v = 0;
      var s0 = n.s; n.s += n.v * dt;
      if (n.hw.exits && n.exitAt == null) { n.hw.exits.forEach(function (x) { var d = x.fromS - s0; if (n.hw.closed) d = ((d % n.hw.len) + n.hw.len) % n.hw.len; if (d > 6 && d < 12 && Math.random() < .3) n.exitAt = x; }); }
      if (n.exitAt) { var xs = n.exitAt.fromS, crossed = n.hw.closed ? (((xs - s0) % n.hw.len + n.hw.len) % n.hw.len) <= n.s - s0 : s0 <= xs && n.s >= xs; if (crossed) { var nx2 = n.exitAt; n.exitAt = null; n.hw = nx2; n.s = 0; } }
      if (n.hw.closed) n.s = ((n.s % n.hw.len) + n.hw.len) % n.hw.len;
      else if (n.s >= n.hw.len) { if (n.hw.to) { var to = n.hw.to; n.s = n.hw.toS + (n.s - n.hw.len); n.hw = to; } else if (n.hw.exit) { var e = n.hw.exit; n.x = e.d % 2 ? e.x : Math.floor(e.x) + .5; n.y = e.d % 2 ? Math.floor(e.y) + .5 : e.y; n.d = e.d; n.ra = e.d * Math.PI / 2; n.z = 0; n.hw = null; n.turn = null; n.cmt = null; n.turned = false; n.wasJ = false; n.wait = 0; out.push(n); return; } }
      place(n);
      if (Math.hypot(n.x - p.x, n.y - p.y) > 130) n.gone = true;
    });
    HW.cars = cars.filter(function (n) { return n.hw && !n.gone; });
    // keep some traffic on the expressway near the taxi
    if (HW.cars.length < 16 && mk) for (var t = 0; t < 2; t++) { var mains = HW.paths.filter(function (q) { return q.main; }), path = mains[(Math.random() * mains.length) | 0], s = Math.random() * path.len, q = posOf(path, s), dd = Math.hypot(q.x - p.x, q.y - p.y);
      if (dd < 25 || dd > 80 || q.z < Z - .5) continue; if (HW.cars.some(function (o) { return o.hw === path && Math.abs(o.s - s) < 3; })) continue; var n2 = mk(); n2.v = path.max * .8; HW.adopt(n2, path, s); }
    return out;
  };
})();
