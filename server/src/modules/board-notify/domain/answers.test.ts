import { describe, expect, it } from "vitest";
import { actionButtons, buttonsForQuestion, decodeActionButton, decodeAnswerButton, encodeAnswerButton } from "./answers.js";

describe("buttonsForQuestion", () => {
  it("gives a single-choice question one button per option, up to five", () => {
    expect(buttonsForQuestion({
      kind: "ask_user_questions",
      payload: { version: 1, questions: [{ id: "q1", prompt: "Tone?", selectionMode: "single", options: [{ id: "a", label: "Playful" }, { id: "b", label: "Serious" }] }] },
    })).toEqual([{ label: "Playful", questionId: "q1", optionId: "a" }, { label: "Serious", questionId: "q1", optionId: "b" }]);
  });

  it("leaves confirmations to the task, where approvals behind them are checked", () => {
    expect(buttonsForQuestion({ kind: "request_confirmation", payload: { version: 1, prompt: "Publish?", acceptLabel: "Publish" } })).toEqual([]);
  });

  it("leaves questions that need more than one click to the task", () => {
    const option = (id: string) => ({ id, label: id });
    expect(buttonsForQuestion({ kind: "ask_user_questions", payload: { questions: [
      { id: "q1", prompt: "A?", selectionMode: "single", options: [option("a")] },
      { id: "q2", prompt: "B?", selectionMode: "single", options: [option("b")] },
    ] } })).toEqual([]);
    expect(buttonsForQuestion({ kind: "ask_user_questions", payload: { questions: [
      { id: "q1", prompt: "A?", selectionMode: "multi", options: [option("a"), option("b")] },
    ] } })).toEqual([]);
    expect(buttonsForQuestion({ kind: "ask_user_questions", payload: { questions: [
      { id: "q1", prompt: "A?", selectionMode: "single", options: ["a", "b", "c", "d", "e", "f"].map(option) },
    ] } })).toEqual([]);
  });
});

describe("answer buttons", () => {
  it("round-trips the interaction and the button position", () => {
    const id = encodeAnswerButton("8f9c1f9e-2d6a-4b7e-9a51-1f0e0c9d4a11", 1);
    expect(id.length).toBeLessThanOrEqual(100);
    expect(decodeAnswerButton(id)).toEqual({ interactionId: "8f9c1f9e-2d6a-4b7e-9a51-1f0e0c9d4a11", index: 1 });
  });

  it("ignores every other button", () => {
    expect(decodeAnswerButton("pcf:abc")).toBeNull();
    expect(decodeAnswerButton("pcbn:not-a-uuid:1")).toBeNull();
    expect(decodeAnswerButton("pcbn:8f9c1f9e-2d6a-4b7e-9a51-1f0e0c9d4a11:x")).toBeNull();
  });
});

describe("action buttons", () => {
  const ISSUE = "3b8f6a2e-6c1d-4e2a-9f7b-2a1c0d9e8f71";
  it("gives a needed action a done and a cannot button that name the task", () => {
    expect(actionButtons(ISSUE)).toEqual([
      { customId: `pcbn:act:${ISSUE}:0`, label: "Done" },
      { customId: `pcbn:act:${ISSUE}:1`, label: "Can't do it" },
    ]);
    expect(decodeActionButton(`pcbn:act:${ISSUE}:0`)).toEqual({ issueId: ISSUE, choice: "done" });
    expect(decodeActionButton(`pcbn:act:${ISSUE}:1`)).toEqual({ issueId: ISSUE, choice: "cannot" });
  });

  it("keeps action buttons and question buttons apart", () => {
    expect(decodeActionButton(`pcbn:${ISSUE}:1`)).toBeNull();
    expect(decodeActionButton("pcbn:act:not-a-uuid:0")).toBeNull();
    expect(decodeActionButton(`pcbn:act:${ISSUE}:2`)).toBeNull();
    expect(decodeAnswerButton(`pcbn:act:${ISSUE}:0`)).toBeNull();
  });
});
