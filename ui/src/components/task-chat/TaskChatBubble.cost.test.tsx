// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/context/ThemeContext";
import { commentsToTaskChatItems } from "./task-chat-adapter";

vi.mock("@/hooks/useArtifactsV1Enabled", () => ({ useArtifactsV1Enabled: () => ({ enabled: false }) }));
vi.mock("@/hooks/useAgentChatRead", () => ({ useAgentChatRead: () => () => undefined }));
vi.mock("@/components/coordinator/CoordinatorPresentation", () => ({ useCoordinatorPresentation: () => false }));
vi.mock("@/components/EmailMessageCard", () => ({ useEmailComment: () => null }));

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: React.ReactNode } & React.ComponentProps<"a">) => <a href={to} {...props}>{children}</a>,
  useLocation: () => ({ pathname: "/LAB/issues/LAB-1", search: "", hash: "", state: null }),
  useNavigate: () => () => {},
}));

const comment = {
  id: "c1",
  issueId: "i1",
  companyId: "co",
  body: "Entwurf fertig.",
  authorAgentId: "agent-mia",
  authorUserId: null,
  createdByRunId: "run-1",
  createdAt: "2026-12-11T10:00:00.000Z",
  updatedAt: "2026-12-11T10:00:00.000Z",
};

describe("agent reply cost", () => {
  it("carries the cost of the run that wrote the reply", () => {
    const [item] = commentsToTaskChatItems([comment] as never, {
      agentMap: new Map([["agent-mia", { id: "agent-mia", name: "Mia" }]]) as never,
      costLabelByRunId: new Map([["run-1", "$0.02"]]),
    });
    expect(item).toMatchObject({ kind: "message", costLabel: "$0.02" });
  });

  it("leaves replies without a known run cost unlabeled", () => {
    const [item] = commentsToTaskChatItems([comment] as never, {
      agentMap: new Map([["agent-mia", { id: "agent-mia", name: "Mia" }]]) as never,
      costLabelByRunId: new Map(),
    });
    expect((item as { costLabel?: string }).costLabel).toBeUndefined();
  });

  it("shows the cost next to the agent's name", async () => {
    const { TaskChatBubble } = await import("./TaskChatBubble");
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <TaskChatBubble item={{ id: "c1", kind: "message", author: "agent", authorName: "Mia", agent: { id: "agent-mia" }, text: "Entwurf fertig.", costLabel: "$0.02" } as never} />
        </ThemeProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain("$0.02");
  });
});
