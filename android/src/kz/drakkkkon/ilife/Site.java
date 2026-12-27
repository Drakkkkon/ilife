package kz.drakkkkon.ilife;

import android.content.Context;
import android.net.Uri;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * 3.0: файлы iLife лежат внутри приложения (assets/www) и отдаются по прежнему адресу сайта.
 * Адрес не меняется, поэтому localStorage и IndexedDB установленной версии остаются на месте, а приложение
 * открывается без интернета. Если папки www нет, приложение, как раньше, открывает сайт.
 */
final class Site {
    private static final String HOST = "drakkkkon.github.io", ROOT = "/ilife/";
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        String[] t = {"html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "webmanifest", "application/manifest+json",
                "png", "image/png", "jpg", "image/jpeg", "ico", "image/x-icon", "svg", "image/svg+xml", "wasm", "application/wasm", "txt", "text/plain"};
        for (int i = 0; i < t.length; i += 2) TYPES.put(t[i], t[i + 1]);
    }

    private Site() { }

    static boolean bundled(Context c) {
        try (java.io.InputStream in = c.getAssets().open("www/index.html")) {
            return in != null;
        } catch (IOException e) {
            return false;
        }
    }

    static void serviceWorkers(Context c) {
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return serve(c, request);
            }
        });
    }

    static WebResourceResponse serve(Context c, WebResourceRequest request) {
        Uri u = request.getUrl();
        if (!"GET".equals(request.getMethod()) || !"https".equals(u.getScheme()) || !HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        // описание обновлений всегда берётся с сайта
        if (path == null || !path.startsWith(ROOT) || path.startsWith(ROOT + "android/") || path.contains("..")) return null;
        String name = path.substring(ROOT.length());
        if (name.isEmpty() || name.endsWith("/")) name += "index.html";
        String ext = name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT), type = TYPES.get(ext);
        if (type == null) type = "application/octet-stream";
        boolean text = type.startsWith("text/") || type.contains("json");
        Map<String, String> head = new HashMap<>();
        head.put("Cache-Control", "no-cache");
        try {
            return new WebResourceResponse(type, text ? "utf-8" : null, 200, "OK", head, c.getAssets().open("www/" + name));
        } catch (IOException e) {
            return null;
        }
    }
}
