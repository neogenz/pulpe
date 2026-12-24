# Auth

## Authentication
- Supabase Auth issues JWTs for email/password and Google; iOS also supports Apple. Protected controllers validate bearer identity through `AuthGuard`.

## Authorization
- No application RBAC: controller guards plus Supabase RLS/RPC ownership checks isolate users.
- `X-Client-Key` is encryption material, not identity; endpoints that do not need the header (nothing to decrypt, or the key comes in the body: validate-key, verify-recovery-key, recover, change-pin) opt out via `@SkipClientKey` (list them with `grep -rn "@SkipClientKey" backend-nest/src`).

## Sessions
- Backend is stateless and validates each request; clients persist/refresh sessions. iOS adds PIN/biometric locking and device-only Keychain storage.
- A client-key refusal relocks the two apps differently. iOS relocks only on `ERR_ENCRYPTION_KEY_CHECK_FAILED` (`APIError.swift`); a missing key does nothing. Android relocks on a checked, missing or invalid key while unlocked, but ignores `ERR_AUTH_CLIENT_KEY_MISSING` once a key is back in memory (`key-rejection.ts`, `observeVaultKeyRejection`): a keyless request sent while locking used to relock right after the next unlock, prompting the fingerprint again and again. The webapp reacts to `ERR_ENCRYPTION_KEY_CHECK_FAILED` on a request that carried the stored key, outside `/encryption/*`: it erases that key and, on a page behind `encryptionSetupGuard`, shows the PIN screen (`client-key.interceptor.ts`).
- Production provider and token settings are dashboard-managed; repo config describes local Supabase only.
