import {
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatRippleModule } from '@angular/material/core';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { TranslocoPipe } from '@jsverse/transloco';
import { differenceInCalendarDays } from 'date-fns';
import { isAccountOffered, offersTransfer, type Asset } from 'pulpe-shared';
import { AppCurrencyPipe } from '@core/currency';
import { injectAssetHistoryPrefetch } from '@core/asset/asset-history';
import { UserSettingsStore } from '@core/user-settings';
import { Amount } from '@ui/amount/amount';
import { formatEntryDate } from '@core/date/entry-date';
import { NetWorthStore } from '../services/net-worth-store';

export type AssetRowAction =
  | 'open'
  | 'edit'
  | 'transfer'
  | 'archive'
  | 'unarchive'
  | 'delete'
  | 'setDefault'
  | 'unsetDefault';

export interface AssetRowEvent {
  asset: Asset;
  action: AssetRowAction;
}

const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;

@Component({
  selector: 'pulpe-net-worth-asset-row',
  host: {
    class:
      'relative flex flex-wrap items-center border-t border-outline-variant pr-2',
    'data-testid': 'asset-row',
  },
  imports: [
    MatButtonModule,
    MatRippleModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    TranslocoPipe,
    Amount,
  ],
  providers: [AppCurrencyPipe],
  template: `
    <!-- The open button, the « Par défaut » badge and the menu are siblings: a button never holds a button. -->
    <div class="summary">
      <!-- Never narrower than a few letters: with large text the amount wraps below instead. -->
      <span class="flex flex-wrap items-center gap-2 min-w-[8ch] flex-1">
        @if (asset().archivedAt) {
          <span
            class="ph-no-capture min-w-0 truncate text-body-large font-semibold"
            data-testid="asset-row-name"
            >{{ asset().name }}</span
          >
        } @else {
          <!-- Its ::after stretches over the whole row, so a tap anywhere opens the account. -->
          <button
            type="button"
            #open
            class="open min-w-[8ch]"
            [disabled]="store.isSaving()"
            (click)="emit('open')"
            (pointerenter)="prefetchDetail()"
            (focus)="prefetchDetail()"
            data-testid="asset-row-open-button"
          >
            <span
              class="ph-no-capture min-w-0 truncate text-body-large font-semibold"
              data-testid="asset-row-name"
              >{{ asset().name }}</span
            >
          </button>
          <span
            matRipple
            [matRippleTrigger]="open"
            class="pointer-events-none absolute inset-0"
          ></span>
        }
        @if (isDefault()) {
          <button
            type="button"
            class="chip chip-default chip-action"
            [disabled]="store.isSaving()"
            [attr.aria-label]="
              'netWorth.account.defaultBadgeAction' | transloco
            "
            (click)="emit('unsetDefault')"
            data-testid="asset-default-chip"
          >
            {{ 'netWorth.account.defaultBadge' | transloco }}
          </button>
        }
        @if (asset().separatedFromBudget) {
          <span class="chip chip-default" data-testid="asset-separated-chip">{{
            'budget.separatedAccount.badge' | transloco
          }}</span>
        }
        @if (isOverdraft()) {
          <span class="chip chip-amber" data-testid="asset-overdraft-chip">{{
            'netWorth.overdraft' | transloco
          }}</span>
        }
      </span>

      <span class="block text-right">
        <span
          class="ph-no-capture block whitespace-nowrap text-title-medium font-bold tabular-nums"
          [class.text-financial-negative]="isDebt()"
          data-testid="asset-row-value"
        >
          <pulpe-amount
            [value]="asset().latestValue"
            [currency]="asset().currency"
          />
        </span>
        @if (convertedCurrency(); as currency) {
          <span
            class="ph-no-capture block text-body-small text-on-surface-variant tabular-nums"
            data-testid="asset-row-converted"
          >
            @if (asset().convertedValue !== null) {
              ≈
              <pulpe-amount
                [value]="asset().convertedValue"
                [currency]="currency"
              />
            } @else if (!asset().archivedAt) {
              {{ 'netWorth.excluded' | transloco }}
            }
          </span>
        }
      </span>
      <!-- Under the whole row: beside the amount, it would wrap on a phone. -->
      <span
        class="ph-no-capture block w-full text-body-small text-on-surface-variant"
        data-testid="asset-row-meta"
      >
        @if (sinceEntry(); as since) {
          @if (categoryName(); as category) {
            {{
              'netWorth.sinceEntryDebt'
                | transloco
                  : { category, amount: since.amount, date: since.date }
            }}
          } @else {
            {{ 'netWorth.sinceEntry' | transloco: since }}
          }
        } @else if (categoryName(); as category) {
          {{
            'netWorth.updatedDebt'
              | transloco: { category, when: updatedWhen() }
          }}
        } @else {
          {{ 'netWorth.updated' | transloco: { when: updatedWhen() } }}
        }
        <!-- A followed account says where its balance comes from, in the same breath. -->
        @if (asset().inPulpe) {
          <span data-testid="asset-linked-note">{{
            'netWorth.linkedSuffix' | transloco
          }}</span>
        }
      </span>
    </div>

    <button
      matIconButton
      [matMenuTriggerFor]="menu"
      [disabled]="store.isSaving()"
      [attr.aria-label]="
        'netWorth.menu.actions' | transloco: { name: asset().name }
      "
      class="menu-button"
      data-testid="asset-row-menu-button"
    >
      <mat-icon>more_vert</mat-icon>
    </button>
    <mat-menu #menu="matMenu">
      @if (asset().archivedAt) {
        <button
          mat-menu-item
          (click)="emit('unarchive')"
          data-testid="asset-unarchive-action"
        >
          <mat-icon>unarchive</mat-icon>
          <span>{{ 'netWorth.menu.unarchive' | transloco }}</span>
        </button>
      } @else {
        <button
          mat-menu-item
          (click)="emit('edit')"
          data-testid="asset-edit-action"
        >
          <mat-icon>edit</mat-icon>
          <span>{{ 'netWorth.menu.edit' | transloco }}</span>
        </button>
        @if (offersTransfer()) {
          <button
            mat-menu-item
            (click)="emit('transfer')"
            data-testid="asset-transfer-action"
          >
            <mat-icon>swap_horiz</mat-icon>
            <span>{{ 'netWorth.transfer.action' | transloco }}</span>
          </button>
        }
        <!-- The default account of the budget: one at a time; the badge takes it off again. -->
        @if (canBeDefault() && !isDefault()) {
          <button
            mat-menu-item
            (click)="emit('setDefault')"
            data-testid="asset-default-action"
          >
            <mat-icon>star_border</mat-icon>
            <span>{{ 'netWorth.menu.setDefault' | transloco }}</span>
          </button>
        }
        <button
          mat-menu-item
          (click)="emit('archive')"
          data-testid="asset-archive-action"
        >
          <mat-icon>archive</mat-icon>
          <span class="menu-label">
            {{ 'netWorth.menu.archive' | transloco }}
            <span class="menu-hint" data-testid="asset-archive-hint">{{
              'netWorth.menu.archiveHint' | transloco
            }}</span>
          </span>
        </button>
      }
      <mat-divider />
      <button
        mat-menu-item
        class="warn-theme"
        (click)="emit('delete')"
        data-testid="asset-delete-action"
      >
        <mat-icon>delete</mat-icon>
        <span class="menu-label">
          {{ 'netWorth.menu.delete' | transloco }}
          <span class="menu-hint" data-testid="asset-delete-hint">{{
            'netWorth.menu.deleteHint' | transloco
          }}</span>
        </span>
      </button>
    </mat-menu>
  `,
  styles: `
    .summary {
      display: flex;
      min-width: 0;
      flex: 1;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.125rem 0.75rem;
      padding: 0.75rem 0.25rem 0.75rem 1.25rem;
      text-align: left;
      color: inherit;
    }
    .open {
      display: inline-flex;
      max-width: 100%;
      cursor: pointer;
      text-align: left;
      color: inherit;
    }
    .open::after {
      content: '';
      position: absolute;
      inset: 0;
    }
    @media (hover: hover) {
      :host:hover:has(.open:enabled) {
        background: color-mix(
          in srgb,
          var(--mat-sys-on-surface) 8%,
          transparent
        );
      }
    }
    :host:has(.open:focus-visible) {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    .open:focus-visible {
      outline: none;
    }
    .menu-button,
    .chip-action {
      position: relative;
      z-index: 1;
    }
    /* A badge is small: its hit area reaches past the pill, without covering the name. */
    .chip-action {
      cursor: pointer;
    }
    .chip-action::before {
      content: '';
      position: absolute;
      inset: -0.5rem -0.25rem;
    }
    .chip-action:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 2px;
    }
    .menu-label {
      display: block;
      white-space: normal;
    }
    .menu-hint {
      display: block;
      margin-top: 0.125rem;
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .chip {
      border: 0;
      border-radius: 9999px;
      padding: 0.125rem 0.5rem;
      font-size: 0.6875rem;
      font-weight: 600;
    }
    .chip-default {
      background: var(--mat-sys-secondary-container);
      color: var(--mat-sys-on-secondary-container);
    }
    .chip-amber {
      background: var(--pulpe-amber-container);
      color: var(--pulpe-amber-on-container);
    }
  `,
})
export class NetWorthAssetRow {
  protected readonly store = inject(NetWorthStore);
  readonly #defaultAccountId = inject(UserSettingsStore).defaultAccountId;
  readonly #locale = inject(LOCALE_ID);
  readonly #currencyPipe = inject(AppCurrencyPipe);
  readonly #prefetchHistory = injectAssetHistoryPrefetch();
  readonly #relativeTime = new Intl.RelativeTimeFormat(this.#locale, {
    numeric: 'auto',
  });

  readonly asset = input.required<Asset>();
  /** The meta line names the Type, for the lists that mix several. */
  readonly showCategory = input(false);
  readonly action = output<AssetRowEvent>();

  /** What the server converted to, `null` when it is the account's own currency. */
  protected readonly convertedCurrency = computed(() => {
    const base = this.store.totals()?.baseCurrency;
    return base === this.asset().currency ? null : base;
  });
  protected readonly categoryName = computed(() =>
    this.showCategory()
      ? this.store.categories().find(({ id }) => id === this.asset().categoryId)
          ?.name
      : null,
  );
  /** The account new movements start on (CA47): shows the badge and flips the menu entry. */
  protected readonly isDefault = computed(
    () => this.asset().id === this.#defaultAccountId(),
  );

  protected readonly offersTransfer = computed(() =>
    offersTransfer(this.store.assets(), this.asset().id),
  );

  protected readonly canBeDefault = computed(() =>
    isAccountOffered(
      [this.asset()],
      { list: 'defaultAccount' },
      this.asset().id,
    ),
  );

  // An overdrawn `own` account is counted on the debts side by the API.
  protected readonly isOverdraft = computed(
    () => this.asset().direction === 'own' && this.asset().latestValue < 0,
  );
  protected readonly isDebt = computed(
    () => this.asset().direction === 'owe' || this.isOverdraft(),
  );

  /** What was checked since my last entry, e.g. « +500 CHF depuis ta saisie du 3 novembre ». */
  protected readonly sinceEntry = computed(() => {
    const { latestValue, recordedValue, latestRecordedAt, currency } =
      this.asset();
    const deltaCents =
      Math.round(latestValue * 100) - Math.round(recordedValue * 100);
    if (deltaCents === 0) return null;
    const amount = `${deltaCents < 0 ? '−' : '+'}${this.#currencyPipe.transform(
      Math.abs(deltaCents) / 100,
      currency,
    )}`;
    const date = formatEntryDate(latestRecordedAt, this.#locale);
    return { amount, date };
  });

  protected readonly updatedWhen = computed(() => {
    const days = differenceInCalendarDays(
      new Date(),
      new Date(this.asset().latestRecordedAt),
    );
    if (days >= DAYS_PER_YEAR) {
      return this.#relativeTime.format(
        -Math.floor(days / DAYS_PER_YEAR),
        'year',
      );
    }
    if (days >= DAYS_PER_MONTH) {
      return this.#relativeTime.format(
        -Math.floor(days / DAYS_PER_MONTH),
        'month',
      );
    }
    return this.#relativeTime.format(-days, 'day');
  });

  protected prefetchDetail(): void {
    this.#prefetchHistory(this.asset().id);
  }

  protected emit(action: AssetRowAction): void {
    this.action.emit({ asset: this.asset(), action });
  }
}
