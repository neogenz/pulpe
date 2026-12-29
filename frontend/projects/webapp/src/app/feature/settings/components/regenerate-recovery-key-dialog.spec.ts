import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { RegenerateRecoveryKeyDialog } from './regenerate-recovery-key-dialog';
import { DERIVE_CLIENT_KEY, EncryptionApi } from '@core/encryption';

const deriveClientKeyMock = vi.fn();

describe('RegenerateRecoveryKeyDialog', () => {
  let component: RegenerateRecoveryKeyDialog;
  let mockDialogRef: { close: Mock };
  let mockEncryptionApi: {
    getSalt$: Mock;
    validateKey$: Mock;
  };

  beforeEach(() => {
    deriveClientKeyMock.mockReset();
    mockDialogRef = { close: vi.fn() };
    mockEncryptionApi = {
      getSalt$: vi.fn(),
      validateKey$: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        RegenerateRecoveryKeyDialog,
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: EncryptionApi, useValue: mockEncryptionApi },
        { provide: DERIVE_CLIENT_KEY, useValue: deriveClientKeyMock },
      ],
    });

    component = TestBed.inject(RegenerateRecoveryKeyDialog);
  });

  it('should have invalid form when empty', () => {
    expect(component['verificationForm']().valid()).toBe(false);
  });

  it('should have valid form when all fields filled', () => {
    component['verificationForm']().value.set({
      vaultCode: '1234',
    });
    expect(component['verificationForm']().valid()).toBe(true);
  });

  it('should reject non-numeric vaultCode', () => {
    component['verificationForm']().value.set({
      vaultCode: 'abcd',
    });
    expect(component['verificationForm']().valid()).toBe(false);
    expect(
      component['verificationForm'].vaultCode().getError('pattern'),
    ).toBeDefined();
  });

  it('should show error when password verification fails', async () => {
    mockEncryptionApi.getSalt$.mockReturnValue(
      of({ salt: 'test-salt', kdfIterations: 100000 }),
    );
    deriveClientKeyMock.mockResolvedValue('test-client-key-hex');
    mockEncryptionApi.validateKey$.mockReturnValue(
      throwError(() => new Error('Invalid key')),
    );

    const fixture = TestBed.createComponent(RegenerateRecoveryKeyDialog);
    fixture.componentInstance['verificationForm']().value.set({
      vaultCode: '9999',
    });

    await fixture.componentInstance['confirm']();
    await fixture.whenStable();

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="regenerate-key-error"]',
      ).textContent,
    ).toContain('Code PIN incorrect');
    expect(mockDialogRef.close).not.toHaveBeenCalled();
  });

  it('should close dialog on successful verification', async () => {
    mockEncryptionApi.getSalt$.mockReturnValue(
      of({ salt: 'test-salt', kdfIterations: 100000 }),
    );
    deriveClientKeyMock.mockResolvedValue('test-client-key-hex');
    mockEncryptionApi.validateKey$.mockReturnValue(of(undefined));

    component['verificationForm']().value.set({
      vaultCode: '1234',
    });

    await component['confirm']();

    expect(mockDialogRef.close).toHaveBeenCalledWith(true);
  });

  it('should verify once when confirmed twice', async () => {
    mockEncryptionApi.getSalt$.mockReturnValue(
      throwError(() => new Error('Network error')),
    );
    component['verificationForm']().value.set({
      vaultCode: '1234',
    });

    await Promise.all([component['confirm'](), component['confirm']()]);

    expect(mockEncryptionApi.getSalt$).toHaveBeenCalledOnce();
  });
});
