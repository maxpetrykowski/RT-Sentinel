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

public class PointJob {
    public string key {get;set;}
    public int id {get;set;}
    public double total {get;set;}
    public double d {get;set;}
    public bool late {get;set;}
}
public class Frame {
    public string source {get;set;}
    public string record {get;set;}
    public string warning {get;set;}
    public string expires {get;set;}
    public string window {get;set;}
    public string fault {get;set;}
    public string faultBounds {get;set;}
    public string faultAdvice {get;set;}
    public string state {get;set;}
    public string detail {get;set;}
    public string name {get;set;}
    public string thumb {get;set;}
    public string publicCert {get;set;}
    public string comparison {get;set;}
    public string review {get;set;}
    public string baseline {get;set;}
    public string title {get;set;}
    public string timing {get;set;}
    public string bounds {get;set;}
    public string analysis {get;set;}
    public string[][] fields {get;set;}
    public int index {get;set;}
    public int from {get;set;}
    public int streams {get;set;}
    public int received {get;set;}
    public int planned {get;set;}
    public int misses {get;set;}
    public bool busy {get;set;}
    public bool simulated {get;set;}
    public bool follow {get;set;}
    public PointJob[] jobs {get;set;}
}
class Plot:Panel {
    public Frame Data;
    public Action<int> Pick;
    int Step {get{return Math.Max(1,(Width-68)/Math.Max(10,Data.jobs.Length));}}
    public Plot(){AccessibleRole=AccessibleRole.Graphic;DoubleBuffered=true;BackColor=SystemInformation.HighContrast?SystemColors.Window:Color.White;AccessibleName="Response relative to each deadline. Use Previous or Next to select.";}
    protected override void OnMouseClick(MouseEventArgs e){
        if(Data==null || e.X<58)return;
        int i=(e.X-58)/Step;
        if(i<Data.jobs.Length)Pick(i+Data.from);
    }
    protected override void OnPaint(PaintEventArgs e){
        base.OnPaint(e);
        Graphics g=e.Graphics;
        if(Data==null||Data.jobs.Length==0){
            g.DrawString("No completed jobs in this session.",Font,SystemInformation.HighContrast?SystemBrushes.WindowText:Brushes.DarkSlateGray,18,46);
            return;
        }
        double max=Math.Max(1.15,Data.jobs.Max(z=>z.total/z.d)*1.14);
        int h=Height-38,y=h-(int)(h/max)+12;
        g.DrawString("100%",Font,SystemInformation.HighContrast?SystemBrushes.WindowText:Brushes.DimGray,4,y-9);
        for(int i=0;i<Data.jobs.Length;i++){
            var z=Data.jobs[i];int x=58+i*Step,w=Step-5;
            int v=(int)(h*z.total/z.d/max);
            if(Data.from+i==Data.index)g.FillRectangle(SystemInformation.HighContrast?SystemBrushes.Highlight:Brushes.LightCyan,x,0,w,Height);
            g.FillRectangle(SystemInformation.HighContrast?SystemBrushes.WindowText:z.late?Brushes.Firebrick:Brushes.Teal,x,12+h-v,w,Math.Max(1,v));
            if(z.late)g.DrawString("!",Font,SystemInformation.HighContrast?SystemBrushes.WindowText:Brushes.Maroon,x,Math.Max(0,h-v-6));
            if(Data.from+i==Data.index)g.DrawRectangle(SystemInformation.HighContrast?SystemPens.HighlightText:Pens.MidnightBlue,x,1,w,Height-3);
            if(Step>=45||i%4==0)g.DrawString((i+Data.from+1).ToString(),Font,SystemInformation.HighContrast?SystemBrushes.WindowText:Brushes.DarkSlateGray,x,Height-21);
        }
        using(var p=new Pen(SystemInformation.HighContrast?SystemColors.WindowText:Color.FromArgb(28,53,76),1.5f)){
            p.DashStyle=System.Drawing.Drawing2D.DashStyle.Dash;g.DrawLine(p,52,y,Width-6,y);
        }
    }
}
