import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  SeparatedTemplateLines,
  TemplateLine,
  TransactionKind,
} from 'pulpe-shared';
import { createMockTemplateLine } from '@app/testing/mock-factories';
import { TemplateLinesGrid } from './template-lines-grid';

const makeLine = (
  id: string,
  kind: TransactionKind,
  name: string,
  amount: number,
): TemplateLine => createMockTemplateLine({ id, kind, name, amount });

describe('TemplateLinesGrid', () => {
  let fixture: ComponentFixture<TemplateLinesGrid>;
  let component: TemplateLinesGrid;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TemplateLinesGrid],
    }).compileComponents();

    fixture = TestBed.createComponent(TemplateLinesGrid);
    component = fixture.componentInstance;
  });

  it('renders a section titled by the account for separated lines', () => {
    fixture.componentRef.setInput('lines', []);
    fixture.componentRef.setInput('separatedAccounts', [
      {
        accountId: 'chantier',
        accountName: 'Chantier Dupont',
        lines: [makeLine('l1', 'expense', 'Assurance chantier', 200)],
      },
    ] satisfies SeparatedTemplateLines[]);
    fixture.detectChanges();

    const section = fixture.nativeElement.querySelector(
      '[data-testid="template-lines-separated-chantier"]',
    );
    expect(section.textContent).toContain('Chantier Dupont');
    expect(section.textContent).toContain('Assurance chantier');
  });

  it('should ask for a first line from the empty state', () => {
    const added = vi.fn();
    component.add.subscribe(added);
    fixture.componentRef.setInput('lines', []);
    fixture.detectChanges();

    fixture.nativeElement
      .querySelector('[data-testid="template-empty-state-add"]')
      .click();

    expect(added).toHaveBeenCalledOnce();
  });

  it('should ask to edit or delete a line from its menu, and name its savings goal', () => {
    const line = createMockTemplateLine({
      id: 'line-42',
      kind: 'saving',
      savingsGoalId: 'goal-1',
    });
    const edited = vi.fn();
    const deleted = vi.fn();
    component.edit.subscribe(edited);
    component.delete.subscribe(deleted);
    fixture.componentRef.setInput('lines', [line]);
    fixture.componentRef.setInput(
      'savingsGoalNameById',
      new Map([['goal-1', 'Vacances']]),
    );
    fixture.detectChanges();
    const press = (testId: string) => {
      document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!.click();
      fixture.detectChanges();
    };

    press('template-line-menu-line-42');
    press('edit-template-line-line-42');
    press('template-line-menu-line-42');
    press('delete-template-line-line-42');

    expect(edited).toHaveBeenCalledExactlyOnceWith(line);
    expect(deleted).toHaveBeenCalledExactlyOnceWith('line-42');
    expect(fixture.nativeElement.textContent).toContain('Vacances');
  });

  describe('groupedLines', () => {
    it('should return empty array when lines is empty', () => {
      fixture.componentRef.setInput('lines', []);
      expect(component['groupedLines']()).toEqual([]);
    });

    it('should group lines by kind and filter empty groups', () => {
      const lines: TemplateLine[] = [
        makeLine('1', 'income', 'Salaire', 5000),
        makeLine('2', 'expense', 'Loyer', 1500),
        makeLine('3', 'expense', 'Courses', 400),
      ];
      fixture.componentRef.setInput('lines', lines);

      const groups = component['groupedLines']();

      expect(groups).toHaveLength(2);
      expect(groups.find((g) => g.kind === 'income')?.lines).toHaveLength(1);
      expect(groups.find((g) => g.kind === 'expense')?.lines).toHaveLength(2);
      expect(groups.find((g) => g.kind === 'saving')).toBeUndefined();
    });

    it('should produce 3 groups when every kind has lines', () => {
      const lines: TemplateLine[] = [
        makeLine('1', 'income', 'Salaire', 5000),
        makeLine('2', 'expense', 'Loyer', 1500),
        makeLine('3', 'saving', '3ème pilier', 500),
      ];
      fixture.componentRef.setInput('lines', lines);

      const groups = component['groupedLines']();

      expect(groups).toHaveLength(3);
      expect(groups.map((g) => g.kind)).toEqual([
        'income',
        'saving',
        'expense',
      ]);
    });

    it('should order groups as [income, saving, expense]', () => {
      const lines: TemplateLine[] = [
        makeLine('1', 'expense', 'Loyer', 1500),
        makeLine('2', 'saving', '3ème pilier', 500),
        makeLine('3', 'income', 'Salaire', 5000),
      ];
      fixture.componentRef.setInput('lines', lines);

      const groups = component['groupedLines']();

      expect(groups.map((g) => g.kind)).toEqual([
        'income',
        'saving',
        'expense',
      ]);
    });

    it('should use correct icon and labelKey per kind', () => {
      const lines: TemplateLine[] = [
        makeLine('1', 'income', 'Salaire', 5000),
        makeLine('2', 'expense', 'Loyer', 1500),
        makeLine('3', 'saving', '3ème pilier', 500),
      ];
      fixture.componentRef.setInput('lines', lines);

      const groups = component['groupedLines']();

      expect(groups.find((g) => g.kind === 'income')?.icon).toBe('trending_up');
      expect(groups.find((g) => g.kind === 'saving')?.icon).toBe('savings');
      expect(groups.find((g) => g.kind === 'expense')?.icon).toBe(
        'trending_down',
      );

      expect(groups.find((g) => g.kind === 'income')?.labelKey).toBe(
        'template.incomeGroupLabel',
      );
      expect(groups.find((g) => g.kind === 'saving')?.labelKey).toBe(
        'template.savingsGroupLabel',
      );
      expect(groups.find((g) => g.kind === 'expense')?.labelKey).toBe(
        'template.expensesGroupLabel',
      );
    });
  });
});
