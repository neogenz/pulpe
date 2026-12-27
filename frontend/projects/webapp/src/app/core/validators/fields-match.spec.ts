import { signal } from '@angular/core';
import { form } from '@angular/forms/signals';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { fieldsMatch } from './fields-match';

describe('fieldsMatch', () => {
  it.each([
    ['1234', '4321', true],
    ['1234', '1234', false],
    ['1234', '', false],
    ['', '1234', false],
  ])('code %j, confirmation %j, refused: %s', (code, confirmation, refused) => {
    const codes = TestBed.runInInjectionContext(() =>
      form(signal({ code, confirmation }), (path) =>
        fieldsMatch(path.confirmation, path.code, 'mismatch'),
      ),
    );

    expect(codes.confirmation().getError('mismatch') !== undefined).toBe(
      refused,
    );
  });
});
