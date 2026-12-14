import type { AgentAppearance } from "@paperclipai/shared";
import { api } from "./client";

/** An agent the other Paperclip shares with this project. */
export interface FederationPeerAgent {
  id: string;
  name: string;
  title: string | null;
  role: string | null;
  icon: string | null;
  /** Their look: palette and built avatar. */
  appearance?: AgentAppearance | null;
  description?: string | null;
}

export interface FederationLink {
  id: string;
  projectId: string;
  name: string;
  shortCode: string;
  status: "invited" | "active" | "paused" | "removed";
  peerStatus: "paused" | "removed" | null;
  selfUrl: string;
  peerUrl: string | null;
  peerCompanyName: string | null;
  peerProjectName: string | null;
  sharedAgentIds: string[];
  peerAgents: FederationPeerAgent[];
  /** push: we send to them; peer_pulls: they can't be reached and fetch from us; self_pulls: we can't be reached and fetch from them. */
  reachability: "push" | "peer_pulls" | "self_pulls";
  inviteExpiresAt: string | null;
  lastContactAt: string | null;
  lastError: string | null;
  createdAt: string;
}

/** A local agent standing in for one of theirs. */
export interface FederationColleague {
  id: string;
  name: string;
  status: string;
  linkId: string;
  remoteAgentId: string;
}

export interface FederationMessagePreview {
  id: string;
  direction: "in" | "out";
  kind: string;
  status: string;
  createdAt: string;
  deliveredAt: string | null;
  preview: string;
  fromName: string | null;
  attachments: number;
  lastError: string | null;
}

/** A lesson shared with a partner; `local` was written on this side. */
export interface FederationLearning {
  id: string;
  linkId: string;
  origin: "local" | "peer";
  text: string;
  authorName: string;
  authorAgentId: string | null;
  createdAt: string;
}

export interface FederationLinkOverview {
  link: FederationLink;
  colleagues: FederationColleague[];
  sharedAgents: Array<{ id: string; name: string; title: string | null; role: string | null; icon: string | null }>;
  sent24h: number;
  received24h: number;
  pending: number;
  recent: FederationMessagePreview[];
  learnings: FederationLearning[];
}

export interface FederationOverview {
  suggestedSelfUrl: string | null;
  links: FederationLinkOverview[];
}

export const federationApi = {
  overview: (companyId: string, projectId?: string) =>
    api.get<FederationOverview>(`/companies/${companyId}/federation${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`),
  /** `relayUrl` instead of an address: this Paperclip can't be reached and gets its requests through that relay. */
  createInvite: (companyId: string, projectId: string, address: { selfUrl?: string; relayUrl?: string }) =>
    api.post<{ code: string; expiresAt: string; linkId: string }>(`/companies/${companyId}/projects/${projectId}/federation/invites`, address),
  /** `selfUrl` empty: can't be reached; not given: Paperclip uses the address it knows and checks it. */
  redeem: (companyId: string, projectId: string, code: string, selfUrl?: string) =>
    api.post<FederationLink>(`/companies/${companyId}/projects/${projectId}/federation/redeem`, { code, selfUrl }),
  updateLink: (companyId: string, linkId: string, patch: { name?: string; shortCode?: string; status?: "active" | "paused"; sharedAgentIds?: string[]; reachability?: "push" | "self_pulls"; selfUrl?: string }) =>
    api.patch<FederationLink>(`/companies/${companyId}/federation/links/${linkId}`, patch),
  removeLink: (companyId: string, linkId: string) => api.delete<void>(`/companies/${companyId}/federation/links/${linkId}`),
  addColleague: (companyId: string, linkId: string, remoteAgentId: string) =>
    api.post<{ agentId: string }>(`/companies/${companyId}/federation/links/${linkId}/colleagues`, { remoteAgentId }),
  renameColleague: (companyId: string, agentId: string, name: string) =>
    api.patch<void>(`/companies/${companyId}/federation/colleagues/${agentId}`, { name }),
  removeColleague: (companyId: string, agentId: string) => api.delete<void>(`/companies/${companyId}/federation/colleagues/${agentId}`),
  addLearning: (companyId: string, projectId: string, linkId: string, text: string) =>
    api.post<{ learnings: FederationLearning[] }>(`/companies/${companyId}/projects/${projectId}/federation/learnings`, { text, linkId }),
  removeLearning: (companyId: string, linkId: string, learningId: string) =>
    api.delete<void>(`/companies/${companyId}/federation/links/${linkId}/learnings/${learningId}`),
};
