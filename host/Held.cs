using System;
using System.Drawing;
using System.Windows.Forms;

partial class Studio {
    // Bounded text only. These strings never return to either worker.
    readonly string[] notes=new string[2];
    Button keep,inspect;
    void NoteControls(){
        keep=Make(body,"&Keep selection",0,757,163,Remember);
        inspect=Make(body,"&Held evidence (0)",174,757,176,OpenNotes);
        inspect.Enabled=keep.Enabled=false;
        TextAt(body,"Memory only   /   one selection per source   /   clears on exit",367,757,551,32,9);
        tips.SetToolTip(keep,"Keep the selected job with its matched baseline, or the timeout. No file is created.");
        tips.SetToolTip(inspect,"Read or forget selected evidence without loading it into a worker.");
    }
    void UpdateNotes(){
        int count=(notes[0]!=null?1:0)+(notes[1]!=null?1:0);
        inspect.Enabled=count>0;
        inspect.Text="&Held evidence ("+count+")";
        inspect.AccessibleName="Held evidence, "+count+(count==1?" selection":" selections");
    }
    bool CanKeep(Frame f){
        return f!=null&&!f.busy&&(f.state=="complete"||f.state=="target_timeout")&&
            String.IsNullOrEmpty(f.warning)&&!String.IsNullOrEmpty(f.record)&&f.record.Length<=16384;
    }
    void Remember(){
        Frame f=current;
        int index=live?1:0;
        if(!CanKeep(f))return;
        if(!testing&&notes[index]!=null&&MessageBox.Show(this,"Replace the held selection for this source?",
            "Keep selection",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        string source=live?"LIVE TARGET   /   isolated TLS session":f.simulated?"SYNTHETIC   /   Files":"FILE   /   declared QNX, unauthenticated";
        notes[index]=source+"   /   "+f.state.ToUpperInvariant()+"\r\nAll timing values in ns unless labeled. Read-only.\r\n\r\n"+
            f.record.Replace("\r","").Replace("\n","\r\n");
        UpdateNotes();progress.Text="Selection held in memory";
    }
    void Forget(int index){notes[index]=null;UpdateNotes();}
    void OpenNotes(){
        using(var dialog=new Form{Text="Held evidence   /   Private review",Font=Font,StartPosition=FormStartPosition.CenterParent,
            MinimumSize=new Size(480,360),ClientSize=new Size(910,620),MinimizeBox=false}){
            var panel=new FlowLayoutPanel{Dock=DockStyle.Top,Height=48,AutoSize=true,WrapContents=true};
            var box=new TextBox{ReadOnly=true,Multiline=true,Dock=DockStyle.Fill,ScrollBars=ScrollBars.Vertical,
                AccessibleName="Held selection and available baseline",BackColor=SystemColors.Window,Font=new Font("Consolas",10)};
            int selected=live?1:0;
            if(notes[selected]==null)selected=1-selected;
            var filesButton=Make(panel,"&Files",0,0,107,()=>{selected=0;box.Text=notes[0];box.Focus();});
            var liveButton=Make(panel,"&Live",0,0,107,()=>{selected=1;box.Text=notes[1];box.Focus();});
            Action refresh=()=>{
                filesButton.Enabled=notes[0]!=null;liveButton.Enabled=notes[1]!=null;
                box.Text=notes[selected];
            };
            Make(panel,"For&get this selection",0,0,185,()=>{
                if(MessageBox.Show(dialog,"Forget this held selection?","Private review",MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
                Forget(selected);selected=1-selected;
                if(notes[selected]==null)dialog.Close();else refresh();
            });
            dialog.CancelButton=Make(panel,"Close",0,0,110,()=>dialog.Close());
            dialog.Controls.Add(box);dialog.Controls.Add(panel);refresh();
            dialog.ShowDialog(this);
        }
    }
}
