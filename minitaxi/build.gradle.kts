plugins {
    id("com.android.application")
}

// Mini-Taxi: WebView 한 장으로 도는 픽셀아트 택시 운영 게임. 게임 자체는 minitaxi/web 에 있고,
// 빌드 전에 `python3 minitaxi/web/build.py` 가 src/main/assets 를 채운다(워크플로가 실행한다).
android {
    namespace = "com.example.minitaxi"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.example.minitaxi"
        minSdk = 24
        targetSdk = 34
        versionCode = 27
        versionName = "0.27"
    }

    // 저장소에 둔 고정 디버그 키로 서명한다. 러너마다 키가 달라지면 업데이트 설치가 거부된다.
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debug")
        }
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
