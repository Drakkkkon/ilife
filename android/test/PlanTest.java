package kz.drakkkkon.ilife;

import org.json.JSONArray;
import org.json.JSONObject;

/** Напоминания: опоздание, перезагрузка, запрет уведомлений, повтор. Запуск — android/test/run.sh. */
public class PlanTest {
    static final long H = 3600_000L, NOW = 1_800_000_000_000L;
    static int ok, bad;

    static JSONObject r(String id, long at) {
        return new JSONObject().put("id", id).put("at", at).put("type", "med").put("title", "Лекарство").put("body", "Проба " + id).put("keys", new JSONArray()).put("action", "Принял");
    }

    static void is(String name, boolean yes) {
        if (yes) ok++; else bad++;
        System.out.println((yes ? "ok   " : "СБОЙ ") + name);
    }

    public static void main(String[] a) {
        JSONObject none = new JSONObject();
        JSONArray l = new JSONArray().put(r("был3ч", NOW - 3 * H)).put(r("был1ч", NOW - H)).put(r("через1ч", NOW + H)).put(r("через9ч", NOW + 9 * H)).put(r("старое", NOW - 30 * H));
        Plan p = Plan.make(l, none, NOW, true, false);
        is("наступившее показано, будильник на ближайшее", p.show.size() == 1 && p.show.get(0).getString("id").equals("был1ч") && p.next == NOW + H && p.missed.isEmpty());
        is("второй раз то же не показывается", Plan.make(l, p.shown, NOW + 60_000, true, false).show.isEmpty());
        Plan b = Plan.make(l, none, NOW, true, true);
        is("после включения телефона пропущенное собрано отдельно", b.missed.size() == 1 && b.missed.get(0).getString("id").equals("был3ч") && b.show.size() == 1 && b.next == NOW + H);
        Plan again = Plan.make(l, b.shown, NOW + 60_000, true, true);
        is("вторая перезагрузка не повторяет пропущенное", again.missed.isEmpty() && again.show.isEmpty());
        Plan early = Plan.make(new JSONArray().put(r("п", NOW)), none, NOW + 1000, true, false);
        is("показанное вовремя не считается пропущенным после перезагрузки через 5 часов", Plan.make(new JSONArray().put(r("п", NOW)), Plan.make(new JSONArray().put(r("п", NOW)), early.shown, NOW + 3 * H, true, false).shown, NOW + 5 * H, true, true).missed.isEmpty());
        Plan off = Plan.make(l, none, NOW, false, false);
        is("уведомления запрещены: ничего не показано, но будильник остаётся", off.show.isEmpty() && off.next == NOW + H && off.shown.length() == 0);
        is("уведомления разрешили через минуту: напоминание не потерялось", Plan.make(l, off.shown, NOW + 60_000, true, false).show.size() == 1);
        JSONArray broken = new JSONArray().put("мусор").put(new JSONObject().put("id", "x")).put(r("целое", NOW + H));
        is("испорченная запись не отменяет остальные", Plan.make(broken, none, NOW, true, false).next == NOW + H);
        is("пустое расписание: будильника нет", Plan.make(new JSONArray(), none, NOW, true, true).next == 0);
        is("часы перевели назад: показанное не повторяется", Plan.make(new JSONArray().put(r("п", NOW)), early.shown, NOW + 500, true, false).show.isEmpty());
        System.out.println("Итого " + ok + " из " + (ok + bad));
        System.exit(bad == 0 ? 0 : 1);
    }
}
