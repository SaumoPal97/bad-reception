import { describe, expect, it } from 'vitest';
import {
  FILTERED_EVENTS,
  LAMP_MIN,
  deviceView,
  isBlocked,
  lampLevel,
  planPause,
  planResume,
  preventsEvent,
  preventsKey,
  swallowsEvent,
} from '../../../src/content/shared/off-air';
import { readingForSignal } from '../../../src/content/shared/reading';

type Mods = Partial<{ ctrlKey: boolean; altKey: boolean; metaKey: boolean }>;

const key = (k: string, mods: Mods = {}) => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...mods,
});

describe('off-air decisions', () => {
  it('blocks only at an exact displayed zero with no Burst and the block on', () => {
    expect(isBlocked(0, 'idle', true)).toBe(true);
    expect(isBlocked(-0, 'ease', true)).toBe(true);
    expect(isBlocked(0, 'burst', true)).toBe(false);
    expect(isBlocked(0.0001, 'idle', true)).toBe(false);
    expect(isBlocked(Number.NaN, 'idle', true)).toBe(false);
    expect(isBlocked(0, 'idle', false)).toBe(false);
  });

  it('builds the device view', () => {
    const view = deviceView({
      reading: readingForSignal(0),
      phase: 'idle',
      showControl: true,
      blockEnabled: true,
    });
    expect(view).toEqual({
      frame: true,
      blocked: true,
      coverOpacity: 1,
      lamp: LAMP_MIN,
      bars: 0,
      controlUsable: true,
    });
    const clear = deviceView({
      reading: readingForSignal(100),
      phase: 'idle',
      showControl: false,
      blockEnabled: true,
    });
    expect(clear.blocked).toBe(false);
    expect(clear.coverOpacity).toBe(0);
    expect(clear.lamp).toBeCloseTo(1, 12);
    expect(clear.bars).toBe(5);
  });

  it('dims the lamp with the signal', () => {
    expect(lampLevel(100)).toBeCloseTo(1, 12);
    expect(lampLevel(0)).toBe(LAMP_MIN);
    expect(lampLevel(Number.NaN)).toBe(lampLevel(100));
    expect(lampLevel(50)).toBeCloseTo(0.575, 10);
  });

  it('stops events only while blocked and never our own controls', () => {
    expect(swallowsEvent(true, false)).toBe(true);
    expect(swallowsEvent(true, true)).toBe(false);
    expect(swallowsEvent(false, false)).toBe(false);
    expect(FILTERED_EVENTS).toContain('wheel');
    expect(FILTERED_EVENTS).toContain('keydown');
    expect(preventsEvent('wheel')).toBe(true);
    expect(preventsEvent('click')).toBe(true);
    expect(preventsEvent('contextmenu')).toBe(false);
    expect(preventsEvent('pointermove')).toBe(false);
  });

  it('leaves browser keys and shortcuts alone', () => {
    expect(preventsKey(key('Enter'))).toBe(true);
    expect(preventsKey(key(' '))).toBe(true);
    expect(preventsKey(key('ArrowDown'))).toBe(true);
    expect(preventsKey(key('k'))).toBe(true);
    expect(preventsKey(key('Tab'))).toBe(false);
    expect(preventsKey(key('Escape'))).toBe(false);
    expect(preventsKey(key('F5'))).toBe(false);
    expect(preventsKey(key('F12'))).toBe(false);
    expect(preventsKey(key('w', { ctrlKey: true }))).toBe(false);
    expect(preventsKey(key('l', { metaKey: true }))).toBe(false);
    expect(preventsKey(key('ArrowLeft', { altKey: true }))).toBe(false);
  });

  it('pauses only playing media and resumes only what it paused', () => {
    const plan = planPause(
      [
        ['a', { paused: false, ended: false }],
        ['b', { paused: true, ended: false }],
        ['c', { paused: false, ended: true }],
        ['a', { paused: false, ended: false }],
        ['d', { paused: false, ended: false }],
      ],
      ['d'],
    );
    expect(plan.pause).toEqual(['a', 'd']);
    expect(plan.ledger).toEqual(['d', 'a']);

    const facts = new Map([
      ['a', { paused: true, ended: false }],
      ['d', { paused: false, ended: false }],
    ]);
    expect(planResume(['d', 'a', 'gone', 'a'], (item) => facts.get(item) ?? null)).toEqual(['a']);
  });
});
