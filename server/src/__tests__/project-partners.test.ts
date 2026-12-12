import { describe, expect, it } from "vitest";
import { formatPartnerGuidance, type PartnerFacts } from "../services/project-partners.js";

const vincent: PartnerFacts = {
  name: "Vincent", status: "active", projectId: "p1", projectName: "Webshop", peerCompanyName: "Webscale Media", peerProjectName: "Shop für Berg",
  colleagues: [{ mention: "WM · Lena", name: "Lena", title: "CEO", description: "Plans the work and decides." }],
  notInTeam: ["Emil"], sharedWithThem: ["Paul"],
};

describe("partner guidance for agents", () => {
  it("says nothing when the company has no partner", () => {
    expect(formatPartnerGuidance([], "p1")).toBeNull();
  });
  it("in a shared project names the partner as people call it and tells how to reach their agents", () => {
    const text = formatPartnerGuidance([vincent], "p1")!;
    expect(text).toContain('shared with the partner "Vincent" (their company: Webscale Media, their project: Shop für Berg)');
    expect(text).toContain('When someone says "Vincent", they mean this partner');
    expect(text).toContain("- @WM · Lena: Lena (CEO. Plans the work and decides.)");
    expect(text).toContain("not in your team yet: Emil");
    expect(text).toContain("They can reach these agents of yours: Paul");
    expect(text).toMatch(/Never send secrets/);
  });
  it("says when nobody can be reached and when the link is paused", () => {
    const text = formatPartnerGuidance([{ ...vincent, status: "paused", colleagues: [] }], "p1")!;
    expect(text).toContain("The link is paused");
    expect(text).toContain("cannot write to Vincent from here");
  });
  it("elsewhere, a short list points to the project where the partner lives", () => {
    const text = formatPartnerGuidance([vincent], "other")!;
    expect(text).toContain('- "Vincent" (Webscale Media) in project "Webshop": @WM · Lena');
    expect(text).not.toContain("When someone says");
    expect(formatPartnerGuidance([vincent], null)).toContain('in project "Webshop"');
    expect(formatPartnerGuidance([{ ...vincent, name: "Webscale Media" }], null)).toContain('- "Webscale Media" in project');
  });
});
