import { describe, expect, it } from 'vitest';
import { classify, UNTRACKED } from '../../src/intent/classify';
import { initialTabState, reduceTab, type TabState } from '../../src/intent/reducer';
import { pageKey } from '../../src/intent/url';
import { foldUrls } from './arbitraries';

const HOME = 'https://www.youtube.com/';
const SEARCH = 'https://www.youtube.com/results?search_query=cats';
const WATCH_A = 'https://www.youtube.com/watch?v=A';
const WATCH_B = 'https://www.youtube.com/watch?v=B';

describe('initialTabState', () => {
  it('has no current page and is untracked', () => {
    expect(initialTabState).toEqual({
      currentKey: null,
      currentUrl: null,
      classification: UNTRACKED,
    });
    expect(Object.isFrozen(initialTabState)).toBe(true);
  });
});

describe('reduceTab', () => {
  it('makes a watch page reached from home passive', () => {
    expect(foldUrls([HOME, WATCH_A]).classification).toEqual({
      intent: 'passive',
      mode: 'tv',
      site: 'youtube',
      surface: 'watch',
    });
  });

  it('makes a watch page reached from search intentional', () => {
    const state = foldUrls([SEARCH, WATCH_A]);
    expect(state).toEqual({
      currentKey: pageKey(WATCH_A),
      currentUrl: WATCH_A,
      classification: { intent: 'intentional', mode: 'tv', site: 'youtube', surface: 'watch' },
    });
  });

  it('classifies the first page of a Visit with no previous page', () => {
    expect(reduceTab(initialTabState, WATCH_A).classification).toEqual(classify(WATCH_A));
  });

  it('returns the same state when the same watch URL is reported twice', () => {
    const state = foldUrls([SEARCH, WATCH_A]);
    const again = reduceTab(state, WATCH_A);
    expect(again).toBe(state);
    expect(again.classification.intent).toBe('intentional');
  });

  it('ignores the same watch URL with a new fragment', () => {
    const state = foldUrls([SEARCH, WATCH_A]);
    expect(reduceTab(state, `${WATCH_A}#t=30`)).toBe(state);
  });

  it('treats watch?v=A then watch?v=B as a new, passive page', () => {
    const state = foldUrls([SEARCH, WATCH_A, WATCH_B]);
    expect(state.currentUrl).toBe(WATCH_B);
    expect(state.classification).toEqual({
      intent: 'passive',
      mode: 'tv',
      site: 'youtube',
      surface: 'watch',
    });
  });

  it.each(['', 'not a url'])('records %j as an untracked current page', (reported) => {
    const before = foldUrls([HOME]);
    const state = reduceTab(before, reported);
    expect(state).not.toBe(before);
    expect(state.currentUrl).toBe(reported);
    expect(state.classification).toEqual(UNTRACKED);
    expect(state.currentKey).not.toBeNull();
    expect(state.currentKey).not.toBe(pageKey(HOME));
  });

  it('classifies a valid URL after a malformed one with no counting previous page', () => {
    const state = foldUrls([HOME, 'not a url', WATCH_A]);
    expect(state.classification).toEqual(classify(WATCH_A));
    expect(state.classification.intent).toBe('intentional');
  });

  it('does not change a frozen input state', () => {
    const before = Object.freeze(foldUrls([HOME]));
    const snapshot = structuredClone(before);
    const after = reduceTab(before, WATCH_A);
    expect(before).toEqual(snapshot);
    expect(after.classification.intent).toBe('passive');
  });

  it('survives structuredClone and JSON round trips', () => {
    const state = foldUrls([HOME, WATCH_A]);
    const copies: TabState[] = [
      structuredClone(state),
      JSON.parse(JSON.stringify(state)) as TabState,
    ];
    for (const copy of copies) {
      expect(copy).toEqual(state);
      expect(reduceTab(copy, `${WATCH_A}#t=1`)).toBe(copy);
      expect(reduceTab(copy, WATCH_B)).toEqual(reduceTab(state, WATCH_B));
    }
  });
});
