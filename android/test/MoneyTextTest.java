package kz.drakkkkon.ilife;

public class MoneyTextTest {
    static int ok, bad;

    static void is(String what, String got, String want) {
        if (got.replace('\u00a0', ' ').equals(want)) ok++;
        else { bad++; System.out.println("СБОЙ " + what + ": «" + got + "», нужно «" + want + "»"); }
    }

    public static void main(String[] a) {
        String j = "{\"v\":1,\"day\":\"2026-12-27\",\"time\":\"14:05\",\"balance\":12345678,\"income\":48000000,\"expense\":17659096,\"today\":503600,\"left\":996400,\"next\":{\"name\":\"Netflix\",\"date\":\"2026-12-31\",\"sum\":\"4 990 ₸\"}}";
        MoneyText t = MoneyText.make(j, "2026-12-27", false);
        is("остаток", t.balance, "123 457 ₸"); is("доход", t.income, "+480 000 ₸"); is("расход", t.expense, "−176 591 ₸");
        is("сегодня", t.today, "Сегодня 5 036 ₸, осталось 9 964 ₸"); is("оплата", t.next, "31.12: Netflix, 4 990 ₸"); is("время", t.when, "Обновлено 14:05");
        MoneyText h = MoneyText.make(j, "2026-12-27", true);
        is("скрыто", h.balance + h.income + h.expense + h.today + h.next, "••••+••••−••••Сегодня ••••, осталось ••••31.12: Netflix, ••••");
        MoneyText d = MoneyText.make(j, "2026-12-28", false);
        is("вчерашнее «сегодня» не показывается", d.today, ""); is("дата данных", d.when, "По записям на 27.12"); is("месяц тот же", d.income, "+480 000 ₸");
        MoneyText y = MoneyText.make(j, "2027-01-02", false);
        is("прошлый месяц не выдаётся за текущий", y.income + y.expense, ""); is("прошедшая оплата", y.next, ""); is("остаток с датой", y.balance + " " + y.when, "123 457 ₸ По записям на 27.12");
        MoneyText n = MoneyText.make(j.replace("\"balance\":12345678", "\"balance\":null").replace("\"left\":996400", "\"left\":-100"), "2026-12-27", false);
        is("без счетов", n.balanceName + " " + n.balance, "Доходы − расходы за месяц 303 409 ₸"); is("предел превышен", n.today, "Сегодня 5 036 ₸, сверх предела");
        is("под замком", MoneyText.make("{\"v\":1,\"locked\":true}", "2026-12-27", false).balance, "—");
        for (String x : new String[] {"", "{", "{\"v\":2}", "[]", "{\"v\":1}"}) is("нет данных " + x, MoneyText.make(x, "2026-12-27", false).balance, "—");
        System.out.println("Виджет: " + ok + " из " + (ok + bad)); if (bad > 0) System.exit(1);
    }
}
