import { describe, expect, it } from "vitest";
import { isSensitivePath, MASK, maskCommandOutput, maskSecrets } from "../../src/ui/model/mask.js";

describe("maskSecrets", () => {
  it("uses the mask from ADR 0001", () => {
    expect(MASK).toBe("••••");
  });

  it("masks the value of secret-named variables", () => {
    expect(maskSecrets("GITHUB_TOKEN=ghp_abc123def456ghi789jkl012mno345pqr678")).toBe("GITHUB_TOKEN=••••");
    expect(maskSecrets("export API_KEY=abc123")).toBe("export API_KEY=••••");
  });

  it("keeps the prefix of known token formats", () => {
    expect(maskSecrets("token ghp_abc123def456ghi789jkl012mno345pqr678 used")).toBe("token ghp_•••• used");
    expect(maskSecrets("pat github_pat_11ABCDEFGHIJ0123456789_abcdefghij")).toBe("pat github_pat_••••");
    expect(maskSecrets("key sk-ant-api03-abcdefghijklmnop")).toBe("key sk-••••");
    expect(maskSecrets("glpat-abcdefghij123456 npm_abcdefghijklmnopqrstuvwxyz12")).toBe("glpat-•••• npm_••••");
    expect(maskSecrets("xoxb-1111-2222-abcdef AKIAABCDEFGHIJKLMNOP")).toBe("xoxb-•••• AKIA••••");
  });

  it("masks bearer and basic authorization headers", () => {
    expect(maskSecrets("curl -H 'Authorization: Bearer abc.def.ghi' https://x")).toBe("curl -H 'Authorization: Bearer ••••' https://x");
    expect(maskSecrets("Authorization: Basic dXNlcjpwYXNz")).toBe("Authorization: Basic ••••");
    expect(maskSecrets('-H "Cookie: session=abc; other=def" x')).toBe('-H "Cookie: ••••" x');
    expect(maskSecrets("Set-Cookie: sid=abc; Path=/")).toBe("Set-Cookie: ••••");
  });

  it("masks passwords in URLs", () => {
    expect(maskSecrets("https://user:hunter2@example.com/repo.git")).toBe("https://user:••••@example.com/repo.git");
  });

  it("masks whole PEM private key blocks", () => {
    expect(maskSecrets("-----BEGIN PRIVATE KEY-----\nMIIEvQIBADAN\nABC\n-----END PRIVATE KEY-----")).toBe(
      "-----BEGIN PRIVATE KEY-----••••-----END PRIVATE KEY-----",
    );
    expect(maskSecrets("-----BEGIN RSA PRIVATE KEY-----\nx\n-----END RSA PRIVATE KEY-----")).toBe(
      "-----BEGIN RSA PRIVATE KEY-----••••-----END RSA PRIVATE KEY-----",
    );
  });

  it("masks JSON, YAML, flags and code assignments with secret names", () => {
    expect(maskSecrets('"password": "x1"')).toBe('"password": "••••"');
    expect(maskSecrets("api_key: abc-123")).toBe("api_key: ••••");
    expect(maskSecrets("cli --token abc123 --verbose")).toBe("cli --token •••• --verbose");
    expect(maskSecrets("cli --password=abc123")).toBe("cli --password=••••");
    expect(maskSecrets('const secret = "abc123";')).toBe('const secret = "••••";');
  });

  it("masks JWTs", () => {
    expect(maskSecrets("jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl end")).toBe("jwt •••• end");
  });

  it("leaves normal output alone", () => {
    const text = [
      " ✓ tests/greeting.spec.ts (3 tests) 4ms",
      "      Tests  24 passed | 1 skipped (25)",
      "author: Webscale Media",
      "See https://github.com/tetrxs/paperclip-live/pull/3",
      "task-list desk-lamp skip_tests=false",
    ].join("\n");
    expect(maskSecrets(text)).toBe(text);
  });
});

describe("maskCommandOutput", () => {
  it("masks every value in env-like dumps", () => {
    expect(maskCommandOutput("env", "HOME=/home/agent\nMY_SETTING=abc")).toBe("HOME=••••\nMY_SETTING=••••");
    expect(maskCommandOutput("printenv", "A=1")).toBe("A=••••");
    expect(maskCommandOutput("export -p", 'declare -x A="1"')).toBe('declare -x A=••••');
  });

  it("only applies the normal rules to other commands", () => {
    expect(maskCommandOutput("ls", "MY_SETTING=abc")).toBe("MY_SETTING=abc");
    expect(maskCommandOutput("echo", "TOKEN=abc")).toBe("TOKEN=••••");
  });
});

describe("isSensitivePath", () => {
  it("flags files that usually hold secrets", () => {
    for (const path of [".env", "apps/web/.env.local", "id_rsa", "certs/a.pem", ".npmrc", "/workspace/demo/.env", "keys/server.key", "~/.ssh/id_ed25519"]) {
      expect(isSensitivePath(path), path).toBe(true);
    }
  });

  it("does not flag templates and source files", () => {
    for (const path of [".env.example", "src/env.ts", ".env.sample", "docs/pem-format.md", "src/keyboard.ts"]) {
      expect(isSensitivePath(path), path).toBe(false);
    }
  });
});
