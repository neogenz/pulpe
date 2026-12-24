import { describe, it, expect } from 'bun:test';
import { HttpException } from '@nestjs/common';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from './business.exception';

describe('BusinessException', () => {
  it('reads its code, status and message from the definition', () => {
    const exception = new BusinessException(
      ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
      { id: '123' },
      { operation: 'findOne' },
    );

    expect(exception).toBeInstanceOf(HttpException);
    expect(exception.name).toBe('BusinessException');
    expect(exception.code).toBe('ERR_BUDGET_NOT_FOUND');
    expect(exception.getStatus()).toBe(404);
    expect(exception.message).toBe("Budget with ID '123' not found");
    expect(exception.getResponse()).toBe("Budget with ID '123' not found");
    expect(exception.details).toEqual({ id: '123' });
    expect(exception.loggingContext).toEqual({ operation: 'findOne' });
  });

  it('needs nothing but a definition', () => {
    const exception = new BusinessException(ERROR_DEFINITIONS.BUDGET_NOT_FOUND);

    expect(exception.message).toBe('Budget not found');
    expect(exception.details).toBeUndefined();
    expect(exception.loggingContext).toEqual({});
    expect(exception.cause).toBeUndefined();
  });

  it('keeps the cause apart from the logging context', () => {
    const cause = { code: '23505', message: 'duplicate key' };
    const exception = new BusinessException(
      ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
      undefined,
      { operation: 'test' },
      { cause },
    );

    expect(exception.cause).toBe(cause);
    expect(exception.loggingContext).toEqual({ operation: 'test' });
  });
});
