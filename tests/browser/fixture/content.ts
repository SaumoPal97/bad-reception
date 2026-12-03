/**
 * Sample content for the browser-check fixture: an original social feed and a grid of video
 * tiles. Every image is drawn on a canvas and shown through `toDataURL`, so the page loads
 * nothing over the network. Names, posts and the brand are made up.
 */

/** A small seeded random source (mulberry32), so the generated pictures repeat exactly. */
export function seededRandom(seed: number): () => number {
  let a = Math.floor(seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The kinds of generated picture. */
export type PictureKind = 'peaks' | 'tiles' | 'waves' | 'city' | 'bloom';

/** One sample post. */
export interface SamplePost {
  readonly name: string;
  readonly handle: string;
  readonly age: string;
  readonly text: string;
  readonly picture: PictureKind | null;
  readonly replies: number;
  readonly reposts: number;
  readonly likes: number;
}

export const SAMPLE_POSTS: readonly SamplePost[] = [
  {
    name: 'Ada M.',
    handle: '@ada_makes',
    age: '4m',
    text: 'Finally finished the loom. Three weekends, one splinter, zero regrets.',
    picture: 'tiles',
    replies: 12,
    reposts: 4,
    likes: 188,
  },
  {
    name: 'Rowan K.',
    handle: '@rowan_k',
    age: '9m',
    text: 'Hot take: the best part of any hike is the sandwich at the top.',
    picture: 'peaks',
    replies: 41,
    reposts: 9,
    likes: 302,
  },
  {
    name: 'Mira S.',
    handle: '@mirasees',
    age: '15m',
    text: 'Low tide this morning. The sea was doing that thing where it looks like glass.',
    picture: 'waves',
    replies: 3,
    reposts: 18,
    likes: 540,
  },
  {
    name: 'Theo B.',
    handle: '@theobuilds',
    age: '22m',
    text: 'Reminder that the night bus is a moving cinema if you sit upstairs at the front.',
    picture: null,
    replies: 8,
    reposts: 2,
    likes: 97,
  },
  {
    name: 'Juniper L.',
    handle: '@junebug',
    age: '31m',
    text: 'The rooftop garden survived the storm. The tomatoes are smug about it.',
    picture: 'bloom',
    replies: 15,
    reposts: 6,
    likes: 410,
  },
  {
    name: 'Oskar P.',
    handle: '@oskarp',
    age: '48m',
    text: 'Took the long way home and found a street I had never seen in nine years here.',
    picture: 'city',
    replies: 22,
    reposts: 11,
    likes: 276,
  },
  {
    name: 'Nadia F.',
    handle: '@nadiaf',
    age: '1h',
    text: 'Week three of learning the cello. The neighbours have stopped knocking. Progress?',
    picture: null,
    replies: 64,
    reposts: 5,
    likes: 821,
  },
  {
    name: 'Felix W.',
    handle: '@felixw',
    age: '1h',
    text: 'New tiles for the kitchen. I measured twice and still bought one box too few.',
    picture: 'tiles',
    replies: 9,
    reposts: 1,
    likes: 133,
  },
  {
    name: 'Ivy C.',
    handle: '@ivy_c',
    age: '2h',
    text: 'Sunrise run. Nobody else out except one very serious heron.',
    picture: 'peaks',
    replies: 6,
    reposts: 3,
    likes: 245,
  },
  {
    name: 'Samir D.',
    handle: '@samird',
    age: '2h',
    text: 'If you see a small red kite stuck in the big oak by the river, it is mine. Sorry.',
    picture: 'waves',
    replies: 30,
    reposts: 14,
    likes: 377,
  },
  {
    name: 'Lena O.',
    handle: '@lenao',
    age: '3h',
    text: 'Pressed flowers from the spring walk, finally framed.',
    picture: 'bloom',
    replies: 4,
    reposts: 7,
    likes: 199,
  },
  {
    name: 'Kofi A.',
    handle: '@kofi_a',
    age: '3h',
    text: 'The view from the twelfth floor stairwell is better than the view from the office.',
    picture: 'city',
    replies: 18,
    reposts: 8,
    likes: 288,
  },
];

/** One sample video tile for the Viewport_Screen view. */
export interface SampleTile {
  readonly title: string;
  readonly channel: string;
  readonly meta: string;
  readonly picture: PictureKind;
}

function tile(title: string, channel: string, meta: string, picture: PictureKind): SampleTile {
  return { title, channel, meta, picture };
}

export const SAMPLE_TILES: readonly SampleTile[] = [
  tile('Building a loom from scrap wood', 'Ada Makes', '12K views · 2 days ago', 'tiles'),
  tile('Ridge walk at first light', 'Rowan Outdoors', '88K views · 1 week ago', 'peaks'),
  tile('Ten minutes of calm water', 'Mira Sees', '1.2M views · 3 weeks ago', 'waves'),
  tile('Night bus from the top deck', 'Theo Builds', '4.1K views · 5 hours ago', 'city'),
  tile('Rooftop garden after the storm', 'Junebug', '22K views · 4 days ago', 'bloom'),
  tile('Streets I never noticed', 'Oskar Walks', '9.8K views · 1 day ago', 'city'),
  tile('Cello, week three (be kind)', 'Nadia F.', '61K views · 6 days ago', 'waves'),
  tile('Tiling a kitchen, badly', 'Felix at Home', '17K views · 2 weeks ago', 'tiles'),
  tile('Sunrise run with a heron', 'Ivy Runs', '3.3K views · 8 hours ago', 'peaks'),
  tile('Kite rescue, part one', 'Samir D.', '45K views · 1 month ago', 'peaks'),
  tile('Pressing spring flowers', 'Lena O.', '7.6K views · 3 days ago', 'bloom'),
  tile('Stairwell views, ranked', 'Kofi A.', '130K views · 2 months ago', 'city'),
];

const AVATAR_COLOURS = ['#2f5fd0', '#1f8f7a', '#7a4cc2', '#c27a1f', '#2a8fbf', '#5c8f2a'] as const;

function pick<T>(list: readonly T[], rand: () => number, fallback: T): T {
  return list[Math.floor(rand() * list.length)] ?? fallback;
}

function newCanvas(doc: Document, width: number, height: number): CanvasRenderingContext2D | null {
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

/** The initials of a name: the first letter of its first two words. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase();
}

/**
 * A round avatar: a flat colour disc with a simple shape and the initials, as a PNG data
 * URL. An empty string when no 2D context is available.
 */
export function avatarDataUrl(doc: Document, name: string, index: number): string {
  const size = 96;
  const ctx = newCanvas(doc, size, size);
  if (ctx === null) return '';
  const rand = seededRandom(1000 + index);
  ctx.fillStyle = AVATAR_COLOURS[index % AVATAR_COLOURS.length] ?? '#2f5fd0';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.arc(size * (0.2 + 0.6 * rand()), size * 0.85, size * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials(name), size / 2, size / 2 + 2);
  return ctx.canvas.toDataURL('image/png');
}

function drawPeaks(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  ctx.fillStyle = '#f3d9a8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f29e4c';
  ctx.beginPath();
  ctx.arc(w * (0.6 + 0.2 * rand()), h * 0.32, h * 0.12, 0, Math.PI * 2);
  ctx.fill();
  const layers = ['#8a7fb8', '#5d5797', '#3b3770', '#221f45'] as const;
  layers.forEach((colour, i) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    const base = h * (0.45 + i * 0.13);
    ctx.moveTo(0, h);
    let x = 0;
    ctx.lineTo(0, base);
    while (x < w) {
      const step = w * (0.08 + 0.1 * rand());
      ctx.lineTo(x + step / 2, base - h * (0.05 + 0.18 * rand()));
      x += step;
      ctx.lineTo(x, base);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  });
  // Snow dots on the far ridge: fine detail.
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 140; i += 1) {
    ctx.fillRect(Math.floor(rand() * w), Math.floor(h * (0.3 + 0.25 * rand())), 2, 2);
  }
}

function drawTiles(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const colours = ['#e9e4d8', '#1f5f8b', '#d9a441', '#2f7d5b', '#c9553f', '#20313f'] as const;
  const cell = 40;
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      ctx.fillStyle = pick(colours, rand, '#e9e4d8');
      ctx.fillRect(x, y, cell, cell);
      ctx.fillStyle = pick(colours, rand, '#20313f');
      const kind = Math.floor(rand() * 3);
      ctx.beginPath();
      if (kind === 0) {
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.32, 0, Math.PI * 2);
      } else if (kind === 1) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + cell, y);
        ctx.lineTo(x, y + cell);
        ctx.closePath();
      } else {
        ctx.rect(x + cell * 0.25, y + cell * 0.25, cell * 0.5, cell * 0.5);
      }
      ctx.fill();
    }
  }
  ctx.strokeStyle = '#f7f3ea';
  ctx.lineWidth = 2;
  for (let x = 0; x <= w; x += cell) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += cell) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function drawWaves(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  ctx.fillStyle = '#cfe8ef';
  ctx.fillRect(0, 0, w, h);
  const colours = ['#9fd3e0', '#5fb3c9', '#2f8fae', '#1d6a8a', '#124a66'] as const;
  colours.forEach((colour, i) => {
    const base = h * (0.35 + i * 0.14);
    const amp = 6 + 10 * rand();
    const freq = 0.01 + 0.02 * rand();
    const phase = rand() * Math.PI * 2;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) {
      ctx.lineTo(x, base + amp * Math.sin(x * freq + phase));
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  });
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  for (let i = 0; i < 40; i += 1) {
    const x = rand() * w;
    const y = h * (0.4 + 0.55 * rand());
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 8 + 14 * rand(), y);
    ctx.stroke();
  }
}

function drawCity(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  ctx.fillStyle = '#1b2440';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f2e6b8';
  ctx.beginPath();
  ctx.arc(w * 0.8, h * 0.2, h * 0.07, 0, Math.PI * 2);
  ctx.fill();
  let x = 0;
  while (x < w) {
    const bw = 30 + 50 * rand();
    const bh = h * (0.3 + 0.55 * rand());
    ctx.fillStyle = pick(['#2b3658', '#334066', '#25304f'] as const, rand, '#2b3658');
    ctx.fillRect(x, h - bh, bw - 4, bh);
    ctx.fillStyle = '#f5d76e';
    for (let wy = h - bh + 8; wy < h - 8; wy += 10) {
      for (let wx = x + 5; wx < x + bw - 10; wx += 8) {
        if (rand() < 0.45) ctx.fillRect(wx, wy, 3, 4);
      }
    }
    x += bw;
  }
}

function drawBloom(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  ctx.fillStyle = '#eef2e4';
  ctx.fillRect(0, 0, w, h);
  const petals = ['#d94f8a', '#f2a541', '#7a5cc9', '#3f9b6e'] as const;
  for (let f = 0; f < 7; f += 1) {
    const cx = w * (0.1 + 0.8 * rand());
    const cy = h * (0.15 + 0.7 * rand());
    const r = 18 + 26 * rand();
    ctx.strokeStyle = '#3f6b3a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (rand() - 0.5) * 30, h);
    ctx.stroke();
    ctx.fillStyle = pick(petals, rand, '#d94f8a');
    for (let p = 0; p < 6; p += 1) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((p / 6) * Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.6, r * 0.28, r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#f7e27a';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * A generated picture of `kind`, `width` × `height` pixels, as a PNG data URL. The same
 * kind and seed always give the same picture. An empty string when no 2D context exists.
 */
export function pictureDataUrl(
  doc: Document,
  kind: PictureKind,
  seed: number,
  width = 600,
  height = 338,
): string {
  const ctx = newCanvas(doc, width, height);
  if (ctx === null) return '';
  const rand = seededRandom(seed);
  switch (kind) {
    case 'peaks':
      drawPeaks(ctx, width, height, rand);
      break;
    case 'tiles':
      drawTiles(ctx, width, height, rand);
      break;
    case 'waves':
      drawWaves(ctx, width, height, rand);
      break;
    case 'city':
      drawCity(ctx, width, height, rand);
      break;
    case 'bloom':
      drawBloom(ctx, width, height, rand);
      break;
  }
  return ctx.canvas.toDataURL('image/png');
}
