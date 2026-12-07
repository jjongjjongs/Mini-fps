// career.js — what the money is for: the garage (parts, looks, the cab's little things) and, later, a taxi company of your own.
//
// There are no shifts, no commute and no fines: you own your taxi from the start (a private, 개인택시 driver) and drive on,
// and every fare is yours. Passengers rate each ride out of five (Kakao T lets them, and uses the rating when it hands out
// calls): knocks and hard braking lose stars, a comfortable, pleasant car gains them; a good average brings more people
// hailing. (The old pixel-city game's working life - the company job, payslips, the licence, homes - is gone; this
// replaces it.)
//
// Prices: the real one times PRICE_SCALE (5 %, as a ride here pays the real fare but a game cannot ask for years of
// driving), rounded. Real prices: Sonata taxi 25,950,000 won (Hyundai, 2025 model); an Ioniq 5 taxi 37,300,000 won in
// Seoul after subsidies (2023 reports); the rest typical shop prices, not from a published list.
//
// The company, 미니택시 운수(주): founded once you can pay for it, with a depot for five cars and its first car and driver;
// buy more cars (each with a hired driver) and bigger depots. Seoul's own costing (2016, cars run by two drivers a day):
// a company taxi takes 326,900 won a day and costs 290,011 won a day to run, wages included - per ten-hour shift 163,450
// in and 145,006 out. The game charges three eighths of the cost (COST_K: three quarters at first, halved at the player's
// asking, so running cars pays well, as it barely does in reality), scales it like the shop, and has a car work a shift every five minutes of play; each driver's rating moves
// their takings. The price of founding, of a car and of a depot are the game's own (not published: Seoul buys back idle
// licences by tender). Company cars drive about the map in the company's colours.
'use strict';
window.RR = window.RR || {};
(function () {
  var $ = function (id) { return document.getElementById(id); }, PRICE_SCALE = .05;
  var DAY_IN = 163450, DAY_COST = 145006, COST_K = .375, SHIFT_MIN = 5, CO_FOUND = 1500000, CO_CAR = 600000;
  var DEPOTS = [{ cap: 5, price: 0, name: '솔뫼동 차고지', at: [560, 1180] }, { cap: 10, price: 1000000, name: '새빛동 차고지', at: [2480, 1260] }, { cap: 20, price: 3000000, name: '강변 차고지', at: [2050, 1640] }, { cap: 40, price: 8000000, name: '남강 대형 차고지', at: [1150, 2560] }];   /* where each is in 한빛시 (its metres; biz.js finds the road at it). The first is also the taxi's own garage before there is a company */   /* named for 한빛시's districts (the real map's were Seoul's 성수동, 장안동, 가양동, 송파) */
  var NAMES = ['김민수', '이영호', '박정훈', '최성민', '정재원', '강동현', '조현우', '윤상철', '장미경', '임수진', '한지훈', '오세영', '서태윤', '신동욱', '권혁준', '황보람', '안재석', '송민호', '전경희', '홍길수', '문지영', '배성호', '유하늘', '노승재', '하은비', '곽도윤', '석민재', '변지수', '남궁혁', '표서연'];
  var ITEMS = [
    // parts
    { id: 'p_engine', tab: 'perf', name: '엔진 정비 (점화·흡기)', price: 300000, acc: 1.15, desc: '가속이 15% 좋아져요' },
    { id: 'p_brake', tab: 'perf', name: '고성능 브레이크 패드', price: 120000, brake: 1.2, desc: '20% 더 빨리 서요' },
    { id: 'p_tyre', tab: 'perf', name: '사계절 타이어 4개', price: 600000, wet: .5, desc: '비 오는 날 제동이 덜 밀려요' },
    { id: 'p_trans', tab: 'perf', name: '변속기·구동계 정비', price: 900000, top: 1.12, desc: '최고 속도가 12% 올라가요' },
    { id: 'p_susp', tab: 'perf', name: '승차감 서스펜션', price: 800000, rate: .15, desc: '손님이 편해요 · 평점 +0.15' },
    // the car and its colour
    { id: 'car_sedan', tab: 'car', name: '쏘나타 택시 (LPG)', price: 25950000, look: { body: 'sedan' }, desc: '현대 2025년형 · 처음부터 있는 차' },
    { id: 'car_ev', tab: 'car', name: '전기 택시 (아이오닉 5 유형)', price: 37300000, look: { body: 'ev' }, acc: 1.1, desc: '조용하고 출발이 빨라요 · 가속 +10%' },
    { id: 'col_orange', tab: 'car', name: '도색 · 꽃담황토 (서울 택시 주황)', price: 1500000, look: { color: '#e8762c', stripe: null }, desc: '서울시 브랜드 택시 색 · 처음 색' },
    { id: 'col_white', tab: 'car', name: '도색 · 흰색 + 노란 띠', price: 1500000, look: { color: '#eceae4', stripe: '#f0c419' }, desc: '' },
    { id: 'col_silver', tab: 'car', name: '도색 · 은색', price: 1500000, look: { color: '#b9bec4', stripe: null }, desc: '' },
    { id: 'col_navy', tab: 'car', name: '도색 · 남색', price: 1500000, look: { color: '#2c3e66', stripe: null }, desc: '' },
    { id: 'col_black', tab: 'car', name: '도색 · 검정 (모범택시 느낌)', price: 1500000, look: { color: '#1d1f24', stripe: '#d8b04a' }, desc: '' },
    // outside
    { id: 'lamp_led', tab: 'out', name: 'LED 슬림 지붕등', price: 150000, look: { lamp: 'led' }, desc: '얇은 막대 모양 · 파란 글씨' },
    { id: 'wheel_alloy', tab: 'out', name: '알로이 휠 (은색)', price: 600000, look: { wheel: 'alloy' }, desc: '' },
    { id: 'wheel_black', tab: 'out', name: '블랙 휠', price: 450000, look: { wheel: 'black' }, desc: '' },
    { id: 'tint', tab: 'out', name: '선팅 (옆·뒤 유리)', price: 200000, look: { tint: true }, desc: '앞 유리는 법으로 막혀 있어 옆·뒤만' },
    // inside
    { id: 'freshener', tab: 'in', name: '방향제 (나무 모양)', price: 8000, rate: .15, desc: '차 안 냄새가 좋아져요 · 평점 +0.15' },
    { id: 'seat', tab: 'in', name: '구슬 시트커버', price: 39000, rate: .1, desc: '시원하고 허리가 편해요 · 평점 +0.1' },
    { id: 'blackbox', tab: 'in', name: '블랙박스 (앞뒤 2채널)', price: 250000, desc: '부딪혀도 평점이 덜 깎여요' },
    { id: 'doll', tab: 'in', name: '대시보드 인형', price: 15000, rate: .05, desc: '달릴 때 고개를 끄덕여요 · 평점 +0.05' },
    { id: 'charger', tab: 'in', name: '뒷좌석 휴대폰 충전기', price: 30000, rate: .1, desc: '손님이 좋아해요 · 평점 +0.1' }];
  ITEMS.forEach(function (it) { it.real = it.price; var v = it.price * PRICE_SCALE; it.price = v < 100000 ? Math.round(v / 100) * 100 : Math.round(v / 1000) * 1000; });
  var SLOT = { car: function (it) { return it.look.body ? 'body' : 'color'; }, out: function (it) { return it.look.lamp ? 'lamp' : it.look.wheel ? 'wheel' : 'tint'; } };
  var DEFAULT = { body: 'sedan', color: '#e8762c', stripe: null, lamp: 'std', wheel: 'steel', tint: false };
  var S = null;
  function fresh() { return { owned: { car_sedan: 1, col_orange: 1 }, equip: JSON.parse(JSON.stringify(DEFAULT)), rateSum: 0, rateN: 0, co: null }; }
  function own(id) { return !!S.owned[id]; }
  function won(n) { return Math.round(n).toLocaleString('ko-KR') + '원'; }
  function money() { return RR.biz ? RR.biz.G.money : 0; }
  function spend(v) { if (money() < v) { RR.toast && RR.toast('돈이 ' + won(v - money()) + ' 모자라요', 2.5); return false; } RR.biz.G.money -= v; RR.sound && RR.sound('coin'); return true; }
  function rating() { return S.rateN ? S.rateSum / S.rateN : 4.5; }
  function look() { var l = JSON.parse(JSON.stringify(DEFAULT)); for (var k in S.equip) l[k] = S.equip[k]; return l; }
  function applyCar() { var p = { acc: 1, brake: 1, top: 1, wet: 1 }; ITEMS.forEach(function (it) { if (!own(it.id)) return; if (it.tab === 'car' && it.look.body && S.equip.body !== it.look.body) return; ['acc', 'brake', 'top'].forEach(function (k) { if (it[k]) p[k] *= it[k]; }); if (it.wet) p.wet *= it.wet; });
    RR.perf = p; if (RR.setTaxiLook) RR.setTaxiLook(look()); }

  // ---------- the company ----------
  function driver() { var used = S.co.fleet.map(function (c) { return c.name; }), pool = NAMES.filter(function (n) { return used.indexOf(n) < 0; }); var name = pool.length ? pool[Math.floor(Math.random() * pool.length)] : '기사 ' + (S.co.fleet.length + 1);
    return { name: name, rate: Math.round((3.6 + Math.random() * 1.3) * 10) / 10 }; }
  function addCar() { var d = driver(); S.co.fleet.push({ no: S.co.fleet.length + 1, name: d.name, rate: d.rate, earned: 0 }); }
  /* the company's money, ride by ride (as the 0.15 boss's room had it): each car looks for a fare, carries it 1-6 km
     to a place in the city and is paid the Seoul fare for it (4,800 won for 1.6 km, 100 won each 131 m after - the
     same meter as yours) when the passenger gets out; the running cost (fuel, upkeep, the driver's wage: Seoul's
     per-shift cost, COST_K of it, at the shop's scale, a shift every five minutes) goes out by the minute. The company's
     day runs faster than yours (a car at an apparent 54 km/h, a fare found in 30-80 s, sooner for a better-rated
     driver), and in the boss's room faster again (x3, x6) */
  var SPD = 15, FARE0 = 4800, FARE_M = 1600, STEP_M = 131, STEP = 100;
  function fareFor(m) { return FARE0 + Math.max(0, Math.ceil((m - FARE_M) / STEP_M)) * STEP; }
  function costMin() { return DAY_COST * COST_K * PRICE_SCALE / SHIFT_MIN; }
  function waitOf(c) { return (30 + 50 * Math.random()) * Math.max(.6, 1.2 - (c.rate - 3.6) * .3); }
  /* what a car makes a minute, on average (the estimate the screens show): a 3.6 km fare a cycle, less the cost */
  function perMin(c) { var cyc = 3600 / SPD + 55 * Math.max(.6, 1.2 - (c.rate - 3.6) * .3); return fareFor(3600) * 60 / cyc - costMin(); }
  function coPerMin() { return S.co ? S.co.fleet.reduce(function (a, c) { return a + perMin(c); }, 0) : 0; }
  var coAcc = 0, coT = 0, fleetT = 0, feed = [], speed = 1;
  function placeName() { var P = (RR.D && RR.D.pois || []).filter(function (q) { return q.nm && !/station/.test(q.k); }); return P.length ? P[Math.floor(Math.random() * P.length)].nm : '한빛시청'; }
  function carTick(c, dt) { if (!c.st) { c.st = 'wait'; c.tm = waitOf(c); c.trips = c.trips || 0; c.km = c.km || 0; c.fares = c.fares || 0; }
    c.tm -= dt; if (c.st === 'ride') c.left = Math.max(0, (c.left || 0) - SPD * dt);
    var cost = costMin() * dt / 60; c.earned -= cost; coAcc -= cost;
    if (c.tm > 0) return;
    if (c.st === 'ride') { var f = fareFor(c.dkm * 1000); c.trips++; c.km += c.dkm; c.fares += f; c.earned += f; coAcc += f; c.last = c.to;
      feed.unshift({ t: performance.now(), no: c.no, s: c.no + '호차 ' + c.name + ' · ' + c.to + ' 하차 +' + won(f) }); if (feed.length > 6) feed.pop(); }
    if (c.st !== 'rest' && Math.random() < .06) { c.st = 'rest'; c.tm = 50 + Math.random() * 50; return; }
    if (c.st !== 'ride') { var d = 1200 + Math.random() * 4800; c.st = 'ride'; c.to = placeName(); c.dkm = d / 1000; c.left = d; c.tm = d / SPD; return; }
    c.st = 'wait'; c.tm = waitOf(c); }
  function status(c) { if (!c.st || c.st === 'wait') return '빈차 · 손님 찾는 중'; if (c.st === 'rest') return '휴식 중'; return '손님 태우고 운행 중 · ' + c.to + '까지 ' + (c.left >= 1000 ? (c.left / 1000).toFixed(1) + ' km' : Math.round(c.left / 10) * 10 + ' m') + ' 남음'; }
  function coTick(dt) { if (!S.co) return; var d2 = dt * speed; S.co.fleet.forEach(function (c) { carTick(c, d2); }); coT += dt;
    var w = coAcc >= 0 ? Math.floor(coAcc) : Math.ceil(coAcc); if (w) { coAcc -= w; RR.biz.G.money += w; S.co.earned += w; }
    if (coT >= 300) { coT = 0; RR.toast && RR.toast('미니택시 운수(주) · 1분에 약 ' + won(coPerMin()) + ' 벌어요 (운영비 빼고)', 3.5); } }
  /* the company's cars on the map: as many of the traffic's cars as it has (up to eight near you) wear its colours */
  function fleetLook() { var l = look(); return { body: 'sedan', color: l.color, stripe: l.stripe, lamp: 'std', wheel: 'steel' }; }
  function showFleet() { if (!S.co || !RR.cars) return; var want = Math.min(8, S.co.fleet.length), have = RR.cars.filter(function (c) { return c.coCar; }), t = RR.taxi, opt = fleetLook(), key = JSON.stringify(opt);
    have.forEach(function (c) { if (c.coKey !== key) { c.opt = opt; c.coKey = key; if (c.m) { RR.scene().remove(c.m); c.m = null; } } });
    for (var i = have.length; i < want; i++) { var cand = RR.cars.filter(function (c) { return !c.coCar && (c.kind === 'car' || c.kind === 'taxi') && c.q && Math.hypot(c.q.x - t.x, c.q.y - t.y) > 60; }); if (!cand.length) break; var c = cand[Math.floor(Math.random() * cand.length)];
      c.coCar = true; c.coNo = i + 1; c.kind = 'taxi'; c.body = 'sedan'; c.opt = opt; c.coKey = key; if (c.m) { RR.scene().remove(c.m); c.m = null; } } }

  // ---------- the screen: the garage's tabs and the company ----------
  var TABS = [['perf', '성능'], ['car', '차종·색'], ['out', '외관'], ['in', '소품'], ['co', '회사']], tab = 'perf', open = false;
  var css = document.createElement('style'); css.textContent = '#s-gar .card { width: min(640px, 94vw); text-align: left; padding: 14px 16px; } #s-gar .tabs { display: flex; gap: 6px; margin: 6px 0 10px; flex-wrap: wrap; } #s-gar .tabs button { font-family: inherit; font-size: 14px; padding: 5px 12px; border-radius: 6px; border: 2px solid #000; background: #2c323c; color: #f4efe2; } #s-gar .tabs button.on { background: #e8913a; color: #1b1206; }'
    + ' #s-gar .list { max-height: 56vh; overflow-y: auto; } #s-gar .it { display: flex; align-items: center; gap: 10px; padding: 7px 4px; border-bottom: 1px solid #2c323c; } #s-gar .it .nm { flex: 1; font-size: 14px; } #s-gar .it .ds { font-size: 11px; color: #b9b2a1; margin-top: 2px; }'
    + ' #s-gar .it button { font-family: inherit; font-size: 13px; min-width: 96px; padding: 6px 8px; border-radius: 6px; border: 2px solid #000; background: #f2c230; color: #111; } #s-gar .it button.own { background: #3a3f4a; color: #f4efe2; } #s-gar .it button.lock { background: #2c323c; color: #8b8577; } #s-gar .top { display: flex; justify-content: space-between; font-size: 15px; }';
  document.head.appendChild(css);
  var sec = document.createElement('section'); sec.id = 's-gar'; sec.className = 'scr'; sec.hidden = true; sec.innerHTML = '<div class="card"><div class="top"><b id="g-title">차고</b><span id="g-money"></span></div><div class="tabs" id="g-tabs"></div><div class="list" id="g-list"></div><button id="g-close" class="mbtn alt" style="margin-top:10px">닫기</button></div>';
  document.body.appendChild(sec);
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function row(name, desc, label, cls, fn) { var r = el('div', 'it'), n = el('div', 'nm', name + (desc ? '<div class="ds">' + desc + '</div>' : '')), b = el('button', cls || '', label); r.appendChild(n); r.appendChild(b); if (fn) b.addEventListener('click', fn); $('g-list').appendChild(r); return r; }
  function draw() { $('g-money').textContent = '가진 돈 ' + won(money()) + ' · 평점 ★' + rating().toFixed(1); var tb = $('g-tabs'); tb.textContent = '';
    TABS.forEach(function (t) { var b = el('button', t[0] === tab ? 'on' : '', t[1]); b.addEventListener('click', function () { tab = t[0]; draw(); }); tb.appendChild(b); });
    $('g-list').textContent = ''; if (tab === 'co') return drawCo();
    ITEMS.filter(function (it) { return it.tab === tab; }).forEach(function (it) { var has = own(it.id), slot = SLOT[it.tab] && SLOT[it.tab](it), on = slot && (slot === 'body' ? S.equip.body === it.look.body : slot === 'color' ? S.equip.color === it.look.color : S.equip[slot] === it.look[slot]);
      var label = !has ? won(it.price) : !slot ? '있음' : on ? (slot === 'tint' || slot === 'lamp' || slot === 'wheel' ? '빼기' : '사용 중') : '쓰기', cls = !has ? (money() >= it.price ? '' : 'lock') : 'own';
      row(it.name, it.desc + (it.real ? ' · 실제 ' + won(it.real) : ''), label, cls, function () {
        if (!has) { if (!spend(it.price)) return; S.owned[it.id] = 1; if (slot) equip(it, slot); RR.toast && RR.toast(it.name + ' 샀어요', 2); }
        else if (slot) { if (on && (slot === 'tint' || slot === 'lamp' || slot === 'wheel')) S.equip[slot] = DEFAULT[slot]; else equip(it, slot); }
        applyCar(); RR.biz.save(); draw(); }); }); }
  function equip(it, slot) { if (slot === 'color') { S.equip.color = it.look.color; S.equip.stripe = it.look.stripe; } else S.equip[slot] = it.look[slot]; }
  function drawCo() { var co = S.co;
    if (!co) { row('택시회사 설립 · 미니택시 운수(주)', '차고지(차 5대)와 첫 차 한 대·기사 한 명이 딸려 와요. 회사 차는 손님을 태울 때마다 요금을 벌어요 (운영비 빼고 한 대에 1분 약 ' + won(perMin({ rate: 4.2 })) + ')', won(CO_FOUND), money() >= CO_FOUND ? '' : 'lock', function () {
        if (!spend(CO_FOUND)) return; S.co = { name: '미니택시 운수(주)', depot: 0, fleet: [], earned: 0, since: Date.now() }; addCar(); RR.toast && RR.toast('미니택시 운수(주)를 세웠어요!', 3); RR.biz.save(); draw(); }); return; }
    var dp = DEPOTS[co.depot], nx = DEPOTS[co.depot + 1];
    row(co.name, '차 ' + co.fleet.length + '/' + dp.cap + '대 · 1분에 약 ' + won(coPerMin()) + ' · 지금까지 ' + won(co.earned), '', 'own', null).querySelector('button').style.visibility = 'hidden';
    row('차 한 대 더 (법인 면허 + 새 쏘나타 + 기사 채용)', dp.name + '에 ' + (dp.cap - co.fleet.length) + '대 자리 남음', co.fleet.length >= dp.cap ? '자리 없음' : won(CO_CAR), co.fleet.length < dp.cap && money() >= CO_CAR ? '' : 'lock', function () {
      if (co.fleet.length >= dp.cap) { RR.toast && RR.toast('차고지가 꽉 찼어요 · 차고지를 넓혀야 해요', 2.5); return; } if (!spend(CO_CAR)) return; addCar(); var c = co.fleet[co.fleet.length - 1]; RR.toast && RR.toast(c.no + '호차 · ' + c.name + ' 기사 (★' + c.rate.toFixed(1) + ') 출발!', 3); RR.biz.save(); draw(); });
    if (nx) row('차고지 옮기기 · ' + nx.name, '차 ' + nx.cap + '대까지', won(nx.price), money() >= nx.price ? '' : 'lock', function () { if (!spend(nx.price)) return; co.depot++; RR.toast && RR.toast(nx.name + '로 옮겼어요', 2.5); RR.biz.save(); draw(); });
    row('사장실 · 실시간 운행 보기', '운전하지 않고 위에서 회사 차들을 지켜봐요 · 차를 누르면 따라가요 · 시간 ×1 ×3 ×6', '사장실로', '', function () { close(true); if (RR.biz && RR.biz.boss) RR.biz.boss(true); });
    co.fleet.forEach(function (c) { if (!c.st) carTick(c, 0); row(c.no + '호차 · ' + c.name + ' 기사 ★' + c.rate.toFixed(1), '<b style="color:' + (c.st === 'ride' ? '#7fe08a' : c.st === 'rest' ? '#b9b2a1' : '#ffd23a') + '">' + status(c) + '</b><br>운행 ' + (c.trips || 0) + '회 · ' + (c.km || 0).toFixed(1) + ' km · 받은 요금 ' + won(c.fares || 0) + (c.last ? ' · 마지막 손님 ' + c.last : '') + ' · 운영비 빼고 ' + won(c.earned), '기사 바꾸기', '', function () { var d = driver(); c.name = d.name; c.rate = d.rate; RR.toast && RR.toast(c.no + '호차에 ' + d.name + ' 기사 (★' + d.rate.toFixed(1) + ')', 2.5); RR.biz.save(); draw(); }); }); }
  $('g-close').addEventListener('click', function () { close(); });
  function close(quiet) { open = false; sec.hidden = true; if (RR.biz && !quiet) RR.biz.back(); }

  RR.career = {
    load: function (saved) { S = saved && saved.owned ? saved : fresh(); var f = fresh(); for (var k in f) if (S[k] == null) S[k] = f[k]; for (var k2 in DEFAULT) if (S.equip[k2] == null) S.equip[k2] = DEFAULT[k2]; if (RR.ready) applyCar(); },
    reset: function () { S = fresh(); applyCar(); },
    save: function () { return S; },
    apply: function () { applyCar(); },
    /* a ride ends: the passenger's stars */
    ride: function (o) { var bonus = 0; ITEMS.forEach(function (it) { if (it.rate && own(it.id)) bonus += it.rate; });
      var r = 4.4 + bonus - Math.min(1.2, (o.harsh || 0) * .4) - (o.knocks || 0) * (own('blackbox') ? .4 : .8); r = Math.max(1, Math.min(5, Math.round(r * 2) / 2)); S.rateSum += r; S.rateN++; return '★' + r.toFixed(1); },
    /* how many people wait for a taxi near you: more with a better rating */
    hails: function () { return Math.max(2, Math.min(6, Math.round(4 + (rating() - 4.3) * 3))); },
    rating: rating,
    perMin: coPerMin, company: function () { return S && S.co; },
    /* the depot: the company's, or before there is one the taxi's own garage (the first depot's place) */
    depot: function () { var d = DEPOTS[S && S.co ? S.co.depot : 0]; return { nm: S && S.co ? d.name : '내 차고지 (' + d.name + ')', x: d.at[0], y: d.at[1] }; },
    status: status, feed: function () { return feed; }, speed: function (v) { if (v) speed = v; return speed; }, fareFor: fareFor,
    tick: function (dt) { if (!S) return; coTick(dt); fleetT -= dt; if (fleetT <= 0) { fleetT = 3; showFleet(); } },
    open: function (t) { if (t) tab = t; open = true; sec.hidden = false; draw(); setTimeout(function () { var c = sec.firstElementChild; c.style.zoom = 1; var r = c.getBoundingClientRect(), k = Math.min(1, (innerHeight - 12) / r.height, innerWidth * .96 / r.width); c.style.zoom = Math.max(.45, k).toFixed(3); }, 0); },
    isOpen: function () { return open; }, close: close
  };
})();
