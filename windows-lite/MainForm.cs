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
    // Окно с сайтом iLife. Сам сайт открывается из интернета и обновляется сам (после первого запуска он работает и без сети),
    // данные хранятся в папке %LOCALAPPDATA%\iLife Lite отдельно от браузера.
    internal sealed class MainForm : Form
    {
        private readonly string home;
        private readonly string homeOrigin;
        private readonly WebView2 web = new WebView2();
        private readonly string dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "iLife Lite");
        // Windows 11 native DWM appearance; preserve the standard resizable caption,
        // Snap Layouts, system menu, accessibility and WebView2 profile.
        [DllImport("dwmapi.dll", PreserveSig=true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
        private bool dark = true;
        private static void Dwm(IntPtr hwnd, int attr, int val) { try { DwmSetWindowAttribute(hwnd,attr,ref val,sizeof(int)); } catch (DllNotFoundException) {} catch (EntryPointNotFoundException) {} }
        private void ApplyNativeTheme()
        {
            if(!IsHandleCreated) return;
            Dwm(Handle,20,dark?1:0); // Immersive dark caption
            Dwm(Handle,33,2);       // Rounded corners, Windows 11
            Dwm(Handle,38,2);       // System backdrop: Mica, supported on Win11 22H2+
            BackColor=dark?Color.FromArgb(24,29,36):Color.FromArgb(246,248,251);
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
        private const string RunName = "iLifeDesktop";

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
            menu.Items.Add("Итоги дня", null, (s,e) => { Bring(); if(web.CoreWebView2!=null) web.CoreWebView2.Navigate(home+"#day-summary"); });
            menu.Items.Add("Подключение ChatGPT", null, (s,e) => { Bring(); if(relayForm!=null && !relayForm.IsDisposed){relayForm.Show();relayForm.Activate();}else if(web.CoreWebView2!=null)web.CoreWebView2.Navigate(home+"#settings"); });
            var start = new ToolStripMenuItem("Запускать с Windows") { Checked = AutoStartEnabled(), CheckOnClick = true };
            start.Click += (s,e) => { try { SetAutoStart(start.Checked); }catch(Exception ex){start.Checked=AutoStartEnabled();MessageBox.Show(ex.Message,"iLife");} };
            menu.Items.Add(start);
            menu.Items.Add("Проверить обновления", null, (s,e) => updater.Check(true));
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Выйти", null, (s,e) => Quit());
            tray = new NotifyIcon { Icon = Icon, Text = "iLife Desktop", Visible = true, ContextMenuStrip = menu };
            tray.DoubleClick += (s,e) => Bring();
        }

        public MainForm(string homeUrl, EventWaitHandle wake, EventWaitHandle shutdown, bool background)
        {
            home = homeUrl; launchingInBackground = background;
            homeOrigin = new Uri(home).GetLeftPart(UriPartial.Authority);
            Text = "iLife";
            BackColor = Color.FromArgb(13, 14, 20);
            MinimumSize = new Size(360, 520);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(1280, 840);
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
            FormClosing += (s, e) => { SaveWindow(); if (!exiting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); ShowInTaskbar = false; } };
            FormClosed += (s,e) => { if(relayForm!=null&&!relayForm.IsDisposed)relayForm.Dispose(); tray.Visible=false; tray.Dispose(); };
            Resize += (s, e) => { if (WindowState != FormWindowState.Minimized) lastState = WindowState; };
        }

        private void Bring()
        {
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
            core.ProcessFailed += (s,e) => HubSdk.Report("background_task",new InvalidOperationException());
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.IsZoomControlEnabled = true;
            core.DocumentTitleChanged += (s, e) => { var tt = core.DocumentTitle; Text = string.IsNullOrEmpty(tt) ? "iLife" : tt; };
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
            core.NavigationCompleted += (s, e) =>
            {
                if (e.IsSuccess || e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                if (!IsHome(core.Source) && !string.IsNullOrEmpty(core.Source) && !core.Source.StartsWith("about:", StringComparison.OrdinalIgnoreCase) && !core.Source.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) return;
                ShowOffline();
            };
            // горячие клавиши (меню нет): F5 / Ctrl+R — обновить (это уже умеет WebView2), F11 — во весь экран, Ctrl+Shift+U — проверить обновление программы.
            // Клавиши ловит небольшой скрипт на странице iLife и передаёт программе.
            await core.AddScriptToExecuteOnDocumentCreatedAsync("if(location.origin==='https://drakkkkon.github.io'&&location.pathname.startsWith('/ilife/'))Object.defineProperty(window,'__ILIFE_DESKTOP__',{value:true});");
            await core.AddScriptToExecuteOnDocumentCreatedAsync("if(location.origin==='https://drakkkkon.github.io'&&location.pathname.startsWith('/ilife/'))Object.defineProperty(window,'__ILIFE_DESKTOP_VERSION__',{value:'"+Updater.Current+"'});");
            await core.AddScriptToExecuteOnDocumentCreatedAsync("addEventListener('keydown',function(e){var k=(e.key||'').toLowerCase();if(e.key==='F11'){e.preventDefault();window.chrome.webview.postMessage('fullscreen')}else if(e.ctrlKey&&e.shiftKey&&k==='u'){e.preventDefault();window.chrome.webview.postMessage('update')}},true)");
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
            };
            core.Navigate(home);
            updater.StartTimer();
        }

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
