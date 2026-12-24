package com.p9tv.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "P9Updater")
public class P9UpdaterPlugin extends Plugin {
    private static volatile String pendingDeepLinkUrl = null;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    public static void setPendingDeepLinkUrl(String url) {
        pendingDeepLinkUrl = url;
    }

    private boolean isRunningOnTv() {
        try {
            if ("com.p9tv.tv".equalsIgnoreCase(getContext().getPackageName())) {
                return true;
            }
            android.app.UiModeManager uiModeManager =
                    (android.app.UiModeManager) getContext().getSystemService(android.content.Context.UI_MODE_SERVICE);
            return uiModeManager != null
                    && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
        } catch (Exception ignored) {
            return false;
        }
    }

    @PluginMethod
    public void consumePendingDeepLink(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("url", pendingDeepLinkUrl != null ? pendingDeepLinkUrl : "");
        pendingDeepLinkUrl = null;
        call.resolve(ret);
    }

    @PluginMethod
    public void enterFullscreenLandscape(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                if (!isRunningOnTv()) {
                    activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                }
                Window window = activity.getWindow();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    WindowManager.LayoutParams lp = window.getAttributes();
                    lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                    window.setAttributes(lp);
                }
                WindowCompat.setDecorFitsSystemWindows(window, false);
                View decor = window.getDecorView();
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
                if (controller != null) {
                    controller.setSystemBarsBehavior(
                            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    );
                    controller.hide(WindowInsetsCompat.Type.systemBars());
                }
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                );
            } catch (Exception ignored) {
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void exitFullscreenPortrait(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                WindowCompat.setDecorFitsSystemWindows(window, true);
                View decor = window.getDecorView();
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
                if (controller != null) {
                    controller.show(WindowInsetsCompat.Type.systemBars());
                }
                decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
                if (!isRunningOnTv()) {
                    activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
            } catch (Exception ignored) {
            }
            call.resolve();
        });
    }

    private static HttpURLConnection openWithRedirects(String targetUrl, String acceptHeader) throws Exception {
        String current = targetUrl;
        for (int hops = 0; hops < 6; hops++) {
            URL url = new URL(current);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(45000);
            conn.setRequestProperty("Accept", acceptHeader);
            conn.setRequestProperty("User-Agent", "P9TV-Android-Updater/1.0");
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new Exception("Empty redirect location");
                }
                current = new URL(url, loc).toString();
                continue;
            }
            if (code < 200 || code >= 300) {
                conn.disconnect();
                throw new Exception("HTTP " + code);
            }
            return conn;
        }
        throw new Exception("Too many redirects");
    }

    private static String sha256Hex(byte[] data) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] hashBytes = digest.digest(data);
        StringBuilder sb = new StringBuilder();
        for (byte b : hashBytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private static void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursive(child);
                }
            }
        }
        file.delete();
    }

    @PluginMethod
    public void getLocalBuildInfo(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("packageName", getContext().getPackageName());
            ret.put("isTv", isRunningOnTv());

            File metaFile = new File(getContext().getFilesDir(), "ota-dist/ota-meta.json");
            if (metaFile.exists()) {
                byte[] bytes = java.nio.file.Files.readAllBytes(metaFile.toPath());
                JSONObject obj = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
                ret.put("usingOta", true);
                ret.put("version", obj.optString("version", "1.0.0"));
                ret.put("build", obj.optLong("build", 0));
            } else {
                ret.put("usingOta", false);
            }
        } catch (Exception e) {
            ret.put("usingOta", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void applyOtaFromAssetUrl(PluginCall call) {
        String assetUrl = call.getString("url", "").trim();
        if (assetUrl.isEmpty() || !assetUrl.startsWith("https://")) {
            call.reject("Missing HTTPS OTA bundle URL");
            return;
        }
        executor.execute(() -> {
            File filesDir = getContext().getFilesDir();
            File stagingDir = new File(filesDir, "ota-staging");
            File otaDir = new File(filesDir, "ota-dist");
            HttpURLConnection conn = null;
            try {
                deleteRecursive(stagingDir);
                stagingDir.mkdirs();

                conn = openWithRedirects(assetUrl, "application/json, */*");
                int totalLen = conn.getContentLength();
                String rawJson;
                try (InputStream is = new BufferedInputStream(conn.getInputStream());
                     ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[16384];
                    int n;
                    int readTotal = 0;
                    int lastPct = -1;
                    while ((n = is.read(buf)) != -1) {
                        bos.write(buf, 0, n);
                        readTotal += n;
                        if (totalLen > 0) {
                            int pct = Math.min(99, (int) ((readTotal * 100L) / totalLen));
                            if (pct != lastPct && pct % 5 == 0) {
                                lastPct = pct;
                                JSObject prog = new JSObject();
                                prog.put("percent", pct);
                                notifyListeners("updateProgress", prog);
                            }
                        }
                    }
                    rawJson = bos.toString(StandardCharsets.UTF_8.name());
                }

                JSONObject bundle = new JSONObject(rawJson);
                JSONArray files = bundle.getJSONArray("files");
                String canonicalRoot = stagingDir.getCanonicalPath();

                for (int i = 0; i < files.length(); i++) {
                    JSONObject item = files.getJSONObject(i);
                    String relPath = item.getString("path");
                    String expectedSha = item.getString("sha256");
                    String b64 = item.getString("contentBase64");

                    byte[] decoded = Base64.decode(b64, Base64.DEFAULT);
                    String actualSha = sha256Hex(decoded);
                    if (!actualSha.equalsIgnoreCase(expectedSha)) {
                        throw new Exception("SHA-256 verification failed on " + relPath);
                    }

                    File dest = new File(stagingDir, relPath);
                    if (!dest.getCanonicalPath().startsWith(canonicalRoot)) {
                        throw new Exception("Invalid path in OTA bundle: " + relPath);
                    }
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();
                    try (FileOutputStream fos = new FileOutputStream(dest)) {
                        fos.write(decoded);
                    }
                }

                JSONObject meta = new JSONObject();
                meta.put("version", bundle.optString("version", "1.0.0"));
                meta.put("build", bundle.optLong("build", System.currentTimeMillis()));
                meta.put("releasedAt", bundle.optString("releasedAt", ""));
                try (FileOutputStream fos = new FileOutputStream(new File(stagingDir, "ota-meta.json"))) {
                    fos.write(meta.toString().getBytes(StandardCharsets.UTF_8));
                }

                deleteRecursive(otaDir);
                if (!stagingDir.renameTo(otaDir)) {
                    throw new Exception("Failed to activate OTA bundle directory.");
                }

                JSObject doneProg = new JSObject();
                doneProg.put("percent", 100);
                notifyListeners("updateProgress", doneProg);

                getActivity().runOnUiThread(() -> getBridge().setServerBasePath(otaDir.getAbsolutePath()));

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("version", meta.optString("version"));
                ret.put("build", meta.optLong("build"));
                call.resolve(ret);
            } catch (Exception e) {
                deleteRecursive(stagingDir);
                call.reject(e.getMessage() != null ? e.getMessage() : "In-app OTA update failed");
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String apkUrl = call.getString("url", "").trim();
        if (apkUrl.isEmpty() || !apkUrl.startsWith("https://")) {
            call.reject("Missing HTTPS APK URL");
            return;
        }
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists()) updatesDir.mkdirs();
                File apkFile = new File(updatesDir, "P9TV-Update.apk");
                if (apkFile.exists()) apkFile.delete();

                conn = openWithRedirects(apkUrl, "application/vnd.android.package-archive, application/octet-stream, */*");
                int totalLen = conn.getContentLength();
                try (InputStream is = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream fos = new FileOutputStream(apkFile)) {
                    byte[] buf = new byte[16384];
                    int n;
                    long readTotal = 0;
                    int lastPct = -1;
                    while ((n = is.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                        readTotal += n;
                        if (totalLen > 0) {
                            int pct = Math.min(99, (int) ((readTotal * 100L) / totalLen));
                            if (pct != lastPct && pct % 4 == 0) {
                                lastPct = pct;
                                JSObject prog = new JSObject();
                                prog.put("percent", pct);
                                notifyListeners("updateProgress", prog);
                            }
                        }
                    }
                }

                JSObject doneProg = new JSObject();
                doneProg.put("percent", 100);
                notifyListeners("updateProgress", doneProg);

                Uri contentUri = FileProvider.getUriForFile(
                        getContext(),
                        getContext().getPackageName() + ".fileprovider",
                        apkFile
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(contentUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getContext().startActivity(intent);

                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "In-app APK download failed");
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void resetOtaBundle(PluginCall call) {
        File otaDir = new File(getContext().getFilesDir(), "ota-dist");
        deleteRecursive(otaDir);
        getActivity().runOnUiThread(() -> getBridge().setServerAssetPath("public"));
        call.resolve();
    }

    @PluginMethod
    public void httpRequest(PluginCall call) {
        String targetUrl = call.getString("url", "");
        String method = call.getString("method", "GET").toUpperCase();
        String body = call.getString("body", null);
        if (targetUrl.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = targetUrl;
                int status = 0;
                for (int hops = 0; hops < 5; hops++) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestMethod(method);
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(15000);
                    conn.setRequestProperty("Accept", "application/vnd.github+json, application/json, text/plain, */*");
                    conn.setRequestProperty("User-Agent", "P9TV-Android/1.0");
                    if (body != null && ("POST".equals(method) || "PUT".equals(method)) && hops == 0) {
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                        byte[] out = body.getBytes(StandardCharsets.UTF_8);
                        try (java.io.OutputStream os = conn.getOutputStream()) {
                            os.write(out);
                        }
                    }
                    status = conn.getResponseCode();
                    if ((status == 301 || status == 302 || status == 303 || status == 307 || status == 308)) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc != null && !loc.isEmpty()) {
                            currentUrl = new URL(url, loc).toString();
                            continue;
                        }
                    }
                    break;
                }
                InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String responseBody = "";
                if (stream != null) {
                    try (InputStream is = new BufferedInputStream(stream);
                         ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = is.read(buf)) != -1) {
                            bos.write(buf, 0, n);
                        }
                        responseBody = bos.toString(StandardCharsets.UTF_8.name());
                    }
                }
                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("body", responseBody);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }
}
