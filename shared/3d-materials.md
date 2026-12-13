# PBR 材质：十类材料的光学成因与参数

从光源照到表面后形成的反射、透射和散射入手。先看轮廓与高光形状，再按问题调节材质参数。

**该打开这份文件**：金属 / 玻璃 / 塑料 / 皮革 / 布料 / 木 / 陶瓷 / 纸 / 橡胶这类可辨认材料的近景；画面"塑料感""玩具感"但说不出哪里不对；同一材质在 three.js 与 Blender 里对不上。
**不必打开**：纯色块图形、发光体、卡通渲染（那类风格用 Lambert / Toon / 自发光更直接，PBR 参数反而添乱）。

---
## 一、共同底座：先统一语言

### 1. 先拆开四类通道

- **baseColor**：介电材质是"体色"（吸收掉什么、剩下什么）；金属是"反射率"（F0）。同一个色值在两种材质里含义不同。
- **metalness** 是金属工作流的混合权重。裸金属通常取 1，介电表面取 0。像素内混有不同材料或表面有氧化和污渍时可出现中间值。
- **roughness** 控制微表面斜率的分布。调大后反射通常变宽，峰值降低。设到 1 仍可能有明显掠射反光，不能据此当成纯漫反射。
- **法线 / 凹凸**：只改光照方向，不改轮廓。改轮廓要靠位移或真几何（见 `3d-modeling.md`）。

### 2. F0 与 IOR：介电的反射率是算出来的

【公式】垂直入射的反射率（空气 n=1）：

```
F0 = ((n - 1) / (n + 1))^2
```

| IOR | F0 | 典型材料 |
|---|---|---|
| 1.33 | 0.020 | 水 |
| 1.46 | 0.035 | 石英玻璃 |
| 1.50 | 0.040 | 玻璃、多数塑料、皮革 |
| 1.49 | 0.039 | 亚克力的一个近似值 |
| 1.59 | 0.052 | 聚碳酸酯 |
| 1.60 | 0.053 | 陶瓷釉 |
| 2.42 | 0.172 | 钻石 |

金属的反射随波长变化。常规金属工作流用 RGB 表示正入射反射率，在纯金属端去掉漫反射项。下表是着色起点，合金和涂层会改变结果。

| 金属 | 线性 F0 | sRGB 近似 |
|---|---|---|
| 铝 | 0.913, 0.921, 0.925 | 0.961, 0.965, 0.967 |
| 不锈钢 / 铁 | 0.560, 0.570, 0.580 | 0.774, 0.780, 0.786 |
| 银 | 0.972, 0.960, 0.915 | 0.988, 0.982, 0.962 |
| 金 | 1.000, 0.766, 0.336 | 1.000, 0.889, 0.615 |
| 铜 | 0.955, 0.638, 0.538 | 0.980, 0.820, 0.760 |
| 铬 | 0.549, 0.556, 0.554 | 0.767, 0.772, 0.770 |
| 钛 | 0.542, 0.497, 0.449 | 0.762, 0.733, 0.701 |

用默认色彩管理时，Three.js 的 `color.setRGB(r,g,b)` 接受线性值，传 sRGB 数值需补第四个参数 `THREE.SRGBColorSpace`。`setHex` 和 CSS 颜色默认从 sRGB 转换。Blender 用脚本写入节点的颜色数值时按场景线性空间给值，贴图按文件实际编码标记。不要把同一份数值重复解码。

### 3. 粗糙度不是"模糊度"

- 在光源、视点和法线固定时，增加粗糙度一般让高光展宽，反射中的细节变得难以辨认。峰值也受光源大小、视角和曝光影响。
- three.js 在着色器里把 roughness 钳到 **≥0.045**，并叠加屏幕空间法线导数（几何粗糙度项）来压高光锯齿。Blender 没有这个钳位。同一个 roughness 0 在两边的表现不会一模一样——这是实现差异，不是参数错。
- 光滑件可先试 0.05–0.08，再用真实尺寸和运镜检查锯齿。如果参考物确实是镜面，应另查几何法线及采样是否正确。

### 4. 贴图色彩空间：最容易错、代价最大

- 普通 PNG/JPEG 基础色与自发光彩色贴图常用 sRGB。线性 EXR 等按实际编码指定。
- roughness、metalness、normal、AO、displacement：线性（three.js 里 `NoColorSpace`，也是默认值，不要动）。
- **通道约定（three.js 源码核对）**：`roughnessMap` 取 **G**，`metalnessMap` 取 **B**，`aoMap` 取 **R**。所以 ORM 打包图可以三处复用同一张贴图。
- **乘算关系**　Three.js 用 `roughness × roughnessMap.g`。标量 1 保留原图数值，0.6 将每个纹素的粗糙度缩到原来的六成，高光通常随之变窄。
- 把数据图当 sRGB 解码会改变中间值。原值 0.5 约变成 0.214，粗糙度可能偏低，切线法线的中性方向也会偏移。

### 5. 环境就是材质

裸金属的形体主要靠反射辨认。发黑时先检查环境、灯具和反光板是否在合适方向，再对照曝光、法线与基础色。直接灯也能在没有环境贴图时产生高光。

玻璃也一样：没有可折射 / 可反射的内容，玻璃看起来就是一块半透明塑料。

### 6. 四个"层"各自对应什么

| 层 | 物理对应 | three.js | Blender 4.x Principled |
|---|---|---|---|
| 清漆 / 釉 / 氧化层 | 覆盖在下面的光滑薄介电层 | `clearcoat`、`clearcoatRoughness` | Coat Weight、Coat Roughness、Coat IOR |
| 绒面 | 纤维的逆反射与边缘光 | `sheen`、`sheenColor`、`sheenRoughness` | Sheen Weight、Sheen Tint、Sheen Roughness |
| 透射 | 折射穿过本体 | `transmission`、`thickness`、`attenuationColor/Distance` | Transmission Weight（体积吸收另用 Volume 节点） |
| 次表面 | 光在表层下散射 | 无原生支持 | Subsurface Weight、Radius、Scale |

两套材质都有分层控制，但参数与积分方式有差异。按最终光照下的外观比对，尤其要关注多次折射、间接光和次表面散射。

---
## 二、十类材料

每类给：成因 → 参数 → 两引擎实现差异 → 避坑。参数是起点区间，不是标准答案；按产品实际表面处理取。

### 1. 拉丝铝

**光学与几何成因**　拉丝是有方向性的磨痕。跨越沟槽方向的微表面斜率分布通常更宽，高光因此可能沿垂直于纹路的方向拉长。阳极氧化铝可用金属基底加介电外层近似。实际膜厚、染色和封孔工艺按样品核对。

| 参数 | 起点 | 说明 |
|---|---|---|
| metalness | 1 | |
| roughness | 0.20–0.45 | 细拉丝偏 0.25，粗拉丝偏 0.4 |
| anisotropy | 0.3–0.8 | 拉丝强度，不是"模糊" |
| anisotropyRotation | 按高光延展方向调 | 先核对切线基，必要时转 90° 比较 |
| coat | 0.1–0.4 | 阳极氧化层；coatRoughness 0.1–0.25 |
| baseColor | 铝 F0 线性值 | 见第一节表 |

**Three.js**：`MeshPhysicalMaterial` + `anisotropy`。方向来自 UV 切空间——**没有 UV 的几何，各向异性方向不可控**，先展 UV 或保证有连续 UV。`anisotropyRotation` 单位是弧度。

**Blender 4.5**　`Anisotropic` 可先试 0.5–0.9。`Anisotropic Rotation` 的 1 对应整圈，转换成弧度乘 2π。两端的切线方向也要对齐，尤其检查 UV 岛和镜像接缝。

**避坑**：

- 只用横向条纹的 roughness 贴图：高光是圆的，出来是磨砂不是拉丝。各向异性才是拉丝的本体。
- anisotropyMap 必须是 `NoColorSpace`（RG 是方向、B 是强度）；设成 sRGB 方向会偏。
- 同一产品上两个零件的纹路方向不一致。真实产品通常统一，除非刻意做对比。
- baseColor 填纯白，铝变成"电镀白"。

### 2. 不锈钢

**成因**：金属，没有漫反射；读感全部来自"它反射了什么"。镜面、拉丝、喷砂三种处理只差 roughness 与微法线，不需要换材质模型。

| 参数 | 起点 |
|---|---|
| metalness | 1 |
| roughness | 镜面 0.05–0.12；拉丝 0.25–0.35（+anisotropy 0.3）；喷砂 0.45–0.6 |
| baseColor | 线性约 0.56, 0.57, 0.58（明显低于铝） |

**Three.js**：镜子必须有东西可照。最省的做法是用 `PMREMGenerator` 处理一个小型"影棚场景"（几块发光平面 + 灰背景）当 `scene.environment`，比外部 HDRI 更可控、无版权问题。

**Blender**：World 决定反射内容。要"照明环境"和"可见背景"分开时，用 Light Path 的 Is Camera Ray 混合两个环境。

**避坑**：

- metalness 1 + 空环境 → 发黑，然后被误判成"材质参数不对"。
- 不锈钢用铝的 F0 → 偏亮偏冷。
- roughness 全 0 → 反射里出现完美数学直线，比真实更假。

### 3. 磨砂玻璃

**成因**：两种"磨砂"必须分开。① 表面磨砂：微粗糙让折射光线散射，透过仍见轮廓但模糊。② 内部散射（乳白玻璃、玉石）：体积散射，整体发白，看不见轮廓。前者改 roughness，后者要体积散射——参数完全不同。

| 参数 | 表面磨砂 | 乳白 |
|---|---|---|
| transmission | 1 | 0.6–0.9 |
| roughness | 0.08–0.4 | 0.4–0.7 + 体积散射 |
| ior | 1.5 | 1.5 |
| thickness | 1–6 mm | 2–10 mm |
| 额外 | coat 0.2–0.5 保一层清晰高光 | 高 baseColor |

**Three.js**：`transmission` 会触发一次额外渲染通道，成本明显高于不透明材质。`thickness = 0` 表示薄壁（无体积吸收）。**关键配方**：只提高 roughness 会把反射一起糊掉，玻璃就"没边"了——加一层 clearcoat 保留清晰高光，是"磨砂面 + 亮边"的实用解法。多个透射物体之间不会互相正确折射。

**Blender 4.5**　用 `Transmission Weight` 和 `Roughness` 控制透射与模糊。实心玻璃要有闭合的进出表面和正确的法线，按真实尺度建厚度。可把 `Volume Absorption` 接入材质输出的 Volume。多层玻璃发黑时逐步提高 Cycles 的总反弹与透射反弹数，比较结果是否收敛。`Thin Film` 控制薄膜干涉，不能替代几何厚度。

**避坑**：

- 用 opacity < 1 冒充玻璃：没有折射、没有菲涅尔、排序错、和背景混色。
- roughness 0.8 直接变"磨砂塑料膜"。
- 单面几何 → 边缘发黑。
- 忘了厚度，玻璃没有"边缘变暗 / 变青"的读感。

### 4. 塑料

**成因**：介电（F0 0.04），颜色来自体色吸收，表面质感来自模具（抛光或蚀纹），亮面常带一层清漆。

| 参数 | 起点 |
|---|---|
| metalness | 0 |
| ior | 1.46–1.59（PC 偏高） |
| roughness | 亮面 0.06–0.2；蚀纹 0.3–0.5 |
| clearcoat | 0–0.4（亮面漆） |
| specularIntensity | 1.0（不改） |

**Three.js**：深色塑料不要用"高 roughness + 低亮度"来压暗，会变成脏灰。保持中等偏低 roughness 让高光有形状。亮面用 clearcoat，而不是把 roughness 压到 0。

**Blender 4.5**　先按材料选择 IOR。`Specular IOR Level` 的 0.5 保留原值，1 将正入射反射强度加倍。需要艺术调整时可独立改它，并保留调整前的结果对照。

**避坑**：

- metalness 0.1–0.3 的"半金属"：塑料立刻发灰、失去体色。
- 白塑料高光糊成一片时，先检查曝光与显示变换。可试线性 0.7–0.85 的基础色，再与实物对照。
- 透明 PC 用 transmission 但忘了 thickness → 像一层膜。

### 5. 皮革

**成因**：粒面（grain）是 0.3–2 mm 尺度的高频起伏；介电；表面有蜡 / 油，局部 roughness 更低；绒面（suede）有 sheen；漆皮有清漆。

| 参数 | 起点 |
|---|---|
| metalness | 0 |
| ior | 1.5 |
| roughness | 0.4–0.7 |
| normalScale | 0.6–1.2 |
| sheen | 0.1–0.4（绒面） |
| clearcoat | 0.1–0.3（漆皮） |

**Three.js**　先核对法线细节的绝对尺度。80 mm 宽的区域可容纳约 40 个 2 mm 的粒面特征。整张贴图的重复次数还取决于每张图里有多少个特征。纹理平铺明显时可叠加大起伏、粒面和细纤维。

**Blender**：Bump 节点有 Normal 输入，可以串联多层高度——比在 three.js 里叠 normal 容易得多。Bump 的 Distance 单位是场景单位，米制下要给真实毫米数。

**避坑**：

- 只用 roughness 做皮革 → 像橡胶或毛毡。
- normal 太强 → 高光碎成一堆点，像橘皮。
- 纹理周期可以一眼看出时，检查贴图覆盖面积，换用更大范围的样本或打散重复。

### 6. 布料

**成因**：纤维的逆反射与边缘光（sheen），薄布有半透，编织带来方向性起伏。

| 参数 | 起点 |
|---|---|
| metalness | 0 |
| roughness | 0.7–1.0 |
| sheen | 0.3–1.0 |
| sheenRoughness | 0.3–0.7 |
| sheenColor | 取基色或略亮 |

**Three.js**：`sheenColor` 默认是**黑色**——不显式设置就没有 sheen，这是"布料像硬纸板"的直接原因。sheen 只在 `MeshPhysicalMaterial` 上。薄布透光用 transmission 0.05–0.2 近似（没有真 translucency）。

**Blender 4.5**　用 Sheen Weight、Tint 和 Roughness 塑造绒面。要让光散射穿过薄布，可以用 Mix Shader 混合 Translucent BSDF，透光量按织物密度调整。

**避坑**：

- 没 sheen → 边缘死板。
- sheen 全白且强度 1 → 像撒了粉或积灰。
- 编织纹理尺度错：特写里像麻袋，远景里像噪点。

### 7. 实木

**成因**　早材、晚材和导管的结构影响反射和纹理。端面可见截断的纤维，吸收和颜色还受树种、打磨、封闭处理与涂层影响。

| 参数 | 起点 |
|---|---|
| metalness | 0 |
| ior | 1.5 |
| roughness | 木蜡油 0.3–0.55；漆面 0.12–0.2 + coat 0.3–0.6 |
| anisotropy | 0.1–0.3（轻微） |
| coat | 漆面 0.3–0.6 |

**Three.js**　按树种、切面和涂层选择颜色、粗糙度与法线的相关性。端面用不同的纹理方向和孔隙分布。厚清漆会削弱表面起伏，不宜直接把色差复制成同等强度的法线。

**Blender**　可用 Wave 纹理搭配 Noise 扭曲模拟年轮，或用扫描贴图。用同一套木纹坐标对齐各通道，按样品分别设置颜色、粗糙度与凹凸变化。

**避坑**：

- UV 拉伸：长条家具上木纹被拉成条纹。
- 端面与侧面共用一套贴图。
- 木纹方向与结构方向不一致（椅腿横纹），一眼假。

### 8. 陶瓷

**成因**：坯体（漫反射 + 轻微次表面透光）+ 釉层（光滑介电薄层）。高光因此是**双层**的：釉面一层窄而亮，下面是坯体略宽的反光。骨瓷透光明显，普通陶瓷几乎不透。

| 参数 | 起点 |
|---|---|
| metalness | 0 |
| ior | 1.5–1.6 |
| roughness | 0.15–0.3 |
| clearcoat | 0.4–0.9，coatRoughness 0.03–0.12 |
| SSS | 0–0.3（骨瓷，radius 1–3 mm） |

**Three.js**：单层 roughness 做不出"釉下"感，coat 是核心。要透光只能用 transmission 0.05–0.15 + thickness 近似——three.js 没有 SSS。

**Blender**：Subsurface Weight + Radius / Scale，方法选 Random Walk（仅 Cycles）；釉用 Coat Weight；EEVEE 的 SSS 是近似。

**避坑**：

- 高 roughness 做陶瓷 → 石膏。
- 全镜面 → 塑料。
- 白瓷 baseColor 1.0 → 没有釉色层次。

### 9. 纸张

**成因**：纤维 + 填料，强漫反射 + 前向散射（薄纸背光透），无清漆，微观起伏但幅度极小。

| 参数 | 起点 |
|---|---|
| metalness | 0 |
| ior | 1.4 |
| roughness | 0.7–0.95 |
| transmission | 薄纸 0.05–0.25；厚卡纸 0 |
| sheen | 0–0.15 |

**Three.js**　暖白纸可试 sRGB 0.82–0.92，按纸样和曝光校正。薄片需要显示正反面时可用 DoubleSide。用背光透射项近似透纸效果，注意纸张的漫透射与清玻璃的折射表现不同。

**Blender 4.5**　薄纸可混合 Translucent BSDF 表现背光漫透射。纤维用轻微的高频 bump。厚卡纸先从不透光开始，单独检查切边与层间阴影。

**避坑**：

- 纯白 + 低 roughness → 塑料卡。
- 没有厚度 → 边缘是一条线。
- 背光整片发亮（没有厚度吸收），像 LED 板。

### 10. 橡胶

**成因**：强吸收 + 高粗糙 + 极低 F0（0.02–0.04）。高光宽而弱，深色橡胶几乎只靠轮廓光和掠射反射读出体积。

| 参数 | 起点 |
|---|---|
| metalness | 0 |
| ior | 1.4–1.52 |
| roughness | 0.65–0.95 |
| specularIntensity | 0.4–0.7（把 F0 压到约 0.02） |
| baseColor | 线性 0.02–0.06 |
| sheen | 0–0.1 |

**Three.js**：源码里 `specularColor = F0 × specularColorFactor × specularIntensityFactor`，所以 specularIntensity 0.5 就是把 F0 减半。深色橡胶若 baseColor 0 且没有环境，会变成纯剪影——需要轮廓光（见 `3d-studio-lighting.md`）。

**Blender**：Specular IOR Level 0.25–0.4（0.5 为基准），或直接降 IOR；模压纹用 normal。

**避坑**：

- roughness 0.95 + 纯黑 → 没有形。
- 橡胶做成"哑光塑料"（高光仍太亮）。
- 没有轮廓光，深色橡胶和背景糊在一起。

---
## 三、速查表

| 材料 | metalness | roughness | ior | 关键附属参数 |
|---|---|---|---|---|
| 拉丝铝 | 1 | 0.20–0.45 | — | anisotropy 0.3–0.8，coat 0.1–0.4 |
| 不锈钢 | 1 | 0.05–0.6 | — | 按处理定 roughness；环境必须存在 |
| 磨砂玻璃 | 0 | 0.08–0.4 | 1.5 | transmission 1；thickness 1–6 mm；coat 0.2–0.5 |
| 塑料 | 0 | 0.06–0.5 | 1.46–1.59 | clearcoat 0–0.4 |
| 皮革 | 0 | 0.4–0.7 | 1.5 | normal 0.6–1.2；sheen 0.1–0.4 |
| 布料 | 0 | 0.7–1.0 | 1.5 | sheen 0.3–1.0；sheenRoughness 0.3–0.7 |
| 实木 | 0 | 0.12–0.55 | 1.5 | coat 0–0.6；三通道联动 |
| 陶瓷 | 0 | 0.15–0.3 | 1.5–1.6 | coat 0.4–0.9；SSS 0–0.3 |
| 纸张 | 0 | 0.7–0.95 | 1.4 | DoubleSide；transmission 0–0.25 |
| 橡胶 | 0 | 0.65–0.95 | 1.4–1.52 | specularIntensity 0.4–0.7 |

## 四、跨引擎对照（Three.js r187 与 Blender 4.5）

| 概念 | Three.js | Blender 4.5 Principled | 差异要点 |
|---|---|---|---|
| 基础色 | `color` / `map` | Base Color | 数值输入与纹理编码分开检查 |
| 金属度 | `metalness` | Metallic | 一致 |
| 粗糙度 | `roughness` | Roughness | three.js 钳到 ≥0.045 |
| 折射率 | `ior`（默认 1.5） | IOR（默认 1.5） | 默认值一致 |
| 高光强度 | `specularIntensity`（1.0 = 不改） | Specular IOR Level（0.5 = 不改） | **基准不同，换算时注意** |
| 高光染色 | `specularColor` | Specular Tint | Three.js 纯金属端由基础色控制，Blender 可调整掠射金属反射 |
| 清漆 | `clearcoat` / `clearcoatRoughness` | Coat Weight / Roughness / IOR / Tint | Blender 多一个 Coat Tint |
| 绒面 | `sheen` / `sheenColor` / `sheenRoughness` | Sheen Weight / Tint / Roughness | 语义一致 |
| 透射 | `transmission`（0–1） | Transmission Weight | 需要另看折射、吸收与反弹设置 |
| 体积吸收 | `attenuationColor` + `attenuationDistance` | Volume Absorption 节点 | **Blender 无插槽** |
| 厚度 | `thickness`（网格局部坐标，0 表示薄壁） | 几何厚度与体积材质 | 按模型尺度换算 |
| 各向异性 | `anisotropy` + `anisotropyRotation`（弧度） | `Anisotropic` + `Anisotropic Rotation`（0–1 整圈） | 切线基和角度单位都要核对 |
| 色散 | `dispersion` | 4.5 的 Principled 无对应输入 | 需另选实现 |
| 次表面 | MeshPhysicalMaterial 无直接对应 | Subsurface Weight / Radius / Scale | 透射不能还原次表面散射 |
| 薄膜干涉 | `iridescence` + 厚度上下限（nm） | Thin Film Thickness / IOR | 都有，参数形态不同 |
| 回射 | `retroreflectivity` | 无直接对应 | 0.187 已有 |

## 五、可见失败 → 修正

| 现象 | 根因 | 修法 |
|---|---|---|
| 金属发灰发黑 | 没有环境可反射 | 加 PMREM 环境或自建影棚 env |
| 金属像塑料 | 用了介电 F0 / baseColor 纯白 | 用金属 F0 表，metalness 1 |
| 塑料像金属 | metalness 中间值 | 归 0 或 1 |
| 玻璃像塑料片 | opacity 冒充透射 | 用 transmission + thickness |
| 磨砂玻璃"没边" | roughness 同时糊掉了反射 | 加 clearcoat 保一层清晰高光 |
| 玻璃边缘发黑 | 单面几何 / 法线反 | 建厚度、检查法线朝向 |
| 布料像硬纸 | sheenColor 默认黑 | 显式设 sheen 与 sheenColor |
| 皮革像橡胶 | 只有 roughness 没有法线尺度 | 补粒面法线并统一绝对尺度 |
| 木纹像贴纸 | 只贴 albedo | roughness / normal 同源联动 |
| 陶瓷像石膏 | 高 roughness 单层 | 降 roughness + 加 coat |
| 橡胶没形 | 纯黑 + 无轮廓光 | 提 baseColor 到 0.03–0.06，补边缘光 |
| 材质"脏" | roughness 贴图设成 sRGB / 分辨率不足 | 改 NoColorSpace，升分辨率，开各向异性过滤 |

## 六、验收：怎么证明材质对

1. **去色看明暗**：灰度渲染一遍。材质差异应该仍然存在（金属的反射结构、皮革的粒面、布料的边缘光）。如果去色后全糊成一片，说明只有颜色在起作用。
2. **固定机位与单灯**　锁定光源大小、方向和曝光，用高光的宽度和峰值分辨粗糙度与反射强度的影响。介电材料仍有直接光照下的漫反射。
3. **开关环境光**　关掉其他光源再观察环境反射。差异很小时，排查法线、曝光与环境贴图的绑定。
4. **验证粗糙度贴图**　固定标量为 1，先用一张有明显分区的已知灰度图，再切换到原图。在同一个窄光源下看分区和高光是否一致。检查 G 通道和颜色空间。
5. **不同方向的照明**　从相对方向打光，对比同处的凸凹和阴影。方向异常时检查切线、法线 Y 通道约定与 UV 镜像。
6. **与参考照片并排**：只比"高光形状 / 边缘亮度 / 暗部色偏"三项，不比整体观感。

## 七、没验证的 / 边界

- 十个材料的参数区间是经验起点，不是对某种具体工艺的实测；工业件的实际表面（蚀纹号、阳极氧化膜厚）需要按样品核。
- 金属 F0 表为近似的线性 RGB 起点。合金与涂层可改变反射。单改微表面粗糙度会改变高光分布，不等于改变基材的固有 F0。
- three.js 的色散（dispersion）与回射（retroreflectivity）在 0.187 源码里存在，但本文件未对它们做画面实测。
- 插槽对照限定 Blender 4.5.0。其他版本请核对当前节点定义。
- EEVEE 与 Cycles 在透射 / SSS 上的差异只做了原理判断，未做同场景对照。

---
接口核对采用以下版本源码。参数起点未经本轮同场景渲染标定。
一手出处：
- three.js 源码（r187 标签）：https://github.com/mrdoob/three.js/blob/r187/src/materials/MeshPhysicalMaterial.js
- Three.js 色彩输入与粗糙度乘算 [Color.js](https://raw.githubusercontent.com/mrdoob/three.js/r187/src/math/Color.js) 和 [roughnessmap_fragment](https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/roughnessmap_fragment.glsl.js)
- [Blender 4.5.0 Principled BSDF 插槽声明](https://raw.githubusercontent.com/blender/blender/v4.5.0/source/blender/nodes/shader/nodes/node_shader_bsdf_principled.cc)
- [Three.js r187 物理材质着色器](https://raw.githubusercontent.com/mrdoob/three.js/r187/src/renderers/shaders/ShaderChunk/lights_physical_fragment.glsl.js)

另见：`3d-surface-detail.md`（微法线与磨损）、`3d-studio-lighting.md`（金属靠什么被看见）、`3d-rendering.md`（引擎选择与色彩管线）。