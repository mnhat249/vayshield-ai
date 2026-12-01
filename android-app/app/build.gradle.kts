plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

android {
    namespace = "vn.vayshield.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "vn.vayshield.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "API_BASE_URL", "\"https://api.vayshield.vn\"")
    }

    flavorDimensions += "security"
    productFlavors {
        create("prodHardened") {
            dimension = "security"
            // EC-OPS02: Bản sản phẩm thật bật cứng FLAG_SECURE làm mù chia sẻ màn hình kẻ gian
            buildConfigField("boolean", "ENABLE_FLAG_SECURE", "true")
        }
        create("stageProjection") {
            dimension = "security"
            applicationIdSuffix = ".stage"
            versionNameSuffix = "-stage"
            // EC-OPS02: Bản quay Video Demo / chiếu sân khấu qua scrcpy không bị đen màn hình
            buildConfigField("boolean", "ENABLE_FLAG_SECURE", "false")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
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
    implementation(project(":core:hsm-engine"))
    implementation(project(":core:zero-otp-gate"))
    implementation(project(":data:vault-network"))
    implementation(project(":feature:apk-guard"))
    implementation(project(":feature:contract-audit"))
    implementation(project(":feature:disbursement-shield"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.navigation.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)

    testImplementation(libs.junit4)
}
