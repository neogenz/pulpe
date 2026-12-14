import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { AppCurrencyPipe } from './app-currency.pipe';

describe('AppCurrencyPipe', () => {
  let pipe: AppCurrencyPipe;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), AppCurrencyPipe],
    });

    pipe = TestBed.inject(AppCurrencyPipe);
  });

  it('should create', () => {
    expect(pipe).toBeTruthy();
  });

  describe('CHF formatting', () => {
    it('should format with CHF symbol and de-CH number locale', () => {
      const result = pipe.transform(1234.56, 'CHF');
      expect(result).toContain('CHF');
      expect(result).toContain('1');
      expect(result).toContain('234.56');
    });

    it('should use the apostrophe group separator (U+2019)', () => {
      const result = pipe.transform(1234.56, 'CHF');
      expect(result).toContain('1’234');
      expect(result).not.toContain('1 234');
    });

    it('should use the apostrophe group separator on a whole amount', () => {
      expect(pipe.transform(1234, 'CHF')).toBe('1’234 CHF');
    });

    it('should drop the cents of a whole amount by default', () => {
      expect(pipe.transform(100, 'CHF')).toBe('100 CHF');
    });

    it('should keep real cents by default', () => {
      expect(pipe.transform(12.5, 'CHF')).toBe('12.50 CHF');
    });

    it('should always use dot decimal for CHF (Swiss banking standard)', () => {
      const result = pipe.transform(1234.56, 'CHF');
      expect(result).toContain('234.56');
      expect(result).not.toContain(',');
    });
  });

  describe('EUR formatting', () => {
    it('should format with EUR symbol and fr-FR locale', () => {
      const result = pipe.transform(1234.56, 'EUR');
      expect(result).toContain('€');
      expect(result).toContain('1');
      expect(result).toContain('234,56');
    });
  });

  describe('adaptive cents', () => {
    it('should show 0 or 2 decimals, never one', () => {
      expect(pipe.transform(1960, 'CHF')).toBe('1’960 CHF');
      expect(pipe.transform(1960.5, 'CHF')).toBe('1’960.50 CHF');
      expect(pipe.transform(112.22999999999999, 'CHF')).toBe('112.23 CHF');
    });
  });

  describe('edge cases', () => {
    it('should return null for null input', () => {
      expect(pipe.transform(null, 'CHF')).toBeNull();
    });

    it('should return null for undefined input', () => {
      expect(pipe.transform(undefined, 'CHF')).toBeNull();
    });

    it('should handle zero', () => {
      expect(pipe.transform(0, 'CHF')).toBe('0 CHF');
    });

    it('should handle string numbers', () => {
      const result = pipe.transform('42.5', 'CHF');
      expect(result).toContain('42.50');
    });
  });

  describe('currency argument determines formatting', () => {
    it('should use CHF formatting when CHF is passed', () => {
      const result = pipe.transform(100, 'CHF');
      expect(result).toContain('CHF');
    });

    it('should use EUR formatting when EUR is passed', () => {
      const result = pipe.transform(100, 'EUR');
      expect(result).toContain('€');
    });
  });
});
