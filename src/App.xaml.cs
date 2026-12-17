using System.Windows;

namespace MarkDownQuickLook;

public partial class App : Application
{
    // Start the browser process while WPF is constructing the window.
    internal Task<Microsoft.Web.WebView2.Core.CoreWebView2Environment> Engine { get; } =
        Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null,
            System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "MarkDownQuickLook", "WebView2"));
}
