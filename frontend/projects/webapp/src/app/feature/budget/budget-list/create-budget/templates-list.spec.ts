import { provideZonelessChangeDetection, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { UserSettingsStore } from '@core/user-settings';
import {
  TemplateStore,
  type TemplateViewModel,
} from './services/template-store';
import { TemplateDetailsDialog } from './template-details-dialog';
import { TemplatesList } from './templates-list';

const viewModelOf = (
  id: string,
  name: string,
  description: string,
): TemplateViewModel => ({
  template: {
    id,
    name,
    description,
    isDefault: false,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  },
  income: 0,
  expenses: 0,
  netBalance: 0,
  loading: false,
});

const summer = viewModelOf('a', 'Été', 'Vacances');
const winter = viewModelOf('b', 'Hiver', 'Chauffage');

describe('TemplatesList', () => {
  let fixture: ComponentFixture<TemplatesList>;
  const templates = signal<TemplateViewModel[]>([]);
  const isLoading = signal(false);
  const error = signal<unknown>(undefined);
  const store = {
    templates,
    isLoading,
    error,
    selectedTemplateId: signal<string | null>('a'),
    selectTemplate: vi.fn(),
    reloadTemplates: vi.fn(),
    loadTemplateLines: vi.fn(),
  };
  const openDialog = vi.fn();
  const openSnackBar = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    templates.set([summer, winter]);
    isLoading.set(false);
    error.set(undefined);
    store.loadTemplateLines.mockReset().mockResolvedValue([]);

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: TemplateStore, useValue: store },
        { provide: UserSettingsStore, useValue: { currency: signal('CHF') } },
        { provide: MatDialog, useValue: { open: openDialog } },
        { provide: MatSnackBar, useValue: { open: openSnackBar } },
        {
          provide: ApiErrorLocalizer,
          useValue: { localizeApiError: () => 'Erreur localisée' },
        },
      ],
    });
    fixture = TestBed.createComponent(TemplatesList);
    await fixture.whenStable();
  });

  const query = <T extends HTMLElement>(selector: string) =>
    fixture.nativeElement.querySelector(selector) as T;
  const cards = () => [
    ...fixture.nativeElement.querySelectorAll('pulpe-template-list-item'),
  ];

  it('should keep the templates whose name or description matches, once typing pauses', async () => {
    const search = query<HTMLInputElement>('pulpe-search-bar input');
    search.value = ' VACANCES ';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(cards()).toHaveLength(2);
    await vi.waitFor(() => expect(cards()).toHaveLength(1));
    expect(cards()[0].textContent).toContain('Été');
  });

  it('should select the template of the card the user presses', () => {
    query('[data-testid="template-card-b"] mat-card').click();

    expect(store.selectTemplate).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('should offer to try again when the templates cannot load', async () => {
    error.set(new Error('Network failure'));
    await fixture.whenStable();

    expect(cards()).toHaveLength(0);
    query('.template-list button').click();

    expect(store.reloadTemplates).toHaveBeenCalledOnce();
  });

  it('should show the lines of a template without selecting it', async () => {
    query('[data-testid="template-card-b"] button').click();
    await fixture.whenStable();

    expect(store.loadTemplateLines).toHaveBeenCalledWith('b');
    expect(store.selectTemplate).not.toHaveBeenCalled();
    expect(openDialog).toHaveBeenCalledWith(TemplateDetailsDialog, {
      data: { template: winter.template, templateLines: [] },
      width: '600px',
      maxWidth: '95vw',
      maxHeight: '85vh',
      autoFocus: 'first-tabbable',
    });
  });

  it('should report lines that cannot load without opening the details', async () => {
    store.loadTemplateLines.mockRejectedValue(new Error('Network failure'));

    query('[data-testid="template-card-b"] button').click();
    await fixture.whenStable();

    expect(openDialog).not.toHaveBeenCalled();
    expect(openSnackBar).toHaveBeenCalledWith('Erreur localisée', 'Fermer', {
      duration: 8000,
      panelClass: ['pulpe-snackbar-error'],
    });
  });
});
