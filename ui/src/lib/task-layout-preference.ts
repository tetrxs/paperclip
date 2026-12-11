/** List or Kanban board on the Tasks page. */
export type TaskLayout = "list" | "board";

/** The Tasks page opens as a Kanban board until the person picks the list. */
export const DEFAULT_TASK_LAYOUT: TaskLayout = "board";

export function taskLayoutStorageKey(companyId: string | null | undefined): string {
  return `paperclip:coordinator-task-layout:v1:${encodeURIComponent(companyId ?? "")}`;
}

export function loadTaskLayout(key: string): TaskLayout {
  try {
    const saved = localStorage.getItem(key);
    return saved === "list" || saved === "board" ? saved : DEFAULT_TASK_LAYOUT;
  } catch {
    return DEFAULT_TASK_LAYOUT;
  }
}

export function saveTaskLayout(key: string, layout: TaskLayout): void {
  try {
    localStorage.setItem(key, layout);
  } catch {
    // Storage can be unavailable (private mode, quota); the choice then lasts for this page only.
  }
}
