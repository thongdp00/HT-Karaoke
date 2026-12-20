# HT Karaoke TV — Dự án Android TV Native (Cronet + OkHttp + Retrofit)

Dự án trong thư mục `android-tv/` đóng gói ứng dụng **HT Karaoke TV** thành **APK Android TV riêng**, tích hợp trực tiếp **`com.google.net.cronet:cronet-okhttp:0.1.2`** ở tầng Android native (Gradle / OkHttp / Retrofit).

## Kiến trúc mạng Native

- **`CronetNetworkStack.kt`**:
  - Khởi tạo `CronetEngine` bật **HTTP/2**, **HTTP/3 (QUIC)**, **Brotli**, **disk cache 32 MB** và gợi ý QUIC cho backend + `www.youtube.com` / `i.ytimg.com`.
  - Gắn **`CronetInterceptor.newBuilder(engine).build()`** làm application interceptor cuối cùng trong **`OkHttpClient`** (phục vụ proxy `/api/*` từ WebView và JS Bridge).
  - Gắn **`CronetCallFactory.newBuilder(engine).build()`** trực tiếp vào **`Retrofit 3`** cho các API `KaraokeApiService` (`/api/health`, `/api/youtube/catalog`, `/api/youtube/search`, `/api/rooms/{code}/status`).
  - Tự động **fallback về `OkHttpClient` chuẩn** nếu gặp firmware TV Box cũ lỗi thư viện Cronet.
  - Kết nối thời gian thực `/ws` (WebSocket) được giữ nguyên trên nhân WebView do Cronet transport không hỗ trợ WebSocket.
- **2 bản APK (Product Flavors)**:
  - **`gms`** (`com.google.android.gms:play-services-cronet:18.1.1`): Dung lượng nhẹ, tối ưu cho Google TV / Android TV có Google Play Services.
  - **`bundled`** (`org.chromium.net:cronet-bundled:500.1.0`): Nhúng sẵn nhân Cronet trong APK, chạy tốt cả trên Android TV Box AOSP không cài Google Play Services.
- **`MainActivity.kt`**:
  - Chế độ toàn màn hình Leanback (`LEANBACK_LAUNCHER`), giữ sáng màn hình (`FLAG_KEEP_SCREEN_ON`).
  - Lưu bền vững `localStorage` (`htkaraoke_device_id`, mã phòng cố định TV).
  - Hỗ trợ phím media remote TV (`Play/Pause`, `Next`, `Rewind`, `Fast Forward`), tự kết nối lại khi Wi-Fi hồi phục, và xác nhận nhấn Back 2 lần để tránh thoát nhầm khi đang hát.
  - Cầu nối bảo mật `window.HTKaraokeNative` (chỉ cho phép đường dẫn tương đối `/api/*`).

## Cách xuất file APK

> **Lưu ý**: Môi trường container AI Studio hiện không có JDK / Gradle / Android SDK, nên bạn hãy xuất file `.apk` bằng **1 trong 2 cách** dưới đây:

### Cách 1: Tự động qua GitHub Actions (không cần cài Android Studio)
1. Đẩy mã nguồn dự án lên GitHub.
2. Vào tab **Actions** → chọn workflow **Build Android TV APK (Cronet + OkHttp)** → nhấn **Run workflow**.
3. (Tùy chọn) Nhập `app_base_url` nếu bạn chạy backend ở tên miền riêng.
4. Sau khi build xong (~3–5 phút), tải xuống 2 file APK trong mục **Artifacts**:
   - `HTKaraokeTV-gms-debug-apk`
   - `HTKaraokeTV-bundled-debug-apk`

### Cách 2: Mở bằng Android Studio
1. Mở thư mục `android-tv/` trong Android Studio (JDK 17, Android SDK 35).
2. Chỉnh `APP_BASE_URL` trong `android-tv/gradle.properties` nếu muốn đổi sang domain riêng của bạn.
3. Chọn **Build Variants**: `gmsRelease` (hoặc `bundledRelease` cho TV Box không có Google Play).
4. Vào **Build → Build Bundle(s) / APK(s) → Build APK(s)** (hoặc chạy CLI):
   ```bash
   gradle assembleGmsDebug assembleBundledDebug -PAPP_BASE_URL=https://ten-mien-cua-ban.com
   ```
5. Cài APK lên Android TV / Box qua USB hoặc `adb install -r app-bundled-debug.apk`.
