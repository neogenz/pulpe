import { formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  type Signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  FEATURE_FLAGS,
  hasCents,
  movementEffect,
  separatedAccountIds,
  templateLineEffect,
  type AvailableEffect,
  type BudgetLine,
  type EffectItem,
  type MovementEffect,
  type SupportedCurrency,
  type TemplateLine,
  type Transaction,
} from 'pulpe-shared';
import { PostHogService } from '@core/analytics/posthog';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { CURRENCY_CONFIG, injectLiveConversionPreview } from '@core/currency';
import { formatEntryDate } from '@core/date/entry-date';
import { UserSettingsStore } from '@core/user-settings';

/** The save button names the block with this id (`aria-describedby`). */
export const MOVEMENT_EFFECT_BLOCK_ID = 'movement-effect-block';

/**
 * What the typed amount is worth in the base currency: itself, or its live
 * conversion. `null` until the rate is known or the amount is 0 or less.
 */
export function injectBaseAmount(
  money: () => { amount: number | null; inputCurrency: SupportedCurrency },
): Signal<number | null> {
  const baseCurrency = inject(UserSettingsStore).currency;
  const preview = injectLiveConversionPreview(
    computed(() => money().amount),
    computed(() => money().inputCurrency),
    baseCurrency,
  );
  return computed(() => {
    const { amount, inputCurrency } = money();
    if (amount === null || amount <= 0) return null;
    if (inputCurrency === baseCurrency()) return amount;
    const state = preview();
    return state.status === 'ready' || state.status === 'fallback'
      ? (state.convertedAmount ?? null)
      : null;
  });
}

/** The month a movement lands in, both sides merged. */
export interface MovementEffectMonth {
  /** The month as loaded, both sides merged. */
  ledger: {
    budgetLines: readonly BudgetLine[];
    transactions: readonly Transaction[];
    rollover: number;
  };
  /** Accounts of the month's sections: separated even if « Mon patrimoine » is not loaded. */
  sectionAccountIds: readonly string[];
}

/** What a form hands over to know the effect of the movement it is editing. */
export interface MovementEffectSource extends MovementEffectMonth {
  before: EffectItem | null;
  after: EffectItem | null;
}

/**
 * The effect of a movement before it is saved, from the shared calculator.
 * `null` with the `net_worth` flag off, while « Mon patrimoine » loads, or when
 * the movement changes nothing worth announcing.
 */
export function injectMovementEffect(
  source: () => MovementEffectSource | null,
): Signal<MovementEffect | null> {
  const netWorth = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  )
    ? injectNetWorthResource()
    : null;
  const baseCurrency = inject(UserSettingsStore).currency;
  return computed(() => {
    const current = source();
    const worth = netWorth?.value();
    if (!current || !worth) return null;
    return movementEffect({
      ledger: current.ledger,
      separatedIds: new Set([
        ...current.sectionAccountIds,
        ...separatedAccountIds(worth.assets),
      ]),
      accounts: worth.assets,
      rates: worth.rates,
      baseCurrency: baseCurrency(),
      before: current.before,
      after: current.after,
      now: new Date().toISOString(),
    });
  });
}

type TemplateLineChange = Pick<TemplateLine, 'kind' | 'amount' | 'accountId'>;

/** Same for a template line: only its starting disponible moves. */
export function injectTemplateLineEffect(
  source: () => {
    lines: readonly TemplateLine[];
    sectionAccountIds: readonly string[];
    before: (TemplateLineChange & { id?: string }) | null;
    after: TemplateLineChange | null;
  } | null,
): Signal<AvailableEffect | null> {
  const netWorth = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  )
    ? injectNetWorthResource()
    : null;
  return computed(() => {
    const current = source();
    if (!netWorth || !current) return null;
    return templateLineEffect({
      lines: current.lines,
      separatedIds: new Set([
        ...current.sectionAccountIds,
        ...separatedAccountIds(netWorth.value()?.assets ?? []),
      ]),
      before: current.before,
      after: current.after,
    });
  });
}

/** Name of `accountId` when it is separated from the budget, else `null`. */
export function injectSeparatedAccountName(
  accountId: () => string | null,
): Signal<string | null> {
  const netWorth = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  )
    ? injectNetWorthResource()
    : null;
  return computed(() => {
    const id = accountId();
    if (!id) return null;
    const account = netWorth?.value()?.assets.find((asset) => asset.id === id);
    return account?.separatedFromBudget ? account.name : null;
  });
}

const VERDICT_KEYS = {
  down: 'movementEffect.available.down',
  up: 'movementEffect.available.up',
  same: 'movementEffect.available.same',
} as const;

const TEMPLATE_VERDICT_KEYS = {
  down: 'movementEffect.templateAvailable.down',
  up: 'movementEffect.templateAvailable.up',
  same: 'movementEffect.templateAvailable.same',
} as const;

/**
 * Announces what a movement does before it is saved: the verdict on « Disponible
 * à dépenser », then one line per account that moves. Never blocks saving. Screen
 * readers get one sentence; the visible lines are hidden from them.
 */
@Component({
  selector: 'pulpe-movement-effect-block',
  imports: [TranslocoPipe],
  host: { class: 'block empty:hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (view(); as view) {
      <div
        [id]="blockId"
        class="flex flex-col gap-1 rounded-lg bg-surface-container px-4 py-3 text-body-medium"
        data-testid="movement-effect-block"
      >
        <span
          class="ph-no-capture sr-only"
          data-testid="movement-effect-reading"
        >
          @if (view.monthLabel; as month) {
            {{ 'movementEffect.monthContext' | transloco: { month } }}.&ngsp;
          }
          @if (view.verdict; as verdict) {
            {{
              (verdict.moves
                ? 'movementEffect.aria.verdictFigures'
                : 'movementEffect.aria.verdict'
              )
                | transloco
                  : {
                      verdict: verdict.key | transloco: verdict.params,
                      before: verdict.figures.before,
                      after: verdict.figures.after,
                    }
            }}&ngsp;
          }
          @if (view.separatedNote; as note) {
            {{ note.key | transloco: note.params }}&ngsp;
          }
          @if (view.pendingKey; as key) {
            {{ key | transloco }}&ngsp;
          }
          @for (line of view.accounts; track line.key) {
            {{ line.ariaKey | transloco: line.params }}&ngsp;
          }
        </span>
        <div aria-hidden="true" class="flex flex-col gap-1">
          @if (view.monthLabel; as month) {
            <p
              class="m-0 text-label-medium text-on-surface-variant"
              data-testid="movement-effect-month"
            >
              {{ 'movementEffect.monthContext' | transloco: { month } }}
            </p>
          }
          @if (view.verdict; as verdict) {
            <p
              class="ph-no-capture font-medium"
              data-testid="movement-effect-verdict"
            >
              {{ verdict.key | transloco: verdict.params }}
            </p>
            @if (verdict.moves) {
              <p class="ph-no-capture tabular-nums">
                {{ 'movementEffect.figures' | transloco: verdict.figures }}
              </p>
            }
          }
          @if (view.separatedNote; as note) {
            <p
              class="ph-no-capture text-body-small text-on-surface-variant"
              data-testid="movement-effect-separated-note"
            >
              {{ note.key | transloco: note.params }}
            </p>
          }
          @if (view.pendingKey; as key) {
            <p class="text-on-surface-variant">{{ key | transloco }}</p>
          }
          @for (line of view.accounts; track line.key) {
            <p
              class="ph-no-capture tabular-nums"
              [class.text-pulpe-amber]="line.isNegative"
              data-testid="movement-effect-account"
            >
              {{ line.textKey | transloco: line.params }}
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class MovementEffectBlock {
  readonly #baseCurrency = inject(UserSettingsStore).currency;
  readonly #locale = inject(LOCALE_ID);

  /** Flag off: the form passes `null` and the block stays empty. */
  readonly effect = input<MovementEffect | null>(null);
  /** The template's starting disponible, for a template line (no account line). */
  readonly templateEffect = input<AvailableEffect | null>(null);
  readonly isIncome = input(false);
  /** Name of the selected primary account when separated from the budget (PUL-396). */
  readonly separatedAccountName = input<string | null>(null);
  /** Target budget month label when the movement lands in a chosen month (cross-side transfer). */
  readonly monthLabel = input<string | null>(null);

  protected readonly blockId = MOVEMENT_EFFECT_BLOCK_ID;

  protected readonly view = computed(() => {
    const effect = this.effect();
    const available = effect?.available ?? this.templateEffect();
    const separatedName = this.separatedAccountName();
    // Shown as soon as the account is chosen, before any amount, unless the
    // movement does move « Disponible à dépenser ».
    const separatedNote =
      separatedName && (!available || available.delta === 0)
        ? {
            key: this.isIncome()
              ? 'movementEffect.separatedNote.income'
              : 'movementEffect.separatedNote.other',
            params: { name: separatedName },
          }
        : null;
    if (!available) {
      return separatedNote
        ? {
            monthLabel: null,
            verdict: null,
            separatedNote,
            pendingKey: null,
            accounts: [],
          }
        : null;
    }
    const base = this.#baseCurrency();
    const direction =
      available.delta < 0 ? 'down' : available.delta > 0 ? 'up' : 'same';
    return {
      monthLabel: this.monthLabel(),
      verdict: {
        moves: direction !== 'same',
        key: (effect ? VERDICT_KEYS : TEMPLATE_VERDICT_KEYS)[direction],
        params: {
          amount: formatEffectFigure(Math.abs(available.delta), base, base),
        },
        figures: {
          before: formatEffectFigure(available.before, base, base),
          after: formatEffectFigure(available.after, base, base),
        },
      },
      separatedNote,
      pendingKey:
        effect?.onceChecked && effect.accounts.length > 0
          ? this.isIncome()
            ? 'movementEffect.onceIncome'
            : 'movementEffect.oncePointed'
          : null,
      accounts: (effect?.accounts ?? []).map((account) => {
        const owed = account.direction === 'owe';
        // A transfer an entry already holds moves nothing: no figures, only where it is.
        const included = account.includedIn !== undefined;
        return {
          key: account.accountId,
          textKey: included
            ? 'movementEffect.included'
            : owed
              ? 'movementEffect.debt'
              : 'movementEffect.account',
          ariaKey: included
            ? 'movementEffect.included'
            : owed
              ? 'movementEffect.aria.debt'
              : 'movementEffect.aria.account',
          isNegative: account.after < 0,
          params: {
            name: account.name,
            before: formatEffectFigure(account.before, account.currency, base),
            after: formatEffectFigure(account.after, account.currency, base),
            date: account.includedIn
              ? formatEntryDate(account.includedIn, this.#locale)
              : '',
          },
        };
      }),
    };
  });
}

/** The number alone in the base currency, with its code in another (« 1 000 EUR »); a negative gets a minus sign. */
export function formatEffectFigure(
  value: number,
  currency: SupportedCurrency,
  base: SupportedCurrency,
): string {
  const { numberLocale } = CURRENCY_CONFIG[currency];
  const digits = hasCents(value) ? '1.2-2' : '1.0-0';
  const number = formatNumber(Math.abs(value), numberLocale, digits);
  const text = currency === base ? number : `${number} ${currency}`;
  return value < 0 ? `−${text}` : text;
}
