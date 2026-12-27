package kz.drakkkkon.ilife;

import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import org.json.JSONObject;

/**
 * Что написать на виджете iMoney. Без обращений к Android, проверяется android/test/MoneyTextTest.java.
 * Формат данных ilife-widget/1 (docs/release/VIDZHET.md): суммы — целые тиыны, страница iLife присылает их при каждом изменении.
 */
final class MoneyText {
    static final String HIDDEN = "••••";
    String balance = "—", balanceName = "На счетах", income = "", expense = "", today = "", next = "", when = "";

    static String money(long minor) {
        DecimalFormatSymbols s = new DecimalFormatSymbols();
        s.setGroupingSeparator('\u00a0');
        s.setMinusSign('−');
        return new DecimalFormat("#,##0", s).format(Math.round(minor / 100.0)) + " ₸";
    }

    /** day — сегодняшняя дата ГГГГ-ММ-ДД; hidden — суммы скрыты. */
    static MoneyText make(String json, String day, boolean hidden) {
        MoneyText t = new MoneyText();
        try {
            JSONObject d = new JSONObject(json);
            if (d.optInt("v") != 1) throw new IllegalArgumentException();
            if (d.optBoolean("locked")) {
                t.when = "Финансы под замком";
                return t;
            }
            String at = d.getString("day");
            boolean month = at.regionMatches(0, day, 0, 7), same = at.equals(day);
            if (d.isNull("balance")) {
                t.balanceName = "Доходы − расходы за месяц";
                if (month) t.balance = sum(d.getLong("income") - d.getLong("expense"), hidden);
            } else t.balance = sum(d.getLong("balance"), hidden);
            if (month) {
                t.income = "+" + sum(d.getLong("income"), hidden);
                t.expense = "−" + sum(d.getLong("expense"), hidden);
            }
            if (same) {
                t.today = "Сегодня " + sum(d.getLong("today"), hidden);
                if (!d.isNull("left")) t.today += d.getLong("left") < 0 ? ", сверх предела" : ", осталось " + sum(d.getLong("left"), hidden);
            }
            JSONObject n = d.optJSONObject("next");
            if (n != null && n.getString("date").compareTo(day) >= 0)
                t.next = date(n.getString("date")) + ": " + n.getString("name") + ", " + (hidden ? HIDDEN : n.getString("sum"));
            t.when = same ? "Обновлено " + d.optString("time") : "По записям на " + date(at);
        } catch (Exception e) {
            t = new MoneyText();
            t.when = "Откройте iLife, чтобы появились данные";
        }
        return t;
    }

    private static String sum(long minor, boolean hidden) {
        return hidden ? HIDDEN : money(minor);
    }

    static String date(String iso) {
        return iso.substring(8, 10) + "." + iso.substring(5, 7);
    }
}
