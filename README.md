<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./icon-dark.png">
  <img src="./icon.png" alt="" width="72" align="right">
</picture>

# code-to-video

用代码制作动效短片的 MiniMax Code 本地插件。你描述镜头和节奏，智能体编写可编辑的动画页面，插件用浏览器逐帧渲染，再用 FFmpeg 输出 MP4。你可以先看几张静帧，单独预览一段动作，满意后再导出全片。

**[下载 v1.0.0 安装包](https://github.com/Dsk-Milk/code-to-video/releases/download/v1.0.0/code-to-video-1.0.0.zip)** · [安装说明](#安装) · [试做一条短片](#试做一条短片) · [13 个工具](#13-个-mcp-工具) · [验证记录](#验证记录)

## 安装

1. 准备 Node.js 22.12 或更高版本。渲染视频还需要 Chrome 或兼容的 Chromium 浏览器，以及能从命令行调用的 `ffmpeg` 和 `ffprobe`。MCP 服务只用 Node.js 内置模块，无需运行 `npm install`。
2. 下载并解压安装包，把整个 `code-to-video` 文件夹放进 MiniMax Code 当前数据目录下的 `plugins/`。保留隐藏目录 `.minimax-plugin`。例如，数据目录为 `~/.minimax` 时，清单应位于 `~/.minimax/plugins/code-to-video/.minimax-plugin/plugin.json`。若已有同名插件，先备份旧目录。
3. 在 MiniMax Code 的插件列表中确认 `code-to-video` 已启用。新建对话，发送下面这句话。工具返回的版本应为 `1.0.0`，包含 13 个工具、18 种风格和 37 份参考。

> 请用 code-to-video 的 env_check 检查环境，告诉我服务版本、工具数量，以及 Chrome、FFmpeg 和 ffprobe 是否可用。

<details>
<summary>在其他支持 stdio 的 MCP 客户端中使用</summary>

解压安装包，把下方 `args` 中的示例路径替换为本机 `server.js` 的绝对路径，再把服务合并进客户端的 MCP 配置。服务沿用 `mg-styles-15` 这个名称。单独接入 MCP 时可直接调用工具，创作步骤见 [Skill 入口](skills/code-to-video/SKILL.md)。

```json
{
  "mcpServers": {
    "mg-styles-15": {
      "command": "node",
      "args": ["/absolute/path/to/code-to-video/server.js"]
    }
  }
}
```

</details>

## 试做一条短片

将下面的提示词发给已启用插件的智能体。

> 用 code-to-video 做一条 8 秒的有声短片。深蓝色信封从画面左侧滑进来，打开后飞出一只折纸鸟。纸鸟展开翅膀时响起一声清脆的纸响。先给我看展翅前后的连续帧，再输出 1920×1080、24 fps 的 MP4，保留可编辑的页面和音轨。

想先看动作时，可以指定“只预览第 3 到第 5 秒”。想比较两版时，分别保留两个输出目录，再请智能体把同一时刻的画面并排展示。只渲染自己信任的页面，浏览器会执行页面里的 JavaScript。

## 风格和知识

可以从零构思，也可以从 [18 种风格](shared/styles.md) 中挑选技法。风格目录由 MCP 按需读取，插件只注册一个创作入口。用 `list_styles` 取得准确的 `slug`。除了上游的 15 种风格，这里还包括机能风图文 OP、产品发布和屏幕镜头特写。

| get_style 的 section | 读取的文件 | 何时取用 |
|---|---|---|
| `principles` | SKILL.md | 新入口显式传这个值。只看视觉原理与适用条件 |
| `techniques` | techniques.md | 查实现、参数调节与失败表现 |
| `examples` | examples.md | 主动查看具体案例。新增分镜构思单独标明尚未制作 |
| `full` 或省略 | full.md | 兼容 0.6.0 全文请求。原文件含署名，接口与旧版一样去掉 frontmatter |

`get_reference({})` 列出 37 份文档，含 `shared/upstream/` 下的 4 份原件。按名称一次取一份，如 `get_reference({name:"camera-motion"})`。新增的 16 份按问题分组。

| 问题 | 参考名 |
|---|---|
| 摄影、运镜、灯光、美术、叙事与剪辑 | cinematography、camera-motion、lighting、art-direction、storytelling、editing-rhythm |
| 建模、十类材质、表面、影棚、物理与渲染 | 3d-modeling、3d-materials、3d-surface-detail、3d-studio-lighting、3d-physics、3d-rendering |
| 作曲、拟音、声场、混音 | music-composition、foley-design、spatial-audio、mixing |

## 13 个 MCP 工具

| 工具 | 输入和结果 |
|---|---|
| `env_check` | 返回版本、包根、入口、工具与知识数量、采样目录、Chrome、FFmpeg 和可选 Python 环境 |
| `list_styles` | 列出风格 slug、原理简介和文件大小 |
| `get_style` | 按 slug 和可选 section 取风格正文 |
| `get_reference` | 传 name 取文档，可省略 .md。无参数时列清单 |
| `render_stills` | 传 demoDir、root 和 times 秒数组，输出原页面静帧 PNG |
| `render_range` | 正式逐帧渲染 H.264 MP4，可选 AAC。支持运动模糊、超采样和 10 位编码 |
| `render_preview` | 用原构图预览 [from,to) 秒，保留原页面时间。输出到独立 MP4 |
| `review_frames` | 从成片、静帧或源页面生成带帧号或时间标记的 PNG，返回路径和每格位置 |
| `shot_analysis` | 对 file 的整片、切点或时间区间做分析。可附 compareFile 逐区比较 |
| `measure_audio` | 传 path 测综合响度、真峰值、LRA 与音画起始偏差。detailed 可选 |
| `ensure_samples` | 列出缺失的 CC0 VCSL 采样。只有 fetch 为 true 时下载 |
| `cue_validate` | 传 cueFile、fps、frames 或 duration，可加 videoFile、audioFile 核对画面和起音 |
| `verify_film` | 传 file 和目标 expect，可加 cueFile 和页面工程，返回逐项技术结论 |

### 看画面和听声音时怎么用

页面暴露 `window.DEMO`、`window.renderAt(t)` 和 `window.__ready`。路径建议用绝对路径，`root` 指向包含页面和所有资源的最小站点目录。帧号从 0 开始，时间用秒。

- `render_preview` 默认半尺寸、原帧率。传 width 或 height 自动按比例补齐另一边，指定的宽高需为正偶数。scale 与宽高互斥。可用 fps 改预览帧率，区间对应的帧数向上取整。提供整片音轨 audio，或使用默认的 out/audio.wav，工具会按原时间截取。noaudio 为 true 时静音。默认写 out/preview.mp4，拒绝已有文件和名为 video.mp4 的输出。
- `review_frames` 传新的 PNG 路径 out，输入在 file、images、demoDir 中选一个。contact_sheet 可传 times、cueFile 或均匀采样。motion_strip 传中心 frame 与 count。compare_versions 另传 compareFile、compareImages 或 compareDemoDir，同一时刻排在一行。已有静帧按输入顺序排列，跨视频比较时提供对应时间。总计最多 48 格。打开返回的 PNG 看实际画面，标注本身不说明质量。
- `shot_analysis` 可传 from/to，或用 cuts 整数帧号、cueFile、ranges 秒区间这三种方式之一划分镜头。ranges 自带起止时间。输出亮度分布、主要颜色、九宫格运动、静止、跳变、相邻镜头差及快速明暗反转。比较片按真实呈现时间对齐。72×36 缩图只定位复看片段，不能判断细字、局部频闪或光敏安全。
- `measure_audio({path,detailed:true})` 新增 analysis，包含逐声道样本峰值、左右相关性、单声道折叠损失、低电平区间、频段能量、频谱重心变化和突发峰值。时间从首个解码样本算起，多于两声道时先降混至双声道并标明来源。未开启 detailed 时保留旧返回结构。

### 怎么看验收结果

`verify_film` 面向 H.264，默认 yuv420p，有声时要求 AAC 48 kHz 双声道。10 位像素格式传 `pixFmt:"yuv420p10le"`，`pixFmt:"any"` 仅放开像素格式。宽、高、帧率、帧数、时长与目标响度按委托填写。无音轨的交付传 `audio:false`。工具对照实际解码帧数、容器和各流时长、声道峰值及音画起点。给 demoDir 后默认对首尾与代表时刻分别渲染两次。默认允许 RGB 通道相差 1 级，`determinismMaxDiff:0` 要求逐字节相同。

两种验收共用 `lib/checks.js`。cue 可用数组或 `{fps,cues:[...]}`。所有事件都检查整数帧、范围、可选时间与 ID，硬切还检查顺序与两侧局部变化。近似等亮的颜色切换或小面积变化须看原彩色帧。

`hard[].status` 为 pass、fail 或 unchecked。必需项失败或证据不足时 ok 为 false。另看 unchecked 里的 required 和 needsHuman，分清可选项未执行与需要人工判断的内容。字体、遮挡、动作观感和听感要单独确认。

## 运行环境和数据

- 服务使用 Node 22.12+ 内置模块。页面渲染需要 Chrome 或兼容浏览器，可用 `MG_CHROME` 指定路径。视频和音频处理需要 FFmpeg 及 ffprobe。MCP 的 `lib/cdp-render.js` 通过 CDP 逐帧截图，无需安装 npm 包。随包的上游 `skills/code-to-video/scripts/harness/render.mjs` 单独依赖 puppeteer-core。
- Python 用于校验插件和管理采样。可选配乐工具 mgaudio 另需 Python 3.11+ 和 `skills/code-to-video/scripts/requirements.txt` 中的库。env_check 根据版本和模块可发现性返回 python.audioToolkitReady。预检不能证明母带链已实际跑通。缺库时可用已有授权音轨或 FFmpeg 合成，渲染、测量、成片验收均不依赖这些 Python 库。
- 采样目录优先取 `MG_STYLES_DATA_DIR`，默认 `~/.cache/mg-styles-15`，Windows 使用 `%LOCALAPPDATA%\mg-styles-15`。包只带采样索引，不含完整音色文件。

## 验证记录

**已验证**　macOS 上通过插件结构校验和 58 项自动化测试，覆盖服务连接、知识读取、预览、版本对比、镜头分析、音频测量和成片验收。

在包根运行以下两条命令即可复测。测试会用本机 Chrome 和 FFmpeg 生成短片，并启动独立的 stdio 服务。

```bash
python3 tools/validate-plugin.py .
node --test --test-reporter=spec tests/*.test.js
```

1.0.0 本机联调使用 Node 22.23.2、Chrome、FFmpeg 和 ffprobe。通过 initialize、tools/list 和 tools/call 实际调用 13 个工具，取回 37 份参考和 18 种风格的各个层次，旧版原文按升级前 SHA-256 核对。

- 真实 10 秒样片为 1920×1080、30 fps、300 帧。12 个切点均有画面变化证据。7 个代表时刻重复渲染通过。成片测得 −14.0 LUFS、−2.3 dBTP，音画起点差 0 秒。错报宽度和声明无音轨均被拦下。
- 样片按 cue 生成 13 格总览，动作帧条覆盖第 27–33 帧。另一组屏幕镜头成片做了同刻比较。0.8–1.6 秒预览为 640×360、15 fps、12 帧，音频和视频各 0.800 秒。
- 修复前能复现只传单边尺寸、意外音轨、音频提前结束、非法普通事件和首帧以外随机变化等漏检。后续还复现并修复短预览音轨过长、同帧数错帧率、总览丢首镜、比较片复用末帧及同文件不同名称误覆盖。回归用例保留在 tests/。

**尚未验证**　没有在 Windows 或 Linux 上重跑整套测试，未下载完整采样库或执行完整的 Python 配乐和母带流程，也未逐一对照十种材质。技术检查无法替代实际观看与试听。

### 早期 CDP 与上游渲染器对照记录

实测对照（同一页面、同一时刻、1920×1080）：

- 静帧 t=0 / 1.5 / 2.9：与上游渲染器的 PNG **逐字节一致**（sha256 相同，像素差 0）。
- 整段 90 帧：两支视频逐帧平均绝对差 0.0；帧数、分辨率、帧率、时长一致。
- `mb=2` + `workers=2` 分支：同样 90 帧 / 3.000 s，逐帧差 0.0。

## 来源与许可

- 本插件基于 [Vincentwei1021/mg-styles-15](https://github.com/Vincentwei1021/mg-styles-15) 开发。原方法、15 份提示词、渲染器和配乐工具包保留上游 [MIT 许可及版权声明](skills/code-to-video/LICENSE-mg-styles-15)，Copyright (c) 2026 Vincentwei1021。
- 音色选集来自 CC0 的 VCSL。安装包仅包含采样索引，下载由使用者主动开启。
- 项目维护者为 [Dsk-Milk](https://github.com/Dsk-Milk)。新增的制作方法与验收判据来自实际创作。
