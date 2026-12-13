# Motion Canvas / Revideo 这条路线：作者模型、渲染方式、与本 skill 的关系

**出处**：转述自 [motion-canvas/motion-canvas](https://github.com/motion-canvas/motion-canvas) 与
[midrender/revideo](https://github.com/midrender/revideo)（原 `redotvideo/revideo`），
**两者都是 MIT**（Copyright (c) 2022 motion-canvas）。
星数与最后推送（2026-12-08 核）：Motion Canvas 20,826 / 2026-07-02；Revideo 4,270 / 2026-07-15。

本文件只转述**作者模型、渲染方式、以及和本 skill 的取舍**，没有搬它们的代码。
**我没有安装也没有运行过这两个框架**——下面全部来自它们的 README、官方文档页和仓库结构。

## 一、两者的关系

Revideo 是 Motion Canvas 的 fork：包结构一样（`2d` / `core` / `create` / `docs` / `e2e`），
Revideo 多了 `packages/cli`（含 `src/server`）和 `packages/telemetry`。

| | Motion Canvas | Revideo |
|---|---|---|
| 定位 | 用 generator 写动画的 TS 库 + 实时预览编辑器 | 「用代码创建视频的渲染引擎」 |
| 渲染 | 编辑器里点 RENDER，**播完整条时间线**并存帧；FFmpeg 导出器写视频 | **无头渲染 API**：`renderVideo()`，或用 CLI 暴露一个渲染端点 |
| 预览 | 自带编辑器 | React `<Player/>`，可接动态输入；同一工程既驱动预览也驱动终渲 |
| 媒体 | `<Audio/>` 等 | `<Video/>` 与 `<Audio/>`，带音频导出与帧级同步 |
| 并行 | — | 可把一次渲染拆到多个 worker |
| 依赖 | Vite + lerna | README 自称「核心零依赖」，概念借自 Remotion 与 Rive |
| 遥测 | 无 | **默认匿名统计渲染次数（PostHog）**，实现在 `packages/telemetry`，用 `DISABLE_TELEMETRY=true` 关掉 |

## 二、作者模型：generator + flow + ref + signal

**核心一句话**（官方文档原话）：`yield` 的意思是「当前这一帧准备好了，显示它，回头再找我」。

```tsx
export default makeScene2D(function* (view) {
  const circle = createRef<Circle>();
  view.add(<Circle ref={circle} width={100} height={100} />);
  circle().fill('red');
  yield;            // 这一帧好了
  circle().fill('blue');
  yield;
  circle().fill('red');
  yield;
});
```

- `yield*` 把「让出」委托给另一个 generator → 动画可以抽成可复用函数。
- **tween 就是 generator**：`circle.fill('#e6a700', 1)` 返回一个 generator，把 fill 从当前值在 1 秒内变到目标值。
- **flow generator** 把多个 generator 组合起来：`all`（并行）、`any`、`chain`（串行）、`delay`、`sequence`、`loop`
  （core 里还有 `every` / `loopFor` / `loopUntil` / `run` / `noop`）。
- **引用**：`createRef<T>()` 返回一个「类 signal 的函数」，`circle()` 才是实例；
  `makeRef(obj, key)` 把实例填进对象的某个属性；`makeRefs<typeof Label>()` 按组件声明生成空对象；
  `createRefArray<T>()` 追加成数组；`createRefMap<T>()` 按 key 分组（访问属性即创建引用，`in` 判存在而不创建，`mapRefs` 遍历）。
- **JSX 组件立刻创建并返回实例**（和 React 不同），所以可以直接存成变量拿来动画。
- **signal**：随时间变化的值放在 signal 里，节点可以接一个函数，signal 变了标签就跟着变。

它读起来像剧本：先做这个，再做这个，然后这两个一起做。

## 三、渲染方式

Motion Canvas 的 Video Settings 面板（官方文档）：

| 项 | 说明 |
|---|---|
| Background | 清画布用的底色。**不可动画**——要动画就改 `view.fill` |
| Range | 要渲的帧区间，可以只渲一小段 |
| Resolution | 每帧的像素分辨率。**动画不会随分辨率缩放**，改之前要提前规划 |
| Scale | 也是改分辨率，但**坐标和元素尺寸会一起缩放**（这是它和 Resolution 的区别） |
| Frame rate | 24 / 30 / 60 常见，任意整数都行。文档明说「动画对帧率变化是有韧性的」，多数动画改帧率不受影响 |
| Audio offset | 音频相对动画的起点偏移（秒） |
| Color Space | sRGB 或 DCI-P3 |
| Exporter | 处理渲染出的帧并存到输出目录；没装别的导出器时默认是**图片序列** |

渲染过程：**播完整条动画**并把结果存到工程的 `/output`；快照存 `/still`。

## 四、和本 skill 的取舍：序列模型 vs 帧函数模型

这是两者最根本的差别，也是选路线时真正要决定的事。

| | Motion Canvas / Revideo | 本 skill 现有路线 |
|---|---|---|
| 心智模型 | **一串事件**：先 A，再 B，再 A 和 C 同时 | **每个帧号一张图**：`renderAt(t)` 直接算出 t 时刻的画面 |
| 帧之间 | 有状态：generator 走到哪、tween 进行到哪 | 无状态：任何一帧都能独立算出来 |
| 排序（A→B→A 与 C 同时） | 天然：`yield*` 串行、`all()` 并行 | 要自己算时间偏移：每个元素的起止写进 t 的分段函数 |
| 并行渲染 | Revideo 支持拆 worker | `render_range` 支持 `workers`（多个 Chrome 进程分段） |
| 适合 | 逐步讲解、和旁白对齐的说明片 | 数据驱动、模板化、要出很多变体的片 |

**能直接搬到本 skill 的设计经验**（与框架无关）：

1. **signal 的思路**：会变的值集中放一处，节点只读它。本 skill 对应的做法是「所有随时间变的量都由 t 推出」，不要在元素上存状态。
2. **引用的组织方式**：节点多的时候按 key 分组拿引用（`createRefMap` / `makeRef(obj, key)`），比满屏散变量可读；判存在用 `in`，避免误建。
3. **Resolution 与 Scale 要分清**：只改像素尺寸时元素坐标不变（会显得小或大），要让坐标一起变就得用 scale。本 skill 渲染器的 `--scale` 是 `deviceScaleFactor`，等价于 Scale 那一档。
4. **帧率韧性**：动画不要写死「第 N 帧」，要写成「t 秒处」——改帧率不用重排。
5. **Range / 分段**：只渲一小段来快速验证改动。本 skill 的 `render_range` 有 `from` / `to`。
6. **底色与内容分离**：底色不可动画、要动画就改 view 的 fill——本 skill 里对应「舞台底色必须不透明」，否则接缝处闪白（见 `product-film-motion.md`）。

## 五、要把它们接进本 skill，需要什么

**它们不走本 skill 现在的 MCP 渲染器。** `render_stills` / `render_range` 要求页面实现
`window.DEMO` / `window.renderAt(t)` / `window.__ready`；Motion Canvas / Revideo 有自己的工程结构、播放器与渲染器。
所以要支持它们，得加一条**新的渲染路线**（各自的 CLI / 无头 API），而不是改现有那两个工具。

具体要做的（都还没做）：

- 在 `SKILL.md` 里加一节「用 Motion Canvas / Revideo 时」：工程怎么建（`npm init @motion-canvas@latest` / `npm init @revideo@latest`）、怎么渲（编辑器 RENDER / `renderVideo()` / CLI 端点）、音频怎么对齐。
- 说明这条路线**不经过 MCP 的 `render_stills` / `render_range`**，实测项要改用它们自己的输出目录。
- Revideo 的**遥测默认开着**（PostHog 匿名计数），要在说明里写清 `DISABLE_TELEMETRY=true`。
- 依赖：两者都要 Node；Revideo 要 Node + 无头浏览器；Motion Canvas 用 Vite。

## 六、没验证的

- **我没有安装也没有运行过这两个框架。** 上面全部来自 README、官方文档页和仓库结构。
- Motion Canvas 的 FFmpeg 导出器，文档里标注为「还比较新」，我没有核实它当前的状态。
- core 里 `flow` / `signals` / `threading` 的具体 API 我只读了文档页与目录结构，没有逐个函数读源码。
- 「序列模型 vs 帧函数模型」的取舍是**我的归纳**，不是它们的官方对比。
