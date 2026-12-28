import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { API_ERROR_CODES } from 'pulpe-shared';

import { ApplicationConfiguration } from '@core/config/application-configuration';

import { ClientKeyService } from './client-key.service';
import { clientKeyInterceptor } from './client-key.interceptor';
import { encryptionSetupGuard } from './encryption-setup.guard';

describe('clientKeyInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let clientKeyService: ClientKeyService;

  const backendApiUrl = 'http://localhost:3000/api';
  const validKeyHex = 'a'.repeat(64);

  let navigate: ReturnType<typeof vi.fn>;
  let activeRoute: { canActivate: unknown[] };

  let getItemSpy: ReturnType<typeof vi.spyOn>;
  let setItemSpy: ReturnType<typeof vi.spyOn>;
  let removeItemSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    navigate = vi.fn();
    activeRoute = { canActivate: [encryptionSetupGuard] };
    getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(null);
    setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockReturnValue(undefined);
    removeItemSpy = vi
      .spyOn(Storage.prototype, 'removeItem')
      .mockReturnValue(undefined);

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([clientKeyInterceptor])),
        provideHttpClientTesting(),
        {
          provide: Router,
          useValue: {
            navigate,
            routerState: {
              snapshot: {
                root: { firstChild: { routeConfig: activeRoute } },
              },
            },
          },
        },
        {
          provide: ApplicationConfiguration,
          useValue: { backendApiUrl: () => backendApiUrl },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    clientKeyService = TestBed.inject(ClientKeyService);
  });

  afterEach(() => {
    httpTesting.verify();
    getItemSpy.mockRestore();
    setItemSpy.mockRestore();
    removeItemSpy.mockRestore();
  });

  it('should add X-Client-Key header to backend requests when key exists', () => {
    clientKeyService.setDirectKey(validKeyHex);

    http.get(`${backendApiUrl}/users`).subscribe();

    const req = httpTesting.expectOne(`${backendApiUrl}/users`);
    expect(req.request.headers.get('X-Client-Key')).toBe(validKeyHex);
    req.flush([]);
  });

  it('should not add header when no client key is set', () => {
    http.get(`${backendApiUrl}/users`).subscribe();

    const req = httpTesting.expectOne(`${backendApiUrl}/users`);
    expect(req.request.headers.has('X-Client-Key')).toBe(false);
    req.flush([]);
  });

  it('should not add header for non-backend URLs', () => {
    clientKeyService.setDirectKey(validKeyHex);

    http.get('https://external-api.com/data').subscribe();

    const req = httpTesting.expectOne('https://external-api.com/data');
    expect(req.request.headers.has('X-Client-Key')).toBe(false);
    req.flush([]);
  });

  it.each(['/config.json', '/i18n/fr.json'])(
    'should not send the key to the web host while the API address is unknown (%s)',
    (url) => {
      vi.spyOn(
        TestBed.inject(ApplicationConfiguration),
        'backendApiUrl',
      ).mockReturnValue('');
      clientKeyService.setDirectKey(validKeyHex);

      http.get(url).subscribe();

      const req = httpTesting.expectOne(url);
      expect(req.request.headers.has('X-Client-Key')).toBe(false);
      req.flush({});
    },
  );

  it('should not override an existing X-Client-Key header', () => {
    clientKeyService.setDirectKey(validKeyHex);

    const existingKey = 'b'.repeat(64);
    http
      .get(`${backendApiUrl}/salt`, {
        headers: { 'X-Client-Key': existingKey },
      })
      .subscribe();

    const req = httpTesting.expectOne(`${backendApiUrl}/salt`);
    expect(req.request.headers.get('X-Client-Key')).toBe(existingKey);
    req.flush({});
  });

  it('should stop adding header after client key is cleared', () => {
    clientKeyService.setDirectKey(validKeyHex);
    clientKeyService.clear();

    http.get(`${backendApiUrl}/users`).subscribe();

    const req = httpTesting.expectOne(`${backendApiUrl}/users`);
    expect(req.request.headers.has('X-Client-Key')).toBe(false);
    req.flush([]);
  });

  describe('a stored key the server refuses', () => {
    const staleKeyBody = {
      code: API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED,
    };
    const badRequest = { status: 400, statusText: 'Bad Request' };
    const pinScreen = ['/', 'enter-vault-code'];

    beforeEach(() => clientKeyService.setDirectKey(validKeyHex));

    function send(
      method: 'GET' | 'POST' | 'DELETE',
      path: string,
      headers: Record<string, string> = {},
    ) {
      const onError = vi.fn();
      const url = `${backendApiUrl}${path}`;
      http.request(method, url, { headers }).subscribe({ error: onError });
      return { onError, req: httpTesting.expectOne(url) };
    }

    it('erases it, shows the PIN screen and rethrows on a read', () => {
      const { req, onError } = send('GET', '/budgets');

      req.flush(staleKeyBody, badRequest);

      expect(clientKeyService.clientKeyHex()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(pinScreen);
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ status: 400, error: staleKeyBody }),
      );
    });

    it.each([
      ['DELETE', '/users/account'],
      ['POST', '/encryption/regenerate-recovery'],
    ] as const)('does the same on a write (%s %s)', (method, path) => {
      const { req } = send(method, path);

      req.flush(staleKeyBody, badRequest);

      expect(clientKeyService.clientKeyHex()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(pinScreen);
    });

    it('reacts once when several requests are refused together', () => {
      const clear = vi.spyOn(clientKeyService, 'clear');
      const first = send('GET', '/budgets');
      const second = send('GET', '/budget-templates');

      first.req.flush(staleKeyBody, badRequest);
      second.req.flush(staleKeyBody, badRequest);

      expect(clear).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('keeps a key typed after the refused request left', () => {
      const newKeyHex = 'b'.repeat(64);
      const { req } = send('GET', '/budgets');

      clientKeyService.setDirectKey(newKeyHex);
      req.flush(staleKeyBody, badRequest);

      expect(clientKeyService.clientKeyHex()).toBe(newKeyHex);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('erases it without leaving a page that works without the vault', () => {
      activeRoute.canActivate = [];
      const { req } = send('GET', '/budgets');

      req.flush(staleKeyBody, badRequest);

      expect(clientKeyService.clientKeyHex()).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it.each([
      [
        'an encryption screen call',
        '/encryption/validate-key',
        {},
        staleKeyBody,
      ],
      [
        'a request carrying its own key',
        '/mcp/consent',
        { 'X-Client-Key': 'c'.repeat(64) },
        staleKeyBody,
      ],
      ['another 400', '/budgets', {}, { code: 'ERR_ZOD_VALIDATION_FAILED' }],
    ])('leaves %s alone', (_label, path, headers, body) => {
      const { req } = send('POST', path, headers as Record<string, string>);

      req.flush(body, badRequest);

      expect(clientKeyService.clientKeyHex()).toBe(validKeyHex);
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
