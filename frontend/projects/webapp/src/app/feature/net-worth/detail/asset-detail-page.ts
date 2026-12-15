import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  input,
  LOCALE_ID,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  offersTransfer,
  type AssetHistoryTransfer,
  type SupportedCurrency,
} from 'pulpe-shared';
import { AppCurrencyPipe } from '@core/currency';
import { Amount } from '@ui/amount/amount';
import { ROUTES } from '@core/routing';
import { UserSettingsStore } from '@core/user-settings';
import { BaseLoading } from '@ui/loading';
import { StateCard } from '@ui/state-card/state-card';
import { transferLabelKey } from '../components/transfer-label';
import { formatEntryDate } from '@core/date/entry-date';
import { NetWorthDialogService } from '../services/net-worth-dialog.service';
import { NetWorthStore } from '../services/net-worth-store';
import { injectWriteAttempt } from '../services/write-attempt';
import { AssetHistoryStore } from './asset-history-store';

type DetailViewState = 'loading' | 'error' | 'notFound' | 'ready';

/**
 * One asset and everything that made its value: my entries and the movements
 * I checked, newest first, as the server computed them. Nothing is summed here.
 */
@Component({
  selector: 'pulpe-asset-detail-page',
  imports: [
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslocoPipe,
    BaseLoading,
    StateCard,
    Amount,
  ],
  providers: [AssetHistoryStore, AppCurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-w-0 flex-col gap-6" data-testid="asset-detail-page">
      <header class="flex min-w-0 items-center gap-2">
        <button
          matIconButton
          (click)="goBack()"
          [attr.aria-label]="'netWorth.detail.back' | transloco"
          data-testid="asset-detail-back-button"
        >
          <mat-icon>arrow_back</mat-icon>
        </button>
        <h1
          class="ph-no-capture min-w-0 flex-shrink break-words hyphens-auto page-title"
          data-testid="page-title"
        >
          <!-- Never an empty heading: before the asset loads, or when it is gone. -->
          {{ asset()?.name ?? ('pageTitle.netWorthAssetDetails' | transloco) }}
        </h1>
        @if (viewState() === 'ready') {
          <!-- An icon on a phone: the labelled button would leave the name a few letters. -->
          <!-- Wrapped: a Material button's own display beats a hiding utility. -->
          <div class="ml-auto flex shrink-0 gap-1 md:hidden">
            @if (offersTransfer()) {
              <button
                matIconButton
                [disabled]="
                  !netWorth.netWorth.hasValue() || netWorth.isSaving()
                "
                [attr.aria-label]="'netWorth.transfer.action' | transloco"
                (click)="onTransfer()"
                data-testid="asset-detail-transfer-icon-button"
              >
                <mat-icon>swap_horiz</mat-icon>
              </button>
            }
            <button
              matIconButton
              [disabled]="!netWorth.netWorth.hasValue() || netWorth.isSaving()"
              [attr.aria-label]="'netWorth.menu.edit' | transloco"
              (click)="onEdit()"
              data-testid="asset-detail-edit-icon-button"
            >
              <mat-icon>edit</mat-icon>
            </button>
          </div>
          <div class="ml-auto hidden shrink-0 gap-2 md:flex">
            <button
              matButton="outlined"
              [disabled]="!netWorth.netWorth.hasValue() || netWorth.isSaving()"
              (click)="onEdit()"
              data-testid="asset-detail-edit-button"
            >
              <mat-icon>edit</mat-icon>
              {{ 'netWorth.menu.edit' | transloco }}
            </button>
            @if (offersTransfer()) {
              <button
                matButton="outlined"
                [disabled]="
                  !netWorth.netWorth.hasValue() || netWorth.isSaving()
                "
                (click)="onTransfer()"
                data-testid="asset-detail-transfer-button"
              >
                <mat-icon>swap_horiz</mat-icon>
                {{ 'netWorth.transfer.action' | transloco }}
              </button>
            }
          </div>
        }
      </header>

      @switch (viewState()) {
        @case ('loading') {
          <pulpe-base-loading
            [message]="'common.loading' | transloco"
            size="large"
            testId="asset-detail-loading"
          />
        }
        @case ('notFound') {
          <pulpe-state-card
            variant="empty"
            [title]="'netWorth.detail.notFound' | transloco"
            [actionLabel]="'netWorth.detail.back' | transloco"
            (action)="goBack()"
            testId="asset-detail-not-found"
          />
        }
        @case ('error') {
          <pulpe-state-card
            variant="error"
            [title]="'common.error' | transloco"
            [message]="'netWorth.detail.loadError' | transloco"
            [actionLabel]="'common.retry' | transloco"
            (action)="history.reload()"
            testId="asset-detail-error"
          />
        }
        @default {
          <section
            class="flex flex-col gap-1"
            data-testid="asset-detail-summary"
          >
            @if (categoryName(); as category) {
              <p
                class="ph-no-capture m-0 text-label-large text-on-surface-variant"
                data-testid="asset-detail-type"
              >
                {{ category }}
              </p>
            }
            <p
              class="ph-no-capture m-0 text-display-small font-extrabold tabular-nums"
              [class.text-financial-negative]="isDebt()"
              data-testid="asset-detail-value"
            >
              @if (heroValue(); as hero) {
                {{ hero.sign
                }}<pulpe-amount
                  [value]="hero.amount"
                  [currency]="hero.currency"
                />
              }
            </p>
            @if (monthEnd(); as monthEnd) {
              <!-- A paragraph cannot carry an aria-label: the spoken sentence adds the condition. -->
              <p
                class="ph-no-capture m-0 text-body-medium text-on-surface-variant tabular-nums"
                data-testid="asset-detail-month-end"
              >
                <span aria-hidden="true">{{ monthEnd.text }}</span>
                <span class="sr-only">{{ monthEnd.label }}</span>
              </p>
            }
            <p
              class="ph-no-capture m-0 text-body-medium text-on-surface-variant"
              data-testid="asset-detail-last-entry"
            >
              {{ lastEntry() }}
            </p>
          </section>

          <section
            class="flex min-w-0 flex-col gap-3"
            aria-labelledby="asset-history-title"
          >
            <h2
              id="asset-history-title"
              class="m-0 text-title-large font-semibold"
            >
              {{ 'netWorth.detail.history' | transloco }}
            </h2>
            @if (isNothingSince()) {
              <p
                class="m-0 flex items-start gap-3 rounded-2xl bg-surface-container p-4 text-body-medium"
                data-testid="asset-detail-nothing-since"
              >
                <mat-icon aria-hidden="true">info</mat-icon>
                {{
                  'netWorth.detail.nothingSince'
                    | transloco: { date: lastEntryDate() }
                }}
              </p>
            }
            <ol
              class="m-0 overflow-hidden rounded-2xl bg-surface-container-low p-0"
              data-testid="asset-history-list"
            >
              @for (row of rows(); track row.key) {
                <li
                  class="entry"
                  [class.recorded]="row.isRecorded"
                  [class.superseded]="row.supersededDate !== null"
                  data-testid="asset-history-entry"
                >
                  @if (row.transfer; as transfer) {
                    <button
                      type="button"
                      class="row row-button"
                      (click)="onOpenTransfer(transfer)"
                      data-testid="asset-history-transfer-button"
                    >
                      <ng-container
                        [ngTemplateOutlet]="entryContent"
                        [ngTemplateOutletContext]="{ $implicit: row }"
                      />
                    </button>
                  } @else {
                    <div class="row">
                      <ng-container
                        [ngTemplateOutlet]="entryContent"
                        [ngTemplateOutletContext]="{ $implicit: row }"
                      />
                    </div>
                  }
                </li>
              }
            </ol>

            @if (history.isLoadingMore()) {
              <mat-progress-spinner
                class="self-center"
                mode="indeterminate"
                diameter="28"
                [attr.aria-label]="'common.loading' | transloco"
                data-testid="asset-history-loading-more"
              />
            } @else if (history.loadMoreFailed()) {
              <div
                class="flex flex-wrap items-center justify-center gap-2 text-body-medium text-on-surface-variant"
                role="alert"
                data-testid="asset-history-load-more-error"
              >
                {{ 'netWorth.detail.loadMoreError' | transloco }}
                <button matButton (click)="history.loadMore()">
                  {{ 'common.retry' | transloco }}
                </button>
              </div>
            } @else if (history.hasMore()) {
              <!-- Re-created after each page: a fresh observer fires even if it never left the screen. -->
              <div #sentinel class="h-px" aria-hidden="true"></div>
            }
          </section>
        }
      }
    </div>

    <ng-template #entryContent let-row>
      <!-- Never narrower than a few letters: with large text the amount wraps below instead. -->
      <span class="flex flex-1 flex-col">
        <span class="flex min-w-[8ch] items-center gap-2">
          @if (row.transfer) {
            <mat-icon
              class="shrink-0"
              role="img"
              [attr.aria-label]="'netWorth.transfer.icon' | transloco"
              >swap_horiz</mat-icon
            >
          }
          <span
            class="ph-no-capture break-words hyphens-auto text-body-large"
            [class.font-semibold]="row.isRecorded"
            data-testid="asset-history-label"
            >{{ row.label }}</span
          >
        </span>
        <span
          class="text-body-small text-on-surface-variant"
          data-testid="asset-history-date"
          >{{ row.date }}</span
        >
        @if (row.supersededDate; as date) {
          <span
            class="text-body-small text-on-surface-variant"
            data-testid="asset-history-superseded"
            >{{ 'netWorth.detail.superseded' | transloco: { date } }}</span
          >
        }
      </span>
      <span
        class="ph-no-capture ml-auto whitespace-nowrap text-title-small font-semibold tabular-nums"
        data-testid="asset-history-amount"
        >{{ row.sign
        }}<pulpe-amount [value]="row.amount" [currency]="row.currency" />{{
          row.amount === null ? '—' : ''
        }}</span
      >
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
    .entry {
      list-style: none;
    }
    .entry + .entry {
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1rem;
      padding: 0.75rem 1.25rem;
    }
    .row-button {
      width: 100%;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .row-button:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    .recorded {
      background: var(--mat-sys-surface-container);
    }
    .superseded {
      color: var(--mat-sys-on-surface-variant);
    }
    .superseded [data-testid='asset-history-amount'] {
      font-weight: 400;
    }
  `,
})
export default class AssetDetailPage {
  protected readonly history = inject(AssetHistoryStore);
  protected readonly netWorth = inject(NetWorthStore);
  readonly #dialogs = inject(NetWorthDialogService);
  readonly #router = inject(Router);
  readonly #transloco = inject(TranslocoService);
  readonly #currencyPipe = inject(AppCurrencyPipe);
  readonly #locale = inject(LOCALE_ID);
  readonly #settings = inject(UserSettingsStore);
  readonly #attempt = injectWriteAttempt();

  readonly id = input.required<string>();
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');

  protected readonly asset = this.history.asset;

  protected readonly viewState = computed<DetailViewState>(() => {
    if (this.history.isNotFound()) return 'notFound';
    if (this.asset()) return 'ready';
    return this.history.firstPage.status() === 'error' ? 'error' : 'loading';
  });

  protected readonly categoryName = computed(() => {
    const categoryId = this.asset()?.categoryId;
    return (
      this.netWorth.categories().find(({ id }) => id === categoryId)?.name ??
      null
    );
  });

  // An overdrawn `own` account reads as a debt, as on « Mon patrimoine ».
  protected readonly isDebt = computed(() => {
    const asset = this.asset();
    return !!asset && (asset.direction === 'owe' || asset.latestValue < 0);
  });

  protected readonly heroValue = computed(() => {
    const asset = this.asset();
    if (!asset) return null;
    return {
      sign: asset.latestValue < 0 ? '−' : '',
      amount: Math.abs(asset.latestValue),
      currency: asset.currency,
    };
  });

  protected readonly lastEntryDate = computed(() => {
    const asset = this.asset();
    return asset ? formatEntryDate(asset.latestRecordedAt, this.#locale) : '';
  });

  /** « Ta dernière saisie : 5’000 CHF, le 1er novembre », as the edit sheet says it. */
  protected readonly lastEntry = computed(() => {
    const asset = this.asset();
    if (!asset) return '';
    return this.#transloco.translate('netWorth.value.lastValue', {
      amount: this.#signed(asset.recordedValue, asset.currency, false),
      date: this.lastEntryDate(),
    });
  });

  /** « Fin novembre : 8’000 CHF », or nothing when nothing is to come this month. */
  protected readonly monthEnd = computed(() => {
    const asset = this.asset();
    const projection = this.history.monthEndProjection();
    if (!asset || !projection) return null;
    const params = {
      month: new Intl.DateTimeFormat(this.#locale, { month: 'long' }).format(
        new Date(projection.year, projection.month - 1, 1),
      ),
      amount: this.#signed(projection.value, asset.currency, false),
    };
    return {
      text: this.#transloco.translate('netWorth.detail.monthEnd', params),
      label: this.#transloco.translate(
        'netWorth.detail.monthEndAccessibility',
        params,
      ),
    };
  });

  protected readonly offersTransfer = computed(() => {
    const asset = this.asset();
    return !!asset && offersTransfer(this.netWorth.assets(), asset.id);
  });

  /** Newest first, so an entry on top means nothing was checked since it. */
  protected readonly isNothingSince = computed(
    () => this.history.entries()[0]?.type === 'snapshot',
  );

  protected readonly rows = computed(() => {
    const asset = this.asset();
    if (!asset) return [];
    const recorded = this.#transloco.translate('netWorth.detail.recorded');
    return this.history.entries().map((entry) => {
      const date = formatEntryDate(entry.at, this.#locale);
      // A prévision can come back in another period with the same id.
      const key = `${entry.type}:${entry.id}:${entry.at}`;
      if (entry.type === 'snapshot') {
        return {
          key,
          label: recorded,
          isRecorded: true,
          date,
          ...this.#entryAmount(entry.value, asset.currency, false),
          supersededDate: null,
          transfer: null,
        };
      }
      return {
        key,
        // A transfer names itself from its label, never from the French `name`.
        label: entry.transfer
          ? this.#transloco.translate(transferLabelKey(entry.transfer.label), {
              name: entry.transfer.label.name,
            })
          : entry.name,
        transfer: entry.transfer ?? null,
        isRecorded: false,
        date,
        // No rate for a foreign currency: the server could not convert it.
        ...this.#entryAmount(entry.effect, asset.currency, true),
        supersededDate: entry.supersededAt
          ? formatEntryDate(entry.supersededAt, this.#locale)
          : null,
      };
    });
  });

  constructor() {
    // Route id → store selection is an imperative sync, not derived state.
    toObservable(this.id)
      .pipe(takeUntilDestroyed())
      .subscribe((id) => this.history.setAssetId(id));

    // Loads the next page as the end of the list scrolls into view.
    effect((onCleanup) => {
      const sentinel = this.sentinel()?.nativeElement;
      if (!sentinel) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) void this.history.loadMore();
        },
        { rootMargin: '200px' },
      );
      observer.observe(sentinel);
      onCleanup(() => observer.disconnect());
    });
  }

  protected goBack(): void {
    void this.#router.navigate(['/', ROUTES.NET_WORTH]);
  }

  protected async onEdit(): Promise<void> {
    const asset = this.asset();
    if (!asset) return;
    await this.#dialogs.openEdit(
      asset,
      this.netWorth.categories(),
      this.netWorth.assets(),
      async (request) => {
        const isSaved = await this.#attempt(() =>
          this.netWorth.saveAsset(asset.id, request),
        );
        // The server clears the default account when it is set apart (CA5).
        if (isSaved && request.updates?.separatedFromBudget)
          this.#settings.reload();
        return isSaved;
      },
    );
  }

  protected async onTransfer(): Promise<void> {
    const asset = this.asset();
    if (asset) await this.#openTransfer({ fromId: asset.id });
  }

  protected async onOpenTransfer(
    transfer: AssetHistoryTransfer,
  ): Promise<void> {
    await this.#openTransfer({ transfer });
  }

  async #openTransfer(
    data: { fromId: string } | { transfer: AssetHistoryTransfer },
  ): Promise<void> {
    await this.#dialogs.openTransfer(data, (write) =>
      this.#attempt(() => this.netWorth.saveTransfer(write)),
    );
  }

  /** The real minus sign, as on the rows of « Mon patrimoine ». */
  #sign(value: number, withPlus: boolean): string {
    return value < 0 ? '−' : withPlus && value > 0 ? '+' : '';
  }

  #signed(
    value: number,
    currency: SupportedCurrency,
    withPlus: boolean,
  ): string {
    return `${this.#sign(value, withPlus)}${this.#currencyPipe.transform(Math.abs(value), currency)}`;
  }

  /** The sign stays outside `pulpe-amount`; no rate for a foreign currency gives a null value. */
  #entryAmount(
    value: number | null,
    currency: SupportedCurrency,
    withPlus: boolean,
  ) {
    return {
      sign: value === null ? '' : this.#sign(value, withPlus),
      amount: value === null ? null : Math.abs(value),
      currency,
    };
  }
}
