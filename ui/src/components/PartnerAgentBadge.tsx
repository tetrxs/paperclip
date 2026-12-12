import { Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { partnerAgentInfo } from "@/lib/partner-agent";
import { cn } from "@/lib/utils";

/** Marks an agent that lives in a partner Paperclip, with the name this side gave the partner. */
export function PartnerAgentBadge({ agent, className }: { agent: { adapterType?: string; adapterConfig?: Record<string, unknown> | null }; className?: string }) {
  const partner = partnerAgentInfo(agent);
  if (!partner) return null;
  const where = partner.partnerName ? `${partner.partnerName}'s Paperclip` : "a partner Paperclip";
  return (
    <Badge variant="outline" data-testid="partner-agent-badge" className={cn("text-muted-foreground", className)}
      title={`${partner.remoteName ?? "This agent"} works in ${where}. Messages to it go there.`}>
      <Globe /> {partner.partnerName ?? "Partner"}
    </Badge>
  );
}
