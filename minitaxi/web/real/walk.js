// walk.js — getting out of the car in the drive mode and walking about, seen through one's own eyes. Stopped, the
// '하차' button lets the driver out by the car's left door; the left thumb-stick walks (1.4 m/s at full tilt: the usual
// walking pace, 1.2-1.5 m/s - 도로교통공단 보행속도 조사; twice that held right out, a run), a drag on the right of the
// screen turns the head (the keyboard: W A S D or the arrows, the mouse dragged). The eyes are 1.6 m up (the average
// Korean adult's eye height, about 1.5-1.6 m: 국가기술표준원 사이즈코리아 8차 인체치수조사). One cannot walk into a building,
// the river or the sea, nor off the region; near the car again '승차' gets back in. The world goes on meanwhile. Each
// step is heard (sound.js 'step'), and the head rises and falls with it.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var RR = window.RR = window.RR || {};
  var W = null;   // walking: { x, y, yaw, pitch, ph }
  var joy = { x: 0, y: 0, id: null }, look = { id: null, x: 0, y: 0 }, keys = {};
  var EYE = 1.6, WALK = 1.4;
  function build() { if ($('walkbtn')) return;
    document.head.insertAdjacentHTML('beforeend', '<style>body.walk #wheel, body.walk .pedal, body.walk #horn, body.walk #act { display: none !important; }' +
      '#walkbtn { left: 50%; bottom: calc(12px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 3; font-size: 15px; padding: 7px 22px; } #walkbtn[hidden] { display: none; }' +
      '#joy { position: fixed; left: 26px; bottom: 26px; width: 130px; height: 130px; border-radius: 50%; background: rgba(20,22,28,.35); border: 3px solid rgba(255,255,255,.55); z-index: 3; touch-action: none; display: none; zoom: var(--k, 1); }' +
      '#joy i { position: absolute; left: 40px; top: 40px; width: 50px; height: 50px; border-radius: 50%; background: rgba(255,255,255,.8); border: 3px solid #111; }' +
      '#lookpad { position: fixed; left: 45%; right: 0; top: 0; bottom: 0; z-index: 1; touch-action: none; display: none; }' +
      'body.walk #joy, body.walk #lookpad { display: block; } #cross { position: fixed; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: rgba(255,255,255,.8); z-index: 2; display: none; } body.walk #cross { display: block; }</style>');
    document.body.insertAdjacentHTML('beforeend', '<button id="walkbtn" class="btn" hidden>하차</button><div id="joy"><i></i></div><div id="lookpad"></div><div id="cross"></div>');
    $('walkbtn').onclick = function () { if (W) getIn(); else getOut(); };
    var jy = $('joy'), knob = jy.querySelector('i');
    var jmove = function (e) { var r = jy.getBoundingClientRect(), k = r.width / 130, dx = (e.clientX - r.left - r.width / 2) / (65 * k), dy = (e.clientY - r.top - r.height / 2) / (65 * k), l = Math.hypot(dx, dy); if (l > 1.4) { dx *= 1.4 / l; dy *= 1.4 / l; } joy.x = dx; joy.y = dy; knob.style.transform = 'translate(' + Math.max(-1, Math.min(1, dx)) * 45 + 'px,' + Math.max(-1, Math.min(1, dy)) * 45 + 'px)'; };
    jy.addEventListener('pointerdown', function (e) { joy.id = e.pointerId; jy.setPointerCapture(e.pointerId); jmove(e); });
    jy.addEventListener('pointermove', function (e) { if (e.pointerId === joy.id) jmove(e); });
    var jend = function (e) { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; }; jy.addEventListener('pointerup', jend); jy.addEventListener('pointercancel', jend);
    var lp = $('lookpad');
    lp.addEventListener('pointerdown', function (e) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; lp.setPointerCapture(e.pointerId); });
    lp.addEventListener('pointermove', function (e) { if (e.pointerId !== look.id || !W) return; W.yaw += (e.clientX - look.x) * .006; W.pitch = Math.max(-1.2, Math.min(1.2, W.pitch - (e.clientY - look.y) * .006)); look.x = e.clientX; look.y = e.clientY; });
    var lend = function (e) { if (e.pointerId === look.id) look.id = null; }; lp.addEventListener('pointerup', lend); lp.addEventListener('pointercancel', lend);
    addEventListener('keydown', function (e) { if (W) { keys[e.key.toLowerCase()] = 1; if (/^arrow/.test(e.key.toLowerCase()) || 'wasd'.indexOf(e.key.toLowerCase()) >= 0) e.stopPropagation(); } }, true);
    addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = 0; }, true);
    requestAnimationFrame(tick); }
  /* free to stand on: not a building, the river or the sea (the ground map: 0), and inside the region */
  function free(x, y) { var Wr = REGION.n * REGION.T; return x > 4 && y > 4 && x < Wr - 4 && y < Wr - 4 && RR.ground && RR.ground(x, y) !== 0 && RR.ground(x + .3, y) !== 0 && RR.ground(x - .3, y) !== 0 && RR.ground(x, y + .3) !== 0 && RR.ground(x, y - .3) !== 0; }
  function getOut() { var t = RR.taxi; if (!t || Math.abs(t.v) > .5) return; if ((t.z || 0) > .5) { RR.toast && RR.toast('고가도로 위에서는 내릴 수 없어요'); return; } var hx = Math.sin(t.a), hy = -Math.cos(t.a), lx = hy, ly = -hx;   /* the left side (Korea drives on the right: the driver's door is on the left) */
    var x = t.x + lx * 1.7 - hx * .3, y = t.y + ly * 1.7 - hy * .3; if (!free(x, y)) { x = t.x - lx * 1.7; y = t.y - ly * 1.7; } if (!free(x, y)) { RR.toast && RR.toast('여기서는 내릴 수 없어요'); return; }
    W = { x: x, y: y, yaw: t.a, pitch: 0, ph: 0, cam: RR._camMode || 'chase' };   /* the view one got out from (behind the car, or the driver's seat), to get back into */ RR.walking = true; RR.showTaxi = true; RR.setCam('free'); document.body.classList.add('walk'); t.gas = 0; t.brake = 1; t.v = 0; RR.sound && RR.sound('door'); }
  function getIn() { var back = W && W.cam || RR._camMode || 'chase'; W = null; RR.walking = false; RR.showTaxi = false; joy.x = joy.y = 0; document.body.classList.remove('walk'); RR.setCam(back); var t = RR.taxi; if (t) t.brake = 0; RR.sound && RR.sound('door'); }
  var last = 0;
  function tick(now) { requestAnimationFrame(tick); var dt = Math.min(.05, (now - (last || now)) / 1000); last = now; var b = $('walkbtn'), t = RR.taxi;
    if (!t || !RR.ready || RR.mode !== 'drive' || document.body.classList.contains('intitle')) { if (W) getIn(); if (b) b.hidden = true; return; }
    if (!W) { b.hidden = Math.abs(t.v) > .5; b.textContent = '하차'; return; }
    t.gas = 0; t.brake = 1; t.v = 0; t.steer = 0;   /* the car stays where it was left */
    var kx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), ky = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0), jx = joy.x + kx, jy2 = joy.y + ky, m = Math.min(1.4, Math.hypot(jx, jy2));
    if (m > .12 && !RR.paused) { var sp = (m > 1.1 ? WALK * 2 : WALK * Math.min(1, m)) * dt, fx = Math.sin(W.yaw), fy = -Math.cos(W.yaw), mx = (fx * -jy2 + -fy * jx) / Math.max(1, Math.hypot(jx, jy2)), my = (fy * -jy2 + fx * jx) / Math.max(1, Math.hypot(jx, jy2)), nx = W.x + mx * sp, ny = W.y + my * sp;
      if (free(nx, ny)) { W.x = nx; W.y = ny; } else if (free(nx, W.y)) W.x = nx; else if (free(W.x, ny)) W.y = ny;   /* along a wall, not stuck on it */
      var ph0 = W.ph; W.ph += sp * Math.PI / (m > 1.1 ? .9 : .7); if (Math.floor(ph0 / Math.PI) !== Math.floor(W.ph / Math.PI)) RR.sound && RR.sound('step', m > 1.1 ? 1 : .7); }   /* a step every 0.7 m (the usual stride, 0.9 m running): a footfall each */
    var e = EYE + (RR.TH ? RR.TH(W.x, W.y) : 0) + Math.abs(Math.sin(W.ph)) * .03 - .015, cp = Math.cos(W.pitch);
    RR.freeCam([W.x, e, W.y], [W.x + Math.sin(W.yaw) * cp * 10, e + Math.sin(W.pitch) * 10, W.y - Math.cos(W.yaw) * cp * 10]);
    var near = Math.hypot(W.x - t.x, W.y - t.y) < 3.5; b.hidden = !near; b.textContent = '승차'; }
  RR.walk = { out: getOut, in: getIn, state: function () { return W; }, move: function (x, y) { joy.x = x; joy.y = y; }, turn: function (dy, dp) { if (W) { W.yaw += dy; W.pitch += dp || 0; } } };   // (tests)
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', build); else build();
})();
