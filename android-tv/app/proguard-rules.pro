# Keep Cronet & cronet-okhttp transport classes
-keep class org.chromium.net.** { *; }
-keep class com.google.net.cronet.** { *; }
-keep class com.google.android.gms.cronet.** { *; }
-dontwarn org.chromium.net.**
-dontwarn com.google.net.cronet.**

# Keep Retrofit interfaces & Gson DTOs
-keepattributes Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-keepclassmembers,allowshrinking,allowobfuscation class * {
    @retrofit2.http.* <methods>;
}
-keep class com.htkaraoke.tv.network.** { *; }

# Keep OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**

# Keep WebView JavaScript bridge methods
-keepclassmembers class com.htkaraoke.tv.bridge.NativeNetworkBridge {
    @android.webkit.JavascriptInterface <methods>;
}
