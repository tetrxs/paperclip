import { useState } from "react";
import { FilePenLine, Loader2, Plug, Terminal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ANALYTICS_MASK_CLASS } from "@/lib/analytics/privacy";
import { TaskChatDiffCounts, TaskChatDiffView } from "./TaskChatDiffView";
import { toolTaxonomy } from "./tool-taxonomy";
import { isReadOnlyConnectorCall, toolResultChip, type ToolResultChip } from "./tool-result-chip";
import { mcpToolIdentity } from "./tool-taxonomy";
import { TaskChatToolResultChip } from "./TaskChatToolResultChip";
import type { TaskChatDiffLine, TaskChatToolItem, TaskChatTurnChildItem } from "./task-chat-model";

/** Most recent changes shown inline; older ones sit behind one control. */
export const INLINE_CHANGES_LIMIT = 40;

/** A file change or a shell command, shown in the thread without opening the turn. */
export type TaskChatInlineChange =
  | { kind: "file"; id: string; path: string; added: number | null; removed: number | null; lines: TaskChatDiffLine[]; truncated: boolean }
  | { kind: "command"; id: string; command: string; output: string; exitCode: number | null; status: TaskChatToolItem["status"]; chip?: ToolResultChip | null }
  | { kind: "connector"; id: string; action: string; target: string; error: string; status: TaskChatToolItem["status"]; chip: ToolResultChip | null };

function isCommand(item: TaskChatToolItem): boolean {
  return toolTaxonomy(item.rawName ?? item.name).family === "terminal";
}

/** One card per changed file; a call that changed several files carries `file` separator lines. */
function fileChanges(item: TaskChatToolItem): TaskChatInlineChange[] {
  const diff = item.diff;
  if (!diff?.lines?.length) return [];
  const changes: TaskChatInlineChange[] = [];
  let path = diff.path ?? item.target ?? "";
  let lines: TaskChatDiffLine[] = [];
  const flush = () => {
    if (!lines.length && !path) return;
    const counts = diff.files?.[changes.length];
    changes.push({
      kind: "file",
      id: `${item.id}:file:${changes.length}`,
      path,
      added: counts ? counts.additions : diff.files?.length ? null : diff.added,
      removed: counts ? counts.deletions : diff.files?.length ? null : diff.removed,
      lines,
      truncated: counts ? counts.truncated : Boolean(diff.truncated),
    });
  };
  for (const line of diff.lines) {
    if (line.kind === "file") {
      flush();
      path = line.text;
      lines = [];
    } else {
      lines.push(line);
    }
  }
  flush();
  return changes;
}

/** Claude Code starts a failed command's result with "Exit code N"; the card shows it in its header. */
function splitExitCode(detail: string): { exitCode: number | null; output: string } {
  const match = /^Exit code (\d+)\n?/.exec(detail);
  return match ? { exitCode: Number(match[1]), output: detail.slice(match[0].length) } : { exitCode: null, output: detail };
}

/** Connector calls that change something, and any that failed; plain reads stay in the activity log. */
function connectorChange(item: TaskChatToolItem): TaskChatInlineChange[] {
  const raw = item.rawName ?? item.name;
  if (!mcpToolIdentity(raw)) return [];
  const failed = item.status === "failed";
  if (!failed && isReadOnlyConnectorCall(raw)) return [];
  return [{
    kind: "connector",
    id: `${item.id}:connector`,
    action: item.name,
    target: item.target ?? "",
    error: failed ? (item.detail ?? "").split("\n").find((line) => line.trim())?.trim().slice(0, 160) ?? "" : "",
    status: item.status,
    chip: toolResultChip(item),
  }];
}

function toolChanges(item: TaskChatToolItem): TaskChatInlineChange[] {
  const connector = connectorChange(item);
  if (connector.length) return [...connector, ...fileChanges(item)];
  const command = isCommand(item);
  const changes: TaskChatInlineChange[] = command
    ? [{ kind: "command", id: `${item.id}:command`, command: item.target ?? "", ...splitExitCode(item.detail ?? ""), status: item.status, chip: toolResultChip(item) }]
    : [];
  return [...changes, ...fileChanges(item)];
}

/** File changes and commands of a turn, in the order they happened. */
export function collectInlineChanges(items: readonly TaskChatTurnChildItem[]): TaskChatInlineChange[] {
  const changes: TaskChatInlineChange[] = [];
  for (const item of items) {
    if (item.kind === "tool") changes.push(...toolChanges(item));
    else if (item.kind === "activity_phase") {
      for (const child of item.items) if (child.kind === "tool") changes.push(...toolChanges(child));
    }
  }
  return changes;
}

function FileChangeCard({ change }: { change: Extract<TaskChatInlineChange, { kind: "file" }> }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-sm border border-border" data-testid="task-chat-inline-file">
      <div className="flex min-w-0 items-center gap-2 bg-muted/40 px-2 py-1 text-(length:--text-micro) text-muted-foreground">
        <FilePenLine className="size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-mono text-foreground" title={change.path}>
          {change.path}
        </span>
        <TaskChatDiffCounts added={change.added} removed={change.removed} />
      </div>
      {change.lines.length ? (
        <TaskChatDiffView lines={change.lines} truncated={change.truncated} className="rounded-none border-0 border-t" />
      ) : (
        <p className="border-t border-border px-2 py-1 text-(length:--text-micro) text-muted-foreground">Content hidden.</p>
      )}
    </div>
  );
}

function CommandCard({ change }: { change: Extract<TaskChatInlineChange, { kind: "command" }> }) {
  const failed = change.status === "failed";
  const running = change.status === "in_progress" || change.status === "pending";
  return (
    <div
      className={cn("min-w-0 overflow-hidden rounded-sm border", failed ? "border-destructive/40" : "border-border")}
      data-testid="task-chat-inline-command"
      data-status={change.status}
    >
      <div className="flex min-w-0 items-center gap-2 bg-muted/40 px-2 py-1 text-(length:--text-micro) text-muted-foreground">
        <Terminal className="size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-mono text-foreground" title={change.command}>
          $ {change.command}
        </span>
        {running ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-label="Running" /> : null}
        <TaskChatToolResultChip chip={change.chip ?? null} />
        {failed ? (
          <span className="flex shrink-0 items-center gap-1 text-destructive">
            <X className="size-3.5" aria-hidden />
            {change.exitCode != null ? `exit ${change.exitCode}` : "failed"}
          </span>
        ) : null}
      </div>
      {change.output.trim() ? (
        <pre
          className={cn(
            "max-h-(--sz-edit-diff-max-h) overflow-auto whitespace-pre-wrap break-words border-t border-border px-2 py-1 font-mono text-(length:--text-micro) leading-relaxed text-muted-foreground",
            ANALYTICS_MASK_CLASS,
          )}
        >
          {change.output}
        </pre>
      ) : null}
    </div>
  );
}

function ConnectorCard({ change }: { change: Extract<TaskChatInlineChange, { kind: "connector" }> }) {
  const failed = change.status === "failed";
  const running = change.status === "in_progress" || change.status === "pending";
  return (
    <div
      className={cn("min-w-0 overflow-hidden rounded-sm border", failed ? "border-destructive/40" : "border-border")}
      data-testid="task-chat-inline-connector"
      data-status={change.status}
    >
      <div className="flex min-w-0 items-center gap-2 bg-muted/40 px-2 py-1 text-(length:--text-micro) text-muted-foreground">
        <Plug className="size-3.5 shrink-0" aria-hidden />
        <span className="shrink-0 font-medium text-foreground">{change.action}</span>
        {change.target ? (
          <span className={cn("min-w-0 flex-1 truncate font-mono", ANALYTICS_MASK_CLASS)} title={change.target}>{change.target}</span>
        ) : <span className="flex-1" />}
        {running ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-label="Running" /> : null}
        <TaskChatToolResultChip chip={change.chip} />
      </div>
      {change.error ? (
        <p className={cn("truncate border-t border-border px-2 py-1 font-mono text-(length:--text-micro) text-destructive", ANALYTICS_MASK_CLASS)} title={change.error}>
          {change.error}
        </p>
      ) : null}
    </div>
  );
}

/** File diffs and commands of one agent turn, shown directly in the thread. */
export function TaskChatInlineChanges({ changes }: { changes: readonly TaskChatInlineChange[] }) {
  const [showAll, setShowAll] = useState(false);
  if (!changes.length) return null;
  const hidden = showAll ? 0 : Math.max(0, changes.length - INLINE_CHANGES_LIMIT);
  const visible = hidden ? changes.slice(hidden) : changes;
  return (
    <div className="flex min-w-0 flex-col gap-2 pt-1" data-testid="task-chat-inline-changes">
      {hidden ? (
        <button
          type="button"
          className="self-start text-(length:--text-micro) text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          onClick={() => setShowAll(true)}
        >
          Show {hidden} earlier {hidden === 1 ? "change" : "changes"}
        </button>
      ) : null}
      {visible.map((change) =>
        change.kind === "file" ? <FileChangeCard key={change.id} change={change} />
          : change.kind === "connector" ? <ConnectorCard key={change.id} change={change} />
            : <CommandCard key={change.id} change={change} />,
      )}
    </div>
  );
}
