using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using Microsoft.Web.WebView2.WinForms;

namespace ILifeLite
{
    // Окно с iLife. С версии 3.0.0 файлы лежат рядом с программой (site\ilife) и открываются по прежнему адресу
    // https://drakkkkon.github.io/ilife/, поэтому записи, вход в аккаунт и настройки 2.x остаются на месте.
    // Данные — в %LOCALAPPDATA%\iLife Lite отдельно от браузера. Проверочная сборка отличается файлом test.flag.
    internal sealed class MainForm : Form
    {
        private readonly string home;
        private readonly string homeOrigin;
        private readonly WebView2 web = new WebView2();
        internal static readonly string LocalSite = FindSite();
        private static string FindSite() { var p = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "site"); return File.Exists(Path.Combine(p, "ilife", "index.html")) ? p : null; }
        internal static readonly bool IsTest = Rollback.IsTest;
        private readonly string dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), IsTest ? "iLife 3.0 Test" : "iLife Lite");
        private string Start { get { return LocalSite != null ? home + "index.html" : home; } }   // у папки с файлами нет «главной страницы»
        // Windows 11 native DWM appearance; preserve the standard resizable caption,
        // Snap Layouts, system menu, accessibility and WebView2 profile.
        [DllImport("dwmapi.dll", PreserveSig=true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
        private bool dark = true;
        private Color? paper; // фон страницы в оформлении Hub Tree; null — прежние темы
        private static void Dwm(IntPtr hwnd, int attr, int val) { try { DwmSetWindowAttribute(hwnd,attr,ref val,sizeof(int)); } catch (DllNotFoundException) {} catch (EntryPointNotFoundException) {} }
        private void ApplyNativeTheme()
        {
            if(!IsHandleCreated) return;
            Dwm(Handle,20,dark?1:0); // Immersive dark caption
            Dwm(Handle,33,2);       // Rounded corners, Windows 11
            Dwm(Handle,38,2);       // System backdrop: Mica, supported on Win11 22H2+
            var c=paper??(dark?Color.FromArgb(24,29,36):Color.FromArgb(246,248,251)); BackColor=c;
            if(paper!=null) Dwm(Handle,35,c.R|c.G<<8|c.B<<16); // заголовок окна того же цвета, что и страница (Windows 11)
        }
        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); ApplyNativeTheme(); }
        private FormWindowState lastState = FormWindowState.Normal;
        private bool fullscreen;
        private Rectangle beforeFullscreen;
        private readonly Updater updater;
        private NotifyIcon tray;
        private bool exiting, launchingInBackground;
        private Form relayForm;
        private WebView2 relay;
        private CoreWebView2Environment environment;
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private static readonly string RunName = IsTest ? "iLifeDesktopTest" : "iLifeDesktop";

        private bool AutoStartEnabled()
        {
            using (var key = Registry.CurrentUser.OpenSubKey(RunKey)) return key?.GetValue(RunName) != null;
        }
        private void SetAutoStart(bool enable)
        {
            using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (enable) key.SetValue(RunName, "\"" + Application.ExecutablePath + "\" --background");
                else key.DeleteValue(RunName, false);
            }
        }
        private void Quit() { exiting = true; Close(); }
        private void InitTray()
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("Открыть iLife", null, (s,e) => Bring());
            menu.Items.Add("Итоги дня", null, (s,e) => { Bring(); if(web.CoreWebView2!=null) web.CoreWebView2.Navigate(Start+"#day-summary"); });
            menu.Items.Add("Подключение ChatGPT", null, (s,e) => { Bring(); if(relayForm!=null && !relayForm.IsDisposed){relayForm.Show();relayForm.Activate();}else if(web.CoreWebView2!=null)web.CoreWebView2.Navigate(Start+"#settings"); });
            var start = new ToolStripMenuItem("Запускать с Windows") { Checked = AutoStartEnabled(), CheckOnClick = true };
            start.Click += (s,e) => { try { SetAutoStart(start.Checked); }catch(Exception ex){start.Checked=AutoStartEnabled();MessageBox.Show(ex.Message,"iLife");} };
            menu.Items.Add(start);
            menu.Items.Add("Проверить обновления", null, (s,e) => updater.Check(true));
            var back = new ToolStripMenuItem("Вернуть прежнюю версию") { Visible = false };
            back.Click += (s,e) => { try { if (Rollback.Start(this)) Quit(); } catch (Exception ex) { MessageBox.Show(this, ex.Message, "iLife"); } };
            menu.Items.Add(back);
            menu.Opening += (s,e) => { var v = Rollback.PreviousVersion(dataDir); back.Visible = v != null; back.Text = "Вернуть версию " + v; };
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Выйти", null, (s,e) => Quit());
            tray = new NotifyIcon { Icon = Icon, Text = IsTest ? "iLife 3.0 — проверочная" : "iLife Desktop", Visible = true, ContextMenuStrip = menu };
            tray.DoubleClick += (s,e) => Bring();
        }

        public MainForm(string homeUrl, EventWaitHandle wake, EventWaitHandle shutdown, bool background)
        {
            home = homeUrl; launchingInBackground = background;
            homeOrigin = new Uri(home).GetLeftPart(UriPartial.Authority);
            Text = "iLife";
            BackColor = Color.FromArgb(13, 14, 20);
            // размеры заданы для масштаба 100 %: при 125–200 % окно пропорционально больше, но не больше экрана
            MinimumSize = Scaled(360, 520);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            StartPosition = FormStartPosition.CenterScreen;
            Size = Scaled(1280, 840);
            RestoreWindow();
            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.FromArgb(13, 14, 20);
            Controls.Add(web);
            updater = new Updater(this, dataDir, Quit);
            InitTray();

            // вторая попытка запуска — показать это окно
            var t = new Thread(() => { while (true) { var n = WaitHandle.WaitAny(new WaitHandle[] { wake, shutdown }); try { BeginInvoke(n==0 ? (Action)Bring : (Action)Quit); }catch(InvalidOperationException){return;} } }) { IsBackground = true };
            t.Start();

            Load += async (s, e) => await StartWeb();
            Shown += (s,e) => { if(launchingInBackground) { Hide(); ShowInTaskbar=false; } };
            FormClosing += (s, e) => { SaveWindow(); if (!exiting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); ShowInTaskbar = false; Memory(true); } };
            FormClosed += (s,e) => { if(relayForm!=null&&!relayForm.IsDisposed)relayForm.Dispose(); tray.Visible=false; tray.Dispose(); };
            Resize += (s, e) => { if (WindowState != FormWindowState.Minimized) lastState = WindowState; };
        }

        private Size Scaled(int w, int h)
        {
            double k = Math.Max(96, DeviceDpi) / 96.0; var area = Screen.PrimaryScreen.WorkingArea.Size;
            return new Size(Math.Min((int)(w * k), area.Width), Math.Min((int)(h * k), area.Height));
        }
        // Окно спрятано в трей: просим Edge вернуть системе лишнюю память. Напоминания при этом работают.
        private void Memory(bool low)
        {
            try { if (web.CoreWebView2 != null) web.CoreWebView2.MemoryUsageTargetLevel = low ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal; } catch { } // старый WebView2 этого не умеет
        }
        private int crashes;
        private void OnWebFailed(CoreWebView2ProcessFailedKind kind)
        {
            if (kind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
            {
                MessageBox.Show(this, "Компонент Microsoft Edge WebView2 остановился. Записи сохранены. Откройте iLife ещё раз.", "iLife", MessageBoxButtons.OK, MessageBoxIcon.Warning); Quit(); return;
            }
            if ((kind == CoreWebView2ProcessFailedKind.RenderProcessExited || kind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) && crashes++ < 3) try { web.CoreWebView2.Reload(); } catch { }
        }

        private void Bring()
        {
            Memory(false);
            ShowInTaskbar = true; Show();
            if (WindowState == FormWindowState.Minimized) WindowState = lastState == FormWindowState.Maximized ? FormWindowState.Maximized : FormWindowState.Normal;
            Activate();
        }

        private async System.Threading.Tasks.Task StartWeb()
        {
            try
            {
                Directory.CreateDirectory(dataDir);
                environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(dataDir, "WebView2"));
                await web.EnsureCoreWebView2Async(environment);
            }
            catch (Exception ex)
            {
                HubSdk.Report("startup",ex);
                // нет WebView2 Runtime (в Windows 10 до 2021 года бывает): предложить поставить
                var r = MessageBox.Show(this, "Для iLife нужен компонент Microsoft Edge WebView2. Он бесплатный и ставится за минуту.\n\nОткрыть страницу загрузки?\n\n(" + ex.Message + ")", "iLife", MessageBoxButtons.YesNo, MessageBoxIcon.Information);
                if (r == DialogResult.Yes) Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/#download") { UseShellExecute = true });
                Quit();
                return;
            }
            var core = web.CoreWebView2;
            core.ProcessFailed += (s,e) => { HubSdk.Report("background_task",new InvalidOperationException()); var kind = e.ProcessFailedKind; BeginInvoke((Action)(() => OnWebFailed(kind))); };
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.IsZoomControlEnabled = true;
            core.DocumentTitleChanged += (s, e) => { var tt = core.DocumentTitle; Text = (string.IsNullOrEmpty(tt) ? "iLife" : tt) + (IsTest ? " — проверочная сборка" : ""); };
            // чужие адреса — в обычный браузер; вход Google — в окне программы (оно вернёт ответ странице)
            core.NewWindowRequested += async (s, e) =>
            {
                if (IsHome(core.Source) && IsRelay(e.Uri))
                {
                    var deferral = e.GetDeferral();
                    try
                    {
                        if(relayForm!=null && !relayForm.IsDisposed)relayForm.Dispose();
                        relayForm = new Form { Text="iLife — подключение ChatGPT", Size=new Size(650,720), StartPosition=FormStartPosition.CenterScreen };
                        relay = new WebView2 { Dock=DockStyle.Fill };
                        relayForm.Controls.Add(relay);
                        relayForm.HandleCreated += (sender,args)=>{Dwm(relayForm.Handle,20,dark?1:0);Dwm(relayForm.Handle,33,2);Dwm(relayForm.Handle,38,3);};
                        relayForm.FormClosing += (sender, args) => { if (!exiting && args.CloseReason == CloseReason.UserClosing){args.Cancel=true;relayForm.Hide();} };
                        await relay.EnsureCoreWebView2Async(environment);
                        relay.CoreWebView2.Settings.AreDevToolsEnabled=false;
                        relay.CoreWebView2.WindowCloseRequested += (sender,args)=>{if(relayForm!=null)relayForm.Dispose();};
                        relay.CoreWebView2.PermissionRequested += (sender,args)=>args.State=CoreWebView2PermissionState.Deny;
                        e.NewWindow=relay.CoreWebView2;
                        e.Handled=true;
                        if(Visible)relayForm.Show(this);else relayForm.Show();
                    }
                    catch (Exception ex) { HubSdk.Report("background_task",ex); e.Handled=true; if(relayForm!=null)relayForm.Dispose(); }
                    finally { deferral.Complete(); }
                    return;
                }
                if (IsGoogleAuth(e.Uri)) return;
                e.Handled = true;
                OpenExternal(e.Uri);
            };
            core.NavigationStarting += (s, e) =>
            {
                // возврат на «…/ilife/» (обновление страницы, вход на стороннем сайте) ведёт на файл index.html
                if (LocalSite != null && IsHome(e.Uri)) { var u = new Uri(e.Uri); if (u.AbsolutePath == "/ilife/") { e.Cancel = true; var to = Start + u.Query + u.Fragment; BeginInvoke((Action)(() => core.Navigate(to))); return; } }
                if (IsHome(e.Uri) || e.Uri.StartsWith("data:", StringComparison.OrdinalIgnoreCase) || e.Uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return;
                if (IsGoogleAuth(e.Uri)) return;
                e.Cancel = true;
                OpenExternal(e.Uri);
            };
            // микрофон (диктофон), уведомления и буфер обмена — только для самого iLife
            core.PermissionRequested += (s, e) =>
            {
                bool ok = IsHome(e.Uri) && (e.PermissionKind == CoreWebView2PermissionKind.Microphone || e.PermissionKind == CoreWebView2PermissionKind.Notifications || e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead);
                e.State = ok ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            };
            core.ContainsFullScreenElementChanged += (s, e) => SetFullscreen(core.ContainsFullScreenElement);
            core.NavigationCompleted += async (s, e) =>
            {
                if (e.IsSuccess && LocalSite != null && IsHome(core.Source)) { await CheckSite(core); return; }
                if (e.IsSuccess || e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                if (!IsHome(core.Source) && !string.IsNullOrEmpty(core.Source) && !core.Source.StartsWith("about:", StringComparison.OrdinalIgnoreCase) && !core.Source.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) return;
                ShowOffline();
            };
            // горячие клавиши (меню нет): F5 / Ctrl+R — обновить (это уже умеет WebView2), F11 — во весь экран, Ctrl+Shift+U — проверить обновление программы.
            // Клавиши ловит небольшой скрипт на странице iLife и передаёт программе.
            await core.AddScriptToExecuteOnDocumentCreatedAsync("if(location.origin==='https://drakkkkon.github.io'&&location.pathname.startsWith('/ilife/'))Object.defineProperty(window,'__ILIFE_DESKTOP__',{value:true});");
            await core.AddScriptToExecuteOnDocumentCreatedAsync("if(location.origin==='https://drakkkkon.github.io'&&location.pathname.startsWith('/ilife/'))Object.defineProperty(window,'__ILIFE_DESKTOP_VERSION__',{value:'"+Updater.Current+"'});");
            // проверочная сборка держит записи в отдельной ветке аккаунта и отдельной папке Google Диска
            if (IsTest) await core.AddScriptToExecuteOnDocumentCreatedAsync("if(location.origin==='https://drakkkkon.github.io')Object.defineProperty(window,'__ILIFE_TEST__',{value:true});");
            // файлы внутри программы: служебный воркер прежних версий не нужен и подменял бы их файлами с сайта
            if (LocalSite != null) await core.AddScriptToExecuteOnDocumentCreatedAsync("if(location.origin==='https://drakkkkon.github.io'&&location.pathname.startsWith('/ilife/'))Object.defineProperty(window,'__ILIFE_LOCAL__',{value:true});");
            await core.AddScriptToExecuteOnDocumentCreatedAsync("addEventListener('keydown',function(e){var k=(e.key||'').toLowerCase();if(e.key==='F11'){e.preventDefault();window.chrome.webview.postMessage('fullscreen')}else if(e.ctrlKey&&e.shiftKey&&k==='u'){e.preventDefault();window.chrome.webview.postMessage('update')}},true)");
            var shared = HubLook.Script(HubLook.Home); // общая тема Hub Tree, если владелец выбрал её в Hub
            if (shared != null) await core.AddScriptToExecuteOnDocumentCreatedAsync(shared);
            core.WebMessageReceived += (s, e) =>
            {
                string m;
                try { m = e.TryGetWebMessageAsString(); } catch { return; }
                if (!IsHome(core.Source) || !IsHome(e.Source)) return;
                if (m == "fullscreen") SetFullscreen(!fullscreen);
                else if (m == "update") updater.Check(true);
                else if (m == "update-manual") updater.Manual();
                else if (m == "update-status") updater.Status((current, latest, status) => {
                    if (!IsHome(core.Source)) return;
                    var payload = new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new { type="ilife-update-status", current, latest, status });
                    try { core.PostWebMessageAsJson(payload); } catch { }
                });
                else if (m == "theme-dark" || m == "theme-light") { dark=m=="theme-dark"; ApplyNativeTheme(); }
                else if (m.StartsWith("look:", StringComparison.Ordinal)) { if (m == "look:") paper=null; else { bool d; var c=HubLook.Told(HubLook.Home, m.Substring(5), Updater.Current, out d); if (c == null) return; paper=c; dark=d; } ApplyNativeTheme(); }
            };
            // тот же адрес, но файлы из папки программы: вход в аккаунт и правила доступа работают как на сайте
            if (LocalSite != null) { core.SetVirtualHostNameToFolderMapping("drakkkkon.github.io", LocalSite, CoreWebView2HostResourceAccessKind.Allow); await DropWorker(core); }
            core.Navigate(Start);
            if (!IsTest) updater.StartTimer();
        }
        // Служебный воркер 2.x перехватывает страницу и берёт файлы из интернета. Убирается только он: записи (LocalStorage, IndexedDB), вход и настройки не затрагиваются.
        private static async System.Threading.Tasks.Task DropWorker(CoreWebView2 core)
        {
            try { await core.CallDevToolsProtocolMethodAsync("Storage.clearDataForOrigin", "{\"origin\":\"https://drakkkkon.github.io\",\"storageTypes\":\"service_workers\"}"); }
            catch (Exception ex) { HubSdk.Report("startup", ex); }
        }
        private int siteTries;
        // Открылась ли страница именно этой версии. Если показана старая с сайта, воркер убирается ещё раз и страница открывается заново.
        private async System.Threading.Tasks.Task CheckSite(CoreWebView2 core)
        {
            try
            {
                var got = (await core.ExecuteScriptAsync("typeof APP_VERSION==='string'?APP_VERSION:''")).Trim('"'); if (got == "" || got == "null" || SameVersion(got, SiteVersion)) { return; }
                if (siteTries++ < 2) { await DropWorker(core); core.Navigate(Start + "?v=" + SiteVersion + "-" + siteTries); return; }
                MessageBox.Show(this, "Открылась версия " + got + " вместо " + SiteVersion + ". Записи не изменены. Закройте iLife через значок у часов и откройте снова.", "iLife", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            catch (Exception ex) { HubSdk.Report("startup", ex); }
        }
        internal static bool SameVersion(string a, string b) { return string.Equals(a, b, StringComparison.Ordinal); }
        private static string siteVersion;
        internal static string SiteVersion { get { if (siteVersion == null) { try { siteVersion = File.ReadAllText(Path.Combine(LocalSite, "version.txt")).Trim(); } catch { siteVersion = Updater.Current; } } return siteVersion; } }

        private bool IsHome(string uri)
        {
            try { var u=new Uri(uri); return u.GetLeftPart(UriPartial.Authority).Equals(homeOrigin, StringComparison.OrdinalIgnoreCase) && u.AbsolutePath.StartsWith("/ilife/",StringComparison.Ordinal); } catch { return false; }
        }

        private static bool IsRelay(string uri)
        {
            try { var u=new Uri(uri);return u.Scheme=="https" && u.Host.EndsWith(".chatgpt.site",StringComparison.OrdinalIgnoreCase) && u.AbsolutePath=="/" && string.IsNullOrEmpty(u.UserInfo); }catch{return false;}
        }
        private static bool IsGoogleAuth(string uri)
        {
            try { var h = new Uri(uri).Host; return h == "accounts.google.com" || (h.StartsWith("accounts.", StringComparison.Ordinal) && h.EndsWith(".google.com", StringComparison.Ordinal)); } catch { return false; }
        }

        private static void OpenExternal(string uri)
        {
            try
            {
                var u = new Uri(uri);
                if (u.Scheme == "http" || u.Scheme == "https" || u.Scheme == "mailto" || u.Scheme == "tg") Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
            }
            catch { }
        }

        private void ShowOffline()
        {
            string html = "<!DOCTYPE html><html lang='ru'><meta charset='utf-8'><title>iLife</title><style>html,body{height:100%;margin:0;background:#0d0e14;color:#eceaf4;font:18px/1.5 'Segoe UI',system-ui,sans-serif}main{min-height:100%;display:grid;place-content:center;gap:14px;text-align:center;padding:24px}h1{margin:0;font-weight:300;font-size:34px}p{margin:0;color:#a9a7bc;max-width:30em}a{justify-self:center;margin-top:8px;padding:12px 28px;border-radius:99px;background:#ff8a5b;color:#1a0e0a;font-weight:700;text-decoration:none}</style><body><main><h1>Нет связи с iLife</h1><p>Проверьте интернет и нажмите «Повторить». Если iLife уже открывался на этом компьютере, он может заработать и без сети.</p><a href='" + home + "'>Повторить</a></main></body></html>";
            web.CoreWebView2.NavigateToString(html);
        }

        private void SetFullscreen(bool on)
        {
            if (on == fullscreen) return;
            fullscreen = on;
            if (on) { beforeFullscreen = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Normal; Bounds = Screen.FromControl(this).Bounds; }
            else { FormBorderStyle = FormBorderStyle.Sizable; Bounds = beforeFullscreen; if (lastState == FormWindowState.Maximized) WindowState = FormWindowState.Maximized; }
        }

        private string StateFile { get { return Path.Combine(dataDir, "window.txt"); } }

        private void RestoreWindow()
        {
            try
            {
                var p = File.ReadAllText(StateFile).Split(';');
                var r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
                bool visible = false;
                foreach (var sc in Screen.AllScreens) if (sc.WorkingArea.IntersectsWith(r)) visible = true;
                if (visible && r.Width >= 360 && r.Height >= 520) { StartPosition = FormStartPosition.Manual; Bounds = r; }
                if (p.Length > 4 && p[4] == "1") WindowState = FormWindowState.Maximized;
            }
            catch { }
        }

        private void SaveWindow()
        {
            try
            {
                Directory.CreateDirectory(dataDir);
                var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                if (fullscreen) r = beforeFullscreen;
                File.WriteAllText(StateFile, r.X + ";" + r.Y + ";" + r.Width + ";" + r.Height + ";" + (WindowState == FormWindowState.Maximized ? "1" : "0"));
            }
            catch { }
        }
    }
}
