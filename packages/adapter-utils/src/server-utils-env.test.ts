import { describe, expect, it } from "vitest";
import { sanitizeInheritedPaperclipEnv } from "./server-utils.js";

describe("sanitizeInheritedPaperclipEnv", () => {
  it("drops the host-only Paperclip CLI command pointer", () => {
    expect(sanitizeInheritedPaperclipEnv({
      PAPERCLIPAI_CMD: "node /missing/paperclipai/dist/index.js",
      PAPERCLIP_RUNTIME_API_URL: "http://127.0.0.1:3100",
      PATH: "/usr/bin",
    })).toEqual({
      PAPERCLIP_RUNTIME_API_URL: "http://127.0.0.1:3100",
      PATH: "/usr/bin",
    });
  });

  it("does not hand the server's NODE_ENV to agent processes", () => {
    // A server running with NODE_ENV=production made test runners in agent
    // workspaces load production React, and every act(...) test failed.
    expect(sanitizeInheritedPaperclipEnv({ NODE_ENV: "production", PATH: "/usr/bin" })).toEqual({ PATH: "/usr/bin" });
  });
});
