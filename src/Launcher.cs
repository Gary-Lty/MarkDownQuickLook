using System.Diagnostics;
using System.IO;
using System.IO.Pipes;

namespace MarkDownQuickLook;

// A closed window can be reused briefly. Visible windows always stay independent.
internal static class Launcher
{
    internal static readonly string? Session = Environment.GetEnvironmentVariable("MDQL_SESSION");
    internal static readonly bool Probe = Environment.GetCommandLineArgs().Skip(1).Contains("--probe");
    internal static string Pipe => "MarkDownQuickLook-2-" + Process.GetCurrentProcess().SessionId +
        (Probe ? "-test-" + Session : "");

    [STAThread]
    public static void Main(string[] args)
    {
        if ((!Probe || Session != null) && TryReuse(args.FirstOrDefault(s => s != "--probe"))) return;
        App.Main();
    }

    static bool TryReuse(string? path)
    {
        using var client = new NamedPipeClientStream(".", Pipe, PipeDirection.InOut, PipeOptions.CurrentUserOnly);
        try {
            client.Connect(0);
            var writer = new BinaryWriter(client);
            writer.Write(Process.GetCurrentProcess().StartTime.ToUniversalTime().Ticks);
            writer.Write(path == null ? "" : Path.GetFullPath(path));
            writer.Flush();
            if (Probe) Console.WriteLine(new BinaryReader(client).ReadString());
            return true;
        } catch (Exception ex) when (ex is IOException or TimeoutException or UnauthorizedAccessException) {
            return false;
        }
    }
}
