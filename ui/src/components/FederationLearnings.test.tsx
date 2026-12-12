// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FederationLearnings } from "./FederationLearnings";
import type { FederationLearning } from "../api/federation";

const learning = (over: Partial<FederationLearning>): FederationLearning => ({
  id: "l1", linkId: "k", origin: "local", text: "Steuer pro Position runden.", authorName: "Lena", authorAgentId: null, createdAt: new Date().toISOString(), ...over,
});
const noop = () => {};

describe("FederationLearnings", () => {
  it("shows who wrote each learning and on which side; only our own can be taken back", () => {
    const html = renderToStaticMarkup(<FederationLearnings partnerName="Berg" canWrite pending={false} onAdd={noop} onRemove={noop}
      learnings={[learning({}), learning({ id: "l2", origin: "peer", authorName: "Paul", text: "Nach Zahlungs-ID entprellen." })]} />);
    expect(html).toContain("Lena · here");
    expect(html).toContain("Paul · Berg");
    expect(html.match(/Take back learning/g)).toHaveLength(1);
    expect(html).toContain("New learning for Berg");
  });
  it("stays readable but closed for writing while the link is paused", () => {
    const html = renderToStaticMarkup(<FederationLearnings partnerName="Berg" canWrite={false} pending={false} onAdd={noop} onRemove={noop} learnings={[]} />);
    expect(html).toContain("Nothing shared yet.");
    expect(html).not.toContain("New learning for Berg");
  });
});
