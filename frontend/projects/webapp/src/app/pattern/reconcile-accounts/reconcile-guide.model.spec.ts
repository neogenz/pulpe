import { describe, expect, it } from 'vitest';
import {
  GUIDE_SAMPLE,
  GUIDE_SCENES,
  guideAction,
  guideFigures,
} from './reconcile-guide.model';

describe('reconcile guide model', () => {
  it('should pin the validated sample and chain 1000, 900, 800 without contradiction', () => {
    expect(GUIDE_SAMPLE).toEqual({
      start: 1000,
      essence: 100,
      restaurant: 100,
    });
    expect(guideFigures(GUIDE_SAMPLE)).toEqual({
      afterEssence: 900,
      afterRestaurant: 800,
    });
  });

  it('should follow the inputs, so a changed sample breaks the story', () => {
    expect(guideFigures({ start: 500, essence: 50, restaurant: 20 })).toEqual({
      afterEssence: 450,
      afterRestaurant: 430,
    });
  });

  it('should offer « Suivant » until the last scene, then « Comparer maintenant »', () => {
    expect(GUIDE_SCENES).toEqual(['same', 'gap', 'card']);
    expect(guideAction(0)).toBe('next');
    expect(guideAction(1)).toBe('next');
    expect(guideAction(2)).toBe('start');
  });
});
