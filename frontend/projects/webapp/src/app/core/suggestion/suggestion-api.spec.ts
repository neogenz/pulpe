import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiClient } from '@core/api/api-client';
import { CURRENT_APP_VERSION } from '@core/app-version/current-app-version';
import { SuggestionApi } from './suggestion-api';

function setup() {
  const postVoid$ = vi.fn().mockReturnValue(of(undefined));
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: ApiClient, useValue: { postVoid$ } },
      { provide: CURRENT_APP_VERSION, useValue: '1.14.3' },
    ],
  });
  return { api: TestBed.inject(SuggestionApi), postVoid$ };
}

describe('SuggestionApi', () => {
  it('should post the message with the web platform, build version and screen', async () => {
    const { api, postVoid$ } = setup();

    await api.send({
      category: 'idea',
      message: 'Une idée',
      screen: '/budget/2026-12',
    });

    expect(postVoid$).toHaveBeenCalledWith(
      '/suggestions',
      {
        category: 'idea',
        message: 'Une idée',
        screen: '/budget/2026-12',
        platform: 'web',
        appVersion: '1.14.3',
      },
      expect.anything(),
    );
  });

  it('should leave the category out when none is chosen', async () => {
    const { api, postVoid$ } = setup();

    await api.send({ message: 'Bonjour', screen: '/dashboard' });

    expect(postVoid$.mock.calls[0]?.[1]).not.toHaveProperty('category');
  });
});
