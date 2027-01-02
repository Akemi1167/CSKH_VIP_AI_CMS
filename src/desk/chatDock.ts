import { useSyncExternalStore } from "react";
import { deskLang } from "./language.tsx";
import { withRead } from "../readMark.ts";
import type { LiveChatMessage, LiveChatTask, LiveTaskAiState } from "./staffChat.ts";
import { reportTaskRead } from "./inboxWatch.ts";

export type DockMessage = { id: string; sender_type: string; body: string; created_at: string; has_image?: boolean; image_url?: string; read_at?: string | null };

export type DockTask = {
  id: string;
  status: string;
  version: number;
  customer_ref: string;
  channel: string;
  assignee_user_id?: string | null;
  assignee_name?: string | null;
  client_ip?: string | null;
  client_country?: string | null;
  ai_enabled?: boolean;
  ai_handoff_reason?: string | null;
  ai_handoff_at?: string | null;
  member?: { id?: string | null; game_account?: string | null; display_name?: string | null; site?: string | null } | null;
  messages: DockMessage[];
  older_cursor?: string | null;
  has_more?: boolean;
};

export type DockWindow = {
  task: DockTask;
  expanded: boolean;
  draft: string;
  unread: number;
  alert?: boolean;
};

const MAX_WINDOWS = 6;
const MAX_EXPANDED = 3;

let snapshot: DockWindow[] = [];
let focusedDockId: string | null = null;
const listeners = new Set<() => void>();

function commit(next: DockWindow[]): void {
  snapshot = fit(next).slice(0, MAX_WINDOWS);
  for (const listener of listeners) {
    listener();
  }
}

function fit(next: DockWindow[]): DockWindow[] {
  let kept = 0;
  return next.map((window) => {
    if (!window.expanded) {
      return window;
    }
    kept += 1;
    if (kept <= MAX_EXPANDED) {
      return window;
    }
    return { ...window, expanded: false };
  });
}

export function useChatDock(): DockWindow[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
    () => snapshot,
  );
}

export function openDockChat(task: DockTask, expanded = true): void {
  const current = snapshot.find((window) => window.task.id === task.id);
  const rest = snapshot.filter((window) => window.task.id !== task.id);
  commit([
    {
      task,
      expanded,
      draft: current?.draft ?? "",
      unread: expanded ? 0 : (current?.unread ?? 0),
    },
    ...rest,
  ]);
}

export function seedDockBubble(event: LiveChatMessage): void {
  if (snapshot.some((window) => window.task.id === event.task_id)) {
    applyDockLiveMessage(event);
    return;
  }
  commit([
    ...snapshot,
    {
      task: {
        id: event.task_id,
        status: event.task_status,
        version: event.version,
        customer_ref: event.customer_ref || (deskLang() === "zh" ? "客户" : "Khách"),
        channel: event.channel || "web_chat",
        client_ip: event.client_ip,
        client_country: event.client_country,
        ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
        ...(event.ai_handoff_reason !== undefined ? { ai_handoff_reason: event.ai_handoff_reason } : {}),
        messages: [{ id: event.message_id, sender_type: event.sender_type, body: event.body, created_at: event.created_at, has_image: event.has_image, image_url: event.image_url }],
      },
      expanded: false,
      draft: "",
      unread: event.sender_type === "customer" || event.ai_handoff === true ? 1 : 0,
      alert: (event.sender_type === "customer" || event.ai_handoff === true) && focusedDockId !== event.task_id,
    },
  ]);
}

export function rememberDockChat(task: DockTask): void {
  if (snapshot.some((window) => window.task.id === task.id)) {
    replaceDockTask(task);
    return;
  }
  openDockChat(task, false);
}

export function closeDockChat(id: string): void {
  commit(snapshot.filter((window) => window.task.id !== id));
}

export function noteDockFocus(id: string | null): void {
  focusedDockId = id;
  if (!id) {
    return;
  }
  const current = snapshot.find((window) => window.task.id === id);
  if (!current?.alert && current?.unread === 0) {
    return;
  }
  commit(snapshot.map((window) => (window.task.id === id ? { ...window, alert: false, unread: 0 } : window)));
}

export function setDockExpanded(id: string, expanded: boolean): void {
  if (expanded) {
    focusedDockId = id;
  }
  commit(
    snapshot.map((window) => (window.task.id === id ? { ...window, expanded, alert: expanded ? false : window.alert, unread: expanded ? 0 : window.unread } : window)),
  );
}

export function setDockDraft(id: string, draft: string): void {
  snapshot = snapshot.map((window) => (window.task.id === id ? { ...window, draft } : window));
  for (const listener of listeners) {
    listener();
  }
}

export function patchDockTask(id: string, patch: Partial<Pick<DockTask, "status" | "version" | "ai_enabled" | "ai_handoff_reason">>): void {
  commit(snapshot.map((window) => (window.task.id === id ? { ...window, task: { ...window.task, ...patch } } : window)));
}

export function prependDockMessages(id: string, older: DockMessage[], cursor: string | null, hasMore: boolean): void {
  commit(
    snapshot.map((window) => {
      if (window.task.id !== id) {
        return window;
      }
      const seen = new Set(window.task.messages.map((message) => message.id));
      const extra = older.filter((message) => !seen.has(message.id));
      return {
        ...window,
        task: {
          ...window.task,
          messages: [...extra, ...window.task.messages.filter((message) => !message.id.startsWith("preview-"))],
          older_cursor: cursor,
          has_more: hasMore,
        },
      };
    }),
  );
}

export function replaceDockTask(task: DockTask): void {
  commit(
    snapshot.map((window) => {
      if (window.task.id !== task.id) {
        return window;
      }
      const seen = new Set(task.messages.map((message) => message.id));
      const extra = window.task.messages.filter((message) => !seen.has(message.id) && !message.id.startsWith("preview-"));
      const messages = [...extra, ...task.messages].sort((left, right) => Date.parse(left.created_at) - Date.parse(right.created_at));
      const pageOldest = task.messages[0]?.created_at;
      const keptOlder = extra.some((message) => pageOldest && Date.parse(message.created_at) < Date.parse(pageOldest));
      return {
        ...window,
        task: {
          ...task,
          messages,
          older_cursor: keptOlder ? (window.task.older_cursor ?? null) : (task.older_cursor ?? window.task.older_cursor ?? null),
          has_more: keptOlder ? window.task.has_more === true : task.has_more === true,
        },
      };
    }),
  );
}

export function applyDockRecall(event: { message_id: string; task_id: string; version: number; body: string }): void {
  const index = snapshot.findIndex((window) => window.task.id === event.task_id);
  const window = index < 0 ? undefined : snapshot[index];
  if (!window) {
    return;
  }
  const next = snapshot.slice();
  next[index] = {
    ...window,
    task: {
      ...window.task,
      version: event.version || window.task.version,
      messages: window.task.messages.map((message) =>
        message.id === event.message_id ? { ...message, body: event.body, has_image: false, image_url: undefined } : message,
      ),
    },
  };
  commit(next);
}

export function applyDockLiveMessage(event: LiveChatMessage): void {
  const index = snapshot.findIndex((window) => window.task.id === event.task_id);
  if (index < 0) {
    return;
  }
  const window = snapshot[index];
  if (!window) {
    return;
  }
  const exists = window.task.messages.some((message) => message.id === event.message_id);
  const messages = exists
    ? window.task.messages
    : [...window.task.messages, { id: event.message_id, sender_type: event.sender_type, body: event.body, created_at: event.created_at, has_image: event.has_image, image_url: event.image_url }];
  const incoming = (event.sender_type === "customer" || (event.sender_type === "bot" && event.ai_handoff === true)) && !exists;
  if (event.sender_type === "customer" && !exists && window.expanded && document.hasFocus() && !document.hidden) {
    reportTaskRead(event.task_id);
  }
  const mine = focusedDockId === event.task_id;
  const next = snapshot.slice();
  next[index] = {
    ...window,
    alert: incoming && !mine ? true : mine ? false : window.alert,
    unread: mine ? 0 : incoming ? window.unread + 1 : window.unread,
    task: {
      ...window.task,
      status: event.task_status || window.task.status,
      version: event.version || window.task.version,
      customer_ref: event.customer_ref || window.task.customer_ref,
      channel: event.channel || window.task.channel,
      client_ip: event.client_ip || window.task.client_ip,
      client_country: event.client_country || window.task.client_country,
      ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
      ...(event.ai_handoff_reason !== undefined ? { ai_handoff_reason: event.ai_handoff_reason } : {}),
      messages,
    },
  };
  commit(next);
}

export function applyDockRead(taskId: string, messageIds: string[], readAt: string): void {
  commit(
    snapshot.map((window) =>
      window.task.id === taskId ? { ...window, task: { ...window.task, messages: withRead(window.task.messages, messageIds, readAt) } } : window,
    ),
  );
}

export function applyDockLiveTask(event: LiveChatTask): void {
  commit(
    snapshot.map((window) =>
      window.task.id === event.task_id
        ? {
            ...window,
            task: {
              ...window.task,
              status: event.status || window.task.status,
              version: event.version || window.task.version,
              customer_ref: event.customer_ref || window.task.customer_ref,
              channel: event.channel || window.task.channel,
              ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
              ...(event.ai_handoff_reason !== undefined ? { ai_handoff_reason: event.ai_handoff_reason } : {}),
            },
          }
        : window,
    ),
  );
}

export function applyDockAiState(event: LiveTaskAiState): void {
  commit(
    snapshot.map((window) =>
      window.task.id === event.task_id
        ? {
            ...window,
            task: {
              ...window.task,
              ai_enabled: event.ai_enabled,
              ai_handoff_reason: event.ai_handoff_reason,
            },
          }
        : window,
    ),
  );
}
