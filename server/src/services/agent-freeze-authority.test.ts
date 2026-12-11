import { describe, expect, it } from "vitest";
import { canAgentFreezeAgent, canAgentResumeFrozenAgent, leaderFreezeHold } from "./agent-freeze-authority.js";

const company = "company-1";
const agent = (id: string, reportsTo: string | null, extra: Record<string, unknown> = {}) => ({
  id, companyId: company, reportsTo, status: "idle", permissions: {}, ...extra,
});
const lena = agent("lena", null);
const paul = agent("paul", "lena");
const mia = agent("mia", "lena");
const intern = agent("intern", "paul");
const roster = [lena, paul, mia, intern];

describe("canAgentFreezeAgent", () => {
  it("lets a leader freeze a direct report", () => {
    expect(canAgentFreezeAgent({ actor: lena, target: paul, agents: roster }).allowed).toBe(true);
  });

  it("lets a leader freeze someone further down the reporting line", () => {
    expect(canAgentFreezeAgent({ actor: lena, target: intern, agents: roster }).allowed).toBe(true);
  });

  it("refuses peers, superiors and the agent itself", () => {
    expect(canAgentFreezeAgent({ actor: paul, target: mia, agents: roster }).allowed).toBe(false);
    expect(canAgentFreezeAgent({ actor: paul, target: lena, agents: roster }).allowed).toBe(false);
    expect(canAgentFreezeAgent({ actor: paul, target: paul, agents: roster }).allowed).toBe(false);
  });

  it("refuses another company's agent", () => {
    const outsider = { ...agent("x", "lena"), companyId: "company-2" };
    expect(canAgentFreezeAgent({ actor: lena, target: outsider, agents: [...roster, outsider] }).allowed).toBe(false);
  });

  it("respects a leader whose freeze right was switched off", () => {
    const strictLena = { ...lena, permissions: { canFreezeReports: false } };
    const result = canAgentFreezeAgent({ actor: strictLena, target: paul, agents: [strictLena, paul] });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/switched off/i);
  });

  it("stops at a reporting cycle instead of looping", () => {
    const a = agent("a", "b");
    const b = agent("b", "a");
    expect(canAgentFreezeAgent({ actor: lena, target: a, agents: [lena, a, b] }).allowed).toBe(false);
  });
});

describe("canAgentResumeFrozenAgent", () => {
  it("lets a leader resume only what it froze itself", () => {
    expect(canAgentResumeFrozenAgent({ actor: lena, target: paul, agents: roster,
      lastPause: { actorType: "agent", actorId: "lena" } }).allowed).toBe(true);
    expect(canAgentResumeFrozenAgent({ actor: lena, target: paul, agents: roster,
      lastPause: { actorType: "user", actorId: "board" } }).allowed).toBe(false);
    expect(canAgentResumeFrozenAgent({ actor: lena, target: paul, agents: roster, lastPause: null }).allowed).toBe(false);
  });
});

describe("leaderFreezeHold", () => {
  const frozenByLena = { actorType: "agent", actorId: "lena" };

  it("holds the frozen agent itself and its peers back, whatever grants they have", () => {
    expect(leaderFreezeHold({ actor: paul, agents: roster, lastPause: frozenByLena }).held).toBe(true);
    expect(leaderFreezeHold({ actor: mia, agents: roster, lastPause: frozenByLena }).held).toBe(true);
  });

  it("lets the freezing leader and the leaders above it lift the freeze", () => {
    const frozenByPaul = { actorType: "agent", actorId: "paul" };
    expect(leaderFreezeHold({ actor: paul, agents: roster, lastPause: frozenByPaul }).held).toBe(false);
    expect(leaderFreezeHold({ actor: lena, agents: roster, lastPause: frozenByPaul }).held).toBe(false);
    expect(canAgentResumeFrozenAgent({ actor: lena, target: intern, agents: roster, lastPause: frozenByPaul }).allowed).toBe(true);
  });

  it("holds nothing back when nobody paused the agent", () => {
    expect(leaderFreezeHold({ actor: paul, agents: roster, lastPause: null, targetId: "mia" }).held).toBe(false);
  });
});

describe("leaderFreezeHold for pauses by people and the system", () => {
  it("never lets an agent resume itself, whoever paused it", () => {
    expect(leaderFreezeHold({ actor: paul, agents: roster, lastPause: null, targetId: "paul" }).held).toBe(true);
    expect(leaderFreezeHold({ actor: paul, agents: roster, lastPause: { actorType: "system", actorId: "budget" }, targetId: "paul" }).held).toBe(true);
  });

  it("leaves a pause by a person to people", () => {
    expect(leaderFreezeHold({ actor: lena, agents: roster, lastPause: { actorType: "user", actorId: "board" }, targetId: "paul" }).held).toBe(true);
  });

  it("lets agents with grants resume a pause by the system", () => {
    expect(leaderFreezeHold({ actor: lena, agents: roster, lastPause: { actorType: "system", actorId: "budget" }, targetId: "paul" }).held).toBe(false);
  });
});
