import { fetchRunLog, type LogPage } from "../data/api.js";
import { createNdjsonBuffer } from "../data/ndjson.js";
import type { LiveEvent, NoticeEvent } from "../model/events.js";
import { createRunParser } from "../model/parse.js";
import type { PollStep } from "./poller.js";

/** Logs above this size open with only their tail (plan, task 5). */
export const TAIL_BYTES = 2_000_000;
export const OLDER_ENTRIES_NOTICE = "Ältere Einträge sind ausgeblendet, damit die Seite bedienbar bleibt.";

export type FetchLog = (offset: number, options: { alignStartToRecord?: boolean; signal?: AbortSignal }) => Promise<LogPage>;

export interface RunLogLoader {
  /** One polling step: fetches the next page and parses it. */
  step(signal: AbortSignal): Promise<PollStep>;
  events(): LiveEvent[];
  truncated(): boolean;
}

/**
 * Loads one run log page by page. A running run keeps polling for new bytes.
 * A finished run reads until its end and stops.
 */
export function createRunLogLoader(
  runId: string,
  options: { active: () => boolean; logBytes: number | null; fetchLog?: FetchLog },
): RunLogLoader {
  const fetchLog: FetchLog = options.fetchLog ?? ((offset, opts) => fetchRunLog(runId, offset, fetch, opts));
  const buffer = createNdjsonBuffer();
  const parser = createRunParser();
  const startTail = (options.logBytes ?? 0) > TAIL_BYTES;
  let offset = startTail ? (options.logBytes as number) - TAIL_BYTES : 0;
  let first = true;

  return {
    async step(signal) {
      const align = first && startTail;
      const page = await fetchLog(offset, { alignStartToRecord: align || undefined, signal });
      first = false;
      const advanced = page.nextOffset > offset;
      offset = Math.max(offset, page.nextOffset);
      if (page.content) parser.push(buffer.push(page.content));
      const active = options.active();
      if (advanced && page.content) {
        const known = options.logBytes;
        if (active) return "again";
        return known === null || offset < known ? "again" : "stop";
      }
      return active ? "wait" : "stop";
    },
    events() {
      const events = parser.events();
      if (!startTail) return events;
      const notice: NoticeEvent = { kind: "notice", id: "notice-older", ts: "", text: OLDER_ENTRIES_NOTICE };
      return [notice, ...events];
    },
    truncated() {
      return startTail;
    },
  };
}
