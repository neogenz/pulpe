/**
 * `Promise.all` that lets every promise finish first: nothing is still running
 * after a failure, and the error is the first of the list, not the first to land.
 */
export async function waitForAll<const T extends readonly unknown[]>(
  promises: T,
) {
  await Promise.allSettled(promises);
  return Promise.all(promises);
}
