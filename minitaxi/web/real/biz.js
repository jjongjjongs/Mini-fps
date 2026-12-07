// biz.js — the taxi business on the real map of Seoul: the title screen, passengers hailing at the kerb, the route to where
// they are going, the meter (Seoul's mid-size taxi fare), the money and the save; the pause and update screens.
//
// The fare: Seoul mid-size taxi from 1 February 2023 (서울특별시 택시요금 조정, seoul.go.kr): 4,800 won for the first 1.6 km,
// then 100 won per 131 m, or per 30 s while slower than 15.72 km/h (time and distance together, 시간·거리 병산); the night
// surcharge 20 % from 22 to 23 h and from 2 to 4 h, 40 % from 23 to 2 h. Here the map is real size, so the meter counts the
// metres driven and the seconds as they pass.
//
// The save is the one the old pixel-city game used (localStorage 'minitaxi.save.v1'): its money, trips and kilometres go
// on; its career (shifts, the garage, the licence, the company) is kept as it was, to be brought over to this map later.
'use strict';
window.RR = window.RR || {};
(function () {
  var $ = function (id) { return document.getElementById(id); }, KEY = 'minitaxi.save.v1';
  /* the game pays twice the real fare (FARE_K): 9,600 won for the first 1.6 km, then 200 won per 131 m or 30 s - the steps
     and the surcharges are Seoul's, only the money is doubled */
  var FARE_K = 2, FARE = { base: 4800 * FARE_K, baseM: 1600, stepM: 131, stepS: 30, step: 100 * FARE_K, slowMs: 15.72 / 3.6 };
  function night(min) { var h = ((min / 60) % 24 + 24) % 24; return h >= 23 || h < 2 ? .4 : h >= 22 || (h >= 2 && h < 4) ? .2 : 0; }
  /* 시계외 할증: 20 % on the way driven outside Seoul (서울시 택시요금 체계: 시내에서 출발하여 시 경계를 벗어나는 모든 시계외
     구간; 광명시 is in Seoul's taxi zone (통합사업구역), so not outside), with the night surcharge at most 60 % together
     (서울시 교통분야 누리집 1659). Not marked: 위례신도시's shared zone is not marked - its part outside Seoul counts as outside */
  var ZONE = { 2297418: 1, 2409171: 1 };
  function outside() { var t = RR.taxi, A = t && window.REGION && REGION.areaAt ? REGION.areaAt(t.x, t.y) : null; return !!(REGION && REGION.index && REGION.index.areas) && !REGION.index.fake && !(A && ZONE[A.id]); }   /* (the made-up city: no city limits inside it) */
  function surcharge(min) { return Math.min(.6, night(min) + (outside() ? .2 : 0)); }
  function won(n) { return Math.round(n).toLocaleString('ko-KR') + '원'; }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  var saved = load(), G = { money: 0, trips: 0, km: 0, today: 0, todayTrips: 0 };
  if (saved) { G.money = saved.money || 0; G.trips = saved.trips || 0; G.km = saved.km || 0; }
  var carried = !!(window.REGION && REGION.carried), START = 300000;   /* a new game starts with 300,000 won saved up, as the old one did */

  // ---------- screens: title, pause, update ----------
  var cur = null, playing = false;
  /* a screen's card shrinks to fit a short screen (a phone held sideways), as the old title did */
  function fit() { ['s-title', 's-pause', 's-upd'].forEach(function (id) { var sc = $(id); if (sc.hidden) return; var c = sc.firstElementChild; c.style.zoom = 1; var r = c.getBoundingClientRect(), k = Math.min(1, (innerHeight - 12) / r.height, (innerWidth * .92) / r.width); c.style.zoom = Math.max(.4, k).toFixed(3); }); }
  /* the driving screen's scale: 1 on a phone held sideways, down to 0.6 in a window narrower than 844 or lower than 390
     CSS pixels (the split screen) */
  function hudK() { var k = Math.max(.6, Math.min(1, innerWidth / 844, innerHeight / 390)); document.documentElement.style.setProperty('--k', k.toFixed(3)); }
  hudK(); addEventListener('resize', function () { hudK(); setTimeout(fit, 50); }); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  function show(id) { setTimeout(fit, 0); cur = id; ['s-title', 's-pause', 's-upd'].forEach(function (s) { $(s).hidden = s !== id; }); document.body.classList.toggle('intitle', id === 's-title' || (!playing && id === 's-upd')); }
  var st = document.createElement('style'); st.textContent = 'body.intitle .btn, body.intitle #wheel, body.intitle .pedal, body.intitle #info, body.intitle #meter, body.intitle #money, body.intitle #mini, body.intitle #guide, body.intitle #act { display: none !important; }'; document.head.appendChild(st);
  function titleLabels() { var s = load(); $('go-cont').hidden = !s; if (s) $('go-cont').textContent = '이어서 운행 · ' + won(s.money || 0); }
  titleLabels();
  var ready = function () { return window.RR && RR.ready; };
  function setLoading() { setTimeout(fit, 0); var r = ready(); ['go-cont', 'go-new', 'go-drive'].forEach(function (id) { $(id).disabled = !r; $(id).style.opacity = r ? 1 : .55; }); if (!r) $('up-state').textContent = '한빛시 지도를 불러오는 중…'; else if ($('up-state').textContent === '서울 지도를 불러오는 중…') $('up-state').textContent = ''; }
  function play() { if (!ready()) return; playing = true; show(null); RR.setCam(camPref()); RR.paused = false; save(); }
  /* two games on one map: 택시 운행 (passengers and the meter, in Seoul and Gyeonggi) and 드라이브 (no passengers, anywhere
     in the country) */
  RR.mode = RR.mode || 'taxi';
  function setMode(m) { RR.mode = m; document.body.classList.toggle('drive', m === 'drive'); if (m === 'drive') { if (RR.clearCars) RR.clearCars(); } else if (RR.fillCars && RR.cars && !RR.cars.length) RR.fillCars();   /* a drive: no other cars */ if (m === 'drive') { occ = null; clearFares(); clearRoute(); destMark(null); dest = null; } }
  $('go-cont').addEventListener('click', function () { var was = RR.mode, s0 = load(), p0 = s0 && s0.pos; setMode('taxi'); if (was === 'drive') RR.mode = 'drive'; play(); RR.mode = 'taxi'; if (was === 'drive') goTo(p0); });   /* after a drive: back where the taxi was left (read before play() saves, which would keep the drive's place as the taxi's) */   /* after a drive: back where the taxi was left */
  $('dmb').addEventListener('click', function () { if (RR.drive) RR.drive.open(); });
  $('go-drive').addEventListener('click', function () { if (!ready()) return; var tp = RR.mode !== 'drive' && RR.taxi ? { x: RR.taxi.x + REGION.X0, y: RR.taxi.y + REGION.Y0 } : null; if (tp) save(); setMode('drive'); play(); var d0 = loadDrive(); if (d0) goTo(d0, '지난 드라이브를 멈춘 곳에서 이어서 달려요'); else toast('드라이브 · 손님 없이 전국 어디든 달려 보세요', 2.5); });
  $('go-new').addEventListener('click', function () { if (!ready()) return; setMode('taxi'); var s = load(); G.money = START; G.trips = 0; G.km = 0; G.today = 0; G.todayTrips = 0; occ = null; clearFares(); clearRoute(); destMark(null); RR.career && RR.career.reset();
    try { localStorage.setItem(KEY, JSON.stringify({ money: START, trips: 0, km: 0, v: 4, biz: RR.career ? RR.career.save() : null })); } catch (e) {} if (s) toast('새로 시작합니다 · 모아 둔 돈 ' + won(START), 2.5); play(); });
  $('back').addEventListener('click', function () { openPause(); });
  /* how much memory this phone's browser gives the game and how much it uses (to judge building the next region ahead
     while the last one is still kept), and how long the last region change took */
  function memLine() { var m = performance.memory, out = []; if (m) out.push('메모리 ' + Math.round(m.usedJSHeapSize / 1048576) + ' / 한도 ' + Math.round(m.jsHeapSizeLimit / 1048576) + ' MB'); if (navigator.deviceMemory) out.push('기기 램 약 ' + navigator.deviceMemory + ' GB');
    if (window.REGION && REGION.lastSwap) out.push('구역 넘어가기 ' + (REGION.lastSwap / 1000).toFixed(1) + '초' + (REGION.lastJob ? ' (미리 만들며 가장 긴 끊김 ' + REGION.lastJob.maxStep + 'ms)' : '')); var PF = RR.prof; if (PF && PF.n > 300) { var nm = ['차', '건물', '게임', '그리기', '미리만들기'], cnt = {}; PF.long.forEach(function (l) { var bi = 0; for (var i = 1; i < 5; i++) if (l[i + 1] > l[bi + 1]) bi = i; var k = l[bi + 1] > l[0] * .4 ? nm[bi] : '기타'; cnt[k] = (cnt[k] || 0) + 1; });
      out.push('끊김(최근 ' + PF.long.length + '회) ' + (Object.keys(cnt).map(function (k) { return k + ' ' + cnt[k]; }).join(', ') || '없음')); }   /* what held up the slow frames (real.js RR.prof) */
    return out.join(' · '); }
  function openPause() { save(); $('p-stat').textContent = '운행 ' + G.trips + '회 · ' + won(G.money) + ' · ' + G.km.toFixed(1) + ' km'; $('p-mem').textContent = memLine(); RR.paused = true; show('s-pause'); }
  $('p-go').addEventListener('click', function () { RR.paused = false; show(null); });
  $('p-gar').addEventListener('click', function () { show(null); document.body.classList.add('ingar'); RR.career.open('perf'); });
  $('p-co').addEventListener('click', function () { show(null); document.body.classList.add('ingar'); RR.career.open('co'); });
  $('p-title').addEventListener('click', function () { saveDrive(); save(); titleLabels(); playing = false; RR.paused = false; show('s-title'); });
  var camPref = function () { return $('cam').textContent === '뒤에서' ? 'cab' : 'chase'; };
  /* the Android back key (MainActivity asks SV.back): out of a screen, else into the pause screen; on the title, let the app close */
  window.SV = window.SV || {};
  SV.back = function () { if (BM.open) { bigClose(); return true; } if (TY.on && !(RR.career && RR.career.isOpen())) { boss(false); return true; } if (RR.career && RR.career.isOpen()) { RR.career.close(); return true; } if (cur === 's-upd') { show(playing ? null : 's-title'); return true; } if (cur === 's-pause') { RR.paused = false; show(null); return true; } if (cur === 's-title') return false; if (playing) { openPause(); return true; } return false; };
  document.addEventListener('visibilitychange', function () { if (document.hidden) { save(); if (playing && cur === null) openPause(); } });

  // the in-app update (Android: window.MiniUpdate; events come back through SV.upd.on) - as on the old title
  var MU = window.MiniUpdate, upd = { meta: null, phase: 'idle' }, mine = {};
  if (MU) { try { mine = JSON.parse(MU.version() || '{}'); } catch (e) {} $('go-upd').hidden = false; $('ver').textContent = mine.name ? 'v' + mine.name : ''; setTimeout(function () { MU.check(); }, 600); }
  function kb(n) { return Math.round(n / 1024).toLocaleString('ko-KR') + ' KB'; }
  function updShow(phase, msg) { var m = upd.meta || {}; upd.phase = phase; $('u-cur').textContent = '지금 ' + (mine.name || ''); $('u-title').textContent = m.versionName || ''; $('u-size').textContent = m.size ? '약 ' + kb(m.size) : '';
    var ul = $('u-notes'); ul.textContent = ''; (m.notes || []).slice(0, 4).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ul.appendChild(li); }); ul.hidden = phase !== 'notice'; $('u-prog').hidden = phase !== 'down';
    $('u-eye').textContent = { notice: '새 버전이 있습니다', down: '새 버전을 받는 중', ready: '받기 완료', installing: '설치하는 중', error: '업데이트 실패' }[phase];
    $('u-go').textContent = { notice: '지금 업데이트', down: '받는 중…', ready: '설치', installing: '설치 창을 확인해 주세요', error: '다시 확인' }[phase]; $('u-go').disabled = phase === 'down' || phase === 'installing';
    $('u-later').textContent = phase === 'down' ? '취소' : '나중에'; $('u-msg').textContent = msg || (phase === 'notice' ? '번 돈과 진행 상황은 그대로 남습니다.' : ''); show('s-upd'); }
  SV.upd = { on: function (ev, d) {
    if (ev === 'checked') { upd.meta = d; $('up-state').textContent = d.newer ? '새 버전 ' + d.versionName + ' 이 있습니다' : '최신 버전입니다'; if (d.newer && cur === 's-title') updShow('notice'); }
    else if (ev === 'progress') { if (upd.phase === 'down') { $('u-fill').style.width = d.pct + '%'; $('u-msg').textContent = d.pct + '% · ' + kb(d.done) + ' / ' + kb(d.total); } }
    else if (ev === 'ready') updShow('ready'); else if (ev === 'installing') updShow('installing');
    else if (ev === 'cancelled') { upd.phase = 'idle'; show(playing ? null : 's-title'); } else if (ev === 'error') { $('up-state').textContent = d.message; if (cur === 's-upd') updShow('error', d.message); } } };
  $('go-upd').addEventListener('click', function () { $('up-state').textContent = '확인하는 중…'; MU.check(); });
  $('u-go').addEventListener('click', function () { if (upd.phase === 'notice') { updShow('down'); MU.download(); } else if (upd.phase === 'ready') MU.install(); else if (upd.phase === 'error') { show('s-title'); MU.check(); } });
  $('u-later').addEventListener('click', function () { if (upd.phase === 'down' || upd.phase === 'ready') MU.cancel(); upd.phase = 'idle'; show(playing ? null : 's-title'); });

  if (carried) { playing = true; show(null); } else show('s-title');
  setLoading();
  var toastT = 0; function toast(t, s) { $('toast').textContent = t; $('toast').style.opacity = 1; toastT = s; } RR.toast = toast;

  // ---------- the save: money and progress, and where the taxi was (absolute metres in the Seoul tiles) ----------
  function save() { if (!ready() || RR.mode === 'drive') return;   /* a drive does not move the taxi's saved place */ var s = load() || {}; s.money = G.money; s.trips = G.trips; s.km = G.km; s.v = 4; delete s.career; delete s.fuel; if (RR.career) s.biz = RR.career.save();   /* the old game's working life is not kept */
    var t = TY.on && TY.home ? TY.home : RR.taxi; s.pos = { x: t.x + REGION.X0, y: t.y + REGION.Y0, a: t.a };   /* (in the boss's room: where the taxi was left) */ try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  setInterval(function () { if (playing) save(); }, 8000);
  /* the drive keeps its own place (the player asked: back where the last drive stopped), apart from the taxi's: every 3 s
     while driving, and on leaving for the title or the phone's home screen */
  var DKEY = 'minitaxi.drive.v1';
  function saveDrive() { var t = RR.taxi; if (!ready() || RR.mode !== 'drive' || !t || RR.carried || REGION.X0 == null) return; try { localStorage.setItem(DKEY, JSON.stringify({ x: t.x + REGION.X0, y: t.y + REGION.Y0, a: t.a })); } catch (e) {} }
  function loadDrive() { try { return JSON.parse(localStorage.getItem(DKEY) || 'null'); } catch (e) { return null; } }
  setInterval(function () { if (playing) saveDrive(); }, 3000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { saveDrive(); save(); } });
  /* going to a place kept for the other mode: carried there (as at a region's edge) when it is over 50 m off */
  function goTo(p, msg) { var t = RR.taxi; if (!p || !t || p.x == null || REGION.X0 == null) return; if (Math.hypot(p.x - (t.x + REGION.X0), p.y - (t.y + REGION.Y0)) < 50) return;
    if (RR.walk && RR.walking) RR.walk.in(); t.v = 0; REGION.carry(p.x - REGION.X0, p.y - REGION.Y0, p.a || 0, 0, RR.keepState ? RR.keepState() : null); if (msg) toast(msg, 2.5); }

  // ---------- waiting until the map is built ----------
  var driveT = 0, areaT = 0, wasOK = true, THR = window.THREE, occ = null, fares = [], route = null, routeMesh = null, dest = null, destM = null, groups = null, hash = null, nav = null, navMk = null, mini = null, miniT = 0, spawnT = 0, guideT = 0, rerouteT = 0, titleA = 0, lastV = 0, harshT = 0, lightsWas = null;
  (function wait() { if (!ready()) { setLoading(); return setTimeout(wait, 200); } setLoading(); init(); })();

  var bizGen = 0;
  function init() { bizGen = RR.gen;
    var sv = load(); RR.career.load(sv && sv.biz); RR.career.apply();
    var keep = REGION.start && REGION.start.keep; if (keep && keep.G) { G.today = keep.G.today || 0; G.todayTrips = keep.G.todayTrips || 0; }
    if (keep && keep.occ) { occ = keep.occ; var dx = occ.dest.ax - REGION.X0, dy = occ.dest.ay - REGION.Y0; setDest({ x: dx, y: dy, nm: occ.dest.nm }); }
    RR.keepState = function () { save(); return { G: { today: G.today, todayTrips: G.todayTrips }, occ: occ ? { E: occ.E, fare: occ.fare, steps: occ.steps, out: occ.out, t: occ.t, nm: occ.nm, dest: { ax: dest.x + REGION.X0, ay: dest.y + REGION.Y0, nm: dest.nm } } : null }; };
    buildMini(); RR.onFrame = frame;
    if (!playing) RR.setCam('free');
    if (occ) toast(occ.dest.nm + ' 쪽으로 계속 갑니다', 3);
  }

  // ---------- the road graph, by carriageway: a segment's lanes one way are one node (a lane change is free) ----------
  function gkey(L) { return L.seg.id + (L.rev ? 'r' : 'f'); }
  function buildGroups() { groups = {}; RR.lanes.forEach(function (L) { var k = gkey(L), g = groups[k] || (groups[k] = { k: k, lanes: [], len: L.len, out: {} }); g.lanes.push(L); });
    RR.lanes.forEach(function (L) { var g = groups[gkey(L)]; L.links.forEach(function (K) { var k2 = gkey(K.to); if (!g.out[k2] || K.len < g.out[k2].len) g.out[k2] = K; }); });
    hash = {}; RR.lanes.forEach(function (L) { for (var s = 0; s <= L.len; s += 4) { var q = RR.posOn(L, Math.min(s, L.len - .01)), c = Math.floor(q.x / 25) + ',' + Math.floor(q.y / 25); (hash[c] = hash[c] || []).push({ L: L, s: s, x: q.x, y: q.y, z: q.z || 0, hx: q.hx, hy: q.hy }); } }); }
  /* the lane point nearest (x, y); with a heading, only lanes going that way */
  /* (z: only lanes at about that height - the street under a raised road is not the road above it) */
  function nearLane(x, y, hx, hy, r, z) { var best = null, bd = (r || 40) * (r || 40), cx = Math.floor(x / 25), cy = Math.floor(y / 25), n = Math.ceil((r || 40) / 25);
    for (var i = -n; i <= n; i++) for (var j = -n; j <= n; j++) (hash[(cx + i) + ',' + (cy + j)] || []).forEach(function (q) { if (hx != null && q.hx * hx + q.hy * hy < .3) return; if (z != null && Math.abs(q.z - z) > 3) return; var d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < bd) { bd = d; best = q; } }); return best; }
  /* the shortest way from the lane point a to the lane point b (Dijkstra over carriageways), as a line with the turns marked */
  /* the cost of a way, as a navigator weighs it: metres, but a big road counts for less than a side street (it is
     faster and simpler to follow), and every turn costs as much as driving on - so the route keeps to the main roads and
     turns only where it pays (a left turn waits for its arrow; a U-turn more) */
  var ROADF = { motorway: .6, trunk: .65, primary: .75, secondary: .85, tertiary: 1, motorway_link: .8, trunk_link: .8, primary_link: .9, secondary_link: 1, tertiary_link: 1.1, unclassified: 1.5, residential: 1.7, living_street: 2.2, service: 2.5 };
  var TURNC = { '-1': 130, '1': 50, '2': 260 }, plainCost = false;   /* plainCost: metres only (for comparing, in tests) */
  function roadF(g) { return ROADF[g.lanes[0].seg.r.k] || 1.3; }
  /* 남산's closed roads (real.js): not driven in the taxi mode - unless the taxi is already on one, to drive out */
  var inside = false; function closed(g) { return RR.mode !== 'drive' && !inside && g && g.lanes[0].seg.r.ban; }
  function findRoute(a, b) { inside = !!a.L.seg.r.ban;
    var ka = gkey(a.L), kb2 = gkey(b.L), dist = {}, prev = {}, open = [ka]; dist[ka] = 0;
    while (open.length) { var bi = 0; for (var i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i; var k = open[bi]; open.splice(bi, 1); if (k === kb2) break;
      var g = groups[k]; for (var k2 in g.out) { if (closed(groups[k2])) continue; var K = g.out[k2], nd = dist[k] + (plainCost ? g.len + K.len : g.len * roadF(g) + K.len + (TURNC[K.turn] || 0) + (K.J && K.J.sig ? 8 : 0)); if (dist[k2] == null || nd < dist[k2]) { if (dist[k2] == null) open.push(k2); dist[k2] = nd; prev[k2] = k; } } }
    if (dist[kb2] == null) return null; var path = [kb2]; while (path[0] !== ka) path.unshift(prev[path[0]]);
    var line = [], marks = [], push = function (pts) { pts.forEach(function (p) { var l = line[line.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > .5) line.push([p[0], p[1], p[2] || 0]); }); };
    var lenOf = function () { var d = 0; for (var i = 1; i < line.length; i++) d += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return d; };
    if (path.length === 1) { if (b.s < a.s) return null; push(cutL(a.L, a.s, b.s)); }
    else for (var q = 0; q < path.length - 1; q++) { var K2 = groups[path[q]].out[path[q + 1]]; push(cutL(K2.from, q === 0 ? Math.min(a.s, K2.from.len) : 0, K2.from.len)); marks.push({ d: lenOf(), turn: K2.turn }); push(K2.pts.map(function (p, i) { return [p[0], p[1], RR.pathZ ? RR.pathZ(K2, K2.cum[i]) : 0]; })); if (q === path.length - 2) push(cutL(K2.to, 0, Math.min(b.s, K2.to.len))); }
    var cum = [0]; for (var c = 1; c < line.length; c++) cum.push(cum[c - 1] + Math.hypot(line[c][0] - line[c - 1][0], line[c][1] - line[c - 1][1]));
    return { line: line, cum: cum, marks: marks, len: cum[cum.length - 1], at: 0 }; }
  function cutL(L, s0, s1) { var out = []; for (var s = s0; s < s1; s += 3) { var p = RR.posOn(L, s); out.push([p.x, p.y, p.z || 0]); } var e = RR.posOn(L, Math.max(s0, Math.min(s1, L.len - .01))); out.push([e.x, e.y, e.z || 0]); return out; }

  // ---------- drawing: the route on the road, a passenger, the red pillar of light at the destination ----------
  function clearRoute() { if (routeMesh) { RR.scene().remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; } route = null; }
  /* the route on the road: yellow chevrons every 6 m along it, on a line smoothed over 12 m so a change of lane is a
     gentle drift, not a zig-zag across the lines (as a navigator's arrows on the road ahead) */
  function smoothLine(ln) { if (ln.length < 2) return ln.slice(); var R = [ln[0]], carry = 0;   /* a point every metre, then each the mean of the 13 round it */
    for (var i = 0; i < ln.length - 1; i++) { var a = ln[i], b = ln[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = 1 - carry; while (d <= l) { R.push([a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l, (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * d / l]); d += 1; } carry = l - (d - 1); }
    return R.map(function (p, i) { var x = 0, y = 0, n = 0; for (var j = Math.max(0, i - 6); j <= Math.min(R.length - 1, i + 6); j++) { x += R[j][0]; y += R[j][1]; n++; } return [x / n, y / n, p[2] || 0]; }); }
  function drawRoute() { if (routeMesh) { RR.scene().remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; } if (!route) return; var S = smoothLine(route.line), P = [], y = .13;
    var bar = function (ax, ay, bx, by, w, z) { var y = .13 + (z || 0); var dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2; P.push(ax - nx, y, ay - ny, bx - nx, y, by - ny, bx + nx, y, by + ny, ax - nx, y, ay - ny, bx + nx, y, by + ny, ax + nx, y, ay + ny); };
    for (var i = 6; i < S.length - 2; i += 6) { var a = S[i - 1], b = S[Math.min(S.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, hx = dx / l, hy = dy / l, c = S[i], tip = [c[0] + hx * .6, c[1] + hy * .6];
      [-1, 1].forEach(function (sg) { bar(c[0] - hx * .5 + hy * sg * .75, c[1] - hy * .5 - hx * sg * .75, tip[0], tip[1], .32, c[2]); }); }
    var g = new THR.BufferGeometry(); g.setAttribute('position', new THR.Float32BufferAttribute(P, 3));
    routeMesh = new THR.Mesh(g, new THR.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: .85, depthWrite: false, side: THR.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); routeMesh.renderOrder = 2; RR.scene().add(routeMesh); }
  var SHIRT = [0x3d6fb8, 0xc94a3a, 0x3f8f5a, 0xe0c050, 0x8a5ab0, 0x2b2b30, 0xe8e4dc, 0x6b4a32];
  function person(f) { var o = new THR.Group(), m = function (c) { return new THR.MeshLambertMaterial({ color: c }); }, bx = function (w, h, d, x, y, z, c) { var b = new THR.Mesh(new THR.BoxGeometry(w, h, d), m(c)); b.position.set(x, y, z); o.add(b); return b; };
    var sh = SHIRT[Math.floor(Math.random() * SHIRT.length)]; bx(.18, .8, .2, -.11, .4, 0, 0x2b2f3a); bx(.18, .8, .2, .11, .4, 0, 0x2b2f3a); bx(.5, .66, .28, 0, 1.13, 0, sh); bx(.28, .28, .28, 0, 1.62, 0, 0xe8c4a0); bx(.3, .1, .3, 0, 1.8, 0, 0x1d1b1a);
    bx(.12, .6, .14, -.31, 1.05, 0, sh); f.arm = bx(.12, .6, .14, .33, 1.62, 0, sh);   /* the right arm up: hailing */
    var mk = new THR.Mesh(new THR.OctahedronGeometry(.32), new THR.MeshBasicMaterial({ color: 0xffd23a })); mk.position.y = 2.6; o.add(mk); f.mk = mk;
    var pl = new THR.Mesh(new THR.CylinderGeometry(.45, .45, 16, 10, 1, true), new THR.MeshBasicMaterial({ color: 0xffc81e, transparent: true, opacity: .35, depthWrite: false, side: THR.DoubleSide, blending: THR.AdditiveBlending })); pl.position.y = 8; o.add(pl);   /* a yellow pillar of light over somebody hailing, seen over the street trees */
    o.position.set(f.x, RR.TH ? RR.TH(f.x, f.y) : 0, f.y); o.rotation.y = Math.atan2(f.fx, f.fy); RR.scene().add(o); f.o = o; }
  function destMark(p) { if (destM) { RR.scene().remove(destM); destM = null; } if (!p) return; destM = new THR.Mesh(new THR.CylinderGeometry(2.2, 2.2, 40, 18, 1, true), new THR.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: .35, depthWrite: false, side: THR.DoubleSide, blending: THR.AdditiveBlending }));
    destM.position.set(p.x, 20 + (RR.TH ? RR.TH(p.x, p.y) : 0), p.y); RR.scene().add(destM); }

  // ---------- passengers ----------
  function clearFares() { fares.forEach(function (f) { if (f.o) RR.scene().remove(f.o); }); fares = []; }
  /* somebody on the footway beside the kerb lane of an ordinary street (not a motorway, a slip road, a tunnel or a bridge), 80-350 m away */
  var taxiOK = function (x, y) { return !window.REGION || !REGION.taxiOK || REGION.taxiOK(x, y); };
  function spawnFare() { var t = RR.taxi;
    for (var tries = 0; tries < 40; tries++) { var a = Math.random() * 6.283, r = 80 + Math.random() * 270, q = nearLane(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, null, null, 40); if (!q || q.x < 60 || q.y < 60 || q.x > RR.D.w - 60 || q.y > RR.D.h - 60) continue; var L = q.L, k = L.seg.r.k;
      if (L.i !== L.n - 1 || /motorway|trunk|_link/.test(k) || L.seg.r.tn || L.seg.r.ban || q.z - (RR.TH ? RR.TH(q.x, q.y) : 0) > .3 || (RR.riverAt && RR.riverAt(q.x, q.y))) continue; if (q.s < 15 || q.s > L.len - 15) continue;
      var e = RR.LW / 2 + 1.1, x = q.x - q.hy * e, y = q.y + q.hx * e; if (RR.ground(x, y) !== 255 || !taxiOK(x, y)) continue; if (fares.some(function (o) { return Math.hypot(o.x - x, o.y - y) < 60; })) continue;
      var f = { x: x, y: y, fx: q.hy, fy: -q.hx, L: L, s: q.s, t: 0 }; person(f); fares.push(f); return; } }
  /* (not within 60 m of the region's edge: a road there may run only out of it, or come in from beyond with no way to it from inside) */
  /* a lane some way leads into (a kerb lane a road's turn-in does not reach - 세종대로20길's - has no route to it) */
  var enterable = function (L) { if (RR._inL !== RR.lanes) { RR._inL = RR.lanes; RR._inSet = new Set(); RR.lanes.forEach(function (M) { (M.links || []).forEach(function (K) { RR._inSet.add(K.to); }); }); } return RR._inSet.has(L); };
  function pickDest(from) { var D = RR.D, c = (D.pois || []).filter(function (p) { if (!p.nm) return false; var d = Math.hypot(p.x - from.x, p.y - from.y); return d > 500 && d < 1700; });
    for (var tries = 0; tries < 30; tries++) { var nm = null, x, y; if (c.length && Math.random() < .8) { var p = c[Math.floor(Math.random() * c.length)]; x = p.x; y = p.y; nm = p.nm; } else { var a = Math.random() * 6.283, r = 500 + Math.random() * 1100; x = from.x + Math.cos(a) * r; y = from.y + Math.sin(a) * r; }
      var up = RR.namsan && RR.mode !== 'drive' && Math.hypot(x - RR.namsan[0], y - RR.namsan[1]) < 450, q = up ? entrance(x, y) : nearLane(x, y, null, null, 45); if (up && q) { nm = 'N서울타워'; return { x: q.x - q.hy * (RR.LW / 2 + 1.1), y: q.y + q.hx * (RR.LW / 2 + 1.1), lx: q.x, ly: q.y, nm: nm, q: q, gate: true }; }   /* the top of 남산: its roads are closed, so the barrier */
      if (!q || q.x < 60 || q.y < 60 || q.x > D.w - 60 || q.y > D.h - 60 || !enterable(q.L) || q.L.i !== q.L.n - 1 || /motorway|_link/.test(q.L.seg.r.k) || q.L.seg.r.tn || q.z - (RR.TH ? RR.TH(q.x, q.y) : 0) > .3 || !taxiOK(q.x, q.y)) continue; var rd = q.L.seg.r.nm;
      var gate = null; if (q.L.seg.r.ban && RR.mode !== 'drive') { gate = entrance(q.x, q.y); if (!gate) continue; nm = RR.namsan && Math.hypot(x - RR.namsan[0], y - RR.namsan[1]) < 450 ? 'N서울타워' : nm; q = gate; }   /* up 남산: let off at the barrier */
      var e = RR.LW / 2 + 1.1; return { x: q.x - q.hy * e, y: q.y + q.hx * e, lx: q.x, ly: q.y, nm: nm || (rd ? rd + ' 근처' : '저기 길가'), q: q, gate: !!gate }; } return null; }
  /* where a passenger for the top of 남산 gets out: on the open road just short of the barrier nearest the place */
  function entrance(x, y) { var G = (RR.gates || []).slice().sort(function (a, b) { return Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y); })[0]; if (!G) return null;
    for (var d = 14; d < 60; d += 6) { var q = nearLane(G.x - G.hx * d, G.y - G.hy * d, null, null, 12); if (q && !q.L.seg.r.ban && q.L.seg.r.k !== 'service') return q; } return null; }
  function setDest(d) { dest = d; destMark(d); rerouteT = 0; }
  /* the way to the depot (null: no more): the road by it, its name; the pillar over it as over a passenger's place */
  function navTo(d) { if (!d) { nav = null; if (!occ) destMark(null); navMk = null; clearRoute(); return; } if (!groups) buildGroups();
    var q = nearLane(d.x, d.y, null, null, 120); if (!q) { toast('차고지로 가는 길을 찾지 못했어요', 3); return; }
    nav = { x: q.x - q.hy * (RR.LW / 2 + 1.1), y: q.y + q.hx * (RR.LW / 2 + 1.1), lx: q.x, ly: q.y, q: q, nm: d.nm, depot: true }; navMk = null; rerouteT = 0; route = null;
    toast(d.nm + '로 길안내를 시작해요' + (occ ? ' (손님을 내려 드린 뒤)' : ''), 3); }
  /* a destination the taxi can reach without leaving the region (a one-way street fed only from outside it is not one) */
  function reachableDest(t) { var a = nearLane(t.x, t.y, Math.sin(t.a), -Math.cos(t.a), 30, t.z || 0) || nearLane(t.x, t.y, Math.sin(t.a), -Math.cos(t.a), 30), d = null;   /* (its height not yet settled: the lane under it whatever its height) */ for (var i = 0; i < 12; i++) { d = pickDest(t); if (!d || !a) return d; if (findRoute(a, d.q)) return d; } return d; }
  function board(f) { var t = RR.taxi, d = reachableDest(t); if (!d) return; fares.splice(fares.indexOf(f), 1); RR.scene().remove(f.o);
    occ = { E: 0, fare: Math.round(FARE.base * (1 + night(clock()))), steps: 0, t: 0, nm: d.nm, dest: d, k0: t.knocks || 0, harsh: 0 }; setDest(d); RR.sound && RR.sound('door');
    toast('손님: "' + d.nm + (d.nm.slice(-2) === '근처' ? '로' : '(으)로') + ' 가 주세요"' + (d.gate ? ' · 남산은 일반 차량 통행제한이라 입구에서 내려 드려요' : ''), d.gate ? 6 : 4); }
  function dropOff() { var fare = Math.round(occ.fare / 100) * 100; G.money += fare; G.trips++; G.todayTrips++; G.today += fare; G.km += occ.E / 1000;
    var stars = RR.career.ride({ knocks: (RR.taxi.knocks || 0) - (occ.k0 || 0), harsh: occ.harsh || 0 }); toast('도착 · 요금 ' + won(fare) + (night(clock()) ? ' (심야 할증)' : '') + (occ.out ? ' (시계외 할증)' : '') + ' · ' + (occ.E / 1000).toFixed(1) + ' km · 손님 평점 ' + stars, 4); occ = null; dest = null; destMark(null); navMk = null; clearRoute(); RR.sound('coin'); save(); }
  function clock() { return RR.hold != null ? RR.hold : RR.clock; }

  // ---------- the minimap: the region's roads once; the taxi, the route, fares and the destination on it ----------
  function buildMini() { var D = RR.D, k = .25, c = document.createElement('canvas'); c.width = Math.ceil(D.w * k); c.height = Math.ceil(D.h * k); var x = c.getContext('2d'); x.fillStyle = '#2a2f37'; x.fillRect(0, 0, c.width, c.height);
    var poly = function (r, col) { x.fillStyle = col; x.beginPath(); r.forEach(function (p, i) { if (i) x.lineTo(p[0] * k, p[1] * k); else x.moveTo(p[0] * k, p[1] * k); }); x.closePath(); x.fill(); };
    (D.parks || []).forEach(function (r) { poly(r, '#3d5a35'); }); (D.water || []).forEach(function (r) { poly(r, '#2f5f8c'); }); (D.islands || []).forEach(function (r) { poly(r, '#3d5a35'); });
    x.lineCap = 'round'; x.strokeStyle = '#8a8f99'; RR.segs.forEach(function (s) { x.lineWidth = Math.max(1, s.w * k * .8); x.beginPath(); s.pts.forEach(function (p, i) { if (i) x.lineTo(p[0] * k, p[1] * k); else x.moveTo(p[0] * k, p[1] * k); }); x.stroke(); });
    mini = { c: c, k: k, x: $('mini').getContext('2d') }; }
  function drawMini() { var t = RR.taxi, m = mini, x = m.x, W = 104, k = m.k, sx = t.x * k - W / 2, sy = t.y * k - W / 2, P = function (px, py) { return [px * k - sx, py * k - sy]; };
    x.fillStyle = '#20242b'; x.fillRect(0, 0, W, W); x.drawImage(m.c, -sx, -sy);
    if (route) { x.strokeStyle = '#ffd23a'; x.lineWidth = 2; x.beginPath(); route.line.forEach(function (p, i) { var q = P(p[0], p[1]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.stroke(); }
    fares.forEach(function (f) { var q = P(f.x, f.y); x.fillStyle = '#000'; x.fillRect(q[0] - 3, q[1] - 3, 6, 6); x.fillStyle = '#ffd23a'; x.fillRect(q[0] - 2, q[1] - 2, 4, 4); });
    var dp0 = RR.career.depot && RR.career.depot(); if (dp0) { var qd = P(dp0.x, dp0.y); if (qd[0] > -6 && qd[1] > -6 && qd[0] < W + 6 && qd[1] < W + 6) { x.fillStyle = '#000'; x.fillRect(qd[0] - 4, qd[1] - 4, 8, 8); x.fillStyle = '#4aa8ff'; x.fillRect(qd[0] - 3, qd[1] - 3, 6, 6); } }
    if (dest) { var q = P(dest.x, dest.y); q = [Math.max(4, Math.min(W - 4, q[0])), Math.max(4, Math.min(W - 4, q[1]))]; x.fillStyle = '#000'; x.fillRect(q[0] - 4, q[1] - 4, 8, 8); x.fillStyle = '#ff4a3a'; x.fillRect(q[0] - 3, q[1] - 3, 6, 6); }
    x.save(); x.translate(W / 2, W / 2); x.rotate(t.a); x.fillStyle = '#000'; x.beginPath(); x.moveTo(0, -7); x.lineTo(5, 5); x.lineTo(-5, 5); x.fill(); x.fillStyle = '#e8913a'; x.beginPath(); x.moveTo(0, -5); x.lineTo(3.5, 3.5); x.lineTo(-3.5, 3.5); x.fill(); x.restore(); }
  /* ---------- the whole city's map: a tap on the minimap opens it over the screen (the game waits meanwhile); drag to
     look round, pinch (or the mouse wheel) to zoom, ✕ (or the phone's back) to close. The city drawn once at 2 px a
     metre's half (roads at their widths, buildings, parks, the river), and over it as it is now: the route, the
     passengers waiting, the destination, the taxi; the districts', main roads' and places' names as there is room ---------- */
  var BM = { open: false }, BIGK = { townhall: 1, station: 1, attraction: 1, park: 1, hospital: 2, school: 2, marketplace: 2, police: 2, fire_station: 2, post_office: 2, library: 2, bus_station: 2, theatre: 2, hotel: 2, apartments: 2 };
  (function () { var st2 = document.createElement('style'); st2.textContent = '#bm { position: fixed; left: 0; top: 0; right: 0; bottom: 0; z-index: 20; background: #1b1f25; touch-action: none; } #bm-c { display: block; width: 100%; height: 100%; touch-action: none; } #bm .btn { z-index: 21; } #bm-x { right: calc(10px + env(safe-area-inset-right)); top: 8px; font-size: 22px; width: 50px; height: 50px; padding: 0; } #bm-me { right: calc(70px + env(safe-area-inset-right)); top: 8px; height: 50px; } #bm-t { position: fixed; left: calc(10px + env(safe-area-inset-left)); top: 8px; z-index: 21; font-size: 15px; padding: 8px 12px; background: rgba(20,22,28,.7); border-radius: 8px; } #mini { cursor: pointer; }';
    document.head.appendChild(st2); document.body.insertAdjacentHTML('beforeend', '<div id="bm" hidden><canvas id="bm-c"></canvas><div id="bm-t">지도 · 끌어서 보기 · 두 손가락으로 확대</div><button id="bm-me" class="btn">택시 위치</button><button id="bm-x" class="btn">✕</button></div>'); })();
  function bigBase() { var D = RR.D, k = .5, c = document.createElement('canvas'); c.width = Math.ceil(D.w * k); c.height = Math.ceil(D.h * k); var x = c.getContext('2d'); x.fillStyle = '#2a2f37'; x.fillRect(0, 0, c.width, c.height);
    var poly = function (r, col) { x.fillStyle = col; x.beginPath(); r.forEach(function (p, i) { if (i) x.lineTo(p[0] * k, p[1] * k); else x.moveTo(p[0] * k, p[1] * k); }); x.closePath(); x.fill(); };
    (D.woods || []).forEach(function (r) { poly(r, '#34502f'); }); (D.parks || []).forEach(function (r) { poly(r, '#3d5a35'); }); (D.plazas || []).forEach(function (r) { poly(r, '#3a3f47'); });
    (D.water || []).forEach(function (r) { poly(r, '#2f5f8c'); }); (D.islands || []).forEach(function (r) { poly(r, '#3d5a35'); }); (D.blds || []).forEach(function (b) { if (b.p && b.p.length > 2) poly(b.p, (b.H || b.h || 0) > 30 ? '#5b626d' : '#4a505a'); });
    x.lineCap = 'round'; x.lineJoin = 'round'; RR.segs.forEach(function (s) { var big = /^(motorway|trunk|primary|secondary)/.test(s.r.k); x.strokeStyle = s.r.tn ? '#6d727b' : s.r.br ? '#c9ced6' : big ? '#b4b9c2' : '#8a8f99'; x.setLineDash(s.r.tn ? [4, 3] : []); x.lineWidth = Math.max(1.2, s.w * k); x.beginPath(); s.pts.forEach(function (p, i) { if (i) x.lineTo(p[0] * k, p[1] * k); else x.moveTo(p[0] * k, p[1] * k); }); x.stroke(); }); x.setLineDash([]);
    /* the names: each main road's longest stretches (600 m apart), the places, the districts */
    var roads = {}; RR.segs.forEach(function (s) { if (!s.r.nm || !/^(primary|secondary|tertiary)$/.test(s.r.k) || s.len < 80) return; (roads[s.r.nm] = roads[s.r.nm] || []).push(s); });
    var rl = []; Object.keys(roads).forEach(function (nm) { var got = []; roads[nm].sort(function (a, b) { return b.len - a.len; }).forEach(function (s) { var m = s.pts[s.pts.length >> 1], m0 = s.pts[Math.max(0, (s.pts.length >> 1) - 1)], m1 = s.pts[Math.min(s.pts.length - 1, (s.pts.length >> 1) + 1)];
      if (got.some(function (g) { return Math.hypot(g[0] - m[0], g[1] - m[1]) < 600; })) return; var a = Math.atan2(m1[1] - m0[1], m1[0] - m0[0]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; got.push([m[0], m[1]]); rl.push({ x: m[0], y: m[1], a: a, nm: nm, len: s.len, big: s.r.k === 'primary' }); }); });
    var pl = (D.pois || []).filter(function (q) { return q.nm && BIGK[q.k]; }).map(function (q) { return { x: q.x, y: q.y, nm: q.nm, lv: BIGK[q.k] }; });
    var ar = []; ((window.REGION && REGION.index && REGION.index.areas) || []).forEach(function (A) { if (A.lv !== 6) return; A.rings.forEach(function (r) { var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; r.forEach(function (p) { var px = Math.max(0, Math.min(D.w, p[0] - REGION.X0)), py = Math.max(0, Math.min(D.h, p[1] - REGION.Y0)); x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }); if (x1 - x0 > 100 && y1 - y0 > 100) ar.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, nm: A.nm }); }); });
    return { c: c, k: k, rl: rl, pl: pl, ar: ar }; }
  function bigDraw() { BM.raf = 0; if (!BM.open) return; var cv = $('bm-c'), dpr = Math.min(2, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    var x = cv.getContext('2d'), D = RR.D, s = BM.s, ox = W / 2 - BM.cx * s, oy = H / 2 - BM.cy * s, P = function (px, py) { return [px * s + ox, py * s + oy]; }, t = RR.taxi;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#1b1f25'; x.fillRect(0, 0, W, H); x.imageSmoothingEnabled = true; x.drawImage(BM.base.c, ox, oy, D.w * s, D.h * s);
    if (route) { x.strokeStyle = '#000'; x.lineWidth = 6; x.lineJoin = 'round'; x.beginPath(); route.line.forEach(function (p, i) { var q = P(p[0], p[1]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.stroke(); x.strokeStyle = '#ffd23a'; x.lineWidth = 3.5; x.stroke(); }
    var used = [], free = function (a, b, c2, d) { if (used.some(function (u) { return a < u[2] && c2 > u[0] && b < u[3] && d > u[1]; })) return false; used.push([a, b, c2, d]); return true; };
    var txt = function (str, px, py, sz, col, ang) { x.save(); x.translate(px, py); if (ang) x.rotate(ang); x.font = '700 ' + sz + 'px Galmuri11, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.75)'; x.strokeText(str, 0, 0); x.fillStyle = col; x.fillText(str, 0, 0); x.restore(); };
    x.font = '700 22px Galmuri11, sans-serif'; BM.base.ar.forEach(function (a) { var q = P(a.x, a.y); txt(a.nm, q[0], q[1], Math.max(16, Math.min(34, s * 120)), 'rgba(255,255,255,.28)'); });
    BM.base.rl.forEach(function (r) { if (!r.big && s < .25) return; var q = P(r.x, r.y), sz = r.big ? 13 : 11; x.font = '700 ' + sz + 'px Galmuri11, sans-serif'; var w = x.measureText(r.nm).width; if (w > r.len * s * .9 || q[0] < -50 || q[1] < -50 || q[0] > W + 50 || q[1] > H + 50) return; var hw = Math.abs(Math.cos(r.a)) * w / 2 + 8, hh = Math.abs(Math.sin(r.a)) * w / 2 + 8; if (!free(q[0] - hw, q[1] - hh, q[0] + hw, q[1] + hh)) return; txt(r.nm, q[0], q[1], sz, r.big ? '#ffffff' : '#dfe3ea', r.a); });
    BM.base.pl.forEach(function (p) { if (p.lv > 1 && s < .3) return; var q = P(p.x, p.y); if (q[0] < -50 || q[1] < -50 || q[0] > W + 50 || q[1] > H + 50) return; x.font = '700 12px Galmuri11, sans-serif'; var w = x.measureText(p.nm).width; if (!free(q[0] - w / 2 - 4, q[1] - 16, q[0] + w / 2 + 4, q[1] + 6)) return; x.fillStyle = '#000'; x.fillRect(q[0] - 3.5, q[1] - 3.5, 7, 7); x.fillStyle = p.lv === 1 ? '#7fd1ff' : '#c9e7a8'; x.fillRect(q[0] - 2.5, q[1] - 2.5, 5, 5); txt(p.nm, q[0], q[1] - 10, 12, p.lv === 1 ? '#bfe6ff' : '#e6f2d8'); });
    fares.forEach(function (f) { var q = P(f.x, f.y); x.fillStyle = '#000'; x.fillRect(q[0] - 5, q[1] - 5, 10, 10); x.fillStyle = '#ffd23a'; x.fillRect(q[0] - 4, q[1] - 4, 8, 8); });
    if (dest) { var q = P(dest.x, dest.y); x.fillStyle = '#000'; x.fillRect(q[0] - 7, q[1] - 7, 14, 14); x.fillStyle = '#ff4a3a'; x.fillRect(q[0] - 5.5, q[1] - 5.5, 11, 11); txt(dest.nm || '목적지', q[0], q[1] - 16, 13, '#ffb3aa'); }
    (RR.cars || []).forEach(function (c) { if (!c.coCar || !c.q) return; var q = P(c.q.x, c.q.y); x.fillStyle = '#000'; x.fillRect(q[0] - 5, q[1] - 5, 10, 10); x.fillStyle = '#e8913a'; x.fillRect(q[0] - 4, q[1] - 4, 8, 8); if (free(q[0] - 18, q[1] - 19, q[0] + 18, q[1] - 5)) txt((c.coNo || '') + '호차', q[0], q[1] - 12, 11, '#ffd0a0'); });   /* the company's cars, by number */
    var dp = RR.career.depot && RR.career.depot(); if (dp) { var qd = P(dp.x, dp.y); BM.dq = qd; x.fillStyle = '#000'; x.beginPath(); x.arc(qd[0], qd[1], 13, 0, 6.3); x.fill(); x.fillStyle = nav ? '#ffd23a' : '#4aa8ff'; x.beginPath(); x.arc(qd[0], qd[1], 11, 0, 6.3); x.fill(); txt('P', qd[0], qd[1] + 1, 14, '#0d1a2a');
      txt(dp.nm + (nav ? ' · 안내 중 (누르면 취소)' : ' · 누르면 길안내'), qd[0], qd[1] - 22, 13, '#bfe0ff'); }   /* the depot: a tap on it starts (or stops) the way there */
    var tq = P(t.x, t.y); x.save(); x.translate(tq[0], tq[1]); x.rotate(t.a); x.scale(1.6, 1.6); x.fillStyle = '#000'; x.beginPath(); x.moveTo(0, -7); x.lineTo(5, 5); x.lineTo(-5, 5); x.fill(); x.fillStyle = '#e8913a'; x.beginPath(); x.moveTo(0, -5); x.lineTo(3.5, 3.5); x.lineTo(-3.5, 3.5); x.fill(); x.restore(); }
  function bigAsk() { if (!BM.raf) BM.raf = requestAnimationFrame(bigDraw); }
  function bigClamp() { var D = RR.D, fit = Math.min(innerWidth / D.w, innerHeight / D.h); BM.s = Math.max(fit * .9, Math.min(3, BM.s)); BM.cx = Math.max(0, Math.min(D.w, BM.cx)); BM.cy = Math.max(0, Math.min(D.h, BM.cy)); }
  function bigOpen() { if (!playing || cur || BM.open || !RR.D || !RR.segs) return; if (!BM.base || BM.forD !== RR.D) { BM.base = bigBase(); BM.forD = RR.D; } BM.open = true; BM.was = RR.paused; RR.paused = true; $('bm').hidden = false;
    var D = RR.D; BM.s = Math.min(innerWidth / D.w, innerHeight / D.h) * .98; BM.cx = D.w / 2; BM.cy = D.h / 2; BM.pt = {}; bigClamp(); bigAsk(); }   /* the whole city first */
  function bigClose() { if (!BM.open) return; BM.open = false; $('bm').hidden = true; RR.paused = BM.was; }
  $('mini').addEventListener('click', bigOpen); $('bm-x').addEventListener('click', bigClose); $('bm-me').addEventListener('click', function () { BM.cx = RR.taxi.x; BM.cy = RR.taxi.y; BM.s = Math.max(BM.s, .6); bigClamp(); bigAsk(); });
  (function () { var cv = $('bm-c'), zoomAt = function (px, py, f) { var W = innerWidth, H = innerHeight, wx = BM.cx + (px - W / 2) / BM.s, wy = BM.cy + (py - H / 2) / BM.s; BM.s *= f; bigClamp(); BM.cx = wx - (px - W / 2) / BM.s; BM.cy = wy - (py - H / 2) / BM.s; bigClamp(); bigAsk(); };
    var pts = function () { return Object.keys(BM.pt).map(function (k) { return BM.pt[k]; }); };
    cv.addEventListener('pointerdown', function (e) { try { cv.setPointerCapture(e.pointerId); } catch (er) {} BM.pt[e.pointerId] = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; BM.multi = Object.keys(BM.pt).length > 1 || BM.multi && Object.keys(BM.pt).length > 0; });
    cv.addEventListener('pointermove', function (e) { var p = BM.pt[e.pointerId]; if (!p) return; var ps = pts();
      if (ps.length === 1) { BM.cx -= (e.clientX - p.x) / BM.s; BM.cy -= (e.clientY - p.y) / BM.s; bigClamp(); bigAsk(); }   /* one finger: the map follows it */
      else if (ps.length >= 2) { var o = ps[0] === p ? ps[1] : ps[0], d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (d0 > 5) zoomAt((e.clientX + o.x) / 2, (e.clientY + o.y) / 2, d1 / d0); }   /* two: pinched in or out round the middle of them */
      p.x = e.clientX; p.y = e.clientY; });
    var up = function (e) { var p = BM.pt[e.pointerId]; delete BM.pt[e.pointerId]; if (!p) return; var tap = !BM.multi && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 10; if (!Object.keys(BM.pt).length) BM.multi = false;
      if (tap && BM.dq && Math.hypot(e.clientX - BM.dq[0], e.clientY - BM.dq[1]) < 30) { if (nav) { navTo(null); toast('길안내를 멈췄어요', 2); } else navTo(RR.career.depot()); bigAsk(); if (nav) setTimeout(bigClose, 350); } };   /* a tap (not a drag) on the depot */ cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (e) { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * .0015)); }, { passive: false });
    addEventListener('resize', function () { if (BM.open) { bigClamp(); bigAsk(); } }); })();
  RR.bigMap = { open: bigOpen, close: bigClose, isOpen: function () { return BM.open; }, view: function () { return { s: BM.s, cx: BM.cx, cy: BM.cy }; } };

  // ---------- every frame ----------
  var TURN = { '-1': '좌회전', '1': '우회전', '2': '유턴' };
  /* a new region built on the page (no reload): the old one's road graph, fares and marks are gone with it; the trip in
     hand goes on (region.js passed it over in REGION.start.keep) */
  function worldChanged() { bizGen = RR.gen; groups = null; hash = null; fares = []; route = null; routeMesh = null; destM = null; dest = null; occ = null;
    var keep = REGION.start && REGION.start.keep; if (keep && keep.occ) { occ = keep.occ; setDest({ x: occ.dest.ax - REGION.X0, y: occ.dest.ay - REGION.Y0, nm: occ.dest.nm }); }
    buildMini(); RR.career.apply(); if (!playing) RR.setCam('free'); }
  function frame(dt) { var t = RR.taxi; if (RR.gen !== bizGen) worldChanged();
    if (!groups) buildGroups();
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
    if (!playing) { cabC.hidden = true; titleA += dt * .12; RR.setCam('free'); RR.freeCam([t.x + Math.cos(titleA) * 16, 6, t.y + Math.sin(titleA) * 16], [t.x, 1.2, t.y]); return; }
    if (RR.paused) { cabC.hidden = true; return; }
    RR.career.tick(dt);
    if (TY.on) { bossFrame(dt); return; }   /* the boss's room: no passengers, no driving */
    if (lightsWas !== null && !!RR.lightsOn !== lightsWas) toast(RR.lightsOn ? (RR.rain > .45 ? '비가 와서 전조등을 켰어요' : '어두워져서 전조등을 켰어요') : '밝아져서 전조등을 껐어요', 2.5); lightsWas = !!RR.lightsOn;
    /* hard braking with a passenger (over 6.5 m/s2 from above 18 km/h) loses a star or so */
    if (occ) { var dec = (lastV - t.v) / dt; harshT -= dt; if (dec > 6.5 && lastV > 5 && harshT <= 0) { occ.harsh++; harshT = 2; } } lastV = t.v;
    // fares: up to four waiting near; the far ones go home
    if (RR.mode === 'taxi') { areaT -= dt; if (areaT <= 0) { areaT = 2; var ok = taxiOK(t.x, t.y); if (!ok && wasOK) toast('택시 운행 구역(서울·경기) 밖이에요 · 여기선 손님이 없어요', 3); wasOK = ok; } }
    if (RR.mode === 'drive') { G.dkm = (G.dkm || 0) + Math.abs(t.v) * dt / 1000; if (fares.length) clearFares(); spawnT = 1e9; } else if (spawnT > 1e8) spawnT = 0;   /* no passengers on a drive */
    spawnT -= dt; if (spawnT <= 0) { spawnT = 1.5; fares = fares.filter(function (f) { if (Math.hypot(f.x - t.x, f.y - t.y) > 500) { RR.scene().remove(f.o); return false; } return true; }); if (!occ && fares.length < RR.career.hails()) spawnFare(); }
    fares.forEach(function (f) { f.t += dt; f.arm.rotation.z = Math.sin(f.t * 6) * .35; f.mk.rotation.y += dt * 2; f.mk.position.y = 2.6 + Math.sin(f.t * 3) * .12; });
    var slow = Math.abs(t.v) < 1;
    if (!occ && slow) fares.some(function (f) { if (Math.hypot(f.x - t.x, f.y - t.y) < 6.5) { board(f); return true; } return false; });
    // the meter: metres while faster than 15.72 km/h, else seconds (30 s counted as 131 m); 100 won a step past the first 1.6 km
    if (occ) { var sp = Math.abs(t.v); occ.E += sp >= FARE.slowMs ? sp * dt : dt * FARE.stepM / FARE.stepS; occ.t += dt;
      var steps = Math.max(0, Math.floor((occ.E - FARE.baseM) / FARE.stepM)); while (occ.steps < steps) { occ.steps++; var sc = surcharge(clock()); if (outside()) occ.out = 1; occ.fare += FARE.step * (1 + sc); }
      if (dest && slow && Math.hypot(dest.x - t.x, dest.y - t.y) < 14) dropOff(); }
    // the route: to the destination with a passenger, else to the nearest fare; again when the taxi leaves it
    if (RR.mode === 'drive' && RR.drive) { if (RR.drive.active() && RR.drive.arrived()) { RR.drive.clear(); toast('목적지에 도착했어요', 3); } driveT -= dt; if (RR.drive.active() && RR.drive.off() > 250 && driveT <= 0) { driveT = 10; RR.drive.reroute(); } }   /* the drive's way: arrived, or gone off it - found again */
    /* the depot, when asked for on the city map: after a passenger's ride, before the next fare; there, its screen opens */
    if (nav && !occ && slow && Math.hypot(nav.x - t.x, nav.y - t.y) < 18) { var nm0 = nav.nm; navTo(null); toast(nm0 + '에 도착했어요', 3); RR.paused = true; show(null); document.body.classList.add('ingar'); RR.career.open(RR.career.company() ? 'co' : 'perf'); }
    if (!occ && navMk !== nav) { navMk = nav; destMark(nav); }
    var goal = RR.mode === 'drive' ? (RR.drive ? RR.drive.goal() : null) : occ && dest ? dest : nav ? nav : null; if (!goal && fares.length && RR.mode !== 'drive') { var nf = null; fares.forEach(function (f) { if (!nf || Math.hypot(f.x - t.x, f.y - t.y) < Math.hypot(nf.x - t.x, nf.y - t.y)) nf = f; }); goal = nf; }
    rerouteT -= dt; if (goal && rerouteT <= 0) { rerouteT = 1.5; var off = !route || route.goal !== goal || offRoute(t);
      if (off) { var hx = Math.sin(t.a), hy = -Math.cos(t.a), a = nearLane(t.x, t.y, hx, hy, 30, t.z || 0) || nearLane(t.x, t.y, hx, hy, 30), b = goal.q || nearLane(goal.lx != null ? goal.lx : goal.x, goal.ly != null ? goal.ly : goal.y, null, null, 30) || null;
        if (goal.L && !goal.q) b = { L: goal.L, s: goal.s }; route = a && b ? findRoute(a, b) : null; if (route) route.goal = goal; drawRoute(); } }
    if (!goal && route) clearRoute();
    // the guide: how far, and the next turn
    guideT -= dt; if (guideT <= 0) { guideT = .25; var g = $('guide'), txt = '';
      if (route) { var at = progress(t), left = Math.max(0, route.len - at), nxt = null; route.marks.some(function (mk) { if (mk.d > at + 2 && mk.turn !== 0) { nxt = mk; return true; } return false; });
        txt = (RR.mode === 'drive' && RR.drive && RR.drive.active() ? RR.drive.name() + ' · ' + dist(RR.drive.left()) : occ ? '목적지 ' + dest.nm + ' · ' + dist(left) : goal === nav && nav ? nav.nm + ' · ' + dist(left) : '손님 · ' + dist(left)) + (nxt && nxt.d - at < 400 ? ' · ' + dist(nxt.d - at) + ' 앞 ' + TURN[nxt.turn] : ''); }
      else if (occ && dest) txt = '목적지 ' + dest.nm + ' · 직선 ' + dist(Math.hypot(dest.x - t.x, dest.y - t.y));
      g.hidden = !txt; g.textContent = txt;
      if (RR.mode === 'drive') { $('m-st').textContent = '드라이브'; $('m-st').className = 'st'; $('m-fare').textContent = (G.dkm || 0).toFixed(1) + ' km'; $('m-to').textContent = RR.drive && RR.drive.active() ? RR.drive.name() : '손님 없이 자유롭게 달려요'; } else {
      $('m-st').textContent = occ ? '주행' + (outside() ? ' · 시계외' : night(clock()) ? ' · 할증' : '') : '빈차'; $('m-st').className = 'st' + (occ ? ' on' : ''); $('m-fare').textContent = occ ? won(Math.round(occ.fare / 100) * 100) : '-'; $('m-to').textContent = occ ? dest.nm : ''; }
      var cpm = RR.career.perMin(); $('money').textContent = won(G.money) + ' · 오늘 ' + G.todayTrips + '회' + (cpm ? ' · 회사 +' + won(cpm) + '/분' : ''); }
    miniT -= dt; if (miniT <= 0) { miniT = .2; drawMini(); } drawCab(); }
  /* ---------- the boss's room (사장실, as in 0.15): no driving - the city from high above, the company's cars among the
     traffic in its colours with their number and driver; a panel of every car (what it is doing now, its fares, the
     company's day) where a tap follows that car; the fares as the drivers take them; time at x1, x3, x6 ---------- */
  var TY = { on: false, follow: 0, cp: null, cl: null, labs: {} };
  (function () { var st3 = document.createElement('style'); st3.textContent = 'body.boss .btn, body.boss #wheel, body.boss .pedal, body.boss #info, body.boss #meter, body.boss #money, body.boss #mini, body.boss #guide, body.boss #act, body.boss #cab, body.boss #horn { display: none !important; }'
      + ' #ty { position: fixed; left: 0; top: 0; right: 0; bottom: 0; pointer-events: none; z-index: 6; } #ty > * { pointer-events: auto; }'
      + ' #ty .top { position: absolute; left: calc(10px + env(safe-area-inset-left)); top: 8px; font-size: 14px; padding: 6px 10px; background: rgba(16,19,25,.85); border: 2px solid #000; border-radius: 6px; }'
      + ' #ty .side { position: absolute; right: calc(8px + env(safe-area-inset-right)); top: 8px; bottom: 8px; width: min(290px, 40vw); background: rgba(16,19,25,.9); border: 3px solid #000; border-radius: 6px; padding: 8px; overflow-y: auto; }'
      + ' #ty h3 { margin: 0 0 4px; font-size: 15px; color: #f2a531; } #ty .car { padding: 6px; border-bottom: 1px solid #2a2f38; font-size: 13px; cursor: pointer; } #ty .car.on { background: #2b2414; outline: 2px solid #f2a531; }'
      + ' #ty .car .st { font-size: 11px; color: #9aa3ad; margin-top: 2px; } #ty .feed { position: absolute; left: calc(10px + env(safe-area-inset-left)); bottom: 62px; font-size: 13px; line-height: 1.6; color: #ffd27a; text-shadow: 1px 1px 0 #000, -1px -1px 0 #000; max-width: 52vw; }'
      + ' #ty .bot { position: absolute; left: calc(10px + env(safe-area-inset-left)); bottom: 10px; display: flex; gap: 6px; } #ty .bot button { font: inherit; font-size: 13px; padding: 8px 10px; border: 2px solid #000; border-radius: 5px; background: #2a2f38; color: #eee; } #ty .bot button.on { background: #f2a531; color: #111; }';
    document.head.appendChild(st3); document.body.insertAdjacentHTML('beforeend', '<div id="ty" hidden><div class="top" id="ty-top"></div><div class="side" id="ty-side"></div><div class="feed" id="ty-feed"></div><div class="bot" id="ty-bot"></div></div>');
    var bot = $('ty-bot'); [[1, '▶ ×1'], [3, '▶▶ ×3'], [6, '▶▶▶ ×6']].forEach(function (q) { var b = document.createElement('button'); b.textContent = q[1]; b.dataset.sp = q[0]; b.addEventListener('click', function () { RR.career.speed(q[0]); }); bot.appendChild(b); });
    var mg = document.createElement('button'); mg.textContent = '회사 관리'; mg.addEventListener('click', function () { boss(false, true); TY.ret = true; RR.paused = true; show(null); document.body.classList.add('ingar'); RR.career.open('co'); }); bot.appendChild(mg);
    var dv = document.createElement('button'); dv.textContent = '운전석으로'; dv.addEventListener('click', function () { boss(false); }); bot.appendChild(dv); })();
  function boss(on, keepSpeed) { var t = RR.taxi; if (on === TY.on) return; if (on && (!RR.career.company() || occ)) { toast(occ ? '손님을 모시는 중에는 사장실에 갈 수 없어요' : '택시회사를 세우면 사장실이 열려요', 3); return; }
    TY.on = on; document.body.classList.toggle('boss', on); $('ty').hidden = !on;
    if (on) { TY.home = { x: t.x, y: t.y, z: t.z, a: t.a }; RR.ghost = true; clearFares(); clearRoute(); destMark(null); navMk = null; TY.follow = 0; TY.cp = null; RR.paused = false; show(null); RR.setCam('free'); }
    else { RR.ghost = false; if (TY.home) { t.x = TY.home.x; t.y = TY.home.y; t.z = TY.home.z; t.a = TY.home.a; t.v = 0; } if (!keepSpeed) RR.career.speed(1); Object.keys(TY.labs).forEach(function (k) { RR.scene().remove(TY.labs[k]); }); TY.labs = {}; RR.setCam(camPref()); save(); } }
  function label(no, name) { var c = document.createElement('canvas'), x = c.getContext('2d'), s = no + '호차 ' + name; x.font = '700 26px Galmuri11, sans-serif'; var w = Math.ceil(x.measureText(s).width) + 20; c.width = w; c.height = 46;
    x.fillStyle = '#e8762c'; x.fillRect(0, 0, w, 36); x.beginPath(); x.moveTo(w / 2 - 8, 36); x.lineTo(w / 2 + 8, 36); x.lineTo(w / 2, 46); x.fill(); x.font = '700 26px Galmuri11, sans-serif'; x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(s, 10, 19);
    var sp = new THR.Sprite(new THR.SpriteMaterial({ map: new THR.CanvasTexture(c), depthTest: false, fog: false })); sp.scale.set(w / 46 * 2.6, 2.6, 1); sp.center.set(.5, 0); sp.renderOrder = 9; return sp; }
  function bossFrame(dt) { var t = RR.taxi, co = RR.career.company(); if (!co) { boss(false); return; }
    var cars = (RR.cars || []).filter(function (c) { return c.coCar && c.q; }), byNo = {}; cars.forEach(function (c) { byNo[c.coNo] = c; });
    /* the labels over the company's cars */
    var seen = {}; cars.forEach(function (c) { var d = co.fleet[c.coNo - 1]; if (!d) return; var key = c.coNo + d.name; seen[key] = 1; var L = TY.labs[key]; if (!L) { L = TY.labs[key] = label(c.coNo, d.name); RR.scene().add(L); } L.position.set(c.q.x, (c.q.z || 0) + 3.2, c.q.y); });
    Object.keys(TY.labs).forEach(function (k) { if (!seen[k]) { RR.scene().remove(TY.labs[k]); delete TY.labs[k]; } });
    /* the camera: high behind the followed car, or over the depot; the (unseen) taxi goes with it, so the traffic is round there */
    var f = TY.follow && byNo[TY.follow], dp = RR.career.depot(), tx, ty, tz, h;
    if (f) { tx = f.q.x; ty = f.q.y; tz = f.q.z || 0; h = 42; } else { tx = dp.x; ty = dp.y; tz = RR.TH ? RR.TH(dp.x, dp.y) : 0; h = 110; }
    var P = [tx - h * .35, tz + h, ty + h * .75], L2 = [tx, tz, ty], k = TY.cp ? Math.min(1, dt * 2.5) : 1; TY.cp = TY.cp ? TY.cp.map(function (v, i) { return v + (P[i] - v) * k; }) : P; TY.cl = TY.cl ? TY.cl.map(function (v, i) { return v + (L2[i] - v) * k; }) : L2;
    RR.setCam('free'); RR.freeCam(TY.cp, TY.cl); t.x = tx; t.y = ty; t.z = tz;
    /* the panel, the fares, the speed */
    guideT -= dt; if (guideT > 0) return; guideT = .25;
    var fl = co.fleet, ride = fl.filter(function (c) { return c.st === 'ride'; }).length, fares0 = fl.reduce(function (a, c) { return a + (c.fares || 0); }, 0);
    $('ty-top').innerHTML = '사장실 · ' + co.name + ' · 가진 돈 <b style="color:#ffd23a">' + won(G.money) + '</b>';
    var html = '<h3>' + co.name + '</h3><div style="font-size:12px;margin-bottom:6px">차 ' + fl.length + '대 · 지금 ' + ride + '대 손님 태움 · 받은 요금 ' + won(fares0) + ' · 1분에 약 <b style="color:#7fe08a">' + won(RR.career.perMin()) + '</b></div>'
      + '<div class="car' + (TY.follow ? '' : ' on') + '" data-no="0"><b>차고지 위에서 보기</b><div class="st">' + dp.nm + '</div></div>';
    fl.forEach(function (c) { var col = c.st === 'ride' ? '#7fe08a' : c.st === 'rest' ? '#b9b2a1' : '#ffd23a';
      html += '<div class="car' + (TY.follow === c.no ? ' on' : '') + '" data-no="' + c.no + '"><b>' + c.no + '호차</b> ' + c.name + ' ★' + c.rate.toFixed(1) + '<div class="st"><b style="color:' + col + '">' + RR.career.status(c) + '</b><br>운행 ' + (c.trips || 0) + '회 · 받은 요금 ' + won(c.fares || 0) + (byNo[c.no] ? ' · <span style="color:#ffd0a0">누르면 따라가요</span>' : ' · 멀리 있어요') + '</div></div>'; });
    var side = $('ty-side'); if (side._h !== html) { side._h = html; side.innerHTML = html; side.querySelectorAll('.car').forEach(function (r) { r.addEventListener('click', function () { var no = +r.dataset.no; if (no && !byNo[no]) { toast(no + '호차는 지금 멀리 있어요 · 가까운 차를 골라 보세요', 2.5); return; } TY.follow = TY.follow === no ? 0 : no; TY.cp = TY.cp; }); }); }
    $('ty-feed').innerHTML = RR.career.feed().slice(0, 4).map(function (e, i) { return '<div style="opacity:' + (1 - i * .2) + '">' + e.s + '</div>'; }).join('');
    $('ty-bot').querySelectorAll('button[data-sp]').forEach(function (b) { b.className = +b.dataset.sp === RR.career.speed() ? 'on' : ''; }); }
  function dist(m) { return m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / 10) * 10 + ' m'; }
  function progress(t) { var ln = route.line, best = route.at, bd = 1e9; for (var i = Math.max(0, route.at - 10); i < Math.min(ln.length, route.at + 60); i++) { var d = Math.hypot(ln[i][0] - t.x, ln[i][1] - t.y); if (d < bd) { bd = d; best = i; } } route.at = best; route.off = bd; return route.cum[best]; }
  function offRoute(t) { progress(t); if (route.off > 22) { route.at = 0; var ln = route.line, bd = 1e9; for (var i = 0; i < ln.length; i++) { var d = Math.hypot(ln[i][0] - t.x, ln[i][1] - t.y); if (d < bd) { bd = d; route.at = i; } } route.off = bd; } return route.off > 22; }   /* lost the place on it: look along all of it before giving it up */

  /* the dashboard from the driver's seat (as in the old game), drawn at a low pixel size over the view: the roof edge,
     the pillars, the mirror, the dash, the wheel turning with the steering, the speed, and the taxi meter */
  var cabC = $('cab'), cbx = cabC.getContext('2d');
  function drawCab() { var on = playing && RR.camMode() === 'cab' && cur === null; cabC.hidden = !on; if (!on) return;
    var W = Math.round(innerWidth / 2.5), H = Math.round(innerHeight / 2.5), x = cbx; if (cabC.width !== W || cabC.height !== H) { cabC.width = W; cabC.height = H; }
    x.clearRect(0, 0, W, H); x.imageSmoothingEnabled = false;
    x.fillStyle = '#1b1d22'; x.fillRect(0, 0, W, Math.round(H * .07)); x.beginPath(); x.moveTo(0, 0); x.lineTo(W * .07, 0); x.lineTo(W * .02, H * .75); x.lineTo(0, H * .75); x.fill(); x.beginPath(); x.moveTo(W, 0); x.lineTo(W * .93, 0); x.lineTo(W * .98, H * .75); x.lineTo(W, H * .75); x.fill();
    x.fillStyle = '#2a2d33'; x.fillRect(W * .44, H * .07, W * .12, H * .06); x.fillStyle = '#6f8fa6'; x.fillRect(W * .45, H * .08, W * .1, H * .04);   // the mirror
    var dy = Math.round(H * .74); x.fillStyle = '#23262c'; x.beginPath(); x.moveTo(0, H); x.lineTo(0, dy + 6); x.quadraticCurveTo(W * .5, dy - 10, W, dy + 6); x.lineTo(W, H); x.fill(); x.fillStyle = '#30343b'; x.fillRect(0, dy + 8, W, 2);
    var t = RR.taxi, kmh = Math.round(Math.abs(t.v) * 3.6), u = 1, dr = function (im, px, py) { x.drawImage(im, px, py, im.width * u, im.height * u); };
    var tag = MT.pixText(occ ? '주행' : '빈차', 12, '#ffffff', true), fare = MT.pixText(occ ? (Math.round(occ.fare / 100) * 100).toLocaleString('ko-KR') + '원' : '-', 12, '#ff5a3a', true);
    var mw = (tag.width + fare.width + 14) * u, mh = 18 * u, mx = Math.round(W * .46), my = dy - mh + 2 * u;   /* on the dash between the wheel and the pedals */ x.fillStyle = '#0d0e10'; x.fillRect(mx, my, mw, mh);
    x.fillStyle = occ ? '#3cc070' : '#d8342c'; x.fillRect(mx + 2 * u, my + 2 * u, (tag.width + 2) * u, mh - 4 * u); dr(tag, mx + 3 * u, my + 2 * u); dr(fare, mx + (tag.width + 9) * u, my + 2 * u);
    var wa = (RR.wheelDeg || 0) * Math.PI / 180, wx = Math.round(W * .3), wy = Math.round(H * .98), r = Math.round(H * .26);   // the wheel: left-hand drive
    x.save(); x.translate(wx, wy); x.rotate(wa); x.strokeStyle = '#121316'; x.lineWidth = Math.max(4, r * .2); x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke(); x.fillStyle = '#121316'; x.fillRect(-r, -3, r * 2, 6); x.fillRect(-3, -2, 6, r); x.fillStyle = '#2b2e34'; x.beginPath(); x.arc(0, 0, r * .28, 0, 6.3); x.fill(); x.restore();
    dr(MT.pixText(kmh + ' km/h', 7, '#9fe0ff', true), mx + 4, dy + 12);
    if (RR.lightsOn) { var lx = mx + 2, ly = my - 11; x.fillStyle = '#3cd070'; x.beginPath(); x.arc(lx + 4, ly + 4, 4, Math.PI / 2, Math.PI * 1.5, true); x.fill(); for (var b = 0; b < 3; b++) x.fillRect(lx + 9, ly + 1 + b * 3, 5, 1); } }   /* the green headlight lamp on the dash */
  // the horn button, and sound on or off in the pause screen
  var hornEl = $('horn'), hornSet = function (v) { return function (e) { e.preventDefault(); hornEl.classList.toggle('on', v); RR.audio && RR.audio.horn(v); }; };
  hornEl.addEventListener('pointerdown', hornSet(true)); ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { hornEl.addEventListener(ev, hornSet(false)); });
  addEventListener('keydown', function (e) { if (e.key === 'h' && !e.repeat) RR.audio && RR.audio.horn(true); }); addEventListener('keyup', function (e) { if (e.key === 'h') RR.audio && RR.audio.horn(false); });
  var sndLabel = function () { $('p-snd').textContent = '소리 · ' + (!RR.audio || RR.audio.isOn() ? '켬' : '끔'); }; setTimeout(sndLabel, 0);
  $('p-snd').addEventListener('click', function () { if (RR.audio) { RR.audio.setOn(!RR.audio.isOn()); sndLabel(); } });
  RR.biz = { _pickDest: function (f) { if (!groups) buildGroups(); return pickDest(f); }, save: function () { save(); }, back: function () { document.body.classList.remove('ingar'); if (TY.ret) { TY.ret = false; RR.paused = false; boss(true); return; } openPause(); }, plainCost: function (v) { plainCost = v; }, findRoute: function (a, b) { if (!groups) buildGroups(); return findRoute(a, b); }, nearLane: function (x, y, hx, hy, r) { if (!groups) buildGroups(); return nearLane(x, y, hx, hy, r); }, pickDest: function (p) { return pickDest(p); }, G: G, fares: function () { return fares; }, occ: function () { return occ; }, route: function () { return route; }, dest: function () { return dest; }, nav: function () { return nav; }, navTo: function (d) { navTo(d); }, boss: function (on) { boss(on); }, bossOn: function () { return TY.on; }, bossFollow: function (n) { TY.follow = n; }, play: play, board: board };
})();
