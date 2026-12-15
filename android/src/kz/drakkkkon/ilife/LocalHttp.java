package kz.drakkkkon.ilife;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Запросы http:// к программам в домашней сети: Forge на компьютере и Local Dream на самом телефоне.
 * Сайт iLife открыт по https, и WebView не даёт ему обращаться к таким адресам напрямую, поэтому страница просит об этом приложение.
 * Разрешены только адреса из своей сети (127.x, 10.x, 172.16–31.x, 192.168.x, 169.254.x) и localhost — в интернет этот мост не ходит.
 */
final class LocalHttp {
    static final class Result {
        int status;
        String body = "";
        String error;
    }

    private static final int MAX_BODY = 40 * 1024 * 1024;
    private static final Pattern IPV4 = Pattern.compile("^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$");

    private LocalHttp() {}

    static boolean allowed(String url) {
        try {
            URL u = new URL(url);
            if (!"http".equals(u.getProtocol())) return false;
            String host = u.getHost();
            if ("localhost".equalsIgnoreCase(host)) return true;
            Matcher m = IPV4.matcher(host);
            if (!m.matches()) return false;
            int a = Integer.parseInt(m.group(1)), b = Integer.parseInt(m.group(2));
            int c = Integer.parseInt(m.group(3)), d = Integer.parseInt(m.group(4));
            if (a > 255 || b > 255 || c > 255 || d > 255) return false;
            return a == 127 || a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31) || (a == 169 && b == 254);
        } catch (Exception e) {
            return false;
        }
    }

    static Result fetch(String url, String method, Map<String, String> headers, String body) {
        Result r = new Result();
        if (!allowed(url)) {
            r.error = "Адрес не из домашней сети: " + url;
            return r;
        }
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(8000);
            c.setReadTimeout(600000);   // картинка на слабом телефоне может рисоваться долго
            String mth = method == null || method.isEmpty() ? "GET" : method.toUpperCase();
            c.setRequestMethod(mth);
            if (headers != null) for (Map.Entry<String, String> h : headers.entrySet()) c.setRequestProperty(h.getKey(), h.getValue());
            if (body != null && !body.isEmpty() && !"GET".equals(mth)) {
                byte[] data = body.getBytes(StandardCharsets.UTF_8);
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(data.length);
                try (OutputStream o = c.getOutputStream()) {
                    o.write(data);
                }
            }
            r.status = c.getResponseCode();
            InputStream in = r.status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) {
                try (InputStream is = in) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = is.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        if (out.size() > MAX_BODY) throw new java.io.IOException("Ответ слишком большой");
                    }
                    r.body = new String(out.toByteArray(), StandardCharsets.UTF_8);
                }
            }
        } catch (Exception e) {
            r.error = e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage());
        } finally {
            if (c != null) c.disconnect();
        }
        return r;
    }
}
