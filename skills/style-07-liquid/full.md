---
name: style-07-liquid
description: 风格提示词全文——液态流动（上游 07-liquid）。整份当参考：Output 按交付规格改，Creative seed 与 Signature features 是起点，可以改，改了说为什么。
---

# 液态流动 Liquid Motion

**原片**：drop.「万物始于一滴」 · 1920×1080 · 30 fps · 10 秒 · AI 评审终评 7.57 / 10

**源码**：[demos/07-liquid/](../demos/07-liquid/)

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
液态流动 Liquid Motion

# Output（交付规格）
- 1920×1080, 30 fps, 时长按题材与需求定（例：6–30 s 皆可；改时长同步改帧数）, H.264 MP4 with stereo AAC audio (48 kHz), mastered to −14 LUFS
  integrated, true peak ≤ −1 dBTP. Final file: video.mp4.

# Suggested technical route
HTML WebGL2 fragment shader: 2D SDF metaballs (smooth-min) + fake 3D lighting from field gradient normals, text SDF for the logo
(You may freely choose a stronger route — including 3D / Three.js / WebGL shaders, 2D+3D hybrid, or offline Blender rendering — if it raises the film; say why.)

# Creative seed（仅作灵感样例，建议按你的题材重新构思）
「液态创世」Liquid logo genesis — glossy, organic, high energy.
- Deep plum ground; glossy candy liquid (hot orange → pink → violet) with specular highlights and fresnel rim so it reads like thick 3D liquid, not flat blobs.
- 0–2s: droplets fall and splash with squash on landing; 2–4s: blobs merge via metaball fusion — stretched necks, snap, 2–3 frame rebound; secondary droplets follow 2–3 frames late;
- 4–6s: a big liquid wave floods across the frame as a transition (wavy front with 3–5 phase-offset bulges);
- 6–8.5s: the liquid coalesces into a wordmark (e.g. "FLUX") — text SDF blended with the metaballs;
- 8.5–10s: a last drip falls from the logo and ripples; hold.
Ease: flung, never uniform (cubic-bezier(0.22,1,0.36,1)).
Sound: bubbly gloops, pour, splash, drip, deep bass swell under a glossy synth bed.

You are the director: you may change anything — concept, copy, story beats, palette, type, shot count, duration, technique parameters, even the architecture — if you find a stronger idea. Say why. The signature features below are this style's reference values, not a judging rubric: keep what serves the film, change what doesn't.

# Signature features and key techniques（参考取值，可以改；改了说为什么）
图形像液体一样流动、拉丝、滴落、融合：转场是一泼颜料漫过屏幕，logo 从一滴液体聚合成形。有机、解压、高能量，广泛用于音乐视频、食品饮料广告和转场包装。
视觉特征 波浪边缘转场, 拉丝与滴落, metaball融合, 次级液滴跟随, 有机曲线永不直线
关键技法 液态转场：遮罩路径手 K 波浪形前沿扫过画面，前沿加 3~5 个错相位的凸起
metaball 融合的通用伪造法：高斯模糊(20px+) → 提高对比度阈值（AE 用 Levels 收紧、Web 用 feColorMatrix alpha 阈值），两球靠近即自动'粘连'
拉丝-断裂-回弹：主形离开时留一条细颈，断裂瞬间两端各回弹 2~3 帧
缓动前快后慢 cubic-bezier(0.22,1,0.36,1)，液体只会被'甩'出去不会匀速
次级液滴延迟主体 2~3 帧跟随（follow-through），落地做扁平化 squash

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
