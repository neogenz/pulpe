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
import { publicGuard } from './public-guard';
import { AuthStore } from './auth-store';

describe('publicGuard', () => {
  let isAuthenticated: ReturnType<typeof signal<boolean>>;
  let mockRouter: {
    createUrlTree: ReturnType<typeof vi.fn>;
  };

  const mockUrlTree = {} as UrlTree;
  const mockRoute = {} as ActivatedRouteSnapshot;
  const mockState = {} as RouterStateSnapshot;

  const runGuard = () =>
    TestBed.runInInjectionContext(() => publicGuard(mockRoute, mockState));

  beforeEach(() => {
    isAuthenticated = signal(false);

    mockRouter = {
      createUrlTree: vi.fn().mockReturnValue(mockUrlTree),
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

  it('should allow navigation when unauthenticated', async () => {
    isAuthenticated.set(false);

    const result = runGuard();

    expect(result).toBe(true);
    expect(mockRouter.createUrlTree).not.toHaveBeenCalled();
  });

  it('should redirect to dashboard when authenticated', async () => {
    isAuthenticated.set(true);

    const result = runGuard();

    expect(result).toBe(mockUrlTree);
    expect(mockRouter.createUrlTree).toHaveBeenCalledWith([
      '/',
      ROUTES.DASHBOARD,
    ]);
  });
});
