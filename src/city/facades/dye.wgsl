// Colours of things people wear, print and sell: a lot of white, black, navy and brown, little that shouts.
const DYE = array<vec3f, 16>(vec3f(.62, .6, .56), vec3f(.028, .028, .032), vec3f(.03, .042, .09),
  vec3f(.095, .135, .21), vec3f(.37, .29, .2), vec3f(.14, .08, .045), vec3f(.36, .04, .032), vec3f(.5, .31, .05),
  vec3f(.06, .12, .065), vec3f(.24, .24, .245), vec3f(.13, .27, .3), vec3f(.38, .19, .17), vec3f(.55, .49, .39),
  vec3f(.085, .087, .095), vec3f(.29, .1, .045), vec3f(.2, .24, .11));
fn dye(h: f32) -> vec3f { return DYE[u32(sat(h) * 15.99)]; }
