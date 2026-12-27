import {
  assetCreateBody,
  assetCreateSchema,
  assetEdit,
  assetUpdateSchema,
  type Asset,
  type AssetCategoryChoice,
  type AssetDirection,
  type AssetFormDraft,
  type AssetFormFields,
  type SideAccount,
  type SupportedCurrency,
} from 'pulpe-shared';
import type {
  AssetCreateRequest,
  AssetEditRequest,
} from '../services/net-worth-store';

export interface AssetFormModel extends AssetFormFields {
  /** An existing Type id, `NEW_CATEGORY_PREFIX` + a suggestion, or `OTHER_TYPE_KEY`. */
  categoryKey: string;
  /** The name typed after picking « Autre type… ». */
  typeName: string;
}

export const NEW_CATEGORY_PREFIX = 'new:';
export const OTHER_TYPE_KEY = 'other';

/** Translation keys under `netWorth.starter` / `netWorth.starterDebt`. */
export const STARTER_TYPE_KEYS: Record<AssetDirection, readonly string[]> = {
  own: [
    'netWorth.starter.accounts',
    'netWorth.starter.savings',
    'netWorth.starter.investments',
    'netWorth.starter.cash',
    'netWorth.starter.valuables',
    'netWorth.starter.property',
  ],
  owe: [
    'netWorth.starterDebt.loan',
    'netWorth.starterDebt.mortgage',
    'netWorth.starterDebt.leasing',
    'netWorth.starterDebt.card',
  ],
};

export function categoryKeyOf(choice: AssetCategoryChoice | null): string {
  if (choice === null) return OTHER_TYPE_KEY;
  return choice.kind === 'existing'
    ? choice.id
    : NEW_CATEGORY_PREFIX + choice.name;
}

function choiceOf({
  categoryKey,
  typeName,
}: AssetFormModel): AssetCategoryChoice | null {
  if (categoryKey === OTHER_TYPE_KEY) {
    return typeName.trim() === '' ? null : { kind: 'starter', name: typeName };
  }
  return categoryKey.startsWith(NEW_CATEGORY_PREFIX)
    ? { kind: 'starter', name: categoryKey.slice(NEW_CATEGORY_PREFIX.length) }
    : { kind: 'existing', id: categoryKey };
}

export function draftOf(model: AssetFormModel): AssetFormDraft {
  return { ...model, category: choiceOf(model) };
}

const assetCreateWithoutCategorySchema = assetCreateSchema.omit({
  categoryId: true,
});

export function buildAssetCreate(
  model: AssetFormModel,
  accounts: readonly SideAccount[],
  baseCurrency: SupportedCurrency,
): AssetCreateRequest | null {
  const category = choiceOf(model);
  return (
    category && {
      asset: assetCreateWithoutCategorySchema.parse(
        assetCreateBody(accounts, model, baseCurrency),
      ),
      category,
    }
  );
}

/** The name and the Type go in a patch, the value in a new snapshot. */
export function buildAssetEdit(
  model: AssetFormModel,
  original: Asset,
  held: readonly Asset[],
): AssetEditRequest {
  const { category, value, ...updates } = assetEdit(
    draftOf(model),
    original,
    held,
  );
  return {
    ...(Object.keys(updates).length > 0 && {
      updates: assetUpdateSchema.parse(updates),
    }),
    ...(category && { category }),
    ...(value !== undefined && { value }),
  };
}
