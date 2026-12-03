import { describe, expect, it } from 'vitest';
import { FakeWindows, fakePlatform, type PopupWindowInfo } from '../../src/platform';

const INFO: PopupWindowInfo = { tabId: 4, type: 'popup', width: 430, height: 800, focused: true };

describe('FakeWindows', () => {
  it('reads back the windows a test adds, and null for any other id', async () => {
    const windows = new FakeWindows();
    windows.setWindow(1, 'normal');
    windows.setWindow(2, 'popup');
    expect(await windows.get(1)).toEqual({ id: 1, type: 'normal' });
    expect(await windows.get(2)).toEqual({ id: 2, type: 'popup' });
    expect(await windows.get(3)).toBeNull();
  });

  it('records each create and moves the tab into a new popup window', async () => {
    const windows = new FakeWindows();
    windows.setWindow(1, 'normal');
    windows.setTab(4, 1);
    await windows.create(INFO);
    expect(windows.created).toEqual([INFO]);
    const moved = windows.windowOfTab(4);
    expect(moved).toBeDefined();
    expect(moved).not.toBe(1);
    expect(await windows.get(moved ?? -1)).toEqual({ id: moved, type: 'popup' });
  });

  it('fails the next get or create once when told to', async () => {
    const windows = new FakeWindows();
    windows.setWindow(1, 'normal');
    windows.setTab(4, 1);
    windows.failNextGet();
    await expect(windows.get(1)).rejects.toThrow();
    expect(await windows.get(1)).toEqual({ id: 1, type: 'normal' });

    windows.failNextCreate();
    await expect(windows.create(INFO)).rejects.toThrow();
    expect(windows.created).toHaveLength(1);
    expect(windows.windowOfTab(4)).toBe(1);
    await windows.create(INFO);
    expect(windows.windowOfTab(4)).not.toBe(1);
  });

  it('is part of every fake platform, fresh each time', () => {
    const a = fakePlatform();
    const b = fakePlatform();
    expect(a.windows).toBeInstanceOf(FakeWindows);
    expect(a.windows).not.toBe(b.windows);
    expect(a.windows.created).toEqual([]);
  });
});
