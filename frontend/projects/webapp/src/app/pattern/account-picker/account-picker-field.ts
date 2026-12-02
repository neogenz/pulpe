import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  accountChoices,
  counterpartLabel,
  FEATURE_FLAGS,
  type AccountListRequest,
  type CounterpartLabel,
  type TransactionKind,
} from 'pulpe-shared';

import { PostHogService } from '@core/analytics/posthog';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { UserSettingsStore } from '@core/user-settings';

/**
 * Account picker: « Compte », the asset a movement leaves from or arrives on,
 * or its counterpart (« Versée sur », « Dette remboursée », « Tiré de »). One
 * component for the forms and for the « Compte par défaut » setting.
 *
 * Value-based: `[value]` in, `(valueChanged)` out, an optional first option
 * maps to `null`. Groups follow: what I have, what I owe, then the accounts
 * set apart from the budget, read from the cache « Mon patrimoine » already
 * fills. It renders nothing with the `net_worth` flag off, while the list loads
 * or fails, or with nothing to offer. The groups come from `accountChoices`
 * (shared): this field filters nothing itself.
 */
@Component({
  selector: 'pulpe-account-picker-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Rendering nothing, the host must not take a slot in the form's gap.
  host: { class: 'block empty:hidden' },
  imports: [MatFormFieldModule, MatSelectModule, TranslocoPipe],
  template: `
    @if (groups(); as groups) {
      <!-- « Aucun » is the empty choice: shown as the placeholder of a label
           that always floats, or the closed field would read blank. -->
      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        floatLabel="always"
        class="w-full"
      >
        <mat-label>{{ label() | transloco }}</mat-label>
        <mat-select
          [value]="value()"
          [placeholder]="placeholderKey() | transloco"
          [disabled]="isEmpty()"
          [disableOptionCentering]="true"
          panelClass="pulpe-account-select-panel"
          (selectionChange)="valueChanged.emit($event.value)"
          [attr.aria-invalid]="errorKey() ? 'true' : null"
          [errorStateMatcher]="conflictState"
          [attr.data-testid]="testId() + '-select'"
        >
          <!-- The badge only helps tell options apart in the open list. -->
          <mat-select-trigger>
            <span class="ph-no-capture">{{ selectedName() }}</span>
          </mat-select-trigger>
          @if (noneKey(); as noneKey) {
            <mat-option [value]="null">{{ noneKey | transloco }}</mat-option>
          }
          @if (groups.own.length > 0) {
            <mat-optgroup [label]="'netWorth.account.groupOwn' | transloco">
              @for (account of groups.own; track account.id) {
                <mat-option
                  [value]="account.id"
                  [attr.data-testid]="testId() + '-option-' + account.id"
                  ><span class="ph-no-capture">{{
                    account.name
                  }}</span></mat-option
                >
              }
            </mat-optgroup>
          }
          @if (groups.owe.length > 0) {
            <mat-optgroup [label]="'netWorth.account.groupOwe' | transloco">
              @for (account of groups.owe; track account.id) {
                <mat-option
                  [value]="account.id"
                  [attr.data-testid]="testId() + '-option-' + account.id"
                  ><span class="ph-no-capture">{{
                    account.name
                  }}</span></mat-option
                >
              }
            </mat-optgroup>
          }
          @if (groups.separated.length > 0) {
            <mat-optgroup
              [label]="'netWorth.account.groupSeparated' | transloco"
            >
              @for (account of groups.separated; track account.id) {
                <mat-option
                  [value]="account.id"
                  [attr.data-testid]="testId() + '-option-' + account.id"
                  ><span class="ph-no-capture">{{ account.name }}</span>
                  <span class="ml-2 text-body-small text-on-surface-variant">{{
                    'budget.separatedAccount.badge' | transloco
                  }}</span></mat-option
                >
              }
            </mat-optgroup>
          }
        </mat-select>
        @if (errorKey(); as key) {
          <mat-hint
            class="ph-no-capture text-error"
            role="alert"
            [attr.data-testid]="testId() + '-error'"
            >{{ key | transloco: { name: selectedName() } }}</mat-hint
          >
        } @else if (hintKey(); as key) {
          <mat-hint [attr.data-testid]="testId() + '-hint'">{{
            key | transloco
          }}</mat-hint>
        }
      </mat-form-field>
    }
  `,
})
export class AccountPickerField {
  readonly value = input<string | null>(null);
  /**
   * `defaultAccount` offers the budget's accounts only: a separated one never
   * starts a movement. `counterpart` offers the other end of a movement of
   * `kind` on `accountId`.
   */
  readonly list = input<'account' | 'defaultAccount' | 'counterpart'>(
    'account',
  );
  readonly kind = input<TransactionKind | null>(null);
  /** The movement's « Compte », for the `counterpart` list. */
  readonly accountId = input<string | null>(null);
  /** A Revenu's frozen origin, for the `account` list. */
  readonly counterpartId = input<string | null>(null);
  /** A list the shared `accountChoices` serves as is (transfer, creation source); replaces `list`. */
  readonly request = input<AccountListRequest | null>(null);
  /** Translation key of the empty choice; `null` offers no empty choice. */
  readonly noneKey = input<string | null>('netWorth.link.none');
  /** Translation key shown, field disabled, when the list is empty; unset, the field hides instead. */
  readonly emptyKey = input<string | null>(null);
  readonly testId = input('account-picker');
  readonly labelKey = input('netWorth.account.label');
  /** Translation key of a standing hint under the field, shown when there is no error. */
  readonly hintKey = input<string | null>(null);
  /** Translation key of the message shown under the field, `null` when fine. */
  readonly errorKey = input<string | null>(null);
  readonly valueChanged = output<string | null>();

  // The resource is only created with the flag on: nothing to fetch otherwise.
  readonly #netWorth = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  )
    ? injectNetWorthResource()
    : null;

  /** No form control behind the select: the message alone turns its outline red. */
  protected readonly conflictState: ErrorStateMatcher = {
    isErrorState: () => this.errorKey() !== null,
  };
  private readonly select = viewChild(MatSelect);

  constructor() {
    // Material only rechecks the error state of a select bound to a form control.
    effect(() => {
      this.errorKey();
      this.select()?.updateErrorState();
    });
  }

  /** Named in the error message: « « Livret » est déjà l'élément lié ». */
  protected readonly selectedName = computed(
    () =>
      this.#netWorth?.value()?.assets.find((asset) => asset.id === this.value())
        ?.name ?? '',
  );

  readonly #choices = computed(() => {
    const assets = this.#netWorth?.value()?.assets ?? [];
    const request = this.request();
    if (request !== null) return accountChoices(assets, request);
    const kind = this.kind();
    switch (this.list()) {
      case 'counterpart':
        return kind === null
          ? null
          : accountChoices(assets, {
              list: 'counterpart',
              kind,
              accountId: this.accountId(),
              selectedId: this.value(),
            });
      case 'account':
        return accountChoices(assets, {
          list: 'account',
          selectedId: this.value(),
          counterpartId: this.counterpartId(),
        });
      case 'defaultAccount':
        return accountChoices(assets, { list: 'defaultAccount' });
    }
  });

  protected readonly groups = computed(() => {
    const choices = this.#choices();
    if (choices === null) return null;
    const total =
      choices.own.length + choices.owe.length + choices.separated.length;
    // Every account separated: the default setting still reads « Aucun ».
    const onlySeparated =
      this.list() === 'defaultAccount' &&
      (this.#netWorth?.value()?.assets ?? []).some(
        (asset) => asset.archivedAt === null,
      );
    if (total === 0 && this.emptyKey() !== null) {
      return this.#netWorth?.value() ? choices : null;
    }
    return total === 0 && !onlySeparated ? null : choices;
  });

  protected readonly isEmpty = computed(() => {
    const choices = this.groups();
    return (
      choices !== null &&
      choices.own.length + choices.owe.length + choices.separated.length === 0
    );
  });

  protected readonly placeholderKey = computed(
    () =>
      (this.isEmpty() ? this.emptyKey() : this.noneKey()) ??
      'netWorth.link.none',
  );

  protected readonly label = computed(() => {
    const kind = this.kind();
    const choices = this.#choices();
    if (this.list() !== 'counterpart' || kind === null || choices === null) {
      return this.labelKey();
    }
    return COUNTERPART_LABEL_KEYS[counterpartLabel(kind, choices)];
  });
}

const COUNTERPART_LABEL_KEYS: Record<CounterpartLabel, string> = {
  paidInto: 'netWorth.link.ownLabel',
  repaid: 'netWorth.link.oweLabel',
  drawnFrom: 'netWorth.link.drawnLabel',
};

/**
 * The account a new form starts on: the default account, or none with the
 * flag off. The server clears the setting when its account goes away, so a
 * value read here is an active account.
 */
export function injectInitialAccountId(): () => string | null {
  const isEnabled = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  );
  const settings = inject(UserSettingsStore);
  return () => (isEnabled ? settings.defaultAccountId() : null);
}
