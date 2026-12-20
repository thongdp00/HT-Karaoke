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
                if (!req.method.equals("GET", ignoreCase = true)) return null

                val uri = req.url ?: return null
                val host = uri.host?.lowercase() ?: return null
                val path = uri.path ?: return null

                // 1) Inject Clean Stage CSS directly into YouTube /embed/* iframe HTML
                // Runs on the TV's own residential IP with origin https://www.youtube.com
                // (no datacenter bot-check, eliminates all .ytp-ce-* end-screen & suggestion cards)
                if (!req.isForMainFrame &&
                    (host == "www.youtube.com" || host == "www.youtube-nocookie.com" || host == "m.youtube.com") &&
                    path.startsWith("/embed/")
                ) {
                    return interceptYouTubeEmbedHtml(uri.toString(), req.requestHeaders)
                }

                // 2) Route same-origin HTTP `/api/*` GET requests through Cronet + OkHttp
                if (!CronetNetworkStack.isCronetActive) return null
                if (host != appHost?.lowercase() || !path.startsWith("/api/")) {
                    return null
                }

                val isLivePresence = path.startsWith("/api/rooms/") || path == "/api/health"

                return try {
                    val okReqBuilder = Request.Builder().url(uri.toString()).get()
                    if (isLivePresence) {
                        okReqBuilder.cacheControl(okhttp3.CacheControl.FORCE_NETWORK)
                    }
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
                            if (isLivePresence) {
                                responseHeaders["Cache-Control"] = "no-store, no-cache, must-revalidate"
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

    private fun interceptYouTubeEmbedHtml(
        url: String,
        requestHeaders: Map<String, String>?
    ): WebResourceResponse? {
        return try {
            val reqBuilder = Request.Builder().url(url).get()
            requestHeaders?.forEach { (k, v) ->
                if (!k.equals("Accept-Encoding", ignoreCase = true) &&
                    !k.equals("Host", ignoreCase = true)
                ) {
                    reqBuilder.header(k, v)
                }
            }
            CookieManager.getInstance().getCookie(url)?.takeIf { it.isNotBlank() }?.let { cookie ->
                reqBuilder.header("Cookie", cookie)
            }

            CronetNetworkStack.okHttpClient.newCall(reqBuilder.build()).execute().use { res ->
                val contentType = res.body.contentType()
                val mime = contentType?.let { "${it.type}/${it.subtype}" } ?: "text/html"
                if (!res.isSuccessful || !mime.equals("text/html", ignoreCase = true)) {
                    return null
                }

                val charsetName = contentType?.charset()?.name() ?: "UTF-8"
                val originalHtml = res.body.string()
                val nonceMatch = Regex("""<script[^>]+nonce=["']([^"']+)["']""", RegexOption.IGNORE_CASE)
                    .find(originalHtml)
                val nonceAttr = nonceMatch?.groupValues?.getOrNull(1)?.let { " nonce=\"$it\"" }.orEmpty()

                val cleanInjection = """
                    <style id="ht-clean-yt-css"$nonceAttr>$CLEAN_YOUTUBE_STAGE_CSS</style>
                    <script id="ht-clean-yt-guard"$nonceAttr>
                    (function(){
                      function enforce(){
                        var css=document.getElementById('ht-clean-yt-css');
                        if(!css){
                          css=document.createElement('style');
                          css.id='ht-clean-yt-css';
                          css.textContent=${org.json.JSONObject.quote(CLEAN_YOUTUBE_STAGE_CSS)};
                          (document.head||document.documentElement).appendChild(css);
                        }
                        var bad=document.querySelectorAll('.ytp-ce-element,.ytp-ce-video,.ytp-ce-playlist,.ytp-ce-channel,.ytp-ce-covering-overlay,.ytp-ce-expanding-overlay,.ytp-endscreen-content,.ytp-modern-endscreen-content,.html5-endscreen,.ytp-autonav-endscreen-upnext-container,.ytp-watch-again-on-youtube-endscreen-more-videos-container,.ytp-pause-overlay,.ytp-cards-teaser,.ytp-chrome-top,.ytp-watermark,.ytp-impression-link');
                        for(var i=0;i<bad.length;i++){
                          bad[i].style.setProperty('display','none','important');
                          bad[i].style.setProperty('visibility','hidden','important');
                          bad[i].style.setProperty('opacity','0','important');
                          bad[i].style.setProperty('pointer-events','none','important');
                        }
                      }
                      enforce();
                      document.addEventListener('DOMContentLoaded',enforce);
                      new MutationObserver(enforce).observe(document.documentElement,{childList:true,subtree:true});
                    })();
                    </script>
                """.trimIndent()

                val closeHeadIdx = originalHtml.indexOf("</head>", ignoreCase = true)
                val openHeadIdx = originalHtml.indexOf("<head>", ignoreCase = true)
                val patchedHtml = when {
                    closeHeadIdx >= 0 ->
                        originalHtml.substring(0, closeHeadIdx) + cleanInjection + originalHtml.substring(closeHeadIdx)
                    openHeadIdx >= 0 ->
                        originalHtml.substring(0, openHeadIdx + 6) + cleanInjection + originalHtml.substring(openHeadIdx + 6)
                    else -> cleanInjection + originalHtml
                }

                val responseHeaders = HashMap<String, String>()
                res.headers.forEach { (name, value) ->
                    val lower = name.lowercase()
                    if (lower != "content-encoding" &&
                        lower != "content-length" &&
                        lower != "transfer-encoding" &&
                        lower != "content-security-policy" &&
                        lower != "content-security-policy-report-only"
                    ) {
                        responseHeaders[name] = value
                    } else if (lower == "content-security-policy" && nonceAttr.isNotEmpty()) {
                        // Preserve CSP cleanly when nonce matches our injected style & script
                        responseHeaders[name] = value
                    }
                }

                WebResourceResponse(
                    mime,
                    charsetName,
                    res.code,
                    res.message.ifBlank { "OK" },
                    responseHeaders,
                    ByteArrayInputStream(patchedHtml.toByteArray(Charsets.UTF_8))
                )
            }
        } catch (t: Throwable) {
            Log.w(TAG, "YouTube embed CSS injection fallback for $url", t)
            null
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

        private val CLEAN_YOUTUBE_STAGE_CSS = """
            .ytp-ce-element,
            .ytp-ce-element-show,
            .ytp-ce-element-shadow,
            .ytp-ce-link,
            .ytp-ce-covering-overlay,
            .ytp-ce-expanding-overlay,
            .ytp-ce-video,
            .ytp-ce-playlist,
            .ytp-ce-channel,
            .ytp-ce-website,
            .ytp-ce-merchandise,
            .ytp-ce-shadow,
            .ytp-ce-size-1280,
            .ytp-ce-size-853,
            .ytp-endscreen-content,
            .ytp-modern-endscreen-content,
            .html5-endscreen,
            .ytp-endscreen-takeover,
            .ytp-endscreen-previous,
            .ytp-endscreen-next,
            .ytp-autonav-endscreen-upnext-container,
            .ytp-upnext,
            .ytp-watch-again-on-youtube-endscreen-more-videos-container,
            .ytp-videowall-still,
            .ytp-suggestion-link,
            .ytp-related-title,
            .ytp-scroll-min,
            .ytp-related-scroll-container,
            .ytp-pause-overlay,
            .ytp-pause-overlay-container,
            .ytp-pause-overlay-backdrop,
            .ytp-expand-pause-overlay,
            .ytp-cards-button,
            .ytp-cards-teaser,
            .ytp-show-cards-title,
            .ytp-iv-video-content,
            .iv-branding,
            .ytp-suggested-action,
            .ytp-paid-content-overlay,
            .ytp-chrome-top,
            .ytp-chrome-top-buttons,
            .ytp-chrome-bottom,
            .ytp-gradient-top,
            .ytp-gradient-bottom,
            .ytp-title,
            .ytp-title-text,
            .ytp-title-link,
            .ytp-title-channel,
            .ytp-watermark,
            .ytp-muted-autoplay-watermark,
            .ytp-impression-link,
            .ytp-music-impression-link,
            .ytp-watch-on-youtube-button,
            .ytp-youtube-button,
            .ytp-watch-later-button,
            .ytp-share-button,
            .ytp-copylink-button,
            .ytp-overflow-button,
            .ytp-large-play-button,
            .ytp-cued-thumbnail-overlay,
            .ytp-thumbnail-overlay,
            .video-ads,
            .ytp-ad-module,
            .ytp-ad-overlay-container,
            .ytp-ad-player-overlay,
            .html5-video-player a[href*="youtube.com"],
            .html5-video-player a[href*="youtu.be"] {
              display: none !important;
              visibility: hidden !important;
              opacity: 0 !important;
              width: 0 !important;
              height: 0 !important;
              pointer-events: none !important;
            }
            html, body, #player, .html5-video-player, .html5-video-container {
              background-color: #000000 !important;
              overflow: hidden !important;
            }
        """.trimIndent()
    }
}
