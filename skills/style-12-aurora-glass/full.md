---
name: style-12-aurora-glass
description: 风格提示词全文——弥散渐变 / 玻璃拟态（上游 12-aurora-glass）。整份当参考：Output 按交付规格改，Creative seed 与 Signature features 是起点，可以改，改了说为什么。
---

# 弥散渐变 / 玻璃拟态 Gradient Blur (Aurora) & Glassmorphism

**原片**：Aurora — think in light「思考，自有光」 · 1920×1080 · 30 fps · 10 秒 · AI 评审终评 8.07 / 10

**源码**：[demos/12-aurora-glass/](../demos/12-aurora-glass/)

## 怎么用

1. 新建一个空文件夹，在里面打开一个能写代码、能执行命令的 AI 助手（例如 Claude Code）。本机需要能跑网页渲染（Node + Chrome）和 ffmpeg。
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
弥散渐变 / 玻璃拟态 Gradient Blur (Aurora) & Glassmorphism

# Output（交付规格）
- 1920×1080, 30 fps, 时长按题材与需求定（例：6–30 s 皆可；改时长同步改帧数）, H.264 MP4 with stereo AAC audio (48 kHz), mastered to −14 LUFS
  integrated, true peak ≤ −1 dBTP. Final file: video.mp4.

# Suggested technical route
HTML WebGL: aurora mesh-gradient shader + glass refraction (SDF lens, chromatic dispersion) + DOM/CSS backdrop-filter glass cards
(You may freely choose a stronger route — including 3D / Three.js / WebGL shaders, 2D+3D hybrid, or offline Blender rendering — if it raises the film; say why.)

# Creative seed（仅作灵感样例，建议按你的题材重新构思）
「Liquid Glass」2025–26 AI-product-launch aesthetic: slow, translucent, expensive.
- Deep indigo-black base; 4–5 aurora blobs (violet/blue/cyan/magenta, adjacent hues only) drifting on bezier paths, blending into a mesh gradient, 3–5% noise dithering (no banding).
- Frosted glass cards (backdrop blur ~30px, 5–10% white fill, 1px 30% white inner highlight, large radius) float in with parallax depth and slight 3D tilt; micro-UI inside (chat bubble, voice waveform, toggles) animates with opacity + 8px rise.
- WOW: a Liquid-Glass lens (true refraction, chromatic dispersion on the rim, specular edge) glides across and magnifies the aurora and the cards.
- Title (invented product, e.g. "Aurora — think in light") in a light elegant sans; sine/breathing easing everywhere; nothing fast.
Sound: ambient cinematic pad, soft shimmer, very subtle UI ticks.

You are the director: you may change anything — concept, copy, story beats, palette, type, shot count, duration, technique parameters, even the architecture — if you find a stronger idea. Say why. The signature features below are this style's reference values, not a judging rubric: keep what serves the film, change what doesn't.

# Signature features and key techniques（参考取值，可以改；改了说为什么）
大面积高斯模糊的彩色光斑（aurora/mesh gradient）缓慢漂移作底，磨砂半透明玻璃卡片浮在其上。苹果 iOS 26 Liquid Glass 与各家 AI 产品发布把这一风格推成 2024-2026 科技品牌片的默认视觉，气质是'慢、透、高级'。
视觉特征 大色斑高斯模糊漂移, 磨砂玻璃卡片, 1px高光描边, 邻近色低对比配色, 缓慢呼吸感节奏
关键技法 底层 aurora：3~5 个纯色大圆 blur 80~150px，各自沿贝塞尔路径 20~40 秒漂移循环，彼此 blend 出 mesh gradient 感
玻璃卡片配方：backdrop-filter blur(20~40px) + 白色 5~10% 填充 + 1px 白色 30% 内描边 + 大半径圆角
配色用邻近色 2~3 色（紫蓝青/橙粉红），撞色会脏；暗底亮斑比亮底更出效果
全局叠 3~5% 噪点防 banding（与颗粒质感技法交叉）
缓动接近 linear 或 sine 呼吸曲线，一切都慢——快动作会立刻破坏气质；文字入场也只用 opacity+8px 位移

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
