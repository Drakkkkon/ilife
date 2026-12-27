package kz.drakkkkon.ilife;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Виджет iMoney на главном экране. Сам в сеть не ходит и по расписанию не просыпается: показывает то, что iLife
 * сохранила при последнем изменении. Суммы по умолчанию скрыты, глаз показывает и прячет их на этом устройстве.
 */
public final class MoneyWidget extends AppWidgetProvider {
    private static final String TOGGLE = "kz.drakkkkon.ilife.WIDGET_EYE";

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static void save(Context c, String json) {
        if (json == null || json.length() > 4000 || json.equals(prefs(c).getString("data", ""))) return;
        prefs(c).edit().putString("data", json).apply();
        draw(c);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        draw(c);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        if (TOGGLE.equals(i.getAction())) {
            prefs(c).edit().putBoolean("show", !prefs(c).getBoolean("show", false)).apply();
            draw(c);
        } else super.onReceive(c, i);
    }

    private static void line(RemoteViews v, int id, String text) {
        v.setTextViewText(id, text);
        v.setViewVisibility(id, text.isEmpty() ? View.GONE : View.VISIBLE);
    }

    static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        ComponentName me = new ComponentName(c, MoneyWidget.class);
        if (m == null || m.getAppWidgetIds(me).length == 0) return;
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("GMT+5"));   // как в iLife: день считается по Алматы
        boolean hidden = !prefs(c).getBoolean("show", false);
        MoneyText t = MoneyText.make(prefs(c).getString("data", ""), f.format(new Date()), hidden);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.money_widget);
        v.setTextViewText(R.id.w_name, t.balanceName);
        v.setTextViewText(R.id.w_balance, t.balance);
        line(v, R.id.w_in, t.income);
        line(v, R.id.w_out, t.expense);
        line(v, R.id.w_today, t.today);
        line(v, R.id.w_next, t.next);
        line(v, R.id.w_when, t.when);
        v.setImageViewResource(R.id.w_eye, hidden ? R.drawable.ic_eye_off : R.drawable.ic_eye);
        v.setContentDescription(R.id.w_eye, hidden ? "Показать суммы" : "Скрыть суммы");
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        v.setOnClickPendingIntent(R.id.w_eye, PendingIntent.getBroadcast(c, 71, new Intent(c, MoneyWidget.class).setAction(TOGGLE), flags));
        Intent open = new Intent(c, MainActivity.class).setAction("kz.drakkkkon.ilife.MONEY").putExtra("open", "money")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(c, 72, open, flags));
        m.updateAppWidget(me, v);
    }
}
