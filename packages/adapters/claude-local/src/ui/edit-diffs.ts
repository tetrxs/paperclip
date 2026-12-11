import type { TranscriptEntry } from "@paperclipai/adapter-utils";

/** Lines kept per file; the rest is reported as a truncation. */
export const MAX_DIFF_LINES_PER_FILE = 400;

/** Files whose content is never shown in a diff (only path and counts). */
const SENSITIVE_PATH =
  /(^|\/)(\.env(\..*)?|\.npmrc|\.netrc|\.pgpass|id_(rsa|dsa|ecdsa|ed25519)|credentials(\.json)?|secrets?\.(json|ya?ml|toml))$|\.(pem|key|p12|pfx)$/i;

type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function toHunks(value: unknown): Hunk[] {
  if (!Array.isArray(value)) return [];
  const hunks: Hunk[] = [];
  for (const raw of value) {
    const hunk = asRecord(raw);
    if (!hunk || !Array.isArray(hunk.lines)) continue;
    hunks.push({
      oldStart: asCount(hunk.oldStart),
      oldLines: asCount(hunk.oldLines),
      newStart: asCount(hunk.newStart),
      newLines: asCount(hunk.newLines),
      lines: hunk.lines.filter((line): line is string => typeof line === "string"),
    });
  }
  return hunks;
}

function createdFileHunk(content: string): Hunk[] {
  const lines = content.replace(/\n$/, "").split("\n");
  if (content === "") return [];
  return [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: lines.length, lines: lines.map((line) => `+${line}`) }];
}

function fileEntries(path: string, hunks: Hunk[], toolUseId: string, ts: string): TranscriptEntry[] {
  let additions = 0;
  let deletions = 0;
  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      if (line.startsWith("+")) additions += 1;
      else if (line.startsWith("-")) deletions += 1;
    }
  }
  const entries: TranscriptEntry[] = [
    { kind: "diff", ts, changeType: "file_header", text: path, toolUseId, additions, deletions },
  ];
  if (SENSITIVE_PATH.test(path)) return entries;
  let budget = MAX_DIFF_LINES_PER_FILE;
  for (const hunk of hunks) {
    if (budget <= 0) break;
    entries.push({
      kind: "diff",
      ts,
      changeType: "hunk",
      text: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
      toolUseId,
    });
    for (const line of hunk.lines) {
      if (budget <= 0) break;
      budget -= 1;
      const marker = line[0];
      const changeType = marker === "+" ? "add" : marker === "-" ? "remove" : "context";
      entries.push({ kind: "diff", ts, changeType, text: line.slice(1), toolUseId });
    }
  }
  const total = hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
  if (total > MAX_DIFF_LINES_PER_FILE) {
    entries.push({ kind: "diff", ts, changeType: "truncation", text: "", toolUseId });
  }
  return entries;
}

/**
 * Turns the `tool_use_result` Claude Code attaches to a tool result into diff
 * transcript entries addressed to that tool call:
 * - Edit, MultiEdit and Write report `filePath` and `structuredPatch`
 *   (a new file from Write reports `type: "create"` and its `content`);
 * - Bash reports files it changed in `bashEditDiff.files[]`.
 */
export function claudeEditDiffEntries(toolUseResult: unknown, toolUseId: string, ts: string): TranscriptEntry[] {
  const result = asRecord(toolUseResult);
  if (!result || !toolUseId) return [];

  const bashDiff = asRecord(result.bashEditDiff);
  if (bashDiff && Array.isArray(bashDiff.files)) {
    const entries: TranscriptEntry[] = [];
    for (const raw of bashDiff.files) {
      const file = asRecord(raw);
      if (!file || typeof file.filePath !== "string") continue;
      entries.push(...fileEntries(file.filePath, toHunks(file.hunks), toolUseId, ts));
    }
    return entries;
  }

  if (typeof result.filePath !== "string") return [];
  let hunks = toHunks(result.structuredPatch);
  if (hunks.length === 0 && result.type === "create" && typeof result.content === "string") {
    hunks = createdFileHunk(result.content);
  }
  if (hunks.length === 0) return [];
  return fileEntries(result.filePath, hunks, toolUseId, ts);
}
