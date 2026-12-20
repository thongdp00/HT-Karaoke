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
                val rawNonce = Regex("""<script[^>]+nonce=["']([A-Za-z0-9+/=_-]+)["']""", RegexOption.IGNORE_CASE)
                    .find(originalHtml)
                    ?.groupValues
                    ?.getOrNull(1)
                val nonceAttr = rawNonce?.let { " nonce=\"$it\"" }.orEmpty()

                val cleanCssJson = org.json.JSONObject.quote(CLEAN_YOUTUBE_STAGE_CSS)
                val cleanSelectorJson = org.json.JSONObject.quote(CLEAN_YOUTUBE_HIDE_SELECTORS)

                val cleanInjection = """
                    <style id="ht-clean-yt-css"$nonceAttr>$CLEAN_YOUTUBE_STAGE_CSS</style>
                    <script id="ht-clean-yt-guard"$nonceAttr>
                    (function(){
                      if(window.__HT_CLEAN_YT_ACTIVE__)return;
                      window.__HT_CLEAN_YT_ACTIVE__=true;
                      var CSS=$cleanCssJson;
                      var SEL=$cleanSelectorJson;
                      var STRIP={adPlacements:1,playerAds:1,adSlots:1,endscreen:1,endscreenRenderer:1,cardCollectionRenderer:1,relatedVideos:1,secondaryResults:1,watchNextSecondaryResultsRenderer:1,merchandiseShelfRenderer:1,cuedThumbnailOverlay:1};
                      var seenRoots=typeof WeakSet==='function'?new WeakSet():null;
                      var obsRoots=typeof WeakSet==='function'?new WeakSet():null;
                      var timer=null;

                      function deepStrip(v,d){
                        if(!v||typeof v!=='object'||d>20)return v;
                        if(Array.isArray(v)){for(var i=0;i<v.length;i++)deepStrip(v[i],d+1);return v;}
                        var ks=Object.keys(v);
                        for(var k=0;k<ks.length;k++){
                          var key=ks[k];
                          if(STRIP[key])delete v[key];
                          else deepStrip(v[key],d+1);
                        }
                        return v;
                      }

                      if(typeof window.fetch==='function'){
                        var origFetch=window.fetch.bind(window);
                        window.fetch=function(input,init){
                          var u=typeof input==='string'?input:(input&&input.url)||'';
                          return origFetch(input,init).then(function(res){
                            if(u.indexOf('/youtubei/v1/player')!==-1||u.indexOf('/youtubei/v1/next')!==-1){
                              return res.clone().json().then(function(j){
                                deepStrip(j,0);
                                return new Response(JSON.stringify(j),{status:res.status,statusText:res.statusText,headers:res.headers});
                              }).catch(function(){return res;});
                            }
                            return res;
                          });
                        };
                      }

                      function ensureStyle(root){
                        if(!root)return;
                        try{
                          var existing=root.getElementById?root.getElementById('ht-clean-yt-css'):root.querySelector('#ht-clean-yt-css');
                          if(!existing){
                            var st=document.createElement('style');
                            st.id='ht-clean-yt-css';
                            st.textContent=CSS;
                            if(root===document)(document.head||document.documentElement).appendChild(st);
                            else root.appendChild(st);
                          }
                        }catch(e){}
                      }

                      function hideEl(el){
                        if(!el||!el.style)return;
                        el.style.setProperty('display','none','important');
                        el.style.setProperty('visibility','hidden','important');
                        el.style.setProperty('opacity','0','important');
                        el.style.setProperty('width','0','important');
                        el.style.setProperty('height','0','important');
                        el.style.setProperty('pointer-events','none','important');
                      }

                      function sweep(root){
                        if(!root||!root.querySelectorAll)return;
                        try{
                          var bad=root.querySelectorAll(SEL);
                          for(var i=0;i<bad.length;i++)hideEl(bad[i]);
                        }catch(e){}
                        try{
                          var hosts=root.querySelectorAll('ytm-custom-control,ytm-watch-player-controls,#player-controls *');
                          for(var j=0;j<hosts.length;j++){
                            var sr=hosts[j].shadowRoot;
                            if(sr&&(!seenRoots||!seenRoots.has(sr))){
                              if(seenRoots)seenRoots.add(sr);
                              ensureStyle(sr);
                              sweep(sr);
                              observe(sr);
                            }
                          }
                        }catch(e){}
                      }

                      function schedule(){
                        if(timer!==null)return;
                        timer=window.setTimeout(function(){
                          timer=null;
                          ensureStyle(document);
                          sweep(document);
                        },60);
                      }

                      function observe(root){
                        if(!root)return;
                        if(obsRoots){if(obsRoots.has(root))return;obsRoots.add(root);}
                        new MutationObserver(schedule).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style']});
                      }

                      function boot(){
                        ensureStyle(document);
                        sweep(document);
                        observe(document.documentElement||document);
                      }

                      boot();
                      document.addEventListener('DOMContentLoaded',boot);
                      window.addEventListener('load',schedule);
                    })();
                    </script>
                """.trimIndent()

                val closeHeadIdx = originalHtml.indexOf("</head>", ignoreCase = true)
                val openHeadIdx = originalHtml.indexOf("<head>", ignoreCase = true)
                val patchedHtml = when {
                    openHeadIdx >= 0 ->
                        originalHtml.substring(0, openHeadIdx + 6) + "\n" + cleanInjection + originalHtml.substring(openHeadIdx + 6)
                    closeHeadIdx >= 0 ->
                        originalHtml.substring(0, closeHeadIdx) + "\n" + cleanInjection + originalHtml.substring(closeHeadIdx)
                    else -> cleanInjection + "\n" + originalHtml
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
            Log.w(TAG, "YouTube embed CSS/JS injection fallback for $url", t)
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

        private val CLEAN_YOUTUBE_HIDE_SELECTORS = listOf(
            "#player-controls > *:not(yt-player-interstitial-renderer)",
            "ytm-custom-control",
            "ytm-watch-player-controls",
            ".ytmCustomControlHost",
            ".ytmWatchPlayerControlsHost",
            "#engagement-panel-wrapper",
            "#bottom-sheet-wrapper",
            ".ytp-chrome-top",
            ".ytp-chrome-top-buttons",
            ".ytp-chrome-bottom",
            ".ytp-gradient-top",
            ".ytp-gradient-bottom",
            ".ytp-title",
            ".ytp-title-text",
            ".ytp-title-link",
            ".ytp-title-subtext",
            ".ytp-title-beacon",
            ".ytp-title-notifications",
            ".ytp-title-channel",
            ".ytp-title-channel-logo",
            ".ytp-title-channel-name",
            ".ytp-title-enable-channel-logo",
            ".ytp-title-expanded",
            ".ytp-title-expanded-overlay",
            ".ytp-title-expanded-heading",
            ".ytp-title-expanded-title",
            ".ytp-title-expanded-subtitle",
            ".ytp-title-fullerscreen-link",
            ".ytp-hide-fullscreen-title",
            ".ytp-shorts-title-channel",
            ".ytp-shorts-title-channel-logo",
            ".ytp-shorts-title-expanded-heading",
            ".ytp-shorts-title-expanded-title",
            ".ytp-chapter-title",
            ".ytp-watch-later-button",
            ".ytp-watch-later-icon",
            ".ytp-watch-later-title",
            ".ytp-show-watch-later-title",
            ".ytp-share-button",
            ".ytp-share-icon",
            ".ytp-share-panel",
            ".ytp-show-share-title",
            ".ytp-copylink-button",
            ".ytp-copylink-button-visible",
            ".ytp-copylink-icon",
            ".ytp-copylink-title",
            ".ytp-show-copylink-title",
            ".ytp-overflow-button",
            ".ytp-overflow-button-visible",
            ".ytp-overflow-panel",
            ".ytp-watermark",
            ".ytp-watermark-small",
            ".ytp-muted-autoplay-watermark",
            ".ytp-impression-link",
            ".ytp-impression-link-logo",
            ".ytp-impression-link-text",
            ".ytp-music-impression-link",
            ".ytp-watch-on-youtube-button",
            ".ytp-continue-watching-button",
            ".ytp-more-videos-button-title",
            ".ytp-youtube-button",
            ".ytp-ce-element",
            ".ytp-ce-element-show",
            ".ytp-ce-element-shadow",
            ".ytp-ce-shown",
            ".ytp-ce-force-expand",
            ".ytp-ce-link",
            ".ytp-ce-shadow",
            ".ytp-ce-covering-overlay",
            ".ytp-ce-expanding-overlay",
            ".ytp-ce-expanding-overlay-background",
            ".ytp-ce-expanding-overlay-content",
            ".ytp-ce-expanding-image",
            ".ytp-ce-hide-button-container",
            ".ytp-ce-subscribe-container",
            ".ytp-ce-subscribe-button",
            ".ytp-ce-video",
            ".ytp-ce-playlist",
            ".ytp-ce-channel",
            ".ytp-ce-website",
            ".ytp-ce-merchandise",
            ".ytp-ce-large-round",
            ".ytp-ce-medium-round",
            ".ytp-ce-small-round",
            ".ytp-ce-top-left-quad",
            ".ytp-ce-top-right-quad",
            ".ytp-endscreen-content",
            ".ytp-modern-endscreen-content",
            ".ytp-modern-endscreen-row-0",
            ".ytp-modern-endscreen-single-item",
            ".ytp-enable-horizontal-endscreen-shelf",
            ".html5-endscreen",
            ".ytp-endscreen-takeover",
            ".ytp-endscreen-previous",
            ".ytp-endscreen-next",
            ".ytp-endscreen-paginate",
            ".ytp-muted-autoplay-endscreen-overlay",
            ".ytp-related-on-error-overlay",
            ".ytp-autonav-endscreen-upnext-container",
            ".ytp-autonav-endscreen-more-videos",
            ".ytp-autonav-endscreen-link-container",
            ".ytp-autonav-endscreen-countdown-overlay",
            ".ytp-autonav-endscreen-countdown-container",
            ".ytp-autonav-endscreen-button-container",
            ".ytp-autonav-endscreen-topbar-container",
            ".ytp-upnext",
            ".ytp-watch-again-on-youtube-endscreen-more-videos-container",
            ".ytp-fullscreen-grid",
            ".ytp-fullscreen-grid-main-content",
            ".ytp-fullscreen-grid-stills-container",
            ".ytp-fullscreen-grid-hover-overlay",
            ".ytp-fullscreen-grid-header",
            ".ytp-fullscreen-grid-buttons-container",
            ".ytp-modern-videowall-still",
            ".ytp-videowall-still",
            ".ytp-suggestion-link",
            ".ytp-suggestion-overlay",
            ".ytp-suggestion-panel",
            ".ytp-suggestions",
            ".ytp-suggestions-container",
            ".ytp-suggestion-set",
            ".ytp-suggestion-card-with-margin",
            ".ytp-related-title",
            ".ytp-scroll-min",
            ".ytp-related-scroll-container",
            ".ytp-pause-overlay",
            ".ytp-pause-overlay-container",
            ".ytp-pause-overlay-backdrop",
            ".ytp-expand-pause-overlay",
            ".ytp-cards-button",
            ".ytp-cards-teaser",
            ".ytp-show-cards-title",
            ".ytp-iv-video-content",
            ".iv-branding",
            ".ytp-timely-actions-overlay",
            ".ytp-timely-actions-content",
            ".ytp-timely-shelf-overlay",
            ".ytp-suggested-action",
            ".ytp-suggested-action-container",
            ".ytp-suggested-action-badge",
            ".ytp-paid-content-overlay",
            ".ytp-paid-content-overlay-link",
            ".ytp-large-play-button",
            ".ytp-cued-thumbnail-overlay",
            ".ytp-thumbnail-overlay",
            ".video-ads",
            ".ytp-ad-module",
            ".ytp-ad-overlay-container",
            ".ytp-ad-player-overlay",
            "[aria-label*=\"Xem trên YouTube\"]",
            "[aria-label*=\"Watch on YouTube\"]",
            "[aria-label*=\"Chia sẻ\"]",
            "[aria-label*=\"Share\"]",
            "[aria-label*=\"Xem sau\"]",
            "[aria-label*=\"Watch later\"]",
            "[aria-label*=\"Sao chép liên kết\"]",
            "[aria-label*=\"Copy link\"]",
            "[aria-label*=\"Video khác\"]",
            "[aria-label*=\"More videos\"]",
            ".html5-video-player a[href*=\"youtube.com\"]",
            ".html5-video-player a[href*=\"youtu.be\"]",
            ".html5-video-player a[href*=\"/channel/\"]",
            ".html5-video-player a[href*=\"ServiceLogin\"]",
            "#player-controls a[href*=\"youtube.com\"]:not(yt-player-interstitial-renderer a)",
            "#player-controls a[href*=\"youtu.be\"]:not(yt-player-interstitial-renderer a)",
            "#player-controls a[href*=\"/channel/\"]:not(yt-player-interstitial-renderer a)",
            "#player-controls a[href*=\"ServiceLogin\"]:not(yt-player-interstitial-renderer a)"
        ).joinToString(",")

        private val CLEAN_YOUTUBE_STAGE_CSS = """
            $CLEAN_YOUTUBE_HIDE_SELECTORS {
              display: none !important;
              visibility: hidden !important;
              opacity: 0 !important;
              width: 0 !important;
              height: 0 !important;
              pointer-events: none !important;
            }
            html, body, #player, .html5-video-player, .html5-video-container {
              background-color: #000000 !important;
              margin: 0 !important;
              padding: 0 !important;
              width: 100% !important;
              height: 100% !important;
              overflow: hidden !important;
            }
            video.html5-main-video {
              width: 100% !important;
              height: 100% !important;
              left: 0 !important;
              top: 0 !important;
              object-fit: contain !important;
              background-color: #000000 !important;
            }
        """.trimIndent()
    }
}
