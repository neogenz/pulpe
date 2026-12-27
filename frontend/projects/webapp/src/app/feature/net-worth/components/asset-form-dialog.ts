import { Component, computed, inject, signal } from '@angular/core';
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
  asksBudgetFunding,
  assetDraftFrom,
  budgetShare,
  CATEGORY_NAME_MAX_LENGTH,
  creationSourceRequest,
  defaultChoice,
  emptyAssetDraft,
  type GuideSource,
  heldBy,
  holdingAccountRequest,
  isAccountOffered,
  isAssetDraftValid,
  NAME_MAX_LENGTH,
  needsBudgetFundingAnswer,
  signedValue,
  transferEffect,
  typeOptions,
  withCountsInBudget,
  withFundingSource,
  type Asset,
  type AssetBudgetImpact,
  type AssetDirection,
  type SupportedCurrency,
} from 'pulpe-shared';
import { AssetApi } from '@core/asset/asset-api';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { Toasts } from '@core/toasts/toasts';
import { touchedFieldErrors } from '@core/validators';
import { UserSettingsStore } from '@core/user-settings';
import { formatEffectFigure } from '@pattern/movement-effect/movement-effect-block';
import { AccountPickerField } from '@pattern/account-picker/account-picker-field';
import { injectDialogSave } from '@ui/dialogs/dialog-save';
import { Amount } from '@ui/amount/amount';
import { CurrencyInput } from '@ui/currency-input';
import { confirm } from '@ui/dialogs/confirmation-dialog';
import { dialogFrame } from '@ui/dialogs/dialog-frame';
import { injectBudgetImpactMessage } from './budget-impact-message';
import { injectLastEntryMessage } from './last-entry-message';
import {
  buildAssetCreate,
  buildAssetEdit,
  categoryKeyOf,
  draftOf,
  NEW_CATEGORY_PREFIX,
  OTHER_TYPE_KEY,
  STARTER_TYPE_KEYS,
  type AssetFormModel,
} from './asset-form-dialog.schema';
import { SeparatedGuideDialog } from './separated-guide-dialog';
import { NetWorthStore } from '../services/net-worth-store';
import { DialogScrollEdges } from '@ui/dialogs/dialog-scroll-edges';

export interface AssetFormDialogData {
  /** Present when editing: direction and currency then stay read-only. */
  asset?: Asset;
  isFullScreen?: boolean;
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
  host: { class: 'dialog-fills-phone', 'data-testid': 'asset-form-dialog' },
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
          [value]="model().amount"
          (valueChange)="setAmount($event)"
          [currency]="model().currency"
          [showCurrencySelector]="!isEdit()"
          (currencyChange)="setCurrency($event)"
          [hint]="lastValueHint()"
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
            @if (model().amount !== null) {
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

        <div class="flex flex-col gap-1">
          <mat-slide-toggle
            [checked]="model().countsInBudget"
            (change)="setCountsInBudget($event.checked)"
            data-testid="asset-counted-in-budget-toggle"
          >
            {{ 'netWorth.form.countedInBudget' | transloco }}
          </mat-slide-toggle>
          @if (!model().countsInBudget) {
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
                'netWorth.form.defaultLost' | transloco: { name: model().name }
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

        @if (!isEdit()) {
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
        {{ (isEdit() ? 'common.save' : 'common.add') | transloco }}
      </button>
    </mat-dialog-actions>
  `,
})
export class AssetFormDialog {
  readonly #dialogRef = inject(MatDialogRef<AssetFormDialog>);
  readonly #data = inject<AssetFormDialogData>(MAT_DIALOG_DATA);
  readonly #store = inject(NetWorthStore);
  // Read once: a refetch while the form is open must not move what it compares with.
  readonly #categories = this.#store.categories();
  /** Every element, archived ones included: they tell which Types a direction uses. */
  readonly #assets = this.#store.assets();
  readonly #toasts = inject(Toasts);
  readonly #transloco = inject(TranslocoService);
  readonly #settings = inject(UserSettingsStore);
  readonly #budgetImpactMessage = injectBudgetImpactMessage();
  readonly #lastEntryMessage = injectLastEntryMessage();
  readonly #assetApi = inject(AssetApi);
  readonly #dialog = inject(MatDialog);
  readonly #storage = inject(StorageService);
  #isGuideOpen = false;

  protected readonly abs = Math.abs;
  protected readonly newCategoryPrefix = NEW_CATEGORY_PREFIX;
  protected readonly otherTypeKey = OTHER_TYPE_KEY;
  protected readonly isFullScreen = this.#data.isFullScreen === true;
  protected readonly asset = computed(() => this.#data.asset ?? null);
  protected readonly isEdit = computed(() => this.asset() !== null);

  protected readonly model = signal<AssetFormModel>(this.#initialModel());
  protected readonly impactFailed = signal(false);
  readonly #dialogSave = injectDialogSave();
  protected readonly isSaving = this.#dialogSave.isSaving;
  #checking = false;

  readonly #netWorth = injectNetWorthResource();

  protected readonly creationSourceRequest = computed(() =>
    creationSourceRequest(this.model()),
  );

  /** « Compte courant passera de 5 000 à 2 000 », from the shared transfer effect. */
  protected readonly fundedFromSentence = computed(() => {
    const model = this.model();
    const { fundedFromAssetId } = model;
    const worth = this.#netWorth.value();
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
    return model.direction === 'own' && !model.countsInBudget
      ? holdingAccountRequest(model, this.asset())
      : null;
  });

  /** « Cet argent compte-t-il déjà dans ton budget ? »: only for a source in the budget's currency. */
  protected readonly asksFundedFromBudget = computed(() =>
    asksBudgetFunding(this.#assets, this.model(), this.#settings.currency()),
  );

  protected readonly fundedFromBudgetYesEffect = computed(() =>
    this.#transloco.translate('netWorth.form.fundedFromBudgetYesEffect', {
      amount: formatEffectFigure(
        this.model().amount ?? 0,
        this.model().currency,
        this.#settings.currency(),
      ),
    }),
  );

  /** The accounts set apart whose money is on this one, while it stays in the budget. */
  protected readonly heldAccounts = computed(() =>
    this.model().countsInBudget ? this.#held() : [],
  );

  /** « Pour ton budget »: what I type is the bank's, minus what the held accounts hold. */
  protected readonly forBudget = computed(
    () => budgetShare(this.model(), this.heldAccounts()) ?? 0,
  );

  protected readonly typeOptions = computed(() =>
    this.#typeOptions(this.model().direction),
  );

  protected readonly assetForm = form(this.model, (path) => {
    required(path.name);
    maxLength(path.name, NAME_MAX_LENGTH);
    required(path.typeName, {
      when: ({ valueOf }) => valueOf(path.categoryKey) === OTHER_TYPE_KEY,
    });
    maxLength(path.typeName, CATEGORY_NAME_MAX_LENGTH);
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
    return asset ? this.#lastEntryMessage(asset) : undefined;
  });
  /** Setting the default account apart clears the default (CA6). */
  protected readonly losesDefault = computed(() => {
    const asset = this.asset();
    return (
      asset !== null &&
      !this.model().countsInBudget &&
      this.#settings.defaultAccountId() === asset.id
    );
  });
  protected readonly canSubmit = computed(() => {
    const model = this.model();
    return (
      isAssetDraftValid(draftOf(model)) &&
      (model.amount ?? 0) >= 0 &&
      !needsBudgetFundingAnswer(this.#assets, model, this.#settings.currency())
    );
  });

  // A Type belongs to one side, so switching sides picks that side's default.
  protected setDirection(direction: AssetDirection): void {
    this.model.update((m) => ({
      ...m,
      direction,
      categoryKey: this.#defaultCategoryKey(direction),
    }));
  }

  protected setCategory(categoryKey: string): void {
    this.model.update((m) => ({ ...m, categoryKey }));
  }

  protected setCurrency(currency: SupportedCurrency): void {
    this.model.update((m) => ({ ...m, currency }));
  }

  protected setAmount(amount: number | null): void {
    this.model.update((m) => ({ ...m, amount }));
  }

  protected setCountsInBudget(countsInBudget: boolean): void {
    const asset = this.#data.asset;
    this.model.update((m) =>
      asset
        ? withCountsInBudget(m, countsInBudget, asset, this.#held())
        : { ...m, countsInBudget },
    );
    if (
      !countsInBudget &&
      !this.#storage.get(STORAGE_KEYS.SEPARATED_GUIDE_SEEN)
    ) {
      void this.openGuide('auto');
    }
  }

  /** Opens over the form, which stays as it is: the guide saves nothing. */
  protected async openGuide(source: GuideSource): Promise<void> {
    if (this.#isGuideOpen) return;
    this.#isGuideOpen = true;
    this.#storage.set(STORAGE_KEYS.SEPARATED_GUIDE_SEEN, true);
    try {
      const dialogRef = this.#dialog.open(SeparatedGuideDialog, {
        data: { source },
        ariaLabelledBy: 'separated-guide-title',
        ...dialogFrame(this.isFullScreen, {
          width: '560px',
          maxWidth: 'calc(100vw - 48px)',
        }),
      });
      await firstValueFrom(dialogRef.afterClosed());
    } finally {
      this.#isGuideOpen = false;
    }
  }

  protected setFundedFrom(fundedFromAssetId: string | null): void {
    this.model.update((m) => withFundingSource(m, fundedFromAssetId));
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
      const request = buildAssetCreate(
        this.model(),
        this.#assets,
        this.#settings.currency(),
      );
      if (request) await this.#save(() => this.#store.addAsset(request));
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
    else await this.#save(() => this.#store.saveAsset(asset.id, edit));
  }

  async #save(write: () => Promise<void>): Promise<void> {
    if (await this.#dialogSave.run(() => this.#toasts.attempt(write))) {
      this.#dialogRef.close(true);
    }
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
    return confirm(
      this.#dialog,
      {
        title: this.#transloco.translate(
          separated ? 'netWorth.separateTitle' : 'netWorth.returnTitle',
          { name: asset.name },
        ),
        message: this.#budgetImpactMessage(impact, {
          leaving: separated,
          defaultAccountName: this.losesDefault() ? asset.name : undefined,
        }),
      },
      { width: '440px', maxWidth: '90vw' },
    );
  }

  protected cancel(): void {
    if (!this.isSaving()) this.#dialogRef.close();
  }

  #initialModel(): AssetFormModel {
    const asset = this.#data.asset;
    const { category, ...fields } = asset
      ? assetDraftFrom(asset, this.#held())
      : emptyAssetDraft(this.#settings.currency());
    return {
      ...fields,
      categoryKey: category
        ? categoryKeyOf(category)
        : this.#defaultCategoryKey(fields.direction),
      typeName: '',
    };
  }

  #held(): Asset[] {
    const asset = this.#data.asset;
    return asset?.direction === 'own' && !asset.separatedFromBudget
      ? heldBy(this.#assets, asset)
      : [];
  }

  #defaultCategoryKey(direction: AssetDirection): string {
    return categoryKeyOf(defaultChoice(this.#typeOptions(direction)));
  }

  #typeOptions(direction: AssetDirection) {
    return typeOptions(
      direction,
      this.#categories,
      this.#assets,
      STARTER_TYPE_KEYS[direction].map((key) => this.#transloco.translate(key)),
    );
  }
}
