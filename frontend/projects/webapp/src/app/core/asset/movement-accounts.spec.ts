import { ApplicationRef, linkedSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import type { TransactionKind } from 'pulpe-shared';
import {
  COMPTE_COURANT,
  LIVRET,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from './asset-api';
import { injectMovementAccounts } from './movement-accounts';

const movement = (kind: TransactionKind, assetId: string | null) => ({
  kind,
  accountId: COMPTE_COURANT.id as string | null,
  assetId,
});

async function setup(hasCounterpart = true) {
  const postHog = createMockPostHogService();
  postHog.isFeatureEnabled.mockReturnValue(true);
  TestBed.configureTestingModule({
    providers: [
      { provide: PostHogService, useValue: postHog },
      {
        provide: AssetApi,
        useValue: {
          getNetWorth$: () => of(netWorthResponse([COMPTE_COURANT, LIVRET])),
        },
      },
    ],
  });
  const stored = signal(movement('expense', null));
  const model = linkedSignal(() => stored());
  const accounts = TestBed.runInInjectionContext(() =>
    injectMovementAccounts({
      model,
      stored,
      hasCounterpart: () => hasCounterpart,
    }),
  );
  await TestBed.inject(ApplicationRef).whenStable();
  return { stored, model, accounts };
}

describe('injectMovementAccounts', () => {
  it('starts again from the nature of the next movement being edited', async () => {
    const { stored, model, accounts } = await setup();
    accounts.setKind('income');

    stored.set(movement('expense', LIVRET.id));
    accounts.setKind('saving');

    expect(model()).toEqual(movement('saving', LIVRET.id));
  });

  it('leaves the counterpart alone when the form shows none', async () => {
    const { stored, model, accounts } = await setup(false);
    stored.set(movement('expense', LIVRET.id));

    accounts.setKind('income');
    accounts.setAccount(null);

    expect(model()).toEqual({
      ...movement('income', LIVRET.id),
      accountId: null,
    });
  });
});
