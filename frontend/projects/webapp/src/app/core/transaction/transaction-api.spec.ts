import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { provideApiForTest, testRoutes } from '@app/testing/api-testing';
import { createMockTransaction } from '@app/testing/mock-factories';
import { PostHogService } from '@core/analytics/posthog';
import { TransactionApi } from './transaction-api';

const ID = '68c73361-c59b-4ce4-9e6a-0843505a08d5';
const BUDGET_ID = 'd9bc5bb2-ef0e-49b6-bfd5-7bfc2d66f62f';
const TAG_IDS = [
  '4df3df43-2b73-467a-a7ac-322f3ab8ed49',
  '73ce725e-0173-4bb5-b35d-30ec2b01af75',
];

const transaction = createMockTransaction({
  id: ID,
  budgetId: BUDGET_ID,
  transactionDate: '2026-02-04T00:00:00.000Z',
});

describe('TransactionApi', () => {
  let service: TransactionApi;
  let httpTesting: HttpTestingController;
  const captureEvent = vi.fn();

  beforeEach(() => {
    captureEvent.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideApiForTest(),
        { provide: PostHogService, useValue: { captureEvent } },
      ],
    });

    service = TestBed.inject(TransactionApi);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  it.each(['success', 'http error', 'invalid response'])(
    'captures a creation only after a validated API success: %s',
    async (outcome) => {
      const input = {
        budgetId: BUDGET_ID,
        name: 'Private label',
        amount: 12,
        kind: 'expense' as const,
      };
      const responsePromise = firstValueFrom(service.create$(input));
      const request = httpTesting.expectOne(
        'http://localhost:3000/api/v1/transactions',
      );
      expect(captureEvent).not.toHaveBeenCalled();

      if (outcome === 'success') {
        const data = {
          ...input,
          id: ID,
          budgetLineId: null,
          tagIds: [],
          transactionDate: '2026-10-10T00:00:00.000Z',
          createdAt: '2026-10-10T00:00:00.000Z',
          updatedAt: '2026-10-10T00:00:00.000Z',
          checkedAt: null,
        };
        request.flush({ success: true, data });
        await expect(responsePromise).resolves.toMatchObject({ data });
        expect(captureEvent).toHaveBeenCalledExactlyOnceWith(
          'transaction_created',
          { type: 'expense' },
        );
      } else {
        if (outcome === 'http error') {
          request.flush({}, { status: 400, statusText: 'Bad Request' });
        } else {
          request.flush({ success: true, data: {} });
        }
        await expect(responsePromise).rejects.toBeDefined();
        expect(captureEvent).not.toHaveBeenCalled();
      }
    },
  );

  // PUL-378 CA44: an absent key lets the server apply the default account, so
  // the reconciliation gap's explicit null must survive request validation.
  it('should keep an explicit null account in the POST body', () => {
    service
      .create$({
        budgetId: BUDGET_ID,
        name: 'Écart avec mes comptes',
        amount: 80,
        kind: 'expense',
        checkedAt: '2026-11-24T10:00:00.000Z',
        accountId: null,
      })
      .subscribe({ error: () => undefined });

    const req = httpTesting.expectOne(
      'http://localhost:3000/api/v1/transactions',
    );
    expect(req.request.body).toHaveProperty('accountId', null);
    req.flush({}, { status: 500, statusText: 'Server Error' });
  });

  testRoutes([
    {
      call: () => service.update$(ID, { name: 'Updated' }),
      sends: `PATCH /transactions/${ID}`,
      body: { name: 'Updated' },
      answer: { success: true, data: transaction },
    },
    {
      call: () => service.remove$(ID),
      sends: `DELETE /transactions/${ID}`,
      answer: null,
    },
    {
      call: () =>
        service.search$({ q: 'loyer', years: [2026, 2025], tagIds: TAG_IDS }),
      sends: `GET /transactions/search?q=loyer&years=2026&years=2025&tagIds=${TAG_IDS[0]}&tagIds=${TAG_IDS[1]}`,
      answer: { success: true, data: [] },
    },
    {
      // The encrypted column reads 0.
      call: () => service.toggleCheck$(ID),
      sends: `POST /transactions/${ID}/toggle-check`,
      body: {},
      answer: {
        success: true,
        data: { ...transaction, amount: 0 },
      },
    },
  ]);
});
