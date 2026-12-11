import type { PluginCapability } from "@paperclipai/plugin-sdk";
import { mentionWakeFeature } from "./mention-wake/index.js";
import type { WorkerFeature } from "./types.js";

/** All worker features. Add a new feature here and document it in docs/features/. */
export const workerFeatures: readonly WorkerFeature[] = [mentionWakeFeature];

/** Capabilities of all worker features, without duplicates, in a stable order. */
export function workerFeatureCapabilities(
  features: readonly WorkerFeature[] = workerFeatures,
): PluginCapability[] {
  return [...new Set(features.flatMap((feature) => feature.capabilities))];
}
