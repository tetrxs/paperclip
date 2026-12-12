import type { BuiltAvatarStyle } from "@paperclipai/shared";
import { api } from "./client";

export interface BuiltAvatarPart { key: string; kind: "choice" | "color"; values: string[] }
export interface BuiltAvatarStyleInfo { id: BuiltAvatarStyle; label: string; creator: string; license: string; licenseUrl: string | null; parts: BuiltAvatarPart[] }

export const agentAvatarsApi = {
  styles: () => api.get<{ styles: BuiltAvatarStyleInfo[] }>("/agent-avatar-styles"),
};
