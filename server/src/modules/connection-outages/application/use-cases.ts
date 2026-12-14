import { decideOutage } from "../domain/outages.js";
import type { OutagePorts } from "./ports.js";

/**
 * Follows each finished tool call: the first connection failure opens an
 * outage and tells the person once, later failures add to it, and the next
 * successful call or passing health check closes it.
 */
export function createConnectionOutages(ports: OutagePorts) {
  async function observeCall(invocationId: string): Promise<void> {
    const call = await ports.readCall(invocationId);
    if (!call) return;
    const open = await ports.findOpen(call.connectionId);
    const decision = decideOutage(call, open !== null);
    const at = ports.now();
    if (decision === "record" && open) {
      await ports.recordFailure(open.id, call, at);
      return;
    }
    if (decision === "close" && open) {
      await ports.close(open.id, at);
      ports.log("info", "connection outage closed", { connectionId: call.connectionId, outageId: open.id });
      return;
    }
    if (decision !== "open") return;
    const opened = await ports.open(call, at);
    if (!opened) {
      // Another call opened it at the same moment; count this failure there.
      const existing = await ports.findOpen(call.connectionId);
      if (existing) await ports.recordFailure(existing.id, call, at);
      return;
    }
    ports.log("warn", "connection outage opened", { connectionId: call.connectionId, outageId: opened.id, errorCode: call.errorCode });
    if (!(await ports.markNotified(opened.id, at))) return;
    await ports.notifyOpened(opened).catch((error) => ports.log("warn", "connection outage not told", {
      outageId: opened.id, detail: error instanceof Error ? error.message : String(error),
    }));
  }

  /**
   * A passing health check closes the outage. Agents skip a connection while
   * its outage is open, so without this no call would ever close it.
   */
  async function connectionRecovered(connectionId: string): Promise<void> {
    const open = await ports.findOpen(connectionId);
    if (!open) return;
    await ports.close(open.id, ports.now());
    ports.log("info", "connection outage closed by health check", { connectionId, outageId: open.id });
  }

  return { observeCall, connectionRecovered, listOpen: ports.listOpen };
}
