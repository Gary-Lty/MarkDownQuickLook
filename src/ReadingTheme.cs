using Microsoft.Win32;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Interop;
using System.Windows.Media;

namespace MarkDownQuickLook;

public partial class MainWindow
{
    static readonly string ThemePath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "MarkDownQuickLook", "theme.txt");
    string preference = "auto";

    void InitializeTheme()
    {
        try {
            var value = Probe ? Environment.GetEnvironmentVariable("MDQL_PROBE_THEME")
                              : File.Exists(ThemePath) ? File.ReadAllText(ThemePath).Trim() : null;
            if (value is "dark" or "light") preference = value;
        } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }

        var light = Registry.GetValue(
            @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
            "AppsUseLightTheme", 1);
        var dark = preference == "dark" || preference == "auto" && light is 0;
        ApplyWindowPalette(dark);
        SourceInitialized += (_, _) => ApplyWindowPalette(dark);
    }

    void SavePreference(string? value)
    {
        if (value is not ("dark" or "light" or "auto")) return;
        preference = value;
        if (Probe) return;
        try {
            Directory.CreateDirectory(Path.GetDirectoryName(ThemePath)!);
            File.WriteAllText(ThemePath, value);
        } catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) {
            // The current window can still switch themes on a read-only profile.
        }
    }

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    void ApplyWindowPalette(bool dark)
    {
        var color = dark ? Color.FromRgb(73,65,55) : Color.FromRgb(243,241,234);
        Background = new SolidColorBrush(color);
        Browser.DefaultBackgroundColor = System.Drawing.Color.FromArgb(color.R,color.G,color.B);
        var handle = new WindowInteropHelper(this).Handle;
        if (handle == IntPtr.Zero) return;
        int immersiveDarkMode = dark ? 1 : 0;
        DwmSetWindowAttribute(handle, 20, ref immersiveDarkMode, sizeof(int));
        if (OperatingSystem.IsWindowsVersionAtLeast(10,0,22000)) {
            int caption = color.R | color.G << 8 | color.B << 16;
            DwmSetWindowAttribute(handle, 35, ref caption, sizeof(int));
        }
    }
}
