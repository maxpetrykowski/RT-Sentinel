using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using System.Threading.Tasks;

internal static class Installation {
    public static readonly string Folder=AppDomain.CurrentDomain.BaseDirectory;
    public static string Node;
    public static string Version;
    public static bool LocalPath(string path){
        return !String.IsNullOrEmpty(path)&&Regex.IsMatch(path,@"\A[A-Za-z]:\\")&&
            !path.Substring(2).Contains(":")&&!path.Contains("/")&&
            new DriveInfo(Path.GetPathRoot(path)).DriveType==DriveType.Fixed;
    }
    // Check every existing component on the trusted, local installation path.
    // No protection against concurrent changes by a privileged local operator.
    static bool PlainPath(string path){
        if(!LocalPath(path)||!String.Equals(Path.GetFullPath(path),path,StringComparison.OrdinalIgnoreCase))return false;
        for(string p=path;p!=null;p=Path.GetDirectoryName(p))
            if((File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)return false;
        return true;
    }
    public static void CheckPayload(){
        if(!PlainPath(Folder))
            throw new IOException("Extract the release into a trusted local folder.");
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
        using(var sr=new StreamReader(stream))
        using(var sha=SHA256.Create()){
            while(!sr.EndOfStream){
                var line=sr.ReadLine();
                string name=line.Substring(65);
                string file=Path.Combine(Folder,name);
                if(!File.Exists(file)||new FileInfo(file).Length>2097152||
                    (File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0||
                    (File.GetAttributes(Path.GetDirectoryName(file))&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("Missing or redirected resource · "+name);
                if(BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(file))).Replace("-","")!=line.Substring(0,64))
                    throw new IOException("Changed resource · "+name);
            }
        }
    }
    internal static bool RuntimeCandidate(string path){
        try{
            if(!LocalPath(path)||!String.Equals(Path.GetFileName(path),"node.exe",StringComparison.OrdinalIgnoreCase)||
                !PlainPath(path)||!File.Exists(path))return false;
            return (FileVersionInfo.GetVersionInfo(path).FileVersion??"").StartsWith("24.",StringComparison.Ordinal);
        }catch(IOException){return false;}
         catch(ArgumentException){return false;}
         catch(UnauthorizedAccessException){return false;}
         catch(NotSupportedException){return false;}
         catch(System.ComponentModel.Win32Exception){return false;}
    }
    public static string FindNode(bool prompt){
        string path=Environment.GetEnvironmentVariable("RTS_NODE");
        if(String.IsNullOrEmpty(path))path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"nodejs\node.exe");
        if(RuntimeCandidate(path))return path;
        if(prompt){
            using(var dlg=new OpenFileDialog{Title="Choose trusted Node.js 24 x64 · Cancel for offline studio only",
                Filter="Node.js runtime|node.exe",DereferenceLinks=false,CheckFileExists=true}){
                if(dlg.ShowDialog()==DialogResult.OK&&RuntimeCandidate(dlg.FileName))return dlg.FileName;
            }
        }
        throw new InvalidOperationException("Select a trusted Node.js 24 x64 node.exe on a fixed drive. Avoid links, quotes and relative paths. Check RTS_NODE.");
    }
    public static ProcessStartInfo Info(string args){
        var psi=new ProcessStartInfo(Node,args){WorkingDirectory=Folder,UseShellExecute=false,
            RedirectStandardOutput=true,RedirectStandardError=true,RedirectStandardInput=true,
            StandardOutputEncoding=Encoding.UTF8,CreateNoWindow=true};
        foreach(string key in new[]{"NODE_OPTIONS","NODE_PATH","NODE_DEBUG","NODE_EXTRA_CA_CERTS","NODE_TLS_REJECT_UNAUTHORIZED",
            "NODE_V8_COVERAGE","NODE_COMPILE_CACHE","NODE_REDIRECT_WARNINGS","SSLKEYLOGFILE","OPENSSL_CONF","OPENSSL_MODULES"})
            psi.EnvironmentVariables.Remove(key);
        psi.EnvironmentVariables["SystemRoot"]=Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        return psi;
    }
    public static void Validate(bool prompt){
        CheckPayload();
        var release=Microsoft.Win32.Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full","Release",0);
        if(!Environment.Is64BitProcess||Convert.ToInt32(release)<528040)
            throw new InvalidOperationException("Use a Windows x64 system with .NET Framework 4.8 or newer.");
        Node=FindNode(prompt);
        using(var p=Process.Start(Info("--no-addons -p \"process.versions.node+' '+process.arch+' '+require('tls').DEFAULT_MAX_VERSION\""))){
            if(!p.WaitForExit(4500)){p.Kill();throw new InvalidOperationException("Runtime check timed out.");}
            Version=p.StandardOutput.ReadToEnd().Trim();
            if(p.ExitCode!=0||!Regex.IsMatch(Version,@"^24\.\d+\.\d+ x64 TLSv1\.3$"))
                throw new InvalidOperationException("Node 24 x64 with TLS 1.3 is required.");
        }
    }
    public static string Guide(){
        string ps=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
        return "WORKSTATION\r\nCore resources matched the embedded manifest on launch.\r\n.NET Framework 4.8+   /   Node "+Version+
            "\r\nWindows PowerShell for new identities   /   "+(File.Exists(ps)?"present, execution policy untested":"missing")+
            "\r\nNo listener was opened by this check. Check LIVE.md for guest prerequisites.\r\n\r\n"+
            "FIRST INVESTIGATION\r\nChoose Files and Original. Inspect the late job. Choose Use as baseline, then Revision. Review the conditions before confirming. Keep selection stores the displayed incident and any matched baseline until forgotten or closed. Switching modes stops the previous worker.\r\n\r\n"+
            "PAIRING\r\nConfirm an authorized isolated adapter. Set both IP addresses and the port before saving a kit. Verify both fingerprints. Stop on unexpected trust errors. Never override an OS warning.\r\n\r\n"+
            "KEYBOARD\r\nTab and Shift+Tab move focus. F6 jumps between the evidence and source. Alt+1 and Alt+2 select Files or Live. Alt+P and Alt+N move by job. Alt+M finds a miss. Alt+T follows the latest row. The chart shows positions, while # identifies a job within a stream. Alt+L listens in Live. Alt+B pins, Alt+R reviews. Alt+K keeps and Alt+H opens held evidence. In that window Alt+G asks to forget the selection. Esc closes this guide.";
    }
    public static void Help(IWin32Window owner){
        using(var form=new Form{Text="RT Sentinel   /   Setup and shortcuts",Font=new System.Drawing.Font("Segoe UI",11),
            StartPosition=FormStartPosition.CenterParent,ClientSize=new System.Drawing.Size(670,540)}){
            var close=new Button{Text="Close",Dock=DockStyle.Bottom,Height=38,DialogResult=DialogResult.Cancel};
            form.Controls.Add(new TextBox{Multiline=true,ReadOnly=true,Text=Guide(),Dock=DockStyle.Fill,
                AccessibleName="Setup and keyboard guide",ScrollBars=ScrollBars.Vertical,BackColor=System.Drawing.SystemColors.Window});
            form.Controls.Add(close);form.CancelButton=close;form.ShowDialog(owner);
        }
    }
    public static void OpenStudio(string route){
        CheckPayload();
        var url=new Uri(Path.Combine(Folder,"studio.html")).AbsoluteUri+"#"+route;
        Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
    }
}

internal sealed class Worker:IDisposable {
    private Process process;
    private readonly Form owner;
    private readonly Action<Frame> update;
    private readonly System.Web.Script.Serialization.JavaScriptSerializer json=new System.Web.Script.Serialization.JavaScriptSerializer();
    private volatile bool closed;
    public bool HasExited {get{return closed;}}
    public Worker(Form form,Action<Frame> callback,bool live){
        owner=form;update=callback;
        Installation.CheckPayload();
        var psi=Installation.Info(live?@"--no-addons tools\live.js":@"--no-addons --permission --allow-fs-read=. tools\local.js");
        process=new Process{StartInfo=psi};
        process.OutputDataReceived+=(s,e)=>{
            if(closed)return;
            Frame frame=null;
            try{if(e.Data!=null&&e.Data.Length<131072)frame=json.Deserialize<Frame>(e.Data);}catch{}
            try{
                owner.BeginInvoke(new Action(()=>{if(!closed)update(frame);}));
            }catch(InvalidOperationException){}
        };
        process.Start();
    }
    public void Begin(){
        process.BeginOutputReadLine();process.BeginErrorReadLine();
    }
    public void Send(string text){
        if(closed)throw new InvalidOperationException();
        process.StandardInput.WriteLine(text);process.StandardInput.Flush();
    }
    public void Dispose(){
        if(closed)return;
        closed=true;
        try{
            process.StandardInput.Close();
            if(!process.WaitForExit(1600)){
                process.Kill();
                if(!process.WaitForExit(1800))throw new InvalidOperationException("Cannot confirm process shutdown.");
            }
        }finally{process.Dispose();}
    }
}
