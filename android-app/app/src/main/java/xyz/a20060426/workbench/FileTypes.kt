package xyz.a20060426.workbench

import java.util.Locale

internal object FileTypes {
    private val formats = mapOf(
        "png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg",
        "webp" to "image/webp", "heic" to "image/heic", "svg" to "image/svg+xml",
        "pdf" to "application/pdf", "zip" to "application/zip",
        "pptx" to "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "xlsx" to "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "docx" to "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "doc" to "application/msword", "ppt" to "application/vnd.ms-powerpoint",
        "xls" to "application/vnd.ms-excel", "csv" to "text/csv", "txt" to "text/plain",
        "json" to "application/json", "md" to "text/markdown", "html" to "text/html",
        "mp3" to "audio/mpeg", "wav" to "audio/wav", "m4a" to "audio/mp4",
        "mp4" to "video/mp4", "webm" to "video/webm",
    )
    private val mimePattern = Regex("[a-z0-9.+-]+/[a-z0-9.+*-]+")
    private val unsafe = Regex("""[\p{Cc}\p{Cf}<>:"/\\|?*]""")

    fun filter(accept: List<String>): List<String> {
        val items = accept.flatMap { it.split(',') }
            .map { it.trim().lowercase(Locale.ROOT) }.filter { it.isNotEmpty() }
        // Missing MIME mappings (3dm, Verilog, etc.) must not hide files.
        if (items.isEmpty() || items.any { it == "*/*" }) return listOf("*/*")
        return items.map {
            if (it.startsWith('.')) formats[it.substring(1)] ?: return listOf("*/*")
            else if (mimePattern.matches(it)) it else return listOf("*/*")
        }.distinct()
    }

    fun imageAllowed(filters: List<String>) =
        filters.any { it == "*/*" || it == "image/*" || it == "image/jpeg" || it == "image/jpg" }

    fun mime(name: String, offered: String?): String {
        val type = offered?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT).orEmpty()
        return formats[name.substringAfterLast('.', "").lowercase(Locale.ROOT)]
            ?: type.takeIf { mimePattern.matches(it) && '*' !in it } ?: "application/octet-stream"
    }

    fun safeName(raw: String, type: String?): String {
        val clean = raw.take(512).replace(unsafe, "_").trim(' ', '.').ifBlank { "校园工作台" }
        val ext = clean.substringAfterLast('.', "").takeIf { it.matches(Regex("[a-zA-Z0-9]{1,12}")) }
        val suffix = ext ?: formats.entries.firstOrNull { it.value == type }?.key
        val stem = if (ext != null) clean.dropLast(ext.length + 1) else clean
        // Leave space for UTF-8, the suffix and the system's collision number.
        val short = stem.take(60).trimEnd { it.isHighSurrogate() || it == ' ' || it == '.' }
        return short.ifBlank { "校园工作台" } + (suffix?.let { ".$it" } ?: "")
    }
}
