# three.js 做 3D 镜头：依赖、确定性、截帧、判据

来源：2026-12-08 的两次实测。
- 第一次：1920×1080 / 30 fps / 6.000 s / 180 帧的探索片，用本 skill 自带的 `scripts/harness/render.mjs` 渲染，three 0.187.0。
- 第二次：两个 3 秒对照实验（同一祈年殿式模型、1920×1080 / 30 fps / 90 帧），一次只改「相机」，一次只改「画法」，量画面差多少。

下面只写方法、参数与判据，不写那两支片子的内容。

## 一、两条 3D 路线：WebGL/Three.js 与 Blender 离线渲染

任何风格（不只是 `style-04-3d-render`）只要引入 3D 能明显拉高表现力，都可以用 3D——例如产品片的真三维机身、平面/HUD 风格的真空间穿行或破屏。按题材自由选路线：

- **路线 A · 浏览器 Three.js / WebGL2 / WebGPU（走 `render_stills` / `render_range`）**：适合可编程几何、粒子/实例化阵列、PBR 材质 + 环境光照、后处理（Bloom / SSAO / DOF）、glTF 模型、2D/3D 混合与屏幕 UI 贴图。
- **路线 B · Blender CLI / MCP 离线渲染（Cycles / EEVEE）**：适合需要真光线追踪、真次表面散射（SSS）、体积雾/焦散、复杂刚体/布料/流体模拟或高精度影视建模的场景。用 Blender 渲出 PNG 序列 → ffmpeg 合成 H.264 MP4（混入同一张 cue 表的音轨）→ **照常走本 MCP 的 `verify_film` / `cue_validate` / `measure_audio` 做硬约束验收**。

**平面 / 剪影 / 水墨风格想加立体感也可以用 Three.js**：第二次实测（第五节）把 Canvas 2D 剪影换成 Three.js 渲染器 + 灯光 + 阴影后，台基出现台阶厚度与落影、殿身与宝顶出现明暗渐变；若属于限定色板，再按第六节保色。

## 二、依赖：片子项目可以自由用 npm / addons / 物理库，不必限制在两个文件

**先分清两件事**：
- **本插件包自身**（`~/.minimax/plugins/code-to-video/`）不带 `node_modules`，这是插件打包规范；
- **你做片子的工作目录**完全可以按正常前端/3D 工程来：**可以自由用 `npm`、Vite/esbuild 打包、`three/addons`（`EffectComposer` / `UnrealBloomPass` / `RoomEnvironment` / `GLTFLoader` / `DRACOLoader` / `RGBELoader` / `BokehPass` / `GTAOPass`）、`postprocessing`、`troika-three-text`、Rapier / Cannon 物理引擎等**。

如果只想轻量零构建、直接起静态页，也可以把 `three.module.js` + `three.core.js`（以及需要的 `addons/`）放到项目自己的 `vendor/` 目录并用 `importmap` 映射：

```html
<script type="importmap">
{
  "imports": {
    "three": "/vendor/three/three.module.js",
    "three/addons/": "/vendor/three/addons/"
  }
}
</script>
```

- **three 0.187+**：`PCFSoftShadowMap` 已废弃，直接写 `THREE.PCFShadowMap`。
- 多线程 WASM 库（如 Draco / Rapier 线程版需要 `SharedArrayBuffer`）在调用 `render_stills` / `render_range` 时传 `coop: true` 即可开启 COOP/COEP 响应头。

## 三、确定性、GPU 容差与物理仿真

- **优先纯时间函数**：相机、灯光、常规变换尽量由 `t` 直接算出；不用实时 `requestAnimationFrame`、不用 `Math.random`（改用带种子的 PRNG）；glTF 动画用 `mixer.setTime(t)`；每帧显式 `renderer.render(scene, camera)`（或 `composer.render()`）。
- **预热**：先 `await window.renderAt(0)` 让着色器编译、环境贴图生成与纹理上传完成，再置 `window.__ready = true`。
- **GPU ±1 灰阶容差**：复杂 WebGL2 / MSAA / 后处理在 GPU 回读时偶尔会有 1/255 舍入抖动。`verify_film` 的确定性检查默认允许单通道最大差 ≤ 1（同时在报告里列出差异像素数，传 `determinismMaxDiff: 0` 才要求逐字节完全相同），不会误杀高质量 GPU 3D 场景。
- **真实物理模拟（刚体 / 布料 / 流体 / 柔体）**：不要为了满足多进程跳帧就放弃物理效果——要么在 `__ready` 前离线步进预烘焙全帧轨迹表（`renderAt(t)` 查表插值，可并行多进程渲染），要么用 `render_range` 的 `workers: 1` 单进程严格顺序步进（或直接走 Blender 离线烘焙与渲染）。

## 四、页面、渲染器与超采样 / 10-bit 选项

页面契约与 2D 相同：`window.DEMO` / `window.renderAt(t)` / `window.__ready`。

**默认 PBR / 电影感 3D 起步**（不要把下面第六节的「平面剪影保色」当默认 3D 写法）：

```js
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(window.devicePixelRatio || 1); // 配合 render_range 的 supersample=2 做真 2× 超采样抗锯齿
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// 建议配 PMREMGenerator + RoomEnvironment（零外部资产）或 CC0 HDRI 作 scene.environment，金属/玻璃/软胶才会有真实高光与层次
```

只有在「平面 / 限定色板风格要严格保住 RGB 色值」时，才退回 `THREE.NoToneMapping`（见第六节）。

渲染建议（直接调 MCP 的 `render_stills` / `render_range`）：
- 细线条/文字/高对比 3D 边缘容易闪烁：`render_range` 传 `supersample: 2`（浏览器按 2× 渲染，ffmpeg 用 lanczos 缩回目标分辨率，抗锯齿明显提升）。
- 暗部大面积柔和灯光或浅景深散景出 8-bit 色带：可传 `bitDepth: 10` 输出 `yuv420p10le`（验收时 `expect.pixFmt` 传 `yuv420p10le`；常规网页/社交分发保持默认 8-bit 兼容性最好）。
- 3D 场景里贴 `<video>` 纹理：静态服已支持 HTTP Range，按需 seek 后再渲染。

## 五、平面 / 剪影风格加立体感：收益按部位分（实测）

同一模型、同一机位、同一块像素：按 Canvas 2D 剪影版的轮廓取各部位足迹，再在 three.js 版同一位置量亮度。灰度 L = 0.299R + 0.587G + 0.114B。

| 部位 | 基色 | Canvas 2D 剪影 | three.js 渲染器 | 结论 |
|---|---|---|---|---|
| 屋顶 | #1B1A18 近黑 | L 24.4，标准差 0.02（纯平） | L 15.5，标准差 2.07，跨度 6 级 | **明暗收益≈0** |
| 殿身 | #D1342B 朱红 | L 96.6，跨度 2.6 级 | L 48.7，跨度 29.6 级，7 档 | 有明暗，红通道掉到 54% |
| 金（宝顶 + 金线） | #C8A23A | L 161.0，标准差 0.54 | L 92.6，跨度 112.6 级，19 档 | 有明暗，亮度掉到 58% |
| 台基 | #DCD5C4 石 | 三档平涂 ≈66 / 93 / 142 | 受光 205–229 + 落影 100–139 | **收益最大**：台阶厚度 + 落影 |

怎么读这张表：

- **收益集中在「有厚度、有落影」的部位。** 台基最典型：剪影画法只能把它画成几层同心平涂色阶（实测最内层墨色叠加到 L≈66），读起来是「靶子」不是「台阶」；渲染器给出台阶厚度和落影。
- **近黑基色上明暗加不出来。** 屋顶是画面里最大的体量，渲染器只把黑从 24 压到 15.5，亮度跨度 6 级，肉眼仍是一块平黑。要明暗就把基色改成深灰留出空间，或用线描给瓦面纹理。
- **浅色受光面会与底色同色。** 实测 three.js 版台基有 70.5% 的面积与纸面的像素差 ≤ 8——不是没画出来，是画得跟纸一样亮；台基靠背光面和落影读出来。压低光强或把基色调深。
- **灯光会压暗基色。** 朱红红通道 205 → 110（54%），金亮度 161 → 92.6（58%）。风格要按色值验收限定色板时必须配保色配方。

## 六、特例：平面 / 限定色板风格保色配方（第二次实测）

1. **几何**：真实几何（本次用 `LatheGeometry` 回转体），材质 `MeshLambertMaterial`；要 PBR 质感再换 `MeshStandardMaterial`。
2. **光**：`HemisphereLight`（天空白 / 地面暖灰，强度 0.75）+ 一盏 `DirectionalLight`（强度 1.35，`castShadow = true`，`shadow.mapSize` 4096，`shadow.camera` 要覆盖整个场景）。
3. **地面**：`new THREE.Mesh(plane, new THREE.ShadowMaterial({ color: 墨色, opacity: 0.34 }))`——只在落影处出墨色。**用普通材质铺地面会出一条地平线硬边**（地面与背景纸色不一致），本次踩到并改掉。
4. **渲染器**：`toneMapping = NoToneMapping`、`outputColorSpace = SRGBColorSpace`、`shadowMap.enabled = true`。
5. **后期**：WebGL 画布 `drawImage` 到 2D 画布 → `globalCompositeOperation = 'multiply'` 叠一层纸纹 → 再叠同一套描边（墨线 / 金线）。这样 2D 画法和 3D 画法**只差「填色与明暗」这一个变量**，可以直接做同帧对照。
6. **保色**（本次未实测）：提亮材质基色，或加 `emissive`。写进片子前先出静帧量色值，别只看观感。

## 七、3D 相机：什么运动真的有用（实测）

同一模型、同一画法、3 秒 90 帧，只改相机。静止判据：相邻两帧 1920×1080 灰度平均差 < 0.25。

| 相机 | 低于阈值的帧间对 | 首尾帧平均差（满量程 255） | 主体占画幅 起→止 |
|---|---|---|---|
| 固定 | 89/89 | 0.005 | 40.93% → 40.93% |
| 环绕 20° | 89/89 | 0.157 | 40.93% → 40.93% |
| 仰角 10°→26° | 36/89 | 11.638 | 40.93% → 43.74% |
| 推近 150→105 | 20/89 | 36.551 | 25.56% → 46.90% |

- **环绕对回转体无效。** 坛 / 殿 / 檐 / 宝顶全是圆环，绕竖轴转 20° 轮廓不变；实测同一帧与固定机位相比只有 0.43% 的像素差超过 16，整段 3 秒 89 个帧间对全部低于阈值。回转体题材不要把环绕当成「镜头运动」。
- **抬仰角和推近有效，但缓动尾巴会留静止段**（实测抬仰角结尾 20 个帧间对、推近开头 10 个低于阈值）。
- **取景必须跟着相机重算。** 实测推近把主体占画幅从 25.56% 拉到 46.90%，同时把台基底沿推出画框。
- 判据：换相机运动后重渲并量帧间差；低于阈值就换运动，不要靠调阈值过关。取景是否被裁见 `verification.md` 第三节。
- 口径提醒：本次按 1920×1080 全分辨率量，`verification.md` 的口径是 480×270。跨版本比较必须统一口径，两者不能混着比。

## 八、截帧：`preserveDrawingBuffer` 不是这条路径的必需项

- 旧说法是「WebGL 画布要 `preserveDrawingBuffer: true`，否则截到空画布」。
- **负对照实测**：改成 `false` 后重渲同一时刻，PNG 的大小与画面完全一致。原因是 `page.screenshot` 截的是浏览器合成器输出，不是画布缓冲。
- 建议仍然保留 `true`：成本极低，且兼容别的截帧路径（例如直接读画布像素）。**换截帧方式时要重新验一次。**

## 九、3D 特有的坑与判据

| 现象 | 根因 | 修法 | 是否踩到 |
|---|---|---|---|
| 物体下半截埋进地面 | 物体默认在原点，尺寸大于离地高度 | 按包围半径抬高；静帧阶段就要看 | **踩到了**（看静帧第一眼发现） |
| 阴影被裁掉一半 | `light.shadow.camera` 的 left/right/top/bottom 没覆盖场景 | 扩大阴影相机范围 | 预防性（第一次按 ±6 设置，未触发） |
| 相机飞出布景或穿进物体 | 相机轨迹没约束 | 对应 2D 的「缩放恒 ≥ 1」：3D 里是相机不出场景、不穿模 | 预防性 |
| 闪烁 / 条纹 | z-fighting、共面几何 | 拉开间距或调 `near` / `far` | 预防性 |
| 锯齿 | 没开抗锯齿或像素比不对 | `antialias: true`、`setPixelRatio(1)` | 预防性 |
| 环绕回转体等于没动 | 坛 / 殿 / 檐全是圆环，绕竖轴转轮廓不变 | 回转体题材改用抬仰角 / 推近，或换非回转体题材 | **踩到了**（89/89 帧间对低于阈值） |
| 主体被画框裁掉 | 相机动了但取景没重算 | 换相机运动后重渲静帧，量最外 4 行 / 列里的主体像素 | **踩到了**（台基底沿出画） |
| 近黑基色上明暗加不出来 | Lambert 着色乘在近黑基色上，亮度跨度只剩 6 级 | 屋顶改成深灰，或用线描给瓦面纹理 | **踩到了** |
| 浅色受光面与底色同色 | 受光后亮度落在底色附近，色块「消失」 | 压低光强或把基色调深；浅色部位靠背光面与落影读出来 | **踩到了**（70.5% 台基面积与纸面像素差 ≤ 8） |
| 地面出现地平线硬边 | 地面材质与背景纸色不一致 | 地面用 `ShadowMaterial`，只在落影处出墨色 | **踩到了**（已修） |

## 十、速度参考

第一次实测（本机）：180 帧、`--mb 4`（每帧 4 个子采样）、4 进程，**29.7 秒（0.16 秒/帧）**，含编码共 45.6 秒。
同一台机器上 Canvas 2D 的 30 秒片约 150 秒——3D 在这个场景规模下并不更慢。**场景复杂度上去后要重新量。**

第二次实测（本机）：90 帧、4 进程、无运动模糊、`--crf 18`，五支各 **8.7–10.3 秒**（含编码）；three.js 渲染器那支最慢（10.3 秒），Canvas 2D 剪影那支 8.7–9.5 秒。

噪音：4 workers 时会打 `MaxListenersExceededWarning`（101 > 100），无害。

## 十一、运动模糊

用 ffmpeg `tmix`（`--mb 4 --shutter 0.5`）即可，3D 场景不需要页面内子采样。
只有需要跨硬切隔离时才要页面内子采样（子采样时间钳在段落起点）。

## 十二、没验证的

- addons（AO / bloom / 后处理）
- glTF 加载与动画
- 多进程下的 WebGL 上下文数量上限
- 音频（与 2D 相同，按 `sound.md` 走）
- Windows
- **保色配方**（提亮材质基色 / 加 `emissive`）：第二次实验没有实测
- **`ACESFilmicToneMapping` 与 `NoToneMapping` 的对照**：第二次实验只用了后者
- **纸纹 multiply 后期在非纸纹风格上的效果**
