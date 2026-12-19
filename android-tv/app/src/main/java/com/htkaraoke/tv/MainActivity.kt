package com.htkaraoke.tv

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.lifecycleScope
import com.htkaraoke.tv.bridge.NativeNetworkBridge
import com.htkaraoke.tv.databinding.ActivityMainBinding
import com.htkaraoke.tv.network.CronetNetworkStack
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.ByteArrayInputStream

/**
 * Fullscreen Android TV / Android TV Box host activity.
 *
 * - Routes same-origin `/api/*` HTTP GET requests through Cronet (`CronetInterceptor` + OkHttp)
 *   so catalog, search, and room-status checks benefit from HTTP/2, HTTP/3 (QUIC), and disk cache.
 * - Preserves WebView's native WebSocket engine for real-time `/ws` room sync.
 * - Supports D-pad & media remote keys, HTML5 fullscreen video, auto-reconnect on flaky Wi-Fi,
 *   and persistent localStorage (`htkaraoke_device_id`, `htkaraoke_tv_room_code`).
 */
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var connectivityManager: ConnectivityManager

    private val appHost: String? by lazy {
        try {
            Uri.parse(BuildConfig.APP_BASE_URL).host
        } catch (_: Throwable) {
            null
        }
    }

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var isOfflineShown = false
    private var lastBackPressAt = 0L

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            runOnUiThread {
                if (isOfflineShown) {
                    Log.i(TAG, "Network restored; reloading HT Karaoke TV stage")
                    hideOfflineOverlay()
                    binding.webView.reload()
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applyImmersiveFullscreen()
        configureBackPress()
        setupWebView()
        setupOfflineRetryControls()
        registerNetworkWatcher()

        // Ensure Cronet is ready before loading the initial stage URL (falls back safely if unavailable)
        lifecycleScope.launch {
            withContext(Dispatchers.IO) {
                CronetNetworkStack.initializeBlocking(applicationContext)
            }
            if (savedInstanceState == null) {
                loadStageUrl()
            } else {
                binding.webView.restoreState(savedInstanceState)
            }
        }
    }

    private fun applyImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, binding.root)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val webView = binding.webView
        webView.setBackgroundColor(Color.parseColor("#090A0F"))
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true // Keeps htkaraoke_device_id & fixed room code permanently
        settings.mediaPlaybackRequiresUserGesture = false // Autoplay karaoke songs sent from phones
        settings.loadWithOverviewMode = true
        settings.useWideViewPort = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.setSupportMultipleWindows(false)
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.userAgentString =
            "${settings.userAgentString} HTKaraokeTV/${BuildConfig.VERSION_NAME} AndroidTV"

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }

        // Expose safe same-origin Cronet/OkHttp/Retrofit bridge
        webView.addJavascriptInterface(NativeNetworkBridge(webView), "HTKaraokeNative")

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (view == null) return
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                binding.webView.visibility = View.GONE
                binding.fullscreenContainer.apply {
                    addView(view)
                    visibility = View.VISIBLE
                }
                applyImmersiveFullscreen()
            }

            override fun onHideCustomView() {
                exitCustomFullscreenView()
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                // Keep top-level navigation strictly inside HT Karaoke host (blocks stray YouTube links)
                if (request.isForMainFrame && appHost != null && uri.host != appHost) {
                    return true
                }
                return false
            }

            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val req = request ?: return null
                if (!CronetNetworkStack.isCronetActive) return null
                if (!req.method.equals("GET", ignoreCase = true)) return null

                val uri = req.url ?: return null
                val path = uri.path ?: return null
                // Only route same-origin HTTP `/api/*` GET requests through Cronet + OkHttp
                if (uri.host != appHost || !path.startsWith("/api/")) {
                    return null
                }

                return try {
                    val okReqBuilder = Request.Builder().url(uri.toString()).get()
                    req.requestHeaders?.forEach { (k, v) ->
                        if (!k.equals("Accept-Encoding", ignoreCase = true) &&
                            !k.equals("Host", ignoreCase = true)
                        ) {
                            okReqBuilder.header(k, v)
                        }
                    }

                    CronetNetworkStack.okHttpClient.newCall(okReqBuilder.build()).execute()
                        .use { res ->
                            val rawBytes = res.body.bytes()
                            val contentType = res.body.contentType()
                            val mime = contentType?.let { "${it.type}/${it.subtype}" }
                                ?: "application/json"
                            val charset = contentType?.charset()?.name() ?: "UTF-8"

                            val responseHeaders = HashMap<String, String>()
                            res.headers.forEach { (name, value) ->
                                if (!name.equals("content-encoding", ignoreCase = true) &&
                                    !name.equals("content-length", ignoreCase = true) &&
                                    !name.equals("transfer-encoding", ignoreCase = true)
                                ) {
                                    responseHeaders[name] = value
                                }
                            }
                            responseHeaders["X-HT-Transport"] = "cronet-okhttp"

                            WebResourceResponse(
                                mime,
                                charset,
                                res.code,
                                res.message.ifBlank { if (res.isSuccessful) "OK" else "Error" },
                                responseHeaders,
                                ByteArrayInputStream(rawBytes)
                            )
                        }
                } catch (t: Throwable) {
                    Log.w(TAG, "Cronet proxy fallback for $uri", t)
                    null
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!isOfflineShown) {
                    binding.loadingOverlay.visibility = View.GONE
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    showOfflineOverlay()
                }
            }
        }
    }

    private fun loadStageUrl() {
        if (!isNetworkConnected()) {
            showOfflineOverlay()
            return
        }
        hideOfflineOverlay()
        binding.loadingOverlay.visibility = View.VISIBLE
        binding.webView.loadUrl(BuildConfig.APP_STAGE_URL)
    }

    private fun setupOfflineRetryControls() {
        binding.btnRetry.setOnClickListener {
            lifecycleScope.launch {
                binding.btnRetry.isEnabled = false
                binding.txtOfflineMessage.text = getString(R.string.reconnecting_message)
                val healthy = withContext(Dispatchers.IO) {
                    try {
                        CronetNetworkStack.api.getHealth().ok
                    } catch (_: Throwable) {
                        isNetworkConnected()
                    }
                }
                binding.btnRetry.isEnabled = true
                if (healthy) {
                    loadStageUrl()
                } else {
                    binding.txtOfflineMessage.text = getString(R.string.offline_message)
                }
            }
        }
    }

    private fun showOfflineOverlay() {
        isOfflineShown = true
        binding.loadingOverlay.visibility = View.GONE
        binding.offlineOverlay.visibility = View.VISIBLE
        binding.btnRetry.requestFocus()
    }

    private fun hideOfflineOverlay() {
        isOfflineShown = false
        binding.offlineOverlay.visibility = View.GONE
    }

    private fun exitCustomFullscreenView() {
        val view = customView ?: return
        binding.fullscreenContainer.apply {
            removeView(view)
            visibility = View.GONE
        }
        binding.webView.visibility = View.VISIBLE
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        applyImmersiveFullscreen()
    }

    private fun registerNetworkWatcher() {
        connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        try {
            connectivityManager.registerNetworkCallback(request, networkCallback)
        } catch (t: Throwable) {
            Log.w(TAG, "Unable to register NetworkCallback", t)
        }
    }

    private fun isNetworkConnected(): Boolean {
        return try {
            val active = connectivityManager.activeNetwork ?: return false
            val caps = connectivityManager.getNetworkCapabilities(active) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Throwable) {
            true
        }
    }

    private fun configureBackPress() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (customView != null) {
                    exitCustomFullscreenView()
                    return
                }
                val now = System.currentTimeMillis()
                if (now - lastBackPressAt < 2200L) {
                    finish()
                } else {
                    lastBackPressAt = now
                    Toast.makeText(
                        this@MainActivity,
                        getString(R.string.press_back_again_exit),
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        })
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // Forward hardware TV media keys straight into the WebView keyboard handler
        if (event.action == KeyEvent.ACTION_DOWN) {
            val jsKey = when (event.keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
                KeyEvent.KEYCODE_MEDIA_PLAY,
                KeyEvent.KEYCODE_MEDIA_PAUSE -> "MediaPlayPause"
                KeyEvent.KEYCODE_MEDIA_NEXT -> "MediaTrackNext"
                KeyEvent.KEYCODE_MEDIA_REWIND -> "MediaRewind"
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "MediaFastForward"
                else -> null
            }
            if (jsKey != null && !isOfflineShown) {
                binding.webView.evaluateJavascript(
                    "window.dispatchEvent(new KeyboardEvent('keydown',{key:'$jsKey',bubbles:true}));",
                    null
                )
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyImmersiveFullscreen()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        binding.webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        binding.webView.onResume()
    }

    override fun onPause() {
        binding.webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        try {
            connectivityManager.unregisterNetworkCallback(networkCallback)
        } catch (_: Throwable) {
            // ignore
        }
        binding.webView.removeJavascriptInterface("HTKaraokeNative")
        binding.webView.destroy()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "HTKaraokeMainActivity"
    }
}
