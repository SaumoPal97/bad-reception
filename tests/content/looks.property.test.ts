import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PHONE_MAX,
  phoneLook,
  type PhoneCurveQuantity,
  type PhoneLook,
} from '../../src/content/phone/look';
import { CONTINUITY_STEP } from '../../src/content/shared/curve';
import { modelFrame, startModel } from '../../src/content/shared/effects-model';
import { readingForSignal, type SignalReading } from '../../src/content/shared/reading';
import { STAGE_THRESHOLDS, stageForSignal } from '../../src/content/shared/stages';
import {
  TV_ANIMATED_QUANTITIES,
  TV_MAX,
  TV_QUANTITIES,
  tvLook,
  type TvLook,
  type TvQuantity,
} from '../../src/content/tv/look';
import {
  PROPERTY_RUNS,
  STAGE_MIDPOINTS,
  anyReadingArb,
  signalArb,
  timeArb,
} from './arbitraries';

/** Every curve-driven Continuous_Quantity of the Phone_Look; postDelayMs is checked apart. */
const PHONE_QUANTITIES: readonly PhoneCurveQuantity[] = [
  'pixelation',
  'monochrome',
  'revealMs',
  'searchingShare',
  'blur',
  'desaturation',
  'dimming',
  'grain',
];

/** A frozen copy of a reading, so any write to it throws in strict mode. */
function frozenCopy(reading: SignalReading): SignalReading {
  return Object.freeze({ ...reading });
}

/** Asserts a value is a finite number from 0 to `max`. */
function expectInRange(value: number, max: number): void {
  expect(Number.isFinite(value)).toBe(true);
  expect(value).toBeGreaterThanOrEqual(0);
  expect(value).toBeLessThanOrEqual(max);
}

function expectTvInRange(look: TvLook): void {
  for (const q of TV_QUANTITIES) {
    expectInRange(look[q], TV_MAX[q]);
  }
  expect(typeof look.testCard).toBe('boolean');
}

function expectPhoneInRange(look: PhoneLook): void {
  for (const q of PHONE_QUANTITIES) {
    expectInRange(look[q], PHONE_MAX[q]);
  }
  expect(look.postDelayMs).toBe(0);
  expect(Number.isInteger(look.bars)).toBe(true);
  expect(look.bars).toBeGreaterThanOrEqual(0);
  expect(look.bars).toBeLessThanOrEqual(5);
  expect(typeof look.noService).toBe('boolean');
}

/** A signal in stage 0: 80 (the bound belongs to stage 0) up to 100. */
const stageZeroSignalArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: STAGE_THRESHOLDS[0], max: 100, noNaN: true }),
  fc.constantFrom(STAGE_THRESHOLDS[0], STAGE_THRESHOLDS[0] + 1e-9, 90, 100 - 1e-9, 100),
);

/** One animation frame: a stage-0 live signal and any frame time. */
interface StageZeroFrame {
  readonly live: number;
  readonly atMs: number;
}

const stageZeroFramesArb: fc.Arbitrary<readonly StageZeroFrame[]> = fc.array(
  fc.record({ live: stageZeroSignalArb, atMs: timeArb }),
  { minLength: 1, maxLength: 30 },
);

describe('Property 1: stage 0 is untouched', () => {
  // Feature: reception-effects, Property 1: Stage 0 is untouched
  // Validates: Requirements 1.5, 1.6, 12.6, 20.2, 25.5
  it('every TV and phone degradation is 0 or off at stage 0, in both modes', () => {
    fc.assert(
      fc.property(stageZeroSignalArb, fc.boolean(), (s, calm) => {
        const at = `at ${s}, calm ${calm}`;
        const tv = tvLook(readingForSignal(s), calm);
        for (const q of TV_QUANTITIES) {
          expect(tv[q], `${q} ${at}`).toBe(0);
        }
        expect(tv.testCard, `testCard ${at}`).toBe(false);
        const phone = phoneLook(readingForSignal(s), calm);
        for (const q of PHONE_QUANTITIES) {
          expect(phone[q], `${q} ${at}`).toBe(0);
        }
        expect(phone.postDelayMs, `postDelayMs ${at}`).toBe(0);
        expect(phone.bars, `bars ${at}`).toBe(5);
        expect(phone.noService, `noService ${at}`).toBe(false);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 1: Stage 0 is untouched
  // Validates: Requirements 1.5, 1.6, 12.6, 20.2, 25.5
  it('with stage-0 live readings and no antenna use, frames are idle and hide the control', () => {
    fc.assert(
      fc.property(stageZeroFramesArb, (frames) => {
        let model = startModel();
        for (const [i, { live, atMs }] of frames.entries()) {
          const frame = modelFrame(model, readingForSignal(live), atMs);
          const at = `frame ${i}: live ${live} at ${atMs} ms, shown ${frame.reading.signal}`;
          expect(frame.phase, `phase ${at}`).toBe('idle');
          expect(frame.reading.stage, `stage ${at}`).toBe(0);
          expect(frame.idle, `idle ${at}`).toBe(true);
          expect(frame.showControl, `showControl ${at}`).toBe(false);
          model = frame.model;
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Property 2: looks are total, in range and deterministic', () => {
  // Feature: reception-effects, Property 2: Looks are total, in range and deterministic
  // Validates: Requirements 1.1, 1.2, 1.4, 21.6
  it('tvLook never throws, stays in range, is deterministic and reads only the signal', () => {
    fc.assert(
      fc.property(anyReadingArb, fc.boolean(), (reading, calm) => {
        const input = frozenCopy(reading);
        const look = tvLook(input, calm);
        expectTvInRange(look);
        expect(tvLook(frozenCopy(reading), calm)).toEqual(look);
        expect(input).toEqual(reading);
        expect(tvLook(readingForSignal(reading.signal), calm)).toEqual(look);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 2: Looks are total, in range and deterministic
  // Validates: Requirements 1.1, 1.2, 1.4, 21.6
  it('phoneLook never throws, stays in range, is deterministic and reads only the signal', () => {
    fc.assert(
      fc.property(anyReadingArb, fc.boolean(), (reading, calm) => {
        const input = frozenCopy(reading);
        const look = phoneLook(input, calm);
        expectPhoneInRange(look);
        expect(phoneLook(frozenCopy(reading), calm)).toEqual(look);
        expect(input).toEqual(reading);
        expect(phoneLook(readingForSignal(reading.signal), calm)).toEqual(look);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** Two finite signals in 0..100 with `worse` strictly below `better`. */
interface SignalPair {
  readonly worse: number;
  readonly better: number;
}

const signalPairArb: fc.Arbitrary<SignalPair> = fc
  .tuple(signalArb, signalArb)
  .map(([x, y]) => ({ worse: Math.min(x, y), better: Math.max(x, y) }))
  .filter(({ worse, better }) => worse < better);

describe('Property 3: a worse signal never looks better', () => {
  // Each value is MAX × curveAt(curve, signal). Inside one knot segment every step of
  // curveAt (subtract, divide by a positive span, scale by a non-negative rise, add) is a
  // correctly rounded monotone operation, and values are clamped between the segment's two
  // knot fractions, so the result is monotone in floating point too. Exact comparison is safe.

  // Feature: reception-effects, Property 3: A worse signal never looks better
  // Validates: Requirements 2.1, 2.2
  it('every TV quantity at the worse signal is at least its value at the better signal', () => {
    fc.assert(
      fc.property(signalPairArb, fc.boolean(), ({ worse, better }, calm) => {
        const pair = `${worse} < ${better}, calm ${calm}`;
        const worseLook = tvLook(readingForSignal(worse), calm);
        const betterLook = tvLook(readingForSignal(better), calm);
        for (const q of TV_QUANTITIES) {
          expect(worseLook[q], `${q}: ${pair}`).toBeGreaterThanOrEqual(betterLook[q]);
        }
        if (betterLook.testCard) {
          expect(worseLook.testCard, `testCard: ${pair}`).toBe(true);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 3: A worse signal never looks better
  // Validates: Requirements 2.1, 2.2
  it('every phone quantity at the worse signal is at least its value, with no more bars', () => {
    fc.assert(
      fc.property(signalPairArb, fc.boolean(), ({ worse, better }, calm) => {
        const pair = `${worse} < ${better}, calm ${calm}`;
        const worseLook = phoneLook(readingForSignal(worse), calm);
        const betterLook = phoneLook(readingForSignal(better), calm);
        for (const q of PHONE_QUANTITIES) {
          expect(worseLook[q], `${q}: ${pair}`).toBeGreaterThanOrEqual(betterLook[q]);
        }
        expect(worseLook.postDelayMs, `postDelayMs: ${pair}`).toBeGreaterThanOrEqual(
          betterLook.postDelayMs,
        );
        expect(worseLook.bars, `bars: ${pair}`).toBeLessThanOrEqual(betterLook.bars);
        if (betterLook.noService) {
          expect(worseLook.noService, `noService: ${pair}`).toBe(true);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** Rounding slack on a fraction of maximum, as stated in the design. */
const CONTINUITY_SLACK = 1e-9;

/** Two signals in 0..100, in either order. */
interface AnyPair {
  readonly a: number;
  readonly b: number;
}

/** How far a straddling pair reaches past a bound: 1e-9, up to a point, or up to a stage. */
const reachArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1e-9, 0.5, 1),
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.double({ min: 0, max: 20, noNaN: true }),
);

/** A pair with `a` at or below and `b` at or above one stage threshold, or 0. */
const straddlePairArb: fc.Arbitrary<AnyPair> = fc
  .record({
    bound: fc.constantFrom(...STAGE_THRESHOLDS, 0),
    below: reachArb,
    above: reachArb,
  })
  .map(({ bound, below, above }) => ({
    a: Math.max(0, bound - below),
    b: Math.min(100, bound + above),
  }));

/** A signal and one up to 1 point below it. */
const smallStepPairArb: fc.Arbitrary<AnyPair> = fc
  .record({ s: signalArb, d: fc.double({ min: 0, max: 1, noNaN: true }) })
  .map(({ s, d }) => ({ a: s, b: Math.max(0, s - d) }));

/** Half the runs straddle a threshold or 0; the rest are free pairs and small steps. */
const continuityPairArb: fc.Arbitrary<AnyPair> = fc.oneof(
  { arbitrary: straddlePairArb, weight: 2 },
  { arbitrary: fc.record({ a: signalArb, b: signalArb }), weight: 1 },
  { arbitrary: smallStepPairArb, weight: 1 },
);

/** Asserts two values of a quantity differ by at most CONTINUITY_STEP × |a − b| of `max`. */
function expectGradual(name: string, va: number, vb: number, max: number, pair: AnyPair): void {
  const change = Math.abs(va / max - vb / max);
  const allowed = CONTINUITY_STEP * Math.abs(pair.a - pair.b) + CONTINUITY_SLACK;
  expect(change, `${name}: ${va} at ${pair.a}, ${vb} at ${pair.b}`).toBeLessThanOrEqual(allowed);
}

describe('Property 4: looks change gradually, across stage boundaries too', () => {
  // Feature: reception-effects, Property 4: Looks change gradually, across stage boundaries too
  // Validates: Requirements 2.3
  it('every TV quantity moves by at most the Continuity_Step per signal point', () => {
    fc.assert(
      fc.property(continuityPairArb, fc.boolean(), (pair, calm) => {
        const lookA = tvLook(readingForSignal(pair.a), calm);
        const lookB = tvLook(readingForSignal(pair.b), calm);
        for (const q of TV_QUANTITIES) {
          expectGradual(`${q}, calm ${calm}`, lookA[q], lookB[q], TV_MAX[q], pair);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 4: Looks change gradually, across stage boundaries too
  // Validates: Requirements 2.3
  it('every phone quantity moves by at most the Continuity_Step per signal point', () => {
    fc.assert(
      fc.property(continuityPairArb, fc.boolean(), (pair, calm) => {
        const lookA = phoneLook(readingForSignal(pair.a), calm);
        const lookB = phoneLook(readingForSignal(pair.b), calm);
        for (const q of PHONE_QUANTITIES) {
          expectGradual(`${q}, calm ${calm}`, lookA[q], lookB[q], PHONE_MAX[q], pair);
        }
        // postDelayMs has no maximum: it is always 0, so it never moves.
        expect(lookA.postDelayMs - lookB.postDelayMs).toBe(0);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** The stage bounds 80, 60, 40 and 20. */
const [T0, T1, T2, T3] = STAGE_THRESHOLDS;

/** The snow, staticShare and monochrome knots inside stages 3 and 4. */
const INNER_KNOTS: readonly number[] = [30, 25, 15, 5];

/** Signals from signalArb, plus the inner knots, 1e-9 either side, and the range 0..30. */
const signatureSignalArb: fc.Arbitrary<number> = fc.oneof(
  signalArb,
  fc.constantFrom(...INNER_KNOTS.flatMap((k) => [k - 1e-9, k, k + 1e-9])),
  fc.double({ min: 0, max: 30, noNaN: true }),
);

function expectZero(look: TvLook, quantities: readonly TvQuantity[], s: number): void {
  for (const q of quantities) {
    expect(look[q], `${q} at ${s}`).toBe(0);
  }
}

function expectAboveZero(look: TvLook, quantities: readonly TvQuantity[], s: number): void {
  for (const q of quantities) {
    expect(look[q], `${q} at ${s}`).toBeGreaterThan(0);
  }
}

/** The normal-mode TV clauses of Property 5. */
function expectTvSignature(s: number): void {
  const look = tvLook(readingForSignal(s), false);
  if (s < T0) {
    expectAboveZero(look, ['snow', 'colourBleed'], s);
  } else {
    expectZero(look, ['snow', 'colourBleed'], s);
  }
  if (s >= T1) {
    expectZero(look, ['ghostStrength', 'ghostOffset', 'rollRate', 'staticShare', 'hissLevel'], s);
  } else {
    expectAboveZero(look, ['ghostStrength', 'ghostOffset', 'scanlines', 'colourWash'], s);
  }
  if (s >= T2) {
    expectZero(look, ['rollRate', 'hissLevel'], s);
  } else {
    expectAboveZero(look, ['rollRate', 'hissLevel'], s);
  }
  if (s >= 25) {
    expect(look.staticShare, `staticShare at ${s}`).toBe(0);
  }
  if (s <= 15) {
    expect(look.staticShare, `staticShare at ${s}`).toBeGreaterThanOrEqual(0.5);
  }
  if (s <= 5) {
    expect(look.staticShare, `staticShare at ${s}`).toBeGreaterThanOrEqual(0.8);
  }
  if (s > 0) {
    expect(look.staticShare, `staticShare at ${s}`).toBeLessThanOrEqual(0.95);
  }
  if (s >= T3) {
    expect(look.figureRate, `figureRate at ${s}`).toBe(0);
  }
  if (s <= 30) {
    expect(look.snow, `snow at ${s}`).toBeGreaterThanOrEqual(0.6);
  }
}

/** The normal-mode phone clauses of Property 5. */
function expectPhoneNormalSignature(s: number): void {
  const look = phoneLook(readingForSignal(s), false);
  if (s < T0) {
    expect(look.revealMs, `revealMs at ${s}`).toBeGreaterThan(0);
  }
  if (s >= T3) {
    expect(look.searchingShare, `searchingShare at ${s}`).toBe(0);
  } else {
    expect(look.searchingShare, `searchingShare at ${s}`).toBeGreaterThan(0);
  }
}

/** The clauses of Property 5 that hold in both modes. */
function expectBothModesSignature(s: number, calm: boolean): void {
  const at = `at ${s}, calm ${calm}`;
  const phone = phoneLook(readingForSignal(s), calm);
  const tv = tvLook(readingForSignal(s), calm);
  const stage = stageForSignal(s);
  if (s >= T1) {
    expect(phone.pixelation, `pixelation ${at}`).toBe(0);
  } else {
    expect(phone.pixelation, `pixelation ${at}`).toBeGreaterThan(0);
  }
  if (s >= T2) {
    expect(phone.monochrome, `monochrome ${at}`).toBe(0);
  } else {
    expect(phone.monochrome, `monochrome ${at}`).toBeGreaterThan(0);
  }
  if (s <= 30) {
    expect(phone.monochrome, `monochrome ${at}`).toBeGreaterThanOrEqual(0.8);
  }
  expect(phone.bars, `bars ${at}`).toBe(5 - stage);
  expect(tv.testCard, `testCard ${at}`).toBe(stage === 5);
  expect(phone.noService, `noService ${at}`).toBe(stage === 5);
}

/** The least change, as a fraction of maximum, that makes adjacent Stage_Midpoints distinct. */
const DISTINCT_STEP = 0.15;

/** Each Stage_Midpoint paired with the next one down: 90 and 70, …, 10 and 0. */
const ADJACENT_MIDPOINTS: readonly (readonly [number, number])[] = STAGE_MIDPOINTS.flatMap(
  (upper, i) => {
    const lower = STAGE_MIDPOINTS[i + 1];
    return lower === undefined ? [] : [[upper, lower] as const];
  },
);

describe("Property 5: each stage's signature appears where the brief puts it", () => {
  // Feature: reception-effects, Property 5: Each stage's signature appears where the brief puts it
  // Validates: Requirements 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4
  it('the normal TV and phone signatures start and stop at their stage bounds', () => {
    fc.assert(
      fc.property(signatureSignalArb, (s) => {
        expectTvSignature(s);
        expectPhoneNormalSignature(s);
        const snow30 = tvLook(readingForSignal(30), false).snow;
        const snow50 = tvLook(readingForSignal(50), false).snow;
        expect(snow30).toBeGreaterThanOrEqual(2.5 * snow50);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 5: Each stage's signature appears where the brief puts it
  // Validates: Requirements 2.5, 2.6, 4.1, 4.2, 4.3, 4.4
  it('pixelation, monochrome, bars, testCard and noService follow the stage in both modes', () => {
    fc.assert(
      fc.property(signatureSignalArb, fc.boolean(), (s, calm) => {
        expectBothModesSignature(s, calm);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 5: Each stage's signature appears where the brief puts it
  // Validates: Requirements 2.5, 2.6
  it('adjacent Stage_Midpoints differ by at least 0.15 of maximum or in a discrete quantity', () => {
    fc.assert(
      fc.property(fc.constantFrom(...ADJACENT_MIDPOINTS), fc.boolean(), ([upper, lower], calm) => {
        const pair = `${upper} and ${lower}, calm ${calm}`;
        const tvA = tvLook(readingForSignal(upper), calm);
        const tvB = tvLook(readingForSignal(lower), calm);
        const tvChange = Math.max(
          ...TV_QUANTITIES.map((q) => Math.abs(tvA[q] / TV_MAX[q] - tvB[q] / TV_MAX[q])),
        );
        const tvDistinct =
          tvChange >= DISTINCT_STEP - CONTINUITY_SLACK || tvA.testCard !== tvB.testCard;
        expect(tvDistinct, `TV ${pair}: largest change ${tvChange}`).toBe(true);

        const phoneA = phoneLook(readingForSignal(upper), calm);
        const phoneB = phoneLook(readingForSignal(lower), calm);
        const phoneChange = Math.max(
          ...PHONE_QUANTITIES.map((q) =>
            Math.abs(phoneA[q] / PHONE_MAX[q] - phoneB[q] / PHONE_MAX[q]),
          ),
        );
        const phoneDistinct =
          phoneChange >= DISTINCT_STEP - CONTINUITY_SLACK ||
          phoneA.bars !== phoneB.bars ||
          phoneA.noService !== phoneB.noService;
        expect(phoneDistinct, `phone ${pair}: largest change ${phoneChange}`).toBe(true);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** The phone Animated_Quantities, which are 0 in Calm_Mode. */
const PHONE_ANIMATED_QUANTITIES = ['revealMs', 'postDelayMs', 'searchingShare'] as const;

/** The continuous TV Static_Quantities; `testCard` is the discrete one. */
const TV_STATIC_QUANTITIES: readonly TvQuantity[] = [
  'colourBleed',
  'scanlines',
  'colourWash',
  'vignette',
  'blur',
  'desaturation',
  'dimming',
  'grain',
];

/** The continuous phone Static_Quantities; `bars` and `noService` are the discrete ones. */
const PHONE_STATIC_QUANTITIES: readonly PhoneCurveQuantity[] = [
  'pixelation',
  'monochrome',
  'blur',
  'desaturation',
  'dimming',
  'grain',
];

/** The calm TV quantities that keep stages 1 to 4 visibly degraded. */
const TV_CALM_TREATMENTS: readonly TvQuantity[] = ['blur', 'desaturation', 'dimming', 'grain'];

/** Free pairs, threshold-straddling pairs and Stage_Midpoint pairs, always in different stages. */
const differentStagePairArb: fc.Arbitrary<AnyPair> = fc
  .oneof(
    fc.record({ a: signalArb, b: signalArb }),
    straddlePairArb,
    fc.record({
      a: fc.constantFrom(...STAGE_MIDPOINTS),
      b: fc.constantFrom(...STAGE_MIDPOINTS),
    }),
  )
  // Two adjacent doubles either side of a bound can round to bitwise-identical calm looks.
  .filter(({ a, b }) => stageForSignal(a) !== stageForSignal(b) && Math.abs(a - b) >= 1e-9);

/** A signal in stages 1 to 4: above 0 and below 80. */
const failingStageSignalArb: fc.Arbitrary<number> = signalArb.filter((s) => {
  const stage = stageForSignal(s);
  return stage >= 1 && stage <= 4;
});

function tvStaticsDiffer(a: TvLook, b: TvLook): boolean {
  return a.testCard !== b.testCard || TV_STATIC_QUANTITIES.some((q) => a[q] !== b[q]);
}

function phoneStaticsDiffer(a: PhoneLook, b: PhoneLook): boolean {
  return (
    a.bars !== b.bars ||
    a.noService !== b.noService ||
    PHONE_STATIC_QUANTITIES.some((q) => a[q] !== b[q])
  );
}

describe('Property 6: calm mode is still and stays legible', () => {
  // Feature: reception-effects, Property 6: Calm mode is still and stays legible
  // Validates: Requirements 5.3, 5.5, 5.6, 5.8
  it('every TV and phone Animated_Quantity is 0 in calm mode, so the figure is off', () => {
    fc.assert(
      fc.property(anyReadingArb, (reading) => {
        const at = `at ${reading.signal}`;
        const tv = tvLook(reading, true);
        for (const q of TV_ANIMATED_QUANTITIES) {
          expect(tv[q], `${q} ${at}`).toBe(0);
        }
        expect(tv.figureRate, `figureRate ${at}`).toBe(0);
        const phone = phoneLook(reading, true);
        for (const q of PHONE_ANIMATED_QUANTITIES) {
          expect(phone[q], `${q} ${at}`).toBe(0);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 6: Calm mode is still and stays legible
  // Validates: Requirements 5.3, 5.5, 5.6, 5.8
  it('calm looks for signals in different stages differ in at least one Static_Quantity', () => {
    fc.assert(
      fc.property(differentStagePairArb, ({ a, b }) => {
        const pair = `${a} (stage ${stageForSignal(a)}) and ${b} (stage ${stageForSignal(b)})`;
        const tvA = tvLook(readingForSignal(a), true);
        const tvB = tvLook(readingForSignal(b), true);
        expect(tvStaticsDiffer(tvA, tvB), `TV ${pair}`).toBe(true);
        const phoneA = phoneLook(readingForSignal(a), true);
        const phoneB = phoneLook(readingForSignal(b), true);
        expect(phoneStaticsDiffer(phoneA, phoneB), `phone ${pair}`).toBe(true);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 6: Calm mode is still and stays legible
  // Validates: Requirements 5.3, 5.5, 5.6, 5.8
  it('in stages 1 to 4 a calm TV blur, desaturation, dimming or grain is above 0', () => {
    fc.assert(
      fc.property(failingStageSignalArb, (s) => {
        const tv = tvLook(readingForSignal(s), true);
        const values = TV_CALM_TREATMENTS.map((q) => `${q} ${tv[q]}`).join(', ');
        expect(TV_CALM_TREATMENTS.some((q) => tv[q] > 0), `at ${s}: ${values}`).toBe(true);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
