import type { BackgroundJobStatus } from "../domain/jobs.js";

export interface BackgroundJobRecord {
  id: string;
  companyId: string;
  issueId: string;
  agentId: string | null;
  startedByRunId: string | null;
  command: string;
  cwd: string;
  status: BackgroundJobStatus;
  timeoutSec: number;
  exitCode: number | null;
  outputTail: string | null;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

export interface NewBackgroundJob {
  companyId: string;
  issueId: string;
  agentId: string | null;
  startedByRunId: string | null;
  command: string;
  cwd: string;
  timeoutSec: number;
}

export interface ProcessEnd {
  exitCode: number | null;
  timedOut: boolean;
  /** The whole output or its end; the use case keeps the tail. */
  output: string;
}

export interface BackgroundJobStore {
  insert(job: NewBackgroundJob): Promise<BackgroundJobRecord>;
  listQueued(): Promise<BackgroundJobRecord[]>;
  countRunning(): Promise<number>;
  listRunning(): Promise<BackgroundJobRecord[]>;
  /** Claims a queued job for start; false when another start won. */
  markRunning(id: string, startedAt: Date): Promise<boolean>;
  recordProcess(id: string, input: { pid: number | null; logPath: string | null }): Promise<void>;
  /** Ends a queued or running job; null when it had ended already. */
  markFinished(id: string, input: { status: BackgroundJobStatus; exitCode: number | null; outputTail: string; finishedAt: Date }): Promise<BackgroundJobRecord | null>;
  get(id: string): Promise<BackgroundJobRecord | null>;
  readIssue(issueId: string): Promise<{ companyId: string; status: string; assigneeAgentId: string | null } | null>;
}

export interface BackgroundJobRunner {
  /** Starts the process; `onEnd` is called once when it ends. */
  start(job: BackgroundJobRecord, onEnd: (end: ProcessEnd) => void): Promise<{ pid: number | null; logPath: string | null }>;
}

export interface BackgroundJobPorts extends BackgroundJobStore, BackgroundJobRunner {
  wakeAssignee(input: {
    companyId: string;
    issueId: string;
    agentId: string;
    job: { id: string; command: string; status: BackgroundJobStatus; exitCode: number | null; outputTail: string };
  }): Promise<void>;
  maxRunningJobs(): number;
  now(): Date;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}
