import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL, provideApiForTest } from '@app/testing/api-testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { McpApi } from './mcp-api';

describe('McpApi', () => {
  let api: McpApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideApiForTest()],
    });
    api = TestBed.inject(McpApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('encodes connection ids and rejects limits outside the shared contract', async () => {
    expect(() => api.getActivity$('id', 101)).toThrow();
    const result = firstValueFrom(api.getActivity$('id/?#', 5));
    http
      .expectOne(`${API_URL}/mcp/connections/id%2F%3F%23/activity?limit=5`)
      .flush({ success: true, data: [] });
    expect(await result).toEqual([]);
    const revoked = firstValueFrom(api.revoke$('id/?#'));
    const request = http.expectOne(`${API_URL}/mcp/connections/id%2F%3F%23`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await revoked;
  });

  it('keeps the vault key on the approval request only and never caches consent', async () => {
    const approval = firstValueFrom(
      api.approve$('auth/?#', 'read', 'ab'.repeat(32)),
    );
    const request = http.expectOne(
      `${API_URL}/mcp/consent/auth%2F%3F%23/approve`,
    );
    expect(request.request.headers.get('X-Client-Key')).toBe('ab'.repeat(32));
    expect(request.request.body).toEqual({ mode: 'read' });
    request.flush({ redirectUrl: 'https://client.test/callback' });
    await approval;
    const denied = firstValueFrom(api.deny$('auth/?#'));
    const denial = http.expectOne(`${API_URL}/mcp/consent/auth%2F%3F%23/deny`);
    expect(denial.request.headers.has('X-Client-Key')).toBe(false);
    denial.flush({
      redirectUrl: 'https://client.test/callback?error=access_denied',
    });
    await denied;
    expect(api.cache.inspect().size).toBe(0);
  });
});
