import { ANIMATION_MODULE_TYPE } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SavingsGoalSourceLine } from './savings-goal-source-line';

const LONG_NAME =
  'Objectif de rénovation complète de la cuisine et de la salle de bain';

describe('SavingsGoalSourceLine', () => {
  let fixture: ComponentFixture<SavingsGoalSourceLine>;

  const render = (): HTMLElement | null =>
    fixture.nativeElement.querySelector(
      '[data-testid="savings-goal-source-line"]',
    );

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SavingsGoalSourceLine],
      providers: [
        { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' },
      ],
    });

    fixture = TestBed.createComponent(SavingsGoalSourceLine);
  });

  it('names the goal an active link points to', () => {
    fixture.componentRef.setInput('goalId', 'goal-1');
    fixture.componentRef.setInput('goalName', 'Maison');
    fixture.detectChanges();

    const line = render()!;
    expect(line.textContent).toContain('Pris sur');
    expect(line.textContent).toContain('Maison');
    expect(line.querySelector('mat-icon')?.textContent?.trim()).toBe('savings');
  });

  it('keeps a deleted goal readable and neutral rather than erroneous', () => {
    fixture.componentRef.setInput('goalId', null);
    fixture.componentRef.setInput('goalName', 'Maison');
    fixture.detectChanges();

    const line = render()!;
    expect(line.textContent).toContain('Objectif supprimé');
    expect(line.textContent).toContain('Maison');
    expect(line.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'link_off',
    );
    expect(line.className).not.toContain('error');
  });

  // A generic <span> cannot be named by `aria-label` — ARIA in HTML forbids it,
  // so browsers drop it. Hiding the only text behind `aria-hidden` on top of
  // that left the line, and the link wrapping it in the edit form, with no
  // accessible name at all. The visible text IS the name; only the icon
  // ligature ("savings") has to stay out of it.
  it('exposes the origin as text rather than behind a label ARIA ignores', () => {
    fixture.componentRef.setInput('goalId', 'goal-1');
    fixture.componentRef.setInput('goalName', 'Maison');
    fixture.detectChanges();

    const line = render()!;
    expect(line.getAttribute('aria-label')).toBeNull();
    expect(
      line.querySelector('[aria-hidden="true"]')?.textContent,
    ).not.toContain('Maison');
    expect(line.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('ellipses a long name in a compact list but keeps it whole for assistive tech', () => {
    fixture.componentRef.setInput('goalId', 'goal-1');
    fixture.componentRef.setInput('goalName', LONG_NAME);
    fixture.detectChanges();

    const line = render()!;
    expect(line.classList).toContain('truncate');
    expect(line.textContent).toContain(LONG_NAME);
  });

  it('shows the whole name in the detail variant', () => {
    fixture.componentRef.setInput('goalId', 'goal-1');
    fixture.componentRef.setInput('goalName', LONG_NAME);
    fixture.componentRef.setInput('variant', 'detail');
    fixture.detectChanges();

    const line = render()!;
    expect(line.classList).not.toContain('truncate');
    expect(line.textContent).toContain(LONG_NAME);
  });

  it('renders nothing without a name', () => {
    fixture.componentRef.setInput('goalId', null);
    fixture.componentRef.setInput('goalName', null);
    fixture.detectChanges();

    expect(render()).toBeNull();
  });
});
