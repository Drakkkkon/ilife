using System;
using System.Threading;
using System.Linq;
using System.Windows.Forms;

namespace ILifeLite
{
    internal static class Program
    {
        // Одна копия программы: вторая попытка запуска просто выводит окно первой на передний план.
        [STAThread]
        private static void Main(string[] args)
        {
            if(args.Contains("--self-test-updater")){try{Updater.SelfTest();Environment.ExitCode=0;}catch{Environment.ExitCode=1;}return;}
            if(args.Contains("--self-test-hub-sdk")){try{HubSdk.SelfTest();Environment.ExitCode=0;}catch{Environment.ExitCode=1;}return;}
            bool first;
            using (var mutex = new Mutex(true, "kz.drakkkkon.ilifelite.single", out first))
            {
                var wake = new EventWaitHandle(false, EventResetMode.AutoReset, "kz.drakkkkon.ilifelite.wake");
                using (var shutdown = new EventWaitHandle(false, EventResetMode.AutoReset, "kz.drakkkkon.ilifelite.shutdown"))
                {
                bool stop = args.Contains("--shutdown");
                if (!first) { if (stop) shutdown.Set(); else wake.Set(); return; }
                if (stop) return;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                AppDomain.CurrentDomain.UnhandledException += (s,e) => HubSdk.Report("uncaught",e.ExceptionObject as Exception);
                System.Threading.Tasks.TaskScheduler.UnobservedTaskException += (s,e) => HubSdk.Report("background_task",e.Exception);
                string home = "https://drakkkkon.github.io/ilife/";
                bool standalone=String.IsNullOrEmpty(Environment.GetEnvironmentVariable("HUB_APP_ID"));
                if(standalone)HubSdk.Notify("Приложение запущено","iLife открыт.");
                try { Application.Run(new MainForm(home, wake, shutdown, args.Contains("--background"))); }
                finally { if(standalone)HubSdk.Notify("Приложение закрыто","Рабочий сеанс завершён."); }
                }
            }
        }
    }
}
