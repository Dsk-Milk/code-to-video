# 风格提示词模板

来源为 mg-styles-15（MIT，Copyright (c) 2026 Vincentwei1021）。历史模板在 `shared/upstream/template.md`。

只有写提示词时才需要此文。下列结构可增删。先形成当前题材的表达方式，已有风格可通过 `get_style({slug,section:"principles"})` 选择性借用。不要把示例的剧本、品牌、色板、镜头数或节奏当成用户要求。

## 一、通用部分（参考骨架，可以改）

```text
You are the director, motion designer, engineer and sound designer of ONE short motion-design film.
Start from the brief. Identify what the audience should notice or feel, then choose the visual language that serves it.
Respect the user’s explicit constraints. Treat every other suggestion below as optional.

<按任务插入下方适用的段落>

# How to work
1. Treatment. Choose a structure that fits the idea. If picture and sound share timing cues, use one cue sheet.
2. Key frames before motion. Choose representative moments and inspect the rendered stills. Check
   composition, hierarchy, negative space and typography at the intended display size.
3. Motion. Build the choreography and preview at low resolution. Step through the fastest moves frame by frame: spacing,
   easing, arcs, overlap, anticipation and follow-through, motion blur. Check whether the holds and the pace feel intentional.
4. Sound. If the film has audio, choose the relationship between sound and picture. Check intended sync points.
   Master to the output spec.
5. Final. Render at full resolution, then check the target duration, resolution, fps, intended audio presence and levels,
   any unintended black frames, missing glyphs, accidental cropping, edge shimmer or gradient banding. Report what you could not check.
6. Write an honest self-critique: what is strongest, what is weakest, what you would do with more time.

# Rules
- Rendering must be deterministic: every frame is a pure function of time t. Seeded randomness only; physics and particles
  precomputed or closed-form; no real-time clocks; no state-triggered CSS transitions. A reliable route: a web page that can
  draw any time t on request, captured frame by frame with a headless browser and encoded with ffmpeg (or a Blender script
  that renders a PNG sequence).
- Use authorized assets. Record third-party sources and licences in CREDITS.md. Use the supplied brand when requested.
  If the piece needs an invented name, avoid unrelated third-party trademarks.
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
Deliver the requested files. For a finished film, include the measured specifications and state what still requires viewing or listening.
```

用户明确提出的规格优先。时长或帧率发生变化时，重新换算帧数与时间点。`Creative seed` 和 `Signature features` 仅用于传递可调整的建议。

## 二、按任务填写的可选段落

```text
# Style
<中文风格名 English style name>

# Output（交付规格）
- <宽>×<高>, <帧率> fps, <时长与帧数>, <容器及编码>, <声音有无，有声时写明格式和电平目标>, <文件名>

# Suggested technical route
<按成片上限自由选最合适的路线：SVG / Canvas2D / WebGL2 Shader / Three.js（可用 npm、addons 后处理、glTF、物理库）/ Blender 离线渲染 PNG 序列，或 2D+3D 混合。>
(You may freely choose or combine 2D, 3D/WebGL, or offline Blender rendering whenever it raises the film; say why.)

# Creative seed
<根据当前主题给出可选的视觉想法、动作和声音关系。按需求写清哪些是交付约束，哪些可以自由改变。>

Choose or combine techniques freely within the brief. Adjust any suggested values after checking the result.

# Signature features and key techniques（参考取值，可以改；改了说为什么）
<这种风格的来源和用途（一两句）>
视觉特征 <逗号分隔的标志特征>
关键技法 <可执行的技法，越具体越好：曲线参数、帧数、层结构……每条一行>
```

## 三、写好的判据

- **Signature features 要具体。** 写「弹性缓动 overshoot 用 cubic-bezier(0.34,1.56,0.64,1)，错峰 2–4 帧」，不写「动效要有弹性」——具体是为了让接手的人知道从哪改，不是为了拿它核源码。
- **Creative seed** 可用一句话说明构思或写下主要变化。镜头和时间按内容安排。
- **品牌名**　按委托使用自有品牌。题材需要品牌且未指定时可以虚构，避免擅用无关第三方商标。

## 四、需要完整案例时

用 `get_style({slug,section:"examples"})` 主动取案例。只有需要查看历史提示词的原始组织方式才用 `full`。

## 五、该写死的和不该写死的（实战补入）

留口子在验收时一定会打架，但写死太多会把模型锁成填空题。分界线是：**交付契约和法务底线写死，创作不写死。**

**该写死**

1. **输出规格**　从交付需求确定分辨率、帧率、编码、声音和文件名。时长有要求时同步明确帧数。
2. **素材许可**：只用 CC0 / 公有领域 / OFL / Apache / 可商用素材或客户授权素材；每项记来源与许可；未获提供时不擅用第三方真实商标（用户自有品牌按要求用）；客户原画按原样用、不重画。
3. **确定性**：每帧是 t 的纯函数；种子随机；不用实时时钟、不用状态触发的 CSS 过渡。
4. **文案正确**：中文地道、标点正确、无错字。
5. **验收独立于实现**：不能用实现自己的映射或当前输出反推预期。

**不该写死**

- 故事、节拍、镜头数、配色、字体、音效设计——这些是模型的。
- 签名技法写出具体可调的起点。只有实测后才标注为实测值，并说明当时的条件。
- 技术路线与维度：给一条参考起跑线，鼓励在能提升画面时跨维引入 3D / Three.js / 着色器 / Blender 离线渲染；片子项目内可自由用 npm 与外部 3D/物理库。
- 故事结构由题材决定。可以让同一个动作贯穿始终，也可以完全不采用叙事结构。

**为什么**：判据是「是不是更好的片子」，不是「像不像这个风格」。2026-12-10 的实测教训——style-24 重渲版自检四项全绿，并排看图发现画面反而变差：自检和评审都在核「数对不对」，没有一条在核「片子好不好」。

