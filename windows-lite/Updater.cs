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
    // Обновление программы: только опубликованные релизы Drakkkkon/ilife на GitHub, только по https, размер и SHA-256 из update.json.
    // SHA-256 защищает от повреждения и подмены файла по дороге, но не доказывает, кто выпустил релиз: см. docs/release/OBNOVLENIYA.md.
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
        // Куда разрешено ходить за манифестом и файлом: GitHub и его хранилище. Проверка меняет правило только в SelfTest.
        internal static Func<Uri,bool> Allowed = u => u.Scheme=="https" && u.IsDefaultPort && string.IsNullOrEmpty(u.UserInfo) &&
            (u.Host=="github.com" || u.Host.EndsWith(".githubusercontent.com",StringComparison.OrdinalIgnoreCase));
        internal static int TimeoutMs = 30000;
        // Скачивает ровно size байт (0 — не больше limit). Переадресация проверяется на каждом шаге. Неполный файл удаляется.
        internal static void Fetch(string url, string file, long size, long limit, Action<long> progress, Func<bool> cancelled)
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            var u=new Uri(url); bool done=false;
            try {
                for(int hop=0;;hop++){
                    if(!Allowed(u)) throw new InvalidDataException("Адрес обновления не входит в список разрешённых: "+u.Host);
                    var rq=(HttpWebRequest)WebRequest.Create(u); rq.AllowAutoRedirect=false; rq.Timeout=TimeoutMs; rq.ReadWriteTimeout=TimeoutMs; rq.UserAgent="iLife-Desktop/"+Current; rq.CachePolicy=new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
                    using(var rs=(HttpWebResponse)rq.GetResponse()){
                        int code=(int)rs.StatusCode;
                        if(code>=300&&code<400){ var to=rs.Headers["Location"]; if(hop>=5||string.IsNullOrEmpty(to)) throw new WebException("Слишком много переадресаций."); u=new Uri(u,to); continue; }
                        if(code!=200) throw new WebException("Сервер ответил кодом "+code+".");
                        long max=size>0?size:limit, got=0; if(rs.ContentLength>max||size>0&&rs.ContentLength>=0&&rs.ContentLength!=size) throw new InvalidDataException("Размер файла на сервере не совпадает с манифестом.");
                        using(var from=rs.GetResponseStream()) using(var to=new FileStream(file,FileMode.Create,FileAccess.Write,FileShare.None)){
                            var buf=new byte[81920]; int n;
                            while((n=from.Read(buf,0,buf.Length))>0){ if(cancelled!=null&&cancelled()) throw new OperationCanceledException(); got+=n; if(got>max) throw new InvalidDataException("Файл больше, чем указано в манифесте."); to.Write(buf,0,n); if(progress!=null) progress(got); }
                            to.Flush(true);
                        }
                        if(size>0&&got!=size||rs.ContentLength>=0&&got!=rs.ContentLength) throw new IOException("Связь прервалась, файл скачан не полностью.");
                        done=true; return;
                    }
                }
            } finally { if(!done) try{File.Delete(file);}catch{} }
        }
        // Обрыв связи — до трёх попыток. Отмена, чужой адрес и неверный размер не повторяются.
        internal static void Download(Manifest m, string file, Action<long> progress, Func<bool> cancelled, int pauseMs)
        {
            for(int n=1;;n++){
                try{ Fetch(m.Url,file,m.Size,0,progress,cancelled); if(!Verify(file,m)){ File.Delete(file); throw new InvalidDataException("Контрольная сумма не совпала. Файл удалён, прежняя версия осталась."); } return; }
                catch(Exception ex) when(n<3&&(ex is IOException&&!(ex is InvalidDataException)||ex is WebException)){ if(cancelled!=null&&cancelled()) throw new OperationCanceledException(); System.Threading.Thread.Sleep(pauseMs*n); }
            }
        }
        private Task<Manifest> Latest()
        {
            return Task.Run(()=>{ var tmp=Path.GetTempFileName(); try{ Fetch(UpdateUrl+"?t="+DateTime.UtcNow.Ticks,tmp,0,65536,null,null); return ParseManifest(File.ReadAllText(tmp,Encoding.UTF8)); }finally{ try{File.Delete(tmp);}catch{} } });
        }
        internal static bool Verify(string file, Manifest m)
        {
            if (new FileInfo(file).Length!=m.Size) return false;
            using(var sha=SHA256.Create()) using(var fs=File.OpenRead(file))
                return string.Equals(BitConverter.ToString(sha.ComputeHash(fs)).Replace("-",""),m.Sha,StringComparison.OrdinalIgnoreCase);
        }
        internal static void SelfTest()
        {
            var file=Path.GetTempFileName(); var allowed=Allowed; var body=new byte[200000]; new Random(7).NextBytes(body); string sha; using(var h=SHA256.Create()) sha=BitConverter.ToString(h.ComputeHash(body)).Replace("-","").ToLowerInvariant();
            Func<object,string> J=o=>new JavaScriptSerializer().Serialize(o);
            Action<bool,string> A=(ok,t)=>{ if(!ok) throw new Exception(t); };
            Action<Type,Action,string> Bad=(type,act,t)=>{ try{act();}catch(Exception e){ if(type.IsInstanceOfType(e)) return; throw new Exception(t+": "+e.GetType().Name+" "+e.Message); } throw new Exception(t+": не отклонено"); };
            string good="https://github.com/Drakkkkon/ilife/releases/download/v9.9.9/iLife_Desktop_Setup_v9.9.9.exe";
            var srv=new System.Net.Sockets.TcpListener(IPAddress.Loopback,0); srv.Start(); int port=((IPEndPoint)srv.LocalEndpoint).Port, hits=0; string root="http://127.0.0.1:"+port; bool run=true;
            var th=new System.Threading.Thread(()=>{ while(run) try{ using(var c=srv.AcceptTcpClient()) using(var s=c.GetStream()){ var rd=new StreamReader(s,Encoding.ASCII); var line=rd.ReadLine()??""; string x; while(!string.IsNullOrEmpty(x=rd.ReadLine())){} hits++; var path=line.Split(' ').Length>1?line.Split(' ')[1]:""; string head="HTTP/1.1 200 OK\r\nContent-Length: "+body.Length; int len=body.Length; var data=body;
                if(path=="/cut"||path=="/once"&&hits==1) len=body.Length/2; if(path=="/away") {head="HTTP/1.1 302 Found\r\nLocation: http://example.com/x\r\nContent-Length: 0";len=0;} if(path=="/loop"){head="HTTP/1.1 302 Found\r\nLocation: /loop\r\nContent-Length: 0";len=0;} if(path=="/hop"){head="HTTP/1.1 302 Found\r\nLocation: /ok\r\nContent-Length: 0";len=0;} if(path=="/404"){head="HTTP/1.1 404 Not Found\r\nContent-Length: 0";len=0;} if(path=="/evil"){data=(byte[])body.Clone();data[5]^=1;} if(path=="/big") head="HTTP/1.1 200 OK";
                var hb=Encoding.ASCII.GetBytes(head+"\r\nConnection: close\r\n\r\n"); s.Write(hb,0,hb.Length); if(len>0) s.Write(data,0,len); if(path=="/big") s.Write(data,0,data.Length); s.Flush(); } }catch{} }){IsBackground=true}; th.Start();
            try {
                var json=J(new { version="9.9.9", url=good, sha256=sha, size=body.Length }); var m=ParseManifest(json);
                A(Newer(m.Version,Current)&&!Newer(Current,Current)&&!Newer("0.0.1",Current),"сравнение версий"); A(Newer("3.0.10","3.0.9")&&!Newer("3.0.0-rc.1",Current),"порядок версий");
                foreach(var u in new[]{good.Replace("github.com","example.com"),good.Replace("https","http"),good+"?x=1",good.Replace("github.com","github.com:444"),good.Replace("https://","https://a@"),good.Replace("Drakkkkon","Other"),good.Replace("v9.9.9.exe","v9.9.8.exe")}) Bad(typeof(InvalidDataException),()=>ParseManifest(J(new { version="9.9.9", url=u, sha256=sha, size=5 })),"адрес "+u);
                Bad(typeof(InvalidDataException),()=>ParseManifest(J(new { version="9.9.9", url=good, sha256="00", size=5 })),"сумма"); Bad(typeof(InvalidDataException),()=>ParseManifest(J(new { version="9.9.9", url=good, sha256=sha, size=0 })),"размер"); Bad(typeof(Exception),()=>ParseManifest("<html>"),"не JSON");
                Bad(typeof(InvalidDataException),()=>Fetch("https://example.com/x",file,1,0,null,null),"чужой адрес"); Bad(typeof(InvalidDataException),()=>Fetch(root+"/ok",file,1,0,null,null),"не https");
                Allowed=u=>u.Host=="127.0.0.1"; TimeoutMs=5000; long last=0;
                Func<string,Manifest> At=p=>new Manifest{Version="9.9.9",Url=root+p,Sha=sha,Size=body.Length};
                Download(At("/ok"),file,n=>last=n,null,1); A(Verify(file,At("/ok"))&&last==body.Length,"скачивание"); Download(At("/hop"),file,null,null,1); A(File.Exists(file),"переадресация внутри разрешённых");
                hits=0; Download(At("/once"),file,null,null,1); A(hits==2&&Verify(file,At("/once")),"повтор после обрыва");
                hits=0; Bad(typeof(Exception),()=>Download(At("/cut"),file,null,null,1),"обрыв"); A(hits==3&&!File.Exists(file),"после обрыва файл удалён, попыток "+hits);
                hits=0; Bad(typeof(InvalidDataException),()=>Download(At("/evil"),file,null,null,1),"подмена"); A(hits==1&&!File.Exists(file),"подменённый файл удалён");
                Bad(typeof(InvalidDataException),()=>Download(At("/away"),file,null,null,1),"переадресация наружу"); Bad(typeof(WebException),()=>Fetch(root+"/loop",file,1,0,null,null),"круг"); Bad(typeof(WebException),()=>Fetch(root+"/404",file,1,0,null,null),"404"); Bad(typeof(InvalidDataException),()=>Fetch(root+"/big",file,body.Length,0,null,null),"лишние данные");
                Bad(typeof(OperationCanceledException),()=>Download(At("/ok"),file,null,()=>true,1),"отмена"); A(!File.Exists(file),"после отмены файла нет");
                var dd=Path.Combine(Path.GetTempPath(),"ilife-diag-"+Guid.NewGuid().ToString("N")); Directory.CreateDirectory(dd);
                try{ var ini=Path.Combine(dd,"update-diagnostics.ini"); A(Unfinished(dd)==null,"без диагностики"); File.WriteAllText(ini,"[update]\r\ncode=5\r\nreason=Нет места.\r\n",Encoding.Unicode); A((Unfinished(dd)??"").Contains("Нет места."),"код 5 виден"); File.WriteAllText(ini,"[update]\r\ncode=4\r\nreason=x\r\n",Encoding.Unicode); A(Unfinished(dd)==null,"код 4 обновлению не мешает"); }finally{ Directory.Delete(dd,true); }
            } finally { Allowed=allowed; TimeoutMs=30000; run=false; srv.Stop(); try{File.Delete(file);}catch{} }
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
        // Окно скачивания с отменой. Прежняя версия работает, пока не запущен мастер установки.
        private async Task<bool> Pull(Manifest m, string file)
        {
            using(var f=new Form{Text="iLife — обновление "+m.Version,ClientSize=new System.Drawing.Size(420,120),FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false,StartPosition=owner.Visible?FormStartPosition.CenterParent:FormStartPosition.CenterScreen,AutoScaleMode=AutoScaleMode.Dpi})
            {
                var label=new Label{Left=16,Top=14,Width=388,Text="Скачивание…"}; var bar=new ProgressBar{Left=16,Top=40,Width=388,Height=18,Maximum=1000}; var no=new Button{Text="Отмена",Left=304,Top=76,Width=100,Height=30}; bool stop=false; long got=0;
                no.Click+=(s,e)=>{stop=true;no.Enabled=false;label.Text="Отменяю…";}; f.FormClosing+=(s,e)=>{ if(e.CloseReason==CloseReason.UserClosing&&!stop){stop=true;} }; f.Controls.AddRange(new Control[]{label,bar,no});
                var tick=new System.Windows.Forms.Timer{Interval=200}; tick.Tick+=(s,e)=>{ if(stop)return; bar.Value=(int)Math.Min(1000,got*1000/m.Size); label.Text="Скачано "+(got/1048576.0).ToString("0.0")+" из "+(m.Size/1048576.0).ToString("0.0")+" МБ"; }; tick.Start();
                f.Show(owner.Visible?owner:null);
                try{ await Task.Run(()=>Download(m,file,n=>got=n,()=>stop,1500)); return true; }catch(OperationCanceledException){ return false; }finally{ tick.Dispose(); f.Close(); }
            }
        }
        public async void Status(Action<string,string,string> report)
        {
            if(busy){report(Current,"","Обновление уже проверяется или устанавливается.");return;}
            busy=true;
            try{report(Current,"","Проверка облака…");var m=await Latest();report(Current,m.Version,Newer(m.Version,Current)?"Доступно обновление.":"Установлена актуальная версия.");}
            catch(Exception ex){HubSdk.Report("update_check",ex);report(Current,"","Не удалось проверить облако: "+ex.Message);}
            finally{busy=false;}
        }
        // Установщик записал, что прошлая установка не закончилась и прежнюю версию вернуть не удалось (код 5). null — такого нет.
        internal static string Unfinished(string dataDir)
        {
            try{
                var f=Path.Combine(dataDir,"update-diagnostics.ini"); if(!File.Exists(f)) return null; var v=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                foreach(var l in File.ReadAllLines(f,Encoding.Unicode)){ int i=l.IndexOf('='); if(i>0) v[l.Substring(0,i).Trim()]=l.Substring(i+1).Trim(); }
                string c; if(!v.TryGetValue("code",out c)||c!="5") return null; string why,more; v.TryGetValue("reason",out why); v.TryGetValue("detail",out more); return ((why??"")+" "+(more??"")).Trim()+" ";
            }catch{return null;}
        }
        private bool told;
        // Сама iLife после кода 5 обновление не предлагает и не запускает: сначала человек видит причину.
        private bool Blocked(bool manual)
        {
            var why=Unfinished(dataDir); if(why==null) return false; if(!manual&&told) return true; told=true;
            var text="Прошлое обновление не закончилось, и прежнюю версию вернуть не удалось. iLife может работать неверно. Записи не изменены.\n\nПричина: "+why+"\nПодробно: "+Path.Combine(dataDir,"update-diagnostics.ini");
            if(!manual){ MessageBox.Show(owner,text+"\n\nСама iLife повторять установку не будет. Чтобы починить её, запустите установщик и ответьте «Да» на вопрос о починке.","iLife",MessageBoxButtons.OK,MessageBoxIcon.Warning); return true; }
            return MessageBox.Show(owner,text+"\n\nПродолжить?","iLife",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes;
        }
        public async void Check(bool manual)
        {
            if(busy||Blocked(manual))return;busy=true;string file=null;
            try{
                var m=await Latest();
                if(!Newer(m.Version,Current)){if(manual)MessageBox.Show(owner,"Установлена актуальная версия "+Current+".","iLife");return;}
                if(!manual){try{if(File.ReadAllText(SkipFile).Trim()==m.Version)return;}catch{}}
                var ans=MessageBox.Show(owner,"Доступна версия "+m.Version+" (сейчас "+Current+").\n\n"+m.Notes+"\n\nСкачать официальное обновление?","iLife",MessageBoxButtons.YesNoCancel,MessageBoxIcon.Question);
                if(ans==DialogResult.Cancel){Directory.CreateDirectory(dataDir);File.WriteAllText(SkipFile,m.Version);return;}
                if(ans!=DialogResult.Yes)return;
                file=Stage(m); if(!await Pull(m,file)) return;
                LaunchVerified(file,m);
                file=null;
            }catch(Exception ex){HubSdk.Report(file==null?"update_check":"update_install",ex);if(manual)MessageBox.Show(owner,"Не удалось обновить программу.\n\n"+ex.Message,"iLife",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
            finally{owner.Text="iLife";busy=false;if(file!=null)try{File.Delete(file);}catch{}}
        }
        public async void Manual()
        {
            if(busy||Blocked(true))return; string chosen;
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
