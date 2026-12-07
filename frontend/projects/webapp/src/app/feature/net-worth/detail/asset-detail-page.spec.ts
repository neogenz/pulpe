import {
  LOCALE_ID,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import type { AssetHistoryResponse } from 'pulpe-shared';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@core/api/api-error';
import { AssetApi } from '@core/asset/asset-api';
import { createMockDataCache } from '@core/testing';
import { UserSettingsStore } from '@core/user-settings';
import {
  buildAsset,
  DEBTS_CATEGORY_ID,
  HISTORY_ACCOUNT,
  HISTORY_ENTRIES,
  historyResponse,
  LIVRET,
  transferEntry,
  COMPTE_COURANT,
  CHANTIER_MARTIN,
  movementEntry,
  SAVINGS_CATEGORY_ID,
  snapshotEntry,
} from '@app/testing/net-worth-fixtures';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import de from '../../../../../public/i18n/de.json';
// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import en from '../../../../../public/i18n/en.json';
import { NetWorthDialogService } from '../services/net-worth-dialog.service';
import { NetWorthStore } from '../services/net-worth-store';
import AssetDetailPage from './asset-detail-page';

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('AssetDetailPage', () => {
  let fixture: ComponentFixture<AssetDetailPage>;
  const getHistory$ = vi.fn();
  const categories = [
    { id: SAVINGS_CATEGORY_ID, name: 'Comptes', total: 0 },
    { id: DEBTS_CATEGORY_ID, name: 'Dettes', total: 0 },
  ];
  const netWorth = {
    netWorth: { hasValue: () => true },
    categories: signal(categories),
    assets: signal([HISTORY_ACCOUNT]),
    isSaving: signal(false),
    saveAsset: vi.fn(),
    saveTransfer: vi.fn(),
  };
  const dialogs = { openEdit: vi.fn(), openTransfer: vi.fn() };
  const settings = { reload: vi.fn() };

  const byTestId = (id: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${id}"]`,
    ) as HTMLElement | null;
  const text = (id: string) =>
    byTestId(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const rows = () =>
    [
      ...fixture.nativeElement.querySelectorAll(
        '[data-testid="asset-history-entry"]',
      ),
    ] as HTMLElement[];
  const cell = (row: HTMLElement, id: string) =>
    row
      .querySelector(`[data-testid="${id}"]`)
      ?.textContent?.replace(/\s+/g, ' ')
      .trim() ?? null;
  const column = (id: string) => rows().map((row) => cell(row, id));

  async function render(
    response: AssetHistoryResponse | Error = historyResponse(),
    id: string = HISTORY_ACCOUNT.id,
  ): Promise<void> {
    getHistory$.mockReturnValue(
      response instanceof Error ? throwError(() => response) : of(response),
    );
    fixture = TestBed.createComponent(AssetDetailPage);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    netWorth.saveAsset.mockResolvedValue(undefined);
    dialogs.openEdit.mockResolvedValue(undefined);
    dialogs.openTransfer.mockResolvedValue(undefined);
    netWorth.saveTransfer.mockResolvedValue(undefined);
    netWorth.assets.set([HISTORY_ACCOUNT]);

    await TestBed.configureTestingModule({
      imports: [AssetDetailPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        ...provideTranslocoForTest({ de, en }),
        { provide: LOCALE_ID, useValue: 'fr-FR' },
        {
          provide: AssetApi,
          useValue: { cache: createMockDataCache(), getHistory$ },
        },
        { provide: NetWorthStore, useValue: netWorth },
        { provide: UserSettingsStore, useValue: settings },
        { provide: NetWorthDialogService, useValue: dialogs },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
  });

  it('CA2: shows the name, the type, the value today and my last entry', async () => {
    await render();

    expect(getHistory$).toHaveBeenCalledWith(HISTORY_ACCOUNT.id);
    expect(text('page-title')).toBe('Compte courant');
    expect(text('asset-detail-type')).toBe('Comptes');
    expect(text('asset-detail-value')).toBe('9’420.00 CHF');
    expect(text('asset-detail-last-entry')).toMatch(
      /^Ta dernière saisie : 5’000\.00 CHF, le 1er novembre/,
    );
  });

  it('CA3, CA7: lists entries and checked movements newest first, down to the first entry', async () => {
    await render();

    expect(column('asset-history-label')).toEqual([
      'Salaire',
      'Restaurant',
      'Loyer',
      'Valeur enregistrée',
      'Assurance',
      'Valeur enregistrée',
    ]);
  });

  it('CA4: gives each movement its check date and signed effect, each entry its value', async () => {
    await render();

    expect(column('asset-history-amount')).toEqual([
      '+6’000.00 CHF',
      '−80.00 CHF',
      '−1’500.00 CHF',
      '5’000.00 CHF',
      '−300.00 CHF',
      '4’800.00 CHF',
    ]);
    expect(column('asset-history-date')).toEqual([
      expect.stringMatching(/^10 novembre/),
      expect.stringMatching(/^5 novembre/),
      expect.stringMatching(/^3 novembre/),
      expect.stringMatching(/^1er novembre/),
      expect.stringMatching(/^28 octobre/),
      expect.stringMatching(/^1er octobre/),
    ]);
  });

  it('CA5: keeps the movements above my last entry as the ones that make up the value', async () => {
    await render();
    const lastEntry = column('asset-history-label').indexOf(
      'Valeur enregistrée',
    );
    const counted = HISTORY_ENTRIES.slice(0, lastEntry);

    expect(rows().slice(0, lastEntry).some(isSuperseded)).toBe(false);
    expect(
      counted.reduce(
        (sum, entry) =>
          sum + (entry.type === 'movement' ? (entry.effect ?? 0) : 0),
        0,
      ),
    ).toBe(HISTORY_ACCOUNT.latestValue - HISTORY_ACCOUNT.recordedValue);
  });

  it('CA6: mutes a movement placed under an entry and says that entry takes over', async () => {
    await render();
    const assurance = rows()[4];

    expect(isSuperseded(assurance)).toBe(true);
    expect(cell(assurance, 'asset-history-superseded')).toMatch(
      /^Déjà compris dans ta saisie du 1er novembre/,
    );
    expect(rows().filter(isSuperseded)).toHaveLength(1);
  });

  it('CA9: shows a new entry on top, with the earlier movements kept under it', async () => {
    await render(
      historyResponse({
        asset: {
          ...HISTORY_ACCOUNT,
          recordedValue: 9_000,
          latestValue: 9_000,
          latestRecordedAt: '2026-11-12T09:00:00.000Z',
        },
        entries: [
          snapshotEntry(7, '2026-11-12T09:00:00.000Z', 9_000),
          ...HISTORY_ENTRIES.slice(0, 3).map((entry) => ({
            ...entry,
            supersededAt: '2026-11-12T09:00:00.000Z',
          })),
          ...HISTORY_ENTRIES.slice(3),
        ],
      }),
    );

    expect(text('asset-detail-value')).toBe('9’000.00 CHF');
    expect(column('asset-history-label').slice(0, 4)).toEqual([
      'Valeur enregistrée',
      'Salaire',
      'Restaurant',
      'Loyer',
    ]);
    expect(rows().slice(1, 4).every(isSuperseded)).toBe(true);
    expect(byTestId('asset-detail-nothing-since')).not.toBeNull();
  });

  it('CA10: says nothing was checked since the only entry of the Livret', async () => {
    await render(
      historyResponse({
        asset: LIVRET,
        entries: [snapshotEntry(1, LIVRET.latestRecordedAt, 10_000)],
      }),
    );

    expect(text('asset-detail-nothing-since')).toMatch(
      /^info Tu n'as rien pointé depuis ta saisie du 1er novembre/,
    );
    expect(column('asset-history-amount')).toEqual(['10’000.00 CHF']);
  });

  it('does not say nothing was checked when movements count in the value', async () => {
    await render();

    expect(byTestId('asset-detail-nothing-since')).toBeNull();
  });

  it('CA11: waits at the end of the list for the next page while there is one', async () => {
    await render(historyResponse({ nextCursor: 'cursor-1' }));

    expect(rows()).toHaveLength(6);
    expect(
      fixture.nativeElement.querySelector('[aria-hidden="true"].h-px'),
    ).not.toBeNull();
  });

  it('CA12: « Modifier » opens the existing sheet and saves what changed', async () => {
    dialogs.openEdit.mockImplementation(async (...args) => {
      await args.at(-1)({ value: 9_000 });
    });
    await render();

    byTestId('asset-detail-edit-button')!.click();
    await settle();

    expect(dialogs.openEdit).toHaveBeenCalledWith(
      HISTORY_ACCOUNT,
      categories,
      [HISTORY_ACCOUNT],
      expect.any(Function),
    );
    expect(netWorth.saveAsset).toHaveBeenCalledWith(HISTORY_ACCOUNT.id, {
      value: 9_000,
    });
  });

  it('CA5: setting the account apart reloads the settings the server may have cleared', async () => {
    dialogs.openEdit.mockImplementation(async (...args) => {
      await args.at(-1)({
        updates: { separatedFromBudget: true },
      });
    });
    await render();

    byTestId('asset-detail-edit-button')!.click();
    await settle();

    expect(settings.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload the settings for another edit', async () => {
    dialogs.openEdit.mockImplementation(async (...args) => {
      await args.at(-1)({ value: 9_000 });
    });
    await render();

    byTestId('asset-detail-edit-button')!.click();
    await settle();

    expect(settings.reload).not.toHaveBeenCalled();
  });

  it('CA13: shows a debt in amber with the effects the server kept', async () => {
    await render(
      historyResponse({
        asset: buildAsset({
          name: 'Carte',
          categoryId: DEBTS_CATEGORY_ID,
          direction: 'owe',
          recordedValue: 200,
          latestValue: 100,
        }),
        entries: [
          movementEntry(9, '2026-11-08T09:00:00.000Z', 'Achat', 100),
          movementEntry(8, '2026-11-07T09:00:00.000Z', 'Remboursement', -200),
          movementEntry(10, '2026-11-06T09:00:00.000Z', 'Rien à rembourser', 0),
          snapshotEntry(1, '2026-11-01T09:00:00.000Z', 200),
        ],
      }),
    );

    expect(byTestId('asset-detail-value')!.classList).toContain('amber');
    expect(text('asset-detail-type')).toBe('Dettes');
    expect(column('asset-history-amount').slice(0, 3)).toEqual([
      '+100.00 CHF',
      '−200.00 CHF',
      '0.00 CHF',
    ]);
  });

  it('CA14: shows the effects of a EUR asset in euros, a dash when there was no rate', async () => {
    await render(
      historyResponse({
        asset: { ...HISTORY_ACCOUNT, currency: 'EUR' },
        entries: [
          movementEntry(5, '2026-11-05T09:00:00.000Z', 'Restaurant', -80),
          movementEntry(4, '2026-11-03T09:00:00.000Z', 'Loyer', null),
          snapshotEntry(3, '2026-11-01T09:00:00.000Z', 5_000),
        ],
      }),
    );

    const [restaurant, loyer, entry] = column('asset-history-amount');
    expect(restaurant).toMatch(/^−80,00 €$/);
    expect(loyer).toBe('—');
    expect(entry).toMatch(/^5\s000,00 €$/);
  });

  it('writes a negative value with the real minus sign, as the rows do', async () => {
    await render(
      historyResponse({
        asset: { ...HISTORY_ACCOUNT, latestValue: -150 },
        entries: [snapshotEntry(1, '2026-11-01T09:00:00.000Z', -150)],
      }),
    );

    expect(text('asset-detail-value')).toBe('−150.00 CHF');
    expect(column('asset-history-amount')).toEqual(['−150.00 CHF']);
  });

  // Large text (200 %) cut the title to « Comp… » and the labels to one letter.
  it('wraps the name and the history labels instead of cutting them', async () => {
    await render();

    expect(byTestId('page-title')?.classList).not.toContain('truncate');
    const label = rows()[0].querySelector(
      '[data-testid="asset-history-label"]',
    );
    expect(label?.classList).not.toContain('truncate');
    // A label column with a floor: past it, the amount goes to the next line.
    expect(label?.parentElement?.classList).toContain('min-w-[8ch]');
  });

  it('CA19: shows each time a recurring prévision was checked, even with the same id', async () => {
    await render(
      historyResponse({
        entries: [
          movementEntry(7, '2026-11-12T09:00:00.000Z', 'Courses', -120),
          movementEntry(7, '2026-10-12T09:00:00.000Z', 'Courses', -90),
          snapshotEntry(1, '2026-10-01T09:00:00.000Z', 4_800),
        ],
      }),
    );

    expect(column('asset-history-label')).toEqual([
      'Courses',
      'Courses',
      'Valeur enregistrée',
    ]);
    expect(column('asset-history-amount')).toEqual([
      '−120.00 CHF',
      '−90.00 CHF',
      '4’800.00 CHF',
    ]);
  });

  it('CA15: says an archived or unknown asset is no longer available, with a way back', async () => {
    await render(
      new ApiError('Not found', 'ERR_ASSET_NOT_FOUND', 404, undefined),
    );
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    expect(text('page-title')).toBe("Détail de l'élément");
    expect(text('asset-detail-not-found')).toContain(
      "Cet élément n'est plus disponible",
    );
    expect(byTestId('asset-detail-edit-button')).toBeNull();

    byTestId('asset-detail-not-found')!.querySelector('button')!.click();
    expect(navigate).toHaveBeenCalledWith(['/', 'net-worth']);
  });

  it('says an address that is not an asset id leads nowhere, without asking the server', async () => {
    await render(historyResponse(), 'not-a-uuid');

    expect(getHistory$).not.toHaveBeenCalled();
    expect(text('asset-detail-not-found')).toContain(
      "Cet élément n'est plus disponible",
    );
    expect(byTestId('asset-detail-error')).toBeNull();
  });

  it('offers to retry when the history cannot load', async () => {
    await render(new ApiError('Boom', 'ASSET_FETCH_FAILED', 500, undefined));

    expect(text('asset-detail-error')).toContain(
      'Impossible de charger cet historique, réessaie',
    );
    getHistory$.mockReturnValue(of(historyResponse()));
    byTestId('asset-detail-error')!.querySelector('button')!.click();
    await settle();
    fixture.detectChanges();

    expect(rows()).toHaveLength(6);
  });

  describe('month-end projection (PUL-380)', () => {
    // Contract data: 3 800 today, Loyer 1 500, Assurance 300 and Salaire 6 000 to come.
    const projected = (
      monthEndProjection: AssetHistoryResponse['data']['monthEndProjection'],
    ) =>
      historyResponse({
        asset: { ...HISTORY_ACCOUNT, latestValue: 3_800 },
        monthEndProjection,
      });
    const NOVEMBER = { month: 11, year: 2026, value: 8_000 };
    const shown = () =>
      byTestId('asset-detail-month-end')
        ?.querySelector('[aria-hidden="true"]')
        ?.textContent?.trim() ?? null;
    const spoken = () =>
      byTestId('asset-detail-month-end')
        ?.querySelector('.sr-only')
        ?.textContent?.trim() ?? null;

    it('CA1: shows « Fin novembre : 8’000.00 CHF » between the value and my last entry', async () => {
      await render(projected(NOVEMBER));

      expect(text('asset-detail-value')).toBe('3’800.00 CHF');
      expect(shown()).toBe('Fin novembre : 8’000.00 CHF');
      const summary = [
        ...byTestId('asset-detail-summary')!.querySelectorAll(
          ':scope > [data-testid]',
        ),
      ].map((element) => element.getAttribute('data-testid'));
      expect(summary).toEqual([
        'asset-detail-type',
        'asset-detail-value',
        'asset-detail-month-end',
        'asset-detail-last-entry',
      ]);
    });

    it('CA1: says the condition to a screen reader, not twice the visible line', async () => {
      await render(projected(NOVEMBER));

      expect(spoken()).toBe(
        'Fin novembre : 8’000.00 CHF, si tout se passe comme prévu ce mois-ci',
      );
    });

    it('CA6, CA7: shows no line when nothing is to come this month', async () => {
      await render(projected(null));

      expect(byTestId('asset-detail-month-end')).toBeNull();
    });

    it('shows no line when the server does not send the projection yet', async () => {
      await render();

      expect(byTestId('asset-detail-month-end')).toBeNull();
    });

    it('hides the projection with the other amounts', async () => {
      await render(projected(NOVEMBER));

      expect(byTestId('asset-detail-month-end')!.classList).toContain(
        'ph-no-capture',
      );
    });

    it('writes a negative projection with the real minus sign', async () => {
      await render(projected({ ...NOVEMBER, value: -250 }));

      expect(shown()).toBe('Fin novembre : −250.00 CHF');
    });

    it.each([
      ['de', 'de-CH', 'Ende Dezember: 8’000.00 CHF'],
      ['en', 'en-GB', 'End of December: 8’000.00 CHF'],
    ])(
      'names the month in the interface language (%s)',
      async (lang, locale, expected) => {
        TestBed.overrideProvider(LOCALE_ID, { useValue: locale });
        TestBed.inject(TranslocoService).setActiveLang(lang);

        await render(projected({ ...NOVEMBER, month: 12 }));

        expect(shown()).toBe(expected);
      },
    );
  });

  describe('transfers (PUL-393)', () => {
    const OTHER = COMPTE_COURANT.id;
    const label = { nameStartsWithVowel: false };
    const entries = [
      transferEntry(
        20,
        '2026-11-12T09:00:00.000Z',
        { fromAssetId: HISTORY_ACCOUNT.id, toAssetId: OTHER },
        -600,
      ),
      ...HISTORY_ENTRIES.slice(0, 2),
    ];
    const transferRows = () =>
      [
        ...fixture.nativeElement.querySelectorAll(
          '[data-testid="asset-history-transfer-button"]',
        ),
      ] as HTMLElement[];

    it('CA1: offers « Noter un virement » after « Modifier » when another account shares the currency', async () => {
      netWorth.assets.set([HISTORY_ACCOUNT, LIVRET]);
      await render();

      const edit = byTestId('asset-detail-edit-button')!;
      const transfer = byTestId('asset-detail-transfer-button')!;
      expect(text('asset-detail-transfer-button')).toContain(
        'Noter un virement',
      );
      expect(edit.nextElementSibling).toBe(transfer);
      expect(byTestId('asset-detail-transfer-icon-button')).not.toBeNull();
    });

    it('CA1: offers nothing on an account alone in its currency', async () => {
      await render();

      expect(byTestId('asset-detail-transfer-button')).toBeNull();
      expect(byTestId('asset-detail-transfer-icon-button')).toBeNull();
    });

    it('CA2: opens the dialog on this account and writes what it confirms', async () => {
      const write = { kind: 'delete', id: 'x' };
      dialogs.openTransfer.mockImplementation((_data, save) => save(write));
      netWorth.assets.set([HISTORY_ACCOUNT, LIVRET]);
      await render();

      byTestId('asset-detail-transfer-button')!.click();
      await settle();

      expect(dialogs.openTransfer).toHaveBeenCalledWith(
        { fromId: HISTORY_ACCOUNT.id },
        expect.any(Function),
      );
      expect(netWorth.saveTransfer).toHaveBeenCalledWith(write);
    });

    it('CA3, CA8: a transfer line is a button named from its label, a plain line is not', async () => {
      await render(historyResponse({ entries }));

      expect(column('asset-history-label').slice(0, 2)).toEqual([
        'Virement vers Revolut',
        'Salaire',
      ]);
      expect(transferRows()).toHaveLength(1);
      expect(
        rows()[0].querySelector('mat-icon')?.getAttribute('aria-label'),
      ).toBe('Virement');
      expect(rows()[1].querySelector('button')).toBeNull();
    });

    it('CA3: never shows the server name of a transfer', async () => {
      await render(historyResponse({ entries }));

      expect(text('asset-detail-page')).not.toContain('Virement,');
      expect(column('asset-history-label')[0]).not.toBe('Virement');
    });

    it('CA3: elides « de » before a vowel in French, on the flag only', async () => {
      await render(
        historyResponse({
          entries: [
            transferEntry(
              21,
              '2026-11-12T09:00:00.000Z',
              {
                fromAssetId: OTHER,
                toAssetId: HISTORY_ACCOUNT.id,
                label: {
                  kind: 'from',
                  name: 'Épargne',
                  nameStartsWithVowel: true,
                },
              },
              600,
            ),
            transferEntry(
              22,
              '2026-11-11T09:00:00.000Z',
              {
                fromAssetId: OTHER,
                toAssetId: HISTORY_ACCOUNT.id,
                label: {
                  kind: 'creation',
                  name: 'Épargne',
                  nameStartsWithVowel: true,
                },
                isCreation: true,
              },
              600,
            ),
            transferEntry(
              23,
              '2026-11-10T09:00:00.000Z',
              {
                fromAssetId: OTHER,
                toAssetId: HISTORY_ACCOUNT.id,
                label: { kind: 'from', name: 'Ecole', ...label },
              },
              600,
            ),
          ],
        }),
      );

      expect(column('asset-history-label')).toEqual([
        "Virement d'Épargne",
        "Création d'Épargne",
        'Virement de Ecole',
      ]);
    });

    it('CA3: names a deleted account with the fixed text', async () => {
      await render(
        historyResponse({
          entries: [
            transferEntry(
              24,
              '2026-11-12T09:00:00.000Z',
              {
                fromAssetId: HISTORY_ACCOUNT.id,
                toAssetId: null,
                label: { kind: 'to', name: null, ...label },
              },
              -600,
            ),
          ],
        }),
      );

      expect(column('asset-history-label')).toEqual([
        'Virement vers un compte supprimé',
      ]);
    });

    it('CA3: reads in English from the same label', async () => {
      TestBed.inject(TranslocoService).setActiveLang('en');
      await render(
        historyResponse({
          entries: [
            transferEntry(
              25,
              '2026-11-12T09:00:00.000Z',
              {
                fromAssetId: HISTORY_ACCOUNT.id,
                toAssetId: CHANTIER_MARTIN.id,
                label: { kind: 'creation', name: 'Chantier Martin', ...label },
                isCreation: true,
              },
              -3000,
            ),
            transferEntry(
              26,
              '2026-11-11T09:00:00.000Z',
              { fromAssetId: HISTORY_ACCOUNT.id, toAssetId: OTHER },
              -600,
            ),
          ],
        }),
      );

      expect(column('asset-history-label')).toEqual([
        'Opening of Chantier Martin',
        'Transfer to Revolut',
      ]);
    });

    it('CA10: a transfer an entry already holds stays grey with its legend, and still opens', async () => {
      await render(
        historyResponse({
          entries: [
            transferEntry(
              27,
              '2026-11-10T09:00:00.000Z',
              { fromAssetId: HISTORY_ACCOUNT.id, toAssetId: OTHER },
              -600,
              '2026-11-11T08:00:00.000Z',
            ),
          ],
        }),
      );

      expect(isSuperseded(rows()[0])).toBe(true);
      expect(cell(rows()[0], 'asset-history-superseded')).toMatch(
        /^Déjà compris dans ta saisie du 11 novembre/,
      );
      expect(transferRows()).toHaveLength(1);
    });

    it('CA8: a tap on the line opens the dialog on that transfer and writes what it confirms', async () => {
      const write = { kind: 'update', id: 'x', updates: { amount: 700 } };
      dialogs.openTransfer.mockImplementation((_data, save) => save(write));
      await render(historyResponse({ entries }));

      transferRows()[0].click();
      await settle();

      const entry = entries[0];
      expect(dialogs.openTransfer).toHaveBeenCalledWith(
        { transfer: entry.type === 'movement' ? entry.transfer : undefined },
        expect.any(Function),
      );
      expect(netWorth.saveTransfer).toHaveBeenCalledWith(write);
    });
  });

  it('goes back to « Mon patrimoine »', async () => {
    await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    byTestId('asset-detail-back-button')!.click();

    expect(navigate).toHaveBeenCalledWith(['/', 'net-worth']);
  });
});

function isSuperseded(row: HTMLElement): boolean {
  return row.classList.contains('superseded');
}
