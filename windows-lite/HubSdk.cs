using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace ILifeLite
{
    // Hub SDK protocol 1. No network reporting and no access to WebView2 profile/data.
    internal static class HubSdk
    {
        internal const string SdkVersion = "1.0.0";
        private const string AppId = "ilife";
        private static readonly HashSet<string> Operations = new HashSet<string> {
            "launch","process_exit","installer","update_check","update_install","catalog_sync",
            "uncaught","background_task","startup","shutdown"
        };
        private static readonly Regex Id = new Regex("^[a-f0-9]{32}$");
        private static string Root {
            get {
                var env = Environment.GetEnvironmentVariable("HUB_NOTIFY_ROOT");
                return String.IsNullOrEmpty(env)
                    ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Hub")
                    : env;
            }
        }
        private static bool Enabled(string root)
        {
            try {
                var file = Path.Combine(root, "diagnostics-settings.json");
                if (!File.Exists(file)) return true;
                if (new FileInfo(file).Length > 4096 || (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) return false;
                var value = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(file)) as Dictionary<string,object>;
                return value != null && value.TryGetValue("enabled", out var enabled) && enabled is bool b && b;
            } catch { return false; }
        }
        private static string ErrorType(Exception e, int? exitCode)
        {
            if (e == null) return exitCode.HasValue ? "AbnormalExit" : "Exception";
            if (e is FileNotFoundException || e is DirectoryNotFoundException) return "FileNotFoundError";
            if (e is UnauthorizedAccessException) return "PermissionError";
            if (e is TimeoutException) return "TimeoutError";
            if (e is WebException) return "ConnectionError";
            if (e is ArgumentException || e is InvalidDataException || e is FormatException) return "ValueError";
            if (e is IOException) return "OSError";
            if (e is InvalidOperationException) return "RuntimeError";
            if (e is OutOfMemoryException) return "MemoryError";
            return "Exception";
        }
        private static void Atomic(string directory, string id, object payload)
        {
            Directory.CreateDirectory(directory);
            if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0) return;
            var path = Path.Combine(directory,id+".json");
            var tmp = Path.Combine(directory,Guid.NewGuid().ToString("N")+".tmp");
            try {
                File.WriteAllText(tmp,new JavaScriptSerializer().Serialize(payload),new UTF8Encoding(false));
                File.Move(tmp,path);
            } finally {
                if (File.Exists(tmp)) File.Delete(tmp);
            }
        }
        private static void Trim(string dir)
        {
            // Retain the last 200 recognised metadata records. Ignore foreign files.
            try {
                var rows = new List<Tuple<string,long>>();
                foreach(var p in Directory.EnumerateFiles(dir,"*.json")) {
                    try {
                        if (!Id.IsMatch(Path.GetFileNameWithoutExtension(p)) || new FileInfo(p).Length > 4096 ||
                            (File.GetAttributes(p) & FileAttributes.ReparsePoint) != 0) continue;
                        var d = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(p)) as Dictionary<string, object>;
                        if (d == null || d.Count != 9 || !d.TryGetValue("schema",out var schema) || Convert.ToInt32(schema)!=1 ||
                            !d.TryGetValue("id",out var id) || !String.Equals(Convert.ToString(id),Path.GetFileNameWithoutExtension(p),StringComparison.Ordinal) ||
                            !d.ContainsKey("app_id") || !d.ContainsKey("operation") || !d.ContainsKey("sdk_version") ||
                            !d.TryGetValue("timestamp",out var stamp)) continue;
                        rows.Add(Tuple.Create(p,Convert.ToInt64(stamp)));
                    } catch {}
                }
                foreach(var row in rows.OrderByDescending(x=>x.Item2).Skip(200)) {
                    try { if((File.GetAttributes(row.Item1)&FileAttributes.ReparsePoint)==0)File.Delete(row.Item1); } catch {}
                }
            } catch {}
        }
        internal static void Report(string operation, Exception error = null, int? exitCode = null)
        {
            try {
                var root = Root;
                if (!Operations.Contains(operation) || !Enabled(root)) return;
                var id = Guid.NewGuid().ToString("N");
                var dir = Path.Combine(root,"diagnostics");
                Atomic(dir,id,new {
                    schema=1,id,timestamp=DateTimeOffset.UtcNow.ToUnixTimeSeconds(),app_id=AppId,
                    app_version=Updater.Current,sdk_version=SdkVersion,operation,error_type=ErrorType(error,exitCode),
                    exit_code=exitCode
                });
                Trim(dir);
            } catch {} // Diagnostics must never interrupt the original app.
        }
        internal static void Notify(string title, string message)
        {
            try {
                var id = Guid.NewGuid().ToString("N");
                Atomic(Path.Combine(Root,"notifications"),id,new {
                    id,source=AppId,title=title??"",message=message??"",timestamp=DateTimeOffset.UtcNow.ToUnixTimeSeconds()
                });
            } catch {}
        }
        internal static void SelfTest()
        {
            var previous = Environment.GetEnvironmentVariable("HUB_NOTIFY_ROOT");
            var home = Path.Combine(Path.GetTempPath(),"hub-sdk-qa-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(home);
            try {
                Environment.SetEnvironmentVariable("HUB_NOTIFY_ROOT",home);
                Report("startup",new InvalidDataException("PRIVATE_TEST_ONLY"));
                var dir=Path.Combine(home,"diagnostics");
                var files=Directory.GetFiles(dir,"*.json");
                if(files.Length!=1)throw new Exception("Expected one SDK diagnostic");
                var raw=File.ReadAllText(files[0]);
                var record=new JavaScriptSerializer().DeserializeObject(raw) as Dictionary<string,object>;
                if(raw.Contains("PRIVATE_TEST_ONLY") || record==null || record.Count!=9 ||
                   Convert.ToString(record["app_id"])!="ilife" || Convert.ToString(record["error_type"])!="ValueError" ||
                   Convert.ToString(record["sdk_version"])!=SdkVersion)throw new Exception("Invalid sanitized diagnostic");
                File.WriteAllText(Path.Combine(home,"diagnostics-settings.json"),"{\"enabled\":false}");
                Report("update_check",new IOException("PRIVATE_TEST_ONLY"));
                if(Directory.GetFiles(dir,"*.json").Length!=1)throw new Exception("Opt-out ignored");
                Notify("QA","Fixture only");
                if(Directory.GetFiles(Path.Combine(home,"notifications"),"*.json").Length!=1)throw new Exception("Notification failure");
            } finally {
                Environment.SetEnvironmentVariable("HUB_NOTIFY_ROOT",previous);
                Directory.Delete(home,true);
            }
        }
    }
}
