using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Input;

namespace MarkDownQuickLook;

public partial class MainWindow : Window
{
    const string Page = "https://reader.invalid/index.html";
    const string Images = "https://images.invalid/";
    DateTime started = Process.GetCurrentProcess().StartTime.ToUniversalTime();
    readonly string[] args = Environment.GetCommandLineArgs().Skip(1).ToArray();
    bool Probe => Launcher.Probe;
    NamedPipeServerStream? reply;
    bool exiting;
    double Elapsed => Math.Round((DateTime.UtcNow - started).TotalMilliseconds, 1);
    double engineMs, readyMs, firstMs;
    string? file;
    Task<string>? pending;
    int version;
    CoreWebView2 Core => Browser.CoreWebView2;

    public MainWindow()
    {
        InitializeComponent();
        InitializeTheme();
        Closed += (_, _) => Browser.Dispose();
        Loaded += Initialize;
        Closing += (_, e) => {
            if (exiting || readyMs == 0 || (Probe && Launcher.Session == null) ||
                Environment.GetEnvironmentVariable("MDQL_NO_REUSE") == "1") return;
            e.Cancel = true;
            Hide();
            file = null;
            pending = null;
            version++;
            Core.PostWebMessageAsJson("{}");
            _ = WaitForNextFile();
        };
        PreviewKeyDown += (_, e) => {
            if (e.Key == Key.O && Keyboard.Modifiers == ModifierKeys.Control) {
                e.Handled = true;
                Pick();
            }
        };
    }

    async Task WaitForNextFile()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        NamedPipeServerStream? pipe = null;
        try {
            pipe = new NamedPipeServerStream(Launcher.Pipe, PipeDirection.InOut, 1,
                PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
            await pipe.WaitForConnectionAsync(timeout.Token);
            var request = await Task.Run(() => {
                var reader = new BinaryReader(pipe);
                return (time: new DateTime(reader.ReadInt64(), DateTimeKind.Utc), path: reader.ReadString());
            }).WaitAsync(timeout.Token);
            if (Probe) reply = pipe;
            else pipe.Dispose();
            started = request.time;
            engineMs = 0;
            firstMs = 0;
            readyMs = Math.Max(Elapsed, 0.1);
            Title = "MarkDownQuickLook";
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
            Show();
            Activate();
            Browser.Focus();
            await Display(request.path.Length == 0 ? null : request.path);
        } catch (Exception ex) when (ex is OperationCanceledException or IOException or UnauthorizedAccessException) {
            pipe?.Dispose();
            exiting = true;
            _ = Dispatcher.BeginInvoke(Close);
        }
    }

    void Report(string result)
    {
        if (reply == null) Console.WriteLine(result);
        else {
            using var writer = new BinaryWriter(reply);
            reply = null;
            writer.Write(result);
        }
    }

    async void Initialize(object sender, RoutedEventArgs argsEvent)
    {
        Loaded -= Initialize;
        try {
            var path = args.FirstOrDefault(a => a != "--probe");
            if (path != null && Markdown(path)) Prepare(path);
            await Browser.EnsureCoreWebView2Async(await ((App)Application.Current).Engine);
            engineMs = Elapsed;
            Core.Settings.AreHostObjectsAllowed = false;
            Core.Settings.IsStatusBarEnabled = false;
            Core.Settings.IsSwipeNavigationEnabled = false;
            // Full extraction puts web/ alongside the managed assembly in the bundle cache.
#pragma warning disable IL3000
            var assets = Path.Combine(Path.GetDirectoryName(typeof(App).Assembly.Location)!, "web");
#pragma warning restore IL3000
            if (!File.Exists(Path.Combine(assets, "index.html")))
                throw new FileNotFoundException("未找到内置渲染资源，请重新解压或下载完整版本。");
            Core.SetVirtualHostNameToFolderMapping("reader.invalid", assets,
                CoreWebView2HostResourceAccessKind.Deny);
            Core.NavigationStarting += (_, e) => e.Cancel = e.Uri.Split('#')[0] != Page;
            Core.NewWindowRequested += (_, e) => e.Handled = true;
            Core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            Core.AddWebResourceRequestedFilter(Images + "*", CoreWebView2WebResourceContext.All);
            Core.WebResourceRequested += ImageRequested;
            Core.WebMessageReceived += Message;
            Core.Navigate(Page);
            Browser.Focus();
        } catch (Exception ex) { Error(ex.Message); }
    }

    static bool Markdown(string path) => Path.GetExtension(path).ToLowerInvariant() is ".md" or ".mdown" or ".markdown" or ".mkd" or ".mdx";

    void Prepare(string path)
    {
        var full = Path.GetFullPath(path);
        if (!Markdown(full)) throw new IOException("请选择 Markdown 文档。");
        version++;
        file = full;
        Title = Path.GetFileName(file) + "   ·   MarkDownQuickLook";
        pending = ReadDocument(full);
    }

    static async Task<string> ReadDocument(string path)
    {
        // Detect BOMs, then try strict UTF-8 before older Chinese Windows encodings.
        try { return await File.ReadAllTextAsync(path, new UTF8Encoding(false, true)); }
        catch (DecoderFallbackException) {
            Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
            return await File.ReadAllTextAsync(path, Encoding.GetEncoding("GB18030"));
        }
    }

    async Task Display(string? path = null, string anchor = "")
    {
        try {
            if (path != null) Prepare(path);
            var current = version;
            var text = pending == null ? null : await pending;
            if (current != version) return;
            pending = null;
            Core.PostWebMessageAsJson(JsonSerializer.Serialize(new { text, anchor, probe = Probe, version, preference }));
        } catch (Exception ex) {
            file = null;
            pending = null;
            Error(ex.Message);
            if (!Probe) Core.PostWebMessageAsJson("{}");
        }
    }

    void Error(string msg)
    {
        if (Probe) {
            exiting = true;
            Report(JsonSerializer.Serialize(new { error = msg }));
            Application.Current.Shutdown(1);
        } else MessageBox.Show(this, msg, "无法打开文档", MessageBoxButton.OK, MessageBoxImage.Warning);
    }

    void Pick()
    {
        var dialog = new OpenFileDialog { Filter = "Markdown|*.md;*.markdown;*.mdown;*.mkd;*.mdx" };
        if (dialog.ShowDialog(this) == true) _ = Display(dialog.FileName);
    }

    async void Message(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source.Split('#')[0] != Page) return;
        try {
            using var json = JsonDocument.Parse(e.WebMessageAsJson);
            var data = json.RootElement;
            switch (data.GetProperty("type").GetString()) {
                case "ready": readyMs = Elapsed; await Display(); break;
                case "palette": ApplyWindowPalette(data.GetProperty("dark").GetBoolean()); break;
                case "preference": SavePreference(data.GetProperty("mode").GetString()); break;
                case "pick": _ = Dispatcher.BeginInvoke(Pick); break;
                case "drop":
                    if (e.AdditionalObjects.FirstOrDefault() is CoreWebView2File f) await Display(f.Path);
                    break;
                case "reload": if (file != null) await Display(file); break;
                case "close": _ = Dispatcher.BeginInvoke(Close); break;
                case "link": await Follow(data.GetProperty("href").GetString()!); break;
                case "paint": firstMs = Elapsed; break;
                case "done" when Probe:
                    var totalMs = Elapsed;
                    string? capture = null;
                    if (Environment.GetEnvironmentVariable("MDQL_CAPTURE") == "1") {
                        capture = Path.Combine(Path.GetTempPath(), $"mdql-{Guid.NewGuid():N}.png");
                        using var output = File.Create(capture);
                        await Core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, output);
                    }
                    if (Environment.GetEnvironmentVariable("MDQL_CHECK_OUTLINE") == "1") {
                        var ok = await Core.ExecuteScriptAsync("""
                            (() => {
                                const rail = document.querySelector('aside'), button = document.querySelector('#menu');
                                const main = document.querySelector('main'), initial = main.getBoundingClientRect();
                                if (rail.hidden || !rail.querySelector('[aria-current]')) return false;
                                button.click();
                                if (!rail.hidden || button.hidden || main.getBoundingClientRect().left >= initial.left) return false;
                                document.dispatchEvent(new KeyboardEvent('keydown', {key:'b', ctrlKey:true}));
                                rail.querySelector('nav .branch:last-child a').click();
                                main.click();
                                return !rail.hidden && window.scrollY > 0 && main.getBoundingClientRect().left === initial.left;
                            })()
                            """);
                        if (ok != "true") throw new InvalidOperationException("大纲交互检查失败");
                    }
                    Report(JsonSerializer.Serialize(new {engineMs,readyMs,firstMs,totalMs,capture,data}));
                    _ = Dispatcher.BeginInvoke(Close);
                    break;
            }
        } catch (Exception ex) { Error(ex.Message); }
    }

    string Resolve(string reference)
    {
        var local = Uri.UnescapeDataString(reference).Replace('/', '\\');
        if (file == null || local.StartsWith(@"\\") || local.IndexOf(':', Math.Min(local.Length, 2)) >= 0)
            throw new IOException("无法读取该路径。");
        var full = Path.GetFullPath(local, Path.GetDirectoryName(file)!);
        if (full.StartsWith(@"\\") || new DriveInfo(full[..1]).DriveType == DriveType.Network)
            throw new IOException("不自动读取网络共享。");
        return full;
    }

    async Task Follow(string href)
    {
        if (Uri.TryCreate(href, UriKind.Absolute, out var url) && url.Scheme is "http" or "https") {
            Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
            return;
        }
        var parts = href.Split('#', 2);
        if (Markdown(parts[0])) await Display(Resolve(parts[0]), parts.Length > 1 ? parts[1] : "");
    }

    void ImageRequested(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        try {
            var uri = new Uri(e.Request.Uri);
            if (e.ResourceContext != CoreWebView2WebResourceContext.Image ||
                uri.AbsolutePath != "/" + version || !uri.Query.StartsWith("?path=")) throw new IOException();
            var path = Resolve(Uri.UnescapeDataString(uri.Query[6..]));
            var mime = Path.GetExtension(path).ToLowerInvariant() switch {
                ".png" or ".apng" => "png", ".jpg" or ".jpeg" => "jpeg", ".gif" => "gif",
                ".webp" => "webp", ".avif" => "avif", ".svg" => "svg+xml", ".bmp" => "bmp",
                ".ico" => "x-icon", _ => throw new IOException()
            };
            var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            e.Response = Core.Environment.CreateWebResourceResponse(stream, 200, "OK",
                $"Content-Type: image/{mime}\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'");
        } catch {
            e.Response = Core.Environment.CreateWebResourceResponse(null, 404, "Missing", "");
        }
    }
}
