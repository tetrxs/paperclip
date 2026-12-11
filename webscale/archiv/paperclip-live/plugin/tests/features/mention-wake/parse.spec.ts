import { describe, expect, it } from "vitest";
import { findMentionedAgentIds, stripCode } from "../../../src/features/mention-wake/parse.js";

const sven = { id: "11111111-1111-4111-8111-111111111111", name: "Sven" };
const paula = { id: "22222222-2222-4222-8222-222222222222", name: "Paula" };
const paulaMarie = { id: "33333333-3333-4333-8333-333333333333", name: "Paula Marie" };
const emil = { id: "44444444-4444-4444-8444-444444444444", name: "Emil" };
const agents = [sven, paula, emil];

describe("findMentionedAgentIds", () => {
  it("finds the Paperclip mention format, also with a query and in upper case", () => {
    expect(findMentionedAgentIds(`Bitte [@Sven](agent://${sven.id}) prüfen`, agents)).toEqual([sven.id]);
    expect(findMentionedAgentIds(`[@Sven](agent://${sven.id.toUpperCase()}?icon=crown)`, agents)).toEqual([sven.id]);
  });

  it("finds plain @Name in any case, followed by punctuation", () => {
    expect(findMentionedAgentIds("Weiter: @Sven, danach @paula.", agents)).toEqual([sven.id, paula.id]);
    expect(findMentionedAgentIds("(@Emil)", agents)).toEqual([emil.id]);
    expect(findMentionedAgentIds("@Sven", agents)).toEqual([sven.id]);
  });

  it("ignores e-mail addresses, paths and longer words", () => {
    expect(findMentionedAgentIds("Mail an team@Sven.de", agents)).toEqual([]);
    expect(findMentionedAgentIds("foo@Sven", agents)).toEqual([]);
    expect(findMentionedAgentIds("@Svenja ist nicht Sven", agents)).toEqual([]);
    expect(findMentionedAgentIds("@Sven-Bot", agents)).toEqual([]);
    expect(findMentionedAgentIds("/users/@Sven", agents)).toEqual([]);
  });

  it("ignores mentions in inline code and code blocks", () => {
    expect(findMentionedAgentIds("`@Sven` und\n```\n@Paula\n```", agents)).toEqual([]);
    expect(stripCode("a `x` b")).not.toContain("x");
  });

  it("ignores unknown agent ids in the Paperclip format", () => {
    expect(findMentionedAgentIds("[@X](agent://99999999-9999-4999-8999-999999999999)", agents)).toEqual([]);
  });

  it("does not guess duplicate names in plain text, but accepts the Paperclip format", () => {
    const twins = [sven, { ...sven, id: "55555555-5555-4555-8555-555555555555" }];
    expect(findMentionedAgentIds("@Sven", twins)).toEqual([]);
    expect(findMentionedAgentIds(`[@Sven](agent://${twins[1].id})`, twins)).toEqual([twins[1].id]);
  });

  it("prefers the longer name and does not add the shorter one", () => {
    expect(findMentionedAgentIds("@Paula Marie bitte", [paula, paulaMarie])).toEqual([paulaMarie.id]);
    expect(findMentionedAgentIds("@Paula bitte", [paula, paulaMarie])).toEqual([paula.id]);
  });

  it("returns each agent once", () => {
    expect(findMentionedAgentIds(`@Sven @Sven [@Sven](agent://${sven.id})`, agents)).toEqual([sven.id]);
  });

  it("handles empty input", () => {
    expect(findMentionedAgentIds(null, agents)).toEqual([]);
    expect(findMentionedAgentIds("@Sven", [])).toEqual([]);
  });
});
