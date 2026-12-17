# MarkDownQuickLook

面向 Windows 10 / 11 x64 的只读 Markdown 阅读器。拖入本地文档，用大纲定位章节，离线查看 Mermaid 图表、数学公式和高亮代码。阅读器不会改写原文件。

**[下载 Windows x64 便携版 v0.4.2](https://github.com/Gary-Lty/MarkDownQuickLook/releases/download/v0.4.2/MarkDownQuickLook-v0.4.2-win-x64.zip)** · [更新说明](https://github.com/Gary-Lty/MarkDownQuickLook/releases/tag/v0.4.2) · [SHA-256 校验文件](https://github.com/Gary-Lty/MarkDownQuickLook/releases/download/v0.4.2/SHA256SUMS.txt)

解压 ZIP，双击 `MarkDownQuickLook.exe`，拖入文档或按 **Ctrl + O** 打开。完整桌面预览需要 Microsoft Edge WebView2 运行时。便携版未进行数字签名，可用 PowerShell 的 `Get-FileHash` 核对下载包的 SHA-256。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="tests/preview-dark.png">
  <img src="tests/preview-light.png" alt="阅读器预览，左侧为文档大纲，右侧展示 Mermaid 流程图、数学公式和本地 SVG 图片">
</picture>

[日间预览](tests/preview-light.png) · [夜间预览](tests/preview-dark.png) · [示例文档](samples/) · [测试记录](tests/results.md)

## 阅读体验

- **快速定位**。大纲随滚动高亮当前章节。可以折叠层级、搜索标题或拖动分隔线调整宽度。没有标题时，正文占满阅读区。
- **离线渲染**。内置代码高亮、Mermaid、KaTeX 和 MathJax，支持表格、任务列表、脚注、提示块和部分 Wiki 链接。单击图片或图表后，可用滚轮缩放、拖动平移。
- **自定义排版**。主题可跟随系统，也可手动切换日间和夜间。正文与代码的字体、字号可分别设置，还可调整行距、正文宽度、代码行号、换行和表格布局。
- **持续阅读**。可记住阅读位置和窗口布局，也可在外部编辑器保存文档后自动刷新并保留当前位置。

## 构建与运行

原生便携版使用 C++ 和 WebView2。请在 Windows x64 上准备以下工具。

- PowerShell 7、Node.js 和 npm
- Visual Studio 的 C++ x64 编译工具和 Windows SDK
- WebView2 SDK。构建脚本优先读取 NuGet 缓存，首次还原依赖需要 .NET 10 SDK

在 PowerShell 7 中执行以下命令。首次构建可能需要联网下载依赖。

```powershell
git clone https://github.com/Gary-Lty/MarkDownQuickLook.git
Set-Location MarkDownQuickLook
./build.ps1 -Portable
./portable/MarkDownQuickLook.exe "./samples/快速阅读.md"
```

构建成功后，只需复制 `portable/MarkDownQuickLook.exe` 即可运行，无需另装 .NET、Node.js 或 VC++ 运行库。完整桌面预览需要 Microsoft Edge WebView2 运行时。

启动后可按 **Ctrl + O** 选取文件，也可以把文档拖到阅读窗口或 EXE 图标上。试试[渲染兼容性](samples/渲染兼容性.md)和[图表集](samples/图表集.md)。复制文档时，请保留本地图片的相对路径。

## 常用快捷键

| 操作 | 快捷键 |
| --- | --- |
| 打开文档 / 重新读取 | `Ctrl + O` / `F5` |
| 查找正文 / 搜索大纲 | `Ctrl + F` / `Ctrl + Shift + F` |
| 显示或隐藏大纲 | `Ctrl + B` |
| 打开阅读设置 | `Ctrl + ,` |
| 切换自动、日间、夜间主题 | `Ctrl + Shift + L` |
| 调整正文字号 / 恢复 16 px | `Ctrl + 滚轮` 或 `Ctrl + 加减键` / `Ctrl + 0` |
| 调整正文宽度 | `Alt + 滚轮` |
| 切换全屏 | `F11` |
| 用记事本打开当前文件 | `F4` |
| 关闭弹窗、退出全屏、收起大纲或关闭窗口 | `Esc` |

## 兼容性与本地数据

- 可打开 `.md`、`.markdown`、`.mdown`、`.mkd` 和 `.mdx` 文件。支持 UTF-8、带 BOM 的常见 Unicode 编码和 GB18030 回退。HTML 会经过过滤，嵌入脚本和 MDX 组件不会执行。
- 本地图片按文档路径解析。网络图片显示为链接，程序不会自动下载。大文件先显示开头片段，全文解析完成后再更新跨段引用和代码块。超过 10 万字符的代码块以纯文本显示。
- 设置、阅读位置和 WebView2 缓存保存在 `%LOCALAPPDATA%\MarkDownQuickLook`。阅读位置按文件路径记录，最多保留 120 条。移动文档后，旧进度不会自动迁移。
- 与旧版同时运行时，若 WebView2 数据目录发生冲突，v0.4.2 会自动切换到独立目录并保留原目录。不同目录分别保存排版偏好和阅读位置，首次切换时可能需要重新设置。
- 程序不会自动更改文件关联。可在阅读设置中为当前用户添加或移除 `.md` 右键菜单。移动 EXE 前请先移除菜单，再从新位置重新添加。

### 缺少 WebView2 时如何阅读？

程序会将内置网页资源解压到 `%LOCALAPPDATA%\MarkDownQuickLook\BrowserReader`，并尝试用默认浏览器打开离线阅读页。请使用较新的 Edge 或 Chrome，在页面中重新选择或拖入 UTF-8 文档。浏览器无法自动读取相邻的图片和其他文档。

### 滚动不流畅怎么办？

原生版默认请求软件绘制。关闭所有阅读窗口并等待 15 秒，让可复用的空闲进程退出。随后在仓库根目录执行以下命令，改用系统默认图形模式。

```powershell
$env:MDQL_USE_GPU = '1'
./portable/MarkDownQuickLook.exe "./samples/快速阅读.md"
```

该设置只影响当前终端和它启动的进程。若希望每次关闭窗口后立即退出，可在启动前设置 `$env:MDQL_NO_REUSE = '1'`。

## 开发与测试

[原生窗口](native/)负责文件读取、窗口管理和内嵌资源加载。[渲染器](renderer/)由 TypeScript、markdown-it、DOMPurify 和 esbuild 构建，按需加载图表、公式和高亮库。[旧版 WPF 客户端](src/)共用这套渲染器。

完成原生版构建后，在仓库根目录运行以下检查。测试会短暂打开窗口，请先关闭其他阅读窗口。

```powershell
./tests/check.ps1 -ExePath ./portable/MarkDownQuickLook.exe
./tests/profile-conflict.ps1
./tests/reading.ps1
pwsh -File ./tests/portable.ps1
./tests/browser-fallback.ps1
```

- `check.ps1` 检查渲染结果、大纲交互、图片解码及源文件哈希，报告写入 `tests/generated/report.json`。[错误恢复样例](samples/错误恢复.md)故意包含损坏的图表、缺图和错误公式。
- `profile-conflict.ps1` 模拟旧版占用 WebView2 数据目录，检查自动重试、再次启动和本地图片渲染。
- `reading.ps1` 单独编译测试程序，验证设置、外部修改刷新和跨进程恢复。
- `portable.ps1` 在隔离目录验证单文件运行，并生成 `browser-fallback.ps1` 所需的备用页。后者通过无界面 Edge 检查离线渲染，可用 `-Browser` 指定浏览器路径。
- `./tests/startup.ps1 -Repeat 10` 测量首屏耗时，可加 `-Baseline <旧版EXE路径>` 交替对比。`./tests/scroll.ps1` 对比不同绘制模式的滚动帧间隔。测量方法见[测试记录](tests/results.md)。

<details>
<summary>构建旧版 WPF 客户端</summary>

需要 PowerShell 7、.NET 10 SDK、Node.js 和 npm。两种构建均依赖 WebView2 运行时。

```powershell
# 目录版，保留整个 release 目录，运行需要 .NET 10 桌面运行时
./build.ps1
./tests/check.ps1

# Windows x64 单文件版，内含 .NET 运行时，首次启动会解压到临时目录
./build.ps1 -SingleFile
./tests/check.ps1 -ExePath ./standalone/MarkDownQuickLook.exe
```

</details>
