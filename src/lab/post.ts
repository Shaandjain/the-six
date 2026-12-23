import { lab, num, params } from './harness';
import { addRain, addUnderpass, buildSet, bayX } from './post_set';
import { installPost, type PostApi } from '../post';
import { DEG, type Vec3 } from '../core/math';
import type { Renderer } from '../render/renderer';
import { TOGGLE } from '../render/frame';

/** lab/post.html: Bay Street with wires, dashes, railings, lettering and cars, seen from a moving camera.
 *  mode=drive   30 m/s along Bay with a yawing head (default)   mode=chase  behind the player car   mode=still  frozen at t0
 *  mode=photo   a long lens on the parked car: depth of field. focus= (0 = middle of the picture) fstop= fov=
 *  mode=sun     looking into the sun
 *  t0=seconds   scene time of the first frame    v=m/s   wob=degrees of yaw swing
 *  mode=tunnel  at v m/s through an 80 m underpass: contact sheet and log of the exposure. Add gi=1, otherwise it is
 *  not dark in there test=motion  after `n` moving frames (default 90) freeze, build a supersampled reference at the
 *  same camera and report the error
 *                 step=0.56 after=1: the internal resolution changes to 0.56 that many frames before the measured one, as dynamic resolution does
 *  test=still   same with a static camera, plus the flicker left after convergence
 *  bench=1      GPU cost: renders bursts with single passes left out and waits for the queue. Use with --perf and --size 2268x1473
 *  sky=1 gi=1   with the real sky and bounce light modules
 *  rain=1       streaks without motion vectors in front of everything
 *  crops=1      show moving | reference | difference for the interesting regions, magnified
 *  any key of post.look and post.tune: motionBlur= sharpen= grain= cap= sigma= ... */
const MODE = params.get('mode') ?? 'drive',
  TEST = params.get('test'),
  V = num('v', 30),
  WOB = num('wob', 12) * DEG,
  T0 = num('t0', 1),
  N = num('n', 90),
  REF = num('ref', 48);

function cameraAt(r: Renderer, t: number, set: { pose: any }) {
  const z = 500 - V * t,
    yaw = WOB * Math.sin(t * 2.9),
    c = r.camera;
  if (MODE === 'chase') {
    const x = bayX(z) + 3.4 + 0.25 * Math.sin(t * 1.7),
      y = 0.06 * Math.sin(t * 1.7 + 0.6);
    set.pose(t, { pos: [x, 0, z], yaw: y, roll: 0.012 * Math.sin(t * 5), dist: V * t });
    r.frame.set('carPos', x, 0, z, y);
    c.pos = [x + 0.3 * Math.sin(t * 1.3), 1.75 + 0.02 * Math.sin(t * 7), z + 5.9];
    c.target = [x + 0.1 * Math.sin(t * 1.1), 1.15, z - 4];
  } else if (MODE === 'sun') {
    const x = bayX(z) + num('px', 0),
      s = r.env.sunDir;
    set.pose(t);
    c.pos = [x, num('py', 1.4), z];
    c.target = [x + s[0] * 9 + num('tx', 0), c.pos[1] + s[1] * 9 + num('ty', -1), z + s[2] * 9];
  } else if (MODE === 'photo') {
    const x = bayX(z) + 3.4;
    set.pose(T0, { pos: [x, 0, z], yaw: 0, roll: 0, dist: 0 });
    r.frame.set('carPos', x, 0, z, 0);
    c.pos = [x + num('px', 2.6), num('py', 0.9), z + num('pz', 9.5)];
    c.target = [x + num('tx', 0.2), num('ty', 0.75), z];
  } else {
    set.pose(t);
    const x = bayX(z) + 3.2;
    c.pos = [x, 1.3, z];
    c.target = [x - Math.sin(yaw), 1.3 + 0.035 + 0.01 * Math.sin(t * 6), z - Math.cos(yaw)];
  }
}

async function readHdr(r: Renderer, tex: GPUTexture): Promise<Float32Array> {
  const d = r.gpu.device,
    w = tex.width,
    h = tex.height,
    bpr = Math.ceil((w * 8) / 256) * 256,
    b = d.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    e = d.createCommandEncoder();
  e.copyTextureToBuffer({ texture: tex }, { buffer: b, bytesPerRow: bpr }, [w, h]);
  d.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const s = new Float16Array(b.getMappedRange()),
    o = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) o[y * w * 4 + x] = s[(y * bpr) / 2 + x];
  b.unmap();
  b.destroy();
  return o;
}

/** the same simple curve for both images, so that the numbers do not depend on the look */
const show = (x: number) => {
  const v = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14),
    c = v < 0 ? 0 : v > 1 ? 1 : v;
  return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
};

type Img = { w: number; h: number; d: Float32Array };

const toDisplay = (f: Float32Array, w: number, h: number, ev: number): Img => {
  const d = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) d[i * 3 + k] = show(f[i * 4 + k] * ev);
  return { w, h, d };
};

interface Box {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function measure(a: Img, b: Img, q: Box) {
  let se = 0,
    ae = 0,
    n = 0;
  const L = (m: Img, i: number) => 0.2126 * m.d[i] + 0.7152 * m.d[i + 1] + 0.0722 * m.d[i + 2];
  let ss = 0,
    sn = 0;
  for (let y = q.y; y < q.y + q.h; y++)
    for (let x = q.x; x < q.x + q.w; x++) {
      const i = (y * a.w + x) * 3;
      for (let k = 0; k < 3; k++) {
        const e = a.d[i + k] - b.d[i + k];
        se += e * e;
        ae += Math.abs(e);
        n++;
      }
    }
  for (let y = q.y; y + 8 <= q.y + q.h; y += 4)
    for (let x = q.x; x + 8 <= q.x + q.w; x += 4) {
      let sa = 0,
        sb = 0,
        aa = 0,
        bb = 0,
        ab = 0;
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 8; i++) {
          const o = ((y + j) * a.w + x + i) * 3,
            u = L(a, o),
            v = L(b, o);
          sa += u;
          sb += v;
          aa += u * u;
          bb += v * v;
          ab += u * v;
        }
      const ma = sa / 64,
        mb = sb / 64,
        va = aa / 64 - ma * ma,
        vb = bb / 64 - mb * mb,
        c = ab / 64 - ma * mb;
      ss += ((2 * ma * mb + 6.5) * (2 * c + 58.5)) / ((ma * ma + mb * mb + 6.5) * (va + vb + 58.5));
      sn++;
    }
  return {
    psnr: +(10 * Math.log10(65025 / Math.max(se / n, 1e-9))).toFixed(2),
    ssim: +(ss / Math.max(1, sn)).toFixed(4),
    mae: +(ae / n).toFixed(3),
  };
}

function boxAround(r: Renderer, name: string, pts: Vec3[], pad = 6): Box {
  const T = r.targets,
    m = r.camera.viewProjNJ;
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    d = -1e9;
  for (const p of pts) {
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15],
      x = (((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w) * 0.5 + 0.5) * T.outW,
      y = (0.5 - 0.5 * ((m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w)) * T.outH;
    a = Math.min(a, x);
    b = Math.min(b, y);
    c = Math.max(c, x);
    d = Math.max(d, y);
  }
  const x = Math.max(0, Math.floor(a - pad)),
    y = Math.max(0, Math.floor(b - pad));
  return {
    name,
    x,
    y,
    w: Math.max(9, Math.min(T.outW - x, Math.ceil(c + pad) - x)),
    h: Math.max(9, Math.min(T.outH - y, Math.ceil(d + pad) - y)),
  };
}

function regions(r: Renderer, t: number): Box[] {
  const z = 500 - V * t,
    at = (d: number, dx: number, y: number): Vec3 => [bayX(z - d) + dx, y, z - d];
  return [
    { name: 'full', x: 0, y: 0, w: r.targets.outW, h: r.targets.outH },
    boxAround(r, 'wires 25-110m', [at(25, 1.7, 5.7), at(110, 1.7, 5.4), at(25, -1.7, 5.7), at(110, -1.7, 5.4)], 2),
    boxAround(r, 'dashes 60-140m', [at(60, 3.5, 0), at(60, -3.5, 0), at(140, 3.5, 0), at(140, -3.5, 0)], 3),
    boxAround(r, 'signs 20-60m', [at(20, 5.5, 3), at(60, 5.5, 3), at(20, 11, 5.2), at(60, 11, 5.2)], 2),
    boxAround(r, 'facades', [at(60, -14, 8), at(60, -14, 40), at(160, -14, 8), at(160, -14, 40)], 0),
  ];
}

function paint(img: Img, q: Box, s: number, f: (i: number, k: number) => number) {
  const c = document.createElement('canvas');
  c.width = q.w;
  c.height = q.h;
  const g = c.getContext('2d')!,
    m = g.createImageData(q.w, q.h);
  for (let y = 0; y < q.h; y++)
    for (let x = 0; x < q.w; x++) {
      const i = ((q.y + y) * img.w + q.x + x) * 3,
        o = (y * q.w + x) * 4;
      for (let k = 0; k < 3; k++) m.data[o + k] = f(i, k);
      m.data[o + 3] = 255;
    }
  g.putImageData(m, 0, 0);
  c.style.cssText = `width:${q.w * s}px;height:${q.h * s}px;image-rendering:pixelated;display:block`;
  return c;
}

function sheet(a: Img, b: Img, boxes: Box[]) {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;inset:0;background:#111;color:#ddd;font:11px sans-serif;overflow:hidden;display:flex;flex-direction:column;gap:3px';
  for (const q of boxes) {
    const s = Math.max(1, Math.floor(Math.min((innerWidth - 8) / 3 / Math.min(q.w, 170), 4))),
      W = Math.floor((innerWidth - 8) / 3 / s),
      H = Math.min(q.h, Math.floor(innerHeight / boxes.length / s) - 4),
      c: Box = {
        ...q,
        x: q.x + Math.max(0, (q.w - W) >> 1),
        y: q.y + Math.max(0, (q.h - H) >> 1),
        w: Math.min(q.w, W),
        h: H,
      };
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:4px;position:relative';
    row.append(
      paint(a, c, s, (i, k) => a.d[i + k]),
      paint(a, c, s, (i, k) => b.d[i + k]),
      paint(a, c, s, (i, k) => 128 + (a.d[i + k] - b.d[i + k]) * 2),
    );
    const l = document.createElement('div');
    l.textContent = `${q.name}   ours | reference | difference x2`;
    l.style.cssText = 'position:absolute;left:2px;top:0;background:#000b;padding:0 4px';
    row.append(l);
    el.append(row);
  }
  document.body.append(el);
}

/** Milliseconds of GPU time per frame. A burst of frames is submitted at once and the clock stops when the queue is
 *  empty, so the GPU runs at full speed and overlapping passes are not counted twice. The cost of a pass is the
 *  difference between a burst with and without it (third-best of 40: the machine is shared). */
function bench(r: Renderer, post: PostApi, move: (n: number) => void) {
  let done = () => {},
    started = false;
  r.track(new Promise<void>(f => (done = f)));
  const burst = 6,
    rounds = num('rounds', 40),
    on = (k: string, v: boolean) => {
      r.pass(k)!.enabled = v;
    },
    T = (bit: number, v: boolean) => {
      r.toggles = v ? r.toggles | bit : r.toggles & ~bit;
    };
  const cases: [string, () => void, () => void][] = [
    ['all', () => {}, () => {}],
    ['taa', () => on('taa', false), () => on('taa', true)],
    ['tonemap', () => on('tonemap', false), () => on('tonemap', true)],
    ['bloom', () => T(TOGGLE.BLOOM, false), () => T(TOGGLE.BLOOM, true)],
    [
      'local',
      () => {
        post.look.even = 0;
      },
      () => {
        post.look.even = 1;
      },
    ],
    ['motion blur', () => T(TOGGLE.MOTIONBLUR, false), () => T(TOGGLE.MOTIONBLUR, true)],
    [
      'sharpen',
      () => {
        post.look.sharpen = 0;
      },
      () => {
        post.look.sharpen = 0.5;
      },
    ],
    [
      'all post',
      () => ['taa', 'tonemap', 'bloom'].forEach(k => on(k, false)),
      () => ['taa', 'tonemap', 'bloom'].forEach(k => on(k, true)),
    ],
  ];
  return (_dt: number, n: number) => {
    move(n);
    if (started || r.loading > 1 || n < 30) return;
    started = true;
    const render = r.render.bind(r);
    r.render = () => {}; // the harness keeps calling it; its frames would pile up in the queue
    void (async () => {
      const t: number[][] = cases.map(() => []);
      let f = 0;
      r.prof.every = 1e9;
      for (let k = 0; k < rounds; k++)
        for (let i = 0; i < cases.length; i++) {
          cases[i][1]();
          move(f % 300);
          render(1 / 60);
          await r.gpu.queue.onSubmittedWorkDone();
          const a = performance.now();
          for (let j = 0; j < burst; j++) {
            move(f++ % 300);
            render(1 / 60);
          }
          await r.gpu.queue.onSubmittedWorkDone();
          t[i].push((performance.now() - a) / burst);
          cases[i][2]();
        }
      const mid = t.map(x => x.sort((a, b) => a - b)[2]),
        out: Record<string, number> = { frame: +mid[0].toFixed(2) };
      cases.slice(1).forEach(([k], i) => {
        out[k] = +(mid[0] - mid[i + 1]).toFixed(2);
      });
      r.render = render;
      console.log(`[lab] ${r.targets.w}x${r.targets.h} -> ${r.outW}x${r.outH} ms ` + JSON.stringify(out));
      done();
    })();
  };
}

function tunnel(r: Renderer, post: PostApi, set: { pose: any }) {
  addUnderpass(r);
  let done = () => {},
    start = -1,
    f = 0;
  r.track(new Promise<void>(x => (done = x)));
  const render = r.render.bind(r),
    v = num('v', 16),
    end = 160 / v,
    cols = 5,
    rows = 4,
    S = document.createElement('canvas'),
    g = S.getContext('2d')!,
    log: string[] = [];
  S.width = innerWidth;
  S.height = innerHeight;
  S.style.cssText = 'position:fixed;inset:0';
  const w = S.width / cols,
    h = S.height / rows;
  r.render = dt => {
    render(dt);
    if (start < 0 || f >= cols * rows) return;
    const t = (r.frameNo - start) / 60;
    if (t < (f * end) / (cols * rows)) return;
    const x = (f % cols) * w,
      y = Math.floor(f / cols) * h;
    g.drawImage(r.gpu.canvas, x, y, w - 2, h - 2);
    g.fillStyle = '#000a';
    g.fillRect(x, y, 120, 15);
    g.fillStyle = '#fff';
    g.font = '11px sans-serif';
    g.fillText(`${t.toFixed(1)} s   ${Math.log2(r.exposure.value).toFixed(2)} stops`, x + 4, y + 11);
    log.push(`${t.toFixed(1)}:${Math.log2(r.exposure.value).toFixed(2)}/${post.exposure.target.toFixed(2)}`);
    if (++f === cols * rows) {
      document.body.append(S);
      console.log('[lab] seconds:stops/target ' + log.join(' '));
      done();
    }
  };
  return (_dt: number, n: number) => {
    if (start < 0 && r.loading <= 1 && n > 60) {
      start = r.frameNo;
      r.camera.cut = true;
    }
    const t = start < 0 ? 0 : (r.frameNo - start) / 60,
      z = 366 - v * t;
    set.pose(t);
    r.camera.pos = [bayX(z) + 1.8, 1.3, z];
    r.camera.target = [bayX(z - 30) + 1.8, 1.5, z - 30];
  };
}

lab(async ({ r }) => {
  if (params.has('sky')) (await import('../sky')).installSky(r);
  if (params.has('gi')) await (await import('../gi')).installGi(r);
  const post: PostApi = installPost(r),
    set = await buildSet(r);
  (window as any).__post = post;
  if (MODE === 'chase') post.car = [1, 0.75, 2.4];
  for (const k of Object.keys(post.tune) as (keyof typeof post.tune)[]) if (params.has(k)) post.tune[k] = num(k, 0);
  for (const k of Object.keys(post.look) as (keyof typeof post.look)[]) if (params.has(k)) post.look[k] = num(k, 0);
  if (params.has('rain')) addRain(r);
  if (MODE === 'photo') {
    r.camera.fovY = num('fov', 26) * DEG;
    Object.assign(post.dof, { on: !params.has('nodof'), focus: num('focus', 8), fstop: num('fstop', 1.4) });
  }
  if (params.has('bench')) return bench(r, post, n => cameraAt(r, T0 + n / 60, set));
  if (MODE === 'tunnel') return tunnel(r, post, set);
  if (!TEST) return (dt, n) => cameraAt(r, MODE === 'still' || MODE === 'photo' ? T0 : T0 + n * dt, set);
  let done = () => {};
  r.track(new Promise<void>(f => (done = f)));
  let phase = 0,
    start = 0,
    t = 0;
  const shots: Promise<Float32Array>[] = [],
    S = num('scale', 1);
  return (dt, n) => {
    if (r.loading > 1 && phase === 0) {
      start = n + 1;
      cameraAt(r, T0, set);
      return;
    } // shaders still compiling
    if (phase === 0 && n === start) {
      r.camera.cut = true;
      r.frameNo = 0;
    } // same jitter sequence in every run
    if (phase === 0) {
      if (n === start + 30) r.exposure.auto = false;
      if (params.has('step') && n === start + N - num('after', 1)) r.resize(r.outW, r.outH, num('step', 0.5));
      if (n < start + N) {
        t = T0 + (TEST === 'still' ? 0 : (n - start) * dt);
        cameraAt(r, t, set);
        return;
      }
      if (TEST === 'still' && shots.length < 12) {
        shots.push(readHdr(r, r.targets.resolved.tex));
        cameraAt(r, t, set);
        return;
      } // keep the camera still and watch it flicker
      if (TEST !== 'still') shots.push(readHdr(r, r.targets.resolved.tex));
      phase = 1;
      start = n;
      post.taa.accumulate = true;
      cameraAt(r, t, set);
      r.resize(r.outW, r.outH, 2);
      r.camera.cut = true;
      return;
    }
    cameraAt(r, t, set);
    if (phase === 1 && n === start + REF) {
      phase = 2;
      const ref = readHdr(r, r.targets.resolved.tex),
        box = regions(r, t),
        ev = r.exposure.value;
      Promise.all([...shots, ref]).then(all => {
        const w = r.outW,
          h = r.outH,
          b = toDisplay(all.pop()!, w, h, ev),
          im = all.map(f => toDisplay(f, w, h, ev)),
          a = im[im.length - 1];
        const out: any = { test: TEST, scale: S, speed: V };
        for (const q of box) out[q.name] = measure(a, b, q);
        if (TEST === 'still') {
          let s = 0,
            worst = 0;
          const n = im.length;
          for (let i = 0; i < w * h * 3; i++) {
            let m = 0,
              v = 0;
            for (const x of im) m += x.d[i];
            m /= n;
            for (const x of im) v += (x.d[i] - m) ** 2;
            v = Math.sqrt(v / n);
            s += v;
            if (v > 4) worst++;
          }
          out.flicker = +(s / (w * h * 3)).toFixed(4);
          out.flickerPixels = +((worst / (w * h * 3)) * 100).toFixed(3) + '%';
        }
        console.log('[lab] ' + JSON.stringify(out));
        (window as any).__result = out;
        if (params.has('crops')) sheet(a, b, box.slice(1));
        done();
      });
    }
  };
});
