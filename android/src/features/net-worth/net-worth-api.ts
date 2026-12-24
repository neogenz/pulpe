import {
  type AssetCategoryCreate,
  assetCategoryCreateSchema,
  assetCategoryResponseSchema,
  type AssetCategoryUpdate,
  assetCategoryUpdateSchema,
  type AssetCreate,
  assetCreateSchema,
  assetDeleteResponseSchema,
  assetBudgetImpactResponseSchema,
  assetHistoryResponseSchema,
  assetResponseSchema,
  type AssetSnapshotsCreate,
  assetSnapshotsCreateSchema,
  assetSnapshotsResponseSchema,
  type AssetTransferCreate,
  assetTransferCreateSchema,
  assetTransferResponseSchema,
  type AssetTransferUpdate,
  assetTransferUpdateSchema,
  type AssetUpdate,
  assetUpdateSchema,
  netWorthResponseSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export async function fetchNetWorth() {
  return (await api.get(ENDPOINTS.assets, netWorthResponseSchema)).data;
}

/** One page of an element's history, newest first; `cursor` is the previous page's `nextCursor`. */
export async function fetchAssetHistory(
  assetId: string,
  cursor: string | null,
) {
  return (
    await api.get(ENDPOINTS.assetHistory(assetId), assetHistoryResponseSchema, {
      cursor: cursor ?? undefined,
    })
  ).data;
}

/** What saving `separatedFromBudget` would move, read before anything is written. */
export async function fetchAssetBudgetImpact(
  assetId: string,
  separatedFromBudget: boolean,
) {
  return (
    await api.get(
      ENDPOINTS.assetBudgetImpact(assetId),
      assetBudgetImpactResponseSchema,
      { separatedFromBudget: String(separatedFromBudget) },
    )
  ).data;
}

export async function createAsset(payload: AssetCreate) {
  return (
    await api.post(
      ENDPOINTS.assets,
      payload,
      assetResponseSchema,
      assetCreateSchema,
    )
  ).data;
}

export async function updateAsset(input: {
  assetId: string;
  changes: AssetUpdate;
}) {
  return (
    await api.patch(
      ENDPOINTS.asset(input.assetId),
      input.changes,
      assetResponseSchema,
      assetUpdateSchema,
    )
  ).data;
}

export function deleteAsset(assetId: string): Promise<unknown> {
  return api.delete(ENDPOINTS.asset(assetId), assetDeleteResponseSchema);
}

export function recordAssetSnapshots(
  payload: AssetSnapshotsCreate,
): Promise<unknown> {
  return api.post(
    ENDPOINTS.assetSnapshots,
    payload,
    assetSnapshotsResponseSchema,
    assetSnapshotsCreateSchema,
  );
}

export async function createTransfer(payload: AssetTransferCreate) {
  return (
    await api.post(
      ENDPOINTS.assetTransfers,
      payload,
      assetTransferResponseSchema,
      assetTransferCreateSchema,
    )
  ).data;
}

export async function updateTransfer(input: {
  id: string;
  changes: AssetTransferUpdate;
}) {
  return (
    await api.patch(
      ENDPOINTS.assetTransfer(input.id),
      input.changes,
      assetTransferResponseSchema,
      assetTransferUpdateSchema,
    )
  ).data;
}

export function deleteTransfer(id: string): Promise<unknown> {
  return api.delete(ENDPOINTS.assetTransfer(id), assetDeleteResponseSchema);
}

export async function createAssetCategory(payload: AssetCategoryCreate) {
  return (
    await api.post(
      ENDPOINTS.assetCategories,
      payload,
      assetCategoryResponseSchema,
      assetCategoryCreateSchema,
    )
  ).data;
}

export async function renameAssetCategory(input: {
  categoryId: string;
  changes: AssetCategoryUpdate;
}) {
  return (
    await api.patch(
      ENDPOINTS.assetCategory(input.categoryId),
      input.changes,
      assetCategoryResponseSchema,
      assetCategoryUpdateSchema,
    )
  ).data;
}
