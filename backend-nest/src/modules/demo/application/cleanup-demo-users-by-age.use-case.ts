import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseDemoCredentialsAdapter } from '../infrastructure/auth/supabase-demo-credentials.adapter';

@Injectable()
export class CleanupDemoUsersByAgeUseCase {
  constructor(
    private readonly creds: SupabaseDemoCredentialsAdapter,
    @InjectPinoLogger(CleanupDemoUsersByAgeUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    maxAgeHours: number,
  ): Promise<{ deleted: number; failed: number }> {
    this.logger.info({ maxAgeHours }, 'Manual cleanup triggered');

    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - maxAgeHours);

    const expiredUsers = await this.creds.listExpiredDemoUsers(
      cutoffTime,
      true,
    );

    const userIds = expiredUsers.map((u) => u.id);
    const { fulfilled, rejected } = await this.creds.bulkDeleteUsers(userIds);

    this.logger.info(
      { deleted: fulfilled.length, failed: rejected.length },
      'Manual cleanup completed',
    );

    return { deleted: fulfilled.length, failed: rejected.length };
  }
}
