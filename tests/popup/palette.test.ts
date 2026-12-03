import { describe, expect, it } from 'vitest';
import { rgbFromHex } from '../../src/content/shared/colour';
import {
  contrastRatio,
  paletteCssVariables,
  POPUP_COLOURS,
  POPUP_FOCUS_PAIRS,
  POPUP_PALETTE,
  POPUP_TEXT_PAIRS,
} from '../../src/popup/palette';

describe('contrastRatio', () => {
  it('is 21 for black on white, 1 for a colour on itself, and symmetric', () => {
    const black = { r: 0, g: 0, b: 0 };
    const white = { r: 255, g: 255, b: 255 };
    expect(contrastRatio(black, white)).toBeCloseTo(21, 6);
    expect(contrastRatio(white, black)).toBeCloseTo(21, 6);
    expect(contrastRatio(POPUP_PALETTE.green, POPUP_PALETTE.green)).toBe(1);
  });
});

describe('POPUP_FOCUS_PAIRS', () => {
  it('has a contrast ratio of at least 3:1 for every focus pair (Requirement 15.4)', () => {
    expect(POPUP_FOCUS_PAIRS.length).toBeGreaterThan(0);
    for (const pair of POPUP_FOCUS_PAIRS) {
      const ratio = contrastRatio(POPUP_PALETTE[pair.foreground], POPUP_PALETTE[pair.background]);
      const label = `${pair.foreground} on ${pair.background} (${pair.use})`;
      expect(ratio, label).toBeGreaterThanOrEqual(3);
    }
  });

  it('draws the focus ring against both backgrounds', () => {
    const ringBackgrounds = POPUP_FOCUS_PAIRS.filter((p) => p.foreground === 'focusRing').map(
      (p) => p.background,
    );
    expect(ringBackgrounds).toEqual(expect.arrayContaining(['glass', 'panel']));
  });
});

describe('POPUP_TEXT_PAIRS', () => {
  it('names only palette colours', () => {
    for (const pair of POPUP_TEXT_PAIRS) {
      expect(POPUP_PALETTE[pair.foreground]).toBeDefined();
      expect(POPUP_PALETTE[pair.background]).toBeDefined();
    }
  });
});

describe('POPUP_COLOURS', () => {
  it('holds every POPUP_PALETTE value', () => {
    for (const colour of Object.values(POPUP_PALETTE)) {
      expect(POPUP_COLOURS).toContain(colour);
    }
    expect(POPUP_COLOURS).toHaveLength(Object.keys(POPUP_PALETTE).length);
  });
});

describe('paletteCssVariables', () => {
  it('has one entry per palette colour, each parsing back to that colour', () => {
    const vars = paletteCssVariables();
    const names = Object.keys(POPUP_PALETTE);
    expect(vars).toHaveLength(names.length);
    expect(new Set(vars.map(([name]) => name)).size).toBe(names.length);
    for (const [name, value] of vars) {
      expect(name).toMatch(/^--br-[a-z]+(-[a-z]+)*$/);
      expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    const values = vars.map(([, value]) => rgbFromHex(value));
    expect(values).toEqual(Object.values(POPUP_PALETTE));
  });

  it('names the phosphor green --br-green and the dim green --br-dim-green', () => {
    const vars = new Map(paletteCssVariables());
    expect(vars.get('--br-green')).toBe('#94f0a2');
    expect(vars.get('--br-dim-green')).toBe('#5fae6c');
  });
});
