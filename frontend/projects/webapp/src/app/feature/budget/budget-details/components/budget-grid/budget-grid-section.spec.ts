import {
  ChangeDetectionStrategy,
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { describe, expect, it, vi } from 'vitest';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { BudgetGridSection } from './budget-grid-section';

@Component({
  imports: [BudgetGridSection],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pulpe-budget-grid-section
      title="Dépenses"
      foldKey="shared:expenses"
      icon="x"
      [itemCount]="1"
    />
    <pulpe-budget-grid-section
      title="Dépenses"
      foldKey="account-1:expenses"
      icon="x"
      [itemCount]="1"
    />
  `,
})
class HostComponent {}

describe('BudgetGridSection', () => {
  it('folds only the section whose fold key is collapsed, even with the same title', async () => {
    const setSectionExpanded = vi.fn();
    TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule],
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: BudgetDetailsStore,
          useValue: {
            collapsedSections: signal<ReadonlySet<string>>(
              new Set(['shared:expenses']),
            ),
            setSectionExpanded,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();

    const panels = fixture.nativeElement.querySelectorAll(
      'mat-expansion-panel',
    ) as NodeListOf<HTMLElement>;
    expect(panels[0].classList).not.toContain('mat-expanded');
    expect(panels[1].classList).toContain('mat-expanded');

    (
      panels[1].querySelector('mat-expansion-panel-header') as HTMLElement
    ).click();
    await fixture.whenStable();
    expect(setSectionExpanded).toHaveBeenCalledWith(
      'account-1:expenses',
      false,
    );
  });
});
