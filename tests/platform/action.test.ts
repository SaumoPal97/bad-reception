import { describe, expect, it } from 'vitest';
import { FakeAction, fakePlatform } from '../../src/platform';

describe('FakeAction', () => {
  it('starts empty and holds the last value set', async () => {
    const action = new FakeAction();
    expect([action.text, action.colour, action.title]).toEqual(['', '', '']);
    await action.setBadgeText('42');
    await action.setBadgeBackgroundColor('#1f7a3a');
    await action.setTitle('Bad Reception: signal 42 of 100, Poor');
    await action.setBadgeText('41');
    expect(action.text).toBe('41');
    expect(action.colour).toBe('#1f7a3a');
    expect(action.title).toBe('Bad Reception: signal 42 of 100, Poor');
    expect(action.calls).toEqual([
      ['setBadgeText', '42'],
      ['setBadgeBackgroundColor', '#1f7a3a'],
      ['setTitle', 'Bad Reception: signal 42 of 100, Poor'],
      ['setBadgeText', '41'],
    ]);
  });

  it('rejects the next calls after failNext and keeps the held value', async () => {
    const action = new FakeAction();
    await action.setBadgeText('80');
    action.failNext(2);
    await expect(action.setBadgeText('79')).rejects.toThrow();
    await expect(action.setTitle('x')).rejects.toThrow();
    expect(action.text).toBe('80');
    expect(action.title).toBe('');
    await action.setBadgeText('78');
    expect(action.text).toBe('78');
    expect(action.calls).toHaveLength(4);
  });

  it('is part of the fake platform', () => {
    expect(fakePlatform().action).toBeInstanceOf(FakeAction);
  });
});
