// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { IssueWaitingReasonNoticeView } from "./IssueWaitingReasonNotice";

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: React.ReactNode } & React.ComponentProps<"a">) => (
    <a href={to} {...props}>{children}</a>
  ),
}));

describe("IssueWaitingReasonNoticeView", () => {
  it("says above the chat why the task waits, with a link to the cause", () => {
    const html = renderToStaticMarkup(
      <IssueWaitingReasonNoticeView reason={{ issueId: "i1", kind: "subtask", since: null, until: null, openSubtasks: 1, relatedIssueIdentifier: "LAB-9" }} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('data-waiting-reason="subtask"');
    expect(html).toContain("Waiting for 1 subtask");
    expect(html).toContain('href="/issues/LAB-9"');
  });

  it("stays out of the way when another notice already explains the wait", () => {
    const reason = { issueId: "i1", kind: "approval" as const, since: null, until: null, approvalId: "ap1" };
    expect(renderToStaticMarkup(<IssueWaitingReasonNoticeView reason={reason} hiddenKinds={["approval"]} />)).toBe("");
    expect(renderToStaticMarkup(<IssueWaitingReasonNoticeView reason={undefined} />)).toBe("");
  });
});
