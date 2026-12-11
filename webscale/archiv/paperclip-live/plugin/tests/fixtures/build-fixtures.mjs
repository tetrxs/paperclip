// Generates the run log fixtures in tests/fixtures/.
// The format copies real Paperclip 2026.1207.0 run logs (claude_local adapter,
// Claude Code stream-json). All values are invented. See tests/fixtures/README.md.
// Run: node tests/fixtures/build-fixtures.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const session = "00000000-0000-4000-8000-00000000c1a0";
const attemptId = "00000000-0000-4000-8000-0000000a7001";

function recorder(startIso) {
  let seq = 0;
  let clock = Date.parse(startIso);
  const lines = [];
  const record = (stream, chunk) => {
    seq += 1;
    clock += 1500;
    lines.push(JSON.stringify({ ts: new Date(clock).toISOString(), attemptId, stream, chunk, seq }));
  };
  const out = (event) => record("stdout", `${JSON.stringify(event)}\n`);
  let messageSeq = 0;
  const assistant = (block) => {
    messageSeq += 1;
    out({
      type: "assistant",
      message: { id: `msg_${String(messageSeq).padStart(4, "0")}`, type: "message", role: "assistant", model: "claude-test", content: [block] },
      session_id: session,
    });
  };
  const toolUse = (id, name, input) => assistant({ type: "tool_use", id, name, input });
  const toolResult = (id, content, isError, toolUseResult) =>
    out({
      type: "user",
      message: { role: "user", content: [{ tool_use_id: id, type: "tool_result", content, is_error: isError }] },
      tool_use_result: toolUseResult,
      session_id: session,
    });
  const bashResult = (id, { stdout = "", stderr = "", exitCode = 0, extra = {} }) => {
    const isError = exitCode !== 0 && !extra.returnCodeInterpretation;
    const text = isError ? `Exit code ${exitCode}\n${[stdout, stderr].filter(Boolean).join("\n")}` : [stdout, stderr].filter(Boolean).join("\n");
    toolResult(id, text, isError, { stdout, stderr, interrupted: false, isImage: false, noOutputExpected: false, ...extra });
  };
  const init = () =>
    out({ type: "system", subtype: "init", cwd: "/workspace/demo", session_id: session, model: "claude-test", tools: ["Bash", "Edit", "Write", "Read"], permissionMode: "bypassPermissions" });
  const result = () =>
    out({ type: "result", subtype: "success", is_error: false, duration_ms: 42000, num_turns: 6, result: "Done.", session_id: session, total_cost_usd: 0.12 });
  return { record, out, assistant, toolUse, toolResult, bashResult, init, result, lines };
}

function write(name, lines) {
  writeFileSync(join(here, name), `${lines.join("\n")}\n`);
}

// 1. Edit, Write, Bash edits with bashEditDiff, thinking and text.
{
  const r = recorder("2026-12-10T13:00:00.000Z");
  r.init();
  r.assistant({ type: "thinking", thinking: "internal reasoning that must never be shown", signature: "sig" });
  r.assistant({ type: "text", text: "Ich passe zuerst die Begrüßung an und lege dann den Test an." });
  r.toolUse("toolu_edit_1", "Edit", {
    replace_all: false,
    file_path: "/workspace/demo/src/greeting.ts",
    old_string: 'return "Hallo";',
    new_string: 'return `Hallo ${name}`;',
  });
  r.toolResult("toolu_edit_1", "The file /workspace/demo/src/greeting.ts has been updated successfully.", false, {
    filePath: "/workspace/demo/src/greeting.ts",
    oldString: 'return "Hallo";',
    newString: 'return `Hallo ${name}`;',
    originalFile: 'export function greet(name: string): string {\n  return "Hallo";\n}\n',
    structuredPatch: [
      {
        oldStart: 1,
        oldLines: 3,
        newStart: 1,
        newLines: 3,
        lines: [" export function greet(name: string): string {", '-  return "Hallo";', "+  return `Hallo ${name}`;", " }"],
      },
    ],
    userModified: false,
    replaceAll: false,
  });
  r.toolUse("toolu_write_1", "Write", {
    file_path: "/workspace/demo/tests/greeting.spec.ts",
    content: 'import { greet } from "../src/greeting";\n\ntest("greets by name", () => {\n  expect(greet("Ada")).toBe("Hallo Ada");\n});\n',
  });
  r.toolResult("toolu_write_1", "File created successfully at: /workspace/demo/tests/greeting.spec.ts", false, {
    type: "create",
    filePath: "/workspace/demo/tests/greeting.spec.ts",
    content: 'import { greet } from "../src/greeting";\n\ntest("greets by name", () => {\n  expect(greet("Ada")).toBe("Hallo Ada");\n});\n',
    structuredPatch: [],
    originalFile: null,
    userModified: false,
  });
  r.toolUse("toolu_bash_1", "Bash", {
    command: "sed -i 's/version: 1/version: 2/' config/app.yaml && cat >> docs/notes.md <<'EOF'\nNeue Notiz\nEOF",
    description: "Bump config version and add a note",
  });
  r.bashResult("toolu_bash_1", {
    extra: {
      bashEditDiff: {
        files: [
          {
            filePath: "/workspace/demo/config/app.yaml",
            hunks: [{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: [" name: demo", "-version: 1", "+version: 2"] }],
          },
          {
            filePath: "/workspace/demo/docs/notes.md",
            created: true,
            hunks: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, lines: ["+Neue Notiz"] }],
          },
        ],
        moreFiles: 0,
        changedFiles: ["/workspace/demo/config/app.yaml"],
        createdFiles: ["/workspace/demo/docs/notes.md"],
        screened: false,
      },
    },
  });
  r.toolUse("toolu_read_1", "Read", { file_path: "/workspace/demo/README.md" });
  r.toolResult("toolu_read_1", "# Demo", false, { type: "text", file: { filePath: "/workspace/demo/README.md", content: "# Demo" } });
  r.out({ type: "rate_limit_event", rate_limit_info: { status: "allowed" }, session_id: session });
  r.assistant({ type: "text", text: "Fertig: Begrüßung, Test und Konfiguration sind angepasst." });
  r.result();
  write("claude-edit-write.ndjson", r.lines);
}

// 2. Commands with tests, a failing command and a grep without matches.
{
  const r = recorder("2026-12-10T14:00:00.000Z");
  r.init();
  r.assistant({ type: "text", text: "Ich führe die Tests aus." });
  r.toolUse("toolu_bash_t1", "Bash", { command: "pnpm vitest run", description: "Run unit tests" });
  r.bashResult("toolu_bash_t1", {
    stdout: [
      " RUN  v3.2.4 /workspace/demo",
      "",
      " ✓ tests/greeting.spec.ts (3 tests) 4ms",
      " ✓ tests/config.spec.ts (21 tests) 12ms",
      "",
      " Test Files  2 passed (2)",
      "      Tests  24 passed | 1 skipped (25)",
      "   Start at  14:00:03",
      "   Duration  612ms",
    ].join("\n"),
  });
  r.toolUse("toolu_bash_t2", "Bash", { command: "npx playwright test e2e/live.spec.ts", description: "Run browser test" });
  r.bashResult("toolu_bash_t2", {
    exitCode: 1,
    stdout: [
      "Running 4 tests using 2 workers",
      "",
      "  ✘  1 [chromium] › e2e/live.spec.ts:12:3 › shows the run header (1.2s)",
      "",
      "  1) [chromium] › e2e/live.spec.ts:12:3 › shows the run header",
      "    Error: expect(locator).toBeVisible() failed",
      "",
      "  1 failed",
      "    [chromium] › e2e/live.spec.ts:12:3 › shows the run header",
      "  3 passed (4.1s)",
    ].join("\n"),
    extra: { hiddenRunFailure: "tests" },
  });
  r.toolUse("toolu_bash_t3", "Bash", { command: "grep -rn TODO src", description: "Look for TODOs" });
  r.bashResult("toolu_bash_t3", { exitCode: 1, extra: { returnCodeInterpretation: "No matches found" } });
  r.toolUse("toolu_bash_t4", "Bash", { command: "pnpm lint", description: "Lint" });
  r.bashResult("toolu_bash_t4", { exitCode: 2, stderr: "src/a.ts:3:1  error  Unexpected var" });
  r.result();
  write("claude-bash-tests.ndjson", r.lines);
}

// 3. A run that is still running: tool_use without tool_result, cut last line.
{
  const r = recorder("2026-12-10T15:00:00.000Z");
  r.init();
  r.assistant({ type: "text", text: "Ich baue das Projekt." });
  r.toolUse("toolu_bash_r1", "Bash", { command: "pnpm build", description: "Build" });
  r.bashResult("toolu_bash_r1", { stdout: "built in 2.1s" });
  r.toolUse("toolu_bash_r2", "Bash", { command: "pnpm test", description: "Run tests" });
  const lines = [...r.lines];
  const cut = JSON.stringify({ ts: "2026-12-10T15:00:30.000Z", attemptId, stream: "stdout", chunk: '{"type":"assistant","mes', seq: 99 });
  write("claude-running.ndjson", lines);
  writeFileSync(join(here, "claude-running.ndjson"), `${lines.join("\n")}\n${cut.slice(0, 60)}`);
}

// 4. Secrets in every place, one per rule of ADR 0001.
{
  const s = {
    ghp: "ghp_FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE1234",
    pat: "github_pat_11FAKEFAKE0123456789_abcdefghijklmnopqrstuvwxyzFAKE",
    glpat: "glpat" + "-FAKEfakeFAKEfake1234",
    npm: "npm_FAKEfakeFAKEfakeFAKEfake1234567890",
    sk: "sk-ant-api03-FAKEfakeFAKEfakeFAKEfake",
    slack: "xoxb-1111-2222-FAKEfakeFAKE",
    aws: "AKIAFAKEFAKEFAKE1234",
    jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.ZmFrZXNpZ25hdHVyZTEyMw",
    password: "hunter2-fake",
    apiKey: "apikey-fake-0987",
    bearer: "bearerFAKEtoken.part.two",
    urlPass: "urlpass-fake-55",
    cookie: "sessioncookieFAKE77",
    pem: "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCFAKEFAKEFAKE",
    envValue: "envsecret-fake-31",
  };
  const r = recorder("2026-12-10T16:00:00.000Z");
  r.init();
  r.toolUse("toolu_sec_1", "Bash", {
    command: `curl -H "Authorization: Bearer ${s.bearer}" -H "Cookie: session=${s.cookie}" https://deploy:${s.urlPass}@example.com/api && GITHUB_TOKEN=${s.ghp} gh pr list --token=${s.pat}`,
    description: "call api",
  });
  r.bashResult("toolu_sec_1", {
    stdout: `token used: ${s.glpat}\nnpm token ${s.npm}\nANTHROPIC key ${s.sk}\nslack ${s.slack}\naws ${s.aws}\njwt ${s.jwt}\n"password": "${s.password}"\napi_key: ${s.apiKey}`,
  });
  r.toolUse("toolu_sec_2", "Bash", { command: "env", description: "show env" });
  r.bashResult("toolu_sec_2", { stdout: `HOME=/home/agent\nMY_SETTING=${s.envValue}\nPATH=/usr/bin` });
  r.toolUse("toolu_sec_3", "Write", { file_path: "/workspace/demo/.env", content: `DATABASE_PASSWORD=${s.password}\nSTRIPE=${s.sk}\n` });
  r.toolResult("toolu_sec_3", "File created successfully at: /workspace/demo/.env", false, {
    type: "create",
    filePath: "/workspace/demo/.env",
    content: `DATABASE_PASSWORD=${s.password}\nSTRIPE=${s.sk}\n`,
    structuredPatch: [],
    originalFile: null,
    userModified: false,
  });
  r.toolUse("toolu_sec_4", "Write", {
    file_path: "/workspace/demo/scripts/deploy.sh",
    content: `#!/bin/sh\nexport API_TOKEN=${s.ghp}\n-----BEGIN PRIVATE KEY-----\n${s.pem}\n-----END PRIVATE KEY-----\n`,
  });
  r.toolResult("toolu_sec_4", "File created successfully at: /workspace/demo/scripts/deploy.sh", false, {
    type: "create",
    filePath: "/workspace/demo/scripts/deploy.sh",
    content: `#!/bin/sh\nexport API_TOKEN=${s.ghp}\n-----BEGIN PRIVATE KEY-----\n${s.pem}\n-----END PRIVATE KEY-----\n`,
    structuredPatch: [],
    originalFile: null,
    userModified: false,
  });
  r.toolUse("toolu_sec_5", "Edit", {
    replace_all: false,
    file_path: "/workspace/demo/src/config.ts",
    old_string: "const key = process.env.KEY;",
    new_string: `const secret = "${s.apiKey}";`,
  });
  r.toolResult("toolu_sec_5", "updated", false, {
    filePath: "/workspace/demo/src/config.ts",
    structuredPatch: [
      { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-const key = process.env.KEY;", `+const secret = "${s.apiKey}";`] },
    ],
    userModified: false,
    replaceAll: false,
  });
  r.toolUse("toolu_sec_6", "Bash", { command: "printf x > .npmrc", description: "write npmrc" });
  r.bashResult("toolu_sec_6", {
    extra: {
      bashEditDiff: {
        files: [{ filePath: "/workspace/demo/.npmrc", created: true, hunks: [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, lines: [`+//registry.npmjs.org/:_authToken=${s.npm}`] }] }],
        moreFiles: 0,
        changedFiles: [],
        createdFiles: ["/workspace/demo/.npmrc"],
        screened: false,
      },
    },
  });
  r.assistant({ type: "text", text: `Ich habe den Schlüssel ${s.ghp} gesetzt.` });
  r.result();
  write("secrets.ndjson", r.lines);
  writeFileSync(join(here, "secrets.json"), `${JSON.stringify(Object.values(s), null, 2)}\n`);
}

// 5. A run from another adapter: plain text lines, no Claude stream-json.
{
  const r = recorder("2026-12-10T17:00:00.000Z");
  r.record("stdout", "codex> thinking...\n");
  r.record("stdout", "codex> running tests\n");
  r.record("stderr", "warning: something\n");
  write("other-adapter.ndjson", r.lines);
}
