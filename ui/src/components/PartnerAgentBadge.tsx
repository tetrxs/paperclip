import { Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Marks an agent that lives in a linked Paperclip (a federation stand-in). */
export function PartnerAgentBadge({ agent, className }: { agent: { adapterType: string; adapterConfig?: Record<string, unknown> | null }; className?: string }) {
  if (agent.adapterType !== "federated") return null;
  const remoteName = typeof agent.adapterConfig?.remoteName === "string" ? agent.adapterConfig.remoteName : null;
  return (
    <Badge variant="outline" className={cn("text-muted-foreground", className)} title={remoteName ? `${remoteName} in a partner Paperclip` : "Agent in a partner Paperclip"}>
      <Globe /> Partner
    </Badge>
  );
}
