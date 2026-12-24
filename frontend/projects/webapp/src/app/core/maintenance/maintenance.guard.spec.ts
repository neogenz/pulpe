import { TestBed } from '@angular/core/testing';
import type {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
} from '@angular/router';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { maintenanceGuard } from './maintenance.guard';
import { MaintenanceStatus } from './maintenance-status';
import { Logger } from '../logging/logger';
import { ROUTES } from '../routing/routes-constants';

describe('maintenanceGuard', () => {
  let mockMaintenanceStatus: { isActive: ReturnType<typeof vi.fn> };
  let mockLogger: {
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
  };
  let originalLocation: Location;

  const mockRoute = {} as ActivatedRouteSnapshot;
  const mockState = {} as RouterStateSnapshot;

  beforeEach(() => {
    mockMaintenanceStatus = {
      isActive: vi.fn(),
    };

    mockLogger = {
      info: vi.fn(),
      warn: vi.fn(),
    };

    // Save and mock window.location
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      value: {
        pathname: '/some-path',
        href: '',
      },
      writable: true,
      configurable: true,
    });

    TestBed.configureTestingModule({
      providers: [
        { provide: MaintenanceStatus, useValue: mockMaintenanceStatus },
        { provide: Logger, useValue: mockLogger },
      ],
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it('should skip check and return true when already on maintenance page', async () => {
    // Arrange
    window.location.pathname = '/' + ROUTES.MAINTENANCE;

    // Act
    const result = await TestBed.runInInjectionContext(() =>
      maintenanceGuard(mockRoute, mockState),
    );

    // Assert
    expect(result).toBe(true);
    expect(mockMaintenanceStatus.isActive).not.toHaveBeenCalled();
  });

  it('should return true when maintenance mode is off', async () => {
    // Arrange
    mockMaintenanceStatus.isActive.mockResolvedValue(false);

    // Act
    const result = await TestBed.runInInjectionContext(() =>
      maintenanceGuard(mockRoute, mockState),
    );

    // Assert
    expect(result).toBe(true);
    expect(window.location.href).toBe('');
  });

  it('should redirect to maintenance page when maintenance mode is on', async () => {
    // Arrange
    mockMaintenanceStatus.isActive.mockResolvedValue(true);

    // Act
    const result = await TestBed.runInInjectionContext(() =>
      maintenanceGuard(mockRoute, mockState),
    );

    // Assert
    expect(result).toBe(false);
    expect(window.location.href).toBe('/' + ROUTES.MAINTENANCE);
    expect(mockLogger.info).toHaveBeenCalledWith(
      'Maintenance mode active, redirecting...',
    );
  });

  it('should allow access on network error (fail-open)', async () => {
    // Arrange
    mockMaintenanceStatus.isActive.mockRejectedValue(
      new Error('Network error'),
    );

    // Act
    const result = await TestBed.runInInjectionContext(() =>
      maintenanceGuard(mockRoute, mockState),
    );

    // Assert
    expect(result).toBe(true);
    expect(window.location.href).toBe('');
    expect(mockLogger.warn).toHaveBeenCalledWith(
      'Maintenance status check failed, allowing access',
      { error: expect.any(Error) },
    );
  });

  it('should allow access on fetch failure (fail-open)', async () => {
    // Arrange
    mockMaintenanceStatus.isActive.mockRejectedValue(
      new TypeError('Failed to fetch'),
    );

    // Act
    const result = await TestBed.runInInjectionContext(() =>
      maintenanceGuard(mockRoute, mockState),
    );

    // Assert
    expect(result).toBe(true);
    expect(window.location.href).toBe('');
  });
});
