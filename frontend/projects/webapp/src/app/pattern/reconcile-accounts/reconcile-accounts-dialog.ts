import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
  type ElementRef,
  type Signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { cachedMutation } from 'ngx-ziflux';
import {
  accountChoices,
  accountsHeldOn,
  ANALYTICS_EVENTS,
  parseAccountAmount,
  partlySpentBudgetLines,
  type Asset,
  type AssetCategory,
  type BudgetLine,
  type EarlierSeparatedMonth,
  type NetWorth,
  type SeparatedAccountMovements,
  type SupportedCurrency,
  type Transaction,
} from 'pulpe-shared';
import { filter, firstValueFrom, merge } from 'rxjs';

import { PostHogService } from '@core/analytics/posthog';
import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { AssetApi } from '@core/asset/asset-api';
import { readNetWorth } from '@core/asset/net-worth';
import { BudgetApi } from '@core/budget/budget-api';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { UserSettingsStore } from '@core/user-settings';
import { LoadingButton } from '@ui/loading-button';
import type { GuideSource } from './reconcile-guide.model';
import { valuesNoticeOutcome } from './reconcile-values-notice';
import { ReconcileGuide } from './reconcile-guide';
import {
  isEmptyPlan,
  planAccountLinks,
  type AccountLinkPlan,
} from './reconcile-account-links';
import {
  ReconcileAccountsStep,
  summarizeRows,
  type AccountRow,
} from './reconcile-accounts-step';
import {
  AMOUNT_SLOT,
  buildComparison,
  money,
  ReconcileCompareStep,
  type SuggestionRow,
  type TouchedRow,
} from './reconcile-compare-step';
import { readFreeAccounts, saveFreeAccounts } from './reconcile-free-accounts';
import {
  ReconcileReasonsSheet,
  type ReasonsSheetChoice,
  type ReasonsSheetData,
} from './reconcile-reasons-sheet';
import {
  ReconcileSeparatedSheet,
  type SeparatedSheetData,
} from './reconcile-separated-sheet';
import { ReconcileSheet } from './reconcile-sheet';

/** The viewed month, as the page already computes it. */
export interface RealizedPosition {
  /** The checked balance, rollover included. */
  readonly balance: number;
  /** « Disponible à dépenser ». */
  readonly available: number;
}

export interface ReconciliationAdjustment {
  readonly name: string;
  readonly kind: 'income' | 'expense';
  readonly amount: number;
}

/** The month's prévisions and movements, as the page holds them. */
export interface ReconcileLedger {
  readonly budgetLines: BudgetLine[];
  readonly transactions: Transaction[];
  /** Each separated account's movements of the month: the chosen ones are offered for pointing. */
  readonly separatedAccounts: SeparatedAccountMovements[];
}

/** A movement or a prévision of the month the dialog opened on. */
export type CheckTarget = Pick<SuggestionRow, 'source' | 'id'>;

/** What the reconciliation reads from « Mon patrimoine ». */
export interface ReconcileNetWorth {
  /** The budget side's active items, own and owe, in the budget's currency, followed or not. */
  readonly items: readonly Asset[];
  /** What « Choisir » offers: the separated own accounts, active, in the budget's currency. */
  readonly separated: readonly Asset[];
  readonly categories: readonly AssetCategory[];
}

/** Both lists come from the shared function: no screen filters on its own. */
export function toReconcileNetWorth(
  netWorth: NetWorth,
  currency: SupportedCurrency,
): ReconcileNetWorth {
  const { own, owe, separated } = accountChoices(netWorth.assets, {
    list: 'reconcile',
    currency,
  });
  return {
    categories: netWorth.categories,
    items: [...own, ...owe],
    separated,
  };
}

export interface ReconcileAccountsDialogData {
  /**
   * Read live, so a refresh landing mid-flow moves the comparison with it.
   * `null` once the page no longer holds the month the dialog opened on.
   */
  readonly realized: Signal<RealizedPosition | null>;
  /** Read live like `realized`: a row checked in this comparison stays listed with its real state. */
  readonly ledger: Signal<ReconcileLedger | null>;
  /** Settles once the check is in or refused; on refusal the page says why. */
  readonly checkItem: (target: CheckTarget) => Promise<void>;
  /** Same contract as `checkItem`, for a row checked during this comparison. */
  readonly uncheckItem: (target: CheckTarget) => Promise<void>;
  readonly currency: Signal<SupportedCurrency>;
  /** The compared month: its earlier separated movements are read from it. */
  readonly budgetId: string;
  readonly period: { readonly month: number; readonly year: number };
  /** `true` once the entry is written; on refusal the page says why. */
  readonly recordAdjustment: (
    adjustment: ReconciliationAdjustment,
  ) => Promise<boolean>;
  readonly viewItemsToCheck: () => void;
  /**
   * Resolved before the dialog opens: its rows are built once from the
   * followed accounts, never re-read. `null` when the feature is off.
   */
  readonly netWorth: ReconcileNetWorth | null;
  /** First open on this device: the guide comes before step 1. */
  readonly showGuide: boolean;
}

const FREE_ROW = { kind: 'free' } as const;

type Step = 1 | 2;

@Component({
  selector: 'pulpe-reconcile-accounts-dialog',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslocoPipe,
    LoadingButton,
    ReconcileAccountsStep,
    ReconcileCompareStep,
    ReconcileGuide,
  ],
  templateUrl: './reconcile-accounts-dialog.html',
  styleUrl: './reconcile-accounts-dialog.scss',
  host: {
    class: 'pulpe-reconcile-dialog',
    '[class.guide-open]': 'guideSource() !== null',
    '[class.notice-open]': 'valuesNotice() !== null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReconcileAccountsDialog {
  readonly #dialogRef = inject(MatDialogRef<ReconcileAccountsDialog>);
  readonly #postHog = inject(PostHogService);
  readonly #assetApi = inject(AssetApi);
  readonly #budgetApi = inject(BudgetApi);
  readonly #storage = inject(StorageService);
  readonly #snackBar = inject(MatSnackBar);
  readonly #apiErrorLocalizer = inject(ApiErrorLocalizer);
  readonly #transloco = inject(TranslocoService);
  readonly #userSettings = inject(UserSettingsStore);
  readonly #sheet = inject(ReconcileSheet);
  readonly #injector = inject(Injector);
  readonly #destroyRef = inject(DestroyRef);
  protected readonly data =
    inject<ReconcileAccountsDialogData>(MAT_DIALOG_DATA);

  private readonly scrollContent =
    viewChild<ElementRef<HTMLElement>>('scrollContent');
  private readonly accountsStep = viewChild(ReconcileAccountsStep);
  private readonly noticeText =
    viewChild<ElementRef<HTMLElement>>('noticeText');

  protected readonly step = signal<Step>(1);
  // The guide is a view of this dialog, not another one: the steps below keep
  // their rows and amounts while it shows, and « ? » can replay it from any step.
  protected readonly guideSource = signal<GuideSource | null>(
    this.data.showGuide ? 'auto' : null,
  );
  // Last page of the first comparison on this device, for who followed an account before it.
  protected readonly valuesNotice = signal<
    'withDefault' | 'withoutDefault' | null
  >(null);
  readonly #items = this.data.netWorth?.items ?? [];
  readonly #followed = this.#items.filter((asset) => asset.inPulpe);
  // Read again after each pointing or choice: a separated account's value moves with it.
  readonly #separated = signal(this.data.netWorth?.separated ?? []);
  // One-off: never stored. A balance starting to be compared (a row counts once
  // its amount is valid) chooses the accounts held on it, one leaving drops
  // them; « Choisir » and « Oui, le retirer » stick in between.
  readonly #chosenIds = signal<readonly string[]>([]);
  #knownRowAssetIds = new Set<string>();
  // What is left to point on the chosen accounts in the months before; empty when the read fails.
  readonly #earlier = signal<readonly EarlierSeparatedMonth[]>([]);
  protected readonly chosen = computed(() =>
    this.#separated().filter(({ id }) => this.#chosenIds().includes(id)),
  );
  protected readonly chosenNames = computed(() =>
    this.chosen()
      .map(({ name }) => name)
      .join(', '),
  );
  protected readonly isSeparatedOffered = computed(
    () => this.#separated().length > 0,
  );
  // Mon patrimoine's followed items, then the free names remembered on this
  // device (amounts empty), else one blank row to type in.
  protected readonly accounts = signal<AccountRow[]>(
    this.#initialRows().map((row, id) => ({ ...row, id })),
  );
  // Saving targets of this month never offer themselves: a comparison is about spending.
  protected readonly offers = computed(() => {
    const saving = new Set(
      (this.data.ledger()?.budgetLines ?? []).flatMap((line) =>
        line.kind === 'saving' && line.assetId ? [line.assetId] : [],
      ),
    );
    return this.#items.filter((asset) => !saving.has(asset.id));
  });
  readonly #writeLinks = cachedMutation<AccountLinkPlan, true>({
    cache: this.#assetApi.cache,
    invalidateKeys: () => [['assets']],
    mutationFn: async (plan) => {
      for (const [ids, inPulpe] of [
        [plan.links, true],
        [plan.unlinks, false],
      ] as const) {
        for (const id of ids) {
          await firstValueFrom(this.#assetApi.update$(id, { inPulpe }));
        }
      }
      return true as const;
    },
    // A write that stopped halfway still changed « Mon patrimoine ».
    onError: () => this.#assetApi.cache.invalidate(['assets']),
  });

  protected readonly summary = computed(() => summarizeRows(this.accounts()));

  // Taken at this comparison's first check: « trouvés » measures from
  // `compared`, and `realized` is struck once a check moves it. A figure that
  // moves without a check drops `compared` only: the next check restarts it.
  readonly #beforeChecks = signal<{
    readonly compared: number | null;
    readonly realized: number;
  } | null>(null);
  readonly #isDismissed = signal(false);
  // True once the suggestions showed: a check or uncheck then never changes the screen, only a button does.
  readonly #isOnList = signal(false);
  // Rows tapped in this comparison, with the place they held at the first tap.
  readonly #touched = signal<readonly TouchedRow[]>([]);
  protected readonly hasTouched = computed(() => this.#touched().length > 0);

  protected readonly comparison = computed(() => {
    const totalCents = this.summary().totalCents;
    const realized = this.data.realized();
    const ledger = this.data.ledger();
    if (totalCents === null || !realized || !ledger) return null;
    return buildComparison({
      onAccountsCents: totalCents,
      chosen: this.chosen(),
      offered: this.#separated(),
      separatedAccounts: ledger.separatedAccounts,
      earlier: this.#earlier(),
      period: this.data.period,
      currency: this.data.currency(),
      realizedBalance: realized.balance,
      available: realized.available,
      budgetLines: ledger.budgetLines,
      transactions: ledger.transactions,
      comparedBefore: this.#beforeChecks()?.compared ?? null,
      realizedBefore: this.#beforeChecks()?.realized ?? null,
      isDismissed: this.#isDismissed(),
      isOnList: this.#isOnList(),
      touched: this.#touched(),
      payDayOfMonth: this.#userSettings.payDayOfMonth(),
      today: new Date(),
    });
  });

  // Offered even when the card is the only account: removing it then goes back to step 1.
  protected readonly oweTotal = computed(() => {
    const { hasOwe, oweCents } = this.summary();
    return hasOwe && (this.comparison()?.gap ?? 0) < 0 ? oweCents / 100 : null;
  });

  // One check at a time: the gap and the suggestions move with each one.
  protected readonly checkingId = signal<string | null>(null);
  // The write is out: every exit waits for it, so nothing the user typed can
  // disappear behind a write that lands anyway.
  protected readonly isRecording = signal(false);
  // The last re-read of the separated accounts' values failed: the gap may be off.
  readonly #isReadFailed = signal(false);
  // A failure only matters while an account is chosen: un-choosing hides it,
  // choosing again re-reads.
  protected readonly isSeparatedStale = computed(
    () => this.#isReadFailed() && this.chosen().length > 0,
  );
  // A re-read of the separated accounts is out: a second write or read would race it.
  readonly #isReading = signal(false);
  #lastReadId = 0;
  protected readonly isBusy = computed(
    () => this.isRecording() || this.checkingId() !== null || this.#isReading(),
  );
  // A comparison was completed in this dialog: the accounts it ends with are
  // followed once, as it ends, with the rows as they are then.
  #isDone = false;
  readonly #isHeadingToFocus = signal(false);

  constructor() {
    merge(
      this.#dialogRef.backdropClick(),
      this.#dialogRef
        .keydownEvents()
        // A held key repeats: only the first press leaves the replayed guide.
        .pipe(filter((event) => event.key === 'Escape' && !event.repeat)),
    )
      .pipe(takeUntilDestroyed())
      // Replayed from « ? »: leaving is going back to the step, not abandoning the comparison.
      .subscribe(() =>
        this.guideSource() === 'help' ? this.leaveGuide() : this.close(),
      );

    // A balance row gained or lost an account: what that account holds is
    // chosen or dropped with it.
    effect(() => {
      const next = new Set(
        this.accounts().flatMap(({ account, amountText }) =>
          account.kind === 'asset' &&
          parseAccountAmount(amountText).status === 'valid'
            ? [account.id]
            : [],
        ),
      );
      const previous = this.#knownRowAssetIds;
      this.#knownRowAssetIds = next;
      const added = [...next].filter((id) => !previous.has(id));
      const removed = [...previous].filter((id) => !next.has(id));
      untracked(() => {
        const heldOn = (ids: string[]) =>
          accountsHeldOn(this.#separated(), ids).map(({ id }) => id);
        const chosenIds = this.#chosenIds();
        const gained = heldOn(added).filter((id) => !chosenIds.includes(id));
        const lost = heldOn(removed);
        if (gained.length === 0 && lost.length === 0) return;
        this.#chosenIds.update((ids) => [
          ...ids.filter((id) => !lost.includes(id)),
          ...gained,
        ]);
        // Un-choosing, or a balance holding an account already chosen, moves no value: only a newly chosen one is read.
        if (gained.length > 0) void this.#readSeparated();
      });
    });

    if (this.isSeparatedOffered()) void this.#readEarlier();

    effect(() => {
      if (this.step() === 2 && this.comparison()?.screen === 'suggestions') {
        this.#isOnList.set(true);
      }
    });

    // The page no longer holds the month this dialog opened on: nothing is left
    // to hold the accounts against, so it closes — once a write already out
    // has settled, on the month it was aimed at.
    effect(() => {
      if (this.data.realized() === null && !this.#isDone) this.close();
    });

    // The content is swapped under a button that stays put, so without this a
    // screen reader hears nothing change. The step's heading takes the focus
    // once it shows.
    afterRenderEffect(() => {
      if (!this.#isHeadingToFocus()) return;
      const content = this.scrollContent()?.nativeElement;
      const heading = content?.querySelector<HTMLElement>('.step-heading');
      if (!content || !heading) return;
      this.#isHeadingToFocus.set(false);
      content.scrollTo?.({ top: 0 });
      heading.focus({ preventScroll: true });
    });
  }

  // The typed balances: « sur ce compte » for one, « sur un de ces comptes » for several.
  protected readonly balanceRows = computed(
    () =>
      this.accounts().filter(
        ({ side, amountText }) =>
          side === 'own' && parseAccountAmount(amountText).status === 'valid',
      ).length,
  );

  protected readonly canContinue = computed(() => this.summary().canContinue);

  protected readonly AMOUNT_SLOT = AMOUNT_SLOT;

  protected money(value: number): string {
    return money(value, this.data.currency());
  }

  protected abs(value: number): number {
    return Math.abs(value);
  }

  protected openGuide(): void {
    this.guideSource.set('help');
  }

  protected leaveGuide(): void {
    this.guideSource.set(null);
    this.#goTo(this.step());
  }

  // Each « Comparer » starts a comparison of its own.
  protected next(): void {
    if (!this.canContinue() || this.step() === 2) return;
    saveFreeAccounts(
      this.#storage,
      this.accounts().flatMap((row) =>
        row.account.kind === 'free'
          ? [{ name: row.label, side: row.side }]
          : [],
      ),
    );
    this.#beforeChecks.set(null);
    this.#isDismissed.set(false);
    this.#isOnList.set(false);
    this.#touched.set([]);
    this.#goTo(2);
  }

  #initialRows(): Omit<AccountRow, 'id'>[] {
    const rows: Omit<AccountRow, 'id'>[] = [
      ...this.#followed.map((asset) => ({
        label: asset.name,
        amountText: '',
        side: asset.direction,
        account: { kind: 'asset' as const, id: asset.id },
      })),
      ...readFreeAccounts(this.#storage).map(({ name, side }) => ({
        label: name,
        amountText: '',
        side,
        account: FREE_ROW,
      })),
    ];
    return rows.length > 0
      ? rows
      : [{ label: '', amountText: '', side: 'own', account: FREE_ROW }];
  }

  protected back(): void {
    if (this.isBusy()) return;
    this.#goTo(1);
  }

  #goTo(step: Step): void {
    this.step.set(step);
    this.#isHeadingToFocus.set(true);
  }

  // One write per comparison. A refusal leaves the screen as it was (the page
  // has already said why), so retrying is one press.
  protected async record(): Promise<void> {
    const view = this.comparison();
    if (
      !view ||
      view.gap === 0 ||
      this.isBusy() ||
      this.isSeparatedStale() ||
      this.#isDone
    )
      return;
    const kind = view.gap > 0 ? 'income' : 'expense';
    this.isRecording.set(true);
    try {
      const isRecorded = await this.data.recordAdjustment({
        name: this.#transloco.translate(
          'currentMonth.reconcile.compare.entryName',
        ),
        kind,
        amount: Math.abs(view.gap),
      });
      if (isRecorded) this.#complete(kind);
    } finally {
      this.isRecording.set(false);
    }
  }

  protected check(row: SuggestionRow): Promise<void> {
    return this.#toggle(row, true);
  }

  protected uncheck(row: SuggestionRow): Promise<void> {
    return this.#toggle(row, false);
  }

  async #toggle(row: SuggestionRow, isChecked: boolean): Promise<void> {
    const view = this.comparison();
    if (!view || this.isBusy()) return;
    this.checkingId.set(row.id);
    const isFirstTouch = !this.#touched().some(
      (entry) => entry.row.id === row.id,
    );
    this.#beforeChecks.update((before) => ({
      compared: before?.compared ?? view.compared,
      realized: before?.realized ?? view.realized,
    }));
    this.#touched.update((touched) =>
      touched.some((entry) => entry.row.id === row.id)
        ? touched
        : [
            ...touched,
            {
              row,
              index: Math.max(
                0,
                view.suggestions.findIndex(({ id }) => id === row.id),
              ),
            },
          ],
    );
    try {
      let isApplied: boolean;
      if (row.month !== null) {
        isApplied = await this.#toggleEarlier(row, isChecked);
      } else {
        await (isChecked
          ? this.data.checkItem(row)
          : this.data.uncheckItem(row));
        // On a refusal the page rolls the row back before resolving, so a row still in its old state means nothing was applied.
        isApplied =
          this.comparison()?.suggestions.find(({ id }) => id === row.id)
            ?.checked !== !isChecked;
      }
      // A refused first tap checked nothing: the footer must not read as « a line was checked ».
      if (!isApplied && isFirstTouch) {
        this.#touched.update((touched) =>
          touched.filter((entry) => entry.row.id !== row.id),
        );
      }
      if (row.month !== null && !isApplied) return;
      await this.#readSeparated();
    } finally {
      this.checkingId.set(null);
    }
  }

  // An earlier month's item is toggled by id, outside the page's month: its
  // state is the last write that went through, since the server's list only
  // holds what is still to point.
  async #toggleEarlier(
    { source, id }: SuggestionRow,
    isChecked: boolean,
  ): Promise<boolean> {
    try {
      if (source === 'budgetLine') {
        await firstValueFrom(this.#budgetApi.toggleBudgetLineCheck$(id));
      } else {
        await firstValueFrom(this.#budgetApi.toggleTransactionCheck$(id));
      }
    } catch (error: unknown) {
      this.#snackBar.open(
        isApiError(error)
          ? this.#apiErrorLocalizer.localizeApiError(error)
          : this.#transloco.translate('apiError.generic'),
        this.#transloco.translate('currentMonth.close'),
        // Top, so the toast stays clear of the full-height dialog's actions.
        { duration: 5000, verticalPosition: 'top' },
      );
      return false;
    }
    this.#touched.update((touched) =>
      touched.map((entry) =>
        entry.row.id === id
          ? { ...entry, row: { ...entry.row, checked: isChecked } }
          : entry,
      ),
    );
    for (const key of [
      ['budget', 'dashboard'],
      ['budget', 'details'],
    ]) {
      this.#budgetApi.cache.invalidate(key);
    }
    this.#earlier.update((months) =>
      months.map((month) => ({
        ...month,
        separatedAccounts: month.separatedAccounts.map((account) => ({
          ...account,
          budgetLines: account.budgetLines.filter((line) => line.id !== id),
          transactions: account.transactions.filter(
            (transaction) => transaction.id !== id,
          ),
        })),
      })),
    );
    await this.#readEarlier();
    return true;
  }

  // A failed read shows no earlier rows and blocks nothing.
  async #readEarlier(): Promise<void> {
    try {
      this.#earlier.set(
        await firstValueFrom(
          this.#budgetApi.earlierSeparatedMovements$(this.data.budgetId),
        ),
      );
    } catch {
      // Silent on purpose: the earlier rows are an extra, never a blocker.
    }
  }

  // « Oui, le retirer »: its money is on the compared account, so it is taken out like a chosen one.
  protected async takeGapMatch(id: string): Promise<void> {
    if (this.isBusy() || this.#chosenIds().includes(id)) return;
    this.#isOnList.set(false);
    this.#chosenIds.update((ids) => [...ids, id]);
    await this.#readSeparated();
  }

  // The separated accounts' values after a pointing or choosing: a pointing can move one, chosen or not,
  // so the deduction and « Oui, le retirer » follow it. A failed read keeps the old values but blocks
  // « Noter l'écart » once one is chosen: it would count the pointed movement a second time on the bank account.
  async #readSeparated(): Promise<void> {
    if (this.#separated().length === 0) return;
    // Two reads can overlap: only the last one started may answer.
    const read = ++this.#lastReadId;
    const isLatest = () => read === this.#lastReadId;
    this.#isReading.set(true);
    try {
      const separated = toReconcileNetWorth(
        await readNetWorth(this.#assetApi),
        this.data.currency(),
      ).separated;
      if (!isLatest()) return;
      this.#separated.set(separated);
      this.#isReadFailed.set(false);
    } catch {
      if (isLatest()) this.#isReadFailed.set(true);
    } finally {
      if (isLatest()) this.#isReading.set(false);
    }
  }

  protected async retryReadSeparated(): Promise<void> {
    if (this.isBusy()) return;
    await this.#readSeparated();
  }

  protected async chooseSeparated(): Promise<void> {
    if (this.isBusy()) return;
    const ids = await this.#sheet.open<
      ReconcileSeparatedSheet,
      SeparatedSheetData,
      readonly string[]
    >(
      ReconcileSeparatedSheet,
      {
        accounts: this.#separated(),
        chosenIds: this.#chosenIds(),
        currency: this.data.currency(),
      },
      this.#transloco.translate(
        'currentMonth.reconcile.accounts.separated.title',
      ),
      this.#destroyRef,
    );
    if (!ids) return;
    this.#chosenIds.set(ids);
    // The gap deducts the chosen accounts as they stand now.
    if (ids.length > 0) await this.#readSeparated();
  }

  // Both leave with the button that had the focus: the heading takes it.
  protected dismiss(): void {
    this.#isDismissed.set(true);
    this.#isOnList.set(false);
    this.#isHeadingToFocus.set(true);
  }

  #forgetFound(): void {
    this.#beforeChecks.update(
      (before) => before && { compared: null, realized: before.realized },
    );
  }

  protected removeOwe(): void {
    // The gap moves by this button, not by a check: the list no longer holds the screen.
    this.#isOnList.set(false);
    this.accounts.update((rows) => rows.filter((row) => row.side !== 'owe'));
    // The accounts total moved: what was found no longer measures against it.
    this.#forgetFound();
    // Nothing typed is left to compare: back to the balances, as on iOS.
    if (this.summary().totalCents === null) this.#goTo(1);
    else this.#isHeadingToFocus.set(true);
  }

  // [Terminer], « Laisser comme ça » and « Non, laisser comme ça ».
  protected leave(): void {
    if (this.comparison() && !this.isBusy()) this.#complete('none');
  }

  // « Voir les autres raisons »: the sheet only answers, the step does what
  // that answer does here.
  protected async showReasons(): Promise<void> {
    const view = this.comparison();
    const ledger = this.data.ledger();
    if (!view || !ledger || this.isBusy()) return;
    const [partly] = partlySpentBudgetLines(
      ledger.budgetLines,
      ledger.transactions,
    );
    const line = ledger.budgetLines.find(({ id }) => id === partly?.id);
    const choice = await this.#sheet.open<
      ReconcileReasonsSheet,
      ReasonsSheetData,
      ReasonsSheetChoice
    >(
      ReconcileReasonsSheet,
      {
        gap: view.gap,
        currency: this.data.currency(),
        hasOwe: this.summary().hasOwe,
        partlySpent:
          partly && line
            ? { ...partly, name: line.name, amount: line.amount }
            : null,
        note: view.note,
      },
      // An amount never goes into an attribute: the title keeps it, masked.
      this.#transloco.translate('currentMonth.reconcile.reasons.label'),
      this.#destroyRef,
    );
    switch (choice) {
      case 'addOwe':
        return this.addOwe();
      case 'reviewAccounts':
        return this.back();
      case 'leave':
        return this.leave();
      case 'noteIncome':
        // Kept by the heading while the entry is written, and after a refusal.
        this.#isHeadingToFocus.set(true);
        // The figures moved while the sheet was open: the amount it offered is
        // no longer the gap, or an item now explains it, so the person sees
        // the new comparison instead.
        if (
          this.comparison()?.gap !== view.gap ||
          this.comparison()?.screen !== view.screen
        ) {
          return;
        }
        return this.record();
      default:
        this.#isHeadingToFocus.set(true);
    }
  }

  // [Ajouter ce que je dois]: back to the balances, where step 1 adds the row and focuses its name.
  protected addOwe(): void {
    // A second press before step 1 renders would add a second row.
    if (this.step() !== 2 || this.isBusy()) return;
    this.step.set(1);
    afterNextRender(
      () => this.accountsStep()?.addRow({ kind: 'free', side: 'owe' }),
      { injector: this.#injector },
    );
  }

  // Once per dialog: the event, then the dialog ends with the followed accounts saved.
  #complete(kind: 'income' | 'expense' | 'none'): void {
    if (this.#isDone) return;
    this.#isDone = true;
    this.#postHog.captureEvent(
      ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_COMPLETED,
      { adjustment_kind: kind },
    );
    // Once, behind #isDone: a second plan would read links the first one already changed.
    void this.#saveLinks();
    const outcome = valuesNoticeOutcome({
      hasSeen:
        this.#storage.get<boolean>(
          STORAGE_KEYS.RECONCILE_VALUES_NOTICE_SEEN,
        ) === true,
      followedBefore:
        this.data.netWorth === null ? null : this.#followed.length > 0,
    });
    if (outcome !== 'none') {
      this.#storage.set(STORAGE_KEYS.RECONCILE_VALUES_NOTICE_SEEN, true);
    }
    if (outcome === 'show') {
      afterNextRender(() => this.noticeText()?.nativeElement.focus(), {
        injector: this.#injector,
      });
      this.valuesNotice.set(
        this.#userSettings.defaultAccountId() === null
          ? 'withoutDefault'
          : 'withDefault',
      );
      return;
    }
    this.#dialogRef.close();
  }

  // The reconciliation is done by the time this runs, so a failure changes
  // nothing about how the dialog ends: the rows are read before the first
  // await, and only a toast says the followed accounts were not kept.
  async #saveLinks(): Promise<void> {
    if (this.data.netWorth === null) return;
    const plan = planAccountLinks(
      this.accounts(),
      this.#followed.map((asset) => asset.id),
    );
    if (isEmptyPlan(plan) || (await this.#writeLinks.mutate(plan))) return;
    this.#snackBar.open(
      this.#transloco.translate('currentMonth.reconcile.balancesNotSaved'),
      this.#transloco.translate('common.close'),
      { duration: 5000 },
    );
  }

  protected viewItemsToCheck(): void {
    this.close();
    this.data.viewItemsToCheck();
  }

  protected close(): void {
    if (this.isRecording()) return;
    this.#dialogRef.close();
  }
}
