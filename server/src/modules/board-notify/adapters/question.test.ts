import { describe, expect, it } from "vitest";
import { questionOf } from "./postgres.js";

describe("questionOf", () => {
  it("reads the first question of a question card with its option labels", () => {
    expect(questionOf({
      version: 1,
      questions: [
        { id: "q1", prompt: "Which tone fits?", selectionMode: "single", options: [{ id: "a", label: "Playful" }, { id: "b", label: "Serious" }] },
        { id: "q2", prompt: "Which day?", selectionMode: "single", options: [{ id: "m", label: "Monday" }] },
      ],
    })).toEqual({ prompt: "Which tone fits?\n(+1 more questions in the task)", options: ["Playful", "Serious"] });
  });

  it("reads a confirmation request with its two answers", () => {
    expect(questionOf({ version: 1, prompt: "Publish now?", acceptLabel: "Publish" })).toEqual({ prompt: "Publish now?", options: ["Publish", "Reject"] });
    expect(questionOf(null)).toBeNull();
  });
});
