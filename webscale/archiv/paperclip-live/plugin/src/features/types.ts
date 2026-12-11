import type { PluginCapability, PluginContext } from "@paperclipai/plugin-sdk";

/**
 * A worker-side feature of the plugin.
 *
 * Each feature lives in its own folder under `src/features/<id>/`, declares the
 * capabilities it needs and registers its handlers in `setup`. The manifest
 * collects the capabilities of all features, the worker calls `setup` of all
 * features. See `docs/features/README.md`.
 */
export interface WorkerFeature {
  /** Stable id, equal to the folder name. */
  readonly id: string;
  /** Host capabilities this feature needs. Every entry needs a security review. */
  readonly capabilities: readonly PluginCapability[];
  /** Registers handlers on the plugin context. Must not throw for normal host data. */
  setup(ctx: PluginContext): Promise<void> | void;
}
