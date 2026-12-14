import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Check, Copy, Link2, Paperclip, Pencil, Trash2, UserPlus } from "lucide-react";
import { agentsApi } from "../api/agents";
import { federationApi, type FederationColleague, type FederationLinkOverview } from "../api/federation";
import { useToastActions } from "../context/ToastContext";
import { copyTextToClipboard } from "../lib/clipboard";
import { queryKeys } from "../lib/queryKeys";
import { timeAgo } from "../lib/timeAgo";
import { federationLinkStatus } from "../lib/federation-status";
import type { AgentAppearance } from "@paperclipai/shared";
import { AgentAvatar } from "./AgentAvatar";
import { agentAccentColor } from "../lib/agent-accent";
import { StatusBadge } from "./StatusBadge";
import { FederationLearnings } from "./FederationLearnings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface ProjectFederationProps {
  companyId: string;
  projectId: string;
  projectName: string;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** Link state in one badge: ours first, then what the other side did. */
function LinkStatus({ entry }: { entry: FederationLinkOverview }) {
  const { link } = entry;
  if (link.status === "invited") return <StatusBadge status="pending" label="Waiting for the other side" />;
  if (link.status === "removed" || link.peerStatus === "removed") return <StatusBadge status="archived" label="Removed" />;
  if (link.status === "paused") return <StatusBadge status="paused" label="Paused by you" />;
  if (link.peerStatus === "paused") return <StatusBadge status="paused" label="Paused by them" />;
  return <StatusBadge status="active" label="Connected" />;
}

/** Click to rename; Enter saves, Escape cancels. */
function EditableText({ value, onSave, label, className, maxLength = 80 }: { value: string; onSave: (next: string) => void; label: string; className?: string; maxLength?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <button type="button" className={`group inline-flex min-w-0 items-center gap-1 text-left ${className ?? ""}`} onClick={() => setDraft(value)} aria-label={`Rename ${label}`}>
        <span className="truncate">{value}</span>
        <Pencil className="size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
      </button>
    );
  }
  const commit = () => {
    const next = draft.trim();
    setDraft(null);
    if (next && next !== value) onSave(next);
  };
  return (
    <Input
      autoFocus
      aria-label={label}
      value={draft}
      maxLength={maxLength}
      className="h-7 w-48"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") setDraft(null);
      }}
    />
  );
}

function InvitePanel({ companyId, projectId, defaultUrl, onDone }: { companyId: string; projectId: string; defaultUrl: string; onDone: () => void }) {
  const [mode, setMode] = useState<"invite" | "join" | null>(null);
  // Empty means: Paperclip uses the address it knows and the relay it has set up.
  const [selfUrl, setSelfUrl] = useState("");
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [relayUrl, setRelayUrl] = useState("");
  const { pushToast } = useToastActions();

  const create = useMutation({
    mutationFn: () => federationApi.createInvite(companyId, projectId,
      unreachable && relayUrl.trim() ? { relayUrl: relayUrl.trim() } : selfUrl.trim() ? { selfUrl: selfUrl.trim() } : {}),
    onSuccess: (result) => { setInvite(result); onDone(); },
    onError: (error) => pushToast({ title: "Invite not created", body: errorText(error), tone: "error" }),
  });
  const redeem = useMutation({
    mutationFn: () => federationApi.redeem(companyId, projectId, code.trim(), unreachable ? "" : selfUrl.trim() || undefined),
    onSuccess: (link) => {
      setCode("");
      setMode(null);
      onDone();
      pushToast({ title: `Linked with ${link.name}`, body: `${federationLinkStatus(link).text} Choose who joins your team below.`, tone: "success" });
    },
    onError: (error) => pushToast({ title: "Could not link", body: errorText(error), tone: "error" }),
  });
  const open = (next: "invite" | "join") => {
    setMode(next);
    setInvite(null);
    setUnreachable(false);
  };

  const addressField = (
    <label className="grid gap-1">
      <span className="text-xs text-muted-foreground">This Paperclip's address, as the other side reaches it</span>
      <Input value={selfUrl} onChange={(event) => setSelfUrl(event.target.value)} placeholder={defaultUrl || "https://paperclip.example.ts.net"} className="max-w-md" />
      <span className="text-xs text-muted-foreground">Leave empty to use {defaultUrl ? <span className="font-mono">{defaultUrl}</span> : "the address Paperclip knows"}. HTTPS, a Tailscale name or this machine.</span>
    </label>
  );
  const unreachableBox = (hint: string) => (
    <label className="flex max-w-xl items-start gap-2">
      <Checkbox checked={unreachable} onCheckedChange={(checked) => { setUnreachable(checked === true); setInvite(null); }} className="mt-0.5" />
      <span className="grid gap-0.5">
        <span className="text-sm">This Paperclip can't be reached from outside</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );

  return (
    <div className="grid gap-3 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={mode === "invite" ? "default" : "outline"} onClick={() => open("invite")}>
          <Link2 /> Invite another Paperclip
        </Button>
        <Button size="sm" variant={mode === "join" ? "default" : "outline"} onClick={() => open("join")}>
          <Paperclip /> Join with a code
        </Button>
      </div>
      {mode === "invite" && (
        <div className="grid gap-3">
          {invite ? (
            <div className="grid gap-2">
              <span className="text-xs text-muted-foreground">Send this code to the other side. It works once, until {new Date(invite.expiresAt).toLocaleString()}. Paperclip finds the way between the two by itself.</span>
              <div className="flex items-start gap-2">
                <code className="block max-w-xl flex-1 break-all rounded-md bg-muted px-3 py-2 font-mono text-xs">{invite.code}</code>
                <Button size="sm" variant="outline" onClick={() => { void copyTextToClipboard(invite.code).then(() => setCopied(true), () => setCopied(false)); }}>
                  {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button size="sm" disabled={(unreachable && !relayUrl.trim()) || create.isPending} onClick={() => create.mutate()}>Create invite code</Button>
            </div>
          )}
          <details className="grid gap-3 text-sm">
            <summary className="cursor-pointer text-xs text-muted-foreground">Advanced: address and relay</summary>
            <div className="mt-2 grid gap-3">
              {unreachableBox("Then it keeps a connection open to a relay that both sides reach and gets the other side's messages through it. The other side can be closed off too.")}
              {unreachable ? (
                <label className="grid gap-1">
                  <span className="text-xs text-muted-foreground">Relay address</span>
                  <Input value={relayUrl} onChange={(event) => setRelayUrl(event.target.value)} placeholder="https://relay.example.com" className="max-w-md" />
                  <span className="text-xs text-muted-foreground">Any Paperclip that can be reached with the relay switched on, or the relay script on any server. It passes messages through and stores nothing; messages stay signed per link.</span>
                </label>
              ) : addressField}
            </div>
          </details>
        </div>
      )}
      {mode === "join" && (
        <div className="grid gap-3">
          <label className="grid gap-1">
            <span className="text-xs text-muted-foreground">Invite code from the other Paperclip</span>
            <Textarea value={code} onChange={(event) => setCode(event.target.value)} placeholder="pcv1.…" className="max-w-xl font-mono text-xs" rows={3} />
          </label>
          <div>
            <Button size="sm" disabled={!code.trim() || redeem.isPending} onClick={() => redeem.mutate()}>{redeem.isPending ? "Finding the way…" : "Link this project"}</Button>
          </div>
          <details className="grid gap-3 text-sm">
            <summary className="cursor-pointer text-xs text-muted-foreground">Advanced: address</summary>
            <div className="mt-2 grid gap-3">
              {unreachableBox("It then fetches its messages from the other side, which keeps the request open, so messages still arrive within seconds. Paperclip notices this by itself; tick it only to skip the check.")}
              {!unreachable && addressField}
            </div>
          </details>
        </div>
      )}
    </div>
  );
}

/** How messages travel on this link, and the switch for a side that can't (or can again) be reached. */
function DeliveryLine({ link, disabled, onChange }: { link: FederationLinkOverview["link"]; disabled: boolean; onChange: (reachability: "push" | "self_pulls") => void }) {
  const action = "underline underline-offset-2 hover:text-foreground disabled:opacity-50";
  const state = federationLinkStatus(link);
  return (
    <span className={`text-xs ${state.tone === "problem" ? "text-destructive" : "text-muted-foreground"}`} data-testid="federation-link-state">
      {state.text}
      {link.reachability === "self_pulls" && link.selfUrl && !link.selfUrl.includes("/relay/v1/to/") ? (
        <> <button type="button" className={action} disabled={disabled} onClick={() => onChange("push")}>It's reachable again at {link.selfUrl}</button></>
      ) : null}
      {link.reachability === "push" ? (
        <> <button type="button" className={action} disabled={disabled} onClick={() => onChange("self_pulls")}>This Paperclip can't be reached? Fetch messages instead</button></>
      ) : null}
    </span>
  );
}

function LinkCard({ entry, companyId, localAgents, refresh }: {
  entry: FederationLinkOverview;
  companyId: string;
  localAgents: CardAgent[];
  refresh: () => void;
}) {
  const { link } = entry;
  const { pushToast } = useToastActions();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const live = link.status === "active" || link.status === "paused";
  const removed = link.status === "removed";
  const colleaguesByRemote = useMemo(() => new Map(entry.colleagues.map((c) => [c.remoteAgentId, c] as const)), [entry.colleagues]);

  const run = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: refresh,
    onError: (error) => pushToast({ title: "Change not saved", body: errorText(error), tone: "error" }),
  });
  const update = (patch: Parameters<typeof federationApi.updateLink>[2]) => run.mutate(() => federationApi.updateLink(companyId, link.id, patch));

  const toggleShared = (agentId: string, shared: boolean) => {
    const next = shared ? [...link.sharedAgentIds, agentId] : link.sharedAgentIds.filter((id) => id !== agentId);
    update({ sharedAgentIds: next });
  };

  return (
    <section className="grid gap-4 rounded-lg border border-border p-4" aria-label={`Partner ${link.name}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {live ? (
              <EditableText value={link.name} label="partner name" className="text-sm font-semibold" onSave={(name) => update({ name })} />
            ) : (
              <span className="text-sm font-semibold">{link.name}</span>
            )}
            {link.status !== "invited" && (
              live ? (
                <EditableText value={link.shortCode} label="short code" maxLength={6} className="font-mono text-xs text-muted-foreground" onSave={(shortCode) => update({ shortCode })} />
              ) : (
                <span className="font-mono text-xs text-muted-foreground">{link.shortCode}</span>
              )
            )}
            <LinkStatus entry={entry} />
          </div>
          {link.status === "invited" ? (
            <span className="text-xs text-muted-foreground">
              Invite open{link.inviteExpiresAt ? ` until ${new Date(link.inviteExpiresAt).toLocaleString()}` : ""}. Nothing is shared until the other side joins.
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              Their project <span className="text-foreground">{link.peerProjectName ?? "unknown"}</span>
              {link.peerUrl ? <> at <span className="font-mono">{link.peerUrl}</span></> : null}
              {link.lastContactAt ? <> · last contact {timeAgo(link.lastContactAt)}</> : null}
            </span>
          )}
          {live ? (
            <span className="text-xs text-muted-foreground">
              Your agents know this partner as <span className="text-foreground">{link.name}</span>: "talk to {link.name}" works in any task.
            </span>
          ) : null}
          {live && <DeliveryLine link={link} disabled={run.isPending} onChange={(reachability) => update({ reachability })} />}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {live && (
            <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => update({ status: link.status === "paused" ? "active" : "paused" })}>
              {link.status === "paused" ? "Resume" : "Pause"}
            </Button>
          )}
          {!removed && (confirmRemove ? (
            <>
              <Button size="sm" variant="destructive" disabled={run.isPending} onClick={() => run.mutate(() => federationApi.removeLink(companyId, link.id))}>Remove link</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>Keep</Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(true)} aria-label={`Remove link with ${link.name}`}>
              <Trash2 /> Remove
            </Button>
          ))}
        </div>
      </header>
      {confirmRemove && !removed ? (
        <p className="text-xs text-muted-foreground">
          Removing tells the other side and stops all messages. Their agents stay in your team as disconnected, with their history.
        </p>
      ) : null}

      {link.status !== "invited" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid content-start gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your agents they can reach</h3>
            <ul className="grid gap-1">
              {localAgents.map((agent) => {
                const shared = link.sharedAgentIds.includes(agent.id);
                return (
                  <li key={agent.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-accent/50">
                      <Checkbox checked={shared} disabled={!live || run.isPending} onCheckedChange={(checked) => toggleShared(agent.id, checked === true)} />
                      <AgentCard agent={agent} />
                    </label>
                  </li>
                );
              })}
              {localAgents.length === 0 ? <li className="text-xs text-muted-foreground">No agents yet.</li> : null}
            </ul>
          </div>

          <div className="grid content-start gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Their agents</h3>
            <ul className="grid gap-1">
              {link.peerAgents.map((remote) => {
                const colleague = colleaguesByRemote.get(remote.id);
                return (
                  <li key={remote.id} className="flex flex-wrap items-center gap-2 rounded-md px-1 py-1.5 text-sm">
                    <AgentCard agent={{ id: remote.id, name: remote.name, title: remote.title ?? null, appearance: remote.appearance ?? null, description: remote.description ?? null }} />
                    <span className="ml-auto" />
                    {colleague ? (
                      <ColleagueControls colleague={colleague} companyId={companyId} pending={run.isPending} run={run.mutate} />
                    ) : (
                      <Button size="xs" variant="outline" disabled={!live || run.isPending} onClick={() => run.mutate(() => federationApi.addColleague(companyId, link.id, remote.id))}>
                        <UserPlus /> Add to team
                      </Button>
                    )}
                  </li>
                );
              })}
              {link.peerAgents.length === 0 ? <li className="text-xs text-muted-foreground">They share no agents yet.</li> : null}
            </ul>
            {entry.colleagues.filter((c) => !link.peerAgents.some((a) => a.id === c.remoteAgentId)).map((colleague) => (
              <div key={colleague.id} className="flex flex-wrap items-center gap-2 px-1 text-sm">
                <span className="truncate text-muted-foreground">{colleague.name}</span>
                <span className="text-xs text-muted-foreground">no longer shared by them</span>
                <span className="ml-auto" />
                <ColleagueControls colleague={colleague} companyId={companyId} pending={run.isPending} run={run.mutate} />
              </div>
            ))}
          </div>
        </div>
      )}

      {link.status !== "invited" && (
        <FederationLearnings partnerName={link.name} learnings={entry.learnings ?? []} canWrite={link.status === "active"} pending={run.isPending}
          onAdd={(text) => run.mutate(() => federationApi.addLearning(companyId, link.projectId, link.id, text))}
          onRemove={(learning) => run.mutate(() => federationApi.removeLearning(companyId, link.id, learning.id))} />
      )}

      {link.status !== "invited" && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>{entry.sent24h} sent</span>
            <span>{entry.received24h} received in 24 h</span>
            {entry.pending > 0 ? <span className="text-foreground">{entry.pending} waiting to be delivered</span> : null}
          </div>
          {entry.recent.filter((m) => m.kind === "message").length > 0 && (
            <ul className="grid gap-1">
              {entry.recent.filter((m) => m.kind === "message").slice(0, 5).map((message) => (
                <li key={`${message.direction}-${message.id}`} className="flex min-w-0 items-center gap-2 text-xs">
                  {message.direction === "out"
                    ? <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-label="sent" />
                    : <ArrowDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-label="received" />}
                  <span className="shrink-0 text-muted-foreground">{message.fromName ?? (message.direction === "out" ? "You" : link.name)}</span>
                  <span className="min-w-0 flex-1 truncate">{message.preview || "(files only)"}</span>
                  {message.attachments > 0 ? <span className="shrink-0 text-muted-foreground">{message.attachments} file{message.attachments === 1 ? "" : "s"}</span> : null}
                  {message.status === "pending" ? <span className="shrink-0 text-muted-foreground">waiting</span> : null}
                  <span className="shrink-0 text-muted-foreground">{timeAgo(message.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

type CardAgent = { id: string; name: string; title: string | null; appearance: AgentAppearance | null; description: string | null };

/** An agent as it looks everywhere: avatar, name in its colour, what it does. */
function AgentCard({ agent }: { agent: CardAgent }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <AgentAvatar agent={{ id: agent.id, name: agent.name, appearance: agent.appearance }} size={32} />
      <span className="grid min-w-0 gap-0.5">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-semibold" style={{ color: agentAccentColor({ id: agent.id, appearance: agent.appearance }) }}>{agent.name}</span>
          {agent.title ? <span className="truncate text-xs text-muted-foreground">{agent.title}</span> : null}
        </span>
        {agent.description ? <span className="line-clamp-2 text-xs text-muted-foreground">{agent.description}</span> : null}
      </span>
    </span>
  );
}

function ColleagueControls({ colleague, companyId, pending, run }: { colleague: FederationColleague; companyId: string; pending: boolean; run: (action: () => Promise<unknown>) => void }) {
  return (
    <span className="flex items-center gap-1">
      <Badge variant="outline" className="max-w-56">
        <EditableText value={colleague.name} label="colleague name" onSave={(name) => run(() => federationApi.renameColleague(companyId, colleague.id, name))} />
      </Badge>
      <Button size="icon-xs" variant="ghost" disabled={pending} aria-label={`Remove ${colleague.name} from your team`} onClick={() => run(() => federationApi.removeColleague(companyId, colleague.id))}>
        <Trash2 />
      </Button>
    </span>
  );
}

/**
 * Partners: this project linked with projects of other Paperclips. Each side
 * keeps working in its own Paperclip; shared agents talk through stand-ins.
 */
export function ProjectFederation({ companyId, projectId, projectName }: ProjectFederationProps) {
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: queryKeys.federation(companyId, projectId),
    queryFn: () => federationApi.overview(companyId, projectId),
    refetchInterval: 30_000,
  });
  const agents = useQuery({ queryKey: queryKeys.agents.list(companyId), queryFn: () => agentsApi.list(companyId) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["federation", companyId] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.agents.list(companyId) });
  };
  const localAgents = (agents.data ?? [])
    .filter((agent) => agent.adapterType !== "federated" && agent.status !== "terminated")
    .map((agent): CardAgent => ({ id: agent.id, name: agent.name, title: agent.title ?? null, appearance: agent.appearance ?? null, description: agent.capabilities ?? null }));
  const defaultUrl = overview.data?.suggestedSelfUrl ?? (typeof window !== "undefined" ? window.location.origin : "");
  const links = overview.data?.links ?? [];

  return (
    <div className="grid max-w-5xl gap-4">
      <div className="grid gap-1">
        <h2 className="text-lg font-semibold">Partners</h2>
        <p className="text-sm text-muted-foreground">
          Link {projectName} with a project in another Paperclip. Each side keeps working in its own Paperclip; the agents you share can talk to theirs, with text, links and files.
        </p>
      </div>
      {overview.isLoading ? <p className="text-sm text-muted-foreground">Loading partners…</p> : null}
      {overview.isError ? <p className="text-sm text-destructive">Partners could not be loaded: {errorText(overview.error)}</p> : null}
      {overview.data ? <InvitePanel companyId={companyId} projectId={projectId} defaultUrl={defaultUrl} onDone={refresh} /> : null}
      {links.map((entry) => (
        <LinkCard key={entry.link.id} entry={entry} companyId={companyId} localAgents={localAgents} refresh={refresh} />
      ))}
      {overview.data && links.length === 0 ? (
        <p className="text-sm text-muted-foreground">No partners yet. Invite another Paperclip or join with the code someone sent you.</p>
      ) : null}
    </div>
  );
}
