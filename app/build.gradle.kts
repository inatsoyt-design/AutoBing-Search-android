plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.autobing.search"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.autobing.search"
        minSdk = 24
        targetSdk = 34
        versionCode = 3
        versionName = "1.2"
    }

    // Khoá ký cố định: mọi bản build đều cùng chữ ký -> cài đè (cập nhật) được
    signingConfigs {
        getByName("debug") {
            storeFile = file("autobing.keystore")
            storePassword = "autobing123"
            keyAlias = "autobing"
            keyPassword = "autobing123"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core:1.13.1")   // FileProvider (cài bản cập nhật)
}
