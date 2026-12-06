/*
 * PART 1 — FOR HUMANS: The top-level Android build settings shared by the wrapper's modules.
 * PART 2 — FOR AI / DEVELOPERS:
 * Root Gradle build script: plugin versions, repository policy and shared Kotlin/AGP settings.
 */

// Top-level build file for Pedigree Android Wrapper
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// CRITICAL: This directory is ONLY a thin Kotlin WebView shell serving the React + Vite + TypeScript PWA
// built from /src/ into assets/www/. NEVER recode or replace the web app with Kotlin.

plugins {
    id("com.android.application") version "8.13.2" apply false
    id("org.jetbrains.kotlin.android") version "2.5.0" apply false
}
