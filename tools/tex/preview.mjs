// Draws ground and markings alone, on the CPU (software WebGPU), with one sun and a plain sky: quick looks at the
// shaders without a GPU. Needs `npm run dev`.
// node tools/tex/preview.mjs views.json out.png [cols] [WxH]
// views.json is a list of pictures: { tile: "0_1" | "0_1,0_2" | "" (synthetic street), at: [x, z, yaw, height, pitch],
// w: { wetness, rain, snow, puddles, overcast }, doy, sun: [azimuth, height], fov, ev, ss (oversampling) }
// or by name: { on: "Queen Street West", k: 0, s: .4, side: -1, turn, up, pitch } and { poi: "id", dx, dz, turn, up,
// pitch }
// dbg: 1 draws the albedo. Looking straight down (up: 16, pitch: -89.5), tone: 1.4 also prints its mean over 1.4 m on
// each side of the middle
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const V = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')),
  out = process.argv[3],
  cols = Number(process.argv[4] ?? 2),
  [W, H] = (process.argv[5] ?? '1200x780').split('x').map(Number),
  t0 = Date.now();

const b = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const p = await b.newPage();
  p.on('console', m => {
    if (m.type() !== 'debug' && !/404/.test(m.text())) console.log(m.text().slice(0, 1200));
  });
  p.on('pageerror', e => console.log('pageerror ' + e.message));
  await p.goto('http://localhost:5199/__wgsl.json', { waitUntil: 'domcontentloaded' });
  const png = await p.evaluate(
    async ({ V, W, H, cols }) => {
      const T = await import('/src/materials/table.ts'),
        { shader } = await import('/src/gpu/shader.ts'),
        { Globals } = await import('/src/gpu/globals.ts'),
        F = await import('/src/render/frame.ts'),
        { StructData } = await import('/src/gpu/layout.ts'),
        { VTX } = await import('/src/render/structs.ts'),
        { packLoad } = await import('/src/core/pack.ts'),
        { MAT } = T;
      const snow = V.some(v => v.w?.snow),
        need = [
          'asphalt_smooth',
          'asphalt_worn',
          'asphalt_patched',
          'concrete_slab',
          'concrete_cast',
          'metal_brushed',
          'gravel',
          'concrete_rough',
          'paver_grey',
          'grass',
          'soil',
          'sand',
          'cobble',
          'granite',
          'metal_rust',
          'brick_dark',
          ...(snow ? ['snow'] : []),
        ];
      T.LAYERS.sort((a, b) => (need.includes(b) ? 1 : 0) - (need.includes(a) ? 1 : 0));
      const ad =
          (await navigator.gpu.requestAdapter({ forceFallbackAdapter: true })) ??
          (await navigator.gpu.requestAdapter()),
        d = await ad.requestDevice({
          requiredFeatures: ['float32-filterable'].filter(f => ad.features.has(f)),
          requiredLimits: { maxTextureDimension2D: ad.limits.maxTextureDimension2D },
        });
      console.log('largest texture', ad.limits.maxTextureDimension2D);
      d.addEventListener('uncapturederror', e => console.error(e.error.message));
      const globals = new Globals(d),
        reg = new Map(),
        parts = [],
        mats = T.buildMaterialBuffer(d);
      T.LAYERS.length = need.length;
      const r = {
        gpu: { device: d, queue: d.queue, has: () => false },
        globals,
        surfaces: { all: reg, register: s => (reg.set(s.name, s), s) },
        track: p => p,
        statics: { add: o => parts.push(o) },
        lights: { groups: { add() {} } },
      };
      const get = globalThis.fetch.bind(globalThis);
      // the road sheet is taller than this adapter allows: it is built from eight pieces below
      globalThis.fetch = (u, o) => get(u === '/tex/road.jpg' ? '/tex/waves.jpg' : u, o);
      const { installMaterials } = await import('/src/materials/index.ts');
      const api = await installMaterials(r);
      console.log('textures', Math.round(api.bytes / 1e6), 'MB', api.missing.join());
      const { genMips } = await import('/src/gpu/textures.ts'),
        blob = await (await get('/tex/road.jpg')).blob(),
        N = 1024,
        road = d.createTexture({ size: [N, N, 8], format: 'rgba8unorm', mipLevelCount: 11, usage: 4 | 2 | 16 }),
        oc = new OffscreenCanvas(2 * N, 2 * N).getContext('2d', { willReadFrequently: true });
      for (let k = 0; k < 8; k++) {
        const b = await createImageBitmap(blob, 0, k * 2 * N, 2 * N, 2 * N, {
          colorSpaceConversion: 'none',
          premultiplyAlpha: 'none',
        });
        oc.drawImage(b, 0, 0);
        b.close();
        const s = oc.getImageData(0, 0, 2 * N, 2 * N).data,
          o = new Uint8Array(N * N * 4);
        for (let y = 0, t = 0; y < N; y++)
          for (let x = 0; x < N; x++, t += 4)
            for (let c = 0; c < 4; c++) o[t + c] = s[((y + (c >> 1) * N) * 2 * N + x + (c & 1) * N) * 4];
        d.queue.writeTexture({ texture: road, origin: [0, 0, k] }, o, { bytesPerRow: N * 4 }, [N, N]);
      }
      {
        const enc = d.createCommandEncoder();
        genMips(d, road, enc);
        d.queue.submit([enc.finish()]);
      }
      for (const n of ['ground', 'marking']) {
        const { layout } = reg.get(n).group3,
          g = d.createBindGroup({
            layout,
            entries: [{ binding: 0, resource: road.createView({ dimension: '2d-array' }) }],
          });
        reg.get(n).group3 = { layout, group: () => g };
      }
      const frame = new StructData(F.FrameLayout),
        fb = d.createBuffer({ size: frame.buf.byteLength, usage: 72 }),
        vb = d.createBuffer({ size: 256, usage: 72 }),
        vl = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: { type: 'uniform' } }] }),
        vg = d.createBindGroup({ layout: vl, entries: [{ binding: 0, resource: { buffer: vb } }] }),
        el = d.createBindGroupLayout({ entries: [] }),
        eg = d.createBindGroup({ layout: el, entries: [] });
      globals.set('frame', { buffer: fb });
      globals.set('materials', { buffer: mats });
      globals.set(
        'sampRepeat',
        d.createSampler({
          addressModeU: 'repeat',
          addressModeV: 'repeat',
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
          maxAnisotropy: 8,
        }),
      );
      globals.set('sampClamp', d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }));
      const tail = `
@vertex fn vs_main(v: VIn) -> V2F { let s = surfaceVertex(v); var o: V2F; o.clip = view.viewProj * vec4f(s.wpos, 1.); o.wpos = s.wpos; o.prevClip = o.clip; o.nrm = s.nrm; o.tan = s.tan; o.uv = s.uv; o.data = s.data; o.ids = s.ids; return o; }
@fragment fn fs_main(i: V2F, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let s = surfaceFragment(i, ff); if (view.params.y > .5) { return vec4f(s.albedo, s.alpha); }
  let n = normalize(s.normal); let v = normalize(frame.camPos.xyz - i.wpos); let l = normalize(frame.sunDir.xyz); let h = normalize(v + l); let nl = max(dot(n, l), 0.); let nv = max(dot(n, v), .02); let nh = max(dot(n, h), 0.); let a2 = pow(max(s.rough, .03), 4.); let q = nh * nh * (a2 - 1.) + 1.; let k = s.rough * s.rough * .5;
  let F0 = mix(vec3f(.04), s.albedo, s.metal); let Fs = F0 + (1. - F0) * pow(1. - max(dot(v, h), 0.), 5.); let sp = a2 / (3.1416 * q * q) / (4. * (nl * (1. - k) + k) * (nv * (1. - k) + k)); let rr = reflect(-v, n); let sky = frame.skyAvg.rgb * mix(vec3f(1.5, 1.35, 1.2), vec3f(.6, .8, 1.1), sat(rr.y * 1.5)); let Fe = F0 + (max(vec3f(1. - s.rough), F0) - F0) * pow(1. - nv, 5.);
  return vec4f(s.albedo * (1. - s.metal) * (frame.sunColor.rgb * nl + frame.skyAvg.rgb * 3.1416 * (.55 + .45 * n.y) * mix(1., s.ao, step(.5, s.alpha))) / 3.1416 + min(frame.sunColor.rgb * nl * sp * Fs, vec3f(30.)) + sky * Fe, s.alpha); }`;
      const mk = async name => {
        const s = reg.get(name),
          decal = name === 'marking',
          sh = shader(
            d,
            { name, code: `#include <surface_io>\n#include <${s.code}>\n${tail}` },
            { ...s.defines, PASS_GBUFFER: !decal, PASS_DECAL: decal },
          ),
          info = await sh.module.getCompilationInfo();
        if (info.messages.some(m => m.type === 'error')) throw new Error('wgsl');
        const bl = { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' };
        return {
          uses: sh.uses,
          g3: s.group3.group(),
          pipe: await d.createRenderPipelineAsync({
            layout: d.createPipelineLayout({ bindGroupLayouts: [globals.layout(sh.uses), vl, el, s.group3.layout] }),
            vertex: { module: sh.module, buffers: VTX.world },
            fragment: {
              module: sh.module,
              targets: [
                {
                  format: 'rgba16float',
                  blend: decal ? { color: bl, alpha: { srcFactor: 'zero', dstFactor: 'one' } } : undefined,
                },
              ],
            },
            primitive: { topology: 'triangle-list', cullMode: 'back' },
            depthStencil: {
              format: 'depth32float',
              depthCompare: 'greater-equal',
              depthWriteEnabled: !decal,
              depthBias: decal ? 6 : 0,
              depthBiasSlopeScale: decal ? 1.5 : 0,
            },
          }),
        };
      };
      const P = { ground: await mk('ground'), marking: await mk('marking') },
        geo = new Map();
      const load = async (tile, x, z) => {
        const key = tile + '|' + Math.round(x / 60) + '|' + Math.round(z / 60);
        if (geo.has(key)) return geo.get(key);
        parts.length = 0;
        if (tile)
          for (const t of tile.split(',')) {
            const { arrays: a } = await packLoad(`/city/tiles/${t}.pack`);
            for (const [s, v, i] of [
              ['ground', a.gv, a.gi],
              ['ground', a.dv, a.di],
              ['marking', a.mv, a.mi],
            ])
              if (v?.length) parts.push({ surface: s, vertices: v, indices: i });
          }
        else (await import('/src/lab/street_patch.ts')).addStreetPatch(r);
        const L = [];
        for (const q of parts) {
          if (!P[q.surface]) continue;
          const u = q.vertices,
            f = new Float32Array(u.buffer, u.byteOffset, u.length),
            I = q.indices,
            keep = [];
          for (let k = 0; k < I.length; k += 3) {
            let near = !tile;
            for (let j = 0; j < 3 && !near; j++) near = Math.hypot(f[I[k + j] * 8] - x, f[I[k + j] * 8 + 2] - z) < 130;
            if (near) keep.push(I[k], I[k + 1], I[k + 2]);
          }
          if (!keep.length) continue;
          const v = d.createBuffer({ size: u.byteLength, usage: 40 }),
            i = d.createBuffer({ size: keep.length * 4, usage: 24 });
          d.queue.writeBuffer(v, 0, u.buffer, u.byteOffset, u.byteLength);
          d.queue.writeBuffer(i, 0, new Uint32Array(keep));
          L.push({ s: q.surface, v, i, n: keep.length, f });
        }
        const H = (X, Z) => {
          let best = 1e9,
            y = 0;
          for (const q of L)
            if (q.s === 'ground')
              for (let k = 0; k < q.f.length; k += 8) {
                const e = (q.f[k] - X) ** 2 + (q.f[k + 2] - Z) ** 2;
                if (e < best) {
                  best = e;
                  y = q.f[k + 1];
                }
              }
          return y;
        };
        const g = { L, H };
        geo.set(key, g);
        return g;
      };
      const cv = Object.assign(document.createElement('canvas'), {
          width: W * cols,
          height: H * Math.ceil(V.length / cols),
        }),
        cx = cv.getContext('2d');
      if (V.some(v => v.on || v.poi)) {
        // on: street name, k: which of its lanes (longest first), side: metres to the right, s: place along the lane
        // 0..1; up, pitch, turn as in `at`. poi: id of a place
        const { loadCity } = await import('/src/city/data.ts'),
          C = await loadCity('/city'),
          have = new Set(C.index.tiles.map(t => t.ix + '_' + t.iz));
        for (const q of V)
          if (q.poi) {
            const p = C.pois.find(p => p.id === q.poi);
            if (!p) {
              console.log('no place ' + q.poi);
              q.at = [0, 0];
              continue;
            }
            const x = p.pos[0] + (q.dx ?? 0),
              z = p.pos[2] + (q.dz ?? 0);
            q.at = [x, z, (p.yaw * 180) / Math.PI + (q.turn ?? 0), q.up ?? 1.35, q.pitch ?? -5];
            const T = new Set();
            for (const a of [-1, 1])
              for (const b of [-1, 1]) {
                const t = Math.floor((x + a * 90) / 256) + '_' + Math.floor((z + b * 90) / 256);
                if (have.has(t)) T.add(t);
              }
            q.tile = [...T].join();
            console.log(q.poi, q.at.map(v => +v.toFixed(1)).join());
          }
        for (const q of V)
          if (q.on) {
            const L = C.lanes
                .filter(
                  l =>
                    C.edges[l.edge]?.name === q.on &&
                    (q.kind ? l.kind === q.kind : l.kind === 'car' || l.kind === 'mixed'),
                )
                .sort((a, b) => b.length - a.length),
              l = L[q.k ?? 0];
            if (!l) {
              console.log('no lane on ' + q.on);
              q.at = [0, 0];
              continue;
            }
            const P = l.pts,
              i = Math.min(P.length / 3 - 2, Math.floor((P.length / 3 - 1) * (q.s ?? 0.5))),
              f = (P.length / 3 - 1) * (q.s ?? 0.5) - i,
              dx = P[i * 3 + 3] - P[i * 3],
              dz = P[i * 3 + 5] - P[i * 3 + 2],
              len = Math.hypot(dx, dz),
              x = P[i * 3] + dx * f - (dz / len) * (q.side ?? 0),
              z = P[i * 3 + 2] + dz * f + (dx / len) * (q.side ?? 0);
            q.at = [x, z, (Math.atan2(-dx, -dz) * 180) / Math.PI + (q.turn ?? 0), q.up ?? 1.35, q.pitch ?? -5];
            q.y = P[i * 3 + 1] + (P[i * 3 + 4] - P[i * 3 + 1]) * f;
            const T = new Set();
            for (const a of [-1, 1])
              for (const b of [-1, 1]) {
                const t = Math.floor((x + a * 90) / 256) + '_' + Math.floor((z + b * 90) / 256);
                if (have.has(t)) T.add(t);
              }
            q.tile = [...T].join();
            console.log(
              q.on,
              'cls',
              C.edges[l.edge].cls,
              l.kind,
              'tile',
              Math.floor(x / 256) + '_' + Math.floor(z / 256),
              'at',
              q.at.map(v => +v.toFixed(1)).join(),
            );
          }
      }
      for (let n = 0; n < V.length; n++) {
        const q = V[n],
          ss = q.ss ?? 1,
          w = W * ss,
          h = H * ss,
          [x, z, yaw = 0, up = 1.35, pitch = -4] = q.at,
          G = await load(q.tile ?? '0_1', x, z),
          a = (yaw * Math.PI) / 180,
          y = (q.y ?? G.H(x, z)) + up,
          c = new F.Camera();
        c.fovY = ((q.fov ?? 50) * Math.PI) / 180;
        c.pos = [x, y, z];
        c.target = [
          x - Math.sin(a) * 20 * Math.cos((pitch * Math.PI) / 180),
          y + 20 * Math.sin((pitch * Math.PI) / 180),
          z - Math.cos(a) * 20 * Math.cos((pitch * Math.PI) / 180),
        ];
        c.update(W / H, 0, 0);
        const e = q.w ?? {},
          [az, alt] = (q.sun ?? [200, 45]).map(v => (v * Math.PI) / 180),
          dull = e.overcast ? 0.02 : 1;
        frame.set('camPos', x, y, z, 0.12);
        frame.set('viewProj', c.viewProj);
        frame.set('viewProjNJ', c.viewProj);
        frame.set('time', 12.3, 0.016, 13, q.doy ?? 262);
        frame.set('weather', e.wetness ?? 0, e.rain ?? 0, e.snow ?? 0, 0);
        frame.set('weather2', e.puddles ?? 0, 0, e.overcast ?? 0, 0);
        frame.set('sunDir', Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt), 0.005);
        frame.set('sunColor', 9.2 * dull, 8.7 * dull, 7.9 * dull, 1);
        const sk = e.overcast ? [1.35, 1.35, 1.35] : [0.42, 0.52, 0.7];
        frame.set('skyAvg', ...sk, 0);
        frame.set('wind', 1, 0, 3, 0);
        d.queue.writeBuffer(fb, 0, frame.buf);
        const vu = new Float32Array(56);
        vu.set(c.viewProj, 0);
        vu.set(c.viewProj, 16);
        vu.set(c.viewProj, 32);
        vu.set([x, y, z, 1, 0, q.dbg ? 1 : 0, 0, 0], 48);
        d.queue.writeBuffer(vb, 0, vu);
        const hdr = d.createTexture({ size: [w, h], format: 'rgba16float', usage: 17 }),
          dep = d.createTexture({ size: [w, h], format: 'depth32float', usage: 16 }),
          row = Math.ceil((w * 8) / 256) * 256,
          rb = d.createBuffer({ size: row * h, usage: 9 }),
          en = d.createCommandEncoder(),
          rp = en.beginRenderPass({
            colorAttachments: [
              {
                view: hdr.createView(),
                loadOp: 'clear',
                storeOp: 'store',
                clearValue: q.dbg ? [0, 0, 0, 1] : [sk[0] * 1.2, sk[1] * 1.2, sk[2] * 1.2, 1],
              },
            ],
            depthStencilAttachment: {
              view: dep.createView(),
              depthClearValue: 0,
              depthLoadOp: 'clear',
              depthStoreOp: 'store',
            },
          });
        for (const s of ['ground', 'marking']) {
          const k = P[s];
          rp.setPipeline(k.pipe);
          rp.setBindGroup(0, globals.group(k.uses));
          rp.setBindGroup(1, vg);
          rp.setBindGroup(2, eg);
          rp.setBindGroup(3, k.g3);
          for (const g of G.L)
            if (g.s === s) {
              rp.setVertexBuffer(0, g.v);
              rp.setIndexBuffer(g.i, 'uint32');
              rp.drawIndexed(g.n);
            }
        }
        rp.end();
        en.copyTextureToBuffer({ texture: hdr }, { buffer: rb, bytesPerRow: row }, [w, h]);
        d.queue.submit([en.finish()]);
        await rb.mapAsync(1);
        const src = new Uint16Array(rb.getMappedRange()),
          im = new ImageData(w, h),
          D = im.data,
          half = v => {
            const s = v >> 15 ? -1 : 1,
              E = (v >> 10) & 31,
              m = v & 1023;
            return s * (E ? (E === 31 ? 1e5 : 2 ** (E - 15) * (1 + m / 1024)) : (m / 1024) * 2 ** -14);
          },
          lut = new Float32Array(65536).map((_, i) => {
            let c = half(i);
            if (!(c > 0)) return 0;
            if (!q.dbg) {
              c *= 0.55 * (q.ev ? 2 ** q.ev : 1);
              c = (c * (1 + c / 12)) / (1 + c);
            }
            c = Math.min(1, c);
            return 255 * (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
          });
        if (q.tone) {
          const m = h / (2 * up * Math.tan(c.fovY / 2)),
            R = Math.min(w / 2, q.tone * m),
            s = [0, 0, 0];
          let N = 0;
          for (let j = 0; j < h; j++)
            for (let i = Math.floor(w / 2 - R); i < w / 2 + R; i++, N++)
              for (let k = 0; k < 3; k++) s[k] += half(src[(j * row) / 2 + i * 4 + k]);
          console.log(
            'tone',
            q.on ?? q.at.join(),
            s.map(v => (v / N).toFixed(3)).join(' '),
            'lum',
            ((0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]) / N).toFixed(3),
          );
        }
        for (let j = 0; j < h; j++)
          for (let i = 0, o = (j * row) / 2, t = j * w * 4; i < w; i++, o += 4, t += 4) {
            D[t] = lut[src[o]];
            D[t + 1] = lut[src[o + 1]];
            D[t + 2] = lut[src[o + 2]];
            D[t + 3] = 255;
          }
        const o = new OffscreenCanvas(w, h);
        o.getContext('2d').putImageData(im, 0, 0);
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(o, (n % cols) * W, Math.floor(n / cols) * H, W, H);
        hdr.destroy();
        dep.destroy();
        rb.destroy();
        console.log('view', n, Math.round(performance.now() / 1000), 's');
      }
      return cv.toDataURL('image/png');
    },
    { V, W, H, cols },
  );
  fs.writeFileSync(out, Buffer.from(png.split(',')[1], 'base64'));
  console.log(out, ((Date.now() - t0) / 1000).toFixed(1), 's');
} finally {
  await b.close();
}
