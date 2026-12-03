import { describe, expect, it } from 'vitest';
import { pageKey, parseUrl } from '../../src/intent/url';

describe('parseUrl', () => {
  it('ignores a user name and password when reading the host', () => {
    const parsed = parseUrl('https://user:pass@www.youtube.com/watch');
    expect(parsed?.site).toBe('youtube');
    expect(parsed?.segments).toEqual(['watch']);
  });

  it('returns null for other schemes, non-default ports, relative and empty strings', () => {
    const inputs = ['ftp://youtube.com/', 'https://youtube.com:8080/', '/watch?v=1', ''];
    for (const input of inputs) {
      expect(parseUrl(input)).toBeNull();
    }
  });

  it('accepts an explicit default port', () => {
    expect(parseUrl('https://youtube.com:443/')?.site).toBe('youtube');
    expect(parseUrl('http://x.com:80/')?.site).toBe('x');
  });

  it('returns null for a trailing-dot host and for text that is not a URL', () => {
    expect(parseUrl('https://youtube.com./')).toBeNull();
    expect(parseUrl('not a url')).toBeNull();
  });

  it('drops empty path segments', () => {
    const parsed = parseUrl('https://www.youtube.com//watch//');
    expect(parsed?.segments).toEqual(['watch']);
    expect(parsed?.rawSegments).toEqual(['watch']);
  });

  it('keeps lower-cased and original-case segments and the query as given', () => {
    const parsed = parseUrl('https://X.com/Jack/Status/1?s=20#reply');
    expect(parsed).toEqual({
      site: 'x',
      segments: ['jack', 'status', '1'],
      rawSegments: ['Jack', 'Status', '1'],
      query: '?s=20',
    });
  });
});

describe('pageKey', () => {
  it('ignores the fragment', () => {
    const withFragment = pageKey('https://www.youtube.com/watch?v=A#t=10');
    const withoutFragment = pageKey('https://www.youtube.com/watch?v=A');
    expect(withFragment).not.toBeNull();
    expect(withFragment).toBe(withoutFragment);
  });

  it('keeps the query string', () => {
    const first = pageKey('https://www.youtube.com/watch?v=A');
    const second = pageKey('https://www.youtube.com/watch?v=B');
    expect(first).not.toBe(second);
  });

  it('folds host case and path case and drops empty segments', () => {
    const key = pageKey('https://WWW.YouTube.com//Watch/?v=A');
    expect(key).toBe('https://www.youtube.com/watch?v=A');
  });

  it('keeps an explicit non-default port in the key', () => {
    const onPort = pageKey('https://youtube.com:8080/watch');
    const plain = pageKey('https://youtube.com/watch');
    expect(onPort).not.toBe(plain);
  });

  it('returns null only for strings URL cannot parse', () => {
    expect(pageKey('')).toBeNull();
    expect(pageKey('/watch?v=1')).toBeNull();
    expect(pageKey('ftp://youtube.com/')).not.toBeNull();
  });
});
