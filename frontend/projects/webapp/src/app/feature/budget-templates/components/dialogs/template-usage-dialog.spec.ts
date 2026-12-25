import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  TemplateUsageDialog,
  type TemplateUsageDialogData,
} from './template-usage-dialog';

describe('TemplateUsageDialog', () => {
  it('names the budgets that use the template and opens the chosen one', async () => {
    const close = vi.fn();
    const navigate = vi.fn();
    const data: TemplateUsageDialogData = {
      templateName: 'Mois normal',
      budgets: [
        { id: 'budget-1', month: 4, year: 2026, description: 'Avec vacances' },
        { id: 'budget-2', month: 12, year: 2026, description: '' },
      ],
    };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    const fixture = TestBed.createComponent(TemplateUsageDialog);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.textContent).toContain('Mois normal');
    const cards = [...el.querySelectorAll<HTMLElement>('[role="button"]')];
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringMatching(/avril\s+2026[\s\S]*Avec vacances/),
      expect.stringMatching(/décembre\s+2026/),
    ]);

    cards[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(close).toHaveBeenCalledOnce();
    expect(navigate.mock.lastCall?.[0]).toContain('budget-2');
  });
});
