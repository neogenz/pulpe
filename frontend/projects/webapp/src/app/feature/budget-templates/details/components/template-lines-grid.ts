import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import type {
  SeparatedTemplateLines,
  SupportedCurrency,
  TemplateLine,
  TransactionKind,
} from 'pulpe-shared';
import { FinancialKindDirective } from '@ui/financial-kind';
import { TemplateLineCard } from './template-line-card';
import { ListSettleDirective } from '@ui/list-settle';
import { StateCard } from '@ui/state-card/state-card';

interface TemplateLineGroup {
  kind: TransactionKind;
  icon: string;
  labelKey: string;
  lines: TemplateLine[];
}

@Component({
  selector: 'pulpe-template-lines-grid',
  hostDirectives: [ListSettleDirective],
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    TemplateLineCard,
    StateCard,
    FinancialKindDirective,
  ],
  template: `
    @if (lines().length === 0 && separatedAccounts().length === 0) {
      <pulpe-state-card
        variant="empty"
        [title]="'template.emptyState.title' | transloco"
        [message]="'template.emptyState.subtitle' | transloco"
        testId="template-empty-state"
      >
        <button
          matButton="filled"
          class="mt-6"
          (click)="add.emit()"
          data-testid="template-empty-state-add"
        >
          <mat-icon>add</mat-icon>
          {{ 'template.addLine' | transloco }}
        </button>
      </pulpe-state-card>
    } @else {
      <div class="flex flex-col gap-8">
        @for (group of groupedLines(); track group.kind) {
          <section
            class="flex flex-col gap-3"
            [attr.data-testid]="'template-lines-group-' + group.kind"
          >
            <header class="flex items-center gap-2 text-title-medium">
              <mat-icon [pulpeFinancialKind]="group.kind">
                {{ group.icon }}
              </mat-icon>
              <span class="font-medium">{{ group.labelKey | transloco }}</span>
              <span
                class="text-label-medium text-on-surface-variant ml-1"
                [attr.data-testid]="'template-lines-group-count-' + group.kind"
              >
                ({{ group.lines.length }})
              </span>
            </header>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              @for (line of group.lines; track line.id) {
                <pulpe-template-line-card
                  animate.enter="pulpe-item-enter"
                  animate.leave="pulpe-item-leave"
                  [line]="line"
                  [currency]="currency()"
                  [linkedGoalName]="
                    savingsGoalNameById().get(line.savingsGoalId ?? '')
                  "
                  (edit)="edit.emit($event)"
                  (delete)="delete.emit($event)"
                />
              }
            </div>
          </section>
        }
        @for (section of separatedAccounts(); track section.accountId) {
          <section
            class="flex flex-col gap-3"
            [attr.data-testid]="'template-lines-separated-' + section.accountId"
          >
            <header class="flex flex-col gap-1">
              <div class="flex items-center gap-2 text-title-medium">
                <span class="ph-no-capture font-medium">{{
                  section.accountName
                }}</span>
                <span
                  class="text-label-medium text-on-surface-variant rounded-full bg-surface-container-high px-2 py-0.5"
                >
                  {{ 'budget.separatedAccount.badge' | transloco }}
                </span>
              </div>
              <p class="text-body-medium text-on-surface-variant">
                {{ 'budget.separatedAccount.notCounted' | transloco }}
              </p>
            </header>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              @for (line of section.lines; track line.id) {
                <pulpe-template-line-card
                  animate.enter="pulpe-item-enter"
                  animate.leave="pulpe-item-leave"
                  [line]="line"
                  [currency]="currency()"
                  [linkedGoalName]="
                    savingsGoalNameById().get(line.savingsGoalId ?? '')
                  "
                  (edit)="edit.emit($event)"
                  (delete)="delete.emit($event)"
                />
              }
            </div>
          </section>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class TemplateLinesGrid {
  readonly lines = input.required<readonly TemplateLine[]>();
  readonly separatedAccounts = input<readonly SeparatedTemplateLines[]>([]);
  readonly currency = input<SupportedCurrency>('CHF');
  readonly savingsGoalNameById = input<ReadonlyMap<string, string>>(new Map());
  readonly edit = output<TemplateLine>();
  readonly delete = output<string>();
  readonly add = output<void>();

  protected readonly groupedLines = computed<TemplateLineGroup[]>(() => {
    const lines = this.lines();
    const groups: TemplateLineGroup[] = [
      {
        kind: 'income',
        icon: 'trending_up',
        labelKey: 'template.incomeGroupLabel',
        lines: lines.filter((line) => line.kind === 'income'),
      },
      {
        kind: 'saving',
        icon: 'savings',
        labelKey: 'template.savingsGroupLabel',
        lines: lines.filter((line) => line.kind === 'saving'),
      },
      {
        kind: 'expense',
        icon: 'trending_down',
        labelKey: 'template.expensesGroupLabel',
        lines: lines.filter((line) => line.kind === 'expense'),
      },
    ];
    return groups.filter((group) => group.lines.length > 0);
  });
}
