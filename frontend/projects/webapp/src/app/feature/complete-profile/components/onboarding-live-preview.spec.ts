import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompleteProfileStore } from '../complete-profile-store';
import { OnboardingLivePreview } from './onboarding-live-preview';

describe('OnboardingLivePreview', () => {
  let fixture: ComponentFixture<OnboardingLivePreview>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OnboardingLivePreview],
      providers: [
        {
          provide: CompleteProfileStore,
          useValue: {
            firstName: signal('Maxime'),
            monthlyIncome: signal(5000),
            payDayOfMonth: signal(3),
            currency: signal('CHF'),
            isStep1Valid: signal(true),
          },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  function createComponent(prefersReducedMotion = false): void {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: prefersReducedMotion,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );

    fixture = TestBed.createComponent(OnboardingLivePreview);
    fixture.componentRef.setInput('monthLabel', 'août');
    fixture.detectChanges();
  }

  it('exposes the preview as a named region', async () => {
    createComponent();
    await fixture.whenStable();

    const preview = fixture.nativeElement.querySelector(
      '.onboarding-live-preview',
    );
    expect(preview?.getAttribute('role')).toBe('region');
    expect(preview?.getAttribute('aria-label')).toBe('Aperçu');
    for (const shown of ['août', '🇨🇭', 'Maxime', '5’000', '3']) {
      expect(preview?.textContent).toContain(shown);
    }
  });

  it('disables component animations when reduced motion is preferred', async () => {
    createComponent(true);
    await fixture.whenStable();

    const component = fixture.componentInstance as unknown as {
      prefersReducedMotion: () => boolean;
    };
    expect(component.prefersReducedMotion()).toBe(true);
  });
});
