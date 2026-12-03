import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Box } from '../../../src/content/shared/layout';
import { pickLargestVisible, type Candidate } from '../../../src/content/shared/selectors';
import { PROPERTY_RUNS, anyBoxArb, boxArb } from '../arbitraries';

/** A candidate as plain data: its place in the list stands in for the element. */
interface Token extends Candidate {
  readonly id: number;
}

/** True when the box has finite fields and far edges and a positive width and height. */
function nonEmpty(box: Box): boolean {
  return (
    Number.isFinite(box.left) &&
    Number.isFinite(box.top) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width > 0 &&
    box.height > 0 &&
    Number.isFinite(box.left + box.width) &&
    Number.isFinite(box.top + box.height)
  );
}

/** True when the candidate may be picked: connected with a non-empty box. */
function eligible(candidate: Candidate): boolean {
  return candidate.connected && nonEmpty(candidate.box);
}

/** The box's area inside the viewport; 0 without overlap or with a broken viewport. */
function areaInside(box: Box, viewport: Box): number {
  if (!nonEmpty(box) || !nonEmpty(viewport)) return 0;
  const width =
    Math.min(box.left + box.width, viewport.left + viewport.width) -
    Math.max(box.left, viewport.left);
  const height =
    Math.min(box.top + box.height, viewport.top + viewport.height) -
    Math.max(box.top, viewport.top);
  if (width <= 0 || height <= 0) return 0;
  return width * height;
}

/** The index the property expects: the earliest eligible candidate with the largest area. */
function expectedIndex(candidates: readonly Candidate[], viewport: Box): number | null {
  const areas = candidates.map((c) => (eligible(c) ? areaInside(c.box, viewport) : null));
  let largest: number | null = null;
  for (const area of areas) {
    if (area !== null && (largest === null || area > largest)) largest = area;
  }
  if (largest === null) return null;
  return areas.indexOf(largest);
}

/**
 * Boxes whose far edge overflows to Infinity (not eligible) or lands exactly at 0 (eligible),
 * beyond what `anyBoxArb` gives.
 */
const extremeBoxArb: fc.Arbitrary<Box> = fc.record({
  left: fc.constantFrom(Number.MAX_VALUE, -Number.MAX_VALUE, 0),
  top: fc.constantFrom(Number.MAX_VALUE, -Number.MAX_VALUE, 0),
  width: fc.constantFrom(Number.MAX_VALUE, 100),
  height: fc.constantFrom(Number.MAX_VALUE, 100),
});

const candidateBoxArb: fc.Arbitrary<Box> = fc.oneof(
  { weight: 4, arbitrary: anyBoxArb },
  { weight: 1, arbitrary: extremeBoxArb },
);

/** Connected about three times in four. */
const connectedArb: fc.Arbitrary<boolean> = fc.oneof(
  { weight: 3, arbitrary: fc.constant(true) },
  { weight: 1, arbitrary: fc.constant(false) },
);

/** Candidate fields before ids are added. */
interface RawCandidate {
  readonly box: Box;
  readonly connected: boolean;
}

const rawCandidateArb: fc.Arbitrary<RawCandidate> = fc.record({
  box: candidateBoxArb,
  connected: connectedArb,
});

/** Candidates drawn from a small pool of boxes, so equal areas (ties) are common. */
const tiedCandidatesArb: fc.Arbitrary<readonly RawCandidate[]> = fc
  .array(candidateBoxArb, { minLength: 1, maxLength: 3 })
  .chain((pool) =>
    fc.array(fc.record({ box: fc.constantFrom(...pool), connected: connectedArb }), {
      maxLength: 8,
    }),
  );

/** Up to 8 candidates, either freely drawn or drawn from a pool of boxes. */
const rawListArb: fc.Arbitrary<readonly RawCandidate[]> = fc.oneof(
  fc.array(rawCandidateArb, { maxLength: 8 }),
  tiedCandidatesArb,
);

/** Up to 8 candidates as plain tokens, each a fresh object with its list index as id. */
const candidatesArb: fc.Arbitrary<readonly Token[]> = rawListArb.map((raw) =>
  raw.map((r, id) => ({ id, box: r.box, connected: r.connected })),
);

/** Ordinary viewports, any box (empty, negative, non-finite) and one typical window. */
const viewportArb: fc.Arbitrary<Box> = fc.oneof(
  boxArb,
  anyBoxArb,
  fc.constant<Box>({ left: 0, top: 0, width: 1280, height: 720 }),
);

describe('Property 21: The largest visible video wins', () => {
  // Feature: reception-effects, Property 21: The largest visible video wins (null exactly when
  // no candidate is connected with a non-empty box; otherwise a connected, non-empty candidate
  // whose area inside the viewport is at least every other's, the earliest on a tie)
  // Validates: Requirements 14.2, 14.3
  it('picks the earliest eligible candidate with the most area inside the viewport', () => {
    fc.assert(
      fc.property(candidatesArb, viewportArb, (candidates, viewport) => {
        const picked = pickLargestVisible(candidates, viewport);
        const expected = expectedIndex(candidates, viewport);

        if (!candidates.some(eligible)) {
          expect(picked).toBeNull();
          return;
        }
        expect(picked).not.toBeNull();
        if (picked === null || expected === null) return;

        // It is one of the given objects, connected and non-empty.
        expect(candidates.includes(picked)).toBe(true);
        expect(eligible(picked)).toBe(true);

        // Its area is at least that of every other eligible candidate.
        const pickedArea = areaInside(picked.box, viewport);
        for (const other of candidates) {
          if (eligible(other)) {
            expect(pickedArea).toBeGreaterThanOrEqual(areaInside(other.box, viewport));
          }
        }

        // No earlier eligible candidate has the same area.
        for (const earlier of candidates.slice(0, picked.id)) {
          if (eligible(earlier)) {
            expect(areaInside(earlier.box, viewport)).toBeLessThan(pickedArea);
          }
        }

        expect(picked).toBe(candidates[expected]);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
