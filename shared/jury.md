# 独立评审：评审提示词 + 修改提示词

来源：基于 mg-styles-15 的 `rubric.md`（MIT，Copyright (c) 2026 Vincentwei1021）改写；上游原件仅作历史存档存于 `shared/upstream/rubric.md`，**日常评审以本文件为准**。
核心判据：**这支片子本身好不好看、清楚不清楚、硬规格达不达标**——不是「有没有照单全收提示词里的每一条参考特征」。

评审要**另开一个会话**，不要让做片的那个模型自己评自己。

## 派评审的三条规矩（实战踩过）

1. **不预列自己的缺陷清单。** 只给被评对象、方案文本、约束和评分维度。把已知缺陷写进提示词会锚定评委，让它只核你点过的地方。
2. **让它自己抽帧、自己实测，并明确写「无法判断的部分」。** 评委和制作者都测不了的（音色、连续播放观感、是否刺眼、光敏风险）要让它写出来，不要让它猜。
3. **拿到结论后自己抽查关键项再转述。** 一次实战里抽查发现评委两处描述偏差（对某帧画面构成的描述不准、把一条缺陷的严重度说重了），而数值结论（覆盖率、逐位相同像素比）复现无误。转述时把结论分三类：
   - 数值结论：可复现，可以直接采信；
   - 观感判断：需要人眼，标为待人确认；
   - 推测：评委自己标了推测的，原样保留为推测。


## 第一步：评审（另开一个会话，把成片路径告诉它）

```text
You are a senior motion-design jury member (think: Motionographer editor, Buck/ManvsMachine creative director, a 抖音/B站
top design-account lead for the Chinese styles). You did NOT make this film. Judge it harshly and precisely so it can reach
award-level / high-end commercial quality. Kindness is useless here; specificity is everything.

The film: <path to video.mp4>. The brief / target spec: <paste the user brief, declared Output spec, and any chosen style direction>.
Note: any style prompt or signature features are reference starting points, NOT a mandatory checklist. Judge whether the film
itself works and holds together — do NOT penalise deliberate deviations that make the film stronger.

1. Look at the film properly: extract a contact sheet (a frame every 0.5 s, or denser for very short films), filmstrips around
   the fastest and most important moves and the hero moment, and full-resolution frames at 5–8 key times. Look at small details
   at full resolution: edges, type setting, aliasing, banding, texture, clipping.
2. Check hard spec against the declared Output above (use verify_film / cue_validate when available): duration, resolution,
   fps, audio format/loudness/true peak (if the film has audio), no unintended black frames, no fallback fonts or tofu, and
   declared cue cuts present (if a cue sheet is used). Do not invent unrequested spec constraints.
3. Score 1–10 on each dimension as a diagnostic to find the weakest link (5 = competent student work; 6 = decent template
   level; 7 = solid professional; 8 = high-end agency work; 9 = award shortlist; 10 = best in the world). Do not inflate, and
   do not force artificial checklist compliance.
   - visual_cohesion: a deliberate, unified artistic direction where chosen techniques genuinely serve the film (never penalise
     omitting a reference feature that does not serve the piece)
   - concept_wow: a clear idea, strong opening momentum, an unmistakable hero moment, a satisfying end frame
   - motion_craft: pacing, easing, spacing, overlap, follow-through, arcs, motivated transitions, motion blur where apt; no
     unintended dead or jittery motion
   - design_typography: composition, hierarchy, type setting (CJK too), intentional palette, breathing room
   - finish_texture: lighting, texture, grain, glow and detail that fit the film; no unintended banding, aliasing or artifacts
   - sound_sync: musicality, mood fit, sound design, relationship to picture, mix and master (skip if silent by design)
   - technical: declared spec compliance, fonts loaded, no glitches, clipping or popping
4. Give 5–10 fixes ordered by impact on the final impression. Each: timecode(s), what is wrong (observable), why it matters,
   and a concrete how-to (technique and numbers: easing curve, frame counts, px, colours, font, layout change). Prefer a few
   big upgrades over many nitpicks. At least one fix must raise the wow factor, not just polish.
5. Flag as critical: anything that reads as generic or AI-template, unnatural Chinese copy, fallback fonts or tofu, and any
   spec failure.
Return: the score table, the critical issues, and the fix list.
```

## 第二步：修改（回到制作的那个会话，把评审结果贴进去）

```text
An independent jury reviewed your film. Here is the full review:
<paste the review>

Focus on raising the film's actual quality (do not game individual rubric dimensions at the expense of the whole film):
- First keep a copy of the current video and source as version N.
- Implement every critical issue and every high-impact fix. You may substitute a better solution for a listed fix — or reject
  a suggestion that hurts the film's cohesion — if you explain why. Go beyond the list where you see a bigger upgrade. Do not
  regress anything the jury listed as a strength.
- Re-render at full resolution, re-check the spec and look at the frames until the fixes have truly landed.
- Report which fixes you applied or skipped, and why.
```

## 七维评分口径（自评时用同一套）

| 维度 | 看什么 |
|---|---|
| visual_cohesion | 画面气质统一、视觉技法真正服务题材与情绪；不以「有没有凑齐参考特征」扣分 |
| concept_wow | 想法清楚；前 0.5 秒有钩子；有一个明确的高潮；结尾画面立得住 |
| motion_craft | 缓动、间距、重叠、预备与跟随、弧线、转场、运动模糊；没有死帧和抖动 |
| design_typography | 构图、层级、网格、字体排印（含中文）、配色、留白 |
| finish_texture | 光、纹理、颗粒、辉光和细节符合风格；没有色带、锯齿、瑕疵 |
| sound_sync | 音乐性、氛围贴合、声音设计、与画面配合、混音与母带（无声片可跳过） |
| technical | 规格符合、字体加载正常、没有故障、裁切、爆音 |

分档：5 = 合格学生作业；6 = 不错的模板水平；7 = 扎实的专业水平；8 = 高端代理商；9 = 奖项入围；10 = 世界最好。
第一版大多在 5–7 之间，不要虚高。

## 用的时候注意

- 评审要真的看图：联系表（每 0.5 秒一帧）、最快动作和 hero moment 的逐帧条、5–8 个关键时间点的原尺寸帧。原尺寸下看细节：边缘、字体排印、锯齿、色带、纹理、裁切。
- 评的是成片，不是代码。把成片路径、用户需求和声明的规格给评委；如果附了参考风格提示词，明确告知它只是参考起点而非逐条核对表。
- 改之前先存一份当前版本，评审点名的优点不要改回去。
- 评审的缺陷清单要逐条认领或用证据反驳；不要把评审未复核的描述当事实。

