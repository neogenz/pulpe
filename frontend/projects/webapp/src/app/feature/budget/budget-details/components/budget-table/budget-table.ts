import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Logger } from '@core/logging/logger';
import {
  ConfirmationDialog,
  type ConfirmationDialogData,
} from '@ui/dialogs/confirmation-dialog';
import { FinancialKindDirective } from '@ui/financial-kind';
import { RecurrenceLabelPipe } from '@ui/transaction-display';
import {
  type BudgetLine,
  type BudgetLineUpdate,
  type BudgetPeriod,
  type Transaction,
} from 'pulpe-shared';
import { Amount } from '@ui/amount/amount';
import { UserSettingsStore } from '@core/user-settings';
import { ActionsCell, BalanceCell, NameCell, RemainingCell } from './cells';
import {
  isGroupHeaderRow,
  type BudgetLineTableItem,
  type TableRowItem,
  type TransactionTableItem,
} from '../../view-models/table-items.view-model';
import { BudgetDetailsDialogService } from '../../budget-details-dialog.service';

/**
 * Table component for displaying budget lines in a mat-table.
 * Handles the table-specific rendering logic.
 */
@Component({
  selector: 'pulpe-budget-table',
  imports: [
    MatTableModule,
    MatIconModule,
    MatButtonModule,
    MatBadgeModule,
    MatChipsModule,
    MatTooltipModule,
    TranslocoPipe,
    Amount,
    FinancialKindDirective,
    RecurrenceLabelPipe,
    NameCell,
    ActionsCell,
    RemainingCell,
    BalanceCell,
  ],
  template: `
    <div class="overflow-x-auto">
      <table
        mat-table
        [dataSource]="tableData()"
        [trackBy]="trackByRow"
        class="w-full min-w-[700px]"
      >
        <!-- Name Column -->
        <ng-container matColumnDef="name">
          <th mat-header-cell *matHeaderCellDef>
            {{ 'budget.tableDescription' | transloco }}
          </th>
          <td mat-cell *matCellDef="let line">
            <pulpe-name-cell
              [line]="line"
              [savingsGoalNameById]="savingsGoalNameById()"
            />
          </td>
        </ng-container>

        <!-- Planned Column -->
        <ng-container matColumnDef="planned">
          <th mat-header-cell *matHeaderCellDef class="text-right!">
            {{ 'budget.tablePlanned' | transloco }}
          </th>
          <td mat-cell *matCellDef="let line" class="text-right">
            <div class="flex h-8 items-center justify-end">
              <span
                class="text-body-medium font-bold ph-no-capture"
                [pulpeFinancialKind]="line.data.kind"
              >
                <pulpe-amount
                  [value]="line.data.amount"
                  [currency]="currency()"
                />
              </span>
            </div>
          </td>
        </ng-container>

        <!-- Spent Column -->
        <ng-container matColumnDef="spent">
          <th mat-header-cell *matHeaderCellDef>
            {{ 'budget.tableSpent' | transloco }}
          </th>
          <td mat-cell *matCellDef="let line">
            @if (
              line.metadata.itemType === 'budget_line' &&
              line.consumption?.hasTransactions
            ) {
              <button
                matButton
                class="text-body-small h-8! px-3!"
                [matBadge]="line.consumption.transactionCount"
                matBadgeColor="primary"
                (click)="viewTransactions.emit(line); $event.stopPropagation()"
                [matTooltip]="
                  'budget.viewTransactionsCount'
                    | transloco
                      : { label: line.consumption.transactionCountLabel }
                "
              >
                <mat-icon class="text-base! mr-1">receipt_long</mat-icon>
                <span class="ph-no-capture"
                  ><pulpe-amount
                    [value]="line.consumption.consumed"
                    [currency]="currency()"
                  />
                </span>
              </button>
            }
          </td>
        </ng-container>

        <!-- Remaining Column -->
        <ng-container matColumnDef="remaining">
          <th mat-header-cell *matHeaderCellDef class="text-right!">
            {{ 'budget.tableRemaining' | transloco }}
          </th>
          <td mat-cell *matCellDef="let line" class="text-right!">
            <pulpe-remaining-cell [line]="line" />
          </td>
        </ng-container>

        <!-- Balance Column -->
        <ng-container matColumnDef="balance">
          <th mat-header-cell *matHeaderCellDef class="text-right!">
            {{ 'budget.tableBalance' | transloco }}
          </th>
          <td mat-cell *matCellDef="let line" class="text-right!">
            <pulpe-balance-cell [line]="line" />
          </td>
        </ng-container>

        <!-- Recurrence Column -->
        <ng-container matColumnDef="recurrence">
          <th mat-header-cell *matHeaderCellDef>
            {{ 'budget.tableFrequency' | transloco }}
          </th>
          <td mat-cell *matCellDef="let line">
            @if ('recurrence' in line.data) {
              <div class="flex min-h-8 flex-col items-start gap-0.5">
                <mat-chip
                  class="bg-secondary-container chip-on-secondary-container"
                >
                  {{ line.data.recurrence | recurrenceLabel }}
                </mat-chip>
                <span class="text-label-small text-on-surface-variant">
                  {{
                    (line.metadata.isTemplateLinked
                      ? 'recurrence.fromTemplate'
                      : 'recurrence.fromBudget'
                    ) | transloco
                  }}
                </span>
              </div>
            } @else {
              <div class="flex h-8 items-center">
                <mat-chip
                  class="bg-secondary-container chip-on-secondary-container"
                >
                  {{ 'budget.oneTimeTransaction' | transloco }}
                </mat-chip>
              </div>
            }
          </td>
        </ng-container>

        <!-- Group Header Column -->
        <ng-container matColumnDef="groupHeader">
          <td
            mat-cell
            *matCellDef="let row"
            [attr.colspan]="displayedColumns.length"
            class="!py-3 !px-4"
          >
            <div class="flex items-center gap-2">
              <mat-icon class="text-lg">{{ row.metadata.groupIcon }}</mat-icon>
              <span class="text-title-medium font-semibold">
                {{ row.metadata.groupLabel }}
              </span>
              <span class="text-label-small text-on-surface-variant">
                ({{ row.metadata.itemCount }})
              </span>
            </div>
          </td>
        </ng-container>

        <!-- Actions Column -->
        <ng-container matColumnDef="actions">
          <th mat-header-cell *matHeaderCellDef></th>
          <td mat-cell *matCellDef="let line">
            <pulpe-actions-cell
              [line]="line"
              (edit)="startEdit($event)"
              (delete)="delete.emit($event)"
              (addTransaction)="addTransaction.emit($event)"
              (spread)="spread.emit($event)"
              (spreadTransaction)="spreadTransaction.emit($event)"
              (resetFromTemplate)="onResetFromTemplateClick($event)"
              (postpone)="postpone.emit($event)"
              (toggleCheck)="toggleCheck.emit($event)"
              (toggleTransactionCheck)="toggleTransactionCheck.emit($event)"
            />
          </td>
        </ng-container>

        <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
        <tr
          mat-row
          *matRowDef="let row; columns: ['groupHeader']; when: isGroupHeader"
          class="group-header-row"
        ></tr>
        <tr
          mat-row
          *matRowDef="let row; columns: displayedColumns"
          class="hover:bg-surface-container-low transition-opacity"
          [class.cursor-pointer]="row.metadata?.itemType === 'budget_line'"
          [class.opacity-50]="row.metadata?.isLoading"
          [class.pointer-events-none]="row.metadata?.isLoading"
          [class.line-through]="row.data?.checkedAt"
          [class.bg-surface-container-lowest]="
            row.metadata?.isNestedUnderEnvelope
          "
          [attr.data-testid]="'budget-line-' + row.metadata?.displayName"
          (click)="viewLineDetail(row, $event)"
        ></tr>

        <!-- No data row -->
        <tr class="mat-row" *matNoDataRow>
          <td
            class="mat-cell text-center py-8"
            [attr.colspan]="displayedColumns.length"
          >
            <p class="text-body-medium text-on-surface-variant">
              {{ 'budget.noForecastYet' | transloco }}
            </p>
            <button
              matButton="outlined"
              (click)="add.emit()"
              class="mt-4"
              data-testid="add-first-line-table"
            >
              <mat-icon>add</mat-icon>
              {{ 'budget.startPlanning' | transloco }}
            </button>
          </td>
        </tr>
      </table>
    </div>
  `,
  styles: `
    @reference "tailwindcss";
    :host {
      display: block;
    }

    table {
      background: transparent;
    }

    .mat-mdc-row {
      transition: background-color var(--pulpe-motion-fast)
        var(--pulpe-ease-standard);
    }

    .mat-mdc-row:hover {
      background-color: color-mix(
        in srgb,
        var(--mat-sys-on-surface) 6%,
        transparent
      );
    }

    .mat-mdc-row:not(.group-header-row) {
      height: auto;
    }

    .mat-mdc-row:not(.group-header-row) .mat-mdc-cell {
      padding-block: 0.75rem;
      vertical-align: top;
    }

    .chip-on-secondary-container {
      --mat-chip-label-text-color: var(--mat-sys-on-secondary-container);
    }

    .group-header-row {
      background-color: var(--mat-sys-surface-container);
      border-top: 1px solid var(--mat-sys-outline-variant);
    }

    .group-header-row:first-of-type {
      border-top: none;
    }

    tr.line-through {
      opacity: 0.7;
    }

    tr.line-through:hover {
      opacity: 0.85;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetTable {
  readonly #dialog = inject(MatDialog);
  readonly #logger = inject(Logger);
  readonly #transloco = inject(TranslocoService);
  readonly #userSettings = inject(UserSettingsStore);
  readonly #budgetDetailsDialogService = inject(BudgetDetailsDialogService);
  protected readonly currency = this.#userSettings.currency;

  // Inputs
  readonly tableData = input.required<TableRowItem[]>();
  readonly savingsGoalNameById = input<ReadonlyMap<string, string>>(new Map());
  readonly budgetPeriod = input.required<BudgetPeriod>();

  // Outputs
  readonly update = output<BudgetLineUpdate>();
  readonly delete = output<string>();
  readonly add = output<void>();
  readonly addTransaction = output<BudgetLine>();
  readonly viewTransactions = output<BudgetLineTableItem>();
  readonly spread = output<BudgetLineTableItem>();
  readonly spreadTransaction = output<Transaction>();
  readonly resetFromTemplate = output<string>();
  readonly postpone = output<string>();
  readonly toggleCheck = output<string>();
  readonly toggleTransactionCheck = output<string>();

  // Desktop columns
  readonly displayedColumns = [
    'name',
    'planned',
    'spent',
    'remaining',
    'balance',
    'recurrence',
    'actions',
  ];

  readonly trackByRow = (_: number, row: TableRowItem): string => {
    if (row.metadata.itemType === 'group_header') {
      return `group-${row.metadata.groupKind}`;
    }
    return (row as BudgetLineTableItem | TransactionTableItem).data.id;
  };

  readonly isGroupHeader = (_index: number, row: TableRowItem): boolean =>
    isGroupHeaderRow(row);

  // Row tap opens the detail (which surfaces the spread occurrences inline) —
  // only for envelope rows; transaction rows have no detail panel. Replaces the
  // explicit per-row "Voir les mois" button. Clicks bubbling up from an
  // interactive control inside the row (action-menu trigger, toggles, inline-edit
  // inputs, badges) must NOT open the detail — otherwise opening the ⋮ menu would
  // also open the detail overlay and swallow the menu items.
  protected viewLineDetail(row: TableRowItem, event: Event): void {
    if (row.metadata.itemType !== 'budget_line') return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        'button, a, input, textarea, mat-slide-toggle, [role="menuitem"]',
      )
    ) {
      return;
    }
    this.viewTransactions.emit(row as BudgetLineTableItem);
  }

  startEdit(item: BudgetLineTableItem): void {
    this.#openEditDialog(item);
  }

  async #openEditDialog(item: BudgetLineTableItem): Promise<void> {
    try {
      const result =
        await this.#budgetDetailsDialogService.openEditBudgetLineDialog(
          item.data,
          this.budgetPeriod(),
        );
      if (result) this.update.emit(result);
    } catch (error) {
      this.#logger.error('Failed to open edit dialog', {
        error,
        itemId: item.data.id,
      });
    }
  }

  async onResetFromTemplateClick(line: BudgetLineTableItem): Promise<void> {
    try {
      const dialogRef = this.#dialog.open(ConfirmationDialog, {
        data: {
          title: this.#transloco.translate('budget.resetFromTemplateTitle'),
          message: this.#transloco.translate('budget.resetFromTemplateMessage'),
          confirmText: this.#transloco.translate('budget.resetConfirm'),
          confirmColor: 'primary',
        } satisfies ConfirmationDialogData,
        width: '400px',
      });

      const confirmed = await firstValueFrom(dialogRef.afterClosed());
      if (confirmed) {
        this.resetFromTemplate.emit(line.data.id);
      }
    } catch (error) {
      this.#logger.error('Failed to open reset confirmation dialog', {
        error,
        lineId: line.data.id,
      });
    }
  }
}
