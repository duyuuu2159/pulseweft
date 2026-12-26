> **维护地址已变更。** [查看新版源码和文档](https://github.com/duyuuu2159/duyu-offline/blob/main/apps/pulseweft/README.zh-CN.md) · 本仓库保留原有版本与提交记录。

# Pulseweft · 离线节奏工作室

把想法敲成 16 步节奏，导出立体声 WAV、MIDI 鼓轨或可继续编辑的 JSON。无需账号、采样包或服务器。

**指定启动语言。** 同一份节奏工程可在中文和英文界面中打开。发给乐手时，能继续编曲的是 JSON，不是试听用的 WAV。 在浏览器地址栏给文件名加 `?lang=zh-CN`（例如 `pulseweft.html?lang=zh-CN`）或 `?lang=en`。不带参数时沿用原来的选择方式，打开后仍可切换。

## 先听到第一段节奏

双击单文件版 **pulseweft.html**。使用源码包时，先完整解压，再打开 **index.html**，保留旁边的 `src` 目录。点击“播放”，即可试听 Night Train。

1. 从曲名下拉框选预设。点击格子打开或关闭鼓点，长按或按住 Shift 点击可循环切换轻、中、重三档力度。手机上用左上角的八步按钮翻页。
2. 点击音轨名称，调节音量和左右声像。**M** 静音，**S** 独奏，静音优先。速度范围 50–200 BPM，摇摆范围 50%–75%。
3. 点击“变奏”生成有底鼓和军鼓骨架的新节奏。“清空”只清鼓点，保留速度与混音。会话内最多可撤销 100 次。
4. “导出”里选择 **WAV**（44.1 kHz / 16 位立体声）或 **MIDI**（第 10 通道，包含力度和时序，不还原合成音色与声像）。可导出 1、2、4、8 或 16 小节的循环。
5. 要保留可编辑工程请另存 **JSON**，以后用“打开”恢复。浏览器可能禁止本地存储，移动或重命名 HTML 也可能导致看不到以前的自动保存。

在格子区域按空格播放或停止。方向键移动，数字 0–3 设定力度，R 生成变奏，Ctrl / Cmd + Z 撤销，加 Shift 重做，Ctrl / Cmd + S 导出。

![手机布局与中文界面](docs/mobile.png)

## 命令行及开发

需要 Node 20+，运行时无第三方依赖。输出文件必须是新路径，工程文件最大 64 KiB。

~~~powershell
node src/render.js examples/night-train.json demo.wav 4
node src/render.js examples/night-train.json demo.mid 4
node tools/standalone.cjs pulseweft.html
npm test
~~~

[完整工程示例](examples/night-train.json) · [渲染器说明](docs/architecture.md) · [浏览器测试](README.md#test-the-actual-studio) · [MIT](LICENSE)
