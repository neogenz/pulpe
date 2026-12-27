import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthenticatedUser {
  readonly id: string;
  readonly email: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly accessToken: string;
  readonly clientKey: Buffer;
  readonly payDayOfMonth: number | null;
  /** Raw `user_metadata` value, already loaded by the guard: read it with `accountCurrency`. */
  readonly currency?: unknown;
}

export const User = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
