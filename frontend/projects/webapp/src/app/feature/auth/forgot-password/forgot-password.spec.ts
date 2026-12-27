import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { provideRouter } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { AuthSessionService } from '@core/auth';
import { Logger } from '@core/logging/logger';

import ForgotPassword from './forgot-password';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  let mockAuthSession: {
    resetPasswordForEmail: ReturnType<typeof vi.fn>;
  };
  let mockLogger: {
    error: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAuthSession = {
      resetPasswordForEmail: vi.fn(),
    };

    mockLogger = {
      error: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [
        provideRouter([]),
        { provide: AuthSessionService, useValue: mockAuthSession },
        { provide: Logger, useValue: mockLogger },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
  });

  function fillValidForm(): void {
    component['form']().value.set({
      email: 'test@example.com',
    });
  }

  describe('Form Validation', () => {
    it.each([
      ['', ['required']],
      ['invalid-email', ['email']],
      ['valid@email.com', []],
    ])('should check the address "%s"', (address, errors) => {
      component['form'].email().value.set(address);

      expect(
        component['form']
          .email()
          .errors()
          .map((error) => error.kind),
      ).toEqual(errors);
    });

    it('should say that the address is not valid', async () => {
      component['form'].email().value.set('invalid-email');
      component['form'].email().markAsTouched();
      await fixture.whenStable();

      expect(
        fixture.nativeElement.querySelector('mat-error')?.textContent.trim(),
      ).toBe('Cette adresse email ne semble pas valide');
    });
  });

  describe('clearError', () => {
    it('should reset errorMessage to empty string', () => {
      component['errorMessage'].set('Some error');
      component['clearError']();
      expect(component['errorMessage']()).toBe('');
    });
  });

  describe('onSubmit - Invalid Form', () => {
    it('should not submit when form is invalid', async () => {
      await submit(component['form']);
      expect(mockAuthSession.resetPasswordForEmail).not.toHaveBeenCalled();
    });

    it('should mark form as touched when invalid', async () => {
      await submit(component['form']);

      expect(component['emailErrors']().required).toBe(true);
    });
  });

  describe('onSubmit - Valid Form', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should set isSubmitting to true when called', async () => {
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: true,
      });

      const promise = submit(component['form']);
      expect(component['form']().submitting()).toBe(true);

      await promise;
    });

    it('should clear error message before submitting', async () => {
      component['errorMessage'].set('Previous error');
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: true,
      });

      await submit(component['form']);

      expect(component['errorMessage']()).toBe('');
    });

    it('should call resetPasswordForEmail with email', async () => {
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: true,
      });

      await submit(component['form']);

      expect(mockAuthSession.resetPasswordForEmail).toHaveBeenCalledWith(
        'test@example.com',
      );
    });

    it('should set isSuccess to true on successful submission', async () => {
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: true,
      });

      await submit(component['form']);

      expect(component['isSuccess']()).toBe(true);
    });

    it('should reset isSubmitting after onSubmit completes (finally block)', async () => {
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: true,
      });

      await submit(component['form']);

      expect(component['form']().submitting()).toBe(false);
    });
  });

  describe('onSubmit - API Failure', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should set error message from API response', async () => {
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: false,
        error: 'Email not found',
      });

      await submit(component['form']);

      expect(component['errorMessage']()).toBe('Email not found');
    });

    it('should set default error message when no error in response', async () => {
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: false,
      });

      await submit(component['form']);

      expect(component['errorMessage']()).toBe(
        "L'envoi a échoué — réessaie dans quelques instants",
      );
    });

    it('should reset isSubmitting on failure', async () => {
      mockAuthSession.resetPasswordForEmail.mockResolvedValue({
        success: false,
      });

      await submit(component['form']);

      expect(component['form']().submitting()).toBe(false);
    });
  });

  describe('onSubmit - Exception', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should set generic error message on exception', async () => {
      mockAuthSession.resetPasswordForEmail.mockRejectedValue(
        new Error('Network error'),
      );

      await submit(component['form']);

      expect(component['errorMessage']()).toBe(
        "Quelque chose n'a pas fonctionné — réessaie",
      );
    });

    it('should log error on exception', async () => {
      const error = new Error('Network error');
      mockAuthSession.resetPasswordForEmail.mockRejectedValue(error);

      await submit(component['form']);

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Error sending reset email:',
        error,
      );
    });

    it('should reset isSubmitting on exception', async () => {
      mockAuthSession.resetPasswordForEmail.mockRejectedValue(
        new Error('Network error'),
      );

      await submit(component['form']);

      expect(component['form']().submitting()).toBe(false);
    });
  });
});
