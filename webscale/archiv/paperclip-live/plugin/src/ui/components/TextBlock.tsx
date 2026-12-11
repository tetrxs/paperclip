import type { NoticeEvent, TextEvent } from "../model/events.js";

/** Intermediate text of the agent, as a thin line on the left (decision 11.12.2026). Plain text, no HTML. */
export function TextBlock({ event }: { event: TextEvent }) {
  return <p className="say">{event.text}</p>;
}

export function Notice({ event }: { event: NoticeEvent }) {
  return <div className="note">{event.text}</div>;
}
