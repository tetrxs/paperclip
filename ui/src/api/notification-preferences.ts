import { api } from "./client";

export type NotificationKind = "approval_needed" | "issue_blocked" | "issue_done" | "run_failed";

export interface NotificationPreferencesView {
  preferences: Record<NotificationKind, boolean>;
  delivery: { channel: "discord_dm"; linked: boolean; handle: string | null };
}

export const notificationPreferencesApi = {
  getMine: (companyId: string) => api.get<NotificationPreferencesView>(`/companies/${companyId}/notification-preferences/me`),
  updateMine: (companyId: string, patch: Partial<Record<NotificationKind, boolean>>) =>
    api.put<NotificationPreferencesView>(`/companies/${companyId}/notification-preferences/me`, patch),
};
