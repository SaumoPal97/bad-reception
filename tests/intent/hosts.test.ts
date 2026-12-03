import { describe, expect, it } from 'vitest';
import { siteForHost, TRACKED_HOSTS, type Site } from '../../src/intent/hosts';

const EXPECTED: [string, Site][] = [
  ['youtube.com', 'youtube'],
  ['www.youtube.com', 'youtube'],
  ['m.youtube.com', 'youtube'],
  ['x.com', 'x'],
  ['www.x.com', 'x'],
  ['mobile.x.com', 'x'],
  ['twitter.com', 'x'],
  ['www.twitter.com', 'x'],
  ['mobile.twitter.com', 'x'],
  ['instagram.com', 'instagram'],
  ['www.instagram.com', 'instagram'],
];

describe('hosts', () => {
  it('tracks exactly the eleven listed hosts', () => {
    expect([...TRACKED_HOSTS.entries()].sort()).toEqual([...EXPECTED].sort());
  });

  it.each(EXPECTED)('maps %s to %s', (host, site) => {
    expect(siteForHost(host)).toBe(site);
  });

  it('ignores letter case', () => {
    expect(siteForHost('WWW.YouTube.COM')).toBe('youtube');
  });

  it.each([
    'music.youtube.com',
    'youtube-nocookie.com',
    'youtube.com.example.org',
    'notyoutube.com',
    'youtube.com.',
    'api.x.com',
  ])('does not track %s', (host) => {
    expect(siteForHost(host)).toBeNull();
  });

  it('does not match inherited object keys', () => {
    expect(siteForHost('constructor')).toBeNull();
    expect(siteForHost('__proto__')).toBeNull();
    expect(siteForHost('')).toBeNull();
  });
});
