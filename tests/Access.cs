#if LIVE_QA
using System;
using System.Drawing;
using System.Linq;
using System.IO;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
partial class Studio {
    // QA only. All popup handles are restricted to the current UI thread and current process.
    [DllImport("user32.dll")] static extern IntPtr GetActiveWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd,out uint pid);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd,System.Text.StringBuilder buf,int n);
    [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr parent,int id);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
    Timer guard=new Timer();
    int step,errors,checks;
    Stopwatch elapsedTest=Stopwatch.StartNew();
    readonly string sink=Path.Combine(Installation.Folder,"access.log");
    void Line(string s){File.AppendAllText(sink,s+Environment.NewLine);}
    void Verify(bool ok,string description){checks++;if(!ok){errors++;Line("FAIL "+description);}}
    void PrepareCheck(){
        // The parent process starts this QA copy hidden. Realize the test surface without presenting a user window.
        ShowInTaskbar=false;Opacity=0;
        guard.Interval=120;guard.Tick+=(s,e)=>{if(elapsedTest.ElapsedMilliseconds>80000){Line("FAIL watchdog "+step);Close();}};
        guard.Start();
        FormClosed+=(s,e)=>{guard.Stop();guard.Dispose();Line(String.Format("exit={0} checks={1} errors={2} step={3}",Code,checks,errors,step));};
        using(var graphic=CreateGraphics())Line("dpi "+graphic.DpiX+" high contrast "+contrast+" working "+Screen.FromControl(this).WorkingArea.Size);
    }
    IEnumerable<Control> Nodes(Control root){
        foreach(Control c in root.Controls){
            if(!c.Visible)continue;
            yield return c;
            if(c is Panel)foreach(var child in Nodes(c))yield return child;
        }
    }
    void Scan(Control root,string mode){
        var keys=new Dictionary<char,string>();
        int total=0;
        foreach(var c in Nodes(root)){
            if(c is Label){
                Size sz=TextRenderer.MeasureText(c.Text,c.Font,new Size(c.Width,10000),TextFormatFlags.WordBreak|TextFormatFlags.NoPrefix);
                if(sz.Height>c.Height+1&&c.Text.Length>0)Verify(false,"NOTE possible clipping "+c.Text.Split('\n')[0].Substring(0,Math.Min(c.Text.Split('\n')[0].Length,35))+" height="+sz.Height+" box="+c.Height);
                continue;
            }
            if(!(c is Button||c is TextBox||c is NumericUpDown||c is Plot||c is ListView))continue;
            total++;
            var a=c.AccessibilityObject;
            Verify(!String.IsNullOrWhiteSpace(a.Name),"accessible name "+c.GetType().Name);
            Verify(a.Role!=AccessibleRole.None,"role "+a.Name);
            if(c.Enabled&&!(c is Plot))Verify(c.TabStop&&c.CanSelect,"keyboard access "+a.Name);
            if(c is Button){
                int at=c.Text.IndexOf('&');
                if(at>=0){
                    char key=Char.ToUpperInvariant(c.Text[at+1]);
                    Verify(!keys.ContainsKey(key),mode+" duplicate shortcut "+key+" with "+c.Text);
                    keys[key]=c.Text;
                }
            }
            if(mode=="live"||mode=="matched"||mode=="notes")
                Line("peer "+mode+" "+a.Role+" "+(a.Name??"")+" enabled="+c.Enabled);
        }
        Line(mode+" accessible="+total+" keys="+String.Join("",keys.Keys));
    }
    Button FindButton(string text){return Nodes(shell).OfType<Button>().First(b=>b.Text.Replace("&","").StartsWith(text));}
    void Command(Keys keys,Control goal){
        Verify(goal.CanFocus,"test host has focusable control "+goal.AccessibleName);
        Line("before target="+goal.AccessibleName+" form="+ContainsFocus+" source="+(live?renew.Focused:load.Focused)+" evidence="+explain.Focused+" active="+(ActiveControl==null?"(none)":ActiveControl.AccessibleName));
        Message m=new Message();Verify(ProcessCmdKey(ref m,keys),"command handled "+keys);
        Line("after form="+ContainsFocus+" source="+(live?renew.Focused:load.Focused)+" evidence="+explain.Focused+" active="+(ActiveControl==null?"(none)":ActiveControl.AccessibleName));
        Verify(goal.Focused,"focus "+keys+" target "+goal.Name);
    }
    void Dialog(Action open,bool setup){
        using(var t=new Timer{Interval=120}){
            bool seen=false;
            t.Tick+=(s,e)=>{
                Form f=Form.ActiveForm;
                if(f==null||f==this)f=Application.OpenForms.Cast<Form>().FirstOrDefault(x=>x!=this&&x.Visible);
                if(f==null)return;
                t.Stop();seen=true;Scan(f,setup?"guide":"notes");
                var box=Nodes(f).OfType<TextBox>().Single();
                Verify(box.ReadOnly&&box.Multiline,"read-only modal evidence");
                Verify(box.Text.Contains(setup?"TLSv1.3":"MATCHED BASELINE"),"modal text");
                Verify(f.CancelButton!=null,"escape route");f.CancelButton.PerformClick();
            };
            t.Start();open();Verify(seen,"dialog was opened");
        }
    }
    void Confirm(bool consent){
        // Only the application-owned revision question and only with bundled synthetic inputs.
        using(var t=new Timer{Interval=120}){
            bool seen=false;
            t.Tick+=(s,e)=>{
                var h=GetActiveWindow();uint pid;GetWindowThreadProcessId(h,out pid);
                var text=new System.Text.StringBuilder(120);GetWindowText(h,text,120);
                if(pid!=(uint)Process.GetCurrentProcess().Id||text.ToString()!="Review revisions")return;
                t.Stop();seen=true;
                SendMessage(GetDlgItem(h,consent?6:7),245,IntPtr.Zero,IntPtr.Zero);
            };
            t.Start();review.PerformClick();Verify(seen,"explicit revision question "+consent);
        }
    }
    void Exercise(Frame f){
        if(changing||testingFrame)return;
        Line("step "+step+" state="+f.state+" index="+f.index+" jobs="+f.received);
        BeginInvoke(new Action(()=>{
            try{Act(f);}catch(Exception e){Line("FAIL exception "+e.ToString());Close();}
        }));
    }
    void Act(Frame f){
        switch(step++){
        case 0:
            ClientSize=new Size(1260,780);
            Scan(this,"welcome");Dialog(()=>Installation.Help(this),true);
            Command(Keys.F6,explain);Command(Keys.F6,load);
            FindButton("Original").PerformClick();break;
        case 1:
            Verify(f.index==1&&f.misses==1&&f.simulated,"example selection");
            Verify(explain.Text.Contains("213000000")&&explain.Text.Contains("prepare"),"exact selected evidence");
            Verify(plot.AccessibilityObject.Description.Contains("left")&&plot.AccessibilityObject.Description.Contains("LATE"),"plot accessible selection");
            Verify(plot.AccessibilityObject.Description.Contains("Position"),"position alternative");
            Verify(summary.Text.Contains("Position 2"),"plot position distinct from left #1");
            Verify(Nodes(body).OfType<Label>().Any(c=>c.Text.ToLowerInvariant().Contains("position")),"visible position key");
            FindButton("Previous").PerformClick();break;
        case 2: Verify(f.index==0,"previous");FindButton("Next miss").PerformClick();break;
        case 3: Verify(f.index==1,"late");FindButton("Latest").PerformClick();break;
        case 4: Verify(f.index==11,"latest");FindButton("−32").PerformClick();break;
        case 5: Verify(f.index==0,"back");FindButton("+32").PerformClick();break;
        case 6: Verify(f.index==11,"forward");
            typeof(Plot).GetMethod("OnMouseClick",System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance)
                .Invoke(plot,new object[]{new MouseEventArgs(MouseButtons.Left,1,59,48,0)});break;
        case 7: Verify(f.index==0,"bar selected");pin.PerformClick();break;
        case 8: Verify(!String.IsNullOrEmpty(f.baseline),"baseline held");FindButton("Revision").PerformClick();break;
        case 9:
            Verify(f.simulated&&review.Enabled&&f.review=="v1:v2","revision question");
            if(!f.simulated||!review.Enabled)throw new Exception("Unexpected input");
            Confirm(false);Verify(current==f&&review.Enabled&&!explain.Text.Contains("MATCHED BASELINE"),"decline kept comparison closed");
            Confirm(true);break;
        case 10:
            Scan(this,"matched");Verify(f.index==1&&f.comparison.Contains("1 recovered")&&f.record.Contains("-165000000 ns"),"accepted revision");
            keep.PerformClick();Dialog(()=>inspect.PerformClick(),false);
            unpin.PerformClick();break;
        case 11: Verify(f.baseline==""&&f.comparison=="","unpin");FindButton("Clear active").PerformClick();break;
        case 12:
            Verify(!pin.Enabled&&!keep.Enabled&&inspect.Enabled&&!moves.Any(b=>b.Enabled),"clear with held selection");
            online.PerformClick();break;
        case 13:
            Verify(live&&f.state=="ready"&&f.received==0,"isolated mode");
            Scan(this,"live");Command(Keys.F6,explain);Command(Keys.F6,renew);
            // Model the enabled-state branch while waiting, without opening any socket.
            renew.Enabled=false;cancel.Enabled=true;Command(Keys.F6,explain);Command(Keys.F6,cancel);
            renew.Enabled=true;cancel.Enabled=false;
            Verify(duration.Minimum==5&&duration.Maximum==600&&idle.Minimum==1&&idle.Maximum==60,"limits");
            Verify(!listen.Enabled&&!cancel.Enabled&&!kit.Enabled,"no auto listening or kit");
            Verify(notes[0]!=null&&notes[1]==null,"preserved one selection only");
            offline.PerformClick();break;
        case 14: Forget(0);Verify(!live&&!inspect.Enabled,"erased both held slots");ReadFile(Path.Combine(folder,"stress.json"));break;
        case 15:
            Verify(f.received==10000&&f.misses==10000,"largest input");ClientSize=new Size(1000,610);
            Scan(this,"compact");Verify(HorizontalScroll.Visible&&VerticalScroll.Visible,"compact scroll");
            Command(Keys.F6,explain);FindButton("Latest").PerformClick();break;
        case 16:
            Verify(f.index==9999&&f.from==9984,"last visible range");Send("open /w==");break;
        case 17:
            Verify(f.index==9999&&f.received==10000&&!String.IsNullOrEmpty(f.warning)&&!keep.Enabled,"bad UTF-8 previous retained, hold blocked");
            Send("clear");break;
        case 18:
            Verify(f.received==0&&f.baseline==""&&String.IsNullOrEmpty(f.warning),"recovery");
            foreach(string name in new[]{"conflict","zero","abrupt","guard"}){
                var item=new JavaScriptSerializer().Deserialize<Frame>(File.ReadAllText(Path.Combine(folder,name+".json")));
                testingFrame=true;try{UpdateFrame(item);}finally{testingFrame=false;}
                if(name=="conflict")Verify(!keep.Enabled&&!pin.Enabled&&explain.Text.Contains("earliest"),"conflicting guard");
                if(name=="zero")Verify(!pin.Enabled&&keep.Enabled&&summary.Text.Contains("TIMEOUT"),"initial guard");
                if(name=="abrupt")Verify(!pin.Enabled&&!keep.Enabled&&notice.Text.Contains("unfinished bytes"),"interrupted");
                if(name=="guard")Verify(!pin.Enabled&&keep.Enabled&&explain.Text.Contains("bracket"),"guard after provisional rows");
            }
            Code=errors==0?0:1;Close();break;
        default:throw new Exception("Extra frame");
        }
    }
    bool testingFrame;
}
#endif
