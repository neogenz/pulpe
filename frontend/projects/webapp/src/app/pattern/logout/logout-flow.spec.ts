import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthSessionService, OPEN_LOGIN_PAGE } from '@core/auth';
import { Logger } from '@core/logging/logger';
import { LogoutDialog } from '@ui/dialogs/logout-dialog';
import { LogoutFlow } from './logout-flow';

describe('LogoutFlow', () => {
  const signOut = vi.fn();
  const openLoginPage = vi.fn();
  const open = vi.fn();
  const error = vi.fn();
  let flow: LogoutFlow;

  beforeEach(() => {
    vi.resetAllMocks();
    signOut.mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: AuthSessionService, useValue: { signOut } },
        { provide: OPEN_LOGIN_PAGE, useValue: openLoginPage },
        { provide: MatDialog, useValue: { open } },
        { provide: Logger, useValue: { error } },
      ],
    });
    flow = TestBed.inject(LogoutFlow);
  });

  it('should cover the page, sign out, then open the login page', async () => {
    expect(flow.isRunning()).toBe(false);

    const running = flow.run('vault_code');

    expect(flow.isRunning()).toBe(true);
    expect(open).toHaveBeenCalledWith(LogoutDialog, { disableClose: true });
    expect(openLoginPage).not.toHaveBeenCalled();

    await running;

    expect(signOut).toHaveBeenCalledWith('vault_code');
    expect(openLoginPage).toHaveBeenCalledOnce();
  });

  it('should refuse a second run', async () => {
    await Promise.all([flow.run('user_initiated'), flow.run('demo_exit')]);

    expect(open).toHaveBeenCalledOnce();
    expect(signOut).toHaveBeenCalledExactlyOnceWith('user_initiated');
    expect(openLoginPage).toHaveBeenCalledOnce();
  });

  it('should open the login page even when the sign-out fails', async () => {
    const failure = new Error('refused');
    signOut.mockRejectedValue(failure);

    await flow.run('user_initiated');

    expect(error).toHaveBeenCalledWith(expect.any(String), failure);
    expect(openLoginPage).toHaveBeenCalledOnce();
  });
});
