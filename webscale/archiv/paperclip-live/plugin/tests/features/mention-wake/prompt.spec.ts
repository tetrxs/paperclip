import { describe, expect, it } from "vitest";
import {
  buildIssueLimitNotice,
  buildMentionPrompt,
  NOTICE_MARKER,
  PROMPT_HEADER_PREFIX,
} from "../../../src/features/mention-wake/prompt.js";

const issueId = "11111111-1111-4111-8111-111111111111";

describe("buildMentionPrompt", () => {
  it("starts with the machine-readable header and names the author and the issue", () => {
    const prompt = buildMentionPrompt({ issueId, identifier: "WEB-1", title: "Titel", authorName: "Paula", body: "@Sven bitte" });
    expect(prompt.startsWith(`${PROMPT_HEADER_PREFIX}${issueId}\n`)).toBe(true);
    expect(prompt).toContain("Paula hat dich in WEB-1 „Titel“ erwähnt.");
    expect(prompt).toContain(`POST /api/issues/${issueId}/comments`);
  });

  it("shortens long comments and says so", () => {
    const prompt = buildMentionPrompt({ issueId, identifier: "WEB-1", title: "T", authorName: "Paula", body: "x".repeat(5000) });
    expect(prompt).toContain("[gekürzt]");
    expect(prompt.length).toBeLessThan(4800);
  });

  it("falls back to the issue id without an identifier", () => {
    const prompt = buildMentionPrompt({ issueId, identifier: null, title: "T", authorName: "Paula", body: "b" });
    expect(prompt).toContain(`in ${issueId} „T“`);
  });
});

describe("buildIssueLimitNotice", () => {
  it("carries the marker, so the notice never triggers a wake", () => {
    expect(buildIssueLimitNotice(6)).toContain(NOTICE_MARKER);
    expect(buildIssueLimitNotice(6)).toContain("6 Agenten");
  });
});
