import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { SectionHeader } from './section-header';

@Component({
  imports: [SectionHeader],
  template: `
    <pulpe-section-header icon="savings" title="Épargne du mois">
      <p data-testid="subtitle">2 sur 3</p>
      <button ngProjectAs="[action]" data-testid="action">Voir</button>
    </pulpe-section-header>
  `,
})
class HostComponent {}

describe('SectionHeader', () => {
  it('shows the icon, the title, the subtitle and the action', () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('mat-icon')?.textContent).toBe('savings');
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Épargne du mois');
    expect(el.querySelector('[data-testid="subtitle"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="action"]')).not.toBeNull();
  });
});
