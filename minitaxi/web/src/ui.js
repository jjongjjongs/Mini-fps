// ui.js — screens, the HUD (money, clock, fuel, the meter, the minimap), touch and keyboard driving, saving, sounds,
// and the in-app update (Android: window.MiniUpdate, events come back through SV.upd.on).
'use strict';
(function () {
  var $ = function (id) { return document.getElementById(id); }, KEY = 'minitaxi.save.v1', cur = 's-title';
  var SV = window.SV = window.SV || {};
  function show(id) { cur = id; ['s-title', 's-pause', 's-upd'].forEach(function (s) { $(s).hidden = s !== id; }); $('hud').hidden = id === 's-title' || id === 's-upd'; MT.paused = id !== null; }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save() { try { if (MT.G.car) localStorage.setItem(KEY, JSON.stringify(MT.save())); } catch (e) {} }
  var saved = load(); if (saved) { $('go-cont').hidden = false; $('go-cont').textContent = '이어서 운행 · ' + MT.won(saved.money || 0); }
  var started = false;
  function begin(s) { show(null); if (!started) { started = true; MT.start(s); setInterval(save, 8000); } }
  $('go-new').addEventListener('click', function () { MT.G.money = 0; begin(null); });
  $('go-cont').addEventListener('click', function () { begin(saved); });
  $('b-pause').addEventListener('pointerdown', function () { save(); $('p-stat').textContent = '운행 ' + MT.G.trips + '회 · ' + MT.won(MT.G.money) + ' · ' + MT.G.km.toFixed(1) + ' km'; show('s-pause'); });
  $('p-go').addEventListener('click', function () { show(null); });
  $('p-title').addEventListener('click', function () { save(); saved = load(); $('go-cont').hidden = !saved; if (saved) $('go-cont').textContent = '이어서 운행 · ' + MT.won(saved.money || 0); show('s-title'); });
  SV.back = function () { if (cur === null) { $('b-pause').dispatchEvent(new Event('pointerdown')); return true; } if (cur === 's-pause' || cur === 's-upd') { show(started ? null : 's-title'); return true; } return false; };
  document.addEventListener('visibilitychange', function () { if (document.hidden) { save(); if (cur === null && started) SV.back(); } });
  addEventListener('resize', function () { MT.resize(); });

  // ---- driving: hold-buttons (several fingers at once) and the keyboard ----
  var held = {};
  function bind(id, on) { var el = $(id); var set = function (v) { return function (e) { e.preventDefault(); if (v) { held[id] = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch (er) {} } else if (held[id] === e.pointerId) delete held[id]; el.classList.toggle('on', !!held[id]); apply(); }; };
    el.addEventListener('pointerdown', set(true)); el.addEventListener('pointerup', set(false)); el.addEventListener('pointercancel', set(false)); el.addEventListener('lostpointercapture', set(false)); }
  ['b-left', 'b-right', 'b-gas', 'b-brake'].forEach(function (id) { bind(id); });
  var keys = {};
  function apply() { var i = MT.input; i.steer = ((held['b-right'] != null || keys.right) ? 1 : 0) - ((held['b-left'] != null || keys.left) ? 1 : 0); i.gas = (held['b-gas'] != null || keys.up) ? 1 : 0; i.brake = (held['b-brake'] != null || keys.down) ? 1 : 0; }
  var KM = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' };
  addEventListener('keydown', function (e) { if (KM[e.key]) { keys[KM[e.key]] = true; apply(); e.preventDefault(); } });
  addEventListener('keyup', function (e) { if (KM[e.key]) { keys[KM[e.key]] = false; apply(); } });

  // ---- sounds: a door, coins ----
  var ac = null; function beep(f, t, d, v) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); var o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(v || .05, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t + d); o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + d + .02); } catch (e) {} }
  MT.sound = function (k) { if (k === 'coin') { beep(988, 0, .08); beep(1319, .08, .2); } else if (k === 'door') { beep(220, 0, .06, .08); beep(180, .07, .08, .06); } };

  // ---- HUD ----
  var mini = $('mini').getContext('2d'), miniBase = null, lastHud = 0, toastEl = $('toast'), toastUntil = 0;
  MT.ui = {
    toast: function (t, s) { toastEl.textContent = t; toastEl.style.opacity = 1; toastUntil = performance.now() + s * 1000; },
    hud: function (G, C) {
      var now = performance.now(); if (now > toastUntil) toastEl.style.opacity = 0; if (now - lastHud < 100) return; lastHud = now;
      $('money').textContent = MT.won(G.money); var m = Math.floor(G.clock) % 1440; $('clock').textContent = ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2) + (MT.surcharge(G.clock) ? ' · 심야 할증 ' + Math.round(MT.surcharge(G.clock) * 100) + '%' : '');
      var fb = $('fuel').querySelector('b'); fb.style.width = Math.round(G.fuel * 100) + '%'; fb.style.background = G.fuel < .2 ? '#e0503f' : '#6ad06a';
      var o = G.car.occ, mt = $('meter'); mt.querySelector('.st').textContent = o ? '주행' : '빈차'; mt.querySelector('.st').className = 'st' + (o ? ' on' : ''); mt.querySelector('.fare').textContent = o ? MT.won(Math.round(o.fare / 100) * 100) : '-'; mt.querySelector('.to').textContent = o ? '→ ' + o.dest.name + ' · ' + (o.dist / 1000).toFixed(2) + ' km' : '손님 ' + G.fares.length + '명 대기';
      // minimap: the whole city once, then the taxi, fares, the destination and the route
      if (!miniBase) { miniBase = MT.canvas(MT.N, MT.N); var img = miniBase.x.createImageData(MT.N, MT.N), T = MT.T, col = {}; col[T.GRASS] = [96, 150, 74]; col[T.FOREST] = [52, 104, 50]; col[T.ROAD] = [70, 72, 78]; col[T.WALK] = [160, 156, 146]; col[T.WATER] = [61, 127, 184]; col[T.LOT] = [92, 95, 100]; col[T.BLD] = [200, 192, 176]; col[T.PATH] = [205, 192, 160]; col[T.BRIDGE] = [110, 112, 118]; col[T.BANK] = [150, 148, 140]; col[T.FIELD] = [200, 164, 110];
        for (var i = 0; i < MT.N * MT.N; i++) { var c = col[C.t[i]] || [0, 0, 0]; img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255; } miniBase.x.putImageData(img, 0, 0); }
      var p = G.car, Z = 96, sx0 = MT.clamp(p.x - Z / 2, 0, MT.N - Z), sy0 = MT.clamp(p.y - Z / 2, 0, MT.N - Z), k = 128 / Z; mini.imageSmoothingEnabled = false; mini.drawImage(miniBase.c, sx0, sy0, Z, Z, 0, 0, 128, 128);
      if (G.route) { mini.fillStyle = '#ffd23a'; G.route.forEach(function (ri, n) { if (n % 2) return; mini.fillRect(((ri % MT.N) - sx0) * k, (Math.floor(ri / MT.N) - sy0) * k, 2, 2); }); }
      G.fares.forEach(function (f) { mini.fillStyle = '#000'; mini.fillRect((f.x - sx0) * k - 3, (f.y - sy0) * k - 3, 6, 6); mini.fillStyle = '#ffd23a'; mini.fillRect((f.x - sx0) * k - 2, (f.y - sy0) * k - 2, 4, 4); });
      if (o) { var dx = MT.clamp((o.dk.x - sx0) * k, 3, 125), dy = MT.clamp((o.dk.y - sy0) * k, 3, 125); mini.fillStyle = '#000'; mini.fillRect(dx - 4, dy - 4, 8, 8); mini.fillStyle = '#ff4a3a'; mini.fillRect(dx - 3, dy - 3, 6, 6); }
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
    if (ev === 'checked') { upd.meta = d; $('up-state').textContent = d.newer ? '새 버전 ' + d.versionName + ' 이 있습니다' : '최신 버전입니다'; if (d.newer && cur === 's-title') updShow('notice'); }
    else if (ev === 'progress') { if (upd.phase === 'down') { $('u-fill').style.width = d.pct + '%'; $('u-msg').textContent = d.pct + '% · ' + kb(d.done) + ' / ' + kb(d.total); } }
    else if (ev === 'ready') updShow('ready'); else if (ev === 'installing') updShow('installing');
    else if (ev === 'cancelled') { upd.phase = 'idle'; show('s-title'); } else if (ev === 'error') { $('up-state').textContent = d.message; if (cur === 's-upd') updShow('error', d.message); }
  } };
  $('go-upd').addEventListener('click', function () { $('up-state').textContent = '확인하는 중…'; MU.check(); });
  $('u-go').addEventListener('click', function () { if (upd.phase === 'notice') { updShow('down'); MU.download(); } else if (upd.phase === 'ready') MU.install(); else if (upd.phase === 'error') { show('s-title'); MU.check(); } });
  $('u-later').addEventListener('click', function () { if (upd.phase === 'down' || upd.phase === 'ready') MU.cancel(); upd.phase = 'idle'; show(started ? null : 's-title'); });
  show('s-title');
})();
