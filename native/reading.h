#pragma once
#include <set>
#include <shlobj.h>

namespace reading {
constexpr UINT_PTR WatchTimer=42;
static bool watch=true, rememberWindow=true, fullTitle=false, fullscreen=false;
static WINDOWPLACEMENT beforeFullscreen{sizeof(WINDOWPLACEMENT)};
static wstring executable;

static void notify(const wstring& key,const wstring& value) {
    if (core) core->PostWebMessageAsString((L"!"+key+L"|"+value).c_str());
}
static void title() {
    auto label=document.empty()?L"MarkDownQuickLook":
        (fullTitle?document:document.filename()).wstring()+L"  ·  MarkDownQuickLook";
    SetWindowTextW(window,label.c_str());
}
static void toggleFullscreen() {
    if (!fullscreen) {
        MONITORINFO monitor{sizeof(MONITORINFO)};
        if (!GetWindowPlacement(window,&beforeFullscreen) ||
            !GetMonitorInfoW(MonitorFromWindow(window,MONITOR_DEFAULTTONEAREST),&monitor)) return;
        auto r=monitor.rcMonitor;
        SetWindowLongPtrW(window,GWL_STYLE,GetWindowLongPtrW(window,GWL_STYLE)&~WS_OVERLAPPEDWINDOW);
        SetWindowPos(window,HWND_TOP,r.left,r.top,r.right-r.left,r.bottom-r.top,
            SWP_FRAMECHANGED|SWP_NOOWNERZORDER);
    } else {
        SetWindowLongPtrW(window,GWL_STYLE,GetWindowLongPtrW(window,GWL_STYLE)|WS_OVERLAPPEDWINDOW);
        SetWindowPlacement(window,&beforeFullscreen);
        SetWindowPos(window,nullptr,0,0,0,0,SWP_FRAMECHANGED|SWP_NOSIZE|SWP_NOMOVE|SWP_NOZORDER);
    }
    fullscreen=!fullscreen;
    notify(L"fullscreen",fullscreen?L"1":L"0");
}
static void savePlacement() {
    if (probe || !rememberWindow || idle) return;
    WINDOWPLACEMENT p{sizeof(WINDOWPLACEMENT)};
    if (!GetWindowPlacement(window,&p)) return;
    if (fullscreen) p=beforeFullscreen;
    const auto& r=p.rcNormalPosition;
    std::ofstream(profile/L"window.txt")<<r.left<<' '<<r.top<<' '<<r.right<<' '<<r.bottom<<' '
        <<(p.showCmd==SW_SHOWMAXIMIZED || (p.flags&WPF_RESTORETOMAXIMIZED));
}
static bool restorePlacement() {
    if (probe) return false;
    WINDOWPLACEMENT p{sizeof(WINDOWPLACEMENT)};
    auto& r=p.rcNormalPosition;
    bool maximized=false;
    if (!(std::ifstream(profile/L"window.txt")>>r.left>>r.top>>r.right>>r.bottom>>maximized)) return false;
    if (r.left < -100000 || r.right>100000 || r.top < -100000 || r.bottom>100000 ||
        r.right<=r.left || r.bottom<=r.top || !MonitorFromRect(&r,MONITOR_DEFAULTTONULL)) return false;
    MONITORINFO monitor{sizeof(MONITORINFO)};
    if(!GetMonitorInfoW(MonitorFromRect(&r,MONITOR_DEFAULTTONEAREST),&monitor)) return false;
    LONG width=std::clamp(r.right-r.left,420L,std::max(420L,monitor.rcWork.right-monitor.rcWork.left));
    LONG height=std::clamp(r.bottom-r.top,320L,std::max(320L,monitor.rcWork.bottom-monitor.rcWork.top));
    r.left=std::clamp(r.left,monitor.rcWork.left,std::max(monitor.rcWork.left,monitor.rcWork.right-width));
    r.top=std::clamp(r.top,monitor.rcWork.top,std::max(monitor.rcWork.top,monitor.rcWork.bottom-height));
    r.right=r.left+width;r.bottom=r.top+height;
    p.showCmd=maximized?SW_SHOWMAXIMIZED:SW_SHOWNORMAL;
    return SetWindowPlacement(window,&p)!=FALSE;
}

// Editors often replace a file by renaming a temporary file over it. Compare
// the current path twice and retain the old preview on sharing violations.
struct Stamp {
    ULONGLONG time=0, size=0;
    bool operator==(const Stamp&) const = default;
};
static Stamp last{}, candidate{};
static unsigned stable=0;
static Stamp stamp(const fs::path& path) {
    WIN32_FILE_ATTRIBUTE_DATA attrs{};
    if (path.empty() || !GetFileAttributesExW(path.c_str(),GetFileExInfoStandard,&attrs)) return {};
    return {ticks(attrs.ftLastWriteTime),(ULONGLONG(attrs.nFileSizeHigh)<<32)|attrs.nFileSizeLow};
}
static void schedule() {
    KillTimer(window,WatchTimer);
    if (watch && !idle && !document.empty()) SetTimer(window,WatchTimer,375,nullptr);
}
static bool changed() {
    if (idle || !watch || document.empty()) return false;
    const auto now=stamp(document);
    if (!now.time || now==last) {stable=0;return false;}
    if (!stable || now!=candidate) {candidate=now;stable=1;return false;}
    if (++stable<(now.size?2u:4u)) return false;
    stable=0;
    return true;
}
static void setFlags(const wstring& value) {
    if (value.size()!=3 || value.find_first_not_of(L"01")!=wstring::npos)return;
    watch=value[0]==L'1';
    rememberWindow=value[1]==L'1';
    fullTitle=value[2]==L'1';
    if(!rememberWindow && !probe)DeleteFileW((profile/L"window.txt").c_str());
    schedule();
    if(!idle)title();
}

static int CALLBACK collect(const LOGFONTW* lf,const TEXTMETRICW*,DWORD,LPARAM out) {
    if(lf->lfFaceName[0]!=L'@')reinterpret_cast<std::set<wstring>*>(out)->insert(lf->lfFaceName);
    return 1;
}
static void fonts() {
    std::set<wstring> faces;
    LOGFONTW query{};query.lfCharSet=DEFAULT_CHARSET;
    HDC dc=GetDC(window);
    EnumFontFamiliesExW(dc,&query,collect,LPARAM(&faces),0);
    ReleaseDC(window,dc);
    wstring names;
    for(auto& font:faces)names+=font+L"\n";
    notify(L"fonts",names);
}
static void external() {
    std::error_code ec;
    if(document.empty() || !fs::is_regular_file(document,ec)){notify(L"notice",L"请先打开本地 Markdown 文档");return;}
    wchar_t system[MAX_PATH]{};
    GetSystemDirectoryW(system,MAX_PATH);
    const wstring arg=L"\""+document.wstring()+L"\"";
    if(INT_PTR(ShellExecuteW(window,L"open",(fs::path(system)/L"notepad.exe").c_str(),
        arg.c_str(),nullptr,SW_SHOWNORMAL))<=32)notify(L"notice",L"无法启动记事本");
}

static const wchar_t* menuPath=L"Software\\Classes\\SystemFileAssociations\\.md\\shell\\MarkDownQuickLook";
static bool hasMenu() {
    DWORD bytes=0;
    return RegGetValueW(HKEY_CURRENT_USER,menuPath,L"MDQL",RRF_RT_REG_SZ,nullptr,nullptr,&bytes)==ERROR_SUCCESS;
}
static void queryMenu() {notify(L"context",hasMenu()?L"1":L"0");}
static void toggleMenu() {
    if(probe)return;
    const wstring cmd=wstring(menuPath)+L"\\command";
    bool ok=false;
    if(hasMenu()){
        // Remove only the two keys registered by this application.
        LONG result=RegDeleteKeyW(HKEY_CURRENT_USER,cmd.c_str());
        ok=(result==ERROR_SUCCESS || result==ERROR_FILE_NOT_FOUND) &&
            RegDeleteKeyW(HKEY_CURRENT_USER,menuPath)==ERROR_SUCCESS;
    }else{
        auto set=[](const wchar_t* path,const wchar_t* name,const wstring& value){
            return RegSetKeyValueW(HKEY_CURRENT_USER,path,name,REG_SZ,value.c_str(),
                DWORD((value.size()+1)*sizeof(wchar_t)))==ERROR_SUCCESS;
        };
        ok=set(menuPath,L"MDQL",executable) &&
            set(menuPath,nullptr,L"使用 MarkDownQuickLook 阅读") &&
            set(menuPath,L"Icon",L"\""+executable+L"\",0") &&
            set(cmd.c_str(),nullptr,L"\""+executable+L"\" \"%1\"");
    }
    if(!ok)notify(L"context",L"error");
    else{SHChangeNotify(SHCNE_ASSOCCHANGED,SHCNF_IDLIST,nullptr,nullptr);queryMenu();}
}
}
