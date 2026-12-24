import type { PinoLogger } from 'nestjs-pino';

// No `error`: services throw and GlobalExceptionFilter alone logs errors (ADR-0005).
export type InfoLogger = Pick<PinoLogger, 'info' | 'debug' | 'warn' | 'trace'>;
