import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Asset } from 'pulpe-shared';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  ReconcileSeparatedSheet,
  type SeparatedSheetData,
} from './reconcile-separated-sheet';

const CHANTIER = {
  id: 'chantier',
  name: 'Chantier Dupont',
  latestValue: 20_000,
} as Asset;
const COMMUN = {
  id: 'commun',
  name: 'Compte commun',
  latestValue: 3_000,
} as Asset;

function setup(chosenIds: string[] = []) {
  const close = vi.fn();
  const data: SeparatedSheetData = {
    accounts: [CHANTIER, COMMUN],
    chosenIds,
    currency: 'CHF',
  };
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ReconcileSeparatedSheet);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const q = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const options = () =>
    [
      ...host.querySelectorAll<HTMLElement>(
        '[data-testid="reconcile-separated-option"]',
      ),
    ].map((option) => option.querySelector('input')!);
  return { host, q, close, options, fixture };
}

describe('ReconcileSeparatedSheet', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('should say what to tick and list each account with its value', () => {
    const view = setup();

    expect(view.host.textContent).toContain('Comptes séparés');
    expect(view.host.textContent).toContain(
      "Choisis ceux dont l'argent est sur un compte que tu compares.",
    );
    expect(view.host.textContent).toContain('Chantier Dupont');
    expect(view.host.textContent).toContain('20’000.00');
    const input = view.options()[0];
    expect(input.getAttribute('aria-label')).toBeNull();
    const amount = view.host.querySelector(
      `#${input.getAttribute('aria-describedby')}`,
    );
    expect(amount?.classList).toContain('ph-no-capture');
    expect(amount?.textContent).toContain('20’000.00');
  });

  it('should tick and untick, closing with the ticked accounts', async () => {
    const view = setup();

    view.options()[0].click();
    view.options()[1].click();
    view.options()[1].click();
    view.fixture.detectChanges();
    await view.fixture.whenStable();
    view.q('reconcile-separated-ok-button')!.click();

    expect(view.close).toHaveBeenCalledWith(['chantier']);
  });

  it('should open with the accounts already chosen ticked', () => {
    const view = setup(['commun']);

    expect(view.options().map((option) => option.checked)).toEqual([
      false,
      true,
    ]);
  });
});
