# WebGPU in Chrome 159 on Apple M3 Pro, and the rendering techniques to build on it

Researched 2026-12-22. Read from: W3C WebGPU and WGSL specs, Chrome "New in WebGPU" posts 113-160, Dawn and Chromium source at the Chrome 159.0.8154.113 commit (Dawn 0538bada48ba), Apple Metal tables and talks, papers and SDK source (section 17).

Evidence marks. No mark = read in one of those sources. **(est.)** = estimated or scaled to our GPU. **(own)** = our derivation; "CPU-checked" = a small CPU program confirmed it. **(gk)** = general knowledge, not re-checked.
**No GPU timing was run for this dossier. Every millisecond figure for our machine is (est.)**; replace it with a timestamp query as soon as the pass exists.

Target: Apple M3 Pro, 14 GPU cores, 18 GB unified, 150 GB/s, macOS 26.3.1, display 3024x1964 at 254 ppi, up to 120 Hz, 1000 nits sustained / 1600 peak HDR, 600 nits max SDR.

## 1. Decisions first
1. Render at **1416x920 (1.303 MP)**, upscale temporally to a **2268x1473 canvas (75 %)**, let CSS stretch it to full size. Upscaling to native 3024x1964 costs about 3.1 ms instead of 1.75 ms (est.). HUD text goes in DOM on top, so it stays sharp.
2. One command buffer and one `queue.submit` per frame. Every WebGPU pass is one Metal encoder; aim for under ~30 passes in total (est.).
3. Reversed-Z, infinite far plane, plain `depth32float`, near 0.1 m. Do not use `depth32float-stencil8` for the main depth.
4. **There is no multi-draw-indirect on Mac, not even with flags.** Cull on the GPU, compact visible triangles into one index buffer, issue one `drawIndexedIndirect` per pipeline.
5. All indirect arguments of a frame live in **one** buffer. Chrome validates every indirect draw with an injected compute pass per buffer.
6. Do not add `STORAGE_BINDING` "just in case". On M3 it switches off lossless texture compression for that texture.
7. HDR canvas: `rgba16float` + `display-p3-linear` + `toneMapping: {mode:'extended'}`. Value 1.0 is SDR white. Tone map with the GT7 operator at peak `P = 2.5 * headroom`, output times 0.4 (section 15.17). Ship a brightness-calibration slider: normal web pages cannot read the headroom.
8. GI: rays through a 2.5D city height field (section 15.2) into screen probes (16 px, 8x8 directions) plus camera-centred world probes. No per-pixel ReSTIR GI by default: published costs scale to 6-7 ms here.
9. Sun visibility for GI hits, fog and far distance from a precomputed **shadow-height map**: one texture read per query (section 15.3).
10. Use `f16` for colours, normals, BRDF, filters. Keep `f32` for positions, depth, UVs into large textures, and luminance in cd/m2.
11. Per-draw and per-dispatch constants through immediates (64 bytes); bigger blocks through one uniform buffer with dynamic offsets.
12. Never depend on `chromium-experimental-*`: they appeared in our feature list only because the measured Chrome runs with unsafe WebGPU enabled.

## 2. What ordinary Chrome 159 has and what it does not
| Item | Status on Apple Silicon | Consequence |
|---|---|---|
| All measured features without the `chromium-experimental` prefix | Shipped, no flag | Still feature-detect each one |
| Bindless (`chromium-experimental-sampling-resource-table`) | Needs `--enable-unsafe-webgpu`; draft API; on Metal it throws in compute passes | Use texture arrays and atlases |
| `chromium-experimental-subgroup-matrix`, timestamps inside passes | Needs `--enable-unsafe-webgpu` | Dev experiments only |
| Multi-draw indirect | Disabled in Dawn's Metal backend (crbug 393183837), flag or not | GPU index compaction |
| WGSL `fragment_depth` extension | Chrome's 157-160 post says temporarily disabled (crbug 571186739), yet we measured it | Detect with `navigator.gpu.wgslLanguageFeatures.has('fragment_depth')` |
| Precise timestamps, `memoryHeaps`, shader option `strictMath` | `--enable-webgpu-developer-features` or unsafe flag | Dev machines only |
| Display headroom value (`ScreenDetailed.hdrHeadroom`) | Experimental flag plus window-management permission | Calibration slider |
| Tile shading, programmable blending, framebuffer fetch, mesh shaders, hardware ray tracing, sparse textures, async-compute queue | Not exposed to the web | G-buffer must be stored and re-read; rays are our own compute |

Correct feature strings are `"texture-formats-tier1"` and `"texture-formats-tier2"` (the Chrome 142 post misprints them).

Dev launch flags: `--enable-webgpu-developer-features`; `--enable-dawn-features=dump_shaders,disable_robustness,use_user_defined_labels_in_backend` (pick what you need; `disable_robustness` shows what index clamping costs); `--disable-domain-blocking-for-3d-apis --disable-gpu-process-crash-limit` while testing device loss. Xcode capture: also `--disable-gpu-sandbox`, `MTL_CAPTURE_ENABLED=1`, attach to the GPU process.

## 3. Device creation and limits
```js
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
const WANT = ['shader-f16','subgroups','subgroup-size-control','timestamp-query','indirect-first-instance',
  'texture-formats-tier2','rg11b10ufloat-renderable','bgra8unorm-storage','float32-filterable','float32-blendable',
  'texture-compression-bc','texture-compression-astc','depth-clip-control','clip-distances','primitive-index',
  'dual-source-blending','texture-component-swizzle','atomic-vec2u-min-max'];
const LIMITS = ['maxStorageTexturesPerShaderStage','maxSampledTexturesPerShaderStage','maxStorageBuffersPerShaderStage',
  'maxColorAttachmentBytesPerSample','maxComputeWorkgroupStorageSize','maxComputeInvocationsPerWorkgroup',
  'maxComputeWorkgroupSizeX','maxComputeWorkgroupSizeY','maxStorageBufferBindingSize','maxBufferSize',
  'maxTextureDimension2D','maxTextureArrayLayers','maxInterStageShaderVariables',
  'maxDynamicUniformBuffersPerPipelineLayout','maxDynamicStorageBuffersPerPipelineLayout'];
const device = await adapter.requestDevice({            // consumes the adapter: re-request it after a loss
  label: 'main',
  requiredFeatures: WANT.filter(f => adapter.features.has(f)),
  requiredLimits: Object.fromEntries(LIMITS.map(k => [k, adapter.limits[k]])) });
```

You get the **default** unless you ask, even if the adapter supports more.

| Limit | Default | Here | | Limit | Default | Here |
|---|---|---|---|---|---|---|
| storage textures / stage | 4 | 8 | | texture 2D size | 8192 | 16384 |
| sampled textures / stage | 16 | 48 | | texture 3D size | 2048 | 2048 |
| samplers / stage | 16 | 16 | | array layers | 256 | 2048 |
| storage buffers / stage | 8 | 10 | | buffer size | 256 MiB | up to 4 GiB - 4 |
| uniform buffers / stage | 12 | 12 | | storage binding size | 128 MiB | up to 4 GiB - 4 |
| colour bytes / sample | 32 | 128 | | uniform binding size | 64 KiB | 64 KiB |
| workgroup storage | 16 KiB | 32 KiB | | bind groups | 4 | 4 |
| invocations / workgroup | 256 | 1024 | | dynamic uniform / storage buffers | 8 / 4 | 10 / 8 |
| workgroup size x,y | 256 | 1024 (z 64) | | immediate bytes | 64 | 64 |
| workgroups / dimension | 65535 | 65535 | | inter-stage variables | 16 | 28 |

Alignments: uniform and storage dynamic offset 256; `bytesPerRow` 256 (buffer-texture copies); query resolve offset 256; `mappedAtCreation` size 4. Vertex buffers 8, attributes 16 (30 here), stride 2048.

## 4. WGSL header and language notes
```wgsl
enable f16; enable subgroups; enable subgroup_size_control; enable primitive_index;
enable clip_distances; enable dual_source_blending; enable atomic_vec2u_min_max;   // each needs its device feature
requires readonly_and_readwrite_storage_textures, immediate_address_space, subgroup_id, linear_indexing,
         buffer_view, uniform_buffer_standard_layout;                                // documentation of use; no device feature
```
- `uniform_buffer_standard_layout`: arrays in uniform buffers no longer need 16-byte strides.
- `linear_indexing`: built-ins `global_invocation_index`, `workgroup_index`. `swizzle_assignment`: `v.xy = a;`. `texture_and_sampler_let`: `let t = myTexture;`.
- `buffer_view`: `var<storage> raw: buffer;` then `bufferView<T>(&raw, byteOffset)`, `bufferArrayView<array<T>>(&raw, byteOffset, count)`, `bufferLength(&raw)`. Good for one big scene buffer with mixed record types.
- 64-bit min/max: `var<storage, read_write> v: array<atomic<vec2u>>; atomicStoreMax(&v[i], vec2u(payload, depthBits));` Component 1 is the most significant word. No return value and no atomic load: bind the buffer as `array<vec2u>` in the next pass. With reversed-Z use `atomicStoreMax`.
- All barriers (`workgroupBarrier`, `storageBarrier`, `textureBarrier`) act **within one workgroup only**. Storage atomics are relaxed. A single-dispatch mip chain where "the last workgroup finishes the small mips" (AMD SPD) is therefore not legal WGSL: use two dispatches (mips 1-6 from 64x64 tiles, then the rest).
- `var<workgroup>` is zero-filled at every dispatch: keep it small. Index clamping (robustness) stays on for buffers and arrays; the compiler drops it only where it can prove the range, e.g. `i & 63u`.
- Subgroup built-ins: `subgroupAdd/Mul/Min/Max/And/Or/Xor`, `subgroupExclusiveAdd/InclusiveAdd` (and Mul), `subgroupAll/Any/Elect`, `subgroupBroadcast(v, constId)`, `subgroupBroadcastFirst`, `subgroupShuffle/ShuffleXor/ShuffleUp/ShuffleDown`, `subgroupBallot`, `quadBroadcast`, `quadSwapX/Y/Diagonal`. Calls must be in uniform control flow, judged per subgroup since Chrome 145; silence a false report with `diagnostic(off, subgroup_uniformity);`.
- Avoid `/` and `%` on `u32` by a non-constant value: Dawn replaces both with a slower safe version on macOS before 26.6.1. Use shifts, masks or multiply by a reciprocal.
- `unpack2x16snorm/unorm` and `extractBits` are also emulated on this GPU: fine in vertex fetch, avoid in inner loops.
- `discard` demotes to a helper invocation: texture derivatives stay valid, but the shader keeps running, so `return` after it.
- Use `override` constants for shader variants. Each distinct value set is a separate Metal compile.
- Metal maths mode is "relaxed": do not rely on NaN or infinity tests. Clamp inputs instead.

## 5. Constants: immediates, dynamic offsets, bind groups
```js
const layout = device.createPipelineLayout({ bindGroupLayouts: [frameBGL, passBGL], immediateSize: 16 }); // multiple of 4, <= 64
pass.setPipeline(p);
pass.setImmediates(0, new Uint32Array([level, flags, w, h])); // (byteOffset, data, dataOffset?, size?) - last two in ELEMENTS for typed arrays
```
```wgsl
struct Push { level: u32, flags: u32, size: vec2u }
var<immediate> pc: Push;      // at most one per entry point; no arrays inside; mat4x4f is allowed
```
- Works on compute passes, render passes and render-bundle encoders. Survives `setPipeline`. Bundles do not inherit it and `executeBundles` clears it.
- Every 32-bit slot the shader uses must have been set before the draw or dispatch, otherwise validation fails.
- `queue.writeBuffer` runs **before** the next submitted command buffer, never between two passes of it. Writing the same uniform twice in a frame gives both passes the last value. Use immediates or different offsets.
- Dynamic offsets: `{binding:0, visibility, buffer:{type:'uniform', hasDynamicOffset:true, minBindingSize:N}}`, then `pass.setBindGroup(3, bg, [256 * i])`. Put all per-object blocks in one buffer and one `writeBuffer`.
- Bind groups by change rate: group 0 frame (camera, light lists, LUTs, samplers), 1 pass, 2 material set, 3 object. Create each group once, cache it by resource ids, rebuild only on resize or streaming. Dawn's Metal argument buffers are off by default (crbug 363031535), so every entry of a newly set group is encoded separately: keep unused bindings out.
- Write explicit bind-group layouts. `layout:'auto'` groups cannot be shared between pipelines, and auto layouts did not support depth textures with non-filtering samplers.

## 6. Texture formats
### 6.1 Storage access
| Access | Formats |
|---|---|
| Core, write-only or read-only | rgba8unorm/snorm/uint/sint, rgba16uint/sint/float, r32\*, rg32\*, rgba32\* |
| Core, read-write | r32uint, r32sint, r32float only |
| `bgra8unorm-storage` | bgra8unorm write-only |
| Tier 1 adds write-only / read-only | r8\*, rg8\*, r16uint/sint/float, rg16uint/sint/float, rgb10a2uint/unorm, **rg11b10ufloat**, and the new r16/rg16/rgba16 unorm + snorm |
| Tier 2 adds read-write (and enables tier 1) | r8unorm/uint/sint, r16uint/sint/**float**, rgba8unorm/uint/sint, rgba16uint/sint/**float**, rgba32uint/sint/float |
| Never read-write | rg8\*, rg16\*, rg32\*, rg11b10ufloat, rgb10a2\*, all snorm, 16-bit unorm/snorm, bgra8, any srgb |

```js
{ binding: 0, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'read-write', format: 'rgba16float', viewDimension: '2d' } }
```
```wgsl
@group(0) @binding(0) var img: texture_storage_2d<rgba16float, read_write>;   // textureLoad and textureStore
```
- Tier 1 also makes the snorm8 formats renderable and turns on `rg11b10ufloat-renderable` (render, blend, MSAA).
- 16-bit unorm/snorm: renderable and blendable, but sampled only as unfilterable float. rgb9e5ufloat: sample only.
- sRGB formats cannot be storage: create `rgba8unorm`, give it `viewFormats:['rgba8unorm-srgb']`, render or sample through the srgb view. This view change does not cost compression.
- `rg11b10ufloat`: 6-bit mantissa in R and G, 5-bit in B, so steps of 1.6 % and 3.1 %, no negatives, max about 65,000 (gk). Fine for scene colour, bloom and sky LUTs with dithering. Do not accumulate history in it.
- `texture-component-swizzle`: `tex.createView({swizzle:'rrr1'})`.

### 6.2 Attachment cost and recommended formats
Bytes per pixel against `maxColorAttachmentBytesPerSample`: rgba8/bgra8/rgb10a2/rg11b10 count as **8**, not 4; rgba16\* 8, r8 1, rg8 2, r16 2, rg16 4, r32 4, rg32 8, rgba32 16.

| Target | Format | Usage flags | Note |
|---|---|---|---|
| Main depth | depth32float | RENDER_ATTACHMENT + TEXTURE_BINDING | compressible |
| Albedo + material id | rgba8unorm, srgb view | same | |
| Normal (octahedral 10+10), roughness 10, 2 flag bits | rgb10a2unorm | same | |
| Motion vector (jitter removed) | rg16float | same | |
| Emissive or lit colour | rg11b10ufloat | same | G-buffer total 20 B/px with depth = 26 MB |
| GI, reflection, TAA history | rgba16float | STORAGE + TEXTURE_BINDING | read-write with tier 2 |
| AO | r8unorm | STORAGE + TEXTURE_BINDING | read-write with tier 2 |
| Depth pyramid, near and far | r32float x2 | STORAGE + TEXTURE_BINDING | read with `textureLoad` |
| City height | r16unorm: height = 60 m + v x 655.35 m | STORAGE + TEXTURE_BINDING | 1 cm steps; CN Tower top about 630 m above sea level (gk) |

## 7. Depth: reversed-Z, bias, sampling
```js
// right-handed view space looking down -Z, column-major, clip z in [0,1]; near n, infinite far; jx, jy = jitter in NDC units
const f = 1 / Math.tan(fovY / 2);
const P = [ f/aspect,0,0,0,   0,f,0,0,   -jx,-jy,0,-1,   0,0,n,0 ];      // ndc.z = n / distance
// pipeline: depthCompare: 'greater', depthWriteEnabled: true;  pass: depthClearValue: 0.0, depthLoadOp: 'clear', depthStoreOp: 'store'
```
`viewDistance = n / depth`; sky is `depth == 0`. With n = 0.1 m one depth step is 0.012 mm at 100 m, 0.07 mm at 1 km, 0.46 mm at 5 km (own, computed): z-fighting is no longer a range problem.

**Depth bias** (float formats): `bias = depthBias * 2^(exponent(max z in triangle) - 23) + depthBiasSlopeScale * maxSlope`, then clamped by `depthBiasClamp`; must be 0 for lines and points.
- Reversed-Z flips signs: pull a decal toward the camera with **positive** bias; push shadow casters away from the light with **negative** bias.
- A constant bias is not a constant distance. To pull by 2 cm you need 43,000 at 5 m, 10,700 at 20 m, 1,700 at 100 m, 430 at 400 m (own, computed). For road markings blend in the road shader, or offset the vertices in world space.
- Shadow casters: start at `depthBias:-2, depthBiasSlopeScale:-2.0` with reversed-Z (est.), and do the main work in the receiver with a normal offset of 1.5-2 shadow texels x sin(angle).

**Sampling.** Layout `texture:{sampleType:'depth'}` with `texture_depth_2d`; read by `textureLoad(t, p, 0)`, `textureGather(t, s, uv)` with a non-filtering sampler, or a comparison sampler. Depth never works with a filtering sampler.
```js
const shadowSampler = device.createSampler({ compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' }); // reversed-Z shadow map
```
```wgsl
let lit = textureSampleCompareLevel(shadowMap, shadowSampler, uv, cascade, receiverDepth);   // passes when receiverDepth >= texel; 2x2 PCF
```
`textureSampleCompareLevel` works in compute; `textureSampleCompare` only in fragment shaders.
- Read-only depth while testing against it: `depthReadOnly:true` and omit `depthLoadOp/depthStoreOp`; the same texture can then be bound for reading in that pass.
- `depth32float` can be copied to a buffer but not from one. `depth24plus` cannot be copied.
- Shadow casters behind the light's near plane: `primitive:{unclippedDepth:true}` (needs `depth-clip-control`).
- Camera-relative rendering: subtract the camera position in JavaScript doubles. f32 world coordinates at 6.6 km have 0.5 mm steps (own), enough for data, visible as jitter in motion vectors.

## 8. HDR canvas
```js
ctx.configure({ device, format: 'rgba16float', colorSpace: 'display-p3-linear', // linear spaces stable since Chrome 155/156
  toneMapping: { mode: 'extended' }, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT });
const extended = ctx.getConfiguration().toneMapping.mode === 'extended';
const mq = matchMedia('(dynamic-range: high)'); mq.addEventListener('change', updateHdr);  // changes when the window moves to another display
const hdr = extended && mq.matches;                                                       // else H = 1
```
- 1.0 = SDR reference white, which follows the brightness slider. Above it, values are linear multiples of SDR white.
- **Values above the current headroom are clipped by the system, not rolled off.** The tone mapper must end at the headroom.
- Headroom `H = min(16, 1600 / SDR white in nits)` on this display: SDR white 600 -> 2.7; 500 -> 3.2; 200 -> 8; 100 -> 16. Chrome allows up to 16 on macOS 26. Auto-brightness changes it while playing; updates are limited to 12 Hz.
- With `colorSpace:'display-p3'` (non-linear) encode with the sRGB curve extended above 1: linear 2.67 -> 1.533, 4 -> 1.825, 16 -> 3.294. The linear space avoids that step.
- Other valid spaces on normal pages: `srgb`, `display-p3`, `srgb-linear`. Rec.2100 spaces are experimental. Add `COPY_SRC` to `usage` for readback, `STORAGE_BINDING` to write the canvas from compute.
- Default for a new player: H = 3 when `hdr`, 1 otherwise (est.). Calibration screen: show a square at value x on a field at 16; the player lowers x until the square just appears; that x is H.
- Apple's guidance: normal content stays in 0..1; only highlights, lamps and sun glints go above.
- CSS `dynamic-range-limit: standard | no-limit | constrained | dynamic-range-limit-mix(...)`: initial value `no-limit`, inherited, animatable. Keep the canvas and all its ancestors at `no-limit`; use `standard` on a paused screen or a photo grid.
- `alphaMode:'opaque'` makes Chrome add its own full-screen alpha pass each frame (about 95 MB of traffic at native size, 0.6 ms est.; 0.3 ms at 75 %). `'premultiplied'` with output alpha = 1 avoids it but the compositor then treats the layer as transparent. Time both.
- `rgba8unorm` canvases need an extra copy on macOS; `bgra8unorm` and `rgba16float` do not.
- **Screenshots.** `toBlob`/`toDataURL` keep the canvas colour space and HDR metadata. DevTools and automation screenshots pass through 8-bit, so everything above 1.0 looks flat white. For tests render the final pass again into an `rgba8unorm` texture with H = 1, `copyTextureToBuffer` (rows padded to 256 bytes), encode PNG; for HDR checks read back the `rgba16float` values as numbers.
- A 120 Hz display fires `requestAnimationFrame` 120 times a second. For steady 60 fps render on every second callback; "as fast as possible" gives uneven 8/17/25 ms frames (gk).

## 9. Timestamps and profiling
```js
const N = 64, qs = device.createQuerySet({ type: 'timestamp', count: N });
const qbuf = device.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
const rb = device.createBuffer({ size: N * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });   // ring of 3
encoder.beginComputePass({ label: 'ssr', timestampWrites: { querySet: qs, beginningOfPassWriteIndex: 2*i, endOfPassWriteIndex: 2*i + 1 } });
/* end of frame */ encoder.resolveQuerySet(qs, 0, N, qbuf, 0); encoder.copyBufferToBuffer(qbuf, 0, rb, 0, N * 8);
await rb.mapAsync(GPUMapMode.READ); const t = new BigInt64Array(rb.getMappedRange()); // nanoseconds
```
- Default resolution is **65.5 microseconds** (the source masks with 0xFFFF0000 ns; docs say 100). Exact values with `--enable-webgpu-developer-features`. Without the flag average 60+ frames.
- Always write **both** indices. A pass with only an end timestamp triggers false out-of-memory errors on macOS 26 (crbug 448394568).
- On M2 and later the resolve adds a GPU wait. Resolve once at frame end and only while profiling, or every 30th frame for dynamic resolution.
- A render pass "begins" when vertex work starts and "ends" when fragment work ends. Passes overlap, so sums exceed the frame time. Use last end minus first begin for the frame.
- Timestamps exist only at pass boundaries. In profiling mode split the merged compute pass into one pass per effect.
- Dawn's injected validation passes are not inside your timestamps.

## 10. Submitting geometry
### 10.1 Indirect calls are not free
| Call | What Dawn adds on Metal |
|---|---|
| `drawIndirect`, `drawIndexedIndirect` | before the render pass: a buffer write, then one compute pass per distinct indirect buffer that checks the arguments and copies them to a scratch buffer |
| `dispatchWorkgroupsIndirect` | **every call**: a new uniform buffer and bind group, one validation dispatch, pipeline switched and restored |
| `drawIndirect` with instanceCount 0 | still a real Metal draw |

- One shared argument buffer (`INDIRECT | STORAGE | COPY_DST`). toji.dev measured 412 draws on D3D12: about 3 ms of validation with one buffer per draw, about 10 microseconds with one buffer.
- Keep `dispatchWorkgroupsIndirect` to about 20 calls a frame (est.). For small passes dispatch full size and return early.
- Argument layouts, u32 each: draw `vertexCount, instanceCount, firstVertex, firstInstance`; indexed `indexCount, instanceCount, firstIndex, baseVertex(i32), firstInstance`. Non-zero `firstInstance` works with `indirect-first-instance`: use it as the object index.

### 10.2 GPU-driven drawing without multi-draw (own recommendation, not benchmarked)
1. Offline: split meshes into clusters of at most 64 vertices and 124 triangles, with bounding sphere and normal cone.
2. Compute A: cull instances (frustum, last-frame far-depth pyramid, projected size below ~1 px), then clusters. Append visible cluster ids; one atomic add per workgroup after a `subgroupExclusiveAdd`.
3. Compute B: per visible cluster write its triangles into a u32 index buffer. Index value = `visibleSlot << 6 | localVertex`. Never write 0xFFFFFFFF.
4. One `drawIndexedIndirect` per pipeline (opaque, alpha-tested, two-sided). No vertex buffers: the vertex shader decodes `vertex_index` and pulls data from storage buffers.
5. Cost of 2 million visible triangles: 24 MB of indices written and read, about 0.32 ms of bandwidth (est.). Reserve 48 MB for 4 million.

A simpler start: 500-1,500 instanced `drawIndexedIndirect` calls inside render bundles, with GPU-written instance counts. The index-compaction path can replace it later behind the same scene buffers.
- **Vertex pulling costs nothing extra here**: Dawn already compiles normal vertex buffers into pulled reads on Metal.
- **Render bundles** save JavaScript and validation only; Dawn replays each command into Metal every frame. They cannot set viewport, scissor, blend constant or stencil reference. State is cleared before and after `executeBundles`. Buffer contents may change after recording, so GPU culling works inside bundles.
```js
const be = device.createRenderBundleEncoder({ colorFormats: ['rgba8unorm-srgb','rgb10a2unorm','rg16float','rg11b10ufloat'], depthStencilFormat: 'depth32float' });
be.setPipeline(p); be.setBindGroup(0, frameBG); be.setIndexBuffer(ib, 'uint32'); for (let i = 0; i < n; i++) be.drawIndexedIndirect(args, 20 * i);
const bundle = be.finish();   /* each frame */ pass.executeBundles([bundle]);
```
- **primitive-index**: `enable primitive_index;` `@builtin(primitive_index) tri: u32` in the fragment stage; restarts at 0 per instance. Useful for a visibility buffer and flat per-triangle data.
- **clip-distances**: `enable clip_distances;` vertex output `@builtin(clip_distances) cd: array<f32, 1>`, at most 8, positive = kept; every 4 use one inter-stage slot. Use for planar reflection passes.

### 10.3 Order inside the G-buffer pass
Opaque front-to-back by coarse bins, then alpha-tested (`discard`), then `frag_depth` writers. Hidden-surface removal makes a depth pre-pass for overdraw pointless on Apple GPUs, but only if opaque shaders write all attachments, do not discard, and have no storage writes. Put foliage in its own pipelines, so one `discard` does not slow all buildings.

## 11. Pipelines, device loss, memory
- `await device.createRenderPipelineAsync(desc)` / `createComputePipelineAsync(desc)` for everything, behind the loading screen, with `Promise.all`. The synchronous versions stall the first frame that uses them. Rejection is a `GPUPipelineError` with `reason` `'validation'` or `'internal'`.
- `createShaderModule` only parses and validates; Metal code is generated and compiled at pipeline creation, then cached on disk per origin. First run is slow, later runs fast: show progress on the first run.
- One pipeline per attachment-format set. Keep the number of G-buffer pipelines under ~40 (est.).
```js
device.lost.then(info => { if (info.reason !== 'destroyed') rebuildEverything(info.message); }); // new adapter, new device, ctx.configure again
device.addEventListener('uncapturederror', e => log(e.error.message));
device.pushErrorScope('out-of-memory'); const tex = device.createTexture(d); device.popErrorScope().then(e => { if (e) dropQuality(); });
```
- The GPU watchdog fires at about 10 s. Split bakes so one submit stays under ~100 ms (est.), or the whole desktop stutters.
- After a second GPU crash within 2 minutes Chrome blocks WebGPU for the page. Test loss with `device.destroy()` or `about:gpucrash`.
- Limit frames in flight to 2: count submits, wait on `queue.onSubmittedWorkDone()`. Otherwise input lag grows when GPU-bound.
- No API reports free GPU memory on normal pages. Keep our own ledger; plan for at most 3.5 GB in total on this 18 GB machine (est.).
- Screen-size targets at our resolutions add up to roughly 320 MB (own): depth and G-buffer 26, lit colour 10, GI history 40, reflections and AO 15, upscaler history 65, canvas images 80, shadow maps 34-67, froxels 30, rest 15.
- `TRANSIENT_ATTACHMENT` for targets nobody reads later (MSAA colour, temporary depth): usage exactly `RENDER_ATTACHMENT | TRANSIENT_ATTACHMENT`, 2D, one mip, one layer, `loadOp:'clear'`, `storeOp:'discard'`, not a resolve target. It then uses no memory and no bandwidth.
- Block compression: BC1/BC4 0.5 B/texel, BC5/BC6H/BC7 1 B, ASTC 6x6 0.44 B. A 2048x2048 BC7 with mips is 5.6 MB. All filterable on M3.

## 12. Uploads
| Need | Path |
|---|---|
| Per-frame constants, light lists, vehicle transforms (up to ~1 MB) | one `queue.writeBuffer` into one buffer |
| Write-once buffers | `createBuffer({mappedAtCreation:true})`, fill, `unmap()` |
| Streaming tiles, more than ~1 MB per frame | 3 staging buffers (`MAP_WRITE + COPY_SRC`), `mapAsync` after submit, `copyBufferToTexture` |
| Decoded images | `createImageBitmap(blob,{colorSpaceConversion:'none', premultiplyAlpha:'none'})` then `copyExternalImageToTexture`; the texture needs `RENDER_ATTACHMENT + COPY_DST + TEXTURE_BINDING` |

```js
const free = [];                                              // staging ring
const take = () => free.pop() ?? device.createBuffer({ size: 8 << 20, usage: GPUBufferUsage.MAP_WRITE | GPUBufferUsage.COPY_SRC, mappedAtCreation: true });
const s = take(); new Uint8Array(s.getMappedRange()).set(tileBytes); s.unmap();
encoder.copyBufferToTexture({ buffer: s, bytesPerRow: 256 * k }, { texture, mipLevel, origin: [x, y, layer] }, [w, h]);
queue.submit([encoder.finish()]); s.mapAsync(GPUMapMode.WRITE).then(() => free.push(s));
```
- Unified memory does **not** give zero-copy: only `MAP_*` buffers are CPU-visible, so every upload is a staging write plus a GPU copy.
- `writeBuffer`/`writeTexture` use 4 MiB rings. A single write above 4 MiB allocates its own staging buffer; 16 MiB pending forces an early submit. Slice streaming into pieces of at most 4 MiB and at most ~8-16 MB per frame (est.).
- The first write to a new buffer should cover all of it, otherwise Dawn clears the whole buffer first.
- `writeTexture` has no 256-byte row rule; `copyBufferToTexture` does.

## 13. Apple GPU rules that change design
### 13.1 Passes, load/store, compression
- A pass boundary costs: tile flush (store) plus reload (load), encoder switch, and a drained shader core at both ends. Bandwidth: 150 GB/s is 2.5 GB per 60 Hz frame for CPU and GPU together. One 8 B/px target costs 10.4 MB = 0.07 ms per load or store at 1.3 MP, 26.7 MB = 0.18 ms at 2268x1473, 47.5 MB = 0.32 ms at native (est., bandwidth only).
- `loadOp:'clear'` and `storeOp:'discard'` are free; `'load'` and `'store'` move the whole attachment. Never write a pass that only clears. Merge passes with the same attachments (opaque + sky + decals; all transparents).
- Tile memory is shared with the L1 cache on M3: a fat G-buffer evicts shader caches. Stay at or below 32 B/px; the hardware limit is 128.
- **Compression**: Metal turns off lossless compression for textures with shader-write usage. Compute-written textures compress only from M5 on. So on M3 a texture that is rendered once and read many times is best written by a fragment shader. `depth32float-stencil8` that is also sampled loses compression as well (inferred from Dawn's usage flags).
- Vertex, fragment and compute queues overlap by themselves when there is no data dependency. Put work that does not read this frame's G-buffer (world probes, sky LUTs, clouds, culling for the next stage) next to the shadow or G-buffer pass.
- Inside one compute pass Dawn runs dispatches **strictly one after another**: each has a ramp-up and drain of idle cores. Prefer 1 dispatch that does two related things over 2 small ones. Independent small dispatches do not run in parallel.
- Several dispatches in one compute pass are cheaper than several passes. `writeBuffer`, copies and clears between passes open a blit encoder.

### 13.2 Threads and memory
- SIMD width is 32, always. Give one dispatch 14,000-28,000 live threads or more (Apple: 1-2 thousand per core); a dispatch below about 100x100 pixels wastes most of the machine.
- Workgroup sizes: **8x8** for image passes; **32x1 or 64x1** for buffer passes; 16x16 only when the group shares a cache of samples. Small groups are better on M3.
- `@subgroup_size(32)` requires workgroup x to be a multiple of 32, so it cannot be combined with 8x8. Leave it out: the size is 32 anyway. Never assume `subgroup_invocation_id == local_invocation_index`, and expect partly filled subgroups.
- Workgroup memory: 32 KiB maximum. On M3 copying a buffer into workgroup memory as a cache can be slower than reading the buffer directly. It still pays for texture neighbourhoods read by all 64 threads (blur, 3x3 clamp boxes).
- Subgroup operations are cheap: use `subgroupAdd` before one `atomicAdd` per group, `subgroupBroadcastFirst` to make light loops uniform, `quadSwapX/Y` for 2x2 work.

### 13.3 f16
- 16- and 32-bit maths have the same peak rate per pipeline, but M3 runs f16, f32 and integer pipelines in parallel, so mixed code can approach twice the throughput. f16 also halves register use. Conversion is free. Baldur's Gate 3 took AO from 3.7 to 2.6 ms by moving to f16 (Apple talk).
- Write literals as `0.5h`; an f32 operand forces the expression back.
- Limits: max 65504, relative step 1/1024, smallest normal 6.1e-5. Breaks on: squared distances above 256 m; the GGX denominator for alpha below ~0.1 (compute it in f32); luminance in cd/m2; view depth (3 cm steps at 50 m, 6 cm at 100 m); accumulated sums of more than ~1000 samples.
- Multiply lighting by last frame's exposure **before** storing it in f16 targets ("pre-exposure"), and scale history by the exposure ratio.

### 13.4 Operation costs (cycles per 128-lane core, measured on M1/M2 by metal-benchmarks)
| 1 | 2 | 4 | 6-9 | 12-15 | ~30 |
|---|---|---|---|---|---|
| add, mul, fma, min, max, select, i32 add, bit logic | quad ops, broadcast, ballot | i32 multiply, int-float convert, fract, round, exp2, log2, constant shift or bitfield | reciprocal and divide 6, sqrt and inverse sqrt 8, pow about 9 | subgroup prefix sum 12, sin or cos 14, subgroupAdd 14.5 | shuffle with random index |

The M3 numbers were not published in that source. Peak: 14 cores x 256 f32 FLOP x about 1.4 GHz = 5.0 TFLOPS (est., clock not confirmed); all scaling below uses 4.5.

### 13.5 Texture or buffer
- Texture: 2D neighbourhoods, bilinear or trilinear filtering (free), format decode (free), lossless compression. Storage layout is tiled, so 2D-local reads hit the cache.
- Buffer: structs, lists, anything indexed in 1D, more than 8 outputs, atomics other than r32. Cache line is 128 B: keep hot fields of 64 pixels together (8x8 tile order, not row order) if an image lives in a buffer.
- Uniform buffers for small data all threads read; storage buffers for the rest.

## 14. Frame plan
Published costs scaled by pixel count and TFLOPS (GPU TFLOPS from (gk): PS5 10.3, RX 6800 XT 20.7, RX 6900 XT 23, RTX 2060 6.45, RTX 2080 10.1, RTX 4080 48.7, RX 5700 XT 9.75, GTX 1080 8.9, Xbox One 1.31):

| Technique | Published | On us (est.) |
|---|---|---|
| Lumen High, all parts, 1080p | 2.8-4.3 ms PS5 (Matrix demo 6.4) | 4.0-6.2 ms |
| AMD GI-1.0, quarter ray per pixel, 1080p | 1.9-3.1 ms RX 6900 XT; only 0.2-0.7 of it is rays | 6-10 ms |
| kajiya half-res ReSTIR GI diffuse, 1080p | 2.3 ms RX 6800 XT | 6.6 ms |
| XeGTAO High full-res, 1080p | 0.56 ms RTX 2060 | 0.5 ms |
| Visibility-bitmask AO + one-bounce GI, half-res, 16 samples, 1080p | 1.07 ms RTX 2080 | 1.5 ms |
| NRD ReBLUR diffuse + specular, 1440p | 2.55 ms RTX 4080 | 9.8 ms |
| FSR2 2x per axis to 4K | 2.0 ms RX 5700 XT | 3.1 ms to native, 1.75 ms to 75 % |
| Hillaire sky LUTs, all four | 0.17 ms GTX 1080 | 0.34 ms |
| Froxel fog 160x90x64 (Wronski) | 1.1 ms Xbox One | 0.32 ms |

Budget for 60 fps (16.67 ms), all (est.):

| Pass | Work | ms |
|---|---|---|
| Culling, index compaction, arguments | 200,000 clusters | 0.3 |
| Sun shadows | 4 cascades 2048x2048, 3 drawn per frame, plus one shadow-height pass | 1.2 |
| G-buffer | 1416x920, 2-3 million triangles | 2.0 |
| Depth pyramids, dilated motion | from half-res down | 0.25 |
| GI | world probes 0.6, facade light cache 0.4, probe rays 0.9, probe filter 0.5, per-pixel gather and denoise 0.9 | 3.3 |
| AO | 708x460, 2 slices x 8 samples, full-res resolve | 0.6 |
| Reflections | half-res trace, resolve, temporal | 1.6 |
| Direct light + clusters + sky composite | full internal res | 0.9 |
| Sky LUTs / clouds / fog | | 0.2 / 0.7 / 0.6 |
| Glass, rain, particles | | 0.6 |
| Temporal upscale | to 2268x1473 | 1.5 |
| Bloom, exposure, tone map | | 0.8 |
| HUD in canvas | | 0.1 |
| **Sum** | leaves 2.0 ms for encoder gaps, Chrome's compositor and macOS | **14.65** |

The GI and reflection lines are the risk: published systems scale higher. Cut in this order: probe rays 64 -> 32 per frame; reflections only below roughness 0.3; clouds 1/32 rays; internal resolution 1280x832 (-18 % pixels). For dynamic resolution keep the textures at full size and change viewport and UV scale: reallocating textures stutters.

## 15. Techniques
### 15.1 Noise and jitter
- Camera jitter: Halton(2,3), `phases = ceil(8 * (out/in)^2)`: 21 for 2268 wide, 37 for native. `jitterNdc = 2 * (h - 0.5) / renderSize`, y negated for texture space. Halton index starts at 1.
- Per-pixel noise: 64x64 Hilbert index fed into the R2 sequence, `fract(0.5 + i * vec2(0.7548776662, 0.5698402910))` with `i = hilbert + 288 * (frame % 64)` (XeGTAO), or a precomputed 128x128x64 blue-noise array. Noise period (64) must differ from the jitter period (21), or patterns lock in.
- Motion vectors: compute both positions with **unjittered** matrices. Wheels, driver, traffic, streetcars and vegetation need previous-frame transforms.

### 15.2 City height field: the ray tracer for GI, reflections and far shadows (cost sits in 15.5, 15.6, 15.9)
Toronto's core is close to 2.5D, so a max-mip height map replaces a BVH.
- Data: 1 m/texel. 6.6 x 5.4 km = 6600x5400 r16unorm = 71 MB, 95 MB with mips (own). Mip = max of 2x2. Add 0.25-0.5 m only in a 1024x1024 window near the car if thin objects matter.
- Second layer for decks (Gardiner, bridges, canopies): two channels, bottom (mip = min) and top (mip = max); empty = bottom +inf, top -inf. Light and rays then pass under the Gardiner.
- Sources: maximum-mipmap ray casting (Tevs et al. 2008), Hi-Z tracing. The version below is ours.
```wgsl
const MAXL = 6u; const MAXIT = 64u;
struct Hit { t: f32, kind: u32 }      // 0 miss, 1 ground/roof/facade, 2 deck, 3 ran out of steps (treat as miss)
// o.xy, d.xy in texels (world / metresPerTexel); o.z, d.z in metres; t in metres along the normalised world ray
fn traceCity(o: vec3f, d: vec3f, tmax: f32) -> Hit {
  let par = abs(d.xy) < vec2f(1e-8); let inv = 1.0 / select(d.xy, vec2f(1.0), par);
  let size = vec2i(textureDimensions(hTop, 0)); let pos = d.xy > vec2f(0.0);
  var t = 0.0; var L = 0u; var c = vec2i(floor(o.xy));
  for (var i = 0u; i < MAXIT; i++) {
    if (t >= tmax || any(c < vec2i(0)) || any(c >= size)) { return Hit(tmax, 0u); }
    let cell = c >> vec2u(L); let lo = cell << vec2u(L); let w = 1i << L;
    let tt = select((vec2f(select(lo, lo + w, pos)) - o.xy) * inv, vec2f(1e30), par);
    let te = clamp(min(tt.x, tt.y), t, tmax);
    let z0 = o.z + d.z * t; let z1 = o.z + d.z * te; let zl = min(z0, z1); let zh = max(z0, z1);
    let top = loadTop(cell, L); let deck = loadDeck(cell, L);           // metres: 60 + 655.35 * textureLoad(...); deck = (bottom, top)
    if (zl > top && (zl > deck.y || zh < deck.x)) {                     // segment is clear: leave the cell, go one level coarser
      t = te; c = clamp(vec2i(floor(o.xy + d.xy * t)), lo, lo + w - 1);
      if (tt.x < tt.y) { c.x = select(lo.x - 1, lo.x + w, pos.x); } else { c.y = select(lo.y - 1, lo.y + w, pos.y); }
      L = min(L + 1u, MAXL);
    } else if (L > 0u) { L -= 1u; }
    else {
      var th = 1e30; var k = 0u;
      if (zl <= top) { th = select((top - o.z) / d.z, t, z0 <= top); k = 1u; }                 // z0 <= top: facade, else roof or street
      if (zl <= deck.y && zh >= deck.x) {
        let td = select((select(deck.x, deck.y, z0 > deck.y) - o.z) / d.z, t, z0 <= deck.y && z0 >= deck.x);
        if (td < th) { th = td; k = 2u; } }
      return Hit(th, k); }
  }
  return Hit(t, 3u);
}
```
CPU-checked (own): a statement-by-statement C copy of this function on a synthetic city (blocks 120x80 m, towers up to 200 m, one deck) gave **0 mismatches in 300,000 rays** against stepping every texel. Step counts:

| Rays (1 m texels) | mean steps | 95 % | mean of the worst in 32 random rays |
|---|---|---|---|
| cosine, 200 m | 14-15 | 29-31 | 36-38 |
| cosine, 1000 m | 19 | 37 | 48 |
| towards sun at 30 deg / 5 deg, 1000 m | 21 / 20 | 43 / 43 | 50 / 58 |
| stepping every texel, 200 m | 78 | 228 | 247 |

- A cap of 64 steps drops 0.06 % of 200 m rays. Coarsest level 5 or 6 is best. The last column is the real cost on a 32-wide GPU: sort rays by direction octant within a tile to reduce it.
- Side hit normal: axis of the last crossed edge gives stair-steps on diagonal facades; fetch the true facade normal from the building id stored per texel.
- Real facades and their 1 m raster differ by up to a texel, so rays from G-buffer points can start inside the building. Push facade origins 1 texel out along the normal, 5 cm on ground and roofs, and ignore hits on the same building id within the first 2 m. Trees, cars and street furniture are missing: trace the depth buffer first for the initial 1-2 m.
- **The same function traces the screen** (own): use (pixel x, pixel y, reversed depth) as the ray, switch the ground layer off (`top = -1`) and feed the interval layer: bottom = min-pyramid of `n / (z + thickness)`, top = max-pyramid of `n / z`. Rays then pass in front of and behind objects.

### 15.3 Shadow-height map: constant-time sun visibility (own, CPU-checked) - 0.35 ms est.
`S(p) = max over s >= 0 of h(p + s*dirXY) - s*tan(elevation)`. A point at height z above p is lit exactly when `z > S(p)`.
- Build by doubling: `S0 = h`; `S(k+1)(p) = max(S(k)(p), S(k)(p + step*dirXY) - step*tan(elevation))`, `step = 1, 2, 4... texels` until `step*tan(elevation)` exceeds the tallest building. Passes needed: 7 at 60 deg, 9 at 30, 10 at 15, 11 at 5. Fetch with nearest sampling.
- Against traced rays (300,000 points per sun angle): 0.2-1.2 % disagreement, practically all within one texel of a shadow edge. Bilinear fetches were worse (0.7-2.5 %, some errors farther out).
- Cost: one 2048x2048 pass is 4.2 M texels, about 0.3-0.4 ms (est.). Do one pass per frame; the sun moves 0.25 deg per minute, so a map refreshed every ~10 frames is exact enough.
- Use for: GI and reflection hits, fog froxels, distance beyond the last cascade. Decks need a second map or are ignored. For soft edges keep the caster distance (accumulated step of the winning sample) in a second channel: penumbra = 0.0093 x distance (sun is 0.53 deg wide), `lit = saturate((z - S)/penumbra + 0.5)`.

### 15.4 Light at the hit points (surface cache) - 0.4 ms est.
Lumen's version: 4096x4096 atlas of 128x128 pages, at most 512x512 texels recaptured per frame, up to 12 cards per mesh, lighting in 8x8 tiles with at most 8 lights per tile and a fixed update budget; second bounce from last frame (under 1/16 of the budget). Landscape is a height field.
For us (est.): per facade a strip with one texel per 4x4 m storing albedo and night-window emission; ground and roofs a 2 m top-down albedo map. Downtown needs about 6 million texels: 25 MB albedo + 25 MB radiance.
`radiance = albedo/pi * (sun * S-map * cos + skyAndBounce(world probes, last frame)) + emission`. Update 65,000 texels per frame, nearest to the camera first, blend 0.1-0.2. Untouched texels: compute sun directly at the hit instead of trusting stale data.
Pitfall reported by Epic: thin walls under 10 cm leak; tracing cards for occlusion failed, using them only for lighting works.

### 15.5 World probes (DDGI type) - 0.6 ms est.
- Layout (est.): 4 nested grids 32x32x8, spacing 4, 8, 16, 32 m (reach 64 to 512 m each side), snapped to the grid; when scrolling only the entering planes are invalid. 32,768 probes.
- Per probe octahedral maps with a 1-texel border: irradiance 6x6+2 = 8x8 (rg11b10 or rgba16f), distance mean and mean squared 14x14+2 = 16x16 rg16float. Memory 8.4 + 33.6 MB.
- Update: `E(w) = sum(max(0,w.r) L) / (2 sum max(0,w.r))`; distance uses weight `max(0,w.r)^50`, ray length clamped to 1.5 x cell diagonal. Store `E^(1/5)`. Blend `new = mix(ray, old, hysteresis)`, SDK default 0.97; if a texel changes by more than 0.25 lower hysteresis by 0.75; limit brightness jumps above 0.1 to a quarter (SDK defaults; the 2021 paper lowers hysteresis by 0.15 above 25 % change and to 0 above 80 %).
- Read: 8 probes, trilinear x `(((dot(toProbe,N)+1)/2)^2 + 0.2)` x visibility. Visibility = 1 if distance <= mean, else `max(0.05, (var/(var + (d-mean)^2))^3)`. Crush weights below 0.2 by `w^3/0.04`. Decode the stored value with power 2.5 (square-root space), take the weighted average, square it, multiply by 2 pi. Offset the point by `(0.2 N + 0.8 V) * 0.75 * minSpacing * 0.3`.
- A probe with z < height map is inside a building: disable it by lookup, no classification rays needed.
- Rays (est.): 1,280 probes per frame x 64 = 82,000; near grids refresh every 16 frames, far ones every 64. SDK examples use 128-256 rays.
- **Hysteresis is per update, not per frame.** 0.97 means 33 updates: 0.55 s when every probe updates each frame, but 9 s with a 16-frame refresh. Use about 0.80 for the near grids (1.3 s) and 0.70 for the far ones (3.5 s), and lower it for 10 frames after sudden light changes (est.).
- Pitfalls: light leaks where walls are thinner than the spacing; without blending across the outermost cell between grids a visible border walks along the street.

### 15.6 Screen probes (Lumen final gather, reduced) - 2.3 ms est.
1. One probe per 16x16 px: 89x58 = 5,162, position jittered inside its tile each frame; up to 50 % extra probes at 8 px where the plane test fails.
2. 8x8 octahedral directions in world space = 64 rays per probe = 330,000 rays = 0.25 per pixel. Directions below the surface are half of them: spend those on 2x2-split bright directions (importance = last frame's radiance x cosine).
3. Trace: screen depth 1-2 m, then height field to 200 m, then world probes or sky.
4. Filter in probe space: 3x3 (GI-1.0: 7x7 separable). Reject if plane distance > `cell = distance * tan(fovY * 8 px / height)`; clamp the neighbour's hit distance to ours; reject if the re-aimed direction differs by more than 3.6 deg (pi/50).
5. Project to 9 SH coefficients (rgba16float x 9, or luminance SH + mean colour), evaluate per pixel with a cosine lobe.
6. Per pixel: 4 surrounding probes, bilinear x plane weight, sample position jittered by half a cell. Accumulate up to 10-20 frames; reject by depth and normal; **no neighbourhood clamp** (it kills the slow light); cut to 4 frames where hits lie on moving objects.
7. Multiply short-range AO **after** the temporal step so contact shadows do not lag. Reuse the probes for specular with roughness above 0.4.

GI-1.0 refills only a quarter of its 8 px tiles per frame and reprojects the rest; its table shows that caching and sampling alone cost 2-5 times more than the rays. Optimise those first.

### 15.7 ReSTIR GI (optional quality mode, not in the budget) - 6-7 ms est.
- Reservoir: sample point, its normal, radiance, weight W, confidence c. `w_i = m_i * p(x_i) * W_i * |J|`; keep with probability `w_i / sum`; `W = sum / p(chosen)`; target `p = luminance(brdf * L * cos)`.
- Reconnection Jacobian from pixel q to r: `|J| = (cos_r / cos_q) * (|x2 - x1q|^2 / |x2 - x1r|^2)`, cosines at the sample point x2. Reject outside 0.1-10 (est.).
- Confidence cap 5-30, start at 20 (course notes); kajiya uses 10 diffuse, 8 specular. Spatial: kajiya 8 samples at 12-32 px, then 5 at 6-16 px; GRIS paper 3 neighbours within 20 px.
- Half resolution, resolve with 4 reservoirs per full-res pixel. Re-trace stored samples every 3rd frame, or moving shadows stick. Clamp radiance updates to x10.
- Pitfalls: skipping the visibility test on reused samples loses contact shadows and leaks light; high caps give boiling blobs no denoiser removes; choosing neighbours by sample content (instead of depth and normal) biases the result. Write a brute-force reference first and compare.

### 15.8 Ambient occlusion with a visibility bitmask - 0.6 ms est.
Per pixel, `S` slices through the view vector V, 32-bit occupancy per slice. Constant thickness instead of falloff: railings, poles and trees stop over-darkening.
```
phi = pi*(s + noise1)/S;  T = unit slice direction perpendicular to V;  axis = cross(T, V)
Np = N - axis*dot(N, axis);  n = sign(dot(T, Np)) * acos(dot(Np, V)/|Np|)
W = cos n + n*sin n;   F(h) = sign(h)/4 * (-cos(2h - n) + cos n + 2h*sin n);   F0 = -(2 cos n + (2n - pi) sin n)/4
for each side (+1, -1), each step j of K:   q = viewPos(uv + side*dir*radiusPx*((j + noise2)/K)^2);  d = q - P
   h1 = side*acos(dot(normalize(d), V));   h2 = side*acos(dot(normalize(d - V*thickness), V));   clamp both to [n - pi/2, n + pi/2]
   u = (F(h) - F0)/W for h1 and h2;   set bits round(32*min u) .. round(32*max u) - 1
AO += (1 - countOneBits(bits)/32) * W * |Np|          // final AO / S;  unoccluded = exactly 1
```
- **The published version spreads the 32 sectors evenly in angle and omits the cosine weight. That makes AO change with view direction.** In our CPU check (plane and wall, true value 0.777) it gave 0.51 to 0.79 depending on the camera. The `F`/`W` remap gave 0.776 to 0.779, and this whole listing with a perspective depth lookup 0.778 to 0.783 (own).
- Parameters: 708x460, S = 2, K = 4 per side, radius 1.5-2 m, thickness 0.2-0.5 m growing about 1 % with distance; screen radius capped at 25 % of the height. First sample at least 1.3 px away.
- Read a depth mip chain (5 levels, `mip = clamp(log2(offsetPx) - 3.3, 0, 5)`), nearest only: filtered depth creates false surfaces. Pull depth toward the camera by x0.99920 (f16 depth) or x0.99999 (f32). Fade AO out beyond ~100 m if view depth is f16.
- Denoise 5x5 edge-aware at half-res, bilateral upsample, then the TAA cleans the rest. WGSL shifts by 32 wrap to 0: guard full-width masks.
- Bent normals add about 25 %. One-bounce colour from the same samples (`bits & ~old` popcount x light x cosines) turns it into short-range GI for about 1 ms more.

### 15.9 Reflections - 1.6 ms est. with denoising
1. Classify 8x8 tiles. Roughness > 0.4: probes only. Mirror-like (glass, water, wet asphalt, car paint coat): 1 ray per half-res pixel. 0.15-0.4: 1 ray per 2x2 with spatial reuse.
2. Sample visible GGX normals; trim the lobe tail (keep the first 80-90 % of the random range, est.) to remove fireflies.
3. Trace the depth pyramid with the 15.2 function: reversed depth is linear along a screen ray. Up to 48 steps, thickness 0.1 m + 1 % of distance, fade over the outer 10 % of the screen (est.).
4. On a miss continue in the height field from the exit point (facade cache colours, 200-600 m), then sky-view LUT. This is what makes towers appear in the windscreen and lake.
5. Resolve: 4-8 neighbours, `sum(L * brdf/pdf) / sum(brdf/pdf)`, times the preintegrated BRDF.
6. Temporal: reproject by the surface **and** by the virtual point `P + viewDir * hitDistance`; pick the one whose history lies closer to the 3x3 YCoCg box; clamp 1.5 sigma; 8-16 frames for rough, 4 for mirror.
- Pitfalls: mirrored rays that start behind the car body self-hit: skip hits closer than 2 px; flat windows in one facade need slight per-pane tilt (0.1-0.3 deg, est.) or a tower reflects as one sheet.

### 15.10 Denoising: one recurrent filter for GI and reflections
ReBLUR as published scales to about 10 ms here (section 14); SVGF adds 4-5 wide filter passes on top of its temporal pass. Build three passes at half resolution instead (est. 0.5-0.7 ms per signal):
1. **Temporal**: reproject with 4 custom-weighted taps; valid if plane distance < 2 % of view distance and normals agree within ~25 deg. `N = min(N+1, 30)`, `out = mix(history, new, 1/(N+1))`. Count in seconds (0.5 s), not frames.
2. **History repair** for N < 4: 5x5 taps at stride 14 px (or read mips 2-3), edge-stopped.
3. **Blur**: 8 rotated Poisson taps, radius `30 px / (1 + 0.1 N)` min 1 px (k est.), scaled by hit distance: `min(1, hitDist / (3 m + 0.1 * viewZ))`. Weights: plane distance, normal lobe, roughness. Feed the result back as history.
- Fast history of 6 frames; clamp the slow one to its mean +- 2 sigma: this is the anti-lag. Clamp inputs to 250 (pre-exposed). Demodulate albedo before filtering.
- SVGF reference values (Falcor sample): blend 0.05, moments 0.2, history cap 32, 4 a-trous iterations with weights 1, 2/3, 1/6 and steps 1, 2, 4, 8, luminance 10 x sigma, normal power 128, first iteration fed back. Reprojection valid if depth difference < 10 x depth derivative.
- Pitfalls: blur without hit distance erases contact shadows; feeding the blurred result back plus a neighbourhood clamp gives permanent smearing; checkerboard inputs need both frames in the variance.

### 15.11 Temporal upscaling - 1.5 ms est.
Input 1416x920, output 2268x1473 (ratio 1.60), mip bias `log2(in/out) - 1 = -1.68` (native -2.09).
1. Dilate: 3x3 nearest depth (max in reversed-Z), take its motion vector.
2. Current colour at the output pixel: 3x3 input samples with a Lanczos-2 or Gaussian weight `exp(-2.3 d^2)` (gk), d in input pixels including jitter. Accumulate `conf` = largest weight.
3. History: 5-tap Catmull-Rom (skip the 4 corners), clamp at 0.
4. Weight colours by `1/(1 + max(rgb))` before averaging, invert after.
5. Clip history to the YCoCg box `mean +- g*sigma` of the 3x3, g = 1.25 still, 1.0 moving, wider where the pixel is locked as a thin feature.
6. `alpha = clamp(conf / (n + conf), 0.04, 1)`, `n = min(n + conf, 12)`; n = 0 on disocclusion; reduce n when clipping moved the history far (own formula, same idea as FSR2 and TSR).
7. Disocclusion: compare reprojected distance with last frame's dilated depth, threshold about 1 % + slope term.
8. Reactive mask: rain, spray, particles, animated signs, brake lights: `mask = alpha`, max 0.9; raises alpha and turns off clipping boxes that are too small.
9. Sharpen after tone mapping with a 5-tap limited filter, strength 0.2-0.4.
```wgsl
fn toYCoCg(c: vec3f) -> vec3f { return vec3f(0.25*c.r + 0.5*c.g + 0.25*c.b, 0.5*c.r - 0.5*c.b, -0.25*c.r + 0.5*c.g - 0.25*c.b); }
fn fromYCoCg(c: vec3f) -> vec3f { let t = c.x - c.z; return vec3f(t + c.y, c.x + c.z, t - c.y); }
fn clipBox(h: vec3f, mean: vec3f, ext: vec3f) -> vec3f { let d = h - mean; let a = abs(d) / max(ext, vec3f(1e-4)); let m = max(a.x, max(a.y, a.z)); return select(h, mean + d / m, m > 1.0); }
```
- Epic: a history buffer at 200 % of the output removes reprojection blur; we cannot afford it (4x pixels). Time until every output pixel has received one input sample: `1000 / (scale^2 * fps)` ms, 43 ms for us (scale 0.624).
- Pitfalls: motion vectors that contain jitter blur everything; streetcar wires and lane lines flicker without a thin-feature lock (ridge test 3x3, luma ratio 1.05); the car's own body moves with the camera, so its surface history is good but its shadow and reflections are not: mark them reactive 0.3 (est.); a cut or respawn must reset history.

### 15.12 Atmosphere (Hillaire 2020) - 0.2 ms est.
| Medium | Scattering (1e-6 per m) | Absorption | Density |
|---|---|---|---|
| Rayleigh | 5.802, 13.558, 33.1 | 0 | exp(-h / 8 km) |
| Mie, g = 0.8 | 3.996 | 4.40 | exp(-h / 1.2 km) |
| Ozone | 0 | 0.650, 1.881, 0.085 | max(0, 1 - abs(h - 25 km) / 15 km) |

Ground radius 6360 km, top 6460 km, ground albedo 0.3. Phases: Rayleigh `3(1+c^2)/(16 pi)`; Mie Cornette-Shanks or Henyey-Greenstein.

| LUT | Size | Steps | GTX 1080 | Update |
|---|---|---|---|---|
| Transmittance | 256x64 | 40 | 0.01 ms | when air changes |
| Multiple scattering | 32x32, 64 directions | 20 | 0.07 | when air or sun changes |
| Sky view | 192x108 (paper 200x100) | 30 | 0.05 | every frame |
| Aerial perspective | 32x32x32 | 30 | 0.04 | every frame |

- Sky view: longitude relative to the sun, latitude `v = 0.5 + 0.5*sign(l)*sqrt(abs(l)/(pi/2))` to concentrate texels at the horizon. Draw the sun disc separately (0.53 deg).
- Infinite bounces: `L2 / (1 - f)`, with f the average energy returned by one more isotropic bounce.
- Aerial range: default 32 km; use **8-12 km** for the city (est.) with depth `slice = N*sqrt(d/range)`, so haze between towers at 1-3 km gets enough slices.
- Clear-air direct sun colour before haze (own, from the table): 60 deg elevation 0.93/0.84/0.73, 30 deg 0.88/0.75/0.58, 10 deg 0.69/0.44/0.21, 5 deg 0.51/0.22/0.06. Multiply Mie by 2-6 for summer haze (est.).
- LUTs in rgba16float or rg11b10ufloat. Sky luminance reaches thousands of cd/m2: apply pre-exposure.

### 15.13 Clouds - 0.7 ms est.
- One layer, 1.2-4 km; weather map 512x512 over 40 km; base noise 128x128x128, detail 32x32x32 (gk). Beer's law, dual-lobe phase (g 0.8 and -0.2, est.), a powder term, 3 fake multiple-scattering octaves.
- Horizon Zero Dawn scheme: quarter resolution per axis, 1 of 16 pixels per 4x4 block each frame in Bayer order, reproject the rest: full refresh in 16 frames. Conventional 128 view x 6 light steps; use 48-64 x 4 with blue-noise offset (est.) and step x4 in empty space.
- Work per frame: 354x230 rays (1/16 of 1416x920), only where sky is visible, about 50-80 density samples each: 0.5-0.9 ms (est.). A published full-resolution march took 297.7 ms, quarter-res with 8 jittered steps plus TAA 2.4 ms (Toft 2016, secondary source).
- Clouds move by wind and by parallax: reproject with the cloud's mean depth, not infinity. Refresh all pixels for 16 frames after a camera cut. Store shadow of the layer in a 512x512 map (optical depth) for ground, fog and probes.

### 15.14 Froxel fog - 0.6 ms est.
- 160x90x64 (frustum-aligned, rgba16float), depth slices exponential 0.5 m to 1000 m: ratio 1.126 per slice, 13 m thick at 100 m (own). Three passes: media + light injection, temporal blend, front-to-back integration.
- `scatter = (sun * S-map or cascade shadow * phase + probes + clustered lights) * density`. Integrate with `(S - S*exp(-sigma*dz))/sigma`, never plain S*dz.
- Jitter the sample depth per frame, blend 0.05-0.1 with reprojected history, reject outside the frustum. Sample the result tricubically or with dithering, or slices show. Combine with aerial perspective beyond the last slice, not on top of it.

### 15.15 Bloom - 0.35 ms est.
Downsample with the 13-tap filter (centre box weight 0.5, four corner boxes 0.125: centre and inner taps 0.125, edges 0.0625, corners 0.03125), 6 levels from half-res; Karis weight `1/(1+luma)` per 2x2 box on the **first level only**. Upsample with a 3x3 tent (1 2 1 / 2 4 2 / 1 2 1)/16, adding levels. Final `mix(scene, bloom, 0.04)`: no threshold. Runs before tone mapping in linear light. rg11b10ufloat; clamp to >= 1e-4. In HDR output use 0.02-0.03: real glare is done by the eye (est.).

### 15.16 Exposure - 0.05 ms est.
- Histogram 256 bins of log2 luminance from half-res colour divided by pre-exposure, log2 range -8..+16 in cd/m2 (est.); bin 0 for L < 0.005, else `1 + 254*saturate((log2 L - min)/range)`. Group 16x16, atomics; second pass averages, ignoring the lowest 50 % and top 5 % (est.) so sun and street lamps do not drive it.
- `L_adapted += (L_avg - L_adapted) * (1 - exp(-dt * k))`, k = 3 per s brighter, 1 per s darker (est.).
- `EV100 = log2(L * 100 / 12.5)`. Photographic exposure `1 / (1.2 * 2^EV100) = 1 / (9.6 L)`; grey-card exposure `0.18 / L` is 0.8 stops brighter. Use the grey-card form with the tone mapper below, plus -0.3 to -1 stop at night so night stays dark.
- Weight the road area; ignore the car body and HUD. In tunnels and under the Gardiner limit adaptation to +-3 stops.
- Reference luminances (Polyphony measurements, cd/m2): clear sky 2,800-5,000; sunlit cloud top 34,000; sunlit snow 16,000; road under overcast 660-800; dark bush 360; shaded car interior 16; tunnel road 50 lit, 2 dark; exit sign 130; bare LED 20,000.

### 15.17 Tone mapping for SDR and HDR - 0.4 ms est. with present
**Use one operator for both: Gran Turismo 7 (2025).** Input linear Rec.2020, 1.0 = 100 nits. Polyphony Digital published the sample code under the MIT License, it is not repeated here. The game ended up with a curve of its own, `src/post/tone.wgsl`.
Our peak is `P = 2.5 H` with H the headroom of the display, 1 for SDR. At H = 1 this is exactly GT7's own SDR path (paper white 250 nits). Result of our CPU port for greys, canvas value:

| Scene | H=1 | H=1.5 | H=2 | H=3.2 | H=4.9 | H=8 |
|---|---|---|---|---|---|---|
| 0.05 | 0.036 | 0.036 | 0.036 | 0.036 | 0.036 | 0.036 |
| 0.18 | 0.179 | 0.179 | 0.179 | 0.179 | 0.179 | 0.179 |
| 0.5 | 0.498 | 0.500 | 0.500 | 0.500 | 0.500 | 0.500 |
| 1 | 0.835 | 0.955 | 0.996 | 1.000 | 1.000 | 1.000 |
| 2 | 1.000 | 1.443 | 1.670 | 1.935 | 2.000 | 2.000 |
| 4 | 1.000 | 1.500 | 2.000 | 2.993 | 3.610 | 3.984 |
| 8 | 1.000 | 1.500 | 2.000 | 3.200 | 4.900 | 6.681 |

Mid-tones are identical in SDR and HDR, so one grade serves both. In SDR everything above twice diffuse white clips: keep sunlit concrete near 0.5-0.7.
- Cost: bake into a 3D LUT. Polyphony: 32x32x32 indexed with a fourth-root (x^4 spacing) beats 64x64x64 linear. Rebuild when H changes. Sample tetrahedrally or in f32 to avoid hue steps.
- SDR canvas: `bgra8unorm`, `display-p3`, H = 1, then sRGB curve and +-0.5/255 triangular noise. HDR float canvas: +-0.5/1023 noise in dark gradients.
- Matrices (rows). 709 to 2020: 0.6274 0.3293 0.0433 / 0.0691 0.9195 0.0114 / 0.0164 0.0880 0.8956. 2020 to P3: 1.3436 -0.2822 -0.0614 / -0.0653 1.0758 -0.0105 / 0.0028 -0.0196 1.0168. 2020 to 709: 1.6605 -0.5876 -0.0728 / -0.1246 1.1329 -0.0083 / -0.0182 -0.1006 1.1187. 709 to P3: 0.8225 0.1775 0 / 0.0332 0.9668 0 / 0.0171 0.0724 0.9105.

Alternatives:
- **AgX** (SDR only, soft, desaturated): Rec.2020; inset rows .856627 .0951212 .0482516 / .137319 .761242 .101439 / .111898 .0767994 .811302; `v = clamp((log2(max(x,1e-10)) + 12.47393)/16.5, 0, 1)`; `15.5v^6 - 40.14v^5 + 31.96v^4 - 6.868v^3 + 0.4298v^2 + 0.1191v - 0.00232`; outset rows 1.12710 -.110607 -.0164939 / -.141330 1.15782 -.0164939 / -.141330 -.110607 1.25194; power 2.2. Our port: 0.18 -> 0.214, 1 -> 0.590, 16 -> 0.995.
- **Khronos PBR Neutral** (SDR only, true paint colours, for the car configurator): `x = min(rgb); o = x < 0.08 ? x - 6.25x^2 : 0.04; c -= o; p = max(c)`; if p > 0.76: `d = 0.24; q = 1 - d*d/(p + d - 0.76); c *= q/p; c = mix(c, q, 1 - 1/(0.15*(p - q) + 1))`. Colours below 0.76 are only shifted by -0.04.
- **ACES 2**: per-hue tables, heavy; only as a baked 3D LUT per peak. Middle grey about 10 nits (moves with the peak). No GPU timing found.

### 15.18 Clustered lights - inside the 0.9 ms direct-light line
- 16x9x24 clusters = 3,456. `slice = floor(log(z) * 24/log(f/n) - 24*log(n)/log(f/n))`, n = 0.5 m, f = 1000 m: each slice is 1.37x deeper (own).
- Compute: 1 cluster per thread, sphere (or cone) against view-space box, max 64 lights each, compact list with one atomic add per cluster. 2,000-4,000 street lamps, windows and headlights in range (est.).
- Shade: read the list once per pixel, make the cluster uniform per subgroup with `subgroupBroadcastFirst` loops where edges cross. Window the falloff: `saturate(1 - (d/r)^4)^2 / max(d^2, 0.0001)`.
- Beyond 300 m turn lamps into emissive sprites plus their share in the facade cache.

### 15.19 Specular and texture aliasing
```wgsl
fn specularAA(n: vec3f, rough: f32) -> f32 {        // n = shading normal in the G-buffer pass; Tokuyoshi and Kaplanyan 2021
  let a = dpdx(n); let b = dpdy(n); let k = 2.0 * 0.15915494 * (dot(a, a) + dot(b, b));
  let al = rough * rough; return sqrt(sqrt(saturate(al * al + min(k, 0.18)))); }
```
Store the filtered roughness. Also fold normal-map variance into roughness mips offline (Toksvig or LEAN). Without both, wet roads, guard rails and tower glass sparkle and break the reflection denoiser. Anisotropic filtering 8x on road, 4x elsewhere, with the mip bias of 15.11.

### 15.20 Sun shadows - 0.85 ms est.
4 cascades, 2048x2048 each, splits 12, 45, 160, 600 m (est.), depth16unorm (33 MB) or depth32float (67 MB). Snap the projection to whole texels; update cascades 0 and 1 every frame, 2 and 3 alternately. Filter: 8-tap rotated Poisson with `textureSampleCompareLevel`, radius from a blocker search only in cascades 0-1; add an 8-step screen-space contact ray of 0.3 m under the car. Beyond 600 m use the shadow-height map.

## 16. Pitfalls checklist
| Symptom | Cause |
|---|---|
| Limits lower than the adapter's | not requested in `requiredLimits` |
| Both passes see the same uniforms | two `writeBuffer` calls to one range before one submit |
| Random out-of-memory with timestamps | only one of the two pass timestamp indices written |
| Indirect draws cost milliseconds | argument sets spread over many buffers |
| G-buffer pass suddenly slow | `discard`, `frag_depth` or storage writes in the common opaque shader |
| Bandwidth doubled | `STORAGE_BINDING` on render targets, or `load`/`store` where clear/discard was possible |
| HDR looks flat or cut off | values exceed the headroom (system clips), or an ancestor has `dynamic-range-limit: standard` |
| Automated screenshots all white | 8-bit capture of an extended canvas |
| Blocky AO or banding far away | f16 view depth |
| Black pixels that spread | NaN entered a history buffer: clamp to [0, 60000] on every history write |
| GI ghosting | neighbourhood clamp or reused stale cache; missing previous-frame transforms |
| Stutter while driving | synchronous pipeline creation, big `writeTexture` calls, texture reallocation |
| Uneven pacing at 60 fps | rendering on every 120 Hz callback |

## 17. Not verified, and sources
Not verified: (1) any GPU time on this machine, including every budget line; (2) M3 Pro GPU clock and last-level cache size (12 MB per secondary sources); (3) whether `'premultiplied'` beats `'opaque'` for the canvas; (4) first Chrome version with `dynamic-range-limit` (stable in 159); (5) HDR with OffscreenCanvas in a worker; (6) the original ReSTIR GI, SVGF and Nubis 2017 papers could not be downloaded completely: values come from the ReSTIR course notes, kajiya, NVIDIA's Falcor sample and secondary summaries; (7) ACES 2 numbers from secondary notes; (8) the WGSL above was not compiled: the height-field, shadow-height, AO and tone-mapping maths was checked by CPU ports.
- Specs: w3.org/TR/webgpu, w3.org/TR/WGSL, github.com/gpuweb/gpuweb/tree/main/proposals. Chrome posts: developer.chrome.com/blog/new-in-webgpu-113 to -157-160. Dawn: dawn.googlesource.com/dawn/+/0538bada48babf48af3401c0a34706536fd46a3d
- toji.dev/webgpu-best-practices (bind-groups, buffer-uploads, device-loss, error-handling, indirect-draws, render-bundles), toji.dev/webgpu-profiling/xcode, webgpufundamentals.org/webgpu/lessons/webgpu-optimization.html
- Apple: Metal-Feature-Set-Tables.pdf (23 Oct 2026); developer.apple.com/videos/play/tech-talks/111373, 111374, 111375, 111431; wwdc2020/10602, 10603, 10631, 10632; wwdc2021/10148, 10161; wwdc2022/10159; wwdc2025/236. github.com/philipturner/metal-benchmarks
- GI: advances.realtimerendering.com/s2022 (Lumen, Wright et al.); Epic's Lumen performance and technical guides; gpuopen.com GPUOpen2022_GI1_0.pdf; github.com/EmbarkStudios/kajiya docs/gi-overview.md; jcgt.org/published/0008/02/01 and 0010/02/01 (DDGI); github.com/NVIDIAGameWorks/RTXGI-DDGI; intro-to-restir.cwyman.org
- AO: github.com/GameTechDev/XeGTAO; arxiv.org/abs/2301.11376 and cdrinmatane.github.io (visibility bitmask). Reflections and denoising: gpuopen.com FidelityFX SSSR and Denoiser manuals; github.com/NVIDIA-RTX/NRD; github.com/NVIDIAGameWorks/Falcor (SVGFPass)
- Upscaling: github.com/GPUOpen-Effects/FidelityFX-FSR2; Epic's TSR guide; "A Survey of Temporal Antialiasing Techniques" (Yang et al. 2020)
- Sky, fog, clouds: sebh.github.io/publications/egsr2020.pdf, github.com/sebh/UnrealEngineSkyAtmosphere; bartwronski.com volumetric fog 2014; guerrilla-games.com Horizon Zero Dawn cloudscapes
- Post: blog.selfshadow.com/publications/s2025-shading-course (GT7 slides and gt7_tone_mapping.cpp); github.com/KhronosGroup/ToneMapping; three.js tonemapping chunk (AgX); learnopengl.com physically based bloom; bruop.github.io/exposure; aortiz.me clustered shading; yusuketokuyoshi.com Tokuyoshi2021SAA.pdf
