/** Lettering styles for signs. Every stack names an open-licence family first and ends in fonts that ship with macOS
 *  and Windows, so nothing has to be downloaded. */
export interface Font {
  /** CSS family list */
  css: string;
  weight: number;
  upper?: boolean;
  /** letter spacing, em */
  gap?: number;
  /** horizontal stretch */
  wide?: number;
  /** shear */
  slant?: number;
}

export const FONTS: Font[] = [
  { css: "'Inter','Helvetica Neue',Arial,sans-serif", weight: 700 }, // 0 plain bold grotesque
  {
    css: "'Oswald','DIN Condensed','Avenir Next Condensed','Arial Narrow',sans-serif",
    weight: 700,
    upper: true,
    gap: 0.03,
  },
  { css: "'Jost','Futura','Century Gothic',sans-serif", weight: 500, upper: true, gap: 0.08 }, // 2 geometric
  { css: "'Playfair Display','Didot','Bodoni 72','Times New Roman',serif", weight: 700 },
  { css: "'Libre Baskerville','Baskerville','Georgia',serif", weight: 600 }, // 4 bookish serif
  { css: "'Roboto Slab','Rockwell','American Typewriter','Courier New',serif", weight: 700, upper: true, gap: 0.02 },
  // 6 sign painter's script
  { css: "'Pacifico','SignPainter','Brush Script MT','Snell Roundhand',cursive", weight: 400 },
  { css: "'Anton','Impact','Arial Black',sans-serif", weight: 400, upper: true },
  // 8 engraved capitals
  { css: "'Cinzel','Copperplate','Trajan Pro','Times New Roman',serif", weight: 700, upper: true, gap: 0.06 },
  { css: "'Nunito','Arial Rounded MT Bold','Avenir Next',Verdana,sans-serif", weight: 800 },
  { css: "'Montserrat','Avenir Next','Segoe UI',sans-serif", weight: 700, upper: true, gap: 0.05 }, // 10
  { css: "'Archivo Black','Arial Black','Helvetica Neue',sans-serif", weight: 900, wide: 0.92 },
  // 12 marker, also graffiti
  { css: "'Permanent Marker','Marker Felt','Chalkboard','Comic Sans MS',cursive", weight: 700, upper: true },
  { css: "'Dancing Script','Snell Roundhand','Savoye LET','Segoe Script',cursive", weight: 700 },
  { css: "'Bebas Neue','DIN Alternate','Avenir Next Condensed',sans-serif", weight: 700, upper: true, gap: 0.1 }, // 14
  { css: "'Inter','Helvetica Neue',Arial,sans-serif", weight: 700, slant: 0.2 },
  { css: "'Raleway','Gill Sans','Optima','Trebuchet MS',sans-serif", weight: 500, gap: 0.04 }, // 16 thin modern
  { css: "'Special Elite','American Typewriter','Courier New',monospace", weight: 600 },
];

/** strip height px, reach of the distance field px, mip levels, strips start and end at multiples of ALIGN px */
export const STRIP_H = 48,
  SPREAD = 6,
  LEVELS = 5,
  ALIGN = 16;
