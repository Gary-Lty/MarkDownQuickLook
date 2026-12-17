#include <windows.h>
#include <compressapi.h>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>
#include <map>

namespace fs = std::filesystem;
// Each file is compressed independently. Loading plain text never unpacks the math or diagram engines.
int wmain(int argc, wchar_t** argv) {
    if (argc != 2) return 1;
    fs::path root(argv[1]);
    std::map<std::string,fs::path> assets;
    for (auto& f : fs::recursive_directory_iterator(root)) {
        // Embedded in index.html by the renderer build.
        if (f.path()==root/"reader.js" || f.path()==root/"reader.css") continue;
        // KaTeX provides three copies of each font. WebView2 only needs WOFF2.
        if (f.path().extension()==".ttf" || f.path().extension()==".woff") continue;
        if (f.is_regular_file()) assets[fs::relative(f.path(),root).generic_string()] = f.path();
    }
    std::ofstream out("renderer.bin",std::ios::binary);
    for (auto& [key,path] : assets) {
        std::ifstream file(path, std::ios::binary);
        std::vector<char> data(static_cast<size_t>(fs::file_size(path)));
        if (!file.read(data.data(), data.size())) return 2;
        COMPRESSOR_HANDLE h{};
        if (!CreateCompressor(COMPRESS_ALGORITHM_LZMS,nullptr,&h)) return 3;
        SIZE_T size=0;
        Compress(h,data.data(),data.size(),nullptr,0,&size);
        std::vector<char> bytes(size);
        if (!Compress(h,data.data(),data.size(),bytes.data(),size,&size)) return 4;
        CloseCompressor(h);
        const DWORD sizes[] = {DWORD(key.size()), DWORD(size), DWORD(data.size())};
        out.write(reinterpret_cast<const char*>(sizes),sizeof sizes);
        out.write(key.data(),key.size());
        out.write(bytes.data(),size);
    }
    return out.flush() ? 0 : 5;
}
