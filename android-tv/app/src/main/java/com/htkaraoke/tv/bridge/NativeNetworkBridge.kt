package com.htkaraoke.tv.bridge

import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.htkaraoke.tv.BuildConfig
import com.htkaraoke.tv.network.CronetNetworkStack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import okhttp3.Request
import org.json.JSONObject

/**
 * Exposes safe, same-origin Cronet/OkHttp/Retrofit diagnostics and API fetching to the TV WebView
 * via `window.HTKaraokeNative`. Only allows relative `/api/` paths to prevent SSRF.
 */
class NativeNetworkBridge(
    private val webView: WebView
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @JavascriptInterface
    fun getNetworkStackInfo(): String {
        return CronetNetworkStack.getStatusJson()
    }

    @JavascriptInterface
    fun checkHealth(callbackId: String) {
        scope.launch {
            val safeId = JSONObject.quote(callbackId)
            try {
                val res = CronetNetworkStack.api.getHealth()
                val payload = JSONObject()
                    .put("ok", res.ok)
                    .put("rooms", res.rooms)
                    .put("engine", if (CronetNetworkStack.isCronetActive) "cronet-http3" else "okhttp-fallback")
                dispatchCallback(safeId, payload.toString(), null)
            } catch (t: Throwable) {
                dispatchCallback(safeId, "null", JSONObject.quote(t.message ?: "Network error"))
            }
        }
    }

    @JavascriptInterface
    fun fetchApiJson(relativePath: String, callbackId: String) {
        val safeId = JSONObject.quote(callbackId)
        val trimmed = relativePath.trim()
        if (!trimmed.startsWith("/api/") || trimmed.contains("://") || trimmed.contains("..")) {
            dispatchCallback(safeId, "null", JSONObject.quote("Invalid API path"))
            return
        }

        scope.launch {
            try {
                val url = BuildConfig.APP_BASE_URL.trimEnd('/') + trimmed
                val request = Request.Builder()
                    .url(url)
                    .get()
                    .header("Accept", "application/json")
                    .build()

                CronetNetworkStack.okHttpClient.newCall(request).execute().use { response ->
                    val bodyText = response.body.string()
                    if (!response.isSuccessful) {
                        dispatchCallback(safeId, "null", JSONObject.quote("HTTP ${response.code}"))
                        return@launch
                    }
                    dispatchCallback(safeId, JSONObject.quote(bodyText), "null")
                }
            } catch (t: Throwable) {
                dispatchCallback(safeId, "null", JSONObject.quote(t.message ?: "Request failed"))
            }
        }
    }

    private fun dispatchCallback(quotedId: String, resultJs: String, errorJs: String?) {
        val errExpr = errorJs ?: "null"
        webView.post {
            webView.evaluateJavascript(
                "window.__htNativeCallback && window.__htNativeCallback($quotedId, $resultJs, $errExpr);",
                null
            )
        }
    }
}
