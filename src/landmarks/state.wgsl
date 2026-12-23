// Per-frame state of all landmarks, written by src/landmarks/index.ts
// lm: LOD fade, flood scale, GI building id, first style | ch: rgb radiance now, w dimmer | show: free parameters
// written by the show functions
struct LmState { info: vec4f, lm: array<vec4f, 128>, ch: array<vec4f, 512>, show: array<vec4f, 32> }
