pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "VayShieldAndroid"

include(":app")
include(":core:hsm-engine")
include(":core:zero-otp-gate")
include(":data:vault-network")
include(":feature:apk-guard")
include(":feature:contract-audit")
include(":feature:disbursement-shield")
