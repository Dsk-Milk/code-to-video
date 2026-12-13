# 渲染管线：页面契约、命令、编码参数

来源：mg-styles-15 的 `harness/render.mjs` 与 `README.zh-CN.md`（MIT，Copyright (c) 2026 Vincentwei1021）。两者已随本 skill 分发：`scripts/harness/render.mjs`、`shared/upstream/README.zh-CN.md`。

整条链路：**网页按时间 t 画帧 → 无头 Chrome 逐帧截 PNG → 管道喂给 ffmpeg → 分段无损 → 拼接 + 混音 → H.264/AAC MP4**。

## 一、页面契约（写页面时必须满足）

页面在被截图之前必须先把这些挂到 `window` 上，**挂好之后再**把 `window.__ready` 设为 `true`：

```js
window.DEMO = { width: 1920, height: 1080, fps: 30, duration: 10 };   // 可选，覆盖命令行默认值
window.renderAt = async (t) => { /* 画出 t 秒这一帧 */ };
window.__ready = true;                                                  // 字体和素材都加载完之后再设
```

- 每一帧必须是 t 的纯函数：带种子的随机、预计算或闭式的物理、不读实时时钟、不用状态触发的 CSS transition。
- 渲染器对每一帧做两件事：把 `document.getAnimations()` 里所有动画 pause 并把 `currentTime` 设成 `t * 1000`，再 `await window.renderAt(t)`。所以 CSS / WAAPI 动画不用自己管时间，但**不要**依赖页面自己跑动画循环。
- 渲染器等 `window.__ready === true`（300 秒超时，100 ms 轮询）和 `document.fonts.ready` 之后才开始截帧。字体没加载完就设 `__ready`，画面里会是没有字形的回退字体。
- 截图走浏览器合成器的输出（`page.screenshot`，PNG，裁到 W×H）。WebGL 画布的 `preserveDrawingBuffer` 在这条路径上**不是必需**（2026-12-08 负对照实测：关掉后同一时刻 PNG 的大小与画面完全一致）；建议仍设 `true`，换截帧方式时要重新验一次。
- 页面要从**站点根**起服务（渲染器的 `ROOT`，可用 `--root` 指定）：片子里引的 `/assets/...`、`/node_modules/...` 都相对站点根。

## 二、命令

```bash
# 用法 A：把 harness/ 复制到项目里
node <项目>/harness/render.mjs <项目>/<片子目录>                    # 整片 → <片子目录>/out/video.mp4
node <项目>/harness/render.mjs <项目>/<片子目录> --stills 0.5,2,4.25 # 只出静帧 → <片子目录>/out/stills/

# 用法 B：直接用 skill 里的渲染器，--root 指定站点根
node <packageRoot>/skills/code-to-video/scripts/harness/render.mjs <项目>/<片子目录> --root <项目>
```

| 选项 | 作用 |
|---|---|
| `--out path.mp4` | 换一个输出路径 |
| `--root <dir>` | 站点根（本 skill 新增）；片子目录必须在站点根内 |
| `--audio path.wav` | 指定音轨；不给就找 `<片子目录>/out/audio.wav`，找不到就不带声 |
| `--noaudio` | 不要音轨 |
| `--stills a,b,c` | 只出这几个时间点的 PNG |
| `--scale 0.5` | 低清预览：布局仍按 W×H 的 CSS 像素，只降设备像素比 |
| `--mb 4` | 运动模糊子采样数（默认 1 = 无模糊；`window.DEMO.motionBlur.samples` 可以给默认值） |
| `--shutter 0.5` | 快门开角（0–1，默认 0.5；`window.DEMO.motionBlur.shutter` 可以给默认值） |
| `--workers 4` | 并行浏览器数（默认 1） |
| `--from 0 --to 10` | 只渲染一段（秒） |
| `--w --h --fps --duration` | 覆盖页面给的规格（默认 1920×1080 / 30 / 10） |
| `--crf 14` | x264 质量（默认 14） |
| `--page other.html` | 换页面文件名 |
| `--query k=v` | 给页面 URL 加查询参数 |
| `--mkv out.mkv` | 输出无损 ffv1，不编码 x264、不带音轨 |
| `--tmap map.json` | 把片子重定时到另一个时间槽（见下） |
| `--links track.json` | 逐帧记录 `window.linkAt(t)` 返回的链接元素 |

## 三、截帧与运动模糊

- 每一帧的子采样时刻：`t = (f + SHUTTER * ((s + 0.5) / MB − 0.5)) / FPS`，s 从 0 到 MB−1。
- 子采样在 ffmpeg 里用 `tmix=frames=MB,select='eq(mod(n\,MB)\,MB-1)',setpts=N/(FPS*TB)` 平均成一行。
- 每个 worker 一个独立浏览器：**同一个浏览器里的多个页面共享一个合成器，并不会并行**。
- 全机同时整片渲染有上限（`MG_RENDER_SLOTS`，默认 3），靠 `/tmp/mg-render-slots` 下的锁目录排队；锁文件里的进程不在了就当过期。

## 四、编码参数

分段：PNG 管道 → `-c:v ffv1 -level 3 -pix_fmt bgr0` 的 `.mkv`。
拼接与成片：

```
-f concat -safe 0 -i list.txt [-i audio.wav]
-map 0:v:0 [-map 1:a:0 -af apad -c:a aac -b:a 320k -ar 48000 -shortest]
-vf scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p
-c:v libx264 -preset slow -crf 14 -profile:v high -x264-params aq-mode=3
-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv
-r <fps> -movflags +faststart
```

## 五、浏览器启动参数

- Chrome 路径：`MG_CHROME` 环境变量，不设就是 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`。
- GPU：macOS `--use-angle=metal`；Linux `--use-gl=angle --use-angle=gl-egl --no-sandbox --disable-gpu-watchdog --disable-gpu-process-crash-limit`；整条用 `MG_GPU_ARGS` 覆盖。
- 固定带上的：`--font-render-hinting=none --disable-lcd-text --force-color-profile=srgb`（字形和颜色跨机器一致）、`--enable-gpu --ignore-gpu-blocklist --enable-unsafe-webgpu`、`--disable-background-timer-throttling --disable-gpu-vsync --disable-frame-rate-limit --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`、`--hide-scrollbars --mute-audio`。

## 六、`--tmap`：把片子重定时进时间槽

```json
{ "u0": -0.5, "u1": 4.5, "segments": [ { "t0": -0.5, "t1": 2.0, "keys": [[0, 0.0], [2.0, 2.0]] } ] }
```

输出时间 u 从 `u0` 到 `u1`（帧 f ↔ u = u0 + f/fps）。每段用单调三次曲线（Fritsch–Carlson）把 u 映射到源时间，段边界是硬切。运动模糊的子采样一律用**帧中心所在的那一段**，所以不会有采样跨过切点。

## 七、跑之前要知道的

- 字体文件不在上游仓库里（授权各不相同），也没随本 skill 分发。缺字体时浏览器会用系统字体，画面里的字形和成片不一样；清单见上游 `assets/fonts/README.md`。
- 同一份提示词每次做出来的片子都不一样，原片每支都经过多轮迭代，一次运行通常达不到原片的完成度。
- 配乐脚本是确定性的：同一环境重跑结果相同。用 `requirements.txt` 的版本重跑，15 支里有 4 支和成片音轨一致，其余 11 支有局部差异（数值库版本变化）。
- 3D 那支（`04-3d-render`）在本 skill 里走 three.js 路线，流程与另外 14 种相同，见 `three-js-3d.md`。上游原片的画面是 Blender 渲染的序列帧，其步骤在 `demos/04-3d-render/README.md`（未随本 skill 分发）。

## 八、crf 与颗粒保留（实战实测）

本 skill 自带的 harness 默认 `--crf 14`。带全屏颗粒 / 噪点的片子要按内容选 crf：

| crf | 体积（本例 30 s / 1080p24） | 颗粒保留 |
|---|---|---|
| 14 | 约 255 MB | 基本全保留 |
| 20 | — | 约 70–85% |
| 22 | — | 约 38% |

数字来自一支 30 秒、4% 全屏颗粒的片子；换内容要重新量。

**保持帧的颗粒会被抹平**：H.264 对静止画面跳块、直接复制参考帧，颗粒逐帧不变时会被当成噪声抹掉（实测相邻两帧 80.8% 像素逐位相同）。修法：给保持段加 1–2 帧可控位移（缓慢推近、微动）；改不了就如实写进报告。

## 九、什么时候要自写截帧（CDP 路线）

两条路线并存，按需要选：

- **本 skill 自带的 harness**（`scripts/harness/render.mjs`）：运动模糊在 ffmpeg 里用 `tmix` 做，适合不需要跨硬切隔离的片子。
- **自写 CDP 驱动无头 Chrome**（一次实战采用）：需要**可控的子帧平均运动模糊**和**画布像素直出**时走这条。
  - 运动模糊在页面里做：每帧 N 个子采样取平均（那次 12 个、快门 0.5）；**子采样时间钳在所属段落的起点，不跨硬切**，否则切点两侧互相污染。
  - 多进程并行（那次 4 个浏览器进程）。同一个浏览器里的多个页面共享合成器，并不会并行。
  - 先存无损 ffv1 分段，再一次性编码；**分段是中间产物，交付前删**。
  - 只用 Node 内置 WebSocket 走 CDP，不引入第三方依赖。

为什么那次没走 OpenFilm 的 `look` / `render`：需要可控子帧平均与画布像素直出，也不想给项目加第三方依赖。页面契约因此有两个形态：`window.renderAt(t)`（本 skill 默认）与 `window.film = { duration, ready, frame(t) }`（OpenFilm）；两条路对页面的要求相同——每一帧是 t 的纯函数、字体与素材加载完再置 ready。

### 自写 render.mjs 常用参数（那次实战那一份）

`--stills`、`--stillsDir`、`--from`、`--to`、`--mb`、`--shutter`、`--workers`、`--out`、`--audio`、`--scale`、`--noaudio`、`--eval`（页面内求值：导出设计路径、做有 / 无镜头同帧对照）。

### 静帧拼表

```bash
ffmpeg -y -loglevel error -pattern_type glob -i 'out/stills/still_*.png' \
  -vf "scale=384:216:flags=lanczos,drawtext=fontfile=<等宽字体路径>:text='%{eif\:n\:d}':fontcolor=white:fontsize=20:box=1:boxcolor=black@0.6:boxborderw=4:x=6:y=6,tile=5x5" \
  -fps_mode passthrough out/stills/sheet.png
```

静帧文件名按帧号补零（`still_FFFF.png`），字典序才等于时间序。

