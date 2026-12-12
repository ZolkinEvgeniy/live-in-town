package com.cornercafe.prototype;

import android.app.Activity;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.window.OnBackInvokedDispatcher;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Locale;
import java.util.Set;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_PAGE = "https://" + HOST + "/game/index.html";
    private static final String SPEECH_BRIDGE = "CornerCafeSpeech";

    private WebView webView;
    private TextToSpeech speech;
    private volatile boolean englishAvailable;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setBackgroundColor(0xfffbf3e6);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.setWebViewClient(new BundledGame());
        webView.addJavascriptInterface(new SpeechBridge(), SPEECH_BRIDGE);
        if (Build.VERSION.SDK_INT >= 35) {
            webView.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                ViewGroup.MarginLayoutParams params = (ViewGroup.MarginLayoutParams) view.getLayoutParams();
                params.setMargins(bars.left, bars.top, bars.right, bars.bottom);
                view.setLayoutParams(params);
                return insets.inset(bars);
            });
        }
        setContentView(webView);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        initializeSpeech();
        webView.loadUrl(START_PAGE);
    }

    @Override
    public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        webView.evaluateJavascript("Boolean(window.CornerCafe && CornerCafe.back())", result -> {
            if (!"true".equals(result) && !isFinishing()) finish();
        });
    }

    @Override
    protected void onPause() {
        if (speech != null) speech.stop();
        webView.evaluateJavascript("if (window.CornerCafe) CornerCafe.pause()", null);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        englishAvailable = false;
        if (speech != null) {
            speech.shutdown();
            speech = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface(SPEECH_BRIDGE);
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) parent.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void initializeSpeech() {
        Handler main = new Handler(Looper.getMainLooper());
        speech = new TextToSpeech(this, result -> main.post(() -> {
            if (result != TextToSpeech.SUCCESS || speech == null || isFinishing()) return;
            if (speech.setLanguage(Locale.US) < TextToSpeech.LANG_AVAILABLE
                    && speech.setLanguage(Locale.ENGLISH) < TextToSpeech.LANG_AVAILABLE) return;

            selectOfflineEnglishVoice(speech.getVoices());
            speech.setSpeechRate(0.86f);
            speech.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            speech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String token) { notifySpeech(token, "started"); }
                @Override public void onDone(String token) { notifySpeech(token, "finished"); }
                @Override public void onError(String token) { notifySpeech(token, "unavailable"); }
            });
            englishAvailable = true;
        }));
    }

    private void selectOfflineEnglishVoice(Set<Voice> voices) {
        if (voices == null) return;
        Voice fallback = null;
        for (Voice voice : voices) {
            if (!"en".equals(voice.getLocale().getLanguage()) || voice.isNetworkConnectionRequired()
                    || voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
            if (fallback == null) fallback = voice;
            if (Locale.US.equals(voice.getLocale())) {
                speech.setVoice(voice);
                return;
            }
        }
        if (fallback != null) speech.setVoice(fallback);
    }

    private void notifySpeech(String token, String status) {
        if (token == null || !token.matches("[0-9]{1,10}")) return;
        runOnUiThread(() -> {
            if (webView == null || isFinishing()) return;
            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('corner-cafe-speech', {detail:{token:"
                    + token + ",status:'" + status + "'}}));", null);
        });
    }

    public final class SpeechBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            return englishAvailable;
        }

        @JavascriptInterface
        public void speak(String text, int token) {
            final String id = Integer.toString(token);
            runOnUiThread(() -> {
                if (!englishAvailable || speech == null || text == null || text.length() > 300
                        || speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) {
                    notifySpeech(id, "unavailable");
                }
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                if (speech != null) speech.stop();
            });
        }
    }

    private final class BundledGame extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !START_PAGE.equals(request.getUrl().toString());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!"GET".equals(request.getMethod()) || !"https".equals(uri.getScheme())
                    || !HOST.equals(uri.getHost()) || uri.getPort() != -1) return missing();

            String path = uri.getPath();
            if (path == null || !path.startsWith("/game/") || path.contains("\\")
                    || path.contains("/../") || path.contains("/./")) return missing();

            String mime;
            if (path.endsWith(".html")) mime = "text/html";
            else if (path.endsWith(".css")) mime = "text/css";
            else if (path.endsWith(".js")) mime = "application/javascript";
            else if (path.endsWith(".jpg")) mime = "image/jpeg";
            else if (path.endsWith(".png")) mime = "image/png";
            else if (path.endsWith(".svg")) mime = "image/svg+xml";
            else return missing();

            try {
                return new WebResourceResponse(mime, mime.startsWith("image/") ? null : "UTF-8",
                        getAssets().open(path.substring(1)));
            } catch (IOException e) {
                return missing();
            }
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }
}
