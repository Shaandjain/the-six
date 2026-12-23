/** Something to lay the interface over: a street drawn in a few flat colours about as bright as the real one at that
 *  hour, one plain colour, or any picture the dev server has. */
interface Look {
  sky: [string, string];
  far: string;
  left: string;
  right: string;
  road: string;
  walk: string;
  line: string;
  pane: string;
  /** share of windows drawn */
  lit: number;
}

const LOOKS: Record<string, Look> = {
  day: {
    sky: ['#3f78b8', '#c9dcea'],
    far: '#8fa3b3',
    left: '#c2b196',
    right: '#8c5546',
    road: '#6f7072',
    walk: '#b8b3a8',
    line: '#f1efe6',
    pane: '#31404d',
    lit: 1,
  },
  golden: {
    sky: ['#5f86b4', '#ffd9a0'],
    far: '#b39a86',
    left: '#dda868',
    right: '#5a4038',
    road: '#7b6a5c',
    walk: '#c79f74',
    line: '#ffe9c4',
    pane: '#3b2f2b',
    lit: 1,
  },
  night: {
    sky: ['#07090f', '#1d202b'],
    far: '#0e1017',
    left: '#15161c',
    right: '#111217',
    road: '#17181b',
    walk: '#26262a',
    line: '#77756c',
    pane: '#ffcf7a',
    lit: 0.25,
  },
  snow: {
    sky: ['#cfd5da', '#eef1f3'],
    far: '#c5ccd1',
    left: '#c3beb6',
    right: '#a08a83',
    road: '#dfe3e6',
    walk: '#f7f9fb',
    line: '#eef1f3',
    pane: '#56626c',
    lit: 1,
  },
};

type P2 = [number, number];

export async function paintFrame(c: HTMLCanvasElement, bg: string) {
  const g = c.getContext('2d')!,
    W = (c.width = innerWidth * devicePixelRatio),
    H = (c.height = innerHeight * devicePixelRatio),
    L = LOOKS[bg];
  if (bg.startsWith('/')) {
    const i = new Image();
    i.src = bg;
    await i.decode();
    const k = Math.max(W / i.width, H / i.height);
    g.drawImage(i, (W - i.width * k) / 2, (H - i.height * k) / 2, i.width * k, i.height * k);
    return;
  }
  if (!L) {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    return;
  }
  // eye 1.5 m above the middle of the road, x to the right, z metres ahead
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    at = (x: number, y: number, z: number): P2 => [W / 2 + (H * x) / z, H / 2 - (H * (y - 1.5)) / z],
    face = (color: string, ...p: P2[]) => {
      g.fillStyle = color;
      g.beginPath();
      p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
      g.fill();
    },
    strip = (color: string, x0: number, x1: number, z0: number, z1: number) =>
      face(color, at(x0, 0, z0), at(x0, 0, z1), at(x1, 0, z1), at(x1, 0, z0));
  const sky = g.createLinearGradient(0, 0, 0, H / 2);
  sky.addColorStop(0, L.sky[0]);
  sky.addColorStop(1, L.sky[1]);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  strip(L.walk, -90, 90, 1, 600);
  strip(L.road, -8, 8, 1, 600);
  for (let z = 3; z < 200; z += 9) strip(L.line, -0.08, 0.08, z, z + 3);
  for (const side of [-1, 1])
    for (let z1 = 420; z1 > 2;) {
      const z0 = Math.max(1.5, z1 - 14 - rnd() * 26),
        h = 9 + rnd() ** 2 * 80,
        x = side * 13,
        wall = z1 > 260 ? L.far : side < 0 ? L.left : L.right;
      face(L.far, at(x, 0, z0), at(x, h, z0), at(side * 60, h, z0), at(side * 60, 0, z0));
      face(wall, at(x, 0, z0), at(x, h, z0), at(x, h, z1), at(x, 0, z1));
      if (z1 < 200)
        for (let y = 4.5; y < h - 3; y += 3.4)
          for (let z = z0 + 1; z < z1 - 2; z += 3) {
            if (rnd() < L.lit) face(L.pane, at(x, y, z), at(x, y + 1.9, z), at(x, y + 1.9, z + 1.4), at(x, y, z + 1.4));
          }
      z1 = z0 > 1.5 ? z0 : 0;
    }
}
