#pragma once
#include <filesystem>
#include <fstream>
#include <shlwapi.h>
#include <string>
namespace fs=std::filesystem;
using std::wstring;
using std::to_wstring;

static wstring env(const wchar_t* key) {
    DWORD n=GetEnvironmentVariableW(key,nullptr,0);
    if (!n) return {};
    wstring value(n,0);
    value.resize(GetEnvironmentVariableW(key,value.data(),n));
    return value;
}
static std::string utf8(const wstring& str) {
    int size=WideCharToMultiByte(CP_UTF8,0,str.data(),int(str.size()),nullptr,0,nullptr,nullptr);
    std::string out(size,0);
    WideCharToMultiByte(CP_UTF8,0,str.data(),int(str.size()),out.data(),size,nullptr,nullptr);
    return out;
}
static wstring decode(const char* input,int count,UINT cp=CP_UTF8,DWORD flags=MB_ERR_INVALID_CHARS) {
    int size=MultiByteToWideChar(cp,flags,input,count,nullptr,0);
    wstring out(size,0);
    if (size) MultiByteToWideChar(cp,flags,input,count,out.data(),size);
    return out;
}
static wstring loadDocument(const fs::path& path) {
    std::ifstream source(path,std::ios::binary|std::ios::ate);
    const auto size=source.tellg();
    if (size<0 || size>INT_MAX) throw std::runtime_error("open");
    std::string bytes(static_cast<size_t>(size),'\0');
    if (!source.seekg(0) || !source.read(bytes.data(),size)) throw std::runtime_error("read");
    wstring text;
    if (bytes.starts_with("\xff\xfe") || bytes.starts_with("\xfe\xff")) {
        bool be=bytes[0]=='\xfe';
        for (size_t i=2;i+1<bytes.size();i+=2)
            text+=wchar_t(BYTE(bytes[i+be]) | (BYTE(bytes[i+!be])<<8));
    } else {
        int start=bytes.starts_with("\xef\xbb\xbf") ? 3 : 0;
        text=decode(bytes.data()+start,int(bytes.size())-start);
        if (text.empty() && bytes.size()>size_t(start)) text=decode(bytes.data(),int(bytes.size()),54936,0);
    }
    std::replace(text.begin(),text.end(),L'\0',L'\ufffd');
    return text;
}

static wstring unescape(wstring value) {
    if (value.find(L'%')==wstring::npos) return value;
    DWORD cap=DWORD(value.size()+1);
    wstring result(cap,0);
    if (FAILED(UrlUnescapeW(value.data(),result.data(),&cap,URL_UNESCAPE_AS_UTF8))) return value;
    result.resize(cap);
    return result;
}
static wstring extension(fs::path name) {
    auto ext=name.extension().wstring();
    CharLowerBuffW(ext.data(),DWORD(ext.size()));
    return ext;
}
static bool markdown(const fs::path& path) {
    auto ext=extension(path);
    return ext==L".md" || ext==L".mdown" || ext==L".markdown" || ext==L".mkd" || ext==L".mdx";
}
// Only local files. Embedded content cannot initiate a network share connection.
static bool local(const fs::path& path) {
    const auto& p=path.native();
    if (p.size()<3 || !iswalpha(p[0]) || p[1]!=L':' || p[2]!=L'\\' ||
        p.find(L':',2)!=wstring::npos || p.find(L'\0')!=wstring::npos) return false;
    auto type=GetDriveTypeW(path.root_path().c_str());
    return type==DRIVE_FIXED || type==DRIVE_REMOVABLE || type==DRIVE_CDROM || type==DRIVE_RAMDISK;
}
static fs::path relativeTo(const fs::path& doc,wstring ref) {
    if (doc.empty()) return {};
    auto path=(doc.parent_path()/fs::path(unescape(ref))).lexically_normal();
    return local(path)?path:fs::path{};
}
static wstring mime(const fs::path& file) {
    static const std::map<wstring,wstring> types={
        {L".html",L"text/html; charset=utf-8"},{L".css",L"text/css"},{L".js",L"text/javascript"},
        {L".woff2",L"font/woff2"},{L".woff",L"font/woff"},{L".ttf",L"font/ttf"},
        {L".png",L"image/png"},{L".jpg",L"image/jpeg"},{L".jpeg",L"image/jpeg"},
        {L".gif",L"image/gif"},{L".svg",L"image/svg+xml"},{L".apng",L"image/png"},
        {L".avif",L"image/avif"},{L".bmp",L"image/bmp"},{L".ico",L"image/x-icon"},
        {L".webp",L"image/webp"}
    };
    auto it=types.find(extension(file));
    return it==types.end()?L"text/plain":it->second;
}
