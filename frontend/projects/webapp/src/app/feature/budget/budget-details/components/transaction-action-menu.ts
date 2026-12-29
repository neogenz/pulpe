import { Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import type { Transaction } from 'pulpe-shared';
import type { TransactionTableItem } from '../view-models/table-items.view-model';

@Component({
  selector: 'pulpe-transaction-action-menu',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    MatDividerModule,
    TranslocoPipe,
  ],
  template: `
    <button
      matIconButton
      [matMenuTriggerFor]="actionMenu"
      (click)="$event.stopPropagation()"
      [attr.data-testid]="triggerTestIdPrefix() + item().data.id"
      [attr.aria-label]="'budget.rowActions' | transloco"
      class="shrink-0"
      [class]="buttonClass()"
    >
      <mat-icon>{{ menuIcon() }}</mat-icon>
    </button>

    <mat-menu #actionMenu="matMenu" xPosition="before">
      <div
        class="ph-no-capture px-4 py-2 text-label-medium text-on-surface-variant max-w-48 truncate"
        [matTooltip]="item().data.name"
        matTooltipClass="ph-no-capture"
        matTooltipShowDelay="500"
      >
        {{ item().data.name }}
      </div>
      <mat-divider />
      @if (isTableRow()) {
        @if (item().metadata.canSpread) {
          <button
            mat-menu-item
            (click)="spread.emit(item().data)"
            [attr.data-testid]="'spread-tx-' + item().data.id"
          >
            <mat-icon matMenuItemIcon>calendar_month</mat-icon>
            <span>{{ 'budgetLine.spread.spreadAction' | transloco }}</span>
          </button>
        }
      } @else {
        <button
          mat-menu-item
          (click)="edit.emit(item().data)"
          [attr.data-testid]="'edit-tx-' + item().data.id"
        >
          <mat-icon matMenuItemIcon>edit</mat-icon>
          <span>{{ 'common.edit' | transloco }}</span>
        </button>
      }
      <!-- A disabled button emits no pointer event: its wrapper carries the tooltip. -->
      <span
        class="block w-full"
        [matTooltip]="
          item().metadata.postponeDisabledReason
            ? (item().metadata.postponeDisabledReason
              | transloco: { month: item().metadata.postponeTargetLabel })
            : ''
        "
      >
        <button
          mat-menu-item
          [disabled]="item().metadata.isPostponeDisabled"
          (click)="postpone.emit(item().data.id)"
          [attr.data-testid]="'postpone-tx-' + item().data.id"
        >
          <mat-icon matMenuItemIcon>event_upcoming</mat-icon>
          <span>{{ 'budget.postpone' | transloco }}</span>
        </button>
      </span>
      @if (item().metadata.canSpread && !isTableRow()) {
        <button
          mat-menu-item
          (click)="spread.emit(item().data)"
          [attr.data-testid]="'spread-tx-' + item().data.id"
        >
          <mat-icon matMenuItemIcon>calendar_month</mat-icon>
          <span>{{ 'budgetLine.spread.spreadAction' | transloco }}</span>
        </button>
      }
      <button
        mat-menu-item
        (click)="delete.emit(item().data.id)"
        [attr.data-testid]="'delete-tx-' + item().data.id"
        class="warn-theme"
      >
        <mat-icon matMenuItemIcon>delete</mat-icon>
        <span>{{ 'common.delete' | transloco }}</span>
      </button>
    </mat-menu>
  `,
  styles: `
    :host {
      display: inline-block;
    }
  `,
})
export class TransactionActionMenu {
  readonly item = input.required<TransactionTableItem>();
  readonly triggerTestIdPrefix = input('tx-menu-');
  readonly menuIcon = input('more_vert');
  readonly buttonClass = input('');
  /** The table lists « Lisser » first and has no « Modifier ». */
  readonly isTableRow = input(false);

  readonly edit = output<Transaction>();
  readonly delete = output<string>();
  readonly postpone = output<string>();
  readonly spread = output<Transaction>();
}
