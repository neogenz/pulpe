import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { provideRouter } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { AuthSessionService } from '@core/auth';

import ForgotPassword from './forgot-password';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  let mockAuthSession: {
    resetPasswordForEmail: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAuthSession = {
      resetPasswordForEmail: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [
        provideRouter([]),
        { provide: AuthSessionService, useValue: mockAuthSession },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
  });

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

  it('should ask for the address instead of sending without one', async () => {
    await submit(component['form']);

    expect(mockAuthSession.resetPasswordForEmail).not.toHaveBeenCalled();
    expect(component['emailErrors']().required).toBe(true);
  });

  it('should send the link and say it', async () => {
    component['form'].email().value.set('test@example.com');
    component['errorMessage'].set('Previous error');
    mockAuthSession.resetPasswordForEmail.mockResolvedValue({ success: true });

    await submit(component['form']);

    expect(mockAuthSession.resetPasswordForEmail).toHaveBeenCalledWith(
      'test@example.com',
    );
    expect(component['isSuccess']()).toBe(true);
    expect(component['errorMessage']()).toBe('');
  });

  it('should say why the link was not sent', async () => {
    component['form'].email().value.set('test@example.com');
    mockAuthSession.resetPasswordForEmail.mockResolvedValue({
      success: false,
      error: 'Email not found',
    });

    await submit(component['form']);

    expect(component['errorMessage']()).toBe('Email not found');
    expect(component['isSuccess']()).toBe(false);
  });
});
