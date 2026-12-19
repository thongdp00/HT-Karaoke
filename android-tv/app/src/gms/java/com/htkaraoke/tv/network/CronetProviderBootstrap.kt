package com.htkaraoke.tv.network

import android.content.Context
import android.util.Log
import com.google.android.gms.cronet.CronetProviderInstaller
import kotlinx.coroutines.tasks.await

/**
 * Installs/updates the Cronet runtime from Google Play Services on Google TV / certified Android TV.
 * Safely returns false on AOSP boxes without Play Services so CronetNetworkStack can fall back.
 */
object CronetProviderBootstrap {
    private const val TAG = "CronetBootstrapGms"

    suspend fun ensureInstalled(context: Context): Boolean {
        return try {
            CronetProviderInstaller.installProvider(context).await()
            true
        } catch (t: Throwable) {
            Log.w(TAG, "Play Services Cronet unavailable; falling back if needed", t)
            false
        }
    }
}
