# 声音：代码合成、锁 cue 表、QC

来源：mg-styles-15 的 `lib/audio/README.md`（mgaudio 工具包）与 `README.zh-CN.md`（MIT，Copyright (c) 2026 Vincentwei1021）。工具包已随本 skill 分发在 `scripts/audio/`。

配乐和音效都用代码合成（numpy / scipy），不用采样库拼接的现成曲子。本 skill 自带工具包 `scripts/audio`（mgaudio：48 kHz float 立体声、
numpy + numba、CC0 VCSL 乐器采样），10 秒整片混音 3–8 秒算完。

## 一、五个概念（读完能省掉 90% 的错）

1. **声音 = 缓冲 + sync 点。** `track.add(s, at=t)` / `m.sfx(s, at=t)` 是把 **sync 点**放到 t：
   - 一次性音效和冲击：sync 在瞬态上；
   - whoosh：sync 在掠过中线的峰值；
   - riser / reverse cymbal / charge / swell / lock_on：sync 在**结尾**（也就是那一击）；
   - `transition(...)` / `text_hit(...)`：sync 在那一击。
   所以传**画面事件的时间**，不要自己预先算偏移。
2. **响度按构造。** 每个 `sfx.*` 返回的都已归一化（≈ −18 dB 短时 K-RMS，峰值 ≤ −1 dBFS）：`gain=0` 时所有音效在同一个感知响度上，
   比音乐底高约 2 dB。`gain` 只用来表达意图（−6 = 轻微，+2 = 主角一击）。乐器和鼓**没有**归一化——放在带 `level=`（该轨 LUFS 目标）
   的轨上，或调用 `.loud(-18)` 当音效用。
3. **混音分两组。** `music`（recipes 生成的曲子，归一到 `music_level` = −20 LUFS）和 `sfx`（所有用 `m.sfx` 加的）。
   音乐在每个 SFX 的 sync 点附近自动压低 `sfx_duck` = 3 dB。母带链：HPF 28 Hz、120 Hz 以下收 mono、glue comp、
   20 kHz 线性相位低通、真峰值限幅（4 倍检测，再按理想读数复核，不够就降低上限重跑）、响度归一、4 ms 淡入 / 250 ms 淡出。
4. **立体声要 mono 兼容。** 手机（抖音/B站 的主要播放端）常常是单声道。乐器和音效用 M/S 加宽（`L = y + s, R = y − s`），
   **不要**在单声道里加延迟副本（Haas）。用 `analyze()['stereo_corr']` 检查：> 0.3 健康，< 0 报警。
5. **曲式。** 每个 recipe 都有 `m.form`：速度网格锚定成**第 0 小节正好落在 drop 上**；段落是
   `intro [0,build) → build → drop [drop,outro) → outro [outro,10]`；和弦进行从 drop 开始（intro 弹的是结尾那一句的 turnaround）。
   `m.form.chord_at(t)` 给出任意时刻的配音和弦——用它让有音高的音效（ding、shimmer_hit、magic、sparkle）保持在调内。

## 二、流程

1. 按风格选一个 recipe（见下表），传 `drop`（高潮时刻）、`outro`（结尾画面/落版时刻）、`bpm`/`key`。
2. 用 `m.sfx(...)` 在 cue 表的时刻上加音效。
3. `m.export('out/audio.wav', spectrogram=...)` 导出。
4. 读那张频谱图 PNG，检查 `warnings`。

`bpm=None` 时用 recipe 默认值；如果给了 `hits`（≥ 2 个时刻），会在 recipe 的速度范围里挑 8 分音符网格最贴合的那一个（`m.form.fit_err` 是最大误差）。

## 三、recipe 表（风格 → 曲子类型）

| recipe | 适用风格 | 默认 bpm（范围）· 调 · 进行 |
|---|---|---|
| `synthwave` | 复古 80s Synthwave | 100 (84–118) · A minor · i VI III VII |
| `darksynth` | HUD/FUI、赛博 | 110 (96–124) · D phrygian · i bII i bVII |
| `vaporwave` | vaporwave | 72 (60–90) · F · IVmaj7 iii7 ii9 Imaj7 |
| `chiptune` | 像素风 | 150 (120–170) · C · I V vi IV |
| `techno` | 包豪斯 / 几何构成 | 124 (118–132) · A minor · i9 i9 iv9 i9 |
| `acid` | acid graphics | 130 (124–140) · A minor · i i bVI bVII |
| `pop` | 扁平矢量、3D 渲染 | 122 (110–130) · C · I V vi IV |
| `future_bass` | 液态流动、形变 | 150 (130–165) · D · IVmaj7 V iii7 vi9 |
| `trap` | 图文快闪 | 140 (130–160) · E minor · i VI iv V |
| `glitch_hop` | 故障风 | 105 (95–115) · E minor · i VI iv v |
| `lofi` | 颗粒、逐帧手绘、拼贴 | 84 (70–96) · F · ii9 V13 Imaj9 vi9 |
| `ambient` | 弥散渐变/玻璃拟态、3D、线条动画 | 78/100/72 · E · Imaj9 vi9 IVmaj9 V6/9 |
| `guofeng` | 国潮新中式 | 92/84 (76–110) · D 宫 · I vi IV V |
| `variety` | 综艺花字、贴纸手帐 | 128/112 · F · I vi ii V |
| `explainer` | 回形针科普、等轴 2.5D | 112 (100–124) · D · Imaj7 V vi7 IVmaj7 |

和弦可以写罗马数字（`'i VI III VII'`，`bVII` 相对平行大调）或符号（`'Am F C G'`）。

## 四、音效家族（都返回已归一化的 Sound；`seed=` 换变体，`level=` 覆盖响度）

| 家族 | 函数 |
|---|---|
| 运动 | `whoosh(dur, kind='swoosh'\|air\|swish\|heavy\|sci\|cloth\|fire\|soft, direction, peak, doppler)` · `swish` · `transition(dur, 'whoosh_hit'\|'riser_hit'\|'reverse_hit'\|'swish_pop')` |
| 张力 / 冲击 | `riser(dur, kind)` · `downlifter` · `impact(kind='cinematic'\|punch\|soft\|metal\|glitch\|thud\|trailer, size)` · `boom` · `sub_drop` · `reverse_cymbal` · `swell` · `charge` |
| UI | `pop('mouth'\|bubble\|soft\|cork, pitch)` · `blip(note, kind, glide)` · `click` · `tick` · `toggle` · `ding` · `ui('confirm'\|error\|notify\|hover\|swipe\|open\|close\|delete')` |
| 液体 | `bubble` · `bubbles` · `drip` · `gloop` · `splash` · `squelch` · `morph` · `stretch` |
| 纸 / 桌面 | `paper('rustle'\|flip\|crumple\|slide, dur)` · `tape_rip` · `sticker_slap` · `sticker_peel` · `stamp('seal'\|rubber\|wood')` 印章 · `pen('pen'\|pencil\|marker\|chalk, dur, strokes)` · `shutter` · `typewriter` · `typing` · `scissors` |
| 故障 | `glitch(dur, 'digital'\|data\|error\|crunch\|stutter)` · `stutter` · `bitcrush_burst` · `digital_noise` · `data_chirp` |
| 复古媒体 | `vhs_noise` · `head_switch` · `vinyl` · `static` · `crt_on` / `crt_off` · `crt_whine` · `tape_stop` · `power_down` · `record_scratch` |
| 科幻 / HUD | `laser` · `hud_beep` · `hud_scan` · `lock_on`（sync = 锁定） · `hud_data` · `hud_open` · `hud_alert` · `hud_ping` |
| 魔法 | `sparkle(dur, density, key, mode)` · `shimmer_hit(note)` · `magic(dur, key, up)` · `chime(notes)` |
| 8-bit | `coin` · `jump` · `powerup` · `oneup` · `explosion_8bit` |
| 卡通 / 综艺 | `boing` · `sproing` · `duang` · `slide_whistle` · `squeak` · `zip_` · `cork_pop` · `rimshot_joke` · `heartbeat` |
| 文字 | `text_hit('slam'\|flash\|pop\|glitch')` |

乐器和鼓（`synth` / `fm` / `pluck` / `wind` / `chip` / `drums` / `samples`）没有归一化，用法见 `scripts/audio/README.md`。

## 五、对齐

```python
from mgaudio import sync
hits = [0.50, 1.00, 1.50, 2.25, 4.00, 5.25]          # 画面事件（秒），来自 cues.json
m = recipes.pop(hits=hits, drop=4.00)                # bpm=None + hits → 网格最贴合的速度
for row in sync.grid_report(hits, m.grid, 16): print(row)
sync.place(m, hits[:4], lambda i: sfx.pop('mouth', pitch=1 + 0.06 * i), gain=-2, early_frames=1, fps=30,
           pan=[-0.5, -0.2, 0.2, 0.5])               # 提前 1 帧：瞬态读起来正好落在那一帧上
print(mg.hit_alignment('out/audio.wav', hits))       # 每个 hit 的 onset（±5 ms）
```

- `sync.fit_bpm(hits, lo, hi, div=2)` → `(bpm, anchor, max_err)`，自己挑速度时用。
- `sync.load_cues(path)` 直接读 `cues.json`。
- 提前 1 帧（`early_frames=1`）是为了让瞬态**读在**那一帧上，不是提前。

## 六、QC

`mg.analyze(path)` 返回：`duration, samples, lufs, true_peak`（理想带限 8 倍读数，最严格）、`sample_peak, crest_db, dc, clipped,
nonfinite, bands`（各频段能量占比）、`stereo_corr, longest_gap, onsets`（±5 ms）、`warnings`。

好的母带：sub 5–35 %、bass 30–65 %、presence 1–5 %、brilliance 0.5–6 %。
会报警的情况：时长不是 10.000 s、LUFS 偏差 > 0.6、真峰值 > −1、有直流、削波、sub > 45 %、presence > 7 %（刺耳）、
发闷、单薄、相位问题、静音段 > 0.6 s。

```bash
PYTHONPATH=<packageRoot>/skills/code-to-video/scripts/audio python3 -m mgaudio out/audio.wav --png out/spec.png --hits 1.2,4.8
```

目标：48 kHz、24-bit WAV、正好 10.000 s、−14 LUFS、真峰值 ≤ −1 dBTP（严格理想读数上 ≤ −1.1 dBTP）。

## 七、声音设计的经验法则

- **主角一击要叠层**：drop 上放 `impact(...)`（要体量再叠 `boom()`），前面用 `riser` / `reverse_cymbal`（sync = 那一击）或 `transition('riser_hit')` 引入。**同一帧上不要叠超过约 3 个音效。**
- whoosh 的 `dur` ≈ 画面上的运动时长；`direction` = 屏幕方向；`peak` = 它越过中线的时刻。
- 重复的 UI 音：每次换 `pitch` / `seed`，保持在调内（`blip(note=...)` 配 `m.form.chord_at(t)`），跟着物体走 pan。
- 铺底（`vinyl`、`vhs_noise`）从 t=0 开始，`gain` −6 到 0。
- 结尾交给 recipe（最后一个和弦自然衰减，母带淡出最后 250 ms）。所有声音都必须放在 ≥ 0 s。
- 第一次 import 会 JIT 编译（1–2 秒）；一个 recipe + 20 个音效导出 3–8 秒。不要在循环里反复重渲采样。

## 八、不用 mgaudio 时

方法本身不依赖这个工具包：sync 点约定、响度按构造（音效归一、音乐 −20 LUFS、音效处压 3 dB）、M/S 加宽保持 mono 兼容、
母带链和 QC 指标都可以用 numpy / scipy 自己实现。mgaudio 只是现成的实现。

## 九、母带余量：AAC 会抬峰值（实战补入）

- AAC 编码会把峰值抬高 0.2–0.7 dB，限幅越重抬得越多。母带 WAV 上卡 −1 dBTP，成片解码后很可能超。
- 做法：母带先压到 **−2.0 dBTP**，编码成片后**再解码量一次严格真峰值**；超限就整体压低、重编、重验。
- 这是交付前必须实测的一项，不是可选项（见 `verification.md`）。

## 十、软起音音效要提前（实战实测）

有些音效自身起音慢，放在切点那一帧上会比画面晚 40–90 ms。按各自实测起音时间提前：

| 音效 | 起音时间 |
|---|---|
| swish | 约 60 ms |
| hud_scan | 约 35 ms |
| impact | 约 8 ms |
| glitch | 约 0.8 ms |

量法：导出音效分轨，逐条量 onset，再和 cue 表的切点比；整体偏移用「成片音轨 vs 母带 WAV 互相关」量一次。

