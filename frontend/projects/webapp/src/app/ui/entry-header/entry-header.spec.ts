import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { EntryHeader } from './entry-header';

describe('EntryHeader', () => {
  function render(inputs: Record<string, string>) {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(EntryHeader);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the title as the h1 with its test id, and the optional icon and subtitle', () => {
    const el = render({
      title: 'Bon retour',
      subtitle: 'Connecte-toi',
      icon: 'lock',
      titleTestId: 'the-title',
    });

    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Bon retour');
    expect(el.querySelector('[data-testid="the-title"]')).not.toBeNull();
    expect(el.querySelector('p')?.textContent?.trim()).toBe('Connecte-toi');
    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe('lock');
  });

  it('omits the icon and the subtitle when they are not given', () => {
    const el = render({ title: 'Bon retour' });

    expect(el.querySelector('mat-icon')).toBeNull();
    expect(el.querySelector('p')).toBeNull();
  });
});
