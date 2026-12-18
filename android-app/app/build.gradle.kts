plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val signingFile = providers.environmentVariable("ANDROID_KEYSTORE_FILE").orNull
val releaseCode = providers.environmentVariable("CAMPUS_VERSION_CODE").orNull?.toIntOrNull() ?: 1

android {
    namespace = "xyz.a20060426.workbench"
    compileSdk = 35

    defaultConfig {
        applicationId = "xyz.a20060426.workbench"
        minSdk = 24
        targetSdk = 35
        versionCode = releaseCode
        versionName = "1.0.$releaseCode"
    }

    signingConfigs {
        if (!signingFile.isNullOrBlank()) {
            create("campusRelease") {
                storeFile = file(signingFile)
                storePassword = providers.environmentVariable("ANDROID_KEYSTORE_PASSWORD").get()
                keyAlias = providers.environmentVariable("ANDROID_KEY_ALIAS").get()
                keyPassword = providers.environmentVariable("ANDROID_KEY_PASSWORD").get()
            }
        }
    }
    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("campusRelease")
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.activity:activity:1.10.1")
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    testImplementation("junit:junit:4.13.2")
}
