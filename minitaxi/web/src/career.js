// career.js — the driver's working life. You start as a company (법인) taxi driver at 미니택시 운수(주).
//
// Seoul's company taxis work under the full-revenue system (전액관리제, in force since 1 January 2020): the driver hands in
// every fare of the shift and is paid a monthly wage; since January 2021 Seoul's company drivers are salaried for at least
// 40 hours a week (월급제). Docking a shortfall against the monthly target from the wage is forbidden, and the performance
// bonus must be paid as wages on the payslip (Seoul city / Seoul Shinmun, 2025-11-24). The base wage here is the 2026
// legal minimum: 10,320 won an hour, 2,156,880 won a month for 209 hours (Ministry of Employment and Labor, 2025-08-05).
// The monthly target (기준금) and the bonus share differ from company to company and are not published: the values below
// are the game's own (TARGET, SHARE). Tax and social insurance are left out of the payslip.
//
// A shift is ten hours, day (07-17) or night (19-05) in turn, as Seoul's two-shift companies run; it passes in twenty real
// minutes. Twenty shifts make a month. The company pays the LPG (fuel is a company cost under 전액관리제); fines are the
// driver's. Passengers rate each ride out of five (Kakao T lets them, and uses the rating when it hands out calls): hard
// braking, knocks and red lights lose stars, a clean, pleasant car gains them; a good average brings more calls.
//
// The garage: interior items a company driver may fit in the cab are on sale now; the car, its colour, the outside and the
// parts open when you own your taxi (private licence, next stage) and can be previewed meanwhile. Car prices: Sonata taxi
// 25,950,000 won (Hyundai, 2025 model); an Ioniq 5 taxi 37,300,000 won in Seoul after subsidies (2023 reports). Other
// prices are typical shop prices, not from a published list.
'use strict';
(function () {
  var BASE = 2156880, TARGET = 1200000, SHARE = .6, SHIFTS = 20, START_SAVINGS = 300000;
  var PAY_SCALE = 2;   /* the game pays twice the real wage (base and bonus), so saving up does not take months of play */
  /* The private (개인) taxi. Seoul issues no new licences, so one is bought from a holder: about 115 million won (April
     2026, brokers' reports; Seoul publishes yearly transfer prices). Buyers need a taxi driving qualification and five
     years without an accident, take a transfer course (about 520,000 won) and pay into the private-taxi mutual fund
     (2-3 million won); banks lend against the licence (Hana Bank's private-taxi loan: up to 50 million, 12-72 months).
     All of these are sources of uneven reliability (blogs and an old bank page). In the game, as in the garage, prices
     are halved; the game asks for a month on the company's payroll and ten shifts running without a knock or a red
     light; the licence is 80 % on loan at 3 % a year over 60 months and the car on 60-month instalments (game values),
     the mutual-fund cover 80,000 won a month (a game value).
     A shift is ten hours squeezed into twenty minutes (it was ten; a long fare to another town needs the time), so far
     fewer passengers ride than in a real day: a private driver's takings are counted DAY_K times over. DAY_K = 7.5 (15
     when a shift was ten minutes, halved with twice the time to earn in): Seoul's 2025 company-taxi wage model sets the monthly takings
     target at 4.6 million won (2025 labour-management model, as reported), about 3.8 times the game's 1,200,000 (600,000 for ten-minute shifts), times the
     game's doubling of wages. Fuel bought as a private driver is counted the same way, at half price. */
  /* Home. As a private driver you park in front of where you live and start each shift there. You start in a one-room
     flat on monthly rent and may move up. Seoul prices: a one-room flat in a villa, 10 million deposit and 640,000 won a
     month, or 211.94 million on jeonse (Dabang, December 2025); a standard (84 m2) apartment, 730 million on jeonse or
     1.36 billion to buy (2026 second quarter, News1). In the game deposits and prices are a tenth (HOME_SCALE), rent half
     (PRICE_SCALE). Moving gets the old deposit back; a flat bought is kept. Apartments have an underground car park with a
     charger: an electric taxi starts each shift full. */
  var HOME_SCALE = .1, HOMES = [
    { id: 'h1', type: 'villa', name: '원룸 (월세)', dep: 10000000, rent: 640000, desc: '빌라 원룸 · 보증금 + 매달 월세' },
    { id: 'h2', type: 'villa', name: '원룸 (전세)', dep: 211940000, rent: 0, desc: '빌라 원룸 · 월세 없음, 이사 때 보증금 돌려받음' },
    { id: 'h3', type: 'apt', name: '아파트 (전세)', dep: 730000000, rent: 0, desc: '84㎡ · 지하주차장 전기차 충전기' },
    { id: 'h4', type: 'apt', name: '아파트 (내 집)', dep: 1360000000, rent: 0, own: true, desc: '84㎡ 매매 · 지하주차장 전기차 충전기' }];
  HOMES.forEach(function (h) { h.realDep = h.dep; h.dep = Math.round(h.dep * HOME_SCALE / 10000) * 10000; h.rent = Math.round(h.rent * .5 / 1000) * 1000; });
  /* The company. You buy 미니택시 운수(주), the firm you started at, with five cars and their drivers, and run it while still
     driving your own taxi. Seoul's own costing (2016, cars run by two drivers a day): a company taxi takes 326,900 won a day
     and costs 290,011 won a day to run, wages included; per ten-hour shift that is 163,450 in and 145,006 out. A car that
     stands idle still costs about a fifth (insurance, the depot, the licence) - a game value. Each driver's takings move
     with their rating and with the day. How much a firm or a company licence sells for is not published (Seoul buys back
     idle ones by tender), and neither is a minimum fleet in the sources found, so the company's price, the price of another
     car (licence and car) and the share of costs the game charges are the game's own: COST_K = .75 (a quarter off, so
     running cars pays as it does not quite in reality). */
  var CO_CARS = 5, CO_PRICE = 140000000, CAR_SLOT = 23000000, DAY_IN = 163450, DAY_COST = 145006, IDLE_K = .2, COST_K = .75;
  var NAMES = ['김민수', '이영호', '박정훈', '최성민', '정재원', '강동현', '조현우', '윤상철', '장미경', '임수진', '한지훈', '오세영', '서태윤', '신동욱', '권혁준', '황보람', '안재석', '송민호', '전경희', '홍길수'];
  var LICENSE = 115000000, EDU = 520000, FUND = 2500000, LOAN_SHARE = .8, RATE = .03, MONTHS = 60, INSURE = 80000, DAY_K = 7.5, MIN_PER_SEC = .5;
  var G = MT.G, $ = function (id) { return document.getElementById(id); };
  var ITEMS = [
    // interior: a company driver may fit these
    { id: 'freshener', tab: 'in', name: '방향제 (나무 모양)', price: 8000, rate: .15, desc: '차 안 냄새가 좋아져요 · 평점 +0.15' },
    { id: 'seat', tab: 'in', name: '구슬 시트커버', price: 39000, rate: .1, desc: '시원하고 허리가 편해요 · 평점 +0.1' },
    { id: 'blackbox', tab: 'in', name: '블랙박스 (앞뒤 2채널)', price: 250000, desc: '사고 때 억울하지 않게 · 부딪혀도 평점이 덜 깎여요' },
    { id: 'mount', tab: 'in', name: '휴대폰 거치대', price: 19000, desc: '대시보드에 내비를 띄워요' },
    { id: 'doll', tab: 'in', name: '대시보드 인형', price: 15000, rate: .05, desc: '달릴 때 고개를 끄덕여요 · 평점 +0.05' },
    { id: 'wheelcov', tab: 'in', name: '가죽 핸들커버', price: 25000, desc: '운전대가 갈색 가죽으로 바뀌어요' },
    // the car and its colour (own taxi)
    { id: 'car_sedan', tab: 'car', name: '쏘나타 택시 (LPG)', price: 25950000, look: { body: 'sedan' }, desc: '현대 2025년형 (실제 2,595만 원부터)' },
    { id: 'car_ev', tab: 'car', name: '전기 택시 (아이오닉 5 유형)', price: 37300000, look: { body: 'ev' }, desc: '충전비가 LPG보다 싸요 (실제 서울 보조금 반영가 3,730만 원)', fuel: .5 },
    { id: 'col_orange', tab: 'car', name: '도색 · 꽃담황토 (서울 택시 주황)', price: 1500000, look: { color: '#e8762c', stripe: null }, desc: '서울시 브랜드 택시 색' },
    { id: 'col_white', tab: 'car', name: '도색 · 흰색 + 노란 띠', price: 1500000, look: { color: '#eceae4', stripe: '#f0c419' }, desc: '' },
    { id: 'col_silver', tab: 'car', name: '도색 · 은색', price: 1500000, look: { color: '#b9bec4', stripe: null }, desc: '' },
    { id: 'col_navy', tab: 'car', name: '도색 · 남색', price: 1500000, look: { color: '#2c3e66', stripe: null }, desc: '' },
    // outside
    { id: 'lamp_led', tab: 'out', name: 'LED 슬림 지붕등', price: 150000, look: { lamp: 'led' }, desc: '얇은 막대 모양 · 파란 글씨' },
    { id: 'wheel_alloy', tab: 'out', name: '알로이 휠 (은색)', price: 600000, look: { wheel: 'alloy' }, desc: '' },
    { id: 'wheel_black', tab: 'out', name: '블랙 휠', price: 450000, look: { wheel: 'black' }, desc: '' },
    { id: 'tint', tab: 'out', name: '선팅 (옆·뒤 유리)', price: 200000, look: { tint: true }, desc: '앞 유리는 법으로 막혀 있어 옆·뒤만' },
    // parts
    { id: 'p_fuel', tab: 'perf', name: '연비 정비 (인젝터·점화)', price: 300000, fuel: .85, desc: '연료가 15% 덜 들어요' },
    { id: 'p_brake', tab: 'perf', name: '고성능 브레이크 패드', price: 120000, brake: 1.2, desc: '20% 더 빨리 서요' },
    { id: 'p_tyre', tab: 'perf', name: '사계절 타이어 4개', price: 600000, grip: .5, desc: '비 오는 날 미끄러짐이 절반으로' },
    { id: 'p_susp', tab: 'perf', name: '승차감 서스펜션', price: 800000, rate: .15, desc: '손님이 편해요 · 평점 +0.15' }];
  /* every price in the garage is the real one times PRICE_SCALE (half, for the game, as fines are at a tenth); kept to
     round figures: to 100 won under 100,000 won, to 10,000 won above */
  var PRICE_SCALE = .5;
  ITEMS.forEach(function (it) { it.real = it.price; var v = it.price * PRICE_SCALE; it.price = v < 100000 ? Math.round(v / 100) * 100 : Math.round(v / 10000) * 10000; });
  var TABS = [['lic', '면허'], ['co', '회사'], ['home', '집'], ['in', '소품'], ['car', '차종·색'], ['out', '외관'], ['perf', '성능']];
  var LICENSE_SCALE = .3;   /* the licence alone is cut harder than the shop: 30 % of the real price, it being a game */
  LICENSE *= LICENSE_SCALE; EDU *= PRICE_SCALE; FUND *= PRICE_SCALE;
  var DEFAULT_LOOK = { body: 'sedan', color: '#e8762c', stripe: null, lamp: 'std', wheel: 'steel', tint: false };   // the company's car: a Sonata in Seoul orange
  var S = null, preview = null;

  function fresh() { return { stage: 'corp', month: 1, shift: 1, monthRev: 0, shiftRev: 0, shiftTrips: 0, shiftKm: 0, km0: 0, shiftFines: 0, rateSum: 0, rateN: 0, dayRate: [0, 0], owned: {}, equip: {}, slips: [], clean: 0, shiftKnocks: 0, shiftRed: 0, shiftRaw: 0, shiftFuel: 0, monthIncome: 0, loans: [], home: 'h1', fleet: [], coMonth: 0, coShift: 0, coDay: null, mode: 'drive' }; }
  function own(id) { return !!S.owned[id]; }
  function item(id) { for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i]; return null; }
  function canBuy(it) { return it.tab === 'in' || S.stage !== 'corp'; }
  function isNight() { return S.shift % 2 === 0; }
  function shiftStart() { return (S.month - 1) * SHIFTS * 1440 + (S.shift - 1) * 1440 + (isNight() ? 19 * 60 : 7 * 60); }
  function dateOf() { var d = new Date(2026, 2, 2); d.setDate(d.getDate() + (S.month - 1) * 30 + (S.shift - 1)); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  function rating() { return S.rateN ? S.rateSum / S.rateN : 4.5; }

  /* find each home in the city: a named villa for the flats, an apartment block for the apartments, each with a parking
     spot on a lot (or the footway) right in front of it, facing the nearest road */
  var spots = null;
  function homeSpots() {
    if (spots) return spots; var C = MT.city, N = MT.N, T = MT.T, used = [], out = {};
    function spotFor(b) {
      var best = null, bd = 1e9, cx = b.x + b.w / 2, cy = b.y + b.d / 2;
      for (var y = b.y - 3; y <= b.y + b.d + 3; y++) for (var x = b.x - 3; x <= b.x + b.w + 3; x++) { var c = C.at(x, y); if (c !== T.LOT && c !== T.WALK) continue; var d = Math.abs(x + .5 - cx) + Math.abs(y + .5 - cy) + (c === T.WALK ? 3 : 0); if (d < bd) { bd = d; best = [x, y]; } }
      if (!best) return null; var a = 0, rd = 1e9, DXk = [0, 1, 0, -1], DYk = [-1, 0, 1, 0];
      // face the nearest road, unless a building stands right behind (the chase camera would sit in its wall): then turn
      var clearBehind = function (k) { for (var r = 1; r <= 4; r++) { var c2 = C.at(best[0] - DXk[k] * r, best[1] - DYk[k] * r); if (c2 === T.BLD || c2 < 0) return false; } return true; };
      for (var k = 0; k < 4; k++) { if (!clearBehind(k)) continue; for (var r = 1; r < 10; r++) { var X = best[0] + DXk[k] * r, Y = best[1] + DYk[k] * r; if (C.at(X, Y) === T.ROAD) { if (r < rd) { rd = r; a = k * Math.PI / 2; } break; } } }
      if (rd === 1e9) for (k = 0; k < 4; k++) if (clearBehind(k)) { a = k * Math.PI / 2; break; }
      return { x: best[0] + .5, y: best[1] + .5, a: a, bx: b.x + b.w / 2, by: b.y + b.d / 2, bh: b.H || 12 };
    }
    var far = function (p) { return used.every(function (u) { return Math.hypot(u.x - p.x, u.y - p.y) > 30; }); };
    HOMES.forEach(function (h) {
      var cands = C.blds.filter(function (b) { return (h.type === 'villa' ? b.kind === 'villa' : b.kind === 'apt' && b.place) && b.x > 16 && b.y > 16 && b.x < N - 20 && b.y < N - 20 && (!C.townOf || C.townOf(b.x, b.y) === 0);   /* homes in Seoul, where the company is */ }).map(function (b) { return { b: b, name: b.place ? b.place.name : '골목 빌라' }; });   // not at the city's edge
      var g = C.garage; cands.sort(function (a, b) { return Math.hypot(a.b.x - g.x, a.b.y - g.y) - Math.hypot(b.b.x - g.x, b.b.y - g.y); });   // the nearest to the depot first: the first flat is a short way from the company
      for (var i = 0; i < cands.length; i++) { var sp = spotFor(cands[i].b); if (sp && far(sp)) { sp.name = cands[i].name; out[h.id] = sp; used.push(sp); break; } }
    });
    // no parked car on the spots
    C.parked = C.parked.filter(function (q) { return !used.some(function (u) { return Math.hypot(u.x - q.x, u.y - q.y) < 1.5; }); });
    spots = out; return spots;
  }
  function home() { for (var i = 0; i < HOMES.length; i++) if (HOMES[i].id === S.home) return HOMES[i]; return HOMES[0]; }
  function homeSpot() { var hs = homeSpots(); return hs[S.home] || hs.h1 || null; }

  MT.career = {
    /* the title screen, before a game starts: show a saved private driver's car in front of their home */
    peek: function (saved) { if (!saved || !saved.stage) return; S = saved; var f0 = fresh(); for (var k0 in f0) if (S[k0] == null) S[k0] = f0[k0]; var hs0 = homeSpot(); if (hs0) MT.view.setHome({ name: hs0.name, bx: hs0.bx, by: hs0.by, bh: hs0.bh }); if (MT.view.rebuildMe) MT.view.rebuildMe(); },
    base: function () { var h = S && S.stage !== 'corp' ? homeSpot() : null; return h || MT.city.garage; },   // where shifts start
    homeSpot: function () { return S ? homeSpot() : null; },
    begin: function (saved) {
      S = saved && saved.stage ? saved : fresh(); preview = null; var f0 = fresh(); for (var k0 in f0) if (S[k0] == null) S[k0] = f0[k0];   // saves from before a field existed
      if (!saved || !saved.stage) { G.money = START_SAVINGS; G.clock = shiftStart(); }
      S.km0 = G.km; S.ended = false; mountUI(); var hs0 = homeSpot(); if (hs0) MT.view.setHome({ name: hs0.name, bx: hs0.bx, by: hs0.by, bh: hs0.bh });
      if (S.stage !== 'corp' && MT.toGarage) MT.toGarage(); if (S.stage === 'company' && S.mode === 'tycoon') setTimeout(function () { setMode('tycoon'); }, 0);
      MT.toast && setTimeout(function () { MT.toast(dateOf() + ' ' + (isNight() ? '야간' : '주간') + ' 근무 시작 · ' + (S.stage === 'company' ? '미니택시 운수(주) 사장' : S.stage === 'private' ? '내 개인택시' : '미니택시 운수(주) 법인택시'), 4); }, 5200);
      if (MT.view.rebuildMe) MT.view.rebuildMe();
    },
    save: function () { return S; },
    rate: function () { return MIN_PER_SEC * (S && S.stage === 'company' && S.mode === 'tycoon' ? tycSpeed : 1); },   // game minutes per real second: ten hours in twenty minutes (faster in the tycoon view)
    companyPaysFuel: function () { return S && S.stage === 'corp'; },
    fuelCost: function (c) { var v = Math.round(c * DAY_K * PRICE_SCALE / 10) * 10; if (S) S.shiftFuel += v; return v; },   // a private driver pays, counted like the takings
    knock: function () { if (S) S.shiftKnocks++; },
    dispatch: function () { return Math.max(.6, Math.min(1.35, .6 + (rating() - 3) * .3)); },
    perf: function (k) { var v = 1; if (!S) return v; ITEMS.forEach(function (it) { if (it[k] && S.owned[it.id] && (it.tab !== 'car' || S.equip.body === it.look.body)) v *= it[k]; }); return v; },
    fine: function (v) { if (S) { S.shiftFines += v; S.shiftRed++; } },
    // a ride ends: the rating, and where the money goes
    fare: function (fare, o) {
      var bonus = 0; ITEMS.forEach(function (it) { if (it.rate && own(it.id)) bonus += it.rate; });
      var r = 4.6 + bonus - Math.min(1.2, (o.harsh || 0) * .5) - (o.knocks || 0) * (own('blackbox') ? .4 : .8) - (o.red || 0) * 1.0; r = Math.max(1, Math.min(5, r)); r = Math.round(r * 2) / 2;
      S.rateSum += r; S.rateN++; S.shiftTrips++;
      if (S.stage === 'corp') { S.shiftRev += fare; S.monthRev += fare; return '회사 입금 · 손님 평점 ★' + r.toFixed(1); }
      S.shiftRaw += fare; return '내 수입 · 손님 평점 ★' + r.toFixed(1);
    },
    label: function () { if (!S) return ''; return (S.stage === 'company' ? '사장 · ' : S.stage === 'private' ? '개인 · ' : '') + dateOf() + ' ' + (isNight() ? '야간' : '주간') + ' ' + S.shift + '/' + SHIFTS + ' · ★' + rating().toFixed(1); },
    tick: function (dt) {
      if (!S || S.ended) return; var p = G.car; companyTick(); drawCoChip(); if (S.mode === 'tycoon') tycTick(dt);
      if (G.clock >= shiftStart() + 600) { if (p.occ) { if (!S.waitMsg) { S.waitMsg = true; MT.toast('근무 시간이 끝났어요 · 마지막 손님을 내려 드리면 퇴근해요', 4); } } else endShift(); }
      var gb = $('b-gar'); if (gb) { var bs = MT.career.base(), near = Math.hypot(p.x - bs.x, p.y - bs.y) < 5 && Math.abs(p.v) < .3; gb.hidden = !near; gb.textContent = S.stage === 'corp' ? '차고 들어가기' : '집 주차장'; }
    },
    owned: function () { return S ? S.owned : {}; }
  };
  /* the look of the player's taxi: the company car, or what you own and fitted; in the garage, what you are previewing */
  MT.myLook = function () { var l = {}; for (var k in DEFAULT_LOOK) l[k] = DEFAULT_LOOK[k]; if (S && S.stage !== 'corp') for (var k2 in S.equip) l[k2] = S.equip[k2]; if (preview) for (var k3 in preview) l[k3] = preview[k3]; return l; };

  // ---- screens ----
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var ui = null;
  function mountUI() {
    if (ui) return; ui = {};
    var st = el('style'); st.textContent = [
      '#s-shift .row, #s-slip .row, #s-gar .row { display: flex; justify-content: space-between; gap: 18px; margin: 5px 0; font-size: 15px; } #s-shift .big { font-size: 22px; color: #ffb04a; }',
      '#s-shift .bar { height: 10px; background: #2a2f38; border: 2px solid #000; margin: 6px 0 10px; } #s-shift .bar b { display: block; height: 100%; background: #f2a531; }',
      '#s-gar { justify-content: flex-start; background: none; pointer-events: none; } #s-gar .gp { pointer-events: auto; width: min(430px, 52vw); height: 100%; box-sizing: border-box; background: rgba(16, 19, 25, .94); border-right: 3px solid #000; padding: 12px 14px; display: flex; flex-direction: column; }',
      '#s-gar .tabs { display: flex; gap: 4px; margin: 6px 0; } #s-gar .tabs button { flex: 1; font: inherit; font-size: 13px; padding: 6px 2px; border: 2px solid #000; background: #2a2f38; color: #ddd; border-radius: 4px; } #s-gar .tabs button.on { background: #f2a531; color: #111; }',
      '#s-gar .list { flex: 1; overflow-y: auto; } #s-gar .it { display: flex; align-items: center; gap: 8px; padding: 7px 4px; border-bottom: 1px solid #2a2f38; } #s-gar .it .nm { flex: 1; font-size: 14px; } #s-gar .it .ds { font-size: 11px; color: #9aa3ad; }',
      '#s-gar .it button { font: inherit; font-size: 13px; min-width: 86px; padding: 6px 4px; border: 2px solid #000; border-radius: 4px; background: #f2a531; color: #111; } #s-gar .it button.own { background: #3a8a5a; color: #fff; } #s-gar .it button.lock { background: #3a3f48; color: #bbb; }',
      '#s-gar .note { font-size: 11px; color: #9aa3ad; margin-top: 6px; } #s-gar .title { font-size: 20px !important; margin: 0; } #b-gar { left: 50%; transform: translateX(-50%); top: 92px; width: 130px; height: 40px; font-size: 15px; border-color: rgba(242, 165, 49, .8); background: rgba(40, 30, 10, .8); }'].join('\n');
    document.head.appendChild(st);
    var b = el('div', 'btn', '차고 들어가기'); b.id = 'b-gar'; b.hidden = true; $('hud').appendChild(b); b.addEventListener('pointerdown', function (e) { e.preventDefault(); openGarage(); });
    ['s-shift', 's-slip', 's-gar'].forEach(function (id) { var s2 = el('section', 'scr'); s2.id = id; s2.hidden = true; document.body.appendChild(s2); if (MT.uiScale) s2.style.zoom = MT.uiScale; });
  }
  function won(v) { return MT.won(Math.round(v)); }

  function endShift() {
    S.ended = true; MT.paused = true; if (tyc) tyc.hidden = true; var km = G.km - S.km0, day = S.shiftRev, prog = Math.min(1, S.monthRev / TARGET);
    if (!S.shiftKnocks && !S.shiftRed) S.clean++; else S.clean = 0;   // shifts running without a knock or a red light
    var sc = $('s-shift'); sc.innerHTML = ''; var c = el('div', 'card'); sc.appendChild(c);
    c.appendChild(el('div', 'title px', '퇴근 · ' + dateOf() + ' ' + (isNight() ? '야간' : '주간')));
    c.appendChild(el('div', 'row', '<span>운행</span><span>' + S.shiftTrips + '회 · ' + km.toFixed(1) + ' km · 무사고 연속 ' + S.clean + '회</span>'));
    if (S.stage !== 'corp') {
      var inc = S.shiftRaw * DAY_K; G.money += inc; S.monthIncome += inc;
      c.appendChild(el('div', 'row', '<span>오늘 받은 요금 (게임 손님)</span><span>' + won(S.shiftRaw) + '</span>'));
      c.appendChild(el('div', 'row', '<span>오늘 수입 (하루 환산 × ' + DAY_K + ')</span><span class="big" style="color:#7fe08a">+' + won(inc) + '</span>'));
      if (S.shiftFuel) c.appendChild(el('div', 'row', '<span>연료비</span><span>−' + won(S.shiftFuel) + '</span>'));
      if (S.stage === 'company') { var co = companyShift(); G.money += co.profit; S.coMonth += co.profit;
        c.appendChild(el('div', 'row', '<span>회사 · 운행 ' + co.run + '/' + S.fleet.length + '대 · 수입 ' + won(co.inc) + ' − 비용 ' + won(co.cost) + '</span><span style="color:' + (co.profit >= 0 ? '#7fe08a' : '#ff7a6a') + '">' + (co.profit >= 0 ? '+' : '') + won(co.profit) + '</span>'));
        if (co.best) c.appendChild(el('div', 'note', '오늘 가장 많이 번 기사: ' + co.best.name + ' (' + won(co.best.inc) + ')'));
        co.events.slice(0, 3).forEach(function (e) { c.appendChild(el('div', 'note', '<span style="color:#ffd27a">' + e + '</span>')); }); }
      c.appendChild(el('div', 'row', '<span>이번 달 수입 누적</span><span>' + won(S.monthIncome) + '</span>'));
      c.appendChild(el('div', 'note', '게임 근무 20분이 실제 10시간이라 손님 수가 실제 하루보다 훨씬 적어요. 그래서 받은 요금을 ' + DAY_K + '배로 셈해요.'));
    } else {
      c.appendChild(el('div', 'row', '<span>오늘 운송수입 (회사 입금)</span><span class="big">' + won(day) + '</span>'));
      c.appendChild(el('div', 'row', '<span>이번 달 누적 / 기준금</span><span>' + won(S.monthRev) + ' / ' + won(TARGET) + '</span>'));
      var bar = el('div', 'bar', '<b style="width:' + Math.round(prog * 100) + '%"></b>'); c.appendChild(bar);
    }
    if (S.shiftFines) c.appendChild(el('div', 'row', '<span>과태료 (본인 부담)</span><span>−' + won(S.shiftFines) + '</span>'));
    c.appendChild(el('div', 'row', '<span>손님 평점 (전체 평균)</span><span>★' + rating().toFixed(2) + '</span>'));
    c.appendChild(el('div', 'row', '<span>내 지갑</span><span>' + won(G.money) + '</span>'));
    var last = S.shift >= SHIFTS, go = el('button', 'mbtn', last ? (S.stage !== 'corp' ? '이번 달 정산' : '이번 달 월급 받기') : '다음 근무 · ' + (isNight() ? '주간 07:00' : '야간 19:00'));
    var gar = el('button', 'mbtn alt', '차고 (차 꾸미기)'); c.appendChild(go); c.appendChild(gar);
    go.addEventListener('click', function () { sc.hidden = true; if (last) (S.stage !== 'corp' ? statement : payslip)(); else nextShift(); });
    gar.addEventListener('click', function () { sc.hidden = true; openGarage(function () { sc.hidden = false; }); });
    sc.hidden = false; $('hud').hidden = true; MT.fitScreen && MT.fitScreen(sc);
  }
  function payslip() {
    var base = BASE * PAY_SCALE, bonus = Math.max(0, S.monthRev - TARGET) * SHARE * PAY_SCALE, pay = base + bonus, sc = $('s-slip'); sc.innerHTML = ''; var c = el('div', 'card'); sc.appendChild(c);
    c.appendChild(el('div', 'title px', (dateOf().split('월')[0]) + '월 급여명세서'));
    c.appendChild(el('div', 'row', '<span>기본급 (2026 최저임금 월 ' + won(BASE) + ' × ' + PAY_SCALE + ')</span><span>' + won(base) + '</span>'));
    c.appendChild(el('div', 'row', '<span>성과급 (기준금 넘은 ' + won(Math.max(0, S.monthRev - TARGET)) + '의 ' + Math.round(SHARE * 100) + '% × ' + PAY_SCALE + ')</span><span>' + won(bonus) + '</span>'));
    c.appendChild(el('div', 'row', '<span>지급액</span><span class="big" style="color:#7fe08a">' + won(pay) + '</span>'));
    c.appendChild(el('div', 'note', '게임에서는 실제 월급의 ' + PAY_SCALE + '배를 줘요. 세금과 4대보험 공제는 생략했어요. 기준금에 못 미쳐도 월급에서 깎지 않아요(법으로 금지).'));
    var ok = el('button', 'mbtn', '받기'); c.appendChild(ok);
    ok.addEventListener('click', function () { G.money += pay; S.slips.push({ m: S.month, rev: S.monthRev, pay: pay }); S.month++; S.shift = 0; S.monthRev = 0; sc.hidden = true; MT.sound && MT.sound('coin'); nextShift(); });
    sc.hidden = false; $('hud').hidden = true; MT.fitScreen && MT.fitScreen(sc);
  }
  function pmt(P) { var r = RATE / 12; return Math.round(P * r / (1 - Math.pow(1 + r, -MONTHS)) / 10) * 10; }
  // a private driver's month: takings in, the loan, the instalments and the cover out
  function statement() {
    var sc = $('s-slip'), out = 0; sc.innerHTML = ''; var c = el('div', 'card'); sc.appendChild(c);
    c.appendChild(el('div', 'title px', (dateOf().split('월')[0]) + '월 ' + (S.stage === 'company' ? '회사·운행 정산' : '개인택시 정산')));
    c.appendChild(el('div', 'row', '<span>이번 달 내 운행 수입 (이미 지갑에)</span><span>' + won(S.monthIncome) + '</span>'));
    if (S.stage === 'company') c.appendChild(el('div', 'row', '<span>이번 달 회사 이익 (이미 지갑에)</span><span>' + won(S.coMonth) + '</span>'));
    S.loans.forEach(function (L) { if (L.left <= 0) return; c.appendChild(el('div', 'row', '<span>' + L.name + ' (' + (MONTHS - L.left + 1) + '/' + MONTHS + '회)</span><span>−' + won(L.pay) + '</span>')); out += L.pay; });
    c.appendChild(el('div', 'row', '<span>개인택시 공제 (월)</span><span>−' + won(INSURE) + '</span>')); out += INSURE;
    if (home().rent) { c.appendChild(el('div', 'row', '<span>월세 · ' + home().name + '</span><span>−' + won(home().rent) + '</span>')); out += home().rent; }
    var net = S.monthIncome + (S.coMonth || 0) - out; c.appendChild(el('div', 'row', '<span>이번 달 남는 돈</span><span class="big" style="color:' + (net >= 0 ? '#7fe08a' : '#ff7a6a') + '">' + won(net) + '</span>'));
    var left = 0; S.loans.forEach(function (L) { left += L.pay * Math.max(0, L.left - 1); }); c.appendChild(el('div', 'note', '남은 상환액 약 ' + won(left) + ' · 대출 비율·금리·공제료는 게임 값이에요.'));
    if (S.stage === 'company') { var rp = el('button', 'mbtn alt', '월간 보고서 보기'); c.appendChild(rp); rp.addEventListener('click', function () { sc.hidden = true; report(statement); }); }
    var ok = el('button', 'mbtn', '내기'); c.appendChild(ok);
    ok.addEventListener('click', function () { if (S.stage === 'company') closeMonth(); G.money -= out; S.loans.forEach(function (L) { if (L.left > 0) L.left--; }); S.slips.push({ m: S.month, income: S.monthIncome, co: S.coMonth, out: out }); S.month++; S.shift = 0; S.monthIncome = 0; S.coMonth = 0; sc.hidden = true; nextShift(); });
    sc.hidden = false; $('hud').hidden = true; MT.fitScreen && MT.fitScreen(sc);
  }
  function licenceState() {
    var paid = S.slips.length >= 1, clean = S.clean >= 10, down = Math.round(LICENSE * (1 - LOAN_SHARE)) + EDU + FUND;
    return { paid: paid, clean: clean, down: down, ok: paid && clean && G.money >= down };
  }
  function buyLicence(carId) {
    var st = licenceState(); if (!st.ok) return; var car = item(carId);
    G.money -= st.down; S.stage = 'private';
    S.loans = [{ name: '면허 대출 ' + won(LICENSE * LOAN_SHARE), pay: pmt(LICENSE * LOAN_SHARE), left: MONTHS }, { name: car.name.split(' (')[0] + ' 할부', pay: pmt(car.price), left: MONTHS }];
    S.owned[carId] = true; S.equip = { body: car.look.body, color: '#eceae4', stripe: '#f0c419' }; preview = null;
    MT.view.rebuildMe(); MT.sound && MT.sound('coin'); MT.toast('개인택시 면허를 샀어요 · 이제 요금은 전부 내 수입이고, 집에서 출근해요', 4); drawGarage();
  }
  function nextShift() {
    S.shift++; S.shiftRev = 0; S.shiftTrips = 0; S.shiftFines = 0; S.shiftKnocks = 0; S.shiftRed = 0; S.shiftRaw = 0; S.shiftFuel = 0; S.km0 = G.km; S.ended = false; S.waitMsg = false;
    G.clock = shiftStart(); if (S.stage === 'corp' || (home().type === 'apt' && S.equip.body === 'ev')) G.fuel = 1; G.car.hp = 1; feed = []; if (S.stage === 'company') planDay();   /* the company fills the tank; your own you fill yourself */ MT.toGarage && MT.toGarage(); $('hud').hidden = false; MT.paused = false; if (S.stage === 'company' && S.mode === 'tycoon') { setMode('tycoon'); }
    MT.toast(dateOf() + ' ' + (isNight() ? '야간' : '주간') + ' 근무 시작 · ' + (isNight() ? '19:00 ~ 05:00' : '07:00 ~ 17:00'), 3.5);
  }

  // ---- the garage ----
  var garTab = 'lic', garOpen = false, garT0 = 0, onClose = null;
  function openGarage(after) {
    onClose = after || null; garOpen = true; MT.paused = true; $('hud').hidden = true; $('cab').hidden = true; preview = null; drawGarage(); $('s-gar').hidden = false; garT0 = performance.now();
    (function spin() { if (!garOpen) return; MT.view.showroom((performance.now() - garT0) / 1000); requestAnimationFrame(spin); })();
  }
  function closeGarage() { garOpen = false; preview = null; MT.view.rebuildMe(); $('s-gar').hidden = true; if (onClose) onClose(); else if (S.stage === 'company' && S.mode === 'tycoon') { MT.paused = false; if (tyc) tyc.hidden = false; $('hud').hidden = true; } else { $('hud').hidden = false; MT.paused = false; $('cab').hidden = MT.view.mode !== 'cab'; } }
  function drawGarage() {
    var sc = $('s-gar'); sc.innerHTML = ''; var p = el('div', 'gp'); sc.appendChild(p);
    p.appendChild(el('div', 'title px', S.stage === 'corp' ? '차고' : '집 주차장'));
    p.appendChild(el('div', 'note', (S.stage === 'corp' ? '미니택시 운수(주) · 법인택시 기사 (회사 차량)' : S.stage === 'company' ? '미니택시 운수(주) 사장 · 내 택시' : '내 개인택시') + '<br>내 지갑 <b style="color:#ffd27a;font-size:15px">' + won(G.money) + '</b>'));
    var tabs = el('div', 'tabs'); p.appendChild(tabs);
    TABS.forEach(function (t) { var b = el('button', t[0] === garTab ? 'on' : '', t[1]); b.addEventListener('click', function () { garTab = t[0]; preview = null; MT.view.rebuildMe(); drawGarage(); }); tabs.appendChild(b); });
    var list = el('div', 'list'); p.appendChild(list);
    if (garTab === 'co') { drawCompany(list); var out2 = el('button', 'mbtn', '나가기'); out2.addEventListener('click', closeGarage); p.appendChild(out2); return; }
    if (garTab === 'home') { drawHomes(list); var out1 = el('button', 'mbtn', '나가기'); out1.addEventListener('click', closeGarage); p.appendChild(out1); return; }
    if (garTab === 'lic') { drawLicence(list); var out0 = el('button', 'mbtn', '나가기'); out0.addEventListener('click', closeGarage); p.appendChild(out0); return; }
    if (garTab !== 'in' && S.stage === 'corp') list.appendChild(el('div', 'note', '회사 차라서 차종·색·외관·성능은 바꿀 수 없어요. 개인택시 면허를 사면(다음 단계) 바꿀 수 있어요. 눌러서 미리 볼 수 있어요.'));
    ITEMS.filter(function (it) { return it.tab === garTab; }).forEach(function (it) {
      var row = el('div', 'it'), nm = el('div', 'nm', it.name + '<div class="ds">' + won(it.price) + (it.desc ? ' · ' + it.desc : '') + '</div>'), b;
      var owned = own(it.id), equipped = it.look && Object.keys(it.look).every(function (k) { return MT.myLook()[k] === it.look[k]; }) && !preview;
      if (owned) b = el('button', 'own', it.look ? (equipped ? '장착됨' : '장착') : '있음');
      else if (!canBuy(it)) b = el('button', 'lock', '미리 보기');
      else b = el('button', '', G.money >= it.price ? '사기' : '돈 부족');
      b.addEventListener('click', function () {
        if (owned && it.look) { for (var k in it.look) S.equip[k] = it.look[k]; MT.view.rebuildMe(); drawGarage(); return; }
        if (owned) return;
        if (!canBuy(it)) { preview = it.look || null; MT.view.rebuildMe(); MT.toast('미리 보기 · ' + it.name + (it.look ? '' : ' (모양은 그대로)'), 2); return; }
        if (G.money < it.price) { MT.toast('돈이 모자라요 · ' + won(it.price - G.money) + ' 더 필요해요', 2.5); return; }
        G.money -= it.price; S.owned[it.id] = true; if (it.look) for (var k2 in it.look) S.equip[k2] = it.look[k2]; MT.sound && MT.sound('coin'); MT.view.rebuildMe(); drawGarage();
      });
      row.appendChild(nm); row.appendChild(b); list.appendChild(row);
    });
    var out = el('button', 'mbtn', '나가기'); out.addEventListener('click', closeGarage); p.appendChild(out);
  }

  // ---- the company ----
  /* Running the firm. Two decisions for the whole firm, and each car and each driver to look after.
     Pay: how much of what a driver takes above the monthly target goes to them. Seoul's 2025 wage model splits it half and
     half (target 4.6 million won a month); here the boss picks 30, 50 or 70 %. A bigger share costs the firm that much of
     each car's takings and keeps drivers content.
     Shifts: one driver to a car (1인 1차: a long day, less rest) or two in turn (2인 1차: the car runs about twice the
     hours). Studies of Seoul's firms find the one-driver system means days two or three hours longer for the driver; in
     two-driver form Seoul's 2016 costing counts a car's day as two shifts. In the game a car with two drivers takes 1.8
     shifts' takings, costs 1.55 shifts and wears twice as fast; content drivers work better, unhappy ones (under 30 of 100)
     may quit. Experience: every 20 shifts a driver's rating goes up a little (to 4.9). Training costs money, raises the
     rating and the mood, once a month per driver.
     Cars: their state falls with use; under 40 % they may break down and stand until repaired (the repair costs more the
     worse they are). A company taxi under 2,400 cc may be used four years (Passenger Transport Act enforcement decree,
     table 2; a city may add up to two); in the game every month on the calendar ages a car six months, so a car lasts eight
     months unless replaced. An old car is off the road by law until it is replaced. These rates and prices are the game's. */
  /* The depot. A taxi firm must own its depot, about 13-15 m2 a company taxi (Passenger Transport Act enforcement rules,
     table 2, as summarised in a legal Q&A; the table could not be read directly). The firm comes with room for eight;
     each extension (the land, at the game's prices) makes room for more. */
  var DEPOTS = [{ cap: 8, name: '기본 차고지', m2: 110 }, { cap: 15, name: '확장 1단계', m2: 210, price: 45000000 }, { cap: 25, name: '확장 2단계', m2: 350, price: 90000000 }, { cap: 40, name: '대형 차고지', m2: 560, price: 160000000 }];
  var SHARES = [[.3, '박하게 30%'], [.5, '보통 50%'], [.7, '후하게 70%']], LIFE_M = 48, AGE_PER_SHIFT = 6 / SHIFTS, EDU_COST = 150000, REPLACE = 12980000;
  function co() { if (!S.co) S.co = { share: .5, two: false }; if (S.co.depot == null) S.co.depot = 0; if (!S.co.log) S.co.log = []; if (!S.co.hist) S.co.hist = []; return S.co; }
  function cap() { return DEPOTS[co().depot].cap; }
  function driver() { var used = []; S.fleet.forEach(function (c) { if (c.d) used.push(c.d.name); if (c.d2) used.push(c.d2.name); }); var pool = NAMES.filter(function (n) { return used.indexOf(n) < 0; });
    return { name: pool[(Math.random() * pool.length) | 0] || '김기사', rate: Math.round((3.6 + Math.random() * 1.3) * 10) / 10, yrs: 1 + ((Math.random() * 20) | 0), sat: 60 + ((Math.random() * 25) | 0), days: 0, edu: 0 }; }
  function fixCar(c) { if (c.cond == null) c.cond = 70 + ((Math.random() * 30) | 0); if (c.ageM == null) c.ageM = (Math.random() * 24) | 0; return c; }
  function canRun(c) { return c.d && !c.broken && c.ageM < LIFE_M; }
  /* the firm's shift, planned at its start and paid out as it goes: each car on the road gets a day's takings (the per-shift
     figure moved by its drivers' rating and mood and by the day) split into fares at random moments; cars off the road only
     cost. The takings show as they come in (both views); the firm's profit reaches the wallet at the end. */
  function planDay() {
    var C0 = co(); S.coDay = S.fleet.map(function (car) { fixCar(car);
      if (!canRun(car)) return { no: car.no, idle: true, why: !car.d ? '기사 없음' : car.broken ? '고장 · 정비 필요' : '차령 만료 · 교체 필요', cost: Math.round(DAY_COST * IDLE_K * COST_K), got: 0, fares: [] };
      var two = C0.two && car.d2, ds = two ? [car.d, car.d2] : [car.d], r = ds.reduce(function (a, d) { return a + d.rate; }, 0) / ds.length, sat = ds.reduce(function (a, d) { return a + d.sat; }, 0) / ds.length;
      var k = (.8 + (r - 3.5) * .25) * (.9 + sat / 500) * (.85 + Math.random() * .3) * (two ? 1.8 : 1), inc = Math.round(DAY_IN * k / 100) * 100, n = (two ? 8 : 5) + ((Math.random() * 5) | 0), fares = [], left = inc;
      for (var i = 0; i < n; i++) { var v = i === n - 1 ? left : Math.round(inc / n * (.6 + Math.random() * .8) / 100) * 100; v = Math.min(v, left); left -= v; fares.push({ at: (i + Math.random()) / n, v: v }); }
      var cost = Math.round(DAY_COST * COST_K * (two ? 1.55 : 1) + inc * (C0.share - .5) * .3);   // pay above or below the half-and-half norm
      return { no: car.no, name: car.d.name + (two ? '·' + car.d2.name : ''), inc: inc, cost: cost, got: 0, fares: fares, ride: false, two: two };
    });
  }
  var feed = [];
  function note(s2) { feed.unshift({ t: performance.now(), s: s2 }); if (feed.length > 6) feed.pop(); }
  function companyTick() {
    if (S.stage !== 'company') return; if (!S.coDay || S.coDay.length !== S.fleet.length) planDay();
    var pr = Math.max(0, Math.min(1, (G.clock - shiftStart()) / 600));
    S.coDay.forEach(function (d) { if (d.idle) return; d.ride = false;
      d.fares.forEach(function (f) { if (!f.done && pr >= f.at) { f.done = true; d.got += f.v; note(d.no + '호차 ' + d.name + ' · 손님 하차 +' + won(f.v)); }
        if (!f.done && pr > f.at - .06) d.ride = true; }); });   // carrying someone just before a fare is paid
  }
  // the end of a shift: pay, wear, age, moods, experience, breakdowns and people leaving
  function companyShift() {
    if (!S.coDay) planDay(); var out = { inc: 0, cost: 0, profit: 0, run: 0, best: null, events: [] }, C0 = co();
    S.coDay.forEach(function (d) { out.cost += d.cost; if (d.idle) return; out.run++; out.inc += d.inc; if (!out.best || d.inc > out.best.inc) out.best = { name: d.no + '호차 ' + d.name, inc: d.inc }; });
    S.fleet.forEach(function (car) { fixCar(car); var day = S.coDay.filter(function (x) { return x.no === car.no; })[0], ran = day && !day.idle;
      car.ageM += AGE_PER_SHIFT;
      if (ran) { car.cond = Math.max(0, car.cond - (1.6 + Math.random() * 1.2) * (day.two ? 2 : 1));
        if (car.cond < 40 && Math.random() < (car.cond < 20 ? .4 : .15)) { car.broken = true; out.events.push(car.no + '호차가 고장 났어요 (상태 ' + Math.round(car.cond) + '%) · 정비가 필요해요'); } }
      if (car.ageM >= LIFE_M && !car.expired) { car.expired = true; out.events.push(car.no + '호차 차령이 다 됐어요 · 새 차로 바꿔야 운행해요'); }
      [['d', car.d], ['d2', car.d2]].forEach(function (q) { var dr = q[1]; if (!dr) return;
        /* mood drifts a tenth of the way each shift toward what the job is worth to them: the pay share, the hours (one
           driver to a car means long days), the car's state and any training this month */
        var aim = 65 + (C0.share - .5) * 100 - (C0.two && car.d2 ? 0 : 10) - (car.cond < 40 ? 15 : 0) - (car.broken ? 10 : 0) + (dr.edu === S.month ? 8 : 0);
        dr.sat = Math.max(0, Math.min(100, dr.sat + (aim - dr.sat) * .1 + (Math.random() * 4 - 2)));
        if (ran) { dr.days++; if (dr.days % 20 === 0 && dr.rate < 4.9) { dr.rate = Math.round(Math.min(4.9, dr.rate + .1) * 10) / 10; out.events.push(dr.name + ' 기사님 경력이 쌓였어요 · ★' + dr.rate.toFixed(1)); } }
        if (dr.sat < 30 && Math.random() < .1) { car[q[0]] = null; out.events.push(dr.name + ' 기사님이 그만뒀어요 (만족도 ' + Math.round(dr.sat) + ')'); } });
      if (!car.d && car.d2) { car.d = car.d2; car.d2 = null; } });
    out.profit = out.inc - out.cost;
    // the month's records for the report: each shift's profit, each car's and each driver's takings
    S.coDay.forEach(function (d) { if (d.idle) return; var car = S.fleet.filter(function (c) { return c.no === d.no; })[0]; if (!car) return; car.mInc = (car.mInc || 0) + d.inc;
      var ds = d.two && car.d2 ? [car.d, car.d2] : [car.d]; ds.forEach(function (dr) { if (dr) dr.mInc = (dr.mInc || 0) + d.inc / ds.length; }); });
    C0.log.push({ p: out.profit, i: out.inc }); S.coDay = null; return out;
  }
  // ---- the monthly report: profit by shift, cars and drivers ranked, months so far ----
  function report(after) {
    var C0 = co(), sc = $('s-slip'), c = el('div', 'card'); sc.innerHTML = ''; sc.appendChild(c); c.style.maxWidth = '640px';
    c.appendChild(el('div', 'title px', (dateOf().split('월')[0]) + '월 회사 보고서'));
    var tot = C0.log.reduce(function (a, x) { return a + x.p; }, 0), inc = C0.log.reduce(function (a, x) { return a + x.i; }, 0);
    c.appendChild(el('div', 'row', '<span>근무 ' + C0.log.length + '번 · 수입 ' + won(inc) + '</span><span class="big" style="color:' + (tot >= 0 ? '#7fe08a' : '#ff7a6a') + '">이익 ' + won(tot) + '</span>'));
    // profit by shift, as a bar chart
    var W = 560, H = 120, cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.style.cssText = 'width:100%;max-width:560px;image-rendering:pixelated;background:#12151b;border:2px solid #000;margin:4px 0'; var x = cv.getContext('2d');
    var vals = C0.log.map(function (q) { return q.p; }), mx = Math.max(1, Math.max.apply(null, vals.map(Math.abs).concat([1]))), zero = H * (vals.some(function (v) { return v < 0; }) ? .7 : .92), bw = W / Math.max(SHIFTS, vals.length);
    x.fillStyle = '#2a2f38'; x.fillRect(0, zero, W, 1);
    vals.forEach(function (v, i) { var h = Math.round(Math.abs(v) / mx * (v >= 0 ? zero - 8 : H - zero - 4)); x.fillStyle = v >= 0 ? (i % 2 ? '#5fc06a' : '#7fe08a') : '#ff7a6a'; if (v >= 0) x.fillRect(i * bw + 2, zero - h, bw - 4, h); else x.fillRect(i * bw + 2, zero + 1, bw - 4, h); });
    var lab = MT.pixText('근무별 이익', 12, '#9aa3ad', true); x.drawImage(lab, 6, 4); c.appendChild(cv);
    var two = el('div'); two.style.cssText = 'display:flex;gap:14px;flex-wrap:wrap'; c.appendChild(two);
    var col = function (title, rows) { var d = el('div'); d.style.cssText = 'flex:1;min-width:220px'; d.appendChild(el('div', 'note', '<b style="color:#f2a531">' + title + '</b>')); rows.slice(0, 5).forEach(function (r, i) { d.appendChild(el('div', 'row', '<span>' + ['🥇', '🥈', '🥉', '4', '5'][i] + ' ' + r[0] + '</span><span>' + won(r[1]) + '</span>')); }); if (!rows.length) d.appendChild(el('div', 'note', '아직 없어요')); two.appendChild(d); };
    col('차별 수입', S.fleet.filter(function (c2) { return c2.mInc; }).map(function (c2) { return [c2.no + '호차', c2.mInc]; }).sort(function (a, b) { return b[1] - a[1]; }));
    var drs = []; S.fleet.forEach(function (c2) { [c2.d, c2.d2].forEach(function (dr) { if (dr && dr.mInc) drs.push([dr.name + ' ★' + dr.rate.toFixed(1), dr.mInc]); }); }); col('기사별 수입', drs.sort(function (a, b) { return b[1] - a[1]; }));
    if (C0.hist.length) c.appendChild(el('div', 'note', '지난달들: ' + C0.hist.slice(-6).map(function (h) { return h.m + '월 ' + won(h.p); }).join(' · ')));
    var ok = el('button', 'mbtn', after ? '정산으로' : '닫기'); c.appendChild(ok); ok.addEventListener('click', function () { sc.hidden = true; if (after) after(); });
    sc.hidden = false; MT.fitScreen && MT.fitScreen(sc);
  }
  function closeMonth() { var C0 = co(); C0.hist.push({ m: S.month, p: C0.log.reduce(function (a, x) { return a + x.p; }, 0) }); C0.log = []; S.fleet.forEach(function (c2) { c2.mInc = 0; [c2.d, c2.d2].forEach(function (dr) { if (dr) dr.mInc = 0; }); }); }
  function coToday() { var g = 0, c = 0, run = 0; (S.coDay || []).forEach(function (d) { g += d.got; if (!d.idle) run++; }); var pr = Math.max(0, Math.min(1, (G.clock - shiftStart()) / 600)); (S.coDay || []).forEach(function (d) { c += d.cost * pr; }); return { got: g, net: g - c, run: run }; }
  function companyState() { var stmts = S.slips.filter(function (x) { return x.income != null; }).length, down = Math.round(CO_PRICE * (1 - LOAN_SHARE));
    return { months: stmts >= 2, rate: rating() >= 4.3, down: down, ok: stmts >= 2 && rating() >= 4.3 && G.money >= down, stmts: stmts }; }
  function buyCompany() {
    var st = companyState(); if (!st.ok) return; G.money -= st.down; S.stage = 'company';
    S.loans.push({ name: '회사 인수 대출 ' + won(CO_PRICE * LOAN_SHARE), pay: pmt(CO_PRICE * LOAN_SHARE), left: MONTHS });
    S.fleet = []; for (var i = 0; i < CO_CARS; i++) S.fleet.push(fixCar({ no: i + 1, d: i < CO_CARS - 1 ? driver() : null }));   // one car stands without a driver: hire one
    planDay();
    MT.sound && MT.sound('coin'); MT.toast('미니택시 운수(주)를 인수했어요 · 이제 사장이에요', 4); drawGarage();
  }
  function drawCompany(list) {
    var add = function (h, cls) { list.appendChild(el('div', cls || 'row', h)); }, mark = function (v) { return v ? '<b style="color:#7fe08a">✔</b>' : '<b style="color:#ff7a6a">✘</b>'; };
    if (S.stage !== 'company') {
      add('처음 일했던 미니택시 운수(주)를 사서 사장이 돼요. 차 ' + CO_CARS + '대와 기사들이 함께 와요. 내 택시도 계속 몰 수 있고, 회사 차들이 번 돈이 근무마다 들어와요.', 'note');
      if (S.stage === 'corp') { add('개인택시가 된 뒤에 살 수 있어요.', 'note'); return; }
      var st = companyState();
      add('<span>' + mark(st.months) + ' 개인택시 2개월 (월말 정산 2번)</span><span>' + Math.min(st.stmts, 2) + '/2</span>');
      add('<span>' + mark(st.rate) + ' 손님 평점 4.3 이상</span><span>★' + rating().toFixed(2) + '</span>');
      add('<span>회사 인수 (차 ' + CO_CARS + '대·면허·차고지)</span><span>' + won(CO_PRICE) + '</span>');
      add('<span>  └ 대출 ' + Math.round(LOAN_SHARE * 100) + '% (연 ' + Math.round(RATE * 100) + '%, ' + MONTHS + '개월)</span><span>월 ' + won(pmt(CO_PRICE * LOAN_SHARE)) + '</span>');
      add('<span>' + mark(G.money >= st.down) + ' 지금 필요한 돈 (계약금 20%)</span><span>' + won(st.down) + '</span>');
      var row = el('div', 'it'), b = el('button', st.ok ? '' : 'lock', st.ok ? '인수하기' : '아직'); row.appendChild(el('div', 'nm', '미니택시 운수(주)<div class="ds">차 한 대가 근무 한 번에 버는 돈 약 ' + won(DAY_IN) + ', 비용 약 ' + won(DAY_COST * COST_K) + '</div>')); row.appendChild(b); list.appendChild(row);
      b.addEventListener('click', function () { if (!st.ok) { MT.toast(!st.months ? '개인택시 월말 정산을 2번 해야 해요' : !st.rate ? '손님 평점이 4.3은 넘어야 해요' : '돈이 ' + won(st.down - G.money) + ' 모자라요', 3); return; } buyCompany(); });
      add('회사 값·차 추가 값·비용 할인(실제의 75%)은 게임 값이에요. 수입·비용은 서울시 2016년 분석(차 한 대 하루 수입 32만 6,900원·비용 29만 11원)에서 왔어요.', 'note'); return;
    }
    var C0 = co(), run = S.fleet.filter(canRun).length;
    add('<span>미니택시 운수(주) · 차 ' + S.fleet.length + '대 · 운행 가능 ' + run + '대</span><span>이번 달 이익 ' + won(S.coMonth) + '</span>');
    var rrow = el('div', 'it'), rb0 = el('button', '', '보고서'); rrow.appendChild(el('div', 'nm', '이번 달 회사 보고서<div class="ds">근무별 이익 그래프 · 차별·기사별 수입 순위</div>')); rrow.appendChild(rb0); list.appendChild(rrow);
    rb0.addEventListener('click', function () { $('s-gar').hidden = true; report(function () { $('s-gar').hidden = false; }); });
    var bar = function (v, good) { var c = v >= 60 ? '#7fe08a' : v >= 35 ? '#f2c230' : '#ff7a6a'; return '<span style="display:inline-block;width:46px;height:6px;background:#2a2f38;vertical-align:middle;margin:0 3px"><b style="display:block;height:100%;width:' + Math.round(v) + '%;background:' + c + '"></b></span>'; };
    var opt = function (label, items, cur, set) { var row = el('div', 'it'); row.appendChild(el('div', 'nm', label)); items.forEach(function (q) { var b = el('button', q[0] === cur ? '' : 'lock', q[1]); b.style.minWidth = '64px'; b.addEventListener('click', function () { set(q[0]); S.coDay = null; drawGarage(); }); row.appendChild(b); }); list.appendChild(row); };
    add('회사 운영 원칙', 'note');
    opt('기사 성과급<div class="ds">기준금을 넘은 수입 가운데 기사 몫 · 많이 줄수록 만족도↑ 회사 몫↓ · 만족도 30 아래면 그만둘 수 있어요</div>', SHARES, C0.share, function (v) { C0.share = v; });
    opt('근무 형태<div class="ds">1인 1차는 근무가 길어 만족도↓ · 2인 1차는 기사 둘이 교대해 수입↑ 차가 두 배로 닳아요</div>', [[false, '1인 1차'], [true, '2인 1차']], C0.two, function (v) { C0.two = v; });
    add('차와 기사 (눌러서 관리)', 'note');
    S.fleet.forEach(function (car) { fixCar(car);
      var life = Math.max(0, LIFE_M - car.ageM), st = car.ageM >= LIFE_M ? '<span style="color:#ff7a6a">차령 만료</span>' : car.broken ? '<span style="color:#ff7a6a">고장</span>' : !car.d ? '<span style="color:#ff9a6a">기사 없음</span>' : '<span style="color:#7fe08a">운행</span>';
      var head = el('div', 'it'); head.appendChild(el('div', 'nm', '<b>' + car.no + '호차</b> · ' + st + '<div class="ds">상태' + bar(car.cond) + Math.round(car.cond) + '% · 차령 ' + Math.floor(car.ageM / 12) + '년 ' + Math.floor(car.ageM % 12) + '개월 (남은 ' + Math.floor(life / 12) + '년 ' + Math.floor(life % 12) + '개월)</div>'));
      if (car.ageM >= LIFE_M || car.ageM >= LIFE_M - 6) { var rb = el('button', G.money >= REPLACE ? '' : 'lock', '새 차 ' + won(REPLACE)); rb.addEventListener('click', function () { if (G.money < REPLACE) { MT.toast('돈이 ' + won(REPLACE - G.money) + ' 모자라요', 2.5); return; } G.money -= REPLACE; car.ageM = 0; car.cond = 100; car.broken = false; car.expired = false; S.coDay = null; MT.toast(car.no + '호차를 새 차로 바꿨어요', 2.5); drawGarage(); }); head.appendChild(rb); }
      var fix = Math.round((100 - car.cond) * 6000 / 1000) * 1000 + (car.broken ? 200000 : 0);
      if (car.cond < 95 || car.broken) { var fb = el('button', G.money >= fix ? '' : 'lock', '정비 ' + won(fix)); fb.addEventListener('click', function () { if (G.money < fix) { MT.toast('돈이 ' + won(fix - G.money) + ' 모자라요', 2.5); return; } G.money -= fix; car.cond = 100; car.broken = false; S.coDay = null; MT.toast(car.no + '호차 정비를 마쳤어요', 2.5); drawGarage(); }); head.appendChild(fb); }
      list.appendChild(head);
      var slots = C0.two ? ['d', 'd2'] : ['d'];
      slots.forEach(function (k) { var dr = car[k], row = el('div', 'it'); row.style.paddingLeft = '16px';
        if (dr) { row.appendChild(el('div', 'nm', (k === 'd2' ? '교대 · ' : '') + dr.name + ' ★' + dr.rate.toFixed(1) + '<div class="ds">만족도' + bar(dr.sat) + Math.round(dr.sat) + ' · 경력 ' + dr.yrs + '년 · 근무 ' + dr.days + '회</div>'));
          var eb = el('button', dr.edu === S.month || G.money < EDU_COST ? 'lock' : '', dr.edu === S.month ? '교육 완료' : '교육 ' + won(EDU_COST)); eb.addEventListener('click', function () { if (dr.edu === S.month) return; if (G.money < EDU_COST) { MT.toast('돈이 모자라요', 2); return; } G.money -= EDU_COST; dr.edu = S.month; dr.rate = Math.round(Math.min(4.9, dr.rate + .2) * 10) / 10; dr.sat = Math.min(100, dr.sat + 8); S.coDay = null; MT.toast(dr.name + ' 기사님 친절 교육 · ★' + dr.rate.toFixed(1), 2.5); drawGarage(); });
          var xb = el('button', 'lock', '내보내기'); xb.addEventListener('click', function () { MT.toast(car.no + '호차 ' + dr.name + ' 기사님이 떠났어요', 2.5); car[k] = null; if (!car.d && car.d2) { car.d = car.d2; car.d2 = null; } S.coDay = null; drawGarage(); });
          row.appendChild(eb); row.appendChild(xb); }
        else { var ck = 'cand' + k; if (!car[ck]) car[ck] = driver(); var cd = car[ck];
          row.appendChild(el('div', 'nm', '<span style="color:#ff9a6a">' + (k === 'd2' ? '교대 기사 없음' : '기사 없음') + '</span><div class="ds">지원자 ' + cd.name + ' ★' + cd.rate.toFixed(1) + ' · 경력 ' + cd.yrs + '년</div>'));
          var nb = el('button', 'lock', '다른 지원자'); nb.addEventListener('click', function () { car[ck] = driver(); drawGarage(); });
          var hb = el('button', '', '채용'); hb.addEventListener('click', function () { car[k] = cd; car[ck] = null; S.coDay = null; MT.toast(car.no + '호차에 ' + cd.name + ' 기사님을 뽑았어요', 2.5); drawGarage(); });
          row.appendChild(nb); row.appendChild(hb); }
        list.appendChild(row); });
    });
    var dp = DEPOTS[C0.depot], nx = DEPOTS[C0.depot + 1], drow = el('div', 'it');
    drow.appendChild(el('div', 'nm', '차고지 · ' + dp.name + ' (' + dp.m2 + '㎡)<div class="ds">차 ' + S.fleet.length + ' / ' + dp.cap + '대' + (nx ? ' · 다음: ' + nx.name + ' ' + nx.cap + '대, ' + nx.m2 + '㎡' : ' · 가장 큰 차고지예요') + '</div>'));
    if (nx) { var xb2 = el('button', G.money >= nx.price ? '' : 'lock', '확장 ' + won(nx.price)); xb2.addEventListener('click', function () { if (G.money < nx.price) { MT.toast('돈이 ' + won(nx.price - G.money) + ' 모자라요', 2.5); return; } G.money -= nx.price; C0.depot++; MT.sound && MT.sound('coin'); MT.toast('차고지를 넓혔어요 · 이제 차 ' + nx.cap + '대까지', 3); drawGarage(); }); drow.appendChild(xb2); }
    list.appendChild(drow);
    var row2 = el('div', 'it'), full = S.fleet.length >= cap(), bb = el('button', !full && G.money >= CAR_SLOT ? '' : 'lock', full ? '차고지 꽉 참' : '차 늘리기'); row2.appendChild(el('div', 'nm', '차 한 대 더 (법인 면허 + 새 쏘나타 택시)<div class="ds">' + won(CAR_SLOT) + ' · 기사는 따로 뽑아요</div>')); row2.appendChild(bb); list.appendChild(row2);
    bb.addEventListener('click', function () { if (S.fleet.length >= cap()) { MT.toast('차고지가 꽉 찼어요 · 차고지를 넓혀야 해요', 2.5); return; } if (G.money < CAR_SLOT) { MT.toast('돈이 ' + won(CAR_SLOT - G.money) + ' 모자라요', 2.5); return; } G.money -= CAR_SLOT; S.fleet.push({ no: S.fleet.length + 1, d: null, cond: 100, ageM: 0 }); S.coDay = null; MT.sound && MT.sound('coin'); drawGarage(); });
    add('회사 택시는 도시를 달리는 주황 택시 가운데 섞여 있어요.', 'note');
    var mrow = el('div', 'it'), mb = el('button', '', S.mode === 'tycoon' ? '직접 운전으로' : '사장실로'); mrow.appendChild(el('div', 'nm', '운영 방식 · ' + (S.mode === 'tycoon' ? '사장실 (타이쿤)' : '직접 운전 + 경영') + '<div class="ds">' + (S.mode === 'tycoon' ? '운전하지 않고 위에서 회사 차들을 지켜봐요 · 시간을 빠르게' : '내 택시를 몰면서 회사도 굴려요') + '</div>')); mrow.appendChild(mb); list.appendChild(mrow);
    mb.addEventListener('click', function () { var m = S.mode === 'tycoon' ? 'drive' : 'tycoon'; onClose = null; S.mode = m; closeGarage(); setMode(m); });
  }
  MT.career.fleetShare = function () { if (!S || S.stage !== 'company') return 0; var run = S.fleet.filter(canRun).length; return Math.min(.75, run / 12); };
  // ---- the two ways to run the firm ----
  var coChip = null;
  function drawCoChip() {
    if (!coChip) { coChip = el('div', 'chip px'); coChip.id = 'co-chip'; coChip.style.cssText = 'left:calc(10px + env(safe-area-inset-left));top:162px;font-size:12px;padding:4px 8px;line-height:1.45;max-width:320px;white-space:nowrap'; $('hud').appendChild(coChip); }
    if (S.stage !== 'company' || S.mode === 'tycoon') { coChip.hidden = true; return; }
    var t = coToday(), last = feed[0] && performance.now() - feed[0].t < 4000 ? feed[0].s : '';
    coChip.hidden = false; coChip.innerHTML = '<b style="color:#f2a531">회사</b> ' + t.run + '/' + S.fleet.length + '대 운행 · 오늘 <b style="color:' + (t.net >= 0 ? '#7fe08a' : '#ff8a7a') + '">' + (t.net >= 0 ? '+' : '') + won(t.net) + '</b>' + (last ? '<br><span style="color:#ffd27a">' + last + '</span>' : '');
  }
  var tyc = null, tycSpeed = 1, follow = 0, tycRows = {};
  function setMode(m) {
    S.mode = m; G.ghost = m === 'tycoon'; MT.view.tyc = null;
    if (m === 'tycoon') { var g = MT.city.garage; G.car.v = 0; G.car.occ = null; G.route = null; G.fares = []; G.car.x = g.x; G.car.y = g.y; follow = 0; tycSpeed = 1; MT.view.tyc = { x: g.x, y: g.y, h: 70 }; mountTyc(); tyc.hidden = false; $('hud').hidden = true; $('cab').hidden = true; MT.view.mode = 'chase'; }
    else { if (tyc) tyc.hidden = true; G.ghost = false; MT.toGarage && MT.toGarage(); $('hud').hidden = false; G.npcs.forEach(function (n) { n.fleet = null; }); }
  }
  function mountTyc() {
    if (tyc) return; var st = el('style'); st.textContent = [
      '#tyc { position: fixed; inset: 0; pointer-events: none; font-family: inherit; } #tyc > * { pointer-events: auto; }',
      '#tyc .top { position: absolute; left: 10px; top: 8px; display: flex; gap: 8px; align-items: center; } #tyc .top .chip { position: static; }',
      '#tyc .side { position: absolute; right: 8px; top: 8px; bottom: 8px; width: min(270px, 38vw); background: rgba(16,19,25,.9); border: 3px solid #000; border-radius: 6px; padding: 8px; overflow-y: auto; }',
      '#tyc .side h3 { margin: 0 0 4px; font-size: 15px; color: #f2a531; } #tyc .car { padding: 6px; border-bottom: 1px solid #2a2f38; font-size: 13px; cursor: pointer; } #tyc .car.on { background: #2b2414; }',
      '#tyc .car .st { font-size: 11px; color: #9aa3ad; } #tyc .car .bar { height: 5px; background: #2a2f38; margin-top: 3px; } #tyc .car .bar b { display: block; height: 100%; background: #7fe08a; }',
      '#tyc .feed { position: absolute; left: 10px; bottom: 64px; font-size: 12px; line-height: 1.6; color: #ffd27a; text-shadow: 1px 1px 0 #000; max-width: 52vw; }',
      '#tyc .bot { position: absolute; left: 10px; bottom: 10px; display: flex; gap: 6px; } #tyc .bot button { font: inherit; font-size: 13px; padding: 8px 10px; border: 2px solid #000; border-radius: 5px; background: #2a2f38; color: #eee; } #tyc .bot button.on { background: #f2a531; color: #111; }'].join('\n');
    document.head.appendChild(st);
    tyc = el('div'); tyc.id = 'tyc'; tyc.hidden = true; document.body.appendChild(tyc);
    tyc.innerHTML = '<div class="top"><div class="chip px" id="ty-title" style="font-size:13px"></div><div class="chip px" id="ty-money"></div></div><div class="side" id="ty-side"></div><div class="feed" id="ty-feed"></div><div class="bot" id="ty-bot"></div>';
    var bot = $('ty-bot'); [[1, '▶ ×1'], [3, '▶▶ ×3'], [6, '▶▶▶ ×6']].forEach(function (q) { var b = el('button', '', q[1]); b.dataset.sp = q[0]; b.addEventListener('click', function () { tycSpeed = q[0]; }); bot.appendChild(b); });
    var mg = el('button', '', '회사 관리'); mg.addEventListener('click', function () { garTab = 'co'; tyc.hidden = true; openGarage(); }); bot.appendChild(mg);
    var dv = el('button', '', '직접 운전'); dv.addEventListener('click', function () { setMode('drive'); }); bot.appendChild(dv);
    if (MT.uiScale) tyc.style.zoom = MT.uiScale;
  }
  /* keep a car in the street for each of your running cars near the view: taken from the taxis and cars about, repainted */
  function tycTick(dt) {
    if (!tyc || tyc.hidden) return; var day = S.coDay || [], want = day.filter(function (d) { return !d.idle; });
    want.forEach(function (d) { var n = null; for (var i = 0; i < G.npcs.length; i++) if (G.npcs[i].fleet && G.npcs[i].fleet.no === d.no) { n = G.npcs[i]; break; }
      if (!n) { var cands = G.npcs.filter(function (o) { return !o.fleet && (o.kind === 'taxi' || o.kind === 'car') && Math.hypot(o.x - G.car.x, o.y - G.car.y) < 24; }); if (cands.length) { n = cands[(Math.random() * cands.length) | 0]; n.kind = 'taxi'; n.col = '#e8762c'; n.body = null; n.hw = null; n.fleet = { no: d.no, name: d.name }; } }
      d.npc = n; });
    // follow the chosen car, or watch the depot
    var f = follow && day.filter(function (d) { return d.no === follow; })[0], fn = f && f.npc;
    if (fn) { MT.view.tyc = { x: fn.x, y: fn.y, h: 42 }; G.car.x = fn.x; G.car.y = fn.y + 6; } else { var g = MT.city.garage; MT.view.tyc = { x: g.x + 6, y: g.y - 10, h: 80 }; G.car.x = g.x; G.car.y = g.y - 10; }
    G.car.v = 0;
    // the panel
    $('ty-title').textContent = '사장실 · ' + MT.career.label(); $('ty-money').textContent = won(G.money);
    var t = coToday(), side = $('ty-side'), html = '<h3>미니택시 운수(주)</h3><div style="font-size:12px;margin-bottom:6px">오늘 ' + t.run + '/' + S.fleet.length + '대 운행 · 수입 ' + won(t.got) + ' · <b style="color:' + (t.net >= 0 ? '#7fe08a' : '#ff8a7a') + '">' + (t.net >= 0 ? '+' : '') + won(t.net) + '</b></div>';
    day.forEach(function (d) { var pct = d.idle ? 0 : Math.round(d.got / Math.max(1, d.inc) * 100);
      html += '<div class="car' + (follow === d.no ? ' on' : '') + '" data-no="' + d.no + '"><b>' + d.no + '호차</b> ' + (d.idle ? '<span style="color:#ff9a6a">' + d.why + '</span>' : d.name + ' · ' + won(d.got)) + '<div class="st">' + (d.idle ? '쉬는 차 · 회사 관리에서 처리해요' : (d.ride ? '손님 태우고 운행 중' : '빈차로 손님 찾는 중') + (follow === d.no ? ' · 따라가는 중' : ' · 눌러서 따라가기')) + '</div>' + (d.idle ? '' : '<div class="bar"><b style="width:' + pct + '%"></b></div>') + '</div>'; });
    if (side._h !== html) { side._h = html; side.innerHTML = html; side.querySelectorAll('.car').forEach(function (r) { r.addEventListener('click', function () { var no = +r.dataset.no; follow = follow === no ? 0 : no; }); }); }
    $('ty-feed').innerHTML = feed.slice(0, 4).map(function (e, i) { return '<div style="opacity:' + (1 - i * .2) + '">' + e.s + '</div>'; }).join('');
    $('ty-bot').querySelectorAll('button[data-sp]').forEach(function (b) { b.className = +b.dataset.sp === tycSpeed ? 'on' : ''; });
  }
  MT.career.mode = function () { return S ? S.mode : 'drive'; };
  function drawHomes(list) {
    var cur = home(), hs = homeSpots(), idx = HOMES.indexOf(cur);
    list.appendChild(el('div', 'note', S.stage === 'corp' ? '지금은 ' + cur.name + '에 살면서 회사 차고지로 출퇴근해요. 개인택시가 되면 집 앞에 차를 세우고 집에서 출근해요.' : '집 앞에 차를 세우고 집에서 출근해요. 이사하면 살던 집 보증금은 돌려받아요.'));
    HOMES.forEach(function (h, i) {
      var sp = hs[h.id], row = el('div', 'it'), refund = cur.own ? 0 : cur.dep, need = h.dep - refund, b;
      row.appendChild(el('div', 'nm', h.name + (sp ? ' · ' + sp.name : '') + '<div class="ds">' + (h.own ? '매매 ' : '보증금 ') + won(h.dep) + (h.rent ? ' + 월세 ' + won(h.rent) : '') + ' · ' + h.desc + '</div>'));
      if (h === cur) b = el('button', 'own', '사는 곳');
      else if (i < idx) b = el('button', 'lock', '—');
      else if (S.stage === 'corp') b = el('button', 'lock', '개인택시 후');
      else b = el('button', G.money >= need ? '' : 'lock', '이사 ' + won(need));
      b.addEventListener('click', function () {
        if (h === cur || i < idx) return; if (S.stage === 'corp') { MT.toast('개인택시가 되면 이사할 수 있어요', 2.5); return; }
        if (G.money < need) { MT.toast('돈이 ' + won(need - G.money) + ' 모자라요', 2.5); return; }
        G.money -= need; S.home = h.id; var s2 = homeSpot(); MT.view.setHome({ name: s2.name, bx: s2.bx, by: s2.by, bh: s2.bh }); MT.sound && MT.sound('coin');
        MT.toast('이사했어요 · ' + h.name + ' (' + s2.name + ')', 3.5); drawGarage(); MT.view.showroom(0);
      });
      row.appendChild(b); list.appendChild(row);
    });
    list.appendChild(el('div', 'note', '실제 서울 시세(원룸 월세 보증금 1,000만·월 64만, 원룸 전세 2억 1,194만, 아파트 전세 7억 3천만·매매 13억 6천만)의 10%로, 월세는 50%로 셈해요.'));
  }
  function drawLicence(list) {
    var add = function (h, cls) { list.appendChild(el('div', cls || 'row', h)); };
    if (S.stage !== 'corp') {
      add('<span>개인택시 사업자</span><span>★' + rating().toFixed(2) + '</span>');
      S.loans.forEach(function (L) { add('<span>' + L.name + '</span><span>' + (L.left > 0 ? '월 ' + won(L.pay) + ' · ' + L.left + '회 남음' : '다 갚음') + '</span>'); });
      add('<span>개인택시 공제</span><span>월 ' + won(INSURE) + '</span>');
      add('다음 단계: \'회사\' 탭에서 미니택시 운수(주)를 인수해 사장이 될 수 있어요.', 'note'); return;
    }
    var st = licenceState(), mark = function (v) { return v ? '<b style="color:#7fe08a">✔</b>' : '<b style="color:#ff7a6a">✘</b>'; };
    add('개인택시 면허를 사서 독립해요. 요금이 전부 내 수입이 되고, 연료비·대출·할부·공제료는 직접 내요.', 'note');
    add('<span>' + mark(st.paid) + ' 법인 경력 1개월 (월급 받기)</span><span>' + (S.slips.length ? '완료' : S.shift + '/' + SHIFTS + '회') + '</span>');
    add('<span>' + mark(st.clean) + ' 무사고 연속 근무 10회</span><span>' + Math.min(S.clean, 10) + '/10</span>');
    add('<span>면허 양수 (실제 약 1억 1,500만 원의 ' + Math.round(LICENSE_SCALE * 100) + '%)</span><span>' + won(LICENSE) + '</span>');
    add('<span>  └ 대출 ' + Math.round(LOAN_SHARE * 100) + '% (연 ' + Math.round(RATE * 100) + '%, ' + MONTHS + '개월)</span><span>월 ' + won(pmt(LICENSE * LOAN_SHARE)) + '</span>');
    add('<span>양수교육 · 조합 출자금</span><span>' + won(EDU) + ' · ' + won(FUND) + '</span>');
    add('<span>' + mark(G.money >= st.down) + ' 지금 필요한 돈 (계약금 20% + 교육 + 출자)</span><span>' + won(st.down) + '</span>');
    ['car_sedan', 'car_ev'].forEach(function (id) { var it = item(id), row = el('div', 'it'), b = el('button', st.ok ? '' : 'lock', st.ok ? '이 차로 계약' : '아직');
      row.appendChild(el('div', 'nm', it.name + '<div class="ds">' + won(it.price) + ' · ' + MONTHS + '개월 할부 월 ' + won(pmt(it.price)) + '</div>')); row.appendChild(b); list.appendChild(row);
      b.addEventListener('click', function () { if (!st.ok) { preview = it.look; MT.view.rebuildMe(); MT.toast(!st.paid ? '법인 경력 1개월(월급 한 번)이 필요해요' : !st.clean ? '무사고 근무를 10회 이어 가야 해요' : '돈이 ' + won(st.down - G.money) + ' 모자라요', 3); return; } buyLicence(id); }); });
    add('대출 비율·금리·할부·공제료는 게임 값이에요. 실제로는 무사고 5년과 택시운전자격이 필요해요.', 'note');
  }

  // ---- what the cab shows from the driver's seat (drawn by ui.js into the dashboard overlay) ----
  MT.drawCabItems = function (cx, W, H, u, wheelA, dy) {
    if (!S) return; var t = performance.now() / 1000, sp = Math.abs(G.car ? G.car.v : 0);
    var mx = W * .5, my = H * .135;   // under the mirror
    if (own('blackbox')) { cx.fillStyle = '#16181c'; cx.fillRect(mx + W * .035, H * .07, 14 * u, 9 * u); cx.fillStyle = '#3a6fd8'; cx.fillRect(mx + W * .035 + 3 * u, H * .07 + 3 * u, 3 * u, 3 * u); }
    if (own('freshener')) { var sw = Math.sin(t * 2.2) * 3 * u - wheelA * 6 * u, fx = mx + sw; cx.strokeStyle = '#e8e2c8'; cx.lineWidth = Math.max(1, u); cx.beginPath(); cx.moveTo(mx, my); cx.lineTo(fx, my + 16 * u); cx.stroke();
      cx.fillStyle = '#2f9a4a'; cx.beginPath(); cx.moveTo(fx, my + 14 * u); cx.lineTo(fx - 6 * u, my + 30 * u); cx.lineTo(fx + 6 * u, my + 30 * u); cx.fill(); cx.fillStyle = '#3ab85a'; cx.fillRect(fx - 4 * u, my + 22 * u, 8 * u, 2 * u); cx.fillStyle = '#6a4a2a'; cx.fillRect(fx - u, my + 30 * u, 2 * u, 3 * u); }
    if (own('doll')) { var nod = Math.sin(t * (3 + sp * 2)) * Math.min(3, 1 + sp) * u, dx = W * .44, dd = dy - 2 * u; cx.fillStyle = '#e8b030'; cx.fillRect(dx, dd - 10 * u, 8 * u, 10 * u); cx.fillStyle = '#f1c9a5'; cx.fillRect(dx, dd - 19 * u + nod, 8 * u, 8 * u); cx.fillStyle = '#1a1a1a'; cx.fillRect(dx + 2 * u, dd - 16 * u + nod, u, u); cx.fillRect(dx + 5 * u, dd - 16 * u + nod, u, u); cx.fillStyle = '#3a2a1a'; cx.fillRect(dx, dd - 20 * u + nod, 8 * u, 2 * u); }
    if (own('mount')) { var px = W * .14, py = dy - 34 * u; cx.fillStyle = '#16181c'; cx.fillRect(px - 2 * u, py - 2 * u, 34 * u, 26 * u); cx.fillStyle = '#2a3a2a'; cx.fillRect(px, py, 30 * u, 22 * u); cx.fillStyle = '#6a7a6a'; cx.fillRect(px + 4 * u, py, 3 * u, 22 * u); cx.fillRect(px, py + 12 * u, 30 * u, 3 * u);
      cx.fillStyle = '#4ac0ff'; cx.fillRect(px + 14 * u, py + 9 * u, 3 * u, 13 * u); cx.fillRect(px + 14 * u, py + 9 * u, 12 * u, 3 * u); cx.fillStyle = '#ffb030'; cx.fillRect(px + 14 * u, py + 18 * u, 3 * u, 3 * u); cx.fillStyle = '#16181c'; cx.fillRect(px + 12 * u, py + 24 * u, 6 * u, 10 * u); }
    if (own('seat')) { var sx = W * .86; cx.fillStyle = '#c9a46e'; for (var yy = 0; yy < 5; yy++) for (var xx = 0; xx < 6; xx++) if ((xx + yy) % 2 === 0) cx.fillRect(sx + xx * 5 * u, dy + 14 * u + yy * 5 * u, 4 * u, 4 * u); }
  };
  MT.cabWheelColor = function () { return S && own('wheelcov') ? '#5a3a24' : null; };
})();
