/**
 * Idempotency signal: rows already exist under the group key the client sent
 * (`spreadGroupId`, or the `groupId` of a savings withdrawal). The repository
 * throws it, the one place that reads the database refusal, and the create use
 * case catches it to REPLAY the request: it answers the existing rows and runs the
 * idempotent recalculation again instead of creating a second group.
 *
 * It never reaches the client as such: a group that is not the caller's, or is no
 * longer complete, becomes a 409 in the use case.
 */
export class ClientKeyAlreadyUsedError extends Error {
  constructor(readonly groupId: string) {
    super(`Client key '${groupId}' was already used`);
    this.name = 'ClientKeyAlreadyUsedError';
  }
}
