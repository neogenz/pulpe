import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  LOCALE_ID,
  signal,
} from '@angular/core';
import { FormField, form, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialog,
  MatDialogRef,
  MatDialogState,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import {
  accountsHeldOn,
  bankBalance,
  bankBreakdown,
  FEATURE_FLAGS,
  isAccountOffered,
  toCents,
  transferEffect,
  type Asset,
  type AssetBudgetImpact,
  type AssetCategory,
  type AssetDirection,
  type SupportedCurrency,
} from 'pulpe-shared';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { AppCurrencyPipe, CURRENCY_CONFIG } from '@core/currency';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { touchedFieldErrors } from '@core/validators';
import { UserSettingsStore } from '@core/user-settings';
import { formatEffectFigure } from '@pattern/movement-effect/movement-effect-block';
import { AccountPickerField } from '@pattern/account-picker/account-picker-field';
import { Amount } from '@ui/amount/amount';
import { CurrencyInput } from '@ui/currency-input';
import { ConfirmationDialog } from '@ui/dialogs/confirmation-dialog';
import { budgetImpactMessage } from './budget-impact-message';
import {
  buildAssetCreate,
  buildAssetEdit,
  creationSourceRequest,
  defaultCategoryKey,
  holdingAccountRequest,
  needsBudgetFundingAnswer,
  asksBudgetFunding,
  signedValue,
  MAX_TYPE_NAME_LENGTH,
  NEW_CATEGORY_PREFIX,
  OTHER_TYPE_KEY,
  STARTER_TYPE_KEYS,
  typeOptionsFor,
  type AssetFormValue,
} from './asset-form-dialog.schema';
import { formatEntryDate } from '@core/date/entry-date';
import { SeparatedGuideDialog } from './separated-guide-dialog';
import type {
  AssetCreateRequest,
  AssetEditRequest,
} from '../services/net-worth-store';
import type { SeparatedGuideSource } from './separated-guide.model';
import { DialogScrollEdges } from '@ui/dialogs/dialog-scroll-edges';

export interface AssetFormDialogData {
  categories: AssetCategory[];
  /** Every element, archived ones included: they tell which Types a direction uses. */
  assets: Asset[];
  /** Present when editing: direction and currency then stay read-only. */
  asset?: Asset;
  isFullScreen?: boolean;
  /** Writes the request; the form stays open, with what was typed, until it answers `true`. */
  save: (request: AssetCreateRequest | AssetEditRequest) => Promise<boolean>;
}

/** One sheet for an element: its name, its Type and its value of today. */
@Component({
  selector: 'pulpe-asset-form-dialog',
  imports: [
    DialogScrollEdges,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatSlideToggleModule,
    MatIconModule,
    MatRadioModule,
    TranslocoPipe,
    FormField,
    CurrencyInput,
    AccountPickerField,
    Amount,
  ],
  providers: [AppCurrencyPipe],
  host: { 'data-testid': 'asset-form-dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="flex items-start justify-between gap-2">
      <h2 mat-dialog-title class="text-headline-small">
        @if (asset(); as editing) {
          <span class="ph-no-capture">{{
            'netWorth.form.editTitle' | transloco: { name: editing.name }
          }}</span>
        } @else {
          {{ 'netWorth.form.createTitle' | transloco }}
        }
      </h2>
      @if (isFullScreen) {
        <button
          matIconButton
          class="mt-3 mr-3 shrink-0"
          [disabled]="isSaving()"
          [disabledInteractive]="true"
          (click)="cancel()"
          [attr.aria-label]="'common.close' | transloco"
          data-testid="asset-close-button"
        >
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
      }
    </header>

    <mat-dialog-content pulpeScrollEdges>
      <!-- pb-2: the checkbox touch target is taller than its box and would
           otherwise make the content scroll by a few pixels. -->
      <div class="flex flex-col gap-5 pt-4 pb-2">
        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          class="w-full"
        >
          <mat-label>{{ 'netWorth.form.name' | transloco }}</mat-label>
          <input
            matInput
            class="ph-no-capture"
            [formField]="assetForm.name"
            data-testid="asset-name-input"
          />
          @if (nameErrors().required) {
            <mat-error>{{
              'netWorth.form.nameRequired' | transloco
            }}</mat-error>
          }
        </mat-form-field>

        <mat-button-toggle-group
          class="w-full"
          [value]="model().direction"
          [disabled]="isEdit()"
          [attr.aria-label]="'netWorth.form.direction' | transloco"
          (change)="setDirection($event.value)"
          data-testid="asset-direction-toggle"
        >
          <mat-button-toggle value="own" class="flex-1">{{
            'netWorth.form.own' | transloco
          }}</mat-button-toggle>
          <mat-button-toggle value="owe" class="flex-1">{{
            'netWorth.form.owe' | transloco
          }}</mat-button-toggle>
        </mat-button-toggle-group>

        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          class="ph-no-capture w-full"
        >
          <mat-label>{{ 'netWorth.form.category' | transloco }}</mat-label>
          <mat-select
            [value]="model().categoryKey"
            (selectionChange)="setCategory($event.value)"
            data-testid="asset-category-select"
          >
            @for (category of typeOptions().used; track category.id) {
              <mat-option [value]="category.id">
                <span class="ph-no-capture">{{ category.name }}</span>
              </mat-option>
            }
            @for (name of typeOptions().suggestions; track name) {
              <mat-option [value]="newCategoryPrefix + name">{{
                name
              }}</mat-option>
            }
            <mat-option [value]="otherTypeKey">{{
              'netWorth.form.otherType' | transloco
            }}</mat-option>
          </mat-select>
        </mat-form-field>

        @if (isOtherType()) {
          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="w-full"
          >
            <mat-label>{{ 'netWorth.form.typeName' | transloco }}</mat-label>
            <input
              matInput
              class="ph-no-capture"
              [formField]="assetForm.typeName"
              data-testid="asset-type-name-input"
            />
            @if (typeNameErrors().required) {
              <mat-error>{{
                'netWorth.form.nameRequired' | transloco
              }}</mat-error>
            }
          </mat-form-field>
        }

        <pulpe-currency-input
          [label]="
            (heldAccounts().length > 0
              ? 'currentMonth.reconcile.compare.atBank'
              : 'netWorth.form.value'
            ) | transloco
          "
          [value]="model().value"
          (valueChange)="setValue($event)"
          [currency]="model().currency"
          [showCurrencySelector]="!isEdit()"
          (currencyChange)="setCurrency($event)"
          [hint]="lastValueHint()"
          [autoFocus]="false"
          testId="asset-value-input"
        />

        @if (model().direction === 'own') {
          <mat-checkbox
            [checked]="model().isOverdraft"
            (change)="setOverdraft($event.checked)"
            data-testid="asset-overdraft-checkbox"
          >
            {{ 'netWorth.value.overdraft' | transloco }}
          </mat-checkbox>
        }

        @if (heldAccounts().length > 0) {
          <dl class="m-0 flex flex-col gap-1 text-body-medium">
            @for (held of heldAccounts(); track held.id) {
              <div class="flex items-baseline justify-between gap-4">
                <dt class="ph-no-capture text-on-surface-variant">
                  {{
                    'currentMonth.reconcile.compare.separatedLine'
                      | transloco: { name: held.name }
                  }}
                </dt>
                <dd class="ph-no-capture m-0 whitespace-nowrap">
                  {{ held.latestValue > 0 ? '−' : '+'
                  }}<pulpe-amount
                    [value]="abs(held.latestValue)"
                    [currency]="held.currency"
                  />
                </dd>
              </div>
            }
            @if (model().value !== null) {
              <div
                class="flex items-baseline justify-between gap-4 font-semibold"
              >
                <dt>
                  {{ 'currentMonth.reconcile.compare.forBudget' | transloco }}
                </dt>
                <dd
                  class="ph-no-capture m-0 whitespace-nowrap"
                  data-testid="asset-for-budget"
                >
                  {{ forBudget() < 0 ? '−' : ''
                  }}<pulpe-amount
                    [value]="abs(forBudget())"
                    [currency]="model().currency"
                  />
                </dd>
              </div>
            }
          </dl>
        }

        @if (isNetWorthEnabled) {
          <div class="flex flex-col gap-1">
            <mat-slide-toggle
              [checked]="model().countedInBudget"
              (change)="setCountedInBudget($event.checked)"
              data-testid="asset-counted-in-budget-toggle"
            >
              {{ 'netWorth.form.countedInBudget' | transloco }}
            </mat-slide-toggle>
            @if (!model().countedInBudget) {
              <p
                class="text-body-small text-on-surface-variant"
                data-testid="asset-separated-hint"
              >
                {{ 'netWorth.form.separatedHint' | transloco }}
              </p>
            }
            @if (losesDefault()) {
              <p
                class="ph-no-capture text-body-small text-on-surface-variant"
                role="status"
                data-testid="asset-default-lost-hint"
              >
                {{
                  'netWorth.form.defaultLost'
                    | transloco: { name: model().name }
                }}
              </p>
            }
            <button
              matButton
              type="button"
              class="self-start"
              (click)="openGuide('help')"
              data-testid="separated-guide-link"
            >
              {{ 'netWorth.separatedGuide.help' | transloco }}
            </button>
          </div>
        }

        @if (isNetWorthEnabled && !isEdit()) {
          <div class="flex flex-col gap-1">
            <pulpe-account-picker-field
              [value]="model().fundedFromAssetId"
              [request]="creationSourceRequest()"
              noneKey="netWorth.form.fundedFromNone"
              labelKey="netWorth.form.fundedFromLabel"
              testId="asset-funded-from"
              (valueChanged)="setFundedFrom($event)"
            />
            @if (fundedFromSentence(); as sentence) {
              <p
                class="ph-no-capture text-body-small text-on-surface-variant"
                role="status"
                data-testid="asset-funded-from-sentence"
              >
                {{ sentence }}
              </p>
            }
          </div>
          @if (asksFundedFromBudget()) {
            <div class="flex flex-col gap-1">
              <span
                id="asset-funded-from-budget-label"
                class="text-body-medium font-medium"
                >{{ 'netWorth.form.fundedFromBudget' | transloco }}</span
              >
              <mat-radio-group
                class="flex flex-col gap-2"
                aria-labelledby="asset-funded-from-budget-label"
                [value]="model().fundedFromBudget"
                (change)="setFundedFromBudget($event.value)"
                data-testid="asset-funded-from-budget"
              >
                <mat-radio-button
                  [value]="true"
                  data-testid="asset-funded-from-budget-yes"
                >
                  <span class="font-medium">{{
                    'netWorth.form.fundedFromBudgetYes' | transloco
                  }}</span>
                  <span
                    class="ph-no-capture block text-body-small text-on-surface-variant"
                    >{{ fundedFromBudgetYesEffect() }}</span
                  >
                </mat-radio-button>
                <mat-radio-button
                  [value]="false"
                  data-testid="asset-funded-from-budget-no"
                >
                  <span class="font-medium">{{
                    'netWorth.form.fundedFromBudgetNo' | transloco
                  }}</span>
                  <span class="block text-body-small text-on-surface-variant">{{
                    'movementEffect.available.same' | transloco
                  }}</span>
                </mat-radio-button>
              </mat-radio-group>
            </div>
          }
        }

        @if (holdingRequest(); as request) {
          <pulpe-account-picker-field
            [value]="model().holdingAccountId"
            [request]="request"
            labelKey="netWorth.form.holdingAccount"
            hintKey="netWorth.form.holdingAccountHint"
            testId="asset-holding-account"
            (valueChanged)="setHoldingAccount($event)"
          />
        }

        @if (impactFailed()) {
          <p
            class="text-body-small text-error"
            role="alert"
            data-testid="asset-impact-error"
          >
            {{ 'netWorth.form.impactError' | transloco }}
          </p>
        }
      </div>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="gap-2">
      <button
        matButton
        [disabled]="isSaving()"
        [disabledInteractive]="true"
        (click)="cancel()"
        data-testid="asset-cancel-button"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        [disabled]="!canSubmit() || isSaving()"
        [disabledInteractive]="true"
        (click)="submit()"
        data-testid="asset-submit-button"
      >
        {{ (isEdit() ? 'common.save' : 'netWorth.form.add') | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    :host-context(.full-screen-dialog) {
      display: flex;
      flex-direction: column;
      height: 100%;
      mat-dialog-content {
        flex: 1;
        max-height: none;
      }
    }
  `,
})
export class AssetFormDialog {
  readonly #dialogRef = inject(MatDialogRef<AssetFormDialog>);
  readonly #data = inject<AssetFormDialogData>(MAT_DIALOG_DATA);
  readonly #transloco = inject(TranslocoService);
  readonly #settings = inject(UserSettingsStore);
  readonly #currencyPipe = inject(AppCurrencyPipe);
  readonly #locale = inject(LOCALE_ID);
  readonly #assetApi = inject(AssetApi);
  readonly #dialog = inject(MatDialog);
  readonly #storage = inject(StorageService);
  #isGuideOpen = false;
  protected readonly isNetWorthEnabled = inject(
    PostHogService,
  ).isFeatureEnabled(FEATURE_FLAGS.NET_WORTH);

  protected readonly abs = Math.abs;
  protected readonly newCategoryPrefix = NEW_CATEGORY_PREFIX;
  protected readonly otherTypeKey = OTHER_TYPE_KEY;
  protected readonly isFullScreen = this.#data.isFullScreen === true;
  protected readonly asset = computed(() => this.#data.asset ?? null);
  protected readonly isEdit = computed(() => this.asset() !== null);

  protected readonly model = signal<AssetFormValue>(this.#initialValue());
  protected readonly impactFailed = signal(false);
  protected readonly isSaving = signal(false);
  #checking = false;

  readonly #netWorth = this.isNetWorthEnabled ? injectNetWorthResource() : null;

  protected readonly creationSourceRequest = computed(() =>
    creationSourceRequest(this.model()),
  );

  /** « Compte courant passera de 5 000 à 2 000 », from the shared transfer effect. */
  protected readonly fundedFromSentence = computed(() => {
    const model = this.model();
    const { fundedFromAssetId } = model;
    const worth = this.#netWorth?.value();
    const amount = signedValue(model);
    if (
      fundedFromAssetId === null ||
      !worth ||
      !amount ||
      !isAccountOffered(
        worth.assets,
        this.creationSourceRequest(),
        fundedFromAssetId,
      )
    )
      return null;
    const line = transferEffect({
      accounts: worth.assets,
      rates: worth.rates,
      baseCurrency: this.#settings.currency(),
      before: null,
      after: {
        fromAssetId: fundedFromAssetId,
        toAssetId: null,
        amount,
        transferredAt: new Date().toISOString(),
        isCreation: true,
      },
    })?.accounts.find(({ accountId }) => accountId === fundedFromAssetId);
    if (!line) return null;
    const base = this.#settings.currency();
    const format = (amount: number) =>
      formatEffectFigure(amount, line.currency, base);
    return this.#transloco.translate('netWorth.form.fundedFromEffect', {
      name: line.name,
      before: format(line.before),
      after: format(line.after),
    });
  });

  /** « Son argent est sur »: only on the form of an account of mine set apart from the budget. */
  protected readonly holdingRequest = computed(() => {
    const model = this.model();
    return this.isNetWorthEnabled &&
      model.direction === 'own' &&
      !model.countedInBudget
      ? holdingAccountRequest(model, this.asset())
      : null;
  });

  /** « Cet argent compte-t-il déjà dans ton budget ? »: only for a source in the budget's currency. */
  protected readonly asksFundedFromBudget = computed(() =>
    asksBudgetFunding(
      this.model(),
      this.#data.assets,
      this.#settings.currency(),
    ),
  );

  protected readonly fundedFromBudgetYesEffect = computed(() =>
    this.#transloco.translate('netWorth.form.fundedFromBudgetYesEffect', {
      amount: formatEffectFigure(
        this.model().value ?? 0,
        this.model().currency,
        this.#settings.currency(),
      ),
    }),
  );

  /** The accounts set apart whose money is on this one, while it stays in the budget. */
  protected readonly heldAccounts = computed(() =>
    this.model().countedInBudget ? this.#held() : [],
  );

  /** « Pour ton budget »: what I type is the bank's, minus what the held accounts hold. */
  protected readonly forBudget = computed(
    () =>
      bankBreakdown({
        totalCents: toCents(signedValue(this.model())),
        realizedBalance: 0,
        chosen: this.heldAccounts(),
      }).forBudget,
  );

  protected readonly typeOptions = computed(() =>
    this.#typeOptions(this.model().direction),
  );

  protected readonly assetForm = form(this.model, (path) => {
    required(path.name);
    maxLength(path.name, 100);
    required(path.typeName, {
      when: ({ valueOf }) => valueOf(path.categoryKey) === OTHER_TYPE_KEY,
    });
    maxLength(path.typeName, MAX_TYPE_NAME_LENGTH);
  });
  protected readonly nameErrors = touchedFieldErrors(
    () => this.assetForm.name,
    'required',
  );

  protected readonly typeNameErrors = touchedFieldErrors(
    () => this.assetForm.typeName,
    'required',
  );

  protected readonly isOtherType = computed(
    () => this.model().categoryKey === OTHER_TYPE_KEY,
  );
  protected readonly lastValueHint = computed(() => {
    const asset = this.asset();
    if (!asset) return undefined;
    return this.#transloco.translate('netWorth.value.lastValue', {
      // The entry keeps its own sign: the overdraft box follows the value
      // today, which checked lines may have moved past zero since.
      amount: `${asset.recordedValue < 0 ? '−' : ''}${this.#currencyPipe.transform(
        Math.abs(asset.recordedValue),
        asset.currency,
      )}`,
      date: formatEntryDate(asset.latestRecordedAt, this.#locale),
    });
  });
  /** Setting the default account apart clears the default (CA6). */
  protected readonly losesDefault = computed(() => {
    const asset = this.asset();
    return (
      asset !== null &&
      !this.model().countedInBudget &&
      this.#settings.defaultAccountId() === asset.id
    );
  });
  protected readonly canSubmit = computed(() => {
    const { name, typeName, value } = this.model();
    return (
      name.trim() !== '' &&
      (!this.isOtherType() || typeName.trim() !== '') &&
      value !== null &&
      value >= 0 &&
      !needsBudgetFundingAnswer(
        this.model(),
        this.#data.assets,
        this.#settings.currency(),
      )
    );
  });

  // A Type belongs to one side, so switching sides picks that side's default.
  protected setDirection(direction: AssetDirection): void {
    this.model.update((m) => ({
      ...m,
      direction,
      categoryKey: defaultCategoryKey(this.#typeOptions(direction)),
    }));
  }

  protected setCategory(categoryKey: string): void {
    this.model.update((m) => ({ ...m, categoryKey }));
  }

  protected setCurrency(currency: SupportedCurrency): void {
    this.model.update((m) => ({ ...m, currency }));
  }

  protected setValue(value: number | null): void {
    this.model.update((m) => ({ ...m, value }));
  }

  protected setCountedInBudget(countedInBudget: boolean): void {
    this.model.update((m) => {
      const next = { ...m, countedInBudget };
      const asset = this.#data.asset;
      const held = this.#held();
      if (!asset || held.length === 0) return next;
      // The untouched field follows the switch: the bank's total with the
      // held accounts in the budget, the account's own value apart from it.
      const [from, to] = countedInBudget
        ? [asset.latestValue, bankBalance(asset, held)]
        : [bankBalance(asset, held), asset.latestValue];
      return signedValue(m) === from
        ? { ...next, value: Math.abs(to), isOverdraft: to < 0 }
        : next;
    });
    if (
      !countedInBudget &&
      !this.#storage.get<boolean>(STORAGE_KEYS.SEPARATED_GUIDE_SEEN)
    ) {
      void this.openGuide('auto');
    }
  }

  /** Opens over the form, which stays as it is: the guide saves nothing. */
  protected async openGuide(source: SeparatedGuideSource): Promise<void> {
    if (this.#isGuideOpen) return;
    this.#isGuideOpen = true;
    this.#storage.set(STORAGE_KEYS.SEPARATED_GUIDE_SEEN, true);
    try {
      const dialogRef = this.#dialog.open(SeparatedGuideDialog, {
        data: { source },
        ariaLabelledBy: 'separated-guide-title',
        ...(this.isFullScreen
          ? {
              panelClass: 'full-screen-dialog',
              width: '100dvw',
              maxWidth: '100dvw',
              height: '100dvh',
              maxHeight: '100dvh',
            }
          : { width: '560px', maxWidth: 'calc(100vw - 48px)' }),
      });
      await firstValueFrom(dialogRef.afterClosed());
    } finally {
      this.#isGuideOpen = false;
    }
  }

  // The money is on that account at the bank: « Son argent est sur » follows
  // it, and the answer to the question about it starts again.
  protected setFundedFrom(fundedFromAssetId: string | null): void {
    this.model.update((m) => ({
      ...m,
      fundedFromAssetId,
      fundedFromBudget: null,
      holdingAccountId: fundedFromAssetId ?? m.holdingAccountId,
    }));
  }

  protected setFundedFromBudget(fundedFromBudget: boolean): void {
    this.model.update((m) => ({ ...m, fundedFromBudget }));
  }

  protected setHoldingAccount(holdingAccountId: string | null): void {
    this.model.update((m) => ({ ...m, holdingAccountId }));
  }

  protected setOverdraft(isOverdraft: boolean): void {
    this.model.update((m) => ({ ...m, isOverdraft }));
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit() || this.#checking || this.isSaving()) return;
    const asset = this.asset();
    if (!asset) {
      await this.#save(
        buildAssetCreate(
          this.model(),
          this.#data.assets,
          this.#settings.currency(),
        ),
      );
      return;
    }
    const edit = buildAssetEdit(this.model(), asset, this.#held());
    const separated = edit.updates?.separatedFromBudget;
    if (
      separated !== undefined &&
      !(await this.#confirmSideChange(asset, separated))
    ) {
      return;
    }
    // An untouched sheet closes like a cancel: nothing to send.
    if (Object.keys(edit).length === 0) this.#dialogRef.close();
    else await this.#save(edit);
  }

  // Stays saving once saved: the sheet still takes clicks while it fades out. Leaving
  // is blocked meanwhile (Annuler, Échap, the backdrop): the write would land after the
  // user thought it cancelled.
  async #save(request: AssetCreateRequest | AssetEditRequest): Promise<void> {
    this.isSaving.set(true);
    this.#dialogRef.disableClose = true;
    let isSaved = false;
    try {
      isSaved = await this.#data.save(request);
    } finally {
      this.isSaving.set(isSaved);
      this.#dialogRef.disableClose = isSaved;
    }
    if (isSaved) this.#dialogRef.close(true);
  }

  /** Announces what the side change does to the budget; nothing to announce without movements (CA8). */
  async #confirmSideChange(asset: Asset, separated: boolean): Promise<boolean> {
    this.#checking = true;
    this.impactFailed.set(false);
    let impact: AssetBudgetImpact;
    try {
      impact = (
        await firstValueFrom(this.#assetApi.budgetImpact$(asset.id, separated))
      ).data;
    } catch {
      this.impactFailed.set(true);
      return false;
    } finally {
      this.#checking = false;
    }
    // Annuler, Escape or a backdrop click closed the form while the read was in flight.
    if (this.#dialogRef.getState() !== MatDialogState.OPEN) return false;
    if (impact.movementCount === 0) return true;
    const translate = (key: string, params?: Record<string, unknown>) =>
      this.#transloco.translate(key, params);
    const dialogRef = this.#dialog.open(ConfirmationDialog, {
      data: {
        title: translate(
          separated ? 'netWorth.separateTitle' : 'netWorth.returnTitle',
          { name: asset.name },
        ),
        message: budgetImpactMessage(impact, {
          leaving: separated,
          defaultAccountName: this.losesDefault() ? asset.name : undefined,
          translate,
          locale: this.#locale,
          numberLocale: CURRENCY_CONFIG[this.#settings.currency()].numberLocale,
        }),
      },
      width: '440px',
      maxWidth: '90vw',
    });
    return (await firstValueFrom(dialogRef.afterClosed())) === true;
  }

  protected cancel(): void {
    if (!this.isSaving()) this.#dialogRef.close();
  }

  #initialValue(): AssetFormValue {
    const asset = this.#data.asset;
    if (asset) {
      const shown = bankBalance(asset, this.#held());
      return {
        name: asset.name,
        direction: asset.direction,
        categoryKey: asset.categoryId,
        typeName: '',
        currency: asset.currency,
        value: Math.abs(shown),
        isOverdraft: shown < 0,
        countedInBudget: !asset.separatedFromBudget,
        fundedFromAssetId: null,
        holdingAccountId: asset.holdingAccountId ?? null,
        fundedFromBudget: null,
      };
    }
    return {
      name: '',
      direction: 'own',
      categoryKey: defaultCategoryKey(this.#typeOptions('own')),
      typeName: '',
      currency: this.#settings.currency(),
      value: null,
      isOverdraft: false,
      countedInBudget: true,
      fundedFromAssetId: null,
      holdingAccountId: null,
      fundedFromBudget: null,
    };
  }

  #held(): Asset[] {
    const asset = this.#data.asset;
    return asset?.direction === 'own' && !asset.separatedFromBudget
      ? accountsHeldOn(this.#data.assets, [asset.id])
      : [];
  }

  #typeOptions(direction: AssetDirection) {
    return typeOptionsFor(
      direction,
      this.#data.categories,
      this.#data.assets,
      STARTER_TYPE_KEYS[direction].map((key) => this.#transloco.translate(key)),
    );
  }
}
