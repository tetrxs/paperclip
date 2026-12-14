import { describe, expect, it } from "vitest";
import type { SentRecord } from "./ports.js";
import { createHandleAnswers, type AnswerPorts, type OpenQuestion } from "./answers.js";

const INTERACTION = "8f9c1f9e-2d6a-4b7e-9a51-1f0e0c9d4a11";
const sentQuestion: SentRecord = {
  companyId: "c1", endpointId: "e1", recipientUserId: "u1", providerChannelId: "dm-9", providerMessageId: "msg-q",
  kind: "question_open", issueId: "i1", interactionId: INTERACTION, optionIds: ["a", "b"],
};
const sentDone: SentRecord = { ...sentQuestion, providerMessageId: "msg-d", kind: "issue_done", interactionId: null, optionIds: [] };
const ISSUE = "3b8f6a2e-6c1d-4e2a-9f7b-2a1c0d9e8f71";
const sentAction: SentRecord = { ...sentQuestion, providerMessageId: "msg-a", kind: "action_needed", issueId: ISSUE, interactionId: null, optionIds: [] };
const openQuestion: OpenQuestion = {
  id: INTERACTION, issueId: "i1", status: "pending", kind: "ask_user_questions",
  payload: { questions: [{ id: "tone", prompt: "Tone?", selectionMode: "single", options: [{ id: "a", label: "Playful" }, { id: "b", label: "Serious" }] }] },
};

function setup(overrides: Partial<AnswerPorts> = {}) {
  const comments: { issueId: string; body: string; userId: string }[] = [];
  const answers: { interactionId: string; questionId: string; optionId: string; userId: string }[] = [];
  const told: { externalUserId: string; text: string }[] = [];
  const ports: AnswerPorts = {
    findSent: async (_endpointId, messageId) => [sentQuestion, sentDone, sentAction].find((r) => r.providerMessageId === messageId) ?? null,
    readQuestion: async () => openQuestion,
    mayAnswer: () => true,
    answer: async (_record, question, choice, userId) => { answers.push({ interactionId: question.id, ...choice, userId }); },
    addReply: async (record, body, userId) => { comments.push({ issueId: record.issueId!, body, userId }); return { identifier: "LAB-1" }; },
    tell: async (_endpointId, externalUserId, text) => { told.push({ externalUserId, text }); },
    log: () => {},
    ...overrides,
  };
  return { answers: createHandleAnswers(ports), comments, told, given: answers };
}

describe("answers from a person's DMs", () => {
  it("puts a reply to a notice into the task as the person's comment", async () => {
    const { answers, comments, told } = setup();
    const handled = await answers.reply({ endpointId: "e1", externalUserId: "d-1", userId: "u1", messageId: "m-1", replyToMessageId: "msg-d", text: " Please add a picture. " });
    expect(handled).toBe(true);
    expect(comments).toEqual([{ issueId: "i1", body: "Please add a picture.", userId: "u1" }]);
    expect(told).toEqual([{ externalUserId: "d-1", text: "Added to LAB-1." }]);
  });

  it("adds the same reply only once", async () => {
    const { answers, comments } = setup();
    const reply = { endpointId: "e1", externalUserId: "d-1", userId: "u1", messageId: "m-1", replyToMessageId: "msg-d", text: "Again" };
    await answers.reply(reply);
    expect(await answers.reply(reply)).toBe(true);
    expect(comments).toHaveLength(1);
  });

  it("leaves other messages to the chat as before", async () => {
    const { answers, comments } = setup();
    expect(await answers.reply({ endpointId: "e1", externalUserId: "d-1", userId: "u1", messageId: "m-2", replyToMessageId: null, text: "Hi" })).toBe(false);
    expect(await answers.reply({ endpointId: "e1", externalUserId: "d-1", userId: "u1", messageId: "m-3", replyToMessageId: "unknown", text: "Hi" })).toBe(false);
    expect(await answers.reply({ endpointId: "e1", externalUserId: "d-2", userId: "u2", messageId: "m-4", replyToMessageId: "msg-d", text: "Hi" })).toBe(false);
    expect(await answers.reply({ endpointId: "e1", externalUserId: "d-1", userId: null, messageId: "m-5", replyToMessageId: "msg-d", text: "Hi" })).toBe(false);
    expect(comments).toEqual([]);
  });

  it("answers the question with the clicked option", async () => {
    const { answers, given, told } = setup();
    const handled = await answers.button({ endpointId: "e1", externalUserId: "d-1", userId: "u1", actionId: `pcbn:${INTERACTION}:1`, messageId: "msg-q" });
    expect(handled).toBe(true);
    expect(given).toEqual([{ interactionId: INTERACTION, questionId: "tone", optionId: "b", userId: "u1" }]);
    expect(told).toEqual([{ externalUserId: "d-1", text: "Answered: Serious" }]);
  });

  it("refuses a click from someone else, on another message, or on an answered question", async () => {
    const click = { endpointId: "e1", externalUserId: "d-1", userId: "u1", actionId: `pcbn:${INTERACTION}:0`, messageId: "msg-q" };
    const stranger = setup();
    expect(await stranger.answers.button({ ...click, userId: "u2" })).toBe(true);
    expect(stranger.given).toEqual([]);
    expect(stranger.told[0]?.text).toBe("This question was sent to someone else.");

    const elsewhere = setup();
    expect(await elsewhere.answers.button({ ...click, messageId: "msg-d" })).toBe(true);
    expect(elsewhere.given).toEqual([]);

    const answered = setup({ readQuestion: async () => ({ ...openQuestion, status: "answered" }) });
    await answered.answers.button(click);
    expect(answered.given).toEqual([]);
    expect(answered.told[0]?.text).toBe("This question is already answered.");

    const changed = setup({ readQuestion: async () => ({ ...openQuestion, payload: { questions: [] } }) });
    await changed.answers.button(click);
    expect(changed.given).toEqual([]);

    const failing = setup({ answer: async () => { throw new Error("answered meanwhile"); } });
    expect(await failing.answers.button(click)).toBe(true);
    expect(failing.told[0]?.text).toBe("That did not work. Please answer in the task.");

    const policy = setup({ mayAnswer: () => false });
    await policy.answers.button(click);
    expect(policy.given).toEqual([]);
  });

  it("ignores buttons that are not its own", async () => {
    const { answers } = setup();
    expect(await answers.button({ endpointId: "e1", externalUserId: "d-1", userId: "u1", actionId: "pcf:other", messageId: "msg-q" })).toBe(false);
  });
});

describe("action buttons from a person's DMs", () => {
  const click = (actionId: string, overrides: Record<string, string> = {}) =>
    ({ endpointId: "e1", externalUserId: "d-1", userId: "u1", actionId, messageId: "msg-a", ...overrides });

  it("puts the person's done or cannot into the task as their comment", async () => {
    const { answers, comments, told } = setup();
    expect(await answers.button(click(`pcbn:act:${ISSUE}:0`))).toBe(true);
    expect(await answers.button(click(`pcbn:act:${ISSUE}:1`, { messageId: "msg-a" }))).toBe(true);
    expect(comments).toEqual([
      { issueId: ISSUE, body: "Done: I did what was asked.", userId: "u1" },
      { issueId: ISSUE, body: "I can't do this. Please find another way.", userId: "u1" },
    ]);
    expect(told.map((t) => t.text)).toEqual(["Added to LAB-1.", "Added to LAB-1."]);
  });

  it("refuses a click from someone else or on another message", async () => {
    const { answers, comments, told } = setup();
    expect(await answers.button(click(`pcbn:act:${ISSUE}:0`, { userId: "u2" }))).toBe(true);
    expect(await answers.button(click(`pcbn:act:${ISSUE}:0`, { messageId: "msg-d" }))).toBe(true);
    expect(comments).toEqual([]);
    expect(told.map((t) => t.text)).toEqual(["This was sent to someone else.", "This button no longer works. Please answer in the task."]);
  });
});
