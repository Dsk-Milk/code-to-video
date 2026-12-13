---
name: style-23-product-film
description: 风格提示词全文——产品宣传片 / 发布片（本 skill 新增，提示词未实跑）。整份当参考：Output 按交付规格改，Creative seed 与 Signature features 是起点，可以改，改了说为什么。
---

# 产品宣传片（发布片） Product Launch Film / Product Demo Motion

**来源**：2026-12-08 新增。不是上游 15 种之一，没有原片、没有源码；四段按 [prompt-template.md](../prompt-template.md) 写。

**状态**：**提示词未实跑**——还没有用它在任何产品上做出过成片。Signature features 里的参数来自 [product-film-motion.md](../product-film-motion.md)（转述自 HyperFrames，Apache-2.0），不是从本 skill 的成片反推的；第一次实跑后要按实测结果回改。

## 什么时候用

给一个具体产品（App / 网站 / SaaS / 硬件）做发布片、功能公告片或落地页头图视频：界面在画面里被真实地操作，卖点大字和「证明它的那个动作」同屏出现，最后 logo 落版。

和现有 16 种的区别：现有 16 种都是虚构品牌 + 全代码绘制的抽象/装饰动效；这一种的主体是**产品界面本身**，而且**先问客户有没有截图或录屏**。

## 怎么用

1. **先问素材**（不能跳）：客户有没有产品截图或录屏？有就按原样用；没有就代码画一个虚构界面。两条路的做法见提示词里的 `Assets` 段。
2. 新建一个空文件夹，在里面打开一个能写代码、能执行命令的 AI 助手。本机需要 Node 22.12+、Chrome、ffmpeg；配乐另需 Python 3.11+。
3. 把下面「提示词」整段复制进去发送。
4. 想换成自己的内容：改 `Creative seed` 里的产品名、卖点、配色，改 `Output` 里的尺寸和时长。`Signature features` 是这种片子的参考技法起点，按片子需要取舍或调整，不必照单全收。
5. 成片出来后另开一个 AI 用 `get_reference('jury')` 评审，把意见贴回去再改一轮。

## 提示词

```text
You are the director, motion designer, engineer and sound designer of ONE short motion-design film.
The goal is the most classic, yet most stunning form of this style — award-shortlist / high-end commercial quality. A clean,
template-looking result is a fail. Benchmarks: Buck, ManvsMachine, Ordinary Folk, Giant Ant, Territory Studio, Apple keynote
motion, Pentagram motion identities, top Behance/Motionographer features, top 抖音/B站 designer accounts.

# Style
产品宣传片（发布片） Product Launch Film / Product Demo Motion

# Output（交付规格）
- 1920×1080, 30 fps, 默认 24.000 s（720 帧）；时长按片子定，改了把帧数一起改, H.264 MP4 with stereo AAC audio (48 kHz), mastered to −14 LUFS
  integrated, true peak ≤ −1 dBTP. Final file: video.mp4.
- 可选：客户要的话，同一支片再出 1:1（1080×1080）与 9:16（1080×1920）两个画幅，每个画幅**单独排版**，不是裁切；
  不要就只交 16:9。

# Suggested technical route
按产品气质自由选 2D、3D 或 2D+3D 混合路线：
- **网页 2D / 2.5D UI 演示**：HTML 单页，界面用 DOM/SVG 画（或按 Assets 段用客户截图做图层），光标和镜头独立变换，由 `renderAt(t)` 驱动；运动模糊用 `mb=4`。
- **3D 产品 / 硬件 / 空间 UI 演示**：用 Three.js（真实三维机身/设备模型、把 UI/截图贴成高分纹理、景深与环境光反射、相机空间推拉环绕；项目可自由用 npm / `three/addons`，`render_range` 建议开 `supersample=2`）或 Blender 离线渲染 PNG 序列 → ffmpeg 合片 → `verify_film` 验收。
(You may freely choose a stronger route — including 3D / Three.js / WebGL shaders, 2D+3D hybrid, or offline Blender rendering — if it raises the film; say why.)

# Creative seed（仅作灵感样例，建议按你的题材重新构思）
「把卖点演给你看」Show the claim happening beside it. 用用户提供的真实产品，或未指定时编一个虚构产品（不擅用无关第三方商标），3 个卖点。
- 0–2 s 钩子：一个动作直接开场（快捷键按下 / 光标点下一个按钮 / 输入框里打出一句话）。空镜或黑场不超过 0.3 s。
- 2–18 s 三个卖点，每个 4–5 s：卖点大字与「证明它的那个动作」同屏——大字在左（或上），界面在右（或下）；
  光标真的去点、滚、拖，界面状态真的跟着变。每个卖点结束用一次镜头运动带到下一个。
- 18–20 s 高潮：三个卖点的结果同屏（一张结果墙 / 一个完成的成品 / 一个数字），镜头拉开看全局。
- 20–24 s 落版：logo 先到，一行说明、徽章、访问地址按顺序在 1–1.5 s 内依次加入；整张卡停 ≥ 1.2 s，保留 1–2 px 的缓慢微动。
- 配色：底色 1 个 + 界面主色 1 个 + 强调色 1 个 + 文字 2 档，不超过 5 个具体色值；强调色只用在「正在被操作的那个元素」上。
- 字体：标题用粗无衬线（字重 ≥ 700），界面文字用同一家族的中等字重，数据与地址用等宽；只允许 OFL 字体。
- Sound: 干净的科技感 upbeat 床（建议 mgaudio 的 pop recipe，122 bpm；备选 explainer 或 ambient(flavor="product")），
  每个点击一个 UI 音（sfx.click / sfx.ui('confirm')，每次换 pitch 或 seed），每次镜头运动一个轻 whoosh，落版一个 impact('soft')。

You are the director: you may change anything — concept, copy, story beats, palette, type, shot count, duration, technique parameters, even the architecture — if you find a stronger idea. Say why. The signature features below are this style's reference values, not a judging rubric: keep what serves the film, change what doesn't.

# Assets
先问客户：有没有产品截图或录屏？两条路选一条，开工前说清选了哪条。
- 有截图 → 按原样用：不重画、不改内容；只做缩放、裁切、圆角、投影、局部高亮与遮罩。逐个文件写清来源与许可
  （客户自己的素材不是 CC0）。截图里若有真实姓名、邮箱、密钥、订单号，先脱敏或换成占位数据。
- 有录屏 → 不能直接当图层：本 skill 的每一帧是 t 的纯函数，而录屏随时间变化。稳妥做法是按帧抽成图片序列再按 t 调度，
  或按录屏内容重画成代码。<video> 元素的逐帧定位本 skill 未实测，不要默认它可用。
- 没有素材 → 全部用代码画一个虚构界面，版式与真实产品无关；不要假装是客户的真实产品。
- 字体只允许 OFL，许可证文件随 CREDITS.md。
- 这些文件现在还不存在，在素材步产出。

# Signature features and key techniques（参考取值，可以改；改了说为什么）
产品发布片是 SaaS / App / 硬件公司对外沟通的主力形式：界面被真实操作，卖点与证据同屏，结尾落到 logo 与访问地址。
它和抽象动效的根本区别是——画面里必须有一个**能被操作的东西**，而且每一句卖点都要有对应的一个动作证明它。
视觉特征 产品界面占画面主体, 放大光标驱动操作, 镜头跟随光标推拉, 卖点大字与动作同屏, 设备外框承载界面, logo 落版 + 说明 + 地址
关键技法 光标尺寸：全画幅 7cqw（1920 宽下约 134 px），嵌在设备外框里 4.6–5.5cqw，绝不更小；全片一套箭头几何、一种填色
光标入场：必须从画外进来（惯例从下方 top:115–120%），一条连续向量、0.4–0.92 s、power3.out；绝不在静止位置淡入、绝不用遮罩揭开
光标瞄准：热点是箭头尖端不是包围盒中心；尖端落在目标中心；按压缩放绕尖端（transformOrigin 21% 14%）
点击：缩到 0.84 用 0.1 s（power2.in），回到 1 用 0.22 s（power2.out）；目标的反应是另一条并行 tween（按钮缩到 0.94），同一帧起
点击必须造成某件事：变形、打字、窗口变换都由这一下点击点燃，同一帧；光标不拥有画面时让到一边（0.5–0.9 s），零原地晃动
光标退场：物理退场——冲出最近的边（power2.in，0.5–0.7 s），或硬切前 0.3 s 朝下一场第一个点击点加速、前 1/3 路程后交接；绝不原地淡出
接缝（场景之间）：同轴、同向、速度匹配、切点落在两侧都在运动的时刻；Z 轴方向 = 缩放符号（变大是推、变小是拉）；绝不用交叉淡化
默认边界是水流方向上的切线：部分位移约画面 12%（1920 下约 230 px），退场 power4.in + 入场 power4.out 同距离同时长；入场在路径中途以 0.35 不透明度点燃；根容器必须不透明否则切点闪白
一部片只用 2–3 种场景间转场并重复；绝不连续两个接缝方向相反
禁止原地晃动：正弦呼吸/漂浮/漂移/辉光脉动一律禁用；入场和退场之间的每个阶段必须由「分阶段揭示 / 有目的的镜头 / 有序列的界面生命 / 有编排的动作序列 / 光标主导的动作」五条路线之一拥有
高潮前的停顿：大动作和它的结果之间排 0.3–0.75 s
卖点大字：字重对比 ≥ 2 档，字高 ≥ 画面高的 6%；抵达用瀑布入场——二值 0→1 不淡入，Y 偏移与时长按重量分档（锚点 60–80px/0.16–0.20 s，普通词 40–50px/0.13–0.16 s，标点 30–48px/0.10–0.13 s），间隔逐个缩小，缓动 power4.out，入场绝不用 inOut
禁用缓动：bounce.out 与 elastic.out；入场过冲用 back.out(1.4–1.7)
界面状态是 t 的纯函数：悬停、点击、展开、滚动位置、输入文字全部写在 renderAt(t) 里，不用 CSS transition、不用真实时钟
设备外框：浏览器窗口圆角 24–32 px，手机壳圆角 40–56 px；投影 y 偏移 24–40 px、模糊 60–90 px、不透明度 20–28%
落版节奏：logo 在高潮后先到，说明、徽章、地址在之后 1–1.5 s 内依次加入；整张卡停 ≥ 1.2 s，保留 1–2 px 缓慢微动
配色纪律：底色 1 + 界面主色 1 + 强调色 1 + 文字 2 档；强调色只出现在「正在被操作的那个元素」上
节奏参考：快节奏演示常用每 4–5 s 一个卖点、尽量让卖点有动作或视觉证据支撑（氛围向/硬件向片子可按情绪放慢）
节奏形态参考：一镜到底或带连续运动的快切通常比「切得多 + 每镜静止」更有生命力
展示手法库（按需组合，不强求凑够数量）：真实 UI 全屏 + 光标 / UI 卡片倾斜 3D 透视 + 景深 / 真 3D 渲染的产品与硬件场景 / 局部特写 / 纯排版 + 符号 / 真实照片或真人（见 shared/product-film-corpus.md 第三节）
开场参考：尽早建立视觉钩子或产品画面（快节奏 SaaS 演示常用前 2 秒动作/反差数字；慢热建立氛围时要有明确镜头语言）
落版参考：结尾停顿保留轻微呼吸感或收尾余韵，避免生硬定格
（法则与参数的完整出处见 shared/product-film-motion.md）

# How to work
1. Treatment. Write down one clear idea: a hook early, an escalation, one hero moment and a composed ending are a reliable default shape — not a rule: if the idea needs a different structure (an opening that hands off to a main film, one continuous move, a loop), take it and say why. Pick the techniques above that genuinely serve this film — skip or adapt anything that gets in the way. Keep one cue sheet (beats and hit times) that both the
   picture and the sound read from.
2. Key frames before motion. Build the look, render stills at 6–10 key times and actually look at them. Each still should be
   poster-worthy: composition, hierarchy, negative space, type set properly (kerning, line-height, weight contrast, CJK
   punctuation, ~5 % safe margins). Iterate until nothing looks default, generic, cramped or "AI-template".
3. Motion. Build the choreography and preview at low resolution. Step through the fastest moves frame by frame: spacing,
   easing, arcs, overlap, anticipation and follow-through, motion blur. No unintended dead spans; the energy follows the music.
4. Sound. Write genre-correct music and sound design locked to the cue sheet. Check that visual hits land on audio onsets.
   Master to the output spec.
5. Final. Render at full resolution (motion blur where apt), then check: the target duration, resolution, fps, audio present and at
   the right loudness, no black frames, no fallback fonts or tofu, no clipped elements at the frame edges, no shimmer on thin
   lines, no gradient banding. Fix and repeat until you would submit it to a festival.
6. Write an honest self-critique: what is strongest, what is weakest, what you would do with more time.

# Rules
- Rendering must be deterministic: every frame is a pure function of time t. Seeded randomness only; physics and particles
  precomputed or closed-form; no real-time clocks; no state-triggered CSS transitions. A reliable route: a web page that can
  draw any time t on request, captured frame by frame with a headless browser and encoded with ffmpeg (or a Blender script
  that renders a PNG sequence).
- Assets: only CC0 / public domain / OFL / Apache / free-for-commercial-use. Record each source and licence in CREDITS.md.
  If the user supplies their own brand or product name, use it as requested; otherwise invent a fictional brand name and avoid unrelated third-party trademarks.
- On-screen text must be correct and natural: idiomatic Chinese, proper CJK punctuation, no typos.

# Craft checklist (what a jury looks for)
- Visual cohesion: the film reads as one deliberate, unified artistic direction; every chosen technique serves the story or mood (you do not need to force every reference feature into the film).
- Motion craft: purposeful pacing and easing, overlap and stagger where helpful, clear arcs and follow-through, consistent
  physics, motion blur where apt; transitions feel motivated by the film's rhythm and design.
- Rhythm: clear contrast between active and calm moments; deliberate relationship between picture and sound.
- Design: strong composition, visual hierarchy, readable typography, intentional palette and finishing (grain, glow, vignette)
  that fit the piece; nothing looks accidental.
- Technical polish: no unintended jitter, popping, aliasing, banding, fallback fonts, or half-loaded images.
- Sound: musical, fitting the mood, properly mixed and mastered (if the film has audio).

# Before you deliver, critique honestly
Review the film as a whole — concept & clarity, visual cohesion, motion craft, design & typography, finish & texture,
sound & sync, and technical spec — and fix the weakest link first. Judge whether the film itself is stronger, not how
faithfully it checks off every reference parameter.

# Deliver
video.mp4, plus a short report: the concept in two sentences; a beat sheet with timecodes; the key visual/technique choices
you kept or changed and why; the tech route; check numbers (duration, resolution, fps, loudness, true peak); your honest top-3 weaknesses.
```
