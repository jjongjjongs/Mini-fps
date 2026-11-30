# Mini-Taxi

픽셀아트 한국 도시에서 택시를 몰며 손님을 태우고 요금을 받는 게임입니다. 안드로이드 폰에서 전체 화면 WebView 로 돕니다.
설치 파일은 Releases 의 `latest` 에 `mini-taxi.apk` 로 늘 최신이 있습니다.

## 구성

- 게임은 `minitaxi/web/src` 의 HTML 한 조각과 자바스크립트 파일들입니다(캔버스 2D, 외부 라이브러리 없음). 그림은 모두 코드로 그립니다.
- `python3 minitaxi/web/build.py` 가 그것을 `minitaxi/src/main/assets/index.html` 한 장으로 묶고, 앱은 전체 화면 WebView 로 엽니다.
  게임은 네트워크를 쓰지 않고, 앱 안 업데이트(`Updater.java`)만 Releases 에서 새 버전을 확인하고 받습니다.
- 새 버전을 낼 때는 `minitaxi/build.gradle.kts` 의 `versionCode` 를 올리고 `minitaxi/release-notes.txt` 를 고칩니다.
- `.github/workflows/minitaxi.yml` 이 `minitaxi/**` 가 바뀔 때 빌드해 Releases 의 `latest` 에 올립니다.
- 브라우저에서 미리 보려면 `python3 minitaxi/web/build.py --artifact` 로 `minitaxi/web/out/mini-taxi.html` 을 만듭니다.

## 빌드

```sh
python3 minitaxi/web/build.py
./gradlew :minitaxi:assembleDebug
```

JDK 17 이상, Android SDK Platform 34 + Build-Tools 34 가 필요합니다.
