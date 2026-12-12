import { AgentAvatar, type AvatarAgent } from "./AgentAvatar";
import { cn } from "@/lib/utils";
import { partnerAgentInfo } from "@/lib/partner-agent";
import { PartnerAgentBadge } from "./PartnerAgentBadge";
export function AgentIdentity({ agent, size = "default", className }: { agent: AvatarAgent; size?: "xs" | "sm" | "default" | "lg"; className?: string }) {
  const pixels = { xs: 20, sm: 24, default: 32, lg: 40 } as const;
  // A partner's agent: its own name and the partner, not the "AB · Paul" mention name.
  const partner = partnerAgentInfo(agent);
  const name = partner?.remoteName ?? agent.name ?? "Agent";
  return <span title={agent.name} className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
    <AgentAvatar agent={agent} size={pixels[size]} />
    <span className={cn("truncate", size === "sm" ? "text-xs" : "text-sm")}>{name}</span>
    {partner && size !== "xs" ? <PartnerAgentBadge agent={agent as { adapterType: string }} className="h-4 px-1 text-[10px]" /> : null}
  </span>;
}
