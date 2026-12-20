package com.htkaraoke.tv.network

import android.content.Context

/**
 * Bundled flavor ships Chromium Cronet directly via org.chromium.net:cronet-bundled,
 * so no Google Play Services install step is required (ideal for AOSP Android TV Boxes).
 */
object CronetProviderBootstrap {
    suspend fun ensureInstalled(@Suppress("UNUSED_PARAMETER") context: Context): Boolean {
        return true
    }
}
