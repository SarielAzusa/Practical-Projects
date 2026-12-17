# 利叶剪音 · Windows 开发指南

[使用说明和安装包](../README.md)

## 从源码运行

在当前目录中使用 Python 3.13。首次准备需要联网，从 npm 获取固定版本的转码组件，校验两个文件的 SHA-256 后写入 `app/ffmpeg`。校验通过后可离线运行。

```powershell
python prepare.py
python serve.py
```

启动器在 127.0.0.1 监听随机端口，优先用 Edge 应用窗口显示编辑器。页面每 20 秒向本地服务发送心跳，超过 3 分钟没有收到心跳时服务退出。

## 构建 Windows x64 安装包

使用干净的 Windows x64 官方 CPython 3.13 安装环境和 WiX Toolset 3.14.1。将下方路径替换为包含 `candle.exe` 和 `light.exe` 的目录。构建脚本会收集 Python 标准库与运行时，使用临时目录打包，并在当前目录输出 MSI。

```powershell
$env:WIX_BIN = 'C:\tools\wix314'
python build.py
```

## 回归测试

需要 Microsoft Edge 和 Python Playwright。测试在临时目录合成两段音频，覆盖多轨导入、拖放、静音、逐秒定位、剃刀、导出、工程重开及 MP3 再导入，还会验证分段 ZIP、合并时长和 MP3 原始帧。无需提供私人音乐文件。

```powershell
python -m pip install playwright
python prepare.py
python smoke.py
```

## 文件与组件

- `app/studio.js` 管理素材、时间线、播放、离线混音和工程读写。
- `app/ranges.js` 管理选段、时间码定位、分段打包及按列表混音。
- `app/ncm.js` 在浏览器本地处理兼容文件。格式参考 [ncmdump](https://github.com/taurusxin/ncmdump)。
- `app/encode-worker.js` 在独立工作线程中运行转码器。WAV 直接由编辑器写入。
- 发布包包含未修改的 [@ffmpeg/core 0.12.10](https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10)，许可为 [GPL-2.0-or-later](https://www.gnu.org/licenses/old-licenses/gpl-2.0.html)。[上游源代码与构建脚本](https://github.com/ffmpegwasm/ffmpeg.wasm)。
- Windows 运行时采用 [CPython 3.13.14](https://www.python.org/downloads/release/python-31314/)，许可文本随安装包置于 `runtime/LICENSE.txt`。第三方组件保留各自的许可。
