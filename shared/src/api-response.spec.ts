import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { createListResponse, createSuccessResponse } from './api-response.js';

const itemSchema = z.object({ name: z.string().min(1) });

describe('api-response factories', () => {
  it('wraps the data in the success envelope', () => {
    const one = { success: true, data: { name: 'Loyer' } };
    const many = { success: true, data: [{ name: 'Loyer' }] };

    expect(createSuccessResponse(itemSchema).parse(one)).toEqual(one);
    expect(createListResponse(itemSchema).parse(many)).toEqual(many);
    expect(
      createSuccessResponse(itemSchema).safeParse({ ...one, success: false })
        .success,
    ).toBe(false);
  });

  it('keeps default Zod errors in English', () => {
    const result = z.string().safeParse(42);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/expected string/i);
    }
  });
});
