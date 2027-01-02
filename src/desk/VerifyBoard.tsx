import { PictureOutlined, ReloadOutlined } from "@ant-design/icons";
import { Button, Form, Input, Modal, Popconfirm, Typography } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../api.ts";
import { imageFromPaste } from "../clipboardImage.ts";
import { formatStamp } from "../copy.ts";
import { Flash, toastOk } from "../toast.tsx";
import { ErrorAlert } from "../ui.tsx";
import { ChatBody } from "./ChatBody.tsx";
import { AiHandoffBanner, AiListBadge, AiTakeoverControl, isAiHandoffReason, isOpenTaskStatus, type TaskAiState } from "./AiHandoffUi.tsx";
import { StagedPhoto, useStagedPhoto } from "./stagedPhoto.tsx";
import { bindInboxBoard, markVerifyRead, setVerifyFocus, useVerifyUnread } from "./inboxWatch.ts";
import { useTr } from "./language.tsx";
import { ListPager } from "./pager.tsx";

type VerifyStatus = "QUEUED" | "ASSIGNED" | "IN_PROGRESS" | "WAITING_CUSTOMER";

type VerifyItem = {
  id: string;
  version: number;
  status: VerifyStatus;
  received_at: string;
  channel: string;
  reason: "account_unknown" | "account_forgotten" | "web_direct";
  attempted_account: string | null;
  station: string | null;
  last_message_body: string | null;
  last_message_sender: string | null;
  ai_enabled?: boolean;
  ai_handoff_reason?: string | null;
  ai_handoff_at?: string | null;
};

type VerifyMessage = {
  id: string;
  sender_type: string;
  body: string;
  created_at: string;
  has_image?: boolean;
  image_url?: string;
};

type VerifyDetail = VerifyItem & {
  messages: VerifyMessage[];
  older_cursor: string | null;
  has_more: boolean;
};

async function claimOpen(taskId: string, version: number): Promise<{ version: number }> {
  try {
    return await api<{ version: number }>(`/api/v1/tasks/${taskId}/verify-claim`, { method: "POST", body: { version } });
  } catch (caught) {
    if (!(caught instanceof ApiError) || caught.status !== 409 || caught.message !== "Task đã được cập nhật") {
      throw caught;
    }
    const fresh = await api<{ version: number }>(`/api/v1/tasks/${taskId}`);
    return api<{ version: number }>(`/api/v1/tasks/${taskId}/verify-claim`, { method: "POST", body: { version: fresh.version } });
  }
}

function enteredAccount(row: { station: string | null; attempted_account: string | null }): string {
  return [row.station, row.attempted_account].filter(Boolean).join(" ");
}

function reasonText(reason: VerifyItem["reason"], tr: (vi: string, zh: string) => string): string {
  if (reason === "account_unknown") {
    return tr("Không khớp tài khoản", "账号不匹配");
  }
  if (reason === "account_forgotten") {
    return tr("Không nhớ tài khoản", "不记得账号");
  }
  return tr("Chat web không có link", "网页聊天没有链接");
}

function asStatus(value: string): VerifyStatus {
  if (value === "ASSIGNED" || value === "IN_PROGRESS" || value === "WAITING_CUSTOMER") {
    return value;
  }
  return "QUEUED";
}

export function VerifyBoard(props: { onUnauthorized: () => void; onMfaSetup: () => void }) {
  const tr = useTr();
  const pending = useVerifyUnread();
  const [items, setItems] = useState<VerifyItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageRef = useRef(1);
  pageRef.current = page;
  const listStamp = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detail, setDetail] = useState<VerifyDetail | null>(null);
  const [reply, setReply] = useState("");
  const photo = useStagedPhoto();
  const [opening, setOpening] = useState(false);
  const [sending, setSending] = useState(false);
  const [target, setTarget] = useState<VerifyItem | null>(null);
  const [account, setAccount] = useState("");
  const [site, setSite] = useState("");
  const [saving, setSaving] = useState(false);
  const [aiState, setAiState] = useState<TaskAiState | null>(null);
  const [globalAutoReply, setGlobalAutoReply] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const replyRef = useRef("");
  const detailId = useRef<string | null>(null);
  const detailRef = useRef<VerifyDetail | null>(null);
  const itemsRef = useRef<VerifyItem[]>([]);
  const openingId = useRef<string | null>(null);
  const olderFlight = useRef(false);
  const restoreScroll = useRef<{ height: number; top: number } | null>(null);
  const opened = useRef(new Map<string, VerifyDetail>());
  detailId.current = detail?.id ?? null;
  detailRef.current = detail;
  itemsRef.current = items;

  const failAuth = useCallback(
    (caught: ApiError) => {
      if (caught.status === 401) {
        props.onUnauthorized();
        return true;
      }
      if (caught.code === "mfa_setup_required") {
        props.onMfaSetup();
        return true;
      }
      return false;
    },
    [props.onUnauthorized, props.onMfaSetup],
  );

  const load = useCallback(async () => {
    const stamp = ++listStamp.current;
    const pageNo = pageRef.current;
    const result = await api<{ items: VerifyItem[]; ai_auto_reply_enabled?: boolean }>(`/api/v1/tasks/verify?page=${pageNo}&count=0`);
    if (stamp !== listStamp.current) {
      return [];
    }
    const next = [...result.items]
      .map((item) => ({ ...item, status: asStatus(item.status) }))
      .sort((left, right) => Date.parse(right.received_at) - Date.parse(left.received_at));
    setItems(next);
    if (typeof result.ai_auto_reply_enabled === "boolean") {
      setGlobalAutoReply(result.ai_auto_reply_enabled);
    }
    setError(null);
    void api<{ total?: number }>(`/api/v1/tasks/verify?page=${pageNo}&count=1`)
      .then((counted) => {
        if (stamp === listStamp.current && typeof counted.total === "number") {
          setTotal(counted.total);
        }
      })
      .catch(() => undefined);
    return next;
  }, []);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    load()
      .catch((caught: unknown) => {
        if (ignore) {
          return;
        }
        const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được hàng xác minh", "无法加载验证队列"), "");
        if (!failAuth(problem)) {
          setError(problem);
        }
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [failAuth, load, page]);

  const readChat = useCallback(async (taskId: string) => {
    const task = await api<{ version: number; status: string; ai_enabled?: boolean; ai_handoff_reason?: string | null; messages: VerifyMessage[]; older_cursor?: string | null; has_more?: boolean }>(`/api/v1/tasks/${taskId}`);
    if (detailId.current !== taskId) {
      return;
    }
    const status = asStatus(task.status);
    setDetail((current) =>
      current && current.id === taskId
        ? {
            ...current,
            version: task.version,
            status,
            ...(typeof task.ai_enabled === "boolean" ? { ai_enabled: task.ai_enabled } : {}),
            ...(task.ai_handoff_reason !== undefined ? { ai_handoff_reason: task.ai_handoff_reason } : {}),
            messages: task.messages,
            older_cursor: task.older_cursor ?? null,
            has_more: task.has_more === true,
          }
        : current,
    );
    setItems((current) =>
      current.map((item) =>
        item.id === taskId
          ? {
              ...item,
              version: task.version,
              status,
              ...(typeof task.ai_enabled === "boolean" ? { ai_enabled: task.ai_enabled } : {}),
              ...(task.ai_handoff_reason !== undefined ? { ai_handoff_reason: task.ai_handoff_reason } : {}),
            }
          : item,
      ),
    );
  }, []);

  async function catchUp(taskId: string) {
    const current = detailRef.current;
    const last = current?.id === taskId ? [...current.messages].reverse().find((message) => !message.id.startsWith("preview-")) : undefined;
    if (!last || !current) {
      await readChat(taskId);
      return;
    }
    const newer: VerifyMessage[] = [];
    let cursor = last.id;
    let version = current.version;
    let status = current.status;
    for (let page = 0; page < 5; page += 1) {
      const task = await api<{ version: number; status: string; messages: VerifyMessage[]; has_more?: boolean }>(`/api/v1/tasks/${taskId}?after=${encodeURIComponent(cursor)}`);
      if (detailId.current !== taskId) {
        return;
      }
      newer.push(...task.messages);
      version = task.version;
      status = asStatus(task.status);
      const nextCursor = task.messages.at(-1)?.id;
      if (!task.has_more || !nextCursor || nextCursor === cursor) {
        break;
      }
      cursor = nextCursor;
    }
    setDetail((prev) => {
      if (!prev || prev.id !== taskId) {
        return prev;
      }
      const seen = new Set(prev.messages.map((message) => message.id));
      const extra = newer.filter((message) => !seen.has(message.id));
      return {
        ...prev,
        version,
        status,
        messages: extra.length ? [...prev.messages.filter((message) => !message.id.startsWith("preview-")), ...extra] : prev.messages,
      };
    });
    setItems((rows) => rows.map((item) => (item.id === taskId ? { ...item, version, status } : item)));
  }

  useEffect(() => {
    if (!detail || !detail.messages.some((message) => !message.id.startsWith("preview-"))) {
      return;
    }
    const cache = opened.current;
    cache.delete(detail.id);
    cache.set(detail.id, detail);
    while (cache.size > 40) {
      const oldest = cache.keys().next().value;
      if (!oldest) {
        break;
      }
      cache.delete(oldest);
    }
  }, [detail]);

  useEffect(() => {
    setVerifyFocus(true, detail?.id ?? null);
    return () => setVerifyFocus(false, null);
  }, [detail?.id]);

  useEffect(() => {
    if (!detail?.id) {
      setAiState(null);
      return;
    }
    let ignore = false;
    setAiState((prev) => (prev?.task_id === detail.id ? prev : null));
    void api<TaskAiState>(`/api/v1/tasks/${detail.id}/ai-state`)
      .then((state) => {
        if (!ignore) {
          setAiState(state);
          setGlobalAutoReply(Boolean(state.dify_enabled && state.auto_reply_enabled));
        }
      })
      .catch(() => {
        if (!ignore) {
          setAiState(null);
        }
      });
    return () => {
      ignore = true;
    };
  }, [detail?.id]);

  async function toggleVerifyAi(next: boolean) {
    if (!detail || aiBusy) {
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      const updated = await api<TaskAiState>(`/api/v1/tasks/${detail.id}/ai-state`, {
        method: "PUT",
        body: { ai_enabled: next },
      });
      setAiState(updated);
      setDetail((current) => (current && current.id === detail.id ? { ...current, ai_enabled: updated.ai_enabled, ai_handoff_reason: updated.handoff_reason } : current));
      setItems((rows) => rows.map((row) => (row.id === detail.id ? { ...row, ai_enabled: updated.ai_enabled, ai_handoff_reason: updated.handoff_reason } : row)));
      toastOk(next ? tr("Đã bật lại ABCVIP AI cho hội thoại này.", "已重新开启此会话的 ABCVIP AI。") : tr("CSKH đã tiếp quản (ABCVIP AI đã tắt).", "客服已接管（ABCVIP AI 已关闭）。"));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không đổi được trạng thái AI", "无法更改 AI 状态"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setAiBusy(false);
    }
  }

  useEffect(() => {
    return bindInboxBoard({
      onStatus: () => undefined,
      onMessage: (event) => {
        if (!event.verify) {
          return;
        }
        const known = itemsRef.current.some((row) => row.id === event.task_id);
        if (!known && (event.sender_type === "customer" || event.ai_handoff === true) && pageRef.current === 1) {
          void load().catch(() => undefined);
        }
        const status = asStatus(event.task_status || "QUEUED");
        if (known) {
          setItems((current) =>
            current.map((row) =>
              row.id === event.task_id
                ? {
                    ...row,
                    version: event.version || row.version,
                    status,
                    last_message_body: event.body,
                    last_message_sender: event.sender_type,
                    ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
                    ...(event.ai_handoff_reason !== undefined ? { ai_handoff_reason: event.ai_handoff_reason } : {}),
                  }
                : row,
            ),
          );
        }
        if (detailId.current === event.task_id && (typeof event.ai_enabled === "boolean" || event.ai_handoff_reason !== undefined)) {
          setAiState((prev) =>
            prev
              ? {
                  ...prev,
                  ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
                  ...(event.ai_handoff_reason !== undefined ? { handoff_reason: event.ai_handoff_reason } : {}),
                }
              : prev,
          );
        }
        setDetail((current) => {
          if (!current || current.id !== event.task_id) {
            return current;
          }
          const aiPatch = {
            ...(typeof event.ai_enabled === "boolean" ? { ai_enabled: event.ai_enabled } : {}),
            ...(event.ai_handoff_reason !== undefined ? { ai_handoff_reason: event.ai_handoff_reason } : {}),
          };
          if (current.messages.some((message) => message.id === event.message_id)) {
            return { ...current, version: event.version || current.version, status, ...aiPatch };
          }
          return {
            ...current,
            version: event.version || current.version,
            status,
            ...aiPatch,
            last_message_body: event.body,
            last_message_sender: event.sender_type,
            messages: [
              ...current.messages.filter((message) => !message.id.startsWith("preview-")),
              { id: event.message_id, sender_type: event.sender_type, body: event.body, created_at: event.created_at, has_image: event.has_image, image_url: event.image_url },
            ],
          };
        });
      },
      onRead: () => undefined,
      onTask: () => undefined,
      onAiState: (event) => {
        setItems((rows) =>
          rows.map((row) =>
            row.id === event.task_id ? { ...row, ai_enabled: event.ai_enabled, ai_handoff_reason: event.ai_handoff_reason } : row,
          ),
        );
        setDetail((current) =>
          current && current.id === event.task_id
            ? { ...current, ai_enabled: event.ai_enabled, ai_handoff_reason: event.ai_handoff_reason }
            : current,
        );
        setAiState((prev) =>
          prev && prev.task_id === event.task_id
            ? { ...prev, ai_enabled: event.ai_enabled, handoff_reason: event.ai_handoff_reason, auto_reply_count: event.auto_reply_count }
            : prev,
        );
      },
      onRecall: (event) => {
        const open = detailRef.current;
        if (!open || open.id !== event.task_id) {
          return;
        }
        if (open.messages.at(-1)?.id === event.message_id) {
          setItems((rows) => rows.map((row) => (row.id === event.task_id ? { ...row, version: event.version || row.version, last_message_body: event.body } : row)));
        }
        setDetail((current) => {
          if (!current || current.id !== event.task_id) {
            return current;
          }
          return {
            ...current,
            version: event.version || current.version,
            messages: current.messages.map((message) => (message.id === event.message_id ? { ...message, body: event.body, has_image: false, image_url: undefined } : message)),
          };
        });
      },
      onRefresh: () => undefined,
    });
  }, [load]);

  async function loadOlder() {
    const current = detailRef.current;
    const node = threadRef.current;
    if (!current?.has_more || !current.older_cursor || olderFlight.current || !node) {
      return;
    }
    olderFlight.current = true;
    const mark = { height: node.scrollHeight, top: node.scrollTop };
    try {
      const page = await api<{ messages: VerifyMessage[]; older_cursor?: string | null; has_more?: boolean }>(`/api/v1/tasks/${current.id}?before=${encodeURIComponent(current.older_cursor)}`);
      if (detailId.current !== current.id) {
        return;
      }
      restoreScroll.current = mark;
      setDetail((prev) => {
        if (!prev || prev.id !== current.id) {
          return prev;
        }
        const seen = new Set(prev.messages.map((message) => message.id));
        const extra = page.messages.filter((message) => !seen.has(message.id));
        return {
          ...prev,
          messages: [...extra, ...prev.messages.filter((message) => !message.id.startsWith("preview-"))],
          older_cursor: page.older_cursor ?? null,
          has_more: page.has_more === true,
        };
      });
    } catch {
      restoreScroll.current = null;
    } finally {
      olderFlight.current = false;
    }
  }

  function onThreadScroll() {
    const node = threadRef.current;
    if (!node || node.scrollTop > 48) {
      return;
    }
    void loadOlder();
  }

  const lastMessageId = detail?.messages.at(-1)?.id;
  const oldestId = detail?.messages[0]?.id;
  useEffect(() => {
    const node = threadRef.current;
    if (!node || restoreScroll.current) {
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [lastMessageId]);
  useEffect(() => {
    const node = threadRef.current;
    const mark = restoreScroll.current;
    if (!node || !mark) {
      return;
    }
    node.scrollTop = node.scrollHeight - mark.height + mark.top;
    restoreScroll.current = null;
  }, [oldestId]);

  useEffect(() => {
    if (!detail?.id) {
      return;
    }
    const taskId = detail.id;
    const timer = window.setInterval(() => {
      if (document.hidden) {
        return;
      }
      const current = detailRef.current;
      const last = current?.id === taskId ? [...current.messages].reverse().find((message) => !message.id.startsWith("preview-")) : undefined;
      if (!last) {
        void readChat(taskId).catch(() => undefined);
        return;
      }
      void api<{ version: number; status: string; messages: VerifyMessage[] }>(`/api/v1/tasks/${taskId}?after=${encodeURIComponent(last.id)}`)
        .then((task) => {
          if (detailId.current !== taskId) {
            return;
          }
          const status = asStatus(task.status);
          setDetail((prev) => {
            if (!prev || prev.id !== taskId) {
              return prev;
            }
            const seen = new Set(prev.messages.map((message) => message.id));
            const extra = task.messages.filter((message) => !seen.has(message.id));
            return {
              ...prev,
              version: task.version,
              status,
              messages: extra.length ? [...prev.messages.filter((message) => !message.id.startsWith("preview-")), ...extra] : prev.messages,
            };
          });
          setItems((rows) => rows.map((item) => (item.id === taskId ? { ...item, version: task.version, status } : item)));
        })
        .catch(() => undefined);
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [detail?.id, readChat]);

  async function openChat(row: VerifyItem) {
    if (openingId.current === row.id || detailId.current === row.id) {
      return;
    }
    openingId.current = row.id;
    markVerifyRead(row.id);
    setOpening(true);
    setError(null);
    setNotice(null);
    detailId.current = row.id;
    const cached = opened.current.get(row.id);
    const saved = cached?.messages.slice().reverse().find((message) => !message.id.startsWith("preview-"));
    setDetail(
      saved && cached
        ? cached
        : {
            ...row,
            messages: row.last_message_body
              ? [{ id: `preview-${row.id}`, sender_type: row.last_message_sender || "customer", body: row.last_message_body, created_at: row.received_at }]
              : [],
            older_cursor: null,
            has_more: false,
          },
    );
    try {
      const claimed = await claimOpen(row.id, cached?.version ?? row.version);
      if (openingId.current !== row.id) {
        return;
      }
      detailId.current = row.id;
      let listedVersion = claimed.version;
      if (saved) {
        const newer: VerifyMessage[] = [];
        let cursor = saved.id;
        let version = claimed.version;
        let status = asStatus(cached?.status ?? row.status);
        for (let page = 0; page < 5; page += 1) {
          const task = await api<{ version: number; status: string; messages: VerifyMessage[]; has_more?: boolean }>(`/api/v1/tasks/${row.id}?after=${encodeURIComponent(cursor)}`);
          if (openingId.current !== row.id && detailId.current !== row.id) {
            return;
          }
          newer.push(...task.messages);
          version = task.version;
          status = asStatus(task.status);
          const nextCursor = task.messages.at(-1)?.id;
          if (!task.has_more || !nextCursor || nextCursor === cursor) {
            break;
          }
          cursor = nextCursor;
        }
        setDetail((prev) => {
          if (!prev || prev.id !== row.id) {
            return prev;
          }
          const base = prev.messages.some((message) => !message.id.startsWith("preview-")) ? prev : cached;
          if (!base) {
            return prev;
          }
          const seen = new Set(base.messages.map((message) => message.id));
          const extra = newer.filter((message) => !seen.has(message.id));
          return {
            ...base,
            version,
            status,
            messages: [...base.messages.filter((message) => !message.id.startsWith("preview-")), ...extra],
          };
        });
        listedVersion = version;
      } else {
        await readChat(row.id);
      }
      setItems((current) => current.map((item) => (item.id === row.id ? { ...item, version: listedVersion, status: item.status === "QUEUED" ? "ASSIGNED" : item.status } : item)));
    } catch (caught) {
      if (openingId.current !== row.id) {
        return;
      }
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không mở được hội thoại", "无法打开会话"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
      if (detailId.current === row.id && !saved) {
        setDetail(null);
        detailId.current = null;
      }
    } finally {
      if (openingId.current === row.id) {
        openingId.current = null;
        setOpening(false);
      }
    }
  }

  function writeReply(value: string) {
    replyRef.current = value;
    setReply(value);
  }

  async function recallMessage(messageId: string) {
    if (!detail || sending) {
      return;
    }
    setSending(true);
    setError(null);
    const taskId = detail.id;
    try {
      const saved = await api<{ version: number; body: string }>(`/api/v1/tasks/${taskId}/messages/${messageId}/recall`, {
        method: "POST",
        body: { version: detail.version },
      });
      setDetail((current) => {
        if (!current || current.id !== taskId) {
          return current;
        }
        const last = current.messages.at(-1)?.id === messageId;
        if (last) {
          setItems((rows) => rows.map((item) => (item.id === taskId ? { ...item, version: saved.version || item.version, last_message_body: saved.body } : item)));
        }
        return {
          ...current,
          version: saved.version || current.version,
          messages: current.messages.map((message) => (message.id === messageId ? { ...message, body: saved.body, has_image: false, image_url: undefined } : message)),
        };
      });
      toastOk(tr("Đã thu hồi tin.", "已撤回消息。"));
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không thu hồi được tin", "无法撤回消息"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSending(false);
    }
  }

  async function sendReply() {
    if (!detail || sending) {
      return;
    }
    if (photo.file) {
      await sendImage(photo.file);
      return;
    }
    const text = replyRef.current.trim();
    if (text.length === 0) {
      return;
    }
    setSending(true);
    setError(null);
    const taskId = detail.id;
    try {
      await api(`/api/v1/tasks/${taskId}/messages`, {
        method: "POST",
        body: { version: detail.version, body: text, care_label: "da_lien_he_lai", care_note: text.slice(0, 200) },
      });
      writeReply("");
      setAiState((prev) => (prev ? { ...prev, ai_enabled: false, handoff_reason: "staff_replied" } : prev));
      setDetail((current) => (current && current.id === taskId ? { ...current, ai_enabled: false, ai_handoff_reason: "staff_replied" } : current));
      setItems((rows) => rows.map((row) => (row.id === taskId ? { ...row, ai_enabled: false, ai_handoff_reason: "staff_replied" } : row)));
      await catchUp(taskId);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không gửi được tin", "无法发送消息"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSending(false);
    }
  }

  async function sendImage(file: File) {
    if (!detail) {
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setError(new ApiError(400, "validation_error", tr("Ảnh tối đa 5 MB", "图片不能超过 5 MB"), ""));
      return;
    }
    setSending(true);
    setError(null);
    const taskId = detail.id;
    const caption = replyRef.current.trim();
    const params = new URLSearchParams({ version: String(detail.version) });
    if (caption) {
      params.set("caption", caption);
    }
    try {
      await api(`/api/v1/tasks/${taskId}/images?${params}`, { method: "POST", body: file });
      writeReply("");
      photo.clear();
      setAiState((prev) => (prev ? { ...prev, ai_enabled: false, handoff_reason: "staff_replied" } : prev));
      setDetail((current) => (current && current.id === taskId ? { ...current, ai_enabled: false, ai_handoff_reason: "staff_replied" } : current));
      setItems((rows) => rows.map((row) => (row.id === taskId ? { ...row, ai_enabled: false, ai_handoff_reason: "staff_replied" } : row)));
      await catchUp(taskId);
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không gửi được ảnh", "无法发送图片"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSending(false);
    }
  }

  async function finish(work: () => Promise<void>) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      setDetail(null);
      detailId.current = null;
      await load();
    } catch (caught) {
      const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không xử lý được hội thoại", "无法处理会话"), "");
      if (!failAuth(problem)) {
        setError(problem);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="chat-board">
      <div className="page-header">
        <div>
          <Typography.Title level={3} className="page-header__title">
            {tr("Xác minh tài khoản", "账户验证")}
          </Typography.Title>
          <Typography.Text type="secondary">
            {tr("Chat với khách để xác minh danh tính. Gắn đúng tài khoản thì hội thoại được chia cho nhân viên đài đó.", "先与客户聊天核验身份。绑定正确账号后，会话会分给该站点的员工。")}
          </Typography.Text>
        </div>
        <Button
          icon={<ReloadOutlined />}
          onClick={() =>
            void load().catch((caught: unknown) => {
              const problem = caught instanceof ApiError ? caught : new ApiError(0, "network", tr("Không tải được hàng xác minh", "无法加载验证队列"), "");
              if (!failAuth(problem)) {
                setError(problem);
              }
            })
          }
        >
          {tr("Tải lại", "刷新")}
        </Button>
      </div>
      {error ? <ErrorAlert error={error} /> : null}
      <Flash text={notice} />
      <div className="chat-shell">
        <aside className="chat-list">
          {loading && items.length === 0 ? <p className="chat-empty">{tr("Đang tải…", "加载中…")}</p> : null}
          {!loading && items.length === 0 ? <p className="chat-empty">{tr("Không có hội thoại cần xác minh.", "没有需要验证的会话。")}</p> : null}
          {items.map((row) => {
            const notice = pending.byId.get(row.id);
            const isHandoff = isOpenTaskStatus(row.status) && row.ai_enabled === false && isAiHandoffReason(row.ai_handoff_reason);
            const className = [
              "chat-list__item",
              detail?.id === row.id ? "chat-list__item--active" : "",
              notice ? "chat-list__item--unread" : "",
              isHandoff ? "chat-list__item--handoff" : "",
            ].filter(Boolean).join(" ");
            return (
            <button key={row.id} type="button" className={className} onClick={() => void openChat(row)}>
              <span className="chat-list__body">
                <span className="chat-list__top">
                  <strong>{reasonText(row.reason, tr)}</strong>
                  {notice ? <span className="chat-unread">{notice.count}</span> : <time>{formatStamp(row.received_at)}</time>}
                </span>
                <span className="chat-list__preview">{row.last_message_body || enteredAccount(row) || "—"}</span>
                <AiListBadge
                  status={row.status}
                  aiEnabled={row.ai_enabled}
                  handoffReason={row.ai_handoff_reason}
                  showAiActive={globalAutoReply}
                />
                <span className="chat-list__preview">{row.status === "QUEUED" ? tr("Chưa nhận", "未领取") : tr("Đang xác minh", "正在核验")} · {row.channel === "telegram" ? "Telegram" : "Web"}</span>
              </span>
            </button>
            );
          })}
          <ListPager page={page} total={total} disabled={loading} onChange={setPage} />
        </aside>
        <div className="chat-pane">
          {detail ? (
            <>
              <header className="chat-pane__head">
                <div>
                  <strong>{reasonText(detail.reason, tr)}</strong>
                  <p className="chat-list__preview">{enteredAccount(detail) ? tr(`Đã nhập: ${enteredAccount(detail)}`, `已填写：${enteredAccount(detail)}`) : tr("Khách chưa nhập tài khoản", "客户还没有填写账号")}</p>
                </div>
                <AiTakeoverControl
                  aiState={aiState && aiState.task_id === detail.id ? aiState : null}
                  handoffReason={detail.ai_handoff_reason}
                  canHandle={true}
                  busy={aiBusy}
                  onToggle={(next) => void toggleVerifyAi(next)}
                />
              </header>
              <AiHandoffBanner
                status={detail.status}
                aiEnabled={aiState && aiState.task_id === detail.id ? aiState.ai_enabled : detail.ai_enabled}
                handoffReason={aiState && aiState.task_id === detail.id ? aiState.handoff_reason : detail.ai_handoff_reason}
                autoReplyActive={Boolean(aiState && aiState.task_id === detail.id && aiState.dify_enabled && aiState.auto_reply_enabled)}
                canTakeover={true}
              />
              <div className="chat-thread" ref={threadRef} onScroll={onThreadScroll}>
                {detail.has_more ? <p className="chat-empty">{tr("Kéo lên để xem tin cũ", "向上滑动查看更早的消息")}</p> : null}
                {opening && detail.messages.length === 0 ? <p className="chat-empty">{tr("Đang mở hội thoại…", "正在打开会话…")}</p> : null}
                {detail.messages.map((message) => {
                  const kind = message.sender_type === "customer" ? "customer" : message.sender_type === "bot" ? "bot" : "agent";
                  return (
                    <article key={message.id} className={`chat-bubble chat-bubble--${kind}`}>
                      {kind === "bot" ? <span className="chat-who">Bot</span> : null}
                      <ChatBody taskId={detail.id} message={message} />
                      <time>{formatStamp(message.created_at)}</time>
                      {kind === "agent" && message.body !== "Tin nhắn đã được thu hồi" ? (
                        <Popconfirm title={tr("Thu hồi tin này?", "撤回这条消息？")} okText={tr("Thu hồi", "撤回")} cancelText={tr("Không", "取消")} onConfirm={() => void recallMessage(message.id)}>
                          <button type="button" className="chat-recall" disabled={sending}>
                            {tr("Thu hồi", "撤回")}
                          </button>
                        </Popconfirm>
                      ) : null}
                    </article>
                  );
                })}
              </div>
              <form
                className="chat-compose"
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendReply();
                }}
                onPaste={(event) => {
                  const file = imageFromPaste(event.clipboardData);
                  if (!file || sending) {
                    return;
                  }
                  event.preventDefault();
                  if (!photo.stage(file)) {
                    setError(new ApiError(400, "validation_error", tr("Ảnh PNG, JPEG, WEBP hoặc GIF, tối đa 5 MB", "仅支持 PNG、JPEG、WEBP 或 GIF，最大 5 MB"), ""));
                  }
                }}
              >
                <StagedPhoto url={photo.url} removeLabel={tr("Bỏ ảnh", "移除图片")} onRemove={photo.clear} />
                <Input.TextArea
                  value={reply}
                  autoSize={{ minRows: 1, maxRows: 4 }}
                  placeholder={tr("Nhắn hoặc dán ảnh, ấn Enter để gửi", "输入或粘贴图片，按 Enter 发送")}
                  onChange={(event) => writeReply(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
                      return;
                    }
                    event.preventDefault();
                    void sendReply();
                  }}
                />
                <label className="chat-photo-send" title={tr("Gửi ảnh hoặc dán ảnh đã copy", "发送图片或粘贴已复制的图片")}>
                  <PictureOutlined />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={sending}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.currentTarget.value = "";
                      if (file && !photo.stage(file)) {
                        setError(new ApiError(400, "validation_error", tr("Ảnh PNG, JPEG, WEBP hoặc GIF, tối đa 5 MB", "仅支持 PNG、JPEG、WEBP 或 GIF，最大 5 MB"), ""));
                      }
                    }}
                  />
                </label>
                <Button type="primary" htmlType="submit" disabled={sending || (reply.trim().length === 0 && !photo.file)}>
                  {tr("Gửi", "发送")}
                </Button>
              </form>
              <div className="verify-actions">
                <Button
                  type="primary"
                  disabled={saving}
                  onClick={() => {
                    setTarget(detail);
                    setAccount(detail.attempted_account ?? "");
                    setSite("");
                  }}
                >
                  {tr("Gắn tài khoản", "绑定账号")}
                </Button>
                <Button
                  danger
                  disabled={saving}
                  onClick={() =>
                    void finish(async () => {
                      await api(`/api/v1/tasks/${detail.id}/verify-reject`, { method: "POST", body: { version: detail.version } });
                      setNotice(tr("Đã báo khách không nằm trong danh sách khuyến mãi.", "已告知客户不在优惠名单中。"));
                    })
                  }
                >
                  {tr("Không thuộc KM", "不属于优惠")}
                </Button>
              </div>
            </>
          ) : (
            <p className="chat-empty">{tr("Chọn một hội thoại để chat xác minh danh tính.", "选择一个会话，先聊天核验身份。")}</p>
          )}
        </div>
      </div>
      <Modal
        title={tr("Gắn tài khoản", "绑定账号")}
        open={target !== null}
        okText={tr("Chuyển cho nhân viên đài", "交给站点员工")}
        confirmLoading={saving}
        okButtonProps={{ disabled: account.trim().length < 3 }}
        onOk={() => {
          if (!target) {
            return;
          }
          const row = target;
          void finish(async () => {
            const result = await api<{ game_account: string; site: string }>(`/api/v1/tasks/${row.id}/verify-account`, {
              method: "POST",
              body: { version: detail?.id === row.id ? detail.version : row.version, account: account.trim(), site: site.trim() || undefined },
            });
            setTarget(null);
            setNotice(tr(`Đã gắn ${result.game_account} tại đài ${result.site}. Hội thoại sẽ về nhân viên đài đó.`, `已绑定 ${result.game_account}，站点 ${result.site}。会话将交给该站点的员工。`));
          });
        }}
        onCancel={() => setTarget(null)}
      >
        <Form layout="vertical" requiredMark={false}>
          <Form.Item label={tr("Tài khoản game", "游戏账号")}>
            <Input value={account} maxLength={32} onChange={(event) => setAccount(event.target.value)} />
          </Form.Item>
          <Form.Item label={tr("Đài", "站点")} help={tr("Chỉ cần khi tài khoản có ở nhiều đài. Ví dụ J88.", "仅当账号存在于多个站点时填写。例如 J88。")}>
            <Input value={site} maxLength={16} onChange={(event) => setSite(event.target.value)} />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
