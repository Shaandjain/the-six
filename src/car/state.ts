/** The uniform block of the car's surfaces: `struct Car` in car_common.wgsl, four numbers per line, same order. */
const LINES = [
  'paint',
  'edge',
  'wheel',
  'caliper',
  'lampA',
  'lampB',
  'dirt',
  'weather',
  'disc',
  'omega',
  'turn',
  'quat',
  'dash',
  'info',
  'wiper',
  'front',
  'ground0',
  'ground1',
  'ground2',
  'ground3',
  'axle0',
  'axle1',
  'axle2',
  'axle3',
] as const;

export type StateLine = (typeof LINES)[number];

export class CarState {
  readonly data = new Float32Array(LINES.length * 4);
  readonly buf: GPUBuffer;

  constructor(private device: GPUDevice) {
    this.buf = device.createBuffer({
      label: 'car',
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  set(line: StateLine, v: ArrayLike<number>, at = 0) {
    this.data.set(v, LINES.indexOf(line) * 4 + at);
  }

  upload() {
    this.device.queue.writeBuffer(this.buf, 0, this.data);
  }
}
