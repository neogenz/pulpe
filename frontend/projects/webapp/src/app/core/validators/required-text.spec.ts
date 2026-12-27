import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';
import { requiredText } from './required-text';

describe('requiredText', () => {
  it('refuses an empty or blank text with the same single error', () => {
    const name = signal('');
    const field = TestBed.runInInjectionContext(() =>
      form(name, (path) => requiredText(path, { message: 'nameRequired' })),
    );
    const errors = () =>
      field()
        .errors()
        .map(({ kind, message }) => ({ kind, message }));

    expect(errors()).toEqual([{ kind: 'required', message: 'nameRequired' }]);
    name.set('   ');
    expect(errors()).toEqual([{ kind: 'required', message: 'nameRequired' }]);
    name.set(' Loyer ');
    expect(errors()).toEqual([]);
    expect(field().required()).toBe(true);
  });
});
