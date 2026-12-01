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
    var p = G.car = { x: C.garage.x, y: C.garage.y, a: C.garage.a || 0, v: 0, ra: C.garage.a || 0, occ: null, hp: 1, z: 0, hw: null }; if (MT.hw) MT.hw.cars = [];
    if (save) { G.money = save.money || 0; G.trips = save.trips || 0; G.fuel = save.fuel == null ? 1 : save.fuel; G.clock = save.clock || 7 * 60; G.km = save.km || 0; }
    if (MT.career) MT.career.begin(save && save.career);   /* the shift, the month, the garage */
    G.npcs = []; G.peds = []; G.fares = []; G.drop = null; G.route = null; G.routeT = 0;
    for (var i = 0; i < 70; i++) spawnNpc(true); for (i = 0; i < PEDS; i++) spawnPed(true);
    running = true; lastT = performance.now(); requestAnimationFrame(frame);
    toast('차고지에서 출발합니다. 손 흔드는 손님(노란 표시)에게 다가가 멈추세요.', 5);
  };
  MT.stop = function () { running = false; };
  MT.save = function () { return { money: G.money, trips: G.trips, fuel: G.fuel, clock: G.clock, km: G.km, career: MT.career ? MT.career.save() : null, v: 2 }; };
  MT.toGarage = function () { var p = G.car, b = MT.career && MT.career.base ? MT.career.base() : C.garage; p.x = b.x; p.y = b.y; p.a = p.ra = b.a || 0; p.v = 0; G.fares = []; G.route = null; };   /* the depot, or home once you drive your own taxi */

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
  var TAXI_L = 4.9 / 5, TAXI_W = 1.86 / 5;   // the taxi's body in tiles (5 m)
  function halfW(n) { if (n.hw == null) n.hw = MT.carSize(n.kind, n.body).W / 5 / 2; return n.hw; }
  var npcId = 0;
  /* the box a car would fill moved s tiles ahead along its lane, against another car's box where it stands (cars keep to
     the grid, so both boxes are square to the axes) */
  function boxHit(a, s, b, m) { var ax = a.x + DX[a.d] * s, ay = a.y + DY[a.d] * s, aex = a.d % 2 ? a.len / 2 : halfW(a), aey = a.d % 2 ? halfW(a) : a.len / 2;
    var bex = b.d % 2 ? b.len / 2 : halfW(b), bey = b.d % 2 ? halfW(b) : b.len / 2; return Math.abs(ax - b.x) < aex + bex + m && Math.abs(ay - b.y) < aey + bey + m; }
  function laneDir(x, y) { var i = y * N + x, h = C.hdir[i], v = C.vdir[i], o = []; if (h > 0) o.push(1); if (h < 0) o.push(3); if (v < 0) o.push(0); if (v > 0) o.push(2); return o; }
  function okIn(x, y, d) { if (x < 0 || y < 0 || x >= N || y >= N) return false; var o = laneDir(x, y); return o.indexOf(d) >= 0 || (o.length && C.mark[y * N + x]); }
  function mkCar() {   // a car for the expressway (highway.js places it)
    var roll = Math.random(), kind = roll < .05 ? 'bus' : roll < .16 ? 'truck' : roll < .3 ? 'taxi' : 'car', col = kind === 'bus' ? '#2f6fc0' : kind === 'truck' ? '#2f5fae' : kind === 'taxi' ? '#d9dde0' : NPC_COL[(Math.random() * NPC_COL.length) | 0];
    var body = kind === 'car' ? ['sedan', 'sedan', 'suv', 'suv', 'small'][(Math.random() * 5) | 0] : null; return { id: ++npcId, x: 0, y: 0, d: 0, v: 0, max: 4 + Math.random(), kind: kind, col: col, body: body, ra: 0, turn: null, len: MT.view.carLen(kind, body) / TILE_M, wait: 0 };
  }
  function spawnNpc(any) {
    var p = G.car, tries = 0;
    while (tries++ < 200) {
      var a = Math.random() * 6.283, r = any ? 5 + Math.random() * 25 : 20 + Math.random() * 8, x = Math.floor(p.x + Math.cos(a) * r), y = Math.floor(p.y + Math.sin(a) * r);
      if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue; var o = laneDir(x, y); if (o.length !== 1) continue;
      var nearJ = false; for (var kk = -1; kk <= 5; kk++) { var jx = x + DX[o[0]] * kk, jy = y + DY[o[0]] * kk; if (jx >= 0 && jy >= 0 && jx < N && jy < N && C.jid[jy * N + jx] >= 0) nearJ = true; } if (nearJ) continue;   /* never appear between a stop line and its junction */
      if (G.npcs.some(function (n) { return Math.abs(n.x - x - .5) < 2 && Math.abs(n.y - y - .5) < 2; })) continue;
      var roll = Math.random(), kind = roll < .06 ? 'bus' : roll < .14 ? 'truck' : roll < .3 ? 'taxi' : 'car';   /* city buses (green and blue), small blue trucks, other taxis */
      var col = kind === 'bus' ? (Math.random() < .5 ? '#3b9b48' : '#2f6fc0') : kind === 'truck' ? '#2f5fae' : kind === 'taxi' ? (MT.career && MT.career.fleetShare && Math.random() < MT.career.fleetShare() ? '#e8762c' : '#d9dde0') : NPC_COL[(Math.random() * NPC_COL.length) | 0];
      var body = kind === 'car' ? ['sedan', 'sedan', 'suv', 'suv', 'small'][(Math.random() * 5) | 0] : null;   /* private cars: sedans, SUVs and light cars */
      G.npcs.push({ id: ++npcId, x: x + .5, y: y + .5, d: o[0], v: 0, max: 2.2 + Math.random() * .8, kind: kind, col: col, body: body, ra: o[0] * Math.PI / 2, turn: null, len: MT.view.carLen(kind, body) / TILE_M, wait: 0 }); return;
    }
  }
  // ---- signals: each junction runs its own plan (city.js) in real seconds, from its own offset ----
  // state per axis: 'G' green, 'Y' amber, 'L' green left arrow, 'LY' amber after the arrow, 'R' red; left = seconds left in it
  var sigStep = 0;
  function sigOf(J) {
    if (!J.sig) return null; if (J._s === sigStep) return J._st; var t = ((G.sigT || 0) + J.off) % J.cycle, k = 0;
    while (t >= J.ph[k][0]) { t -= J.ph[k][0]; k++; } var ph = J.ph[k]; J._st = { ns: ph[1], ew: ph[2], left: ph[0] - t, k: k }; J._s = sigStep; return J._st;
  }
  MT.sigOf = sigOf;
  /* may this car go into junction J now? straight on green (or amber when too close to stop); left on the green arrow at
     avenue crossings, on the green elsewhere; right at any time, but on red only after stopping (as Korean law has it);
     no signal: when nobody is in the junction */
  function boxClear(n, J) {   /* no entering a junction you cannot get out of (꼬리물기 금지): nobody standing in it, room beyond it */
    /* a corner with no signal: cars take turns, except that cars coming from opposite sides may cross together when neither
       turns left, and a car may follow one going its own way */
    if (!J.sig) for (var wi = 0; wi < G.npcs.length; wi++) { var wo = G.npcs[wi]; if (wo !== n && wo.atJ === J.id && wo.d !== n.d && wo.wait > 4 && wo.wait > n.wait + 3) return false; }   // whoever has waited longest goes next
    if (!J.sig && J.hold) { var now = G.sigT || 0;
      J.hold = J.hold.filter(function (h) { return !h.c.dead && h.c.cmt === J.id && now - h.t < 12; });
      for (var hi = 0; hi < J.hold.length; hi++) { var hc = J.hold[hi].c; if (hc === n) continue; var ok = hc.d === n.d || (hc.d === (n.d + 2) % 4 && hc.turn !== -1 && n.turn !== -1); if (!ok) return false; } }
    var fx = DX[n.d], fy = DY[n.d], ex = n.d === 1 ? J.x1 + 2 : n.d === 3 ? J.x0 - 1 : n.x, ey = n.d === 2 ? J.y1 + 2 : n.d === 0 ? J.y0 - 1 : n.y;
    for (var i = 0; i < G.npcs.length; i++) { var o = G.npcs[i]; if (o === n) continue; var id = C.jid[Math.floor(o.y) * N + Math.floor(o.x)];
      if (id === J.id && (o.v < .4 || !J.sig)) return false;
      if (n.turn === 0 && o.d === n.d && Math.abs((o.x - ex) * fy - (o.y - ey) * fx) < .6 && Math.abs((o.x - ex) * fx + (o.y - ey) * fy) < 1.2 + o.len / 2 && o.v < .6) return false; }
    var p = G.car; return p.z > 2 || C.jid[Math.floor(p.y) * N + Math.floor(p.x)] !== J.id || Math.abs(p.v) > .4;
  }
  function rightPeds(n, J) {
    var exitArm = 'nesw'[(n.d + 1) % 4], nearArm = 'swne'[n.d], s2 = J.sig ? sigOf(J) : null;
    for (var i = 0; i < G.peds.length; i++) { var q = G.peds[i]; if (!q.cw || q.cw.J !== J || (q.cw.c.arm !== exitArm && q.cw.c.arm !== nearArm)) continue;
      if (q.st === 'cross') return true; if (q.st === 'wait' && (!s2 || s2[q.cw.c.cross] === 'G')) return true; }
    return false;
  }
  /* 비보호 좌회전: is anything coming the other way - going straight or right - in the box or about to reach it? */
  function oncoming(n, J) {
    var od = (n.d + 2) % 4, fx = DX[od], fy = DY[od], hw = (J.x1 - J.x0 + 1) / 2 + .8;
    var near = function (x, y, v) { var along = (J.cx - x) * fx + (J.cy - y) * fy, side = Math.abs((J.cx - x) * fy - (J.cy - y) * fx); return side < hw && along > -hw && along < hw + 1 + v * 2.2 && v > .2; };
    for (var i = 0; i < G.npcs.length; i++) { var o = G.npcs[i]; if (o === n || o.d !== od || o.turn === -1) continue; if (near(o.x, o.y, o.v)) return true; }
    var p = G.car, pd = ((Math.round(p.a / (Math.PI / 2)) % 4) + 4) % 4; return !(p.z > 2) && pd === od && near(p.x, p.y, Math.abs(p.v));
  }
  /* which lane a car is in, by its neighbours: 'inner' by the centre line, 'outer' by the kerb, 'only' on a one-lane road */
  function sameDir(x, y, d) { if (x < 0 || y < 0 || x >= N || y >= N) return false; var i = y * N + x, h = C.hdir[i], v = C.vdir[i]; return (d === 1 && h > 0) || (d === 3 && h < 0) || (d === 0 && v < 0) || (d === 2 && v > 0); }
  function laneRole(x, y, d) { x = Math.floor(x); y = Math.floor(y); var l = (d + 3) % 4, r = (d + 1) % 4, L = sameDir(x + DX[l], y + DY[l], d), R = sameDir(x + DX[r], y + DY[r], d); return !L && !R ? 'only' : !L ? 'inner' : !R ? 'outer' : 'mid'; }
  MT.laneRole = laneRole;
  /* where a car goes at the next junction, by its lane (도로교통법 제25조: a left turn from by the centre line, a right turn
     from the kerb): at an avenue crossing the first lane is for turning left only (좌회전 전용, the painted arrow says so),
     elsewhere it is shared, left or straight; the outer lane goes straight or right; a one-lane street, any way */
  function pickTurn(n, J) {
    var t = pickTurn0(n, J), A = J && J.arm; if (!A) return t;   /* only a way that exists at this junction */
    var ok = function (q) { return !!A['nesw'[(n.d + (q === -1 ? 3 : q === 1 ? 1 : 0)) % 4]]; }; if (ok(t)) return t;
    var role = laneRole(n.x, n.y, n.d), opts = role === 'inner' ? [0, -1] : role === 'outer' ? [0, 1] : [0, 1, -1]; for (var i = 0; i < opts.length; i++) if (ok(opts[i])) return opts[i];
    return ok(1) ? 1 : ok(-1) ? -1 : 0;
  }
  function pickTurn0(n, J) {
    var role = laneRole(n.x, n.y, n.d), r = Math.random();
    if (role === 'only') return r < .6 ? 0 : r < .8 ? 1 : -1;
    if (role === 'inner') return J && J.kind === 'AA' ? -1 : r < .35 ? -1 : 0;
    if (role === 'outer') return r < .7 ? 0 : 1;
    return 0;
  }
  /* do two ways through a junction cross? a: entry heading, t: -1 left, 0 straight, 1 right (right-hand traffic) */
  function conflict(d1, t1, d2, t2) {
    if (d1 === d2) return false;                                    // the same approach: they queue, lane by lane
    if (t1 === 1 && t2 === 1) return false;                         // two right turns keep to their own corners
    if ((d1 + 2) % 4 === d2) return t1 === -1 || t2 === -1;         // from opposite sides: only a left turn crosses (or meets) the other
    if (t1 === 1) return t2 !== -1 && d2 === (d1 + 1) % 4 ? true : t2 === -1;   // a right turn merges into the lane a car from its left drives on
    if (t2 === 1) return t1 !== -1 && d1 === (d2 + 1) % 4 ? true : t1 === -1;
    return true;                                                    // otherwise crossing paths
  }
  /* a car is let into a junction only when nobody already let in is on a crossing path: the box is shared out by the
     way each car is going, so a car left over from the last phase or the left turn from the other side is waited for */
  function pathClear(n, J) {
    var now = G.sigT || 0, q = J.lreq; if (q && (q.c.dead || q.c.cmt === J.id || now - q.t > 20)) q = J.lreq = null;
    if (q && n.turn === -1 && q.c !== n && q.d === (n.d + 2) % 4) { n.blockBy = q.c; return false; }   // the other side asked first
    for (var i = 0; i < G.npcs.length; i++) { var o = G.npcs[i]; if (o === n || o.cmt !== J.id || o.dead) continue; if (Math.abs(o.x - J.cx) > 8 || Math.abs(o.y - J.cy) > 8) continue;
      var od = o.jd0 != null ? o.jd0 : o.d;
      if (conflict(n.d, n.turn || 0, od, o.turn || 0)) { n.blockBy = o;
        /* opposite left turns on the same arrow cross each other's path, so they take turns: a car kept waiting by one
           from the other side asks for the next go, and that side's next car holds back for it */
        if (n.turn === -1 && o.turn === -1 && (n.d + 2) % 4 === od && !(J.lreq && !J.lreq.c.dead && J.lreq.c.cmt !== J.id && now - J.lreq.t < 20)) J.lreq = { d: n.d, c: n, t: now };
        return false; } }
    return true;
  }
  function mayGo(n, J, stopAt, dt) {
    if (!boxClear(n, J)) return false;
    if (!pathClear(n, J)) return false;
    if (!J.sig) return true;
    var st = sigOf(J)[n.d % 2 ? 'ew' : 'ns'], close = stopAt < .9 && n.v > 1;
    /* turning right, as Korean law has it since 2022-23: stop for anyone crossing, or about to cross, on either crosswalk
       the turn passes (the near one and the one on the street turned into); on red, a full stop at the line first, then go */
    if (n.turn === 1) { if (rightPeds(n, J)) { n.rstop = 0; return false; } if (st === 'G') return true; if (n.v < .05) n.rstop = (n.rstop || 0) + dt; return n.rstop > 1.2; }
    if (n.turn === -1 && J.kind === 'AA') return st === 'L' || (st === 'LY' && close);
    if (n.turn === -1 && J.unprot) return (st === 'G' || (st === 'Y' && close)) && !oncoming(n, J);   /* 비보호: on the green, after the oncoming traffic */
    return st === 'G' || (st === 'Y' && close);
  }
  function updNpc(n, dt) {
    var cx = Math.floor(n.x), cy = Math.floor(n.y), ahead = 99, i, o, _w = 99; n.why = '';   // n.why: what holds it up (for tests)
    // anything in front of it, in its lane, within 1.6 tiles: other cars, the taxi, a person crossing
    var fx = DX[n.d], fy = DY[n.d];
    for (i = 0; i < G.npcs.length; i++) { o = G.npcs[i]; if (o === n || o.d !== n.d) continue; var ax = o.x - n.x, ay = o.y - n.y, along = ax * fx + ay * fy, side = Math.abs(ax * fy - ay * fx); if (along > 0 && along < ahead && side < .6) ahead = along - (o.len + n.len) / 2; } if (ahead < _w) { _w = ahead; n.why = 'lane'; }
    var p = G.car, px = p.x - n.x, py = p.y - n.y, pal = px * fx + py * fy, up = p.z > 2; if (!G.ghost && !up && pal > 0 && Math.abs(px * fy - py * fx) < .7) ahead = Math.min(ahead, pal - n.len / 2 - .6); if (ahead < _w) { _w = ahead; n.why = 'taxiLane'; }
    /* any car whose body lies across the path just ahead (turning cars in a junction, a car nosing out): wait for it. When
       two would each wait for the other, the older one goes. The taxi is always waited for. */
    for (i = 0; i < G.npcs.length; i++) { o = G.npcs[i]; if (o === n || Math.abs(o.x - n.x) > 3.5 || Math.abs(o.y - n.y) > 3.5) continue;
      for (var st = .2; st <= 1.01; st += .4) if (boxHit(n, st, o, .06)) { if (!(boxHit(o, .6, n, .06) && n.id < o.id)) ahead = Math.min(ahead, st - .2); break; } } if (ahead < _w) { _w = ahead; n.why = 'box'; }
    var tb = { x: p.x, y: p.y, d: Math.abs(Math.sin(p.a)) > .7 ? 1 : 0, len: TAXI_L, hw: TAXI_W / 2 };
    if (!G.ghost && !up) for (var st2 = .2; st2 <= 1.01; st2 += .4) if (boxHit(n, st2, tb, .1)) { ahead = Math.min(ahead, st2 - .2); break; } if (ahead < _w) { _w = ahead; n.why = 'taxiBox'; }
    /* turning in a junction, it looks where it is turning, not only straight on: the taxi crossing that way, or nearby in the
       box (say, turning left from the other side at the same time), and it waits */
    if (!G.ghost && !up && n.turn && !n.turned && n.cmt != null && C.jid[cy * N + cx] === n.cmt) { var tdir = (n.d + (n.turn === -1 ? 3 : 1)) % 4, gx = cx + .5 + fx, gy = cy + .5 + fy;
      var ph = { x: gx, y: gy, d: tdir, len: n.len, kind: n.kind, body: n.body, hw: halfW(n) };
      var tcl = (p.x - n.x) * fx + (p.y - n.y) * fy;
      if ((boxHit(ph, .2, tb, .12) || boxHit(ph, .7, tb, .12) || (Math.hypot(p.x - n.x, p.y - n.y) < 1.4 && tcl > -.3))) { ahead = Math.min(ahead, Math.max(0, tcl - TAXI_L / 2 - n.len / 2 - .1)); if (ahead < _w) { _w = ahead; n.why = 'taxiTurn'; } } }
    // people on a crosswalk in front: wait for them
    for (i = 0; i < G.peds.length; i++) { o = G.peds[i]; if (o.st !== 'cross') continue; var qx = o.x - n.x, qy = o.y - n.y, qa = qx * fx + qy * fy; if (qa > 0 && qa < 3 && Math.abs(qx * fy - qy * fx) < .9) ahead = Math.min(ahead, qa - n.len / 2 - .5); } if (ahead < _w) { _w = ahead; n.why = 'ped'; }
    // the junction ahead: stop behind its crosswalk unless the signal (or, at an unsignalled one, the traffic) lets it go
    var inJ0 = C.jid[cy * N + cx] >= 0, J = null, k2;
    if (!inJ0) for (k2 = 1; k2 <= 3 && !J; k2++) { var jx = cx + fx * k2, jy = cy + fy * k2; if (jx >= 0 && jy >= 0 && jx < N && jy < N && C.jid[jy * N + jx] >= 0) J = C.junc[C.jid[jy * N + jx]]; }
    if (J) {
      var edge = n.d === 0 ? n.y - (J.y1 + 1) : n.d === 2 ? J.y0 - n.y : n.d === 1 ? J.x0 - n.x : n.x - (J.x1 + 1), stopAt = edge - 1 - n.len / 2 - .15;
      if (n.turn == null) n.turn = pickTurn(n, J);
      if (n.cmt !== J.id) {   /* not yet let through at this junction's stop line: ask the signal; once let through, it goes */
        if (!mayGo(n, J, stopAt, dt)) { ahead = Math.min(ahead, Math.max(stopAt, 0)); n.atJ = J.id; if (ahead < _w) { _w = ahead; n.why = 'signal'; } }
        else if ((n.atJ = null) || stopAt < .3) { n.cmt = J.id; n.jd0 = n.d; n.cmtSt = J.sig ? sigOf(J)[n.d % 2 ? 'ew' : 'ns'] : '-'; if (!J.sig) { (J.hold = J.hold || []).push({ c: n, t: G.sigT || 0 }); } }
      }
      if (!J.sig) ahead = Math.min(ahead, Math.max(.6, stopAt + 1.2));   /* a street corner with no signal: slow right down */ if (ahead < _w) { _w = ahead; n.why = 'corner'; }
    }
    var want = ahead < .3 ? 0 : Math.min(n.max, ahead * 1.6);
    n.v += MT.clamp(want - n.v, -6 * dt, 2.2 * dt); if (n.v < 0) n.v = 0;
    if (n.v < .05 && ahead < .5) { n.wait += dt; if (n.wait > 130) { n.dead = true; G.jams = (G.jams || 0) + 1; } } else n.wait = 0;   /* a red lasts up to a minute: only a real knot (nose to nose in a junction) is cleared */   /* jammed for good (two cars nose to nose in a junction): it leaves */
    // move; at each tile centre decide where to go next
    var step = n.v * dt, before = n.d % 2 ? n.x : n.y, ctr = (n.d % 2 ? cx : cy) + .5, sgn = n.d === 1 || n.d === 2 ? 1 : -1;
    n.x += fx * step; n.y += fy * step; var after = n.d % 2 ? n.x : n.y;
    if ((before - ctr) * sgn < 0 && (after - ctr) * sgn >= 0) {   // crossed the centre of tile (cx, cy)
      var nd = n.d, inJ = C.jid[cy * N + cx] >= 0 || C.mark[cy * N + cx], here = laneDir(cx, cy);
      if (inJ && n.turn == null) n.turn = pickTurn(n, C.junc[C.jid[cy * N + cx]]);
      if (inJ && n.turn === 1 && !n.turned && here.indexOf((n.d + 1) % 4) >= 0) nd = (n.d + 1) % 4;
      /* a left turn: on through the box to the first lane going left - the one by the centre line - and into it */
      if (inJ && n.turn === -1 && !n.turned && here.indexOf((n.d + 3) % 4) >= 0 && laneDir(cx + DX[(n.d + 3) % 4], cy + DY[(n.d + 3) % 4]).indexOf((n.d + 3) % 4) >= 0) nd = (n.d + 3) % 4;
      if (nd === n.d && !okIn(cx + fx, cy + fy, n.d)) {   // the lane ends: turn the way the next road flows, or any way this tile allows
        var nxt = laneDir(cx + fx, cy + fy).filter(function (q) { return q !== (n.d + 2) % 4; }), alt = here.filter(function (q) { return q !== n.d && q !== (n.d + 2) % 4; });
        if (nxt.length) nd = nxt[0]; else if (alt.length) nd = alt[0]; else n.dead = true;
      }
      if (nd !== n.d) { n.x = cx + .5; n.y = cy + .5; n.d = nd; if (inJ) n.turned = true; }   /* one turn per junction (a second would be a U-turn) */
      if (MT.hw && !n.fleet) { var he = MT.hw.entries[cx + ',' + cy + ',' + n.d]; if (he && Math.random() < he.p) n.toHw = he.path; }   /* up an on ramp (highway.js) */
      if (!inJ && n.wasJ) { n.turn = null; n.cmt = null; n.turned = false; } n.wasJ = inJ;   /* the turn chosen on the approach is kept until the junction is crossed */
    }
    var ta = n.d * Math.PI / 2, da = ((ta - n.ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI; n.ra += da * Math.min(1, dt * 9);
    if (Math.hypot(n.x - p.x, n.y - p.y) > 32) n.dead = true;
  }
  var PEDS = 90;
  function spawnPed(any) {
    var p = G.car; for (var tries = 0; tries < 100; tries++) { var a = Math.random() * 6.283, r = any ? 3 + Math.random() * 15 : 13 + Math.random() * 5, x = Math.floor(p.x + Math.cos(a) * r), y = Math.floor(p.y + Math.sin(a) * r), c = C.at(x, y); if (c !== T.WALK && c !== T.PATH) continue;
      var z = C.zone[y * N + x]; if ((z === 6 || z === 7 || z === 1) && Math.random() < .5) continue;   /* busier by shops, offices and stations than in housing */
      G.peds.push({ x: x + Math.random(), y: y + Math.random(), d: (Math.random() * 4) | 0, sp: sprites.ped[(Math.random() * sprites.ped.length) | 0], t: Math.random() * 9, v: Math.random() < .25 ? 0 : .22 + Math.random() * .08 }); return; }   /* 1.1-1.5 m/s, a walking pace */   /* some stand about: waiting, talking, on the phone */
  }
  // crosswalk ends, by footway tile
  var cwEnd = null;
  function cwIndex() { cwEnd = {}; C.junc.forEach(function (J) { J.cw.forEach(function (c) { [[c.a, c.b], [c.b, c.a]].forEach(function (e) { var k = Math.floor(e[0][1]) * N + Math.floor(e[0][0]); (cwEnd[k] = cwEnd[k] || []).push({ J: J, c: c, from: e[0], to: e[1] }); }); }); }); }
  /* people walk the footways; at a crosswalk some cross: at a signal they wait for the green man and only step off with time
     enough to reach the other side at 1 m/s (the signal rule); with no signal, when no car is coming */
  function updPed(q, dt) {
    q.t += dt; if (!cwEnd) cwIndex();
    if (q.st === 'wait') {
      var J = q.cw.J, ok;
      if (J.sig) { var s2 = sigOf(J); ok = s2[q.cw.c.cross] === 'G' && s2.left > (q.cw.c.len + 1) / q.v0 + 1; }   /* only with time to get across */
      else { ok = true; for (var i = 0; i < G.npcs.length; i++) { var o = G.npcs[i]; if (Math.abs(o.x - q.x) < 4 && Math.abs(o.y - q.y) < 4 && o.v > .3) { ok = false; break; } } }
      if (ok) { q.st = 'cross'; q.v = q.v0; } return;
    }
    if (q.st === 'cross') {
      var tx = q.cw.to[0] - q.x, ty = q.cw.to[1] - q.y, dd = Math.hypot(tx, ty), sp = q.v * (q.cw.J.sig && sigOf(q.cw.J)[q.cw.c.cross] !== 'G' ? 1.6 : 1) * dt;   /* the green man went out: hurry */
      if (dd <= sp) { q.x = q.cw.to[0]; q.y = q.cw.to[1]; q.st = null; q.last = Math.floor(q.y) * N + Math.floor(q.x); q.d = Math.abs(tx) > Math.abs(ty) ? (tx > 0 ? 1 : 3) : (ty > 0 ? 2 : 0); }
      else { q.x += tx / dd * sp; q.y += ty / dd * sp; } return;
    }
    var ti = Math.floor(q.y) * N + Math.floor(q.x), ends = cwEnd[ti];
    if (ends && q.last !== ti && q.v > 0) { q.last = ti; if (Math.random() < .55) { var e = ends[(Math.random() * ends.length) | 0]; q.cw = e; q.st = 'wait'; q.v0 = q.v; q.x = e.from[0] + (Math.random() - .5) * .5; q.y = e.from[1] + (Math.random() - .5) * .5; return; } }
    var nx = q.x + DX[q.d] * q.v * dt, ny = q.y + DY[q.d] * q.v * dt, c = at(nx + DX[q.d] * .3, ny + DY[q.d] * .3);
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
      /* most rides stay in town; about one in eight goes to another town of the capital region - a long fare */
      var here = C.townOf ? C.townOf(k.x, k.y) : -1, far = here >= 0 && Math.random() < .12;
      var dests = C.places.filter(function (pl) { var d = Math.hypot(pl.x - k.x, pl.y - k.y); return far ? pl.town !== here && pl.kind !== 'garage' && d < 720 : d > 35 && d < 170; }); if (!dests.length) continue;
      var dst = dests[(Math.random() * dests.length) | 0], dk = curbNear(dst.x, dst.y + .5, 14); if (!dk) continue;
      G.fares.push({ x: k.x, y: k.y, sp: sprites.ped[(Math.random() * sprites.ped.length) | 0], dest: dst, dk: dk, t: 0, life: 150 }); return;
    }
  }

  // ---- route: the quickest way over road tiles, the taxi's tile to the destination's (Dial's shortest-path with a bucket
  // queue: a tile of street costs 2; an expressway, from an on ramp's foot to an exit's, costs its length at about twice
  // street speed (no lights), so the guide sends the taxi up it when that is quicker). Returns points {x, y}. ----
  var hwEdges = null;
  function hwGraph() {
    if (hwEdges || !MT.hw) return hwEdges; hwEdges = {}; var H = MT.hw, take = function (path, s0, s1, out) {   // points along a path from s0 to s1 (wrapping on a loop)
      var n = path.pts.length, i0 = Math.round(s0 / path.len * (path.closed ? n : n - 1)), i1 = Math.round(s1 / path.len * (path.closed ? n : n - 1)), cnt = path.closed ? ((i1 - i0) % n + n) % n : i1 - i0;
      for (var k = 0; k <= cnt; k += 4) { var q = path.pts[(i0 + k) % n]; out.push({ x: q.x, y: q.y, hw: true }); } return out; };
    Object.keys(H.entries).forEach(function (key) { var e = H.entries[key], parts = key.split(','), from = +parts[1] * N + +parts[0], path = e.path;
      var add = function (exit, pts, len) { var to = Math.floor(exit.y) * N + Math.floor(exit.x); var ed = { to: to, cost: Math.max(4, Math.round(len * .9)), pts: pts, k: allE.length }; allE.push(ed); (hwEdges[from] = hwEdges[from] || []).push(ed); };
      if (path.exit) add(path.exit, take(path, 0, path.len, []), path.len);   // Jayu-ro: one run, street to street
      else if (path.to) (path.to.exits || []).forEach(function (off) { var main = path.to, d = ((off.fromS - path.toS) % main.len + main.len) % main.len;
        var pts = take(path, 0, path.len, []); take(main, path.toS, off.fromS, pts); take(off, 0, off.len, pts); add(off.exit, pts, path.len + d + off.len); }); });
    return hwEdges;
  }
  var rDist = null, rPrev = null, rVia = null, rTouched = null, rBk = null, allE = [];
  function route(fx, fy, tx, ty) {
    var NN = N * N; if (!rDist) { rDist = new Int32Array(NN); rPrev = new Int32Array(NN); rVia = new Int32Array(NN).fill(-1); rBk = []; for (var q0 = 0; q0 < 2048; q0++) rBk.push([]); }
    if (!rTouched) { rDist.fill(1e9); rPrev.fill(-1); } else rTouched.forEach(function (j) { rDist[j] = 1e9; rPrev[j] = -1; rVia[j] = -1; }); rTouched = [];   /* reset only what the last search touched */
    var dist = rDist, prev = rPrev, via = rVia, E = hwGraph() || {}, touched = rTouched;
    var start = Math.floor(fy) * N + Math.floor(fx), goal = Math.floor(ty) * N + Math.floor(tx), sx0 = Math.floor(fx), sy0 = Math.floor(fy);
    var ok = function (i) { var c = C.t[i]; if (c === T.ROAD || c === T.BRIDGE || c === T.LOT) return true; return (c === T.WALK || c === T.GRASS || c === T.PATH) && Math.abs(i % N - sx0) + Math.abs(((i / N) | 0) - sy0) <= 3; };   /* off the road (a kerb, a lot): a few steps to reach it */
    var B = 2048, buckets = rBk; for (var q = 0; q < B; q++) buckets[q].length = 0;
    /* searched towards the goal first (A*: the bucket is cost so far + 1.8 x the straight-line tiles left, a little under a
       street tile's 2, so an expressway that is quicker still gets found) */
    var gx = Math.floor(tx), gy = Math.floor(ty), hh = function (j) { return Math.round(1.8 * (Math.abs(j % N - gx) + Math.abs(((j / N) | 0) - gy))); };
    var push = function (j, g) { touched.push(j); var f = Math.max(cur, g + hh(j)); buckets[f % B].push(j); left++; };
    var cur = 0, left = 0, best = start, bd = 1e9; dist[start] = 0; prev[start] = start; push(start, 0); cur = hh(start);
    while (left > 0) { var bk = buckets[cur % B]; if (!bk.length) { cur++; continue; } var i = bk.pop(); left--; var gi = dist[i]; if (i === goal) { best = i; break; }
      var x = i % N, y = (i / N) | 0, dd = Math.abs(x - tx) + Math.abs(y - ty); if (dd < bd) { bd = dd; best = i; }
      for (var k = 0; k < 4; k++) { var X = x + DX[k], Y = y + DY[k]; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; var j = Y * N + X; if (!(ok(j) || j === goal)) continue; var nd = gi + 2; if (nd < dist[j]) { dist[j] = nd; prev[j] = i; via[j] = -1; push(j, nd); } }
      var he = E[i]; if (he) for (var ei = 0; ei < he.length; ei++) { var e = he[ei], nd2 = gi + e.cost; if (nd2 < dist[e.to]) { dist[e.to] = nd2; prev[e.to] = i; via[e.to] = e.k; push(e.to, nd2); } } }
    var out = []; for (var c = best, n = 0; c !== start && n < 6000; c = prev[c], n++) { out.push({ x: c % N + .5, y: Math.floor(c / N) + .5 }); var v = via[c] >= 0 ? allE[via[c]] : null; if (v) for (var m = v.pts.length - 1; m >= 0; m--) out.push(v.pts[m]); if (prev[c] < 0) break; }
    out.push({ x: start % N + .5, y: Math.floor(start / N) + .5 }); out.reverse(); out.viaHw = out.some(function (q) { return q.hw; }); return out;
  }
  MT.route = route;
  /* on an expressway: the ways off ahead (the next exits, or the end of the road), each with the street route on from
     where it comes down; the quickest is the guide */
  function routeFromHw(p, tx, ty) {
    var H = MT.hw, st = p.hw, byId = function (id) { return H.paths.filter(function (q) { return q.id === id; })[0]; }, legs = [];
    var pts = function (path, s0, s1) { var out = [], n = path.pts.length, i0 = Math.round(s0 / path.len * (path.closed ? n : n - 1)), i1 = Math.round(s1 / path.len * (path.closed ? n : n - 1)), cnt = path.closed ? ((i1 - i0) % n + n) % n : Math.max(0, i1 - i0);
      for (var k = 0; k <= cnt; k += 4) { var q = path.pts[(i0 + k) % n]; out.push({ x: q.x, y: q.y, hw: true }); } return out; };
    var nearS = function (path) { var b = 0, bd = 1e9; path.pts.forEach(function (q) { var d = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y); if (d < bd) { bd = d; b = q.s; } }); return b; };
    if (st.closed || st.kind === 'on') { var main = byId(st.side === 'B' ? 'Bout' : 'Aout'), s0 = nearS(main); (main.exits || []).forEach(function (off) { var d = ((off.fromS - s0) % main.len + main.len) % main.len; legs.push({ cost: (d + off.len) * .9, pts: pts(main, s0, off.fromS).concat(pts(off, 0, off.len)), exit: off.exit }); }); }
    else if (st.kind === 'off') { var off = byId(st.name.replace(' IC', '') + st.side + 'off'); if (off) { var so = nearS(off); legs.push({ cost: (off.len - so) * .9, pts: pts(off, so, off.len), exit: off.exit }); } }
    else { var J = byId(p.hside === 'B' ? 'JB' : 'JA'); if (J) { var sj = nearS(J); legs.push({ cost: (J.len - sj) * .9, pts: pts(J, sj, J.len), exit: J.exit }); } }
    var best = null; legs.forEach(function (l) { var r = route(l.exit.x, l.exit.y, tx, ty), c = l.cost + r.length * 2; if (!best || c < best.c) best = { c: c, r: l.pts.concat(r) }; });
    return best ? best.r : null;
  }

  // ---- the taxi ----
  var MAXV = 4.4, ACC = 2.6, BRK = 7, DRAG = .25;   /* 4.4 tiles/s = 22 m/s, about 80 km/h */
  function updCar(dt) {
    var p = G.car, c = at(p.x, p.y), rough = c === T.GRASS || c === T.FIELD || c === T.PATH, walk = c === T.WALK, max = p.hw ? Math.max(MAXV, p.hw.limit || MAXV) : rough ? 1.4 : walk ? 2.2 : MAXV;   /* 100 km/h on the ring (highway.js) */
    if (G.fuel <= 0) input.gas = 0;
    if (input.gas) p.v += ACC * input.gas * dt * (p.v < 0 ? 3 : 1);
    G.braking = !!input.brake && p.v > .05;
    if (input.brake > .6 && p.v > 2.5 && p.occ) p.occ.harsh = (p.occ.harsh || 0) + dt;   /* a passenger feels hard braking */
    if (input.brake) { if (p.v > .05) p.v -= BRK * Math.min(1, input.brake * 1.15) * perf('brake') * (1 - (G.rain || 0) * .3 * perf('grip')) * dt; else p.v = Math.max(-1.5, p.v - 1.8 * dt); }
    if (!input.gas && !input.brake) p.v -= p.v * DRAG * dt + Math.sign(p.v) * Math.min(Math.abs(p.v), .6 * dt);
    if (p.v > max) p.v -= Math.min(p.v - max, 5 * dt);
    var turn = input.steer * 2.3 * MT.clamp(p.v / 1.2, -1, 1); p.a += turn * dt;
    var dx = Math.sin(p.a) * p.v * dt, dy = -Math.cos(p.a) * p.v * dt, hit = false; G.hitBy = null;
    var corners = function (x, y) { var s = Math.sin(p.a), co = Math.cos(p.a), out = []; [[-.26, -.52], [.26, -.52], [-.26, .52], [.26, .52]].forEach(function (q) { out.push([x + q[0] * co - q[1] * s, y + q[0] * s + q[1] * co]); }); return out; };
    var nx = p.x + dx, ny = p.y + dy; if (!p.hw && corners(nx, ny).some(function (q) { return blocked(q[0], q[1]); })) { hit = true; if (!corners(nx, p.y).some(function (q) { return blocked(q[0], q[1]); })) ny = p.y; else if (!corners(p.x, ny).some(function (q) { return blocked(q[0], q[1]); })) nx = p.x; else { nx = p.x; ny = p.y; } }
    /* other cars are boxes their own size, turned their own way, and so is the taxi (separating-axis test): the taxi is
       pushed out along the axis of least overlap. A head-on or rear contact stops it; a scrape along a side barely slows it,
       so brushing past a car in the next lane or a bus beside it never leaves it stuck. */
    /* up on an expressway: its barriers instead of the ground's walls; the cars up there instead of the street's */
    if (MT.hw) { var hr = MT.hw.drive(p, nx, ny); if (hr.hit) { hit = true; G.hitBy = { n: null, ov: 0 }; } nx = hr.x; ny = hr.y; }
    var others = p.hw ? MT.hw.cars.filter(function (n) { return Math.abs((n.z || 0) - p.z) < 2.2; }) : p.z > 1 ? [] : G.npcs;
    var tu = [Math.sin(p.a), -Math.cos(p.a)], tv = [Math.cos(p.a), Math.sin(p.a)], THL = TAXI_L / 2, THW = TAXI_W / 2, hard = false;
    for (var i = 0; i < others.length; i++) { var n = others[i], ex = nx - n.x, ey = ny - n.y; if (ex * ex + ey * ey > 9) continue;
      var nu = [Math.sin(n.ra), -Math.cos(n.ra)], nv = [Math.cos(n.ra), Math.sin(n.ra)], nhl = n.len / 2, nhw = halfW(n), best = 1e9, ax = null, axes = [tu, tv, nu, nv], k;
      for (k = 0; k < 4; k++) { var A = axes[k], rA = THL * Math.abs(tu[0] * A[0] + tu[1] * A[1]) + THW * Math.abs(tv[0] * A[0] + tv[1] * A[1]), rB = nhl * Math.abs(nu[0] * A[0] + nu[1] * A[1]) + nhw * Math.abs(nv[0] * A[0] + nv[1] * A[1]), dd = ex * A[0] + ey * A[1], ov = rA + rB - Math.abs(dd);
        if (ov <= 0) { ax = null; best = -1; break; } if (ov < best) { best = ov; ax = [A[0] * (dd < 0 ? -1 : 1), A[1] * (dd < 0 ? -1 : 1)]; } }
      if (ax) { hit = true; G.hitBy = { n: n, ov: best }; nx += ax[0] * best; ny += ax[1] * best; if (Math.abs(ax[0] * tu[0] + ax[1] * tu[1]) > .7 && (ax[0] * tu[0] + ax[1] * tu[1]) * p.v < 0) hard = true; } }
    if (hit && Math.abs(p.v) > 1.6 && (hard || !G.hitBy)) { p.hp = Math.max(0, p.hp - Math.abs(p.v) * .01); if (p.occ && bump <= 0) p.occ.knocks = (p.occ.knocks || 0) + 1; if (bump <= 0) MT.career && MT.career.knock(); bump = .25; toastOnce('쿵! 조심히 운전하세요.', 1.5); }
    if (hit) p.v *= hard || !G.hitBy ? .5 : .985;   /* walls and head-on knocks stop it; side scrapes do not */
    var moved = Math.hypot(nx - p.x, ny - p.y); p.x = nx; p.y = ny; G.fuel = Math.max(0, G.fuel - moved * .00012 * perf('fuel')); G.km += moved * TILE_M / 1000;
    var da = ((p.a - p.ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI; p.ra += da;
    return moved;
  }
  var bump = 0;
  function perf(k) { return MT.career ? MT.career.perf(k) : 1; }   /* garage parts: brake, grip, fuel multipliers */

  /* the weather: every few minutes it may turn to rain (about one spell in three) or clear up; rain comes and goes gradually */
  function weather(dt) {
    if (G.rainTarget == null) { G.rainTarget = 0; G.rain = 0; G.wxT = 200 + Math.random() * 200; }
    G.wxT -= dt; if (G.wxT <= 0) { var was = G.rainTarget; G.rainTarget = Math.random() < .35 ? .55 + Math.random() * .45 : 0; G.wxT = 240 + Math.random() * 360;
      if (G.rainTarget && !was) toast('비가 내리기 시작합니다 · 길이 젖어 미끄러워요', 3); else if (!G.rainTarget && was) toast('비가 그쳤습니다', 2.5); }
    G.rain += MT.clamp(G.rainTarget - G.rain, -dt / 25, dt / 25);
  }
  // ---- one step of the world ----
  function step(dt) {
    G.clock += dt * (MT.career ? MT.career.rate() : 20 / 60);   /* career.js: a shift of ten hours passes in twenty real minutes */
    if (MT.career) MT.career.tick(dt);
    weather(dt);
    G.sigT = (G.sigT || 0) + dt; sigStep++; G.nearFare = nearestFare();
    var p = G.car, moved = G.ghost ? 0 : updCar(dt), i;   /* G.ghost: the tycoon view, where nobody drives the player's taxi */
    if (!G.ghost && !p.hw) redLight(p);
    G.npcs.forEach(function (n) { updNpc(n, dt); }); G.npcs = G.npcs.filter(function (n) { return !n.dead; });
    if (MT.hw) { var up = G.npcs.filter(function (n) { return n.toHw; }); if (up.length) { G.npcs = G.npcs.filter(function (n) { return !n.toHw; }); up.forEach(function (n) { var pth = n.toHw; n.toHw = null; MT.hw.adopt(n, pth, 0); }); }
      MT.hw.step(dt, G, mkCar).forEach(function (n) { G.npcs.push(n); }); } for (var sn = 0; G.npcs.length < 70 && sn < 3; sn++) spawnNpc(G.npcs.length < 42);   /* a few tries a step: where there is no room the count may stay short, never a hang */
    G.peds.forEach(function (q) { updPed(q, dt); }); G.peds = G.peds.filter(function (q) { return !q.dead; }); for (sn = 0; G.peds.length < PEDS && sn < 3; sn++) spawnPed(G.peds.length < PEDS * .6);   /* thinned out (a jump across the map): fill in close by too */
    // fares wait a couple of minutes, then give up
    G.fares.forEach(function (f) { f.t += dt; f.life -= dt; }); G.fares = G.fares.filter(function (f) { return f.life > 0 && Math.hypot(f.x - p.x, f.y - p.y) < 60; });
    if (!G.ghost && !p.occ && G.fares.length < 5 && Math.random() < dt * .5 * (MT.career ? MT.career.dispatch() : 1)) spawnFare();   /* a well-rated driver gets more calls */
    var spd = Math.abs(p.v);
    if (!p.occ) {
      var near = null; G.fares.forEach(function (f) { if (Math.hypot(f.x - p.x, f.y - p.y) < 1.9) near = f; });
      if (near && spd < .35 && !(p.z > 1)) { near.board = (near.board || 0) + dt; if (near.board > .8) board(near); } else if (near) toastOnce('천천히 멈추면 손님이 탑니다', 1.2);
    } else {
      var o = p.occ, m = moved * TILE_M * SCALE, kmh = spd * TILE_M * 3.6;
      o.dist += m; o.secs += dt * SCALE; if (kmh < FARE.slowKmh) o.slow += dt * SCALE;
      var over = Math.max(0, o.dist - FARE.baseM), steps = Math.floor(over / FARE.stepM) + Math.floor(o.slow / FARE.stepS);
      /* 시계외 할증: a Seoul taxi's meter runs 20% faster once it leaves Seoul (all surcharges together at most 60%) -
         Seoul's fare table of 2023.2.1, "시계외할증 20% 현행 유지" */
      var outside = C.inSeoul && !C.inSeoul(p.x, p.y); if (outside && !o.out) { o.out = true; toastOnce('서울 시계를 벗어났어요 · 시계외 할증 20%', 3); }
      if (o.steps0 == null) { o.steps0 = 0; o.acc = 0; } if (steps > o.steps0) { o.acc += (steps - o.steps0) * FARE.step * (1 + (outside ? Math.min(.6, o.sur + .2) : o.sur)); o.steps0 = steps; }
      o.fare = FARE.base * (1 + o.sur) + o.acc;
      if (Math.hypot(o.dk.x - p.x, o.dk.y - p.y) < 2.4 && spd < .35 && !(p.z > 1)) { o.stop = (o.stop || 0) + dt; if (o.stop > .8) dropOff(); }
      G.routeT -= dt; if (G.routeT <= 0) { G.route = (p.hw && routeFromHw(p, o.dk.rx, o.dk.ry)) || route(p.x, p.y, o.dk.rx, o.dk.ry); G.routeT = p.hw ? 3 : 1.5; }
    }
    if (C.at(Math.floor(p.x), Math.floor(p.y)) === T.LOT && nearPlace('lpg', 6) && spd < .3 && G.fuel < .98) refuel();
    bump = Math.max(0, bump - dt);
  }
  /* the red-light camera: entering a signalled junction against red, other than to turn right, costs the fine an
     unattended camera issues for a car: 70,000 won (도로교통법 시행령 별표 6, 승용차), charged at a tenth in the game.
     Every fine goes through FINE_SCALE so later ones (speeding, parking) follow the same rule. */
  var FINE_SCALE = .1, FINE_RED = 70000 * FINE_SCALE;
  function redLight(p) {
    var id = C.jid[Math.floor(p.y) * N + Math.floor(p.x)];
    if (id >= 0 && G.inJ !== id) { var J = C.junc[id], dir = ((Math.round(p.a / (Math.PI / 2)) % 4) + 4) % 4; G.entry = J.sig ? { st: sigOf(J)[dir % 2 ? 'ew' : 'ns'], a: p.a } : null; }
    if (id < 0 && G.inJ >= 0 && G.entry) { var d = ((p.a - G.entry.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      var right = d > Math.PI / 4 && d < Math.PI * .8, left = d < -Math.PI / 4 && d > -Math.PI * .8, J0 = C.junc[G.inJ], st0 = G.entry.st;
      /* where there is a left arrow: no left on the straight green, no straight on the arrow (it is a red for going straight) */
      var wrong = st0 === 'R' && !right ? '신호위반' : J0 && J0.kind === 'AA' && left && st0 === 'G' ? '좌회전 신호위반 · 좌회전은 화살표가 켜질 때' : J0 && J0.kind === 'AA' && !left && !right && (st0 === 'L' || st0 === 'LY') ? '신호위반 · 좌회전 화살표에 직진' : '';
      if (wrong) { G.money -= FINE_RED; G.fines = (G.fines || 0) + 1; if (p.occ) p.occ.red = (p.occ.red || 0) + 1; MT.career && MT.career.fine(FINE_RED); toast(wrong + ' · 무인 단속 카메라에 찍혔습니다 · 과태료 ' + MT.won(FINE_RED), 3.5); MT.ui && MT.ui.flash && MT.ui.flash(); MT.sound && MT.sound('camera'); }
      G.entry = null; }
    G.inJ = id;
  }
  function nearPlace(kind, r) { return C.places.some(function (pl) { return pl.kind === kind && Math.hypot(pl.x - G.car.x, pl.y - G.car.y) < r; }); }
  function board(f) {
    var p = G.car; G.fares.splice(G.fares.indexOf(f), 1);
    p.occ = { dest: f.dest, dk: f.dk, dist: 0, secs: 0, slow: 0, fare: FARE.base, sur: surcharge(G.clock), sp: f.sp, start: G.clock };
    G.route = route(p.x, p.y, f.dk.rx, f.dk.ry); G.routeT = 1.5;
    toast('손님 탑승 · "' + (C.townOf && f.dest.town !== C.townOf(p.x, p.y) && MT.towns[f.dest.town] ? MT.towns[f.dest.town].name + ' ' : '') + f.dest.name + '까지 가 주세요"' + (p.occ.sur ? ' · 심야 할증 ' + Math.round(p.occ.sur * 100) + '%' : ''), 3.5); MT.sound && MT.sound('door');
  }
  function dropOff() {
    var p = G.car, o = p.occ, fare = Math.round(o.fare / 100) * 100, note = ''; G.trips++; p.occ = null; G.route = null;
    if (MT.career) note = MT.career.fare(fare, o); else G.money += fare;   /* career.js: to the company or to the wallet, and the passenger's rating */
    G.peds.push({ x: o.dk.x, y: o.dk.y, d: (Math.random() * 4) | 0, sp: o.sp, t: 0, v: .6 });
    toast('도착 · ' + MT.won(fare) + ' (' + (o.dist / 1000).toFixed(1) + ' km)' + (note ? ' · ' + note : ''), 3.5); MT.sound && MT.sound('coin');
  }
  function refuel() { var need = 1 - G.fuel, cost = Math.round(need * 60 * 1100 / 10) * 10; if (MT.career && MT.career.companyPaysFuel()) { G.fuel = 1; toast('LPG 충전 · 회사 카드 결제 (' + MT.won(cost) + ')', 2.5); return; } if (MT.career) cost = MT.career.fuelCost(cost); if (G.money < cost) { toastOnce('충전할 돈이 모자랍니다', 2); return; } G.money -= cost; G.fuel = 1; toast('LPG 충전 · ' + MT.won(cost), 2.5); }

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
    MT.view.frame(G, dt); MT.audio && MT.audio.update(G, dt); MT.ui && MT.ui.hud(G, C); MT.ui && MT.ui.cab && MT.ui.cab(G); requestAnimationFrame(frame);
  }
  MT.sim = function (sec) { for (var i = 0; i < sec * 60; i++) step(1 / 60); };   // tests: run the world without drawing
  MT.drawOnce = function () { MT.view.frame(G, 0); };
  MT.route = route; MT.fare = FARE; MT.surcharge = surcharge;
})();
