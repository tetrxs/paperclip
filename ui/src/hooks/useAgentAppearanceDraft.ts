import { useState } from "react";
import { agentAppearanceSchema, randomAgentAppearance } from "@paperclipai/shared";

/** Non-secret visual identity, retained across navigation and company changes. */
export function useAgentAppearanceDraft(draftKey: string) {
  const key = `paperclip.agent-appearance.${draftKey}`;
  function readDraft() {
    try {
      const stored = agentAppearanceSchema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
      // Drafts saved before the default avatar have none; they get a fresh one below.
      if (stored.success && (stored.data.built || stored.data.customAvatarAssetId)) return stored.data;
    } catch { /* Storage can be unavailable; retain the in-memory assignment. */ }
    const value = randomAgentAppearance();
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* In-memory draft still works. */ }
    return value;
  }
  const [draft, setDraft] = useState(() => ({ key, appearance: readDraft() }));
  if (draft.key !== key) setDraft({ key, appearance: readDraft() });
  return { appearance: draft.appearance, clear() { try { sessionStorage.removeItem(key); } catch { /* Best effort. */ } } };
}
