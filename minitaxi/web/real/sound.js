// sound.js — the game's sounds, all made in code with Web Audio (the street's recorded murmur was taken out in 0.51,
// as the player asked: it was a loop of a Vienna street that played everywhere). Brought over from the old
// pixel-city game (src/sound.js in the git history) to the Seoul map: the taxi's speed is real here (m/s).
//   engine   two oscillators at the firing rate of a four-cylinder (rpm / 60 x 2) through a low-pass that opens with load,
//            plus filtered noise for intake and road; an automatic gearbox picks the rpm from the speed
//   horn     two square waves a minor third apart (about 420 and 510 Hz), held while the button is
//   tyres    a hiss under hard braking; a thud on a knock
//   rain     a hiss of filtered noise and drops on the roof; the wiper's sweep from the driver's seat
//   meter    the door and the meter's chime when a passenger gets in, a click each time the fare goes up, coins when paid
//   others   a car held up behind the taxi honks now and then
//   steps    out of the car (walk.js): a footfall each step, a knock of the heel and the sole's scuff
//   sea      surf by the sea: a breaker every 6-11 s (the swell's usual period on Korea's coasts, 국립해양조사원 파랑 관측: 평균 주기 5-9 s,
//            longer on the East Sea) - a low roar as it falls and the hiss of the wash running back - louder the nearer the water
'use strict';
(function () {
  var ac = null, master = null, buses = {}, on = true, started = false;
  try { on = localStorage.getItem('minitaxi.sound') !== '0'; } catch (e) {}
  function pink(sec) { var b = ac.createBuffer(1, Math.round(ac.sampleRate * sec), ac.sampleRate), d = b.getChannelData(0), b0 = 0, b1 = 0, b2 = 0; for (var i = 0; i < d.length; i++) { var w = Math.random() * 2 - 1; b0 = .997 * b0 + w * .029591; b1 = .985 * b1 + w * .032534; b2 = .95 * b2 + w * .048056; d[i] = (b0 + b1 + b2) * 3; } return b; }
  function white(sec) { var b = ac.createBuffer(1, Math.round(ac.sampleRate * sec), ac.sampleRate), d = b.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  function loop(buf) { var s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; }
  function filt(type, f, q) { var x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; if (q != null) x.Q.value = q; return x; }
  function gain(v, to) { var g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  function set(p, v, t) { p.setTargetAtTime(v, ac.currentTime, t || .05); }
  function beep(f, t, d, v, type, to) { var o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + t; o.type = type || 'square'; o.frequency.value = f; g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(.0005, t0 + d); o.connect(g); g.connect(to || buses.fx); o.start(t0); o.stop(t0 + d + .03); }
  function thud(v, f) { var s = ac.createBufferSource(), g = ac.createGain(), t0 = ac.currentTime; s.buffer = pinkShort; var lp = filt('lowpass', f || 260); g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + .28); s.connect(lp); lp.connect(g); g.connect(buses.fx); s.start(t0); s.stop(t0 + .3); }
  var pinkShort = null, eng = null, rain = null, horn = null, sea = null, tyre = null;

  // everything is built on the first touch (browsers only let sound start from one)
  function start() {
    if (started) return; started = true;
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = gain(on ? .9 : 0, ac.destination); var comp = ac.createDynamicsCompressor(); comp.connect(master);
    ['engine', 'fx', 'world', 'rain'].forEach(function (k) { buses[k] = gain(1, comp); });
    pinkShort = pink(.4);
    var o1 = ac.createOscillator(), o2 = ac.createOscillator(), lp = filt('lowpass', 400, 3), g = gain(0, buses.engine), g2 = gain(.25, lp);
    o1.type = 'sawtooth'; o2.type = 'square'; o1.connect(lp); o2.connect(g2); lp.connect(g); o1.start(); o2.start();
    var nz = loop(pink(2)), nf = filt('bandpass', 600, .8), ng = gain(0, buses.engine); nz.connect(nf); nf.connect(ng);
    eng = { o1: o1, o2: o2, lp: lp, g: g, nf: nf, ng: ng, rpm: 800 };
    var tn = loop(white(1)), tf = filt('bandpass', 2600, 4), tg = gain(0, buses.fx); tn.connect(tf); tf.connect(tg); tyre = tg;
    var rn = loop(white(2)), hp = filt('highpass', 900), rl = filt('lowpass', 6000), rg = gain(0, buses.rain); rn.connect(hp); hp.connect(rl); rl.connect(rg); rain = { g: rg, lp: rl, next: 0, wipe: 0 };
    var hb = filt('bandpass', 900, .7), hg = gain(0, buses.fx); hb.connect(hg); [420, 510].forEach(function (f) { var o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(hb); o.start(); }); horn = hg;
    /* the surf: brown-ish noise for the roar (under 500 Hz), pink noise for the wash (1-5 kHz); their gains follow each breaker */
    var bn = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), bd = bn.getChannelData(0), lastB = 0; for (var i = 0; i < bd.length; i++) { lastB = (lastB + .02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = lastB * 3.5; }
    var rs = loop(bn), rl2 = filt('lowpass', 420), rg2 = gain(0, buses.world); rs.connect(rl2); rl2.connect(rg2);
    var ws = loop(pink(3)), wh = filt('highpass', 900), wl = filt('lowpass', 5200), wg = gain(0, buses.world); ws.connect(wh); wh.connect(wl); wl.connect(wg);
    sea = { roar: rg2, wash: wg, lp: wl, rl: rl2, near: 0, next: 0, chk: 0 };
    requestAnimationFrame(tick);
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { addEventListener(ev, function () { start(); if (ac && ac.state === 'suspended') ac.resume(); }, true); });
  document.addEventListener('visibilitychange', function () { if (!ac) return; if (document.hidden) ac.suspend(); else ac.resume(); });

  window.RR = window.RR || {};
  RR.sound = function (k) {
    if (!ac) return;
    if (k === 'coin') { beep(988, 0, .08, .18); beep(1319, .08, .3, .18); }
    else if (k === 'door') { thud(.9, 300); beep(1046, .45, .1, .12); beep(1318, .57, .16, .12); }   // the door shuts, the meter starts
    else if (k === 'tick') beep(2200, 0, .03, .07);
    else if (k === 'knock') thud(1.2, 220);
    else if (k === 'step') { var v = arguments[1] || .7, t0 = ac.currentTime, sb = ac.createBufferSource(), bp = filt('bandpass', 700 + Math.random() * 500, 1.2), lp = filt('lowpass', 2600), g = ac.createGain();   /* a footfall: a shoe's heel then sole on paving - a short knock and a scuff, each a little different */
      sb.buffer = pinkShort; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.22 * v, t0 + .008); g.gain.exponentialRampToValueAtTime(.03 * v, t0 + .05); g.gain.linearRampToValueAtTime(.06 * v, t0 + .07); g.gain.exponentialRampToValueAtTime(.0005, t0 + .16);
      sb.connect(bp); bp.connect(lp); lp.connect(g); g.connect(buses.fx); sb.start(t0, Math.random() * .2); sb.stop(t0 + .18); thud(.25 * v, 140); }
  };
  RR.audio = {
    horn: function (down) { if (!ac) return; set(horn.gain, down ? .22 : 0, .01); },
    setOn: function (v) { on = v; try { localStorage.setItem('minitaxi.sound', v ? '1' : '0'); } catch (e) {} if (master) set(master.gain, v ? .9 : 0, .05); },
    isOn: function () { return on; },
    state: function () { return ac ? ac.state : 'none'; },
    seaNear: function () { return sea ? sea.near : 0; }   // (tests) how near the sea is, 0-1
  };

  // every frame: follow the taxi, the weather and the street
  var gears = [0, 18, 35, 55, 80, 110, 999], lastFare = 0, lastKn = null, honkT = 0, last = 0;
  function tick(now) { requestAnimationFrame(tick); var dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    if (!ac || !RR.ready || !RR.taxi) return; var p = RR.taxi, kmh = Math.abs(p.v) * 3.6, cab = RR.camMode && RR.camMode() === 'cab', title = document.body.classList.contains('intitle'), paused = RR.paused || title;
    buses.engine.gain.value = paused ? 0 : 1; buses.world.gain.value = paused ? .3 : 1; buses.rain.gain.value = paused ? .3 : 1;
    var rpm; if (kmh < 2) rpm = 800 + (p.gas ? 1500 * p.gas : 0); else { var k = 1; while (kmh > gears[k]) k++; var lo = gears[k - 1], hi = gears[k], fr = (kmh - lo) / (hi - lo); rpm = 1100 + fr * 2100 + (p.gas ? 300 : 0); }
    eng.rpm += (rpm - eng.rpm) * Math.min(1, dt * 6); var fire = eng.rpm / 60 * 2, load = p.gas ? p.gas : p.brake ? .1 : .35;
    set(eng.o1.frequency, fire, .03); set(eng.o2.frequency, fire * 2, .03); set(eng.lp.frequency, 160 + eng.rpm * .16 + load * 280, .05);
    set(eng.g.gain, (.05 + load * .09) * (cab ? 1.25 : 1), .08); set(eng.nf.frequency, 300 + eng.rpm * .22 + kmh * 6, .08); set(eng.ng.gain, .012 + load * .03 + kmh * .0009, .1);
    set(tyre.gain, p.brake && p.v > 11 ? Math.min(.05, (p.v - 11) * .006) * (1 + (RR.rain || 0)) : 0, .05);
    if (lastKn != null && p.knocks > lastKn) RR.sound('knock'); lastKn = p.knocks;
    var r = RR.rain || 0;
    /* the sea: how near the water is (checked twice a second, round the taxi out to 350 m: the region's sea, region.js);
       each breaker swells over about a second, crashes, and its wash hisses back for three or four */
    sea.chk -= dt; if (sea.chk <= 0) { sea.chk = .5; var dmin = 1e9; if (RR.riverAt) for (var rr = 15; rr <= 350 && dmin > 1e8; rr += rr < 80 ? 15 : 40) for (var k2 = 0; k2 < 16; k2++) { var an = k2 / 16 * 6.283, R2 = RR.riverAt(p.x + Math.cos(an) * rr, p.y + Math.sin(an) * rr); if (R2 && R2.sea) { dmin = rr; break; } }
      sea.near = dmin > 350 ? 0 : Math.pow(1 - dmin / 380, 2); }
    sea.next -= dt; if (sea.next <= 0 && sea.near > .01) { var per = 6 + Math.random() * 5, t0 = ac.currentTime, pk = (.6 + Math.random() * .4) * sea.near * (cab ? .45 : 1);
      sea.next = per; sea.roar.gain.cancelScheduledValues(t0); sea.wash.gain.cancelScheduledValues(t0);
      sea.roar.gain.setValueAtTime(sea.roar.gain.value, t0); sea.roar.gain.linearRampToValueAtTime(.05 * pk, t0 + 1.1); sea.roar.gain.linearRampToValueAtTime(.32 * pk, t0 + 1.6); sea.roar.gain.exponentialRampToValueAtTime(.04 * pk + .0005, t0 + 3.4); sea.roar.gain.linearRampToValueAtTime(.03 * pk, t0 + per);
      sea.wash.gain.setValueAtTime(sea.wash.gain.value, t0); sea.wash.gain.linearRampToValueAtTime(.02 * pk, t0 + 1.4); sea.wash.gain.linearRampToValueAtTime(.16 * pk, t0 + 1.9); sea.wash.gain.exponentialRampToValueAtTime(.015 * pk + .0005, t0 + 5.2); sea.wash.gain.linearRampToValueAtTime(.01 * pk, t0 + per); }
    if (sea.near <= .01) { set(sea.roar.gain, 0, .8); set(sea.wash.gain, 0, .8); } set(sea.lp.frequency, cab ? 1400 : 5200, .2); set(sea.rl.frequency, cab ? 260 : 420, .2);
    set(rain.g.gain, r * (cab ? .16 : .09), .3); set(rain.lp.frequency, cab ? 3000 : 7000, .2);
    if (r > .05) { rain.next -= dt; if (rain.next <= 0) { rain.next = .02 + Math.random() * (.25 / (r + .1)); beep(1400 + Math.random() * 2600, 0, .02, .02 + Math.random() * .03 * r, 'sine', buses.rain); }
      if (cab && r > .2) { rain.wipe -= dt; if (rain.wipe <= 0) { rain.wipe = 1.4; var s = ac.createBufferSource(), bp = filt('bandpass', 500, 2), g = ac.createGain(), t0 = ac.currentTime; s.buffer = pinkShort; s.loop = true; bp.frequency.setValueAtTime(500, t0); bp.frequency.linearRampToValueAtTime(1100, t0 + .35); bp.frequency.linearRampToValueAtTime(500, t0 + .7); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.05, t0 + .1); g.gain.linearRampToValueAtTime(0, t0 + .7); s.connect(bp); bp.connect(g); g.connect(buses.rain); s.start(t0); s.stop(t0 + .75); } } }
    // the meter clicks each time the fare goes up
    var o = RR.biz && RR.biz.occ(), f = o ? Math.round(o.fare / 100) : 0; if (o && lastFare && f > lastFare) RR.sound('tick'); lastFare = f;
    // a car held up close behind the taxi honks now and then
    honkT -= dt; if (honkT <= 0 && !paused) { honkT = 1; var hx = Math.sin(p.a), hy = -Math.cos(p.a), cnt = 0;
      (RR.cars || []).forEach(function (c) { var q = c.q; if (!q || (c.wait || 0) < 5) return; var dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy); if (d < 12 && dx * hx + dy * hy < -2) cnt++; });
      if (cnt && Math.random() < .35) { honkT = 5 + Math.random() * 4; [450, 545].forEach(function (fq) { beep(fq, 0, .35, .05, 'square', buses.world); }); } } }
})();
