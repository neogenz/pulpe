import type { Tables, TablesInsert } from '../../../types/database.types';

export type { Tag, TagHistory, TagHistoryMonth } from 'pulpe-shared';

export type TagRow = Tables<'tag'>;
export type TagInsert = TablesInsert<'tag'>;

export interface TagHistoryContribution {
  month: number;
  year: number;
  amount: number;
}

export interface TagHistoryContributions {
  planned: TagHistoryContribution[];
  actual: TagHistoryContribution[];
}
