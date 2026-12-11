import { definePlugin, runWorker } from "@paperclipai/plugin-sdk";
import { workerFeatures } from "./features/index.js";

// The Live tab needs no worker: its UI reads run logs through the Paperclip API
// with the viewer's session (ADR 0001). The worker only hosts the features in
// src/features/ (ADR 0002).
const plugin = definePlugin({
  async setup(ctx) {
    for (const feature of workerFeatures) {
      await feature.setup(ctx);
    }
    ctx.logger.info("Live plugin worker started", { features: workerFeatures.map((feature) => feature.id) });
  },

  async onHealth() {
    return { status: "ok", message: "Plugin worker is running" };
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
