package xyz.a20060426.workbench

import java.net.URI
import java.util.Locale

internal object CampusSite {
    const val START = "https://www.20060426.xyz"
    private const val DOMAIN = "20060426.xyz"
    val bridgeOrigins = setOf(START, "https://$DOMAIN")

    private fun httpsHost(url: String): String? {
        val uri = runCatching { URI(url) }.getOrNull() ?: return null
        if (!uri.scheme.equals("https", ignoreCase = true) || uri.rawUserInfo != null ||
            uri.port !in setOf(-1, 443)) return null
        return uri.host?.lowercase(Locale.ROOT)
    }

    fun isInternal(url: String): Boolean {
        val host = httpsHost(url) ?: return false
        return host == DOMAIN || host.endsWith(".$DOMAIN")
    }

    // A sibling subdomain may be hosted by another service. Only the workbench
    // and its HTTPS apex redirect receive native file and audio capabilities.
    fun trusted(url: String?): Boolean {
        val host = url?.let(::httpsHost) ?: return false
        return host == DOMAIN || host == "www.$DOMAIN"
    }
}

internal class BackExit {
    private var lastPress: Long? = null

    fun reset() { lastPress = null }

    fun pressed(now: Long): Boolean {
        val exit = lastPress?.let { now - it in 0L..2000L } == true
        lastPress = if (exit) null else now
        return exit
    }
}
