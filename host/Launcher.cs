using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

internal static class Launcher {
    static bool Matches(string file, byte[] expected) {
        using (var s = File.OpenRead(file))
        using (var sha = SHA256.Create())
            return Convert.ToBase64String(sha.ComputeHash(s)) == Convert.ToBase64String(expected);
    }

    [STAThread]
    public static int Main(string[] args) {
        try {
            var self = Assembly.GetExecutingAssembly();
            byte[] page;
            using (var stream = self.GetManifestResourceStream("studio"))
            using (var buffer = new MemoryStream()) {
                stream.CopyTo(buffer);
                page = buffer.ToArray();
            }
            byte[] digest;
            using (var sha = SHA256.Create()) digest = sha.ComputeHash(page);
            string name = "Sentinel-" + BitConverter.ToString(digest, 0, 6).Replace("-", "") + ".html";
            string target = Path.Combine(Path.GetDirectoryName(self.Location), name);
            if (!File.Exists(target))
                using (var output = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    output.Write(page, 0, page.Length);
            if (!Matches(target, digest)) throw new IOException("The companion file did not match this build. Move the executable to a fresh folder.");
            if (args.Length == 1 && args[0] == "--verify") return 0;
            string edge = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(edge)) {
                string url = new Uri(target).AbsoluteUri;
                Process.Start(new ProcessStartInfo(edge, "--app=\"" + url + "\"") { UseShellExecute = false });
            } else Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
            return 0;
        } catch (Exception error) {
            if (args.Length == 0) MessageBox.Show(error.Message, "RT Sentinel", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
