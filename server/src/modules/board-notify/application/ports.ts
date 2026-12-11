import type { NotifyEvent, NotifyKind } from "../domain/classify.js";
import type { NotifyMessageContext } from "../domain/message.js";

/** Kinds without a stored switch count as on. */
export type NotifyPreferences = Partial<Record<NotifyKind, boolean>>;

/** Where a person receives messages. Discord DMs first; other channels can follow. */
export interface DeliveryTarget {
  channel: "discord_dm";
  endpointId: string;
  externalUserId: string;
}

export interface BoardNotifyPorts {
  defaultRecipient(companyId: string): Promise<string | null>;
  readPreferences(companyId: string, userId: string): Promise<NotifyPreferences>;
  resolveTarget(companyId: string, userId: string): Promise<DeliveryTarget | null>;
  readContext(event: NotifyEvent): Promise<Omit<NotifyMessageContext, "baseUrl">>;
  send(target: DeliveryTarget, text: string): Promise<void>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
  now(): number;
  /** Runs a held message later; defaults to a timer. */
  later?(ms: number, run: () => void): void;
  baseUrl: string | null;
}
