#pragma once
#include <compressapi.h>
#include <map>
#include <vector>
#include <cstring>
#include <stdexcept>

namespace assets {
struct Entry {
    const BYTE* bytes;
    DWORD size,original;

    std::vector<BYTE> unpack() const {
        std::vector<BYTE> result(original);
        DECOMPRESSOR_HANDLE h{};
        if (!CreateDecompressor(COMPRESS_ALGORITHM_LZMS,nullptr,&h)) throw std::runtime_error("LZMS");
        SIZE_T written{};
        BOOL ok = Decompress(h,const_cast<BYTE*>(bytes),size,result.data(),result.size(),&written);
        CloseDecompressor(h);
        if (!ok || written!=original) throw std::runtime_error("unpack");
        return result;
    }
};

inline auto index() {
    std::map<std::wstring,Entry> files;
    auto resource=FindResourceW(nullptr,MAKEINTRESOURCEW(101),RT_RCDATA);
    auto data=static_cast<const BYTE*>(LockResource(LoadResource(nullptr,resource)));
    size_t remaining=SizeofResource(nullptr,resource);
    while (remaining) {
        DWORD sizes[3];
        if (remaining<sizeof sizes) throw std::runtime_error("entry");
        std::memcpy(sizes,data,sizeof sizes);
        remaining-=sizeof sizes;
        data+=sizeof sizes;
        if (size_t(sizes[0])+sizes[1]>remaining) throw std::runtime_error("entry length");
        std::wstring key(data,data+sizes[0]);
        data+=sizes[0];
        files.emplace(key,Entry{data,sizes[1],sizes[2]});
        data+=sizes[1];
        remaining-=size_t(sizes[0])+sizes[1];
    }
    return files;
}
inline const auto files=index();
}
