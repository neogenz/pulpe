import { Injectable } from '@nestjs/common';
import type {
  McpActivity,
  McpActivityPage,
} from '../domain/mcp-activity.entity';
import { SupabaseMcpActivityRepository } from '../infrastructure/persistence/supabase-mcp-activity.repository';

@Injectable()
export class ListActivityUseCase {
  constructor(private readonly activity: SupabaseMcpActivityRepository) {}

  execute(
    userId: string,
    connectionId: string,
    page: McpActivityPage,
  ): Promise<McpActivity[]> {
    return this.activity.listByConnection(userId, connectionId, page);
  }
}
