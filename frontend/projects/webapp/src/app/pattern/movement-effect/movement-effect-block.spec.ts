import { LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { MovementEffect } from 'pulpe-shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserSettingsStore } from '@core/user-settings';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { MovementEffectBlock } from './movement-effect-block';

const available = (before: number, after: number) => ({
  before,
  after,
  delta: after - before,
});

const accountLine = (
  name: string,
  before: number,
  after: number,
  overrides: Partial<MovementEffect['accounts'][number]> = {},
): MovementEffect['accounts'][number] => ({
  accountId: name,
  name,
  direction: 'own',
  currency: 'CHF',
  before,
  after,
  ...overrides,
});

describe('MovementEffectBlock', () => {
  let fixture: ComponentFixture<MovementEffectBlock>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MovementEffectBlock],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-FR' },
        { provide: UserSettingsStore, useValue: { currency: () => 'CHF' } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MovementEffectBlock);
  });

  const render = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };
  // fr-FR groups with a narrow no-break space: compare with plain spaces.
  const plain = (value: string | null | undefined) =>
    (value ?? '')
      .replace(/[\u202f\u00a0]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const text = (selector: string) =>
    plain(fixture.nativeElement.querySelector(selector)?.textContent);
  const accountRows = () =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll(
        '[data-testid="movement-effect-account"]',
      ),
    );
  // One line per account: name, variation, old balance, arrow, new balance.
  const accountLines = () =>
    accountRows().map((row) =>
      Array.from(row.children)
        .map((cell) => plain(cell.textContent))
        .join(' '),
    );
  const deltas = () =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll(
        '[data-testid="movement-effect-account-delta"]',
      ),
    ).map((node) => plain(node.textContent));

  it('renders nothing without an effect', () => {
    render({ effect: null });
    expect(fixture.nativeElement.querySelector('div')).toBeNull();
  });

  it('CA24: a budget account only announces the disponible and its figures', () => {
    render({
      effect: {
        available: available(6000, 5920),
        accounts: [],
        onceChecked: false,
      } satisfies MovementEffect,
    });
    expect(text('[data-testid="movement-effect-verdict"]')).toBe(
      'Ton disponible baisse de 80',
    );
    expect(plain(fixture.nativeElement.textContent)).toContain('6’000 → 5’920');
    expect(accountLines()).toEqual([]);
  });

  it('keeps the screen-reader reading and the verdict out of session replays', () => {
    render({
      effect: {
        available: available(6000, 5920),
        accounts: [],
        onceChecked: false,
      } satisfies MovementEffect,
    });
    for (const id of ['movement-effect-reading', 'movement-effect-verdict']) {
      expect(
        fixture.nativeElement.querySelector(`[data-testid="${id}"]`).classList,
      ).toContain('ph-no-capture');
    }
  });

  it('CA24: a separated account leaves the disponible and shows its own line', () => {
    render({
      effect: {
        available: available(6000, 6000),
        accounts: [accountLine('Chantier Dupont', 20000, 19920)],
        onceChecked: false,
      } satisfies MovementEffect,
    });
    expect(text('[data-testid="movement-effect-verdict"]')).toBe(
      'Ton disponible ne bouge pas',
    );
    expect(accountLines()).toEqual(['Chantier Dupont −80 20’000 → 19’920']);
    expect(text('[data-testid="movement-effect-reading"]')).toBe(
      'Ton disponible ne bouge pas. Chantier Dupont, avant 20’000, après 19’920.',
    );
  });

  it('CA25: unchecked, the account lines sit under « Une fois pointée : »', () => {
    render({
      effect: {
        available: available(6000, 6000),
        accounts: [accountLine('Chantier Dupont', 20000, 17000)],
        onceChecked: true,
      } satisfies MovementEffect,
    });
    expect(fixture.nativeElement.textContent).toContain('Une fois pointée :');
    expect(accountLines()).toEqual(['Chantier Dupont −3’000 20’000 → 17’000']);
  });

  it('CA25: an income reads « Une fois pointé : »', () => {
    render({
      isIncome: true,
      effect: {
        available: available(6000, 6000),
        accounts: [accountLine('Chantier Dupont', 20000, 30000)],
        onceChecked: true,
      } satisfies MovementEffect,
    });
    expect(fixture.nativeElement.textContent).toContain('Une fois pointé :');
  });

  it('CA26: should give a figure below zero the minus sign and the negative ink', () => {
    render({
      effect: {
        available: available(6000, 6000),
        accounts: [accountLine('Chantier Dupont', 20000, -5000)],
        onceChecked: false,
      } satisfies MovementEffect,
    });
    expect(accountLines()).toEqual(['Chantier Dupont −25’000 20’000 → −5’000']);
    const after = fixture.nativeElement.querySelector(
      '[data-testid="movement-effect-account-after"]',
    );
    expect(after.classList).toContain('text-financial-negative');
  });

  it('CA26: a foreign account reads in its own currency, a debt says what is left to pay', () => {
    render({
      effect: {
        available: available(6000, 6000),
        accounts: [
          accountLine('Chantier Lyon', 1000, 790, { currency: 'EUR' }),
          accountLine('Carte pro', 0, 300, { direction: 'owe' }),
        ],
        onceChecked: false,
      } satisfies MovementEffect,
    });
    expect(accountLines()).toEqual([
      'Chantier Lyon −210 EUR 1 000 EUR → 790 EUR',
      'Reste dû sur Carte pro +300 0 → 300',
    ]);
  });

  it('CA28: a template line announces only its starting disponible', () => {
    render({ templateEffect: available(6000, 6000) });
    expect(text('[data-testid="movement-effect-verdict"]')).toBe(
      'Le disponible de départ du modèle ne bouge pas',
    );
    expect(accountLines()).toEqual([]);
  });

  describe('transfer (PUL-393)', () => {
    const thisYear = new Date().getFullYear();

    it('CA2: a transfer keeps the disponible still and shows no figures', () => {
      render({
        effect: {
          available: available(0, 0),
          accounts: [
            accountLine('Compte courant', 5000, 4400),
            accountLine('Revolut', 200, 800),
          ],
          onceChecked: false,
        } satisfies MovementEffect,
      });
      expect(text('[data-testid="movement-effect-verdict"]')).toBe(
        'Ton disponible ne bouge pas',
      );
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="movement-effect-verdict"] + p',
        ),
      ).toBeNull();
      expect(accountLines()).toEqual([
        'Compte courant −600 5’000 → 4’400',
        'Revolut +600 200 → 800',
      ]);
    });

    it('CA10: an account whose entry already holds the transfer reads « déjà compris », without figures', () => {
      render({
        effect: {
          available: available(0, 0),
          accounts: [
            accountLine('Compte courant', 5000, 4400),
            accountLine('Revolut', 200, 800, {
              includedIn: `${thisYear}-11-11T08:00:00.000Z`,
            }),
          ],
          onceChecked: false,
        } satisfies MovementEffect,
      });
      expect(accountLines()).toEqual([
        'Compte courant −600 5’000 → 4’400',
        'Revolut : déjà compris dans ta saisie du 11 novembre',
      ]);
      expect(text('[data-testid="movement-effect-reading"]')).toContain(
        'Revolut : déjà compris dans ta saisie du 11 novembre',
      );
      expect(deltas()).toEqual(['−600']);
    });

    it('should show −43 on the account it leaves and +43 on the one it feeds', () => {
      render({
        effect: {
          available: available(0, 0),
          accounts: [
            accountLine('Compte courant', 4200, 4157),
            accountLine('Épargne', 1000, 1043),
          ],
          onceChecked: false,
        } satisfies MovementEffect,
      });
      expect(deltas()).toEqual(['−43', '+43']);
      expect(
        accountRows().map((row) =>
          plain(
            row.querySelector('[data-testid="movement-effect-account-after"]')
              ?.textContent,
          ),
        ),
      ).toEqual(['4’157', '1’043']);
    });

    it('renders the target month context when monthLabel is provided', () => {
      render({
        monthLabel: 'novembre 2026',
        effect: {
          available: available(6000, 1500),
          accounts: [
            accountLine('Compte courant', 5000, 500),
            accountLine('3ème pilier', 20000, 24500),
          ],
          onceChecked: false,
        } satisfies MovementEffect,
      });
      expect(text('[data-testid="movement-effect-month"]')).toBe(
        'Budget · novembre 2026',
      );
    });
  });

  it('should draw the verdict with a trend icon and the figures under it, the after one in bold', () => {
    render({
      effect: {
        available: available(6000, 5957),
        accounts: [],
        onceChecked: false,
      } satisfies MovementEffect,
    });
    expect(
      fixture.nativeElement.querySelector('mat-icon').textContent.trim(),
    ).toBe('trending_down');
    expect(
      fixture.nativeElement.querySelector(
        'p.font-medium + p span.font-semibold',
      ).textContent,
    ).toBe('5’957');
  });

  describe('counted as', () => {
    const effect = {
      available: available(6000, 5000),
      accounts: [],
      onceChecked: false,
    } satisfies MovementEffect;

    it.each([
      ['saving', 'Compté dans ce que tu mets de côté'],
      ['expense', 'Compté dans tes dépenses du mois'],
    ] as const)(
      'says where a %s is counted, visually and for screen readers',
      (countedAs, line) => {
        render({ effect, countedAs });
        expect(text('[data-testid="movement-effect-counted-as"]')).toBe(line);
        expect(text('[data-testid="movement-effect-reading"]')).toContain(line);
      },
    );

    it('should say nothing when the choice is not offered', () => {
      render({ effect });
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="movement-effect-counted-as"]',
        ),
      ).toBeNull();
    });
  });

  describe('separated account hors-budget note (PUL-396)', () => {
    it('shows the explicit hors-budget note for an expense/saving on a separated account, visually and for screen readers', () => {
      render({
        separatedAccountName: '3ème pilier',
        effect: {
          available: available(6000, 6000),
          accounts: [accountLine('3ème pilier', 20000, 19500)],
          onceChecked: false,
        } satisfies MovementEffect,
      });

      const note = text('[data-testid="movement-effect-separated-note"]');
      expect(note).toContain('3ème pilier est séparé de ton budget');
      expect(text('[data-testid="movement-effect-reading"]')).toContain(note);
    });

    it('shows the income-specific hors-budget note guiding towards Épargne/Dépense + Versée sur', () => {
      render({
        isIncome: true,
        separatedAccountName: '3ème pilier',
        effect: {
          available: available(6000, 6000),
          accounts: [accountLine('3ème pilier', 20000, 24500)],
          onceChecked: false,
        } satisfies MovementEffect,
      });

      const note = text('[data-testid="movement-effect-separated-note"]');
      expect(note).toContain('3ème pilier est séparé de ton budget');
      expect(note).toContain('Versée sur');
      expect(text('[data-testid="movement-effect-reading"]')).toContain(note);
    });

    it('shows the note as soon as the separated account is chosen, before any amount, with no verdict', () => {
      render({ separatedAccountName: '3ème pilier', effect: null });

      const note = text('[data-testid="movement-effect-separated-note"]');
      expect(note).toContain('3ème pilier est séparé de ton budget');
      expect(text('[data-testid="movement-effect-reading"]')).toBe(note);
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="movement-effect-verdict"]',
        ),
      ).toBeNull();
    });

    it('stays empty with no amount and no separated account', () => {
      render({ separatedAccountName: null, effect: null });

      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="movement-effect-block"]',
        ),
      ).toBeNull();
    });
  });
});
