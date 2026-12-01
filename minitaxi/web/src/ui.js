// ui.js — screens, the HUD (money, clock, fuel, the meter, the minimap), touch and keyboard driving, saving, sounds,
// and the in-app update (Android: window.MiniUpdate, events come back through SV.upd.on).
'use strict';
(function () {
  var $ = function (id) { return document.getElementById(id); }, KEY = 'minitaxi.save.v1', cur = 's-title';
  var SV = window.SV = window.SV || {};
  function show(id) { cur = id; ['s-title', 's-pause', 's-upd'].forEach(function (s) { $(s).hidden = s !== id; }); if (id) setTimeout(function () { fitScreen($(id)); }, 0); $('hud').hidden = id === 's-title' || id === 's-upd'; MT.paused = id !== null; $('cab').hidden = id === 's-title' || MT.view.mode !== 'cab'; }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save() { try { if (MT.G.car) localStorage.setItem(KEY, JSON.stringify(MT.save())); } catch (e) {} }
  var saved = load(); if (saved) { $('go-cont').hidden = false; $('go-cont').textContent = '이어서 운행 · ' + MT.won(saved.money || 0); }
  var started = false;
  function begin(s) { show(null); if (!started) { started = true; MT.start(s); setInterval(save, 8000); } }
  $('go-new').addEventListener('click', function () { MT.G.money = 0; begin(null); });
  $('go-cont').addEventListener('click', function () { begin(saved); });
  $('b-pause').addEventListener('pointerdown', function () { save(); $('p-stat').textContent = '운행 ' + MT.G.trips + '회 · ' + MT.won(MT.G.money) + ' · ' + MT.G.km.toFixed(1) + ' km'; show('s-pause'); });
  $('p-go').addEventListener('click', function () { show(null); });
  /* screen pixel size, kept between games */
  var PIXL = { hd: '선명(기본)', big: '픽셀 크게', mid: '픽셀 보통', small: '픽셀 작게' }, PIXN = { hd: 'mid', mid: 'small', small: 'big', big: 'hd' }, pixLabel = function () { $('p-pix').textContent = '화면 · ' + PIXL[MT.view.pixMode]; };
  var sndLabel = function () { $('p-snd').textContent = '소리 · ' + (!MT.audio || MT.audio.isOn() ? '켬' : '끔'); };
  $('p-snd').addEventListener('click', function () { MT.audio.setOn(!MT.audio.isOn()); sndLabel(); }); setTimeout(sndLabel, 0);
  var lineLabel = function () { $('p-line').textContent = '테두리선 · ' + (MT.view.outline ? '켬' : '끔') + (MT.view.pixMode === 'hd' ? ' (픽셀 화면에서)' : ''); };
  $('p-line').addEventListener('click', function () { MT.view.outline = !MT.view.outline; try { localStorage.setItem('minitaxi.outline', MT.view.outline ? '1' : '0'); } catch (e) {} lineLabel(); }); lineLabel();
  $('p-pix').addEventListener('click', function () { MT.view.setPix(PIXN[MT.view.pixMode]); pixLabel(); lineLabel(); }); pixLabel();
  $('p-title').addEventListener('click', function () { save(); saved = load(); $('go-cont').hidden = !saved; if (saved) $('go-cont').textContent = '이어서 운행 · ' + MT.won(saved.money || 0); show('s-title'); });
  SV.back = function () { if (cur === null) { $('b-pause').dispatchEvent(new Event('pointerdown')); return true; } if (cur === 's-pause' || cur === 's-upd') { show(started ? null : 's-title'); return true; } return false; };
  document.addEventListener('visibilitychange', function () { if (document.hidden) { save(); if (cur === null && started) SV.back(); } });
  /* the HUD and menus are laid out for a phone held sideways (about 760 x 380); in a smaller window (split screen, a pop-up
     window) everything shrinks together, so the meter, buttons and map keep their places and stop overlapping */
  function fitUI() { var k = Math.min(1, innerWidth / 700, innerHeight / 360); k = Math.max(.45, k);
    ['hud', 's-title', 's-pause', 's-upd'].forEach(function (id) { var e = $(id); if (e) e.style.zoom = k; }); MT.uiScale = k;
    document.querySelectorAll('section.scr').forEach(fitScreen); }
  /* a menu taller than the screen (more buttons, a short phone held sideways) shrinks until it fits, instead of being cut */
  function fitScreen(sc) {
    if (!sc || sc.hidden) return; var card = sc.querySelector('.tcard, .card'); if (!card) return; var k = MT.uiScale || 1;
    sc.style.zoom = k; var h = card.scrollHeight + 24, room = innerHeight / k; if (h > room) sc.style.zoom = Math.max(.4, k * room / h);
  }
  MT.fitScreen = fitScreen;
  addEventListener('resize', function () { MT.view.resize(); fitUI(); }); fitUI();

  /* ---- looking around in the chase view: drag a finger over the open screen (not on a button) ---- */
  var lookId = null, lx = 0, ly = 0;
  addEventListener('pointerdown', function (e) { var cv = MT.view.canvas && MT.view.canvas(); if (lookId != null || !cv || e.target !== cv || MT.view.mode !== 'chase' || MT.G.ghost) return; lookId = e.pointerId; lx = e.clientX; ly = e.clientY; MT.view.orbit.held = true; });
  addEventListener('pointermove', function (e) { if (e.pointerId !== lookId) return; MT.view.look(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY; });
  ['pointerup', 'pointercancel'].forEach(function (ev) { addEventListener(ev, function (e) { if (e.pointerId !== lookId) return; lookId = null; MT.view.orbit.held = false; MT.view.orbit.idle = 0; }); });
  // ---- driving: hold-buttons (several fingers at once) and the keyboard ----
  var held = {};
  function bind(id, on) { var el = $(id); var set = function (v) { return function (e) { e.preventDefault(); if (v) { held[id] = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch (er) {} } else if (held[id] === e.pointerId) delete held[id]; el.classList.toggle('on', !!held[id]); apply(); }; };
    el.addEventListener('pointerdown', set(true)); el.addEventListener('pointerup', set(false)); el.addEventListener('pointercancel', set(false)); el.addEventListener('lostpointercapture', set(false)); }
  ['b-left', 'b-right', 'b-gas', 'b-brake'].forEach(function (id) { bind(id); });
  /* pedals are analog, as real ones are: where the finger rests sets how far the pedal goes down - near the bottom (the heel
     end of an organ-type pedal) a light touch of 35%, at the top all the way. Slide the finger to ease on or off: braking
     gently keeps a passenger comfortable, only a hard stop (over 60%) jolts them */
  var pedal = { 'b-gas': 0, 'b-brake': 0 };
  ['b-gas', 'b-brake'].forEach(function (id) { var el = $(id);
    var at = function (e) { if (held[id] !== e.pointerId) return; var r = el.getBoundingClientRect(), f = 1 - (e.clientY - r.top) / (r.height - 16); pedal[id] = Math.max(.35, Math.min(1, .35 + .65 * f / .85)); el.style.setProperty('--p', pedal[id]); apply(); };
    el.addEventListener('pointerdown', at); el.addEventListener('pointermove', at);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { el.addEventListener(ev, function () { if (held[id] == null) { pedal[id] = 0; el.style.setProperty('--p', 0); } }); }); });
  var hornEl = $('b-horn'), hornSet = function (v) { return function (e) { e.preventDefault(); hornEl.classList.toggle('on', v); MT.audio && MT.audio.horn(v); }; };   // the horn sounds while held
  hornEl.addEventListener('pointerdown', hornSet(true)); ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { hornEl.addEventListener(ev, hornSet(false)); });
  addEventListener('keydown', function (e) { if (e.key === 'h' && !e.repeat) MT.audio && MT.audio.horn(true); }); addEventListener('keyup', function (e) { if (e.key === 'h') MT.audio && MT.audio.horn(false); });
  var keys = {};
  /* the steering wheel: put a finger on the rim and turn it round the centre, as in Sega's fixed-wheel touch control and
     Unity's virtual-wheel assets; let go and it springs back to centre like a real car's self-centring. A real sedan turns
     about 1.5 turns each way (2.33 turns lock to lock in the Tesla Model S service manual, 2.9-3.1 for a 17:1 sedan) - far
     too much for a thumb, so full lock here is one turn (360 degrees) each way, and the response is gentle near the centre
     (steer grows as the angle to the power 1.6), so small corrections stay small and the car does not dart about */
  var WMAX = 360, wRot = 0, wId = null, wLast = 0, wEl = $('b-wheel'), wG = $('wh-g'), steerMode = 'wheel';
  try { steerMode = localStorage.getItem('minitaxi.steer') || 'wheel'; } catch (e) {}
  function wAng(e) { var r = wEl.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; return { a: Math.atan2(y, x) * 180 / Math.PI, d: Math.hypot(x, y) / (r.width / 2) }; }
  wEl.addEventListener('pointerdown', function (e) { e.preventDefault(); if (wId != null) return; wId = e.pointerId; try { wEl.setPointerCapture(wId); } catch (er) {} wLast = wAng(e).a; wEl.classList.add('on'); });
  wEl.addEventListener('pointermove', function (e) { if (e.pointerId !== wId) return; var p = wAng(e); if (p.d < .18) return;   // too near the hub to tell the angle
    var d = p.a - wLast; if (d > 180) d -= 360; if (d < -180) d += 360; wLast = p.a; wRot = Math.max(-WMAX, Math.min(WMAX, wRot + d)); apply(); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { wEl.addEventListener(ev, function (e) { if (e.pointerId === wId) { wId = null; wEl.classList.remove('on'); } }); });
  var wT = 0; (function wLoop(t) { var dt = Math.min(.05, (t - wT) / 1000 || 0); wT = t;
    if (wId == null && wRot) { var car = MT.G && MT.G.car, v = car ? Math.abs(car.v || 0) : 0, k = 300 + 500 * Math.min(1, v);   // returns faster when moving, as caster does
      wRot = Math.abs(wRot) <= k * dt ? 0 : wRot - Math.sign(wRot) * k * dt; apply(); }
    wG.setAttribute('transform', 'rotate(' + wRot.toFixed(1) + ')'); requestAnimationFrame(wLoop); })(0);
  function steerUI() { var w = steerMode === 'wheel'; wEl.hidden = !w; $('b-left').hidden = $('b-right').hidden = w; $('b-horn').style.left = w ? 'calc(186px + env(safe-area-inset-left))' : ''; $('p-steer').textContent = '조향 · ' + (w ? '핸들' : '좌우 버튼'); if (!w) { wRot = 0; wId = null; } apply(); }
  $('p-steer').addEventListener('click', function () { steerMode = steerMode === 'wheel' ? 'buttons' : 'wheel'; try { localStorage.setItem('minitaxi.steer', steerMode); } catch (e) {} steerUI(); });
  function apply() { var i = MT.input, kb = (keys.right ? 1 : 0) - (keys.left ? 1 : 0); if (steerMode === 'wheel') { i.steer = wRot ? Math.sign(wRot) * Math.pow(Math.abs(wRot) / WMAX, 1.6) : kb; i.wheel = wRot ? wRot * Math.PI / 180 : null; } else { i.wheel = null; i.steer = ((held['b-right'] != null || keys.right) ? 1 : 0) - ((held['b-left'] != null || keys.left) ? 1 : 0); } i.gas = keys.up ? 1 : held['b-gas'] != null ? pedal['b-gas'] || 1 : 0; i.brake = keys.down ? 1 : held['b-brake'] != null ? pedal['b-brake'] || 1 : 0; }
  setTimeout(steerUI, 0);
  var KM = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' };
  addEventListener('keydown', function (e) { if (KM[e.key]) { keys[KM[e.key]] = true; apply(); e.preventDefault(); } });
  addEventListener('keyup', function (e) { if (KM[e.key]) { keys[KM[e.key]] = false; apply(); } });

  // ---- sounds: a door, coins ----
  var ac = null; function beep(f, t, d, v) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); var o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(v || .05, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t + d); o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + d + .02); } catch (e) {} }
  MT.sound = function (k) { if (k === 'coin') { beep(988, 0, .08); beep(1319, .08, .2); } else if (k === 'door') { beep(220, 0, .06, .08); beep(180, .07, .08, .06); } else if (k === 'camera') { beep(1760, 0, .05, .04); beep(1760, .12, .05, .04); } };

  // ---- HUD ----
  var mini = $('mini').getContext('2d'), miniBase = null, lastHud = 0, toastEl = $('toast'), toastUntil = 0;
  var flashEl = document.createElement('div'); flashEl.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .35s'; document.body.appendChild(flashEl);
  /* the light for the junction ahead, as a small head beside the gauges: the real one is far up the road on a phone screen */
  function sigChip(G, C) {
    var p = G.car, d = ((Math.round(p.a / (Math.PI / 2)) % 4) + 4) % 4, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], N = MT.N, J = null, k, el = $('sig');
    if (C.jid[Math.floor(p.y) * N + Math.floor(p.x)] < 0) for (k = 1; k <= 9 && !J; k++) { var x = Math.floor(p.x) + DX[d] * k, y = Math.floor(p.y) + DY[d] * k; if (x >= 0 && y >= 0 && x < N && y < N && C.jid[y * N + x] >= 0) J = C.junc[C.jid[y * N + x]]; }
    if (!J || !J.sig) { el.hidden = true; return; }
    var st = MT.sigOf(J)[d % 2 ? 'ew' : 'ns'], set = function (c, on) { el.querySelector('.' + c).className = c + (on ? ' on' : ''); };
    el.hidden = false; el.querySelector('.a').style.display = J.kind === 'AA' ? '' : 'none';
    set('r', st === 'R' || st === 'L' || st === 'LY'); set('y', st === 'Y' || st === 'LY'); set('a', st === 'L'); set('g', st === 'G');
    el.querySelector('em').textContent = Math.ceil(MT.sigOf(J).left) + '초';
  }
  MT.ui = {
    flash: function () { flashEl.style.transition = 'none'; flashEl.style.opacity = .85; requestAnimationFrame(function () { flashEl.style.transition = 'opacity .5s'; flashEl.style.opacity = 0; }); },
    toast: function (t, s) { toastEl.textContent = t; toastEl.style.opacity = 1; toastUntil = performance.now() + s * 1000; },
    hud: function (G, C) {
      var now = performance.now(); if (now > toastUntil) toastEl.style.opacity = 0; if (now - lastHud < 100) return; lastHud = now;
      $('money').textContent = MT.won(G.money); var m = Math.floor(G.clock) % 1440; $('clock').textContent = ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2) + (MT.career ? ' · ' + MT.career.label() : '') + (MT.surcharge(G.clock) ? ' · 할증 ' + Math.round(MT.surcharge(G.clock) * 100) + '%' : '');
      var fb = $('fuel').querySelector('b'); fb.style.width = Math.round(G.fuel * 100) + '%'; fb.style.background = G.fuel < .2 ? '#e0503f' : '#6ad06a';
      sigChip(G, C);
      var o = G.car.occ, mt = $('meter'); mt.querySelector('.st').textContent = o ? '주행' : '빈차'; mt.querySelector('.st').className = 'st' + (o ? ' on' : ''); mt.querySelector('.fare').textContent = o ? MT.won(Math.round(o.fare / 100) * 100) : '-'; mt.querySelector('.to').textContent = o ? '→ ' + (o.dest.town > 0 && MT.towns[o.dest.town] ? MT.towns[o.dest.town].name + ' ' : '') + o.dest.name + (o.out ? ' · 시계외' : '') + ' · ' + (o.dist / 1000).toFixed(2) + ' km' : '손님 ' + G.fares.length + '명 대기';
      // minimap: the whole city once, then the taxi, fares, the destination and the route
      if (!miniBase) { miniBase = MT.canvas(MT.N, MT.N); var img = miniBase.x.createImageData(MT.N, MT.N), T = MT.T, col = {}; col[T.GRASS] = [96, 150, 74]; col[T.FOREST] = [52, 104, 50]; col[T.ROAD] = [70, 72, 78]; col[T.WALK] = [160, 156, 146]; col[T.WATER] = [61, 127, 184]; col[T.LOT] = [92, 95, 100]; col[T.BLD] = [200, 192, 176]; col[T.PATH] = [205, 192, 160]; col[T.BRIDGE] = [110, 112, 118]; col[T.BANK] = [150, 148, 140]; col[T.FIELD] = [200, 164, 110];
        for (var i = 0; i < MT.N * MT.N; i++) { var c = col[C.t[i]] || [0, 0, 0]; img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255; } miniBase.x.putImageData(img, 0, 0);
        if (MT.hw) { miniBase.x.fillStyle = '#f0a030'; MT.hw.strips.forEach(function (st) { st.pts.forEach(function (q, k) { if (k % 2 === 0) miniBase.x.fillRect(Math.floor(q.x - 1), Math.floor(q.y - 1), 2, 2); }); }); } }   /* expressways in orange, as on road maps */
      var p = G.car, Z = 96, sx0 = MT.clamp(p.x - Z / 2, 0, MT.N - Z), sy0 = MT.clamp(p.y - Z / 2, 0, MT.N - Z), k = 128 / Z; mini.imageSmoothingEnabled = false; mini.drawImage(miniBase.c, sx0, sy0, Z, Z, 0, 0, 128, 128);
      if (G.route) { mini.fillStyle = '#ffd23a'; G.route.forEach(function (ri, n) { if (n % 2) return; mini.fillRect(((ri % MT.N) - sx0) * k, (Math.floor(ri / MT.N) - sy0) * k, 2, 2); }); }
      G.fares.forEach(function (f) { mini.fillStyle = '#000'; mini.fillRect((f.x - sx0) * k - 3, (f.y - sy0) * k - 3, 6, 6); mini.fillStyle = '#ffd23a'; mini.fillRect((f.x - sx0) * k - 2, (f.y - sy0) * k - 2, 4, 4); });
      if (o) { var dx = MT.clamp((o.dk.x - sx0) * k, 3, 125), dy = MT.clamp((o.dk.y - sy0) * k, 3, 125); mini.fillStyle = '#000'; mini.fillRect(dx - 4, dy - 4, 8, 8); mini.fillStyle = '#ff4a3a'; mini.fillRect(dx - 3, dy - 3, 6, 6); }
      var hm = MT.career && MT.career.homeSpot && MT.career.homeSpot(); if (hm) { var hx = MT.clamp((hm.x - sx0) * k, 4, 124), hy = MT.clamp((hm.y - sy0) * k, 4, 124); mini.fillStyle = '#000'; mini.fillRect(hx - 5, hy - 4, 10, 9); mini.fillStyle = '#3ac070'; mini.fillRect(hx - 4, hy - 1, 8, 5); mini.fillRect(hx - 3, hy - 3, 6, 2); mini.fillRect(hx - 1, hy - 4, 2, 1); }   // home
      mini.save(); mini.translate((p.x - sx0) * k, (p.y - sy0) * k); mini.rotate(p.a); mini.fillStyle = '#000'; mini.beginPath(); mini.moveTo(0, -7); mini.lineTo(5, 5); mini.lineTo(-5, 5); mini.fill(); mini.fillStyle = '#e8913a'; mini.beginPath(); mini.moveTo(0, -5); mini.lineTo(3.5, 3.5); mini.lineTo(-3.5, 3.5); mini.fill(); mini.restore();
    }
  };

  // ---- in-app update ----
  var MU = window.MiniUpdate, upd = { meta: null, phase: 'idle' }, mine = {};
  if (MU) { try { mine = JSON.parse(MU.version() || '{}'); } catch (e) {} $('go-upd').hidden = false; $('ver').textContent = mine.name ? 'v' + mine.name : ''; setTimeout(function () { MU.check(); }, 600); }
  function kb(n) { return Math.round(n / 1024).toLocaleString('ko-KR') + ' KB'; }
  function updShow(phase, msg) { var m = upd.meta || {}; upd.phase = phase; $('u-cur').textContent = '지금 ' + (mine.name || ''); $('u-title').textContent = m.versionName || ''; $('u-size').textContent = m.size ? '약 ' + kb(m.size) : '';
    var ul = $('u-notes'); ul.textContent = ''; (m.notes || []).slice(0, 4).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ul.appendChild(li); }); ul.hidden = phase !== 'notice'; $('u-prog').hidden = phase !== 'down';
    $('u-eye').textContent = { notice: '새 버전이 있습니다', down: '새 버전을 받는 중', ready: '받기 완료', installing: '설치하는 중', error: '업데이트 실패' }[phase];
    $('u-go').textContent = { notice: '지금 업데이트', down: '받는 중…', ready: '설치', installing: '설치 창을 확인해 주세요', error: '다시 확인' }[phase]; $('u-go').disabled = phase === 'down' || phase === 'installing';
    $('u-later').textContent = phase === 'down' ? '취소' : '나중에'; $('u-msg').textContent = msg || (phase === 'notice' ? '번 돈과 진행 상황은 그대로 남습니다.' : ''); show('s-upd'); }
  SV.upd = { on: function (ev, d) {
    setTimeout(function () { fitScreen($('s-title')); }, 0);
    if (ev === 'checked') { upd.meta = d; $('up-state').textContent = d.newer ? '새 버전 ' + d.versionName + ' 이 있습니다' : '최신 버전입니다'; if (d.newer && cur === 's-title') updShow('notice'); }
    else if (ev === 'progress') { if (upd.phase === 'down') { $('u-fill').style.width = d.pct + '%'; $('u-msg').textContent = d.pct + '% · ' + kb(d.done) + ' / ' + kb(d.total); } }
    else if (ev === 'ready') updShow('ready'); else if (ev === 'installing') updShow('installing');
    else if (ev === 'cancelled') { upd.phase = 'idle'; show('s-title'); } else if (ev === 'error') { $('up-state').textContent = d.message; if (cur === 's-upd') updShow('error', d.message); }
  } };
  $('go-upd').addEventListener('click', function () { $('up-state').textContent = '확인하는 중…'; MU.check(); });
  $('u-go').addEventListener('click', function () { if (upd.phase === 'notice') { updShow('down'); MU.download(); } else if (upd.phase === 'ready') MU.install(); else if (upd.phase === 'error') { show('s-title'); MU.check(); } });
  $('u-later').addEventListener('click', function () { if (upd.phase === 'down' || upd.phase === 'ready') MU.cancel(); upd.phase = 'idle'; show(started ? null : 's-title'); });
  // ---- camera: behind the taxi (default) or the driver's seat ----
  $('b-cam').addEventListener('pointerdown', function (e) { e.preventDefault(); var m = MT.view.toggle(); $('cam-l').textContent = m === 'cab' ? '뒤에서' : '운전석'; $('cab').hidden = m !== 'cab'; try { localStorage.setItem('minitaxi.cam', m); } catch (er) {} });
  try { if (localStorage.getItem('minitaxi.cam') === 'cab') { MT.view.mode = 'cab'; $('cam-l').textContent = '뒤에서'; } } catch (e) {}
  // the dashboard seen from the driver's seat, drawn at the game's pixel size: roof, pillars, mirror, the dash, a wheel that
  // turns with the steering, the speed, and the taxi meter
  var cabC = $('cab'), cx = cabC.getContext('2d'), wheelA = 0;
  MT.ui.cab = function (G) {
    var V = MT.view; if (V.mode !== 'cab' || cabC.hidden) return; var W = V.W, H = V.H; if (cabC.width !== W || cabC.height !== H) { cabC.width = W; cabC.height = H; var sc = $('scr').style; cabC.style.width = sc.width; cabC.style.height = sc.height; }
    cx.clearRect(0, 0, W, H); cx.imageSmoothingEnabled = false;
    cx.fillStyle = '#1b1d22'; cx.fillRect(0, 0, W, Math.round(H * .07)); cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(W * .07, 0); cx.lineTo(W * .02, H * .75); cx.lineTo(0, H * .75); cx.fill(); cx.beginPath(); cx.moveTo(W, 0); cx.lineTo(W * .93, 0); cx.lineTo(W * .98, H * .75); cx.lineTo(W, H * .75); cx.fill();
    cx.fillStyle = '#2a2d33'; cx.fillRect(W * .44, H * .07, W * .12, H * .06); cx.fillStyle = '#6f8fa6'; cx.fillRect(W * .45, H * .08, W * .1, H * .04);   // mirror
    var dy = Math.round(H * .74); cx.fillStyle = '#23262c'; cx.beginPath(); cx.moveTo(0, H); cx.lineTo(0, dy + 6); cx.quadraticCurveTo(W * .5, dy - 10, W, dy + 6); cx.lineTo(W, H); cx.fill(); cx.fillStyle = '#30343b'; cx.fillRect(0, dy + 8, W, 2);
    var p = G.car, kmh = Math.round(Math.abs(p.v) * 5 * 3.6), o = p.occ;
    // taxi meter on the dash, right of centre
    var u = Math.max(1, Math.round(H / 330)), dr = function (im, x, y) { cx.drawImage(im, x, y, im.width * u, im.height * u); };   // whole-number scale for the finer settings
    var tag = MT.pixText(o ? '주행' : '빈차', 12, '#ffffff', true), fare = MT.pixText(o ? (Math.round(o.fare / 100) * 100).toLocaleString('ko-KR') + '원' : '-', 12, '#ff5a3a', true);
    var mw = (tag.width + fare.width + 14) * u, mh = 18 * u, mx = Math.round(W * .6), my = dy - mh + 2 * u; cx.fillStyle = '#0d0e10'; cx.fillRect(mx, my, mw, mh);
    cx.fillStyle = o ? '#3cc070' : '#d8342c'; cx.fillRect(mx + 2 * u, my + 2 * u, (tag.width + 2) * u, mh - 4 * u); dr(tag, mx + 3 * u, my + 2 * u); dr(fare, mx + (tag.width + 9) * u, my + 2 * u);
    // the wheel: left-hand drive
    wheelA += ((MT.input.wheel != null ? MT.input.wheel : (MT.input.steer || 0) * 1.4) - wheelA) * .4; var wx = Math.round(W * .3), wy = Math.round(H * .98), r = Math.round(H * .26);
    cx.save(); cx.translate(wx, wy); cx.rotate(wheelA); cx.strokeStyle = (MT.cabWheelColor && MT.cabWheelColor()) || '#121316'; cx.lineWidth = Math.max(4, r * .2); cx.beginPath(); cx.arc(0, 0, r, 0, Math.PI * 2); cx.stroke(); cx.fillStyle = '#121316'; cx.fillRect(-r, -3, r * 2, 6); cx.fillRect(-3, -2, 6, r); cx.fillStyle = '#2b2e34'; cx.beginPath(); cx.arc(0, 0, r * .28, 0, 6.3); cx.fill(); cx.restore();
    dr(MT.pixText(kmh + ' km/h', 7, '#9fe0ff', true), wx + r + 6 * u, dy + 12 * u);
    if (MT.drawCabItems) MT.drawCabItems(cx, W, H, u, wheelA, dy);   // what the driver fitted (career.js)
  };
  // the title: the camera circles the taxi waiting at the depot, at dusk
  // the pixel font must be in before any sign, plate or board is painted; then the city is built
  var booted = false, boot = function () { if (booted) return; booted = true;
    MT.prepare(); if (saved && saved.career && MT.career) MT.career.peek(saved.career);   /* a private driver's title shows their home */ var t0 = performance.now(); (function spin() { if (started) return; if (cur === 's-title' || cur === 's-upd') MT.view.title((performance.now() - t0) / 1000); requestAnimationFrame(spin); })(); };
  show('s-title');
  try { document.fonts.load('12px "Galmuri11"', '가A1').then(boot, boot); } catch (e) { boot(); } setTimeout(boot, 2500);
})();
