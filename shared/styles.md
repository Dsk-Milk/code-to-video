# 18 种可选风格

以 `list_styles` 返回的 slug 为准。先用 `get_style({slug,section:"principles"})` 了解原理，按当前问题选 `techniques`。需要案例时单独请求 `examples`。`full.md` 保留升级前的完整提示词，旧调用省略 section 仍可取得。也可自由组合技法或跳过风格库。

下表列出上游 15 种的来源与作品名，另外 3 种见文末。原作见 [mg-styles-15](https://vincentwei1021.github.io/mg-styles-15/?lang=zh)，MIT，Copyright (c) 2026 Vincentwei1021。配乐列记录旧作的参考类型。源码链接指向上游。

| # | 风格 | 原片 | 原理 | 源码（未随包分发） | 配乐 recipe |
|---|---|---|---|---|---|
| 01 | 逐帧手绘 / 线条沸腾 | 手作 HAND MADE | [05-cel-boil](../skills/style-05-cel-boil/SKILL.md) | [demos/05-cel-boil](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/05-cel-boil) | lofi |
| 02 | 等轴 2.5D | ISOPOLIS「让城市自己生长」 | [03-isometric](../skills/style-03-isometric/SKILL.md) | [demos/03-isometric](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/03-isometric) | explainer |
| 03 | 扁平矢量动画 | popwise「One Dot」 | [01-flat-vector](../skills/style-01-flat-vector/SKILL.md) | [demos/01-flat-vector](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/01-flat-vector) | pop |
| 04 | 线条动画 | ATELIER LINEA「一笔画」 | [02-line-art](../skills/style-02-line-art/SKILL.md) | [demos/02-line-art](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/02-line-art) | ambient |
| 05 | 3D 渲染系（C4D/Blender 质感） | soft.「柔软着陆」 | [04-3d-render](../skills/style-04-3d-render/SKILL.md) | [demos/04-3d-render](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/04-3d-render) | pop / ambient |
| 06 | 形变动画 | morphe.「一形万象」 | [08-morph](../skills/style-08-morph/SKILL.md) | [demos/08-morph](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/08-morph) | future_bass |
| 07 | 粗描边贴纸人科普 MG | 一部手机里，藏着多少种元素？ | [19-paperclip](../skills/style-19-paperclip/SKILL.md) | [demos/19-paperclip](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/19-paperclip) | explainer |
| 08 | 赛博朋克 HUD / FUI | 隼眼-9 · 目标锁定 | [22-hud](../skills/style-22-hud/SKILL.md) | [demos/22-hud](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/22-hud) | darksynth |
| 09 | 拼贴剪贴 | NOGGIN 脑洞季刊 | [06-collage](../skills/style-06-collage/SKILL.md) | [demos/06-collage](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/06-collage) | lofi |
| 10 | 弥散渐变 / 玻璃拟态 | Aurora「思考，自有光」 | [12-aurora-glass](../skills/style-12-aurora-glass/SKILL.md) | [demos/12-aurora-glass](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/12-aurora-glass) | ambient |
| 11 | 几何构成 / 包豪斯 | 二十拍构成 KONSTRUKTION | [09-bauhaus](../skills/style-09-bauhaus/SKILL.md) | [demos/09-bauhaus](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/09-bauhaus) | techno |
| 12 | 复古 80s Synthwave / VHS | NEON DRIVE「霓虹夜驰 1986」 | [10-synthwave](../skills/style-10-synthwave/SKILL.md) | [demos/10-synthwave](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/10-synthwave) | synthwave |
| 13 | 像素风 | PIXEL QUEST 像素冒险 | [20-pixel](../skills/style-20-pixel/SKILL.md) | [demos/20-pixel](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/20-pixel) | chiptune |
| 14 | 液态流动 | drop.「万物始于一滴」 | [07-liquid](../skills/style-07-liquid/SKILL.md) | [demos/07-liquid](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/07-liquid) | future_bass |
| 15 | 综艺花字（9:16 竖屏） | 喵呜日记 EP.07 | [18-hanazi](../skills/style-18-hanazi/SKILL.md) | [demos/18-hanazi](https://github.com/Vincentwei1021/mg-styles-15/tree/main/demos/18-hanazi) | variety |

## 选风格时注意

- 表格编号是展示顺序，读取时按原理链接中的完整目录名作为 slug。
- 想写全新风格提示词时可取 `prompt-template`。
- 三维和混合路线按需参考 `3d-rendering` 和 `three-js-3d`，可选实时或离线渲染。
- 平面 / 剪影 / 水墨类风格想要立体感，也可以让 three.js 渲染器只负责填色与明暗，描边和纸纹仍走 Canvas 2D。实测收益按部位差别很大（台基最大、近黑屋顶接近零），配方与代价见 `three-js-3d.md` 第五、六节。
- 实现参数是调试起点，按当前作品实测后决定。

## 渲染自己的片子

网页可直接调用 `render_stills`、`render_preview` 与 `render_range`。把 `root` 指向包含片子和依赖的站点根。随包的独立 `harness/render.mjs` 另需 puppeteer-core。MCP 使用 Node 内置 CDP 实现，不依赖该包。

## 第 16 种（本 skill 实战新增）

**机能风图文快闪 OP**　`style-16-cyber-op`。通过文字、图形和瞬时构图的节奏组织信息。既有 30 秒实践的具体配色和参数仅用于该例。

## 第 17 种（2026-12-08 新增）

**产品宣传与发布**　`style-23-product-film`。让用户能看见功能如何起作用。使用真实产品时先核对现有截图、录屏和授权范围。先前的提示词参数为设计起点。

## 第 18 种（2026-12-09 新增）

**屏幕镜头特写**　`style-24-screen-lens`。先生成被拍摄的屏幕内容，再通过 WebGL 模拟观察距离、倾斜与光学效果。需要清晰的注释时可在镜头处理后叠加。

随附两个已验证可跑的文件，在 `skills/style-24-screen-lens/`：`lens.glsl`（着色器）与 `lens.template.html`（两层页面 + 镜头表）。
模板页已实跑：整段 60 帧渲三轮（两轮单进程、一轮双进程）sha256 完全一致。**提示词本身还没有实跑过。**

技法与参数参考 [mrsarac/ff-tracking](https://github.com/mrsarac/ff-tracking)（MIT）；着色器是本仓库独立实现，没有复制它的源码，
也不搬它的画面、终端文案和镜头表内容。历史提示词中的配乐选项为 `darksynth` 和 `ambient`。

