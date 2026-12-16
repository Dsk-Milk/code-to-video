# scripts/：本 skill 自带的配乐工具包

配乐工具包取自 mg-styles-15（MIT，Copyright (c) 2026 Vincentwei1021），许可全文见 skill 根目录的 `LICENSE-mg-styles-15`。

渲染走本插件 MCP 的 `render_stills`、`render_preview`、`render_range`（`lib/cdp-render.js`，零依赖 CDP，不需要安装 npm 包）。上游的独立渲染脚本 `harness/render.mjs`（需要 npm 包 puppeteer-core）没有随本包分发；`harness/preview.html` 是上游的浏览器拖动预览页，无依赖，可选用。

## audio/ —— mgaudio 配乐与音效工具包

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

随包 102 个 flac（上游仓库自带的那部分，15 支原片用到的）。`samples/index.json` 描述完整的 VCSL 选集；缺的可以用 `audio/tools/fetch_missing_samples.py` 补（完整选集约 175 MB，下载前先征得用户同意）。

## 三、没有搬进来的东西

上游仓库的这几块**不在本地副本里**，因此没有随 skill 分发：

- `harness/render.mjs`：上游的独立渲染器，需要 npm 包 `puppeteer-core`；本包用 MCP 工具渲染。
- `demos/`：15 支原片的网页源码。需要时去上游仓库取。
- `assets/fonts/`：字体文件与清单（授权各不相同，上游也没放进仓库）。缺字体时浏览器会回退系统字体。

另外 `index.html`（GitHub Pages 展示页）依赖 demos，未搬。

`shared/upstream/` 里存的是上游的 `template.md`、`rubric.md`、`README.md`、`README.zh-CN.md` 原件，供核对出处；
它们里面的命令按上游仓库布局写（`harness/render.mjs`、`lib/audio`、`demos/`），不是本 skill 的用法。
