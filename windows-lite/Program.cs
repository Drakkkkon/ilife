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
            if(args.Contains("--self-test-updater")){try{Updater.SelfTest();Environment.ExitCode=0;}catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}return;}
            if(args.Contains("--version")){Console.WriteLine(Updater.Current);return;}
            if(args.Contains("--self-test-hub-sdk")){try{HubSdk.SelfTest();Environment.ExitCode=0;}catch{Environment.ExitCode=1;}return;}
            if(args.Contains("--self-test-hub-look")){try{HubLook.SelfTest();Environment.ExitCode=0;}catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}return;}
            if(args.Contains("--self-test-rollback")){try{Rollback.SelfTest();Environment.ExitCode=0;}catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}return;}
            if(args.Contains("--rollback-apply")){Environment.ExitCode=Rollback.Apply(args);return;}
            // Проверочная сборка (рядом лежит test.flag) хранит данные отдельно, установленная iLife и её записи не затрагиваются.
            string tag = MainForm.IsTest ? ".test" + Rollback.Device.Trim() : "";
            bool first;
            using (var mutex = new Mutex(true, "kz.drakkkkon.ilifelite.single" + tag, out first))
            {
                var wake = new EventWaitHandle(false, EventResetMode.AutoReset, "kz.drakkkkon.ilifelite.wake" + tag);
                using (var shutdown = new EventWaitHandle(false, EventResetMode.AutoReset, "kz.drakkkkon.ilifelite.shutdown" + tag))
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
