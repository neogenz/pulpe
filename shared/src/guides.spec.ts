import { describe, expect, it } from 'vitest';
import {
  INTRO_SAMPLE,
  introTotals,
  RECONCILE_GUIDE_SAMPLE,
  reconcileGuideFigures,
  SEPARATED_GUIDE_SAMPLE,
  separatedGuideFigures,
} from './guides.js';

describe('guide samples', () => {
  it('tells the « Mon patrimoine » story, the money moved between two accounts kept whole', () => {
    expect(INTRO_SAMPLE.assets.map((line) => line.value)).toEqual([
      4000, 1000, 5000,
    ]);
    expect(introTotals(INTRO_SAMPLE)).toEqual({
      gross: 10_000,
      net: 7000,
      checking: 4000,
      checkingAfter: 3000,
      savings: 1000,
      savingsAfter: 2000,
    });
  });

  it('derives the « Séparé du budget » figures from the sample', () => {
    expect(separatedGuideFigures(SEPARATED_GUIDE_SAMPLE)).toEqual({
      accountAfterRent: 1000,
      availableAfterShare: 3000,
      accountAfterShare: 2000,
    });
    expect(
      separatedGuideFigures({
        available: 100,
        account: 50,
        rent: 20,
        share: 10,
      }),
    ).toEqual({
      accountAfterRent: 30,
      availableAfterShare: 90,
      accountAfterShare: 40,
    });
  });

  it('chains 1000, 900, 800 in « Comparer avec mes comptes »', () => {
    expect(reconcileGuideFigures(RECONCILE_GUIDE_SAMPLE)).toEqual({
      afterEssence: 900,
      afterRestaurant: 800,
    });
    expect(
      reconcileGuideFigures({ start: 500, essence: 50, restaurant: 20 }),
    ).toEqual({ afterEssence: 450, afterRestaurant: 430 });
  });
});
