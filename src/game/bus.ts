import type { Bus, Events } from './api';

export function createBus(): Bus {
  const m = new Map<string, Set<(e: any) => void>>();
  return {
    on(k, f) {
      let s = m.get(k);
      if (!s) m.set(k, (s = new Set()));
      s.add(f);
      return () => {
        s.delete(f);
      };
    },
    emit(k, e: Events[typeof k]) {
      const s = m.get(k);
      if (s)
        for (const f of [...s]) {
          try {
            f(e);
          } catch (err) {
            console.error(`[bus] ${k}`, err);
          }
        }
    },
  };
}
