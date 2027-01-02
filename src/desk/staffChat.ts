import { toWsUrl } from "../api.ts";
import { deskLang } from "./language.tsx";

export type ReplyAck = {
  message_id: string;
  task_id: string;
  task_status: string;
  version: number;
};

export type LiveChatMessage = {
  message_id: string;
  task_id: string;
  task_status: string;
  version: number;
  sender_type: string;
  body: string;
  has_image?: boolean;
  image_url?: string;
  created_at: string;
  customer_ref: string;
  channel: string;
  client_ip?: string | null;
  client_country?: string | null;
  verify?: boolean;
  ai_enabled?: boolean;
  ai_handoff?: boolean;
  ai_handoff_reason?: string | null;
};

export type LiveChatTask = {
  task_id: string;
  status: string;
  version: number;
  customer_ref: string;
  channel: string;
  ai_enabled?: boolean;
  ai_handoff_reason?: string | null;
};

export type LiveTaskAiState = {
  task_id: string;
  ai_enabled: boolean;
  ai_handoff_reason: string | null;
  auto_reply_count: number;
};

type Handlers = {
  onStatus: (status: "connecting" | "live" | "down") => void;
  onMessage: (message: LiveChatMessage) => void;
  onRead: (event: { task_id: string; message_ids: string[]; read_at: string }) => void;
  onTask: (task: LiveChatTask) => void;
  onRecall: (event: { message_id: string; task_id: string; version: number; body: string }) => void;
  onAiState?: (state: LiveTaskAiState) => void;
};

type Pending = {
  resolve: (ack: ReplyAck) => void;
  reject: (error: Error) => void;
  timer: number;
};

export class StaffChat {
  private socket: WebSocket | null = null;
  private stopped = false;
  private attempt = 0;
  private retry = 0;
  private pending: Pending | null = null;

  constructor(private readonly handlers: Handlers) {}

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    window.clearTimeout(this.retry);
    this.failPending(new Error(deskLang() === "zh" ? "聊天已断开" : "Đã ngắt chat"));
    this.socket?.close();
    this.socket = null;
  }

  get live(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  sendReply(input: { task_id: string; version: number; body: string; care_note: string }): Promise<ReplyAck> {
    if (!this.live || !this.socket) {
      return Promise.reject(new Error("offline"));
    }
    if (this.pending) {
      return Promise.reject(new Error(deskLang() === "zh" ? "上一条消息还在发送" : "Đang gửi tin trước"));
    }
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.failPending(new Error(deskLang() === "zh" ? "等待确认超时" : "Hết giờ chờ xác nhận"));
      }, 8000);
      this.pending = { resolve, reject, timer };
      this.socket?.send(
        JSON.stringify({
          type: "reply",
          task_id: input.task_id,
          version: input.version,
          body: input.body,
          care_label: "da_lien_he_lai",
          care_note: input.care_note,
        }),
      );
    });
  }

  private connect(): void {
    if (this.stopped) {
      return;
    }
    this.handlers.onStatus("connecting");
    const socket = new WebSocket(toWsUrl("/api/v1/chat/socket"));
    this.socket = socket;
    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string") {
        return;
      }
      this.receive(event.data);
    });
    socket.addEventListener("close", () => {
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      this.failPending(new Error(deskLang() === "zh" ? "聊天连接已断开" : "Mất kết nối chat"));
      this.handlers.onStatus("down");
      this.schedule();
    });
  }

  private schedule(): void {
    if (this.stopped) {
      return;
    }
    const delay = Math.min(15000, 1000 * 2 ** this.attempt);
    this.attempt += 1;
    this.retry = window.setTimeout(() => this.connect(), delay);
  }

  private receive(raw: string): void {
    const frame = readFrame(raw);
    if (!frame) {
      return;
    }
    if (frame.type === "ready") {
      this.attempt = 0;
      this.handlers.onStatus("live");
      return;
    }
    if (frame.type === "ack") {
      const pending = this.pending;
      if (!pending || !frame.message_id || !frame.task_id) {
        return;
      }
      window.clearTimeout(pending.timer);
      this.pending = null;
      pending.resolve({
        message_id: frame.message_id,
        task_id: frame.task_id,
        task_status: frame.task_status ?? "",
        version: frame.version ?? 0,
      });
      return;
    }
    if (frame.type === "error") {
      this.failPending(new Error(frame.message || (deskLang() === "zh" ? "消息发送失败" : "Không gửi được tin")));
      return;
    }
    if (frame.type === "recall" && frame.message_id && frame.task_id) {
      this.handlers.onRecall({
        message_id: frame.message_id,
        task_id: frame.task_id,
        version: frame.version ?? 0,
        body: frame.body || "Tin nhắn đã được thu hồi",
      });
      return;
    }
    if (frame.type === "read" && frame.task_id && frame.read_at && frame.message_ids && frame.message_ids.length > 0) {
      this.handlers.onRead({ task_id: frame.task_id, message_ids: frame.message_ids, read_at: frame.read_at });
      return;
    }
    if (frame.type === "message" && frame.message_id && frame.task_id && frame.body && frame.created_at) {
      this.handlers.onMessage({
        message_id: frame.message_id,
        task_id: frame.task_id,
        task_status: frame.task_status ?? "",
        version: frame.version ?? 0,
        sender_type: frame.sender_type ?? "customer",
        body: frame.body,
        has_image: frame.has_image === true,
        image_url: frame.image_url,
        created_at: frame.created_at,
        customer_ref: frame.customer_ref ?? "",
        channel: frame.channel ?? "web_chat",
        client_ip: frame.client_ip ?? null,
        client_country: frame.client_country ?? null,
        verify: frame.verify === true,
        ...(typeof frame.ai_enabled === "boolean" ? { ai_enabled: frame.ai_enabled } : {}),
        ...(frame.ai_handoff === true ? { ai_handoff: true } : {}),
        ...(frame.ai_handoff_reason !== undefined ? { ai_handoff_reason: frame.ai_handoff_reason } : {}),
      });
      return;
    }
    if (frame.type === "task" && frame.task_id && frame.customer_ref) {
      this.handlers.onTask({
        task_id: frame.task_id,
        status: frame.status ?? "",
        version: frame.version ?? 0,
        customer_ref: frame.customer_ref,
        channel: frame.channel ?? "web_chat",
        ...(typeof frame.ai_enabled === "boolean" ? { ai_enabled: frame.ai_enabled } : {}),
        ...(frame.ai_handoff_reason !== undefined ? { ai_handoff_reason: frame.ai_handoff_reason } : {}),
      });
      return;
    }
    if (frame.type === "ai_state" && frame.task_id && typeof frame.ai_enabled === "boolean") {
      this.handlers.onAiState?.({
        task_id: frame.task_id,
        ai_enabled: frame.ai_enabled,
        ai_handoff_reason: frame.ai_handoff_reason ?? null,
        auto_reply_count: typeof frame.auto_reply_count === "number" ? frame.auto_reply_count : 0,
      });
    }
  }

  private failPending(error: Error): void {
    const pending = this.pending;
    if (!pending) {
      return;
    }
    window.clearTimeout(pending.timer);
    this.pending = null;
    pending.reject(error);
  }
}

type Frame = {
  type?: string;
  message_id?: string;
  task_id?: string;
  task_status?: string;
  status?: string;
  version?: number;
  sender_type?: string;
  body?: string;
  has_image?: boolean;
  image_url?: string;
  created_at?: string;
  customer_ref?: string;
  channel?: string;
  client_ip?: string | null;
  client_country?: string | null;
  verify?: boolean;
  ai_enabled?: boolean;
  ai_handoff?: boolean;
  ai_handoff_reason?: string | null;
  auto_reply_count?: number;
  message?: string;
  message_ids?: string[];
  read_at?: string;
};

function readFrame(raw: string): Frame | undefined {
  try {
    const parsed = JSON.parse(raw) as Frame;
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}
