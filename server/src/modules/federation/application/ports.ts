import type { FederationMessageBody, FederationPeerAgent } from "../domain/federation.js";

export type LinkStatus = "invited" | "active" | "paused" | "removed";

export interface FederationLink {
  id: string;
  companyId: string;
  projectId: string;
  name: string;
  shortCode: string;
  status: LinkStatus;
  peerStatus: string | null;
  selfUrl: string;
  peerUrl: string | null;
  peerLinkId: string | null;
  peerCompanyName: string | null;
  peerProjectName: string | null;
  localPublicKey: string;
  localPrivateKeySealed: string;
  peerPublicKey: string | null;
  inviteSecretHash: string | null;
  inviteExpiresAt: Date | null;
  sharedAgentIds: string[];
  peerAgents: FederationPeerAgent[];
  reachability: string;
  lastContactAt: Date | null;
  lastError: string | null;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type MessageKind = "message" | "roster" | "pause" | "unlink" | "status" | "reach" | "learning";

/** A lesson shared on a link; `local` was written on this side. */
export interface FederationLearning {
  id: string;
  companyId: string;
  linkId: string;
  origin: "local" | "peer";
  text: string;
  authorName: string;
  authorAgentId: string | null;
  authorUserId: string | null;
  createdAt: Date;
  removedAt: Date | null;
}

export interface FederationMessage {
  id: string;
  companyId: string;
  linkId: string;
  direction: "out" | "in";
  kind: MessageKind;
  conversationId: string | null;
  hop: number;
  fromAgentId: string | null;
  toAgentId: string | null;
  body: FederationMessageBody;
  status: string;
  attempts: number;
  nextAttemptAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  deliveredAt: Date | null;
}

export interface FederationConversation {
  id: string;
  companyId: string;
  linkId: string;
  issueId: string | null;
  localAgentId: string | null;
  remoteAgentId: string | null;
  hops: number;
  pausedAt: Date | null;
}

/** A local agent that stands in for an agent of the other server. */
export interface StandIn {
  id: string;
  companyId: string;
  name: string;
  status: string;
  linkId: string;
  remoteAgentId: string;
}

export interface LocalAgent {
  id: string;
  companyId: string;
  name: string;
  title: string | null;
  role: string;
  icon: string | null;
  status: string;
  adapterType: string;
  appearance?: unknown;
  capabilities?: string | null;
}

/** What a stand-in shows of the agent it stands for, and under which partner name. */
export interface StandInLook {
  title: string | null;
  remoteName: string;
  partnerName: string;
  appearance: unknown;
  description: string | null;
}

export interface FederationStore {
  createLink(row: Omit<FederationLink, "createdAt" | "updatedAt" | "lastContactAt" | "lastError" | "peerStatus"> & Partial<Pick<FederationLink, "lastContactAt">>): Promise<FederationLink>;
  getLink(id: string): Promise<FederationLink | null>;
  getLinkByInviteHash(hash: string): Promise<FederationLink | null>;
  listLinks(companyId: string, projectId?: string): Promise<FederationLink[]>;
  updateLink(id: string, patch: Partial<FederationLink>): Promise<FederationLink | null>;

  getConversation(linkId: string, id: string): Promise<FederationConversation | null>;
  findConversationByIssue(linkId: string, issueId: string): Promise<FederationConversation | null>;
  /** Conversations of this company whose issue is the given one, any link. */
  conversationsForIssue(companyId: string, issueId: string): Promise<FederationConversation[]>;
  /** Direction of the conversation's latest message (`in`: the partner wrote last), or null. */
  lastMessageDirection(linkId: string, conversationId: string): Promise<"in" | "out" | null>;
  createConversation(row: Omit<FederationConversation, "pausedAt"> & { pausedAt?: Date | null }): Promise<FederationConversation>;
  updateConversation(linkId: string, id: string, patch: Partial<Pick<FederationConversation, "issueId" | "hops" | "pausedAt">>): Promise<void>;

  /** False when a message with this id is already stored (replay). */
  insertMessage(row: Omit<FederationMessage, "createdAt" | "deliveredAt" | "attempts" | "nextAttemptAt" | "lastError"> & { nextAttemptAt?: Date | null }): Promise<boolean>;
  dueOutgoing(linkId: string, now: Date, limit: number): Promise<FederationMessage[]>;
  /** Pending outgoing messages for the link, due or not (for piggyback replies). */
  pendingOutgoing(linkId: string, limit: number): Promise<FederationMessage[]>;
  markDelivered(linkId: string, ids: string[], now: Date): Promise<void>;
  /** Forgets an incoming message whose handling failed, so a resend is handled again. */
  forgetIncoming(linkId: string, id: string): Promise<void>;
  markRetry(linkId: string, ids: string[], error: string, nextAttemptAt: Date): Promise<void>;
  countMessagesSince(linkId: string, direction: "out" | "in", since: Date): Promise<number>;
  recentMessages(linkId: string, limit: number): Promise<FederationMessage[]>;
  /** Links we push to that have pending outgoing messages, with the earliest due time. */
  pendingLinks(): Promise<Array<{ linkId: string; nextAttemptAt: Date | null }>>;
  /** Handed to a fetching side, not yet acknowledged: offered again at `nextAttemptAt`. */
  markOffered(linkId: string, ids: string[], nextAttemptAt: Date): Promise<void>;
  /** Makes every pending outgoing message of the link due now. */
  rescheduleOutgoing(linkId: string, now: Date): Promise<void>;
  /** Links on which this side fetches its messages (cannot be reached). */
  listPullingLinks(): Promise<string[]>;
  /** Links this side delivers to by pushing (it reaches the other side). */
  listPushingLinks(): Promise<string[]>;
  /**
   * Open invites, and links whose own address is a relay mailbox: this side may
   * fetch from a mailbox for them.
   */
  listRelayedLinks(now: Date): Promise<Array<{ id: string; status: string; selfUrl: string; localPrivateKeySealed: string }>>;

  /** False when a learning with this id is already stored on the link. */
  insertLearning(row: Omit<FederationLearning, "removedAt">): Promise<boolean>;
  /** Live learnings of the links, newest first. */
  listLearnings(linkIds: string[], limit: number): Promise<FederationLearning[]>;
  getLearning(linkId: string, id: string): Promise<FederationLearning | null>;
  removeLearning(linkId: string, id: string, at: Date): Promise<void>;
  countLearnings(linkId: string): Promise<number>;

  listStandIns(companyId: string, linkId?: string): Promise<StandIn[]>;
  getAgents(companyId: string, ids: string[]): Promise<LocalAgent[]>;
  listCompanyAgents(companyId: string): Promise<LocalAgent[]>;
  companyName(companyId: string): Promise<string>;
  project(projectId: string): Promise<{ id: string; companyId: string; name: string } | null>;
}

export interface IssueSnapshot {
  id: string;
  companyId: string;
  projectId: string | null;
  identifier: string | null;
  title: string;
  status: string;
  assigneeAgentId: string | null;
  /** `federation` for a conversation issue this side created for a partner's message. */
  originKind: string;
  /** Agent chat: the agent and the person the chat belongs to. */
  conversationAgentId?: string | null;
  conversationUserId?: string | null;
}

export interface CommentSnapshot {
  id: string;
  issueId: string;
  body: string;
  authorAgentId: string | null;
  authorUserId: string | null;
  attachmentIds: string[];
  /** Name of the person who wrote it, when a person did. */
  authorUserName?: string | null;
  /** Written by Paperclip itself (a system notice, or no author at all): never forwarded. */
  system: boolean;
}

export interface AttachmentFile {
  name: string;
  contentType: string;
  bytes: Buffer;
}

/** What the module needs from the rest of the server. `app.ts` passes the real services. */
export interface FederationHost {
  now(): Date;
  /** HTTP POST of a JSON body; returns status and parsed JSON. */
  post(url: string, body: string, headers: Record<string, string>): Promise<{ status: number; json: unknown }>;
  seal(secret: string): string;
  unseal(sealed: string): string;

  readIssue(issueId: string): Promise<IssueSnapshot | null>;
  readComment(commentId: string): Promise<CommentSnapshot | null>;
  createIssue(input: { companyId: string; projectId: string; title: string; description: string; assigneeAgentId: string | null; createdByAgentId: string }): Promise<IssueSnapshot>;
  /** Open tasks of an agent in a project that are in progress (not conversations with a partner). */
  workingIssues(input: { companyId: string; projectId: string; agentId: string }): Promise<IssueSnapshot[]>;
  /** Writes a comment as the stand-in and publishes `issue.comment_added`. */
  addComment(input: { companyId: string; issueId: string; body: string; authorAgentId: string; attachmentIds?: string[] }): Promise<{ id: string }>;
  /** A note from Paperclip itself (not from a person or an agent), shown as a system notice. */
  addNotice(input: { companyId: string; issueId: string; title: string; body: string }): Promise<{ id: string }>;
  /** A closed conversation issue gets a new message from the partner: open it again (to `todo`). */
  reopenIssue(input: { companyId: string; issueId: string }): Promise<void>;
  /** Wakes an agent to read a new comment in an issue. */
  wakeAgent(input: { companyId: string; agentId: string; issueId: string; commentId: string }): Promise<void>;
  readAttachment(companyId: string, attachmentId: string): Promise<AttachmentFile | null>;
  storeAttachment(input: { companyId: string; issueId: string; file: AttachmentFile; agentId: string }): Promise<string>;

  hireStandIn(input: { companyId: string; name: string; linkId: string; remoteAgentId: string; icon: string | null } & StandInLook): Promise<string>;
  /** The partner changed how an agent looks, or this side renamed the partner. */
  refreshStandIn(agentId: string, look: StandInLook): Promise<void>;
  renameStandIn(agentId: string, name: string): Promise<void>;
  retireStandIn(agentId: string): Promise<void>;

  /** Activity log for mutations made by people through the routes. */
  logActivity(input: { companyId: string; actorUserId: string | null; action: string; entityId: string; details: Record<string, unknown> }): Promise<void>;
  /** Tells the delivery worker that the link has messages to send. */
  notifyOutbox(linkId: string): void;
  /** Is a Paperclip answering at this address? Short timeout. */
  probe(url: string): Promise<boolean>;
  /** Links were added, removed or changed how they are reached: the fetch loops follow. */
  linksChanged(): void;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}
