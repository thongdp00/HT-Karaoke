package com.htkaraoke.tv

import android.app.Application
import com.htkaraoke.tv.network.CronetNetworkStack

class HTKaraokeApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Warm up Cronet + OkHttp + Retrofit asynchronously on startup
        CronetNetworkStack.initializeAsync(this)
    }
}
