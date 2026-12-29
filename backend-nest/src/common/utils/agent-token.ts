/** Claims of a Supabase access token; the OAuth 2.1 server adds `client_id`. */
export function decodeJwtClaims(token: string): { client_id?: unknown } | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** The REST API must never accept a token minted for an agent. */
export function isAgentToken(token: string): boolean {
  const claims = decodeJwtClaims(token);
  return typeof claims?.client_id === 'string' && claims.client_id !== '';
}
