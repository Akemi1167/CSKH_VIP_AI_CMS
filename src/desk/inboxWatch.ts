import { useSyncExternalStore } from "react";
import { deskLang } from "./language.tsx";
import { api } from "../api.ts";
import { StaffChat, type LiveChatMessage, type LiveChatTask, type ReplyAck } from "./staffChat.ts";

const LIVE_CATCH_UP_MS = 30_000;
const DOWN_CATCH_UP_MS = 5_000;

export type UnreadChat = {
  taskId: string;
  customerRef: string;
  body: string;
  count: number;
};

type Snapshot = {
  count: number;
  byId: ReadonlyMap<string, UnreadChat>;
};

type BoardHandlers = {
  onStatus: (status: "connecting" | "live" | "down") => void;
  onMessage: (message: LiveChatMessage) => void;
  onRead: (event: { task_id: string; message_ids: string[]; read_at: string }) => void;
  onTask: (task: LiveChatTask) => void;
  onRecall?: (event: { message_id: string; task_id: string; version: number; body: string }) => void;
  onRefresh: () => void;
};

type TaskListItem = {
  id: string;
  customer_ref: string;
  last_message: { body: string; sender_type: string; created_at: string | null } | null;
};

const SEEN_KEY = "cskh.inbox-seen";
const BASE_TITLE = "CSKH VIP";
let baseTitle = BASE_TITLE;

export function setDeskChromeTitle(title: string): void {
  baseTitle = title;
  if (unread.size === 0) {
    document.title = title;
  }
}

const unread = new Map<string, UnreadChat>();
const verifyUnread = new Map<string, UnreadChat>();
const seenAt = new Map<string, number>();
const seenIds = new Set<string>();
const listeners = new Set<() => void>();
const boards = new Set<BoardHandlers>();

let snapshot: Snapshot = { count: 0, byId: unread };
let verifySnapshot: Snapshot = { count: 0, byId: verifyUnread };
const verifyListeners = new Set<() => void>();
let chat: StaffChat | null = null;
let status: "connecting" | "live" | "down" = "down";
let watchScope: "own" | "staff" | "team" = "own";
let catchUpTimer = 0;
let catchUpFlight = false;
let flashTimer = 0;
let flashOn = false;
let audio: AudioContext | null = null;
let originalIcon = "";
let focusVisible = false;
let focusTaskId: string | null = null;
let verifyFocusVisible = false;
let verifyFocusTaskId: string | null = null;
let lastChime = 0;

const RECENT_MS = 20_000;

export function useInboxUnread(): Snapshot {
  return useSyncExternalStore(subscribeInbox, getInboxSnapshot, getInboxSnapshot);
}

export function useVerifyUnread(): Snapshot {
  return useSyncExternalStore(subscribeVerify, getVerifySnapshot, getVerifySnapshot);
}

export function subscribeInbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getInboxSnapshot(): Snapshot {
  return snapshot;
}

function subscribeVerify(listener: () => void): () => void {
  verifyListeners.add(listener);
  return () => verifyListeners.delete(listener);
}

function getVerifySnapshot(): Snapshot {
  return verifySnapshot;
}

export function staffChatLive(): boolean {
  return chat?.live ?? false;
}

export function sendStaffReply(input: { task_id: string; version: number; body: string; care_note: string }): Promise<ReplyAck> {
  if (!chat) {
    return Promise.reject(new Error("offline"));
  }
  return chat.sendReply(input);
}

export function bindInboxBoard(handlers: BoardHandlers): () => void {
  boards.add(handlers);
  handlers.onStatus(status);
  return () => boards.delete(handlers);
}

export function setInboxFocus(visible: boolean, taskId: string | null): void {
  focusVisible = visible;
  focusTaskId = taskId;
  if (visible && taskId && document.hasFocus() && !document.hidden) {
    markInboxRead(taskId);
  }
}

export function setVerifyFocus(visible: boolean, taskId: string | null): void {
  verifyFocusVisible = visible;
  verifyFocusTaskId = taskId;
  if (visible && taskId && document.hasFocus() && !document.hidden) {
    markVerifyRead(taskId);
  }
}

export function reportTaskRead(taskId: string): void {
  void api(`/api/v1/tasks/${taskId}/read`, { method: "POST", body: {} }).catch(() => undefined);
}

export function markInboxRead(taskId: string): void {
  seenAt.set(taskId, Math.max(seenAt.get(taskId) ?? 0, Date.now()));
  saveSeen();
  if (!unread.delete(taskId)) {
    paintChrome();
    return;
  }
  publish();
}

export function markVerifyRead(taskId: string): void {
  seenAt.set(taskId, Math.max(seenAt.get(taskId) ?? 0, Date.now()));
  saveSeen();
  if (!verifyUnread.delete(taskId)) {
    return;
  }
  publishVerify();
}

export function askChatNotification(): void {
  if (!("Notification" in window) || Notification.permission !== "default") {
    return;
  }
  void Notification.requestPermission();
}

export function armAlertSound(): void {
  const Context = window.AudioContext;
  if (!Context) {
    return;
  }
  audio ??= new Context();
  void audio.resume();
}

export function startInboxWatch(scope: "own" | "staff" | "team" = "own"): void {
  watchScope = scope;
  if (chat) {
    return;
  }
  loadSeen();
  chat = new StaffChat({
    onStatus: (next) => {
      const becameLive = status !== "live" && next === "live";
      status = next;
      scheduleCatchUp();
      if (becameLive) {
        void catchUp();
      }
      for (const board of boards) {
        board.onStatus(next);
      }
    },
    onMessage: (event) => {
      noteCustomerMessage(event);
      if (event.sender_type === "customer" && focusVisible && focusTaskId === event.task_id && document.hasFocus() && !document.hidden) {
        reportTaskRead(event.task_id);
      }
      for (const board of boards) {
        board.onMessage(event);
      }
    },
    onRead: (event) => {
      for (const board of boards) {
        board.onRead(event);
      }
    },
    onTask: (event) => {
      for (const board of boards) {
        board.onTask(event);
      }
    },
    onRecall: (event) => {
      for (const board of boards) {
        board.onRecall?.(event);
      }
    },
  });
  chat.start();
  void catchUp();
  scheduleCatchUp();
  flashTimer = window.setInterval(paintChrome, 1_200);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
}

export function noteInboxRows(items: TaskListItem[]): void {
  if (items.length === 0) {
    return;
  }
  absorb(items);
}

export function stopInboxWatch(): void {
  chat?.stop();
  chat = null;
  window.clearInterval(catchUpTimer);
  window.clearInterval(flashTimer);
  document.removeEventListener("visibilitychange", onVisible);
  window.removeEventListener("focus", onVisible);
  baseTitle = BASE_TITLE;
  document.title = BASE_TITLE;
  restoreIcon();
}

function onVisible(): void {
  if (document.hidden || !document.hasFocus()) {
    return;
  }
  if (focusVisible && focusTaskId) {
    markInboxRead(focusTaskId);
  }
  if (verifyFocusVisible && verifyFocusTaskId) {
    markVerifyRead(verifyFocusTaskId);
  }
  paintChrome();
}

function noteCustomerMessage(event: LiveChatMessage): void {
  if (event.sender_type !== "customer") {
    return;
  }
  const at = moment(event.created_at);
  if (seenIds.has(event.message_id) || at <= (seenAt.get(event.task_id) ?? 0)) {
    seenIds.add(event.message_id);
    return;
  }
  seenIds.add(event.message_id);
  seenAt.set(event.task_id, at);
  saveSeen();
  const looking = event.verify
    ? verifyFocusVisible && verifyFocusTaskId === event.task_id && document.hasFocus() && !document.hidden
    : focusVisible && focusTaskId === event.task_id && document.hasFocus() && !document.hidden;
  if (looking || !isRecent(at)) {
    return;
  }
  const bucket = event.verify ? verifyUnread : unread;
  const previous = bucket.get(event.task_id);
  bucket.set(event.task_id, {
    taskId: event.task_id,
    customerRef: event.customer_ref || previous?.customerRef || guestName(),
    body: event.body,
    count: (previous?.count ?? 0) + 1,
  });
  if (event.verify) {
    publishVerify();
  } else {
    publish();
  }
  alertStaff(event.customer_ref || guestName(), event.body, event.task_id, event.verify ? "verify" : "inbox");
}

function absorb(items: TaskListItem[]): void {
  let changed = false;
  let alert: { name: string; body: string; taskId: string } | null = null;
  for (const row of items) {
    const at = moment(row.last_message?.created_at);
    const stored = seenAt.get(row.id);
    const customer = row.last_message?.sender_type === "customer" && Boolean(row.last_message.created_at);
    if (stored === undefined) {
      seenAt.set(row.id, at);
    } else if (at > stored) {
      seenAt.set(row.id, at);
    }
    if (!customer || at <= (stored ?? 0) || !isRecent(at)) {
      continue;
    }
    if (focusVisible && focusTaskId === row.id && document.hasFocus() && !document.hidden) {
      continue;
    }
    const previous = unread.get(row.id);
    unread.set(row.id, {
      taskId: row.id,
      customerRef: row.customer_ref || previous?.customerRef || guestName(),
      body: row.last_message?.body || newChatNotice(),
      count: (previous?.count ?? 0) + 1,
    });
    changed = true;
    alert = {
      name: row.customer_ref || guestName(),
      body: row.last_message?.body || newChatNotice(),
      taskId: row.id,
    };
  }
  saveSeen();
  if (changed) {
    publish();
  }
  if (alert) {
    alertStaff(alert.name, alert.body, alert.taskId, "inbox", false);
  }
}

function scheduleCatchUp(): void {
  window.clearInterval(catchUpTimer);
  catchUpTimer = window.setInterval(() => void catchUp(), status === "live" ? LIVE_CATCH_UP_MS : DOWN_CATCH_UP_MS);
}

async function catchUp(): Promise<void> {
  if (catchUpFlight) {
    return;
  }
  catchUpFlight = true;
  let result: { items: TaskListItem[] };
  try {
    const params = new URLSearchParams({ page: "1", count: "0" });
    if (watchScope !== "own") {
      params.set("scope", watchScope);
    }
    result = await api<{ items: TaskListItem[] }>(`/api/v1/tasks?${params.toString()}`);
  } catch {
    return;
  } finally {
    catchUpFlight = false;
  }
  const before = unread.size;
  absorb(result.items);
  if (unread.size > before) {
    for (const board of boards) {
      board.onRefresh();
    }
  }
}

function alertStaff(name: string, body: string, taskId: string, area: "inbox" | "verify", sound = true): void {
  const title = area === "verify" ? (deskLang() === "zh" ? "账户验证" : "Xác minh tài khoản") : deskLang() === "zh" ? "新聊天" : "Chat mới";
  const text = `${name}: ${body}`.slice(0, 140);
  const watching = area === "verify" ? verifyFocusVisible : focusVisible;
  if ("Notification" in window && Notification.permission === "granted" && (document.hidden || !watching)) {
    const notice = new Notification(title, { body: text, tag: taskId });
    notice.onclick = () => {
      window.focus();
      window.dispatchEvent(new Event(area === "verify" ? "cskh-open-verify" : "cskh-open-inbox"));
      notice.close();
    };
  }
  if (sound) {
    ping();
  }
}

function isRecent(at: number): boolean {
  return at > 0 && Date.now() - at <= RECENT_MS;
}

function ping(): void {
  const now = Date.now();
  if (now - lastChime < 3_000) {
    return;
  }
  lastChime = now;
  const context = audio;
  if (!context) {
    return;
  }
  if (context.state === "suspended") {
    void context.resume().then(() => playChime(context));
    return;
  }
  if (context.state !== "running") {
    return;
  }
  playChime(context);
}

function playChime(context: AudioContext): void {
  const now = context.currentTime;
  const notes = [880, 1175];
  notes.forEach((frequency, index) => {
    const start = now + index * 0.14;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.24);
  });
}

function publish(): void {
  snapshot = { count: unread.size, byId: new Map(unread) };
  paintChrome();
  for (const listener of listeners) {
    listener();
  }
}

function publishVerify(): void {
  verifySnapshot = { count: verifyUnread.size, byId: new Map(verifyUnread) };
  for (const listener of verifyListeners) {
    listener();
  }
}

function paintChrome(): void {
  const count = unread.size;
  flashOn = !flashOn;
  if (count === 0) {
    document.title = baseTitle;
    restoreIcon();
    return;
  }
  const marked = `(${count}) ${baseTitle}`;
  document.title = document.hidden && flashOn ? `(${count}) ${deskLang() === "zh" ? "新聊天" : "Chat mới"}` : marked;
  paintIcon();
}

function paintIcon(): void {
  const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!link) {
    return;
  }
  if (!originalIcon) {
    originalIcon = link.href;
  }
  link.href =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2316a34a'/%3E%3Ctext x='16' y='22' text-anchor='middle' font-size='15' fill='white' font-family='sans-serif'%3EC%3C/text%3E%3Ccircle cx='25' cy='7' r='6' fill='%23ef4444'/%3E%3C/svg%3E";
}

function restoreIcon(): void {
  const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (link && originalIcon) {
    link.href = originalIcon;
  }
}

function moment(value: string | null | undefined): number {
  if (!value) {
    return 0;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

function loadSeen(): void {
  const raw = sessionStorage.getItem(SEEN_KEY);
  if (!raw) {
    return;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [id, at] of Object.entries(parsed)) {
      if (typeof at === "number") {
        seenAt.set(id, at);
      }
    }
  } catch {
    sessionStorage.removeItem(SEEN_KEY);
  }
}

function guestName(): string {
  return deskLang() === "zh" ? "客户" : "Khách";
}

function newChatNotice(): string {
  return deskLang() === "zh" ? "有新会话" : "Có hội thoại mới";
}

function saveSeen(): void {
  const record: Record<string, number> = {};
  for (const [id, at] of seenAt) {
    record[id] = at;
  }
  sessionStorage.setItem(SEEN_KEY, JSON.stringify(record));
}
