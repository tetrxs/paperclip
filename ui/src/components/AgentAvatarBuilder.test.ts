import { describe, expect, it } from "vitest";
import { orderedParts, partLabel, randomBuiltAvatar } from "./AgentAvatarBuilder";
import type { BuiltAvatarStyleInfo } from "@/api/agentAvatars";

const style: BuiltAvatarStyleInfo = {
  id: "avataaars", label: "People", creator: "Pablo Stanley", license: "Free", licenseUrl: null,
  parts: [
    { key: "clothesColor", kind: "color", values: ["262e33", "65c9ff"] },
    { key: "mouth", kind: "choice", values: ["default", "scream", "smile", "vomit"] },
    { key: "accessories", kind: "choice", values: ["none", "round", "sunglasses"] },
    { key: "clothing", kind: "choice", values: ["hoodie", "blazerAndShirt"] },
    { key: "top", kind: "choice", values: ["none", "hat", "bob"] },
  ],
};

describe("avatar builder", () => {
  it("puts hair, clothes and glasses first, each colour after its part", () => {
    expect(orderedParts(style.parts).map((p) => p.key)).toEqual(["top", "clothing", "clothesColor", "accessories", "mouth"]);
  });
  it("only rolls friendly faces and valid choices", () => {
    for (let i = 0; i < 200; i += 1) {
      const built = randomBuiltAvatar(style, "Emil");
      expect(["default", "smile"]).toContain(built.options.mouth);
      for (const part of style.parts) expect(part.values).toContain(built.options[part.key]);
      expect(built).toMatchObject({ style: "avataaars", seed: "Emil" });
    }
  });
  it("names parts as people say them", () => {
    expect(partLabel("top")).toBe("Hair and hats");
    expect(partLabel("facialHairColor")).toBe("Facial hair color");
  });
});
