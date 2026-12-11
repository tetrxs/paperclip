import { describe, expect, it } from "vitest";
import { approvalPath, pendingApprovalLabel, pendingApprovalsNav } from "./pending-approval";

describe("pending approval helpers", () => {
  it("words one or several waiting approvals", () => {
    expect(pendingApprovalLabel(1)).toBe("Waiting for your approval");
    expect(pendingApprovalLabel(3)).toBe("3 approvals waiting");
    expect(approvalPath("a-1")).toBe("/approvals/a-1");
  });

  it("adds an Approvals row to the sidebar only while something waits", () => {
    expect(pendingApprovalsNav(0)).toBeNull();
    expect(pendingApprovalsNav(undefined)).toBeNull();
    expect(pendingApprovalsNav(2)).toEqual({
      to: "/approvals/pending",
      label: "Approvals",
      badge: 2,
      badgeTone: "warning",
      badgeLabel: "waiting for approval",
    });
  });
});
