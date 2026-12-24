import { Injectable } from '@nestjs/common';
import { SupabaseMcpConnectionRepository } from '../infrastructure/persistence/supabase-mcp-connection.repository';
import type { McpConnectionSummary } from '../domain/mcp-connection.entity';

@Injectable()
export class ListConnectionsUseCase {
  constructor(private readonly connections: SupabaseMcpConnectionRepository) {}

  execute(userId: string): Promise<McpConnectionSummary[]> {
    return this.connections.listActive(userId);
  }
}
