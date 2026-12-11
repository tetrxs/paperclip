import type { WorkerFeature } from "../types.js";
import { handleCommentCreated } from "./handler.js";
import { WakeHistory } from "./history.js";
import { DEFAULT_LIMITS } from "./policy.js";

/**
 * Wakes agents that are mentioned in an issue comment. Decisions and limits:
 * docs/adr/0002-erwaehnungen-wecken-agenten.md, usage: docs/features/mention-wake.md.
 */
export const mentionWakeFeature: WorkerFeature = {
  id: "mention-wake",
  capabilities: [
    "events.subscribe",
    "issues.read",
    "issue.comments.read",
    "issue.comments.create",
    "agents.read",
    "agents.invoke",
  ],
  setup(ctx) {
    const deps = { history: new WakeHistory(), limits: DEFAULT_LIMITS, now: () => Date.now() };
    ctx.events.on("issue.comment.created", (event) => handleCommentCreated(ctx, event, deps));
  },
};
