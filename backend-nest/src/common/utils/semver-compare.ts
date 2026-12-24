/** Shape every configured or published version must match before it is compared. */
export const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

/**
 * Compares two `MAJOR.MINOR.PATCH` versions numerically, so `0.9.0 < 0.10.0`.
 * Negative when `a < b`, zero when equal, positive when `a > b`.
 */
export function compareSemver(a: string, b: string): number {
  const partsA = a.split('.').map(Number);
  const partsB = b.split('.').map(Number);

  for (let i = 0; i < 3; i++) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }

  return 0;
}
