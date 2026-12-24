import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { BreadcrumbState } from './breadcrumb-state';

@Component({ template: '' })
class Page {}

describe('BreadcrumbState', () => {
  it('follows the active route, skips empty children and takes the dynamic label', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        provideRouter([
          {
            path: 'budget',
            data: { breadcrumb: 'Budgets', icon: 'wallet' },
            children: [
              { path: '', component: Page },
              {
                path: ':id',
                data: { breadcrumb: 'Détail' },
                children: [{ path: '', component: Page }],
              },
            ],
          },
        ]),
      ],
    });
    const state = TestBed.inject(BreadcrumbState);

    await TestBed.inject(Router).navigateByUrl('/budget/42');
    expect(state.breadcrumbs()).toEqual([
      { label: 'Budgets', icon: 'wallet', url: '/budget' },
      // Data is inherited from a componentless parent, icon included.
      { label: 'Détail', icon: 'wallet', url: '/budget/42' },
    ]);

    state.setDynamicBreadcrumb('Novembre 2026');
    expect(state.breadcrumbs().at(-1)?.label).toBe('Novembre 2026');
  });
});
