import { useState } from "react";
import { Lightbulb, Trash2 } from "lucide-react";
import type { FederationLearning } from "../api/federation";
import { timeAgo } from "../lib/timeAgo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const LEARNING_MAX_LENGTH = 500;

export interface FederationLearningsProps {
  partnerName: string;
  learnings: FederationLearning[];
  /** False while the link is paused or removed: the list stays readable. */
  canWrite: boolean;
  pending: boolean;
  onAdd: (text: string) => void;
  onRemove: (learning: FederationLearning) => void;
}

/**
 * Lessons both sides of a partner link share. Every agent of the project reads
 * them in its task prompt; nobody is woken when one is added.
 */
export function FederationLearnings({ partnerName, learnings, canWrite, pending, onAdd, onRemove }: FederationLearningsProps) {
  const [text, setText] = useState("");
  const trimmed = text.trim();
  const submit = () => {
    if (!trimmed || trimmed.length > LEARNING_MAX_LENGTH) return;
    onAdd(trimmed);
    setText("");
  };
  return (
    <div className="grid gap-2" data-federation-learnings>
      <div className="grid gap-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shared learnings</h3>
        <p className="text-xs text-muted-foreground">
          What one side learns, the other side's agents know too: every agent here and at {partnerName} reads these in its next task. Agents add their own.
        </p>
      </div>
      {learnings.length > 0 ? (
        <ul className="grid gap-1">
          {learnings.map((learning) => (
            <li key={learning.id} className="flex min-w-0 items-start gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-accent/50">
              <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="whitespace-pre-wrap break-words">{learning.text}</span>
                <span className="text-xs text-muted-foreground">
                  {learning.authorName} · {learning.origin === "local" ? "here" : partnerName} · {timeAgo(learning.createdAt)}
                </span>
              </div>
              {learning.origin === "local" ? (
                <Button size="icon-xs" variant="ghost" disabled={pending} onClick={() => onRemove(learning)} aria-label={`Take back learning: ${learning.text.slice(0, 40)}`}>
                  <Trash2 />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Nothing shared yet.</p>
      )}
      {canWrite ? (
        <div className="grid gap-1.5">
          <Textarea value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={LEARNING_MAX_LENGTH}
            placeholder={`A pitfall, a decision, a convention ${partnerName} should know`} aria-label={`New learning for ${partnerName}`}
            onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit(); }} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">{trimmed.length}/{LEARNING_MAX_LENGTH} · no secrets</span>
            <Button size="sm" variant="outline" disabled={pending || !trimmed} onClick={submit}>Share</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
