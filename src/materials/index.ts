import type { Renderer } from '../render/renderer';
import { shader } from '../gpu/shader';
import { genMips, mipCount, TU } from '../gpu/textures';
import { LAYERS, MAT, SURFACE_TAGS } from './table';

/** Ground, paint and water surfaces plus the shared texture arrays. See docs/modules/materials.md. */
export interface MaterialsApi {
  /** GPU memory of all textures owned by this module */
  bytes: number;
  /** layers that could not be loaded (they stay plain grey) */
  missing: string[];
}

const SIZE = 1024,
  RAW = globalThis.location?.search.includes('rawtex'); // ?rawtex: uncompressed colours, to judge the compressor

const bitmap = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
};

/** public/tex/mat/*.jpg -> matAlbedo (rgb + height, BC7 where the GPU has it) and matNormal (normal xy, roughness, AO)
 *  with full mip chains. */
async function loadArrays(r: Renderer, api: MaterialsApi) {
  const d = r.gpu.device,
    n = LAYERS.length,
    mips = mipCount(SIZE, SIZE),
    U = TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT,
    F = GPUShaderStage.FRAGMENT,
    bc = r.gpu.has('texture-compression-bc') && !RAW;
  const mk = (
    label: string,
    format: GPUTextureFormat,
    layers: number,
    usage = U,
    viewFormats: GPUTextureFormat[] = [],
  ) => d.createTexture({ label, size: [SIZE, SIZE, layers], format, mipLevelCount: mips, usage, viewFormats });
  const normal = mk('matNormal', 'rgba8unorm', n),
    albedo = bc
      ? mk('matAlbedo', 'bc7-rgba-unorm-srgb', n, TU.TEXTURE_BINDING | TU.COPY_DST)
      : mk('matAlbedo', 'rgba8unorm-srgb', n),
    formats: GPUTextureFormat[] = ['rgba8unorm-srgb', 'rgba8unorm', 'rgba16float'];
  // scratch, used by one layer after the other: queue order keeps them apart
  const mom = mk('moments', 'rgba16float', 1),
    flat = bc ? mk('albedo before compression', 'rgba8unorm-srgb', 1, U, ['rgba8unorm']) : albedo,
    blocks = bc
      ? d.createBuffer({ size: (SIZE * SIZE * 4) / 3 + 65536, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC })
      : null;
  const stage = [
    [SIZE, SIZE, 'rgba8unorm-srgb'],
    [SIZE * 3, SIZE * 2, 'r8unorm'],
  ].map(([w, h, format]) =>
    d.createTexture({
      label: 'stage',
      size: [w as number, h as number],
      format: format as GPUTextureFormat,
      usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
    }),
  );
  const layout = d.createBindGroupLayout({
    entries: [0, 1, 2].map(binding => ({
      binding,
      visibility: F,
      texture: { sampleType: 'unfilterable-float' as const },
    })),
  });
  const pipes = await Promise.all(
    [true, false].map(BASE => {
      const m = shader(d, '/src/materials/assemble.wgsl', { BASE }).module;
      return d.createRenderPipelineAsync({
        label: 'assemble',
        layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
        vertex: { module: m },
        fragment: { module: m, targets: formats.map(format => ({ format })) },
      });
    }),
  );
  const pack = bc
    ? await d.createComputePipelineAsync({
        label: 'bc7',
        layout: 'auto',
        compute: { module: shader(d, '/src/materials/bc7.wgsl').module },
      })
    : null;
  const view = (t: GPUTexture, layer: number, k: number, format?: GPUTextureFormat) =>
    t.createView({
      dimension: '2d',
      format,
      baseMipLevel: k,
      mipLevelCount: 1,
      baseArrayLayer: t.depthOrArrayLayers > 1 ? layer : 0,
      arrayLayerCount: 1,
    });
  const one = async (layer: number) => {
    const name = LAYERS[layer],
      img = await Promise.all([bitmap(`/tex/mat/${name}.jpg`), bitmap(`/tex/mat/${name}_d.jpg`)]),
      enc = d.createCommandEncoder({ label: 'assemble:' + name });
    img.forEach((b, i) => {
      d.queue.copyExternalImageToTexture({ source: b }, { texture: stage[i] }, [b.width, b.height]);
      b.close();
    });
    for (let k = 0; k < mips; k++) {
      const src = k
        ? [flat, normal, mom].map(t => view(t, layer, k - 1))
        : [stage[0].createView(), stage[1].createView(), stage[1].createView()];
      const rp = enc.beginRenderPass({
        colorAttachments: [flat, normal, mom].map(t => ({
          view: view(t, layer, k),
          loadOp: 'clear',
          storeOp: 'store',
        })),
      });
      rp.setPipeline(pipes[k ? 1 : 0]);
      rp.setBindGroup(
        0,
        d.createBindGroup({ layout, entries: src.map((resource, binding) => ({ binding, resource })) }),
      );
      rp.draw(3);
      rp.end();
    }
    if (pack && blocks) {
      const size = (k: number) => {
          const w = Math.max(1, SIZE >> k),
            b = Math.ceil(w / 4),
            row = Math.ceil(b / 16) * 256;
          return { b, row, bytes: row * b };
        },
        at: number[] = [];
      let end = 0;
      for (let k = 0; k < mips; k++) {
        at[k] = end;
        end += Math.ceil(size(k).bytes / 256) * 256;
      }
      const cp = enc.beginComputePass({ label: 'bc7' });
      cp.setPipeline(pack);
      for (let k = 0; k < mips; k++) {
        cp.setBindGroup(
          0,
          d.createBindGroup({
            layout: pack.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: view(flat, 0, k, 'rgba8unorm') },
              { binding: 1, resource: { buffer: blocks, offset: at[k], size: size(k).bytes } },
            ],
          }),
        );
        const g = Math.ceil(size(k).b / 8);
        cp.dispatchWorkgroups(g, g);
      }
      cp.end();
      for (let k = 0; k < mips; k++) {
        const { b, row } = size(k);
        enc.copyBufferToTexture(
          { buffer: blocks, offset: at[k], bytesPerRow: row },
          { texture: albedo, mipLevel: k, origin: [0, 0, layer] },
          [b * 4, b * 4],
        );
      }
    }
    d.queue.submit([enc.finish()]);
  };
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < n) {
        const k = next++;
        try {
          await one(k);
        } catch (e) {
          api.missing.push(LAYERS[k]);
          console.warn('[materials] ' + e);
        }
      }
    }),
  );
  for (const t of [...stage, mom, ...(bc ? [flat] : [])]) t.destroy();
  blocks?.destroy();
  r.globals.set('matAlbedo', albedo.createView({ dimension: '2d-array' }));
  r.globals.set('matNormal', normal.createView({ dimension: '2d-array' }));
  api.bytes += (n * SIZE * SIZE * (bc ? 5 : 8) * 4) / 3;
}

/** A grey sheet of size x size planes -> rgba8 array with mips. planes per layer: 4, laid out 2 x 2, layers below each
 *  other. */
async function loadSheet(r: Renderer, api: MaterialsApi, url: string, layers: number): Promise<GPUTexture> {
  const d = r.gpu.device,
    b = await bitmap(url),
    s = b.width / 2,
    tex = d.createTexture({
      label: url,
      size: [s, s, layers],
      format: 'rgba8unorm',
      mipLevelCount: mipCount(s, s),
      usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT,
    });
  const src = d.createTexture({
    size: [b.width, b.height],
    format: 'r8unorm',
    usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT,
  });
  d.queue.copyExternalImageToTexture({ source: b }, { texture: src }, [b.width, b.height]);
  b.close();
  const m = shader(d, '/src/materials/unsheet.wgsl').module,
    p = await d.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: m },
      fragment: { module: m, targets: [{ format: 'rgba8unorm' }] },
    }),
    enc = d.createCommandEncoder(),
    g = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: src.createView() }] });
  for (let k = 0; k < layers; k++) {
    const rp = enc.beginRenderPass({
      colorAttachments: [
        {
          view: tex.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    rp.setPipeline(p);
    rp.setBindGroup(0, g);
    rp.draw(3, 1, 0, k);
    rp.end();
  }
  genMips(d, tex, enc);
  d.queue.submit([enc.finish()]);
  src.destroy();
  api.bytes += (s * s * 4 * layers * 4) / 3;
  return tex;
}

export async function installMaterials(r: Renderer): Promise<MaterialsApi> {
  const api: MaterialsApi = { bytes: 0, missing: [] },
    d = r.gpu.device;
  // names the shaders branch on
  const defines = Object.fromEntries([
    ...Object.entries(MAT).map(([k, v]) => ['MAT_' + k.toUpperCase(), v + 'u']),
    ...SURFACE_TAGS.map((k, i) => ['TAG_' + k.toUpperCase(), i + 'u']),
  ]);
  const layout = d.createBindGroupLayout({
    label: 'ground',
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } }],
  });
  const [road, waves, mask] = await r.track(
    Promise.all([
      loadSheet(r, api, '/tex/road.jpg', 8),
      loadSheet(r, api, '/tex/waves.jpg', 1),
      loadSheet(r, api, '/tex/weather.jpg', 1),
      loadArrays(r, api),
    ]),
  );
  const own = (t: GPUTexture) => {
      const g = d.createBindGroup({
        layout,
        entries: [{ binding: 0, resource: t.createView({ dimension: '2d-array' }) }],
      });
      return { layout, group: () => g };
    },
    base = { vertex: 'world' as const, defines };
  r.globals.set('weatherMask', mask.createView({ dimension: '2d' }));
  r.surfaces.register({
    ...base,
    name: 'ground',
    code: '/src/materials/ground.surface.wgsl',
    hfFn: true,
    passes: ['gbuffer', 'shadow', 'hf', 'cube'],
    group3: own(road),
  });
  r.surfaces.register({
    ...base,
    name: 'marking',
    code: '/src/materials/marking.surface.wgsl',
    passes: ['decal'],
    decalNormal: true,
    group3: own(road),
  });
  r.surfaces.register({
    ...base,
    name: 'water',
    code: '/src/materials/water.surface.wgsl',
    hfFn: true,
    passes: ['gbuffer', 'hf', 'cube'],
    group3: own(waves),
  });
  return api;
}
