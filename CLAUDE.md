# Mini-Taxi 작업 규칙

이 파일은 작업을 시작할 때마다 먼저 읽고 지킨다. 사용자가 여러 번 지적한 실수를 다시 하지 않으려고 적어 둔 것이다.

## 일하는 방식
- 사용자는 한국어를 쓰고 휴대폰으로만 확인한다. 답은 한국어로 하고, 결과는 그림이나 APK 파일로 보낸다.
- 추측으로 정하지 않는다. 실제 레퍼런스(게임, 해부학 자료, 실물 사진)를 먼저 찾아보고, 근거를 밝힌 뒤 만든다.
- 시안은 버전을 올리지 않고 로컬에만 커밋해서 보여준다. 푸시하면 "latest" 릴리스 빌드가 바로 나가므로, 사용자가 "올려"라고 한 뒤에만 푸시한다.
- 올릴 때는 같은 커밋을 작업 브랜치와 `main`에 함께 올린다. 버전은 `minitaxi/build.gradle.kts`(versionCode·versionName)와 `minitaxi/release-notes.txt` 두 곳을 같이 고친다.
- 한계와 시험하지 못한 것은 솔직하게 말한다.

## 게임과 그림
- Mini-FPS 와 옛 픽셀 도시는 없앴다(git 기록에만 남아 있다). 지금 게임은 Mini-Taxi: 실제 서울 지도(OpenStreetMap + 서울시 노면표시)에서 택시를 몰고 손님을 태워 돈을 번다.
- 앱이 여는 파일은 `minitaxi/web/real/real.html`(build.py 가 assets/index.html 로 묶음). 지도 칸 불러오기 `real/region.js`, 도로·교통·그림 `real/real.js`, 제목 화면·손님·길안내·요금·저장 `real/biz.js`, 차 모형 `src/cars.js`·`src/pix.js`.
- 지도 데이터는 `tools/seoul_tiles.py`·`seoul_marks.py`·`seoul_fill.py`(OSM에 없는 건물을 서울시 건물 태양에너지 등급도 OA-15944 의 위치·층수·면적으로 채움) 순서로 1 km 칸(`web/seoul/`)을 만든다. 택시 주변 2x2 km 만 만들고, 끝에 가면 다음 구역으로 넘어간다(손님·요금은 이어진다). 다음 구역은 향하는 끝 700 m 안에서 운전하는 동안 프레임마다 조금씩 미리 만들고(`region.js` ahead/pump/swap, `real.js` 의 `worldGen(bg)` 제너레이터), 다 되면 새 구역 450 m 안쪽에서 바꿔 탄다(되돌아가는 쪽은 350 m 안에서만 준비 — 경계에서 왔다 갔다 하지 않게). 한 번만 다는 이벤트 리스너는 `worldGen` 밖(`attachOnce`)에 둔다 — 안에 두면 첫 구역 전체가 메모리에 남는다.
- 지도 범위: 대한민국 전체(1 km 칸 105,224개를 4x4 km 묶음 7,443개로, 압축 약 440 MB — 전국 건물 1,090만 동 포함). 원본은 geo2day.com 의 `south_korea.pbf`. 순서: `seoul_tiles.py <pbf> <tiles> --frame <옛 index.json> --areas 2297418 --all --names 4,6`(격자는 서울 북서 모서리 기준 그대로, 긴 도로는 칸마다 그 구간만 'of' 로, 숲·공원은 2.5 m 단순화) → `seoul_marks.py`·`seoul_fill.py`(서울만) → `korea_bld.py <tiles> AL_D010_*.zip`(OSM 에 없는 건물을 GIS건물통합정보(V-WORLD, 시도별 SHP 16개, 사용자가 구글 드라이브로 넘겨줌 — 해외에서 vworld 접속 불가)의 실제 외곽선·층수·용도로 채움, 칸에 'gp'; 그다음 `--seoul` 로 서울 칸의 네모 상자 'gb' 도 실제 외곽선으로 바꿈) → `korea_coast.py <pbf> <tiles> <tiles>/coast.json`(드라이브 지도의 해안선·큰 강) → `korea_net.py`(큰길 그물망 net.json, 드라이브 모드 지도·길찾기; OSM 차량 여객선(route=ferry) 117개를 class 5 로 넣어 제주·울릉도도 길찾기 — 항구에 닿으면 배를 타고 내리는 항구로 옮겨 감) → `pack_tiles.py <tiles> minitaxi/web/seoul 4`. index.json 의 `areas` 에 도(lv 4)·시군구(lv 6) 경계가 있어 화면의 도시 이름, 시계외 할증(서울·광명 밖 20%, 심야와 합쳐 최대 60%), 택시 모드 구역(서울·경기만)에 쓴다. 서울 밖은 노면표시 자료가 없어 도로는 OSM 만으로 그린다. 건물은 OSM + GIS건물통합정보. 바다: `korea_coast.py` 가 해안선을 3 m 로 줄인 coastg.json 을 region.js 가 읽어, 구역에 바다가 있으면 구역 전체를 물(sea, 3 m 아래)로 두고 육지를 섬으로 뚫는다(real.js 강 처리와 같음; 바다 위 도로는 다리). 구역 밖 1.5 km 도 바다·육지를 대략 이어 그린다(farLand).
- 모드: 택시 운행(서울·경기, 손님·요금) / 드라이브(전국, `real/drive.js`: 전국 지도에서 목적지를 누르면 큰길 그물망으로 길을 찾고, 가까운 구간은 biz.js 길안내에 넘긴다).
- 그림은 모두 코드로 만든다(three.js). 건물 높이·도로 폭·차선은 데이터에서 오고, 없으면 서울 실제 통계로 정한다(근거를 주석에).
- 출퇴근·근무·월급·과태료는 없다. 처음부터 내 택시로 쭉 운행하며 번다. `real/career.js`: 차고(성능·외관·소품 업그레이드)와 택시회사 설립(차·기사·차고지, 회사 차가 분마다 벌고 지도에 회사 색으로 다닌다). 사람은 승객만 그린다.
- 요금 같은 실제 수치는 출처를 찾아 쓰고 코드 주석에 출처를 적는다(서울 중형택시 2023.2.1 요금).
- 고친 뒤에는 브라우저(Playwright, `node`)로 폰 화면 크기(844x390)에서 찍어 확인하고, 운행 한 번(태우기 → 길찾기 → 요금)을 시뮬레이션으로 확인한다. 도로·교통은 `node minitaxi/web/tools/realcheck.js <폴더> 300` 으로 점검한다.
- 안드로이드 빌드는 assets 의 `.gz` 를 풀고 이름에서 `.gz` 를 뗀다. 파일 이름에 기대는 코드는 둘 다 처리한다.
