import { HttpException } from '@nestjs/common';
import type { ErrorDefinition } from '@common/constants/error-definitions';

/** `details` go to the client; `loggingContext` and `cause` only reach the logs. */
export class BusinessException extends HttpException {
  readonly code: string;

  constructor(
    definition: ErrorDefinition,
    readonly details?: Record<string, unknown>,
    readonly loggingContext: Record<string, unknown> = {},
    options?: { cause?: unknown },
  ) {
    super(definition.message(details), definition.httpStatus, options);
    this.name = this.constructor.name;
    this.code = definition.code;
  }
}
