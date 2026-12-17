---
series: graphics
series_order: 7
title: "摩尔纹：Bambu Studio 切片预览中的采样与过滤"
lang: zh
date: 2026-12-17
permalink: /zh/gcode-moire/
en_link: /en/gcode-moire/
excerpt: "Bambu Studio 的 G-code 预览中，挤出线的周期性明暗变化会产生摩尔纹。本文分析层距与混叠频率的关系，并对比光照预过滤、逐样本着色和多帧累积的画质与开销。"
comparisons:
  - [wall, 矩形薄壁, 5, "15.73", "4.91"]
  - [cylinder, 圆柱, 35, "9.78", "2.23"]
  - [sphere, 球面, 35, "9.06", "5.47"]
  - [vase, 螺旋花瓶, 35, "10.69", "7.55"]
  - [plate, 平板密集填充, 75, "6.50", "5.82"]
  - [gyroid, Gyroid 填充, 35, "11.96", "8.75"]
  - [variable, 变层高薄壁, 5, "14.96", "5.68"]
  - [colors, 双色交替薄壁, 75, "20.67", "20.79"]
tags:
  - Anti-Aliasing
  - OpenGL
  - 3D Printing
---

<a href="{{ page.en_link | relative_url }}" class="btn">Read in English</a>

<script defer src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-chtml.js"></script>
<style>
.moire-gallery { overflow-x:auto; margin:1em 0; }
.moire-gallery .moire-row { display:grid; grid-template-columns:repeat(3,256px); gap:6px; width:max-content; margin:0 0 1.4em; }
.moire-row > div { text-align:center; font-size:.8em; }
.moire-row img { display:block; width:256px; height:256px; margin:.3em 0 0; }
.moire-caption { position:sticky; left:0; margin-bottom:.35em; font-size:.9em; }
.moire-caption span { display:inline-block; font-size:.85em; margin-left:.6em; }
.page__content mjx-container[display="true"] { max-width:100%; overflow-x:auto; padding:.4em 0; }
@media (max-width:600px) {
  .page__content mjx-container[display="true"] { text-align:left !important; }
}
.moire-strip { overflow-x:auto; margin:1em 0; }
.moire-strip img { display:block; max-width:none; margin:0; }
#moire-demo { border:1px solid #87999c; border-radius:8px; padding:1em; margin:1.4em 0; }
#moire-demo input { width:100%; accent-color:#008456; }
#moire-demo canvas { width:100%; height:150px; display:block; margin:.6em 0; }
#moire-demo output { font-variant-numeric:tabular-nums; font-weight:bold; }
</style>

摩尔纹是两组周期结构叠加后出现的低频条纹。Bambu Studio 按切片生成的 G-code 指令绘制喷头的挤出路径。路径表面的明暗随层高周期性变化，与屏幕的像素采样网格叠加，在预览中形成摩尔纹。

<div class="moire-strip" tabindex="0" aria-label="原始预览局部，可左右滚动"><img src="/assets/imgs/gcode-moire/moire.png" alt="手机支架横梁上的绿色宽弧纹，方向与水平打印层明显不同"></div>

图中的手机支架层高 0.2 mm，共 702 层。横梁上的挤出路径近乎水平，预览中却出现了横跨数十层的弧形明暗带。改变相机距离，弧纹的间距和走向也随之变化。

这类混叠可以通过降低层纹对比度来缓解，但过度平滑会让相邻两层难以分辨。本文用宽纹的频谱峰值和实际层纹的对比度分别衡量这两种效果。

* TOC
{:toc}

## 挤出路径的几何与着色

这帧画面的分辨率为 1538 × 1037，启用了 4× 多重采样抗锯齿（MSAA），即每个像素用四个位置判断三角形的覆盖情况。我用图形调试工具 RenderDoc 回放这一帧，将着色时表示表面朝向的法线固定为常量。几何和深度测试保持不变，弧纹随即消失，说明这组弧纹主要来自光照计算。

高级 G-code 查看器的顶点着色器 `gcode.vs` 沿路径生成菱形截面，四个顶点的法线分别指向上、下、左、右。三角形光栅化后，片元着色器 `gcode.fs` 将插值法线归一化，计算各处的漫反射和高光。沿竖直外墙跨过一个层高，法线从下侧转向外侧，再转向上侧。下一层重复同样的变化。

设截面一条边两端的单位法线为 **a** 和 **b**，t 为插值参数，**l** 为指向光源的单位向量。省略光强和材质系数，单个方向光的漫反射项为

$$
N(t)=\frac{(1-t)\mathbf a+t\mathbf b}{\lVert(1-t)\mathbf a+t\mathbf b\rVert},\qquad
L(t)=\max(0,N(t)\cdot\mathbf l).
$$

法线归一化、漫反射截断和高光使一层内的亮度分布偏离正弦，产生高次谐波。常规 MSAA 为每个像素计算多个覆盖样本，但同一三角形内的多个样本仍可能共用一次片元着色结果。提高覆盖采样率对这类光照混叠的改善有限。

## 层距与混叠频率

在一小块近似水平的层纹上，沿竖直方向取样。设投影层距为 p 像素，局部亮度可以展开为傅里叶级数

$$
L(y)=A_0+\sum_{k=1}^{\infty} A_k\cos\left(2\pi\frac{k}{p}y+\phi_k\right).
$$

式中 A₀ 是平均亮度。每层重复一次的信号称为基频，频率为 1/p。每层重复 k 次的分量称为第 k 次谐波，频率为 k/p，振幅和初始相位分别为 Aₖ 和 φₖ。

每像素采样一次时，能区分的最高频率为 0.5 周期/像素，称为奈奎斯特频率。超过这个频率的信号会被采成较低的频率，这就是混叠。由于整数采样点无法区分频率相差整数的同相余弦信号，取 k/p 到最近整数的距离，就得到混叠频率。频率非零时，其倒数就是条纹周期。

$$
f_{\mathrm{alias}}=\left|\frac{k}{p}-\operatorname{round}\left(\frac{k}{p}\right)\right|,\qquad
T_{\mathrm{alias}}=\frac{1}{f_{\mathrm{alias}}}.
$$

对横梁近景截图的左、中、右三个区域做频谱分析，测得层纹主周期分别为 3.007、2.985 和 2.960 像素。以中间区域为例，基频约为 0.335 周期/像素，低于奈奎斯特频率。第三次谐波则达到 3/2.985 ≈ 1.005 周期/像素，采样后折叠到约 0.005 周期/像素，对应的宽纹周期约为 **199 像素**。

当 p 恰好等于 3 时，第三次谐波在各个像素上的采样值相同，只改变平均亮度。透视投影使层距随位置连续变化，混叠信号的相位也随之变化，横梁上就出现了弯曲的等相位线。

<div id="moire-demo">
  <label for="moire-pitch">每层投影间距　<output for="moire-pitch">2.98 px</output></label>
  <input type="range" id="moire-pitch" min="2.80" max="3.20" step="0.01" value="2.98">
  <div data-period aria-live="polite"></div>
  <canvas aria-label="三排一维采样结果，从上到下分别是叠加信号、第三次谐波、基频"></canvas>
  <small>沿水平方向采样。三行依次显示叠加信号、第三次谐波和基频。将间距从 2.98 调到 3.02 像素，可观察宽纹在 3 像素附近的变化。</small>
</div>
<script defer src="/assets/js/gcode-moire.js"></script>

## 挤出线的光照预过滤

采用盒式滤波时，像素亮度等于覆盖区间内的平均亮度。设 F 为亮度函数 L 的原函数，像素在截面上覆盖区间 [a,b]，则

$$
\bar L=\frac{1}{b-a}\int_a^b L(x)\,dx=\frac{F(b)-F(a)}{b-a}.
$$

二维线条的预过滤通常根据像素到线段的距离求覆盖率。挤出路径有立体截面，积分区间还取决于观察方向和相邻层的遮挡。

### 截面的屏幕投影

从侧面看，外墙纹理的周期主要取决于层高。从上方看，顶面相邻路径的线宽和排布间距起主要作用。

将路径切向、截面横向和竖直方向的单位向量投影到屏幕，记作 **T**、**S**、**U**。令 **n** 为垂直于 **T** 的屏幕空间单位向量，w、h 分别为挤出宽度和层高。沿 **n** 方向，两条对角线的投影长度为

$$
W=w\,|\mathbf S\cdot\mathbf n|,\qquad
H=h\,|\mathbf U\cdot\mathbf n|,\qquad
p\approx\max(W,H).
$$

菱形在该方向上的跨度等于两条对角线投影长度的较大值。对于紧密排列的路径，可以用这个跨度估计周期。稀疏填充的实际间距通常更大。

### 相邻层遮挡与积分区间

第一版用两点 Gauss–Legendre 求积估算每个斜面的平均亮度。把斜面两端记为 0 和 1，在 0.5 ± 1/(2√3) 两处计算光照并取平均，再按各面的投影面积加权。大俯角下，薄壁明显偏亮，原因是积分包含了被相邻层遮住的部分。

当 W > H 时，朝向相机的斜面投影长度约为 (W+H)/2。竖直薄壁上相邻两层的投影间距只有 H，因此斜面的可见比例近似为

$$
r=\frac{H}{(W+H)/2}=\frac{2H}{W+H}.
$$

着色器对竖直堆叠的墙线只积分这段可见区间。斜壁上相邻层的轮廓存在横向偏移，估计的可见比例可能偏小。默认模式会随俯角增大而限制亮度修正幅度，加强模式则放宽这一限制。

## 局部积分与超采样的画质对比

整层平均会给层中央和层边缘相同的亮度。为了保留两者的差异，我在同一组路径上测试了三种方法，括号中的字母对应图中的标记。

- **局部积分（B）**　用分段线性函数拟合截面的漫反射曲线，再用分段二次原函数计算像素覆盖区间内的平均值。
- **层缝重建（C）**　在平均光照上叠加一条宽度占周期 14% 的暗缝。按像素覆盖比例计算明暗变化，再减去这部分变化在一个周期内的均值，保持整体亮度。BC 将同样的暗缝叠加到局部积分结果上。
- **多帧累积（D）**　在不同帧中采样像素内的不同位置，再对这些样本求平均。

### 参考图与采样倍率

参考图用来估算一个像素覆盖范围内的平均颜色。测试固定相机和视野，关闭待测的过滤算法，用原始光照渲染一张更大的图，再将每个像素块的 RGB 分别取平均。这种方法称为空间超采样抗锯齿（SSAA）。

以文末的 **6×6 参考图**为例，目标尺寸是 256 × 256。渲染时将宽和高各放大 6 倍，得到 1536 × 1536 的图像。把其中连续 6 列、6 行的 36 个像素合成一个输出像素，正好还原到 256 × 256。输出尺寸相同，像素内部的采样更密。

| 实验 | 参考图的采样网格 | 高分辨率图像 | 每个输出像素的样本数 |
|:---|:---|:---|---:|
| 本节的 48 个视图，比较不同算法 | 8×8 | 2048 × 2048 | 64 |
| 文末的 64 个视图，验证接入预览的方案 | 6×6 | 1536 × 1536 | 36 |

两组实验使用的视角和参考图精度不同，误差只在各自组内比较。

### 图中标记与采样方式

B、C、D 是测试程序里的实验编号。D 后的数字表示帧数。以 D4 为例，每帧每个像素取一个样本，连续四帧得到四个样本。作为对照，4× 逐样本着色（Sample Shading）在同一帧内对四个覆盖位置分别计算光照。两者的采样预算相近，几何绘制次数不同。

| 图中标记 | 处理方式 |
|:---|:---|
| Raw / Current | 原始单采样 / 本轮实验开始时的整层预过滤 |
| B / C / BC | 局部积分 / 层缝重建 / 两者组合 |
| D4 / D8 | 每帧改变一次投影偏移，分别累积 4 帧、8 帧 |
| BCD4 | 每帧先做 B+C，再平均 4 帧的结果 |
| Spatial4 | 宽、高各放大到两倍渲染，再对每个 2×2 像素块取平均 |
| MSAA / MSCurrent | 常规 4× 多重采样 / 在此基础上加整层预过滤 |
| Sample4 / Sample8 | 单帧 4× 逐样本着色 / 两帧各做一次 Sample4，水平方向分别偏移 ±1/8 像素 |
| Ref | 宽、高各放大到 8 倍渲染，再缩回原分辨率的参考图 |

### 多帧累积的采样位置

相机静止时，连续绘制相同的画面会反复采到层纹的同一位置。为了覆盖像素内部的不同位置，实验程序每帧给投影矩阵加一个小于半个像素的偏移。下图每个方框代表一个像素，中心为零偏移，数字为绘制顺序。

<div style="display:flex;justify-content:center;gap:1em;flex-wrap:wrap;margin:1em 0">
<div style="flex:1 1 150px;max-width:230px;text-align:center"><strong>D4 · 4 帧</strong>
<svg viewBox="0 0 176 176" role="img" aria-label="D4 各帧的投影偏移，数字表示帧序号" style="display:block;width:100%">
<rect x="8" y="8" width="160" height="160" fill="#f5faf8" stroke="#72958a"/>
<path d="M48 8v160 M8 48h160" stroke="#d0dfdb"/>
<path d="M88 8v160 M8 88h160" stroke="#789c90"/>
<path d="M128 8v160 M8 128h160" stroke="#d0dfdb"/>
<g transform="translate(68 148)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">1</text></g>
<g transform="translate(148 108)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">2</text></g>
<g transform="translate(28 68)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">3</text></g>
<g transform="translate(108 28)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">4</text></g>
</svg></div>
<div style="flex:1 1 150px;max-width:230px;text-align:center"><strong>D8 · 8 帧</strong>
<svg viewBox="0 0 176 176" role="img" aria-label="D8 各帧的投影偏移，数字表示帧序号" style="display:block;width:100%">
<rect x="8" y="8" width="160" height="160" fill="#f5faf8" stroke="#72958a"/>
<path d="M28 8v160 M8 28h160" stroke="#d0dfdb"/>
<path d="M48 8v160 M8 48h160" stroke="#d0dfdb"/>
<path d="M68 8v160 M8 68h160" stroke="#d0dfdb"/>
<path d="M88 8v160 M8 88h160" stroke="#789c90"/>
<path d="M108 8v160 M8 108h160" stroke="#d0dfdb"/>
<path d="M128 8v160 M8 128h160" stroke="#d0dfdb"/>
<path d="M148 8v160 M8 148h160" stroke="#d0dfdb"/>
<g transform="translate(98 118)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">1</text></g>
<g transform="translate(78 58)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">2</text></g>
<g transform="translate(138 78)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">3</text></g>
<g transform="translate(58 138)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">4</text></g>
<g transform="translate(38 38)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">5</text></g>
<g transform="translate(18 98)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">6</text></g>
<g transform="translate(118 18)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">7</text></g>
<g transform="translate(158 158)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">8</text></g>
</svg></div>
</div>

以水平层纹为例，亮度主要沿竖直方向变化。规则的 2×2 网格虽然有四个点，纵坐标却只有两个。D4 将四个点错开，依次取 −3/8、−1/8、1/8、3/8 像素的竖直偏移。D8 将像素沿两轴各分成八格，每行、每列恰好有一个点。

记第 i 帧的投影偏移为 Δᵢ，投影偏移后的像素颜色为 Cᵢ。N 帧等权平均后得到

$$
\bar C(x,y)=\frac{1}{N}\sum_{i=1}^{N} C_i(x,y;\Delta_i),\qquad N\in\{4,8\}.
$$

### 静态累积与实时 TAA

D4 和 D8 属于时间抗锯齿（Temporal Anti-Aliasing，TAA）中的静态多帧超采样。这里的“时间”指把同一像素的采样工作分摊到连续几帧。两者与常见实时 TAA 的区别，主要在于**相机移动后如何使用历史帧**。

例如，旋转相机后，上一帧显示支架横梁的像素，这一帧可能已经落在背景上。实时 TAA 通常根据运动矢量或相机矩阵，查找当前表面点在上一帧的位置，这一步叫作重投影。随后还要检查该点是否曾被遮挡，决定历史颜色应当保留多少。直接平均同一屏幕位置的新旧颜色，会把横梁的绿色带到背景上，形成拖影。

离线测试分别累积 4 帧和 8 帧。交互实验采用 D8，相机静止 200 ms 后，每次重绘加入一个样本，累积到 8 帧就停止重绘。转动相机时，程序立即丢弃旧样本，等视角再次稳定后从头累积，因此无需重投影或判断历史样本是否有效。

Bambu Studio 中接入的抗摩尔纹开关只控制单帧预过滤。片元着色器根据当前视角下的投影层距调整光照，无需读取历史帧，拖动相机时也能生效。

### 薄壁层纹的对比

下图取自 2.4 倍倍率下的矩形薄壁。第一排可对比不同过滤方式对层缝的影响，第二、三排可对比多帧累积与单帧多重采样。

<div class="moire-strip" tabindex="0" aria-label="薄壁层纹的十五格对照"><img loading="lazy" src="/assets/imgs/gcode-moire/wall_5_2.4.png" alt="薄壁在 2.4 倍观察倍率下的单采样、积分、层缝、多帧及逐样本着色对照"></div>

测试程序直接生成挤出段，复用 G-code 着色器，省略端盖和接缝。8 种模型各取 6 个正交视图，共 48 组。正交投影下，同样长度的平行线段在不同深度的投影长度相同，便于控制层距。

**平均绝对误差（MAE）** 衡量渲染结果与参考图相差多少。对模型区域的每个像素，分别计算红、绿、蓝三个通道与参考图的差值绝对值，再对通道、像素和视图取平均。各通道的取值范围为 0–255，误差越小越接近参考图。

**薄壁梯度** 衡量相邻像素之间的明暗变化。这里取薄壁内部绿色通道沿水平和竖直方向的变化率，合成梯度幅值后求平均。参考图为 **10.84**。过度平滑会使梯度偏低，混叠则可能使它偏高。

| 方法 | 平均误差 ↓ | 薄壁梯度 |
|:---|---:|---:|
| 原始单采样 | 9.56 | 17.87 |
| 整层预过滤 | 6.44 | 7.70 |
| B 局部积分 | 6.07 | 8.99 |
| C 单独层缝 | 7.73 | 1.71 |
| B+C | 6.04 | 10.01 |
| D4 | 2.74 | 11.41 |
| D8 | 1.51 | 10.95 |
| B+C+D4，整像素足迹 | 3.77 | 7.36 |
| B+C+D4，缩小足迹 | 2.71 | 11.33 |
| 4× 逐样本着色 | 2.74 | 11.41 |

B+C 将薄壁梯度从整层平均的 7.70 提高到 10.01。D8 的平均误差最低，薄壁梯度也最接近参考图。

表中的“足迹”指一次采样参与平均的区域。B+C 与 D4 组合时，如果四个子样本都积分整个像素宽度，再将结果平均，层纹就会被重复平滑。按面积把一个像素分给 N 个样本，每个样本对应的边长约为原来的 1/√N。D4 取 N = 4，将积分宽度减半后，误差从 3.77 降至 2.71，与单独使用 D4 的 2.74 接近。

## 逐样本着色与多帧累积的开销

4× 逐样本着色和 D4 的平均误差都为 2.74，但两者处理几何的次数不同。为测量这部分开销，我保持墙面面积、层数和相机不变，将直线路径从 724 段细分到 370,688 段。下表为细分后在 RTX 3060 Ti 上渲染一张 1024 × 1024 图像的结果，GPU 时间取预热后 15 次测量的中位数。

| 方法 | 顶点调用（万） | 片元调用（万） | GPU 时间 |
|:---|---:|---:|---:|
| 4× MSAA 加整层预过滤 | 297 | 654 | 1.058 ms |
| 4× 逐样本着色 | 297 | 880 | 1.071 ms |
| 宽高各两倍再缩小 | 297 | 880 | 0.916 ms |
| D4 | 1,186 | 1,195 | 3.234 ms |
| D8 | 2,372 | 2,389 | 6.703 ms |

逐样本着色复用 MSAA 的采样位置，只提交一次模型。与 4× MSAA 加整层预过滤相比，片元调用增加约 35%，顶点调用次数相同，两者的计时差为 0.013 ms。D8 将绘制分散到八帧，每帧都要重新处理几何，累计顶点调用接近 2,400 万次。

手机支架的 RenderDoc 抓帧本身启用了 4× MSAA。下图的 D4、D8 保留了这一设置，只对 G-code 几何做投影偏移，再平均 4 张或 8 张回放图。Sample4 则在单帧内对法线做逐样本插值。图中的均值与标准差取自横梁同一区域的绿色通道。

<div class="moire-strip" tabindex="0" aria-label="手机支架抓帧的八种着色结果"><img loading="lazy" src="/assets/imgs/gcode-moire/phone.png" alt="原始 MSAA、整层平均、局部积分、层缝、组合、逐样本着色和四帧、八帧累积的抓帧局部"></div>

## Bambu Studio 中的单次绘制方案

切片预览中的许多短路径只覆盖几个像素。为避免重复提交这些路径，我保留原有几何和绘制流程，在片元着色器里按投影层距调整光照的频率成分。

### 近景层纹的基频重建

层距接近 3 像素时，第二次及更高次谐波都超过了奈奎斯特频率。保留平均光照和基频，设 φ 为以周期为单位的层内相位，经过一像素宽的盒式滤波后，亮度近似为

$$
L_{\mathrm{band}}(\phi)=\bar L+
\frac{\sin(\pi/p)}{\pi/p}
\left[a\cos(2\pi\phi)+b\sin(2\pi\phi)\right].
$$

式中的 sin(π/p) / (π/p) 是盒式滤波对基频振幅的衰减系数，也称 sinc 因子。系数 a 根据侧棱处的亮度与平均亮度之差估计，b 根据光源方向的竖直分量估计。着色器从归一化前的插值法线计算相位 φ，并补偿斜视下侧棱的投影偏移。

侧视时，投影层距从 2 增至 2.85 像素，基频振幅逐渐恢复。层距从 4 增至 7 像素时，光照逐渐过渡到原始着色。这两个区间是根据测试结果选取的。

### 远景纹理

层距小于 2 像素时，基频也会混叠。远景模式用模型空间的 Z 坐标生成低对比度纹理，随缩放在两个相邻尺度之间插值。纹理固定在模型上，间距与实际层高没有一一对应关系。检查单层路径时，可以关闭 `Show fine texture on distant walls` 并放大预览。

### 手机支架的频谱对比

<div class="moire-strip" tabindex="0" aria-label="近景和远景修复前后"><img loading="lazy" src="/assets/imgs/gcode-moire/comparison_phone.png" alt="从上至下为近景修改前、近景修改后、远景整片绿色和远景增加示意纹理"></div>

上图前两排是近景过滤前后，后两排是远景纹理关闭和开启的结果。近景将原始抓帧中的路径投影放大 2.95 倍，复现每层约 3 像素的采样条件。

在横梁左、中、右各取一个区域，对绿色通道逐列减去平均值，再乘以 Hann 窗。这个窗函数将两端的权重逐渐降至零，减轻截取有限长度的信号时边界跳变对频谱的干扰。逐列做傅里叶变换后，对幅度谱取平均，以 0.005–0.097 周期/像素内的最大幅度衡量宽纹强度。

| 位置 | 修改前后主周期 | 宽纹峰值变化 | 层纹基频幅度变化 |
|:---|---:|---:|---:|
| 左 | 3.007 px | 3.19 → 0.34 | 40.70 → 24.76 |
| 中 | 3.027 px | 3.32 → 0.38 | 42.58 → 24.86 |
| 右 | 3.041 px | 3.35 → 0.37 | 42.48 → 24.91 |

三个区域的低频峰值下降约 88%–89%，层纹主周期保持不变。中间区域的基频幅度从 42.58 降至 24.86，保留了约 58% 的原始对比度。

## 片元过滤的性能分析

顶点着色器仍然生成原来的菱形截面。CPU 将墙线标记写入已有路径纹理的第四个分量，绘制前传入三个选项值。片元着色器增加一次宽高读取，用屏幕导数计算投影跨度，再按层距选择光照积分和层纹重建。整个过程沿用原有的绘制调用和渲染目标。

这组测试比较原始着色器与加入基频重建和远景纹理后的默认版本。测试环境为 RTX 3060 Ti、1920 × 1080、4× MSAA。每轮随机调整测试顺序，预热 9 轮后取 31 轮的中位数。计时范围为清屏和路径绘制。

| 路径段数 | 层距（像素） | 原版（ms） | 新版（ms） | 增量（ms） |
|---:|---:|---:|---:|---:|
| 724 | 1 | 0.0297 | 0.0645 | 0.0348 |
| 724 | 3 | 0.0993 | 0.2263 | 0.1270 |
| 370,688 | 1 | 0.7885 | 0.7895 | 0.0010 |
| 370,688 | 3 | 0.9667 | 0.9820 | 0.0153 |
| 370,688 | 8 | 1.3875 | 1.3906 | 0.0031 |

投影层距为 3 像素时，硬件计数器记录如下。开启过滤前后，两个着色阶段的调用次数都没有变化。

| 路径段数 | 顶点着色器调用次数 | 片元着色器调用次数 |
|---:|---:|---:|
| 724 | 5,792 | 1,815,522 |
| 370,688 | 2,965,504 | 3,089,396 |

在相同的屏幕覆盖面积下，路径细分使顶点调用增加到原来的 512 倍，片元调用增加到约 1.7 倍。过滤带来的额外耗时却从 0.1270 ms 降到了 0.0153 ms。

不同图元的几何处理与片元着色可以在 GPU 上重叠执行。大量短路径增加了顶点处理和图元装配的工作量，片元阶段还有余量时，新增的光照计算就有机会和这些工作并行。相反，少量长路径覆盖大面积屏幕时，片元开销更容易显现。724 段、每层 3 像素这一组，绘制耗时从 0.0993 ms 增至 0.2263 ms。

## 不同模型的回归测试

本组测试使用 6×6 参考图，即每个输出像素平均 36 个高分辨率样本。8 种模型各取 8 个视图，除正交投影外，还加入近大远小的透视投影。64 组中，默认过滤有 55 组误差下降，8 组放大后逐像素一致，1 组双色墙误差略升。下表对每种模型除去放大后结果相同的视图，计算其余 7 个视图的平均绝对误差。Gyroid 填充由连续弯曲的曲面组成，切片后路径方向和间距随位置变化。

| 模型 | 关闭过滤 | 默认过滤 | 大俯角加强 |
|:---|---:|---:|---:|
| 矩形薄壁 | 9.02 | 4.03 | 4.13 |
| 圆柱 | 7.74 | 3.54 | 3.63 |
| 球面 | 9.40 | 6.54 | 10.49 |
| 螺旋花瓶 | 11.73 | 8.67 | 11.26 |
| 平板密集填充 | 8.45 | 6.23 | 8.33 |
| Gyroid 填充 | 13.22 | 10.17 | 10.42 |
| 变层高薄壁 | 8.58 | 4.22 | 4.34 |
| 双色交替薄壁 | 23.29 | 21.35 | 22.06 |

球面在大俯角加强模式下的平均误差为 10.49，高于默认过滤的 6.54，也高于关闭过滤时的 9.40。越靠近球顶，相邻层的半径变化越大，按竖直薄壁估计可见区间的偏差也越大。

下图每行选取一个正交视图，依次为关闭过滤、默认过滤和 6×6 超采样参考图。图名旁标注该视图过滤前后的平均绝对误差。图片保留原始分辨率，窄屏可横向滚动。

<div class="moire-gallery" tabindex="0" aria-label="八种模型的切片预览对照，可左右滚动">
{% assign modes = "off,on,ref" | split: "," %}
{% assign captions = "关闭过滤,开启过滤,6×6 参考图" | split: "," %}
{% for model in page.comparisons %}
  <div class="moire-caption"><strong>{{ model[1] }} · {{ model[2] }}°</strong><span>误差 {{ model[3] }} → {{ model[4] }}</span></div>
  <div class="moire-row">
  {% for mode in modes %}
    {% capture img_path %}/assets/imgs/gcode-moire/models/{{ model[0] }}-{{ mode }}.png{% endcapture %}
    <div>{{ captions[forloop.index0] }}<img loading="lazy" width="256" height="256" src="{{ img_path }}" alt="{{ model[1] }}，{{ captions[forloop.index0] }}"></div>
  {% endfor %}
  </div>
{% endfor %}
</div>

双色薄壁在 75° 视角下的误差从 20.67 升至 20.79。相邻层的材料颜色交替变化，即使法线完全相同，颜色信号本身仍可能产生混叠。

## 结论

手机支架横梁上的宽纹主要来自层内光照的高次谐波。在每层约 3 像素的尺度上，可以滤掉这些谐波，同时保留真实层距对应的基频。层距继续缩小时，远景纹理能保留分层质感，但也引入了参考图中没有的细节。剔除 8 组逐像素一致的结果后，剩余 56 个视图的平均误差从上一版的 7.85 增至 8.09。

本次接入 Bambu Studio 的方案只使用当前帧的几何和光照，在片元着色器中完成预过滤，既不抖动相机，也不保存历史帧。对于包含大量短路径的交互预览，这样可以避免重复处理几何。逐样本着色和静态多帧累积作为独立实验，用于比较真实采样能恢复多少细节。

## 参考资料

1. Matt Pharr、Wenzel Jakob、Greg Humphreys，[Sampling Theory](https://pbr-book.org/4ed/Sampling_and_Reconstruction/Sampling_Theory)，*Physically Based Rendering* 第 4 版，§8.1。采样、频谱折叠与重建滤波。
2. Eric Chan、Frédo Durand，[Fast Prefiltered Lines](https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-22-fast-prefiltered-lines)，*GPU Gems 2*，第 22 章。屏幕空间线条的预过滤。
3. OpenGL 4 参考手册，[glMinSampleShading](https://docs.gl/gl4/glMinSampleShading)。多重采样下的逐样本着色控制。
4. Lei Yang、Shiqiu Liu、Marco Salvi，[A Survey of Temporal Antialiasing Techniques](https://research.nvidia.com/labs/rtr/publication/yang2020survey/)，2020。时间抗锯齿中的样本累积、重投影与历史有效性判断。
5. 本站相关文章，[实时渲染中的抗锯齿（一）：采样理论](/zh/rtr-aa-1/)和[实时渲染中的抗锯齿（二）：抗锯齿算法](/zh/rtr-aa-2/)。
