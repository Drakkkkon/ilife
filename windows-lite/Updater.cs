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
using System.Text.RegularExpressions;

namespace ILifeLite
{
    // Оболочка Windows обновляется отдельно от сайта. Только опубликованные релизы iLife.
    internal sealed class Updater
    {
        private const string UpdateUrl = "https://github.com/Drakkkkon/ilife/releases/latest/download/update.json";
        private readonly Form owner;
        private readonly string dataDir;
        private readonly Action quit;
        private bool busy;
        private System.Windows.Forms.Timer timer;
        public static string Current { get { return typeof(Updater).Assembly.GetName().Version.ToString(3); } }
        public Updater(Form owner, string dataDir, Action quit) { this.owner = owner; this.dataDir = dataDir; this.quit = quit; }
        internal sealed class Manifest { public string Version, Url, Sha, Notes; public long Size; }
        private string SkipFile { get { return Path.Combine(dataDir, "skip.txt"); } }
        public void StartTimer()
        {
            var first = new System.Windows.Forms.Timer { Interval = 25000 };
            first.Tick += (s, e) => { first.Stop(); first.Dispose(); Check(false); };
            first.Start();
            timer = new System.Windows.Forms.Timer { Interval = 6 * 3600 * 1000 };
            timer.Tick += (s, e) => Check(false);
            timer.Start();
        }
        internal static bool Newer(string a, string b)
        {
            Version x, y;
            return Version.TryParse(a,out x) && Version.TryParse(b,out y) && x > y;
        }
        internal static Manifest ParseManifest(string json)
        {
            var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
            var m = new Manifest { Version=Convert.ToString(d["version"]), Url=Convert.ToString(d["url"]),
                Sha=Convert.ToString(d["sha256"]).ToLowerInvariant(), Size=Convert.ToInt64(d["size"]),
                Notes=d.ContainsKey("notes")?Convert.ToString(d["notes"]):"" };
            Uri u;
            if (!Regex.IsMatch(m.Version,@"^[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}$") ||
                !Uri.TryCreate(m.Url, UriKind.Absolute, out u) || u.Scheme!="https" || u.Host!="github.com" ||
                !u.IsDefaultPort || !string.IsNullOrEmpty(u.UserInfo) || !string.IsNullOrEmpty(u.Query) || !string.IsNullOrEmpty(u.Fragment) ||
                u.AbsolutePath!="/Drakkkkon/ilife/releases/download/v"+m.Version+"/iLife_Desktop_Setup_v"+m.Version+".exe" ||
                !Regex.IsMatch(m.Sha,"^[a-f0-9]{64}$") || m.Size<=0 || m.Size>200000000)
                throw new InvalidDataException("Недопустимый манифест обновления iLife.");
            return m;
        }
        private async Task<Manifest> Latest()
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            using (var wc = new WebClient())
            {
                wc.Encoding=Encoding.UTF8;
                wc.Headers[HttpRequestHeader.CacheControl]="no-cache";
                return ParseManifest(await wc.DownloadStringTaskAsync(UpdateUrl+"?t="+DateTime.UtcNow.Ticks));
            }
        }
        internal static bool Verify(string file, Manifest m)
        {
            if (new FileInfo(file).Length!=m.Size) return false;
            using(var sha=SHA256.Create()) using(var fs=File.OpenRead(file))
                return string.Equals(BitConverter.ToString(sha.ComputeHash(fs)).Replace("-",""),m.Sha,StringComparison.OrdinalIgnoreCase);
        }
        internal static void SelfTest()
        {
            var file=Path.GetTempFileName();
            try {
                File.WriteAllBytes(file,new byte[]{1,2,3});
                string sha;
                using(var hash=SHA256.Create()) sha=BitConverter.ToString(hash.ComputeHash(new byte[]{1,2,3})).Replace("-","").ToLowerInvariant();
                var json=new JavaScriptSerializer().Serialize(new { version="9.9.9", url="https://github.com/Drakkkkon/ilife/releases/download/v9.9.9/iLife_Desktop_Setup_v9.9.9.exe", sha256=sha, size=3 });
                var m=ParseManifest(json);
                if(!Verify(file,m)||!Newer(m.Version,Current)||Newer(Current,Current))throw new Exception("Valid manifest rejected");
                File.WriteAllBytes(file,new byte[]{1,2,4});
                if(Verify(file,m))throw new Exception("Tampered file accepted");
                bool reject=false;
                try{ParseManifest(json.Replace("github.com","example.com"));}catch(InvalidDataException){reject=true;}
                if(!reject)throw new Exception("Untrusted URL accepted");
            }finally{File.Delete(file);}
        }
        private static string Stage(Manifest m)
        {
            var dir=Path.Combine(Path.GetTempPath(),"iLifeLite-update",Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            return Path.Combine(dir,"iLife_Desktop_Setup_v"+m.Version+".exe");
        }
        private void LaunchVerified(string file, Manifest m)
        {
            if(!Verify(file,m)) throw new InvalidDataException("Размер или SHA-256 не совпадает с официальным релизом. Установка отменена.");
            if(MessageBox.Show(owner,"Проверка SHA-256 пройдена. Установить iLife Desktop "+m.Version+" поверх текущей "+Current+"?\n\nПрограмма закроется и откроется мастер установки. Папка пользовательских данных не заменяется.","iLife — обновление",MessageBoxButtons.OKCancel,MessageBoxIcon.Information)!=DialogResult.OK){File.Delete(file);return;}
            // Снова проверяем после диалога, запускаем только проверенную копию.
            if(!Verify(file,m)) throw new InvalidDataException("Файл изменился. Установка отменена.");
            Process.Start(new ProcessStartInfo(file){UseShellExecute=true});quit();
        }
        public async void Status(Action<string,string,string> report)
        {
            if(busy){report(Current,"","Обновление уже проверяется или устанавливается.");return;}
            busy=true;
            try{report(Current,"","Проверка облака…");var m=await Latest();report(Current,m.Version,Newer(m.Version,Current)?"Доступно обновление.":"Установлена актуальная версия.");}
            catch(Exception ex){HubSdk.Report("update_check",ex);report(Current,"","Не удалось проверить облако: "+ex.Message);}
            finally{busy=false;}
        }
        public async void Check(bool manual)
        {
            if(busy)return;busy=true;string file=null;
            try{
                var m=await Latest();
                if(!Newer(m.Version,Current)){if(manual)MessageBox.Show(owner,"Установлена актуальная версия "+Current+".","iLife");return;}
                if(!manual){try{if(File.ReadAllText(SkipFile).Trim()==m.Version)return;}catch{}}
                var ans=MessageBox.Show(owner,"Доступна версия "+m.Version+" (сейчас "+Current+").\n\n"+m.Notes+"\n\nСкачать официальное обновление?","iLife",MessageBoxButtons.YesNoCancel,MessageBoxIcon.Question);
                if(ans==DialogResult.Cancel){Directory.CreateDirectory(dataDir);File.WriteAllText(SkipFile,m.Version);return;}
                if(ans!=DialogResult.Yes)return;
                file=Stage(m);owner.Text="iLife — скачивание обновления…";
                using(var wc=new WebClient())await wc.DownloadFileTaskAsync(m.Url,file);
                LaunchVerified(file,m);
                file=null;
            }catch(Exception ex){HubSdk.Report(file==null?"update_check":"update_install",ex);if(manual)MessageBox.Show(owner,"Не удалось обновить программу.\n\n"+ex.Message,"iLife",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
            finally{owner.Text="iLife";busy=false;if(file!=null)try{File.Delete(file);}catch{}}
        }
        public async void Manual()
        {
            if(busy)return; string chosen;
            using(var dlg=new OpenFileDialog{Title="Выберите скачанный установщик iLife",Filter="Установщик iLife (*.exe)|*.exe",CheckFileExists=true,Multiselect=false,RestoreDirectory=true})
            {if(dlg.ShowDialog(owner)!=DialogResult.OK)return;chosen=dlg.FileName;}
            busy=true;string file=null;
            try{
                var m=await Latest();
                if(!Newer(m.Version,Current))throw new InvalidOperationException("Нет более новой официальной версии. Повторная установка или откат через обновление не допускаются.");
                if(!Verify(chosen,m))throw new InvalidDataException("Этот файл не соответствует размеру и SHA-256 актуального официального установщика. Скачайте актуальный релиз iLife.");
                file=Stage(m);File.Copy(chosen,file,false);
                LaunchVerified(file,m);file=null;
            }catch(Exception ex){HubSdk.Report("update_install",ex);MessageBox.Show(owner,"Файл не запущен.\n\n"+ex.Message,"iLife — ручное обновление",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
            finally{busy=false;if(file!=null)try{File.Delete(file);}catch{}}
        }
    }
}
