import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OnboardingLivePreview } from './onboarding-live-preview';

describe('OnboardingLivePreview', () => {
  let fixture: ComponentFixture<OnboardingLivePreview>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OnboardingLivePreview],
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
    fixture.componentRef.setInput('firstName', 'Maxime');
    fixture.componentRef.setInput('monthlyIncome', 5000);
    fixture.componentRef.setInput('payDayOfMonth', 3);
    fixture.componentRef.setInput('currencyCode', 'CHF');
    fixture.componentRef.setInput('currencyFlag', '🇨🇭');
    fixture.componentRef.setInput('monthLabel', 'août');
    fixture.componentRef.setInput('isReady', true);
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
