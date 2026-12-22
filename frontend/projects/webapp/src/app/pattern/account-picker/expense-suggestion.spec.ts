import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetApi } from '@core/asset/asset-api';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { createMockDataCache } from '@core/testing';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import {
  COMPTE_COMMUN,
  LIVRET,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import { ExpenseSuggestion } from './expense-suggestion';

describe('ExpenseSuggestion', () => {
  let fixture: ComponentFixture<ExpenseSuggestion>;

  beforeEach(async () => {
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(true);
    await TestBed.configureTestingModule({
      imports: [ExpenseSuggestion],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: PostHogService, useValue: postHog },
        { provide: UserSettingsStore, useValue: { currency: () => 'CHF' } },
        {
          provide: AssetApi,
          useValue: {
            cache: createMockDataCache(),
            getNetWorth$: vi
              .fn()
              .mockReturnValue(of(netWorthResponse([LIVRET, COMPTE_COMMUN]))),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ExpenseSuggestion);
  });

  const render = async (inputs: Record<string, unknown>) => {
    const base = {
      kind: 'saving',
      savingsGoalId: null,
      amount: 1500,
      counterpartId: COMPTE_COMMUN.id,
    };
    for (const [name, value] of Object.entries({ ...base, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const suggestion = () =>
    fixture.nativeElement.querySelector('[data-testid="expense-suggestion"]');

  it('CA10: offers the Dépense, with the amount in the sentence', async () => {
    await render({});

    expect(suggestion().textContent.replace(/\s+/g, ' ').trim()).toMatch(
      /^Si ces 1.?500 paient un loyer ou des courses, c'est une Dépense\.$/,
    );
    expect(
      fixture.nativeElement
        .querySelector('[data-testid="expense-suggestion-convert"]')
        .textContent.trim(),
    ).toBe('En faire une Dépense');
  });

  it('keeps the amount out of session replays', async () => {
    await render({});

    expect(suggestion().classList).toContain('ph-no-capture');
  });

  it('CA10: emits `convert` from the button', async () => {
    await render({});
    const emitted = vi.fn();
    fixture.componentInstance.convert.subscribe(emitted);

    fixture.nativeElement
      .querySelector('[data-testid="expense-suggestion-convert"]')
      .click();

    expect(emitted).toHaveBeenCalledOnce();
  });

  it('CA10: hidden with a savings goal', async () => {
    await render({ savingsGoalId: 'goal-1' });
    expect(suggestion()).toBeNull();
  });

  it('CA10: hidden when paid into an account of the budget', async () => {
    await render({ counterpartId: LIVRET.id });
    expect(suggestion()).toBeNull();
  });

  it('CA10: hidden without a counterpart, with no amount, and for a Dépense', async () => {
    await render({ counterpartId: null });
    expect(suggestion()).toBeNull();
    await render({ counterpartId: COMPTE_COMMUN.id, amount: 0 });
    expect(suggestion()).toBeNull();
    await render({ amount: 1500, kind: 'expense' });
    expect(suggestion()).toBeNull();
  });
});
