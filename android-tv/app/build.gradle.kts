plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

val appBaseUrl: String = (project.findProperty("APP_BASE_URL") as? String)
    ?.trim()
    ?.trimEnd('/')
    ?: "https://ais-pre-wjdxmpu4sodkacijz5ojta-481084556713.asia-southeast1.run.app"

android {
    namespace = "com.htkaraoke.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.htkaraoke.tv"
        // cronet-okhttp 0.1.2 requires minSdk 24+ (Android 7.0+ TV & TV Boxes)
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "APP_BASE_URL", "\"$appBaseUrl\"")
        buildConfigField("String", "APP_STAGE_URL", "\"$appBaseUrl/?mode=tv\"")
    }

    buildFeatures {
        buildConfig = true
        viewBinding = true
    }

    // Two flavors:
    // - gms: Small APK using Google Play Services Cronet (Google TV / certified Android TV)
    // - bundled: Ships Chromium Cronet inside the APK (AOSP Android TV Boxes without Play Services)
    flavorDimensions += "cronetProvider"
    productFlavors {
        create("gms") {
            dimension = "cronetProvider"
            applicationIdSuffix = ".gms"
            versionNameSuffix = "-gms"
            buildConfigField("String", "CRONET_PROVIDER_FLAVOR", "\"play-services-cronet\"")
        }
        create("bundled") {
            dimension = "cronetProvider"
            applicationIdSuffix = ".bundled"
            versionNameSuffix = "-bundled"
            buildConfigField("String", "CRONET_PROVIDER_FLAVOR", "\"cronet-bundled\"")
            ndk {
                // Keep APK compact while covering ARM Android TV Boxes & x86 emulators
                abiFilters += listOf("armeabi-v7a", "arm64-v8a", "x86_64")
            }
        }
    }

    buildTypes {
        debug {
            isDebuggable = true
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Uses default debug signing when release keystore env vars are not provided
            // so CI/local testing builds work out of the box. Override via signingConfigs for Play Store.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += setOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "META-INF/LICENSE*",
                "META-INF/NOTICE*"
            )
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.webkit)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play.services)

    // Native Cronet transport layer for OkHttp & Retrofit
    implementation(libs.cronet.okhttp)
    implementation(libs.okhttp)
    implementation(libs.retrofit)
    implementation(libs.retrofit.converter.gson)

    // Flavor-specific Cronet runtime provider
    "gmsImplementation"(libs.play.services.cronet)
    "bundledImplementation"(libs.cronet.bundled)
}
