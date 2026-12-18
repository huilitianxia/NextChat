package xyz.a20060426.workbench

import android.Manifest
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import java.io.File
import java.io.OutputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/** Write only to Downloads. A partial export is never published as a completed one. */
internal class DownloadStore(private val context: Context) {
    private val resolver = context.contentResolver

    fun needsDirectDownload(): Boolean {
        val connectivity = context.getSystemService(ConnectivityManager::class.java)
        val current = connectivity.activeNetwork ?: return false
        return connectivity.getNetworkCapabilities(current)
            ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) != true
    }

    fun fetch(url: String, name: String, type: String?, agent: String?, cookie: String?) {
        var target = URL(url)
        repeat(5) {
            check(CampusSite.isInternal(target.toString()))
            val connection = target.openConnection() as HttpsURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 15_000
                connection.readTimeout = 45_000
                if (!agent.isNullOrBlank()) connection.setRequestProperty("User-Agent", agent)
                // Do not forward a session to a different host or redirect path.
                if (it == 0 && !cookie.isNullOrBlank()) connection.setRequestProperty("Cookie", cookie)
                val code = connection.responseCode
                if (code in setOf(301, 302, 303, 307, 308)) {
                    target = URL(target, checkNotNull(connection.getHeaderField("Location")))
                    return@repeat
                }
                check(code == HttpsURLConnection.HTTP_OK)
                val mime = FileTypes.mime(name, type ?: connection.contentType)
                val file = open(name, mime)
                try {
                    val bytes = connection.inputStream.use { input -> input.copyTo(file.output, 64 * 1024) }
                    val size = connection.contentLengthLong
                    check(size < 0L || bytes == size)
                    val uri = file.finish()
                    runCatching { announce(name, mime, uri) }
                    return
                } catch (error: Exception) {
                    file.abort()
                    throw error
                }
            } finally {
                connection.disconnect()
            }
        }
        error("Too many redirects")
    }

    class Destination(
        val output: OutputStream,
        private val publish: () -> Uri?,
        private val discard: () -> Unit,
    ) {
        fun finish(): Uri? {
            output.close()
            return publish()
        }

        fun abort() {
            runCatching { output.close() }
            runCatching { discard() }
        }
    }

    fun open(name: String, type: String): Destination =
        if (Build.VERSION.SDK_INT >= 29) modern(name, type) else legacy(name, type)

    @RequiresApi(29)
    private fun modern(name: String, type: String): Destination {
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, type)
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = checkNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values))
        try {
            val output = checkNotNull(resolver.openOutputStream(uri, "w"))
            return Destination(output, {
                val complete = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                check(resolver.update(uri, complete, null, null) == 1)
                uri
            }, { resolver.delete(uri, null, null) })
        } catch (error: Exception) {
            resolver.delete(uri, null, null)
            throw error
        }
    }

    @Suppress("DEPRECATION")
    private fun legacy(name: String, type: String): Destination {
        val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
        check(dir.isDirectory || dir.mkdirs())
        val stem = name.substringBeforeLast('.')
        val ext = name.removePrefix(stem)
        val file = (0..999).asSequence()
            .map { File(dir, if (it == 0) name else "$stem ($it)$ext") }
            .first { it.createNewFile() }
        try {
            return Destination(file.outputStream(), {
                val downloads = context.getSystemService(DownloadManager::class.java)
                val id = downloads.addCompletedDownload(file.name, file.name, true, type, file.path, file.length(), false)
                downloads.getUriForDownloadedFile(id)
            }, { file.delete() })
        } catch (error: Exception) {
            file.delete()
            throw error
        }
    }

    fun announce(name: String, type: String, uri: Uri?) {
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val manager = context.getSystemService(NotificationManager::class.java)
        val channel = "campus-downloads"
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(NotificationChannel(channel,
                context.getString(R.string.download_channel), NotificationManager.IMPORTANCE_DEFAULT))
        }
        val open = if (uri == null) null else Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, type)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val target = if (open != null && open.resolveActivity(context.packageManager) != null) open
            else Intent(DownloadManager.ACTION_VIEW_DOWNLOADS)
        val id = uri?.hashCode() ?: name.hashCode()
        val tap = PendingIntent.getActivity(context, id, target, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notification = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_download)
            .setContentTitle(context.getString(R.string.download_done))
            .setContentText(name)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build()
        manager.notify(id, notification)
    }
}
