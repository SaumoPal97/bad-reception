/**
 * The browser-check fixture's moving test picture: an original landscape drawn on a canvas,
 * used as the `<canvas>` Picture_Source directly and, through `captureStream()`, as the
 * `<video>` Picture_Source. No video file, image file or third-party footage is used.
 *
 * Each part is there to show one effect:
 * - large flat colour fields (sky, sun, hills, bunting flags) show the colour wash;
 * - the windmill's black-edged white blades, the clock and the scrolling checker strip are
 *   high-contrast edges that show ghosting and colour bleed, and they move;
 * - the line gratings (2, 4 and 8 px periods) are fine detail that shows softening;
 * - the grey step wedge, from black to white, shows dimming and lifted blacks.
 * Everything moves slowly and nothing flashes: no part switches between light and dark.
 */

/** The pattern's size in canvas pixels (16:9). */
export const PATTERN_WIDTH = 640;
export const PATTERN_HEIGHT = 360;

const SKY = '#8ecbd9';
const SUN = '#f4c542';
const CLOUD = '#fbfbf5';
const FAR_HILL = '#79a96b';
const NEAR_HILL = '#3d6e3c';
const GROUND = '#26331f';
const INK = '#111111';
const PAPER = '#f7f7f0';
const SWEEP = '#ffd23f';
const FLAGS = ['#1fb5c9', '#c63fa8', '#f2d43b', '#3aa655', '#2f5fd0', '#f7f7f0'] as const;

/** Where the horizon band and the detail band sit. */
const HORIZON_Y = 232;
const CHECKER_Y = 262;
const CHECKER_H = 12;
const BAND_Y = CHECKER_Y + CHECKER_H;
const BAND_H = PATTERN_HEIGHT - BAND_Y;
const GRATING_W = 300;

function drawSky(ctx: CanvasRenderingContext2D, s: number): void {
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, PATTERN_WIDTH, HORIZON_Y);

  ctx.fillStyle = SUN;
  ctx.beginPath();
  ctx.arc(540, 84 + 6 * Math.sin(s * 0.3), 40, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = CLOUD;
  const clouds: readonly (readonly [number, number, number])[] = [
    [40, 120, 14],
    [260, 96, 9],
    [470, 150, 11],
  ];
  for (const [base, y, speed] of clouds) {
    const span = PATTERN_WIDTH + 200;
    const x = ((((base + s * speed) % span) + span) % span) - 100;
    ctx.beginPath();
    ctx.ellipse(x, y, 54, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 30, y - 12, 32, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A string of triangular flags across the sky, swinging a little. */
function drawBunting(ctx: CanvasRenderingContext2D, s: number): void {
  const x0 = 120;
  const y0 = 28;
  const x1 = 470;
  const y1 = 52;
  const sag = 22;
  const count = 12;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag * 2, x1, y1);
  ctx.stroke();
  for (let i = 0; i < count; i += 1) {
    const u = (i + 0.5) / count;
    // A point on the quadratic curve above.
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2 + sag * 2;
    const x = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx + u * u * x1;
    const y = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy + u * u * y1;
    const swing = 0.12 * Math.sin(s * 1.1 + i * 0.8);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(swing);
    ctx.fillStyle = FLAGS[i % FLAGS.length] ?? PAPER;
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.lineTo(11, 0);
    ctx.lineTo(0, 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
}

function drawHills(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = FAR_HILL;
  ctx.beginPath();
  ctx.moveTo(0, 200);
  ctx.bezierCurveTo(120, 150, 220, 170, 330, 190);
  ctx.bezierCurveTo(430, 205, 520, 160, PATTERN_WIDTH, 180);
  ctx.lineTo(PATTERN_WIDTH, HORIZON_Y);
  ctx.lineTo(0, HORIZON_Y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = NEAR_HILL;
  ctx.beginPath();
  ctx.moveTo(0, 236);
  ctx.bezierCurveTo(90, 196, 210, 196, 300, 224);
  ctx.bezierCurveTo(400, 250, 520, 214, PATTERN_WIDTH, 230);
  ctx.lineTo(PATTERN_WIDTH, CHECKER_Y);
  ctx.lineTo(0, CHECKER_Y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = GROUND;
  ctx.fillRect(0, CHECKER_Y - 10, PATTERN_WIDTH, 10);
}

/** A white windmill with black edges whose four blades turn about once every ten seconds. */
function drawWindmill(ctx: CanvasRenderingContext2D, s: number): void {
  const hubX = 196;
  const hubY = 128;
  ctx.fillStyle = PAPER;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hubX - 9, hubY + 6);
  ctx.lineTo(hubX + 9, hubY + 6);
  ctx.lineTo(hubX + 18, 214);
  ctx.lineTo(hubX - 18, 214);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.translate(hubX, hubY);
  ctx.rotate(s * ((Math.PI * 2) / 10));
  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.moveTo(-3, -6);
    ctx.lineTo(-14, -78);
    ctx.lineTo(10, -82);
    ctx.lineTo(4, -6);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A clock face with a sweeping second hand: thin dark lines on white. */
function drawClock(ctx: CanvasRenderingContext2D, s: number): void {
  const cx = 54;
  const cy = 54;
  const r = 36;
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? r - 11 : r - 7;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * inner, cy - Math.cos(a) * inner);
    ctx.lineTo(cx + Math.sin(a) * (r - 3), cy - Math.cos(a) * (r - 3));
    ctx.stroke();
  }
  const hand = (angle: number, length: number, width: number): void => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(angle) * length, cy - Math.cos(angle) * length);
    ctx.stroke();
  };
  hand((s / 3600) * Math.PI * 2, r - 16, 4);
  hand((s / 60) * Math.PI * 2, r - 6, 1.5);
}

/** A black and white checker strip that scrolls left to right. */
function drawChecker(ctx: CanvasRenderingContext2D, s: number): void {
  const size = CHECKER_H;
  const offset = (s * 24) % (size * 2);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, CHECKER_Y, PATTERN_WIDTH, CHECKER_H);
  ctx.fillStyle = INK;
  for (let x = -size * 2 + offset; x < PATTERN_WIDTH; x += size * 2) {
    ctx.fillRect(Math.round(x), CHECKER_Y, size, CHECKER_H);
  }
}

/** Three blocks of vertical line gratings, with a slow yellow bar sweeping across them. */
function drawGratings(ctx: CanvasRenderingContext2D, s: number): void {
  const periods = [2, 4, 8] as const;
  const blockW = GRATING_W / periods.length;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, BAND_Y, GRATING_W, BAND_H);
  ctx.fillStyle = INK;
  periods.forEach((period, i) => {
    const left = i * blockW;
    for (let x = 0; x < blockW; x += period) {
      ctx.fillRect(left + x, BAND_Y, period / 2, BAND_H);
    }
  });
  const sweepX = (s * 30) % (GRATING_W + 12);
  ctx.fillStyle = SWEEP;
  ctx.fillRect(Math.round(sweepX - 12), BAND_Y, 8, BAND_H);
}

/** Eight grey steps from black to white. */
function drawWedge(ctx: CanvasRenderingContext2D): void {
  const steps = 8;
  const w = (PATTERN_WIDTH - GRATING_W) / steps;
  for (let i = 0; i < steps; i += 1) {
    const v = Math.round((i / (steps - 1)) * 255);
    ctx.fillStyle = `rgb(${v}, ${v}, ${v})`;
    ctx.fillRect(GRATING_W + i * w, BAND_Y, Math.ceil(w), BAND_H);
  }
}

/**
 * Draws one frame of the pattern at time `tMs` (any monotonic clock, in ms).
 *
 * Invariants: draws the whole PATTERN_WIDTH × PATTERN_HEIGHT area, so no earlier frame
 * shows through; the picture depends only on `tMs`; nothing in it flashes.
 */
export function drawPattern(ctx: CanvasRenderingContext2D, tMs: number): void {
  const s = Number.isFinite(tMs) ? tMs / 1000 : 0;
  drawSky(ctx, s);
  drawBunting(ctx, s);
  drawHills(ctx);
  drawWindmill(ctx, s);
  drawClock(ctx, s);
  drawChecker(ctx, s);
  drawGratings(ctx, s);
  drawWedge(ctx);
}

/** The running pattern: its canvas and a function that stops the animation. */
export interface RunningPattern {
  readonly canvas: HTMLCanvasElement;
  stop(): void;
}

/**
 * Creates the pattern canvas and redraws it on every animation frame of `win`, so a
 * `captureStream()` of it carries a moving picture. The canvas is not added to the document.
 */
export function startPattern(win: Window): RunningPattern {
  const canvas = win.document.createElement('canvas');
  canvas.width = PATTERN_WIDTH;
  canvas.height = PATTERN_HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false });
  let id = 0;
  let stopped = false;
  const tick = (nowMs: number): void => {
    if (stopped) return;
    if (ctx !== null) drawPattern(ctx, nowMs);
    id = win.requestAnimationFrame(tick);
  };
  if (ctx !== null) drawPattern(ctx, win.performance.now());
  id = win.requestAnimationFrame(tick);
  return {
    canvas,
    stop() {
      stopped = true;
      win.cancelAnimationFrame(id);
    },
  };
}
