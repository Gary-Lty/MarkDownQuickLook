#include <windows.h>
#include <commdlg.h>
#include <dwmapi.h>
#include <shellapi.h>
#include <wrl.h>
#include <WebView2.h>
#include <WebView2EnvironmentOptions.h>
#include <algorithm>
#include <memory>
#include "assets.h"
#include "documents.h"

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;
constexpr wchar_t page[]=L"https://native.invalid/index.html";
constexpr wchar_t site[]=L"https://native.invalid/";
constexpr UINT Pick=WM_APP+1, Finish=WM_APP+2, BrowserFallback=WM_APP+3, Reopen=WM_APP+4, RetryEngine=WM_APP+5;
static HWND window{}, reporter{};
static bool software=false;
static wstring startupFailures;
static bool probe=false,ready=false,idle=false,client=false,allowReuse=false;
static fs::path profile, document, pending;
// The WPF reader and native builds through 0.4.1 used the same browser
// directory. Reuse it on upgrade only while it accepts our options.
enum class BrowserData { Legacy, Portable, Alternate };
static BrowserData browserData=BrowserData::Portable;
static fs::path browserFolder() {
    switch (browserData) {
    case BrowserData::Legacy: return profile/L"WebView2";
    case BrowserData::Alternate: return profile/L"WebView2-Alternate";
    default: return profile/L"WebView2-Portable";
    }
}
static wstring mode=L"auto", className, pendingAnchor;
static int version=0;
static ULONGLONG started=0;
// Cumulative milestones use the process creation timestamp, like firstMs.
struct Startup {
    double entry=0, init=0, envReady=0, navigate=0, html=0, unpack=0, file=0;
    wstring json() const {
        return L"\"entryMs\":"+to_wstring(entry)+L",\"initMs\":"+to_wstring(init)+
            L",\"envMs\":"+to_wstring(envReady)+L",\"navigateMs\":"+to_wstring(navigate)+
            L",\"htmlMs\":"+to_wstring(html)+L",\"unpackMs\":"+to_wstring(unpack)+
            L",\"fileMs\":"+to_wstring(file);
    }
};
static Startup startup;
static double engineMs=0,readyMs=0,firstMs=0;
static ComPtr<ICoreWebView2Environment> environment;
static ComPtr<ICoreWebView2Controller> controller;
static ComPtr<ICoreWebView2> core;
static HBRUSH background{};

static ULONGLONG ticks(FILETIME time) {
    return (ULONGLONG(time.dwHighDateTime)<<32)|time.dwLowDateTime;
}
static double elapsed() {
    FILETIME now;
    GetSystemTimePreciseAsFileTime(&now);
    return (ticks(now)-started)/10000.0;
}
struct ComString {
    LPWSTR value=nullptr;
    ~ComString(){CoTaskMemFree(value);}
    wstring str() const {return value?value:L"";}
};
static void output(const wstring& json) {
    std::string bytes=utf8(json)+ "\n";
    DWORD written;
    WriteFile(GetStdHandle(STD_OUTPUT_HANDLE),bytes.data(),DWORD(bytes.size()),&written,nullptr);
}
static void report(const wstring& json) {
    if (reporter) {
        COPYDATASTRUCT data{2,DWORD((json.size()+1)*sizeof(wchar_t)),const_cast<wchar_t*>(json.c_str())};
        SendMessageTimeoutW(reporter,WM_COPYDATA,0,LPARAM(&data),SMTO_ABORTIFHUNG,2500,nullptr);
        reporter=nullptr;
    } else output(json);
    PostMessageW(window,WM_CLOSE,0,0);
}
static void error(const wchar_t* text) {
    if (probe) report(L"{\"error\":\""+wstring(text)+L"\"}");
    else MessageBoxW(window,text,L"MarkDownQuickLook",MB_ICONWARNING);
}
static bool initialDark=false;
static void palette(bool dark) {
    initialDark=dark;
    COLORREF color=dark?RGB(73,65,55):RGB(243,241,234);
    if (background) DeleteObject(background);
    background=CreateSolidBrush(color);
    BOOL useDark=dark;
    DwmSetWindowAttribute(window,20,&useDark,sizeof useDark);
    DwmSetWindowAttribute(window,35,&color,sizeof color);
    ComPtr<ICoreWebView2Controller2> control;
    if (controller && SUCCEEDED(controller.As(&control)))
        control->put_DefaultBackgroundColor({255,GetRValue(color),GetGValue(color),GetBValue(color)});
}
#include "reading.h"
static void readTheme() {
    std::string value;
    if (probe) value=utf8(env(L"MDQL_PROBE_THEME"));
    else std::ifstream(profile/L"theme.txt")>>value;
    mode=value=="dark"?L"dark":value=="light"?L"light":L"auto";
    DWORD light=1,n=sizeof light;
    RegGetValueW(HKEY_CURRENT_USER,L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
        L"AppsUseLightTheme",RRF_RT_REG_DWORD,nullptr,&light,&n);
    palette(mode==L"dark" || (mode==L"auto"&&!light));
}
// CreateCoreWebView2Controller runs asynchronously. Use the waiting time for
// the fixed shell and a bounded first read. Never delay input for a large file.
static std::vector<BYTE> initialPage;
static wstring initialText;
static reading::Stamp initialStamp{};
static void prepareStartup() {
    try {
        auto t=probe?elapsed():0;
        initialPage=assets::files.at(L"index.html").unpack();
        if(probe)startup.unpack=elapsed()-t;
        if(pending.empty() || !markdown(pending) || !local(pending)) return;
        auto stamp=reading::stamp(pending);
        if(!stamp.time || stamp.size>8*1024*1024) return;
        t=probe?elapsed():0;
        initialText=loadDocument(pending);
        if(probe)startup.file=elapsed()-t;
        initialStamp=stamp;
    } catch (...) { /* Normal request handlers retry and report errors. */ }
}
static void openDocument(fs::path path,wstring anchor={},bool refresh=false,bool automatic=false) {
    reading::Stamp stampBefore{};
    wstring text;
    if (!path.empty()) {
        try {
            if (!markdown(path)||!local(path)) throw std::runtime_error("path");
            stampBefore=reading::stamp(path);
            if(!version && initialStamp.time && path==pending && stampBefore==initialStamp) {
                text=std::move(initialText);
            } else {
                const double start=probe?elapsed():0;
                text=loadDocument(path);
                if(probe)startup.file=elapsed()-start;
            }
        } catch (...) {
            if (automatic) return;
            error(L"无法读取文档，请打开本机磁盘上的 Markdown 文件。");
            if (probe || !document.empty()) return;
            path.clear();
        }
    }
    document=path;
    reading::title();
    reading::last=stampBefore;
    reading::stable=0;
    reading::schedule();
    wstring id=path.native();
    CharLowerBuffW(id.data(),DWORD(id.size()));
    const auto key=id.empty()?L"":to_wstring(std::hash<wstring>{}(id));
    wstring message=to_wstring(++version)+L"|"+mode+(probe?L"|1":L"|0")+
        (probe && !env(L"MDQL_CHECK_OUTLINE").empty()?L"|1":L"|0")+
        (path.empty()?L"|0|":L"|1|")+key+(refresh?L"|1|":L"|0|")+anchor+L"\n";
    message+=text;
    if (FAILED(core->PostWebMessageAsString(message.c_str()))) error(L"无法显示文档。");
}
static void pickDocument() {
    wchar_t path[32768]{};
    OPENFILENAMEW picker{};
    picker.lStructSize=sizeof picker;
    picker.hwndOwner=window;
    picker.lpstrFilter=L"Markdown\0*.md;*.markdown;*.mdown;*.mkd;*.mdx\0";
    picker.lpstrFile=path;
    picker.nMaxFile=DWORD(std::size(path));
    picker.Flags=OFN_FILEMUSTEXIST|OFN_PATHMUSTEXIST|OFN_NOCHANGEDIR;
    if (GetOpenFileNameW(&picker)) openDocument(path);
}
static void follow(const wstring& url) {
    if (url.starts_with(L"https://") || url.starts_with(L"http://")) {
        ShellExecuteW(window,L"open",url.c_str(),nullptr,nullptr,SW_SHOWNORMAL);
        return;
    }
    auto split=url.find(L'#');
    auto path=relativeTo(document,url.substr(0,split));
    if (!markdown(path)) return;
    pending=path;
    pendingAnchor=split==wstring::npos?L"":url.substr(split+1);
    PostMessageW(window,Reopen,0,0);
}

// Serve only embedded application resources and image references from this document.
// No localhost listener or extracted application directory is required.
static HRESULT resource(ICoreWebView2*,ICoreWebView2WebResourceRequestedEventArgs* args) {
    ComPtr<ICoreWebView2WebResourceRequest> req;
    ComString raw;
    args->get_Request(&req);
    req->get_Uri(&raw.value);
    auto url=raw.str();
    ComPtr<IStream> stream;
    wstring type;
    try {
        if (url.starts_with(site)) {
            auto name=url.substr(std::size(site)-1);
            auto item=assets::files.find(name);
            if (item!=assets::files.end()) {
                const double t=probe&&!ready?elapsed():0;
                if (t && url==page) startup.html=t;
                auto bytes=(url==page && !initialPage.empty())?std::move(initialPage):item->second.unpack();
                if (t) startup.unpack+=elapsed()-t;
                stream.Attach(SHCreateMemStream(bytes.data(),UINT(bytes.size())));
                type=mime(name);
            }
        } else {
            auto prefix=L"https://images.invalid/"+to_wstring(version)+L"?path=";
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT context{};
            args->get_ResourceContext(&context);
            if (context==COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE && url.starts_with(prefix)) {
                auto image=relativeTo(document,unescape(url.substr(prefix.size())));
                type=mime(image);
                if (type.starts_with(L"image/") && !fs::is_symlink(image) && fs::is_regular_file(image))
                    SHCreateStreamOnFileEx(image.c_str(),STGM_READ|STGM_SHARE_DENY_NONE,
                        FILE_ATTRIBUTE_NORMAL,FALSE,nullptr,&stream);
            }
        }
    } catch (...) {stream.Reset();}
    wstring headers=L"Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Type: "+type;
    if (type==L"image/svg+xml") headers+=L"\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'";
    ComPtr<ICoreWebView2WebResourceResponse> response;
    environment->CreateWebResourceResponse(stream.Get(),stream?200:404,
        stream?L"OK":L"Not Found",headers.c_str(),&response);
    return args->put_Response(response.Get());
}
static void completeProbe(const wstring& data) {
    auto total=elapsed();
    wstring capture=L"null";
    ComPtr<IStream> png;
    if (env(L"MDQL_CAPTURE")==L"1") {
        auto name=L"mdql-native-"+to_wstring(GetCurrentProcessId())+L"-"+to_wstring(started)+L".png";
        auto file=fs::temp_directory_path()/name;
        if (SUCCEEDED(SHCreateStreamOnFileEx(file.c_str(),STGM_WRITE|STGM_CREATE|STGM_SHARE_EXCLUSIVE,
                           FILE_ATTRIBUTE_NORMAL,TRUE,nullptr,&png)))
            capture=L"\""+file.generic_wstring()+L"\"";
    }
    auto json=L"{\"startupFailures\":\""+startupFailures+L"\",\"softwareRequested\":"+to_wstring(int(software))+L","+startup.json()+L",\"engineMs\":"+to_wstring(engineMs)+L",\"readyMs\":"+to_wstring(readyMs)+
        L",\"firstMs\":"+to_wstring(firstMs)+L",\"totalMs\":"+to_wstring(total)+L",\"capture\":"+capture+L",\"data\":"+data+L"}";
    if (!png) {report(json);return;}
    auto callback=Callback<ICoreWebView2CapturePreviewCompletedHandler>(
        [json,png](HRESULT hr) mutable -> HRESULT {
            png.Reset();
            if (SUCCEEDED(hr)) report(json);else error(L"截图失败");
            return S_OK;
        });
    if (FAILED(core->CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,png.Get(),callback.Get())))
        error(L"无法启动截图");
}
static HRESULT message(ICoreWebView2*,ICoreWebView2WebMessageReceivedEventArgs* args) {
    ComString source,text;
    args->get_Source(&source.value);
    if (source.str()!=page || FAILED(args->TryGetWebMessageAsString(&text.value))) return S_OK;
    const wstring msg=text.str();
    auto pos=msg.find(L'|');
    auto type=msg.substr(0,pos), value=pos==wstring::npos?L"":msg.substr(pos+1);
    if (type==L"ready") {
        ready=true;
        readyMs=elapsed();
        openDocument(pending);
        wstring().swap(initialText);
#ifdef MDQL_READING_TEST
        core->ExecuteScript(
#include "obj/reading-test.h"
            ,nullptr);
    } else if (type==L"testReady") {
        output(L"edit");
    } else if (type==L"testDone") {
        completeProbe(value);
#endif
    } else if (type==L"palette") palette(value==L"dark");
    else if (type==L"preference" && (value==L"dark"||value==L"light"||value==L"auto")) {
        mode=value;
        if (!probe) std::ofstream(profile/L"theme.txt")<<utf8(mode);
    } else if (type==L"reading") reading::setFlags(value);
    else if (type==L"fonts") reading::fonts();
    else if (type==L"fullscreen") { if (!idle) reading::toggleFullscreen(); }
    else if (type==L"queryContext") reading::queryMenu();
    else if (type==L"context") reading::toggleMenu();
    else if (type==L"defaults" && !probe) ShellExecuteW(window,L"open",L"ms-settings:defaultapps",nullptr,nullptr,SW_SHOWNORMAL);
    else if (type==L"external" && !probe) reading::external();
    else if (type==L"pick") PostMessageW(window,Pick,0,0);
    else if (type==L"close") PostMessageW(window,WM_CLOSE,0,0);
    else if (type==L"link") follow(value);
    else if (type==L"reload") openDocument(document,L"",true);
    else if (type==L"drop") {
        ComPtr<ICoreWebView2WebMessageReceivedEventArgs2> more;
        ComPtr<ICoreWebView2ObjectCollectionView> files;
        ComPtr<IUnknown> object;
        ComPtr<ICoreWebView2File> file;
        ComString path;
        if (SUCCEEDED(args->QueryInterface(IID_PPV_ARGS(&more))) &&
            SUCCEEDED(more->get_AdditionalObjects(&files)) && files &&
            SUCCEEDED(files->GetValueAtIndex(0,&object)) && SUCCEEDED(object.As(&file)) &&
            SUCCEEDED(file->get_Path(&path.value))) openDocument(path.str());
    } else if (probe && type==L"paint") firstMs=elapsed();
    else if (probe && type==L"done") completeProbe(value);
    else if (probe && type==L"checkFailed") error(L"大纲检查失败");
    return S_OK;
}

static void resize() {
    if (!controller) return;
    RECT rect{}; GetClientRect(window,&rect);
    controller->put_Bounds(rect);
}
// The offline reader uses HTML, SVG and raster images. Software drawing
// avoids waiting on the GPU for the first frames. Retry with unmodified
// WebView options if this profile/runtime does not accept the option.
static void engineFailed(const wchar_t* step,HRESULT hr) {
    wchar_t code[16]{};
    swprintf_s(code,L"0x%08X",unsigned(FAILED(hr)?hr:E_POINTER));
    if (!startupFailures.empty()) startupFailures+=L", ";
    startupFailures+=browserFolder().filename().wstring()+(software?L"/software/":L"/default/")+step+L" "+code;
    if (hr==HRESULT_FROM_WIN32(ERROR_INVALID_STATE) && browserData!=BrowserData::Alternate) {
        // Changing GPU options alone cannot resolve an incompatible browser
        // already serving this folder. Never remove, copy or unlock a live profile.
        browserData=browserData==BrowserData::Legacy?BrowserData::Portable:BrowserData::Alternate;
        PostMessageW(window,RetryEngine,software,0);
    } else {
        PostMessageW(window,software?RetryEngine:BrowserFallback,0,0);
    }
}
static HRESULT controllerReady(HRESULT hr,ICoreWebView2Controller* result) {
    if (FAILED(hr) || !result) {engineFailed(L"controller",hr);return S_OK;}
    controller=result;
    engineMs=elapsed();
    controller->get_CoreWebView2(&core);
    resize();
    palette(initialDark);
    ComPtr<ICoreWebView2Settings> settings;
    core->get_Settings(&settings);
    settings->put_AreHostObjectsAllowed(FALSE);
    settings->put_IsStatusBarEnabled(FALSE);
    settings->put_IsZoomControlEnabled(FALSE);
    EventRegistrationToken token{};
    core->AddWebResourceRequestedFilter(L"*",COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    core->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(resource).Get(),&token);
    core->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>(message).Get(),&token);
    core->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>(
        [](ICoreWebView2*,ICoreWebView2NavigationStartingEventArgs* e)->HRESULT {
            ComString uri;e->get_Uri(&uri.value);
            return e->put_Cancel(uri.str()!=page);
        }).Get(),&token);
    core->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
        [](ICoreWebView2*,ICoreWebView2NewWindowRequestedEventArgs* e)->HRESULT {
            return e->put_Handled(TRUE);
        }).Get(),&token);
    core->add_PermissionRequested(Callback<ICoreWebView2PermissionRequestedEventHandler>(
        [](ICoreWebView2*,ICoreWebView2PermissionRequestedEventArgs* e)->HRESULT {
            return e->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
        }).Get(),&token);
    startup.navigate=elapsed();
    core->Navigate(page);
    controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    return S_OK;
}
static HRESULT engineReady(HRESULT hr,ICoreWebView2Environment* result) {
    if (FAILED(hr) || !result) {engineFailed(L"environment",hr);return S_OK;}
    startup.envReady=elapsed();
    environment=result;
    auto cb=Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(controllerReady);
    hr=environment->CreateCoreWebView2Controller(window,cb.Get());
    if (FAILED(hr)) engineFailed(L"createController",hr);
    else prepareStartup();
    return S_OK;
}

static void launchEngine(bool preferSoftware) {
    ComPtr<ICoreWebView2EnvironmentOptions> options;
    if(preferSoftware) {
        options=Microsoft::WRL::Make<CoreWebView2EnvironmentOptions>();
        if(options && FAILED(options->put_AdditionalBrowserArguments(L"--disable-gpu"))) options.Reset();
    }
    software=options!=nullptr;
    auto cb=Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(engineReady);
    const HRESULT hr=CreateCoreWebView2EnvironmentWithOptions(nullptr,browserFolder().c_str(),
            options.Get(),cb.Get());
    if(FAILED(hr)) engineFailed(L"createEnvironment",hr);
}

// Fallback for computers without WebView2. Only app assets are written, never the user's file.
static void fallback() {
    try {
        if (probe && env(L"MDQL_BROWSER_ONLY")!=L"1") {
            report(L"{\"error\":\"WebView2: "+startupFailures+L"\"}");
            return;
        }
        auto dir=profile/L"BrowserReader";
        fs::create_directories(dir/L"fonts");
        for (const auto& [name,entry]:assets::files) {
            auto bytes=entry.unpack();
            std::ofstream file(dir/name,std::ios::binary);
            if (!file.write(reinterpret_cast<const char*>(bytes.data()),bytes.size()))
                throw std::runtime_error("write");
        }
        if (probe) {
            output(L"{\"browserFilesReady\":true}");
            PostMessageW(window,Finish,0,0);
            return;
        }
        wstring info=L"未能启动 WebView2。即将打开离线浏览器阅读页，请在页面中选择或拖入文档。浏览器无法自动访问旁边的图片文件。";
        if (!startupFailures.empty()) info+=L"\n\n启动诊断："+startupFailures;
        MessageBoxW(window,info.c_str(),
            L"MarkDownQuickLook",MB_ICONINFORMATION);
        if (INT_PTR(ShellExecuteW(nullptr,L"open",(dir/L"index.html").c_str(),nullptr,nullptr,SW_SHOWNORMAL))<=32)
            throw std::runtime_error("browser");
    } catch (...) {error(L"无法启动 WebView2 或备用阅读页。");}
    PostMessageW(window,Finish,0,0);
}

static LRESULT CALLBACK procedure(HWND hwnd,UINT msg,WPARAM w,LPARAM l) {
    switch(msg) {
    case WM_ERASEBKGND:
        if (background) {
            RECT r{}; GetClientRect(hwnd,&r);
            FillRect(HDC(w),&r,background);
            return 1;
        }
        break;
    case WM_SIZE: resize(); return 0;
    case WM_DPICHANGED: {
        auto r=reinterpret_cast<RECT*>(l);
        SetWindowPos(hwnd,nullptr,r->left,r->top,r->right-r->left,r->bottom-r->top,SWP_NOZORDER);
        return 0;
    }
    case WM_GETMINMAXINFO: {
        auto size=reinterpret_cast<MINMAXINFO*>(l);
        size->ptMinTrackSize={420,320};
        return 0;
    }
    case WM_SETFOCUS:
        if (controller) controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        return 0;
    case WM_MOVE:
        if (controller) controller->NotifyParentWindowPositionChanged();
        return 0;
    case WM_COPYDATA: {
        auto data=reinterpret_cast<COPYDATASTRUCT*>(l);
        if (!data || !data->lpData || data->cbData<2 || data->cbData%2) return FALSE;
        auto chars=static_cast<const wchar_t*>(data->lpData);
        auto count=data->cbData/2-1;
        if (chars[count]!=0) return FALSE;
        if (client && data->dwData==2) {
            output(wstring(chars,count)); PostQuitMessage(0); return TRUE;
        }
        if (!idle || data->dwData!=1 || count>32768+4 || count<4) return FALSE;
        fs::path path(wstring(chars+4,count-4));
        if (!path.empty() && (!markdown(path) || !local(path))) return FALSE;
        memcpy(&started,chars,sizeof started);
        idle=false;
        KillTimer(hwnd,1);
        if (probe) reporter=HWND(w);
        startup={};
        engineMs=firstMs=0;
        readyMs=elapsed();
        pending=path; pendingAnchor.clear();
        PostMessageW(hwnd,Reopen,0,0);
        return TRUE;
    }
    case Reopen:
        if (!IsWindowVisible(hwnd)) {
            ShowWindow(hwnd,SW_SHOW);
            SetForegroundWindow(hwnd);
            controller->put_IsVisible(TRUE);
        }
        openDocument(pending,pendingAnchor);
        pending.clear();pendingAnchor.clear();
        return 0;
    case Pick: pickDocument();return 0;
    case RetryEngine:
        environment.Reset();
        launchEngine(w!=0);
        return 0;
    case BrowserFallback: fallback();return 0;
    case WM_CLOSE:
        if (!client && ready && !idle) reading::savePlacement();
        KillTimer(hwnd,reading::WatchTimer);
        if (reading::fullscreen) reading::toggleFullscreen();
        if (allowReuse && ready && !idle && reading::rememberWindow) {
            ShowWindow(hwnd,SW_HIDE);
            controller->put_IsVisible(FALSE);
            document.clear();pending.clear();pendingAnchor.clear();
            core->PostWebMessageAsString((L"0|"+mode+L"|0|0|0||0|\n").c_str());
            SetWindowTextW(hwnd,L"MDQLIdle");
            idle=true;
            SetTimer(hwnd,1,15000,nullptr);
            return 0;
        }
        break;
    case WM_TIMER:
        if (w==reading::WatchTimer) {
            if (reading::changed()) openDocument(document,L"",true,true);
            return 0;
        }
        if (client) {PostQuitMessage(1);return 0;}
        if (!idle) return 0;
        [[fallthrough]];
    case Finish: DestroyWindow(hwnd);return 0;
    case WM_DESTROY:
        if (controller) controller->Close();
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd,msg,w,l);
}

static bool reuse(HWND previous) {
    DWORD pid=0;
    GetWindowThreadProcessId(previous,&pid);
    AllowSetForegroundWindow(pid);
    wstring request(4,L'\0');
    memcpy(request.data(),&started,sizeof started);
    request+=pending.wstring();
    COPYDATASTRUCT data{1,DWORD((request.size()+1)*2),request.data()};
    DWORD_PTR ok=0;
    return SendMessageTimeoutW(previous,WM_COPYDATA,WPARAM(window),LPARAM(&data),
        SMTO_ABORTIFHUNG|SMTO_BLOCK,1500,&ok) && ok;
}

int WINAPI wWinMain(HINSTANCE instance,HINSTANCE,LPWSTR,int) {
    FILETIME created,exit,kernel,user;
    GetProcessTimes(GetCurrentProcess(),&created,&exit,&kernel,&user);
    started=ticks(created);
    startup.entry=elapsed();
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    int n=0;
    auto args=CommandLineToArgvW(GetCommandLineW(),&n);
    for (int i=1;i<n;i++) {
        if (wstring(args[i])==L"--probe") probe=true;
        else if (pending.empty()) {
            std::error_code ec;
            pending=fs::absolute(args[i],ec).lexically_normal();
        }
    }
    LocalFree(args);
    auto session=env(L"MDQL_SESSION");
    allowReuse=env(L"MDQL_NO_REUSE")!=L"1" && env(L"MDQL_BROWSER_ONLY")!=L"1" && (!probe||!session.empty());
    wchar_t exe[32768]{};
    GetModuleFileNameW(nullptr,exe,DWORD(std::size(exe)));
    reading::executable=exe;
    className=L"MDQL-"+to_wstring(std::hash<wstring>{}(wstring(exe)+(probe?L"probe"+session:L"")));
    WNDCLASSW wc{};
    wc.hInstance=instance;wc.lpfnWndProc=procedure;wc.lpszClassName=className.c_str();
    wc.hIcon=LoadIconW(instance,MAKEINTRESOURCEW(1));wc.hCursor=LoadCursorW(nullptr,IDC_ARROW);
    RegisterClassW(&wc);
    HWND previous=allowReuse?FindWindowW(className.c_str(),L"MDQLIdle"):nullptr;
    UINT dpi=GetDpiForSystem();
    RECT area{};SystemParametersInfoW(SPI_GETWORKAREA,0,&area,0);
    int width=std::min(int(area.right-area.left),MulDiv(1160,dpi,96));
    int height=std::min(int(area.bottom-area.top),MulDiv(820,dpi,96));
    window=CreateWindowExW(0,className.c_str(),L"MarkDownQuickLook",WS_OVERLAPPEDWINDOW,
        (area.right+area.left-width)/2,(area.bottom+area.top-height)/2,width,height,nullptr,nullptr,instance,nullptr);
    if (!window) return 1;
    client=previous && reuse(previous);
    if (client) {
        if (!probe) return 0;
        SetTimer(window,2,30000,nullptr);
    } else {
        CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED);
        profile=fs::path(env(L"LOCALAPPDATA"))/L"MarkDownQuickLook";
        std::error_code ec;fs::create_directories(profile,ec);
        if (!fs::exists(browserFolder(),ec) && fs::exists(profile/L"WebView2",ec))
            browserData=BrowserData::Legacy;
        startup.init=elapsed();
        if (env(L"MDQL_BROWSER_ONLY")==L"1") PostMessageW(window,BrowserFallback,0,0);
        else launchEngine(env(L"MDQL_USE_GPU")!=L"1");
        readTheme();
        if (!reading::restorePlacement()) ShowWindow(window,SW_SHOWNORMAL);
    }
    MSG msg{};
    while (GetMessageW(&msg,nullptr,0,0)>0) {TranslateMessage(&msg);DispatchMessageW(&msg);}
    if (!client) {
        core.Reset();controller.Reset();environment.Reset();
        CoUninitialize();
    }
    if (background) DeleteObject(background);
    return int(msg.wParam);
}
