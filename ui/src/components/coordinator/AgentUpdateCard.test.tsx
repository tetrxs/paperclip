// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AgentUpdate } from "@/api/agentUpdates";
import { AgentUpdateCard, agentUpdatesHeading } from "./AgentUpdateCard";

vi.mock("@/lib/router", async () => ({ Link: (await import("react-router-dom")).Link }));

const base: AgentUpdate = {
  key: "update:issue-1", fingerprint: "log-1", issueId: "issue-1", identifier: "LAB-2", title: "Post schedule",
  issueStatus: "todo", kind: "problem", excerpt: "Login to the scheduler fails.", agentId: "a1", agentName: "Paul",
  createdAt: "2026-12-11T11:50:00Z", count: 2,
};

function render(update: AgentUpdate) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<AgentUpdateCard update={update} onOpen={() => {}} onDismiss={() => {}} />);
  return container;
}

describe("AgentUpdateCard", () => {
  it("shows a problem in the inbox card style with the agent, excerpt and task", () => {
    const card = render(base);
    const article = card.querySelector("article")!;
    expect(article.className).toContain("coordinator-decision-card");
    expect(article.dataset.agentUpdate).toBe("problem");
    expect(card.textContent).toContain("Problem reported");
    expect(card.textContent).toContain("Paul");
    expect(card.textContent).toContain("Login to the scheduler fails.");
    expect(card.textContent).toContain("LAB-2");
    expect(card.textContent).toContain("2 reports on this task");
    expect(Array.from(card.querySelectorAll("button"), button => button.textContent)).toEqual(
      expect.arrayContaining(["Dismiss", "Open task"]),
    );
  });

  it("names a result as a result", () => {
    const card = render({ ...base, kind: "result", count: 1, excerpt: "All 12 invoices booked." });
    expect(card.textContent).toContain("Result delivered");
    expect(card.textContent).not.toContain("reports on this task");
  });

  it("titles the section by what it holds", () => {
    expect(agentUpdatesHeading([base])).toBe("From your agents · 1 problem");
    expect(agentUpdatesHeading([base, { ...base, kind: "result" }, { ...base, kind: "result" }])).toBe("From your agents · 1 problem · 2 results");
  });
});
