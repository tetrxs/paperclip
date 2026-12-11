import { useQuery } from "@tanstack/react-query";
import { ISSUE_OUTCOMES_MAX_IDS, type IssueWaitingReason } from "@paperclipai/shared";
import { issuesApi } from "../api/issues";

const EMPTY = new Map<string, IssueWaitingReason>();

/** Query key prefix; live events invalidate everything under it for a company. */
export const WAITING_REASONS_KEY = "issue-waiting-reasons";

/**
 * Why each task on screen waits, in one request per 200 ids. `refreshKey`
 * should change when runs start or end; live events invalidate the rest.
 */
export function useWaitingReasons({
  companyId,
  issueIds,
  enabled,
  refreshKey,
}: {
  companyId: string | null | undefined;
  issueIds: readonly string[];
  enabled: boolean;
  refreshKey?: string;
}): ReadonlyMap<string, IssueWaitingReason> {
  const ids = [...new Set(issueIds)].sort();
  const query = useQuery({
    queryKey: [WAITING_REASONS_KEY, companyId, ids.join(","), refreshKey ?? ""],
    enabled: enabled && !!companyId && ids.length > 0,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const chunks: string[][] = [];
      for (let offset = 0; offset < ids.length; offset += ISSUE_OUTCOMES_MAX_IDS) chunks.push(ids.slice(offset, offset + ISSUE_OUTCOMES_MAX_IDS));
      const rows = (await Promise.all(chunks.map((chunk) => issuesApi.waitingReasons(companyId!, chunk)))).flat();
      return new Map(rows.map((row) => [row.issueId, row]));
    },
    placeholderData: (previous) => previous,
  });
  return query.data ?? EMPTY;
}
