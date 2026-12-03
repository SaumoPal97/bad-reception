import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, createConfig } from '../../src/engine';
import { HOW_IT_WORKS_FACTS, decayNote, decimalText, ruleTexts } from '../../src/demo/rules';

describe('ruleTexts', () => {
  const [passive, intentional, away, focus] = ruleTexts(DEFAULT_CONFIG);

  it('gives the four DEFAULT_CONFIG sentences exactly as in the design', () => {
    expect(ruleTexts(DEFAULT_CONFIG)).toEqual([
      'Scrolling a feed, watching YouTube Shorts, letting autoplay pick the next video or browsing the YouTube home feed drains the signal by 4 points a minute.',
      'Watching a YouTube video you reached from search, a direct link or a subscription drains it by 1.5 points a minute.',
      'While no tracked site is in the active tab, the signal refills by 1 point a minute.',
      'Completing a 25-minute focus session adds 40 points once, on completion. An abandoned session adds nothing.',
    ]);
  });

  it('names feeds, YouTube Shorts, autoplay and the YouTube home feed in the passive rule', () => {
    for (const phrase of ['feed', 'YouTube Shorts', 'autoplay', 'YouTube home feed']) {
      expect(passive).toContain(phrase);
    }
  });

  it('names search, a direct link and a subscription in the intentional rule', () => {
    for (const phrase of ['search', 'a direct link', 'a subscription']) {
      expect(intentional).toContain(phrase);
    }
  });

  it('says the away rule applies while no tracked site is in the active tab', () => {
    expect(away).toContain('no tracked site is in the active tab');
    expect(away).toContain('refills');
  });

  it('says the focus bonus is given once on completion and not for an abandoned session', () => {
    expect(focus).toContain('once, on completion');
    expect(focus).toContain('An abandoned session adds nothing.');
  });

  it('writes "points" in the away rule when the refill is not 1', () => {
    const config = createConfig({ awayRefillPerMinute: 2 });
    expect(ruleTexts(config)[2]).toContain('by 2 points a minute');
  });
});

describe('decayNote', () => {
  it('states the DEFAULT_CONFIG multiplier', () => {
    expect(decayNote(DEFAULT_CONFIG)).toContain('60 times faster');
    expect(decayNote(DEFAULT_CONFIG)).toBe(
      '\u201CWatch it decay\u201D runs in demo mode: time runs 60 times faster.',
    );
  });
});

describe('decimalText', () => {
  it('expands exponent forms into plain digits', () => {
    expect(decimalText(1e21)).toBe('1000000000000000000000');
    expect(decimalText(1.5e-7)).toBe('0.00000015');
    expect(decimalText(-1.5e-7)).toBe('-0.00000015');
  });

  it('drops trailing zeros', () => {
    expect(decimalText(2.5)).toBe('2.5');
    expect(decimalText(2.5)).toBe(decimalText(Number('2.50')));
  });

  it('writes -0 and non-finite inputs as "0"', () => {
    expect(decimalText(-0)).toBe('0');
    expect(decimalText(Number.NaN)).toBe('0');
    expect(decimalText(Number.POSITIVE_INFINITY)).toBe('0');
  });
});

describe('HOW_IT_WORKS_FACTS', () => {
  it('holds the three fixed sentences of the design', () => {
    expect(HOW_IT_WORKS_FACTS).toEqual([
      'The signal is one number from 0 to 100, shared by YouTube, x.com and instagram.com.',
      'At 0 the site is off the air and blocked until signal returns, but you can always close or leave the tab. This page only shows the effect and blocks nothing.',
      'This page and the extension send nothing anywhere. There are no accounts and no analytics.',
    ]);
  });
});
