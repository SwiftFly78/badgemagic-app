import {
  type Bitmap,
  blank,
  COLS,
  combine,
  fromRows,
  getPixel,
  mirror,
  plot,
  ROWS,
  widthOf,
} from "../bitmap";
import { CLIPARTS } from "../cliparts";
import { drawShape, linePoints } from "../shapes";

const picture = (id: string) => CLIPARTS.find((clipart) => clipart.id === id)!.picture;

function repeat(count: number, draw: (index: number) => Bitmap): Bitmap[] {
  return Array.from({ length: count }, (_, index) => draw(index));
}

function place(...stamps: [picture: Bitmap, x: number, y: number][]): Bitmap {
  return stamps.reduce((page, [stamp, x, y]) => combine(page, stamp, x, y), blank(COLS));
}

/** Always the same numbers, so a preset looks the same everywhere. */
function randomizer(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const MUNCHER = [
  fromRows([
    "..#####..",
    ".#######.",
    "####.####",
    "#######..",
    "#####....",
    "#######..",
    "#########",
    ".#######.",
    "..#####..",
  ]),
  fromRows([
    "..#####..",
    ".#######.",
    "####.####",
    "#########",
    "#####....",
    "#########",
    "#########",
    ".#######.",
    "..#####..",
  ]),
];

const CHASER = fromRows([
  "..#####..",
  ".#######.",
  "##..#..##",
  "##..#..##",
  "#########",
  "#########",
  "#########",
  "#########",
  "#.##.##.#",
]);

function muncher(): Bitmap[] {
  return repeat(34, (i) => {
    const x = i * 2 - 9;
    const dots = blank(COLS);
    for (let dot = 4; dot < COLS; dot += 5)
      if (dot > x + 6)
        for (const dx of [0, 1]) for (const y of [5, 6]) plot(dots, dot + dx, y, true);
    return place([dots, 0, 0], [MUNCHER[i % 2]!, x, 1], [CHASER, x - 14, 1]);
  });
}

function chevrons(): Bitmap[] {
  return repeat(4, (i) => {
    const page = blank(COLS);
    for (let x = -4; x < COLS + 4; x += 4)
      for (let y = 0; y < 7; y++) plot(page, x - i + Math.abs(y - 3), y + 2, true);
    return page;
  });
}

function diamonds(): Bitmap[] {
  return repeat(4, (i) => {
    const page = blank(COLS);
    for (const center of [11, 32])
      for (let radius = i; radius < 30; radius += 4) {
        const wide = radius * 2;
        const corners = [
          { x: center, y: 5 - radius },
          { x: center + wide, y: 5 },
          { x: center, y: 5 + radius },
          { x: center - wide, y: 5 },
        ];
        corners.forEach((corner, k) => {
          for (const { x, y } of linePoints(corner, corners[(k + 1) % 4]!))
            if (center < COLS / 2 === x < COLS / 2) plot(page, x, y, true);
        });
      }
    return page;
  });
}

function crumblingHearts(): Bitmap[] {
  const random = randomizer(7);
  const heart = picture("heart");
  const grains: { x: number; y: number; start: number }[] = [];
  for (let x = 0; x < widthOf(heart); x++)
    for (let y = 0; y < heart.height; y++)
      if (getPixel(heart, x, y)) grains.push({ x, y, start: 3 + (7 - y) + random() * 5 });
  return repeat(24, (i) => {
    const page = blank(COLS);
    for (const { x, y, start } of grains) {
      const fallen = i > start ? Math.round((i - start) ** 1.4 / 2) : 0;
      for (const left of [7, 28]) plot(page, left + x, 1 + y + fallen, true);
    }
    return page;
  });
}

function cupid(): Bitmap[] {
  const bow = fromRows([
    "##....",
    ".###..",
    ".#.##.",
    ".#..##",
    ".#...#",
    ".#...#",
    ".#...#",
    ".#..##",
    ".#.##.",
    ".###..",
    "##....",
  ]);
  const arrow = fromRows(["##.......#.", ".##########", "##.......#."]);
  const small = picture("heart");
  const big = picture("heart-outline");
  return repeat(24, (i) => {
    const x = 2 + Math.max(0, i - 3) * 3;
    const hit = x + 11 > 30;
    const heart: [Bitmap, number, number] = hit && i % 2 ? [big, 29, 0] : [small, 30, 1];
    const flying = x < 24 ? ([[arrow, x, 4]] as [Bitmap, number, number][]) : [];
    return place([bow, 0, 0], heart, ...flying);
  });
}

function footsteps(): Bitmap[] {
  const shoe = fromRows([".###..##.", "######.##", ".###..##."]);
  return repeat(8, (i) => {
    const page = [0, 1, 2, 3].flatMap((k): [Bitmap, number, number][] => {
      const age = i - k * 2;
      return age >= 0 && age < 5 ? [[shoe, k * 11, k % 2 ? 7 : 1]] : [];
    });
    return place(...page);
  });
}

function kissingFish(): Bitmap[] {
  const fish = mirror(picture("fish"));
  const heart = fromRows(["#.#", "###", ".#."]);
  return repeat(16, (i) => {
    const gap = Math.abs(8 - i);
    const left = 22 - 13 - gap;
    const rising = i > 8 ? ([[heart, 21, 4 - (i - 8)]] as [Bitmap, number, number][]) : [];
    return place([fish, left, 2], [mirror(fish), 22 + gap, 2], ...rising);
  });
}

function fallingArrows(): Bitmap[] {
  return repeat(4, (i) => {
    const page = blank(COLS);
    for (let x = 0; x < COLS; x++)
      for (let y = 0; y < ROWS; y++)
        if ((((y - i + Math.floor(Math.abs(x - 21.5) / 2)) % 4) + 4) % 4 === 0)
          plot(page, x, y, true);
    return page;
  });
}

function emergency(): Bitmap[] {
  const lamp = drawShape("ellipse", { x: 0, y: 0 }, { x: 8, y: 8 }, true, blank(9, 9));
  return repeat(8, (i) => {
    const on = i % 2 === 0;
    return place(...(on ? ([[lamp, i < 4 ? 8 : 27, 1]] as [Bitmap, number, number][]) : []));
  });
}

function beatingHearts(): Bitmap[] {
  const sizes = [5, 7, 9, 11, 11, 9, 7, 7].map((size) =>
    drawShape("heart", { x: 0, y: 0 }, { x: size - 1, y: size - 1 }, true, blank(size, size)),
  );
  return sizes.map((heart) => {
    const inset = Math.floor((ROWS - heart.height) / 2);
    return place([heart, 5 + inset, inset], [heart, 28 + inset, inset]);
  });
}

function fireworks(): Bitmap[] {
  const rockets = [
    { x: 9, y: 4, start: 0 },
    { x: 33, y: 3, start: 5 },
    { x: 21, y: 5, start: 10 },
    { x: 38, y: 6, start: 15 },
    { x: 13, y: 3, start: 19 },
  ];
  const count = 24;
  return repeat(count, (i) => {
    const page = blank(COLS);
    for (const { x, y, start } of rockets) {
      const age = (i - start + count) % count;
      if (age < 3) plot(page, x, ROWS - 1 - Math.round(((ROWS - 1 - y) * age) / 3), true);
      else if (age < 9)
        for (let k = 0; k < 16; k++) {
          const radius = age - 2;
          if (age > 6 && (k + age) % 2) continue;
          const reach = radius * (k % 2 ? 0.75 : 1);
          const angle = (k * Math.PI) / 8;
          plot(
            page,
            x + Math.round(reach * Math.cos(angle)),
            y + Math.round(reach * Math.sin(angle)),
            true,
          );
        }
    }
    return page;
  });
}

function equalizer(): Bitmap[] {
  const count = 16;
  const random = randomizer(3);
  const bars = Array.from({ length: 9 }, () => ({
    slow: random() * 6.3,
    fast: random() * 6.3,
    turns: 2 + Math.floor(random() * 3),
  }));
  return repeat(count, (i) => {
    const page = blank(COLS);
    const time = (i / count) * 2 * Math.PI;
    bars.forEach(({ slow, fast, turns }, bar) => {
      const wave = 0.55 + 0.3 * Math.sin(time + slow) + 0.25 * Math.sin(turns * time + fast);
      const height = Math.min(ROWS, Math.max(1, Math.round(wave * ROWS)));
      for (let x = 0; x < 4; x++)
        for (let y = 0; y < height; y++) plot(page, bar * 5 + x, ROWS - 1 - y, true);
    });
    return page;
  });
}

function bicycle(): Bitmap[] {
  const right = picture("bicycle");
  const width = widthOf(right);
  const steps = 22;
  return repeat(2 * steps, (i) =>
    i < steps
      ? place([right, i * 3 - width + 2, 0])
      : place([mirror(right), COLS - 1 - (i - steps) * 3, 0]),
  );
}

export default {
  muncher,
  "beating-hearts": beatingHearts,
  cupid,
  "crumbling-hearts": crumblingHearts,
  fireworks,
  equalizer,
  "kissing-fish": kissingFish,
  bicycle,
  footsteps,
  emergency,
  chevrons,
  diamonds,
  "falling-arrows": fallingArrows,
};
