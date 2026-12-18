package xyz.a20060426.workbench

import android.Manifest
import android.app.DownloadManager
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.util.concurrent.Executors

internal class CampusDownloads(
    private val activity: ComponentActivity,
    private val web: WebView,
    private val toast: (Int) -> Unit,
) {
    private val store = DownloadStore(activity.applicationContext)
    private val io = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private val script = activity.assets.open("campus-downloads.js").bufferedReader().use { it.readText() }
    private var direct = false
    private var early = false
    private var port: WebMessagePort? = null
    private var waiting: ((Boolean) -> Unit)? = null
    private var askedNotifications = false
    private var epoch = 0
    private var closed = false
    private var transfer: Export? = null

    private val permission = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        val resume = waiting
        waiting = null
        // Denying notifications must never prevent a file from being saved.
        val writable = Build.VERSION.SDK_INT >= 29 || it
        if (!writable) toast(R.string.storage_denied)
        resume?.invoke(writable)
    }

    private fun whenWritable(action: (Boolean) -> Unit) {
        val permissionName = when {
            Build.VERSION.SDK_INT <= 28 -> Manifest.permission.WRITE_EXTERNAL_STORAGE
            Build.VERSION.SDK_INT >= 33 && !askedNotifications -> Manifest.permission.POST_NOTIFICATIONS
            else -> null
        }
        if (permissionName == null || activity.checkSelfPermission(permissionName) == PackageManager.PERMISSION_GRANTED) {
            action(true)
            return
        }
        if (waiting != null) {
            toast(R.string.download_busy)
            action(false)
            return
        }
        if (Build.VERSION.SDK_INT >= 33) askedNotifications = true
        val page = epoch
        waiting = { allowed -> if (!closed && epoch == page) action(allowed) }
        permission.launch(permissionName)
    }

    fun attach() {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            direct = true
            WebViewCompat.addWebMessageListener(web, "CampusFileSink", CampusSite.bridgeOrigins) {
                _, message, origin, mainFrame, reply ->
                if (mainFrame && CampusSite.trusted(origin.toString()) && message.type == WebMessageCompat.TYPE_STRING) {
                    receive(message.data.orEmpty()) { reply.postMessage(it) }
                }
            }
        }
        if (direct && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, script, CampusSite.bridgeOrigins)
            early = true
        }
        web.setDownloadListener { url, userAgent, disposition, mime, _ ->
            if (!CampusSite.trusted(web.url) || url == null) return@setDownloadListener
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                val name = URLUtil.guessFileName("", disposition, mime)
                val js = "window.CampusSaveURL && window.CampusSaveURL(" +
                    JSONObject.quote(url) + "," + JSONObject.quote(name) + ")"
                web.evaluateJavascript(js, null)
            } else {
                val encoded = Regex("""filename\*\s*=\s*UTF-8''([^;]+)""", RegexOption.IGNORE_CASE)
                    .find(disposition.orEmpty())?.groupValues?.get(1)
                val name = encoded?.let { Uri.decode(it) } ?: URLUtil.guessFileName(url, disposition, mime)
                download(url, name, mime, userAgent) {}
            }
        }
    }

    fun pageReady() {
        if (closed || early || !CampusSite.trusted(web.url)) return
        if (direct) {
            web.evaluateJavascript(script, null)
            return
        }
        // System WebViews predating WEB_MESSAGE_LISTENER still support a channel
        // bound to an explicit HTTPS target (API 23+). No global JS interface.
        if (port != null) return
        val origin = CampusSite.bridgeOrigins.firstOrNull { web.url?.substringBefore('#')?.substringBefore('?')?.trimEnd('/') == it ||
            web.url?.startsWith("$it/") == true } ?: return
        val pair = web.createWebMessageChannel()
        port = pair[0]
        pair[0].setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
            override fun onMessage(sender: WebMessagePort, message: WebMessage) {
                if (sender == port) receive(message.data.orEmpty()) { sender.postMessage(WebMessage(it)) }
            }
        })
        web.evaluateJavascript(script) {
            if (pair[0] == port) web.postWebMessage(WebMessage("campus-file-port", arrayOf(pair[1])), Uri.parse(origin))
        }
    }

    private fun download(url: String, name: String, type: String?, agent: String?, done: (Boolean) -> Unit) {
        if (!CampusSite.isInternal(url)) {
            done(false)
            return
        }
        val safeName = FileTypes.safeName(name.ifBlank { URLUtil.guessFileName(url, null, type) }, type)
        val cookie = if (CampusSite.trusted(url)) CookieManager.getInstance().getCookie(url) else null
        whenWritable { ok ->
            if (!ok) {
                done(false)
                return@whenWritable
            }
            val manager = activity.getSystemService(DownloadManager::class.java)
            io.execute {
                // DownloadManager can wait indefinitely for Android's connectivity
                // probe, even when the campus origin itself is fully reachable.
                if (!cookie.isNullOrBlank() || store.needsDirectDownload()) {
                    handler.post { if (!closed) toast(R.string.downloading) }
                    val saved = runCatching {
                        store.fetch(url, safeName, type, agent, cookie)
                    }.isSuccess
                    handler.post {
                        if (!closed) {
                            toast(if (saved) R.string.download_done else R.string.download_failed)
                            done(saved)
                        }
                    }
                    return@execute
                }
                val queued = runCatching {
                    val request = DownloadManager.Request(Uri.parse(url))
                        .setTitle(safeName)
                        .setMimeType(FileTypes.mime(safeName, type))
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName)
                    if (!cookie.isNullOrBlank()) request.addRequestHeader("Cookie", cookie)
                    if (!agent.isNullOrBlank()) request.addRequestHeader("User-Agent", agent)
                    manager.enqueue(request) > 0
                }.getOrDefault(false)
                handler.post {
                    if (!closed) {
                        toast(if (queued) R.string.downloading else R.string.download_failed)
                        done(queued)
                    }
                }
            }
        }
    }

    // One outstanding chunk per export. The next read is acknowledged only
    // after the previous bytes were written, keeping both heaps bounded.
    private class Export(val id: String, val name: String, val type: String, val size: Long) {
        var destination: DownloadStore.Destination? = null
        var written = 0L
        var sequence = 0
        var busy = false
    }

    private val expiry = Runnable { cancelExport() }
    private fun receive(raw: String, send: (String) -> Unit) {
        if (closed || raw.length > 150_000 || !CampusSite.trusted(web.url)) return
        val data = runCatching { JSONObject(raw) }.getOrNull() ?: return
        val id = data.optString("id")
        if (!id.matches(Regex("[a-zA-Z0-9_-]{1,64}"))) return
        val page = epoch
        fun ack(ok: Boolean) {
            if (!closed && page == epoch) runCatching {
                send(JSONObject().put("id", id).put("ok", ok).toString())
            }
        }
        when (data.optString("action")) {
            "url" -> download(data.optString("url"), data.optString("name"),
                null, web.settings.userAgentString, ::ack)
            "begin" -> {
                val length = data.optLong("size", -1)
                if (transfer != null || length !in 0..MAX_SIZE) {
                    toast(if (transfer != null) R.string.download_busy else R.string.download_failed)
                    ack(false)
                    return
                }
                val name = FileTypes.safeName(data.optString("name"), data.optString("type"))
                val file = Export(id, name, FileTypes.mime(name, data.optString("type")), length)
                transfer = file
                whenWritable { ok ->
                    if (file !== transfer) return@whenWritable
                    if (!ok) {
                        cancelExport()
                        ack(false)
                    } else write(file, false, ::ack) {
                        file.destination = store.open(file.name, file.type)
                    }
                }
            }
            "chunk", "end", "abort" -> {
                val file = transfer
                if (file == null || id != file.id || file.busy) {
                    ack(false)
                    return
                }
                val action = data.getString("action")
                if (action == "abort") {
                    cancelExport()
                    ack(true)
                    return
                }
                write(file, action == "end", ::ack) {
                    val destination = checkNotNull(file.destination)
                    check(data.getInt("seq") == file.sequence)
                    if (action == "end") {
                        check(file.written == file.size)
                        val uri = destination.finish()
                        file.destination = null
                        runCatching { store.announce(file.name, file.type, uri) }
                    } else {
                        val bytes = android.util.Base64.decode(data.getString("data"), android.util.Base64.NO_WRAP)
                        check(bytes.isNotEmpty() && file.written + bytes.size <= file.size)
                        destination.output.write(bytes)
                        file.written += bytes.size
                        file.sequence++
                    }
                }
            }
            else -> ack(false)
        }
    }

    private fun write(file: Export, last: Boolean, ack: (Boolean) -> Unit, operation: () -> Unit) {
        handler.removeCallbacks(expiry)
        file.busy = true
        io.execute {
            val ok = runCatching(operation).isSuccess
            handler.post {
                if (file === transfer && !closed) {
                    file.busy = false
                    when {
                        !ok -> { cancelExport(); toast(R.string.download_failed) }
                        last -> { transfer = null; toast(R.string.download_done) }
                        else -> handler.postDelayed(expiry, 90_000L)
                    }
                    ack(ok)
                }
            }
        }
    }

    private fun cancelExport() {
        handler.removeCallbacks(expiry)
        val file = transfer ?: return
        transfer = null
        io.execute { file.destination?.abort() }
    }

    fun pageChanged() {
        epoch++
        cancelExport()
        port?.close()
        port = null
    }

    fun close() {
        closed = true
        pageChanged()
        io.shutdown()
    }

    private companion object {
        const val MAX_SIZE = 512L * 1024 * 1024
    }
}
