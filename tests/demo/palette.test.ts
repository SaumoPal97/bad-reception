import { describe, expect, it } from 'vitest';
import {
  AVATAR_PAIRS,
  FOCUS_PAIRS,
  PAGE_COLOURS,
  PAGE_PALETTE,
  TEXT_PAIRS,
} from '../../src/demo/palette';

const names = new Set<string>(Object.keys(PAGE_PALETTE));

describe('PAGE_COLOURS', () => {
  it('holds every PAGE_PALETTE value and nothing else', () => {
    const values = Object.values(PAGE_PALETTE);
    expect(PAGE_COLOURS).toHaveLength(values.length);
    for (const colour of values) expect(PAGE_COLOURS).toContain(colour);
    for (const colour of PAGE_COLOURS) expect(values).toContain(colour);
  });

  it('has no two names sharing a colour', () => {
    const keys = PAGE_COLOURS.map((c) => `${c.r},${c.g},${c.b}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('TEXT_PAIRS and FOCUS_PAIRS', () => {
  it('name only palette colours', () => {
    expect(TEXT_PAIRS.length).toBeGreaterThan(0);
    expect(FOCUS_PAIRS.length).toBeGreaterThan(0);
    for (const [fg, bg] of [...TEXT_PAIRS, ...FOCUS_PAIRS]) {
      expect(names.has(fg), fg).toBe(true);
      expect(names.has(bg), bg).toBe(true);
    }
  });

  it('draw the amber focus ring against the page and the panel', () => {
    const ringBackgrounds = FOCUS_PAIRS.filter(([ring]) => ring === 'amber').map(([, bg]) => bg);
    expect(ringBackgrounds).toEqual(expect.arrayContaining(['page-bg', 'panel']));
  });
});

describe('AVATAR_PAIRS', () => {
  it('pairs two different Avatar colours', () => {
    expect(AVATAR_PAIRS.length).toBeGreaterThan(0);
    for (const [bg, fig] of AVATAR_PAIRS) {
      expect(bg.startsWith('avatar-') && names.has(bg), bg).toBe(true);
      expect(fig.startsWith('avatar-') && names.has(fig), fig).toBe(true);
      expect(bg).not.toBe(fig);
    }
  });
});
