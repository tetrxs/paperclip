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

/** Where the channel put a sent message; null ids when it did not say. */
export interface SentMessage {
  channelId: string;
  messageId: string | null;
}

export interface SendOptions {
  /** One-click answers; `customId` names the question and the answer. */
  buttons?: { customId: string; label: string }[];
}

/** A sent message, kept so a reply or a button click can find its task. */
export interface SentRecord {
  companyId: string;
  endpointId: string;
  recipientUserId: string;
  providerChannelId: string;
  providerMessageId: string;
  kind: NotifyKind;
  issueId: string | null;
  interactionId: string | null;
  optionIds: string[];
}

export interface BoardNotifyPorts {
  defaultRecipient(companyId: string): Promise<string | null>;
  readPreferences(companyId: string, userId: string): Promise<NotifyPreferences>;
  resolveTarget(companyId: string, userId: string): Promise<DeliveryTarget | null>;
  readContext(event: NotifyEvent): Promise<Omit<NotifyMessageContext, "baseUrl">>;
  send(target: DeliveryTarget, text: string, options?: SendOptions): Promise<SentMessage | void>;
  /** Keeps a sent message for answers; without it, answers from the channel are not possible. */
  recordSent?(record: SentRecord): Promise<void>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
  now(): number;
  /** Runs a held message later; defaults to a timer. */
  later?(ms: number, run: () => void): void;
  baseUrl: string | null;
}
