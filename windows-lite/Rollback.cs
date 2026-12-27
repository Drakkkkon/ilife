using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace ILifeLite
{
    // Возврат прежней версии программы. Установщик перед обновлением складывает старые файлы в <данные>\previous.
    // Записи iLife (папка WebView2) здесь не читаются и не меняются. Класс не использует WebView2: он работает и при повреждённой установке.
    // Не удалось ни поставить прежнюю версию, ни вернуть текущую
    internal sealed class RestoreFailedException : IOException
    {
        internal readonly string Copy;
        internal RestoreFailedException(string copy, Exception why) : base(why.Message, why) { Copy = copy; }
    }
    // Коды --rollback-apply: 0 версия возвращена; 1 не возвращена, текущая на месте и сверена; 2 неверный вызов; 5 текущую вернуть не удалось.
    internal static class Rollback
    {
        internal const string Exe = "iLifeLite.exe";
        internal static bool IsTest { get { return File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "test.flag")); } }
        // Только проверочная программа: второе «устройство» для проверки облака (ILIFE_TEST_DEVICE=2). Рабочая iLife переменную не читает.
        internal static readonly string Device = IsTest && Environment.GetEnvironmentVariable("ILIFE_TEST_DEVICE") == "2" ? " 2" : "";
        internal static string DataDir(bool test) { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), test ? "iLife 3.0 Test" + Device : "iLife Lite"); }
        internal static string PreviousVersion(string dataDir)
        {
            try {
                var p = Path.Combine(dataDir, "previous");
                if (!File.Exists(Path.Combine(p, "program", Exe))) return null;
                var v = File.ReadAllText(Path.Combine(p, "version.txt")).Trim();
                return System.Text.RegularExpressions.Regex.IsMatch(v, @"^[0-9A-Za-z.\-]{1,40}$") && v != "old" ? v : "прежняя";
            } catch { return null; }
        }
        // Запущенный файл заменить нельзя: копия программы из временной папки ждёт закрытия и меняет файлы.
        internal static bool Start(IWin32Window owner)
        {
            bool test = IsTest; var data = DataDir(test); var v = PreviousVersion(data);
            if (v == null) { MessageBox.Show(owner, "Прежней версии на этом компьютере нет. Она появится после первого обновления.", "iLife"); return false; }
            if (MessageBox.Show(owner, "Вернуть версию программы " + v + " вместо " + Updater.Current + "?\n\nЗаписи останутся на месте. Вернуться обратно можно этой же командой.", "iLife", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return false;
            var tmp = Path.Combine(Path.GetTempPath(), "iLife-rollback-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(tmp);
            var copy = Path.Combine(tmp, "iLifeRollback.exe"); File.Copy(Application.ExecutablePath, copy);
            Process.Start(new ProcessStartInfo(copy, "--rollback-apply \"" + AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/') + "\" \"" + data + "\" " + (test ? "test" : "main")) { UseShellExecute = false });
            return true;
        }
        internal static int Apply(string[] args)
        {
            int at = Array.IndexOf(args, "--rollback-apply"); if (at < 0 || args.Length < at + 4) return 2;
            string dir = args[at + 1], data = args[at + 2]; bool test = args[at + 3] == "test";
            try {
                var v = Swap(dir, data, 30000);
                if (!Register(v, test)) MessageBox.Show("Версия " + v + " возвращена и работает. В списке программ Windows мог остаться прежний номер.", "iLife", MessageBoxButtons.OK, MessageBoxIcon.Information);
                Process.Start(new ProcessStartInfo(Path.Combine(dir, Exe)) { UseShellExecute = true, WorkingDirectory = dir }); return 0;
            } catch (RestoreFailedException ex) {
                MessageBox.Show("Прежнюю версию поставить не удалось, и текущую вернуть тоже. iLife может не запускаться. Записи не изменены.\n\nЗапустите установщик iLife ещё раз.\nКопия текущей версии: " + ex.Copy + "\n\n" + ex.Message, "iLife", MessageBoxButtons.OK, MessageBoxIcon.Error); return 5;
            } catch (Exception ex) { MessageBox.Show("Прежняя версия не возвращена, текущая осталась на месте.\n\n" + ex.Message, "iLife", MessageBoxButtons.OK, MessageBoxIcon.Warning); return 1; }
        }
        private static bool Register(string version, bool test)
        {
            try { using (var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\kz.drakkkkon.ilifelite" + (test ? ".test" : ""), true)) { if (k == null) return false; k.SetValue("DisplayVersion", version); return (k.GetValue("DisplayVersion") as string) == version; } } catch { return false; }
        }
        // Текущая и прежняя версии меняются местами. Любой сбой возвращает всё как было.
        internal static string Swap(string dir, string dataDir, int waitMs)
        {
            var prev = Path.Combine(dataDir, "previous"); var from = Path.Combine(prev, "program"); var version = PreviousVersion(dataDir);
            if (version == null) throw new FileNotFoundException("Копия прежней версии не найдена.");
            var target = Path.Combine(dir, Exe); if (!File.Exists(target)) throw new FileNotFoundException("Папка программы не найдена.");
            // копия, которая лежала неделями, могла испортиться: сначала сверка со списком сумм от установщика
            var list = Path.Combine(prev, "program.sha256"); VerifyList(from, list); var listWas = File.ReadAllText(list, Encoding.Unicode);
            var limit = DateTime.UtcNow.AddMilliseconds(waitMs);
            while (true) { try { using (File.Open(target, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { } break; } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { if (DateTime.UtcNow > limit) throw new IOException("Программа ещё открыта. Закройте её и повторите."); Thread.Sleep(300); } }
            string current; try { current = FileVersionInfo.GetVersionInfo(target).FileVersion; current = String.Join(".", current.Split('.').Take(3)); } catch { current = Updater.Current; }
            var keep = Path.Combine(prev, "swap-" + Guid.NewGuid().ToString("N"));
            // сначала полная копия текущей версии; не получилась — ничего не меняем
            string listNow;
            try { CopyTree(dir, keep); Verify(dir, keep); listNow = MakeList(keep); }
            catch { try { Directory.Delete(keep, true); } catch { } throw; }
            var old = Path.Combine(prev, "old-" + Guid.NewGuid().ToString("N")); var number = Path.Combine(prev, "version.txt"); var was = File.ReadAllText(number);
            try {
                ReplaceWith(from, dir, keep);
                Step("commit");
                Directory.Move(from, old); Directory.Move(keep, from); File.WriteAllText(number, current); File.WriteAllText(list, listNow, Encoding.Unicode);
            } catch (Exception why) {
                try {
                    // копии возвращаются на свои места, затем файлы программы; успех — только после сверки
                    if (Directory.Exists(old)) { if (Directory.Exists(from)) Directory.Move(from, keep); Directory.Move(old, from); File.WriteAllText(number, was); File.WriteAllText(list, listWas, Encoding.Unicode); }
                    ReplaceWith(keep, dir, from);
                } catch (Exception) { throw new RestoreFailedException(Directory.Exists(keep) ? keep : from, why); }
                try { Directory.Delete(keep, true); } catch { }
                throw;
            }
            try { Directory.Delete(old, true); } catch { }
            return version;
        }
        internal static Action<string> Step = x => { };   // только для самопроверки: вызвать отказ на выбранном шаге
        // каждый файл source есть в dir и совпадает побайтно
        private static void Verify(string source, string dir)
        {
            using (var h = System.Security.Cryptography.SHA256.Create()) {
                Func<string, string> sum = f => { using (var s = File.OpenRead(f)) return BitConverter.ToString(h.ComputeHash(s)); };
                foreach (var r in Files(source)) { var p = Path.Combine(dir, r); if (!File.Exists(p) || sum(p) != sum(Path.Combine(source, r))) throw new IOException("Файл не совпал с копией: " + r); }
            }
        }
        // Список сумм в том же виде, что у установщика (sums.nsh): UTF-16, «<sha256> *program\путь», в конце «#end <число файлов>».
        internal static string MakeList(string root)
        {
            var text = new StringBuilder("#sha256\r\n"); int n = 0;
            using (var h = System.Security.Cryptography.SHA256.Create())
                foreach (var f in Files(root)) { using (var s = File.OpenRead(Path.Combine(root, f))) text.Append(BitConverter.ToString(h.ComputeHash(s)).Replace("-", "").ToLowerInvariant()); text.Append(" *program\\").Append(f.Replace(Path.DirectorySeparatorChar, '\\')).Append("\r\n"); n++; }
            return text.Append("#end ").Append(n).Append("\r\n").ToString();
        }
        internal static void VerifyList(string root, string list)
        {
            if (!File.Exists(list)) throw new InvalidDataException("У копии прежней версии нет списка SHA-256, её целостность проверить нельзя. Ничего не изменено.");
            Func<string, string[]> lines = t => t.TrimStart('\uFEFF').Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries).OrderBy(x => x, StringComparer.OrdinalIgnoreCase).ToArray();
            string[] want = lines(File.ReadAllText(list, Encoding.Unicode)), got = lines(MakeList(root));
            if (!want.SequenceEqual(got, StringComparer.OrdinalIgnoreCase)) throw new InvalidDataException("Копия прежней версии испорчена: SHA-256 не совпал. Ничего не изменено. " + (got.Except(want, StringComparer.OrdinalIgnoreCase).Concat(want.Except(got, StringComparer.OrdinalIgnoreCase)).Where(x => x[0] != '#').Select(x => x.Substring(66)).FirstOrDefault() ?? ""));
        }
        // убираются только файлы известной версии (known): посторонние файлы в папке программы не трогаем
        private static void ReplaceWith(string source, string dir, string known)
        {
            foreach (var r in Files(known)) { var p = Path.Combine(dir, r); if (!File.Exists(Path.Combine(source, r)) && File.Exists(p)) File.Delete(p); }
            foreach (var r in Files(source)) { var p = Path.Combine(dir, r); Directory.CreateDirectory(Path.GetDirectoryName(p)); Step(p); File.Copy(Path.Combine(source, r), p, true); }
            Verify(source, dir);
            foreach (var r in Files(known)) if (!File.Exists(Path.Combine(source, r)) && File.Exists(Path.Combine(dir, r))) throw new IOException("Остался лишний файл: " + r);
        }
        private static List<string> Files(string root)
        {
            int n = root.TrimEnd('\\', '/').Length + 1;
            return Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories).Select(f => f.Substring(n)).ToList();
        }
        private static void CopyTree(string from, string to)
        {
            foreach (var r in Files(from)) { var p = Path.Combine(to, r); Directory.CreateDirectory(Path.GetDirectoryName(p)); File.Copy(Path.Combine(from, r), p, true); }
        }
        internal static void SelfTest()
        {
            var root = Path.Combine(Path.GetTempPath(), "ilife-rollback-qa-" + Guid.NewGuid().ToString("N"));
            Func<string, string> P = r => Path.Combine(root, r.Replace('/', Path.DirectorySeparatorChar));
            Action<string, string> W = (r, t) => { Directory.CreateDirectory(Path.GetDirectoryName(P(r))); File.WriteAllText(P(r), t); };
            Action<string, string> Is = (r, t) => { var got = File.Exists(P(r)) ? File.ReadAllText(P(r)) : null; if (got != t) throw new Exception(r + ": " + (got ?? "нет")); };
            try {
                W("app/" + Exe, "new"); W("app/new.dll", "n"); W("app/site/a.js", "n"); W("app/my.txt", "user"); W("data/WebView2/db", "records");
                W("data/previous/program/" + Exe, "old"); W("data/previous/program/old.dll", "o"); W("data/previous/version.txt", "2.16.0"); var sums = P("data/previous/program.sha256");
                Action<string> Refused = what => { bool no = false; try { Swap(P("app"), P("data"), 100); } catch (InvalidDataException) { no = true; } if (!no) throw new Exception("принята копия: " + what); Is("app/" + Exe, "new"); Is("app/new.dll", "n"); Is("app/old.dll", null); if (Directory.GetDirectories(P("data/previous")).Length != 1) throw new Exception("остались папки: " + what); };
                Refused("без списка сумм"); File.WriteAllText(sums, MakeList(P("data/previous/program")), Encoding.Unicode);
                W("data/previous/program/old.dll", "x"); Refused("порча с тем же размером"); W("data/previous/program/old.dll", "o");
                W("data/previous/program/lishnij", "x"); Refused("лишний файл"); File.Delete(P("data/previous/program/lishnij"));
                var whole = File.ReadAllText(sums, Encoding.Unicode); File.WriteAllText(sums, whole.Substring(0, whole.Length - 9), Encoding.Unicode); Refused("обрезанный список"); File.WriteAllText(sums, whole, Encoding.Unicode);
                if (Swap(P("app"), P("data"), 100) != "2.16.0") throw new Exception("version");
                Is("app/" + Exe, "old"); Is("app/old.dll", "o"); Is("app/new.dll", null); Is("app/site/a.js", null); Is("data/WebView2/db", "records");
                Is("data/previous/program/" + Exe, "new"); Is("data/previous/program/my.txt", "user"); VerifyList(P("data/previous/program"), sums);
                Swap(P("app"), P("data"), 100); Is("app/" + Exe, "new"); Is("app/new.dll", "n"); Is("app/site/a.js", "n"); Is("app/old.dll", null); Is("app/my.txt", "user");
                using (File.Open(P("app/" + Exe), FileMode.Open, FileAccess.Read, FileShare.None)) { bool stopped = false; try { Swap(P("app"), P("data"), 50); } catch (IOException) { stopped = true; } if (!stopped) throw new Exception("open file replaced"); }
                Is("app/" + Exe, "new"); Is("data/WebView2/db", "records");
                // отказ в середине и в самом конце: текущая версия возвращается целиком, копия прежней цела
                W("data/previous/version.txt", "2.16.0");
                foreach (var where in new[] { "old.dll", "commit" }) {
                    Step = x => { if (x.EndsWith(where)) throw new IOException("отказ: " + where); };
                    bool failed = false; try { Swap(P("app"), P("data"), 100); } catch (RestoreFailedException) { throw; } catch (IOException) { failed = true; } if (!failed) throw new Exception("нет отказа " + where);
                    Step = x => { };
                    Is("app/" + Exe, "new"); Is("app/new.dll", "n"); Is("app/site/a.js", "n"); Is("app/old.dll", null); Is("app/my.txt", "user");
                    Is("data/previous/program/" + Exe, "old"); Is("data/previous/program/old.dll", "o"); Is("data/previous/version.txt", "2.16.0"); Is("data/WebView2/db", "records"); VerifyList(P("data/previous/program"), sums);
                    if (Directory.GetDirectories(P("data/previous")).Length != 1) throw new Exception("остались временные папки");
                }
                // отказал и возврат: это отдельная ошибка, копия текущей версии остаётся
                int n = 0; Step = x => { if (++n > 1) throw new IOException("отказ записи"); }; string copy = null;
                try { Swap(P("app"), P("data"), 100); } catch (RestoreFailedException e) { copy = e.Copy; } finally { Step = x => { }; }
                if (copy == null || File.ReadAllText(Path.Combine(copy, Exe)) != "new" || !File.Exists(Path.Combine(copy, "new.dll"))) throw new Exception("ложный возврат");
                Is("data/WebView2/db", "records");
            } finally { Step = x => { }; if (Directory.Exists(root)) Directory.Delete(root, true); }
        }
    }
}
