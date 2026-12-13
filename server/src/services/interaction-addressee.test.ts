import { describe, expect, it } from "vitest";
import { resolveInteractionAddressee, type InteractionAddresseeFacts } from "./interaction-addressee.js";

const assignee = "a0000000-0000-4000-8000-000000000001";
const reviewer = "a0000000-0000-4000-8000-000000000002";
const manager = "a0000000-0000-4000-8000-000000000003";
const other = "a0000000-0000-4000-8000-000000000004";

function facts(patch: Partial<InteractionAddresseeFacts> = {}): InteractionAddresseeFacts {
  return {
    kind: "request_confirmation",
    creatorIsAgent: true,
    assigneeAgentId: assignee,
    addresseeAgentId: null,
    addresseeUserId: null,
    reviewer: null,
    assigneeReportsTo: null,
    responsibleUserId: null,
    ...patch,
  };
}

describe("resolveInteractionAddressee", () => {
  it("keeps a named agent other than the assignee", () => {
    expect(resolveInteractionAddressee(facts({ addresseeAgentId: other, reviewer: { agentId: reviewer } })))
      .toEqual({ kind: "agent", agentId: other, source: "given" });
  });

  it("keeps a named person", () => {
    expect(resolveInteractionAddressee(facts({ addresseeUserId: "user-1" })))
      .toEqual({ kind: "user", userId: "user-1", source: "given" });
  });

  it("uses the reviewer of the review stage when the card names nobody", () => {
    expect(resolveInteractionAddressee(facts({ reviewer: { agentId: reviewer }, assigneeReportsTo: manager, responsibleUserId: "user-1" })))
      .toEqual({ kind: "agent", agentId: reviewer, source: "reviewer" });
  });

  it("replaces the assignee as addressee", () => {
    expect(resolveInteractionAddressee(facts({ addresseeAgentId: assignee, reviewer: { agentId: reviewer } })))
      .toEqual({ kind: "agent", agentId: reviewer, source: "reviewer" });
  });

  it("falls back to the manager, then to the responsible person", () => {
    expect(resolveInteractionAddressee(facts({ assigneeReportsTo: manager, responsibleUserId: "user-1" })))
      .toEqual({ kind: "agent", agentId: manager, source: "manager" });
    expect(resolveInteractionAddressee(facts({ responsibleUserId: "user-1" })))
      .toEqual({ kind: "user", userId: "user-1", source: "responsible_user" });
  });

  it("skips a reviewer or manager that is the assignee", () => {
    expect(resolveInteractionAddressee(facts({ reviewer: { agentId: assignee }, assigneeReportsTo: manager })))
      .toEqual({ kind: "agent", agentId: manager, source: "manager" });
  });

  it("never picks the agent that creates the card", () => {
    expect(resolveInteractionAddressee(facts({ creatorAgentId: reviewer, reviewer: { agentId: reviewer }, assigneeReportsTo: manager })))
      .toEqual({ kind: "agent", agentId: manager, source: "manager" });
  });

  it("asks the responsible person first for a question to the user", () => {
    expect(resolveInteractionAddressee(facts({ kind: "ask_user_questions", reviewer: { agentId: reviewer }, responsibleUserId: "user-1" })))
      .toEqual({ kind: "user", userId: "user-1", source: "responsible_user" });
  });

  it("sends a card that only a person may answer to a person, never to an agent", () => {
    expect(resolveInteractionAddressee(facts({ humanOnly: true, reviewer: { agentId: reviewer }, assigneeReportsTo: manager, responsibleUserId: "user-1" })))
      .toEqual({ kind: "user", userId: "user-1", source: "responsible_user" });
    expect(resolveInteractionAddressee(facts({ humanOnly: true, reviewer: { agentId: reviewer } }))).toEqual({ kind: "none" });
  });

  it("returns none when nobody other than the assignee exists", () => {
    expect(resolveInteractionAddressee(facts())).toEqual({ kind: "none" });
  });

  it("leaves cards by people unchanged", () => {
    expect(resolveInteractionAddressee(facts({ creatorIsAgent: false, reviewer: { agentId: reviewer } })))
      .toEqual({ kind: "unchanged" });
  });
});
