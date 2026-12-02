plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "vn.vayshield.feature.apkguard"
    compileSdk = 35

    defaultConfig {
        minSdk = 26
    }

    buildFeatures {
        compose = true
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
    implementation(project(":data:vault-network"))
    implementation(libs.androidx.core.ktx)
    // ApkWarningActivity (ComponentActivity + setContent)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)

    // Test JVM thuần: matchOfficial (EC-UX21), evaluateMetadata, con trỏ quét bù getChangedPackages
    testImplementation(libs.junit4)
}
