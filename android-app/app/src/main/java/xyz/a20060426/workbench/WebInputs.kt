package xyz.a20060426.workbench

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.MediaStore
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient.FileChooserParams
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import java.io.File

/** Each browser callback belongs to the page that opened it. */
internal class WebInputs(
    private val activity: ComponentActivity,
    private val trustedPage: () -> Boolean,
    private val toast: (Int) -> Unit,
) {
    private var chooser: ValueCallback<Array<Uri>>? = null
    private var microphone: PermissionRequest? = null
    private var capture: File? = null
    private var captureUri: Uri? = null
    private var selecting = false
    private var askingAudio = false
    private var multiple = false

    private val audio = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        askingAudio = false
        val live = microphone ?: return@registerForActivityResult
        microphone = null
        if (granted && trustedPage() && CampusSite.trusted(live.origin.toString())) {
            live.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        } else {
            live.deny()
            if (!granted) toast(R.string.allow_audio)
        }
    }

    fun request(request: PermissionRequest) {
        if (!CampusSite.trusted(request.origin.toString()) || !trustedPage() ||
            PermissionRequest.RESOURCE_AUDIO_CAPTURE !in request.resources || askingAudio) {
            request.deny()
            return
        }
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        } else {
            microphone = request
            askingAudio = true
            audio.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    fun cancel(request: PermissionRequest) {
        if (microphone === request) microphone = null
    }

    private val pick = activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        selecting = false
        val callback = chooser
        chooser = null
        val chosen = runCatching {
            if (callback == null || result.resultCode != Activity.RESULT_OK || !trustedPage()) emptyList()
            else if ((capture?.length() ?: 0L) > 0L) listOfNotNull(captureUri)
            else documentUris(result.data)
        }.getOrDefault(emptyList())
        clearCamera(keep = captureUri?.let { it in chosen } == true)
        callback?.onReceiveValue(chosen.takeIf { it.isNotEmpty() }?.toTypedArray())
    }

    private fun documentUris(data: Intent?): List<Uri> {
        val values = buildList {
            val items = data?.clipData
            if (items != null) {
                for (i in 0 until items.itemCount) items.getItemAt(i).uri?.let { add(it) }
            }
            data?.data?.let { add(it) }
        }
        return values.distinct().filter {
            // Never treat an arbitrary file:// URI or our own provider as a picked document.
            it.scheme == "content" && !it.authority.isNullOrEmpty() &&
                it.authority != activity.packageName + ".files" &&
                activity.checkUriPermission(it, android.os.Process.myPid(), android.os.Process.myUid(),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION) == PackageManager.PERMISSION_GRANTED
        }.let { if (multiple) it else it.take(1) }
    }

    private fun cameraIntent(): Intent? {
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        if (intent.resolveActivity(activity.packageManager) == null) return null
        // Only the system camera gets a temporary URI. No broad camera or gallery permission.
        val folder = File(activity.cacheDir, "camera").apply { mkdirs() }
        // Successful captures must outlive the picker callback while the page
        // is reading them. Reclaim only our own old, temporary camera files.
        val cutoff = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
        folder.listFiles()?.filter { it.name.startsWith("question-") &&
            it.extension == "jpg" && it.lastModified() < cutoff }?.forEach { it.delete() }
        val file = File.createTempFile("question-", ".jpg", folder)
        capture = file
        val uri = FileProvider.getUriForFile(activity, activity.packageName + ".files", file)
        captureUri = uri
        return intent.apply {
            putExtra(MediaStore.EXTRA_OUTPUT, uri)
            clipData = ClipData.newRawUri("photo", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        }
    }

    fun choose(callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
        if (!trustedPage() || selecting) {
            callback.onReceiveValue(null)
            return true
        }
        val filters = FileTypes.filter(params.acceptTypes.orEmpty().toList())
        multiple = params.mode == FileChooserParams.MODE_OPEN_MULTIPLE
        val documents = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = filters.singleOrNull() ?: "*/*"
            if (filters.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, filters.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val camera = if (FileTypes.imageAllowed(filters)) runCatching { cameraIntent() }.getOrNull() else null
        val action = when {
            camera != null && params.isCaptureEnabled -> camera
            camera == null -> documents
            else -> Intent.createChooser(documents, activity.getString(R.string.select_source)).apply {
                putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera))
            }
        }
        chooser = callback
        selecting = true
        try {
            pick.launch(action)
        } catch (_: RuntimeException) {
            selecting = false
            chooser = null
            clearCamera(false)
            callback.onReceiveValue(null)
            toast(R.string.no_file_app)
        }
        return true
    }

    private fun clearCamera(keep: Boolean) {
        captureUri?.let {
            activity.revokeUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        }
        if (!keep) capture?.delete()
        capture = null
        captureUri = null
    }

    fun pageChanged() {
        microphone?.deny()
        microphone = null
        chooser?.onReceiveValue(null)
        chooser = null
        if (!selecting) clearCamera(false)
    }

    fun close() {
        pageChanged()
        clearCamera(false)
    }
}
