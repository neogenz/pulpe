import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { UserSettingsApi } from './user-settings-api';

describe('UserSettingsApi', () => {
  it('schedules the deletion of the account', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ApplicationConfiguration,
          useValue: { backendApiUrl: () => 'http://localhost:3000/api/v1' },
        },
      ],
    });
    const answer = {
      success: true,
      message: 'Account scheduled for deletion',
      scheduledDeletionAt: '2025-01-15T00:00:00.000Z',
    };

    const deletion = TestBed.inject(UserSettingsApi).deleteAccount();
    TestBed.inject(HttpTestingController)
      .expectOne({
        method: 'DELETE',
        url: 'http://localhost:3000/api/v1/users/account',
      })
      .flush(answer);

    await expect(deletion).resolves.toEqual(answer);
  });
});
