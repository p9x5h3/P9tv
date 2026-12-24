package com.p9tv.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {
    private void handleIncomingIntent(Intent intent, boolean dispatchJs) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data != null && "p9tv".equalsIgnoreCase(data.getScheme())) {
            String urlStr = data.toString();
            P9UpdaterPlugin.setPendingDeepLinkUrl(urlStr);
            if (dispatchJs && this.bridge != null) {
                String safeJson = JSONObject.quote(urlStr);
                this.bridge.eval(
                    "window.dispatchEvent(new CustomEvent('p9tv-deeplink', { detail: " + safeJson + " }));",
                    null
                );
            }
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(P9UpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        handleIncomingIntent(getIntent(), false);

        try {
            File otaDir = new File(getFilesDir(), "ota-dist");
            File otaIndex = new File(otaDir, "index.html");
            File otaMeta = new File(otaDir, "ota-meta.json");
            if (otaIndex.exists() && otaMeta.exists()) {
                long otaBuild = 0;
                byte[] otaBytes = java.nio.file.Files.readAllBytes(otaMeta.toPath());
                JSONObject otaObj = new JSONObject(new String(otaBytes, StandardCharsets.UTF_8));
                otaBuild = otaObj.optLong("build", 0);

                long bundledBuild = 0;
                try (BufferedReader br = new BufferedReader(
                        new InputStreamReader(getAssets().open("public/bundled-version.json"), StandardCharsets.UTF_8))) {
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                    JSONObject bObj = new JSONObject(sb.toString());
                    bundledBuild = bObj.optLong("build", 0);
                } catch (Exception ignored) {
                }

                if (otaBuild >= bundledBuild) {
                    this.bridge.setServerBasePath(otaDir.getAbsolutePath());
                }
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent, true);
    }
}
