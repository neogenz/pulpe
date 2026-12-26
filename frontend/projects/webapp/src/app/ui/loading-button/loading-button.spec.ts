import { TestBed } from '@angular/core/testing';
import { describe, it, expect } from 'vitest';
import { LoadingButton } from './loading-button';

describe('LoadingButton', () => {
  function render(inputs: Record<string, unknown> = {}): HTMLButtonElement {
    const fixture = TestBed.createComponent(LoadingButton);
    fixture.componentRef.setInput('loadingText', 'loading...');
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button');
  }

  it('submits its form by default', () => {
    expect(render().type).toBe('submit');
  });

  it('submits the form it names when it sits outside it', () => {
    expect(render({ form: 'my-form' }).getAttribute('form')).toBe('my-form');
  });

  it('is closed and says what is going on while loading', () => {
    const button = render({ loading: true });

    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('loading...');
  });

  it('takes the full width, its 48px height being left to the host class', () => {
    expect(render().classList).toContain('w-full');
    expect(render().className).not.toMatch(/(^|\s)h-/);
    expect(render({ fullWidth: false }).classList).not.toContain('w-full');
  });
});
