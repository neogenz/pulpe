import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  computed,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { startWith, debounceTime, map } from 'rxjs';
import type { SupportedCurrency } from 'pulpe-shared';
import { TemplateListItem } from './template-list-item';
import { type TemplateViewModel } from './template-view-model';
import { TranslocoPipe } from '@jsverse/transloco';
import { SearchBar } from '@ui/search-bar';

@Component({
  selector: 'pulpe-templates-list',
  imports: [
    MatIconModule,
    MatButtonModule,
    MatRadioModule,
    MatProgressSpinnerModule,
    TemplateListItem,
    SearchBar,
    TranslocoPipe,
  ],
  template: `
    <!-- One tone above the dialog surface, which is container-high itself. -->
    <pulpe-search-bar
      class="mb-2 md:mb-4 [&>div]:bg-surface-container-highest"
      [placeholder]="'template.searchLabel' | transloco"
      [value]="searchControl.value"
      (valueChange)="searchControl.setValue($event)"
    />

    <!-- Templates List -->
    <div class="template-list">
      @if (isLoading()) {
        <div class="flex justify-center items-center h-[200px]">
          <mat-progress-spinner
            mode="indeterminate"
            [diameter]="24"
            [attr.aria-label]="'template.loadingAriaLabel' | transloco"
            role="progressbar"
            class="pulpe-loading-indicator"
          ></mat-progress-spinner>
        </div>
      } @else if (hasError()) {
        <div
          class="flex flex-col items-center justify-center h-[200px] text-error"
        >
          <mat-icon class="text-display-small mb-2">error_outline</mat-icon>
          <p class="text-label-large">
            {{ 'template.loadErrorShort' | transloco }}
          </p>
          <button matButton (click)="retryRequested.emit()">
            {{ 'common.retry' | transloco }}
          </button>
        </div>
      } @else if (filteredTemplates().length === 0) {
        <div class="py-12 px-4 text-center text-on-surface-variant">
          <p class="text-body-medium">
            @if (searchTerm()) {
              <span class="ph-no-capture amounts-visible">{{
                'template.noResultsFor' | transloco: { term: searchTerm() }
              }}</span>
            } @else {
              {{ 'template.emptyTitle' | transloco }}
            }
          </p>
        </div>
      } @else {
        <mat-radio-group
          [value]="selectedTemplateId()"
          (change)="onTemplateSelect($event.value)"
          class="flex flex-col gap-2 md:gap-3"
          data-testid="template-selection-radio-group"
        >
          @for (
            templateViewModel of filteredTemplates();
            track templateViewModel.template.id
          ) {
            <pulpe-template-list-item
              [templateViewModel]="templateViewModel"
              [isSelected]="
                selectedTemplateId() === templateViewModel.template.id
              "
              [currency]="currency()"
              (selectTemplate)="onTemplateSelect($event)"
              (showDetails)="onShowDetails(templateViewModel)"
              [attr.data-testid]="
                'template-card-' + templateViewModel.template.id
              "
            />
          }
        </mat-radio-group>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .template-list {
      min-height: 250px;
      max-height: 350px;
      overflow-y: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatesList {
  // Inputs
  readonly templates = input<TemplateViewModel[]>([]);
  readonly selectedTemplateId = input<string | null>(null);
  readonly isLoading = input<boolean>(false);
  readonly hasError = input<boolean>(false);
  readonly currency = input<SupportedCurrency>('CHF');

  // Outputs
  readonly templateSelected = output<string>();
  readonly templateDetailsRequested = output<TemplateViewModel>();
  readonly retryRequested = output<void>();

  // Local search state
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly searchTerm = toSignal(
    this.searchControl.valueChanges.pipe(
      startWith(''),
      debounceTime(300),
      map((term) => term.toLowerCase().trim()),
    ),
    { initialValue: '' },
  );

  // Filtered templates based on search
  readonly filteredTemplates = computed(() => {
    const allTemplates = this.templates();
    const search = this.searchTerm();

    if (!search) {
      return allTemplates;
    }

    return allTemplates.filter((templateViewModel) => {
      const template = templateViewModel.template;
      return (
        template.name.toLowerCase().includes(search) ||
        template.description?.toLowerCase().includes(search)
      );
    });
  });

  onTemplateSelect(templateId: string): void {
    this.templateSelected.emit(templateId);
  }

  onShowDetails(templateViewModel: TemplateViewModel): void {
    this.templateDetailsRequested.emit(templateViewModel);
  }
}
