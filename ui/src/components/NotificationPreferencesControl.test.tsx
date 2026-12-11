// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NotificationPreferencesView } from "./NotificationPreferencesControl";

const all = { approval_needed: true, issue_blocked: true, issue_done: false, run_failed: true };

describe("NotificationPreferencesView", () => {
  it("lists the four moments with their switches and the linked Discord account", () => {
    const html = renderToStaticMarkup(
      <NotificationPreferencesView value={{ preferences: all, delivery: { channel: "discord_dm", linked: true, handle: "vincent" } }} onToggle={() => {}} />,
    );
    for (const label of ["Approval needed", "Task blocked", "Task done", "Run failed"]) expect(html).toContain(label);
    expect(html).toContain("Discord DM to @vincent");
    expect((html.match(/role="switch"/g) ?? []).length).toBe(4);
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(3);
  });

  it("explains how to start receiving messages when no account is linked", () => {
    const html = renderToStaticMarkup(
      <NotificationPreferencesView value={{ preferences: all, delivery: { channel: "discord_dm", linked: false, handle: null } }} onToggle={() => {}} />,
    );
    expect(html).toContain("No Discord account linked");
    expect(html).toContain("data-notification-unlinked");
  });
});
