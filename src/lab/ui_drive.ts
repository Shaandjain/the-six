/** Simulated driving for the UI lab: follows a real route with plausible speed, gears and revs. */
import type { Ctx } from '../game/api';
import type { Vec3 } from '../core/math';

const TOP = [0, 72, 108, 148, 190, 232, 276, 325]; // km/h at 9000 rpm per gear

export function simulate(ctx: Ctx, from: Vec3, to: Vec3, cap = 26) {
  const r = ctx.city.route(from, to)!,
    P = r.pts.slice(),
    n = P.length / 3,
    S = new Float32Array(n);
  for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 2] - P[i * 3 - 1]);
  let s = 0,
    v = 0,
    i = 0,
    gear = 1;
  const p = ctx.player;
  const curve = (at: number) => {
    for (const t of r.turns)
      if (t.s > at - 4 && t.s - at < (v * v) / 14 + 4) return Math.sqrt(36 + 2 * 7 * Math.max(0, t.s - at));
    return cap;
  };
  return (dt: number) => {
    const want = S[n - 1] - s < 60 ? 0 : curve(s),
      a = Math.max(-9, Math.min(gear < 3 ? 7.5 : 4.5, (want - v) * 2));
    v = Math.max(0, v + a * dt);
    s = Math.min(S[n - 1], s + v * dt);
    while (i < n - 2 && S[i + 1] < s) i++;
    const u = (s - S[i]) / Math.max(0.01, S[i + 1] - S[i]),
      x = P[i * 3] + (P[i * 3 + 3] - P[i * 3]) * u,
      z = P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * u,
      yaw = Math.atan2(-(P[i * 3 + 3] - P[i * 3]), -(P[i * 3 + 5] - P[i * 3 + 2]));
    let d = yaw - p.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.yaw += d * Math.min(1, dt * 5);
    p.pos = [x, P[i * 3 + 1], z];
    p.speed = v;
    const lat = v * d * 1.2;
    p.accel = [-Math.sin(p.yaw) * a - Math.cos(p.yaw) * lat, 0, -Math.cos(p.yaw) * a + Math.sin(p.yaw) * lat];
    p.throttle = a > 0 ? Math.min(1, a / 5) : 0;
    p.brake = a < 0 ? Math.min(1, -a / 8) : 0;
    const kmh = v * 3.6,
      up = kmh > TOP[gear] * (a > 2 ? 0.985 : 0.6) && gear < 7,
      dn = gear > 1 && kmh < TOP[gear - 1] * (a > 2 ? 0.6 : 0.42);
    if (up || dn) {
      const f = gear;
      gear += up ? 1 : -1;
      ctx.bus.emit('gear', { from: f, to: gear });
    }
    p.gear = gear;
    p.rpm = Math.max(900, (kmh / TOP[gear]) * 9000);
    return s < S[n - 1] - 61;
  };
}
