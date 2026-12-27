'use strict';
// =====================================================================================================
// iLife 3.0 — ПОДПИСКИ: каталог сервисов и поиск подписок в сообщениях банка. Перенесено из «Мое_подписки» 1.1.0
// (catalog.js, detect.js). Всё считается на устройстве, тексты сообщений никуда не отправляются. Значки сервисов
// с чужих сайтов не загружаются: вместо них буква и цвет. Тест — server/test/release3.test.mjs.
// =====================================================================================================
(function (root) {
    const CAT = [
        {"id":"netflix","name":"Netflix","domain":"netflix.com","letter":"N","color":"#C0283A","aliases":["netflix"],"cancel":"https://www.netflix.com/cancelplan","popular":1},
        {"id":"spotify","name":"Spotify","domain":"spotify.com","letter":"S","color":"#1DA45A","aliases":["spotify"],"cancel":"https://www.spotify.com/account/","popular":2},
        {"id":"youtube","name":"YouTube Premium","domain":"youtube.com","letter":"Y","color":"#E0452B","aliases":["youtubepremium","youtube premium","youtube music","youtubemusic","google*youtube","google *youtube","youtube"],"cancel":"https://www.youtube.com/paid_memberships","popular":3},
        {"id":"googleone","name":"Google One","domain":"one.google.com","letter":"G","color":"#3B78E7","aliases":["google one","googleone","google storage","google *one"],"cancel":"https://one.google.com/settings"},
        {"id":"googleplay","name":"Google Play","domain":"play.google.com","letter":"G","color":"#3B78E7","aliases":["google play","googleplay","google *play","google*play"],"cancel":"https://play.google.com/store/account/subscriptions","note":"Это подписки, купленные через Google Play. Откроется список — выберите нужную.","popular":5},
        {"id":"icloud","name":"iCloud+","domain":"icloud.com","letter":"i","color":"#5A7BB0","aliases":["icloud"],"cancel":"https://account.apple.com/","popular":4},
        {"id":"apple","name":"Apple (App Store)","domain":"apple.com","letter":"A","color":"#6B756F","aliases":["apple.com/bill","apple.com bill","itunes","apple services"],"cancel":"https://account.apple.com/","note":"Банк не пишет, за что именно списал Apple. Откройте список подписок аккаунта Apple."},
        {"id":"applemusic","name":"Apple Music","domain":"music.apple.com","letter":"A","color":"#D6405A","aliases":["apple music","applemusic"],"cancel":"https://account.apple.com/"},
        {"id":"telegram","name":"Telegram Premium","domain":"telegram.org","letter":"T","color":"#2B7FBF","aliases":["telegram premium","telegram","tg premium"],"cancel":"https://play.google.com/store/account/subscriptions","note":"Если Premium куплен в приложении Telegram через Google Play — отменяется в Google Play. Через @PremiumBot — в самом Telegram: Настройки → Telegram Premium."},
        {"id":"yandexplus","name":"Яндекс Плюс","domain":"plus.yandex.ru","letter":"Я","color":"#7A4FD0","aliases":["яндекс плюс","яндекс.плюс","yandex plus","yandex.plus","yandexplus","плюс мульти","yandex*plus"],"cancel":"https://plus.yandex.ru/my","popular":6},
        {"id":"kinopoisk","name":"Кинопоиск","domain":"kinopoisk.ru","letter":"К","color":"#E8742A","aliases":["кинопоиск","kinopoisk"]},
        {"id":"okko","name":"Okko","domain":"okko.tv","letter":"O","color":"#8A4FE0","aliases":["okko","окко"]},
        {"id":"ivi","name":"ivi","domain":"ivi.ru","letter":"i","color":"#E0453A","aliases":["ivi.ru","ivi"]},
        {"id":"megogo","name":"Megogo","domain":"megogo.net","letter":"M","color":"#E04A6B","aliases":["megogo","мегого"]},
        {"id":"wink","name":"Wink","domain":"wink.ru","letter":"W","color":"#E0603A","aliases":["wink.ru","wink"]},
        {"id":"chatgpt","name":"ChatGPT Plus","domain":"chatgpt.com","letter":"C","color":"#10A37F","aliases":["openai","chatgpt"],"cancel":"https://chatgpt.com/","note":"Откройте профиль → «Мой тариф» → «Управление подпиской».","popular":7},
        {"id":"claude","name":"Claude","domain":"claude.ai","letter":"C","color":"#D97757","aliases":["anthropic","claude.ai","claude ai"],"cancel":"https://claude.ai/settings/billing"},
        {"id":"ms365","name":"Microsoft 365","domain":"microsoft365.com","letter":"M","color":"#D9531E","aliases":["microsoft 365","microsoft*365","office 365","microsoft*store","msbill","microsoft"],"cancel":"https://account.microsoft.com/services","popular":8},
        {"id":"gamepass","name":"Xbox Game Pass","domain":"xbox.com","letter":"X","color":"#2E9E3E","aliases":["game pass","gamepass","xbox"],"cancel":"https://account.microsoft.com/services"},
        {"id":"psplus","name":"PlayStation Plus","domain":"playstation.com","letter":"P","color":"#2F6FD0","aliases":["playstation","ps plus","sony interactive"]},
        {"id":"adobe","name":"Adobe","domain":"adobe.com","letter":"A","color":"#E0302A","aliases":["adobe"],"cancel":"https://account.adobe.com/plans","popular":9},
        {"id":"canva","name":"Canva","domain":"canva.com","letter":"C","color":"#00A6B8","aliases":["canva"],"cancel":"https://www.canva.com/settings/billing-and-teams"},
        {"id":"dropbox","name":"Dropbox","domain":"dropbox.com","letter":"D","color":"#2F6FE0","aliases":["dropbox"],"cancel":"https://www.dropbox.com/account/plan"},
        {"id":"notion","name":"Notion","domain":"notion.so","letter":"N","color":"#6B756F","aliases":["notion labs","notion.so","notion"]},
        {"id":"disney","name":"Disney+","domain":"disneyplus.com","letter":"D","color":"#2B4FA0","aliases":["disney plus","disney+","disneyplus"],"cancel":"https://www.disneyplus.com/account","popular":10},
        {"id":"max","name":"Max (HBO)","domain":"max.com","letter":"M","color":"#5A3AD0","aliases":["hbo max","hbomax","max.com"]},
        {"id":"prime","name":"Amazon Prime","domain":"primevideo.com","letter":"A","color":"#1F8FD0","aliases":["amazon prime","prime video","amzn prime"],"cancel":"https://www.amazon.com/mc"},
        {"id":"duolingo","name":"Duolingo","domain":"duolingo.com","letter":"D","color":"#58A700","aliases":["duolingo"]},
        {"id":"crunchyroll","name":"Crunchyroll","domain":"crunchyroll.com","letter":"C","color":"#F47521","aliases":["crunchyroll"]},
        {"id":"beeline","name":"Билайн (услуга)","domain":"beeline.kz","letter":"Б","color":"#E0B000","aliases":["beeline","билайн"]},
        {"id":"tele2","name":"Tele2 / Altel","domain":"tele2.kz","letter":"T","color":"#3A4A5A","aliases":["tele2","altel","теле2","алтел"]},
        {"id":"kcell","name":"Kcell / Activ","domain":"kcell.kz","letter":"K","color":"#2FA8E0","aliases":["kcell","activ","кселл"]}
    ];
  var CATALOG = CAT;
  var DAY = 86400000;

  var CUR_TOK = '(₸|тг\\.?|тенге|kzt|₽|руб[а-я]*\\.?|rub|rur|\\$|usd|€|eur|евро|£|gbp|₴|uah|грн|kgs|сом|₺|try|aed|byn)';
  var NUM = '(\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
  var RE_NUM_CUR = new RegExp(NUM + '\\s?' + CUR_TOK + '(?![a-zа-яё])', 'gi');
  var RE_CUR_NUM = new RegExp('(?:^|[^a-zа-яё])' + CUR_TOK + '\\s?' + NUM, 'gi');
  var STOP_BALANCE = /(остаток|доступно|баланс|balance|available|dostupno|ostatok|лимит)/i;
  var OK_WORDS = /(покупк|оплат|списани|платеж|платёж|снятие|purchase|payment|paid|debit|charged|charge|spent|transaction|oplata|spisanie|pokupka|подписк|subscription|автоплат|recurring)/i;
  var BAD_WORDS = /(пополнен|зачислен|поступлен|возврат|refund|cashback|кэшбэк|кешбэк|credited|deposit|отмен[ае]н|reversal|заработал|отклонен|отклонён|недостаточно|declined|failed)/i;

  function curCode(tok) {
    var t = tok.toLowerCase();
    if (/₸|тг|тенге|kzt/.test(t)) return 'KZT';
    if (/₽|руб|rub|rur/.test(t)) return 'RUB';
    if (/\$|usd/.test(t)) return 'USD';
    if (/€|eur|евро/.test(t)) return 'EUR';
    if (/£|gbp/.test(t)) return 'GBP';
    if (/₴|uah|грн/.test(t)) return 'UAH';
    if (/kgs|сом/.test(t)) return 'KGS';
    if (/₺|try/.test(t)) return 'TRY';
    if (/aed/.test(t)) return 'AED';
    if (/byn/.test(t)) return 'BYN';
    return null;
  }
  function parseNum(s) {
    s = String(s).replace(/[   ]/g, '');
    var c = s.lastIndexOf(','), p = s.lastIndexOf('.');
    if (c >= 0 && p >= 0) { var dec = Math.max(c, p); s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1); }
    else if (c >= 0) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
    else if (p >= 0) s = /\.\d{1,2}$/.test(s) && s.indexOf('.') === p ? s : s.replace(/\./g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  /* суммы в тексте до слов «остаток/баланс» */
  function amounts(text) {
    var m = STOP_BALANCE.exec(text), head = m ? text.slice(0, m.index) : text, out = [], r;
    RE_NUM_CUR.lastIndex = 0;
    while ((r = RE_NUM_CUR.exec(head))) { var n = parseNum(r[1]), c = curCode(r[2]); if (n && c) out.push({ a: n, c: c, i: r.index }); }
    RE_CUR_NUM.lastIndex = 0;
    while ((r = RE_CUR_NUM.exec(head))) { var n2 = parseNum(r[2]), c2 = curCode(r[1]); if (n2 && c2) out.push({ a: n2, c: c2, i: r.index }); }
    out.sort(function (x, y) { return x.i - y.i; });
    return out;
  }
  function pickAmount(list, base) {
    if (!list.length) return null;
    for (var i = 0; i < list.length; i++) if (list[i].c === base) return list[i];
    return list[0];
  }

  var aliasList = [];
  CATALOG.forEach(function (s) { s.aliases.forEach(function (a) { aliasList.push({ a: a.toLowerCase(), s: s }); }); });
  aliasList.sort(function (x, y) { return y.a.length - x.a.length; });   // длинные названия проверяем первыми
  function known(text) {
    var low = text.toLowerCase();
    for (var i = 0; i < aliasList.length; i++) {
      var al = aliasList[i].a;
      for (var at = low.indexOf(al); at >= 0; at = low.indexOf(al, at + 1)) {
        // название начинается с начала слова; короткое — только целым словом
        if (/[a-zа-яё0-9]/.test(low.charAt(at - 1))) continue;
        if (al.length <= 6 && /[a-zа-яё0-9]/.test(low.charAt(at + al.length))) continue;
        return aliasList[i].s;
      }
    }
    return null;
  }

  var NOISE = /^(покупка|оплата|списание|платеж|платёж|карта|карты|карт|kaspi|gold|red|visa|mastercard|mir|мир|остаток|доступно|баланс|purchase|payment|card|успешно|транзакция|операция|терминал|интернет|магазин|на|в|по|для|от|с|со|at|the|of|kzt|usd|eur|rub)$/i;
  function guessMerchant(text) {
    var t = text.replace(RE_NUM_CUR, ' ').replace(RE_CUR_NUM, ' ').replace(/\d{1,2}[./]\d{1,2}[./]\d{2,4}/g, ' ').replace(/\*+\d{2,4}/g, ' ').replace(/\d{1,2}:\d{2}/g, ' ');
    var words = t.split(/[\s:;,()«»"']+/).filter(function (w) { return w.length >= 3 && /[a-zа-яё]{3}/i.test(w) && !NOISE.test(w) && !OK_WORDS.test(w) && !STOP_BALANCE.test(w); });
    if (!words.length) return null;
    var name = words.slice(0, 2).join(' ');
    return { key: 'x:' + name.toLowerCase().replace(/[^a-zа-яё]/g, '').slice(0, 14), name: name.replace(/[*.]+$/, '') };
  }

  function iso(ms) { var d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.floor(s.length / 2)]; }

  /* следующая дата списания после «сегодня»: от последнего списания шагами по периоду */
  function nextFrom(isoDate, period, today) {
    var p = isoDate.split('-').map(Number), y = p[0], m = p[1] - 1, d = p[2], t = today || Date.now(), guard = 0;
    function at(yy, mm) { var last = new Date(yy, mm + 1, 0).getDate(); return new Date(yy, mm, Math.min(d, last)); }
    var n = 0, cand = at(y, m);
    var step = period === 'year' ? 12 : 1;
    while (cand.getTime() < new Date(new Date(t).getFullYear(), new Date(t).getMonth(), new Date(t).getDate()).getTime() && guard++ < 600) { n += step; cand = at(y, m + n); }
    return iso(cand.getTime());
  }

  function find(messages, opts) {
    opts = opts || {};
    var base = opts.base || 'KZT', seen = {}, groups = {};
    (messages || []).forEach(function (msg) {
      var text = String(msg.t || ''), d = Number(msg.d) || 0;
      if (!text || !d) return;
      if (BAD_WORDS.test(text)) return;
      var am = pickAmount(amounts(text), base);
      if (!am) return;
      var st = known(text), hasWord = OK_WORDS.test(text);
      if (!hasWord && !st) return;
      var key, name;
      if (st) { key = st.id; name = st.name; }
      else { var g = guessMerchant(text); if (!g) return; key = g.key; name = g.name; }
      var day = iso(d), dedupe = key + '|' + day + '|' + am.a + '|' + am.c;
      if (seen[dedupe]) return;
      seen[dedupe] = 1;
      (groups[key] = groups[key] || { key: key, name: name, st: st, ch: [] }).ch.push({ ms: d, day: day, a: am.a, c: am.c });
    });

    var out = [];
    Object.keys(groups).forEach(function (k) {
      var g = groups[k], ch = g.ch.sort(function (x, y) { return x.ms - y.ms; });
      // списания в одной валюте — берём самую частую
      var cnt = {}; ch.forEach(function (x) { cnt[x.c] = (cnt[x.c] || 0) + 1; });
      var cur = Object.keys(cnt).sort(function (x, y) { return cnt[y] - cnt[x]; })[0];
      ch = ch.filter(function (x) { return x.c === cur; });
      var gaps = []; for (var i = 1; i < ch.length; i++) gaps.push((ch[i].ms - ch[i - 1].ms) / DAY);
      var monthly = gaps.filter(function (x) { return x >= 26 && x <= 35; }).length;
      var yearly = gaps.filter(function (x) { return x >= 350 && x <= 380; }).length;
      var period = null;
      if (gaps.length && monthly >= Math.max(1, Math.ceil(gaps.length * 0.5))) period = 'month';
      else if (gaps.length && yearly >= 1 && yearly >= gaps.length * 0.5) period = 'year';
      var amts = ch.map(function (x) { return x.a; }), med = median(amts);
      var stable = amts.filter(function (x) { return Math.abs(x - med) <= med * 0.2; }).length >= Math.ceil(amts.length * 0.7);

      var ok = false, conf = 'medium';
      if (g.st) { ok = true; conf = period ? 'high' : 'medium'; if (!period) period = 'month'; }
      else if (period && stable && ch.length >= 3) { ok = true; conf = 'medium'; }
      else if (period === 'year' && stable && ch.length >= 2) { ok = true; conf = 'medium'; }
      if (!ok) return;

      var first = ch[0], last = ch[ch.length - 1];
      out.push({
        key: g.key, catalogId: g.st ? g.st.id : null, name: g.name, color: g.st ? g.st.color : null, letter: g.st ? g.st.letter : null,
        cancel: g.st ? g.st.cancel : null, note: g.st ? g.st.note || '' : '',
        price: last.a, currency: cur, period: period,
        start: first.day, lastCharge: last.day, next: nextFrom(last.day, period, opts.today),
        count: ch.length, confidence: conf, priceChanged: first.a !== last.a ? first.a : null,
        history: ch.slice(-24).map(function (x) { return { d: x.day, a: x.a }; })
      });
    });
    out.sort(function (a, b) { return (b.confidence === 'high') - (a.confidence === 'high') || a.next.localeCompare(b.next); });
    return out;
  }


  const API = { CATALOG: CAT, match: known, find: find, nextFrom: nextFrom };
  if (typeof module === 'object' && module.exports) module.exports = API; else root.ILSubs = API;
})(typeof globalThis === 'object' ? globalThis : this);
