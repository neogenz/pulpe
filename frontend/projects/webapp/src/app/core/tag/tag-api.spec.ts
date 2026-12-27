import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  API_URL,
  provideApiForTest,
  testRoutes,
} from '@app/testing/api-testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { TagApi } from './tag-api';

const TAG_ID = '68c73361-c59b-4ce4-9e6a-0843505a08d5';

describe('TagApi', () => {
  let api: TagApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideApiForTest()] });
    api = TestBed.inject(TagApi);
  });

  testRoutes([
    {
      call: () => api.update$(TAG_ID, { name: 'Sorties' }),
      sends: `PATCH /tags/${TAG_ID}`,
      body: { name: 'Sorties' },
      answer: {
        success: true,
        data: {
          id: TAG_ID,
          userId: '5f0c9d3a-6a5e-4a41-9d3b-9b6f0a2f7c11',
          name: 'Sorties',
          createdAt: '2026-07-01T00:00:00.000Z',
          updatedAt: '2026-07-01T00:00:00.000Z',
        },
      },
    },
    {
      call: () => api.delete$(TAG_ID),
      sends: `DELETE /tags/${TAG_ID}`,
      answer: { success: true, message: 'Tag deleted' },
    },
    {
      call: () =>
        api.getHistory$(TAG_ID, { months: 6, endMonth: 7, endYear: 2026 }),
      sends: `GET /tags/${TAG_ID}/history?months=6&endMonth=7&endYear=2026`,
      answer: {
        success: true,
        data: {
          tagId: TAG_ID,
          periods: [
            { month: 7, year: 2026, plannedAmount: 120, actualAmount: 90 },
          ],
          totalPlanned: 120,
          totalActual: 90,
          monthlyAverageActual: 15,
          actualToPlannedPercent: 75,
        },
      },
    },
  ]);

  it('rejects an invalid history response', async () => {
    const response = firstValueFrom(
      api.getHistory$(TAG_ID, { months: 3, endMonth: 7, endYear: 2026 }),
    );

    TestBed.inject(HttpTestingController)
      .expectOne(
        `${API_URL}/tags/${TAG_ID}/history?months=3&endMonth=7&endYear=2026`,
      )
      .flush({
        success: true,
        data: {
          tagId: TAG_ID,
          periods: [],
          totalPlanned: -1,
          totalActual: 0,
          monthlyAverageActual: 0,
          actualToPlannedPercent: null,
        },
      });

    await expect(response).rejects.toBeDefined();
  });
});
