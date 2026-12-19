using System;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Diagnostics;
using System.Collections.Generic;

namespace ILifeLite
{
    // Обновление самой оболочки (сайт и так обновляется сам): раз в 6 часов смотрим update.json в репозитории iLife.
    // В нём version, url (установщик iLife_Lite_Setup_vX.Y.Z.exe), sha256, size. Скачанное сверяем и запускаем мастер установки.
    internal sealed class Updater
    {
        private const string UpdateUrl = "https://github.com/Drakkkkon/ilife/releases/latest/download/update.json";
        private readonly Form owner;
        private readonly string dataDir;
        private bool busy;
        private readonly Action quit;
        private System.Windows.Forms.Timer timer;

        public Updater(Form owner, string dataDir, Action quit) { this.owner = owner; this.dataDir = dataDir; this.quit = quit; }

        public void StartTimer()
        {
            var first = new System.Windows.Forms.Timer { Interval = 25000 };
            first.Tick += (s, e) => { first.Stop(); Check(false); };
            first.Start();
            timer = new System.Windows.Forms.Timer { Interval = 6 * 3600 * 1000 };
            timer.Tick += (s, e) => Check(false);
            timer.Start();
        }

        private static bool Newer(string a, string b)
        {
            Version x, y;
            if (!Version.TryParse(a, out x) || !Version.TryParse(b, out y)) return false;
            return x > y;
        }

        private string SkipFile { get { return Path.Combine(dataDir, "skip.txt"); } }

        public async void Check(bool manual)
        {
            if (busy) return;
            busy = true;
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                string current = typeof(Updater).Assembly.GetName().Version.ToString(3);
                string json;
                using (var wc = new WebClient())
                {
                    wc.Encoding = Encoding.UTF8;
                    wc.Headers[HttpRequestHeader.CacheControl] = "no-cache";
                    json = await wc.DownloadStringTaskAsync(UpdateUrl + "?t=" + DateTime.UtcNow.Ticks);
                }
                var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
                string ver = Convert.ToString(d["version"]), url = Convert.ToString(d["url"]), sha = Convert.ToString(d["sha256"]).ToLowerInvariant();
                long size = d.ContainsKey("size") ? Convert.ToInt64(d["size"]) : 0;
                string notes = d.ContainsKey("notes") ? Convert.ToString(d["notes"]) : "";
                if (!Newer(ver, current))
                {
                    if (manual) MessageBox.Show(owner, "У вас последняя версия программы (" + current + ").", "iLife", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                if (!Uri.TryCreate(url,UriKind.Absolute,out var u) || u.Scheme!="https" || u.Host!="github.com" || !u.AbsolutePath.StartsWith("/Drakkkkon/ilife/releases/download/",StringComparison.Ordinal) || !System.Text.RegularExpressions.Regex.IsMatch(sha,"^[a-f0-9]{64}$") || size<=0 || size>200000000) throw new Exception("Недопустимый манифест обновления");
                if (!manual) { try { if (File.ReadAllText(SkipFile).Trim() == ver) return; } catch { } }
                var ask = MessageBox.Show(owner, "Вышла новая версия программы iLife Lite " + ver + " (у вас " + current + ").\n\n" + (notes.Length > 0 ? notes + "\n\n" : "") + "Сам iLife уже обновился. Это обновление оболочки программы для Windows.\n\nСкачать и установить?\n\nДа — скачать и установить, Нет — позже, Отмена — пропустить эту версию.", "iLife", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question);
                if (ask == DialogResult.Cancel) { Directory.CreateDirectory(dataDir); File.WriteAllText(SkipFile, ver); return; }
                if (ask != DialogResult.Yes) return;
                string dir = Path.Combine(Path.GetTempPath(), "iLifeLite-update");
                Directory.CreateDirectory(dir);
                string file = Path.Combine(dir, "iLife_Lite_Setup_v" + ver + ".exe");
                owner.Text = "iLife — скачиваю обновление…";
                using (var wc = new WebClient()) await wc.DownloadFileTaskAsync(url, file);
                owner.Text = "iLife";
                string got;
                using (var sha256 = SHA256.Create())
                using (var fs = File.OpenRead(file)) got = BitConverter.ToString(sha256.ComputeHash(fs)).Replace("-", "").ToLowerInvariant();
                if (got != sha || (size > 0 && new FileInfo(file).Length != size))
                {
                    File.Delete(file);
                    throw new Exception("файл повреждён при загрузке (не совпала контрольная сумма)");
                }
                if (MessageBox.Show(owner, "Обновление скачано. Сейчас iLife закроется и откроется мастер установки. Ваши данные сохранятся.", "iLife", MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK) return;
                Process.Start(new ProcessStartInfo(file) { UseShellExecute = true });
                quit();
            }
            catch (Exception ex)
            {
                owner.Text = "iLife";
                if (manual) MessageBox.Show(owner, "Не удалось проверить или скачать обновление.\n\n" + ex.Message, "iLife", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            finally { busy = false; }
        }
    }
}
