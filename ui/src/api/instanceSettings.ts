import type {
  InstanceExperimentalSettingsWithManaged,
  InstanceGeneralSettings,
  InstanceSettings,
  PatchInstanceSettings,
  PatchInstanceGeneralSettings,
  PatchInstanceExperimentalSettings,
} from "@paperclipai/shared";
import { api } from "./client";

/** Instance task drain: new runs are held, running ones finish (`/api/instance/task-drain`). */
export type TaskDrainStatus = {
  draining: boolean;
  startedAt: string | null;
  expiresAt: string | null;
  activeRuns: number;
  pendingWakes: number;
  quiescent: boolean;
  ownerId?: string;
};

export const instanceSettingsApi = {
  get: () =>
    api.get<InstanceSettings>("/instance/settings"),
  update: (patch: PatchInstanceSettings) =>
    api.patch<InstanceSettings>("/instance/settings", patch),
  getGeneral: () =>
    api.get<InstanceGeneralSettings>("/instance/settings/general"),
  updateGeneral: (patch: PatchInstanceGeneralSettings) =>
    api.patch<InstanceGeneralSettings>("/instance/settings/general", patch),
  getExperimental: () =>
    api.get<InstanceExperimentalSettingsWithManaged>("/instance/settings/experimental"),
  updateExperimental: (patch: PatchInstanceExperimentalSettings) =>
    api.patch<InstanceExperimentalSettingsWithManaged>("/instance/settings/experimental", patch),
  getTaskDrain: () =>
    api.get<TaskDrainStatus>("/instance/task-drain"),
  startTaskDrain: (ttlMs: number | null) =>
    api.post<TaskDrainStatus>("/instance/task-drain", { ttlMs }),
  stopTaskDrain: () =>
    api.delete<{ wasActive: boolean }>("/instance/task-drain"),
};
