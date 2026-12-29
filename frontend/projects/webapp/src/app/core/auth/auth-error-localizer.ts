import { Service, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import {
  isAuthRetryableFetchError,
  isAuthWeakPasswordError,
  type AuthError,
} from '@supabase/supabase-js';

const CODE_KEYS: Record<string, string> = {
  same_password: 'authError.samePassword',
  weak_password: 'authError.weakPasswordStrong',
  invalid_credentials: 'authError.invalidCredentials',
  user_already_exists: 'authError.userAlreadyRegistered',
  email_exists: 'authError.userAlreadyRegistered',
  email_not_confirmed: 'authError.emailNotConfirmed',
  session_expired: 'authError.sessionExpired',
  session_not_found: 'authError.sessionExpired',
  user_not_found: 'authError.userNotFound',
  otp_expired: 'authError.otpExpired',
  over_email_send_rate_limit: 'authError.emailRateLimit',
  over_request_rate_limit: 'authError.tooManyRequests',
  signup_disabled: 'authError.signupsDisabled',
  email_provider_disabled: 'authError.emailSignupsDisabled',
  reauthentication_needed: 'authError.reauthenticationNeeded',
  user_banned: 'authError.accountBlocked',
  validation_failed: 'authError.validationFailed',
};

@Service()
export class AuthErrorLocalizer {
  readonly #transloco = inject(TranslocoService);

  localizeAuthError(error: AuthError): string {
    return this.#transloco.translate(textKeyOf(error));
  }
}

function textKeyOf(error: AuthError): string {
  if (isAuthWeakPasswordError(error) && error.reasons.includes('pwned')) {
    return 'authError.pwnedPassword';
  }

  const codeKey = CODE_KEYS[error.code ?? ''];
  if (codeKey) return codeKey;

  // The gateway in front of Supabase Auth limits requests too, without a code.
  if (error.status === 429) return 'authError.tooManyRequests';
  if (isAuthRetryableFetchError(error) && error.status === 0) {
    return 'authError.networkError';
  }
  // Supabase only gives this one the code `unexpected_failure`.
  if (error.message === 'Database error saving new user') {
    return 'authError.signupFailed';
  }
  return 'authError.generic';
}
