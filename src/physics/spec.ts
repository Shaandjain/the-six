/** Porsche 911 GT3 RS (992) in numbers. Dimensions, masses, ratios, engine output and downforce are published figures;
 *  stiffness, damping and tyre constants are tuned until the manoeuvre tests (tools/test/physics.mjs) land on the
 *  published performance. SI units, radians. */
import { DEG } from '../core/math';

const wheelbase = 2.457,
  frontShare = 0.4; // share of the weight on the front axle at rest

export const SPEC = {
  mass: 1450,
  wheelbase,
  frontShare,
  cogH: 0.45,
  /** about X (pitch), Y (yaw), Z (roll) through the centre of gravity */
  inertia: [1880, 2060, 520] as const,
  length: 4.572,
  width: 1.9,
  height: 1.322,
  /** front axle to the tip of the nose, measured in docs/research/car-shape.md */
  overhang: 1.036,
  /** axle positions behind the centre of gravity (+Z is rearward) */
  zF: -wheelbase * (1 - frontShare),
  zR: wheelbase * frontShare,

  front: {
    halfTrack: 0.815,
    radius: 0.35,
    width: 0.275,
    tyreK: 330e3,
    tyreC: 2000,
    inertia: 1.35,
    unsprung: 40,
    /** wheel rate N/m, its growth per metre of travel, damping in bump and rebound (N s/m), anti-roll bar N/m per
     *  side */
    k: 40e3,
    prog: 5,
    cBump: 2700,
    cReb: 4200,
    arb: 16e3,
    /** metres of travel from rest: bump stop starts, its stiffness, hard limit, full droop; camber and toe change per
     *  metre of travel */
    stop: 0.085,
    stopK: 190e3,
    bump: 0.15,
    droop: 0.08,
    camber: -2.0 * DEG,
    camberGain: -22 * DEG,
    toe: -0.04 * DEG,
    bumpToe: -3 * DEG,
    /** roll-centre height, share of the pitch force carried by the links (anti-dive, anti-squat) */
    rc: 0.06,
    anti: 0.07,
    mu: 1.5,
    muX: 1.3,
    peakY: 0.128,
    peakX: 0.105,
    load: 0.075,
    relaxY: 0.32,
    relaxX: 0.16,
  },
  rear: {
    halfTrack: 0.791,
    radius: 0.367,
    width: 0.335,
    tyreK: 380e3,
    tyreC: 2400,
    inertia: 1.9,
    unsprung: 46,
    k: 62e3,
    prog: 5,
    cBump: 4100,
    cReb: 6200,
    arb: 9e3,
    stop: 0.085,
    stopK: 230e3,
    bump: 0.15,
    droop: 0.09,
    camber: -1.7 * DEG,
    camberGain: -16 * DEG,
    toe: 0.12 * DEG,
    bumpToe: 5 * DEG,
    rc: 0.09,
    anti: 0.05,
    mu: 1.47,
    muX: 1.42,
    peakY: 0.118,
    peakX: 0.11,
    load: 0.055,
    relaxY: 0.36,
    relaxX: 0.18,
  },
  /** tyre load where the carcass bottoms out, N: on a landing, on a kerb */
  thump: [14e3, 6500] as const,
  /** a wheel is never drawn higher than this above its rest position, or the tyre would show through the arch on a
   *  kerb */
  archRoom: 0.075,
  /** streetcar rails stand this much proud of the worn concrete, metres: the tick when a wheel crosses them */
  railLip: 0.004,
  steerMax: 38 * DEG,
  /** Ackermann share */
  ackermann: 0.6,
  /** rear axle steering: share of the front angle at town and motorway speed, and its limit */
  rearSteer: [-0.075, 0.055] as const,
  rearSteerMax: 2 * DEG,

  engine: {
    idle: 850,
    redline: 9000,
    inertia: 0.115,
    /** full-throttle torque, N m */
    rpm: [
      0, 900, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6300, 6800, 7300, 7800, 8250, 8500, 8800,
      9000, 9500,
    ],
    nm: [180, 255, 300, 330, 352, 368, 384, 400, 416, 433, 450, 462, 465, 463, 458, 452, 444, 434, 421, 408, 330],
    /** motoring torque: constant and per 1000 rpm */
    drag: [24, 7.2] as const,
    /** seconds from pedal to torque */
    lag: 0.045,
  },
  gears: {
    ratio: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84],
    reverse: 3.42,
    final: 4.27,
    eff: 0.845,
    /** seconds */
    shiftUp: 0.07,
    shiftDown: 0.095,
  },
  diff: { preload: 90, power: 0.34, coast: 0.22 },
  /** N m per wheel at full pedal, seconds until the pressure is there */
  brakes: { front: 4300, rear: 2300, hand: 3200, lag: 0.075 },

  aero: {
    rho: 1.2,
    cdA: 1.0,
    cdaDrs: 0.855,
    cdaAirbrake: 1.3,
    clFront: 0.7,
    clRear: 1.49,
    /** share of downforce kept with the flap open */
    drsLift: 0.42,
    side: 1.9,
  },
};

export type AxleSpec = typeof SPEC.front;
export type Spec = typeof SPEC;
