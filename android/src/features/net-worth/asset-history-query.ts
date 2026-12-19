import { infiniteQueryOptions } from "@tanstack/react-query";

import { fetchAssetHistory } from "./net-worth-api";
import { netWorthKeys } from "./net-worth-keys";

/**
 * An element and its history, page by page. The element comes with every page;
 * the first one is the freshest, since a refetch reloads the pages in order.
 * One definition for the detail's read and the row's prefetch, so they cannot drift.
 */
export function assetHistoryQueryOptions(assetId: string) {
  return infiniteQueryOptions({
    queryKey: netWorthKeys.history(assetId),
    queryFn: ({ pageParam }) => fetchAssetHistory(assetId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
}
