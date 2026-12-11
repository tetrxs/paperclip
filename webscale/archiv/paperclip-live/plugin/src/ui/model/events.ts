// Cards of the Live tab. All text in these types is already masked.

export interface DiffHunk {
  oldStart: number;
  newStart: number;
  lines: string[];
}

export interface TestSummary {
  passed: number;
  failed: number;
  skipped: number;
  tool: "vitest" | "playwright" | "jest" | "pytest" | "go";
}

export type CardStatus = "running" | "done" | "error";

interface EventBase {
  id: string;
  ts: string;
}

export interface TextEvent extends EventBase {
  kind: "text";
  text: string;
}

export interface FileEvent extends EventBase {
  kind: "file";
  tool: "Edit" | "Write" | "MultiEdit" | "Bash";
  action: "edit" | "create" | "delete";
  path: string;
  hidden: boolean;
  hunks: DiffHunk[];
  status: CardStatus;
  linesAdded: number;
  linesRemoved: number;
  charsAdded: number;
  charsRemoved: number;
  /** Set when the change came from a Bash command (bashEditDiff). */
  commandId?: string;
}

export interface CommandEvent extends EventBase {
  kind: "command";
  command: string;
  description: string | null;
  output: string;
  exitCode: number | null;
  status: CardStatus;
  tests: TestSummary | null;
  durationMs: number | null;
  /** Explanation from Claude Code, for example "No matches found". */
  note: string | null;
}

export interface NoticeEvent extends EventBase {
  kind: "notice";
  text: string;
}

export type LiveEvent = TextEvent | FileEvent | CommandEvent | NoticeEvent;
