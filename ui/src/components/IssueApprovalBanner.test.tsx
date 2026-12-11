// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Approval } from "@paperclipai/shared";
import { IssueApprovalBannerView } from "./IssueApprovalBanner";

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: React.ReactNode } & React.ComponentProps<"a">) => (
    <a href={to} {...props}>{children}</a>
  ),
}));

const approval = (id: string, status: Approval["status"], createdAt: string, payload: Record<string, unknown> = {}) => ({
  id, status, type: "request_board_approval", payload, createdAt, companyId: "c1",
}) as unknown as Approval;

describe("IssueApprovalBannerView", () => {
  it("pins the oldest waiting approval above the chat with one link to it", () => {
    const html = renderToStaticMarkup(
      <IssueApprovalBannerView approvals={[
        approval("done", "approved", "2026-12-01T09:00:00Z"),
        approval("newer", "pending", "2026-12-03T09:00:00Z"),
        approval("older", "revision_requested", "2026-12-02T09:00:00Z", { title: "Publish the Friday post" }),
      ]} />,
    );
    expect(html).toContain("data-issue-approval-banner");
    expect(html).toContain("2 approvals waiting");
    expect(html).toContain("Publish the Friday post");
    expect(html).toContain('href="/approvals/older"');
    expect(html).toContain('role="status"');
  });

  it("stays away when nothing waits", () => {
    expect(renderToStaticMarkup(<IssueApprovalBannerView approvals={[approval("a", "approved", "2026-12-01T09:00:00Z")]} />)).toBe("");
    expect(renderToStaticMarkup(<IssueApprovalBannerView approvals={undefined} />)).toBe("");
  });
});
