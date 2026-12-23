/** The few stars that survive the lights of Toronto: real positions, magnitudes and colours, drawn as points behind
 *  everything. */
import { DEG, type Vec3 } from '../core/math';
import { enuToWorld } from '../render/env';
import type { Renderer } from '../render/renderer';

/** right ascension in hours, declination in degrees, magnitude, colour index B-V */
const STARS = [
  [6.752, -16.72, -1.46, 0],
  [14.261, 19.18, -0.05, 1.23],
  [18.616, 38.78, 0.03, 0],
  [5.278, 46, 0.08, 0.8],
  [5.242, -8.2, 0.13, -0.03],
  [7.655, 5.22, 0.34, 0.42],
  [5.919, 7.41, 0.5, 1.85],
  [19.846, 8.87, 0.76, 0.22],
  [4.599, 16.51, 0.86, 1.54],
  [16.49, -26.43, 0.96, 1.83],
  [13.42, -11.16, 0.97, -0.23],
  [7.755, 28.03, 1.14, 1],
  [22.961, -29.62, 1.16, 0.09],
  [20.69, 45.28, 1.25, 0.09],
  [10.139, 11.97, 1.39, -0.11],
  [6.977, -28.97, 1.5, -0.21],
  [7.577, 31.89, 1.58, 0.03],
  [17.56, -37.1, 1.62, -0.22],
  [5.419, 6.35, 1.64, -0.22],
  [5.438, 28.61, 1.65, -0.13],
  [5.604, -1.2, 1.69, -0.18],
  [5.679, -1.94, 1.77, -0.2],
  [12.9, 55.96, 1.77, -0.02],
  [11.062, 61.75, 1.79, 1.07],
  [3.405, 49.86, 1.8, 0.48],
  [7.14, -26.39, 1.84, 0.68],
  [18.403, -34.38, 1.85, -0.03],
  [13.792, 49.31, 1.86, -0.19],
  [5.992, 44.95, 1.9, 0.08],
  [6.629, 16.4, 1.92, 0],
  [2.53, 89.26, 1.98, 0.6],
  [6.378, -17.96, 1.98, -0.23],
  [9.46, -8.66, 1.98, 1.44],
  [2.12, 23.46, 2, 1.15],
  [0.726, -17.99, 2.04, 1.02],
  [18.921, -26.3, 2.05, -0.22],
  [13.399, 54.93, 2.04, 0.02],
  [5.796, -9.67, 2.09, -0.17],
  [0.14, 29.09, 2.06, -0.11],
  [1.162, 35.62, 2.05, 1.58],
  [17.582, 12.56, 2.08, 0.15],
  [14.845, 74.16, 2.08, 1.47],
  [11.818, 14.57, 2.13, 0.09],
  [3.136, 40.96, 2.12, -0.05],
  [2.065, 42.33, 2.1, 1.37],
  [20.37, 40.26, 2.23, 0.68],
  [5.533, -0.3, 2.23, -0.22],
  [0.675, 56.54, 2.23, 1.17],
  [0.153, 59.15, 2.27, 0.34],
  [11.031, 56.38, 2.37, -0.02],
  [11.897, 53.69, 2.44, 0],
  [0.945, 60.72, 2.47, -0.15],
  [21.31, 62.59, 2.51, 0.22],
  [23.063, 28.08, 2.42, 1.67],
  [23.08, 15.21, 2.49, -0.04],
  [17.943, 51.49, 2.23, 1.52],
  [15.578, 26.71, 2.23, -0.02],
  [10.333, 19.84, 2.08, 1.13],
  [21.736, 9.88, 2.39, 1.52],
  [20.77, 33.97, 2.46, 1.03],
  [12.257, 57.03, 3.31, 0.08],
  [1.43, 60.24, 2.68, 0.13],
  [1.906, 63.67, 3.38, -0.15],
  [11.235, 20.52, 2.56, 0.12],
  [19.512, 27.96, 3.05, 1.13],
  [19.75, 45.13, 2.87, -0.03],
  [19.771, 10.61, 2.72, 1.52],
  [16.503, 21.49, 2.77, 0.94],
  [15.737, 6.43, 2.65, 1.17],
  [14.75, 27.07, 2.37, 0.97],
] as const;

const LAT = 43.6524 * DEG,
  LON = -79.3816;

/** world direction of a point of the celestial sphere at a local clock time */
export function skyToWorld(ra: number, dec: number, hour: number, doy: number): Vec3 {
  const ut = hour - (doy >= 67 && doy < 305 ? 1 : 0) + 5,
    lst = 6.62 + 0.0657098 * doy + 1.002738 * ut + LON / 15,
    H = (lst - ra) * 15 * DEG,
    d = dec * DEG;
  return enuToWorld(
    -Math.cos(d) * Math.sin(H),
    Math.cos(LAT) * Math.sin(d) - Math.sin(LAT) * Math.cos(d) * Math.cos(H),
    Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(H),
  );
}

/** direction of the moon's north pole: within two degrees of the pole of the ecliptic */
export const moonPole = (hour: number, doy: number) => skyToWorld(18, 66.56, hour, doy);

export function installStars(r: Renderer) {
  const d = r.gpu.device,
    N = STARS.length,
    data = new Float32Array(N * 8),
    buf = d.createBuffer({
      label: 'stars',
      size: data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  STARS.forEach(([, , m, bv], i) => {
    const t = Math.min(1, Math.max(0, (bv + 0.2) / 1.9));
    data.set([0.8 + 0.32 * t, 0.92, 1.18 - 0.55 * t, 2.54e-8 * 10 ** (-0.4 * m)], i * 8 + 4);
  }); // colour, illuminance in units of 100 lux
  const layout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }] }),
    group = d.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: buf } }] });
  const p = r.fullscreen(
    '/src/sky/stars.wgsl',
    layout,
    [
      {
        format: 'rgba16float',
        blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
      },
    ],
    { COUNT: N * 2 },
    { depth: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' } },
  );
  let on = false;
  r.install({
    name: 'stars',
    stage: 'transparent',
    order: -5,
    update: () => {
      const e = r.env;
      on = e.sunDir[1] < -0.07 && e.weather.overcast < 0.9;
      if (!on) return;
      STARS.forEach(([ra, dec], i) => data.set(skyToWorld(ra, dec, e.hour, e.doy), i * 8));
      d.queue.writeBuffer(buf, 0, data);
    },
    record: (enc, _, prof) => {
      if (!on || !p.pipe) return;
      const T = r.targets,
        rp = enc.beginRenderPass({
          label: 'stars',
          colorAttachments: [{ view: T.hdr.view, loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: T.depth.view, depthReadOnly: true },
          ...prof.ts('stars'),
        });
      rp.setPipeline(p.pipe);
      rp.setBindGroup(0, r.globals.group(p.uses));
      rp.setBindGroup(1, group);
      rp.draw(3, N);
      rp.end();
    },
  });
}
