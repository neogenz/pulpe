import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { ErrorAlert } from './error-alert';

it('takes no room without a message, and announces the one it gets', async () => {
  const fixture = TestBed.createComponent(ErrorAlert);
  const host: HTMLElement = fixture.nativeElement;
  await fixture.whenStable();
  expect(host.classList).toContain('hidden');

  fixture.componentRef.setInput('message', 'Email déjà utilisé');
  await fixture.whenStable();
  expect(host.classList).not.toContain('hidden');
  expect(host.querySelector('[role="alert"] span')?.textContent).toBe(
    'Email déjà utilisé',
  );
});
