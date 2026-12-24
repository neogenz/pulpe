import { TestBed } from '@angular/core/testing';
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthWeakPasswordError,
  type AuthError,
} from '@supabase/supabase-js';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { AuthErrorLocalizer } from './auth-error-localizer';

describe('AuthErrorLocalizer', () => {
  it.each<[string, AuthError, string]>([
    [
      'a code we know',
      new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
      'Email ou mot de passe incorrect — réessaie',
    ],
    [
      'a blocked account',
      new AuthApiError('User is banned', 400, 'user_banned'),
      'Ton compte est en cours de suppression.',
    ],
    [
      'a weak password',
      new AuthWeakPasswordError('Too short', 422, ['length']),
      'Choisis un mot de passe plus sécurisé — 8 caractères avec lettres et chiffres',
    ],
    [
      'a leaked password',
      new AuthWeakPasswordError('Known to be weak', 422, ['pwned']),
      'Ce mot de passe a été exposé dans une fuite de données — choisis-en un autre',
    ],
    [
      'too many emails, before the general limit',
      new AuthApiError('Wait', 429, 'over_email_send_rate_limit'),
      "Trop d'emails envoyés — patiente quelques minutes",
    ],
    [
      'a request limit without a code',
      new AuthApiError('Slow down', 429, undefined),
      'Trop de tentatives — patiente quelques minutes',
    ],
    [
      'a server out of reach (Safari)',
      new AuthRetryableFetchError('Load failed', 0),
      'Problème de connexion — vérifie ton réseau',
    ],
    [
      'a sign-up the database refused',
      new AuthApiError(
        'Database error saving new user',
        500,
        'unexpected_failure',
      ),
      'La création du compte a échoué — réessaie',
    ],
    [
      'a server that is down',
      new AuthRetryableFetchError('{}', 503),
      "Quelque chose n'a pas fonctionné — réessaie",
    ],
    [
      'anything else',
      new AuthApiError('Whatever', 400, 'some_new_code'),
      "Quelque chose n'a pas fonctionné — réessaie",
    ],
  ])('should explain %s', (_case, error, text) => {
    TestBed.configureTestingModule({
      providers: [...provideTranslocoForTest()],
    });

    expect(TestBed.inject(AuthErrorLocalizer).localizeAuthError(error)).toBe(
      text,
    );
  });
});
