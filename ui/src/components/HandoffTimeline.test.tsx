// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HandoffTimelineView, formatSpan } from "./HandoffTimeline";
import type { HandoffTimeline } from "../lib/handoff-timeline";

const iso = (s: number) => new Date(Date.parse("2026-12-11T10:00:00Z") + s * 1000).toISOString();

const timeline: HandoffTimeline = {
  start: iso(0),
  end: iso(40),
  open: false,
  segments: [
    { kind: "working", agentId: "mia", userId: null, reason: null, from: iso(0), to: iso(10), ms: 10_000 },
    { kind: "waiting", agentId: "mia", userId: null, reason: "In review", from: iso(10), to: iso(30), ms: 20_000 },
    { kind: "working", agentId: "paul", userId: null, reason: null, from: iso(30), to: iso(40), ms: 10_000 },
  ],
  runs: [
    { runId: "r1", agentId: "mia", status: "succeeded", at: iso(0) },
    { runId: "r2", agentId: "paul", status: "failed", at: iso(30) },
  ],
  summary: {
    totalMs: 40_000,
    handoffs: 1,
    workingMsByAgent: { mia: 10_000, paul: 10_000 },
    waitingMs: 20_000,
    longestWait: { reason: "In review", ms: 20_000 },
  },
};

const agents = [
  { id: "mia", name: "Mia", appearance: null },
  { id: "paul", name: "Paul", appearance: null },
];

function mount(expanded: boolean) {
  document.body.innerHTML = renderToStaticMarkup(
    <HandoffTimelineView timeline={timeline} agents={agents} expanded={expanded} onToggle={() => {}} />,
  );
  return document.querySelector("[data-handoff-timeline]") as HTMLElement;
}

describe("HandoffTimelineView", () => {
  it("shows a bar with one part per segment and a one-line summary", () => {
    const root = mount(false);
    const parts = [...root.querySelectorAll("[data-segment-kind]")];
    expect(parts.map((p) => p.getAttribute("data-segment-kind"))).toEqual(["working", "waiting", "working"]);
    expect((parts[1] as HTMLElement).style.width).toBe("50%");
    expect(root.querySelectorAll("[data-run-marker]")).toHaveLength(2);
    expect(root.textContent).toContain("Mia 10s");
    expect(root.textContent).toContain("Paul 10s");
    expect(root.textContent).toContain("waited 20s");
    expect(root.textContent).toContain("longest: In review 20s");
    expect(root.querySelector("[data-handoff-details]")).toBeNull();
  });

  it("lists every segment with who, what and how long when expanded", () => {
    const root = mount(true);
    const rows = [...root.querySelectorAll("[data-handoff-details] li")].map((li) => li.textContent ?? "");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("Mia");
    expect(rows[0]).toContain("Working");
    expect(rows[1]).toContain("In review");
    expect(rows[1]).toContain("20s");
    expect(rows[2]).toContain("Paul");
  });
});

describe("formatSpan", () => {
  it("reads like a person would say it", () => {
    expect(formatSpan(900)).toBe("<1s");
    expect(formatSpan(9_000)).toBe("9s");
    expect(formatSpan(250_000)).toBe("4m 10s");
    expect(formatSpan(7_500_000)).toBe("2h 5m");
    expect(formatSpan(3 * 86_400_000 + 4 * 3_600_000)).toBe("3d 4h");
  });
});
