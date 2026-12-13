# 通用视频制作标准（所有风格共用）

这份流程适用于自由创作、混合技法和 18 种可选风格。用 `get_reference({name})` 查询当前问题即可。案例独立保存，不随流程加载。

---
## Inputs to collect

- **创作方向**　从主题与受众形成初步想法。可以不选风格。点名风格时查 `list_styles`，需要起点再取原理。
- **规格**：宽高、fps、时长、响度目标按片子题材与发布平台定（常用参考：1920×1080 或 1080×1920，24/30/60 fps，−14 LUFS ±1、真峰值 ≤ −1 dBTP；不要机械默认 10 秒）。
- **内容**　按题材选择片名、节拍、色彩、字体和声音方向。需要品牌时优先用获授权的名称，也可虚构。
- **表现手段与维度**：不要把自己锁在纯 2D——按题材自由组合 SVG / Canvas / WebGL / Three.js（含 addons、后处理、glTF、物理库，项目内可自由用 npm/Vite）或 Blender 离线渲染 PNG 序列。有硬切和重节奏时用 `cues.json` 统一对齐画面与声音（`get_reference('cue-sheet')`）。
- **素材许可**：有没有非 CC0 的素材（客户 / 用户自己的原画、AI 生成图）。有就按 `get_reference('licensing')` 单独写素材段并开 `CREDITS.md` 台账。
- **这份提示词发给谁**：写代码的 AI——它按提示词写网页、逐帧渲染（这是本 skill 的做法）。如果是发给生成视频模型（可灵、即梦、Vidu 之类），本 skill 不适用，别用。
- **交付范围**　按用户要求提供提示词、源文件或成片。页面渲染依赖 Node 22.12+、Chrome、FFmpeg 和 ffprobe。随包配乐工具另需 Python 3.11+ 与音频库。只为会实质改变交付的缺失信息提问。

## Procedure

1. **决定如何表达。** 先确定本片要传递什么，再按需取知识。
   - 已有风格用 `get_style({slug,section:"principles"})` 看视觉原理，具体实现用 `techniques`。只在需要案例时取 `examples`。旧接口省略 section 会加载含案例的 `full`。
   - 叙事、机位、运动、光线、美术与剪辑分别查 `storytelling`、`cinematography`、`camera-motion`、`lighting`、`art-direction`、`editing-rhythm`。
   - 3D 按问题查 `3d-modeling`、`3d-materials`、`3d-surface-detail`、`3d-studio-lighting`、`3d-physics`、`3d-rendering`。需要给别人写提示词时可参考 `prompt-template`。

2. **写下核心想法。** 结构可以是一个连续动作、循环、段落或其他形式。需要同步的事件写入同一张 `cues.json`，硬切用整数帧编号。音乐与剪辑可按意图同步或错开。

3. **关键帧静帧先行。**
   - 用 `render_stills` 看重要画面的原尺寸细节。用 `review_frames` 的 `contact_sheet` 查看镜头关系，打开生成的图片，核对构图、留白、字形与可读性。

4. **动效与迭代（按片子复杂度选轻重，不必套满流程）。**
   - 需要检查动作时，可先用 `render_preview` 导出指定区间，传绝对路径、起止秒数与可选的预览尺寸、帧率和整片音轨。再用 `motion_strip` 逐帧定位。`shot_analysis` 的跳变与静止只提示复看。发现具体问题时保留原版，改后用 `compare_versions` 对照同一时刻再决定取舍。
   - 复杂多镜 / 重镜头运动 / 多层叠加片：再按 `get_reference('layering')` 分层推进（结构 → 镜头运动 → 冲击与纵深 → 细节），避免一次堆满难以排查。限定色板的风格按需看 `get_reference('palette')`；3D 镜头看 `get_reference('three-js-3d')`。

5. **声音。** 需要声音时，按问题取 `music-composition`、`foley-design`、`spatial-audio`、`mixing`。随包工具见 `sound`，合成方法见 `music-sfx`。软起音按测得的起音对齐，留出编码余量，用 `measure_audio({path,detailed:true})` 复测成片。

6. **成片与实测。** 页面用 `render_range` 渲染，外部离线渲染可用自己的成片路径。用 `verify_film` 和适用时的 `cue_validate` 核对交付规格，查看 `unchecked` 与 `needsHuman`，按 `verification` 补查字体等项目。

7. **自查短板，需要时独立评审一轮。**
   - 先自己复盘成片整体质量（概念清晰度、视觉统一、运动质感、排版设计、声画配合、技术硬规格），先修最拉胯的短板——以「片子本身是否更好」为准，不按风格清单凑数。
   - 需要再拔高一轮时，另开一个会话（或只读的 verifier 子代理）按 `get_reference('jury')` 当评委：给它成片、用户需求和声明规格，**不要预列自己已知的缺陷清单**；让它自己抽帧、自己实测，并写明「无法判断的部分」。
   - 拿到结论后**自己抽查关键项再转述**：数值结论可复现、观感判断需人眼、推测就标成推测。评审点名的优点不要改回去；改之前保留一份当前版本。

8. **写诚实的自评。** 最强的是什么、最弱的是什么、有更多时间会做什么；再单列一节「没验证的」（见下一节）。

## 能力局限（必须写进结论）

做这类片子时，模型只能看**静帧、连续帧条、帧间变化量和色板统计**，不能连续播放，也不能听。所以：

- 「丝滑」「惊艳」「冲击感」只能从路径数值、静帧和变化量推出来，没有任何人眼观感；
- 音色、底噪和爆音的听感需要试听。声道峰值和单声道相消可先测量。
- 快速明暗变化只提示复核，不能据此保证光敏安全。

这些必须如实写进报告的「没验证的」一节，不能含糊。清单口径见 `get_reference('verification')` 第五节。

## Output contract（按交付深度按需产出，不强凑多余文件）

- **出成片时**　按委托交付成片和约定的源文件，附上实测规格与没验证的部分。使用 `verify_film` 时注明它适用的编码和实际核对的目标。
- **按需附带**：用了外部素材/字体/HDRI 时写 `CREDITS.md`；用了硬切/重节奏对齐时留 `cues.json`；有配乐代码时留 `audio.py`；用户要提示词或复盘时附提示词与短报告（概念、节拍、关键视觉/技法取舍、最弱点）。

## Failure handling

- 本机缺 Chrome / ffmpeg / Node → 交付到「提示词 + 网页源码」这一步，并在报告里写清缺什么。不要假装渲染过。
- 缺字体 → 页面会退回系统字体，字形和预期不同。报告里写明实际用的字体，别把回退字体当成片效果。
- 保持帧的颗粒被编码器抹平 → 给保持段加 1–2 帧可控位移；仍抹平就如实写进报告，不要靠换判据掩盖。
- 成片真峰值超上限 → 母带压到 −2.0 dBTP 再编码往返复测（`get_reference('sound')` 第九节）。
- 切点显示证据不足时，检查前后连续帧、帧率与事件类型。不要降低判据来改变结果。
- 同一份提示词每次做出来的片子都不一样 → 不要承诺复现原片；一次运行通常达不到原片的完成度。
- 有明确短板时，按影响优先处理。保留原始失败证据和改后复测结果。
- 用户只要提示词 → 停在第 1 步，不要顺手开始写代码。
- 工具不可用时，可从插件根目录调用 `lib/cdp-render.js` 的 Node 接口。写明实际执行路径与未完成项。

## Windows (win32) platform notes

页面渲染依赖 Node、Chrome、FFmpeg 和 ffprobe。Windows 可用 `MG_CHROME` 指向 `chrome.exe`。使用 Python 配乐时按本机情况选择 `python3` 或 `python`。其他命令见 `render-pipeline`。

## 许可与出处

- 方法、15 份提示词、渲染器与配乐工具包取自 mg-styles-15，按 MIT 许可使用（Copyright (c) 2026 Vincentwei1021）；许可全文随附在 `LICENSE-mg-styles-15`。基于它做出的片子，请在报告或 CREDITS 里附上原仓库链接。
- 2026-12 新增的内容（cue 表纪律、分层加码、色板纪律、实测判据、坑清单、许可台账、机能风 OP 风格参数）蒸馏自用户本人的一次制作，不含第三方素材，可自由使用。
- 2026-12-08 改动：`get_style('style-04-3d-render')`（上游 MIT 提示词）的技术路线由 Blender 改为 three.js，技法条目按 three.js 的实际能力改写并标注了未实测项；新增 `get_reference('three-js-3d')`（来源是一次实测）；`get_reference('render-pipeline')` 里关于 WebGL `preserveDrawingBuffer` 的说法按负对照结果修正。
- 2026-12-08 第三轮改动：新增 `get_style('style-23-product-film')`（产品宣传片 / 发布片风格）。四段按 `get_reference('prompt-template')` 写，含一段先问客户有没有截图或录屏的 `Assets`；`get_reference('styles')` 登记为第 17 种。**这份提示词还没有实跑过**，Signature features 里的参数是设计值，第一次实跑后要按实测回改。
- 2026-12-09 改动：新增第 18 种风格 `get_style('style-24-screen-lens')`（屏幕镜头特写）。它是**两层渲染**：flat 层画被拍的屏幕，WebGL 着色器当镜头，相机层叠加画在镜头之后。随附 `skills/style-24-screen-lens/lens.glsl` 与 `lens.template.html`，模板页已实跑（整段 60 帧三轮 sha256 完全一致，含双进程并行）。技法与参数参考 mrsarac/ff-tracking（MIT），着色器为独立实现。**提示词本身还没有实跑过。** 另：验证中发现 GPU 画布的 flat 层快照回读偶尔差 1 个灰阶、会让同一帧渲两次不逐字节一致，修法是 `willReadFrequently: true` 强制 CPU 画布，已写进该风格的 Rules。
- 2026-12-08 第二轮改动（来源：两个 3 秒对照实验，同一祈年殿式模型、1920×1080 / 30 fps / 90 帧，一次只改相机、一次只改画法）：`get_reference('three-js-3d')` 推翻「平面风格用 Canvas 2D 就够、不必上 three.js」这条旧说法，改为按部位给出收益与代价、写出平面风格 + three.js 渲染器的配方、补 3D 相机判据（环绕对回转体无效、抬仰角与推近有效、取景要跟着重算）；`get_reference('palette')` 补两条灯光导致的基色变暗 / 受光面与底色同色；`get_reference('verification')` 补「无效相机运动」与「主体被画框裁掉」两项必查；`get_reference('styles')` 补一句平面风格可用 three.js 渲染器加立体感。保色配方与 ACES 对照未实测，已在文件里标注。
