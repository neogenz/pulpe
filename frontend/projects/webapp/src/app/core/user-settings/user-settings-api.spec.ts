import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { API_URL, provideApiForTest } from '@app/testing/api-testing';
import { UserSettingsApi } from './user-settings-api';

describe('UserSettingsApi', () => {
  it('schedules the deletion of the account', async () => {
    TestBed.configureTestingModule({
      providers: [provideApiForTest()],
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
        url: `${API_URL}/users/account`,
      })
      .flush(answer);

    await expect(deletion).resolves.toEqual(answer);
  });
});
