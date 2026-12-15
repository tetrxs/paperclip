// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RelayedToPartnerNote } from "./RelayedToPartner";

describe("RelayedToPartnerNote", () => {
  it("says the message went to the partner while the link carries", () => {
    expect(renderToStaticMarkup(<RelayedToPartnerNote partner="Nordlicht" state={{ tone: "ok", text: "Connected directly." }} />))
      .toContain("Sent to Nordlicht. The answer appears here.");
  });
  it("says plainly when the partner cannot be reached right now", () => {
    const html = renderToStaticMarkup(<RelayedToPartnerNote partner="Nordlicht" state={{ tone: "problem", text: "No contact for 4 min: relay answered 503. Messages wait and go out as soon as contact is back." }} />);
    expect(html).toContain("Not with Nordlicht yet. No contact for 4 min: relay answered 503.");
    expect(html).not.toContain("The answer appears here");
  });
  it("says when the link is paused", () => {
    expect(renderToStaticMarkup(<RelayedToPartnerNote partner="Nordlicht" state={{ tone: "paused", text: "Paused by them: messages to them are not delivered until they resume." }} />))
      .toContain("Not delivered to Nordlicht. Paused by them");
  });
  it("does not claim the message was sent while Paperclip is still trying", () => {
    const html = renderToStaticMarkup(<RelayedToPartnerNote partner="Nordlicht" state={{ tone: "retrying", text: "Trying again: fetch failed. Messages wait and go out as soon as contact is back." }} />);
    expect(html).toContain("Not with Nordlicht yet. Trying again: fetch failed.");
    expect(html).not.toContain("Sent to");
  });
});
