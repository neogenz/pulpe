import { firstValueFrom } from 'rxjs';
import {
  type AssetCategory,
  type AssetCategoryChoice,
  choiceForName,
} from 'pulpe-shared';
import type { AssetApi } from './asset-api';

/**
 * Returns the id of the chosen Type. A name is matched case-insensitively
 * against every Type the API returned, including the ones no element uses:
 * those are hidden on screen, never deleted, and reused by name.
 */
export async function resolveAssetCategory(
  api: Pick<AssetApi, 'createCategory$'>,
  categories: readonly AssetCategory[],
  choice: AssetCategoryChoice,
): Promise<string> {
  if (choice.kind === 'existing') return choice.id;
  const match = choiceForName(choice.name, categories);
  if (match?.kind === 'existing') return match.id;
  const created = await firstValueFrom(
    api.createCategory$({ name: choice.name.trim() }),
  );
  return created.data.id;
}
