import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { PulpeBreadcrumb } from './breadcrumb';

describe('PulpeBreadcrumb', () => {
  const render = (labels: string[]): HTMLElement => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PulpeBreadcrumb);
    fixture.componentRef.setInput(
      'items',
      labels.map((label) => ({ label, url: `/${label}` })),
    );
    fixture.detectChanges();
    return fixture.nativeElement;
  };

  it('links every item but the last, which is the current page', () => {
    const element = render(['budget', 'march']);

    expect(element.querySelectorAll('a')).toHaveLength(1);
    expect(
      element.querySelector('[aria-current="page"]')?.textContent,
    ).toContain('march');
  });

  it('renders nothing for a single item', () => {
    expect(render(['budget']).querySelector('nav')).toBeNull();
  });
});
