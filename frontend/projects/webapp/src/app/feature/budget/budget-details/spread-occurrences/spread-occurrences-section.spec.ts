import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { UserSettingsStore } from '@core/user-settings';
import { BudgetDetailsStore } from '../store/budget-details-store';
import { SpreadOccurrencesSection } from './spread-occurrences-section';

describe('SpreadOccurrencesSection', () => {
  const isSpreadOccurrencesLoading = signal(false);
  const spreadOccurrencesError = signal<unknown>(null);

  const shown = () => {
    const fixture = TestBed.createComponent(SpreadOccurrencesSection);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    return {
      spinner: !!element.querySelector('mat-spinner'),
      list: !!element.querySelector('pulpe-spread-occurrences-list'),
      refusal: element.querySelector('p')?.textContent?.trim(),
    };
  };

  beforeEach(() => {
    isSpreadOccurrencesLoading.set(false);
    spreadOccurrencesError.set(null);
    TestBed.configureTestingModule({
      providers: [
        ...provideTranslocoForTest(),
        { provide: UserSettingsStore, useValue: { currency: signal('CHF') } },
        {
          provide: BudgetDetailsStore,
          useValue: {
            isSpreadOccurrencesLoading,
            spreadOccurrencesError,
            spreadOccurrenceViewModels: signal([]),
            spreadTracker: signal(null),
            isViewingCurrentPeriod: signal(true),
          },
        },
      ],
    });
  });

  it('waits, then shows the list', () => {
    isSpreadOccurrencesLoading.set(true);
    expect(shown()).toEqual({ spinner: true, list: false, refusal: undefined });

    isSpreadOccurrencesLoading.set(false);
    expect(shown()).toMatchObject({ spinner: false, list: true });
  });

  it('says so when the months cannot be loaded', () => {
    spreadOccurrencesError.set(new Error('offline'));
    const { spinner, list, refusal } = shown();
    expect({ spinner, list }).toEqual({ spinner: false, list: false });
    expect(refusal).toBeTruthy();
  });
});
