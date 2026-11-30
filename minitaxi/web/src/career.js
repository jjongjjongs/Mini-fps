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
// A shift is ten hours, day (07-17) or night (19-05) in turn, as Seoul's two-shift companies run; it passes in ten real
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
  var BASE = 2156880, TARGET = 600000, SHARE = .6, SHIFTS = 20, START_SAVINGS = 300000;
  var PAY_SCALE = 2;   /* the game pays twice the real wage (base and bonus), so saving up does not take months of play */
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
  var TABS = [['in', '실내 소품'], ['car', '차종·색'], ['out', '외관'], ['perf', '성능']];
  var DEFAULT_LOOK = { body: 'sedan', color: '#e8762c', stripe: null, lamp: 'std', wheel: 'steel', tint: false };   // the company's car: a Sonata in Seoul orange
  var S = null, preview = null;

  function fresh() { return { stage: 'corp', month: 1, shift: 1, monthRev: 0, shiftRev: 0, shiftTrips: 0, shiftKm: 0, km0: 0, shiftFines: 0, rateSum: 0, rateN: 0, dayRate: [0, 0], owned: {}, equip: {}, slips: [] }; }
  function own(id) { return !!S.owned[id]; }
  function item(id) { for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].id === id) return ITEMS[i]; return null; }
  function canBuy(it) { return it.tab === 'in' || S.stage !== 'corp'; }
  function isNight() { return S.shift % 2 === 0; }
  function shiftStart() { return (S.month - 1) * SHIFTS * 1440 + (S.shift - 1) * 1440 + (isNight() ? 19 * 60 : 7 * 60); }
  function dateOf() { var d = new Date(2026, 2, 2); d.setDate(d.getDate() + (S.month - 1) * 30 + (S.shift - 1)); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  function rating() { return S.rateN ? S.rateSum / S.rateN : 4.5; }

  MT.career = {
    begin: function (saved) {
      S = saved && saved.stage ? saved : fresh(); preview = null;
      if (!saved || !saved.stage) { G.money = START_SAVINGS; G.clock = shiftStart(); }
      S.km0 = G.km; S.ended = false; mountUI();
      MT.toast && setTimeout(function () { MT.toast(dateOf() + ' ' + (isNight() ? '야간' : '주간') + ' 근무 시작 · 미니택시 운수(주) 법인택시', 4); }, 5200);
      if (MT.view.rebuildMe) MT.view.rebuildMe();
    },
    save: function () { return S; },
    rate: function () { return 1; },   // game minutes per real second: ten hours in ten minutes
    companyPaysFuel: function () { return S && S.stage === 'corp'; },
    dispatch: function () { return Math.max(.6, Math.min(1.35, .6 + (rating() - 3) * .3)); },
    perf: function (k) { var v = 1; if (!S) return v; ITEMS.forEach(function (it) { if (it[k] && S.owned[it.id] && (it.tab !== 'car' || S.equip.body === it.look.body)) v *= it[k]; }); return v; },
    fine: function (v) { if (S) S.shiftFines += v; },
    // a ride ends: the rating, and where the money goes
    fare: function (fare, o) {
      var bonus = 0; ITEMS.forEach(function (it) { if (it.rate && own(it.id)) bonus += it.rate; });
      var r = 4.6 + bonus - Math.min(1.2, (o.harsh || 0) * .5) - (o.knocks || 0) * (own('blackbox') ? .4 : .8) - (o.red || 0) * 1.0; r = Math.max(1, Math.min(5, r)); r = Math.round(r * 2) / 2;
      S.rateSum += r; S.rateN++; S.shiftTrips++;
      if (S.stage === 'corp') { S.shiftRev += fare; S.monthRev += fare; return '회사 입금 · 손님 평점 ★' + r.toFixed(1); }
      G.money += fare; return '손님 평점 ★' + r.toFixed(1);
    },
    label: function () { if (!S) return ''; return dateOf() + ' ' + (isNight() ? '야간' : '주간') + ' ' + S.shift + '/' + SHIFTS + ' · ★' + rating().toFixed(1); },
    tick: function (dt) {
      if (!S || S.ended) return; var p = G.car;
      if (G.clock >= shiftStart() + 600) { if (p.occ) { if (!S.waitMsg) { S.waitMsg = true; MT.toast('근무 시간이 끝났어요 · 마지막 손님을 내려 드리면 퇴근해요', 4); } } else endShift(); }
      var gb = $('b-gar'); if (gb) { var near = Math.hypot(p.x - MT.city.garage.x, p.y - MT.city.garage.y) < 5 && Math.abs(p.v) < .3; gb.hidden = !near; }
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
      '#s-shift .row, #s-slip .row { display: flex; justify-content: space-between; gap: 18px; margin: 5px 0; font-size: 15px; } #s-shift .big { font-size: 22px; color: #ffb04a; }',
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
    S.ended = true; MT.paused = true; var km = G.km - S.km0, day = S.shiftRev, prog = Math.min(1, S.monthRev / TARGET);
    var sc = $('s-shift'); sc.innerHTML = ''; var c = el('div', 'card'); sc.appendChild(c);
    c.appendChild(el('div', 'title px', '퇴근 · ' + dateOf() + ' ' + (isNight() ? '야간' : '주간')));
    c.appendChild(el('div', 'row', '<span>운행</span><span>' + S.shiftTrips + '회 · ' + km.toFixed(1) + ' km</span>'));
    c.appendChild(el('div', 'row', '<span>오늘 운송수입 (회사 입금)</span><span class="big">' + won(day) + '</span>'));
    c.appendChild(el('div', 'row', '<span>이번 달 누적 / 기준금</span><span>' + won(S.monthRev) + ' / ' + won(TARGET) + '</span>'));
    var bar = el('div', 'bar', '<b style="width:' + Math.round(prog * 100) + '%"></b>'); c.appendChild(bar);
    if (S.shiftFines) c.appendChild(el('div', 'row', '<span>과태료 (본인 부담)</span><span>−' + won(S.shiftFines) + '</span>'));
    c.appendChild(el('div', 'row', '<span>손님 평점 (전체 평균)</span><span>★' + rating().toFixed(2) + '</span>'));
    c.appendChild(el('div', 'row', '<span>내 지갑</span><span>' + won(G.money) + '</span>'));
    var last = S.shift >= SHIFTS, go = el('button', 'mbtn', last ? '이번 달 월급 받기' : '다음 근무 · ' + (isNight() ? '주간 07:00' : '야간 19:00'));
    var gar = el('button', 'mbtn alt', '차고 (차 꾸미기)'); c.appendChild(go); c.appendChild(gar);
    go.addEventListener('click', function () { sc.hidden = true; if (last) payslip(); else nextShift(); });
    gar.addEventListener('click', function () { sc.hidden = true; openGarage(function () { sc.hidden = false; }); });
    sc.hidden = false; $('hud').hidden = true;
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
    sc.hidden = false; $('hud').hidden = true;
  }
  function nextShift() {
    S.shift++; S.shiftRev = 0; S.shiftTrips = 0; S.shiftFines = 0; S.km0 = G.km; S.ended = false; S.waitMsg = false;
    G.clock = shiftStart(); G.fuel = 1; G.car.hp = 1; MT.toGarage && MT.toGarage(); $('hud').hidden = false; MT.paused = false;
    MT.toast(dateOf() + ' ' + (isNight() ? '야간' : '주간') + ' 근무 시작 · ' + (isNight() ? '19:00 ~ 05:00' : '07:00 ~ 17:00'), 3.5);
  }

  // ---- the garage ----
  var garTab = 'in', garOpen = false, garT0 = 0, onClose = null;
  function openGarage(after) {
    onClose = after || null; garOpen = true; MT.paused = true; $('hud').hidden = true; $('cab').hidden = true; preview = null; drawGarage(); $('s-gar').hidden = false; garT0 = performance.now();
    (function spin() { if (!garOpen) return; MT.view.showroom((performance.now() - garT0) / 1000); requestAnimationFrame(spin); })();
  }
  function closeGarage() { garOpen = false; preview = null; MT.view.rebuildMe(); $('s-gar').hidden = true; if (onClose) onClose(); else { $('hud').hidden = false; MT.paused = false; $('cab').hidden = MT.view.mode !== 'cab'; } }
  function drawGarage() {
    var sc = $('s-gar'); sc.innerHTML = ''; var p = el('div', 'gp'); sc.appendChild(p);
    p.appendChild(el('div', 'title px', '차고'));
    p.appendChild(el('div', 'note', '미니택시 운수(주) · ' + (S.stage === 'corp' ? '법인택시 기사 (회사 차량)' : '개인택시') + '<br>내 지갑 <b style="color:#ffd27a;font-size:15px">' + won(G.money) + '</b>'));
    var tabs = el('div', 'tabs'); p.appendChild(tabs);
    TABS.forEach(function (t) { var b = el('button', t[0] === garTab ? 'on' : '', t[1]); b.addEventListener('click', function () { garTab = t[0]; preview = null; MT.view.rebuildMe(); drawGarage(); }); tabs.appendChild(b); });
    var list = el('div', 'list'); p.appendChild(list);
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
