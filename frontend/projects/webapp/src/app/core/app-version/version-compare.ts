/**
 * Numeric segment-by-segment comparison (`1.0.10` > `1.0.2`), web analog of
 * the iOS gate's `String.isSemVerBelow`. Both versions have three segments:
 * `appVersionResponseSchema` requires them of the server, and the running
 * version comes from `package.json`.
 */
export function isVersionBelow(current: string, minimum: string): boolean {
  const currentParts = current.split('.').map(Number);
  const minimumParts = minimum.split('.').map(Number);

  for (let i = 0; i < 3; i++) {
    if (currentParts[i] !== minimumParts[i]) {
      return currentParts[i] < minimumParts[i];
    }
  }

  return false;
}
