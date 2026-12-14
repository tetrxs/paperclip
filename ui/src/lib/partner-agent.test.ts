import { describe, expect, it } from "vitest";
import { partnerAgentInfo, partnerDisplayName } from "./partner-agent";

describe("partner agents", () => {
  it("reads the partner's own agent name and this side's name for the partner", () => {
    const agent = { name: "AB · Paul", adapterType: "federated", adapterConfig: { remoteName: "Paul", partnerName: "Vincent", linkId: "l" } };
    expect(partnerAgentInfo(agent)).toEqual({ remoteName: "Paul", partnerName: "Vincent", linkId: "l" });
    expect(partnerDisplayName(agent)).toBe("Paul");
  });
  it("leaves local agents and older stand-ins alone", () => {
    expect(partnerAgentInfo({ name: "Lena", adapterType: "claude_local" })).toBeNull();
    expect(partnerDisplayName({ name: "Lena", adapterType: "claude_local" })).toBe("Lena");
    expect(partnerAgentInfo({ adapterType: "federated", adapterConfig: { remoteName: "Paul" } })).toEqual({ remoteName: "Paul", partnerName: null, linkId: null });
  });
});
