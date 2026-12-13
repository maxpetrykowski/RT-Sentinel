using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Diagnostics;
using System.Text;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Linq;

partial class Studio:Form {
    readonly bool contrast=SystemInformation.HighContrast;
    readonly Color navy=Color.FromArgb(17,37,56),teal=Color.FromArgb(4,99,94),pale=Color.FromArgb(240,245,248);
    readonly Panel shell=new Panel(),side=new Panel(),files=new Panel(),target=new Panel(),body=new Panel();
    readonly Plot plot=new Plot();
    readonly ListView table=new ListView();
    readonly Timer stopwatch=new Timer();
    readonly ToolTip tips=new ToolTip{AutoPopDelay=20000};
    readonly string folder=Installation.Folder;
    readonly string[] args;
    readonly bool testing;
    Label state,counts,summary,details,domain,notice,comparison,baseLabel,expiry,identity,progress;
    Button online,offline,listen,cancel,kit,pin,review,renew,load,unpin;
    readonly List<Button> moves=new List<Button>();
    TextBox ip,peer,port,hash,explain;
    NumericUpDown duration,idle;
    Worker worker;
    Frame current;
    bool live,reading,changing;
    readonly Stopwatch elapsed=new Stopwatch();
    public int Code=1;
    Label TextAt(Control parent,string text,int x,int y,int w,int h,float size=10,bool bold=false){
        var l=new Label{Text=text,Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular),
            ForeColor=contrast?SystemColors.WindowText:parent==body?navy:Color.White,UseMnemonic=false,
            Bounds=new Rectangle(x,y,w,h),TextAlign=ContentAlignment.MiddleLeft,AutoEllipsis=true};
        if(parent==body)l.Anchor=AnchorStyles.Top|AnchorStyles.Left|AnchorStyles.Right;
        parent.Controls.Add(l);return l;
    }
    void ShowText(Label l,string text){
        l.Text=text??"";tips.SetToolTip(l,l.Text);
    }
    Button Make(Control p,string text,int x,int y,int w,Action go,bool primary=false){
        var b=new Button{Text=text,Bounds=new Rectangle(x,y,w,33),FlatStyle=contrast?FlatStyle.System:FlatStyle.Flat,
            BackColor=primary?teal:Color.White,ForeColor=primary?Color.White:navy,Cursor=Cursors.Hand,
            AccessibleName=text.Replace("&",""),UseMnemonic=true};
        b.FlatAppearance.BorderColor=primary?teal:Color.SlateGray;
        b.EnabledChanged+=(s,e)=>{if(!contrast){b.BackColor=b.Enabled?((primary||b==online&&live||b==offline&&!live)?teal:Color.White):Color.FromArgb(222,228,233);b.ForeColor=b.Enabled&&(primary||b==online&&live||b==offline&&!live)?Color.White:navy;}};
        b.Click+=(s,e)=>go();p.Controls.Add(b);return b;
    }
    TextBox Field(string label,string val,int x,int y,int w,bool multi=false){
        var t=new TextBox{Text=val,AccessibleName=label,Multiline=multi,MaxLength=multi?150:15,
            Font=new Font("Consolas",10),Bounds=new Rectangle(x,y,w,multi?59:25)};
        target.Controls.Add(t);return t;
    }
    NumericUpDown Limit(string name,int n,int min,int max,int x){
        var t=new NumericUpDown{AccessibleName=name,Minimum=min,Maximum=max,Value=n,Bounds=new Rectangle(x,391,125,26)};
        target.Controls.Add(t);return t;
    }
    public Studio(string[] options){
        args=options;testing=args.Length>0;
        Text="RT Sentinel   /   Application investigation";
        Font=new Font("Segoe UI",10,FontStyle.Regular,GraphicsUnit.Point);AutoScaleMode=AutoScaleMode.None;
        ClientSize=new Size(1270,805);AutoScroll=true;KeyPreview=true;
        StartPosition=FormStartPosition.CenterScreen;
        shell.Size=ClientSize;shell.BackColor=contrast?SystemColors.Window:pale;Controls.Add(shell);
        side.Bounds=new Rectangle(0,0,305,805);side.BackColor=contrast?SystemColors.Window:navy;shell.Controls.Add(side);
        body.Bounds=new Rectangle(327,0,921,800);shell.Controls.Add(body);
        TextAt(side,"RT Sentinel",19,12,263,36,19,true);
        TextAt(side,"APPLICATION INVESTIGATION",21,48,264,21,9,true).ForeColor=contrast?SystemColors.WindowText:Color.Aquamarine;
        offline=Make(side,"&1   Files",18,86,128,()=>Switch(false));
        online=Make(side,"&2   Live target",153,86,134,()=>Switch(true));
        tips.SetToolTip(offline,"Alt+1 · Local captures and examples");
        tips.SetToolTip(online,"Alt+2 · One verified TLS client");
        foreach(var p in new[]{files,target}){p.Bounds=new Rectangle(0,130,305,579);side.Controls.Add(p);}
        BuildFiles();BuildTarget();
        Make(side,"Clear active",18,720,128,()=>{if(current!=null&&CanDiscard())Send("clear");});
        Make(side,"Setup   F1",153,720,134,()=>Installation.Help(this));
        progress=TextAt(side,"Validating installation…",19,760,269,33,9);
        BuildBody();
        Resize+=(s,e)=>LayoutStudio();
        Shown+=(s,e)=>{LayoutStudio();Switch(false);};
        stopwatch.Interval=500;stopwatch.Tick+=(s,e)=>{
            if(current!=null&&current.busy)progress.Text="Attempt open · "+(int)elapsed.Elapsed.TotalSeconds+" s";
        };stopwatch.Start();
        FormClosed+=(s,e)=>{notes[0]=notes[1]=null;stopwatch.Stop();stopwatch.Dispose();tips.Dispose();if(worker!=null)worker.Dispose();};
#if LIVE_QA
        if(testing)PrepareCheck();
#endif
    }


    void BuildFiles(){
        TextAt(files,"Investigation source",19,1,265,30,13,true);
        load=Make(files,"&Open application capture…",18,42,269,Choose,true);
        TextAt(files,"Complete v3 JSON · up to 5 MiB\nLocal drives only",20,82,264,48,9);
        TextAt(files,"Walk through a recovery",19,163,268,30,12,true);
        TextAt(files,"Synthetic · two audio streams\n1   Open the original and inspect a miss.\n2   Choose Use as baseline.\n3   Open the revision and review it.",20,201,274,96,9);
        Make(files,"Original",18,308,129,()=>Send("demo1"));
        Make(files,"Revision",154,308,133,()=>Send("demo2"));
        TextAt(files,"Connect your application",19,392,265,29,12,true);
        TextAt(files,"Define your intervals and budgets.\nLegacy or incomplete file? Use the full\noffline studio in your browser.",20,427,271,70,9);
        Make(files,"Build contract",18,509,130,()=>Browser("contract"));
        Make(files,"Full studio",155,509,132,()=>Browser(""));
    }
    void Browser(string route){
        try{Installation.OpenStudio(route);}
        catch{Error("Check the extracted studio.html and your default browser.");}
    }
    void BuildTarget(){
        renew=Make(target,"1   New identity",18,2,130,Renew);
        kit=Make(target,"2   Save kit…",155,2,132,Kit);
        identity=TextAt(target,"",18,42,282,60);
        identity.Font=new Font("Consolas",9.5f);
        expiry=TextAt(target,"",18,105,282,25,9);
        TextAt(target,"Windows IPv4",18,138,169,22,9);
        TextAt(target,"Port",198,138,85,22,9);
        ip=Field("Isolated Windows IPv4","192.168.56.1",18,161,170);
        port=Field("Port 49152 to 65535","51782",198,161,89);
        TextAt(target,"Guest IPv4",18,191,260,22,9);
        peer=Field("Expected guest IPv4","192.168.56.102",18,214,269);
        TextAt(target,"3   Guest SHA-256 · sh pair.sh init",18,251,274,26,9,true);
        hash=Field("Guest certificate SHA-256","",18,279,269,true);
        TextAt(target,"Capture (s)",18,363,125,24,9);
        TextAt(target,"Idle (s)",161,363,126,24,9);
        duration=Limit("Capture seconds",90,5,600,18);
        idle=Limit("Idle seconds",8,1,60,161);
        TextAt(target,"5–600 s                     1–60 s",18,418,266,23,9);
        listen=Make(target,"4   &Listen",18,453,130,Arm,true);
        cancel=Make(target,"Stop",155,453,132,()=>Send("cancel"));
        TextAt(target,"Verify both pins on trusted consoles.\nListen for one client for up to 90 s.\nSee LIVE.md for the transfer steps.",18,494,278,79,9);
    }
    void BuildBody(){
        state=TextAt(body,"",0,12,919,36,17,true);
        notice=TextAt(body,"",1,50,918,44);
        counts=TextAt(body,"",1,97,918,25,10,true);
        plot.Bounds=new Rectangle(0,131,920,132);
        plot.Anchor=AnchorStyles.Left|AnchorStyles.Right|AnchorStyles.Top;
        plot.Pick=i=>Send("select "+i);body.Controls.Add(plot);
        Make(body,"&Previous",0,273,110,()=>MoveBy(-1));
        Make(body,"&Next",120,273,110,()=>MoveBy(1));
        Make(body,"Next &miss",240,273,124,()=>Send("late"));
        Make(body,"La&test",374,273,110,()=>Send("follow"));
        Make(body,"−32",494,273,58,()=>MoveBy(-32)).AccessibleName="Back 32 jobs";
        Make(body,"+32",562,273,58,()=>MoveBy(32)).AccessibleName="Forward 32 jobs";
        TextAt(body,"Position  /  100% due  /  ! late",633,273,286,33,9);
        foreach(Control c in body.Controls)if(c is Button)moves.Add((Button)c);
        summary=TextAt(body,"",0,314,918,32,14,true);
        details=TextAt(body,"",1,350,918,25,10,true);
        domain=TextAt(body,"",1,378,918,23,9);
        table.Bounds=new Rectangle(0,406,920,153);table.View=View.Details;table.ShowItemToolTips=true;
        table.FullRowSelect=true;table.GridLines=true;table.HeaderStyle=ColumnHeaderStyle.Nonclickable;
        table.Anchor=AnchorStyles.Top|AnchorStyles.Left|AnchorStyles.Right;
        table.AccessibleName="Elapsed intervals. Tab for a copyable text version.";
        foreach(string col in new[]{"Interval","Elapsed","Budget","Excess","End · ns","Change"})table.Columns.Add(col);
        body.Controls.Add(table);
        explain=new TextBox{ReadOnly=true,Multiline=true,ScrollBars=ScrollBars.Vertical,AccessibleName="Evidence, limits and interval records",
            Bounds=new Rectangle(0,567,920,89),BackColor=SystemColors.Window,
            Anchor=AnchorStyles.Left|AnchorStyles.Right|AnchorStyles.Top};
        body.Controls.Add(explain);
        pin=Make(body,"Use as &baseline",0,671,163,()=>Send("pin"));
        review=Make(body,"&Review change",174,671,156,Review);
        unpin=Make(body,"Unpin",340,671,94,()=>Send("remove"));
        baseLabel=TextAt(body,"",454,670,464,37,9,true);
        comparison=TextAt(body,"",0,708,918,46);
        NoteControls();
    }
    protected override bool ProcessCmdKey(ref Message msg,Keys keys){
        if(keys==Keys.F1){Installation.Help(this);return true;}
        if(keys==Keys.F6&&!changing&&!reading){
            Control next=explain;
            if(explain.Focused)next=live?(renew.Enabled?renew:cancel):load;
            if(next.CanSelect){ScrollControlIntoView(next);next.Select();next.Focus();}
            return true;
        }
        return base.ProcessCmdKey(ref msg,keys);
    }
    void LayoutStudio(){
        int w=Math.Max(1140,ClientSize.Width-(VerticalScroll.Visible?18:0));
        shell.Width=w;shell.Height=side.Height=Math.Max(805,ClientSize.Height);
        body.Width=w-349;
        int[] sizes={18,15,13,15,23,16};
        for(int k=0;k<6;k++)table.Columns[k].Width=(table.Width-26)*sizes[k]/100;
    }
    void Error(string text){
        if(testing){Close();return;}
        MessageBox.Show(this,text,"RT Sentinel",MessageBoxButtons.OK,MessageBoxIcon.Warning);
    }
    bool CanDiscard(){
        return testing||current==null||((current.state!="target_timeout")&&!current.busy&&current.received==0&&String.IsNullOrEmpty(current.thumb)&&String.IsNullOrEmpty(current.baseline))||
            MessageBox.Show(this,"Discard the active investigation and baseline? Listening will stop. Held selections remain in memory.",
            "Leave investigation",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;
    }
    void Renew(){
        if(CanDiscard()){renew.Enabled=false;hash.Clear();progress.Text="Creating identity…";Send("renew");}
    }
    bool closing;
    protected override void OnFormClosing(FormClosingEventArgs e){
        if(changing||reading){closing=true;e.Cancel=true;}
        base.OnFormClosing(e);
    }
    async void Switch(bool next){
        if(reading||changing||worker!=null&&next==live)return;
        if(!CanDiscard())return;
        changing=true;shell.Enabled=false;
        try{
            var old=worker;worker=null;current=null;
            progress.Text="Closing previous investigation…";
            if(old!=null)await System.Threading.Tasks.Task.Run(()=>old.Dispose());
            live=next;current=null;hash.Clear();
            files.Visible=!live;target.Visible=live;target.Enabled=false;identity.Text="";
            foreach(var b in new[]{online,offline}){
                bool active=(b==online)==live;
                b.BackColor=active?teal:Color.White;b.ForeColor=active?Color.White:navy;
                b.Text=(b==online?"&2   Live target":"&1   Files")+(active?"  ✓":"");
                b.AccessibleName=(b==online?"Live target":"Files")+(active?" selected":"");
            }
            keep.Enabled=false;plot.Data=null;plot.Invalidate();table.Items.Clear();explain.Clear();
            foreach(var l in new[]{state,counts,summary,details,domain,notice,comparison,baseLabel,expiry,identity})l.Text="";
            progress.Text="Opening isolated worker…";
            worker=await System.Threading.Tasks.Task.Run(()=>new Worker(this,UpdateFrame,live));
            worker.Begin();
        }catch{Error("Could not switch safely. Close and check your installation.");Close();}
        finally{changing=false;shell.Enabled=true;if(closing)Close();}
    }
    void Send(string cmd){
        if(reading||worker==null)return;
        try{worker.Send(cmd);}
        catch{Error("Investigation worker unavailable. Reopen RT Sentinel.");}
    }
    void MoveBy(int n){
        if(current!=null&&current.received>0)Send("select "+Math.Max(0,Math.Min(current.received-1,current.index+n)));
    }
    void Choose(){
        using(var dlg=new OpenFileDialog{Title="Open private application capture",Filter="Application capture|*.json|All files|*.*",DereferenceLinks=false}){
            if(dlg.ShowDialog(this)==DialogResult.OK)ReadFile(dlg.FileName);
        }
    }
    async void ReadFile(string file){
        if(reading||live||worker==null)return;
        var sink=worker;reading=true;side.Enabled=body.Enabled=false;progress.Text="Reading file…";
        try{
            await System.Threading.Tasks.Task.Run(()=>{
                if(!Installation.LocalPath(file))throw new IOException();
                for(string p=file;p!=null;p=Path.GetDirectoryName(p))
                    if((File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new IOException();
                using(var s=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read))
                using(var r=new BinaryReader(s)){
                    if(s.Length<1||s.Length>5242880)throw new IOException();
                    sink.Send("open "+Convert.ToBase64String(r.ReadBytes((int)s.Length)));
                }
            });
        }catch{if(!IsDisposed)Error("Choose a readable local JSON file from 1 byte to 5 MiB. Avoid links and network folders.");}
        finally{if(!IsDisposed){reading=false;side.Enabled=body.Enabled=true;progress.Text="Local files only";if(closing)Close();}}
    }
    bool Settings(){
        int p;
        if(!Regex.IsMatch(ip.Text,@"\A192\.168\.56\.[1-9][0-9]{0,2}\z")||
           int.Parse(ip.Text.Split('.')[3])>254||!Regex.IsMatch(port.Text,@"\A[0-9]{5}\z")||
           !int.TryParse(port.Text,out p)||p<49152||p>65535){
            Error("Choose an isolated 192.168.56.1–254 address and port 49152–65535.");return false;}
        return true;
    }
    void Kit(){
        if(!Settings()||current==null||String.IsNullOrEmpty(current.thumb))return;
        try{
            Installation.CheckPayload();
            using(var dialog=new FolderBrowserDialog{Description="Save public pairing kit under an empty name on a trusted local drive"}){
                if(dialog.ShowDialog(this)!=DialogResult.OK)return;
                string dir=Path.Combine(dialog.SelectedPath,"RT-Pair-"+current.thumb.Substring(0,10)+"-"+port.Text);
                if(!Installation.LocalPath(dir)||Directory.Exists(dir))throw new IOException();
                for(string p=dialog.SelectedPath;p!=null;p=Path.GetDirectoryName(p))
                    if((File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new IOException();
                Directory.CreateDirectory(dir);
                ExportKit(dir);
                MessageBox.Show(this,"Copy these three public files to a new private guest folder. Run sh pair.sh init there and check both pins.\n\n"+dir,"Pairing kit");
            }
        }catch{Error("Cannot create kit. Choose another trusted local folder. Existing files are preserved.");}
    }
    void ExportKit(string dir){
        if(!Settings()||!live||!Regex.IsMatch(current.thumb,@"\A[0-9A-F]{64}\z"))throw new IOException();
        File.Copy(Path.Combine(folder,"pair.sh"),Path.Combine(dir,"pair.sh"));
        WriteNew(dir,"receiver.pem",current.publicCert.Trim()+"\n");
        WriteNew(dir,"send.sh","#!/bin/sh\nexec sh pair.sh send "+current.thumb+" "+ip.Text+" "+port.Text+"\n");
    }
    static void WriteNew(string dir,string name,string text){
        using(var f=new FileStream(Path.Combine(dir,name),FileMode.CreateNew,FileAccess.Write))
        using(var sw=new StreamWriter(f,Encoding.ASCII))sw.Write(text.Replace("\r",""));
    }
    void Arm(){
        var expected=Regex.Replace(hash.Text,@"[:\s]","").ToUpperInvariant();
        if(!Settings())return;
        if(!Regex.IsMatch(expected,@"\A[A-F0-9]{64}\z")||!Regex.IsMatch(peer.Text,@"\A192\.168\.56\.[1-9][0-9]{0,2}\z")||
            peer.Text==ip.Text||int.Parse(peer.Text.Split('.')[3])>254||idle.Value>duration.Value){
            Error("Check the guest SHA-256, unique guest IPv4 and idle limit. Idle cannot exceed capture.");return;}
        elapsed.Restart();listen.Enabled=false;
        Send("arm "+ip.Text+" "+peer.Text+" "+port.Text+" "+expected+" "+(int)duration.Value+" "+(int)idle.Value);
    }
    void Review(){
        if(current==null||String.IsNullOrEmpty(current.review))return;
        if(MessageBox.Show("Review "+current.review+"\n\nDo the workload, conditions and marker meanings match? Declarations alone cannot prove equivalence.",
            "Review revisions",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes)Send("review");
    }


    void UpdateFrame(Frame f){
        if(changing)return;
        if(f==null){Error("Worker stopped unexpectedly. Close and restart RT Sentinel.");Close();return;}
        try{
            current=f;target.Enabled=live;keep.Enabled=CanKeep(f);
            ShowText(state,(f.simulated?"SYNTHETIC":live?"LIVE TARGET":"LOCAL FILE")+"    /    "+f.state.Replace('_',' ').ToUpperInvariant());
            ShowText(notice,!String.IsNullOrEmpty(f.warning)?f.warning:!String.IsNullOrEmpty(f.name)?f.name:
                !String.IsNullOrEmpty(f.detail)?f.detail:!live?"Open a capture or choose Original to investigate a synthetic missed deadline.":
                f.busy?"One client only. Provisional rows are excluded from comparison.":"Check the isolated adapter, then create a short-lived receiver identity.");
            ShowText(counts,f.received==0?(f.state=="target_timeout"?"No completed response   /   no deadline verdict":live?"Awaiting completed rows"+(String.IsNullOrEmpty(f.window)?"":"   /   "+f.window):"No selection   /   open a capture or try Original"):String.Format("{0} received    /    {1} expected on seen streams    /    {2} late    /    {3} streams    /    {4}",
                f.received,f.planned,f.misses,f.streams,live?(String.IsNullOrEmpty(f.window)?"One client":f.window):f.received==0?"No file saved":"In memory"));
            progress.Text=live?f.busy?"Attempt active":"Private · one attempt per listen":"Local files only";
            plot.Data=f;plot.Invalidate();
            plot.AccessibleDescription=f.received>0?"Positions "+(f.from+1)+" to "+(f.from+f.jobs.Length)+". Selected "+(f.index+1)+", "+f.title+". "+f.timing:"No completed job";
            ShowText(summary,f.received>0?f.title+"     /     Position "+(f.index+1):f.title);ShowText(details,f.timing);ShowText(domain,f.bounds);
            table.BeginUpdate();
            try{
                table.Items.Clear();
                foreach(var row in f.fields){
                    var item=new ListViewItem(row){ToolTipText=String.Join("   /   ",row)};
                    if(!contrast&&!row[3].StartsWith("-")&&row[3]!="0 ns")item.BackColor=Color.LemonChiffon;
                    table.Items.Add(item);
                }
            }finally{table.EndUpdate();}
            string evidence=f.received>0&&!String.IsNullOrEmpty(f.fault)?f.fault+"\r\n"+f.faultBounds+"\r\n"+f.faultAdvice+"\r\n"+f.analysis:
                !String.IsNullOrEmpty(f.analysis)?f.analysis:f.detail;
            if(f.fields.Length>0&&String.IsNullOrEmpty(f.record))evidence+="\r\n\r\nInterval   /   elapsed   /   budget   /   excess   /   end ns   /   change\r\n"+String.Join("\r\n",f.fields.Select(r=>String.Join("   /   ",r)));
            if(!String.IsNullOrEmpty(f.record)&&f.received>0)evidence+="\r\n\r\n"+f.record.Replace("\n","\r\n");
            if(!String.IsNullOrEmpty(f.warning))evidence=f.warning+"\r\n"+evidence;
            if(!String.IsNullOrEmpty(f.comparison))evidence+="\r\nComparison   /   "+f.comparison;
            evidence=(evidence??"").Replace("\r\n","\n").Replace("\n","\r\n");
            if(explain.Text!=evidence)explain.Text=evidence;
            ShowText(baseLabel,f.baseline==""?"No baseline selected":"Baseline   /   "+f.baseline);
            ShowText(comparison,f.comparison==""?"Use a complete run as baseline, then load a distinct run. Review revision changes explicitly.":f.comparison);
            var hasKey=!String.IsNullOrEmpty(f.thumb);
            ShowText(identity,hasKey?"Windows SHA-256\n"+f.thumb.Substring(0,32)+"\n"+f.thumb.Substring(32):"No Windows identity yet");
            ShowText(expiry,hasKey?"Expires "+f.expires.Substring(0,19).Replace("T"," ")+" UTC":"Use a trusted host-only adapter");
            listen.Enabled=kit.Enabled=hasKey&&!f.busy;cancel.Enabled=f.busy;
            renew.Enabled=hash.Enabled=ip.Enabled=peer.Enabled=port.Enabled=duration.Enabled=idle.Enabled=!f.busy;
            foreach(var b in moves)b.Enabled=f.received>0&&(b.Text!="Next &miss"||f.misses>0);
            unpin.Enabled=!String.IsNullOrEmpty(f.baseline);
            pin.Enabled=f.state=="complete";review.Enabled=!String.IsNullOrEmpty(f.review);
#if LIVE_QA
            if(testing)Exercise(f);
#endif
        }catch{Error("Unable to display this evidence. Close and retry.");Close();}
    }
    [STAThread]
    static int Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        bool check=args.Length==1&&args[0]=="--verify";
#if !LIVE_QA
        if(args.Length!=0&&!check&&!(args.Length==1&&args[0]=="--setup"))return 2;
#else
        if(args.Length!=1&&args.Length!=3)return 2;
#endif
        try{
            Installation.Validate(args.Length==0||args[0]=="--setup");
            if(args.Length==1&&args[0]=="--setup"){Installation.Help(null);return 0;}
            if(check)return 0;
            using(var view=new Studio(args)){Application.Run(view);return args.Length==0?0:view.Code;}
        }catch(Exception e){
            if((args.Length==0||args[0]=="--setup")&&MessageBox.Show(e.Message+"\nOpen the verified browser studio instead?",
                "RT Sentinel preflight",MessageBoxButtons.YesNo)==DialogResult.Yes){
                try{Installation.OpenStudio("");return 0;}catch{MessageBox.Show("Check the release files and their hashes.");}
            }
            return 3;
        }
    }
}
