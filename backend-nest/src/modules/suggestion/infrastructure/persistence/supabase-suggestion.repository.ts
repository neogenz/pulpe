import { Injectable } from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseService } from '@modules/supabase/supabase.service';
import type {
  NewSuggestion,
  SuggestionRepositoryPort,
} from '../../domain/ports/suggestion-repository.port';

// Clients may only insert their own rows: counting and writing the ticket
// number go through the service role.
@Injectable()
export class SupabaseSuggestionRepository implements SuggestionRepositoryPort {
  constructor(
    private readonly authenticatedProvider: AuthenticatedSupabaseProvider,
    private readonly supabaseService: SupabaseService,
  ) {}

  async insert(suggestion: NewSuggestion): Promise<void> {
    const { error } = await this.authenticatedProvider.client
      .from('user_suggestion')
      .insert({
        id: suggestion.id,
        user_id: suggestion.userId,
        category: suggestion.category ?? null,
        message: suggestion.message,
        platform: suggestion.platform,
        app_version: suggestion.appVersion,
        screen: suggestion.screen,
      });

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SUGGESTION_SUBMIT_FAILED,
        undefined,
        { userId: suggestion.userId, operation: 'suggestion.insert' },
        { cause: error },
      );
    }
  }

  async countSince(userId: string, since: Date): Promise<number> {
    const { count, error } = await this.supabaseService
      .getServiceRoleClient()
      .from('user_suggestion')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', since.toISOString());

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SUGGESTION_SUBMIT_FAILED,
        undefined,
        { userId, operation: 'suggestion.count' },
        { cause: error },
      );
    }
    return count ?? 0;
  }

  async setLinearIssueId(
    suggestionId: string,
    linearIssueId: string,
  ): Promise<void> {
    const { error } = await this.supabaseService
      .getServiceRoleClient()
      .from('user_suggestion')
      .update({ linear_issue_id: linearIssueId })
      .eq('id', suggestionId);

    if (error) {
      throw new Error('Failed to record the Linear issue identifier', {
        cause: error,
      });
    }
  }
}
