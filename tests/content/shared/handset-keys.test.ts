import { describe, expect, it } from 'vitest';
import {
  HOME_PATH,
  keyAction,
  keyLabel,
  scrollBehaviour,
  scrollDelta,
  siteForHost,
} from '../../../src/content/shared/handset-keys';

describe('siteForHost', () => {
  it('names the three kinds of site', () => {
    expect(siteForHost('instagram.com')).toBe('instagram');
    expect(siteForHost('www.instagram.com')).toBe('instagram');
    expect(siteForHost('x.com')).toBe('x');
    expect(siteForHost('mobile.twitter.com')).toBe('x');
    expect(siteForHost('WWW.X.COM.')).toBe('x');
    expect(siteForHost('notx.com')).toBe('other');
    expect(siteForHost('instagram.com.evil.test')).toBe('other');
    expect(siteForHost('')).toBe('other');
  });
});

describe('keyAction', () => {
  it('maps the soft keys and the D-pad on every site', () => {
    for (const site of ['instagram', 'x', 'other']) {
      expect(keyAction('softLeft', site, false)).toEqual({ kind: 'back' });
      expect(keyAction('softRight', site, false)).toEqual({ kind: 'go', path: HOME_PATH });
      expect(keyAction('up', site, false)).toEqual({ kind: 'scroll', direction: 'up' });
      expect(keyAction('down', site, false)).toEqual({ kind: 'scroll', direction: 'down' });
      expect(keyAction('center', site, false)).toBeNull();
    }
  });

  it('maps the digits to Instagram places', () => {
    const paths = ['1', '2', '3', '4'].map((k) => keyAction(k, 'instagram', false));
    expect(paths).toEqual([
      { kind: 'go', path: '/' },
      { kind: 'go', path: '/explore/' },
      { kind: 'go', path: '/reels/' },
      { kind: 'go', path: '/direct/inbox/' },
    ]);
  });

  it('maps the digits to X places', () => {
    const paths = ['1', '2', '3', '4'].map((k) => keyAction(k, 'x', false));
    expect(paths).toEqual([
      { kind: 'go', path: '/home' },
      { kind: 'go', path: '/explore' },
      { kind: 'go', path: '/notifications' },
      { kind: 'go', path: '/messages' },
    ]);
  });

  it('gives nothing for the other keys, other sites and a blocked page', () => {
    for (const key of ['0', '5', '6', '7', '8', '9', '*', '#', '', 'toString', '__proto__']) {
      expect(keyAction(key, 'instagram', false)).toBeNull();
      expect(keyAction(key, 'x', false)).toBeNull();
    }
    expect(keyAction('1', 'other', false)).toBeNull();
    for (const key of ['softLeft', 'softRight', 'up', 'down', '1', '2']) {
      expect(keyAction(key, 'x', true)).toBeNull();
    }
  });
});

describe('keyLabel', () => {
  it('names every key', () => {
    expect(keyLabel('softLeft', 'x')).toBe('Back');
    expect(keyLabel('softRight', 'x')).toBe('Home');
    expect(keyLabel('up', 'x')).toBe('Scroll up');
    expect(keyLabel('down', 'x')).toBe('Scroll down');
    expect(keyLabel('center', 'x')).toBe('Select');
    expect(keyLabel('2', 'instagram')).toBe('Search, key 2');
    expect(keyLabel('3', 'x')).toBe('Notifications, key 3');
    expect(keyLabel('5', 'x')).toBe('Key 5');
    expect(keyLabel('*', 'x')).toBe('Key star');
    expect(keyLabel('#', 'x')).toBe('Key hash');
  });
});

describe('scrolling', () => {
  it('moves most of the screen, and not at all for a broken height', () => {
    expect(scrollDelta('down', 600)).toBe(510);
    expect(scrollDelta('up', 600)).toBe(-510);
    expect(scrollDelta('down', 0)).toBe(0);
    expect(scrollDelta('up', Number.NaN)).toBe(0);
    expect(Object.is(scrollDelta('up', 0.2), 0)).toBe(true);
  });

  it('jumps in calm mode and glides otherwise', () => {
    expect(scrollBehaviour(true)).toBe('auto');
    expect(scrollBehaviour(false)).toBe('smooth');
  });
});
