package kz.drakkkkon.ilife;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Что показать сейчас и на когда поставить будильник. Без обращений к Android, поэтому проверяется обычными тестами
 * (android/test/PlanTest.java).
 */
final class Plan {
    /** Опоздавшее не больше чем на два часа показываем как обычно. */
    static final long LATE = 2 * 3600 * 1000L;
    /** Сколько помним показанное и насколько старое считаем пропущенным после включения телефона. */
    static final long DAY = 24 * 3600 * 1000L;

    final List<JSONObject> show = new ArrayList<>();
    final List<JSONObject> missed = new ArrayList<>();
    final JSONObject shown = new JSONObject();
    long next;

    static String mark(JSONObject r) throws JSONException {
        return r.getString("id") + "|" + r.getString("body");
    }

    /** boot — телефон только что включился: то, что пришлось на выключенный телефон, собираем в одно сообщение. */
    static Plan make(JSONArray list, JSONObject was, long now, boolean allowed, boolean boot) {
        Plan p = new Plan();
        for (int i = 0; i < list.length(); i++) {
            try {   // одна испорченная запись не должна отменять остальные
                JSONObject r = list.getJSONObject(i);
                long at = r.getLong("at");
                String mark = mark(r);
                if (at > now) {
                    if (p.next == 0 || at < p.next) p.next = at;
                    continue;
                }
                if (at <= now - DAY) continue;
                boolean seen = was.has(mark);
                if (!seen && allowed) {
                    if (at > now - LATE) p.show.add(r);
                    else if (boot) p.missed.add(r);
                }
                if (seen || allowed && (at > now - LATE || boot)) p.shown.put(mark, at);
            } catch (JSONException ignored) {
                // пропускаем только её
            }
        }
        return p;
    }
}
