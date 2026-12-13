---
name: style-16-cyber-op
description: 风格提示词全文——机能风图文快闪 OP（本 skill 实战新增）。整份当参考：Output 按交付规格改，Creative seed 与 Signature features 是起点，可以改，改了说为什么。
---

# 第 16 种风格：机能风图文快闪 OP / Cyber-Pop Kinetic OP

来源：一次 30 秒实战的风格提示词四段蒸馏。**不是**原仓库 15 种之一。
技法参数来自那次实战，可按需复用或调整；故事、品牌名、文案、角色按用户需求写（用户未提供自有品牌时用虚构名，不擅用无关第三方商标）。

## 什么时候用

日系动画片头 × 机能风（techwear / cyber-pop）平面设计：把「信号、扫描、数据」的界面语言当作画面本身，人物只作为被扫描、被解析的对象出现。

## Style

```
机能风图文快闪 OP / Cyber-Pop Kinetic OP
```

## Output（交付规格）

1920×1080, 24 fps, 默认 30.000 s（720 帧）；时长按片子定，改了把帧数一起改, H.264 MP4 with stereo AAC audio (48 kHz), −14 LUFS integrated, true peak ≤ −1 dBTP. Final file: video.mp4.

时长和帧率可以改；改了要同步改节拍换算（见 `cue-sheet.md`）。

## Suggested technical route

参考起点是 HTML 单页（Canvas 2D 画网点 / 颗粒 / 粒子 / 光束 + DOM/SVG 排字 + 预抠人物 PNG），也完全可以按需混入 Three.js 3D 空间穿行、WebGL 着色器或 Blender 渲染镜头来拉高冲击力。
节拍网格按 BPM 换算（例：140 BPM，1 拍 = 0.428571 s；24 fps 下一拍 = 10.2857 帧，切点取最近整数帧，最坏误差 0.5 帧 = 0.021 s）。
截帧：headless Chrome + ffmpeg，运动模糊用子帧平均（快门 0.5）。需要可控子帧平均与画布像素直出时走自写 CDP 路线，见 `render-pipeline.md` 第九节。

## Creative seed 怎么写（一个起点，不要照抄内容）

- 一句话概念：冷、精确、机械，**里面只有一张暖的脸**（人物）。
- 色板给四个色值 + 一句「人物原画之外不出现第五种颜色」（可改，改了把约束一起改）。
- 字体气质：竖排中文用粗宋，大号拉丁词用粗黑，标签与数据用等宽。
- 按小节给时间码：钩子（黑底上故障大字砸入）→ 网点场展开 → 人物登场 → 转身 / 铺垫 → 高潮（整段反相成米白底）→ 主角段（放射光、粒子隧道、每小节一个大词）→ 收束（竖条分屏、闪白）→ 落版（人物 + 标题 + 一句竖排文案，停 ≥ 1.2 s 并保留微动）。
- Sound：写清 BPM、调式、曲风、每个切点上的音效类型、高潮前的 riser 与高潮上的一记 impact。

## Signature features and key techniques（参考取值，可以改；改了说为什么）

视觉特征：四色限定色板、半调网点、点阵字、故障像素块、HUD 角标与等宽标签、斜切分屏、胶片颗粒、人物灰度半调或双色调。

关键技法（参数来自实战，是参考取值不是判据；改了什么说为什么）：

- **色板限定**：洋红 `#FF1E8E`、青 `#00C8F0`、黑 `#0B0B0C`、米白 `#EDEAE2`；人物原画之外不出现第五种颜色。换色板时保持「四个色值 + 一句约束」的写法。
- **半调网点**：16 px 正方网格，点径 = 0.9 × 16 × 该点亮度；网点层不透明度 ≤ 0.9，圆点边缘抗锯齿。
- **颗粒**：全屏 4% 不透明度噪声层，偏移量由帧号做种子（seed = frame index），不用实时随机。
- **点阵字**：文字先画到离屏画布，按 12 px 网格采样成圆点，再按帧点亮。
- **故障**：横向切片位移 0–40 px，每 2–3 帧换一次种子；通道错位 2–4 px。守住四色时，通道错位用**洋红 / 青描边**实现，不做真 RGB 分离（见 `palette.md`）。
- **HUD**：四角 L 形角标（臂长 48 px、线宽 3 px），距左右边 96 px、上下边 54 px；标签用等宽字体 20–24 px。
- **斜切分屏**：分割线角度 12°–18°，分屏边界用半调渐变过渡，带宽 120–200 px。
- **人物处理**：灰度 + 3 档阈值 + 半调，或洋红 / 黑双色调；眼睛特写做色相偏移到洋红（实测 −38° 可把虹膜推成洋红、皮肤保持中性）。
- **转场**：硬切 + 元素转场（分屏滑入、网点扩散、2 帧闪白），不用交叉淡化。
- **节拍**：所有切点落在拍点最近的整数帧上（误差 ≤ 0.5 帧）。
- **明暗反转**：高潮第一段整段换成米白底，与前后黑底形成对比。

## Assets 段（人物原画不是 CC0 时必须单独写）

模板：

```
# Assets (client-provided)
The character art is the client's own work and is NOT CC0 — use it as given, do not redraw or restyle.
None of the files below exist yet; they are produced in the asset step, before any key frame is rendered:
- <路径> — 从 <源图> 抠出；已知缺陷：<...>
Everything else (dots, grain, type, beams, particles, HUD) must be drawn in code.
Fonts: OFL only (<字体清单>). CREDITS.md must list every source and licence, the generated images included.
```

通用部分里「Assets: only CC0 …」那条规则要补一句 `except the client-provided art listed above`，否则模型会按 CC0 规则处理客户素材。
