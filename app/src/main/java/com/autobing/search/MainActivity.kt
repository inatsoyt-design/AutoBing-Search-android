package com.autobing.search

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.abs

/**
 * Bing chiếm toàn màn hình; bảng điều khiển (assets/panel.html) là lớp nổi phía trên:
 *  - "bubble": viên thuốc nhỏ, kéo thả được
 *  - "open"  : bảng đầy đủ ở giữa màn hình
 * Toàn bộ logic nằm trong panel.js.
 */
class MainActivity : Activity() {

    private lateinit var root: FrameLayout
    private lateinit var panel: WebView
    private lateinit var bing: WebView

    companion object {
        // File thông tin phiên bản (đặt trong repo public chứa bản phát hành)
        const val UPDATE_URL = "https://raw.githubusercontent.com/inatsoyt-design/AutoBing-Search-android/main/version.json"
        // Chỉ chấp nhận tải APK từ tài khoản GitHub này
        const val ALLOWED_PREFIX = "https://github.com/inatsoyt-design/"
    }

    private var mode = "open"
    private var bubW = 150.0     // kích thước viên thuốc (dp), do panel.js gửi sang
    private var bubH = 44.0
    private var openH = 600.0    // chiều cao bảng đầy đủ (dp)
    private var posX = -1        // vị trí viên thuốc (px); -1 = chưa đặt
    private var posY = -1

    private var slop = 0
    private var downX = 0f
    private var downY = 0f
    private var startX = 0
    private var startY = 0
    private var dragging = false

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        root = FrameLayout(this)
        root.setBackgroundColor(Color.parseColor("#0B1020"))
        bing = WebView(this)
        panel = WebView(this)
        panel.setBackgroundColor(Color.TRANSPARENT)

        root.addView(bing, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addView(panel, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)
        slop = ViewConfiguration.get(this).scaledTouchSlop
        root.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> applyLayout() }
        applyLayout()

        // --- Bảng điều khiển ---
        panel.settings.javaScriptEnabled = true
        panel.settings.domStorageEnabled = true
        panel.addJavascriptInterface(Bridge(), "Bridge")
        panel.loadUrl("file:///android_asset/panel.html")

        // Kéo thả viên thuốc (chỉ khi đang ở chế độ bubble)
        panel.setOnTouchListener { v, ev ->
            var consumed = false
            if (mode == "bubble") {
                when (ev.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        downX = ev.rawX
                        downY = ev.rawY
                        startX = posX
                        startY = posY
                        dragging = false
                    }
                    MotionEvent.ACTION_MOVE -> {
                        val dx = ev.rawX - downX
                        val dy = ev.rawY - downY
                        if (!dragging && (abs(dx) > slop || abs(dy) > slop)) {
                            dragging = true
                            val c = MotionEvent.obtain(ev)
                            c.action = MotionEvent.ACTION_CANCEL
                            v.onTouchEvent(c)
                            c.recycle()
                        }
                        if (dragging) {
                            posX = startX + dx.toInt()
                            posY = startY + dy.toInt()
                            applyLayout()
                            consumed = true
                        }
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        consumed = dragging
                        dragging = false
                    }
                }
            }
            consumed
        }

        // --- Trình duyệt Bing (không gắn cầu nối JS để an toàn) ---
        bing.settings.javaScriptEnabled = true
        bing.settings.domStorageEnabled = true
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(bing, true)
        bing.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                // chỉ mở http/https trong app, bỏ qua các liên kết mở app khác
                return !(url.startsWith("http://") || url.startsWith("https://"))
            }

            override fun onPageFinished(view: WebView, url: String) {
                CookieManager.getInstance().flush()
                panel.evaluateJavascript(
                    "window.__onPage&&window.__onPage(" + JSONObject.quote(url) + ")", null
                )
            }
        }
        bing.loadUrl("https://www.bing.com/")
    }

    /** Đặt kích thước/vị trí lớp nổi theo chế độ hiện tại. */
    private fun applyLayout() {
        val d = resources.displayMetrics.density
        val sw = if (root.width > 0) root.width else resources.displayMetrics.widthPixels
        val sh = if (root.height > 0) root.height else resources.displayMetrics.heightPixels
        val lp = panel.layoutParams as FrameLayout.LayoutParams
        lp.gravity = Gravity.TOP or Gravity.START
        if (mode == "open") {
            val w = sw - (16 * d).toInt()
            val h = minOf((openH * d).toInt(), (sh * 0.88f).toInt())
            lp.width = w
            lp.height = h
            lp.leftMargin = (sw - w) / 2
            lp.topMargin = (sh - h) / 2
        } else {
            val w = (bubW * d).toInt()
            val h = (bubH * d).toInt()
            if (posX < 0) {
                posX = sw - w - (10 * d).toInt()
                posY = (90 * d).toInt()
            }
            posX = posX.coerceIn(0, maxOf(0, sw - w))
            posY = posY.coerceIn(0, maxOf(0, sh - h))
            lp.width = w
            lp.height = h
            lp.leftMargin = posX
            lp.topMargin = posY
        }
        panel.layoutParams = lp
    }

    // --- Lưu / nạp phiên đăng nhập (cookie) của từng tài khoản Microsoft ---
    private val cookieHosts = listOf(
        "https://www.bing.com", "https://bing.com", "https://rewards.bing.com",
        "https://login.live.com", "https://account.live.com", "https://www.live.com", "https://live.com",
        "https://account.microsoft.com", "https://login.microsoftonline.com", "https://login.microsoft.com",
        "https://www.microsoft.com", "https://microsoft.com"
    )

    private fun prefs() = getSharedPreferences("profiles", MODE_PRIVATE)

    private fun notifyPanel(kind: String, slot: Int, ok: Boolean) {
        panel.evaluateJavascript(
            "window.__onProfile&&window.__onProfile(" + JSONObject.quote(kind) + ",$slot,$ok)", null
        )
    }

    private fun updateMsg(kind: String, msg: String) {
        runOnUiThread {
            panel.evaluateJavascript(
                "window.__onUpdateMsg&&window.__onUpdateMsg(" + JSONObject.quote(kind) + "," + JSONObject.quote(msg) + ")", null
            )
        }
    }

    inner class Bridge {
        @JavascriptInterface
        fun load(url: String) {
            runOnUiThread { bing.loadUrl(url) }
        }

        /** Chạy JS trong trang Bing; kết quả (chuỗi JSON) gửi ngược về panel qua __onEval. */
        @JavascriptInterface
        fun run(id: Int, js: String) {
            runOnUiThread {
                bing.evaluateJavascript(js) { result ->
                    val quoted = JSONObject.quote(result ?: "null")
                    panel.evaluateJavascript("window.__onEval&&window.__onEval($id,$quoted)", null)
                }
            }
        }

        /** m = "bubble" (w,h = kích thước viên thuốc) hoặc "open" (h = chiều cao bảng). Đơn vị dp. */
        @JavascriptInterface
        fun setLayout(m: String, w: Double, h: Double) {
            runOnUiThread {
                mode = if (m == "bubble") "bubble" else "open"
                if (mode == "bubble") {
                    if (w > 20) bubW = w
                    if (h > 20) bubH = h
                } else if (h > 200) {
                    openH = h
                }
                applyLayout()
            }
        }

        /** {"1":true,"2":false,"3":false}: ô nào đã lưu phiên đăng nhập. */
        @JavascriptInterface
        fun listProfiles(): String {
            val o = JSONObject()
            for (i in 1..3) o.put(i.toString(), prefs().contains("p$i"))
            return o.toString()
        }

        /** Lưu cookie hiện tại của Bing/Microsoft vào ô `slot`. */
        @JavascriptInterface
        fun saveProfile(slot: Int) {
            runOnUiThread {
                val cm = CookieManager.getInstance()
                cm.flush()
                val o = JSONObject()
                for (h in cookieHosts) {
                    val c = cm.getCookie(h)
                    if (!c.isNullOrEmpty()) o.put(h, c)
                }
                prefs().edit().putString("p$slot", o.toString()).apply()
                // cookie _U là dấu hiệu Bing đã đăng nhập
                notifyPanel("saved", slot, o.optString("https://www.bing.com").contains("_U="))
            }
        }

        /** Xoá cookie hiện tại, nạp cookie đã lưu của ô `slot`, tải lại bing.com. */
        @JavascriptInterface
        fun loadProfile(slot: Int) {
            runOnUiThread {
                val raw = prefs().getString("p$slot", null)
                if (raw == null) {
                    notifyPanel("loaded", slot, false)
                } else {
                    val cm = CookieManager.getInstance()
                    cm.removeAllCookies { _ ->
                        val o = JSONObject(raw)
                        val keys = o.keys()
                        while (keys.hasNext()) {
                            val h = keys.next()
                            for (pair in o.getString(h).split(";")) {
                                val p = pair.trim()
                                if (p.isNotEmpty()) cm.setCookie(h, "$p; Path=/; Max-Age=2592000")
                            }
                        }
                        cm.flush()
                        bing.loadUrl("https://www.bing.com/")
                        notifyPanel("loaded", slot, true)
                    }
                }
            }
        }

        @JavascriptInterface
        fun deleteProfile(slot: Int) {
            runOnUiThread {
                prefs().edit().remove("p$slot").apply()
                notifyPanel("deleted", slot, true)
            }
        }

        /** Đăng xuất toàn bộ (xoá cookie) để đăng nhập tài khoản mới. */
        @JavascriptInterface
        fun clearSession() {
            runOnUiThread {
                val cm = CookieManager.getInstance()
                cm.removeAllCookies { _ ->
                    cm.flush()
                    bing.loadUrl("https://www.bing.com/")
                    notifyPanel("cleared", 0, true)
                }
            }
        }

        /** Kho lưu cài đặt bền vững (SharedPreferences) - không mất khi cập nhật app. */
        @JavascriptInterface
        fun getStore(k: String): String =
            getSharedPreferences("store", MODE_PRIVATE).getString(k, "") ?: ""

        @JavascriptInterface
        fun setStore(k: String, v: String) {
            getSharedPreferences("store", MODE_PRIVATE).edit().putString(k, v).commit()
        }

        /** Phiên bản đang cài: {"code":2,"name":"1.1"}. */
        @JavascriptInterface
        fun appVersion(): String {
            val pi = packageManager.getPackageInfo(packageName, 0)
            @Suppress("DEPRECATION")
            val code = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
            return JSONObject().put("code", code).put("name", pi.versionName ?: "").toString()
        }

        /** Tải version.json; trả kết quả về panel qua __onUpdate. */
        @JavascriptInterface
        fun checkUpdate() {
            Thread {
                val out = JSONObject()
                try {
                    val c = URL(UPDATE_URL).openConnection() as HttpURLConnection
                    c.connectTimeout = 10000
                    c.readTimeout = 10000
                    val j = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
                    val cur = JSONObject(appVersion()).getLong("code")
                    out.put("newer", j.optLong("versionCode") > cur)
                    out.put("name", j.optString("versionName"))
                    out.put("note", j.optString("note"))
                    out.put("tags", j.optString("tags"))
                    out.put("url", j.optString("url"))
                } catch (e: Exception) {
                    out.put("error", e.javaClass.simpleName)
                }
                val q = JSONObject.quote(out.toString())
                runOnUiThread { panel.evaluateJavascript("window.__onUpdate&&window.__onUpdate($q)", null) }
            }.start()
        }

        /** Tải APK mới (chỉ từ ALLOWED_PREFIX) rồi mở màn hình cài đặt của Android. */
        @JavascriptInterface
        fun installUpdate(url: String) {
            if (!url.startsWith(ALLOWED_PREFIX)) {
                updateMsg("error", "Link cập nhật không hợp lệ")
                return
            }
            if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
                runOnUiThread {
                    startActivity(
                        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
                    )
                }
                updateMsg("perm", "Hãy bật \"Cho phép từ nguồn này\" rồi quay lại bấm Cập nhật lần nữa")
                return
            }
            Thread {
                try {
                    val dir = File(cacheDir, "updates").apply { mkdirs() }
                    val f = File(dir, "update.apk")
                    val c = URL(url).openConnection() as HttpURLConnection
                    c.connectTimeout = 15000
                    c.readTimeout = 30000
                    val total = c.contentLengthLong
                    var done = 0L
                    c.inputStream.use { ins ->
                        f.outputStream().use { outs ->
                            val buf = ByteArray(65536)
                            var last = -1
                            while (true) {
                                val n = ins.read(buf)
                                if (n < 0) break
                                outs.write(buf, 0, n)
                                done += n
                                if (total > 0) {
                                    val p = (done * 100 / total).toInt()
                                    if (p != last) { last = p; updateMsg("progress", p.toString()) }
                                }
                            }
                        }
                    }
                    if (f.length() < 100_000) throw RuntimeException("File tải về không hợp lệ")
                    runOnUiThread {
                        val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", f)
                        startActivity(
                            Intent(Intent.ACTION_VIEW)
                                .setDataAndType(uri, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        )
                    }
                    updateMsg("ready", "")
                } catch (e: Exception) {
                    updateMsg("error", e.message ?: e.javaClass.simpleName)
                }
            }.start()
        }

        @JavascriptInterface
        fun keepAwake(on: Boolean) {
            runOnUiThread {
                if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (mode == "open") {
            // đang mở bảng -> thu thành viên thuốc
            panel.evaluateJavascript("window.__collapse&&window.__collapse()", null)
        } else if (bing.canGoBack()) {
            bing.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        panel.destroy()
        bing.destroy()
        super.onDestroy()
    }
}
