import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  type OnInit,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { Logger } from '@core/logging/logger';
import { ROUTES } from '@core/routing';
import { PulpeTitleStrategy } from '@core/routing/title-strategy';
import {
  type TemplateLine,
  type TemplateLinesBulkOperationsResponse,
} from 'pulpe-shared';
import { UserSettingsStore } from '@core/user-settings';
import { AppCurrencyPipe, CURRENCY_CONFIG } from '@core/currency';
import { ConfirmationDialog } from '@ui/dialogs/confirmation-dialog';
import { FinancialPills } from '@ui/financial-pills/financial-pills';
import { BaseLoading } from '@ui/loading';
import { firstValueFrom } from 'rxjs';
import { TemplateLinesGrid } from './components/template-lines-grid';
import {
  EditTemplateLineDialog,
  type EditTemplateLineDialogData,
} from './components/edit-template-line-dialog';
import type { TemplateLineFormInput } from './services/template-line-store';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import { BudgetTemplatesDialogService } from '../budget-templates-dialog.service';
import { TemplateDetailsStore } from './services/template-details-store';
import { TemplateLineStore } from './services/template-line-store';

@Component({
  selector: 'pulpe-template-detail',
  imports: [
    AppCurrencyPipe,
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    TemplateLinesGrid,
    BaseLoading,
    FinancialPills,
  ],
  providers: [
    TemplateDetailsStore,
    TemplateLineStore,
    BudgetTemplatesDialogService,
  ],
  template: `
    <div class="flex flex-col gap-8 min-w-0" data-testid="template-detail-page">
      @if (templateDetailsStore.isLoading()) {
        <pulpe-base-loading
          [message]="loadingMessage"
          size="large"
          [fullHeight]="true"
          testId="template-details-loading"
        />
      } @else if (templateDetailsStore.error()) {
        <div
          class="flex justify-center items-center h-full bg-error rounded-xl p-6"
          role="alert"
          aria-live="assertive"
        >
          <div class="text-center">
            <mat-icon class="mb-4 !text-4xl !w-9 !h-9" aria-hidden="true">
              error_outline
            </mat-icon>
            <p class="text-body-large">{{ loadingError }}</p>
            <button
              matButton="outlined"
              (click)="templateDetailsStore.reloadTemplateDetails()"
              class="mt-4"
              [attr.aria-label]="retryLoadingLabel"
            >
              {{ retryLabel }}
            </button>
          </div>
        </div>
      } @else {
        @let templateData = templateDetailsStore.templateDetails();
        @if (templateData) {
          <header class="flex shrink-0 gap-4 items-center">
            <button
              matIconButton
              (click)="navigateBack()"
              [attr.aria-label]="backLabel"
              class="shrink-0"
            >
              <mat-icon>arrow_back</mat-icon>
            </button>
            <div class="flex-1 min-w-0">
              <h1
                class="text-headline-medium md:text-display-small font-bold truncate ph-no-capture"
                [title]="templateData.template.name"
                data-testid="page-title"
              >
                {{ templateData.template.name }}
              </h1>
            </div>
            <div class="flex items-center gap-1 shrink-0 md:hidden">
              <button
                matIconButton
                class="warn-theme"
                (click)="deleteTemplate()"
                [attr.aria-label]="deleteAriaLabel"
                data-testid="delete-template-detail-button-mobile"
              >
                <mat-icon>delete</mat-icon>
              </button>
            </div>
            <div class="hidden md:flex items-center gap-2 shrink-0">
              <button
                matButton="filled"
                class="warn-theme"
                (click)="deleteTemplate()"
                [attr.aria-label]="deleteAriaLabel"
                data-testid="delete-template-detail-button"
              >
                <mat-icon>delete</mat-icon>
                {{ deleteLabel }}
              </button>
            </div>
          </header>

          <section
            class="shrink-0 space-y-6"
            aria-labelledby="financial-summary-heading"
          >
            <h2 id="financial-summary-heading" class="sr-only">
              {{ financialSummaryHeading }}
            </h2>

            <div
              class="text-center py-6 px-4 sm:py-8 sm:px-6 rounded-3xl"
              [class.bg-primary-container]="isPositiveBalance()"
              [class.bg-error-container]="!isPositiveBalance()"
            >
              <p
                class="text-body-large mb-3"
                [class.text-on-primary-container]="isPositiveBalance()"
                [class.text-on-error-container]="!isPositiveBalance()"
              >
                @if (isPositiveBalance()) {
                  {{ netBalanceLabel }}
                } @else {
                  {{ deficitLabel }}
                }
              </p>
              <div
                class="text-display-medium sm:text-display-large font-bold tracking-tight ph-no-capture"
                [class.text-on-primary-container]="isPositiveBalance()"
                [class.text-on-error-container]="!isPositiveBalance()"
                data-testid="template-hero-amount"
              >
                {{ absNetBalance() | appCurrency: currency() : '1.0-0' }}
              </div>
              <p
                class="text-body-medium mt-3"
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
              [locale]="locale()"
            />
          </section>

          <section
            class="flex flex-col flex-1 gap-4 min-h-0"
            aria-labelledby="forecasts-heading"
          >
            <h2 id="forecasts-heading" class="shrink-0 text-headline-small">
              {{ forecastsHeading }}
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
               donc plus d'aria-label à tenir en phase avec lui. -->
          <button
            matFab
            extended
            (click)="handleAddLine()"
            class="fab-button"
            data-testid="add-template-line-fab"
          >
            <mat-icon aria-hidden="true">add</mat-icon>
            {{ 'template.addLine' | transloco }}
          </button>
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

    /* Material tient la géométrie de la variante étendue (hauteur 56,
       corner-large), il n'y a donc rien à figer ici. Aplati comme sur la page
       d'accueil : DESIGN.md réserve le dégradé au hero. */
    .fab-button {
      position: fixed;
      bottom: calc(24px + env(safe-area-inset-bottom));
      right: 24px;
      z-index: 100;

      --mat-fab-container-color: var(--mat-sys-primary);
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);

      box-shadow: var(--mat-sys-level3);

      transition:
        transform 200ms var(--pulpe-ease-emphasized),
        box-shadow 200ms var(--pulpe-ease-emphasized);

      animation: fab-scale-in var(--pulpe-motion-base)
        var(--pulpe-ease-emphasized) both;

      &:hover {
        transform: scale(1.05);
        box-shadow: var(--mat-sys-level4);
      }

      &:active {
        transform: scale(0.95);
        box-shadow: var(--mat-sys-level1);
        transition-duration: 100ms;
      }
    }

    @keyframes fab-scale-in {
      0% {
        transform: scale(0);
        opacity: 0;
      }
      70% {
        transform: scale(1.08);
        opacity: 1;
      }
      100% {
        transform: scale(1);
        opacity: 1;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .fab-button {
        animation: none;
        transition: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TemplateDetail implements OnInit {
  protected readonly templateDetailsStore = inject(TemplateDetailsStore);
  readonly #templateLineStore = inject(TemplateLineStore);
  readonly #budgetTemplatesStore = inject(BudgetTemplatesStore);
  readonly #dialogService = inject(BudgetTemplatesDialogService);
  protected readonly currency = inject(UserSettingsStore).currency;
  protected readonly locale = computed(
    () => CURRENCY_CONFIG[this.currency()].numberLocale,
  );
  readonly #router = inject(Router);
  readonly #route = inject(ActivatedRoute);
  readonly #titleStrategy = inject(PulpeTitleStrategy);
  readonly #dialog = inject(MatDialog);
  readonly #injector = inject(Injector);
  readonly #transloco = inject(TranslocoService);
  readonly #logger = inject(Logger);
  readonly #currencyPipe = new AppCurrencyPipe();

  protected readonly loadingMessage =
    this.#transloco.translate('template.loading');
  protected readonly loadingError = this.#transloco.translate(
    'template.loadingError',
  );
  protected readonly retryLoadingLabel = this.#transloco.translate(
    'template.retryLoading',
  );
  protected readonly retryLabel = this.#transloco.translate('common.retry');
  protected readonly backLabel =
    this.#transloco.translate('template.backLabel');
  protected readonly deleteLabel = this.#transloco.translate('common.delete');
  protected readonly deleteAriaLabel = this.#transloco.translate(
    'template.deleteTitle',
  );
  protected readonly financialSummaryHeading = this.#transloco.translate(
    'template.financialSummary',
  );
  protected readonly netBalanceLabel = this.#transloco.translate(
    'template.netBalance',
  );
  protected readonly deficitLabel =
    this.#transloco.translate('template.deficit');
  protected readonly forecastsHeading = this.#transloco.translate(
    'template.forecastsHeading',
  );

  ngOnInit(): void {
    const templateId = this.#route.snapshot.paramMap.get('templateId');
    if (!templateId) return;
    this.templateDetailsStore.initializeTemplateId(templateId);
  }

  get #templateId(): string | null {
    return this.#route.snapshot.paramMap.get('templateId');
  }

  readonly absNetBalance = computed(() =>
    Math.abs(this.templateDetailsStore.netBalance()),
  );

  protected readonly isPositiveBalance = computed(
    () => this.templateDetailsStore.netBalance() >= 0,
  );

  protected readonly heroSubtitleParams = computed(() => ({
    amount: this.#currencyPipe.transform(
      this.absNetBalance(),
      this.currency(),
      '1.0-0',
    ),
  }));

  constructor() {
    effect(() => {
      const template = this.templateDetailsStore.template();
      if (template && template.name) {
        this.#titleStrategy.setTitle(template.name);
      }
    });
  }

  navigateBack() {
    this.#router.navigate(['/', ROUTES.BUDGET_TEMPLATES]);
  }

  async handleAddLine(): Promise<void> {
    const templateId = this.#templateId;
    const template = this.templateDetailsStore.template();
    if (!templateId || !template) return;

    const result = await this.#openLineDialog({ templateName: template.name });
    if (!result) return;

    const propagate = await this.#resolvePropagation(templateId);
    if (propagate === null) return;

    const response = await this.#templateLineStore.createLine(
      templateId,
      result,
      propagate,
    );
    this.#notifyAfterMutation(response, 'template.lineCreateSuccess');
  }

  async handleEditLine(line: TemplateLine): Promise<void> {
    const templateId = this.#templateId;
    const template = this.templateDetailsStore.template();
    if (!templateId || !template) return;

    const result = await this.#openLineDialog({
      line,
      templateName: template.name,
    });
    if (!result) return;

    const propagate = await this.#resolvePropagation(templateId);
    if (propagate === null) return;

    const response = await this.#templateLineStore.updateLine(
      templateId,
      line.id,
      result,
      propagate,
    );
    this.#notifyAfterMutation(response, 'template.lineUpdateSuccess');
  }

  async #openLineDialog(
    data: EditTemplateLineDialogData,
  ): Promise<TemplateLineFormInput | undefined> {
    const dialogRef = this.#dialog.open<
      EditTemplateLineDialog,
      EditTemplateLineDialogData,
      TemplateLineFormInput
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
    const templateId = this.#templateId;
    if (!templateId) return;

    const line = this.templateDetailsStore
      .allLines()
      .find((l) => l.id === lineId);
    if (!line) return;

    const dialogRef = this.#dialog.open(ConfirmationDialog, {
      data: {
        title: this.#transloco.translate('template.deleteLineTitle'),
        message: this.#transloco.translate('template.deleteLineConfirm'),
        confirmText: this.#transloco.translate('common.delete'),
        cancelText: this.#transloco.translate('common.cancel'),
        confirmColor: 'warn' as const,
      },
      width: '400px',
    });

    const confirmed = await firstValueFrom(dialogRef.afterClosed());
    if (!confirmed) return;

    const propagate = await this.#resolvePropagation(templateId);
    if (propagate === null) return;

    const response = await this.#templateLineStore.deleteLine(
      templateId,
      lineId,
      propagate,
    );
    this.#notifyAfterMutation(response, 'template.lineDeleteSuccess');
  }

  async deleteTemplate(): Promise<void> {
    const template = this.templateDetailsStore.template();
    const templateId = this.#templateId;
    if (!template || !templateId) return;

    let usage;
    try {
      usage = await this.#budgetTemplatesStore.checkUsage(templateId);
    } catch (error) {
      this.#logger.error('Failed to check template usage', error);
      this.#dialogService.notifyVerificationError();
      return;
    }

    if (usage.isUsed) {
      await this.#dialogService.openUsageDialog(
        templateId,
        template.name,
        usage.budgets,
      );
      return;
    }

    const confirmed = await this.#dialogService.openDeleteConfirmation(
      template.name,
    );
    if (!confirmed) return;

    await this.#budgetTemplatesStore.deleteTemplate(templateId);
    const deleteError = this.#budgetTemplatesStore.deleteTemplateError();
    if (deleteError) {
      this.#logger.error('Failed to delete template', deleteError);
      this.#dialogService.notifyTemplateDeleteError();
      return;
    }

    this.#dialogService.notifyTemplateDeleted();
    this.navigateBack();
  }

  async #resolvePropagation(templateId: string): Promise<boolean | null> {
    const template = this.templateDetailsStore.template();
    if (!template) return false;

    let usage;
    try {
      usage = await this.#budgetTemplatesStore.checkUsage(templateId);
    } catch (error) {
      this.#logger.error('Failed to check template usage', error);
      this.#dialogService.notifyVerificationError();
      return null;
    }

    if (!usage.isUsed) return false;

    const choice = await this.#dialogService.openPropagationDialog(
      template.name,
    );
    if (choice === null) return null;
    return choice === 'propagate';
  }

  #notifyAfterMutation(
    response: TemplateLinesBulkOperationsResponse | undefined,
    successKey: string,
  ): void {
    if (!response) {
      this.#dialogService.notifyMutationError();
      return;
    }
    this.#dialogService.notifyMutationSuccess(
      successKey,
      response.data.propagation,
    );
  }
}
