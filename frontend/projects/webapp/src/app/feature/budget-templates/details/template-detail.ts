import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { Logger } from '@core/logging/logger';
import { ROUTES } from '@core/routing';
import { PulpeTitleStrategy } from '@core/routing/title-strategy';
import { Toasts } from '@core/toasts/toasts';
import {
  formatAmount,
  type TemplateLine,
  type TemplateLinesPropagationSummary,
  type TemplateUsageResponse,
} from 'pulpe-shared';
import { UserSettingsStore } from '@core/user-settings';
import { Amount } from '@ui/amount/amount';
import { confirm } from '@ui/dialogs/confirmation-dialog';
import { FinancialPills } from '@ui/financial-pills/financial-pills';
import { BaseLoading } from '@ui/loading';
import { StateCard } from '@ui/state-card/state-card';
import { firstValueFrom } from 'rxjs';
import { TemplateUsageDialog } from '../components/dialogs/template-usage-dialog';
import { TemplateLinesGrid } from './components/template-lines-grid';
import {
  EditTemplateLineDialog,
  type EditTemplateLineDialogData,
} from './components/edit-template-line-dialog';
import {
  TemplatePropagationDialog,
  type TemplatePropagationChoice,
} from './components/template-propagation-dialog';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import {
  TemplateDetailsStore,
  type TemplateLineDraft,
} from './services/template-details-store';

@Component({
  selector: 'pulpe-template-detail',
  imports: [
    Amount,
    MatButtonModule,
    MatMenuModule,
    MatIconModule,
    TranslocoPipe,
    TemplateLinesGrid,
    BaseLoading,
    FinancialPills,
    StateCard,
  ],
  providers: [TemplateDetailsStore],
  template: `
    <div class="flex flex-col gap-8 min-w-0" data-testid="template-detail-page">
      @if (templateDetailsStore.isLoading()) {
        <pulpe-base-loading
          [message]="'template.loading' | transloco"
          size="large"
          [fullHeight]="true"
          testId="template-details-loading"
        />
      } @else if (templateDetailsStore.error()) {
        <div role="alert" aria-live="assertive">
          <pulpe-state-card
            variant="error"
            [title]="'common.error' | transloco"
            [message]="'template.loadingError' | transloco"
            [actionLabel]="'template.retryLoading' | transloco"
            (action)="templateDetailsStore.reloadTemplateDetails()"
            testId="template-details-error"
          />
        </div>
      } @else {
        @let templateData = templateDetailsStore.templateDetails();
        @if (templateData) {
          <header class="flex shrink-0 gap-4 items-center">
            <button
              matIconButton
              (click)="navigateBack()"
              [attr.aria-label]="'template.backLabel' | transloco"
              class="shrink-0"
            >
              <mat-icon>arrow_back</mat-icon>
            </button>
            <div class="flex-1 min-w-0">
              <h1
                class="page-title truncate ph-no-capture"
                [title]="templateData.template.name"
                data-testid="page-title"
              >
                {{ templateData.template.name }}
              </h1>
            </div>
            <div class="shrink-0">
              <button
                matIconButton
                [matMenuTriggerFor]="actions"
                [attr.aria-label]="'common.more' | transloco"
                data-testid="template-detail-actions-button"
              >
                <mat-icon>more_vert</mat-icon>
              </button>
              <mat-menu #actions xPosition="before">
                <button
                  mat-menu-item
                  class="warn-theme"
                  (click)="deleteTemplate()"
                  [attr.aria-label]="'template.deleteTitle' | transloco"
                  data-testid="delete-template-detail-button"
                >
                  <mat-icon matMenuItemIcon>delete</mat-icon>
                  <span>{{ 'common.delete' | transloco }}</span>
                </button>
              </mat-menu>
            </div>
          </header>

          <section
            class="shrink-0 space-y-6"
            aria-labelledby="financial-summary-heading"
          >
            <h2 id="financial-summary-heading" class="sr-only">
              {{ 'template.financialSummary' | transloco }}
            </h2>

            <div
              class="text-center py-6 px-4 sm:py-8 sm:px-6 rounded-hero"
              [class.bg-primary-container]="isPositiveBalance()"
              [class.bg-error-container]="!isPositiveBalance()"
            >
              <p
                class="text-body-large mb-3"
                [class.text-on-primary-container]="isPositiveBalance()"
                [class.text-on-error-container]="!isPositiveBalance()"
              >
                @if (isPositiveBalance()) {
                  {{ 'template.netBalance' | transloco }}
                } @else {
                  {{ 'template.deficit' | transloco }}
                }
              </p>
              <div
                class="text-display-medium sm:text-display-large font-bold tracking-tight ph-no-capture"
                [class.text-on-primary-container]="isPositiveBalance()"
                [class.text-on-error-container]="!isPositiveBalance()"
                data-testid="template-hero-amount"
              >
                <pulpe-amount
                  [value]="absNetBalance()"
                  [currency]="currency()"
                />
              </div>
              <p
                class="ph-no-capture text-body-medium mt-3"
                [class.text-on-primary-container]="isPositiveBalance()"
                [class.text-on-error-container]="!isPositiveBalance()"
                data-testid="template-hero-subtitle"
              >
                @if (isPositiveBalance()) {
                  {{
                    'template.heroSubtitleComfortable'
                      | transloco: heroSubtitleParams()
                  }}
                } @else {
                  {{
                    'template.heroSubtitleDeficit'
                      | transloco: heroSubtitleParams()
                  }}
                }
              </p>
            </div>

            <pulpe-financial-pills
              [totals]="{
                income: templateDetailsStore.totals().income,
                expenses: templateDetailsStore.totals().expense,
                savings: templateDetailsStore.totals().savings,
              }"
              [currency]="currency()"
            />
          </section>

          <section
            class="flex flex-col flex-1 gap-4 min-h-0"
            aria-labelledby="forecasts-heading"
          >
            <h2 id="forecasts-heading" class="shrink-0 text-headline-small">
              {{ 'template.forecastsHeading' | transloco }}
            </h2>

            <pulpe-template-lines-grid
              [lines]="templateDetailsStore.templateLines()"
              [separatedAccounts]="templateDetailsStore.separatedAccounts()"
              [currency]="currency()"
              [savingsGoalNameById]="templateDetailsStore.savingsGoalNameById()"
              (edit)="handleEditLine($event)"
              (delete)="handleDeleteLine($event)"
              (add)="handleAddLine()"
            />
          </section>

          <!-- Étendu comme sur la page d'accueil : le verbe se lit avant
               l'appui, sans qu'il faille déduire une intention d'un « + ». Le
               libellé visible tient aussi lieu de nom accessible, il n'y a
               donc plus d'aria-label à tenir en phase avec lui. Sans ligne,
               le bouton de l'état vide suffit : le FAB le recouvrirait. Les
               lignes d'un compte séparé comptent : avec elles seules, la
               grille n'affiche pas d'état vide et le FAB reste le seul accès. -->
          @if (templateDetailsStore.allLines().length > 0) {
            <button
              matFab
              extended
              (click)="handleAddLine()"
              class="pulpe-fab"
              data-testid="add-template-line-fab"
            >
              <mat-icon aria-hidden="true">add</mat-icon>
              {{ 'template.addLine' | transloco }}
            </button>
          }
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      padding-bottom: 100px;
    }
  `,
})
export default class TemplateDetail {
  readonly templateId = input.required<string, string>({
    transform: (id) => id.toLowerCase(),
  });

  protected readonly templateDetailsStore = inject(TemplateDetailsStore);
  readonly #budgetTemplatesStore = inject(BudgetTemplatesStore);
  readonly #toasts = inject(Toasts);
  protected readonly currency = inject(UserSettingsStore).currency;
  readonly #router = inject(Router);
  readonly #titleStrategy = inject(PulpeTitleStrategy);
  readonly #dialog = inject(MatDialog);
  readonly #injector = inject(Injector);
  readonly #transloco = inject(TranslocoService);
  readonly #logger = inject(Logger);
  readonly #destroyRef = inject(DestroyRef);

  readonly absNetBalance = computed(() =>
    Math.abs(this.templateDetailsStore.netBalance()),
  );

  protected readonly isPositiveBalance = computed(
    () => this.templateDetailsStore.netBalance() >= 0,
  );

  protected readonly heroSubtitleParams = computed(() => ({
    amount: formatAmount(this.absNetBalance(), this.currency()),
  }));

  constructor() {
    effect(() =>
      this.templateDetailsStore.initializeTemplateId(this.templateId()),
    );

    effect(() => {
      const template = this.templateDetailsStore.template();
      if (template) this.#titleStrategy.setTitle(template.name);
    });
  }

  navigateBack() {
    this.#router.navigate(['/', ROUTES.BUDGET_TEMPLATES]);
  }

  async handleAddLine(): Promise<void> {
    await this.#writeLine(
      {},
      (draft, propagate) =>
        this.templateDetailsStore.createLine(draft, propagate),
      'template.lineCreateSuccess',
    );
  }

  async handleEditLine(line: TemplateLine): Promise<void> {
    await this.#writeLine(
      { line },
      (draft, propagate) =>
        this.templateDetailsStore.updateLine(line.id, draft, propagate),
      'template.lineUpdateSuccess',
    );
  }

  async #writeLine(
    data: EditTemplateLineDialogData,
    write: (
      draft: TemplateLineDraft,
      propagate: boolean,
    ) => Promise<TemplateLinesPropagationSummary | null>,
    successKey: string,
  ): Promise<void> {
    const template = this.templateDetailsStore.template();
    if (!template) return;

    const draft = await this.#openLineDialog(data);
    if (!draft) return;

    const propagate = await this.#resolvePropagation(template);
    if (propagate === null) return;

    await this.#notifyAfter(write(draft, propagate), successKey);
  }

  async #openLineDialog(
    data: EditTemplateLineDialogData,
  ): Promise<TemplateLineDraft | undefined> {
    const dialogRef = this.#dialog.open<
      EditTemplateLineDialog,
      EditTemplateLineDialogData,
      TemplateLineDraft
    >(EditTemplateLineDialog, {
      data,
      width: '600px',
      maxWidth: '95vw',
      injector: this.#injector,
      autoFocus: true,
      restoreFocus: true,
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  async handleDeleteLine(lineId: string): Promise<void> {
    const line = this.templateDetailsStore
      .allLines()
      .find((l) => l.id === lineId);
    const template = this.templateDetailsStore.template();
    if (!line || !template) return;

    const confirmed = await this.#confirmDeletion(
      'template.deleteLineTitle',
      this.#transloco.translate('template.deleteLineConfirm'),
    );
    if (!confirmed) return;

    const propagate = await this.#resolvePropagation(template);
    if (propagate === null) return;

    await this.#notifyAfter(
      this.templateDetailsStore.deleteLine(lineId, propagate),
      'template.lineDeleteSuccess',
    );
  }

  async deleteTemplate(): Promise<void> {
    const template = this.templateDetailsStore.template();
    if (!template) return;

    const usage = await this.#checkUsage(template.id);
    if (!usage || this.#hasLeft(template.id)) return;

    if (usage.isUsed) {
      this.#dialog.open(TemplateUsageDialog, {
        data: { templateName: template.name, budgets: usage.budgets },
        width: '90vw',
        maxWidth: '600px',
      });
      return;
    }

    const confirmed = await this.#confirmDeletion(
      'template.deleteTitle',
      this.#transloco.translate('template.deleteConfirm', {
        name: template.name,
      }),
    );
    if (!confirmed || this.#hasLeft(template.id)) return;

    try {
      await this.#budgetTemplatesStore.deleteTemplate(template.id);
    } catch (error) {
      this.#logger.error('Failed to delete template', error);
      this.#toasts.show(this.#transloco.translate('template.deleteCheckError'));
      return;
    }

    this.#toasts.show(this.#transloco.translate('template.deleted'), {
      action: null,
      duration: 3000,
    });
    if (!this.#hasLeft(template.id)) this.navigateBack();
  }

  // Angular reuses this page when the history opens another template while a dialog is pending.
  #hasLeft(templateId: string): boolean {
    return this.#destroyRef.destroyed || this.templateId() !== templateId;
  }

  #confirmDeletion(titleKey: string, message: string): Promise<boolean> {
    return confirm(this.#dialog, {
      title: this.#transloco.translate(titleKey),
      message,
      confirmText: this.#transloco.translate('common.delete'),
      confirmColor: 'warn',
    });
  }

  /** Null when the check failed: nothing may be deleted or saved without its answer. */
  async #checkUsage(
    templateId: string,
  ): Promise<TemplateUsageResponse['data'] | null> {
    try {
      return await this.#budgetTemplatesStore.checkUsage(templateId);
    } catch (error) {
      this.#logger.error('Failed to check template usage', error);
      this.#toasts.show(
        this.#transloco.translate('template.verificationCheckError'),
      );
      return null;
    }
  }

  /** Null when the user gave up, or when the usage could not be checked. */
  async #resolvePropagation(template: {
    id: string;
    name: string;
  }): Promise<boolean | null> {
    const usage = await this.#checkUsage(template.id);
    if (!usage || this.#hasLeft(template.id)) return null;
    if (!usage.isUsed) return false;

    const choice = await firstValueFrom(
      this.#dialog
        .open<
          TemplatePropagationDialog,
          { templateName: string },
          TemplatePropagationChoice | null
        >(TemplatePropagationDialog, {
          data: { templateName: template.name },
          width: '520px',
          maxWidth: '95vw',
        })
        .afterClosed(),
    );
    if (!choice || this.#hasLeft(template.id)) return null;
    return choice === 'propagate';
  }

  async #notifyAfter(
    write: Promise<TemplateLinesPropagationSummary | null>,
    successKey: string,
  ): Promise<void> {
    let propagation: TemplateLinesPropagationSummary | null;
    try {
      propagation = await write;
    } catch {
      this.#toasts.show(this.#transloco.translate('template.saveError'));
      return;
    }
    const count =
      propagation?.mode === 'propagate' ? propagation.affectedBudgetsCount : 0;
    const key =
      count === 0
        ? successKey
        : count === 1
          ? 'template.updatedWithBudgetsSingular'
          : 'template.updatedWithBudgetsPlural';
    this.#toasts.show(this.#transloco.translate(key, { count }), {
      action: null,
      duration: 4000,
    });
  }
}
