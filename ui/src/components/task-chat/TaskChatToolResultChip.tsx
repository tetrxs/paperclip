import { cn } from "@/lib/utils";
import type { ToolResultChip } from "./tool-result-chip";

/** Green or red verdict of a finished tool call, such as "212 passed, 3 failed". */
export function TaskChatToolResultChip({ chip, className }: { chip: ToolResultChip | null; className?: string }) {
  if (!chip) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-sm px-1.5 py-0.5 text-(length:--text-micro) font-medium leading-none tabular-nums",
        chip.tone === "success"
          ? "bg-(--tool-result-success-bg) text-(--tool-result-success-fg)"
          : "bg-(--tool-result-failure-bg) text-(--tool-result-failure-fg)",
        className,
      )}
      data-tool-result-chip={chip.kind}
      data-tone={chip.tone}
    >
      {chip.text}
    </span>
  );
}
