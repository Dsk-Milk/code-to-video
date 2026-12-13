---
name: style-04-3d-render
description: 风格提示词全文——3D 渲染系（上游 04-3d-render）。整份当参考：Output 按交付规格改，Creative seed 与 Signature features 是起点，可以改，改了说为什么。
---

# 3D 渲染系（C4D/Blender 质感） 3D Render / CGI Motion Design

> **说明**：上游原片使用 Blender CLI 渲染；本插件同时支持 **Three.js（完整生态，含 addons 后处理/HDRI/glTF/物理库）** 与 **Blender CLI / MCP 离线渲染 PNG 序列**，按画面需要自由选择——不要为了迁就浏览器而牺牲 3D 质感。细节见 `get_reference('three-js-3d')`。
> 原文件来自 mg-styles-15（MIT，Copyright (c) 2026 Vincentwei1021）。

**原片**：soft.「Soft Landing 柔软着陆」 · 1920×1080 · 24 fps · 10 秒 · AI 评审终评 7.71 / 10

**源码**：[demos/04-3d-render/](../demos/04-3d-render/)

## 怎么用

1. 新建工作目录，按画面需求选路线：实时/可编程 3D 走 Three.js + `render_stills` / `render_range`（项目内可自由装 npm、`three/addons`、后处理、物理库）；需要真光追、真 SSS、体积光或复杂物理模拟时，直接用 Blender（CLI 或已连接的 Blender MCP）渲 PNG 序列再经 ffmpeg 合片，最后统一用 `verify_film` 验收。
2. 把下面「提示词」整段复制进去发送。
3. 想换成自己的内容：改 `Creative seed` 里的故事、品牌名、文案和配色，或者改 `Output` 里的尺寸和时长。`Signature features` 是这种风格的参考技法起点，按片子需要取舍或调整，不必照单全收。
4. 想再提高：成片出来后，另开一个 AI 用 `get_reference('jury')` 评审，把评审意见贴回给制作的 AI 再改一轮。

## 提示词

```text
You are the director, motion designer, engineer and sound designer of ONE short motion-design film.
The goal is the most classic, yet most stunning form of this style — award-shortlist / high-end commercial quality. A clean,
template-looking result is a fail. Benchmarks: Buck, ManvsMachine, Ordinary Folk, Giant Ant, Territory Studio, Apple keynote
motion, Pentagram motion identities, top Behance/Motionographer features, top 抖音/B站 designer accounts.

# Style
3D 渲染系（C4D/Blender 质感） 3D Render / CGI Motion Design

# Output（交付规格）
- 尺寸、帧率与时长按片子定（如 1920×1080 或竖屏、24/30/60 fps、6–30 s 皆可；改时长同步改帧数），H.264 MP4 with stereo AAC audio (48 kHz), mastered to −14 LUFS integrated, true peak ≤ −1 dBTP（暗部柔和渐变出 8-bit 色带时可用 `bitDepth: 10`）. Final file: video.mp4.

# Suggested technical route
Choose whichever 3D route delivers the strongest image for the brief:
- **WebGL / Three.js route**: HTML + Three.js (npm / Vite bundle or local vendor with import map) with PBR materials (`MeshPhysicalMaterial`), `ACESFilmicToneMapping`, studio environment lighting (`PMREMGenerator` + `RoomEnvironment` or CC0 HDRI), `InstancedMesh` arrays, glTF models, `three/addons` post-processing (Bloom / AO / DOF), and optional physics pre-baked before `__ready` (or sequential `workers: 1`). Capture via `render_stills` / `render_range` (use `supersample: 2` when fine edges shimmer).
- **Offline 3D route (Blender Cycles / EEVEE)**: when true path-traced lighting, real SSS, caustics, volumetrics, or complex cloth/fluid/rigid-body simulation will noticeably raise quality, render a PNG sequence via Blender CLI or Blender MCP → encode with ffmpeg → verify with `verify_film`.

# Creative seed（仅作灵感样例，建议按你的题材重新构思）
「Soft & Satisfying」The C4D/Octane pastel product-ident look (Maxon demo-reel vibe): soft candy materials, cloner arrays, physics-feel motion.
- Pastel studio: infinite cyc backdrop, big soft area lights + studio environment lighting (e.g. RoomEnvironment or a CC0 HDRI recorded in CREDITS.md), shallow DOF (f/1.8 feel), 24 fps, real motion blur.
- A MoGraph-style cloner field (geometry-nodes grid of glossy rounded pills/spheres) ripples with an effector wave; a hero object — inflated/bevelled 3D wordmark (e.g. "SOFT" or an invented brand) or a glossy jelly logo — drops in, squash-and-stretch jiggle (damped spring), collides with and displaces the cloner field.
- Material trio: SSS gummy (candy pink / peach), glossy plastic (cream / lilac), frosted glass or chrome accent — with AO, soft reflections, subtle subsurface glow.
- Camera: long-tail ease (80% of the move in the first 20%), ends on a clean hero composition held ~1s.
Sound: ASMR-satisfying soft thuds, squishes, bubbly pops, airy cinematic pad; hits frame-synced to impacts.

You are the director: you may change anything — concept, copy, story beats, palette, type, shot count, duration, technique parameters, even the architecture — if you find a stronger idea. Say why. The signature features below are this style's reference values, not a judging rubric: keep what serves the film, change what doesn't.

# Signature features and key techniques（参考取值，可以改；改了说为什么）
Cinema 4D + Redshift/Octane 或 Blender 渲染的实体质感动画（软胶、玻璃、金属、布料，配合克隆阵列和物理模拟）是高端产品片（手机、饮料、球鞋）和品牌 ident 的主流，Maxon 官方 Demo Reel 就是该风格的年度风向标；本片用 three.js 在网页里实现同一套观感。
视觉特征 PBR真实材质, 浅景深, 柔和棚拍布光, 克隆器阵列, 软体碰撞, 糖果色软胶质感
关键技法 MoGraph 核心：three.js 用 InstancedMesh + 逐实例相位/矩阵做群体波浪式动画（对应 C4D 的 Cloner + Effector）
质感三件套：PBR 材质（Three.js `MeshPhysicalMaterial` 的 clearcoat / transmission / sheen / roughness，或 Blender Principled BSDF 真 SSS）+ `scene.environment` / HDRI 环境光照 + 塑形主辅轮廓光；需要 Bloom / AO / 景深时直接上 `three/addons` 后处理或 Blender 渲染，出静帧核对画面即可
运动多用长尾 ease：位移曲线前 20% 完成 80% 路程，收尾极慢，配 motion blur（`mb=4` 或 Blender 真运动模糊）
24/30/60 fps 按画面气质定；复杂物理模拟（刚体 / 布料 / 流体）可在页面初始化时预烘焙全帧轨迹、用 `workers=1` 顺序步进，或走 Blender 烘焙渲染
确定性：尽量由时间 t 驱动，避免真实时钟与未设种子的随机；GPU 渲染允许 ±1 灰阶舍入（`verify_film` 默认容差已覆盖）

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
