// The real-roads mode's check list: everything that has gone wrong before, counted, so a change is judged by numbers
// and not by eye. Needs the built assets served on 127.0.0.1:8766 (python3 -m http.server 8766 in src/main/assets).
//
//   node minitaxi/web/tools/realcheck.js [out-dir] [sim-seconds]
//
// Prints one JSON report; with out-dir also saves a top-down plan and a 3D view of 12 fixed signal junctions there.
const { chromium } = require('playwright');
const OUT = process.argv[2], SIM = +(process.argv[3] || 600);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const pg = await b.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 }), errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.goto('http://127.0.0.1:8766/index.html'); await pg.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await pg.reload(); await pg.waitForFunction(() => window.RR && RR.ready && RR.biz, null, { timeout: 300000 }); await pg.evaluate(() => RR.biz.play());
  const geo = await pg.evaluate(() => {
    const D = window.OSMDATA, R = {};
    const cv = document.createElement('canvas'); cv.width = D.w; cv.height = D.h; const x = cv.getContext('2d'); x.fillStyle = '#000';
    D.blds.forEach(b => { if (b.k === 'roof' && !(b.h > 9)) return; x.beginPath(); b.p.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath(); x.fill(); });
    const bd = x.getImageData(0, 0, D.w, D.h).data, isB = (X, Y) => { X = Math.floor(X); Y = Math.floor(Y); return X >= 0 && Y >= 0 && X < D.w && Y < D.h && bd[(Y * D.w + X) * 4 + 3] > 128; };
    const dl = (X, Y, pts) => { let m = 1e9; for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], dx = q[0] - p[0], dy = q[1] - p[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((X - p[0]) * dx + (Y - p[1]) * dy) / l2)); m = Math.min(m, Math.hypot(p[0] + dx * t - X, p[1] + dy * t - Y)); } return m; };
    const where = {}, note = (k, p) => { const w = where[k] = where[k] || []; if (w.length < 8 && !w.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 30)) w.push(p.map(Math.round)); };
    // 1. road and junction paving inside buildings (samples of about 2 m x 1 m)
    let road = 0, roadIn = 0, mainIn = 0;
    RR.segs.forEach(s => { const pts = s.pts; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], c = pts[i], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (!L) continue; const hx = (c[0] - a[0]) / L, hy = (c[1] - a[1]) / L;
      for (let d = 0; d < L; d += 2) for (let e = -s.w / 2 + .3; e <= s.w / 2 - .3; e += 1) { const X = a[0] + hx * d - hy * e, Y = a[1] + hy * d + hx * e; road++; if (isB(X, Y) && !(RR.hSeg && RR.hSeg(s, X, Y) > 3)) {   /* (a raised road passes over buildings) */ roadIn++; if (!/service|residential|living|unclassified/.test(s.r.k)) { mainIn++; note('mainRoadInBuilding', [X, Y]); } } } } });
    R.roadInBuilding = roadIn; R.mainRoadInBuilding = mainIn; R.roadSamples = road;
    let jIn = 0; RR.junctions.forEach(J => { if (!J.hull || J.hull.length < 3 || J.ribs) return; const inP = (X, Y) => { let o = false; for (let i = 0, j = J.hull.length - 1; i < J.hull.length; j = i++) { const a = J.hull[i], c = J.hull[j]; if ((a[1] > Y) !== (c[1] > Y) && X < (c[0] - a[0]) * (Y - a[1]) / (c[1] - a[1]) + a[0]) o = !o; } return o; };
      const xs = J.hull.map(p => p[0]), ys = J.hull.map(p => p[1]); for (let X = Math.min(...xs); X < Math.max(...xs); X++) for (let Y = Math.min(...ys); Y < Math.max(...ys); Y++) if (inP(X, Y) && isB(X, Y)) { jIn++; note('junctionInBuilding', [X, Y]); } });
    R.junctionInBuilding = jIn;
    // 2. lanes of two different roads closer than a car's width, away from junctions (cars on them cannot see each other)
    let touch = 0; const seen = new Set();
    RR.lanes.forEach(a => { for (let k = 2; k < a.pts.length - 2; k += 2) { const p = a.pts[k]; RR.lanes.forEach(o => { if (o.seg === a.seg || o.kind !== 'lane') return; const key = Math.min(a.seg.id, o.seg.id) + '-' + Math.max(a.seg.id, o.seg.id); if (seen.has(key)) return;
      if (Math.abs(o.pts[0][0] - p[0]) > 400 || Math.abs(o.pts[0][1] - p[1]) > 400) return; if (dl(p[0], p[1], o.pts) < 2.2 && !(RR.hSeg && Math.abs(RR.pathZ(a, a.cum[k]) - RR.hSeg(o.seg, p[0], p[1])) > 3)) { seen.add(key);   /* (one over the other: not touching) */ touch++; note('lanesTouching', p); } }); } });
    R.roadPairsWithTouchingLanes = touch;
    // 3. lane rules: links a lane's arrows do not allow, OSM turn bans not kept
    let bad = 0; RR.lanes.forEach(L => L.links.forEach(k => { const key = k.turn === 2 ? 'U' : k.turn === 1 ? 'R' : k.turn === -1 ? 'L' : 'S'; if (L.allow && !L.allow[key] && L.n > 1) { bad++; note('linkAgainstArrows', L.pts[L.pts.length - 1]); } }));
    R.linksAgainstArrows = bad; let rv = 0; (D.restr || []).forEach(r => RR.links.forEach(k => { if (k.from.seg.r.id === r.f && k.to.seg.r.id === r.to && /^no_/.test(r.t) && k.J.nodes.indexOf(r.v) >= 0) rv++; })); R.turnBansBroken = rv;
    // 4. arrows: how many of Seoul's are drawn in a lane, and lanes left without a way out
    R.arrowsTotal = RR.arrows.length; R.arrowsInLane = RR.arrows.filter(a => a.L).length; R.deadEndLanes = RR.lanes.filter(L => !L.links.length && !L.B.dead && L.B.out.length).length;
    R.where = where; return R; });
  // 5. a long run: cars' bodies overlapping (boxes, not centres), cars taken off after 90 s stuck, speed
  const sim = await pg.evaluate(SIM => { RR.paused = true; const cars = RR.cars, seen = new Set(), where = [];
    const hit = (a, c, la, lc, wa, wc) => { la /= 2; lc /= 2; wa /= 2; wc /= 2; const ax = [[a.hx, a.hy], [-a.hy, a.hx], [c.hx, c.hy], [-c.hy, c.hx]], dx = c.x - a.x, dy = c.y - a.y;
      for (const A of ax) { const ra = la * Math.abs(a.hx * A[0] + a.hy * A[1]) + wa * Math.abs(-a.hy * A[0] + a.hx * A[1]), rc = lc * Math.abs(c.hx * A[0] + c.hy * A[1]) + wc * Math.abs(-c.hy * A[0] + c.hx * A[1]); if (Math.abs(dx * A[0] + dy * A[1]) > ra + rc) return false; } return true; };
    let vs = 0, vn = 0, j0 = RR.jams || 0, moves = 0; const prev = new Map(), kinds = {};
    for (let f = 0; f < 60 * SIM; f++) { RR.step(1 / 60); if (f % 6) continue;
      cars.forEach(c => { if (prev.get(c) !== c.p && c.p.kind === 'link') moves++; prev.set(c, c.p); vs += c.v; vn++; });
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { const A = cars[i], C = cars[j], a = A.q, c = C.q; if (!a || !c) continue; const dx = a.x - c.x, dy = a.y - c.y; if (dx * dx + dy * dy > 150 || Math.abs((a.z || 0) - (c.z || 0)) > 3) continue;
        if (!hit(a, c, A.len || 4.9, C.len || 4.9, A.wd || 1.86, C.wd || 1.86)) continue;   // the models' own sizes, nothing taken off const k = A.id + '-' + C.id; if (seen.has(k)) continue; seen.add(k);
        const kind = A.p === C.p ? 'samePiece' : A.p.kind === 'link' && C.p.kind === 'link' ? 'twoMoves' : A.p.kind === 'lane' && C.p.kind === 'lane' ? (A.p.seg === C.p.seg ? 'sameRoad' : 'twoRoads') : 'laneAndMove'; kinds[kind] = (kinds[kind] || 0) + 1; if (where.length < 8) where.push([kind, Math.round(a.x), Math.round(a.y)]); } }
    return { simSeconds: SIM, cars: cars.length, bodyOverlaps: seen.size, overlapKinds: kinds, overlapWhere: where, stuckRemoved: (RR.jams || 0) - j0, junctionMoves: moves, avgKmh: +(vs / vn * 3.6).toFixed(1), stillOver20s: cars.filter(c => (c.wait || 0) > 20).length }; }, SIM);
  const rep = Object.assign({}, geo, sim, { pageErrors: errs });
  if (OUT) { require('fs').mkdirSync(OUT, { recursive: true });
    const pts = await pg.evaluate(() => { const J = RR.junctions.filter(j => j.sig).sort((a, b) => a.c[1] - b.c[1] || a.c[0] - b.c[0]); const out = []; for (let i = 0; i < 12; i++) out.push(J[Math.floor(i * (J.length - 1) / 11)].c.map(Math.round)); return out; });
    await pg.evaluate(() => { document.querySelectorAll('.chip,.btn,#wheel,.pedal').forEach(e => e.style.display = 'none'); RR.setCam('free'); });
    for (let i = 0; i < pts.length; i++) { const [x, y] = pts[i]; await pg.evaluate(([x, y]) => RR.freeCam([x, 75, y + 70], [x, 0, y]), [x, y]); await pg.waitForTimeout(800); await pg.screenshot({ path: OUT + '/j' + String(i).padStart(2, '0') + '_' + x + '_' + y + '.png' }); }
    rep.shots = pts; }
  console.log(JSON.stringify(rep, null, 1)); await b.close();
})();
