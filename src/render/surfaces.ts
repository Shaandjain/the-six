import type { Gpu } from '../gpu/device';
import type { Globals } from '../gpu/globals';
import { shader, type Defines } from '../gpu/shader';
import { VTX } from './structs';
import { GBUFFER_FORMATS } from './targets';

/** gbuffer: opaque main view | decal: blended into the G-buffer after opaque | shadow: sun cascades | hf: top-down
 *  height clipmap | cube: env cube faces | forward: transparent, lit, after deferred lighting */
export type PassKind = 'gbuffer' | 'decal' | 'shadow' | 'hf' | 'cube' | 'forward';

export interface SurfaceDesc {
  name: string;
  /** WGSL file (e.g. '/src/city/facade.surface.wgsl') following src/shaders/surface_io.wgsl */
  code: string;
  vertex: keyof typeof VTX | GPUVertexBufferLayout[];
  instanced?: boolean;
  cull?: GPUCullMode;
  alphaTest?: boolean;
  /** file defines surfaceHf() */
  hfFn?: boolean;
  passes: PassKind[];
  defines?: Defines;
  /** optional bind group 3 with surface-specific resources */
  group3?: { layout: GPUBindGroupLayout; group: () => GPUBindGroup };
  /** decal pass also blends the normal: weight = alpha * ao of the returned Surface. In every decal `aux` is the share
   *  of the ground's own roughness and metalness that stays (0 = replaced) */
  decalNormal?: boolean;
  /** decal / coplanar nudge toward the camera */
  bias?: number;
  /** draw order inside a pass, low first (default 0) */
  order?: number;
  /** GPU-driven geometry: called once per pass with the pipeline and groups 0, 1, 3 bound, and issues its own draws
   *  (own index buffer, indirect args). view as in Renderer.draw: 0 main, 1..4 cascades, 5 env cube, undefined height
   *  clipmap */
  custom?: (rp: GPURenderPassEncoder, kind: PassKind, view: number | undefined) => void;
}

export interface PassPipe {
  pipe: GPURenderPipeline;
  uses: Set<string>;
}

export interface Surface extends SurfaceDesc {
  pipes: Map<PassKind, PassPipe | Promise<void>>;
}

export class Surfaces {
  readonly all = new Map<string, Surface>();
  readonly viewLayout: GPUBindGroupLayout;
  readonly instLayout: GPUBindGroupLayout;
  private readonly empty: GPUBindGroupLayout;
  readonly emptyGroup: GPUBindGroup;
  pending = 0;

  constructor(
    private gpu: Gpu,
    private globals: Globals,
  ) {
    const d = gpu.device,
      VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    this.viewLayout = d.createBindGroupLayout({
      label: 'view',
      entries: [{ binding: 0, visibility: VF, buffer: { type: 'uniform', hasDynamicOffset: true } }],
    });
    this.instLayout = d.createBindGroupLayout({
      label: 'instances',
      entries: [0, 1, 2].map(b => ({ binding: b, visibility: VF, buffer: { type: 'read-only-storage' as const } })),
    });
    this.empty = d.createBindGroupLayout({ label: 'empty', entries: [] });
    this.emptyGroup = d.createBindGroup({ layout: this.empty, entries: [] });
  }

  register(desc: SurfaceDesc): Surface {
    const s: Surface = { ...desc, pipes: new Map() };
    this.all.set(desc.name, s);
    for (const p of desc.passes) this.build(s, p);
    return s;
  }

  get(name: string): Surface {
    const s = this.all.get(name);
    if (!s) throw new Error('unknown surface ' + name);
    return s;
  }

  /** Ready pipeline or undefined while compiling. */
  pipe(s: Surface, k: PassKind): PassPipe | undefined {
    const p = s.pipes.get(k);
    return p && 'pipe' in p ? p : undefined;
  }

  async ready() {
    while (this.pending)
      await Promise.all([...this.all.values()].flatMap(s => [...s.pipes.values()].filter(p => p instanceof Promise)));
  }

  private build(s: Surface, k: PassKind) {
    const d = this.gpu.device;
    const code = `#include <surface_io>\n#include <${s.code}>\n#include <surface_epilogue>\n`;
    const sh = shader(
      d,
      { name: `${s.name}.${k}`, code },
      {
        ...s.defines,
        INSTANCED: !!s.instanced,
        ALPHA_TEST: !!s.alphaTest,
        HF_FN: !!s.hfFn,
        DECAL_NORMAL: !!s.decalNormal,
        PASS_GBUFFER: k === 'gbuffer',
        PASS_DECAL: k === 'decal',
        PASS_SHADOW: k === 'shadow',
        PASS_HF: k === 'hf',
        PASS_CUBE: k === 'cube',
        PASS_FORWARD: k === 'forward',
      },
    );
    const over: GPUBlendState = {
      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'zero', dstFactor: 'one' },
    };
    const pre: GPUBlendState = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha' },
    }; // hdr.a = how much of the opaque picture still shows: the TAA trusts history less behind rain, smoke and glass
    const add: GPUBlendState = {
      color: { srcFactor: 'one', dstFactor: 'one' },
      alpha: { srcFactor: 'zero', dstFactor: 'one' },
    };
    const W = GPUColorWrite;
    const targets: GPUColorTargetState[] =
      k === 'gbuffer'
        ? GBUFFER_FORMATS.map(format => ({ format }))
        : k === 'decal'
          ? [
              { format: GBUFFER_FORMATS[0], blend: over, writeMask: W.RED | W.GREEN | W.BLUE },
              {
                format: GBUFFER_FORMATS[1],
                blend: s.decalNormal ? over : undefined,
                writeMask: s.decalNormal ? W.RED | W.GREEN : 0,
              },
              { format: GBUFFER_FORMATS[2], blend: over, writeMask: W.RED | W.GREEN },
              { format: GBUFFER_FORMATS[3], blend: add },
              { format: GBUFFER_FORMATS[4], writeMask: 0 },
            ]
          : k === 'hf'
            ? [{ format: 'r32float' }, { format: 'r32uint' }, { format: 'rgba8unorm' }]
            : k === 'cube'
              ? [{ format: 'rgba16float' }]
              : k === 'forward'
                ? [{ format: 'rgba16float', blend: pre }]
                : [];
    const main = k === 'gbuffer' || k === 'decal' || k === 'forward' || k === 'cube';
    const needFs = k !== 'shadow' || !!s.alphaTest;
    const depthStencil: GPUDepthStencilState = main
      ? {
          format: 'depth32float',
          depthCompare: 'greater-equal',
          depthWriteEnabled: k === 'gbuffer' || k === 'cube',
          depthBias: s.bias ?? (k === 'decal' ? 6 : 0),
          depthBiasSlopeScale: k === 'decal' ? 1.5 : 0,
        }
      : {
          format: 'depth32float',
          depthCompare: 'less-equal',
          depthWriteEnabled: true,
          depthBias: k === 'shadow' ? 2 : 0,
          depthBiasSlopeScale: k === 'shadow' ? 1.6 : 0,
        };
    const layouts = [this.globals.layout(sh.uses), this.viewLayout, s.instanced ? this.instLayout : this.empty];
    if (s.group3) layouts.push(s.group3.layout);
    this.pending++;
    const pr = d
      .createRenderPipelineAsync({
        label: `${s.name}.${k}`,
        layout: d.createPipelineLayout({ bindGroupLayouts: layouts }),
        vertex: {
          module: sh.module,
          entryPoint: 'vs_main',
          buffers: typeof s.vertex === 'string' ? VTX[s.vertex] : s.vertex,
        },
        fragment: needFs ? { module: sh.module, entryPoint: 'fs_main', targets } : undefined,
        primitive: {
          topology: 'triangle-list',
          cullMode: k === 'shadow' ? 'none' : (s.cull ?? 'back'),
          unclippedDepth: k === 'shadow',
        },
        depthStencil,
      })
      .then(
        pipe => {
          s.pipes.set(k, { pipe, uses: sh.uses });
        },
        e => {
          console.error(`[pipeline] ${s.name}.${k}: ${e.message}`);
          s.pipes.delete(k);
        },
      )
      .finally(() => {
        this.pending--;
      });
    s.pipes.set(k, pr);
  }
}
