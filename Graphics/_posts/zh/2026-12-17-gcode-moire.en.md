---
series: graphics
series_order: 7
title: "Moiré: Sampling and Filtering in Bambu Studio’s G-code Preview"
lang: en
date: 2026-12-17
permalink: /en/gcode-moire/
zh_link: /zh/gcode-moire/
excerpt: "Why do print layers three pixels apart produce bands nearly 200 pixels wide? A RenderDoc capture of a phone stand shows how lighting aliases in Bambu Studio and what it costs to filter it."
comparisons:
  - [wall, Rectangular thin wall, 5, "15.73", "4.91"]
  - [cylinder, Cylinder, 35, "9.78", "2.23"]
  - [sphere, Sphere, 35, "9.06", "5.47"]
  - [vase, Spiral vase, 35, "10.69", "7.55"]
  - [plate, Dense infill in a flat plate, 75, "6.50", "5.82"]
  - [gyroid, Gyroid infill, 35, "11.96", "8.75"]
  - [variable, Thin wall with variable layer height, 5, "14.96", "5.68"]
  - [colors, Thin wall with alternating colors, 75, "20.67", "20.79"]
tags:
  - Anti-Aliasing
  - OpenGL
  - 3D Printing
---

<a href="{{ page.zh_link | relative_url }}" class="btn">中文版</a>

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

Moiré appears as broad bands when two periodic patterns overlap. In Bambu Studio’s G-code preview, one pattern comes from the shading of the extruded material. The other comes from the screen’s pixel grid.

<div class="moire-strip" tabindex="0" aria-label="Original preview, scroll horizontally"><img src="/assets/imgs/gcode-moire/moire.png" alt="Broad green bands curve across horizontal print layers on the crossbar of a phone stand"></div>

The phone stand above has 702 layers, each 0.2 mm high. The extrusion paths across the crossbar run almost horizontally, yet curved bands of light and dark span dozens of layers. Moving the camera closer changes both the spacing and the direction of the bands.

Reducing the contrast between layers suppresses the bands. Too much smoothing makes adjacent layers hard to distinguish. To measure both effects, I tracked the low-frequency peak in the image spectrum and the contrast at the actual layer spacing.

* TOC
{:toc}

## How the preview shades an extrusion

I replayed this 1538 × 1037 frame in RenderDoc, a graphics debugger. The capture used 4× multisample anti-aliasing (MSAA), which tests triangle coverage at four positions per pixel. I replaced the surface normal used for lighting with a constant vector, leaving the geometry and depth test intact. The curved bands disappeared, pointing to shading as their main source.

In the advanced G-code viewer, the vertex shader `gcode.vs` builds a diamond-shaped cross section along each path. The four vertex normals point up, down, left and right. After rasterization, the fragment shader `gcode.fs` normalizes the interpolated normal and evaluates diffuse and specular lighting. Moving up a vertical wall, the normal turns from downward to outward to upward over the height of one layer. The cycle repeats on the next layer.

Let **a** and **b** be the unit normals at the ends of one edge of the diamond, t the interpolation parameter and **l** a unit vector pointing toward the light. Omitting light intensity and material coefficients, the diffuse term for a single directional light is

$$
N(t)=\frac{(1-t)\mathbf a+t\mathbf b}{\lVert(1-t)\mathbf a+t\mathbf b\rVert},\qquad
L(t)=\max(0,N(t)\cdot\mathbf l).
$$

Normalization, clamping the diffuse term at zero and adding specular highlights give the brightness profile a shape more complex than a sine wave. It contains higher harmonics. With conventional MSAA, several coverage samples within the same triangle can share one fragment shader result. Increasing the coverage sample count alone does little to resolve these lighting variations.

## Layer spacing and alias frequency

Consider a small patch of nearly horizontal layers. Sample it vertically, with y measured in pixels. If the projected layer spacing is p pixels, the local brightness has the Fourier series

$$
L(y)=A_0+\sum_{k=1}^{\infty} A_k\cos\left(2\pi\frac{k}{p}y+\phi_k\right).
$$

A₀ is the mean brightness. The fundamental repeats once per layer at a frequency of 1/p cycles per pixel. The kth harmonic repeats k times per layer at k/p cycles per pixel, with amplitude Aₖ and initial phase φₖ.

At one sample per pixel, the Nyquist frequency is 0.5 cycles per pixel. Higher frequencies fold back into the range below this limit. Cosines with the same initial phase and frequencies that differ by an integer have identical values at integer sample positions. The distance from k/p to the nearest integer therefore gives the alias frequency. Its reciprocal gives the band spacing whenever the frequency is nonzero.

$$
f_{\mathrm{alias}}=\left|\frac{k}{p}-\operatorname{round}\left(\frac{k}{p}\right)\right|,\qquad
T_{\mathrm{alias}}=\frac{1}{f_{\mathrm{alias}}}.
$$

In a close-up of the crossbar, the dominant layer periods measured 3.007, 2.985 and 2.960 pixels on the left, in the center and on the right. At the center, the fundamental is about 0.335 cycles per pixel, below Nyquist. The third harmonic reaches 3/2.985 ≈ 1.005 cycles per pixel. It folds down to roughly 0.005 cycles per pixel, producing bands about **199 pixels apart**.

At exactly three pixels per layer, every sample catches the third harmonic at the same phase. It contributes a constant brightness offset. Under perspective projection, the spacing varies continuously across the surface. The phase of the alias varies with it, tracing curved bands across the crossbar.

<div id="moire-demo" lang="en">
  <label for="moire-pitch">Projected layer spacing <output for="moire-pitch">2.98 px</output></label>
  <input type="range" id="moire-pitch" min="2.80" max="3.20" step="0.01" value="2.98">
  <div data-period aria-live="polite"></div>
  <canvas aria-label="Horizontal samples of the combined signal, third harmonic and fundamental, from top to bottom"></canvas>
  <small>The three rows show the combined signal, the third harmonic and the fundamental, sampled horizontally. Move the slider from 2.98 to 3.02 pixels and watch the bands as the spacing crosses 3 pixels.</small>
</div>
<script defer src="/assets/js/gcode-moire.js"></script>

## Prefiltering the lighting along an extrusion

A box filter averages brightness over the pixel footprint. If the pixel covers the interval [a,b] on the cross section and F is an antiderivative of the brightness function L, the average is

$$
\bar L=\frac{1}{b-a}\int_a^b L(x)\,dx=\frac{F(b)-F(a)}{b-a}.
$$

A prefiltered 2D line typically uses the distance from the pixel to the line segment to estimate coverage. An extrusion has a 3D cross section. The viewing direction and occlusion by neighboring layers also determine which interval to integrate.

### Projecting the cross section

From the side, layer height largely determines the spacing on an outer wall. From above, the width and spacing of adjacent paths dominate the pattern on the top surface.

Project three unit vectors onto the screen, one tangent to the path, one across it and one vertical. Denote their projections by **T**, **S** and **U**. Let **n** be a screen-space unit vector perpendicular to **T**, w the extrusion width and h the layer height. Along **n**, the two diagonals have projected lengths W and H.

$$
W=w\,|\mathbf S\cdot\mathbf n|,\qquad
H=h\,|\mathbf U\cdot\mathbf n|,\qquad
p\approx\max(W,H).
$$

The larger of the two projections gives the span of the diamond in this direction. For tightly packed paths, that span approximates the period p. Sparse infill usually has wider spacing.

### How much of each face is visible?

The first version used two-point Gauss–Legendre quadrature to estimate the average brightness of each sloping face. With the endpoints mapped to 0 and 1, I averaged the lighting at 0.5 ± 1/(2√3), then weighted each face by its projected area. Thin walls looked too bright when viewed from high above because the integral included portions hidden by adjacent layers.

When W > H, the face toward the camera spans approximately (W+H)/2 on screen. On a thin vertical wall, neighboring layers are only H apart. The visible fraction of the face is therefore approximately

$$
r=\frac{H}{(W+H)/2}=\frac{2H}{W+H}.
$$

For vertically stacked wall paths, the shader integrates only this visible interval. On sloping walls, adjacent contours shift sideways, so the estimate can understate the visible fraction. The default mode limits the brightness correction as the camera elevation increases. The stronger mode relaxes that limit.

## Image quality with local integration and supersampling

Averaging over a whole layer gives its center and edges the same brightness. I tested three ways to preserve the difference on the same set of paths. The letters match the labels in the figures.

- **Local integration (B)** approximates the diffuse profile with a piecewise linear function. Its piecewise quadratic antiderivative gives the average over the pixel footprint.
- **Layer boundary reconstruction (C)** adds a dark stripe spanning 14% of the period to the mean lighting. The shader weights the stripe by pixel coverage and subtracts the mean contribution over one period to preserve overall brightness. BC applies the same stripe to the locally integrated result.
- **Temporal accumulation (D)** samples a different position within each pixel on successive frames and averages the results.

### How the reference images were made

The reference image estimates the average color over each pixel. I kept the camera and field of view fixed, rendered the original shading at higher resolution with the filters under test disabled, then averaged each block of pixels separately in R, G and B. This is spatial supersample anti-aliasing (SSAA).

For the **6×6 reference** in the gallery below, the target image is 256 × 256. Scaling each axis by six gives a 1536 × 1536 render. Each block of six rows and six columns contributes 36 samples to a single output pixel. The resulting 256 × 256 image has the same dimensions as the test image.

| Experiment | Reference grid | Render size | Samples per output pixel |
|:---|:---|:---|---:|
| 48 views comparing algorithms | 8×8 | 2048 × 2048 | 64 |
| 64 views testing the preview filter | 6×6 | 1536 × 1536 | 36 |

The two experiments use different views and reference sampling rates. Error values are comparable within each experiment.

### Reading the figure labels

B, C and D are labels from the test program. The number after D counts frames. In the synthetic tests, D4 takes one sample per pixel in each of four frames. With 4× sample shading, the shader evaluates lighting at four sample positions in one frame. The two methods have similar shading budgets but process the geometry a different number of times.

| Label | Sampling method |
|:---|:---|
| Raw / Current | Original single sample / whole-layer prefilter used as the baseline for this experiment |
| B / C / BC | Local integration / reconstructed boundaries / both |
| D4 / D8 | Jitter the projection each frame and average four or eight frames |
| BCD4 | Apply B+C to each frame, then average four frames |
| Spatial4 | Double both dimensions and average each 2×2 block |
| MSAA / MSCurrent | Conventional 4× MSAA / 4× MSAA with whole-layer prefiltering |
| Sample4 / Sample8 | 4× sample shading in one frame / two Sample4 frames offset horizontally by −1/8 and +1/8 pixel |
| Ref | Render at eight times the resolution on each axis and downsample to the target size |

### Sample positions across frames

With a stationary camera, repeated draws sample the same part of each layer. To cover different positions within a pixel, the test program jitters the projection matrix by less than half a pixel along each axis per frame. Each square below represents one pixel. The center marks zero offset and the numbers indicate frame order.

<div style="display:flex;justify-content:center;gap:1em;flex-wrap:wrap;margin:1em 0">
<div style="flex:1 1 150px;max-width:230px;text-align:center"><strong>D4 · 4 frames</strong>
<svg viewBox="0 0 176 176" role="img" aria-label="D4 projection offsets numbered by frame" style="display:block;width:100%">
<rect x="8" y="8" width="160" height="160" fill="#f5faf8" stroke="#72958a"/>
<path d="M48 8v160 M8 48h160" stroke="#d0dfdb"/>
<path d="M88 8v160 M8 88h160" stroke="#789c90"/>
<path d="M128 8v160 M8 128h160" stroke="#d0dfdb"/>
<g transform="translate(68 148)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">1</text></g>
<g transform="translate(148 108)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">2</text></g>
<g transform="translate(28 68)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">3</text></g>
<g transform="translate(108 28)"><circle r="8" fill="#00684f"/><text text-anchor="middle" y="3.5" font-size="10" fill="white">4</text></g>
</svg></div>
<div style="flex:1 1 150px;max-width:230px;text-align:center"><strong>D8 · 8 frames</strong>
<svg viewBox="0 0 176 176" role="img" aria-label="D8 projection offsets numbered by frame" style="display:block;width:100%">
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

For horizontal layers, brightness varies mainly in the vertical direction. A regular 2×2 grid gives four points but only two distinct heights. D4 staggers the points at vertical offsets of −3/8, −1/8, 1/8 and 3/8 pixel in sequence. D8 divides each axis into eight intervals and places one point in each row and each column.

Let Δᵢ be the projection offset for frame i and Cᵢ the resulting pixel color. Averaging N frames with equal weights gives

$$
\bar C(x,y)=\frac{1}{N}\sum_{i=1}^{N} C_i(x,y;\Delta_i),\qquad N\in\{4,8\}.
$$

### Static accumulation and real-time TAA

D4 and D8 use static temporal supersampling, a form of temporal anti-aliasing (TAA). Each pixel gathers samples over several frames. The key distinction from typical real-time TAA is **what happens to those samples when the camera moves**.

After a camera rotation, a pixel that showed the crossbar may now show the background. Real-time TAA typically uses motion vectors or camera matrices to locate the current surface point in the previous frame. This step is called reprojection. The renderer then checks whether that point was visible and decides how much weight to give its previous color. Simply averaging the old and new colors at the same screen position would leave a green ghost of the crossbar on the background.

The offline tests averaged four or eight frames. The interactive prototype used D8. After the camera had been still for 200 ms, each redraw added one sample. **Redrawing stopped after eight frames.** Moving the camera immediately discarded the accumulated samples. Once the view settled, accumulation started over, eliminating the need for reprojection and history validation.

The anti-moiré switch in my Bambu Studio build controls only the single-frame prefilter. The fragment shader adjusts lighting according to the projected layer spacing in the current view. It works while the camera moves and reads no previous frames.

### Thin-wall detail

The figure shows a rectangular thin wall at 2.4× magnification. The first row compares how the filters render layer boundaries. The next two rows compare temporal accumulation with sampling multiple positions in one frame.

<div class="moire-strip" tabindex="0" aria-label="Fifteen thin-wall renderings"><img loading="lazy" src="/assets/imgs/gcode-moire/wall_5_2.4.png" alt="A thin wall at 2.4× magnification with local integration, reconstructed boundaries, temporal accumulation and sample shading"></div>

The test program generated extrusion segments directly and reused the G-code shaders, omitting end caps and seams. I rendered six orthographic views of each of eight models, for 48 views in total. With an orthographic projection, parallel segments of equal length project to the same length at any depth, making layer spacing easier to control.

**Mean absolute error (MAE)** measures the difference from the reference. For each pixel on the model, I took the absolute difference in each RGB channel, then averaged over channels, pixels and views. Each channel ranges from 0 to 255. Lower values indicate a closer match.

**Wall gradient** measures local contrast. Inside the thin wall, I computed the horizontal and vertical derivatives of the green channel and averaged the magnitude of the resulting gradient. The reference value is **10.84**. Excessive smoothing tends to lower this metric, while aliasing can raise it.

| Method | MAE ↓ | Wall gradient |
|:---|---:|---:|
| Single sample | 9.56 | 17.87 |
| Whole-layer prefilter | 6.44 | 7.70 |
| B · Local integration | 6.07 | 8.99 |
| C · Boundary reconstruction alone | 7.73 | 1.71 |
| B+C | 6.04 | 10.01 |
| D4 | 2.74 | 11.41 |
| D8 | 1.51 | 10.95 |
| B+C+D4, full pixel footprint | 3.77 | 7.36 |
| B+C+D4, reduced footprint | 2.71 | 11.33 |
| 4× sample shading | 2.74 | 11.41 |

B+C raised the wall gradient from 7.70 with whole-layer averaging to 10.01. D8 had the lowest MAE and came closest to the reference gradient.

The **footprint** is the area averaged by one sample. In B+C+D4, integrating over the full pixel width at each of four positions and then averaging the results smooths the layers twice. Splitting the pixel area among N samples gives each sample a characteristic width of 1/√N pixels. For D4, halving the integration width reduced MAE from 3.77 to 2.71, close to the 2.74 measured for D4 alone.

## The cost of sample shading and temporal accumulation

Both 4× sample shading and D4 produced an MAE of 2.74. To isolate the cost of processing geometry multiple times, I subdivided straight paths from 724 to 370,688 segments while keeping the wall area, layer count and camera fixed. The table shows the cost of producing one 1024 × 1024 output image after subdivision on an RTX 3060 Ti. GPU times are medians of 15 runs after warm-up.

| Method | Vertex invocations (millions) | Fragment invocations (millions) | GPU time |
|:---|---:|---:|---:|
| 4× MSAA with whole-layer prefilter | 2.97 | 6.54 | 1.058 ms |
| 4× sample shading | 2.97 | 8.80 | 1.071 ms |
| 2× resolution on each axis, then downsample | 2.97 | 8.80 | 0.916 ms |
| D4 | 11.86 | 11.95 | 3.234 ms |
| D8 | 23.72 | 23.89 | 6.703 ms |

Sample shading reuses the MSAA sample positions and submits the model once. Compared with 4× MSAA and whole-layer prefiltering, it increased fragment invocations by about 35% while keeping vertex invocations unchanged. GPU time rose by 0.013 ms. D8 spread the work across eight frames, processing the geometry each time for nearly 24 million vertex invocations in total.

The RenderDoc capture of the phone stand already used 4× MSAA. For D4 and D8 below, I kept MSAA enabled, jittered only the G-code geometry and averaged four or eight replays. Sample4 interpolated normals at each sample position in a single frame. The mean and standard deviation in the figure come from the green channel of the same region on the crossbar.

<div class="moire-strip" tabindex="0" aria-label="Eight replays of the phone stand"><img loading="lazy" src="/assets/imgs/gcode-moire/phone.png" alt="Crossbar crops comparing MSAA, whole-layer averaging, local integration, reconstructed boundaries, their combination, sample shading, D4 and D8"></div>

## A single-pass filter for Bambu Studio

Many short paths in a sliced model cover only a few pixels each. To avoid resubmitting those paths, I kept the existing geometry and draw calls and used the projected layer spacing to decide which lighting frequencies to retain in the fragment shader.

### Reconstructing the fundamental at close range

Near three pixels per layer, the second and higher harmonics exceed the Nyquist frequency. Keeping the mean and the fundamental gives the following approximation after a one-pixel-wide box filter, where φ is the phase within a layer measured in cycles.

$$
L_{\mathrm{band}}(\phi)=\bar L+
\frac{\sin(\pi/p)}{\pi/p}
\left[a\cos(2\pi\phi)+b\sin(2\pi\phi)\right].
$$

The sinc factor sin(π/p) / (π/p) describes how much the box filter attenuates the fundamental. The shader estimates a from the brightness difference between the side ridge and the layer mean, and b from the vertical component of the light direction. It derives φ from the interpolated normal before normalization and compensates for the projected shift of the ridge at oblique angles.

In a side view, the shader gradually restores the fundamental as spacing increases from 2 to 2.85 pixels. From 4 to 7 pixels it blends back to the original shading. I chose both transition ranges empirically.

### Texture at a distance

Below two pixels per layer, even the fundamental aliases. The distant-wall mode generates a low-contrast texture from the model-space Z coordinate and blends between adjacent scales as the camera zooms. The pattern stays fixed to the model, but its spacing no longer tracks individual print layers. To inspect a specific layer, turn off `Show fine texture on distant walls` and zoom in.

### Measuring the bands on the phone stand

<div class="moire-strip" tabindex="0" aria-label="Close and distant views before and after filtering"><img loading="lazy" src="/assets/imgs/gcode-moire/comparison_phone.png" alt="From top to bottom, close views before and after filtering and distant views with texture off and on"></div>

The first two rows show the close-up before and after filtering. The last two show the distant view with the texture off and on. For the close-up, I scaled the projected paths in the capture by 2.95× to reproduce a spacing of about three pixels per layer.

I selected regions on the left, in the center and on the right of the crossbar. For each column of the green channel, I subtracted its mean and applied a Hann window. The window tapers both ends toward zero to reduce spectral leakage from abrupt boundaries. I then took the Fourier transform of each column and averaged the magnitude spectra. The largest amplitude between 0.005 and 0.097 cycles per pixel measures the strength of the broad bands.

| Region | Layer period before and after | Low-frequency peak | Fundamental amplitude |
|:---|---:|---:|---:|
| Left | 3.007 px | 3.19 → 0.34 | 40.70 → 24.76 |
| Center | 3.027 px | 3.32 → 0.38 | 42.58 → 24.86 |
| Right | 3.041 px | 3.35 → 0.37 | 42.48 → 24.91 |

The low-frequency peak fell by 88–89% across the three regions. The dominant layer period stayed the same. In the center, the fundamental amplitude dropped from 42.58 to 24.86, retaining about 58% of the original contrast.

## Performance of the fragment shader filter

The vertex shader still generates the same diamond cross section. The CPU stores a wall flag in the fourth component of the existing path texture and passes three settings before drawing. The fragment shader adds one fetch for width and height, estimates the projected span with screen-space derivatives and selects the lighting integral and layer reconstruction based on spacing. Draw calls and render targets stay unchanged.

I compared the original shader with the default version that includes fundamental reconstruction and distant-wall texture. The tests ran on an RTX 3060 Ti at 1920 × 1080 with 4× MSAA. I randomized the order within each round and took the median of 31 rounds after nine warm-up rounds. The timings cover clearing the framebuffer and drawing the paths.

| Segments | Spacing (px) | Original (ms) | Filtered (ms) | Increase (ms) |
|---:|---:|---:|---:|---:|
| 724 | 1 | 0.0297 | 0.0645 | 0.0348 |
| 724 | 3 | 0.0993 | 0.2263 | 0.1270 |
| 370,688 | 1 | 0.7885 | 0.7895 | 0.0010 |
| 370,688 | 3 | 0.9667 | 0.9820 | 0.0153 |
| 370,688 | 8 | 1.3875 | 1.3906 | 0.0031 |

At three pixels per layer, hardware counters recorded the following invocation counts. Enabling the filter left both counts unchanged.

| Segments | Vertex shader invocations | Fragment shader invocations |
|---:|---:|---:|
| 724 | 5,792 | 1,815,522 |
| 370,688 | 2,965,504 | 3,089,396 |

At the same screen coverage, subdivision multiplied vertex invocations by 512 and fragment invocations by about 1.7. The extra time spent on filtering fell from 0.1270 ms to 0.0153 ms.

The GPU can overlap geometry processing for some primitives with fragment shading for others. A preview with many short paths puts more pressure on vertex processing and primitive assembly. When the fragment stage has capacity to spare, much of the extra lighting work can run in parallel. The cost is more visible when a few long paths cover a large area. With 724 segments at three pixels per layer, draw time rose from 0.0993 ms to 0.2263 ms.

## Regression tests across eight models

Each output pixel in the 6×6 reference averages 36 high-resolution samples. I tested eight views of each model, including both orthographic and perspective projections. Of the 64 views, the default filter reduced MAE in 55. Eight zoomed-in views were pixel-identical with and without filtering. One view of the two-color wall showed a small increase in error.

The table reports mean absolute error over the seven remaining views per model after excluding the identical close-up. Gyroid infill tests paths whose direction and spacing vary as the slicer intersects a continuously curved surface.

| Model | Filter off | Default | Stronger filtering at steep angles |
|:---|---:|---:|---:|
| Rectangular thin wall | 9.02 | 4.03 | 4.13 |
| Cylinder | 7.74 | 3.54 | 3.63 |
| Sphere | 9.40 | 6.54 | 10.49 |
| Spiral vase | 11.73 | 8.67 | 11.26 |
| Dense infill in a flat plate | 8.45 | 6.23 | 8.33 |
| Gyroid infill | 13.22 | 10.17 | 10.42 |
| Variable layer height | 8.58 | 4.22 | 4.34 |
| Alternating layer colors | 23.29 | 21.35 | 22.06 |

On the sphere, stronger filtering at steep angles produced an MAE of 10.49, above both the default filter (6.54) and the unfiltered result (9.40). Near the top of the sphere, the radius changes more from one layer to the next. The vertical-wall approximation becomes less accurate there.

Each row shows one orthographic view with filtering off, with the default filter and with 6×6 supersampling. The numbers beside the model name give the MAE before and after filtering for that view. The images retain their original resolution. Scroll horizontally on narrow screens.

<div class="moire-gallery" tabindex="0" aria-label="Eight model comparisons, scroll horizontally">
{% assign modes = "off,on,ref" | split: "," %}
{% assign captions = "Filter off,Default filter,6×6 reference" | split: "," %}
{% for model in page.comparisons %}
  <div class="moire-caption"><strong>{{ model[1] }} · {{ model[2] }}°</strong><span>MAE {{ model[3] }} → {{ model[4] }}</span></div>
  <div class="moire-row">
  {% for mode in modes %}
    {% capture img_path %}/assets/imgs/gcode-moire/models/{{ model[0] }}-{{ mode }}.png{% endcapture %}
    <div>{{ captions[forloop.index0] }}<img loading="lazy" width="256" height="256" src="{{ img_path }}" alt="{{ model[1] }}, {{ captions[forloop.index0] }}"></div>
  {% endfor %}
  </div>
{% endfor %}
</div>

At 75°, the two-color wall’s MAE rose from 20.67 to 20.79. The material color alternates between layers, so the color signal itself can alias even when the normals are identical.

## Conclusions

Higher harmonics in the lighting profile account for most of the broad bands on the phone stand. At roughly three pixels per layer, the shader can remove these harmonics while keeping the fundamental at the true layer spacing. Farther away, the texture preserves the impression of layers at the cost of introducing detail absent from the reference. Across the 56 views that changed, mean error rose from 7.85 in the previous version to 8.09.

The filter I integrated into Bambu Studio uses only the current frame’s geometry and lighting. It runs in the fragment shader without camera jitter or frame history, avoiding repeated geometry processing during interaction. The separate sample shading and static accumulation experiments show how much detail additional samples can recover.

## References

1. Matt Pharr, Wenzel Jakob and Greg Humphreys, [Sampling Theory](https://pbr-book.org/4ed/Sampling_and_Reconstruction/Sampling_Theory), *Physically Based Rendering*, 4th ed., §8.1. Sampling, aliasing and reconstruction filters.
2. Eric Chan and Frédo Durand, [Fast Prefiltered Lines](https://developer.nvidia.com/gpugems/gpugems2/part-iii-high-quality-rendering/chapter-22-fast-prefiltered-lines), *GPU Gems 2*, chapter 22. Prefiltering lines in screen space.
3. OpenGL 4 Reference Pages, [glMinSampleShading](https://docs.gl/gl4/glMinSampleShading). Controlling sample shading with multisampling.
4. Lei Yang, Shiqiu Liu and Marco Salvi, [A Survey of Temporal Antialiasing Techniques](https://research.nvidia.com/labs/rtr/publication/yang2020survey/), 2020. Temporal accumulation, reprojection and history validation.
5. Related articles in this series include [Sampling Theory](/en/rtr-aa-1/) and [Anti-Aliasing Algorithms (in Chinese)](/zh/rtr-aa-2/).
