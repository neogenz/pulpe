import { describe, expect, it } from 'bun:test';
import { decodeJwtClaims, isAgentToken } from './agent-token';

function token(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) =>
    Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64(claims)}.sig`;
}

describe('agent token claims', () => {
  it('flags agent tokens so the REST API refuses them', () => {
    expect(isAgentToken(token({ client_id: 'c' }))).toBe(true);
    expect(isAgentToken(token({ sub: 'u' }))).toBe(false);
    expect(isAgentToken('not-a-jwt')).toBe(false);
    expect(decodeJwtClaims('a.%%%.c')).toBeNull();
  });
});
