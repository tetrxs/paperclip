// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TaskChatAgentIdentity } from "./TaskChatBubble";

vi.mock("@/lib/router", () => ({
  Link: ({ to, children, ...props }: { to: string; children: React.ReactNode } & React.ComponentProps<"a">) => (
    <a href={to} {...props}>{children}</a>
  ),
  useLocation: () => ({ pathname: "/PAP/issues/PAP-1", search: "", hash: "", state: null }),
}));

describe("TaskChatAgentIdentity accent", () => {
  it("writes the agent name in the agent's accent color", () => {
    const html = renderToStaticMarkup(
      <TaskChatAgentIdentity
        agentName="Mia"
        agent={{ name: "Mia", appearance: { schemaVersion: 1, characterVersion: "cap-v1", paletteId: "coral-mint" } }}
      />,
    );
    expect(html).toContain("color:var(--agent-accent-coral-mint)");
  });
});
