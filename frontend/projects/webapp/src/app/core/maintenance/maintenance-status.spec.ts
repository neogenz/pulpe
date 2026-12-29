import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicApi } from '../api/public-api';
import { MaintenanceStatus } from './maintenance-status';

describe('MaintenanceStatus', () => {
  const get = vi.fn();
  let status: MaintenanceStatus;

  beforeEach(() => {
    vi.useFakeTimers();
    get.mockReset().mockResolvedValue({ maintenanceMode: false });
    TestBed.configureTestingModule({
      providers: [{ provide: PublicApi, useValue: { get } }],
    });
    status = TestBed.inject(MaintenanceStatus);
  });

  afterEach(() => vi.useRealTimers());

  it('should reuse an answer for 10 seconds, even while it is on its way', async () => {
    await Promise.all([status.isActive(), status.isActive()]);
    await status.isActive();
    expect(get).toHaveBeenCalledOnce();

    get.mockResolvedValue({ maintenanceMode: true });
    vi.advanceTimersByTime(10_000);

    await expect(status.isActive()).resolves.toBe(true);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('should always ask the server when told to', async () => {
    await status.isActive();
    get.mockResolvedValue({ maintenanceMode: true });

    await expect(status.ask()).resolves.toBe(true);
    await expect(status.isActive()).resolves.toBe(true);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('should not reuse a failure', async () => {
    get.mockRejectedValueOnce(new Error('Network error'));

    await expect(status.isActive()).rejects.toThrow('Network error');
    await expect(status.isActive()).resolves.toBe(false);
  });
});
