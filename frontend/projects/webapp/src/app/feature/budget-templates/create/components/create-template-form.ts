import { Component, computed, input, output, signal } from '@angular/core';
import {
  disabled,
  form,
  FormField,
  FormRoot,
  maxLength,
  validate,
} from '@angular/forms/signals';
import { TranslocoPipe } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { type BudgetTemplateCreate } from 'pulpe-shared';
import { requiredText, touchedFieldErrors } from '@core/validators';

const normalizeName = (name: string) => name.trim().toLowerCase();

@Component({
  selector: 'pulpe-create-template-form',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatCheckboxModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    MatDividerModule,
    TranslocoPipe,
  ],
  template: `
    <div
      class="relative space-y-4 md:space-y-6"
      data-testid="template-form-container"
    >
      <!-- Loading overlay during form submission -->
      @if (isCreating()) {
        <div
          class="absolute inset-0 bg-surface/50 flex items-center justify-center z-10 rounded-corner-medium"
        >
          <div class="flex flex-col items-center gap-3">
            <mat-spinner diameter="32"></mat-spinner>
            <span class="text-body-medium text-on-surface-variant font-medium">
              {{ 'template.creating' | transloco }}
            </span>
          </div>
        </div>
      }

      @if (templateCount() > 0) {
        <div class="text-body-medium text-on-surface-variant">
          {{
            'template.counter'
              | transloco: { count: templateCount(), max: maxTemplates() }
          }}
        </div>
      }

      <form
        [formRoot]="templateForm"
        (keydown.escape)="onEscapeKey()"
        data-testid="template-form"
      >
        <!-- Grid container with responsive columns and MD3 spacing -->
        <div class="flex flex-col gap-4 md:gap-6 pt-4">
          <!-- Name field - full width for optimal UX -->
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>{{ 'template.nameLabel' | transloco }}</mat-label>
            <input
              matInput
              [formField]="templateForm.name"
              data-testid="template-name-input"
            />
            <mat-hint align="end">
              {{ templateForm.name().value().length }}/50
            </mat-hint>
            @if (nameErrors().required) {
              <mat-error data-testid="name-error">
                {{ 'template.nameRequired' | transloco }}
              </mat-error>
            } @else if (nameErrors().duplicateName) {
              <mat-error data-testid="name-error">
                {{ 'template.nameAlreadyUsed' | transloco }}
              </mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline" class="w-full">
            <mat-label>{{ 'template.descriptionLabel' | transloco }}</mat-label>
            <textarea
              matInput
              [formField]="templateForm.description"
              rows="3"
              [attr.aria-label]="'template.descriptionAriaLabel' | transloco"
              data-testid="template-description-input"
            ></textarea>
            <mat-hint align="end">
              {{ templateForm.description().value().length }}/200
            </mat-hint>
            @if (descriptionErrors().maxLength) {
              <mat-error>
                {{ 'template.descriptionMaxLength' | transloco }}
              </mat-error>
            }
          </mat-form-field>

          <div class="flex items-center gap-2">
            <mat-checkbox
              [formField]="templateForm.isDefault"
              data-testid="template-default-checkbox"
              [attr.aria-label]="'template.isDefaultAriaLabel' | transloco"
              class="min-h-[44px] flex items-center"
            >
              {{ 'template.isDefaultLabel' | transloco }}
            </mat-checkbox>
            <mat-icon
              [matTooltip]="'template.isDefaultTooltip' | transloco"
              matTooltipPosition="above"
              [attr.aria-label]="'template.isDefaultAriaInfo' | transloco"
              class="!text-on-surface-variant cursor-help"
              tabindex="0"
            >
              info
            </mat-icon>
          </div>

          @if (templateForm.isDefault().value() && defaultTemplateName()) {
            <div
              class="p-4 rounded-corner-medium bg-error-container text-on-error-container flex items-center gap-3"
              role="alert"
              aria-live="polite"
              data-testid="default-warning-panel"
            >
              <mat-icon
                class="text-on-secondary-container shrink-0 mt-0.5"
                aria-hidden="true"
              >
                info
              </mat-icon>
              <span
                class="ph-no-capture amounts-visible flex-1 text-body-medium leading-relaxed"
              >
                {{
                  'template.overrideDefault'
                    | transloco: { name: defaultTemplateName() }
                }}
              </span>
            </div>
          }

          <!-- Template limit information -->
          @if (isLimitReached()) {
            <div class="col-span-1">
              <div
                id="limit-reached-info"
                class="p-4 bg-error-container text-on-error-container rounded-corner-medium flex items-start gap-3"
                role="status"
                aria-live="polite"
              >
                <mat-icon class="text-on-error-container! shrink-0 mt-0.5"
                  >warning</mat-icon
                >
                <span class="text-body-medium leading-relaxed">
                  {{
                    'template.limitReachedInfo'
                      | transloco: { max: maxTemplates() }
                  }}
                </span>
              </div>
            </div>
          }
        </div>

        <!-- Divider to separate form from actions -->
        <mat-divider class="!mt-4 !mb-4" />

        <!-- Action buttons aligned right with mobile-first responsive layout -->
        <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            matButton
            (click)="cancelForm.emit()"
            [disabled]="isCreating()"
            data-testid="cancel-button"
            type="button"
          >
            {{ 'common.cancel' | transloco }}
          </button>
          <button
            matButton="filled"
            type="submit"
            [disabled]="!canSubmit()"
            data-testid="template-submit-button"
          >
            {{ submitLabelKey() | transloco }}
          </button>
        </div>
      </form>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class CreateTemplateForm {
  readonly isCreating = input(false);
  readonly templateCount = input(0);
  readonly maxTemplates = input.required<number>();
  readonly existingTemplateNames = input<readonly string[]>([]);
  readonly defaultTemplateName = input<string | null>(null);

  readonly addTemplate = output<BudgetTemplateCreate>();
  readonly cancelForm = output<void>();

  protected readonly templateForm = form(
    signal({ name: '', description: '', isDefault: false }),
    (path) => {
      disabled(path, () => this.isCreating());
      requiredText(path.name);
      maxLength(path.name, 50);
      validate(path.name, ({ value }) =>
        this.#usedNames().has(normalizeName(value()))
          ? { kind: 'duplicateName' }
          : null,
      );
      // `maxLength` would make the browser cut a long paste without a word.
      validate(path.description, ({ value }) =>
        value().length > 200 ? { kind: 'maxLength' } : null,
      );
    },
    { submission: { action: async () => this.#emitTemplate() } },
  );

  readonly #usedNames = computed(
    () => new Set(this.existingTemplateNames().map(normalizeName)),
  );
  protected readonly nameErrors = touchedFieldErrors(
    () => this.templateForm.name,
    'required',
    'duplicateName',
  );
  protected readonly descriptionErrors = touchedFieldErrors(
    () => this.templateForm.description,
    'maxLength',
  );

  // Hidden during creation: the new template would count itself.
  protected readonly isLimitReached = computed(
    () => !this.isCreating() && this.templateCount() >= this.maxTemplates(),
  );
  protected readonly canSubmit = computed(
    () =>
      this.templateForm().valid() &&
      !this.isCreating() &&
      !this.isLimitReached(),
  );
  protected readonly submitLabelKey = computed(() => {
    if (this.isCreating()) return 'template.submitCreating';
    return this.isLimitReached()
      ? 'template.submitLimitReached'
      : 'template.submitCreate';
  });

  #emitTemplate(): void {
    const { name, description, isDefault } = this.templateForm().value();
    this.addTemplate.emit({
      name: name.trim(),
      description: description.trim() || undefined,
      isDefault,
      lines: [],
    });
  }

  protected onEscapeKey(): void {
    if (!this.isCreating()) this.cancelForm.emit();
  }
}
