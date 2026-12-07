import { describe, expect, it } from 'vitest';
import {
  guideAction,
  SEPARATED_GUIDE_SAMPLE,
  SEPARATED_GUIDE_SCENES,
  separatedGuideFigures,
} from './separated-guide.model';

describe('separated guide model', () => {
  it('should derive the arrival figures from the four sample figures', () => {
    expect(SEPARATED_GUIDE_SAMPLE).toEqual({
      available: 3000,
      account: 4000,
      rent: 2400,
      share: 1500,
    });
    expect(separatedGuideFigures(SEPARATED_GUIDE_SAMPLE)).toEqual({
      accountAfterRent: 1600,
      availableAfterShare: 1500,
      accountAfterShare: 3100,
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

  it('should offer « Suivant » until the last scene, then « Compris »', () => {
    expect(SEPARATED_GUIDE_SCENES).toHaveLength(3);
    expect(guideAction(0)).toBe('next');
    expect(guideAction(1)).toBe('next');
    expect(guideAction(2)).toBe('done');
  });
});
