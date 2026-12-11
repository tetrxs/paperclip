import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createNdjsonBuffer } from "../../src/ui/data/ndjson.js";
import { createRunParser } from "../../src/ui/model/parse.js";

describe("secret leak test", () => {
  it("never puts a secret from secrets.json into the events", () => {
    const secrets = JSON.parse(readFileSync(new URL("../fixtures/secrets.json", import.meta.url), "utf8")) as string[];
    const parser = createRunParser();
    parser.push(createNdjsonBuffer().push(readFileSync(new URL("../fixtures/secrets.ndjson", import.meta.url), "utf8")));
    const output = JSON.stringify(parser.events());
    expect(output.length).toBeGreaterThan(500);
    for (const secret of secrets) {
      expect(output, secret).not.toContain(secret);
    }
  });
});
