// Timing for the Live tab (ADR 0001, decision 3): poll while there is
// something to wait for, pause while the browser tab is hidden, back off on
// errors and stop on unmount.

export type PollStep = "again" | "wait" | "stop";

export interface PollerOptions {
  intervalMs: number;
  maxBackoffMs?: number;
  /** Called with the delay before the next try after an error, or null after a success. */
  onRetry?: (delayMs: number | null) => void;
  onError?: (error: unknown) => void;
  doc?: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener"> | null;
}

export interface Poller {
  stop(): void;
  /** Runs the task now, for example after the person pressed "Erneut laden". */
  poke(): void;
}

/**
 * Runs task repeatedly. The task returns "again" to run right away (more pages
 * are waiting), "wait" to run again after intervalMs, or "stop" when done.
 */
export function startPoller(task: (signal: AbortSignal) => Promise<PollStep>, options: PollerOptions): Poller {
  const maxBackoff = options.maxBackoffMs ?? 30000;
  const doc = options.doc === undefined ? (typeof document === "undefined" ? null : document) : options.doc;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;
  let stopped = false;
  let running = false;
  let waitingForVisible = false;
  let failures = 0;

  const hidden = () => doc?.visibilityState === "hidden";

  const schedule = (delay: number) => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, delay);
  };

  async function run() {
    timer = null;
    if (stopped || running) return;
    if (hidden()) {
      waitingForVisible = true;
      return;
    }
    running = true;
    controller = new AbortController();
    try {
      const step = await task(controller.signal);
      if (stopped) return;
      if (failures > 0) options.onRetry?.(null);
      failures = 0;
      if (step === "again") schedule(0);
      else if (step === "wait") schedule(options.intervalMs);
    } catch (error) {
      if (stopped) return;
      failures += 1;
      const delay = Math.min(options.intervalMs * 2 ** (failures - 1), maxBackoff);
      options.onError?.(error);
      options.onRetry?.(delay);
      schedule(delay);
    } finally {
      running = false;
      controller = null;
    }
  }

  const onVisibility = () => {
    if (!hidden() && waitingForVisible) {
      waitingForVisible = false;
      schedule(0);
    }
  };
  doc?.addEventListener("visibilitychange", onVisibility);
  schedule(0);

  return {
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      controller?.abort();
      doc?.removeEventListener("visibilitychange", onVisibility);
    },
    poke() {
      failures = 0;
      schedule(0);
    },
  };
}
