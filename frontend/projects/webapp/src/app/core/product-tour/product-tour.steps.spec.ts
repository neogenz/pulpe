import type { TranslocoService } from '@jsverse/transloco';
import { describe, expect, it } from 'vitest';
import fr from '../../../../public/i18n/fr.json'; // eslint-disable-line boundaries/no-unknown -- JSON asset, not a layer import
import { createProductTourSteps } from './product-tour.steps';

describe('createProductTourSteps', () => {
  // The step keys are built at runtime, so catalog-parity.spec.ts can see
  // neither a step without text nor a text without step.
  it('uses every tour text of the catalog and no other', () => {
    const asked = new Set<string>();
    createProductTourSteps({
      translate: (key: string) => asked.add(key) && key,
    } as unknown as TranslocoService);

    const written = Object.entries(fr.productTour)
      .filter(([tour]) => tour !== 'controls')
      .flatMap(([tour, steps]) =>
        Object.entries(steps).flatMap(([name, texts]) =>
          Object.keys(texts).map(
            (text) => `productTour.${tour}.${name}.${text}`,
          ),
        ),
      );

    expect([...asked].sort()).toEqual(written.sort());
  });
});
