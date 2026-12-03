import { describe, expect, it } from 'vitest';
import type { Stage } from '../../src/content/shared/stages';
import {
  activityText,
  announceText,
  countdownSeconds,
  countdownText,
  demoLabel,
  displayedSignal,
  focusHint,
  outcomeText,
  sessionLengthText,
  signalText,
  stageName,
} from '../../src/popup/text';

const NOW = 1_700_000_000_000;

describe('stageName', () => {
  it('names the six stages', () => {
    const stages: readonly Stage[] = [0, 1, 2, 3, 4, 5];
    expect(stages.map(stageName)).toEqual(['Clear', 'Weak', 'Poor', 'Bad', 'Failing', 'Off-air']);
  });
});

describe('displayedSignal', () => {
  it('rounds down, keeping 0 for exactly 0 and 1 for anything above 0 and below 1', () => {
    expect([0, 0.4, 1, 79.6, 100].map(displayedSignal)).toEqual([0, 1, 1, 79, 100]);
  });

  it('clamps out-of-range and non-finite values, with NaN as 100', () => {
    expect([NaN, Infinity, -Infinity, -5, 150, -0].map(displayedSignal)).toEqual([
      100, 100, 0, 0, 100, 0,
    ]);
    expect(Object.is(displayedSignal(-0), 0)).toBe(true);
  });
});

describe('signalText and announceText', () => {
  it('writes the Displayed_Signal and the stage name', () => {
    expect(signalText(42)).toBe('Signal 42 of 100');
    expect(signalText(0)).toBe('Signal 0 of 100');
    expect(announceText(79, 1)).toBe('Signal 79 of 100, Weak');
    expect(announceText(0, 5)).toBe('Signal 0 of 100, Off-air');
  });
});

describe('activityText', () => {
  it('gives the five Activity sentences', () => {
    expect(activityText('passive', 50, 50.5)).toBe(
      'Draining fast: a feed, Short or autoplay is on screen.',
    );
    expect(activityText('intentional', 50, 50.5)).toBe(
      'Draining slowly: a video you chose is on screen.',
    );
    expect(activityText('passive', 0, 0)).toBe(
      'No signal left: the site is off the air and blocked until signal returns. It refills while you are away from tracked sites.',
    );
    expect(activityText('intentional', 0, 0)).toBe(
      'No signal left: the site is off the air and blocked until signal returns. It refills while you are away from tracked sites.',
    );
    expect(activityText('away', 99, 99.9)).toBe(
      'Refilling while you are away from tracked sites.',
    );
    expect(activityText('away', 100, 100)).toBe('Full signal. Nothing is draining.');
  });
});

describe('sessionLengthText', () => {
  it('writes whole minutes in minutes and anything else in seconds rounded up', () => {
    expect(sessionLengthText(1_500_000)).toBe('25-minute');
    expect(sessionLengthText(25_000)).toBe('25-second');
    expect(sessionLengthText(24_001)).toBe('25-second');
  });
});

describe('countdownText', () => {
  it('counts down a default demo session in whole seconds rounded up', () => {
    expect(countdownText(NOW, 25_000, NOW)).toBe('0:25 left');
    expect(countdownText(NOW, 25_000, NOW + 24_500)).toBe('0:01 left');
    expect(countdownText(NOW, 25_000, NOW + 25_000)).toBe('0:00 left');
  });

  it('writes minutes and two-digit seconds for a full session', () => {
    expect(countdownText(NOW, 1_500_000, NOW)).toBe('25:00 left');
    expect(countdownText(NOW, 1_500_000, NOW + 401_000)).toBe('18:19 left');
  });

  it('clamps to the session length and to 0, and stays finite for bad inputs', () => {
    expect(countdownSeconds(NOW, 25_000, NOW - 60_000)).toBe(25);
    expect(countdownSeconds(NOW, 25_000, NOW + 60_000)).toBe(0);
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(Number.isFinite(countdownSeconds(bad, 25_000, NOW))).toBe(true);
      expect(Number.isFinite(countdownSeconds(NOW, bad, NOW))).toBe(true);
      expect(Number.isFinite(countdownSeconds(NOW, 25_000, bad))).toBe(true);
    }
  });
});

describe('outcomeText', () => {
  it('gives the outcome sentences', () => {
    expect(outcomeText(null, null, 40)).toBe('No focus session yet.');
    expect(outcomeText({ status: 'completed' }, null, 40)).toBe(
      'Last session completed and added up to 40 signal (the maximum is 100).',
    );
    expect(outcomeText({ status: 'abandoned' }, 'cancel', 40)).toBe(
      'Last session abandoned: you cancelled it. No signal was added.',
    );
    expect(outcomeText({ status: 'abandoned' }, 'tracked-site', 40)).toBe(
      'Last session abandoned: you opened a tracked site during it. No signal was added.',
    );
    expect(outcomeText({ status: 'abandoned' }, null, 40)).toBe(
      'Last session abandoned. No signal was added.',
    );
  });
});

describe('focusHint', () => {
  it('gives the three focus hints', () => {
    expect(focusHint('start', true, 25, 25)).toBe(
      'Demo mode: a 25-minute session runs in 25 seconds.',
    );
    expect(focusHint('start', false, 25, 25)).toBe(
      'Stay away from tracked sites until the session ends to get signal back.',
    );
    expect(focusHint('cancel', true, 25, 25)).toBe(
      'Opening a tracked site before the session ends abandons it.',
    );
    expect(focusHint('cancel', false, 25, 25)).toBe(
      'Opening a tracked site before the session ends abandons it.',
    );
  });
});

describe('demoLabel', () => {
  it('writes the multiplier without trailing zeros, and is null when demo mode is off', () => {
    expect(demoLabel(true, 60)).toBe('Demo mode is on: time runs 60 times faster.');
    expect(demoLabel(true, 2.5)).toBe('Demo mode is on: time runs 2.5 times faster.');
    expect(demoLabel(false, 60)).toBeNull();
  });
});
