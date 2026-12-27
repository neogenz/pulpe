import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { OnboardingProgress } from './onboarding-progress';

function render(currentStep: number): HTMLElement {
  const fixture = TestBed.createComponent(OnboardingProgress);
  fixture.componentRef.setInput('currentStep', currentStep);
  fixture.detectChanges();

  return fixture.nativeElement.querySelector(
    '[data-testid="onboarding-journey"]',
  );
}

describe('OnboardingProgress', () => {
  it.each([
    [1, ['current', 'upcoming', 'upcoming'], 'Compte'],
    [2, ['completed', 'current', 'upcoming'], 'Sécurité'],
    [3, ['completed', 'completed', 'current'], 'Premier budget'],
  ])('says where step %i stands on the way', (step, states, label) => {
    const journey = render(step);

    expect(journey.getAttribute('aria-label')).toBe(
      `Création de ton espace : étape ${step} sur 3`,
    );
    expect(
      [...journey.querySelectorAll('li')].map((li) =>
        li.getAttribute('data-state'),
      ),
    ).toEqual(states);
    const current = journey.querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain(label);
  });

  it('shows the short budget label on mobile and the full one from sm up', () => {
    const labels = [
      ...render(1).querySelectorAll('.sm\\:hidden, .sm\\:inline'),
    ].map((span) => [span.textContent?.trim(), span.className]);

    expect(labels).toEqual([
      ['Budget', 'sm:hidden'],
      ['Premier budget', 'hidden sm:inline'],
    ]);
  });
});
