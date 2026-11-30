// game.js — the city in motion: your taxi, traffic that keeps to its lanes and stops at red lights, people on the footways,
// fares hailing at the kerb, the meter (Seoul's mid-size taxi fare), fuel, the clock and the night surcharge.
'use strict';
(function () {
  var TS = MT.TS, T = MT.T, N = MT.N, PAL = MT.PAL;
  var G = MT.G = { money: 0, trips: 0, fuel: 1, clock: 7 * 60, km: 0, msgs: [] };
  var C = null, sprites = {}, lastT = 0, running = false, acc = 0;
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
    C = MT.prepare(); makeSprites();
    var p = G.car = { x: C.garage.x, y: C.garage.y, a: 0, v: 0, ra: 0, occ: null, hp: 1 };
    if (save) { G.money = save.money || 0; G.trips = save.trips || 0; G.fuel = save.fuel == null ? 1 : save.fuel; G.clock = save.clock || 7 * 60; G.km = save.km || 0; }
    G.npcs = []; G.peds = []; G.fares = []; G.drop = null; G.route = null; G.routeT = 0;
    for (var i = 0; i < 70; i++) spawnNpc(true); for (i = 0; i < PEDS; i++) spawnPed(true);
    running = true; lastT = performance.now(); requestAnimationFrame(frame);
    toast('차고지에서 출발합니다. 손 흔드는 손님(노란 표시)에게 다가가 멈추세요.', 5);
  };
  MT.stop = function () { running = false; };
  MT.save = function () { return { money: G.money, trips: G.trips, fuel: G.fuel, clock: G.clock, km: G.km, v: 1 }; };

  // the city and its 3D view are made once, for the title screen and the game alike
  MT.prepare = function () { if (!MT.city) { MT.city = MT.makeCity(7); MT.makeTiles(); MT.view.init(MT.city, document.getElementById('scr')); } return MT.city; };
  var NPC_COL = ['#e9e9e6', '#1f2226', '#a9adb2', '#7b8087', '#2f5f9e', '#9e2f2f', '#e9e9e6', '#c9ccd0'];
  function makeSprites() {
    if (sprites.ped) return;
    sprites.ped = MT.people();   /* sprites.js: twelve kinds of people, four frames each */
    sprites.props = {};
  }

  // ---- traffic: cars move from tile centre to tile centre along their lane; dir 0 N, 1 E, 2 S, 3 W ----
  var DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  function laneDir(x, y) { var i = y * N + x, h = C.hdir[i], v = C.vdir[i], o = []; if (h > 0) o.push(1); if (h < 0) o.push(3); if (v < 0) o.push(0); if (v > 0) o.push(2); return o; }
  function okIn(x, y, d) { if (x < 0 || y < 0 || x >= N || y >= N) return false; var o = laneDir(x, y); return o.indexOf(d) >= 0 || (o.length && C.mark[y * N + x]); }
  function spawnNpc(any) {
    var p = G.car, tries = 0;
    while (tries++ < 200) {
      var a = Math.random() * 6.283, r = any ? 5 + Math.random() * 25 : 20 + Math.random() * 8, x = Math.floor(p.x + Math.cos(a) * r), y = Math.floor(p.y + Math.sin(a) * r);
      if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue; var o = laneDir(x, y); if (o.length !== 1) continue;
      if (G.npcs.some(function (n) { return Math.abs(n.x - x - .5) < 2 && Math.abs(n.y - y - .5) < 2; })) continue;
      var roll = Math.random(), kind = roll < .06 ? 'bus' : roll < .14 ? 'truck' : roll < .3 ? 'taxi' : 'car';   /* city buses (green and blue), small blue trucks, other taxis */
      var col = kind === 'bus' ? (Math.random() < .5 ? '#3b9b48' : '#2f6fc0') : kind === 'truck' ? '#2f5fae' : kind === 'taxi' ? '#d9dde0' : NPC_COL[(Math.random() * NPC_COL.length) | 0];
      G.npcs.push({ x: x + .5, y: y + .5, d: o[0], v: 0, max: 2.2 + Math.random() * .8, kind: kind, col: col, ra: o[0] * Math.PI / 2, turn: null, len: MT.view.carLen(kind) / TILE_M, wait: 0 }); return;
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
    if (Math.hypot(n.x - p.x, n.y - p.y) > 32) n.dead = true;
  }
  var PEDS = 90;
  function spawnPed(any) {
    var p = G.car; for (var tries = 0; tries < 100; tries++) { var a = Math.random() * 6.283, r = any ? 3 + Math.random() * 15 : 13 + Math.random() * 5, x = Math.floor(p.x + Math.cos(a) * r), y = Math.floor(p.y + Math.sin(a) * r), c = C.at(x, y); if (c !== T.WALK && c !== T.PATH) continue;
      var z = C.zone[y * N + x]; if ((z === 6 || z === 7 || z === 1) && Math.random() < .5) continue;   /* busier by shops, offices and stations than in housing */
      G.peds.push({ x: x + Math.random(), y: y + Math.random(), d: (Math.random() * 4) | 0, sp: sprites.ped[(Math.random() * sprites.ped.length) | 0], t: Math.random() * 9, v: Math.random() < .3 ? 0 : .5 + Math.random() * .4 }); return; }   /* some stand about: waiting, talking, on the phone */
  }
  function updPed(q, dt) {
    q.t += dt; var nx = q.x + DX[q.d] * q.v * dt, ny = q.y + DY[q.d] * q.v * dt, c = at(nx + DX[q.d] * .3, ny + DY[q.d] * .3);
    if (c === T.WALK || c === T.PATH) { q.x = nx; q.y = ny; } else q.d = (q.d + (Math.random() < .5 ? 1 : 3)) % 4;
    if (Math.random() < dt * .08) q.d = (q.d + (Math.random() < .5 ? 1 : 3)) % 4;
    if (Math.hypot(q.x - G.car.x, q.y - G.car.y) > 20) q.dead = true;   /* people live within ~100 m of the taxi: the pavements around it stay busy */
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
    G.lightH = lightGreen(true); G.lightV = lightGreen(false); G.nearFare = nearestFare();
    var p = G.car, moved = updCar(dt), i;
    G.npcs.forEach(function (n) { updNpc(n, dt); }); G.npcs = G.npcs.filter(function (n) { return !n.dead; }); for (var sn = 0; G.npcs.length < 70 && sn < 3; sn++) spawnNpc(G.npcs.length < 42);   /* a few tries a step: where there is no room the count may stay short, never a hang */
    G.peds.forEach(function (q) { updPed(q, dt); }); G.peds = G.peds.filter(function (q) { return !q.dead; }); for (sn = 0; G.peds.length < PEDS && sn < 3; sn++) spawnPed(G.peds.length < PEDS * .6);   /* thinned out (a jump across the map): fill in close by too */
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

  // ---- what the view needs each frame ----
  function nearestFare() { var p = G.car, b = null, bd = 1e9; G.fares.forEach(function (f) { var d = Math.hypot(f.x - p.x, f.y - p.y); if (d < bd) { bd = d; b = f; } }); return b; }

  // ---- the loop ----
  function frame(now) {
    if (!running) return; var dt = Math.min(.05, (now - lastT) / 1000); lastT = now; if (!MT.paused) { acc += dt; while (acc > 1 / 60) { step(1 / 60); acc -= 1 / 60; } }
    MT.view.frame(G, dt); MT.ui && MT.ui.hud(G, C); MT.ui && MT.ui.cab && MT.ui.cab(G); requestAnimationFrame(frame);
  }
  MT.sim = function (sec) { for (var i = 0; i < sec * 60; i++) step(1 / 60); };   // tests: run the world without drawing
  MT.drawOnce = function () { MT.view.frame(G, 0); };
  MT.route = route; MT.fare = FARE; MT.surcharge = surcharge;
})();
