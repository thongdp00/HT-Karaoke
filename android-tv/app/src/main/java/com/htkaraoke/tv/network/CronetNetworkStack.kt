package com.htkaraoke.tv.network

import android.content.Context
import android.util.Log
import com.google.net.cronet.okhttptransport.CronetCallFactory
import com.google.net.cronet.okhttptransport.CronetInterceptor
import com.htkaraoke.tv.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.Call
import okhttp3.OkHttpClient
import org.chromium.net.CronetEngine
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.io.File
import java.net.URI
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Centralized Cronet + OkHttp + Retrofit network stack tuned for Android TV / Android TV Boxes.
 *
 * - Uses `com.google.net.cronet:cronet-okhttp` (`CronetInterceptor` for OkHttpClient and
 *   `CronetCallFactory` directly for Retrofit) with HTTP/2, HTTP/3 (QUIC), Brotli, and disk cache.
 * - Falls back automatically to standard OkHttpClient if Cronet cannot initialize on legacy ROMs.
 * - Note: WebSockets are not supported by Cronet transport; WebView handles `/ws` natively.
 */
object CronetNetworkStack {
    private const val TAG = "CronetNetworkStack"
    private const val HTTP_CACHE_SIZE_BYTES = 32L * 1024L * 1024L // 32 MB disk cache for weak Wi-Fi

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val initialized = AtomicBoolean(false)

    @Volatile
    var cronetEngine: CronetEngine? = null
        private set

    @Volatile
    var isCronetActive: Boolean = false
        private set

    @Volatile
    var okHttpClient: OkHttpClient = buildFallbackOkHttpClient()
        private set

    @Volatile
    var retrofit: Retrofit = buildRetrofit(okHttpClient)
        private set

    @Volatile
    var api: KaraokeApiService = retrofit.create(KaraokeApiService::class.java)
        private set

    fun initializeAsync(context: Context) {
        if (!initialized.compareAndSet(false, true)) return
        val appContext = context.applicationContext
        scope.launch {
            initializeBlocking(appContext)
        }
    }

    suspend fun initializeBlocking(context: Context) {
        val appContext = context.applicationContext
        val providerReady = CronetProviderBootstrap.ensureInstalled(appContext)
        if (!providerReady) {
            Log.w(TAG, "Cronet provider unavailable; staying on OkHttp fallback")
            return
        }

        try {
            val cacheDir = File(appContext.cacheDir, "cronet_http_cache").apply {
                if (!exists()) mkdirs()
            }

            val builder = CronetEngine.Builder(appContext)
                .enableHttp2(true)
                .enableQuic(true)
                .enableBrotli(true)
                .setStoragePath(cacheDir.absolutePath)
                .enableHttpCache(CronetEngine.Builder.HTTP_CACHE_DISK, HTTP_CACHE_SIZE_BYTES)
                .setUserAgent("HTKaraokeTV/${BuildConfig.VERSION_NAME} (AndroidTV; Cronet)")

            // Pre-hint QUIC / HTTP/3 for app backend & YouTube media endpoints
            extractHost(BuildConfig.APP_BASE_URL)?.let { host ->
                builder.addQuicHint(host, 443, 443)
            }
            builder.addQuicHint("www.youtube.com", 443, 443)
            builder.addQuicHint("i.ytimg.com", 443, 443)

            val engine = builder.build()
            cronetEngine = engine

            // 1) OkHttpClient routed through CronetInterceptor (must be the LAST application interceptor)
            val cronetOkHttp = OkHttpClient.Builder()
                .connectTimeout(8, TimeUnit.SECONDS)
                .readTimeout(12, TimeUnit.SECONDS)
                .writeTimeout(10, TimeUnit.SECONDS)
                .retryOnConnectionFailure(true)
                .addInterceptor(CronetInterceptor.newBuilder(engine).build())
                .build()

            // 2) Retrofit routed directly via CronetCallFactory (bypasses OkHttp transport overhead)
            val cronetCallFactory: Call.Factory = CronetCallFactory.newBuilder(engine).build()
            val cronetRetrofit = buildRetrofit(cronetCallFactory)

            okHttpClient = cronetOkHttp
            retrofit = cronetRetrofit
            api = cronetRetrofit.create(KaraokeApiService::class.java)
            isCronetActive = true

            Log.i(
                TAG,
                "Cronet active (${BuildConfig.CRONET_PROVIDER_FLAVOR}): ${engine.versionString}"
            )
        } catch (t: Throwable) {
            Log.e(TAG, "Failed to initialize CronetEngine; using OkHttp fallback", t)
            isCronetActive = false
        }
    }

    fun getStatusJson(): String {
        val engineName = if (isCronetActive) "cronet-http3" else "okhttp-fallback"
        val version = cronetEngine?.versionString?.replace("\"", "\\\"") ?: ""
        return """{"engine":"$engineName","cronetActive":$isCronetActive,"http2":true,"quic":$isCronetActive,"provider":"${BuildConfig.CRONET_PROVIDER_FLAVOR}","version":"$version","isNativeTv":true}"""
    }

    private fun buildFallbackOkHttpClient(): OkHttpClient {
        return OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(12, TimeUnit.SECONDS)
            .writeTimeout(10, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }

    private fun buildRetrofit(callFactory: Call.Factory): Retrofit {
        val normalizedBase = BuildConfig.APP_BASE_URL.trimEnd('/') + "/"
        return Retrofit.Builder()
            .baseUrl(normalizedBase)
            .callFactory(callFactory)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
    }

    private fun extractHost(url: String): String? {
        return try {
            URI(url).host?.takeIf { it.isNotBlank() }
        } catch (_: Throwable) {
            null
        }
    }
}
