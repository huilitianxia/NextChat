package xyz.a20060426.workbench

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var progress: ProgressBar
    private lateinit var recovery: View
    private lateinit var downloads: CampusDownloads
    private lateinit var inputs: WebInputs
    private val exit = BackExit()
    private var failed: String? = null
    private var rendererGone = false
    private var lastToast: Toast? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_main)
        val root = findViewById<View>(android.R.id.content)
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT < 26) window.navigationBarColor = Color.BLACK
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val edges = insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            // take the union (max), not the sum, of IME and navigation insets
            v.setPadding(edges.left, edges.top, edges.right, edges.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(root)

        web = findViewById(R.id.web)
        progress = findViewById(R.id.progress)
        recovery = findViewById(R.id.recovery)
        inputs = WebInputs(this, { !rendererGone && failed == null && CampusSite.trusted(web.url) }, ::notice)
        downloads = CampusDownloads(this, web, ::notice)
        configureWebView()
        downloads.attach()
        findViewById<View>(R.id.retry).setOnClickListener {
            val retry = failed ?: return@setOnClickListener
            failed = null
            recovery.isVisible = false
            progress.isVisible = true
            if (web.url == retry) web.reload() else web.loadUrl(retry)
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    !rendererGone && web.canGoBack() -> {
                        exit.reset()
                        web.goBack()
                    }
                    exit.pressed(SystemClock.elapsedRealtime()) -> finish()
                    else -> notice(R.string.press_again)
                }
            }
        })
        val last = state?.getString("campus-page")
        web.loadUrl(last?.takeIf { CampusSite.isInternal(it) } ?: CampusSite.START)
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Suppress("DEPRECATION")
    private fun configureWebView() {
        web.setBackgroundColor(getColor(R.color.canvas))
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
        }
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(web, true)
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, value: Int) {
                progress.progress = value
                progress.isVisible = value < 100 && failed == null
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams): Boolean = inputs.choose(callback, params)

            override fun onPermissionRequest(request: PermissionRequest) = inputs.request(request)
            override fun onPermissionRequestCanceled(request: PermissionRequest) = inputs.cancel(request)
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (!request.isForMainFrame) return false
                val uri = request.url
                if (CampusSite.isInternal(uri.toString())) return false
                if (uri.scheme == "http") {
                    val upgraded = uri.buildUpon().scheme("https").build().toString()
                    if (CampusSite.isInternal(upgraded)) {
                        view.loadUrl(upgraded)
                        return true
                    }
                }
                val intent = when (uri.scheme) {
                    "https", "http" -> Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)
                    "mailto" -> Intent(Intent.ACTION_SENDTO, uri)
                    "tel" -> Intent(Intent.ACTION_DIAL, uri)
                    else -> return true
                }
                runCatching { startActivity(intent) }.onFailure { notice(R.string.no_browser) }
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                exit.reset()
                inputs.pageChanged()
                downloads.pageChanged()
                failed = null
                recovery.isVisible = false
                progress.isVisible = true
            }

            override fun onPageFinished(view: WebView, url: String) {
                if (failed == null && !rendererGone) {
                    view.visibility = View.VISIBLE
                    downloads.pageReady()
                    CookieManager.getInstance().flush()
                }
                progress.isVisible = false
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) showFailure(request.url)
            }

            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                if (request.isForMainFrame && errorResponse.statusCode >= 400) showFailure(request.url)
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                rendererGone = true
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
                recreate()
                return true
            }
        }
    }

    private fun showFailure(uri: Uri) {
        failed = uri.toString().takeIf { CampusSite.isInternal(it) } ?: CampusSite.START
        web.visibility = View.INVISIBLE
        progress.isVisible = false
        recovery.isVisible = true
    }

    private fun notice(message: Int) {
        lastToast?.cancel()
        lastToast = Toast.makeText(this, message, Toast.LENGTH_SHORT).also { it.show() }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (!rendererGone) outState.putString("campus-page", failed ?: web.url)
        super.onSaveInstanceState(outState)
    }

    override fun onPause() {
        if (!rendererGone) web.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (!rendererGone) web.onResume()
    }

    override fun onDestroy() {
        inputs.close()
        downloads.close()
        lastToast?.cancel()
        if (!rendererGone) {
            (web.parent as? ViewGroup)?.removeView(web)
            web.stopLoading()
            web.webChromeClient = null
            web.destroy()
        }
        super.onDestroy()
    }
}
