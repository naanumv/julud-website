plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.naanumv.sms"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.naanumv.sms"
        minSdk = 26
        targetSdk = 34
        // Each build gets the next number (the build workflow's run number), so the app can tell
        // whether a released version is newer than the one installed.
        versionCode = (System.getenv("MV_VERSION_CODE") ?: "1").toInt()
        versionName = "1.0.$versionCode"
        // The app's own words are English; libraries' other languages are left out to keep it small.
        // Messages in any language, Dhivehi included, are shown and sent as always.
        resourceConfigurations += listOf("en")
    }

    signingConfigs {
        // The same key the build workflow keeps between builds.
        getByName("debug") {
            storeFile = file("${System.getProperty("user.home")}/.android/debug.keystore")
        }
    }

    buildTypes {
        // The APK phones get is this build: shrunk (unused code and resources removed), so it is
        // small and quick, and checked on emulators of every Android version by the test workflow.
        debug {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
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
    buildFeatures {
        viewBinding = true
    }
    lint {
        // Lint's findings, accessibility ones included, are printed by the build workflow for review.
        abortOnError = false
        checkReleaseBuilds = false
        textReport = true
        textOutput = file("build/reports/lint.txt")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.preference:preference-ktx:1.2.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")

    testImplementation("junit:junit:4.13.2")
}
