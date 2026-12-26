import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { firstValueFrom, type Observable } from 'rxjs';
import { expect, it } from 'vitest';

export const API_URL = 'http://localhost:3000/api/v1';

/** The real HTTP client, answered by `HttpTestingController`. */
export const provideApiForTest = () => [
  provideHttpClient(),
  provideHttpClientTesting(),
  {
    provide: ApplicationConfiguration,
    useValue: { backendApiUrl: () => API_URL },
  },
];

interface ApiRoute {
  call: () => Observable<unknown>;
  /** Verb and path, as in « PATCH /tags/1 ». */
  sends: string;
  body?: unknown;
  /** Has to satisfy the response schema, which the real client applies. */
  answer: unknown;
  /** What the caller receives, when it is not the whole answer. */
  gives?: unknown;
}

/** One test per route, named by its request. Each checks for itself that nothing else was sent. */
export function testRoutes(routes: readonly ApiRoute[]): void {
  for (const route of routes) {
    it(route.sends, async () => {
      const httpTesting = TestBed.inject(HttpTestingController);
      const received = firstValueFrom(route.call());
      const [method, path] = route.sends.split(' ');
      const sent = httpTesting.expectOne(`${API_URL}${path}`);

      expect(sent.request.method).toBe(method);
      expect(sent.request.body).toEqual(route.body ?? null);
      sent.flush(route.answer as object | null);
      expect(await received).toEqual(
        'gives' in route ? route.gives : route.answer,
      );
      httpTesting.verify();
    });
  }
}
