import { describe, expect, it } from 'vitest';
import { ApiError, isRetryableFailure } from './api-error';

describe('isRetryableFailure', () => {
  it('tells a request without a verdict from a refusal', () => {
    const statuses = [0, 400, 401, 404, 408, 409, 422, 429, 500, 503];

    expect(
      statuses.filter((status) =>
        isRetryableFailure(new ApiError('', undefined, status, undefined)),
      ),
    ).toEqual([0, 408, 429, 500, 503]);
    expect(isRetryableFailure(new Error('Connection lost'))).toBe(true);
  });
});
