import { api } from "./client";

/** A result or problem an agent reported on a task (G2 messageKind). */
export interface AgentUpdate {
  key: string;
  fingerprint: string;
  issueId: string;
  identifier: string | null;
  title: string;
  issueStatus: string;
  kind: "result" | "problem";
  excerpt: string;
  agentId: string | null;
  agentName: string | null;
  createdAt: string;
  count: number;
}

export const agentUpdatesApi = {
  list: (companyId: string) => api.get<AgentUpdate[]>(`/companies/${companyId}/agent-updates`),
};
