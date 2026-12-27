import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { MatDialogRef } from '@angular/material/dialog';
import { ChangePasswordDialog } from './change-password-dialog';
import { AuthSessionService } from '@core/auth';

describe('ChangePasswordDialog', () => {
  let component: ChangePasswordDialog;
  let mockDialogRef: { close: Mock };
  let mockAuthSession: {
    verifyPassword: Mock;
    updatePassword: Mock;
  };

  beforeEach(() => {
    mockDialogRef = { close: vi.fn() };
    mockAuthSession = {
      verifyPassword: vi.fn(),
      updatePassword: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        ChangePasswordDialog,
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: AuthSessionService, useValue: mockAuthSession },
      ],
    });

    component = TestBed.inject(ChangePasswordDialog);
  });

  it('should have invalid form when empty', () => {
    expect(component['passwordForm']().valid()).toBe(false);
  });

  it('should accept the current password and a single new password', () => {
    component['passwordForm']().value.set({
      currentPassword: 'currentPass123',
      newPassword: 'newPass123',
    });
    expect(component['passwordForm']().valid()).toBe(true);
  });

  it('should show error when current password verification fails', async () => {
    mockAuthSession.verifyPassword.mockResolvedValue({
      success: false,
      error: 'Mot de passe actuel incorrect',
    });

    component['passwordForm']().value.set({
      currentPassword: 'wrongPassword',
      newPassword: 'newPass123',
    });

    // Access protected method via bracket notation for testing
    await submit(component['passwordForm']);

    expect(component['errorMessage']()).toBe('Mot de passe actuel incorrect');
    expect(mockDialogRef.close).not.toHaveBeenCalled();
  });

  it('should show error when password update fails', async () => {
    mockAuthSession.verifyPassword.mockResolvedValue({ success: true });
    mockAuthSession.updatePassword.mockResolvedValue({
      success: false,
      error: 'Échec de la mise à jour',
    });

    component['passwordForm']().value.set({
      currentPassword: 'currentPass123',
      newPassword: 'newPass123',
    });

    await submit(component['passwordForm']);

    expect(component['errorMessage']()).toBe('Échec de la mise à jour');
    expect(mockDialogRef.close).not.toHaveBeenCalled();
  });

  it('should close dialog on successful password change', async () => {
    mockAuthSession.verifyPassword.mockResolvedValue({ success: true });
    mockAuthSession.updatePassword.mockResolvedValue({ success: true });

    component['passwordForm']().value.set({
      currentPassword: 'currentPass123',
      newPassword: 'newPass123',
    });

    await submit(component['passwordForm']);

    expect(mockAuthSession.verifyPassword).toHaveBeenCalledWith(
      'currentPass123',
    );
    expect(mockAuthSession.updatePassword).toHaveBeenCalledWith('newPass123');
    // Password change is purely Supabase auth - no encryption APIs should be called
    expect(mockDialogRef.close).toHaveBeenCalledWith(true);
  });

  it('should send once when confirmed twice', async () => {
    mockAuthSession.verifyPassword.mockResolvedValue({
      success: false,
      error: 'Mot de passe actuel incorrect',
    });
    component['passwordForm']().value.set({
      currentPassword: 'currentPass123',
      newPassword: 'newPass123',
    });

    await Promise.all([
      submit(component['passwordForm']),
      submit(component['passwordForm']),
    ]);

    expect(mockAuthSession.verifyPassword).toHaveBeenCalledOnce();
  });

  it('should display specific error message when old password is wrong', async () => {
    mockAuthSession.verifyPassword.mockResolvedValue({
      success: false,
      error: 'Email ou mot de passe incorrect — réessaie',
    });

    component['passwordForm']().value.set({
      currentPassword: 'wrongPassword',
      newPassword: 'newPass123',
    });

    await submit(component['passwordForm']);

    expect(component['errorMessage']()).toBe(
      'Email ou mot de passe incorrect — réessaie',
    );
    expect(mockDialogRef.close).not.toHaveBeenCalled();
  });

  describe('what the dialog shows', () => {
    const render = async (currentPassword: string, newPassword: string) => {
      const fixture = TestBed.createComponent(ChangePasswordDialog);
      const dialog = fixture.componentInstance;
      dialog['passwordForm']().value.set({ currentPassword, newPassword });
      dialog['passwordForm'].newPassword().markAsTouched();
      await fixture.whenStable();
      const find = (selector: string) =>
        fixture.nativeElement.querySelector(selector);
      return { fixture, dialog, find };
    };

    it('should say that the new password is too short', async () => {
      const { find } = await render('currentPass123', 'short');

      expect(find('mat-error').textContent.trim()).toBe(
        'Au moins 8 caractères',
      );
      expect(find('[data-testid="submit-password-button"]').disabled).toBe(
        true,
      );
    });

    it('should keep submit disabled without the current password', async () => {
      const { find } = await render('', 'newPass123');

      expect(find('[data-testid="submit-password-button"]').disabled).toBe(
        true,
      );
    });

    it('should show the refused current password', async () => {
      mockAuthSession.verifyPassword.mockResolvedValue({
        success: false,
        error: 'Mot de passe actuel incorrect',
      });
      const { fixture, dialog, find } = await render(
        'wrongPassword',
        'newPass123',
      );
      expect(find('[data-testid="submit-password-button"]').disabled).toBe(
        false,
      );

      await submit(dialog['passwordForm']);
      await fixture.whenStable();

      expect(
        find('[data-testid="change-password-error"]').textContent,
      ).toContain('Mot de passe actuel incorrect');
    });
  });

  it('should close dialog without recovery key modal after successful password change', async () => {
    mockAuthSession.verifyPassword.mockResolvedValue({ success: true });
    mockAuthSession.updatePassword.mockResolvedValue({ success: true });

    component['passwordForm']().value.set({
      currentPassword: 'currentPass123',
      newPassword: 'newPass123',
    });

    await submit(component['passwordForm']);

    expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    expect(mockDialogRef.close).toHaveBeenCalledTimes(1);
  });
});
