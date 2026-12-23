/** Like lab(), but with a game context, physics loop and the modules you pass in. Downtown massing is loaded unless
 *  ?town=0. */
import { lab, params, type Lab } from './harness';
import { addDowntown } from './downtown';
import { createContext, stepFrame } from '../game/context';
import type { Ctx, Module } from '../game/api';

export async function gamelab(setup: (ctx: Ctx, L: Lab) => Promise<Module[]> | Module[]) {
  const ui = document.createElement('div');
  ui.id = 'ui';
  ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  await lab(async L => {
    document.body.append(ui);
    const ctx = createContext(L.gpu, L.r, L.canvas, ui);
    (window as any).__ctx = ctx;
    if (params.get('town') !== '0') await addDowntown(L.r);
    const mods = await setup(ctx, L);
    for (const m of mods) await m.init?.();
    const st = { acc: 0 };
    // lab() calls render itself, so run everything except the draw here
    return (dt: number) => {
      const real = L.r.render;
      (L.r as any).render = () => {};
      try {
        stepFrame(ctx, mods, st, dt, 1);
      } finally {
        delete (L.r as any).render;
        void real;
      }
    };
  });
}
