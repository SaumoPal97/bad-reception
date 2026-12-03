import { describe, expect, it } from 'vitest';
import { SAMPLE_POSTS } from '../../src/demo/feed-data';

/** Real broadcaster, phone maker, carrier, social network and video site names. */
const REAL_NAMES = [
  'BBC',
  'CBS',
  'NBC',
  'ABC',
  'Fox',
  'CNN',
  'HBO',
  'Nokia',
  'Motorola',
  'Samsung',
  'Apple',
  'iPhone',
  'Ericsson',
  'Vodafone',
  'Verizon',
  'AT&T',
  'T-Mobile',
  'Facebook',
  'TikTok',
  'Snapchat',
  'Twitter',
  'Vimeo',
  'Twitch',
  'YouTube',
  'Instagram',
  'Reddit',
  'WhatsApp',
  'Google',
  'Android',
];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Matches a name as a whole word, in any case. */
function wholeWord(name: string): RegExp {
  return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(name)}(?![A-Za-z0-9])`, 'i');
}

const URL_PATTERN = /https?:|www\.|:\/\/|\b[a-z0-9-]+\.(com|net|org|io|co|tv|app|me)\b/i;
const LIKE_COUNT_PATTERN =
  /\d|\b(likes?|liked|retweets?|reposts?|shares|views|followers|hearts?)\b|[♥❤]/i;

describe('SAMPLE_POSTS', () => {
  it('holds nine posts, five of them with a Feed_Photo', () => {
    expect(SAMPLE_POSTS).toHaveLength(9);
    expect(SAMPLE_POSTS.filter((post) => post.photo !== null)).toHaveLength(5);
  });

  it('uses all four photo kinds', () => {
    const kinds = new Set(SAMPLE_POSTS.map((post) => post.photo).filter((kind) => kind !== null));
    expect([...kinds].sort()).toEqual(['cat-on-sill', 'kite', 'loaf', 'moon-over-roofs']);
  });

  it('keeps every text non-empty and at most 140 characters', () => {
    for (const post of SAMPLE_POSTS) {
      expect(post.text.length).toBeGreaterThan(0);
      expect([...post.text].length).toBeLessThanOrEqual(140);
    }
  });

  it('gives every post a unique lower-case handle starting with @', () => {
    const handles = SAMPLE_POSTS.map((post) => post.handle);
    expect(new Set(handles).size).toBe(handles.length);
    for (const handle of handles) {
      expect(handle.startsWith('@')).toBe(true);
      expect(handle).toBe(handle.toLowerCase());
      expect(handle.length).toBeGreaterThan(1);
    }
  });

  it('gives every post a name and a short age', () => {
    for (const post of SAMPLE_POSTS) {
      expect(post.name.trim().length).toBeGreaterThan(0);
      expect(post.age).toMatch(/^\d+[mh]$/);
    }
  });

  it('gives a non-empty alt to every photo and none to a text-only post', () => {
    for (const post of SAMPLE_POSTS) {
      if (post.photo === null) {
        expect(post.photoAlt).toBeNull();
      } else {
        expect(post.photoAlt?.trim().length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  it('puts no URL or like count in any post text', () => {
    for (const post of SAMPLE_POSTS) {
      expect(post.text).not.toMatch(URL_PATTERN);
      expect(post.text).not.toMatch(LIKE_COUNT_PATTERN);
    }
  });

  it('uses no real-site name in any name, handle, text or alt', () => {
    for (const post of SAMPLE_POSTS) {
      const fields = [post.name, post.handle, post.text, post.photoAlt ?? ''];
      for (const name of REAL_NAMES) {
        for (const field of fields) {
          expect(field, `${name} in "${field}"`).not.toMatch(wholeWord(name));
        }
      }
    }
  });
});
