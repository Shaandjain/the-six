/** Production build only: every WGSL file bundled as text. In dev the server sends them fresh from disk (see
 *  vite.config.ts). */
export const files = import.meta.glob('/src/**/*.wgsl', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
