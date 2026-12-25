import {
  Component,
  computed,
  input,
  output,
  provideZonelessChangeDetection,
  signal,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { By } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Tag } from 'pulpe-shared';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { ApiError } from '@core/api/api-error';
import { TagStore } from '@core/tag';
import { BaseLoading } from '@ui/loading';
import { StateCard } from '@ui/state-card/state-card';
import { NameDialog } from '@ui/dialogs/name-dialog';
import TagsSettingsPage from './tags-settings-page';

@Component({
  selector: 'pulpe-base-loading',
  template: '<div [attr.data-testid]="testId()"></div>',
})
class StubBaseLoading {
  readonly message = input('');
  readonly size = input('medium');
  readonly testId = input('loading-container');
}

@Component({
  selector: 'pulpe-state-card',
  template: '<div [attr.data-testid]="testId()"></div>',
})
class StubStateCard {
  readonly variant = input('error');
  readonly title = input('');
  readonly message = input('');
  readonly actionLabel = input<string | null>(null);
  readonly testId = input('state-card');
  readonly action = output<void>();
}

type ResourceStatus = 'loading' | 'error' | 'resolved';

interface MockTagsResource {
  value: WritableSignal<Tag[] | undefined>;
  status: WritableSignal<ResourceStatus>;
  error: WritableSignal<unknown>;
  reload: ReturnType<typeof vi.fn>;
  isInitialLoading: Signal<boolean>;
  hasValue: () => boolean;
}

const tags: Tag[] = [
  {
    id: 'tag-1',
    userId: 'user-1',
    name: 'Assurance',
    createdAt: '2026-07-15T18:00:00.000Z',
    updatedAt: '2026-07-15T18:00:00.000Z',
  },
  {
    id: 'tag-2',
    userId: 'user-1',
    name: 'Bureau',
    createdAt: '2026-07-15T18:00:00.000Z',
    updatedAt: '2026-07-15T18:00:00.000Z',
  },
];

describe('TagsSettingsPage', () => {
  let store: {
    tags: MockTagsResource;
    addTag: ReturnType<typeof vi.fn>;
    renameTag: ReturnType<typeof vi.fn>;
    deleteTag: ReturnType<typeof vi.fn>;
  };
  const dialog = { open: vi.fn() };
  const snackBar = { open: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  async function render(
    status: ResourceStatus,
    value: Tag[] | undefined = status === 'resolved' ? [] : undefined,
  ): Promise<{
    fixture: ComponentFixture<TagsSettingsPage>;
    resource: MockTagsResource;
  }> {
    const resource: MockTagsResource = {
      value: signal(value),
      status: signal(status),
      isInitialLoading: computed(
        () => resource.status() === 'loading' && !resource.hasValue(),
      ),
      hasValue: () => resource.value() !== undefined,
      error: signal(status === 'error' ? new Error('network') : undefined),
      reload: vi.fn(),
    };

    store = {
      tags: resource,
      addTag: vi.fn(),
      renameTag: vi.fn(),
      deleteTag: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [TagsSettingsPage],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        ...provideTranslocoForTest(),
        { provide: TagStore, useValue: store },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    })
      .overrideComponent(TagsSettingsPage, {
        remove: { imports: [BaseLoading, StateCard] },
        add: { imports: [StubBaseLoading, StubStateCard] },
      })
      .compileComponents();

    const fixture = TestBed.createComponent(TagsSettingsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, resource };
  }

  it('shows a distinct loading state', async () => {
    const { fixture } = await render('loading');

    expect(
      fixture.debugElement.query(By.directive(StubBaseLoading)),
    ).toBeTruthy();
  });

  it('shows a recoverable error state', async () => {
    const { fixture, resource } = await render('error');
    const error = fixture.debugElement.query(By.directive(StubStateCard));

    expect(error).toBeTruthy();

    error.triggerEventHandler('action');

    expect(resource.reload).toHaveBeenCalledOnce();
  });

  const element = <T extends HTMLElement>(
    fixture: ComponentFixture<TagsSettingsPage>,
    testId: string,
  ): T | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  const names = (fixture: ComponentFixture<TagsSettingsPage>) =>
    Array.from(
      fixture.nativeElement.querySelectorAll(
        '[data-testid="tag-name"]',
      ) as NodeListOf<HTMLElement>,
      (name) => name.textContent?.trim(),
    );

  async function openMenuAction(
    fixture: ComponentFixture<TagsSettingsPage>,
    testId: string,
  ): Promise<void> {
    element(fixture, 'tag-menu-button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!.click();
    await fixture.whenStable();
  }

  it.each(['loading', 'error'] as const)(
    'keeps the cached list on screen while the status is %s',
    async (status) => {
      const { fixture } = await render(status, tags);

      expect(names(fixture)).toEqual(['Assurance', 'Bureau']);
      expect(element(fixture, 'tags-loading')).toBeNull();
      expect(element(fixture, 'tags-error')).toBeNull();
      expect(element(fixture, 'tag-counter')).not.toBeNull();
    },
  );

  it('blocks the creation until the tags are loaded', async () => {
    const { fixture } = await render('error');

    expect(
      element<HTMLButtonElement>(fixture, 'create-tag-button')!.disabled,
    ).toBe(true);
  });

  it('shows a distinct empty state with the creation button', async () => {
    const { fixture } = await render('resolved');

    expect(
      fixture.debugElement.query(By.directive(StubStateCard)),
    ).toBeTruthy();
    expect(
      element<HTMLButtonElement>(fixture, 'create-tag-button')!.disabled,
    ).toBe(false);
  });

  it('renders every backend tag, their count and a menu per tag', async () => {
    const { fixture } = await render('resolved', tags);

    expect(names(fixture)).toEqual(['Assurance', 'Bureau']);
    expect(element(fixture, 'tag-counter')!.textContent!.trim()).toBe(
      '2 tags personnels',
    );
    expect(
      element(fixture, 'tag-menu-button')!.getAttribute('aria-label'),
    ).toBe('Actions pour le tag Assurance');
    expect(fixture.nativeElement.textContent).not.toContain(
      TestBed.inject(TranslocoService).translate('settings.tags.emptyMessage'),
    );
  });

  it('creates a tag from the dialog and hands the refusal back to it', async () => {
    const { fixture } = await render('resolved', tags);
    store.addTag.mockRejectedValue(
      new ApiError('Conflict', 'ERR_TAG_ALREADY_EXISTS', 409, undefined),
    );

    element(fixture, 'create-tag-button')!.click();

    const [component, config] = dialog.open.mock.calls[0];
    expect(component).toBe(NameDialog);
    expect(config.data.name).toBeUndefined();
    expect(await config.data.save('bureau')).toBe('Un tag porte déjà ce nom');
    expect(store.addTag).toHaveBeenCalledWith('bureau');
  });

  it('renames the tag of the row from the dialog', async () => {
    const { fixture } = await render('resolved', tags);

    await openMenuAction(fixture, 'rename-tag-action');

    const [, config] = dialog.open.mock.calls[0];
    expect(config.data.name).toBe('Assurance');
    expect(await config.data.save('Assurances')).toBeNull();
    expect(store.renameTag).toHaveBeenCalledWith('tag-1', 'Assurances');
  });

  it('deletes nothing when the confirmation is cancelled', async () => {
    const { fixture } = await render('resolved', tags);
    dialog.open.mockReturnValue({ afterClosed: () => of(false) });

    await openMenuAction(fixture, 'delete-tag-action');

    const { data } = dialog.open.mock.calls[0][1];
    expect(data.message).toContain('« Assurance »');
    expect(data.message).not.toMatch(/\d/);
    expect(data.confirmColor).toBe('warn');
    expect(store.deleteTag).not.toHaveBeenCalled();
  });

  it.each([
    ['a success', () => Promise.resolve(), 'Tag supprimé', {}],
    [
      'a refusal',
      () =>
        Promise.reject(
          new ApiError('Conflict', 'ERR_TAG_ALREADY_EXISTS', 409, undefined),
        ),
      'Un tag porte déjà ce nom',
      { panelClass: ['pulpe-snackbar-error'] },
    ],
  ])(
    'deletes after confirmation and reports %s',
    async (_, deletion, message, look) => {
      const { fixture } = await render('resolved', tags);
      dialog.open.mockReturnValue({ afterClosed: () => of(true) });
      store.deleteTag.mockImplementation(deletion);

      await openMenuAction(fixture, 'delete-tag-action');

      expect(store.deleteTag).toHaveBeenCalledWith('tag-1');
      expect(snackBar.open).toHaveBeenCalledWith(message, 'Fermer', {
        duration: 4000,
        ...look,
      });
    },
  );
});
