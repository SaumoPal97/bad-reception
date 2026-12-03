import { describe, expect, it } from 'vitest';
import { classify, toViewingContext, UNTRACKED, type Intent } from '../../src/intent/classify';
import type { ViewingContext } from '../../src/engine/sanitise';

const WATCH = 'https://www.youtube.com/watch?v=abc123';

describe('classify on YouTube', () => {
  it('treats an embed as untracked', () => {
    const embed = 'https://www.youtube.com/embed/x';
    expect(classify(embed)).toEqual(UNTRACKED);
    expect(classify(embed, 'https://www.youtube.com/')).toBe(UNTRACKED);
  });

  it.each<[string, string | undefined]>([
    ['search', 'https://www.youtube.com/results?search_query=cats'],
    ['a channel', 'https://www.youtube.com/@someone'],
    ['/feed/trending', 'https://www.youtube.com/feed/trending'],
    ['no previous page', undefined],
  ])('makes a watch page from %s intentional', (_label, previous) => {
    expect(classify(WATCH, previous)).toEqual({
      intent: 'intentional',
      mode: 'tv',
      site: 'youtube',
      surface: 'watch',
    });
  });

  it.each<[string, string]>([
    ['home', 'https://www.youtube.com/'],
    ['Shorts', 'https://www.youtube.com/shorts/xyz'],
    ['another watch page', 'https://www.youtube.com/watch?v=other'],
  ])('makes a watch page from %s passive', (_label, previous) => {
    expect(classify(WATCH, previous)).toEqual({
      intent: 'passive',
      mode: 'tv',
      site: 'youtube',
      surface: 'watch',
    });
  });

  it('makes a watch page with an x.com previous page intentional', () => {
    expect(classify(WATCH, 'https://x.com/home').intent).toBe('intentional');
  });

  it('treats a previous embed as no previous page', () => {
    expect(classify(WATCH, 'https://www.youtube.com/embed/x').intent).toBe('intentional');
  });
});

describe('classify on social sites', () => {
  const X_POST = 'https://x.com/someone/status/123';

  it('makes an X post with no previous page intentional', () => {
    expect(classify(X_POST)).toEqual({
      intent: 'intentional',
      mode: 'phone',
      site: 'x',
      surface: 'post',
    });
    expect(classify(X_POST, null).intent).toBe('intentional');
  });

  it('makes an X post from the X home feed passive', () => {
    expect(classify(X_POST, 'https://x.com/home').intent).toBe('passive');
  });

  it('treats twitter.com and x.com as one site', () => {
    expect(classify(X_POST, 'https://twitter.com/home').intent).toBe('passive');
  });

  it('makes an Instagram post with an X previous page intentional', () => {
    expect(classify('https://www.instagram.com/p/abc/', 'https://x.com/home')).toEqual({
      intent: 'intentional',
      mode: 'phone',
      site: 'instagram',
      surface: 'post',
    });
  });
});

describe('classify on bad input', () => {
  const BAD = ['', 'not a url', '/watch?v=abc', 'ftp://youtube.com/', 'https://example.com/'];

  it.each(BAD)('returns UNTRACKED for %j', (input) => {
    expect(classify(input, WATCH)).toBe(UNTRACKED);
  });

  it('freezes UNTRACKED', () => {
    expect(Object.isFrozen(UNTRACKED)).toBe(true);
  });
});

describe('toViewingContext', () => {
  it.each<[Intent, ViewingContext]>([
    ['passive', 'passive'],
    ['intentional', 'intentional'],
    ['untracked', 'away'],
  ])('maps %s to %s', (intent, context) => {
    expect(toViewingContext(intent)).toBe(context);
  });
});
