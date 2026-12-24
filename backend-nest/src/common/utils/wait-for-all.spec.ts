import { describe, expect, it } from 'bun:test';
import { waitForAll } from './wait-for-all';

const after = async (ms: number) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
};

describe('waitForAll', () => {
  it('throws the first failure of the list once everything has finished', async () => {
    let isLastDone = false;

    const failure = waitForAll([
      after(5).then(() => Promise.reject(new Error('first of the list'))),
      Promise.reject(new Error('first to land')),
      after(10).then(() => {
        isLastDone = true;
      }),
    ]);

    await expect(failure).rejects.toThrow('first of the list');
    expect(isLastDone).toBe(true);
  });
});
