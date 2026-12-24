import {
  mcpActivityListResponseSchema,
  mcpConnectionListResponseSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

/** The most recent writes shown on a connection, as on iOS. */
const ACTIVITY_LIMIT = 50;

export async function fetchConnections() {
  return (
    await api.get(ENDPOINTS.mcpConnections, mcpConnectionListResponseSchema)
  ).data;
}

export async function fetchConnectionActivity(id: string) {
  return (
    await api.get(
      ENDPOINTS.mcpConnectionActivity(id),
      mcpActivityListResponseSchema,
      {
        limit: ACTIVITY_LIMIT,
      },
    )
  ).data;
}

/** Cuts the agent's access; it can only come back through a new authorization. */
export function revokeConnection(id: string): Promise<void> {
  return api.deleteVoid(ENDPOINTS.mcpConnection(id));
}
