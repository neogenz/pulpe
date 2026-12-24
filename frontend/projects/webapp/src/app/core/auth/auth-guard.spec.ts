import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  Router,
  type RouterStateSnapshot,
  type UrlTree,
} from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '@core/routing/routes-constants';
import { authGuard } from './auth-guard';
import { AuthStore } from './auth-store';

describe('authGuard', () => {
  let isAuthenticated: ReturnType<typeof signal<boolean>>;
  let mockRouter: {
    createUrlTree: ReturnType<typeof vi.fn>;
  };

  const mockRoute = {} as ActivatedRouteSnapshot;
  const mockState = {
    url: '/mcp-consent?authorization_id=abc',
  } as RouterStateSnapshot;

  beforeEach(() => {
    isAuthenticated = signal(false);

    mockRouter = {
      createUrlTree: vi.fn().mockReturnValue({} as UrlTree),
    };

    const mockAuthStore = {
      isAuthenticated: isAuthenticated.asReadonly(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: AuthStore, useValue: mockAuthStore },
        { provide: Router, useValue: mockRouter },
      ],
    });
  });

  it('should allow navigation when authenticated', async () => {
    isAuthenticated.set(true);

    const result = await TestBed.runInInjectionContext(() =>
      authGuard(mockRoute, mockState),
    );

    expect(result).toBe(true);
    expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
  });

  it('should redirect to login when unauthenticated', async () => {
    isAuthenticated.set(false);

    await TestBed.runInInjectionContext(() => authGuard(mockRoute, mockState));

    expect(mockRouter.createUrlTree).toHaveBeenCalledWith([ROUTES.LOGIN], {
      queryParams: { returnUrl: mockState.url },
    });
  });
});
