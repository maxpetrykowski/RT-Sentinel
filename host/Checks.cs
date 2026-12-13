#if LIVE_QA
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Windows.Forms;

partial class Studio {
    int step,changes,frames,cycles;
    bool early;
    Timer watchdog=new Timer();
    Stopwatch clock=Stopwatch.StartNew();
    long last,max;int peakStep;
    void Sample(){
        if(args[0]!="--retention")return;
        GC.Collect();GC.WaitForPendingFinalizers();GC.Collect();
        using(var self=Process.GetCurrentProcess()){
            File.AppendAllText(Path.Combine(folder,"retention.tsv"),String.Format("{0}\t{1}\t{2}\t{3}\t{4}\n",
                cycles,self.HandleCount,GC.GetTotalMemory(false),self.PrivateMemorySize64,self.WorkingSet64));
            if(self.WorkingSet64>=470L*1048576||GC.GetTotalMemory(false)>=160L*1048576)throw new Exception();
        }
    }
    void Accessible(Control box){
        foreach(Control c in box.Controls){
            if((c is Button||c is TextBox||c is NumericUpDown||c is ListView||c is Plot)&&
               String.IsNullOrWhiteSpace(c.AccessibleName))throw new Exception();
            if(c is Panel)Accessible(c);
        }
    }
    void PrepareCheck(){
        if(args[0]=="--guest-check"&&args.Length!=3)throw new Exception();
        watchdog.Interval=40;
        watchdog.Tick+=(s,e)=>{
            long now=clock.ElapsedMilliseconds;
            if(last>0&&now-last>max){peakStep=step;max=now-last;}
            last=now;
            if(now>(args[0]=="--retention"?270000:args.Length==1?70000:180000))Close();
        };
        watchdog.Start();
        FormClosed+=(s,e)=>{
            watchdog.Stop();watchdog.Dispose();
            File.AppendAllText(Path.Combine(folder,"exercise.log"),String.Format("{0} code={1} step={2} frames={3} mode switches={4} cycles={5} peak 40ms tick gap={6}ms at step={7} samples={8}\n",
                args[0],Code,step,frames,changes,cycles,max,peakStep,Path.GetFileName(sampleFolder??"")));
        };
    }
    string sampleFolder;
    void Snap(string name){
        if(args[0]=="--retention")return;if(args[0]!="--qa")throw new Exception();
        if(sampleFolder==null){
            sampleFolder=Path.Combine(folder,"qa-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(sampleFolder);
        }
        var begin=clock.ElapsedMilliseconds;
        using(var bmp=new Bitmap(shell.Width,shell.Height)){
            shell.DrawToBitmap(bmp,new Rectangle(Point.Empty,bmp.Size));
            var paint=clock.ElapsedMilliseconds;
            using(var stream=new FileStream(Path.Combine(sampleFolder,name+".png"),FileMode.CreateNew,FileAccess.Write))
                bmp.Save(stream,System.Drawing.Imaging.ImageFormat.Png);
            var write=clock.ElapsedMilliseconds;
            File.AppendAllText(Path.Combine(sampleFolder,"shots.log"),String.Format("{0} begin={1} paint={2} encodeAndWrite={3} ms\n",name,begin,paint-begin,write-paint));
        }
    }
    void Change(bool b){
        changes++;
        BeginInvoke(new Action(()=>Switch(b)));
    }
    void Exercise(Frame f){
        frames++;
        if(f.state=="settings_error"||f.state=="untrusted"||f.state=="invalid"||f.state=="unavailable")throw new Exception();
        if(args[0]=="--qa"||args[0]=="--retention"){
            if(step==0){
                Accessible(shell);
                if(!Installation.Guide().Contains("TLSv1.3")||keep.Enabled||inspect.Enabled||moves.Exists(x=>x.Enabled))throw new Exception();
                Snap("Welcome");step++;Send("demo1");return;}
            if(step==1&&f.state=="complete"){
                if(!explain.Text.Contains("Interval   /   end")||review.Enabled||!pin.Enabled||table.AccessibleName==null)throw new Exception();
                if(!f.simulated||table.Items.Count!=6||!summary.Text.Contains("LATE")||f.misses!=1)throw new Exception();
                if(!plot.AccessibleDescription.Contains("LATE"))throw new Exception();Snap("Original");step++;if(!ProcessMnemonic('b'))throw new Exception();return;
            }
            if(step==2&&f.baseline!=""){Snap("Pinned");step++;Send("demo2");return;}
            if(step==3&&review.Enabled){if(f.misses!=0||f.record.Contains("MATCHED BASELINE"))throw new Exception();Snap("Pending");step++;Send("review");return;}
            if(step==4&&f.comparison.StartsWith("Recovered")){
                if(!f.comparison.Contains("1 recovered")||!f.comparison.Contains("0 newly late"))throw new Exception();
                Snap("Matched");
                if(!keep.Enabled||!ProcessMnemonic('k')||notes[0]==null||!notes[0].Contains("MATCHED BASELINE")||
                    !notes[0].Contains("-165000000 ns")||notes[1]!=null)throw new Exception();
                Snap("Kept");ClientSize=new Size(1100,720);Snap("Review");step++;
                BeginInvoke(new Action(()=>ReadFile(Path.Combine(folder,"stress.json"))));return;
            }
            if(step==5&&f.received==10000){
                if(f.jobs.Length>32||table.Items.Count!=8)throw new Exception();
                Snap("Stress");step++;BeginInvoke(new Action(()=>{if(!ProcessMnemonic('n'))Close();}));return;
            }
            if(step==6&&f.received==10000){if(f.index!=1)throw new Exception();step++;Send("open /w==");return;}
            if(step==7&&f.warning!=null&&f.received==10000){step++;Change(true);return;}
            if(step==8&&live&&f.state=="ready"){
                if(f.received!=0||f.baseline!="")throw new Exception();
                if(notes[0]==null||notes[1]!=null||!inspect.Enabled||keep.Enabled)throw new Exception();
                if(cycles==0)Snap("Connect");
                step++;Change(false);return;
            }
            if(step==9&&!live&&f.state=="ready"){
                Sample();if(++cycles<(args[0]=="--retention"?60:12)){step=8;Change(true);return;}
                Forget(0);if(inspect.Enabled)throw new Exception();
                Code=0;Close();
            }
            return;
        }
        if(args[0]!="--guest-check")throw new Exception();
        if(step==0){step++;Change(true);return;}
        if(step==1&&live){step++;Send("renew");return;}
        if(step==2&&!String.IsNullOrEmpty(f.thumb)){
            hash.Text=args[1];duration.Value=35;idle.Value=6;
            ExportKit(args[2]);
            if(!File.ReadAllText(Path.Combine(args[2],"send.sh")).Contains(f.thumb+" 192.168.56.1 51782"))throw new Exception();
            WriteNew(args[2],"trust.txt","cat > receiver.pem <<'RTPEM'\n"+f.publicCert.Trim()+"\nRTPEM\n");
            WriteNew(args[2],"public.sha",f.thumb);
            step++;Arm();return;
        }
        if(step==3&&f.state=="listening"){if(f.window!="35 s capture  /  6 s idle")throw new Exception();step++;Send("cancel");return;}
        if(step==4&&f.state=="cancelled"){step++;Arm();return;}
        if(step==5&&f.state=="target_timeout"){
            if(!CanKeep(f)||!summary.Text.Contains("TIMEOUT")||!details.Text.Contains("guard")||!domain.Text.Contains("monotonic")||pin.Enabled)throw new Exception();
            step++;Arm();return;
        }
        if(f.state=="receiving"){early=true;return;}
        if(f.state!="complete")return;
        if(f.simulated||table.Items.Count!=3)throw new Exception();
        if(step==6){
            if(f.misses!=1||!early||!summary.Text.Contains("LATE"))throw new Exception();
            step++;Send("pin");return;
        }
        if(step==7&&f.baseline!=""){step++;early=false;Arm();return;}
        if(step==8&&review.Enabled){
            if(f.misses!=0||!early)throw new Exception();
            step++;Send("review");return;
        }
        if(step==9&&f.comparison.StartsWith("Recovered")&&f.comparison.Contains("1 recovered")&&f.comparison.Contains("0 newly late")){
            Remember();if(notes[1]==null||notes[1].Contains(f.thumb)||!notes[1].Contains("MATCHED BASELINE"))throw new Exception();
            Forget(1);Code=0;Close();
        }
    }
}
#endif
