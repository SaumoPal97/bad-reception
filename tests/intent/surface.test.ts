import { describe, expect, it } from 'vitest';
import { surfaceFor, type Surface } from '../../src/intent/surface';
import { parseUrl } from '../../src/intent/url';

function surfaceOf(url: string): Surface {
  const parsed = parseUrl(url);
  if (parsed === null) throw new Error(`Not a tracked URL: ${url}`);
  return surfaceFor(parsed);
}

const X_NAME_15 = 'Ab_' + '1'.repeat(12);
const X_NAME_16 = 'Ab_' + '1'.repeat(13);
const INSTAGRAM_NAME_30 = 'Name.' + 'a'.repeat(24) + '_';

describe('surfaceFor on YouTube', () => {
  it.each<[string, Surface]>([
    ['/', 'home'],
    ['', 'home'],
    ['/shorts/x', 'shorts'],
    ['/watch', 'watch'],
    ['/watch?v=abc', 'watch'],
    ['/results', 'search'],
    ['/results?search_query=cats', 'search'],
    ['/feed/subscriptions', 'subscriptions'],
    ['/feed/history', 'history'],
    ['/feed/library', 'library'],
    ['/feed/you', 'library'],
    ['/feed/playlists', 'library'],
    ['/playlist', 'playlist'],
    ['/playlist?list=PL1', 'playlist'],
    ['/@handle', 'channel'],
    ['/@handle/videos', 'channel'],
    ['/channel/UC1', 'channel'],
    ['/c/name', 'channel'],
    ['/user/name', 'channel'],
    ['/c', 'other'],
    ['/channel', 'other'],
    ['/feed/trending', 'other'],
    ['/feed', 'other'],
    ['/live/abc', 'other'],
  ])('%s is %s', (path, surface) => {
    expect(surfaceOf(`https://www.youtube.com${path}`)).toBe(surface);
  });

  it('matches fixed keywords in any letter case', () => {
    expect(surfaceOf('https://youtube.com/Shorts/x')).toBe('shorts');
    expect(surfaceOf('https://m.youtube.com/FEED/Subscriptions')).toBe('subscriptions');
  });
});

describe('surfaceFor on X', () => {
  it('uses the stated user-name lengths', () => {
    expect(X_NAME_15).toHaveLength(15);
    expect(X_NAME_16).toHaveLength(16);
  });

  it.each<[string, Surface]>([
    ['/', 'home'],
    ['/home', 'home'],
    ['/explore', 'explore'],
    ['/search?q=cats', 'search'],
    ['/i/web/status/1', 'post'],
    ['/jack/status/1', 'post'],
    ['/i/flow/login', 'settings'],
    ['/settings/account', 'settings'],
    ['/login', 'settings'],
    ['/i/chat', 'messages'],
    ['/messages', 'messages'],
    ['/compose/post', 'compose'],
    [`/${X_NAME_15}`, 'profile'],
    [`/${X_NAME_16}`, 'other'],
    ['/jack', 'profile'],
    ['/jack/media', 'profile'],
    ['/jack/status', 'profile'],
    ['/notifications', 'other'],
    ['/Notifications', 'other'],
    ['/i/bookmarks', 'other'],
    ['/home/extra', 'other'],
    ['/a-b', 'other'],
  ])('%s is %s', (path, surface) => {
    expect(surfaceOf(`https://x.com${path}`)).toBe(surface);
  });

  it('treats twitter.com the same as x.com', () => {
    expect(surfaceOf('https://mobile.twitter.com/jack/status/1')).toBe('post');
  });
});

describe('surfaceFor on Instagram', () => {
  it('uses the stated user-name length', () => {
    expect(INSTAGRAM_NAME_30).toHaveLength(30);
  });

  it.each<[string, Surface]>([
    ['/', 'home'],
    ['/explore', 'explore'],
    ['/explore/tags/cats', 'explore'],
    ['/explore/search', 'search'],
    ['/reels', 'reels'],
    ['/reel/abc', 'reels'],
    ['/name/reel/abc', 'reels'],
    ['/p/abc', 'post'],
    ['/name/p/abc', 'post'],
    ['/accounts/edit', 'settings'],
    ['/direct/inbox', 'messages'],
    ['/create', 'compose'],
    ['/stories/name', 'other'],
    ['/p', 'other'],
    ['/About', 'other'],
    [`/${INSTAGRAM_NAME_30}`, 'profile'],
    [`/${INSTAGRAM_NAME_30}a`, 'other'],
    ['/name/tagged', 'profile'],
    ['/a-b', 'other'],
  ])('%s is %s', (path, surface) => {
    expect(surfaceOf(`https://www.instagram.com${path}`)).toBe(surface);
  });
});
