// Compiles the WGSL of the materials module in every pass on the CPU (software adapter, nothing is drawn): finds typing
// errors without a GPU. Needs `npm run dev`.
// node tools/tex/check.mjs
import { chromium } from 'playwright-core';

const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const p = await b.newPage();
  p.on('console', m => {
    if (m.type() === 'error') console.log(m.text().slice(0, 1500));
  });
  p.on('pageerror', e => console.log('pageerror ' + e.message));
  await p.goto('http://localhost:5199/__wgsl.json', { waitUntil: 'domcontentloaded' });
  const out = await p.evaluate(async () => {
    const { shader } = await import('/src/gpu/shader.ts'),
      { Globals } = await import('/src/gpu/globals.ts'),
      T = await import('/src/materials/table.ts');
    const a =
      (await navigator.gpu.requestAdapter({ forceFallbackAdapter: true })) ?? (await navigator.gpu.requestAdapter());
    if (!a) return 'no adapter';
    const d = await a.requestDevice({
      requiredFeatures: ['shader-f16', 'float32-filterable'].filter(f => a.features.has(f)),
    });
    new Globals(d);
    const r = [a.info?.vendor + ' ' + a.info?.architecture + ' ' + a.info?.description];
    const defines = Object.fromEntries([
      ...Object.entries(T.MAT).map(([k, v]) => ['MAT_' + k.toUpperCase(), v + 'u']),
      ...T.SURFACE_TAGS.map((k, i) => ['TAG_' + k.toUpperCase(), i + 'u']),
    ]);
    for (const [name, passes, hf] of [
      ['ground', ['gbuffer', 'shadow', 'hf', 'cube'], 1],
      ['marking', ['decal'], 0],
      ['water', ['gbuffer', 'hf', 'cube'], 1],
    ])
      for (const k of passes) {
        const code = `#include <surface_io>\n#include </src/materials/${name}.surface.wgsl>\n#include <surface_epilogue>\n`;
        const s = shader(
          d,
          { name: `${name}.${k}`, code },
          {
            ...defines,
            INSTANCED: false,
            ALPHA_TEST: false,
            HF_FN: !!hf,
            DECAL_NORMAL: name === 'marking',
            PASS_GBUFFER: k === 'gbuffer',
            PASS_DECAL: k === 'decal',
            PASS_SHADOW: k === 'shadow',
            PASS_HF: k === 'hf',
            PASS_CUBE: k === 'cube',
            PASS_FORWARD: false,
          },
        );
        const i = await s.module.getCompilationInfo();
        r.push(`${name}.${k}: ${i.messages.filter(m => m.type === 'error').length} errors`);
      }
    return r.join('\n');
  });
  console.log(out);
} finally {
  await b.close();
}
