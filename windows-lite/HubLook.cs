using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace ILifeLite
{
    // Общая тема Hub Tree. Hub кладёт её в %LOCALAPPDATA%\HubTree\theme.json, выбор для iLife лежит в programs\ilife.json (own, shared, accent).
    // iLife только читает эти два файла при запуске и записывает рядом свой ilife.state.json: версию и нынешнюю тему. Адреса, пути и скрипты отсюда не берутся:
    // страница получает разобранный JSON и ещё раз проверяет его в js/design.js. Папки нет — ничего не создаётся, iLife открывается в своём оформлении.
    internal static class HubLook
    {
        private const int Limit = 64 * 1024;
        private static readonly Regex Hex = new Regex(@"^#[0-9a-f]{6}$"), Word = new Regex(@"^[a-z]{2,16}$");
        internal static string Home { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HubTree"); } }

        internal static Dictionary<string, object> Read(string path)
        {
            try
            {
                var f = new FileInfo(path);
                if (!f.Exists || f.Length > Limit || (f.Attributes & FileAttributes.ReparsePoint) != 0) return null;
                return new JavaScriptSerializer { MaxJsonLength = Limit, RecursionLimit = 12 }.DeserializeObject(File.ReadAllText(path, Encoding.UTF8)) as Dictionary<string, object>;
            }
            catch { return null; }
        }
        private static string Text(Dictionary<string, object> d, string key) { object v; return d != null && d.TryGetValue(key, out v) ? v as string ?? "" : ""; }

        // Скрипт, который передаёт общую тему странице, или null, если владелец выбрал собственное оформление
        internal static string Script(string home)
        {
            var choice = Read(Path.Combine(home, "programs", "ilife.json")); var mode = Text(choice, "mode");
            if (mode != "shared" && mode != "accent") return null;
            var theme = Read(Path.Combine(home, "theme.json")); if (Text(theme, "format") != "hub-tree-theme") return null;
            var accent = Text(choice, "accent"); if (!Hex.IsMatch(accent)) accent = "";
            // <, > и переводы строк Unicode бывают в JSON только внутри текста: кодами они безвредны и для скрипта
            var json = new JavaScriptSerializer().Serialize(new { mode, accent, theme }).Replace("<", "\\u003c").Replace(">", "\\u003e").Replace("\u2028", "\\u2028").Replace("\u2029", "\\u2029");
            return "if(location.origin==='https://drakkkkon.github.io'&&location.pathname.startsWith('/ilife/'))Object.defineProperty(window,'__HUBTREE__',{value:" + json + "});";
        }

        // Сообщение страницы «look:{тема, акцент, фон, тёмная}». Возвращает фон окна или null, если сообщение неправильное
        internal static Color? Told(string home, string json, string version, out bool dark)
        {
            dark = true; Dictionary<string, object> v;
            if (json.Length > 1024) return null;
            try { v = new JavaScriptSerializer().DeserializeObject(json) as Dictionary<string, object>; } catch { return null; }
            string theme = Text(v, "theme"), accent = Text(v, "accent"), bg = Text(v, "bg"); object d;
            if (!Word.IsMatch(theme) || !Hex.IsMatch(accent) || !Hex.IsMatch(bg)) return null;
            dark = v.TryGetValue("dark", out d) && d is bool && (bool)d;
            try
            {
                if (Directory.Exists(home))
                {
                    var dir = Path.Combine(home, "programs"); Directory.CreateDirectory(dir); var file = Path.Combine(dir, "ilife.state.json"); var part = file + ".part";
                    var time = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds;
                    File.WriteAllText(part, new JavaScriptSerializer().Serialize(new { v = 1, format = "hub-tree-theme", understands = 1, version, theme, accent, time }), new UTF8Encoding(false));
                    if (File.Exists(file)) File.Replace(part, file, null); else File.Move(part, file);
                }
            }
            catch { }   // запись справочная: оформление от неё не зависит
            return ColorTranslator.FromHtml(bg);
        }

        internal static void SelfTest()
        {
            var home = Path.Combine(Path.GetTempPath(), "hub-look-qa-" + Guid.NewGuid().ToString("N")); bool dark;
            Action<bool, string> must = (ok, what) => { if (!ok) throw new Exception(what); };
            var good = "{\"theme\":\"light\",\"accent\":\"#614df7\",\"bg\":\"#ffffff\",\"dark\":false}";
            try
            {
                must(Script(home) == null, "Папки нет: темы нет"); must(Told(home, good, "1", out dark).HasValue && !dark && !Directory.Exists(home), "Без Hub ничего не создаётся");
                Directory.CreateDirectory(Path.Combine(home, "programs")); var choice = Path.Combine(home, "programs", "ilife.json"); var theme = Path.Combine(home, "theme.json");
                File.WriteAllText(theme, "{\"format\":\"hub-tree-theme\",\"v\":1,\"name\":\"</script>'\\u2028alert(1)//\",\"look\":{\"theme\":\"light\"}}", new UTF8Encoding(false));
                must(Script(home) == null, "Выбора нет"); File.WriteAllText(choice, "{\"mode\":\"own\"}"); must(Script(home) == null, "Своё оформление");
                File.WriteAllText(choice, "{\"mode\":\"shared\",\"accent\":\"url(x)\"}"); var s = Script(home);
                must(s != null && s.Contains("\"mode\":\"shared\"") && s.Contains("\"accent\":\"\"") && !s.Contains("</script>") && s.IndexOf('\u2028') < 0 && s.Contains("__HUBTREE__"), "Общая тема передана безопасно");
                File.WriteAllText(theme, "{\"format\":"); must(Script(home) == null, "Обрывок файла"); File.WriteAllText(theme, "{\"a\":\"" + new string('x', Limit) + "\"}"); must(Script(home) == null, "Слишком большой файл");
                must(Told(home, "{\"theme\":\"../x\",\"accent\":\"#614df7\",\"bg\":\"#ffffff\"}", "1", out dark) == null, "Неправильное имя темы"); must(!File.Exists(Path.Combine(home, "programs", "ilife.state.json")), "Неправильное не записано");
                must(Told(home, good, "2.99.4", out dark).HasValue && Told(home, good, "2.99.4", out dark).HasValue, "Сообщение принято"); var v = Read(Path.Combine(home, "programs", "ilife.state.json"));
                must(Text(v, "format") == "hub-tree-theme" && Text(v, "theme") == "light" && Text(v, "version") == "2.99.4" && Convert.ToInt32(v["understands"]) == 1, "Состояние записано");
            }
            finally { if (Directory.Exists(home)) Directory.Delete(home, true); }
        }
    }
}
