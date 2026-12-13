import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import { Logger } from '@core/logging/logger';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import CreateTemplatePage from './create-template-page';

describe('CreateTemplatePage', () => {
  const navigate = vi.fn().mockResolvedValue(true);
  const addTemplate = vi.fn();

  beforeEach(() => {
    navigate.mockClear();
    addTemplate.mockReset();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslocoForTest(),
        { provide: Router, useValue: { navigate } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        { provide: Logger, useValue: { error: vi.fn() } },
        {
          provide: BudgetTemplatesStore,
          useValue: {
            templateCount: signal(0),
            budgetTemplates: { value: signal([]) },
            defaultBudgetTemplate: signal(null),
            addTemplate,
          },
        },
      ],
    });
    TestBed.overrideComponent(CreateTemplatePage, {
      set: { imports: [], template: '' },
    });
  });

  it('should navigate to the templates list when going back from the root route', () => {
    TestBed.createComponent(
      CreateTemplatePage,
    ).componentInstance.navigateBack();

    expect(navigate).toHaveBeenCalledWith(['/', 'budget-templates']);
  });

  it('should open the created template details when creation succeeds from the root route', async () => {
    addTemplate.mockResolvedValue({
      template: { id: 'tpl-1' },
      lines: [],
    });

    await TestBed.createComponent(
      CreateTemplatePage,
    ).componentInstance.onAddTemplate({} as never);

    expect(navigate).toHaveBeenCalledWith(
      ['/', 'budget-templates', 'details', 'tpl-1'],
      expect.anything(),
    );
  });
});
