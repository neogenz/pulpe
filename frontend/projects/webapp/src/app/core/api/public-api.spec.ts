import { TestBed } from '@angular/core/testing';
import { REQUEST_ID_HEADER } from 'pulpe-shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { ApplicationConfiguration } from '../config/application-configuration';
import { PublicApi } from './public-api';

const REQUEST_ID = '00000000-0000-0000-0000-000000000000';
const schema = z.object({ open: z.boolean() });

describe('PublicApi', () => {
  const fetchMock = vi.fn();
  let backendApiUrl: string;

  beforeEach(() => {
    backendApiUrl = 'http://localhost:3000/api/v1';
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(REQUEST_ID);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ApplicationConfiguration,
          useValue: { backendApiUrl: () => backendApiUrl },
        },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const read = () => TestBed.inject(PublicApi).get('/status', schema);

  it('should send nothing but a request id', async () => {
    fetchMock.mockResolvedValue(Response.json({ open: true }));

    await expect(read()).resolves.toEqual({ open: true });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'http://localhost:3000/api/v1/status',
      { headers: { [REQUEST_ID_HEADER]: REQUEST_ID } },
    );
  });

  it('should skip the ngrok warning page through a tunnel', async () => {
    backendApiUrl = 'https://abc123.ngrok-free.app/api/v1';
    fetchMock.mockResolvedValue(Response.json({ open: true }));

    await read();

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://abc123.ngrok-free.app/api/v1/status',
      {
        headers: {
          [REQUEST_ID_HEADER]: REQUEST_ID,
          'ngrok-skip-browser-warning': 'true',
        },
      },
    );
  });

  it('should throw on a failed request, an error status or an unexpected answer', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(read()).rejects.toThrow('Failed to fetch');

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(read()).rejects.toThrow('GET /status failed: 500');

    fetchMock.mockResolvedValueOnce(Response.json({ open: 'yes' }));
    await expect(read()).rejects.toThrow();
  });
});
