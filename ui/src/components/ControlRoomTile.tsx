import { Hand } from "lucide-react";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";
import { agentAccentVar } from "../lib/agent-accent";
import type { ControlRoomState, ControlRoomTile as Tile } from "../lib/control-room";
import { AgentAvatar } from "./AgentAvatar";

const STATE_LABEL: Record<ControlRoomState, string> = {
  working: "Working",
  waiting: "Waiting",
  idle: "Idle",
  paused: "Paused",
  error: "Error",
};

// Base hues from the status palette; `.status-chip` derives light and dark from them.
const STATE_HUE: Record<ControlRoomState, string> = {
  working: "var(--status-agent-running)",
  waiting: "var(--status-task-in_review)",
  idle: "var(--status-agent-idle)",
  paused: "var(--status-agent-paused)",
  error: "var(--status-agent-error)",
};

const money = (cents: number) => (cents > 0 && cents < 1 ? "<$0.01" : `$${(cents / 100).toFixed(2)}`);

export function ControlRoomTileCard({ tile, large = false }: { tile: Tile; large?: boolean }) {
  return (
    <article
      data-control-room-tile=""
      data-agent-id={tile.agentId}
      data-state={tile.state}
      aria-label={`${tile.name}: ${STATE_LABEL[tile.state]}`}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-lg border border-border border-l-4 bg-card p-4",
        large && "gap-4 p-6",
      )}
      style={{ borderLeftColor: agentAccentVar({ id: tile.agentId, appearance: tile.appearance }) }}
    >
      <header className="flex min-w-0 items-center gap-3">
        <AgentAvatar agent={{ id: tile.agentId, name: tile.name, appearance: tile.appearance }} size={large ? 40 : 32} />
        <div className="min-w-0 flex-1">
          <div
            className={cn("truncate font-semibold", large ? "text-2xl" : "text-base")}
            style={{ color: agentAccentVar({ id: tile.agentId, appearance: tile.appearance }) }}
          >
            {tile.name}
          </div>
          {tile.title && <div className={cn("truncate text-muted-foreground", large ? "text-base" : "text-xs")}>{tile.title}</div>}
        </div>
        <span
          className={cn(
            "status-chip inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-medium leading-none",
            large ? "text-base" : "text-xs",
          )}
          style={{ ["--sc" as string]: STATE_HUE[tile.state] }}
        >
          <span
            aria-hidden="true"
            className={cn("size-2 rounded-full", tile.state === "working" && "animate-pulse motion-reduce:animate-none")}
            style={{ backgroundColor: "currentColor" }}
          />
          {STATE_LABEL[tile.state]}
        </span>
      </header>

      <div className={cn("min-w-0", large ? "text-xl" : "text-sm")}>
        {tile.task ? (
          <Link to={`/issues/${tile.task.identifier ?? tile.task.id}`} className="flex min-w-0 gap-2 hover:underline">
            {tile.task.identifier && <span className="shrink-0 font-mono text-muted-foreground">{tile.task.identifier}</span>}
            <span className="truncate text-foreground">{tile.task.title}</span>
          </Link>
        ) : (
          <span className="text-muted-foreground">No task</span>
        )}
        {tile.detail && (
          <p className={cn("mt-1 truncate text-muted-foreground", large ? "text-lg" : "text-xs")} title={tile.detail}>
            {tile.detail}
          </p>
        )}
      </div>

      <footer className={cn("mt-auto flex items-center justify-between gap-3 text-muted-foreground", large ? "text-lg" : "text-xs")}>
        <span>
          Today <span className="font-mono text-foreground">{money(tile.costCents)}</span>
        </span>
        {tile.pendingApprovals > 0 && (
          <Link to="/approvals/pending" className="inline-flex items-center gap-1 text-(--approval-waiting-fg) hover:underline">
            <Hand className="size-3.5" aria-hidden="true" />
            {tile.pendingApprovals} approval{tile.pendingApprovals === 1 ? "" : "s"}
          </Link>
        )}
      </footer>
    </article>
  );
}

export function ControlRoomGrid({ tiles, large = false }: { tiles: readonly Tile[]; large?: boolean }) {
  return (
    <div
      className={cn(
        "grid gap-4",
        large ? "grid-cols-[repeat(auto-fill,minmax(22rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]",
      )}
    >
      {tiles.map((tile) => <ControlRoomTileCard key={tile.agentId} tile={tile} large={large} />)}
    </div>
  );
}
