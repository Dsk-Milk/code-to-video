# scripts/：本 skill 自带的渲染器与配乐工具包

这两套东西取自 mg-styles-15（MIT，Copyright (c) 2026 Vincentwei1021），许可全文见 skill 根目录的 `LICENSE-mg-styles-15`。
搬进 skill 后不再依赖上游仓库；除「与上游的差异」一节列出的改动外，代码与上游一致。

## 一、harness/render.mjs —— 网页逐帧渲染器

把 `window.renderAt(t)` 页面逐帧截成 PNG、喂给 ffmpeg、编码成 H.264/AAC MP4。页面契约与全部参数见 `shared/render-pipeline.md`。

### 依赖

- Node 22.12+、Google Chrome（`MG_CHROME` 可指定路径）、ffmpeg
- **npm 包 `puppeteer-core`**。渲染器只 import 它（已核 `render.mjs` 的全部 import）；上游 `package.json` 里其余依赖（d3 / three / opentype.js / simplex-noise / topojson-client）在渲染器里不出现，本地没有 demos 可核它们用在哪。
- 装法：在 `scripts/` 目录下 `npm i puppeteer-core`；或把 `harness/` 复制到已有 node_modules 的项目里。

### 路径约定（搬进 skill 后必须知道）

渲染器把**脚本所在目录的上一级**当作站点根（`ROOT`）：静态服务器只服务 ROOT 之内，页面里 `/assets/...` 这类绝对路径也相对 ROOT。
所以片子目录必须在站点根内，否则直接报错退出。两种用法：

```bash
# 用法 A：把 harness/ 复制到你的片子项目里（最省事）
cp -R <packageRoot>/skills/code-to-video/scripts/harness <项目>/harness
node <项目>/harness/render.mjs <项目>/<片子目录> --stills 0.5,2,4.25

# 用法 B：直接用 skill 里的渲染器，用 --root 指定站点根
node <packageRoot>/skills/code-to-video/scripts/harness/render.mjs <项目>/<片子目录> --root <项目> --stills 0.5,2,4.25
```

### 与上游的差异（本 skill 的改动）

- 新增 `--root <dir>`：覆盖站点根。这是唯一的功能改动。
- `audio/README.md` 顶部加了一段本地说明（上游原文里的路径按上游布局写，本 skill 里要换成 `scripts/audio`）；正文未改。
- 片子目录在站点根之外时报错退出并提示传 `--root`，不再静默 403。

## 二、audio/ —— mgaudio 配乐与音效工具包

48 kHz float 立体声、numpy + scipy + numba、CC0 VCSL 乐器采样。五个概念、recipe 表、音效家族、对齐与 QC 见 `shared/sound.md`。

### 依赖

Python 3.11+，`scripts/requirements.txt` 前 8 行（numpy / scipy / soundfile / numba / pedalboard / pyloudnorm / matplotlib / librosa）。

### 用法

```bash
PYTHONPATH=<packageRoot>/skills/code-to-video/scripts/audio python3 -m mgaudio out/audio.wav --png out/spec.png --hits 1.2,4.8
PYTHONPATH=<packageRoot>/skills/code-to-video/scripts/audio python3 <项目>/<片子目录>/audio.py
```

采样寻址是「`mgaudio` 包目录的上一级 + `samples`」，所以必须保持 `audio/mgaudio/` 与 `audio/samples/` 的相对位置，不要只拷其中一个。

### 采样范围

随包 102 个 flac（上游仓库自带的那部分，15 支原片用到的）。`samples/index.json` 描述完整的 VCSL 选集；缺的可以用 `audio/tools/fetch_missing_samples.py` 补。

## 三、没有搬进来的东西

上游仓库的这两块**不在本地副本里**，因此没有随 skill 分发：

- `demos/`：15 支原片的网页源码。需要时去上游仓库取。
- `assets/fonts/`：字体文件与清单（授权各不相同，上游也没放进仓库）。缺字体时浏览器会回退系统字体。

另外 `index.html`（GitHub Pages 展示页）依赖 demos，未搬。

`shared/upstream/` 里存的是上游的 `template.md`、`rubric.md`、`README.md`、`README.zh-CN.md` 原件，供核对出处；
它们里面的命令按上游仓库布局写（`harness/render.mjs`、`lib/audio`、`demos/`），不是本 skill 的用法。
