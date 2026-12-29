/**
 * Deterministic clientKey used by demo mode (frontend + backend).
 * Not a secret — demo data is public. Kept as a domain constant so non-crypto
 * layers (demo seeding) can import it without crossing into infrastructure/.
 */
export const DEMO_CLIENT_KEY_BUFFER = Buffer.from(
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  'hex',
);
