import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { Toasts } from '@core/toasts/toasts';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { type Tag } from 'pulpe-shared';
import { TagStore } from '@core/tag';
import { BaseLoading } from '@ui/loading';
import { confirm } from '@ui/dialogs/confirmation-dialog';
import { NameDialog, type NameDialogData } from '@ui/dialogs/name-dialog';
import { StateCard } from '@ui/state-card/state-card';

const TAG_NAME_MAX_LENGTH = 30;

@Component({
  selector: 'pulpe-tags-settings-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    TranslocoPipe,
    BaseLoading,
    StateCard,
  ],
  template: `
    <div
      class="flex flex-col gap-8 w-full max-w-5xl min-w-0 pb-8"
      data-testid="tags-settings-page"
    >
      <header class="pulpe-page-header" data-testid="page-header">
        <div class="min-w-0">
          <h1 class="page-title truncate" data-testid="page-title">
            {{ 'pageTitle.settingsTags' | transloco }}
          </h1>
          <p class="text-body-medium text-on-surface-variant mt-1">
            {{ 'settings.tags.description' | transloco }}
          </p>
          @if (!store.tags.isInitialLoading() && !hasFailed()) {
            <p
              class="text-body-medium text-on-surface-variant mt-1"
              data-testid="tag-counter"
            >
              {{
                (tagCount() === 1
                  ? 'settings.tags.countOne'
                  : 'settings.tags.countMany'
                ) | transloco: { count: tagCount() }
              }}
            </p>
          }
        </div>
        <div class="flex gap-2 items-center shrink-0 ml-auto">
          <button
            matButton="filled"
            class="shrink-0"
            [disabled]="!canCreate()"
            (click)="onCreate()"
            data-testid="create-tag-button"
          >
            <mat-icon>add</mat-icon>
            {{ 'settings.tags.create' | transloco }}
          </button>
        </div>
      </header>

      @if (store.tags.isInitialLoading()) {
        <pulpe-base-loading
          [message]="'settings.tags.loading' | transloco"
          size="large"
          testId="tags-loading"
        />
      } @else if (hasFailed()) {
        <pulpe-state-card
          variant="error"
          [title]="'settings.tags.errorTitle' | transloco"
          [message]="'settings.tags.errorMessage' | transloco"
          [actionLabel]="'common.retry' | transloco"
          (action)="store.tags.reload()"
          testId="tags-error"
        />
      } @else if (tagCount() === 0) {
        <pulpe-state-card
          variant="empty"
          [title]="'settings.tags.emptyTitle' | transloco"
          [message]="'settings.tags.emptyMessage' | transloco"
          testId="tags-empty"
        />
      } @else {
        <ul
          class="rounded-2xl border border-outline-variant overflow-hidden divide-y divide-outline-variant"
          [attr.aria-label]="'settings.tags.listLabel' | transloco"
          data-testid="tags-list"
        >
          @for (tag of store.tags.value() ?? []; track tag.id) {
            <li
              class="flex items-center gap-4 min-h-16 px-5 py-3 bg-surface-container-low"
              data-testid="tag-row"
            >
              <mat-icon class="text-on-surface-variant!" aria-hidden="true"
                >sell</mat-icon
              >
              <span
                class="ph-no-capture amounts-visible text-body-large break-words min-w-0 flex-1"
                data-testid="tag-name"
              >
                {{ tag.name }}
              </span>
              <button
                matIconButton
                [matMenuTriggerFor]="actions"
                [attr.aria-label]="
                  'settings.tags.menu' | transloco: { name: tag.name }
                "
                data-testid="tag-menu-button"
              >
                <mat-icon>more_vert</mat-icon>
              </button>
              <mat-menu #actions="matMenu" xPosition="before">
                <button
                  mat-menu-item
                  (click)="onRename(tag)"
                  data-testid="rename-tag-action"
                >
                  <mat-icon>edit</mat-icon>
                  <span>{{ 'settings.tags.rename' | transloco }}</span>
                </button>
                <button
                  mat-menu-item
                  class="warn-theme"
                  (click)="onDelete(tag)"
                  data-testid="delete-tag-action"
                >
                  <mat-icon>delete</mat-icon>
                  <span>{{ 'common.delete' | transloco }}</span>
                </button>
              </mat-menu>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
})
export default class TagsSettingsPage {
  protected readonly store = inject(TagStore);
  readonly #dialog = inject(MatDialog);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);
  readonly #toasts = inject(Toasts);
  readonly #transloco = inject(TranslocoService);

  protected readonly tagCount = computed(
    () => this.store.tags.value()?.length ?? 0,
  );
  // A failed refresh keeps showing the list already on screen.
  protected readonly hasFailed = computed(
    () => this.store.tags.status() === 'error' && !this.store.tags.hasValue(),
  );
  protected readonly canCreate = computed(() => this.store.tags.hasValue());

  protected onCreate(): void {
    this.#openNameDialog((name) => this.store.addTag(name));
  }

  protected onRename(tag: Tag): void {
    this.#openNameDialog(
      (name) => this.store.renameTag(tag.id, name),
      tag.name,
    );
  }

  protected async onDelete(tag: Tag): Promise<void> {
    const confirmed = await confirm(this.#dialog, {
      title: this.#transloco.translate('settings.tags.deleteTitle'),
      message: this.#transloco.translate('settings.tags.deleteMessage', {
        name: tag.name,
      }),
      confirmText: this.#transloco.translate('common.delete'),
      confirmColor: 'warn',
    });
    if (!confirmed) return;

    try {
      await this.store.deleteTag(tag.id);
    } catch (error) {
      this.#toasts.error(error, { duration: 4000 });
      return;
    }
    this.#toasts.show(
      this.#transloco.translate('settings.tags.deleteSuccess'),
      {
        duration: 4000,
      },
    );
  }

  #openNameDialog(
    write: (name: string) => Promise<unknown>,
    name?: string,
  ): void {
    this.#dialog.open(NameDialog, {
      data: {
        titleKey: name ? 'settings.tags.rename' : 'settings.tags.create',
        labelKey: 'settings.tags.nameLabel',
        maxLength: TAG_NAME_MAX_LENGTH,
        testId: 'tag-name',
        name,
        isAlwaysReadable: true,
        save: async (newName) => {
          try {
            await write(newName);
            return null;
          } catch (error) {
            return this.#errorLocalizer.localizeApiError(error);
          }
        },
      } satisfies NameDialogData,
      width: '400px',
      maxWidth: '90vw',
    });
  }
}
