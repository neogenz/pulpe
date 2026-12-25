import { LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UserSettingsStore } from '@core/user-settings';
import { beforeEach, describe, expect, it } from 'vitest';
import { injectSpreadMonths } from './spread-months';

describe('injectSpreadMonths', () => {
  let months: ReturnType<typeof injectSpreadMonths>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: LOCALE_ID, useValue: 'fr-CH' },
        {
          provide: UserSettingsStore,
          useValue: { locale: () => 'fr', currency: () => 'CHF' },
        },
      ],
    });
    months = TestBed.runInInjectionContext(() =>
      injectSpreadMonths({ year: 2026, month: 11 }),
    );
  });

  const selectedKeys = () =>
    months.selected().map(({ year, month }) => `${year}-${month}`);

  it('opens on six months and offers thirty-six', () => {
    expect(selectedKeys()).toEqual([
      '2026-11',
      '2026-12',
      '2027-1',
      '2027-2',
      '2027-3',
      '2027-4',
    ]);
    expect(months.options()).toHaveLength(36);
    expect(months.options()[0]).toEqual({
      key: '2026-11',
      label: 'novembre 2026',
    });
    expect(months.options().at(-1)?.key).toBe('2029-10');
  });

  it('keeps a removed month removed while the range moves around it', () => {
    months.toggle('2026-12');
    months.setEnd('2026-11');
    expect(selectedKeys()).toEqual(['2026-11']);

    months.setEnd('2027-1');
    expect(selectedKeys()).toEqual(['2026-11', '2027-1']);
    expect(months.chips()).toEqual([
      { key: '2026-11', label: 'nov. 26', isSelected: true },
      { key: '2026-12', label: 'déc. 26', isSelected: false },
      { key: '2027-1', label: 'janv. 27', isSelected: true },
    ]);

    months.toggle('2026-12');
    expect(selectedKeys()).toEqual(['2026-11', '2026-12', '2027-1']);
  });

  it('tells an end before the start from a range with every month removed', () => {
    months.setStart('2027-3');
    months.setEnd('2027-1');
    expect(months.span()).toBeLessThan(1);
    expect(months.selected()).toEqual([]);

    months.setEnd('2027-3');
    months.toggle('2027-3');
    expect(months.span()).toBe(1);
    expect(months.selected()).toEqual([]);
  });
});
