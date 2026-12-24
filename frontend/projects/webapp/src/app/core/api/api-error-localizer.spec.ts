import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { ApiErrorLocalizer } from './api-error-localizer';
import { ApiError } from './api-error';

const RATE_LIMITED =
  'Trop de tentatives — patiente une minute avant de réessayer';
const GENERIC = 'Une erreur est survenue — réessaie';

describe('ApiErrorLocalizer', () => {
  let localizer: ApiErrorLocalizer;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslocoForTest()] });
    localizer = TestBed.inject(ApiErrorLocalizer);
  });

  const refused = (code: string | undefined, status: number) =>
    new ApiError('refused', code, status, null);

  it.each([
    [
      'a backend code',
      refused('ERR_BUDGET_NOT_FOUND', 404),
      'Budget introuvable',
    ],
    [
      'data that does not match its schema',
      refused('ZOD_PARSE_ERROR', 0),
      'Les données saisies ne sont pas valides — vérifie tes champs',
    ],
    [
      'too many requests, whatever the code',
      refused('ERR_BUDGET_NOT_FOUND', 429),
      RATE_LIMITED,
    ],
    ['a code without a text', refused('ERR_UNKNOWN_CODE', 500), GENERIC],
    ['no code', refused(undefined, 500), GENERIC],
    ['another kind of error', new Error('in flight'), GENERIC],
    ['nothing', undefined, GENERIC],
  ])('has a text for %s', (_, error, expected) => {
    expect(localizer.localizeApiError(error)).toBe(expected);
  });

  it.each([
    [
      'the code first',
      refused('ERR_BUDGET_NOT_FOUND', 404),
      'Budget introuvable',
    ],
    ['then the status', refused('ERR_UNKNOWN_CODE', 404), 'Modèle introuvable'],
    ['then the rest', refused(undefined, 429), 'Un tag porte déjà ce nom'],
    [
      'the rest for what is not an answer',
      new Error('in flight'),
      'Un tag porte déjà ce nom',
    ],
  ])('lets a screen choose its texts: %s', (_, error, expected) => {
    expect(
      localizer.localizeApiError(error, {
        ERR_BUDGET_NOT_FOUND: 'apiError.ERR_BUDGET_NOT_FOUND',
        404: 'apiError.ERR_TEMPLATE_NOT_FOUND',
        other: 'apiError.ERR_TAG_ALREADY_EXISTS',
      }),
    ).toBe(expected);
  });

  it('keeps the usual texts for what a screen does not name', () => {
    expect(
      localizer.localizeApiError(refused('ERR_TEMPLATE_NOT_FOUND', 404), {
        ERR_BUDGET_NOT_FOUND: 'apiError.ERR_BUDGET_NOT_FOUND',
      }),
    ).toBe('Modèle introuvable');
  });

  // The app falls back to French key by key: asking for the general text here
  // would lose the precise one when the catalog of the language did not load.
  it('asks for the text of a known code even when the language lacks it', () => {
    TestBed.resetTestingModule().configureTestingModule({
      providers: [provideTranslocoForTest({ de: {} })],
    });
    TestBed.inject(TranslocoService).setActiveLang('de');

    expect(
      TestBed.inject(ApiErrorLocalizer).localizeApiError(
        refused('ERR_BUDGET_NOT_FOUND', 404),
      ),
    ).toBe('apiError.ERR_BUDGET_NOT_FOUND');
  });
});
