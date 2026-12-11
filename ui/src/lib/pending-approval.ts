/** The one line used wherever a task waits for a human approval. */
export function pendingApprovalLabel(count: number): string {
  return count > 1 ? `${count} approvals waiting` : "Waiting for your approval";
}

export function approvalPath(approvalId: string): string {
  return `/approvals/${approvalId}`;
}

/**
 * The sidebar row for waiting approvals. Hidden while nothing waits, so the
 * navigation stays calm and the row itself is the signal.
 */
export function pendingApprovalsNav(count: number | undefined) {
  if (!count || count <= 0) return null;
  return {
    to: "/approvals/pending",
    label: "Approvals",
    badge: count,
    badgeTone: "warning" as const,
    badgeLabel: "waiting for approval",
  };
}
