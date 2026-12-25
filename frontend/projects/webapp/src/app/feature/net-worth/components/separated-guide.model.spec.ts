import { describe, expect, it } from 'vitest';
import {
  SEPARATED_GUIDE_SAMPLE,
  separatedGuideFigures,
} from './separated-guide.model';

describe('separated guide model', () => {
  it('should derive the arrival figures from the four sample figures', () => {
    expect(SEPARATED_GUIDE_SAMPLE).toEqual({
      available: 4000,
      account: 3000,
      rent: 2000,
      share: 1000,
    });
    expect(separatedGuideFigures(SEPARATED_GUIDE_SAMPLE)).toEqual({
      accountAfterRent: 1000,
      availableAfterShare: 3000,
      accountAfterShare: 2000,
    });
  });

  it('should follow the inputs, so a changed sample breaks the story', () => {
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
});
