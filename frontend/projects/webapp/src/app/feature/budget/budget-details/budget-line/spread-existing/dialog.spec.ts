import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { UserSettingsStore } from '@core/user-settings';
import { describe, expect, it, vi } from 'vitest';
import { SpreadExistingDialog } from './dialog';

async function setup() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: MAT_DIALOG_DATA,
        useValue: { source: 'forecast', total: 1200, month: 11, year: 2026 },
      },
      {
        provide: UserSettingsStore,
        useValue: { locale: () => 'fr', currency: () => 'CHF' },
      },
    ],
  });
  const fixture = TestBed.createComponent(SpreadExistingDialog);
  await fixture.whenStable();
  const click = async (testId: string) => {
    (
      fixture.nativeElement.querySelector(
        `[data-testid="${testId}"]`,
      ) as HTMLElement
    ).click();
    await fixture.whenStable();
  };
  return { fixture, close, click };
}

describe('SpreadExistingDialog', () => {
  it('always keeps the month of the source in the spread', async () => {
    const { close, click } = await setup();

    await click('spread-existing-month-2026-11');
    await click('spread-existing-month-2026-12');
    await click('spread-existing-submit');

    expect(close).toHaveBeenCalledExactlyOnceWith({
      periods: [
        { year: 2026, month: 11 },
        { year: 2027, month: 1 },
        { year: 2027, month: 2 },
        { year: 2027, month: 3 },
        { year: 2027, month: 4 },
      ],
    });
  });

  it('asks for two months at least', async () => {
    const { fixture, close, click } = await setup();
    for (const key of ['2026-12', '2027-1', '2027-2', '2027-3', '2027-4'])
      await click(`spread-existing-month-${key}`);

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="spread-existing-error"]',
      ),
    ).not.toBeNull();
    await click('spread-existing-submit');
    expect(close).not.toHaveBeenCalled();
  });
});
