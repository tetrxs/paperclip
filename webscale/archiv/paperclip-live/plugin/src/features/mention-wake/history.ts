const HOUR_MS = 60 * 60 * 1000;

interface IssueRecord {
  lastWakeByAgent: Map<string, number>;
  wakeTimes: number[];
  limitNoticeSent: boolean;
}

/**
 * Remembers recent mention wakes per issue, in memory.
 *
 * A worker restart clears it. That only resets the cooldowns, it never wakes
 * anyone on its own. See ADR 0002, decision 4.
 */
export class WakeHistory {
  private readonly issues = new Map<string, IssueRecord>();

  snapshot(issueId: string, now: number): { lastWakeByAgent: ReadonlyMap<string, number>; wakesLastHour: number } {
    const record = this.record(issueId, now);
    return { lastWakeByAgent: record.lastWakeByAgent, wakesLastHour: record.wakeTimes.length };
  }

  recordWake(issueId: string, agentId: string, now: number): void {
    const record = this.record(issueId, now);
    record.lastWakeByAgent.set(agentId, now);
    record.wakeTimes.push(now);
  }

  /** True only the first time it is called for an issue. */
  claimLimitNotice(issueId: string, now: number): boolean {
    const record = this.record(issueId, now);
    if (record.limitNoticeSent) return false;
    record.limitNoticeSent = true;
    return true;
  }

  private record(issueId: string, now: number): IssueRecord {
    let record = this.issues.get(issueId);
    if (!record) {
      record = { lastWakeByAgent: new Map(), wakeTimes: [], limitNoticeSent: false };
      this.issues.set(issueId, record);
    }
    record.wakeTimes = record.wakeTimes.filter((time) => now - time < HOUR_MS);
    if (record.wakeTimes.length === 0) record.limitNoticeSent = false;
    return record;
  }
}
