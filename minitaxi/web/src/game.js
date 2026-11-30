// game.js — the city in motion: your taxi, traffic that keeps to its lanes and stops at red lights, people on the footways,
// fares hailing at the kerb, the meter (Seoul's mid-size taxi fare), fuel, the clock and the night surcharge.
'use strict';
(function () {
  var TS = MT.TS, T = MT.T, N = MT.N, PAL = MT.PAL;
  var G = MT.G = { money: 0, trips: 0, fuel: 1, clock: 7 * 60, km: 0, msgs: [] };
  var C = null, scr = null, sx = 0, W = 0, H = 0, SC = 2, cam = { x: 0, y: 0 }, bldIdx = null, sprites = {}, lastT = 0, running = false, acc = 0;
  var input = MT.input = { steer: 0, gas: 0, brake: 0 };

  // ---- the meter: Seoul mid-size taxi, from 1 February 2023 (seoul.go.kr): 4,800 won for the first 1.6 km, then 100 won per
  // 131 m, or per 30 s while slower than 15 km/h; night surcharge 20 % (22-23 h, 02-04 h) and 40 % (23-02 h); paid to the
  // nearest 100 won. The city is drawn smaller than it would be (a block here is ~80 m, in Seoul ~250 m), so distances on the
  // meter count SCALE times what is driven, and the meter clock runs at the same rate.
  var FARE = { base: 4800, baseM: 1600, stepM: 131, stepS: 30, step: 100, slowKmh: 15 }, SCALE = 3, TILE_M = 5;
  function surcharge(min) { var h = (min / 60) % 24; return h >= 23 || h < 2 ? .4 : h >= 22 || (h >= 2 && h < 4) ? .2 : 0; }

  var at = function (x, y) { return C.at(Math.floor(x), Math.floor(y)); };
  var drivable = function (c) { return c === T.ROAD || c === T.BRIDGE || c === T.LOT || c === T.WALK || c === T.PATH || c === T.GRASS || c === T.FIELD; };
  function blocked(x, y) { var c = at(x, y); return c < 0 || !drivable(c); }

  MT.start = function (save) {
    C = MT.city || (MT.city = MT.makeCity(7)); MT.makeTiles(); indexBuildings(); makeSprites();
    var p = G.car = { x: C.garage.x, y: C.garage.y, a: 0, v: 0, ra: 0, occ: null, hp: 1 };
    if (save) { G.money = save.money || 0; G.trips = save.trips || 0; G.fuel = save.fuel == null ? 1 : save.fuel; G.clock = save.clock || 7 * 60; G.km = save.km || 0; }
    G.npcs = []; G.peds = []; G.fares = []; G.drop = null; G.route = null; G.routeT = 0;
    for (var i = 0; i < 70; i++) spawnNpc(true); for (i = 0; i < 50; i++) spawnPed(true);
    resize(); running = true; lastT = performance.now(); requestAnimationFrame(frame);
    toast('차고지에서 출발합니다. 손 흔드는 손님(노란 표시)에게 다가가 멈추세요.', 5);
  };
  MT.stop = function () { running = false; };
  MT.save = function () { return { money: G.money, trips: G.trips, fuel: G.fuel, clock: G.clock, km: G.km, v: 1 }; };

  function indexBuildings() { bldIdx = {}; C.blds.forEach(function (b) { if (b.kind === 'none') return; for (var cy = Math.floor((b.y - 9) / 16); cy <= Math.floor((b.y + b.d) / 16); cy++) for (var cx = Math.floor(b.x / 16); cx <= Math.floor((b.x + b.w) / 16); cx++) { var k = cx + ',' + cy; (bldIdx[k] = bldIdx[k] || []).push(b); } }); }
  function makeSprites() {
    if (sprites.taxi) return;
    sprites.taxi = MT.carSprites('taxi', '#e8913a');
    sprites.npc = ['#e9e9e6', '#1f2226', '#a9adb2', '#7b8087', '#2f5f9e', '#9e2f2f', '#e9e9e6', '#c9ccd0'].map(function (c) { return MT.carSprites('car', c); });
    sprites.bus = [MT.carSprites('bus', '#3b9b48'), MT.carSprites('bus', '#2f6fc0')]; sprites.truck = MT.carSprites('truck', '#2f5fae'); sprites.otaxi = MT.carSprites('taxi', '#d9dde0');
    sprites.ped = [['#d84a3a', '#2a1d14', '#2f3a52'], ['#2f7fd0', '#141414', '#3a3a3a'], ['#f2f2ee', '#3b2a1c', '#4a5a6a'], ['#e8a630', '#141414', '#2f3a52'], ['#6aa36f', '#5a3a22', '#26292e'], ['#8a4cc2', '#141414', '#d9d4c7'], ['#222428', '#7a5a3a', '#26292e']].map(function (q) { return MT.personSprites(q[0], q[1], q[2]); });
    sprites.props = {};
  }

  // ---- traffic: cars move from tile centre to tile centre along their lane; dir 0 N, 1 E, 2 S, 3 W ----
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  function laneDir(x, y) { var i = y * N + x, h = C.hdir[i], v = C.vdir[i], o = []; if (h > 0) o.push(1); if (h < 0) o.push(3); if (v < 0) o.push(0); if (v > 0) o.push(2); return o; }
  function okIn(x, y, d) { if (x < 0 || y < 0 || x >= N || y >= N) return false; var o = laneDir(x, y); return o.indexOf(d) >= 0 || (o.length && C.mark[y * N + x]); }
  function spawnNpc(any) {
    var p = G.car, tries = 0;
    while (tries++ < 200) {
      var a = Math.random() * 6.283, r = any ? 6 + Math.random() * 34 : 26 + Math.random() * 10, x = Math.floor(p.x + Math.cos(a) * r), y = Math.floor(p.y + Math.sin(a) * r);
      if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue; var o = laneDir(x, y); if (o.length !== 1) continue;
      if (G.npcs.some(function (n) { return Math.abs(n.x - x - .5) < 2 && Math.abs(n.y - y - .5) < 2; })) continue;
      var roll = Math.random(), isArt = C.hdir[y * N + x] ? Math.abs(C.hdir[y * N + x]) : 1, kind = roll < .06 ? 'bus' : roll < .14 ? 'truck' : roll < .3 ? 'otaxi' : 'car';
      var sp = kind === 'bus' ? sprites.bus[Math.random() < .5 ? 0 : 1] : kind === 'truck' ? sprites.truck : kind === 'otaxi' ? sprites.otaxi : sprites.npc[(Math.random() * sprites.npc.length) | 0];
      G.npcs.push({ x: x + .5, y: y + .5, d: o[0], v: 0, max: 2.2 + Math.random() * .8, sp: sp, ra: o[0] * Math.PI / 2, turn: null, len: sp.len / TS, wait: 0 }); return;
    }
  }
  function light(x, y) { for (var i = 0; i < C.lights.length; i++) { var L = C.lights[i]; if (Math.abs(x - L.x) <= L.r && Math.abs(y - L.y) <= L.r) return L; } return null; }
  function lightGreen(axisH) { var t = (G.clock * 2) % 48; /* a cycle of 48 game-minutes: about 2.4 real minutes */ var hG = t < 21, vG = t >= 24 && t < 45; return axisH ? hG : vG; }
  function updNpc(n, dt) {
    var cx = Math.floor(n.x), cy = Math.floor(n.y), ahead = 99, i, o;
    // anything in front of it, in its lane, within 1.6 tiles: other cars, the taxi, a person crossing
    var fx = DX[n.d], fy = DY[n.d];
    for (i = 0; i < G.npcs.length; i++) { o = G.npcs[i]; if (o === n) continue; var ax = o.x - n.x, ay = o.y - n.y, along = ax * fx + ay * fy, side = Math.abs(ax * fy - ay * fx); if (along > 0 && along < ahead && side < .6) ahead = along - (o.len + n.len) / 2; }
    var p = G.car, px = p.x - n.x, py = p.y - n.y, pal = px * fx + py * fy; if (pal > 0 && Math.abs(px * fy - py * fx) < .7) ahead = Math.min(ahead, pal - n.len / 2 - .6);
    // the stop line: about to drive into a junction with a red light for this axis
    var nx = cx + fx, ny = cy + fy, entering = !C.mark[cy * N + cx] && C.mark[ny * N + nx];
    if (entering && light(nx, ny) && !lightGreen(n.d % 2 === 1)) { var toEdge = n.d === 1 ? nx - n.x : n.d === 3 ? n.x - (nx + 1) : n.d === 2 ? ny - n.y : n.y - (ny + 1); ahead = Math.min(ahead, toEdge - n.len / 2 - .1); }
    var want = ahead < .3 ? 0 : Math.min(n.max, ahead * 1.6);
    n.v += MT.clamp(want - n.v, -6 * dt, 2.2 * dt); if (n.v < 0) n.v = 0;
    if (n.v < .05 && ahead < .5) { n.wait += dt; if (n.wait > 12) { n.dead = true; } } else n.wait = 0;   /* jammed for good (two cars nose to nose in a junction): it leaves */
    // move; at each tile centre decide where to go next
    var step = n.v * dt, before = n.d % 2 ? n.x : n.y, ctr = (n.d % 2 ? cx : cy) + .5, sgn = n.d === 1 || n.d === 2 ? 1 : -1;
    n.x += fx * step; n.y += fy * step; var after = n.d % 2 ? n.x : n.y;
    if ((before - ctr) * sgn < 0 && (after - ctr) * sgn >= 0) {   // crossed the centre of tile (cx, cy)
      var nd = n.d, inJ = C.mark[cy * N + cx], here = laneDir(cx, cy);
      if (inJ && n.turn == null) n.turn = Math.random() < .55 ? 0 : Math.random() < .6 ? 1 : -1;   // straight, right, left
      if (inJ && n.turn === 1 && here.indexOf((n.d + 1) % 4) >= 0) nd = (n.d + 1) % 4;
      if (inJ && n.turn === -1 && here.indexOf((n.d + 3) % 4) >= 0 && laneDir(cx + DX[(n.d + 3) % 4], cy + DY[(n.d + 3) % 4]).indexOf((n.d + 3) % 4) >= 0 && !okIn(cx + fx, cy + fy, n.d)) nd = (n.d + 3) % 4;
      if (nd === n.d && !okIn(cx + fx, cy + fy, n.d)) {   // the lane ends: turn the way the next road flows, or any way this tile allows
        var nxt = laneDir(cx + fx, cy + fy).filter(function (q) { return q !== (n.d + 2) % 4; }), alt = here.filter(function (q) { return q !== n.d && q !== (n.d + 2) % 4; });
        if (nxt.length) nd = nxt[0]; else if (alt.length) nd = alt[0]; else n.dead = true;
      }
      if (nd !== n.d) { n.x = cx + .5; n.y = cy + .5; n.d = nd; }
      if (!inJ) n.turn = null;
    }
    var ta = n.d * Math.PI / 2, da = ((ta - n.ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI; n.ra += da * Math.min(1, dt * 9);
    if (Math.hypot(n.x - p.x, n.y - p.y) > 44) n.dead = true;
  }
  function spawnPed(any) {
    var p = G.car; for (var tries = 0; tries < 100; tries++) { var a = Math.random() * 6.283, r = any ? 4 + Math.random() * 30 : 24 + Math.random() * 8, x = Math.floor(p.x + Math.cos(a) * r), y = Math.floor(p.y + Math.sin(a) * r), c = C.at(x, y); if (c !== T.WALK && c !== T.PATH) continue;
      G.peds.push({ x: x + Math.random(), y: y + Math.random(), d: (Math.random() * 4) | 0, sp: sprites.ped[(Math.random() * sprites.ped.length) | 0], t: Math.random() * 9, v: .5 + Math.random() * .4 }); return; }
  }
  function updPed(q, dt) {
    q.t += dt; var nx = q.x + DX[q.d] * q.v * dt, ny = q.y + DY[q.d] * q.v * dt, c = at(nx + DX[q.d] * .3, ny + DY[q.d] * .3);
    if (c === T.WALK || c === T.PATH) { q.x = nx; q.y = ny; } else q.d = (q.d + (Math.random() < .5 ? 1 : 3)) % 4;
    if (Math.random() < dt * .08) q.d = (q.d + (Math.random() < .5 ? 1 : 3)) % 4;
    if (Math.hypot(q.x - G.car.x, q.y - G.car.y) > 40) q.dead = true;
  }

  // ---- fares ----
  function curbNear(x, y, rMax) {   // the nearest footway tile that touches a road, around (x, y)
    for (var r = 0; r <= rMax; r++) for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; var X = Math.floor(x) + dx, Y = Math.floor(y) + dy;
      if (C.at(X, Y) !== T.WALK) continue; for (var k = 0; k < 4; k++) { var c = C.at(X + DX[k], Y + DY[k]); if (c === T.ROAD || c === T.BRIDGE) return { x: X + .5, y: Y + .5, rx: X + DX[k] + .5, ry: Y + DY[k] + .5 }; } }
    return null;
  }
  function spawnFare() {
    var p = G.car; for (var tries = 0; tries < 60; tries++) {
      var a = Math.random() * 6.283, r = 10 + Math.random() * 30, k = curbNear(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 3); if (!k) continue;
      if (G.fares.some(function (f) { return Math.hypot(f.x - k.x, f.y - k.y) < 8; })) continue;
      var dests = C.places.filter(function (pl) { var d = Math.hypot(pl.x - k.x, pl.y - k.y); return d > 35 && d < 170; }); if (!dests.length) continue;
      var dst = dests[(Math.random() * dests.length) | 0], dk = curbNear(dst.x, dst.y + .5, 14); if (!dk) continue;
      G.fares.push({ x: k.x, y: k.y, sp: sprites.ped[(Math.random() * sprites.ped.length) | 0], dest: dst, dk: dk, t: 0, life: 150 }); return;
    }
  }

  // ---- route: breadth-first search over road tiles, the taxi's tile to the destination's ----
  function route(fx, fy, tx, ty) {
    var start = Math.floor(fy) * N + Math.floor(fx), goal = Math.floor(ty) * N + Math.floor(tx), prev = new Int32Array(N * N).fill(-1), q = new Int32Array(N * N), h = 0, tl = 0;
    var sx0 = Math.floor(fx), sy0 = Math.floor(fy), ok = function (i) { var c = C.t[i]; if (c === T.ROAD || c === T.BRIDGE || c === T.LOT) return true; return (c === T.WALK || c === T.GRASS || c === T.PATH) && Math.abs(i % N - sx0) + Math.abs(((i / N) | 0) - sy0) <= 3; };   /* off the road (a kerb, a lot): the first few steps may cross the footway */
    q[tl++] = start; prev[start] = start; var best = start, bd = 1e9;
    while (h < tl) { var i = q[h++]; if (i === goal) { best = i; break; } var x = i % N, y = (i / N) | 0, dd = Math.abs(x - tx) + Math.abs(y - ty); if (dd < bd) { bd = dd; best = i; }
      for (var k = 0; k < 4; k++) { var X = x + DX[k], Y = y + DY[k]; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; var j = Y * N + X; if (prev[j] < 0 && (ok(j) || j === goal)) { prev[j] = i; q[tl++] = j; } } }
    var path = []; for (var c = best, n = 0; c !== start && n < 4000; c = prev[c], n++) path.push(c); path.push(start); return path.reverse();
  }

  // ---- the taxi ----
  var MAXV = 4.4, ACC = 2.6, BRK = 7, DRAG = .25;   /* 4.4 tiles/s = 22 m/s, about 80 km/h */
  function updCar(dt) {
    var p = G.car, c = at(p.x, p.y), rough = c === T.GRASS || c === T.FIELD || c === T.PATH, walk = c === T.WALK, max = rough ? 1.4 : walk ? 2.2 : MAXV;
    if (G.fuel <= 0) input.gas = 0;
    if (input.gas) p.v += ACC * input.gas * dt * (p.v < 0 ? 3 : 1);
    if (input.brake) { if (p.v > .05) p.v -= BRK * dt; else p.v = Math.max(-1.5, p.v - 1.8 * dt); }
    if (!input.gas && !input.brake) p.v -= p.v * DRAG * dt + Math.sign(p.v) * Math.min(Math.abs(p.v), .6 * dt);
    if (p.v > max) p.v -= Math.min(p.v - max, 5 * dt);
    var turn = input.steer * 2.3 * MT.clamp(p.v / 1.2, -1, 1); p.a += turn * dt;
    var dx = Math.sin(p.a) * p.v * dt, dy = -Math.cos(p.a) * p.v * dt, hit = false;
    var corners = function (x, y) { var s = Math.sin(p.a), co = Math.cos(p.a), out = []; [[-.26, -.52], [.26, -.52], [-.26, .52], [.26, .52]].forEach(function (q) { out.push([x + q[0] * co - q[1] * s, y + q[0] * s + q[1] * co]); }); return out; };
    var nx = p.x + dx, ny = p.y + dy; if (corners(nx, ny).some(function (q) { return blocked(q[0], q[1]); })) { hit = true; if (!corners(nx, p.y).some(function (q) { return blocked(q[0], q[1]); })) ny = p.y; else if (!corners(p.x, ny).some(function (q) { return blocked(q[0], q[1]); })) nx = p.x; else { nx = p.x; ny = p.y; } }
    for (var i = 0; i < G.npcs.length; i++) { var n = G.npcs[i], ex = nx - n.x, ey = ny - n.y, d = Math.hypot(ex, ey), rr = .45 + n.len * .4; if (d < rr && d > 1e-4) { nx = n.x + ex / d * rr; ny = n.y + ey / d * rr; hit = true; } }
    if (hit && Math.abs(p.v) > 1.6) { p.hp = Math.max(0, p.hp - Math.abs(p.v) * .01); bump = .25; toastOnce('쿵! 조심히 운전하세요.', 1.5); }
    if (hit) p.v *= .5;
    var moved = Math.hypot(nx - p.x, ny - p.y); p.x = nx; p.y = ny; G.fuel = Math.max(0, G.fuel - moved * .00012); G.km += moved * TILE_M / 1000;
    var da = ((p.a - p.ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI; p.ra += da;
    return moved;
  }
  var bump = 0;

  // ---- one step of the world ----
  function step(dt) {
    G.clock += dt * 20 / 60;   /* 1 real second = 20 game seconds: a day is 72 real minutes */
    var p = G.car, moved = updCar(dt), i;
    G.npcs.forEach(function (n) { updNpc(n, dt); }); G.npcs = G.npcs.filter(function (n) { return !n.dead; }); while (G.npcs.length < 70) spawnNpc(false);
    G.peds.forEach(function (q) { updPed(q, dt); }); G.peds = G.peds.filter(function (q) { return !q.dead; }); while (G.peds.length < 50) spawnPed(false);
    // fares wait a couple of minutes, then give up
    G.fares.forEach(function (f) { f.t += dt; f.life -= dt; }); G.fares = G.fares.filter(function (f) { return f.life > 0 && Math.hypot(f.x - p.x, f.y - p.y) < 60; });
    if (!p.occ && G.fares.length < 5 && Math.random() < dt * .5) spawnFare();
    var spd = Math.abs(p.v);
    if (!p.occ) {
      var near = null; G.fares.forEach(function (f) { if (Math.hypot(f.x - p.x, f.y - p.y) < 1.9) near = f; });
      if (near && spd < .35) { near.board = (near.board || 0) + dt; if (near.board > .8) board(near); } else if (near) toastOnce('천천히 멈추면 손님이 탑니다', 1.2);
    } else {
      var o = p.occ, m = moved * TILE_M * SCALE, kmh = spd * TILE_M * 3.6;
      o.dist += m; o.secs += dt * SCALE; if (kmh < FARE.slowKmh) o.slow += dt * SCALE;
      var over = Math.max(0, o.dist - FARE.baseM), steps = Math.floor(over / FARE.stepM) + Math.floor(o.slow / FARE.stepS);
      o.fare = (FARE.base + steps * FARE.step) * (1 + o.sur);
      if (Math.hypot(o.dk.x - p.x, o.dk.y - p.y) < 2.4 && spd < .35) { o.stop = (o.stop || 0) + dt; if (o.stop > .8) dropOff(); }
      G.routeT -= dt; if (G.routeT <= 0) { G.route = route(p.x, p.y, o.dk.rx, o.dk.ry); G.routeT = 1.5; }
    }
    if (C.at(Math.floor(p.x), Math.floor(p.y)) === T.LOT && nearPlace('lpg', 6) && spd < .3 && G.fuel < .98) refuel();
    bump = Math.max(0, bump - dt);
  }
  function nearPlace(kind, r) { return C.places.some(function (pl) { return pl.kind === kind && Math.hypot(pl.x - G.car.x, pl.y - G.car.y) < r; }); }
  function board(f) {
    var p = G.car; G.fares.splice(G.fares.indexOf(f), 1);
    p.occ = { dest: f.dest, dk: f.dk, dist: 0, secs: 0, slow: 0, fare: FARE.base, sur: surcharge(G.clock), sp: f.sp, start: G.clock };
    G.route = route(p.x, p.y, f.dk.rx, f.dk.ry); G.routeT = 1.5;
    toast('손님 탑승 · "' + f.dest.name + '까지 가 주세요"' + (p.occ.sur ? ' · 심야 할증 ' + Math.round(p.occ.sur * 100) + '%' : ''), 3.5); MT.sound && MT.sound('door');
  }
  function dropOff() {
    var p = G.car, o = p.occ, fare = Math.round(o.fare / 100) * 100; G.money += fare; G.trips++; p.occ = null; G.route = null;
    G.peds.push({ x: o.dk.x, y: o.dk.y, d: (Math.random() * 4) | 0, sp: o.sp, t: 0, v: .6 });
    toast('도착 · ' + MT.won(fare) + ' 받았습니다 (' + (o.dist / 1000).toFixed(1) + ' km)', 3); MT.sound && MT.sound('coin');
  }
  function refuel() { var need = 1 - G.fuel, cost = Math.round(need * 60 * 1100 / 10) * 10; if (G.money < cost) { toastOnce('충전할 돈이 모자랍니다', 2); return; } G.money -= cost; G.fuel = 1; toast('LPG 충전 · ' + MT.won(cost), 2.5); }

  // ---- messages ----
  var toastT = 0, toastLast = '';
  function toast(t, s) { MT.ui && MT.ui.toast(t, s); toastLast = t; toastT = s; }
  function toastOnce(t, s) { if (toastLast === t && toastT > 0) return; toast(t, s); }
  MT.toast = toast;

  // ---- drawing ----
  function resize() {
    scr = document.getElementById('scr'); var cw = innerWidth, ch = innerHeight; SC = Math.max(2, Math.round(Math.min(ch / 200, cw / 340)));
    W = Math.ceil(cw / SC); H = Math.ceil(ch / SC); scr.width = W; scr.height = H; scr.style.width = cw + 'px'; scr.style.height = ch + 'px'; sx = scr.getContext('2d'); sx.imageSmoothingEnabled = false;
  }
  MT.resize = function () { if (scr) resize(); };
  function tileImg(x, y) {
    var c = C.t[y * N + x], h = (x * 7 + y * 13) & 3;
    switch (c) { case T.GRASS: return MT.tiles.grass[h]; case T.FOREST: return MT.tiles.forest[h]; case T.ROAD: return MT.tiles.road[h]; case T.WALK: return MT.tiles.walk[(x + y) & 1]; case T.LOT: return MT.tiles.lot[h & 1];
      case T.PATH: return MT.tiles.path[h & 1]; case T.FIELD: return MT.tiles.field[h & 1]; case T.BANK: return MT.tiles.bank; case T.BRIDGE: return MT.tiles.bridge; case T.WATER: return MT.tiles.water[(h + Math.floor(performance.now() / 600)) & 3]; case T.BLD: return MT.tiles.lot[0]; }
    return MT.tiles.grass[0];
  }
  function markings(x, y, X, Y) {   // lane lines, the yellow centre line, crosswalks and kerbs, drawn over the ground tile
    var i = y * N + x, c = C.t[i], hd = C.hdir[i], vd = C.vdir[i], j = C.mark[i];
    if (c === T.ROAD || c === T.BRIDGE) {
      if (!j) {
        if (hd) { var below = C.hdir[i + N], above = C.hdir[i - N];
          if (hd < 0 && below > 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X, Y + 14, 16, 1); sx.fillRect(X, Y + 16 - 0, 16, 0); }
          if (hd > 0 && above < 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X, Y + 1, 16, 1); }
          if (below === hd && !C.mark[i + N] && (x & 1)) { sx.fillStyle = PAL.white; sx.fillRect(X + 2, Y + 15, 10, 1); }
          var nearJ = C.mark[i + 1] || C.mark[i - 1] || C.mark[i + 2] || C.mark[i - 2];
          if (nearJ && (C.mark[i + 1] || C.mark[i - 1])) { sx.fillStyle = PAL.white; for (var k = 1; k < 16; k += 4) sx.fillRect(X + 1, Y + k, 14, 2); }
        }
        if (vd) { var right = C.vdir[i + 1], left = C.vdir[i - 1];
          if (vd > 0 && right < 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X + 14, Y, 1, 16); }
          if (vd < 0 && left > 0) { sx.fillStyle = PAL.yellow; sx.fillRect(X + 1, Y, 1, 16); }
          if (right === vd && !C.mark[i + 1] && (y & 1)) { sx.fillStyle = PAL.white; sx.fillRect(X + 15, Y + 2, 1, 10); }
          if (C.mark[i + N] || C.mark[i - N]) { sx.fillStyle = PAL.white; for (k = 1; k < 16; k += 4) sx.fillRect(X + k, Y + 1, 2, 14); }
        }
      }
      if (c === T.BRIDGE) { var up = C.t[i - N], dn = C.t[i + N], lf = C.t[i - 1], rt = C.t[i + 1]; sx.fillStyle = '#9aa0a6'; if (up !== T.BRIDGE && up !== T.ROAD) sx.fillRect(X, Y, 16, 2); if (dn !== T.BRIDGE && dn !== T.ROAD) sx.fillRect(X, Y + 14, 16, 2); if (lf === T.WATER) sx.fillRect(X, Y, 2, 16); if (rt === T.WATER) sx.fillRect(X + 14, Y, 2, 16); }
    } else if (c === T.WALK) {
      sx.fillStyle = PAL.curb; var r = function (q) { return q === T.ROAD || q === T.BRIDGE; };
      if (r(C.t[i - N])) sx.fillRect(X, Y, 16, 2); if (r(C.t[i + N])) sx.fillRect(X, Y + 14, 16, 2); if (r(C.t[i - 1])) sx.fillRect(X, Y, 2, 16); if (r(C.t[i + 1])) sx.fillRect(X + 14, Y, 2, 16);
    } else if (c === T.LOT && ((x + y) % 3 === 0) && C.zone[i] === 7) { sx.fillStyle = '#e9e9e4'; sx.fillRect(X + 1, Y + 2, 1, 12); }
  }
  function night() { var h = (G.clock / 60) % 24; return h < 5 ? 1 : h < 6.5 ? 1 - (h - 5) / 1.5 : h < 18.5 ? 0 : h < 20 ? (h - 18.5) / 1.5 : 1; }
  function bldSprite(b, lit) { var k = lit ? 'n' : 'd'; b.spr = b.spr || {}; if (!b.spr[k]) b.spr[k] = MT.buildingSprite(b, lit); return b.spr[k]; }
  function propSprite(p) { if (!p.spr) p.spr = MT.propSprite(p); return p.spr; }

  function draw() {
    var p = G.car, nt = night();
    // camera: a little ahead of the car
    var lx = Math.sin(p.a) * p.v * .9, ly = -Math.cos(p.a) * p.v * .9; cam.x += (p.x + lx - cam.x) * .1; cam.y += (p.y + ly - cam.y) * .1;
    var ox = Math.round(cam.x * TS - W / 2 + (bump ? (Math.random() - .5) * 3 : 0)), oy = Math.round(cam.y * TS - H / 2 + (bump ? (Math.random() - .5) * 3 : 0));
    var x0 = Math.max(0, Math.floor(ox / TS)), y0 = Math.max(0, Math.floor(oy / TS)), x1 = Math.min(N - 1, Math.floor((ox + W) / TS)), y1 = Math.min(N - 1, Math.floor((oy + H + 140) / TS)), x, y;
    sx.fillStyle = '#2f5a2c'; sx.fillRect(0, 0, W, H);
    for (y = y0; y <= Math.min(y1, Math.floor((oy + H) / TS)); y++) for (x = x0; x <= x1; x++) { var X = x * TS - ox, Y = y * TS - oy; sx.drawImage(tileImg(x, y), X, Y); markings(x, y, X, Y); }
    // the route, faint arrows on the road
    if (G.route) { sx.fillStyle = 'rgba(255,214,90,.55)'; for (var r = 2; r < G.route.length; r += 3) { var ri = G.route[r], rx = (ri % N) * TS - ox + 7, ry = ((ri / N) | 0) * TS - oy + 7; if (rx > -4 && ry > -4 && rx < W && ry < H) sx.fillRect(rx, ry, 2, 2); } }
    // everything that stands up, sorted by its foot
    var list = [], seen = {};
    for (var cy = Math.floor(y0 / 16) - 1; cy <= Math.floor(y1 / 16) + 1; cy++) for (var cx = Math.floor(x0 / 16) - 1; cx <= Math.floor(x1 / 16) + 1; cx++) (bldIdx[cx + ',' + cy] || []).forEach(function (b) { if (seen[b.seed]) return; seen[b.seed] = 1; list.push({ y: b.y + b.d, b: b }); });
    C.props.forEach(function (q) { if (q.x > x0 - 2 && q.x < x1 + 2 && q.y > y0 - 2 && q.y < y1 + 2) list.push({ y: q.y, q: q }); });
    G.npcs.forEach(function (n) { list.push({ y: n.y + .3, n: n }); }); G.peds.forEach(function (q) { list.push({ y: q.y, ped: q }); }); G.fares.forEach(function (f) { list.push({ y: f.y, fare: f }); });
    list.push({ y: p.y + .3, me: true }); list.sort(function (a, b) { return a.y - b.y; });
    var pX = p.x * TS - ox, pY = p.y * TS - oy;
    list.forEach(function (e) {
      if (e.b) { var b = e.b, img = bldSprite(b, nt > .5), bx = b.x * TS - ox, by = b.y * TS - b.h - oy; if (bx > W || by > H || bx + img.width < 0 || by + img.height < 0) return;
        var behind = pX > bx && pX < bx + img.width && pY > by && pY < (b.y + b.d) * TS - oy && p.y < b.y + b.d; if (behind) sx.globalAlpha = .45; sx.drawImage(img, bx, by); sx.globalAlpha = 1; }
      else if (e.q) { var q = e.q, im = propSprite(q); if (im) sx.drawImage(im, Math.round(q.x * TS - ox - im.width / 2), Math.round(q.y * TS - oy - im.height + 2)); }
      else if (e.n) drawCar(e.n.sp, e.n.ra, e.n.x * TS - ox, e.n.y * TS - oy);
      else if (e.ped) { var pd = e.ped, fr = pd.sp[Math.floor(pd.t * 4) & 1]; sx.drawImage(fr, Math.round(pd.x * TS - ox - 3), Math.round(pd.y * TS - oy - 11)); }
      else if (e.fare) { var f = e.fare, fx2 = Math.round(f.x * TS - ox), fy2 = Math.round(f.y * TS - oy); sx.drawImage(f.sp[Math.floor(f.t * 3) % 2 ? 2 : 0], fx2 - 3, fy2 - 11); sx.fillStyle = '#ffd23a'; var bob = Math.round(Math.sin(f.t * 5)); sx.fillRect(fx2 - 3, fy2 - 21 + bob, 7, 7); sx.fillStyle = '#3a2a0a'; sx.fillRect(fx2, fy2 - 20 + bob, 1, 3); sx.fillRect(fx2, fy2 - 16 + bob, 1, 1); }
      else if (e.me) drawCar(sprites.taxi, p.ra, pX, pY);
    });
    // traffic lights: a small head at each corner of an avenue junction, coloured by phase
    C.lights.forEach(function (L) { var X = (L.x - 5) * TS - ox, Y = (L.y - 5) * TS - oy; if (X < -40 || Y < -40 || X > W + 40 || Y > H + 40) return; var hG = lightGreen(true), vG = lightGreen(false);
      [[-5, -5], [4, -5], [-5, 4], [4, 4]].forEach(function (o, k) { var lx2 = (L.x + o[0] + .5) * TS - ox, ly2 = (L.y + o[1] + .5) * TS - oy; sx.fillStyle = '#2b2f33'; sx.fillRect(lx2 - 1, ly2 - 16, 2, 16); sx.fillStyle = '#16191c'; sx.fillRect(lx2 - 3, ly2 - 20, 7, 5); sx.fillStyle = (k % 2 ? vG : hG) ? '#3cd070' : '#e8423a'; sx.fillRect(lx2 - 2, ly2 - 19, 3, 3); }); });
    // night: darken, then light the lamps, the windows already lit, and the headlights
    if (nt > 0) {
      sx.fillStyle = 'rgba(12,18,48,' + (nt * .55).toFixed(3) + ')'; sx.fillRect(0, 0, W, H);
      sx.globalCompositeOperation = 'lighter';
      C.props.forEach(function (q) { if (q.k !== 'lamp' || q.x < x0 - 2 || q.x > x1 + 2 || q.y < y0 - 2 || q.y > y1 + 2) return; var X = q.x * TS - ox + 3, Y = q.y * TS - oy - 20; var g = sx.createRadialGradient(X, Y + 18, 0, X, Y + 18, 26); g.addColorStop(0, 'rgba(255,220,140,' + (.35 * nt) + ')'); g.addColorStop(1, 'rgba(255,220,140,0)'); sx.fillStyle = g; sx.fillRect(X - 26, Y - 8, 52, 52); });
      var hx = pX + Math.sin(p.ra) * 22, hy = pY - Math.cos(p.ra) * 22, hg = sx.createRadialGradient(hx, hy, 0, hx, hy, 22); hg.addColorStop(0, 'rgba(255,240,190,' + (.4 * nt) + ')'); hg.addColorStop(1, 'rgba(255,240,190,0)'); sx.fillStyle = hg; sx.fillRect(hx - 22, hy - 22, 44, 44);
      sx.globalCompositeOperation = 'source-over';
    }
    // where to go: an arrow at the screen edge toward the fare or the destination
    var tgt = p.occ ? p.occ.dk : nearestFare(); if (tgt) { var tx = tgt.x * TS - ox, ty = tgt.y * TS - oy;
      if (tx < 8 || ty < 8 || tx > W - 8 || ty > H - 8) { var ang = Math.atan2(ty - H / 2, tx - W / 2), ex = W / 2 + Math.cos(ang) * (W / 2 - 14), ey = H / 2 + Math.sin(ang) * (H / 2 - 14); ex = MT.clamp(ex, 10, W - 10); ey = MT.clamp(ey, 10, H - 10); arrow(ex, ey, ang, p.occ ? '#ff5a4a' : '#ffd23a'); }
      else if (p.occ) { sx.fillStyle = '#ff5a4a'; var bb = Math.round(Math.sin(performance.now() / 150) * 2); sx.fillRect(tx - 1, ty - 26 + bb, 3, 8); sx.fillRect(tx - 3, ty - 18 + bb, 7, 2); sx.fillRect(tx - 1, ty - 16 + bb, 3, 2); } }
  }
  function nearestFare() { var p = G.car, b = null, bd = 1e9; G.fares.forEach(function (f) { var d = Math.hypot(f.x - p.x, f.y - p.y); if (d < bd) { bd = d; b = f; } }); return b; }
  function arrow(x, y, a, col) { sx.save(); sx.translate(Math.round(x), Math.round(y)); sx.rotate(a); sx.fillStyle = '#1b1d21'; sx.beginPath(); sx.moveTo(8, 0); sx.lineTo(-6, -6); sx.lineTo(-3, 0); sx.lineTo(-6, 6); sx.closePath(); sx.fill(); sx.fillStyle = col; sx.beginPath(); sx.moveTo(6, 0); sx.lineTo(-4, -4); sx.lineTo(-2, 0); sx.lineTo(-4, 4); sx.closePath(); sx.fill(); sx.restore(); }
  function drawCar(sp, a, X, Y) {
    var d = Math.round(((a / (Math.PI * 2)) % 1 + 1) % 1 * MT.DIRS) % MT.DIRS, img = sp.img[d];
    sx.fillStyle = 'rgba(0,0,0,.25)'; sx.beginPath(); sx.ellipse(Math.round(X) + 1, Math.round(Y) + 2, sp.wid * .6 + Math.abs(Math.sin(a)) * sp.len * .25, sp.wid * .45 + Math.abs(Math.cos(a)) * sp.len * .25, 0, 0, 6.3); sx.fill();
    sx.drawImage(img, Math.round(X - sp.S / 2), Math.round(Y - sp.S / 2 - sp.H + 2));
  }

  // ---- the loop ----
  function frame(now) {
    if (!running) return; var dt = Math.min(.05, (now - lastT) / 1000); lastT = now; if (!MT.paused) { acc += dt; while (acc > 1 / 60) { step(1 / 60); acc -= 1 / 60; } }
    draw(); MT.ui && MT.ui.hud(G, C); requestAnimationFrame(frame);
  }
  MT.sim = function (sec) { for (var i = 0; i < sec * 60; i++) step(1 / 60); };   // tests: run the world without drawing
  MT.drawOnce = function () { draw(); };
  MT.route = route; MT.fare = FARE; MT.surcharge = surcharge;
})();
