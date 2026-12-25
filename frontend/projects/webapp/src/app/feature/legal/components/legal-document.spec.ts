import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import PrivacyPolicyComponent from './privacy-policy';
import TermsOfServiceComponent from './terms-of-service';

// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import fr from '../../../../../public/i18n/fr.json';

const flat = (text: string) => text.replace(/\s+/g, ' ');

const textsOf = (tree: object): string[] =>
  Object.values(tree).flatMap((value) =>
    typeof value === 'string' ? [value] : textsOf(value),
  );

describe('LegalDocument', () => {
  // The sections name their texts by the end of the key, so the catalog check
  // cannot see a legal text that no section shows.
  it.each<[string, Type<unknown>, object]>([
    ['privacy policy', PrivacyPolicyComponent, fr.legal.privacy],
    ['terms of service', TermsOfServiceComponent, fr.legal.terms],
  ])('shows every text of the %s', async (_, page, catalog) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), ...provideTranslocoForTest()],
    });
    const fixture = TestBed.createComponent(page);
    await fixture.whenStable();
    const shown = flat(fixture.nativeElement.textContent);

    const texts = textsOf(catalog);
    expect(texts.length).toBeGreaterThan(30);
    expect(texts.filter((text) => !shown.includes(flat(text)))).toEqual([]);
  });
});
